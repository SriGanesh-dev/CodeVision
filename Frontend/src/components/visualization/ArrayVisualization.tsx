import type { StepOperationBadge, StructureValue } from '../../types/execution';

interface ArrayVisualizationProps {
  values: StructureValue[];
  activeIndex?: number;
  secondaryIndex?: number;
  variableName?: string;
  operation?: string;
  estimated?: boolean;
  detected?: boolean;
  hasTrace?: boolean;
  badge?: StepOperationBadge;
}

function ArrayVisualization({
  values,
  activeIndex,
  secondaryIndex,
  variableName = 'array',
  operation,
  estimated = false,
  detected = false,
  hasTrace = false,
  badge,
}: ArrayVisualizationProps) {
  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-array">Array</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
          {badge && (
            <span className={`step-op-badge badge-${badge.kind}`}>{badge.label}</span>
          )}
        </div>
        <div className="viz-card-meta">
          <span className="viz-count">
            {values.length} item{values.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="viz-linear-stage">
        {values.length === 0 ? (
          <div className="viz-empty-inline">
            {detected
              ? 'Array is empty'
              : hasTrace
                ? 'No array detected in this program'
                : 'Run code to detect arrays'}
          </div>
        ) : (
          <div className="array-track">
            {values.map((value, index) => {
              const isActive = activeIndex === index;
              const isSecondary = secondaryIndex === index && !isActive;
              return (
                <div
                  className={`array-cell${isActive ? ' active-cell' : ''}${isSecondary ? ' secondary-cell' : ''}`}
                  aria-current={isActive ? 'true' : undefined}
                  key={index}
                >
                  {isActive && <span className="cell-pointer">▼</span>}
                  {isSecondary && <span className="cell-pointer cell-pointer-alt">▼</span>}
                  <div className="array-cell-box">
                    <strong>{String(value)}</strong>
                  </div>
                  <small className="array-cell-index">[{index}]</small>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {detected
            ? operation || 'Array state snapshot'
            : hasTrace
              ? 'No array detected in this program'
              : 'Run code to detect arrays'}
        </span>
      </div>
    </section>
  );
}

export default ArrayVisualization;
