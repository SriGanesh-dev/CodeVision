import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  STARTER_CODE,
  type SupportedLanguage,
} from './codeExamples';
import { getApiErrorMessage, getErrorLine, normalizeOutput } from './traceUiUtils';
import type { AuthUser } from './components/AuthScreen';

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

type LeftTab = 'console' | 'input' | 'tests';
type RightView = 'split' | 'visuals' | 'variables';

const MAX_TEST_CASES = 5;
const LANGUAGES: SupportedLanguage[] = ['Python', 'Java', 'C'];

async function requestTrace(
  code: string,
  language: SupportedLanguage,
  input: string,
  executionId: string,
  token: string,
): Promise<{ response: Response; payload: TraceResponse }> {
  const response = await fetch(`${API_BASE_URL}/api/trace`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      executionId,
      code,
      input,
      language: language.toLowerCase(),
    }),
  });
  return { response, payload: (await response.json()) as TraceResponse };
}

type AppProps = {
  token: string;
  user: AuthUser;
  onLogout: () => void;
};

function App({ token, user, onLogout }: AppProps) {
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
    message: 'Checking runtimes…',
  });
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackDelay, setPlaybackDelay] = useState(800);
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [leftTab, setLeftTab] = useState<LeftTab>('console');
  const [rightView, setRightView] = useState<RightView>('split');
  const [expandedCardKey, setExpandedCardKey] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);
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
  const previousExecution = currentStep > 0 ? steps[currentStep - 1] : undefined;

  const previousVariableMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of previousExecution?.variables ?? []) {
      map.set(`${v.scopeId ?? ''}:${v.name}`, String(v.value));
    }
    return map;
  }, [previousExecution]);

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
        throw new Error('Invalid runtime readiness response.');
      }

      const missingImages = [
        !payload.images.python ? 'Python' : null,
        !payload.images.java ? 'Java' : null,
        !payload.images.c ? 'C' : null,
      ].filter((lang): lang is string => lang !== null);
      const ready = response.ok && payload.dockerAvailable && missingImages.length === 0;
      return {
        state: ready ? 'ready' : 'not-ready',
        message: !payload.dockerAvailable
          ? 'Docker unavailable'
          : missingImages.length > 0
            ? `Missing: ${missingImages.join(', ')}`
            : ready
              ? 'Runtimes ready'
              : 'Runtimes not ready',
      };
    } catch (error) {
      return {
        state: 'unreachable',
        message:
          error instanceof Error && error.message !== 'Failed to fetch'
            ? error.message
            : 'Backend offline',
      };
    }
  }, []);

  const refreshRuntimeReadiness = useCallback(async () => {
    setRuntimeReadiness({ state: 'checking', message: 'Checking runtimes…' });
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

  // Keyboard shortcuts for animation playback
  useEffect(() => {
    if (steps.length === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.monaco-editor'))
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (isPlaying) {
          setIsPlaying(false);
          setStatus('paused');
        } else {
          if (currentStep >= steps.length - 1) goToStep(0);
          setStatus('paused');
          setIsPlaying(true);
        }
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        setIsPlaying(false);
        if (currentStep < steps.length - 1) {
          const nextIndex = currentStep + 1;
          nextStep();
          setStatus(nextIndex === steps.length - 1 ? 'completed' : 'paused');
        }
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        setIsPlaying(false);
        if (currentStep > 0) {
          previousStep();
          setStatus('paused');
        }
      } else if (event.code === 'Home') {
        event.preventDefault();
        setIsPlaying(false);
        goToStep(0);
        setStatus('paused');
      } else if (event.code === 'End') {
        event.preventDefault();
        setIsPlaying(false);
        goToStep(steps.length - 1);
        setStatus('completed');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentStep, goToStep, isPlaying, nextStep, previousStep, setStatus, steps.length]);

  // Monaco editor references
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const decorationIds = useRef<string[]>([]);
  const errorDecorationIds = useRef<string[]>([]);

  const handleEditorMount = (editor: MonacoEditor.IStandaloneCodeEditor) => {
    editorRef.current = editor;
  };

  const handleRun = async () => {
    const executionId = crypto.randomUUID();
    const generation = ++runGeneration.current;
    stopRequested.current = false;
    setIsPlaying(false);
    setErrorLine(null);
    setTestResults([]);
    setExpandedCardKey(null);
    setActiveTraceId(executionId);
    setExecutionNotice(null);
    setStatus('running');
    try {
      const { response, payload } = await requestTrace(
        code,
        language,
        input,
        executionId,
        token,
      );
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
        setLeftTab('console');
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
      if (payload.output) {
        setLeftTab('console');
      }
      if (payload.error) {
        setLeftTab('console');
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
      setLeftTab('console');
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
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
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
    setLeftTab('tests');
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
          token,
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

  const handleReset = () => {
    if (activeTraceId) void handleStop();
    runGeneration.current += 1;
    stopRequested.current = true;
    setIsPlaying(false);
    setIsRunningTests(false);
    setActiveTraceId(null);
    setErrorLine(null);
    setExpandedCardKey(null);
    resetExecution();
    setAnalysisMode('');
    setExecutionNotice(null);
  };

  const switchLanguage = (nextLanguage: SupportedLanguage) => {
    if (nextLanguage === language || status === 'running' || isRunningTests) return;
    setLanguage(nextLanguage);
    setAnalysisMode('');
    setCode(STARTER_CODE[nextLanguage]);
    setInput('');
    setErrorLine(null);
    setTestResults([]);
    setExpandedCardKey(null);
    setExecutionNotice(null);
    resetExecution();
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
    setExpandedCardKey(null);
    setExecutionNotice(null);
    resetExecution();
  };

  const updateTestCase = (id: string, field: 'input' | 'expected', value: string) => {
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

  const handleNext = () => {
    setIsPlaying(false);
    if (currentStep < steps.length - 1) {
      const nextIndex = currentStep + 1;
      nextStep();
      setStatus(nextIndex === steps.length - 1 ? 'completed' : 'paused');
    }
  };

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

  const handleCopyOutput = async () => {
    const text = activeExecution?.output ?? '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 1500);
    } catch {
      // Clipboard may be unavailable in some contexts
    }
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

  const vizCards: Array<{ key: string; wide?: boolean; element: React.ReactNode }> = [
    ...visibleDataStructures.arrays.map((array) => ({
      key: `array:${array.name}`,
      element: (
        <ArrayVisualization
          values={array.values}
          activeIndex={array.activeIndex}
          variableName={array.name}
          operation={array.operation}
          estimated={array.estimated}
          detected={array.detected}
        />
      ),
    })),
    ...visibleDataStructures.stacks.map((stack) => ({
      key: `stack:${stack.name}`,
      element: (
        <StackVisualization
          values={stack.values}
          activeIndex={stack.activeIndex}
          variableName={stack.name}
          operation={stack.operation}
          estimated={stack.estimated}
          detected={stack.detected}
        />
      ),
    })),
    ...visibleDataStructures.queues.map((queue) => ({
      key: `queue:${queue.name}`,
      element: (
        <QueueVisualization
          values={queue.values}
          activeIndex={queue.activeIndex}
          variableName={queue.name}
          operation={queue.operation}
          estimated={queue.estimated}
          detected={queue.detected}
        />
      ),
    })),
    ...visibleDataStructures.linkedLists.map((linkedList) => ({
      key: `linkedList:${linkedList.name}`,
      wide: linkedList.values.length > 4,
      element: (
        <LinkedListVisualization
          values={linkedList.values}
          activeIndex={linkedList.activeIndex}
          variableName={linkedList.name}
          operation={linkedList.operation}
          estimated={linkedList.estimated}
          detected={linkedList.detected}
        />
      ),
    })),
    ...visibleDataStructures.binarySearchTrees.map((tree) => ({
      key: `bst:${tree.name}`,
      wide: true,
      element: (
        <TreeVisualization
          root={tree.visualization?.kind === 'tree' ? tree.visualization.root : null}
          variableName={tree.name}
          variant="binary-search-tree"
          operation={tree.operation}
          estimated={tree.estimated}
          activeValue={tree.activeValue}
        />
      ),
    })),
    ...visibleDataStructures.trees.map((tree) => ({
      key: `tree:${tree.name}`,
      wide: true,
      element: (
        <TreeVisualization
          root={tree.visualization?.kind === 'tree' ? tree.visualization.root : null}
          variableName={tree.name}
          variant="tree"
          operation={tree.operation}
          estimated={tree.estimated}
          activeValue={tree.activeValue}
        />
      ),
    })),
    ...visibleDataStructures.heaps.map((heap) => ({
      key: `heap:${heap.name}`,
      wide: true,
      element: (
        <HeapVisualization
          values={heap.values}
          variableName={heap.name}
          operation={heap.operation}
          estimated={heap.estimated}
          activeIndex={heap.activeIndex}
        />
      ),
    })),
    ...visibleDataStructures.graphs.map((graph) => ({
      key: `graph:${graph.name}`,
      wide: true,
      element: (
        <GraphVisualization
          nodes={graph.visualization?.kind === 'graph' ? graph.visualization.nodes : []}
          edges={graph.visualization?.kind === 'graph' ? graph.visualization.edges : []}
          variableName={graph.name}
          operation={graph.operation}
          estimated={graph.estimated}
          activeValue={graph.activeValue}
        />
      ),
    })),
    ...visibleDataStructures.hashTables.map((table) => ({
      key: `hash:${table.name}`,
      element: (
        <HashTableVisualization
          entries={
            table.visualization?.kind === 'hash-table' ? table.visualization.entries : []
          }
          variableName={table.name}
          operation={table.operation}
          estimated={table.estimated}
          activeKey={table.activeKey}
        />
      ),
    })),
    ...visibleDataStructures.tries.map((trie) => ({
      key: `trie:${trie.name}`,
      wide: true,
      element: (
        <TreeVisualization
          root={trie.visualization?.kind === 'trie' ? trie.visualization.root : null}
          variableName={trie.name}
          variant="trie"
          operation={trie.operation}
          estimated={trie.estimated}
          activeValue={trie.activeValue}
        />
      ),
    })),
  ];

  const hasVisibleDataStructures = vizCards.length > 0;
  const statusLabel = isPlaying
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
              : 'Ready';

  const passedTestsCount = testResults.filter((r) => r.passed).length;

  return (
    <div className="ide-shell">
      {/* Slim Top Application Bar */}
      <header className="app-header">
        <div className="header-left">
          <div className="brand-mark">
            <span className="brand-logo" aria-hidden="true">
              V
            </span>
            <div className="brand-text">
              <strong>Visualize AI</strong>
              <span>Code &amp; DSA Studio</span>
            </div>
          </div>

          <div className="header-divider" aria-hidden="true" />

          {/* Language pill selector */}
          <div className="lang-switcher" role="group" aria-label="Programming language">
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                className={`lang-pill${language === lang ? ' active' : ''}`}
                disabled={status === 'running' || isRunningTests}
                onClick={() => switchLanguage(lang)}
              >
                {lang}
              </button>
            ))}
          </div>

          <select
            className="example-select"
            aria-label="Load code example"
            value=""
            disabled={status === 'running' || isRunningTests}
            onChange={(event) => {
              if (event.target.value) loadExample(event.target.value);
            }}
          >
            <option value="">Examples…</option>
            {CODE_EXAMPLES.map((example) => (
              <option key={example.id} value={example.id}>
                {example.language}: {example.title}
              </option>
            ))}
          </select>
        </div>

        <div className="header-right">
          <div
            className={`health-chip health-${runtimeReadiness.state}`}
            role="status"
            aria-live="polite"
            title={runtimeReadiness.message}
          >
            <span className="health-dot" aria-hidden="true" />
            <span className="health-text">{runtimeReadiness.message}</span>
            <button
              type="button"
              className="health-refresh"
              onClick={() => void refreshRuntimeReadiness()}
              disabled={runtimeReadiness.state === 'checking'}
              title="Re-check runtime setup"
            >
              {runtimeReadiness.state === 'checking' ? '…' : '↻'}
            </button>
          </div>

          <span className={`status-chip status-${isPlaying ? 'playing' : status}`}>
            <span className="status-dot" aria-hidden="true" />
            {statusLabel}
          </span>

          {analysisMode && (
            <span className={`trace-mode-chip mode-${analysisMode}`}>
              {analysisMode === 'runtime' ? 'Runtime' : 'Estimated'}
            </span>
          )}

          <div className="header-actions">
            <div className="account-menu" title={user.email}>
              <span className="account-avatar" aria-hidden="true">
                {user.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="account-name">{user.name}</span>
              <button type="button" className="account-logout" onClick={onLogout}>
                Sign out
              </button>
            </div>
            <button
              type="button"
              className="btn-reset"
              onClick={handleReset}
              title="Reset trace"
            >
              ↻ Reset
            </button>
            {status === 'running' ? (
              <button type="button" className="btn-stop" onClick={handleStop}>
                ■ Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn-run"
                onClick={handleRun}
                disabled={isRunningTests}
              >
                ▶ Run &amp; Visualize
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notice Banner (errors / timeouts / stopped) */}
      {executionNotice && (
        <div className={`notice-banner notice-${executionNotice.kind}`} role="alert">
          <span className="notice-message">
            {executionNotice.line ? <strong>Line {executionNotice.line}: </strong> : null}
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

      {/* Main Split IDE Workspace */}
      <main className="ide-workspace">
        {/* LEFT PANE: Code Editor + Tabbed Console / Input / Tests */}
        <section className="pane pane-left">
          <div className="editor-card">
            <div className="pane-bar">
              <div className="file-tab">
                <span className={`file-dot lang-${language.toLowerCase()}`} aria-hidden="true" />
                <span>
                  main.{language === 'Python' ? 'py' : language === 'Java' ? 'java' : 'c'}
                </span>
              </div>
              <div className="pane-bar-meta">
                {activeExecution ? (
                  <span className="active-line-pill">Line {activeExecution.line}</span>
                ) : (
                  <span className="meta-muted">{code.split('\n').length} lines</span>
                )}
              </div>
            </div>

            <div className="monaco-wrapper">
              <Editor
                height="100%"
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
                  minimap: { enabled: false },
                  fontSize: 13.5,
                  fontFamily: "'JetBrains Mono', ui-monospace, Consolas, monospace",
                  lineNumbers: 'on',
                  roundedSelection: true,
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  insertSpaces: true,
                  wordWrap: 'on',
                  glyphMargin: true,
                  padding: { top: 12, bottom: 12 },
                  renderLineHighlight: 'line',
                  smoothScrolling: true,
                }}
              />
            </div>
          </div>

          {/* Docked Console / Input / Tests Drawer */}
          <div className="drawer-card">
            <div className="drawer-tabs" role="tablist" aria-label="Editor tools">
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'console'}
                className={`drawer-tab${leftTab === 'console' ? ' active' : ''}`}
                onClick={() => setLeftTab('console')}
              >
                Console
                {activeExecution?.output && <span className="tab-dot" aria-hidden="true" />}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'input'}
                className={`drawer-tab${leftTab === 'input' ? ' active' : ''}`}
                onClick={() => setLeftTab('input')}
              >
                Input
                {input.trim() && <span className="tab-badge">•</span>}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'tests'}
                className={`drawer-tab${leftTab === 'tests' ? ' active' : ''}`}
                onClick={() => setLeftTab('tests')}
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

              {leftTab === 'console' && activeExecution?.output && (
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
                  {activeExecution?.output ? (
                    <pre className="console-output">{activeExecution.output}</pre>
                  ) : (
                    <p className="console-empty">
                      {steps.length > 0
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
                    onChange={(event) => {
                      setInput(event.target.value);
                      setTestResults([]);
                      setExecutionNotice(null);
                    }}
                    placeholder="Enter stdin values here (one line per read operation)…"
                    value={input}
                  />
                </div>
              )}

              {leftTab === 'tests' && (
                <div className="tests-panel" role="tabpanel" aria-label="Custom test cases">
                  <div className="tests-toolbar">
                    <span className="meta-muted">
                      Expected output ignores trailing line breaks.
                    </span>
                    <div className="tests-toolbar-actions">
                      <button
                        type="button"
                        className="drawer-mini-btn"
                        disabled={testCases.length >= MAX_TEST_CASES || status === 'running'}
                        onClick={addTestCase}
                      >
                        + Add case
                      </button>
                      <button
                        type="button"
                        className="btn-run btn-run-sm"
                        disabled={testCases.length === 0 || status === 'running'}
                        onClick={handleRunTests}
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
                                <span
                                  className={`test-pill ${result.passed ? 'passed' : 'failed'}`}
                                >
                                  {result.passed ? 'Passed' : 'Failed'}
                                </span>
                              )}
                              {testCases.length > 1 && (
                                <button
                                  type="button"
                                  className="test-remove-btn"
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
                            <div className="test-case-grid">
                              <label>
                                Input
                                <textarea
                                  aria-label={`Input for test ${index + 1}`}
                                  disabled={status === 'running' || isRunningTests}
                                  onChange={(event) =>
                                    updateTestCase(testCase.id, 'input', event.target.value)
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
                                    updateTestCase(testCase.id, 'expected', event.target.value)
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
        </section>

        {/* RIGHT PANE: Visualizations + Live Variables Watch */}
        <section className="pane pane-right">
          <div className="right-pane-bar">
            <div className="right-pane-title">
              <strong>Inspector</strong>
              {activeExecution && (
                <span className="step-context-pill">
                  Step {activeExecution.step} · Line {activeExecution.line}
                </span>
              )}
            </div>

            <div className="view-segmented" role="group" aria-label="Inspector layout">
              <button
                type="button"
                className={rightView === 'split' ? 'active' : ''}
                onClick={() => setRightView('split')}
              >
                Split
              </button>
              <button
                type="button"
                className={rightView === 'visuals' ? 'active' : ''}
                onClick={() => setRightView('visuals')}
              >
                Visuals {vizCards.length > 0 && `(${vizCards.length})`}
              </button>
              <button
                type="button"
                className={rightView === 'variables' ? 'active' : ''}
                onClick={() => setRightView('variables')}
              >
                Variables {activeExecution?.variables.length ? `(${activeExecution.variables.length})` : ''}
              </button>
            </div>
          </div>

          <div className={`right-pane-content view-${rightView}`}>
            {/* Visualization Stage */}
            {rightView !== 'variables' && (
              <div className="stage-card">
                <div className="stage-header">
                  <div className="stage-title">
                    <span>Data Structure Animations</span>
                    {hasVisibleDataStructures && (
                      <span className="count-pill">{vizCards.length}</span>
                    )}
                  </div>
                  {expandedCardKey && (
                    <button
                      type="button"
                      className="drawer-mini-btn"
                      onClick={() => setExpandedCardKey(null)}
                    >
                      Show all
                    </button>
                  )}
                </div>

                <div className="stage-body">
                  {steps.length === 0 ? (
                    <div className="stage-empty">
                      <div className="empty-orb" aria-hidden="true">
                        ◈
                      </div>
                      <h3>Ready to visualize</h3>
                      <p>
                        Write code on the left and press <strong>Run &amp; Visualize</strong> to
                        step through variables, arrays, stacks, queues, linked lists, trees, heaps,
                        graphs, and hash tables.
                      </p>
                      <div className="quick-examples">
                        {CODE_EXAMPLES.slice(0, 4).map((example) => (
                          <button
                            key={example.id}
                            type="button"
                            className="quick-example-card"
                            onClick={() => loadExample(example.id)}
                          >
                            <span className="quick-example-lang">{example.language}</span>
                            <strong>{example.title}</strong>
                            <small>{example.description}</small>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : !hasVisibleDataStructures ? (
                    <div className="stage-empty stage-empty-compact">
                      <div className="empty-orb" aria-hidden="true">
                        ◇
                      </div>
                      <h3>No data structures on this step</h3>
                      <p>
                        Step through the timeline or inspect live scalar variables below. Arrays,
                        stacks, queues, lists, trees, heaps, graphs, and maps appear automatically
                        as they are detected.
                      </p>
                    </div>
                  ) : (
                    <div className={`viz-grid${expandedCardKey ? ' viz-grid-single' : ''}`}>
                      {vizCards
                        .filter((card) => !expandedCardKey || card.key === expandedCardKey)
                        .map((card) => {
                          const isExpanded = expandedCardKey === card.key;
                          return (
                            <div
                              key={card.key}
                              className={`viz-grid-item${card.wide || isExpanded ? ' viz-grid-wide' : ''}`}
                            >
                              {card.element}
                              {vizCards.length > 1 && (
                                <button
                                  type="button"
                                  className="viz-expand-btn"
                                  title={isExpanded ? 'Collapse view' : 'Expand visualization'}
                                  aria-label={isExpanded ? 'Collapse view' : 'Expand visualization'}
                                  onClick={() =>
                                    setExpandedCardKey(isExpanded ? null : card.key)
                                  }
                                >
                                  {isExpanded ? '⤡' : '⤢'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Live Variables Watch Panel */}
            {rightView !== 'visuals' && (
              <div className="vars-card">
                <div className="stage-header">
                  <div className="stage-title">
                    <span>Variables</span>
                    {activeExecution?.variables.length ? (
                      <span className="count-pill">{activeExecution.variables.length}</span>
                    ) : null}
                  </div>
                  <span className="meta-muted">
                    {activeExecution ? 'Changed values highlighted' : 'Live watch'}
                  </span>
                </div>

                <div className="vars-body">
                  {activeExecution?.variables.length ? (
                    <div className="vars-grid">
                      {activeExecution.variables.map((variable) => {
                        const key = `${variable.scopeId ?? ''}:${variable.name}`;
                        const currentVal = String(variable.value);
                        const prevVal = previousVariableMap.get(key);
                        const hasChanged =
                          previousExecution !== undefined &&
                          prevVal !== undefined &&
                          prevVal !== currentVal;
                        const isNew = previousExecution !== undefined && prevVal === undefined;

                        return (
                          <div
                            className={`var-tile${hasChanged ? ' var-changed' : ''}${isNew ? ' var-new' : ''}`}
                            key={`${key}-${currentStep}`}
                          >
                            <div className="var-tile-top">
                              <strong className="var-name">{variable.name}</strong>
                              <span className="var-type">{variable.type}</span>
                            </div>
                            <code className="var-value">{currentVal}</code>
                            {hasChanged && (
                              <div className="var-delta">
                                <span>was</span> <code>{prevVal}</code>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="vars-empty">
                      {steps.length > 0
                        ? 'No variables in scope on this step.'
                        : 'Variables will appear here during execution.'}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Sticky Bottom Animation Timeline & Playback Bar */}
      <footer className="timeline-bar" aria-label="Execution animation controls">
        <div className="timeline-btn-group">
          <button
            type="button"
            className="tl-btn"
            onClick={() => {
              setIsPlaying(false);
              goToStep(0);
              setStatus('paused');
            }}
            disabled={steps.length === 0 || currentStep === 0}
            aria-label="Go to first step"
            title="First step (Home)"
          >
            ⏮
          </button>
          <button
            type="button"
            className="tl-btn"
            onClick={handlePrevious}
            disabled={steps.length === 0 || currentStep === 0}
            aria-label="Previous step"
            title="Previous step (←)"
          >
            ◀
          </button>
          <button
            type="button"
            className={`tl-btn tl-btn-play${isPlaying ? ' is-playing' : ''}`}
            onClick={handlePlayPause}
            disabled={steps.length === 0}
            aria-label={isPlaying ? 'Pause trace playback' : 'Play trace'}
            title="Play / Pause (Space)"
          >
            {isPlaying ? '⏸ Pause' : '▶ Play'}
          </button>
          <button
            type="button"
            className="tl-btn"
            onClick={handleNext}
            disabled={steps.length === 0 || currentStep === steps.length - 1}
            aria-label="Next step"
            title="Next step (→)"
          >
            ▶
          </button>
          <button
            type="button"
            className="tl-btn"
            onClick={() => {
              setIsPlaying(false);
              goToStep(steps.length - 1);
              setStatus('completed');
            }}
            disabled={steps.length === 0 || currentStep === steps.length - 1}
            aria-label="Go to last step"
            title="Last step (End)"
          >
            ⏭
          </button>
        </div>

        {/* Interactive Timeline Scrubber */}
        <div className="timeline-scrubber">
          <input
            type="range"
            className="scrubber-input"
            aria-label="Scrub execution step"
            min={0}
            max={Math.max(steps.length - 1, 0)}
            value={steps.length > 0 ? currentStep : 0}
            disabled={steps.length <= 1}
            onChange={(event) => {
              const targetStep = Number(event.target.value);
              setIsPlaying(false);
              goToStep(targetStep);
              setStatus(targetStep >= steps.length - 1 ? 'completed' : 'paused');
            }}
          />
          <div className="scrubber-labels">
            <span className="step-readout">
              {steps.length > 0 ? (
                <>
                  Step <strong>{currentStep + 1}</strong> / {steps.length}
                </>
              ) : (
                'No trace yet'
              )}
            </span>
            {activeExecution && (
              <span className="line-readout">Executing line {activeExecution.line}</span>
            )}
          </div>
        </div>

        <div className="timeline-right">
          <label className="speed-control">
            <span>Speed</span>
            <select
              aria-label="Playback speed"
              value={playbackDelay}
              onChange={(event) => setPlaybackDelay(Number(event.target.value))}
            >
              <option value={2000}>0.4×</option>
              <option value={1400}>0.6×</option>
              <option value={800}>1×</option>
              <option value={400}>2×</option>
              <option value={200}>4×</option>
            </select>
          </label>
          <span className="shortcut-hint" title="Keyboard shortcuts">
            Space · ←/→
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
