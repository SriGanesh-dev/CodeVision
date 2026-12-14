import { randomUUID } from 'node:crypto';

import {
  createContainerName,
  runPython,
} from '../execution/runners/pythonRunner.js';
import {
  createPythonTraceProgram,
  parsePythonTraceOutput,
} from './python/pythonTracer.js';

const MAX_TRACE_OUTPUT_LENGTH = 1_000_000;

export async function buildPythonRuntimeTrace(
  code: string,
  executionId = randomUUID(),
) {
  const program = createPythonTraceProgram(code, executionId);
  const result = await runPython(
    program.source,
    '',
    createContainerName(),
    () => undefined,
    MAX_TRACE_OUTPUT_LENGTH,
  );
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
        : result.exitCode !== 0
          ? parsed.stderr || `Python exited with code ${result.exitCode}.`
          : !parsed.events.some((event) => event.eventType === 'program_completed')
            ? 'Python trace ended before the program completed.'
            : null;

  return {
    executionId,
    status: errorMessage ? 'error' as const : 'completed' as const,
    language: 'python' as const,
    analysisMode: 'runtime' as const,
    events: parsed.events,
    output: result.stdout,
    error: errorMessage,
  };
}
