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
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>
          {variableName}
          <span className="demo-badge">{estimated ? 'Estimated' : 'Runtime'}</span>
        </strong>
        <span>FIFO · First In, First Out</span>
      </div>

      <div className="queue-container">
        {values.length === 0 ? (
          <p className="structure-empty">
            {detected
              ? 'Queue is empty'
              : hasTrace
                ? 'No queue detected in this program'
                : 'Run code to detect queue operations'}
          </p>
        ) : (
          values.map((value, index) => (
            <div
              key={index}
              className={`structure-node${activeIndex === index ? ' structure-active' : ''}`}
              aria-current={activeIndex === index ? 'true' : undefined}
            >
              {String(value)}
              {index === 0 && <small>FRONT</small>}
              {index === values.length - 1 && <small>REAR</small>}
            </div>
          ))
        )}
      </div>

      <p className="structure-caption">
        {operation ||
          (detected
            ? 'No queue operation on this step'
            : hasTrace
              ? 'No queue operation detected in this program'
              : 'Run code to see queue operations')}
      </p>
    </div>
  );
}

export default QueueVisualization;
