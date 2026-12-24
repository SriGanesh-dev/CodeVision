import { executionScheduler } from "./executionScheduler.js";
import type { PythonExecutionRequest } from "./executionTypes.js";

export function startPythonExecution(request: PythonExecutionRequest) {
  return executionScheduler.start(request);
}

export function getExecution(id: string) {
  return executionScheduler.get(id);
}

export function stopPythonExecution(id: string) {
  return executionScheduler.stop(id);
}
