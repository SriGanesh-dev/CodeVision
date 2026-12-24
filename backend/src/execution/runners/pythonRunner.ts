import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export interface PythonRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  outputExceeded: boolean;
  canceled: boolean;
}

export interface PythonLifecycle {
  cancel(): Promise<boolean>;
  isFinished(): boolean;
}

export class DockerExecutionError extends Error {
  constructor(public readonly publicMessage: string) {
    super(publicMessage);
  }
}

const TIMEOUT_MS = 10_000;
const OPERATION_TIMEOUT_MS = 5_000;
const CREATE_TIMEOUT_MS = 10_000;

// This is a byte limit, not a UTF-16 code-unit limit.
const MAX_OUTPUT_BYTES = 20_000;
const DOCKER_IMAGE = "visualize-python";

export function createContainerName(): string {
  return `visualize-python-${Date.now()}-${Math.floor(
    Math.random() * 1_000_000
  )}`;
}

interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  spawnError: Error | null;
}

function runDockerCommand(
  args: string[],
  timeoutMs: number
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      resolve({
        stdout: "",
        stderr: "Docker operation timed out.",
        exitCode: null,
        spawnError: new Error("Docker operation timed out."),
      });
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdout.length < 8_000) {
        stdout = Buffer.concat([
          stdout,
          chunk.subarray(0, 8_000 - stdout.length),
        ]);
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < 8_000) {
        stderr = Buffer.concat([
          stderr,
          chunk.subarray(0, 8_000 - stderr.length),
        ]);
      }
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: "",
        stderr: "",
        exitCode: null,
        spawnError: error,
      });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: stdout.toString("utf8"),
        stderr: stderr.toString("utf8"),
        exitCode: code,
        spawnError: null,
      });
    });
  });
}

export function appendCapped(current: Buffer, chunk: Buffer): {
  buffer: Buffer<ArrayBufferLike>;
  exceeded: boolean;
} {
  if (current.length >= MAX_OUTPUT_BYTES) {
    return { buffer: current, exceeded: true };
  }

  const remaining = MAX_OUTPUT_BYTES - current.length;
  if (chunk.length > remaining) {
    return {
      buffer: Buffer.concat([current, chunk.subarray(0, remaining)]),
      exceeded: true,
    };
  }

  return {
    buffer: Buffer.concat([current, chunk]),
    exceeded: false,
  };
}

export async function stopContainer(containerName: string): Promise<void> {
  const stopResult = await runDockerCommand(
    ["stop", "--time", "2", containerName],
    OPERATION_TIMEOUT_MS
  );
  if (
    stopResult.spawnError ||
    (stopResult.exitCode !== 0 && !/no such container/i.test(stopResult.stderr))
  ) {
    console.error(
      `[Docker] Stop failed or timed out for container ${containerName}`,
      {
        exitCode: stopResult.exitCode,
        spawnError: stopResult.spawnError?.message,
      }
    );
  }

  const removeResult = await runDockerCommand(
    ["rm", "-f", containerName],
    OPERATION_TIMEOUT_MS
  );
  if (
    removeResult.spawnError ||
    (removeResult.exitCode !== 0 && !/no such container/i.test(removeResult.stderr))
  ) {
    console.error(
      `[Docker] Remove failed or timed out for container ${containerName}`,
      {
        exitCode: removeResult.exitCode,
        spawnError: removeResult.spawnError?.message,
      }
    );
  }
}

function isDockerUnavailable(error: Error | null): boolean {
  if (!error) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || /docker desktop|daemon|pipe/i.test(error.message);
}

function logDockerDiagnostic(
  operation: string,
  containerName: string,
  result: CommandResult
): void {
  console.error(`[Docker] ${operation} failed for container ${containerName}`, {
    exitCode: result.exitCode,
    spawnError: result.spawnError?.message,
    stderr: result.stderr,
  });
}

export async function runPython(
  code: string,
  input: string,
  containerName: string,
  onProcess: (child: ChildProcess) => void,
  maxOutputLength = MAX_OUTPUT_LENGTH,
  onLifecycle: (lifecycle: PythonLifecycle) => void
): Promise<PythonRunResult> {
  const directory = await mkdtemp(
    path.join(tmpdir(), "visualize-python-")
  );

  let cancelRequested = false;
  let manualCanceled = false;
  let timedOut = false;
  let outputExceeded = false;
  let finished = false;
  let containerCreated = false;
  let cancelInProgress: Promise<boolean> | null = null;
  let cleanupPromise: Promise<void> | null = null;

  const cleanup = (): Promise<void> => {
    if (!containerCreated) {
      return Promise.resolve();
    }
    if (!cleanupPromise) {
      cleanupPromise = stopContainer(containerName).catch((error) => {
        console.error(
          `[Docker] Cleanup failed for container ${containerName}`,
          error instanceof Error ? error.message : "Unknown cleanup error"
        );
      });
    }
    return cleanupPromise;
  };

  const lifecycle: PythonLifecycle = {
    cancel: async () => {
      if (finished || timedOut || outputExceeded) return false;
      if (cancelInProgress) return cancelInProgress;

      cancelInProgress = (async () => {
        if (!manualCanceled) {
          manualCanceled = true;
          cancelRequested = true;
        }
        await cleanup();
        return true;
      })();

      return cancelInProgress;
    },
    isFinished: () => finished,
  };

  try {
    const sourcePath = path.join(directory, "main.py");

    await writeFile(sourcePath, code, {
      encoding: "utf8",
      mode: 0o444,
    });

    onLifecycle(lifecycle);

    if (cancelRequested) {
      finished = true;
      return {
        stdout: "",
        stderr: "",
        exitCode: null,
        timedOut: false,
        outputExceeded: false,
        canceled: true,
      };
    }

    const createArgs = [
      "create",
      "-i",
      "--name", containerName,
      "--network", "none",
      "--memory", "128m",
      "--memory-swap", "128m",
      "--cpus", "0.5",
      "--pids-limit", "64",
      "--read-only",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--user", "10001:10001",
      "--tmpfs", "/tmp:rw,nosuid,nodev,size=32m",
      "--mount",
      `type=bind,source=${directory},target=/workspace,readonly`,
      DOCKER_IMAGE,
      "python",
      "-I",
      "/workspace/main.py",
    ];

    const createResult = await runDockerCommand(
      createArgs,
      CREATE_TIMEOUT_MS
    );

    if (createResult.exitCode === 0) {
      containerCreated = true;
    }

    if (cancelRequested) {
      await cleanup();
      finished = true;
      return {
        stdout: "",
        stderr: "",
        exitCode: null,
        timedOut: false,
        outputExceeded: false,
        canceled: true,
      };
    }

    if (createResult.spawnError || createResult.exitCode !== 0) {
      if (isDockerUnavailable(createResult.spawnError)) {
        throw new DockerExecutionError("Docker is unavailable.");
      }
      if (/no such image|image .* not found|could not find/i.test(createResult.stderr)) {
        logDockerDiagnostic("create", containerName, createResult);
        throw new DockerExecutionError("Python Docker image is missing.");
      }
      logDockerDiagnostic("create", containerName, createResult);
      throw new DockerExecutionError("Could not create the Python container.");
    }

    const inspectResult = await runDockerCommand(
      ["inspect", "--format", "{{.Id}}", containerName],
      OPERATION_TIMEOUT_MS
    );
    if (
      inspectResult.spawnError ||
      inspectResult.exitCode !== 0 ||
      !inspectResult.stdout.trim()
    ) {
      logDockerDiagnostic("inspect", containerName, inspectResult);
      await cleanup();
      if (cancelRequested) {
        finished = true;
        return {
          stdout: "",
          stderr: "",
          exitCode: null,
          timedOut: false,
          outputExceeded: false,
          canceled: true,
        };
      }
      throw new DockerExecutionError("Could not confirm the Python container.");
    }

    if (cancelRequested) {
      await cleanup();
      finished = true;
      return {
        stdout: "",
        stderr: "",
        exitCode: null,
        timedOut: false,
        outputExceeded: false,
        canceled: manualCanceled,
      };
    }

    return await new Promise<PythonRunResult>((resolve, reject) => {
      const child = spawn("docker", ["start", "-ai", containerName], {
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      let stderr: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      let settled = false;
      let stopping = false;

      const finish = (result: PythonRunResult) => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        resolve({
          ...result,
          stdout: result.stdout.slice(0, maxOutputLength),
          stderr: result.stderr.slice(0, maxOutputLength),
        });
      };

      const stopRunningContainer = async () => {
        if (stopping || settled) return;

        stopping = true;

        // Stop the actual container, not only the Docker CLI.
        await stopContainer(containerName);
      };

      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        void cleanup();
      }, TIMEOUT_MS);

      child.stdout?.on("data", (chunk: Buffer) => {
        if (outputExceeded || settled) return;
        const append = appendCapped(stdout, chunk);
        stdout = append.buffer;
        if (append.exceeded) {
          outputExceeded = true;
          void cleanup();
        }
      });

      child.stderr?.on("data", (chunk: Buffer) => {
        if (outputExceeded || settled) return;
        const append = appendCapped(stderr, chunk);
        stderr = append.buffer;
        if (append.exceeded) {
          outputExceeded = true;
          void cleanup();
        }
      });

      child.on("error", (error) => {
        if (settled) return;
        settled = true;
        finished = true;
        clearTimeout(timer);

        void cleanup().finally(() => {
          reject(
            isDockerUnavailable(error)
              ? new DockerExecutionError("Docker is unavailable.")
              : new DockerExecutionError("Could not start Python execution.")
          );
        });
      });

      child.on("close", (code) => {
        if (settled) return;
        settled = true;
        finished = true;
        clearTimeout(timer);

        void cleanup().then(() => {
          if (
            !timedOut &&
            !outputExceeded &&
            !manualCanceled &&
            (code === null || code === 125 || code === 126 || code === 127)
          ) {
            reject(
              new DockerExecutionError(
                code === null
                  ? "Docker execution terminated unexpectedly."
                  : "Could not start Python execution."
              )
            );
            return;
          }

          resolve({
            stdout: stdout.toString("utf8"),
            stderr: stderr.toString("utf8").replaceAll(
              "/workspace/main.py",
              "main.py"
            ),
            exitCode: code,
            timedOut,
            outputExceeded,
            canceled: manualCanceled,
          });
        });
      });

      child.stdin?.end(input);
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
