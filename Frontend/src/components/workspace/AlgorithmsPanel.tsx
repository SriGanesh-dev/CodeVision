import { useState } from 'react';
import {
  ALGORITHM_PRESETS,
  type AlgorithmPresetId,
  type AlgorithmPresetMeta,
} from '../../algorithms/presets';

interface AlgorithmsPanelProps {
  activePresetId: AlgorithmPresetId;
  algoInput: string;
  activeLine?: number;
  onSelectPreset: (preset: AlgorithmPresetMeta) => void;
  onInputChange: (val: string) => void;
  onRun: () => void;
}

export default function AlgorithmsPanel({
  activePresetId,
  algoInput,
  activeLine,
  onSelectPreset,
  onInputChange,
  onRun,
}: AlgorithmsPanelProps) {
  const [category, setCategory] = useState<'All' | 'Sorting' | 'Searching' | 'Graph'>('All');
  const [codeLang, setCodeLang] = useState<'python' | 'java'>('python');

  const activePreset =
    ALGORITHM_PRESETS.find((p) => p.id === activePresetId) ?? ALGORITHM_PRESETS[0];

  const visiblePresets =
    category === 'All'
      ? ALGORITHM_PRESETS
      : ALGORITHM_PRESETS.filter((p) => p.category === category);

  const displayedCode = codeLang === 'java' ? activePreset.codeJava : activePreset.code;

  return (
    <div className="algo-panel">
      <div className="algo-header">
        <strong>Algorithm Visualizer</strong>
        <div className="lang-switcher" role="group" aria-label="Filter algorithms">
          {(['All', 'Sorting', 'Searching', 'Graph'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`lang-pill${category === cat ? ' active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="algo-grid">
        {visiblePresets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`algo-preset-card${activePresetId === preset.id ? ' active' : ''}`}
            onClick={() => onSelectPreset(preset)}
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
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={activePreset.defaultInput}
        />
        <button type="button" className="btn-run btn-run-sm" onClick={onRun}>
          ▶ Visualize
        </button>
      </div>

      <div className="editor-card algo-code-preview">
        <div className="pane-bar">
          <div className="file-tab">
            <span
              className={`file-dot ${codeLang === 'java' ? 'lang-java' : 'lang-python'}`}
              aria-hidden="true"
            />
            <span>{activePreset.name}</span>
          </div>
          <div className="algo-code-meta">
            <div className="algo-lang-toggle" role="group" aria-label="Algorithm code language">
              <button
                type="button"
                className={codeLang === 'python' ? 'active' : ''}
                onClick={() => setCodeLang('python')}
              >
                Python
              </button>
              <button
                type="button"
                className={codeLang === 'java' ? 'active' : ''}
                onClick={() => setCodeLang('java')}
              >
                Java
              </button>
            </div>
            <span className="active-line-pill" title="Time / Space complexity">
              {activePreset.complexity} · {activePreset.space}
            </span>
          </div>
        </div>
        <pre className="algo-code-lines">
          {displayedCode.split('\n').map((line, i) => (
            <div
              key={i}
              className={`algo-code-line${codeLang === 'python' && activeLine === i + 1 ? ' is-active' : ''}`}
            >
              <span className="algo-ln">{i + 1}</span>
              <code>{line}</code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
