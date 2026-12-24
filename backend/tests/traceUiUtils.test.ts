import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getApiErrorMessage,
  getErrorLine,
  normalizeOutput,
} from '../../Frontend/src/traceUiUtils.js';

test('normalizes Windows line endings and ignores only trailing newlines', () => {
  assert.equal(normalizeOutput('one\r\ntwo\r\n'), 'one\ntwo');
  assert.notEqual(normalizeOutput('value '), normalizeOutput('value'));
});

test('finds source lines in compiler diagnostics and runtime trace events', () => {
  assert.equal(getErrorLine([], '/workspace/main.c:6:5: error: unknown name'), 6);
  assert.equal(getErrorLine([], 'File "/workspace/main.py", line 12'), 12);
  assert.equal(getErrorLine([], null), undefined);
  assert.equal(
    getErrorLine(
      [
        {
          step: 1,
          source: { line: 4 },
          eventType: 'error',
          data: {},
        },
      ],
      'runtime failure',
    ),
    4,
  );
  assert.equal(getErrorLine([], 'Docker daemon unavailable'), undefined);
});

test('only maps fetch/network TypeErrors to the backend connection message', () => {
  assert.match(
    getApiErrorMessage(new TypeError('Failed to fetch'), 'Trace failed.'),
    /Could not reach the backend API/,
  );
  assert.equal(
    getApiErrorMessage(new TypeError("Cannot read properties of undefined"), 'Trace failed.'),
    "Cannot read properties of undefined",
  );
});
