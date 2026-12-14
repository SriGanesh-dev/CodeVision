
import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';

import { useExecutionStore } from './store/executionStore';

import ArrayVisualization from './components/visualization/ArrayVisualization';
import StackVisualization from './components/visualization/StackVisualization';
import QueueVisualization from './components/visualization/QueueVisualization';
import LinkedListVisualization from './components/visualization/LinkedListVisualizarion';
import { convertTraceEvents, type TraceEvent } from './traceToSteps';

import './App.css';

function App() {
  const [language, setLanguage] = useState('Python');
  const [analysisMode, setAnalysisMode] = useState<'runtime' | 'estimated' | ''>('');

  const [code, setCode] = useState(
    'numbers = [10, 20, 30]\ntotal = 0\n\nfor n in numbers:\n    total += n\n\nprint(total)',
  );

  const {
    status,
    steps,
    currentStep,
    setSteps,
    setStatus,
    nextStep,
    previousStep,
    resetExecution,
  } = useExecutionStore();

  const activeExecution = steps[currentStep];

  // Monaco editor references
  const editorRef =
    useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const decorationIds = useRef<string[]>([]);

  // Mount Monaco editor
  const handleEditorMount = (
    editor: MonacoEditor.IStandaloneCodeEditor,
  ) => {
    editorRef.current = editor;
  };

  // Trace the selected language and convert its events into visual steps.
  const handleRun = async () => {
    setStatus('running');
    try {
      const response = await fetch('/api/trace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          language: language.toLowerCase(),
        }),
      });
      const payload = await response.json() as {
        events?: TraceEvent[];
        error?: string;
        status?: 'completed' | 'error';
        analysisMode?: 'runtime' | 'static';
      };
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
      setStatus(
        payload.status === 'error'
          ? 'error'
          : tracedSteps.length > 0
            ? 'paused'
            : 'idle',
      );
      if (payload.error) window.alert(payload.error);
    } catch (error) {
      setStatus('error');
      window.alert(error instanceof Error ? error.message : 'Failed to trace code');
    }
  };

  // Reset execution
  const handleReset = () => {
    resetExecution();
    setAnalysisMode('');
  };

  // Move forward
  const handleNext = () => {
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
    if (currentStep > 0) {
      previousStep();
      setStatus('paused');
    }
  };

  // Synchronize Monaco highlighting with execution
  useEffect(() => {
    const editor = editorRef.current;

    if (!editor) return;

    if (!activeExecution) {
      decorationIds.current = editor.deltaDecorations(
        decorationIds.current,
        [],
      );
      return;
    }

    decorationIds.current = editor.deltaDecorations(
      decorationIds.current,
      [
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
      ],
    );

    editor.revealLineInCenter(activeExecution.line);
  }, [activeExecution]);

  // Select the active array visualization data
  const dataStructures = activeExecution?.dataStructures ?? {
    arrays: [{ name: 'array', values: [], operation: '', estimated: language !== 'Python', detected: false }],
    stacks: [{ name: 'stack', values: [], operation: '', estimated: language !== 'Python', detected: false }],
    queues: [{ name: 'queue', values: [], operation: '', estimated: language !== 'Python', detected: false }],
    linkedLists: [{ name: 'linked list', values: [], operation: '', estimated: language !== 'Python', detected: false }],
  };

  return (
    <div className="app">

      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">V</span>
          <span>Visualize AI</span>
        </div>

        <p className="menu-label">WORKSPACE</p>

        <button className="nav-item active">
          ⌘ Code Editor
        </button>

        <button className="nav-item">
          ▤ My Projects
        </button>

        <p className="menu-label">LEARN</p>

        <button className="nav-item">
          ◇ Data Structures
        </button>

        <button className="nav-item">
          ⌘ Algorithms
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
            <p>
              Write, execute and visualize your code.
            </p>
          </div>

          <div className="topbar-status">
            <span className="status">
              ● {status === 'completed'
                ? 'Completed'
                : status === 'paused'
                  ? 'Paused'
                  : status === 'running'
                    ? 'Running'
                    : status === 'error'
                      ? 'Error'
                      : 'System ready'}
            </span>
            {analysisMode && (
              <span className="muted">
                {analysisMode === 'runtime' ? 'Runtime trace' : 'Estimated trace'}
              </span>
            )}
          </div>
        </header>

        <section className="workspace">

          {/* Code editor */}
          <div className="editor-panel panel">

            <div className="panel-header">
              <strong>Code Editor</strong>

              <select
                value={language}
                onChange={(event) => {
                  const nextLanguage = event.target.value;
                  setLanguage(nextLanguage);
                  setAnalysisMode('');
                  setCode(
                    nextLanguage === 'Java'
                      ? 'public class Main {\n    public static void main(String[] args) {\n        int total = 0;\n        for (int i = 1; i <= 3; i++) {\n            total += i;\n        }\n        System.out.println(total);\n    }\n}'
                      : nextLanguage === 'C'
                        ? 'int main() {\n    int total = 0;\n    for (int i = 0; i < 3; i++) {\n        total += i;\n    }\n    printf("%d\\n", total);\n    return 0;\n}'
                        : 'numbers = [10, 20, 30]\ntotal = 0\n\nfor n in numbers:\n    total += n\n\nprint(total)',
                  );
                  resetExecution();
                }}
              >
                <option>Python</option>
                <option>Java</option>
                <option>C</option>
              </select>
            </div>

            <div className="editor-body">

              <div className="editor-toolbar">
                <span>
                  main.
                  {language === 'Python'
                    ? 'py'
                    : language === 'Java'
                      ? 'java'
                      : 'c'}
                </span>

                <span>● Ready</span>
              </div>

              <div className="monaco-container">
                <Editor
                  height="440px"
                  language={language.toLowerCase()}
                  theme="vs-dark"
                  value={code}
                  onChange={(value) => setCode(value ?? '')}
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

            </div>

            <div className="editor-actions">

              <button
                className="run-button"
                onClick={handleRun}
              >
                ▶ Run Code
              </button>

              <button
                className="reset-button"
                onClick={handleReset}
              >
                ↻ Reset
              </button>

            </div>

            {/* Variable snapshots stay with the code they describe. */}
            <section className="panel variables-panel">
              <div className="panel-header">
                <strong>Variables</strong>
                <span className="muted">Live values</span>
              </div>

              {activeExecution?.variables.length ? (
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
              ) : (
                <p className="placeholder">No variables to display yet.</p>
              )}
            </section>
          </div>

          {/* Right-side panels */}
          <div className="right-panel">

            {/* Execution visualization */}
            <section className="panel visualization-panel">

              <div className="panel-header">
                <strong>Execution Visualization</strong>

                <span className="muted">
                  Line {activeExecution?.line ?? '-'}
                </span>
              </div>

              <div className="empty-state">

                {activeExecution ? (
                  <>
                    <div className="empty-icon">▶</div>

                    <h3>
                      Execution Step {activeExecution.step}
                    </h3>

                    <p>
                      Currently executing line {activeExecution.line}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="empty-icon">◇</div>

                    <h3>Ready to visualize</h3>

                    <p>
                      Run your code to explore its execution step by step.
                    </p>
                  </>
                )}

              </div>

              {/* Every structure reflects the active trace step, or stays visibly empty. */}
              <div className="dsa-visualization-grid">
                {dataStructures.arrays.map((array) => (
                  <ArrayVisualization
                    key={array.name}
                    values={array.values}
                    variableName={array.name || 'array'}
                    operation={array.operation}
                    estimated={array.estimated}
                    detected={array.detected}
                    hasTrace={Boolean(activeExecution)}
                  />
                ))}
                {dataStructures.stacks.map((stack) => (
                  <StackVisualization
                    key={stack.name}
                    values={stack.values}
                    variableName={stack.name}
                    operation={stack.operation}
                    estimated={stack.estimated}
                    detected={stack.detected}
                    hasTrace={Boolean(activeExecution)}
                  />
                ))}
                {dataStructures.queues.map((queue) => (
                  <QueueVisualization
                    key={queue.name}
                    values={queue.values}
                    variableName={queue.name}
                    operation={queue.operation}
                    estimated={queue.estimated}
                    detected={queue.detected}
                    hasTrace={Boolean(activeExecution)}
                  />
                ))}
                {dataStructures.linkedLists.map((linkedList) => (
                  <LinkedListVisualization
                    key={linkedList.name}
                    values={linkedList.values}
                    variableName={linkedList.name}
                    operation={linkedList.operation}
                    estimated={linkedList.estimated}
                    detected={linkedList.detected}
                    hasTrace={Boolean(activeExecution)}
                  />
                ))}
              </div>

              {/* Execution controls */}
              <div className="timeline">

                <button
                  onClick={handlePrevious}
                  disabled={
                    steps.length === 0 || currentStep === 0
                  }
                >
                  ◀ Previous
                </button>

                <span>
                  Step {steps.length > 0 ? currentStep + 1 : 0}
                  {' / '}
                  {steps.length}
                </span>

                <button
                  onClick={handleNext}
                  disabled={
                    steps.length === 0 ||
                    currentStep === steps.length - 1
                  }
                >
                  Next ▶
                </button>

              </div>

            </section>

            {/* Console */}
            <section className="panel output-panel">

              <div className="panel-header">
                <strong>Console Output</strong>
                <span className="muted">Terminal</span>
              </div>

              <pre>
                {activeExecution?.output || 'No output yet.'}
              </pre>

            </section>

          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
