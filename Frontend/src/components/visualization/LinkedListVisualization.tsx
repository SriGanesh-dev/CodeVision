import type { StructureValue } from '../../types/execution';

interface LinkedListVisualizationProps {
  values: StructureValue[];
  activeIndex?: number;
  variableName?: string;
  operation?: string;
  estimated?: boolean;
  detected?: boolean;
  hasTrace?: boolean;
}

function LinkedListVisualization({
  values,
  activeIndex,
  variableName = 'linked list',
  operation,
  estimated = false,
  detected = false,
  hasTrace = false,
}: LinkedListVisualizationProps) {
  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-list">Linked List</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
        </div>
        <div className="viz-card-meta">
          <span className="viz-count">
            {values.length} node{values.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="viz-linear-stage">
        {values.length === 0 ? (
          <div className="viz-empty-inline">
            {detected
              ? 'Linked list is empty'
              : hasTrace
                ? 'No linked list detected in this program'
                : 'Run code to detect linked lists'}
          </div>
        ) : (
          <div className="ll-track">
            <span className="ll-head-badge">HEAD</span>
            <svg className="ll-arrow-svg" width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
              <line x1="0" y1="7" x2="17" y2="7" stroke="var(--accent)" strokeWidth="2" />
              <path d="M13 2 L20 7 L13 12" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>

            {values.map((value, index) => {
              const isActive = activeIndex === index;
              return (
                <div className="ll-item" key={index}>
                  <div
                    className={`ll-node-box${isActive ? ' active-cell' : ''}`}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <div className="ll-node-data">
                      <strong>{String(value)}</strong>
                      <small>#{index}</small>
                    </div>
                    <div className="ll-node-next" aria-hidden="true">
                      <span className="ll-dot" />
                    </div>
                  </div>

                  <svg className="ll-arrow-svg" width="24" height="14" viewBox="0 0 24 14" aria-hidden="true">
                    <line x1="0" y1="7" x2="19" y2="7" stroke={isActive ? 'var(--accent)' : 'var(--border-strong)'} strokeWidth="2" />
                    <path d="M15 2 L22 7 L15 12" fill="none" stroke={isActive ? 'var(--accent)' : 'var(--border-strong)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              );
            })}

            <span className="ll-null-badge">NULL</span>
          </div>
        )}
      </div>

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {operation ||
            (detected
              ? 'Singly linked node chain'
              : hasTrace
                ? 'No linked-list operation detected'
                : 'Run code to see linked-list operations')}
        </span>
      </div>
    </section>
  );
}

export default LinkedListVisualization;
