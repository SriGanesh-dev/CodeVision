
interface StackVisualizationProps {
  values: number[];
  activeIndex?: number;
  demo?: boolean;
}

function StackVisualization({
  values,
  activeIndex = -1,
  demo = false,
}: StackVisualizationProps) {
  return (
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>
          Stack {demo && <span className="demo-badge">Demo</span>}
        </strong>
        <span>LIFO · Last In, First Out</span>
      </div>

      <div className="stack-container">
        {values.length === 0 ? (
          <p className="structure-empty">Stack is empty</p>
        ) : (
          [...values].reverse().map((value, index) => {
            const originalIndex = values.length - 1 - index;

            return (
              <div
                key={originalIndex}
                className={`structure-node ${
                  originalIndex === activeIndex ? 'structure-active' : ''
                }`}
              >
                {value}
                {originalIndex === values.length - 1 && (
                  <small>TOP</small>
                )}
              </div>
            );
          })
        )}
      </div>

      <p className="structure-caption">
        Bottom ↑ Top · Push adds, Pop removes
      </p>
    </div>
  );
}

export default StackVisualization;
