
import { randomUUID } from "node:crypto";
import type { ChildProcess } from "node:child_process";

import {
  createContainerName,
  runPython,
  stopContainer,
} from "./runners/pythonRunner.js";

import type {
  ExecutionSession,
  ExecutionEvent,
  PythonExecutionRequest,
} from "./executionTypes.js";

const sessions = new Map<string, ExecutionSession>();
const processes = new Map<string, ChildProcess>();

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

  void runPython(
    request.code,
    request.input ?? "",
    containerName,
    (child) => {
      processes.set(id, child);

      // Handle a stop request that arrived before Docker started.
      const current = sessions.get(id);

      if (current?.stopRequested) {
        void stopContainer(containerName);
      }
    }
  )
    .then((result) => {
      const current = sessions.get(id);
      if (!current) return;

      current.output = result.stdout;

      if (current.stopRequested) {
        current.status = "stopped";
        current.error = null;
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

      const event: ExecutionEvent = {
        step: 1,
        line: null,
        eventType: current.status === "error" ? "error" : "output",
        variables: {},
        output: result.stdout || result.stderr || current.error || "",
      };

      current.events = [event];
      sessions.set(id, current);
      processes.delete(id);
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
          error instanceof Error ? error.message : "Execution failed.";
      }

      current.events = [{
        step: 1,
        line: null,
        eventType: current.status === "error" ? "error" : "output",
        variables: {},
        output: current.error || "",
      }];

      sessions.set(id, current);
      processes.delete(id);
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

  session.stopRequested = true;
  session.status = "stopped";
  sessions.set(id, session);

  // Stop the actual Docker container.
  await stopContainer(session.containerName);

  processes.delete(id);

  return session;
}
