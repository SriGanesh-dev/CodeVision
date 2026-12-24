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
    <section className="data-structure-container">
      <div className="data-structure-heading">
        <strong>{variableName}</strong>
        <span>
          Hash table · {entries.length} entries
          {estimated && <span className="demo-badge">Estimated</span>}
        </span>
      </div>
      {entries.length > 0 ? (
        <div className="hash-table-entries">
          {entries.map((entry) => (
            <div
              className={`hash-table-entry${activeKey === entry.key ? ' structure-active' : ''}`}
              aria-current={activeKey === entry.key ? 'true' : undefined}
              key={entry.key}
            >
              <code>{entry.key}</code>
              <span aria-hidden="true">→</span>
              <strong>{String(entry.value)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="structure-empty">Hash table is empty.</p>
      )}
      <p className="structure-caption">{operation || 'Current key/value pairs'}</p>
    </section>
  );
}

export default HashTableVisualization;
