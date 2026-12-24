import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  MAX_EXECUTION_STDOUT_BYTES,
  MAX_TRACE_STREAM_BYTES,
} from '../executionLimits.js';
import { decodeUtf8Buffer, DockerExecutionError, stopContainer } from './pythonRunner.js';

const EXECUTION_TIMEOUT_MS = 10_000;
const CREATE_TIMEOUT_MS = 30_000;

export interface CompiledProgramResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  outputExceeded: boolean;
  canceled: boolean;
}

export interface CompiledProgramLifecycle {
  cancel(): Promise<boolean>;
  isFinished(): boolean;
}

export interface CompiledProgramConfig {
  language: 'java' | 'c';
  image: string;
  files: Record<string, string>;
  allowDebugger: boolean;
  input?: string;
}

interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  spawnError: Error | null;
}

function capChunk(current: number, chunk: Buffer, limit: number): {
  data: Buffer;
  exceeded: boolean;
} {
  if (current >= limit) return { data: Buffer.alloc(0), exceeded: true };
  const remaining = limit - current;
  return chunk.length > remaining
    ? { data: chunk.subarray(0, remaining), exceeded: true }
    : { data: chunk, exceeded: false };
}

function validateFiles(files: Record<string, string>): void {
  for (const name of Object.keys(files)) {
    if (!/^[A-Za-z0-9_.-]+$/.test(name) || name === '.' || name === '..') {
      throw new TypeError('Runtime helper filenames must be simple file names.');
    }
  }
}

function createContainerName(language: string): string {
  return `visualize-${language}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

export async function runCompiledProgram(
  config: CompiledProgramConfig,
  onLifecycle: (lifecycle: CompiledProgramLifecycle) => void = () => undefined,
): Promise<CompiledProgramResult> {
  validateFiles(config.files);
  const directory = await mkdtemp(path.join(tmpdir(), `visualize-${config.language}-`));
  const containerName = createContainerName(config.language);
  let containerCreated = false;
  let finished = false;
  let cancelRequested = false;
  let timedOut = false;
  let outputExceeded = false;
  let createProcess: ChildProcess | undefined;
  let cleanupPromise: Promise<void> | undefined;

  const cleanup = (): Promise<void> => {
    if (!containerCreated) return Promise.resolve();
    cleanupPromise ??= stopContainer(containerName);
    return cleanupPromise;
  };

  const lifecycle: CompiledProgramLifecycle = {
    cancel: async () => {
      if (finished || timedOut || outputExceeded) return false;
      cancelRequested = true;
      createProcess?.kill('SIGKILL');
      await cleanup();
      return true;
    },
    isFinished: () => finished,
  };

  try {
    await chmod(directory, 0o711);
    for (const [name, contents] of Object.entries(config.files)) {
      await writeFile(path.join(directory, name), contents, {
        encoding: 'utf8',
        mode: 0o444,
      });
    }
    onLifecycle(lifecycle);

    const createArgs = [
      'create',
      '-i',
      '--name',
      containerName,
      '--network',
      'none',
      '--memory',
      '256m',
      '--memory-swap',
      '256m',
      '--cpus',
      '1',
      '--pids-limit',
      '64',
      '--read-only',
      '--cap-drop',
      'ALL',
      '--security-opt',
      'no-new-privileges',
      ...(config.allowDebugger
        ? ['--cap-add=SYS_PTRACE']
        : []),
      '--user',
      '10001:10001',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev,exec,size=128m',
      '--mount',
      `type=bind,source=${directory},target=/workspace,readonly`,
      config.image,
      '/bin/sh',
      '/workspace/run.sh',
    ];

    const createResult = await new Promise<CommandResult>((resolve) => {
      const child = spawn('docker', createArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
      createProcess = child;
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        resolve({
          stdout: '',
          stderr: 'Docker container creation timed out.',
          exitCode: null,
          spawnError: new Error('Docker container creation timed out.'),
        });
      }, CREATE_TIMEOUT_MS);
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout = (stdout + chunk.toString('utf8')).slice(0, 8_000);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(0, 8_000);
      });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: '', stderr: '', exitCode: null, spawnError: error });
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout, stderr, exitCode: code, spawnError: null });
      });
    });
    createProcess = undefined;
    containerCreated = createResult.exitCode === 0;

    if (cancelRequested) {
      await cleanup();
      return {
        stdout: '',
        stderr: '',
        exitCode: null,
        timedOut: false,
        outputExceeded: false,
        canceled: true,
      };
    }
    if (createResult.spawnError || !containerCreated) {
      if ((createResult.spawnError as NodeJS.ErrnoException | null)?.code === 'ENOENT') {
        throw new DockerExecutionError('Docker is unavailable.');
      }
      if (/no such image|image .* not found|could not find/i.test(createResult.stderr)) {
        throw new DockerExecutionError(`${config.language.toUpperCase()} Docker image is missing.`);
      }
      console.error(`[Docker] Could not create ${config.language} runtime container.`, {
        exitCode: createResult.exitCode,
        stderr: createResult.stderr,
        spawnError: createResult.spawnError?.message,
      });
      throw new DockerExecutionError(`Could not create the ${config.language.toUpperCase()} container.`);
    }

    return await new Promise<CompiledProgramResult>((resolve, reject) => {
      const child = spawn('docker', ['start', '-ai', containerName], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        void cleanup();
      }, EXECUTION_TIMEOUT_MS);

      const collect = (target: Buffer[], chunk: Buffer, current: number, limit: number) => {
        const append = capChunk(current, chunk, limit);
        if (append.data.length > 0) target.push(append.data);
        if (append.exceeded) outputExceeded = true;
        return current + append.data.length;
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        if (settled || outputExceeded) return;
        stdoutBytes = collect(stdoutChunks, chunk, stdoutBytes, MAX_EXECUTION_STDOUT_BYTES);
        if (outputExceeded) void cleanup();
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        if (settled || outputExceeded) return;
        stderrBytes = collect(stderrChunks, chunk, stderrBytes, MAX_TRACE_STREAM_BYTES);
        if (outputExceeded) void cleanup();
      });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        finished = true;
        clearTimeout(timer);
        void cleanup().finally(() => {
          reject(
            (error as NodeJS.ErrnoException).code === 'ENOENT'
              ? new DockerExecutionError('Docker is unavailable.')
              : new DockerExecutionError(`Could not start ${config.language.toUpperCase()} execution.`),
          );
        });
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        finished = true;
        clearTimeout(timer);
        void cleanup().then(() => {
          if (
            !timedOut &&
            !outputExceeded &&
            !cancelRequested &&
            (code === null || code === 125 || code === 126 || code === 127)
          ) {
            reject(new DockerExecutionError(`${config.language.toUpperCase()} execution terminated unexpectedly.`));
            return;
          }
          resolve({
            stdout: decodeUtf8Buffer(Buffer.concat(stdoutChunks, stdoutBytes)),
            stderr: decodeUtf8Buffer(Buffer.concat(stderrChunks, stderrBytes)),
            exitCode: code,
            timedOut,
            outputExceeded,
            canceled: cancelRequested,
          });
        });
      });
      child.stdin?.end(config.input ?? '');
    });
  } finally {
    finished = true;
    await rm(directory, { recursive: true, force: true });
  }
}
