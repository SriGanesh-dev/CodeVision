import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

import {
  appendCapped,
  createContainerName,
  decodeUtf8Buffer,
  inspectDockerReadiness,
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

test("keeps complete UTF-8 characters at output boundaries", () => {
  const unicode = Buffer.from("😀");
  const exact = appendCapped(Buffer.alloc(0), unicode, 4);
  assert.equal(exact.exceeded, false);
  assert.equal(decodeUtf8Buffer(exact.buffer), "😀");

  const truncated = appendCapped(Buffer.alloc(0), unicode, 3);
  assert.equal(truncated.exceeded, true);
  assert.equal(truncated.buffer.length, 3);
  assert.equal(decodeUtf8Buffer(truncated.buffer), "");

  const mixed = appendCapped(Buffer.alloc(0), Buffer.from("a😀"), 4);
  assert.equal(decodeUtf8Buffer(mixed.buffer), "a");
});

test("detects Docker daemon and image availability", (t) => {
  if (!dockerAvailable || !dockerImageAvailable) {
    t.skip("Docker daemon or visualize-python image is unavailable");
    return;
  }
  assert.equal(dockerInfo.status, 0);
  assert.equal(dockerImageInfo.status, 0);
});

test("creates unique container names", () => {
  assert.notEqual(createContainerName(), createContainerName());
});

test("reports required runtime images when Docker is available", async () => {
  const calls: { args: string[]; timeoutMs: number }[] = [];
  const readiness = await inspectDockerReadiness(async (args, timeoutMs) => {
    calls.push({ args, timeoutMs });
    return {
      stdout: "available",
      stderr: "",
      exitCode: args[2] === "visualize-java" ? 1 : 0,
      spawnError: null,
    };
  });

  assert.deepEqual(readiness, {
    dockerAvailable: true,
    images: { python: true, java: false, c: true },
  });
  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ timeoutMs }) => timeoutMs === DOCKER_CHECK_TIMEOUT_MS));
});

test("does not inspect images when Docker is unavailable", async () => {
  const calls: string[][] = [];
  const readiness = await inspectDockerReadiness(async (args) => {
    calls.push(args);
    return {
      stdout: "",
      stderr: "daemon unavailable",
      exitCode: 1,
      spawnError: null,
    };
  });

  assert.deepEqual(readiness, {
    dockerAvailable: false,
    images: { python: false, java: false, c: false },
  });
  assert.deepEqual(calls, [["info", "--format", "{{.ServerVersion}}"]]);
});

test("returns valid Unicode when output overflows at a UTF-8 boundary", async (t) => {
  if (!requireDocker()) {
    t.skip("Docker or the visualize-python image is unavailable");
    return;
  }
  const result = await runPython(
    'print("😀"); print("extra")',
    "",
    createContainerName(),
    undefined,
    5
  );
  assert.equal(result.outputExceeded, true);
  assert.equal(result.stdout, "😀\n");
});

test("non-root container reads the mounted source and executes Python", async (t) => {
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
