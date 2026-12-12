import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeCode } from './codeAnalyzer.js';
import { buildExecutionEvents, evaluateEstimatedExpression } from './eventBuilder.js';
import { buildStaticTrace } from './traceService.js';
import { analyzeJavaCode } from './java/javaTracer.js';
import { analyzeCCode } from './c/cTracer.js';

test('detects simple Python assignments and arithmetic', () => {
  const code = 'a = 10\nb = 20\nc = a + b\nprint(c)';
  const analyzed = analyzeCode(code, 'python');
  assert.deepEqual(
    analyzed.filter((line) => line.type === 'declaration').map((line) => line.name),
    ['a', 'b', 'c'],
  );
  assert.equal(analyzed.find((line) => line.name === 'c')?.expression, 'a + b');
  assert.equal(analyzed.some((line) => line.type === 'output'), true);

  const events = buildExecutionEvents(analyzed, {
    executionId: 'test-arithmetic',
  });
  const variableEvents = events.filter(
    (event) => event.eventType === 'variable_declared',
  );
  assert.ok(variableEvents.every((event) =>
    'variable' in event.data && event.data.variable.estimated === true,
  ));
});

test('detects variable updates and estimated arithmetic values', () => {
  const code = 'a = 10\na += 5';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.some((line) => line.type === 'update'), true);

  const variables = new Map();
  variables.set('module:a', {
    name: 'a',
    value: 10,
  });
  assert.equal(evaluateEstimatedExpression('a + 5', variables), 15);
});

test('detects if, elif and else branches', () => {
  const code = 'x = 10\nif x > 5:\n    print("high")\nelif x == 5:\n    print("middle")\nelse:\n    print("low")';
  const analyzed = analyzeCode(code, 'python');
  const conditions = analyzed.filter((line) => line.type === 'condition');
  assert.deepEqual(
    conditions.map((line) => line.branch),
    ['if', 'elif', 'else'],
  );
});

test('detects for and while loops', () => {
  const code = 'for i in range(3):\n    print(i)\nx = 0\nwhile x < 3:\n    x += 1';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.filter((line) => line.type === 'loop').length, 2);
});

test('detects nested loops and conditions', () => {
  const code = 'for i in range(2):\n    for j in range(2):\n        if i == j:\n            print(i)';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.filter((line) => line.type === 'loop').length, 2);
  assert.equal(analyzed.filter((line) => line.type === 'condition').length, 1);
});

test('detects functions, returns and recursion', () => {
  const code = 'def fact(n):\n    if n <= 1:\n        return 1\n    return n * fact(n - 1)\n\nprint(fact(5))';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.some((line) => line.type === 'function-declaration'), true);
  assert.equal(analyzed.some((line) => line.type === 'return'), true);
  assert.equal(analyzed.some((line) => line.isRecursive === true), true);
});

test('handles nested Python functions and scopes', () => {
  const code = 'def outer():\n    x = 1\n    def inner():\n        y = x + 1\n        return y\n    return inner()\n';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.filter((line) => line.type === 'function-declaration').length, 2);
  assert.ok(analyzed.some((line) => line.scope?.includes('outer.inner')));
});

test('detects lists and dictionaries', () => {
  const code = 'numbers = [10, 20, 30]\nsettings = {"mode": "fast", "count": 2}';
  const analyzed = analyzeCode(code, 'python');
  assert.equal(analyzed.find((line) => line.name === 'numbers')?.expression, '[10, 20, 30]');
  assert.equal(
    analyzed.find((line) => line.name === 'settings')?.expression,
    "{'mode': 'fast', 'count': 2}",
  );
});

test('throws for invalid Python syntax', () => {
  assert.throws(
    () => analyzeCode('x = (1 + 2\n', 'python'),
    /Invalid Python syntax/,
  );
});

test('static trace handles empty code and JSON serialization', () => {
  const empty = buildStaticTrace('', 'python', 'empty-test');
  assert.equal(empty.status, 'completed');
  assert.equal(empty.events[0]?.eventType, 'program_started');
  assert.doesNotThrow(() => JSON.stringify(empty));

  const invalid = buildStaticTrace('if True print("x")', 'python', 'invalid-test');
  assert.equal(invalid.status, 'error');
  assert.equal(invalid.events.at(-1)?.eventType, 'error');
});

test('static trace produces estimated arithmetic and print output', () => {
  const trace = buildStaticTrace(
    'a = 10\nb = 20\nc = a + b\nprint(c)',
    'python',
    'output-test',
  );
  assert.equal(trace.status, 'completed');
  assert.equal(trace.output, '30');
  const cEvent = trace.events.find(
    (event) =>
      event.eventType === 'variable_declared' &&
      'variable' in event.data &&
      event.data.variable.name === 'c',
  );
  assert.ok(cEvent);
  if (cEvent && 'variable' in cEvent.data) {
    assert.equal(cEvent.data.variable.value, 30);
    assert.equal(cEvent.data.variable.estimated, true);
  }
});

test('detects Java declarations, loops, conditions and output', () => {
  const code =
    'public class Main {\n' +
    'public static void main(String[] args) {\n' +
    'int total = 0;\n' +
    'for (int i = 1; i <= 3; i++) { total += i; }\n' +
    'if (total > 3) { System.out.println(total); }\n' +
    '}\n' +
    '}';
  const analyzed = analyzeJavaCode(code);
  assert.equal(analyzed.some((line) => line.type === 'declaration'), true);
  assert.equal(analyzed.some((line) => line.type === 'loop'), true);
  assert.equal(analyzed.some((line) => line.type === 'condition'), true);
  assert.equal(analyzed.some((line) => line.type === 'output'), true);
});

test('detects Java recursion', () => {
  const code =
    'class Main {\n' +
    'static int fact(int n) {\n' +
    'if (n <= 1) return 1;\n' +
    'return n * fact(n - 1);\n' +
    '}\n' +
    '}';
  const analyzed = analyzeJavaCode(code);
  assert.equal(analyzed.some((line) => line.isRecursive === true), true);
});

test('detects C declarations, loops, conditions and output', () => {
  const code =
    'int main() {\n' +
    'int total = 0;\n' +
    'for (int i = 0; i < 3; i++) { total += i; }\n' +
    'if (total > 3) { printf("%d", total); }\n' +
    'return 0;\n' +
    '}';
  const analyzed = analyzeCCode(code);
  assert.equal(analyzed.some((line) => line.type === 'declaration'), true);
  assert.equal(analyzed.some((line) => line.type === 'loop'), true);
  assert.equal(analyzed.some((line) => line.type === 'condition'), true);
  assert.equal(analyzed.some((line) => line.type === 'output'), true);
});

test('detects C recursion and invalid syntax', () => {
  const code =
    'int fact(int n) {\n' +
    'if (n <= 1) return 1;\n' +
    'return n * fact(n - 1);\n' +
    '}';
  const analyzed = analyzeCCode(code);
  assert.equal(analyzed.some((line) => line.isRecursive === true), true);
  assert.throws(
    () => analyzeCCode('int main() { int x = 1;\n'),
    /Invalid C syntax/,
  );
});
