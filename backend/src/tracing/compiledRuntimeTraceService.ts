import { randomUUID } from 'node:crypto';

import {
  executionScheduler,
  QueuedExecutionCanceledError,
} from '../execution/executionScheduler.js';
import { MAX_SOURCE_CODE_LENGTH, MAX_STDIN_LENGTH, MAX_TRACE_STREAM_BYTES } from '../execution/executionLimits.js';
import {
  runCompiledProgram,
  type CompiledProgramLifecycle,
  type CompiledProgramResult,
} from '../execution/runners/compiledProgramRunner.js';
import { DOCKER_IMAGES } from '../execution/runners/dockerImages.js';
import type { ExecutionEvent } from './eventBuilder.js';
import {
  createCTraceProgram,
  parseCTraceOutput,
} from './c/cTracer.js';
import {
  createJavaTraceProgram,
  parseJavaTraceOutput,
} from './java/javaTracer.js';

type CompiledLanguage = 'java' | 'c';

const JAVA_IMAGE = DOCKER_IMAGES.java;
const C_IMAGE = DOCKER_IMAGES.c;
const activeExecutionIds = new Set<string>();
const lifecycles = new Map<string, CompiledProgramLifecycle>();
const stopRequests = new Set<string>();

export interface CompiledRuntimeTraceResponse {
  executionId: string;
  status: 'completed' | 'error' | 'stopped';
  language: CompiledLanguage;
  analysisMode: 'runtime';
  events: ExecutionEvent[];
  output: string;
  error: string | null;
}

function readJavaEntrypoint(code: string): { sourceName: string; mainClass: string } {
  const classMatches = Array.from(
    code.matchAll(/\b(public\s+)?(?:final\s+|abstract\s+)?(?:class|record|enum)\s+([A-Za-z_$][\w$]*)/g),
  );
  const selected =
    classMatches.find((match) => match[1]) ??
    classMatches.find((match) => match[2] === 'Main') ??
    classMatches[0];
  const className = selected?.[2];
  if (!className) throw new SyntaxError('Java source must declare a top-level class.');
  if (!/\bstatic\s+void\s+main\s*\(/.test(code)) {
    throw new SyntaxError('Java source must declare a static void main method.');
  }
  const packageName = code.match(/^\s*package\s+([A-Za-z_$][\w$.]*)\s*;/m)?.[1];
  return {
    sourceName: `${className}.java`,
    mainClass: packageName ? `${packageName}.${className}` : className,
  };
}

function base64(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64');
}

function createProgramFiles(
  code: string,
  language: CompiledLanguage,
  executionId: string,
  marker: string,
  input: string,
): { image: string; files: Record<string, string>; allowDebugger: boolean } {
  if (language === 'java') {
    const entrypoint = readJavaEntrypoint(code);
    const properties = [
      ['executionId', executionId],
      ['marker', marker],
      ['sourceName', entrypoint.sourceName],
      ['mainClass', entrypoint.mainClass],
      ['source', code],
      ['input', input],
    ]
      .map(([name, value]) => `${name}=${base64(value ?? '')}`)
      .join('\n');
    return {
      image: JAVA_IMAGE,
      allowDebugger: false,
      files: {
        [entrypoint.sourceName]: code,
        'trace.properties': properties,
        'run.sh': [
          '#!/bin/sh',
          'set -eu',
          'mkdir -p /tmp/classes',
          `javac --add-modules jdk.jdi -g -d /tmp/classes /opt/JavaTraceDriver.java /workspace/${entrypoint.sourceName}`,
          'exec java --add-modules jdk.jdi -cp /tmp/classes JavaTraceDriver',
          '',
        ].join('\n'),
      },
    };
  }

  const sourceName = 'main.c';
  return {
    image: C_IMAGE,
    allowDebugger: true,
    files: {
      [sourceName]: code,
      'trace-config.json': JSON.stringify({ executionId, marker, sourceName, source: code, input }),
      'run.sh': [
        '#!/bin/sh',
        'set -eu',
        'gcc -std=c11 -g -O0 -fno-inline -fno-omit-frame-pointer /workspace/main.c -o /tmp/main',
        'exec gdb --nx --quiet --batch -x /opt/CTraceDriver.py /tmp/main',
        '',
      ].join('\n'),
    },
  };
}

function getResultError(
  result: CompiledProgramResult,
  events: ExecutionEvent[],
  language: CompiledLanguage,
  diagnostic: string,
): string | null {
  if (result.canceled) return null;
  if (result.timedOut) return 'Execution time limit exceeded.';
  if (result.outputExceeded) return 'Output limit exceeded.';
  const traceError = events.find((event) => event.eventType === 'error');
  if (traceError?.eventType === 'error') return traceError.data.message;
  if (result.exitCode !== 0) {
    return diagnostic.trim() || `${language.toUpperCase()} exited with code ${result.exitCode}.`;
  }
  if (!events.some((event) => event.eventType === 'program_completed')) {
    return `${language.toUpperCase()} trace ended before the program completed.`;
  }
  return null;
}

export async function buildCompiledRuntimeTrace(
  code: string,
  language: CompiledLanguage,
  executionId = randomUUID(),
  input = '',
): Promise<CompiledRuntimeTraceResponse> {
  if (typeof code !== 'string' || code.length === 0) {
    throw new TypeError('code must be a non-empty string');
  }
  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    throw new RangeError(`code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer`);
  }
  if (typeof input !== 'string' || input.length > MAX_STDIN_LENGTH) {
    throw new RangeError(`input must be ${MAX_STDIN_LENGTH} characters or fewer`);
  }
  if (activeExecutionIds.has(executionId)) {
    throw new TypeError('executionId is already in use');
  }
  activeExecutionIds.add(executionId);

  try {
    const traceProgram =
      language === 'java'
        ? createJavaTraceProgram(code, executionId)
        : createCTraceProgram(code, executionId);
    const program = createProgramFiles(code, language, executionId, traceProgram.marker, input);
    let result: CompiledProgramResult;

    try {
      result = await executionScheduler.scheduleTask(executionId, () =>
        runCompiledProgram(
          { language, image: program.image, files: program.files, allowDebugger: program.allowDebugger, input },
          (lifecycle) => {
            lifecycles.set(executionId, lifecycle);
            if (stopRequests.has(executionId)) void lifecycle.cancel();
          },
        ),
      );
    } catch (error) {
      if (!(error instanceof QueuedExecutionCanceledError)) throw error;
      return {
        executionId,
        status: 'stopped',
        language,
        analysisMode: 'runtime',
        events: [],
        output: '',
        error: null,
      };
    }

    const events =
      language === 'java'
        ? parseJavaTraceOutput(result.stderr, traceProgram.marker, executionId)
        : parseCTraceOutput(result.stderr, traceProgram.marker, executionId);
    if (language === 'java' && result.stdout) {
      const nextStep = events.reduce((step, event) => Math.max(step, event.step), 0) + 1;
      events.push({
        schemaVersion: '1.0',
        executionId,
        step: nextStep,
        timestamp: Date.now(),
        source: null,
        eventType: 'output',
        data: { stream: 'stdout', text: result.stdout },
      });
    }
    const error = getResultError(result, events, language, result.stderr);
    const output =
      language === 'c'
        ? events
            .filter((event) => event.eventType === 'output')
            .map((event) => (event.eventType === 'output' ? event.data.text : ''))
            .join('')
        : result.stdout;
    return {
      executionId,
      status: result.canceled ? 'stopped' : error ? 'error' : 'completed',
      language,
      analysisMode: 'runtime',
      events,
      output,
      error,
    };
  } finally {
    activeExecutionIds.delete(executionId);
    lifecycles.delete(executionId);
    stopRequests.delete(executionId);
  }
}

export async function stopCompiledRuntimeTrace(executionId: string): Promise<boolean> {
  if (!activeExecutionIds.has(executionId)) return false;
  if (executionScheduler.cancelQueuedTask(executionId)) return true;
  stopRequests.add(executionId);
  const lifecycle = lifecycles.get(executionId);
  return lifecycle ? lifecycle.cancel() : true;
}
