import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

import {
  buildPythonRuntimeTrace,
  stopPythonRuntimeTrace,
} from './runtimeTraceService.js';

const dockerInfo = spawnSync('docker', ['info'], { timeout: 15_000 });
const dockerAvailable = dockerInfo.status === 0;
const imageInfo = dockerAvailable
  ? spawnSync('docker', ['image', 'inspect', 'visualize-python'], {
      timeout: 15_000,
    })
  : null;
const imageAvailable = imageInfo?.status === 0;

function skipIfDockerUnavailable(context: test.TestContext): boolean {
  if (dockerAvailable && imageAvailable) return false;
  context.skip('Docker daemon or visualize-python image is unavailable');
  return true;
}

test('Python runtime trace executes through the shared scheduler', async (t) => {
  if (skipIfDockerUnavailable(t)) return;
  const trace = await buildPythonRuntimeTrace('value = 7\nprint(value)');

  assert.equal(trace.status, 'completed');
  assert.equal(trace.analysisMode, 'runtime');
  assert.equal(trace.output, '7\n');
  assert.ok(trace.events.some(
    (event) =>
      event.eventType === 'variable_declared' &&
      event.data.variable.name === 'value',
  ));
});

test('queued or starting Python traces can be canceled before container startup', async (t) => {
  if (skipIfDockerUnavailable(t)) return;
  const executionId = randomUUID();
  const tracePromise = buildPythonRuntimeTrace(
    'while True:\n    pass',
    executionId,
  );

  assert.equal(await stopPythonRuntimeTrace(executionId), true);
  const trace = await tracePromise;
  assert.equal(trace.status, 'stopped');
  assert.equal(trace.error, null);
});
