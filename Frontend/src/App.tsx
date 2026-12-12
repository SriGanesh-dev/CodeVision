
import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';

import { useExecutionStore } from './store/executionStore';
import type { ExecutionStep } from './types/execution';

import ArrayVisualization from './components/visualization/ArrayVisualization';
import StackVisualization from './components/visualization/StackVisualization';
import QueueVisualization from './components/visualization/QueueVisualization';

import './App.css';

interface TraceRuntimeValue {
  type?: 'array' | 'object' | 'reference' | 'special';
  items?: TraceRuntimeValue[];
  properties?: Record<string, TraceRuntimeValue>;
  value?: string;
}

interface TraceEvent {
  step: number;
  source: { line: number } | null;
  eventType: string;
  data: Record<string, unknown>;
}

function runtimeValueToDisplay(value: unknown): string | number | boolean | null {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null
  ) {
    return value;
  }
  if (typeof value === 'object' && value !== null) {
    const runtimeValue = value as TraceRuntimeValue;
    if (runtimeValue.type === 'array') {
      return JSON.stringify(
        (runtimeValue.items ?? []).map((item) => runtimeValueToDisplay(item)),
      );
    }
    if (runtimeValue.type === 'object') {
      return JSON.stringify(runtimeValue.properties ?? {});
    }
    if (runtimeValue.type === 'special') {
      return runtimeValue.value ?? 'undefined';
    }
  }
  return String(value);
}

function runtimeValueType(value: unknown): string {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'string';
  if (value === null) return 'null';
  if (typeof value === 'object' && value !== null) {
    const runtimeValue = value as TraceRuntimeValue;
    if (runtimeValue.type === 'array') return 'array';
    if (runtimeValue.type === 'object') return 'object';
  }
  return 'unknown';
}

function convertTraceEvents(events: TraceEvent[]): ExecutionStep[] {
  const variables = new Map<string, { name: string; value: string | number | boolean | null; type: string }>();
  const steps: ExecutionStep[] = [];
  let output = '';

  for (const event of events) {
    if (event.eventType === 'variable_declared' || event.eventType === 'variable_updated') {
      const variable = (event.data.variable as {
        name: string;
        value: unknown;
      } | undefined);
      if (!variable) continue;
      variables.set(variable.name, {
        name: variable.name,
        value: runtimeValueToDisplay(variable.value),
        type: runtimeValueType(variable.value),
      });

      if (event.source?.line) {
        const existing = steps.find((step) => step.line === event.source?.line);
        if (existing) existing.variables = Array.from(variables.values());
      }
    }

    if (event.eventType === 'output') {
      const text = typeof event.data.text === 'string' ? event.data.text : '';
      output = `${output}${text}`;
      if (steps.length > 0) steps[steps.length - 1]!.output = output;
    }

    if (event.eventType === 'line_executed') {
      const line = event.source?.line;
      if (!line) continue;
      const code = typeof event.data.code === 'string' ? event.data.code : '';
      let dataStructure: ExecutionStep['dataStructure'];
      const activeArray = Array.from(variables.values()).find(
        (variable) => variable.type === 'array',
      );
      if (activeArray) {
        try {
          const parsedValues = JSON.parse(String(activeArray.value));
          if (Array.isArray(parsedValues)) {
            dataStructure = {
              type: 'array',
              name: activeArray.name,
              values: parsedValues.filter(
                (value): value is number => typeof value === 'number',
              ),
              activeIndex: -1,
              operation: code,
            };
          }
        } catch {
          // Ignore values that cannot be represented as an array snapshot.
        }
      }
      steps.push({
        step: steps.length + 1,
        line,
        variables: Array.from(variables.values()),
        output,
        ...(dataStructure ? { dataStructure } : {}),
      });
    }
  }

  return steps;
}

// Sample execution data for testing.
// These steps simulate the execution of a Python program.

const sampleSteps: ExecutionStep[] = [
  {
    step: 1,
    line: 1,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
    ],
    output: '',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: -1,
      operation: 'Initialize array',
    },
  },

  {
    step: 2,
    line: 2,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
      {
        name: 'total',
        value: 0,
        type: 'int',
      },
    ],
    output: '',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: -1,
      operation: 'Initialize total',
    },
  },

  {
    step: 3,
    line: 5,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
      {
        name: 'total',
        value: 10,
        type: 'int',
      },
      {
        name: 'n',
        value: 10,
        type: 'int',
      },
    ],
    output: '',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: 0,
      operation: 'Access element 10',
    },
  },

  {
    step: 4,
    line: 5,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
      {
        name: 'total',
        value: 30,
        type: 'int',
      },
      {
        name: 'n',
        value: 20,
        type: 'int',
      },
    ],
    output: '',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: 1,
      operation: 'Access element 20',
    },
  },

  {
    step: 5,
    line: 5,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
      {
        name: 'total',
        value: 60,
        type: 'int',
      },
      {
        name: 'n',
        value: 30,
        type: 'int',
      },
    ],
    output: '',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: 2,
      operation: 'Access element 30',
    },
  },

  {
    step: 6,
    line: 7,
    variables: [
      {
        name: 'numbers',
        value: '[10, 20, 30]',
        type: 'list',
      },
      {
        name: 'total',
        value: 60,
        type: 'int',
      },
      {
        name: 'n',
        value: 30,
        type: 'int',
      },
    ],
    output: '60',
    dataStructure: {
      type: 'array',
      name: 'numbers',
      values: [10, 20, 30],
      activeIndex: -1,
      operation: 'Execution completed',
    },
  },
];

function App() {
  const [language, setLanguage] = useState('Python');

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

  // Run sample execution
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
      };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Failed to trace code');
      }
      const tracedSteps = convertTraceEvents(payload.events ?? []);
      setSteps(tracedSteps.length > 0 ? tracedSteps : sampleSteps);
      setStatus(tracedSteps.length > 0 ? 'paused' : 'idle');
    } catch (error) {
      setStatus('error');
      window.alert(error instanceof Error ? error.message : 'Failed to trace code');
    }
  };

  // Reset execution
  const handleReset = () => {
    resetExecution();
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
  const arrayData =
    activeExecution?.dataStructure?.type === 'array'
      ? activeExecution.dataStructure
      : null;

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

          <span className="status">
            ● {status === 'completed' ? 'Completed' : status === 'paused' ? 'Paused' : 'System ready'}
          </span>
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
                    <div className="variable-row" key={variable.name}>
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

              {/* Dynamic Array */}
              {arrayData && (
                <ArrayVisualization
                  values={arrayData.values}
                  activeIndex={arrayData.activeIndex}
                  variableName={arrayData.name}
                  operation={arrayData.operation}
                />
              )}

              {/* Render the active stack or queue snapshot from the execution step. */}
              <div className="dsa-visualization-grid">
                <StackVisualization
                  values={[10, 20, 30]}
                  activeIndex={arrayData?.activeIndex ?? -1}
                  demo
                />

                <QueueVisualization
                  values={[10, 20, 30]}
                  activeIndex={arrayData?.activeIndex ?? -1}
                  demo
                />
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
