import assert from 'node:assert/strict';
import test from 'node:test';

import {
  convertTraceEvents,
  type TraceEvent,
} from '../../Frontend/src/traceToSteps.js';
import { buildStaticTrace } from '../src/tracing/traceService.js';

function createPythonEvents(
  code: string,
  variablesByLine: Map<number, Array<{ name: string; value: unknown; scopeId?: string }>>,
): TraceEvent[] {
  const events: TraceEvent[] = [];
  let step = 1;

  code.split(/\r?\n/).forEach((source, index) => {
    const line = index + 1;
    events.push({
      step: step++,
      source: { line },
      eventType: 'line_executed',
      data: { code: source },
    });

    for (const variable of variablesByLine.get(line) ?? []) {
      events.push({
        step: step++,
        source: { line },
        eventType: 'variable_updated',
        data: { variable },
      });
    }
  });

  return events;
}

function pythonSnapshot(
  code: string,
  variablesByLine: Map<number, Array<{ name: string; value: unknown; scopeId?: string }>>,
) {
  const steps = convertTraceEvents(
    createPythonEvents(code, variablesByLine),
    code,
    'python',
    'runtime',
  );
  const finalStep = steps.at(-1);
  assert.ok(finalStep);
  return finalStep;
}

function staticSnapshot(code: string, language: 'java' | 'c') {
  const trace = buildStaticTrace(code, language, `visual-${language}`);
  assert.equal(trace.status, 'completed');
  const steps = convertTraceEvents(trace.events, code, language, 'static');
  const finalStep = steps.at(-1);
  assert.ok(finalStep);
  return finalStep;
}

function runtimeSnapshot(code: string, name: string, value: unknown) {
  const steps = convertTraceEvents(
    [
      {
        step: 1,
        source: { line: 1 },
        eventType: 'line_executed',
        data: { code: code.split(/\r?\n/)[0] ?? '' },
      },
      {
        step: 2,
        source: { line: 1 },
        eventType: 'variable_declared',
        data: { variable: { name, value, scopeId: '<module>' } },
      },
    ],
    code,
    'java',
    'runtime',
  );
  const lastStep = steps.at(-1);
  assert.ok(lastStep);
  return lastStep;
}

test('Python append-only list named stack is visualized as a stack', () => {
  const code = 'stack = []\nstack.append(10)\nstack.append(20)';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'stack', value: { type: 'array', items: [] }, scopeId: '<module>' }]],
      [2, [{ name: 'stack', value: { type: 'array', items: [10] }, scopeId: '<module>' }]],
      [3, [{ name: 'stack', value: { type: 'array', items: [10, 20] }, scopeId: '<module>' }]],
    ]),
  );

  assert.deepEqual(snapshot.dataStructures.stacks[0]?.values, [10, 20]);
  assert.equal(snapshot.dataStructures.stacks[0]?.operation, 'append(20)');
  assert.equal(snapshot.dataStructures.stacks[0]?.activeIndex, 1);
  assert.equal(snapshot.variables[0]?.type, 'stack');
});

test('Python list stack tracks a pop operation', () => {
  const code = 'items = []\nitems.append(3)\nitems.append(8)\nitems.pop()';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'items', value: { type: 'array', items: [] }, scopeId: '<module>' }]],
      [2, [{ name: 'items', value: { type: 'array', items: [3] }, scopeId: '<module>' }]],
      [3, [{ name: 'items', value: { type: 'array', items: [3, 8] }, scopeId: '<module>' }]],
      [4, [{ name: 'items', value: { type: 'array', items: [3] }, scopeId: '<module>' }]],
    ]),
  );

  assert.deepEqual(snapshot.dataStructures.stacks[0]?.values, [3]);
  assert.equal(snapshot.dataStructures.stacks[0]?.operation, 'pop()');
  assert.equal(snapshot.dataStructures.stacks[0]?.activeIndex, 0);
});

test('Python list queue tracks append and pop from front', () => {
  const code = 'queue = []\nqueue.append(4)\nqueue.append(9)\nqueue.pop(0)';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'queue', value: { type: 'array', items: [] }, scopeId: '<module>' }]],
      [2, [{ name: 'queue', value: { type: 'array', items: [4] }, scopeId: '<module>' }]],
      [3, [{ name: 'queue', value: { type: 'array', items: [4, 9] }, scopeId: '<module>' }]],
      [4, [{ name: 'queue', value: { type: 'array', items: [9] }, scopeId: '<module>' }]],
    ]),
  );

  assert.deepEqual(snapshot.dataStructures.queues[0]?.values, [9]);
  assert.equal(snapshot.dataStructures.queues[0]?.operation, 'pop(0)');
  assert.equal(snapshot.dataStructures.queues[0]?.activeIndex, 0);
});

test('Python deque queue tracks popleft', () => {
  const code = 'from collections import deque\nq = deque()\nq.append(4)\nq.append(9)\nq.popleft()';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [2, [{ name: 'q', value: { type: 'array', items: [] }, scopeId: '<module>' }]],
      [3, [{ name: 'q', value: { type: 'array', items: [4] }, scopeId: '<module>' }]],
      [4, [{ name: 'q', value: { type: 'array', items: [4, 9] }, scopeId: '<module>' }]],
      [5, [{ name: 'q', value: { type: 'array', items: [9] }, scopeId: '<module>' }]],
    ]),
  );

  assert.deepEqual(snapshot.dataStructures.queues[0]?.values, [9]);
  assert.equal(snapshot.dataStructures.queues[0]?.operation, 'popleft()');
});

test('Python arrays and variables update without inventing stack or queue data', () => {
  const code = 'numbers = [2, 4]\ntotal = numbers[0] + numbers[1]\nprint(total)';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'numbers', value: { type: 'array', items: [2, 4] }, scopeId: '<module>' }]],
      [2, [{ name: 'total', value: 6, scopeId: '<module>' }]],
    ]),
  );

  assert.deepEqual(snapshot.dataStructures.arrays[0]?.values, [2, 4]);
  assert.equal(snapshot.dataStructures.arrays[0]?.operation, 'total = numbers[0] + numbers[1]');
  assert.equal(snapshot.variables.find((variable) => variable.name === 'total')?.value, 6);
  assert.equal(snapshot.dataStructures.stacks[0]?.detected, false);
  assert.equal(snapshot.dataStructures.queues[0]?.detected, false);
});

test('highlights the current array value during iteration', () => {
  const code = 'values = [4, 7]\nfor current in values:\n    total = current';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'values', value: { type: 'array', items: [4, 7] }, scopeId: '<module>' }]],
      [2, [{ name: 'current', value: 7, scopeId: '<module>' }]],
      [3, [{ name: 'total', value: 7, scopeId: '<module>' }]],
    ]),
  );

  assert.equal(snapshot.dataStructures.arrays[0]?.activeIndex, 1);
});

test('uses the loop iteration to distinguish duplicate array values', () => {
  const code = 'values = [4, 4]\nfor current in values:\n    total = current';
  const steps = convertTraceEvents(
    [
      {
        step: 1,
        source: { line: 1 },
        eventType: 'line_executed',
        data: { code: 'values = [4, 4]' },
      },
      {
        step: 2,
        source: { line: 1 },
        eventType: 'variable_declared',
        data: { variable: { name: 'values', value: { type: 'array', items: [4, 4] } } },
      },
      {
        step: 3,
        source: { line: 2 },
        eventType: 'line_executed',
        data: { code: 'for current in values:' },
      },
      {
        step: 4,
        source: { line: 2 },
        eventType: 'loop_iteration',
        data: { iteration: 2 },
      },
      {
        step: 5,
        source: { line: 2 },
        eventType: 'variable_updated',
        data: { variable: { name: 'current', value: 4 } },
      },
      {
        step: 6,
        source: { line: 3 },
        eventType: 'line_executed',
        data: { code: 'total = current' },
      },
      {
        step: 7,
        source: { line: 2 },
        eventType: 'loop_ended',
        data: { totalIterations: 2 },
      },
      {
        step: 8,
        source: { line: 4 },
        eventType: 'line_executed',
        data: { code: 'print(total)' },
      },
    ],
    code,
    'python',
    'runtime',
  );
  const lastStep = steps.at(-1);
  assert.ok(lastStep);

  assert.equal(steps[2]?.dataStructures.arrays[0]?.activeIndex, 1);
  assert.equal(lastStep.dataStructures.arrays[0]?.activeIndex, undefined);
});

test('highlights an array element selected by a variable index', () => {
  const code = 'values = [4, 7]\nindex = 1\nresult = values[index]';
  const snapshot = pythonSnapshot(
    code,
    new Map([
      [1, [{ name: 'values', value: { type: 'array', items: [4, 7] }, scopeId: '<module>' }]],
      [2, [{ name: 'index', value: 1, scopeId: '<module>' }]],
      [3, [{ name: 'result', value: 7, scopeId: '<module>' }]],
    ]),
  );

  assert.equal(snapshot.dataStructures.arrays[0]?.activeIndex, 1);
});

test('Python linked-list values are tracked and returned function locals are removed', () => {
  const code = 'class Node:\n    def __init__(self, value):\n        self.value = value\n        self.next = None\nhead = Node(1)\nhead.next = Node(2)';
  const variablesByLine = new Map([
    [5, [{ name: 'head', value: { type: 'object', properties: { value: 1, next: null } }, scopeId: '<module>' }]],
    [6, [
      { name: 'head', value: { type: 'object', properties: { value: 1, next: { type: 'object', properties: { value: 2, next: null } } } }, scopeId: '<module>' },
      { name: 'self', value: { type: 'object', properties: {} }, scopeId: 'frame:test:init' },
    ]],
  ]);
  const events = createPythonEvents(code, variablesByLine);
  events.push({
    step: events.length + 1,
    source: { line: 6 },
    eventType: 'function_returned',
    data: { frameId: 'frame:test:init', functionName: '__init__' },
  });
  const steps = convertTraceEvents(events, code, 'python', 'runtime');
  const snapshot = steps.at(-1);
  assert.ok(snapshot);

  assert.deepEqual(snapshot.dataStructures.linkedLists[0]?.values, [1, 2]);
  assert.equal(snapshot.variables.some((variable) => variable.name === 'self'), false);
});

test('Java Stack values, operation, and estimated variable state stay in sync', () => {
  const code = 'import java.util.Stack;\nclass Main {\nStack<Integer> stack = new Stack<>();\nstack.push(5);\nstack.push(8);\nstack.pop();\n}';
  const snapshot = staticSnapshot(code, 'java');

  assert.deepEqual(snapshot.dataStructures.stacks[0]?.values, [5]);
  assert.equal(snapshot.dataStructures.stacks[0]?.operation, 'pop()');
  assert.equal(snapshot.dataStructures.stacks[0]?.activeIndex, 0);
  assert.equal(snapshot.variables.find((variable) => variable.name === 'stack')?.value, '[5]');
});

test('Java Queue values, operation, and estimated variable state stay in sync', () => {
  const code = 'import java.util.Queue;\nimport java.util.LinkedList;\nclass Main {\nQueue<Integer> queue = new LinkedList<>();\nqueue.offer(2);\nqueue.offer(3);\nqueue.poll();\n}';
  const snapshot = staticSnapshot(code, 'java');

  assert.deepEqual(snapshot.dataStructures.queues[0]?.values, [3]);
  assert.equal(snapshot.dataStructures.queues[0]?.operation, 'poll()');
  assert.equal(snapshot.dataStructures.queues[0]?.activeIndex, 0);
  assert.equal(snapshot.variables.find((variable) => variable.name === 'queue')?.value, '[3]');
});

test('C stack function calls update the estimated stack and variable', () => {
  const code = 'int stack[10];\npush(stack, 5);\npush(stack, 8);\npop(stack);';
  const snapshot = staticSnapshot(code, 'c');

  assert.deepEqual(snapshot.dataStructures.stacks[0]?.values, [5]);
  assert.equal(snapshot.dataStructures.stacks[0]?.operation, 'pop(stack)');
  assert.equal(snapshot.variables.find((variable) => variable.name === 'stack')?.value, '[5]');
});

test('C queue function calls update the estimated queue and variable', () => {
  const code = 'int queue[10];\nenqueue(queue, 2);\nenqueue(queue, 3);\ndequeue(queue);';
  const snapshot = staticSnapshot(code, 'c');

  assert.deepEqual(snapshot.dataStructures.queues[0]?.values, [3]);
  assert.equal(snapshot.dataStructures.queues[0]?.operation, 'dequeue(queue)');
  assert.equal(snapshot.variables.find((variable) => variable.name === 'queue')?.value, '[3]');
});

test('Java binary tree values produce a nested tree snapshot only after declaration', () => {
  const code = 'BinarySearchTree tree = new BinarySearchTree();';
  const absent = convertTraceEvents(
    [
      {
        step: 1,
        source: { line: 1 },
        eventType: 'line_executed',
        data: { code },
      },
    ],
    code,
    'java',
    'runtime',
  )[0];
  assert.equal(absent?.dataStructures.binarySearchTrees[0]?.detected, false);

  const snapshot = runtimeSnapshot(code, 'tree', {
    type: 'object',
    properties: {
      root: {
        type: 'object',
        properties: {
          value: 8,
          left: { type: 'object', properties: { value: 3, left: null, right: null } },
          right: { type: 'object', properties: { value: 11, left: null, right: null } },
        },
      },
    },
  });
  const tree = snapshot.dataStructures.binarySearchTrees[0]?.visualization;
  assert.equal(tree?.kind, 'tree');
  if (tree?.kind === 'tree') {
    assert.equal(tree.root?.value, 8);
    assert.deepEqual(tree.root?.children.map((node) => node.value), [3, 11]);
  }

  const generalTree = runtimeSnapshot(
    'TreeNode root = new TreeNode(1);',
    'root',
    {
      type: 'object',
      properties: {
        value: 1,
        children: {
          type: 'array',
          items: [{ type: 'object', properties: { value: 2, children: [] } }],
        },
      },
    },
  ).dataStructures.trees[0]?.visualization;
  assert.equal(generalTree?.kind, 'tree');
  if (generalTree?.kind === 'tree') {
    assert.equal(generalTree.root?.children[0]?.value, 2);
  }
});

test('Java priority queues and maps expose their runtime contents', () => {
  const heap = runtimeSnapshot(
    'PriorityQueue<Integer> heap = new PriorityQueue<>();',
    'heap',
    { type: 'object', properties: { queue: { type: 'array', items: [2, 5, 9] } } },
  );
  assert.deepEqual(heap.dataStructures.heaps[0]?.values, [2, 5, 9]);

  const map = runtimeSnapshot(
    'HashMap<String, Integer> counts = new HashMap<>();',
    'counts',
    {
      type: 'object',
      properties: {
        size: 2,
        table: {
          type: 'array',
          items: [
            null,
            { type: 'object', properties: { key: 'a', value: 1, next: null } },
            { type: 'object', properties: { key: 'b', value: 4, next: null } },
          ],
        },
      },
    },
  );
  const entries = map.dataStructures.hashTables[0]?.visualization;
  assert.equal(entries?.kind, 'hash-table');
  if (entries?.kind === 'hash-table') {
    assert.deepEqual(entries.entries, [
      { key: 'a', value: 1 },
      { key: 'b', value: 4 },
    ]);
  }
});

test('graph adjacency lists and trie children become visual snapshots', () => {
  const graph = runtimeSnapshot(
    'Graph graph = new Graph();',
    'graph',
    {
      type: 'object',
      properties: {
        adjacencyList: {
          type: 'object',
          properties: {
            A: { type: 'array', items: ['B', 'C'] },
            B: { type: 'array', items: ['A'] },
            C: { type: 'array', items: [] },
          },
        },
      },
    },
  ).dataStructures.graphs[0]?.visualization;
  assert.equal(graph?.kind, 'graph');
  if (graph?.kind === 'graph') {
    assert.equal(graph.nodes.length, 3);
    assert.equal(graph.edges.length, 3);
  }

  const trie = runtimeSnapshot(
    'TrieNode trie = new TrieNode();',
    'trie',
    {
      type: 'object',
      properties: {
        children: {
          a: {
            type: 'object',
            properties: {
              children: {},
              isEnd: true,
            },
          },
        },
      },
    },
  ).dataStructures.tries[0]?.visualization;
  assert.equal(trie?.kind, 'trie');
  if (trie?.kind === 'trie') {
    assert.equal(trie.root?.children[0]?.value, 'a');
    assert.equal(trie.root?.children[0]?.terminal, true);
  }
});
