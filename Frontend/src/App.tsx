import { useCallback, useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';

import { useExecutionStore } from './store/executionStore';

import ArrayVisualization from './components/visualization/ArrayVisualization';
import StackVisualization from './components/visualization/StackVisualization';
import QueueVisualization from './components/visualization/QueueVisualization';
import LinkedListVisualization from './components/visualization/LinkedListVisualizarion';
import TreeVisualization from './components/visualization/TreeVisualization';
import HeapVisualization from './components/visualization/HeapVisualization';
import GraphVisualization from './components/visualization/GraphVisualization';
import HashTableVisualization from './components/visualization/HashTableVisualization';
import { convertTraceEvents, type TraceEvent } from './traceToSteps';
import {
  CODE_EXAMPLES,
  isSupportedLanguage,
  STARTER_CODE,
  type SupportedLanguage,
} from './codeExamples';
import { getApiErrorMessage, getErrorLine, normalizeOutput } from './traceUiUtils';

import './App.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

type TraceResponse = {
  events?: TraceEvent[];
  error?: string | null;
  status?: 'completed' | 'error' | 'stopped';
  output?: string;
  timedOut?: boolean;
  canceled?: boolean;
  analysisMode?: 'runtime' | 'static';
};

type RuntimeReadiness = {
  state: 'checking' | 'ready' | 'not-ready' | 'unreachable';
  message: string;
};

interface TestCase {
  id: string;
  input: string;
  expected: string;
}

interface TestResult {
  id: string;
  passed: boolean;
  actual: string;
  expected: string;
  error?: string;
}

const MAX_TEST_CASES = 5;

async function requestTrace(
  code: string,
  language: SupportedLanguage,
  input: string,
  executionId: string,
): Promise<{ response: Response; payload: TraceResponse }> {
  const response = await fetch(`${API_BASE_URL}/api/trace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      executionId,
      code,
      input,
      language: language.toLowerCase(),
    }),
  });
  return { response, payload: (await response.json()) as TraceResponse };
}

function App() {
  const [language, setLanguage] = useState<SupportedLanguage>('Python');
  const [analysisMode, setAnalysisMode] = useState<'runtime' | 'estimated' | ''>('');
  const [input, setInput] = useState('');
  const [activeTraceId, setActiveTraceId] = useState<string | null>(null);
  const runGeneration = useRef(0);
  const [executionNotice, setExecutionNotice] = useState<{
    kind: 'error' | 'timeout' | 'stopped';
    message: string;
    line?: number;
  } | null>(null);
  const [runtimeReadiness, setRuntimeReadiness] = useState<RuntimeReadiness>({
    state: 'checking',
    message: 'Checking execution setup…',
  });
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackDelay, setPlaybackDelay] = useState(800);
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const stopRequested = useRef(false);

  const [code, setCode] = useState(STARTER_CODE.Python);

  const {
    status,
    steps,
    currentStep,
    setSteps,
    setStatus,
    nextStep,
    previousStep,
    goToStep,
    resetExecution,
  } = useExecutionStore();

  const activeExecution = steps[currentStep];

  const requestRuntimeReadiness = useCallback(async (): Promise<RuntimeReadiness> => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/health/ready`);
      const payload = (await response.json()) as {
        dockerAvailable?: unknown;
        images?: { python?: unknown; java?: unknown; c?: unknown };
      };
      if (
        typeof payload.dockerAvailable !== 'boolean' ||
        typeof payload.images?.python !== 'boolean' ||
        typeof payload.images.java !== 'boolean' ||
        typeof payload.images.c !== 'boolean'
      ) {
        throw new Error('Backend returned an invalid runtime readiness response.');
      }

      const missingImages = [
        !payload.images.python ? 'Python' : null,
        !payload.images.java ? 'Java' : null,
        !payload.images.c ? 'C' : null,
      ].filter((language): language is string => language !== null);
      const ready = response.ok && payload.dockerAvailable && missingImages.length === 0;
      return {
        state: ready ? 'ready' : 'not-ready',
        message: !payload.dockerAvailable
          ? 'Docker engine unavailable'
          : missingImages.length > 0
            ? `Missing Docker image${missingImages.length > 1 ? 's' : ''}: ${missingImages.join(', ')}`
            : ready
              ? 'Execution runtimes ready'
              : 'Execution runtimes not ready',
      };
    } catch (error) {
      return {
        state: 'unreachable',
        message:
          error instanceof Error && error.message !== 'Failed to fetch'
            ? error.message
            : 'Backend health check unavailable',
      };
    }
  }, []);

  const refreshRuntimeReadiness = useCallback(async () => {
    setRuntimeReadiness({ state: 'checking', message: 'Checking execution setup…' });
    setRuntimeReadiness(await requestRuntimeReadiness());
  }, [requestRuntimeReadiness]);

  useEffect(() => {
    let active = true;
    void requestRuntimeReadiness().then((readiness) => {
      if (active) setRuntimeReadiness(readiness);
    });
    return () => {
      active = false;
    };
  }, [requestRuntimeReadiness]);

  useEffect(() => {
    if (!isPlaying || steps.length === 0) return;
    const timer = window.setTimeout(() => {
      const nextIndex = currentStep + 1;
      goToStep(nextIndex);
      if (nextIndex >= steps.length - 1) {
        setIsPlaying(false);
        setStatus('completed');
      } else {
        setStatus('paused');
      }
    }, playbackDelay);
    return () => window.clearTimeout(timer);
  }, [currentStep, goToStep, isPlaying, playbackDelay, setStatus, steps.length]);

  // Monaco editor references
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const decorationIds = useRef<string[]>([]);
  const errorDecorationIds = useRef<string[]>([]);

  // Mount Monaco editor
  const handleEditorMount = (editor: MonacoEditor.IStandaloneCodeEditor) => {
    editorRef.current = editor;
  };

  // Trace the selected language and convert its events into visual steps.
  const handleRun = async () => {
    const executionId = crypto.randomUUID();
    const generation = ++runGeneration.current;
    stopRequested.current = false;
    setIsPlaying(false);
    setErrorLine(null);
    setTestResults([]);
    setActiveTraceId(executionId);
    setExecutionNotice(null);
    setStatus('running');
    try {
      const { response, payload } = await requestTrace(code, language, input, executionId);
      if (runGeneration.current !== generation) return;
      const line = getErrorLine(payload.events, payload.error);
      setErrorLine(line ?? null);
      if (payload.canceled || payload.status === 'stopped') {
        setStatus('stopped');
        setExecutionNotice({
          kind: 'stopped',
          message: 'Execution was canceled.',
        });
        return;
      }
      if (payload.timedOut) {
        setStatus('error');
        setExecutionNotice({
          kind: 'timeout',
          message: payload.error ?? 'Execution exceeded the time limit.',
          ...(line ? { line } : {}),
        });
        return;
      }
      if (!response.ok) {
        throw new Error(payload.error ?? 'Failed to trace code');
      }
      const mode = payload.analysisMode === 'runtime' ? 'runtime' : 'estimated';
      const tracedSteps = convertTraceEvents(
        payload.events ?? [],
        code,
        language.toLowerCase(),
        mode,
      );
      setAnalysisMode(mode);
      setSteps(tracedSteps);
      setStatus(payload.status === 'error' ? 'error' : tracedSteps.length > 0 ? 'paused' : 'idle');
      if (payload.error) {
        setExecutionNotice({
          kind: /time limit|timed out|timeout/i.test(payload.error) ? 'timeout' : 'error',
          message: payload.error,
          ...(line ? { line } : {}),
        });
      }
    } catch (error) {
      if (runGeneration.current !== generation) return;
      setStatus('error');
      setErrorLine(null);
      setExecutionNotice({
        kind: 'error',
        message: getApiErrorMessage(error, 'Failed to trace code.'),
      });
    } finally {
      if (runGeneration.current === generation) {
        setActiveTraceId((current) => (current === executionId ? null : current));
      }
    }
  };

  const handleStop = async () => {
    if (!activeTraceId) return;
    stopRequested.current = true;
    const generation = runGeneration.current;
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/trace/${encodeURIComponent(activeTraceId)}/stop`,
        { method: 'POST' },
      );
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? 'Could not cancel execution.');
      }
      if (runGeneration.current !== generation) return;
      setExecutionNotice({
        kind: 'stopped',
        message: 'Cancellation requested. Waiting for execution to stop.',
      });
    } catch (error) {
      if (runGeneration.current !== generation) return;
      setExecutionNotice({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not cancel execution.',
      });
    }
  };

  const handleRunTests = async () => {
    if (testCases.length === 0 || isRunningTests) return;
    const generation = ++runGeneration.current;
    stopRequested.current = false;
    setIsPlaying(false);
    setErrorLine(null);
    setExecutionNotice(null);
    setTestResults([]);
    setSteps([]);
    setStatus('running');
    setIsRunningTests(true);
    const results: TestResult[] = [];
    let activeCase = testCases[0];

    try {
      for (const testCase of testCases) {
        if (runGeneration.current !== generation || stopRequested.current) break;
        activeCase = testCase;
        const executionId = crypto.randomUUID();
        setActiveTraceId(executionId);
        const { response, payload } = await requestTrace(
          code,
          language,
          testCase.input,
          executionId,
        );
        if (runGeneration.current !== generation) return;

        const actual = payload.output ?? '';
        const passed =
          response.ok &&
          payload.status === 'completed' &&
          normalizeOutput(actual) === normalizeOutput(testCase.expected);
        const line = getErrorLine(payload.events, payload.error);
        if (!passed && line) setErrorLine(line);
        results.push({
          id: testCase.id,
          passed,
          actual,
          expected: testCase.expected,
          ...(!passed
            ? { error: payload.error ?? (!response.ok ? 'Trace request failed.' : undefined) }
            : {}),
        });
        setTestResults([...results]);

        if (payload.canceled || payload.status === 'stopped') {
          stopRequested.current = true;
          break;
        }
      }

      if (runGeneration.current !== generation) return;
      if (stopRequested.current) {
        setStatus('stopped');
        setExecutionNotice({ kind: 'stopped', message: 'Test run stopped.' });
      } else {
        setStatus('completed');
      }
    } catch (error) {
      if (runGeneration.current !== generation) return;
      const message = getApiErrorMessage(error, 'Test run failed.');
      results.push({
        id: activeCase.id,
        passed: false,
        actual: '',
        expected: activeCase.expected,
        error: message,
      });
      setTestResults([...results]);
      setStatus('error');
      setExecutionNotice({ kind: 'error', message });
    } finally {
      if (runGeneration.current === generation) {
        setIsRunningTests(false);
        setActiveTraceId(null);
      }
    }
  };

  // Reset execution
  const handleReset = () => {
    if (activeTraceId) void handleStop();
    runGeneration.current += 1;
    stopRequested.current = true;
    setIsPlaying(false);
    setIsRunningTests(false);
    setActiveTraceId(null);
    setErrorLine(null);
    resetExecution();
    setAnalysisMode('');
    setExecutionNotice(null);
  };

  const loadExample = (id: string) => {
    const example = CODE_EXAMPLES.find((item) => item.id === id);
    if (!example) return;
    setLanguage(example.language);
    setCode(example.code);
    setInput(example.input);
    setTestCases([
      {
        id: 'case-1',
        input: example.input,
        expected: example.expectedOutput,
      },
    ]);
    setTestResults([]);
    setAnalysisMode('');
    setErrorLine(null);
    setExecutionNotice(null);
    resetExecution();
  };

  const updateTestCase = (
    id: string,
    field: 'input' | 'expected',
    value: string,
  ) => {
    setTestCases((current) =>
      current.map((testCase) =>
        testCase.id === id ? { ...testCase, [field]: value } : testCase,
      ),
    );
    setTestResults([]);
  };

  const addTestCase = () => {
    if (testCases.length >= MAX_TEST_CASES) return;
    setTestCases((current) => [
      ...current,
      { id: crypto.randomUUID(), input: '', expected: '' },
    ]);
    setTestResults([]);
  };

  // Move forward
  const handleNext = () => {
    setIsPlaying(false);
    if (currentStep < steps.length - 1) {
      const nextIndex = currentStep + 1;

      nextStep();

      if (nextIndex === steps.length - 1) {
        setStatus('completed');
      } else {
        setStatus('paused');
      }
    }
  };

  // Move backward
  const handlePrevious = () => {
    setIsPlaying(false);
    if (currentStep > 0) {
      previousStep();
      setStatus('paused');
    }
  };

  const handlePlayPause = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setStatus('paused');
      return;
    }
    if (currentStep >= steps.length - 1) goToStep(0);
    setStatus('paused');
    setIsPlaying(true);
  };

  // Synchronize Monaco highlighting with execution
  useEffect(() => {
    const editor = editorRef.current;

    if (!editor) return;

    if (!activeExecution) {
      decorationIds.current = editor.deltaDecorations(decorationIds.current, []);
      return;
    }

    decorationIds.current = editor.deltaDecorations(decorationIds.current, [
      {
        range: {
          startLineNumber: activeExecution.line,
          startColumn: 1,
          endLineNumber: activeExecution.line,
          endColumn: 1,
        },
        options: {
          isWholeLine: true,
          className: 'executing-line-highlight',
          glyphMarginClassName: 'executing-line-glyph',
        },
      },
    ]);

    editor.revealLineInCenter(activeExecution.line);
  }, [activeExecution]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const lineCount = editor.getModel()?.getLineCount() ?? 0;
    if (errorLine === null || errorLine > lineCount) {
      errorDecorationIds.current = editor.deltaDecorations(errorDecorationIds.current, []);
      return;
    }
    errorDecorationIds.current = editor.deltaDecorations(errorDecorationIds.current, [
      {
        range: {
          startLineNumber: errorLine,
          startColumn: 1,
          endLineNumber: errorLine,
          endColumn: 1,
        },
        options: {
          isWholeLine: true,
          className: 'compiler-error-highlight',
          glyphMarginClassName: 'compiler-error-glyph',
        },
      },
    ]);
    editor.revealLineInCenter(errorLine);
  }, [code, errorLine]);

  const dataStructures = activeExecution?.dataStructures;
  const visibleDataStructures = {
    arrays: dataStructures?.arrays.filter((structure) => structure.detected) ?? [],
    stacks: dataStructures?.stacks.filter((structure) => structure.detected) ?? [],
    queues: dataStructures?.queues.filter((structure) => structure.detected) ?? [],
    linkedLists: dataStructures?.linkedLists.filter((structure) => structure.detected) ?? [],
    binarySearchTrees:
      dataStructures?.binarySearchTrees.filter((structure) => structure.detected) ?? [],
    trees: dataStructures?.trees.filter((structure) => structure.detected) ?? [],
    heaps: dataStructures?.heaps.filter((structure) => structure.detected) ?? [],
    graphs: dataStructures?.graphs.filter((structure) => structure.detected) ?? [],
    hashTables: dataStructures?.hashTables.filter((structure) => structure.detected) ?? [],
    tries: dataStructures?.tries.filter((structure) => structure.detected) ?? [],
  };
  const hasVisibleDataStructures = Object.values(visibleDataStructures).some(
    (structures) => structures.length > 0,
  );

  return (
    <div className="app">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">V</span>
          <span>Visualize AI</span>
        </div>

        <p className="menu-label">WORKSPACE</p>

        <button className="nav-item active">⌘ Code Editor</button>

        <button
          className="nav-item"
          disabled
          title="Project saving is deferred"
        >
          ▤ My Projects — coming soon
        </button>

        <p className="menu-label">LEARN</p>

        <button className="nav-item" disabled title="Coming soon">
          ◇ Data Structures — coming soon
        </button>

        <button className="nav-item" disabled title="Coming soon">
          ⌘ Algorithms — coming soon
        </button>

        <div className="sidebar-bottom">
          <div className="profile">D</div>

          <div>
            <strong>Developer</strong>
            <small>Student account</small>
          </div>
        </div>
      </aside>

      {/* Main workspace */}
      <main className="main-content">
        <header className="topbar">
          <div>
            <h2>Code Workspace</h2>
            <p>Write, execute and visualize your code.</p>
          </div>

          <div className="topbar-status">
            <span className="status">
              ●{' '}
                {isPlaying
                  ? 'Playing'
                  : status === 'completed'
                ? 'Completed'
                : status === 'paused'
                  ? 'Paused'
                  : status === 'running'
                    ? 'Running'
                    : status === 'error'
                      ? 'Error'
                      : status === 'stopped'
                        ? 'Stopped'
                        : 'System ready'}
            </span>
            {analysisMode && (
              <span className="muted">
                {analysisMode === 'runtime' ? 'Runtime trace' : 'Estimated trace'}
              </span>
            )}
            <div
              className={`runtime-health runtime-health-${runtimeReadiness.state}`}
              role="status"
              aria-live="polite"
            >
              <span>{runtimeReadiness.message}</span>
              <button
                type="button"
                onClick={() => void refreshRuntimeReadiness()}
                disabled={runtimeReadiness.state === 'checking'}
              >
                {runtimeReadiness.state === 'checking' ? 'Checking…' : 'Check setup'}
              </button>
            </div>
          </div>
        </header>

        {executionNotice && (
          <div className={`execution-notice execution-notice-${executionNotice.kind}`} role="alert">
            <span>
              {executionNotice.line ? `Line ${executionNotice.line}: ` : ''}
              {executionNotice.message}
            </span>
            <button
              type="button"
              aria-label="Dismiss execution message"
              onClick={() => setExecutionNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        <section
          className={`workspace ${hasVisibleDataStructures ? 'workspace-with-visualizations' : ''}`}
        >
          {/* Code editor */}
          <div className="editor-panel panel">
            <div className="panel-header">
              <strong>Code Editor</strong>

              <select
                value={language}
                disabled={status === 'running' || isRunningTests}
                onChange={(event) => {
                  const nextLanguage = event.target.value;
                  if (!isSupportedLanguage(nextLanguage)) return;
                  setLanguage(nextLanguage);
                  setAnalysisMode('');
                  setCode(STARTER_CODE[nextLanguage]);
                  setInput('');
                  setErrorLine(null);
                  setTestResults([]);
                  setExecutionNotice(null);
                  resetExecution();
                }}
              >
                <option>Python</option>
                <option>Java</option>
                <option>C</option>
              </select>
              <select
                aria-label="Load code example"
                defaultValue=""
                disabled={status === 'running' || isRunningTests}
                onChange={(event) => {
                  if (event.target.value) loadExample(event.target.value);
                }}
              >
                <option value="">Load example…</option>
                {CODE_EXAMPLES.map((example) => (
                  <option key={example.id} value={example.id}>
                    {example.language}: {example.title} — {example.description}
                  </option>
                ))}
              </select>
            </div>

            <div className="editor-body">
              <div className="editor-toolbar">
                <span>
                  main.
                  {language === 'Python' ? 'py' : language === 'Java' ? 'java' : 'c'}
                </span>

                <span>● Ready</span>
              </div>

              <div className="monaco-container">
                <Editor
                  height="clamp(360px, 56vh, 680px)"
                  language={language.toLowerCase()}
                  theme="vs-dark"
                  value={code}
                  onChange={(value) => {
                    setCode(value ?? '');
                    setErrorLine(null);
                    setTestResults([]);
                    setExecutionNotice(null);
                  }}
                  onMount={handleEditorMount}
                  options={{
                    minimap: {
                      enabled: true,
                    },
                    fontSize: 14,
                    lineNumbers: 'on',
                    roundedSelection: true,
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 4,
                    insertSpaces: true,
                    wordWrap: 'on',
                    glyphMargin: true,
                    padding: {
                      top: 15,
                    },
                  }}
                />
              </div>
              <details className="program-input">
                <summary>Program input (optional)</summary>
                <textarea
                  aria-label="Program input"
                  disabled={status === 'running' || isRunningTests}
                  onChange={(event) => {
                    setInput(event.target.value);
                    setTestResults([]);
                    setExecutionNotice(null);
                  }}
                  placeholder="Enter input here, one line for each read operation."
                  value={input}
                />
              </details>
              <details className="test-cases-panel">
                <summary>Custom test cases</summary>
                <p>Expected output is compared exactly, ignoring trailing line breaks.</p>
                {testCases.map((testCase, index) => {
                  const result = testResults.find((item) => item.id === testCase.id);
                  return (
                    <div className="test-case" key={testCase.id}>
                      <div className="test-case-heading">
                        <strong>Test {index + 1}</strong>
                        {testCases.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove test ${index + 1}`}
                            disabled={status === 'running' || isRunningTests}
                            onClick={() => {
                              setTestCases((current) =>
                                current.filter((item) => item.id !== testCase.id),
                              );
                              setTestResults([]);
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <label>
                        Input
                        <textarea
                          aria-label={`Input for test ${index + 1}`}
                          disabled={status === 'running' || isRunningTests}
                          onChange={(event) =>
                            updateTestCase(testCase.id, 'input', event.target.value)
                          }
                          value={testCase.input}
                        />
                      </label>
                      <label>
                        Expected output
                        <textarea
                          aria-label={`Expected output for test ${index + 1}`}
                          disabled={status === 'running' || isRunningTests}
                          onChange={(event) =>
                            updateTestCase(testCase.id, 'expected', event.target.value)
                          }
                          value={testCase.expected}
                        />
                      </label>
                      {result && (
                        <div
                          className={`test-result ${result.passed ? 'test-result-passed' : 'test-result-failed'}`}
                          role="status"
                        >
                          <strong>{result.passed ? 'Passed' : 'Failed'}</strong>
                          {result.error && <span>{result.error}</span>}
                          {!result.passed && (
                            <div className="test-result-output">
                                <span>Expected output</span>
                                <pre>{result.expected || '(empty)'}</pre>
                              <span>Actual output</span>
                              <pre>{result.actual || '(empty)'}</pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {testResults.length > 0 && (
                  <p className="test-summary" role="status">
                    {testResults.filter((result) => result.passed).length} of {testResults.length}{' '}
                    tests passed.
                  </p>
                )}
                <div className="test-case-actions">
                  <button
                    type="button"
                    disabled={testCases.length >= MAX_TEST_CASES || status === 'running'}
                    onClick={addTestCase}
                  >
                    Add test case
                  </button>
                  <button
                    type="button"
                    className="run-button"
                    disabled={testCases.length === 0 || status === 'running'}
                    onClick={handleRunTests}
                  >
                    {isRunningTests ? 'Running tests…' : 'Run tests'}
                  </button>
                </div>
              </details>
            </div>

            <div className="editor-actions">
              <button className="run-button" onClick={handleRun} disabled={status === 'running'}>
                ▶ Run Code
              </button>

              {status === 'running' && (
                <button className="stop-button" onClick={handleStop}>
                  ■ Stop
                </button>
              )}

              <button className="reset-button" onClick={handleReset}>
                ↻ Reset
              </button>
            </div>

            {activeExecution?.variables.length ? (
              <section className="panel variables-panel">
                <div className="panel-header">
                  <strong>Variables</strong>
                  <span className="muted">Live values</span>
                </div>
                <div className="variable-list">
                  {activeExecution.variables.map((variable) => (
                    <div
                      className="variable-row"
                      key={`${variable.scopeId ?? ''}:${variable.name}`}
                    >
                      <div>
                        <strong>{variable.name}</strong>
                        <small>{variable.type}</small>
                      </div>
                      <code>{String(variable.value)}</code>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          {/* Right-side panels */}
          {steps.length > 0 && (
            <div className="right-panel">
              {/* Execution visualization */}
              <section className="panel visualization-panel">
                <div className="panel-header">
                  <strong>Execution Visualization</strong>

                  <span className="muted">Line {activeExecution?.line ?? '-'}</span>
                </div>

                {activeExecution && (
                  <div className="active-step">
                    <span className="active-step-indicator">▶</span>
                    <div>
                      <strong>Step {activeExecution.step}</strong>
                      <span>Executing line {activeExecution.line}</span>
                    </div>
                  </div>
                )}

                {hasVisibleDataStructures && (
                  <div className="dsa-visualization-grid">
                    {visibleDataStructures.arrays.map((array) => (
                      <ArrayVisualization
                        key={array.name}
                        values={array.values}
                        activeIndex={array.activeIndex}
                        variableName={array.name}
                        operation={array.operation}
                        estimated={array.estimated}
                        detected={array.detected}
                      />
                    ))}
                    {visibleDataStructures.stacks.map((stack) => (
                      <StackVisualization
                        key={stack.name}
                        values={stack.values}
                        activeIndex={stack.activeIndex}
                        variableName={stack.name}
                        operation={stack.operation}
                        estimated={stack.estimated}
                        detected={stack.detected}
                      />
                    ))}
                    {visibleDataStructures.queues.map((queue) => (
                      <QueueVisualization
                        key={queue.name}
                        values={queue.values}
                        activeIndex={queue.activeIndex}
                        variableName={queue.name}
                        operation={queue.operation}
                        estimated={queue.estimated}
                        detected={queue.detected}
                      />
                    ))}
                    {visibleDataStructures.linkedLists.map((linkedList) => (
                      <LinkedListVisualization
                        key={linkedList.name}
                        values={linkedList.values}
                        activeIndex={linkedList.activeIndex}
                        variableName={linkedList.name}
                        operation={linkedList.operation}
                        estimated={linkedList.estimated}
                        detected={linkedList.detected}
                      />
                    ))}
                    {visibleDataStructures.binarySearchTrees.map((tree) => (
                      <TreeVisualization
                        key={tree.name}
                        root={
                          tree.visualization?.kind === 'tree' ? tree.visualization.root : null
                        }
                        variableName={tree.name}
                        variant="binary-search-tree"
                        operation={tree.operation}
                        estimated={tree.estimated}
                        activeValue={tree.activeValue}
                      />
                    ))}
                    {visibleDataStructures.trees.map((tree) => (
                      <TreeVisualization
                        key={tree.name}
                        root={tree.visualization?.kind === 'tree' ? tree.visualization.root : null}
                        variableName={tree.name}
                        variant="tree"
                        operation={tree.operation}
                        estimated={tree.estimated}
                        activeValue={tree.activeValue}
                      />
                    ))}
                    {visibleDataStructures.heaps.map((heap) => (
                      <HeapVisualization
                        key={heap.name}
                        values={heap.values}
                        variableName={heap.name}
                        operation={heap.operation}
                        estimated={heap.estimated}
                        activeIndex={heap.activeIndex}
                      />
                    ))}
                    {visibleDataStructures.graphs.map((graph) => (
                      <GraphVisualization
                        key={graph.name}
                        nodes={graph.visualization?.kind === 'graph' ? graph.visualization.nodes : []}
                        edges={graph.visualization?.kind === 'graph' ? graph.visualization.edges : []}
                        variableName={graph.name}
                        operation={graph.operation}
                        estimated={graph.estimated}
                        activeValue={graph.activeValue}
                      />
                    ))}
                    {visibleDataStructures.hashTables.map((table) => (
                      <HashTableVisualization
                        key={table.name}
                        entries={
                          table.visualization?.kind === 'hash-table'
                            ? table.visualization.entries
                            : []
                        }
                        variableName={table.name}
                        operation={table.operation}
                        estimated={table.estimated}
                        activeKey={table.activeKey}
                      />
                    ))}
                    {visibleDataStructures.tries.map((trie) => (
                      <TreeVisualization
                        key={trie.name}
                        root={trie.visualization?.kind === 'trie' ? trie.visualization.root : null}
                        variableName={trie.name}
                        variant="trie"
                        operation={trie.operation}
                        estimated={trie.estimated}
                        activeValue={trie.activeValue}
                      />
                    ))}
                  </div>
                )}

                {/* Execution controls */}
                <div className="timeline">
                  <div className="timeline-controls">
                    <button
                      onClick={() => {
                        setIsPlaying(false);
                        goToStep(0);
                        setStatus('paused');
                      }}
                      disabled={steps.length === 0 || currentStep === 0}
                      aria-label="Go to first step"
                    >
                      ⏮
                    </button>
                    <button
                      onClick={handlePrevious}
                      disabled={steps.length === 0 || currentStep === 0}
                    >
                      ◀ Previous
                    </button>
                    <button
                      onClick={handlePlayPause}
                      disabled={steps.length === 0}
                      aria-label={isPlaying ? 'Pause trace playback' : 'Play trace'}
                    >
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <label className="playback-speed">
                      Speed
                      <select
                        aria-label="Playback speed"
                        value={playbackDelay}
                        onChange={(event) => setPlaybackDelay(Number(event.target.value))}
                      >
                        <option value={1600}>0.5×</option>
                        <option value={800}>1×</option>
                        <option value={400}>2×</option>
                      </select>
                    </label>

                    <span>
                      Step {steps.length > 0 ? currentStep + 1 : 0}
                      {' / '}
                      {steps.length}
                    </span>

                    <button
                      onClick={() => {
                        setIsPlaying(false);
                        goToStep(steps.length - 1);
                        setStatus('completed');
                      }}
                      disabled={steps.length === 0 || currentStep === steps.length - 1}
                      aria-label="Go to last step"
                    >
                      ⏭
                    </button>
                    <button
                      onClick={handleNext}
                      disabled={steps.length === 0 || currentStep === steps.length - 1}
                    >
                      Next ▶
                    </button>
                  </div>
                </div>
              </section>

              {/* Console */}
              <section className="panel output-panel">
                <div className="panel-header">
                  <strong>Console Output</strong>
                  <span className="muted">Terminal</span>
                </div>

                <pre>{activeExecution?.output || 'No output yet.'}</pre>
              </section>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
