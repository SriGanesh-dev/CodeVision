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
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>
          {variableName}
          <span className="demo-badge">{estimated ? 'Estimated' : 'Runtime'}</span>
        </strong>
        <span>LIFO · Last In, First Out</span>
      </div>

      <div className="stack-container">
        {values.length === 0 ? (
          <p className="structure-empty">
            {detected
              ? 'Stack is empty'
              : hasTrace
                ? 'No stack detected in this program'
                : 'Run code to detect stack operations'}
          </p>
        ) : (
          [...values].reverse().map((value, index) => {
            const originalIndex = values.length - 1 - index;

            return (
              <div
                key={originalIndex}
                className={`structure-node${activeIndex === originalIndex ? ' structure-active' : ''}`}
                aria-current={activeIndex === originalIndex ? 'true' : undefined}
              >
                {String(value)}
                {originalIndex === values.length - 1 && <small>TOP</small>}
              </div>
            );
          })
        )}
      </div>

      <p className="structure-caption">
        {operation ||
          (detected
            ? 'No stack operation on this step'
            : hasTrace
              ? 'No stack operation detected in this program'
              : 'Run code to see stack operations')}
      </p>
    </div>
  );
}

export default StackVisualization;
