import { useState } from 'react';
import type { ExecutionStatus } from '../../types/execution';

export type LeftTab = 'console' | 'input' | 'tests';

export interface TestCase {
  id: string;
  input: string;
  expected: string;
}

export interface TestResult {
  id: string;
  passed: boolean;
  actual: string;
  expected: string;
  error?: string;
}

interface EditorDrawerProps {
  leftTab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  output: string;
  hasSteps: boolean;
  input: string;
  onInputChange: (value: string) => void;
  testCases: TestCase[];
  testResults: TestResult[];
  maxTestCases: number;
  status: ExecutionStatus;
  isRunningTests: boolean;
  onAddTestCase: () => void;
  onUpdateTestCase: (id: string, field: 'input' | 'expected', value: string) => void;
  onRemoveTestCase: (id: string) => void;
  onRunTests: () => void;
}

export default function EditorDrawer({
  leftTab,
  onTabChange,
  output,
  hasSteps,
  input,
  onInputChange,
  testCases,
  testResults,
  maxTestCases,
  status,
  isRunningTests,
  onAddTestCase,
  onUpdateTestCase,
  onRemoveTestCase,
  onRunTests,
}: EditorDrawerProps) {
  const [copiedOutput, setCopiedOutput] = useState(false);
  const passedTestsCount = testResults.filter((r) => r.passed).length;

  const handleCopyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="drawer-card">
      <div className="drawer-tabs" role="tablist" aria-label="Editor tools">
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === 'console'}
          className={`drawer-tab${leftTab === 'console' ? ' active' : ''}`}
          onClick={() => onTabChange('console')}
        >
          Console
          {output && <span className="tab-dot" aria-hidden="true" />}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === 'input'}
          className={`drawer-tab${leftTab === 'input' ? ' active' : ''}`}
          onClick={() => onTabChange('input')}
        >
          Input
          {input.trim() && <span className="tab-badge">•</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === 'tests'}
          className={`drawer-tab${leftTab === 'tests' ? ' active' : ''}`}
          onClick={() => onTabChange('tests')}
        >
          Tests
          {testResults.length > 0 ? (
            <span
              className={`tab-badge ${passedTestsCount === testResults.length ? 'badge-pass' : 'badge-fail'}`}
            >
              {passedTestsCount}/{testResults.length}
            </span>
          ) : testCases.length > 0 ? (
            <span className="tab-badge">{testCases.length}</span>
          ) : null}
        </button>

        <div className="drawer-tabs-spacer" />

        {leftTab === 'console' && output && (
          <button
            type="button"
            className="drawer-mini-btn"
            onClick={() => void handleCopyOutput()}
          >
            {copiedOutput ? 'Copied!' : 'Copy'}
          </button>
        )}
      </div>

      <div className="drawer-body">
        {leftTab === 'console' && (
          <div className="console-terminal" role="tabpanel" aria-label="Console output">
            {output ? (
              <pre className="console-output">{output}</pre>
            ) : (
              <p className="console-empty">
                {hasSteps
                  ? 'No output produced on this step yet.'
                  : 'Run your code to view console output here.'}
              </p>
            )}
          </div>
        )}

        {leftTab === 'input' && (
          <div className="input-panel" role="tabpanel" aria-label="Program input">
            <textarea
              aria-label="Program input"
              disabled={status === 'running' || isRunningTests}
              onChange={(event) => onInputChange(event.target.value)}
              placeholder="Enter stdin values here (one line per read operation)…"
              value={input}
            />
          </div>
        )}

        {leftTab === 'tests' && (
          <div className="tests-panel" role="tabpanel" aria-label="Custom test cases">
            <div className="tests-toolbar">
              <span className="meta-muted">Expected output ignores trailing line breaks.</span>
              <div className="tests-toolbar-actions">
                <button
                  type="button"
                  className="drawer-mini-btn"
                  disabled={testCases.length >= maxTestCases || status === 'running'}
                  onClick={onAddTestCase}
                >
                  + Add case
                </button>
                <button
                  type="button"
                  className="btn-run btn-run-sm"
                  disabled={testCases.length === 0 || status === 'running'}
                  onClick={onRunTests}
                >
                  {isRunningTests ? 'Running…' : '▶ Run tests'}
                </button>
              </div>
            </div>

            {testCases.length === 0 ? (
              <div className="tests-empty">
                No test cases yet. Add one or load an example to verify output.
              </div>
            ) : (
              <div className="tests-list">
                {testCases.map((testCase, index) => {
                  const result = testResults.find((item) => item.id === testCase.id);
                  return (
                    <div className="test-case-card" key={testCase.id}>
                      <div className="test-case-head">
                        <strong>Test {index + 1}</strong>
                        {result && (
                          <span className={`test-pill ${result.passed ? 'passed' : 'failed'}`}>
                            {result.passed ? 'Passed' : 'Failed'}
                          </span>
                        )}
                        {testCases.length > 1 && (
                          <button
                            type="button"
                            className="test-remove-btn"
                            aria-label={`Remove test ${index + 1}`}
                            disabled={status === 'running' || isRunningTests}
                            onClick={() => onRemoveTestCase(testCase.id)}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="test-case-grid">
                        <label>
                          Input
                          <textarea
                            aria-label={`Input for test ${index + 1}`}
                            disabled={status === 'running' || isRunningTests}
                            onChange={(event) =>
                              onUpdateTestCase(testCase.id, 'input', event.target.value)
                            }
                            value={testCase.input}
                            rows={2}
                          />
                        </label>
                        <label>
                          Expected
                          <textarea
                            aria-label={`Expected output for test ${index + 1}`}
                            disabled={status === 'running' || isRunningTests}
                            onChange={(event) =>
                              onUpdateTestCase(testCase.id, 'expected', event.target.value)
                            }
                            value={testCase.expected}
                            rows={2}
                          />
                        </label>
                      </div>
                      {result && !result.passed && (
                        <div className="test-diff" role="status">
                          {result.error && <div className="test-err">{result.error}</div>}
                          <div>
                            <span>Actual: </span>
                            <code>{result.actual || '(empty)'}</code>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
