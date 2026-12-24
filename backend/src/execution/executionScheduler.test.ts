import assert from "node:assert/strict";
import test from "node:test";

import {
  ExecutionQueueFullError,
  ExecutionScheduler,
  loadExecutionSchedulerConfig,
  QueuedExecutionCanceledError,
  type PythonExecutionRunner,
} from "./executionScheduler.js";
import type { PythonRunResult } from "./runners/pythonRunner.js";

const completedResult: PythonRunResult = {
  stdout: "done",
  stderr: "",
  exitCode: 0,
  timedOut: false,
  outputExceeded: false,
  canceled: false,
};

const canceledResult: PythonRunResult = {
  stdout: "",
  stderr: "",
  exitCode: null,
  timedOut: false,
  outputExceeded: false,
  canceled: true,
};

function makeControlledRunner() {
  const starts: Array<{
    code: string;
    complete: (result: PythonRunResult) => void;
  }> = [];
  const runner: PythonExecutionRunner = (request, _name, onLifecycle) =>
    new Promise((resolve) => {
      let finished = false;
      starts.push({ code: request.code, complete: resolve });
      onLifecycle({
        cancel: async () => {
          if (finished) return false;
          finished = true;
          resolve(canceledResult);
          return true;
        },
        isFinished: () => finished,
      });
    });
  return { runner, starts };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  assert.fail("Timed out waiting for the scheduler state.");
}

test("scheduler starts jobs in FIFO order and never exceeds concurrency", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 2,
      maxQueuedExecutions: 3,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );

  scheduler.start({ code: "first" });
  scheduler.start({ code: "second" });
  const third = scheduler.start({ code: "third" });
  const fourth = scheduler.start({ code: "fourth" });

  assert.deepEqual(controlled.starts.map((run) => run.code), ["first", "second"]);
  assert.equal(third.status, "queued");
  assert.equal(fourth.status, "queued");

  controlled.starts[0]?.complete(completedResult);
  await waitFor(() => controlled.starts.length === 3);
  assert.deepEqual(
    controlled.starts.map((run) => run.code),
    ["first", "second", "third"],
  );

  controlled.starts[1]?.complete(completedResult);
  await waitFor(() => controlled.starts.length === 4);
  assert.equal(controlled.starts[3]?.code, "fourth");
  controlled.starts[2]?.complete(completedResult);
  controlled.starts[3]?.complete(completedResult);
  await waitFor(() => scheduler.get(third.executionId)?.status === "completed");
  assert.equal(scheduler.get(fourth.executionId)?.status, "completed");
});

test("scheduler rejects requests when its FIFO queue is full", () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );

  scheduler.start({ code: "active" });
  scheduler.start({ code: "queued" });
  assert.throws(
    () => scheduler.start({ code: "rejected" }),
    ExecutionQueueFullError,
  );
});

test("queued jobs expire after the configured wait", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 10,
    },
    controlled.runner,
  );
  scheduler.start({ code: "active" });
  const queued = scheduler.start({ code: "expires" });

  await waitFor(() => scheduler.get(queued.executionId)?.status === "error");
  assert.equal(
    scheduler.get(queued.executionId)?.error,
    "Execution expired while waiting in the queue.",
  );

  controlled.starts[0]?.complete(completedResult);
});

test("queued jobs can be canceled without starting the runner", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );
  scheduler.start({ code: "active" });
  const queued = scheduler.start({ code: "cancel me" });

  const stopped = await scheduler.stop(queued.executionId);
  assert.equal(stopped?.status, "stopped");
  assert.deepEqual(controlled.starts.map((run) => run.code), ["active"]);

  controlled.starts[0]?.complete(completedResult);
});

test("running jobs can be canceled through their lifecycle callback", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 0,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );
  const running = scheduler.start({ code: "cancel while running" });

  const stopped = await scheduler.stop(running.executionId);
  assert.equal(stopped?.status, "stopped");
  assert.equal(controlled.starts.length, 1);
});

test("tracing tasks share capacity and can be canceled while queued", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );
  scheduler.start({ code: "active execution" });
  let taskStarted = false;
  const queuedTask = scheduler.scheduleTask("trace-id", async () => {
    taskStarted = true;
    return "trace result";
  });

  assert.equal(taskStarted, false);
  assert.equal(scheduler.cancelQueuedTask("trace-id"), true);
  await assert.rejects(queuedTask, QueuedExecutionCanceledError);
  assert.equal(taskStarted, false);

  controlled.starts[0]?.complete(completedResult);
});

test("tracing tasks start after earlier executions release capacity", async () => {
  const controlled = makeControlledRunner();
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 1_000,
    },
    controlled.runner,
  );
  scheduler.start({ code: "earlier execution" });
  const taskOrder: string[] = [];
  const queuedTask = scheduler.scheduleTask("trace-id", async () => {
    taskOrder.push("trace");
    return "trace result";
  });

  controlled.starts[0]?.complete(completedResult);
  assert.equal(await queuedTask, "trace result");
  assert.deepEqual(taskOrder, ["trace"]);
});

test("failed executions release their slots for the next queued job", async () => {
  let calls = 0;
  const runner: PythonExecutionRunner = async () => {
    calls += 1;
    if (calls === 1) throw new Error("runner failed");
    return completedResult;
  };
  const scheduler = new ExecutionScheduler(
    {
      maxConcurrentExecutions: 1,
      maxQueuedExecutions: 1,
      maxQueueWaitMs: 1_000,
    },
    runner,
  );

  const failed = scheduler.start({ code: "failure" });
  const next = scheduler.start({ code: "after failure" });
  await waitFor(() => scheduler.get(next.executionId)?.status === "completed");

  assert.equal(scheduler.get(failed.executionId)?.status, "error");
  assert.equal(scheduler.get(next.executionId)?.status, "completed");
  assert.equal(calls, 2);
});

test("scheduler configuration validates environment values", () => {
  assert.deepEqual(loadExecutionSchedulerConfig({}), {
    maxConcurrentExecutions: 3,
    maxQueuedExecutions: 20,
    maxQueueWaitMs: 60_000,
  });
  assert.deepEqual(
    loadExecutionSchedulerConfig({
      MAX_CONCURRENT_EXECUTIONS: "4",
      MAX_QUEUED_EXECUTIONS: "0",
      MAX_QUEUE_WAIT_MS: "30000",
    }),
    {
      maxConcurrentExecutions: 4,
      maxQueuedExecutions: 0,
      maxQueueWaitMs: 30_000,
    },
  );
  assert.throws(
    () => loadExecutionSchedulerConfig({ MAX_CONCURRENT_EXECUTIONS: "0" }),
    /MAX_CONCURRENT_EXECUTIONS/,
  );
  assert.throws(
    () =>
      loadExecutionSchedulerConfig({
        MAX_QUEUE_WAIT_MS: "2147483648",
      }),
    /MAX_QUEUE_WAIT_MS/,
  );
});
