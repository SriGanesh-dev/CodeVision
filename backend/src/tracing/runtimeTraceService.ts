import { randomUUID } from 'node:crypto';

import {
  createContainerName,
  runPython,
  type PythonLifecycle,
} from '../execution/runners/pythonRunner.js';
import {
  executionScheduler,
  QueuedExecutionCanceledError,
} from '../execution/executionScheduler.js';
import type { PythonRunResult } from '../execution/runners/pythonRunner.js';
import { MAX_TRACE_STREAM_BYTES } from '../execution/executionLimits.js';
import {
  createPythonTraceProgram,
  parsePythonTraceOutput,
} from './python/pythonTracer.js';

const activeTraceIds = new Set<string>();
const traceLifecycles = new Map<string, PythonLifecycle>();
const traceStopRequests = new Set<string>();

export async function buildPythonRuntimeTrace(
  code: string,
  executionId = randomUUID(),
  input = '',
) {
  if (activeTraceIds.has(executionId)) {
    throw new TypeError('executionId is already in use');
  }
  activeTraceIds.add(executionId);

  try {
    const program = createPythonTraceProgram(code, executionId);
    let result: PythonRunResult;
    try {
      result = await executionScheduler.scheduleTask(
        executionId,
        () =>
          runPython(
            program.source,
            input,
            createContainerName(),
            (lifecycle) => {
              traceLifecycles.set(executionId, lifecycle);
              if (traceStopRequests.has(executionId)) void lifecycle.cancel();
            },
            MAX_TRACE_STREAM_BYTES,
          ),
      );
    } catch (error) {
      if (!(error instanceof QueuedExecutionCanceledError)) throw error;
      return {
        executionId,
        status: 'stopped' as const,
        language: 'python' as const,
        analysisMode: 'runtime' as const,
        events: [],
        output: '',
        error: null,
      };
    }
    const parsed = parsePythonTraceOutput(
      result.stderr,
      program.marker,
      executionId,
    );
    const runtimeError = parsed.events.find((event) => event.eventType === 'error');
    const errorMessage =
      runtimeError?.eventType === 'error'
        ? runtimeError.data.message
        : result.timedOut
          ? 'Execution time limit exceeded.'
          : result.outputExceeded
            ? 'Output limit exceeded.'
            : result.exitCode !== 0 && !result.canceled
              ? parsed.stderr || `Python exited with code ${result.exitCode}.`
              : !result.canceled &&
                  !parsed.events.some((event) => event.eventType === 'program_completed')
                ? 'Python trace ended before the program completed.'
                : null;

    return {
      executionId,
      status: result.canceled
        ? 'stopped' as const
        : errorMessage
          ? 'error' as const
          : 'completed' as const,
      language: 'python' as const,
      analysisMode: 'runtime' as const,
      events: parsed.events,
      output: result.stdout,
      error: errorMessage,
    };
  } finally {
    activeTraceIds.delete(executionId);
    traceLifecycles.delete(executionId);
    traceStopRequests.delete(executionId);
  }
}

export async function stopPythonRuntimeTrace(executionId: string): Promise<boolean> {
  if (!activeTraceIds.has(executionId)) return false;
  if (executionScheduler.cancelQueuedTask(executionId)) return true;
  traceStopRequests.add(executionId);
  const lifecycle = traceLifecycles.get(executionId);
  return lifecycle ? lifecycle.cancel() : true;
}
