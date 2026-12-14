
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export interface PythonRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
}

const TIMEOUT_MS = 10_000;
const MAX_OUTPUT_LENGTH = 20_000;
const DOCKER_IMAGE = "visualize-python";

export function createContainerName(): string {
  return `visualize-python-${Date.now()}-${Math.floor(
    Math.random() * 1_000_000
  )}`;
}

export function stopContainer(containerName: string): Promise<void> {
  return new Promise((resolve) => {
    const process = spawn("docker", ["stop", containerName], {
      stdio: "ignore",
    });

    process.on("error", () => resolve());
    process.on("close", () => resolve());
  });
}

export async function runPython(
  code: string,
  input: string,
  containerName: string,
  onProcess: (child: ChildProcess) => void,
  maxOutputLength = MAX_OUTPUT_LENGTH,
): Promise<PythonRunResult> {
  const directory = await mkdtemp(
    path.join(tmpdir(), "visualize-python-")
  );

  try {
    const sourcePath = path.join(directory, "main.py");

    await writeFile(sourcePath, code, {
      encoding: "utf8",
      mode: 0o444,
    });

    const args = [
      "run",
      "-i",
      "--rm",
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

    return await new Promise<PythonRunResult>((resolve, reject) => {
      const child = spawn("docker", args, {
        stdio: ["pipe", "pipe", "pipe"],
      });

      onProcess(child);

      let stdout = "";
      let stderr = "";
      let timedOut = false;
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
        timedOut = true;
        void stopRunningContainer();
      }, TIMEOUT_MS);

      child.stdout?.on("data", (chunk: Buffer) => {
        if (stdout.length < MAX_OUTPUT_LENGTH) {
          stdout += chunk.toString();
        }
      });

      child.stderr?.on("data", (chunk: Buffer) => {
        if (stderr.length < MAX_OUTPUT_LENGTH) {
          stderr += chunk.toString();
        }
      });

      child.on("error", (error) => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        reject(
          new Error(
            `Docker could not start. Check that Docker Desktop is running. ${error.message}`
          )
        );
      });

      child.on("close", (code) => {
        finish({
          stdout,
          stderr,
          exitCode: code,
          timedOut,
        });
      });

      child.stdin?.end(input);
    });
  } finally {
    await rm(directory, {
      recursive: true,
      force: true,
    });
  }
}
