import { randomUUID } from "node:crypto";

import {
  createContainerName,
  DockerExecutionError,
  runPython,
  type PythonLifecycle,
  type PythonRunResult,
} from "./runners/pythonRunner.js";
import type {
  ExecutionEvent,
  ExecutionSession,
  PythonExecutionRequest,
} from "./executionTypes.js";

export interface ExecutionSchedulerConfig {
  maxConcurrentExecutions: number;
  maxQueuedExecutions: number;
  maxQueueWaitMs: number;
}

type Environment = Record<string, string | undefined>;

function readInteger(
  env: Environment,
  name: string,
  defaultValue: number,
  minimum: number
): number {
  const value = env[name];
  if (value === undefined || value.trim() === "") return defaultValue;
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be an integer greater than or equal to ${minimum}.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`${name} must be an integer greater than or equal to ${minimum}.`);
  }
  return parsed;
}

export function loadExecutionSchedulerConfig(
  env: Environment = process.env
): ExecutionSchedulerConfig {
  const maxQueueWaitMs = readInteger(env, "MAX_QUEUE_WAIT_MS", 60_000, 1);
  if (maxQueueWaitMs > 2_147_483_647) {
    throw new Error("MAX_QUEUE_WAIT_MS must not exceed 2147483647.");
  }
  return {
    maxConcurrentExecutions: readInteger(
      env,
      "MAX_CONCURRENT_EXECUTIONS",
      3,
      1
    ),
    maxQueuedExecutions: readInteger(
      env,
      "MAX_QUEUED_EXECUTIONS",
      20,
      0
    ),
    maxQueueWaitMs,
  };
}

export class ExecutionQueueFullError extends Error {
  constructor() {
    super("The execution queue is full. Please try again later.");
    this.name = "ExecutionQueueFullError";
  }
}

export type PythonExecutionRunner = (
  request: PythonExecutionRequest,
  containerName: string,
  onLifecycle: (lifecycle: PythonLifecycle) => void
) => Promise<PythonRunResult>;

interface ExecutionJob {
  request: PythonExecutionRequest;
  session: ExecutionSession;
  lifecycle?: PythonLifecycle;
  queueEntry?: QueueEntry;
  completion?: Promise<void>;
}

interface QueueEntry {
  start(): void;
  expire(): void;
  cancel(): void;
  timer?: NodeJS.Timeout;
}

export class ExecutionQueueWaitExpiredError extends Error {
  constructor() {
    super("Execution expired while waiting in the queue.");
    this.name = "ExecutionQueueWaitExpiredError";
  }
}

export class QueuedExecutionCanceledError extends Error {
  constructor() {
    super("Queued execution was canceled.");
    this.name = "QueuedExecutionCanceledError";
  }
}

function createFinalEvent(
  eventType: "output" | "error",
  output: string
): ExecutionEvent {
  return {
    step: 1,
    line: null,
    eventType,
    variables: {},
    output,
  };
}

export class ExecutionScheduler {
  private readonly jobs = new Map<string, ExecutionJob>();
  private readonly queue: QueueEntry[] = [];
  private readonly queuedTasks = new Map<string, QueueEntry>();
  private readonly active = new Set<string>();

  constructor(
    private readonly config: ExecutionSchedulerConfig,
    private readonly runner: PythonExecutionRunner = (request, containerName, onLifecycle) =>
      runPython(
        request.code,
        request.input ?? "",
        containerName,
        onLifecycle
      )
  ) {}

  start(request: PythonExecutionRequest): {
    executionId: string;
    status: "running" | "queued";
  } {
    const hasCapacity =
      this.active.size < this.config.maxConcurrentExecutions &&
      this.queue.length === 0;
    if (!hasCapacity && this.queue.length >= this.config.maxQueuedExecutions) {
      throw new ExecutionQueueFullError();
    }

    const id = randomUUID();
    const initialStatus: "running" | "queued" = hasCapacity
      ? "running"
      : "queued";
    const session: ExecutionSession = {
      id,
      status: initialStatus,
      events: [],
      output: "",
      error: null,
      containerName: createContainerName(),
      stopRequested: false,
    };
    const job: ExecutionJob = { request, session };
    this.jobs.set(id, job);

    if (hasCapacity) {
      this.run(job);
    } else {
      this.enqueueExecution(job);
    }

    return { executionId: id, status: initialStatus };
  }

  scheduleTask<T>(taskId: string, task: () => Promise<T>): Promise<T> {
    if (this.queuedTasks.has(taskId)) {
      throw new Error(`A scheduled task already uses execution ID ${taskId}.`);
    }
    const hasCapacity =
      this.active.size < this.config.maxConcurrentExecutions &&
      this.queue.length === 0;
    if (!hasCapacity && this.queue.length >= this.config.maxQueuedExecutions) {
      throw new ExecutionQueueFullError();
    }

    const token = `task:${taskId}:${randomUUID()}`;
    if (hasCapacity) return this.runTask(token, task);

    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry = {
        start: () => {
          this.queuedTasks.delete(taskId);
          void this.runTask(token, task).then(resolve, reject);
        },
        expire: () => {
          this.removeQueueEntry(entry);
          this.queuedTasks.delete(taskId);
          reject(new ExecutionQueueWaitExpiredError());
          this.dispatch();
        },
        cancel: () => {
          this.removeQueueEntry(entry);
          this.queuedTasks.delete(taskId);
          reject(new QueuedExecutionCanceledError());
        },
      };
      this.queuedTasks.set(taskId, entry);
      this.enqueue(entry);
    });
  }

  cancelQueuedTask(taskId: string): boolean {
    const entry = this.queuedTasks.get(taskId);
    if (!entry) return false;
    entry.cancel();
    this.dispatch();
    return true;
  }

  get(id: string): ExecutionSession | undefined {
    return this.jobs.get(id)?.session;
  }

  async stop(id: string): Promise<ExecutionSession | null> {
    const job = this.jobs.get(id);
    if (!job) return null;

    const { session } = job;
    if (session.status === "queued") {
      this.removeFromQueue(job);
      session.stopRequested = true;
      session.status = "stopped";
      session.error = null;
      session.events = [
        createFinalEvent("output", "Execution stopped."),
      ];
      return session;
    }
    if (session.status !== "running") return session;

    if (!job.lifecycle) {
      session.stopRequested = true;
    } else {
      const canceled = await job.lifecycle.cancel();
      if (!canceled) {
        await job.completion;
        return session;
      }
      session.stopRequested = true;
    }

    await job.completion;
    return session;
  }

  private removeFromQueue(job: ExecutionJob): void {
    if (job.queueEntry) this.removeQueueEntry(job.queueEntry);
    job.queueEntry = undefined;
  }

  private enqueueExecution(job: ExecutionJob): void {
    const entry: QueueEntry = {
      start: () => {
        job.queueEntry = undefined;
        job.session.status = "running";
        this.run(job);
      },
      expire: () => this.expireQueuedJob(job),
      cancel: () => this.removeFromQueue(job),
    };
    job.queueEntry = entry;
    this.enqueue(entry);
  }

  private enqueue(entry: QueueEntry): void {
    this.queue.push(entry);
    entry.timer = setTimeout(
      () => entry.expire(),
      this.config.maxQueueWaitMs
    );
  }

  private removeQueueEntry(entry: QueueEntry): void {
    const index = this.queue.indexOf(entry);
    if (index !== -1) this.queue.splice(index, 1);
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
  }

  private expireQueuedJob(job: ExecutionJob): void {
    if (job.session.status !== "queued") return;
    this.removeFromQueue(job);
    job.session.status = "error";
    job.session.error = "Execution expired while waiting in the queue.";
    job.session.events = [
      createFinalEvent("error", job.session.error),
    ];
    this.dispatch();
  }

  private dispatch(): void {
    while (
      this.active.size < this.config.maxConcurrentExecutions &&
      this.queue.length > 0
    ) {
      const entry = this.queue.shift();
      if (!entry) continue;
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = undefined;
      entry.start();
    }
  }

  private runTask<T>(token: string, task: () => Promise<T>): Promise<T> {
    this.active.add(token);
    return Promise.resolve()
      .then(task)
      .finally(() => {
        this.active.delete(token);
        this.dispatch();
      });
  }

  private run(job: ExecutionJob): void {
    this.active.add(job.session.id);
    job.session.status = "running";
    job.completion = (async () => {
      try {
        const result = await this.runner(
          job.request,
          job.session.containerName,
          (lifecycle) => {
            job.lifecycle = lifecycle;
            if (job.session.stopRequested) void lifecycle.cancel();
          }
        );
        job.session.output = result.stdout;

        if (job.session.stopRequested || result.canceled) {
          job.session.status = "stopped";
          job.session.error = null;
        } else if (result.outputExceeded) {
          job.session.status = "error";
          job.session.error = "Output limit exceeded.";
        } else if (result.timedOut) {
          job.session.status = "error";
          job.session.error = "Execution time limit exceeded.";
        } else if (result.exitCode === 0) {
          job.session.status = "completed";
        } else {
          job.session.status = "error";
          job.session.error =
            result.stderr || `Program exited with code ${result.exitCode}.`;
        }
        job.session.events = [
          createFinalEvent(
            job.session.status === "error" ? "error" : "output",
            result.stdout || result.stderr || job.session.error || ""
          ),
        ];
      } catch (error) {
        if (job.session.stopRequested) {
          job.session.status = "stopped";
          job.session.error = null;
        } else {
          job.session.status = "error";
          job.session.error =
            error instanceof DockerExecutionError
              ? error.publicMessage
              : "Execution failed.";
        }
        job.session.events = [
          createFinalEvent(
            job.session.status === "error" ? "error" : "output",
            job.session.error || ""
          ),
        ];
      } finally {
        job.lifecycle = undefined;
        this.active.delete(job.session.id);
        this.dispatch();
      }
    })();
  }
}

export const executionScheduler = new ExecutionScheduler(
  loadExecutionSchedulerConfig()
);
