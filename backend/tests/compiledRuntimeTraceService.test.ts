import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { convertTraceEvents } from '../../Frontend/src/traceToSteps.js';
import { STARTER_CODE } from '../../Frontend/src/codeExamples.js';
import { buildCompiledRuntimeTrace } from '../src/tracing/compiledRuntimeTraceService.js';

const dockerAvailable = spawnSync('docker', ['info'], { timeout: 15_000 }).status === 0;
const javaImageAvailable =
  dockerAvailable && spawnSync('docker', ['image', 'inspect', 'visualize-java']).status === 0;
const cImageAvailable =
  dockerAvailable && spawnSync('docker', ['image', 'inspect', 'visualize-c']).status === 0;

test('Java trace compiles, accepts input, and records executed loop values', async (context) => {
  if (!javaImageAvailable) {
    context.skip('Docker daemon or visualize-java image is unavailable');
    return;
  }

  const code = [
    'import java.util.Scanner;',
    'public class Main {',
    '  public static void main(String[] args) {',
    '    Scanner input = new Scanner(System.in);',
    '    int count = input.nextInt();',
    '    int total = 0;',
    '    for (int i = 0; i < count; i++) {',
    '      total += i;',
    '    }',
    '    TreeNode root = new TreeNode(total);',
    '    root.left = new TreeNode(2);',
    '    root.right = new TreeNode(3);',
    '    System.out.println(total);',
    '  }',
    '}',
    'class TreeNode {',
    '  int value;',
    '  TreeNode left;',
    '  TreeNode right;',
    '  TreeNode(int value) { this.value = value; }',
    '}',
  ].join('\n');
  const result = await buildCompiledRuntimeTrace(code, 'java', randomUUID(), '4\n');

  assert.equal(result.status, 'completed', result.error ?? 'Java trace did not complete');
  assert.equal(result.analysisMode, 'runtime');
  assert.equal(result.output, '6\n');
  assert.ok(result.events.some((event) => event.eventType === 'program_completed'));
  assert.ok(
    result.events.filter((event) => event.eventType === 'line_executed' && event.source?.line === 7)
      .length > 1,
  );
  assert.ok(
    result.events.some(
      (event) =>
        event.eventType === 'variable_updated' &&
        event.data.variable.name === 'total' &&
        event.data.variable.value === 6,
    ),
  );
  const steps = convertTraceEvents(result.events, code, 'java', 'runtime');
  const tree = steps.at(-1)?.dataStructures.trees[0]?.visualization;
  assert.equal(tree?.kind, 'tree');
  if (tree?.kind === 'tree') {
    assert.equal(tree.root?.value, 6);
    assert.deepEqual(tree.root?.children.map((node) => node.value), [2, 3]);
  }
});

test('C trace compiles, accepts input, and records executed loop values', async (context) => {
  if (!cImageAvailable) {
    context.skip('Docker daemon or visualize-c image is unavailable');
    return;
  }

  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int count = 0;',
    '  scanf("%d", &count);',
    '  int total = 0;',
    '  for (int i = 0; i < count; i++) {',
    '    total += i;',
    '  }',
    '  printf("%d\\n", total);',
    '  return 0;',
    '}',
  ].join('\n');
  const result = await buildCompiledRuntimeTrace(code, 'c', randomUUID(), '4\n');

  assert.equal(result.status, 'completed', result.error ?? 'C trace did not complete');
  assert.equal(result.analysisMode, 'runtime');
  assert.equal(result.output, '6\n');
  assert.ok(result.events.some((event) => event.eventType === 'program_completed'));
  assert.ok(
    result.events.filter((event) => event.eventType === 'line_executed' && event.source?.line === 6)
      .length > 1,
  );
  assert.ok(
    result.events.some(
      (event) =>
        event.eventType === 'variable_updated' &&
        event.data.variable.name === 'total' &&
        event.data.variable.value === 6,
    ),
  );
});

test('default C starter compiles and runs', async (context) => {
  if (!cImageAvailable) {
    context.skip('Docker daemon or visualize-c image is unavailable');
    return;
  }

  const result = await buildCompiledRuntimeTrace(STARTER_CODE.C, 'c', randomUUID());
  assert.equal(result.status, 'completed', result.error ?? 'C starter did not complete');
  assert.equal(result.output, '3\n');
});
