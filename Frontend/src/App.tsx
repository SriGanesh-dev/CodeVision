import { useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';

import { useExecutionStore } from './store/executionStore';
import {
  ALGORITHM_PRESETS,
  generateAlgorithmSteps,
  type AlgorithmPresetId,
} from './algorithms/presets';
import {
  CODE_EXAMPLES,
  STARTER_CODE,
  type SupportedLanguage,
} from './codeExamples';
import { getApiErrorMessage, getErrorLine, normalizeOutput } from './traceUiUtils';
import {
  requestTrace,
  useTraceRunner,
  type ExecutionNotice,
} from './hooks/useTraceRunner';

import HeaderBar from './components/workspace/HeaderBar';
import EditorDrawer, {
  type LeftTab,
  type TestCase,
  type TestResult,
} from './components/workspace/EditorDrawer';
import VariablesPanel from './components/workspace/VariablesPanel';
import CallStackPanel from './components/workspace/CallStackPanel';
import TimelineBar from './components/workspace/TimelineBar';

import ArrayVisualization from './components/visualization/ArrayVisualization';
import StackVisualization from './components/visualization/StackVisualization';
import QueueVisualization from './components/visualization/QueueVisualization';
import LinkedListVisualization from './components/visualization/LinkedListVisualization';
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
type RightView = 'split' | 'visuals' | 'variables' | 'callstack';
type WorkspaceMode = 'code' | 'algorithms';

const MAX_TEST_CASES = 5;

function readInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem('codevision-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

type AppProps = {
  token: string;
  user: AuthUser;
  onLogout: () => void;
};

function App({ token, user, onLogout }: AppProps) {
function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('code');
  const [language, setLanguage] = useState<SupportedLanguage>('Python');
  const [analysisMode, setAnalysisMode] = useState<'runtime' | 'estimated' | ''>('');
  const [input, setInput] = useState('');
  const [executionNotice, setExecutionNotice] = useState<ExecutionNotice | null>(null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackDelay, setPlaybackDelay] = useState(800);
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [leftTab, setLeftTab] = useState<LeftTab>('console');
  const [rightView, setRightView] = useState<RightView>('split');
  const [expandedCardKey, setExpandedCardKey] = useState<string | null>(null);
  const [code, setCode] = useState(STARTER_CODE.Python);

  // Algorithm Mode state
  const [activePresetId, setActivePresetId] = useState<AlgorithmPresetId>('bubble-sort');
  const [algoInput, setAlgoInput] = useState(ALGORITHM_PRESETS[0].defaultInput);

  // Drag-resizable split pane ratios (%)
  const [splitPercent, setSplitPercent] = useState(46);
  const [editorHeightPercent, setEditorHeightPercent] = useState(64);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const leftPaneRef = useRef<HTMLElement | null>(null);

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

  const {
    activeTraceId,
    setActiveTraceId,
    runtimeReadiness,
    refreshRuntimeReadiness,
    runTrace,
    stopTrace,
    cancelPending,
  } = useTraceRunner({
    setSteps,
    setStatus,
    setAnalysisMode,
    setErrorLine,
    setExecutionNotice,
    onAfterRun: (hasOutput) => {
      if (hasOutput) setLeftTab('console');
    },
  });

  const testGenerationRef = useRef(0);
  const testStopRef = useRef(false);

  const activeExecution = steps[currentStep];
  const previousExecution = currentStep > 0 ? steps[currentStep - 1] : undefined;
  const activePreset =
    ALGORITHM_PRESETS.find((p) => p.id === activePresetId) ?? ALGORITHM_PRESETS[0];

  // Apply theme to root element & persist
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('codevision-theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const previousVariableMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of previousExecution?.variables ?? []) {
      map.set(`${v.scopeId ?? ''}:${v.name}`, String(v.value));
    }
    return map;
  }, [previousExecution]);

  // Playback timer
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

  // Keyboard shortcuts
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
          nextStep();
          setStatus(currentStep + 1 === steps.length - 1 ? 'completed' : 'paused');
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

  // Drag resize handlers
  const startVerticalResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = workspaceRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (moveEvent: PointerEvent) => {
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(72, Math.max(26, pct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('is-resizing-col');
    };
    document.body.classList.add('is-resizing-col');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startHorizontalResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = leftPaneRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (moveEvent: PointerEvent) => {
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      setEditorHeightPercent(Math.min(82, Math.max(30, pct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('is-resizing-row');
    };
    document.body.classList.add('is-resizing-row');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Monaco editor references
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const decorationIds = useRef<string[]>([]);
  const errorDecorationIds = useRef<string[]>([]);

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

  const handleRun = () => {
    setIsPlaying(false);
    setTestResults([]);
    setExpandedCardKey(null);
    void runTrace(code, language, input);
  };

  const handleRunAlgorithm = (presetId = activePresetId, customInput = algoInput) => {
    setIsPlaying(false);
    setExpandedCardKey(null);
    setExecutionNotice(null);
    const presetSteps = generateAlgorithmSteps(presetId, customInput);
    setAnalysisMode('');
    setSteps(presetSteps);
    setStatus(presetSteps.length > 0 ? 'paused' : 'idle');
  };

  const handleReset = () => {
    if (activeTraceId) void stopTrace();
    cancelPending();
    testGenerationRef.current += 1;
    testStopRef.current = true;
    setIsPlaying(false);
    setIsRunningTests(false);
    setErrorLine(null);
    setExpandedCardKey(null);
    resetExecution();
    setAnalysisMode('');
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
    setWorkspaceMode('code');
    setLanguage(example.language);
    setCode(example.code);
    setInput(example.input);
    setTestCases([{ id: 'case-1', input: example.input, expected: example.expectedOutput }]);
    setTestResults([]);
    setAnalysisMode('');
    setErrorLine(null);
    setExpandedCardKey(null);
    setExecutionNotice(null);
    resetExecution();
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
    const generation = ++testGenerationRef.current;
    testStopRef.current = false;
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
        if (testGenerationRef.current !== generation || testStopRef.current) break;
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
          testStopRef.current = true;
          break;
        }
      }
      if (testGenerationRef.current !== generation) return;
      if (testStopRef.current) {
        setStatus('stopped');
        setExecutionNotice({ kind: 'stopped', message: 'Test run stopped.' });
      } else {
        setStatus('completed');
      }
    } catch (error) {
      if (testGenerationRef.current !== generation) return;
      const message = getApiErrorMessage(error, 'Test run failed.');
      results.push({ id: activeCase.id, passed: false, actual: '', expected: activeCase.expected, error: message });
      setTestResults([...results]);
      setStatus('error');
      setExecutionNotice({ kind: 'error', message });
    } finally {
      if (testGenerationRef.current === generation) {
        setIsRunningTests(false);
        setActiveTraceId(null);
      }
    }
  };

  const dataStructures = activeExecution?.dataStructures;
  const vizCards: Array<{ key: string; wide?: boolean; element: React.ReactNode }> = [
    ...(dataStructures?.arrays.filter((s) => s.detected) ?? []).map((array) => ({
      key: `array:${array.name}`,
      element: (
        <ArrayVisualization
          values={array.values}
          activeIndex={array.activeIndex}
          secondaryIndex={array.secondaryIndex}
          variableName={array.name}
          operation={array.operation}
          estimated={array.estimated}
          detected={array.detected}
          badge={array.badge}
        />
      ),
    })),
    ...(dataStructures?.stacks.filter((s) => s.detected) ?? []).map((stack) => ({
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
    ...(dataStructures?.queues.filter((s) => s.detected) ?? []).map((queue) => ({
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
    ...(dataStructures?.linkedLists.filter((s) => s.detected) ?? []).map((ll) => ({
      key: `linkedList:${ll.name}`,
      wide: ll.values.length > 4,
      element: (
        <LinkedListVisualization
          values={ll.values}
          activeIndex={ll.activeIndex}
          variableName={ll.name}
          operation={ll.operation}
          estimated={ll.estimated}
          detected={ll.detected}
        />
      ),
    })),
    ...(dataStructures?.binarySearchTrees.filter((s) => s.detected) ?? []).map((tree) => ({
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
          badge={tree.badge}
        />
      ),
    })),
    ...(dataStructures?.trees.filter((s) => s.detected) ?? []).map((tree) => ({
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
          badge={tree.badge}
        />
      ),
    })),
    ...(dataStructures?.heaps.filter((s) => s.detected) ?? []).map((heap) => ({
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
    ...(dataStructures?.graphs.filter((s) => s.detected) ?? []).map((graph) => ({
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
          directed={graph.visualization?.kind === 'graph' ? graph.visualization.directed : true}
          badge={graph.badge}
        />
      ),
    })),
    ...(dataStructures?.hashTables.filter((s) => s.detected) ?? []).map((table) => ({
      key: `hash:${table.name}`,
      element: (
        <HashTableVisualization
          entries={table.visualization?.kind === 'hash-table' ? table.visualization.entries : []}
          variableName={table.name}
          operation={table.operation}
          estimated={table.estimated}
          activeKey={table.activeKey}
        />
      ),
    })),
    ...(dataStructures?.tries.filter((s) => s.detected) ?? []).map((trie) => ({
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
          badge={trie.badge}
        />
      ),
    })),
  ];

  const hasVisibleDataStructures = vizCards.length > 0;
  const callStack = activeExecution?.callStack ?? [];

  return (
    <div className="ide-shell">
      <HeaderBar
        workspaceMode={workspaceMode}
        onModeChange={(mode) => {
          setWorkspaceMode(mode);
          setIsPlaying(false);
          if (mode === 'algorithms' && steps.length === 0) {
            handleRunAlgorithm(activePresetId, algoInput);
          }
        }}
        language={language}
        onLanguageChange={switchLanguage}
        onLoadExample={loadExample}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        runtimeReadiness={runtimeReadiness}
        onRefreshHealth={() => void refreshRuntimeReadiness()}
        status={status}
        isPlaying={isPlaying}
        isRunningTests={isRunningTests}
        analysisMode={analysisMode}
        onRun={handleRun}
        onStop={() => void stopTrace()}
        onReset={handleReset}
      />

      {executionNotice && (
        <div className={`notice-banner notice-${executionNotice.kind}`} role="alert">
          <span className="notice-message">
            {executionNotice.line ? <strong>Line {executionNotice.line}: </strong> : null}
            {executionNotice.message}
          </span>
          <button type="button" onClick={() => setExecutionNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <main
        ref={workspaceRef}
        className="ide-workspace ide-workspace-resizable"
        style={{
          gridTemplateColumns: `minmax(280px, ${splitPercent}%) 8px minmax(300px, 1fr)`,
        }}
      >
        {/* LEFT PANE */}
        <section ref={leftPaneRef} className="pane pane-left">
          {workspaceMode === 'algorithms' ? (
            <div className="algo-panel">
              <div className="algo-header">
                <strong>Algorithm Presets</strong>
                <span className="meta-muted">Runs locally — no Docker needed</span>
              </div>
              <div className="algo-grid">
                {ALGORITHM_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`algo-preset-card${activePresetId === preset.id ? ' active' : ''}`}
                    onClick={() => {
                      setActivePresetId(preset.id);
                      setAlgoInput(preset.defaultInput);
                      handleRunAlgorithm(preset.id, preset.defaultInput);
                    }}
                  >
                    <div className="algo-card-top">
                      <span className="quick-example-lang">{preset.category}</span>
                      <code className="algo-complexity">{preset.complexity}</code>
                    </div>
                    <strong>{preset.name}</strong>
                    <small>{preset.description}</small>
                  </button>
                ))}
              </div>
              <div className="algo-input-row">
                <input
                  type="text"
                  aria-label="Algorithm input"
                  value={algoInput}
                  onChange={(e) => setAlgoInput(e.target.value)}
                  placeholder={activePreset.defaultInput}
                />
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
                  className="btn-run btn-run-sm"
                  onClick={() => handleRunAlgorithm(activePresetId, algoInput)}
                >
                  ▶ Visualize
                </button>
              </div>
              <div className="editor-card algo-code-preview">
                <div className="pane-bar">
                  <div className="file-tab">
                    <span className="file-dot lang-python" aria-hidden="true" />
                    <span>{activePreset.name}</span>
                  </div>
                  <span className="active-line-pill">{activePreset.complexity}</span>
                </div>
                <pre className="algo-code-lines">
                  {activePreset.code.split('\n').map((line, i) => (
                    <div
                      key={i}
                      className={`algo-code-line${activeExecution?.line === i + 1 ? ' is-active' : ''}`}
                    >
                      <span className="algo-ln">{i + 1}</span>
                      <code>{line}</code>
                    </div>
                  ))}
                </pre>
              </div>
            </div>
          ) : (
            <>
              <div
                className="editor-card"
                style={{ flex: `0 0 ${editorHeightPercent}%`, minHeight: 160 }}
              >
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
                    theme={theme === 'dark' ? 'vs-dark' : 'vs'}
                    value={code}
                    onChange={(value) => {
                      setCode(value ?? '');
                      setErrorLine(null);
                      setTestResults([]);
                      setExecutionNotice(null);
                    }}
                    onMount={(editor) => {
                      editorRef.current = editor;
                    }}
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

              <div
                className="split-handle-h"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize code editor and console"
                title="Drag to resize"
                onPointerDown={startHorizontalResize}
              />

              <EditorDrawer
                leftTab={leftTab}
                onTabChange={setLeftTab}
                output={activeExecution?.output ?? ''}
                hasSteps={steps.length > 0}
                input={input}
                onInputChange={(val) => {
                  setInput(val);
                  setTestResults([]);
                  setExecutionNotice(null);
                }}
                testCases={testCases}
                testResults={testResults}
                maxTestCases={MAX_TEST_CASES}
                status={status}
                isRunningTests={isRunningTests}
                onAddTestCase={() => {
                  if (testCases.length >= MAX_TEST_CASES) return;
                  setTestCases((cur) => [...cur, { id: crypto.randomUUID(), input: '', expected: '' }]);
                  setTestResults([]);
                }}
                onUpdateTestCase={(id, field, value) => {
                  setTestCases((cur) => cur.map((tc) => (tc.id === id ? { ...tc, [field]: value } : tc)));
                  setTestResults([]);
                }}
                onRemoveTestCase={(id) => {
                  setTestCases((cur) => cur.filter((tc) => tc.id !== id));
                  setTestResults([]);
                }}
                onRunTests={() => void handleRunTests()}
              />
            </>
          )}
        </section>

        {/* DRAGGABLE VERTICAL RESIZE HANDLE */}
        <div
          className="split-handle-v"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor and inspector"
          title="Drag to resize panes"
          onPointerDown={startVerticalResize}
        />

        {/* RIGHT PANE */}
        <section className="pane pane-right">
          <div className="right-pane-bar">
            <div className="right-pane-title">
              <strong>Inspector</strong>
              {activeExecution && (
                <span className="step-context-pill">
                  Step {activeExecution.step} · L{activeExecution.line}
                </span>
              )}
              {activeExecution?.operationBadge && (
                <span className={`step-op-badge badge-${activeExecution.operationBadge.kind}`}>
                  {activeExecution.operationBadge.label}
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
                Vars {activeExecution?.variables.length ? `(${activeExecution.variables.length})` : ''}
              </button>
              <button
                type="button"
                className={rightView === 'callstack' ? 'active' : ''}
                onClick={() => setRightView('callstack')}
              >
                Stack {callStack.length > 0 ? `(${callStack.length})` : ''}
              </button>
            </div>
          </div>

          <div className={`right-pane-content view-${rightView}`}>
            {(rightView === 'split' || rightView === 'visuals') && (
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
                      <div className="empty-orb" aria-hidden="true">◈</div>
                      <h3>Ready to visualize</h3>
                      <p>
                        Run code on the left or switch to <strong>Algorithms</strong> mode to
                        instantly step through Sorting, Searching, Heap, Graph, and Recursion
                        visualizations.
                      </p>
                      <div className="quick-examples">
                        {CODE_EXAMPLES.filter((e) =>
                          ['python-bst', 'python-heap', 'python-graph-bfs', 'python-fibonacci'].includes(e.id),
                        ).map((example) => (
                          <button
                            key={example.id}
                            type="button"
                            className="quick-example-card"
                            onClick={() => loadExample(example.id)}
                          >
                            <span className="quick-example-lang">{example.category}</span>
                            <strong>{example.title}</strong>
                            <small>{example.description}</small>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : !hasVisibleDataStructures ? (
                    <div className="stage-empty stage-empty-compact">
                      <div className="empty-orb" aria-hidden="true">◇</div>
                      <h3>No data structures on this step</h3>
                      <p>
                        Step forward or inspect live variables and call stack frames below.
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
                                  onClick={() => setExpandedCardKey(isExpanded ? null : card.key)}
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

            {(rightView === 'split' || rightView === 'variables') && (
              <VariablesPanel
                variables={activeExecution?.variables ?? []}
                previousVariableMap={previousVariableMap}
                hasPreviousStep={previousExecution !== undefined}
                hasSteps={steps.length > 0}
                currentStep={currentStep}
              />
            )}

            {rightView === 'callstack' && (
              <CallStackPanel frames={callStack} hasSteps={steps.length > 0} />
            )}
          </div>
        </section>
      </main>

      <TimelineBar
        totalSteps={steps.length}
        currentStep={currentStep}
        activeLine={activeExecution?.line}
        operationBadge={activeExecution?.operationBadge}
        isPlaying={isPlaying}
        playbackDelay={playbackDelay}
        onFirst={() => {
          setIsPlaying(false);
          goToStep(0);
          setStatus('paused');
        }}
        onPrevious={() => {
          setIsPlaying(false);
          if (currentStep > 0) {
            previousStep();
            setStatus('paused');
          }
        }}
        onPlayPause={() => {
          if (isPlaying) {
            setIsPlaying(false);
            setStatus('paused');
            return;
          }
          if (currentStep >= steps.length - 1) goToStep(0);
          setStatus('paused');
          setIsPlaying(true);
        }}
        onNext={() => {
          setIsPlaying(false);
          if (currentStep < steps.length - 1) {
            nextStep();
            setStatus(currentStep + 1 === steps.length - 1 ? 'completed' : 'paused');
          }
        }}
        onLast={() => {
          setIsPlaying(false);
          goToStep(steps.length - 1);
          setStatus('completed');
        }}
        onScrub={(target) => {
          setIsPlaying(false);
          goToStep(target);
          setStatus(target >= steps.length - 1 ? 'completed' : 'paused');
        }}
        onSpeedChange={setPlaybackDelay}
      />
    </div>
  );
}

export default App;
