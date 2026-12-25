import type { StructureValue } from '../../types/execution';

interface StackVisualizationProps {
  values: StructureValue[];
  activeIndex?: number;
  variableName?: string;
  operation?: string;
  estimated?: boolean;
  detected?: boolean;
  hasTrace?: boolean;
}

function StackVisualization({
  values,
  activeIndex,
  variableName = 'stack',
  operation,
  estimated = false,
  detected = false,
  hasTrace = false,
}: StackVisualizationProps) {
  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-stack">Stack · LIFO</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
        </div>
        <div className="viz-card-meta">
          <span className="viz-count">
            {values.length} item{values.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="viz-linear-stage viz-stack-stage">
        <div className="stack-well">
          {values.length === 0 ? (
            <div className="viz-empty-inline">
              {detected
                ? 'Empty stack'
                : hasTrace
                  ? 'No stack detected'
                  : 'Run code to detect'}
            </div>
          ) : (
            [...values].reverse().map((value, index) => {
              const originalIndex = values.length - 1 - index;
              const isTop = originalIndex === values.length - 1;
              const isActive = activeIndex === originalIndex;

              return (
                <div
                  key={`${originalIndex}-${String(value)}`}
                  className={`stack-frame${isActive ? ' active-cell' : ''}${isTop ? ' is-top' : ''}`}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="stack-frame-value">{String(value)}</span>
                  <span className="stack-frame-meta">
                    {isTop ? <span className="pointer-pill">TOP</span> : `#${originalIndex}`}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {operation ||
            (detected
              ? 'Last in, first out'
              : hasTrace
                ? 'No stack operation detected'
                : 'Run code to see stack operations')}
        </span>
      </div>
    </section>
  );
}

export default StackVisualization;
