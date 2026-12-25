import type { StructureValue } from '../../types/execution';

interface QueueVisualizationProps {
  values: StructureValue[];
  activeIndex?: number;
  variableName?: string;
  operation?: string;
  estimated?: boolean;
  detected?: boolean;
  hasTrace?: boolean;
}

function QueueVisualization({
  values,
  activeIndex,
  variableName = 'queue',
  operation,
  estimated = false,
  detected = false,
  hasTrace = false,
}: QueueVisualizationProps) {
  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-queue">Queue · FIFO</span>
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

      <div className="viz-linear-stage">
        {values.length === 0 ? (
          <div className="viz-empty-inline">
            {detected
              ? 'Queue is empty'
              : hasTrace
                ? 'No queue detected in this program'
                : 'Run code to detect queue operations'}
          </div>
        ) : (
          <div className="queue-lane">
            <span className="lane-endpoint lane-front">OUT ◀</span>
            <div className="queue-items">
              {values.map((value, index) => {
                const isActive = activeIndex === index;
                const isFront = index === 0;
                const isRear = index === values.length - 1;
                return (
                  <div
                    key={`${index}-${String(value)}`}
                    className={`queue-cell${isActive ? ' active-cell' : ''}`}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <strong>{String(value)}</strong>
                    <div className="queue-badges">
                      {isFront && <span className="pointer-pill">FRONT</span>}
                      {isRear && <span className="pointer-pill pointer-pill-alt">REAR</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            <span className="lane-endpoint lane-rear">◀ IN</span>
          </div>
        )}
      </div>

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {operation ||
            (detected
              ? 'First in, first out'
              : hasTrace
                ? 'No queue operation detected'
                : 'Run code to see queue operations')}
        </span>
      </div>
    </section>
  );
}

export default QueueVisualization;
