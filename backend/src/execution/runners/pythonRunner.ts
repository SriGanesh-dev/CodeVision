import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { chmod, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  MAX_EXECUTION_STDERR_BYTES,
  MAX_EXECUTION_STDOUT_BYTES,
} from "../executionLimits.js";
import { DOCKER_IMAGES } from "./dockerImages.js";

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
const CREATE_TIMEOUT_MS = 30_000;
const DOCKER_CHECK_TIMEOUT_MS = 15_000;

const MAX_OUTPUT_BYTES = Math.max(
  MAX_EXECUTION_STDOUT_BYTES,
  MAX_EXECUTION_STDERR_BYTES
);
const DOCKER_IMAGE = DOCKER_IMAGES.python;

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

export interface DockerReadiness {
  dockerAvailable: boolean;
  images: {
    python: boolean;
    java: boolean;
    c: boolean;
  };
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

export async function inspectDockerReadiness(
  runCommand: (
    args: string[],
    timeoutMs: number,
  ) => Promise<CommandResult> = runDockerCommand,
): Promise<DockerReadiness> {
  const unavailable: DockerReadiness = {
    dockerAvailable: false,
    images: { python: false, java: false, c: false },
  };
  const dockerInfo = await runCommand(
    ["info", "--format", "{{.ServerVersion}}"],
    DOCKER_CHECK_TIMEOUT_MS,
  );
  if (dockerInfo.spawnError || dockerInfo.exitCode !== 0) return unavailable;

  const inspectImage = async (image: string) => {
    const result = await runCommand(
      ["image", "inspect", image],
      DOCKER_CHECK_TIMEOUT_MS,
    );
    return !result.spawnError && result.exitCode === 0;
  };
  const [python, java, c] = await Promise.all([
    inspectImage(DOCKER_IMAGES.python),
    inspectImage(DOCKER_IMAGES.java),
    inspectImage(DOCKER_IMAGES.c),
  ]);
  return {
    dockerAvailable: true,
    images: { python, java, c },
  };
}

export function appendCapped(
  current: Buffer,
  chunk: Buffer,
  maxBytes = MAX_OUTPUT_BYTES
): {
  buffer: Buffer<ArrayBufferLike>;
  exceeded: boolean;
} {
  const append = capOutputChunk(current.length, chunk, maxBytes);
  if (append.buffer.length === 0) {
    return { buffer: current, exceeded: append.exceeded };
  }
  return {
    buffer: Buffer.concat([current, append.buffer]),
    exceeded: append.exceeded,
  };
}

function capOutputChunk(
  currentLength: number,
  chunk: Buffer,
  maxBytes: number
): { buffer: Buffer; exceeded: boolean } {
  if (currentLength >= maxBytes) {
    return { buffer: Buffer.alloc(0), exceeded: true };
  }

  const remaining = maxBytes - currentLength;
  if (chunk.length > remaining) {
    return {
      buffer: chunk.subarray(0, remaining),
      exceeded: true,
    };
  }

  return { buffer: chunk, exceeded: false };
}

export function decodeUtf8Buffer(buffer: Buffer): string {
  let end = buffer.length;
  let continuationBytes = 0;
  while (
    end > 0 &&
    (buffer[end - 1]! & 0b1100_0000) === 0b1000_0000 &&
    continuationBytes < 3
  ) {
    continuationBytes += 1;
    end -= 1;
  }

  if (end === 0) {
    return buffer.toString("utf8");
  }

  if (end > 0) {
    const lead = buffer[end - 1]!;
    const expectedContinuationBytes =
      lead >= 0xf0 && lead <= 0xf4
        ? 3
        : lead >= 0xe0 && lead <= 0xef
          ? 2
          : lead >= 0xc2 && lead <= 0xdf
            ? 1
            : 0;
    if (expectedContinuationBytes > continuationBytes) {
      return buffer.subarray(0, end - 1).toString("utf8");
    }
  }

  return buffer.toString("utf8");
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
  onLifecycle: (lifecycle: PythonLifecycle) => void = () => undefined,
  maxOutputBytes?: number,
  onProcess: (child: ChildProcess) => void = () => undefined
): Promise<PythonRunResult> {
  const outputOverride =
    maxOutputBytes !== undefined && Number.isFinite(maxOutputBytes)
      ? Math.max(0, Math.floor(maxOutputBytes))
      : undefined;
  const stdoutLimit = outputOverride ?? MAX_EXECUTION_STDOUT_BYTES;
  const stderrLimit = outputOverride ?? MAX_EXECUTION_STDERR_BYTES;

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
    await chmod(directory, 0o711);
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
      onProcess(child);

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        void cleanup();
      }, TIMEOUT_MS);

      child.stdout?.on("data", (chunk: Buffer) => {
        if (outputExceeded || settled) return;
        const append = capOutputChunk(stdoutBytes, chunk, stdoutLimit);
        if (append.buffer.length > 0) stdoutChunks.push(append.buffer);
        stdoutBytes += append.buffer.length;
        if (append.exceeded) {
          outputExceeded = true;
          void cleanup();
        }
      });

      child.stderr?.on("data", (chunk: Buffer) => {
        if (outputExceeded || settled) return;
        const append = capOutputChunk(stderrBytes, chunk, stderrLimit);
        if (append.buffer.length > 0) stderrChunks.push(append.buffer);
        stderrBytes += append.buffer.length;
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
            stdout: decodeUtf8Buffer(Buffer.concat(stdoutChunks, stdoutBytes)),
            stderr: decodeUtf8Buffer(Buffer.concat(stderrChunks, stderrBytes)).replaceAll(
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
    finished = true;
    await rm(directory, { recursive: true, force: true });
  }
}
