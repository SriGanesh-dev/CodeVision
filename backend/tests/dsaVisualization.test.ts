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
  assert.equal(snapshot.variables.find((variable) => variable.name === 'stack')?.value, '[5]');
});

test('Java Queue values, operation, and estimated variable state stay in sync', () => {
  const code = 'import java.util.Queue;\nimport java.util.LinkedList;\nclass Main {\nQueue<Integer> queue = new LinkedList<>();\nqueue.offer(2);\nqueue.offer(3);\nqueue.poll();\n}';
  const snapshot = staticSnapshot(code, 'java');

  assert.deepEqual(snapshot.dataStructures.queues[0]?.values, [3]);
  assert.equal(snapshot.dataStructures.queues[0]?.operation, 'poll()');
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
