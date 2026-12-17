import { randomUUID } from "node:crypto";

import {
  createContainerName,
  runPython,
  DockerExecutionError,
  type PythonLifecycle,
  type PythonRunResult,
} from "./runners/pythonRunner.js";

import type {
  ExecutionSession,
  ExecutionEvent,
  PythonExecutionRequest,
} from "./executionTypes.js";

const sessions = new Map<string, ExecutionSession>();
const lifecycles = new Map<string, PythonLifecycle>();
const executions = new Map<string, Promise<PythonRunResult>>();
const stopRequests = new Map<string, Promise<ExecutionSession>>();

function finalEvent(current: ExecutionSession, result: PythonRunResult) {
  const event: ExecutionEvent = {
    step: 1,
    line: null,
    eventType: current.status === "error" ? "error" : "output",
    variables: {},
    output: result.stdout || result.stderr || current.error || "",
  };
  current.events = [event];
}

export async function startPythonExecution(
  request: PythonExecutionRequest
) {
  const id = randomUUID();
  const containerName = createContainerName();

  const session: ExecutionSession = {
    id,
    status: "running",
    events: [],
    output: "",
    error: null,
    containerName,
    stopRequested: false,
  };

  sessions.set(id, session);

  const executionPromise = runPython(
    request.code,
    request.input ?? "",
    containerName,
    (lifecycle) => {
      lifecycles.set(id, lifecycle);
      const current = sessions.get(id);
      if (current?.stopRequested) {
        void lifecycle.cancel();
      }
    }
  );
  executions.set(id, executionPromise);

  void executionPromise
    .then((result) => {
      const current = sessions.get(id);
      if (!current) return;

      current.output = result.stdout;

      if (current.stopRequested || result.canceled) {
        current.status = "stopped";
        current.error = null;
      } else if (result.outputExceeded) {
        current.status = "error";
        current.error = "Output limit exceeded.";
      } else if (result.timedOut) {
        current.status = "error";
        current.error = "Execution time limit exceeded.";
      } else if (result.exitCode === 0) {
        current.status = "completed";
      } else {
        current.status = "error";
        current.error =
          result.stderr || `Program exited with code ${result.exitCode}.`;
      }

      finalEvent(current, result);
      sessions.set(id, current);
      lifecycles.delete(id);
      executions.delete(id);
      stopRequests.delete(id);
    })
    .catch((error: unknown) => {
      const current = sessions.get(id);
      if (!current) return;

      if (current.stopRequested) {
        current.status = "stopped";
        current.error = null;
      } else {
        current.status = "error";
        current.error =
          error instanceof DockerExecutionError
            ? error.publicMessage
            : "Execution failed.";
      }

      current.events = [{
        step: 1,
        line: null,
        eventType: current.status === "error" ? "error" : "output",
        variables: {},
        output: current.error || "",
      }];

      sessions.set(id, current);
      lifecycles.delete(id);
      executions.delete(id);
      stopRequests.delete(id);
    });

  return {
    executionId: id,
    status: "running" as const,
  };
}

export function getExecution(id: string) {
  return sessions.get(id);
}

export async function stopPythonExecution(id: string) {
  const session = sessions.get(id);

  if (!session) return null;

  if (session.status !== "running") {
    return session;
  }

  const existingStop = stopRequests.get(id);
  if (existingStop) return existingStop;

  const stopPromise = (async () => {
    const lifecycle = lifecycles.get(id);
    if (lifecycle) {
      const canceled = await lifecycle.cancel();
      if (!canceled) {
        return sessions.get(id) ?? session;
      }
      session.stopRequested = true;
    } else {
      session.stopRequested = true;
    }
    sessions.set(id, session);

    const executionPromise = executions.get(id);
    if (executionPromise) {
      await executionPromise.catch(() => undefined);
    }

    return sessions.get(id) ?? session;
  })();

  stopRequests.set(id, stopPromise);
  return stopPromise;
}
