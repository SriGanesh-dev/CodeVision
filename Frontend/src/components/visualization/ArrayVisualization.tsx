import type { StructureValue } from '../../types/execution';

interface ArrayVisualizationProps {
  values: StructureValue[];
  activeIndex?: number;
  variableName?: string;
  operation?: string;
  estimated?: boolean;
  detected?: boolean;
  hasTrace?: boolean;
}

function ArrayVisualization({
  values,
  activeIndex,
  variableName = 'array',
  operation,
  estimated = false,
  detected = false,
  hasTrace = false,
}: ArrayVisualizationProps) {
  return (
    <div className="array-visualization">
      <div className="array-title">
        <strong>{variableName}</strong>

        <span>Array · {values.length} elements</span>
      </div>

      <div className="array-elements">
        {values.map((value, index) => (
          <div
            className={`array-element${activeIndex === index ? ' active-element' : ''}`}
            aria-current={activeIndex === index ? 'true' : undefined}
            key={index}
          >
            <strong>{String(value)}</strong>
            <small>Index {index}</small>
          </div>
        ))}
      </div>

      <p className="array-operation">
        {estimated ? 'Estimated' : 'Runtime'} ·{' '}
        {detected
          ? operation || 'No array operation on this step'
          : hasTrace
            ? 'No array detected in this program'
            : 'Run code to detect arrays'}
      </p>
    </div>
  );
}

export default ArrayVisualization;
