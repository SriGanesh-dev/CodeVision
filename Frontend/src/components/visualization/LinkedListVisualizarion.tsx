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
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>
          {variableName}
          <span className="demo-badge">{estimated ? 'Estimated' : 'Runtime'}</span>
        </strong>
        <span>Singly Linked List</span>
      </div>

      {values.length === 0 ? (
        <p className="structure-empty">
          {detected
            ? 'Linked list is empty'
            : hasTrace
              ? 'No linked list detected in this program'
              : 'Run code to detect linked lists'}
        </p>
      ) : (
        <div className="linked-list-container">
          <span className="head-label">HEAD</span>

          {values.map((value, index) => (
            <div className="linked-list-item" key={index}>
              <div
                className={`linked-node${activeIndex === index ? ' structure-active' : ''}`}
                aria-current={activeIndex === index ? 'true' : undefined}
              >
                <strong>{String(value)}</strong>
                <small>Node {index}</small>
              </div>

              {index < values.length - 1 ? (
                <span className="linked-arrow">→</span>
              ) : (
                <span className="linked-arrow">→</span>
              )}
            </div>
          ))}

          <span className="null-label">NULL</span>
        </div>
      )}

      <p className="structure-caption">
        {operation ||
          (detected
            ? 'No linked-list operation on this step'
            : hasTrace
              ? 'No linked-list operation detected in this program'
              : 'Run code to see linked-list operations')}
      </p>
    </div>
  );
}

export default LinkedListVisualization;
