import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

import {
  appendCapped,
  createContainerName,
  runPython,
  type PythonLifecycle,
} from "./pythonRunner.js";

const DOCKER_CHECK_TIMEOUT_MS = 15_000;

const dockerInfo = spawnSync("docker", ["info"], {
  encoding: "utf8",
  timeout: DOCKER_CHECK_TIMEOUT_MS,
});
const dockerAvailable = dockerInfo.status === 0;

const dockerImageInfo = spawnSync(
  "docker",
  ["image", "inspect", "visualize-python"],
  {
    encoding: "utf8",
    timeout: DOCKER_CHECK_TIMEOUT_MS,
  }
);
const dockerImageAvailable = dockerImageInfo.status === 0;

if (!dockerAvailable) {
  console.error("[Test Docker Detection] Docker Engine is unavailable.", {
    status: dockerInfo.status,
    signal: dockerInfo.signal,
    error: dockerInfo.error?.message,
    stderr: dockerInfo.stderr?.trim(),
  });
}

if (dockerAvailable && !dockerImageAvailable) {
  console.error(
    "[Test Docker Detection] Docker image 'visualize-python' is unavailable.",
    {
      status: dockerImageInfo.status,
      signal: dockerImageInfo.signal,
      error: dockerImageInfo.error?.message,
      stderr: dockerImageInfo.stderr?.trim(),
    }
  );
}

function requireDocker() {
  if (!dockerAvailable) {
    return false;
  }
  return dockerImageAvailable;
}

test("enforces stdout and stderr byte limits while streaming", () => {
  const result = appendCapped(Buffer.alloc(19_999), Buffer.from("ab"));
  assert.equal(result.exceeded, true);
  assert.equal(result.buffer.length, 20_000);
});

test("creates unique container names", () => {
  assert.notEqual(createContainerName(), createContainerName());
});

test("normal Python execution", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    'print("hello")',
    "",
    createContainerName(),
    () => undefined
  );
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout, "hello\n");
});

test("multiple stdin inputs", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    'print(input()); print(input())',
    "first\nsecond\n",
    createContainerName(),
    () => undefined
  );
  assert.equal(result.stdout, "first\nsecond\n");
});

test("Python syntax error", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    "if True print('bad')",
    "",
    createContainerName(),
    () => undefined
  );
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /SyntaxError/);
});

test("Python runtime exception", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    "raise RuntimeError('test error')",
    "",
    createContainerName(),
    () => undefined
  );
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /RuntimeError: test error/);
});

test("infinite loop timeout", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    "while True: pass",
    "",
    createContainerName(),
    () => undefined
  );
  assert.equal(result.timedOut, true);
  assert.equal(result.canceled, false);
});

test("manual cancellation during execution", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  let lifecycle: PythonLifecycle | undefined;
  const promise = runPython(
    "while True: pass",
    "",
    createContainerName(),
    (registered) => {
      lifecycle = registered;
    }
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(lifecycle);
  await lifecycle.cancel();
  const result = await promise;
  assert.equal(result.canceled, true);
});

test("cancellation before container startup", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  let lifecycle: PythonLifecycle | undefined;
  const promise = runPython(
    'print("must not run")',
    "",
    createContainerName(),
    (registered) => {
      lifecycle = registered;
      void lifecycle.cancel();
    }
  );
  const result = await promise;
  assert.equal(result.canceled, true);
  assert.equal(result.stdout, "");
});

test("excessive stdout terminates execution", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    'print("x" * 50000)',
    "",
    createContainerName(),
    () => undefined
  );
  assert.equal(result.outputExceeded, true);
});

test("excessive stderr terminates execution", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    'import sys\nsys.stderr.write("x" * 50000)',
    "",
    createContainerName(),
    () => undefined
  );
  assert.equal(result.outputExceeded, true);
});
