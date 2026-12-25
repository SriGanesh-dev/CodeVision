import type { HashTableEntrySnapshot } from '../../types/execution';

interface HashTableVisualizationProps {
  entries: HashTableEntrySnapshot[];
  variableName: string;
  operation: string;
  estimated: boolean;
  activeKey?: string;
}

function HashTableVisualization({
  entries,
  variableName,
  operation,
  estimated,
  activeKey,
}: HashTableVisualizationProps) {
  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-hash">Hash Table</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
        </div>
        <div className="viz-card-meta">
          <span className="viz-count">
            {entries.length} entr{entries.length === 1 ? 'y' : 'ies'}
          </span>
        </div>
      </div>

      <div className="viz-hash-stage">
        {entries.length > 0 ? (
          <div className="hash-grid">
            {entries.map((entry, idx) => {
              const isActive = activeKey === entry.key;
              return (
                <div
                  className={`hash-row${isActive ? ' active-cell' : ''}`}
                  aria-current={isActive ? 'true' : undefined}
                  key={entry.key}
                >
                  <span className="hash-bucket-idx">{idx}</span>
                  <code className="hash-key">{entry.key}</code>
                  <span className="hash-arrow" aria-hidden="true">→</span>
                  <strong className="hash-val">{String(entry.value)}</strong>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="viz-empty-inline">Hash table is empty.</div>
        )}
      </div>

      <div className="viz-card-footer">
        <span className="viz-op-text">{operation || 'Key / value mappings'}</span>
      </div>
    </section>
  );
}

export default HashTableVisualization;
