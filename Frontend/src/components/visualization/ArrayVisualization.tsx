
interface ArrayVisualizationProps {
  values: number[];
  activeIndex: number;
  variableName?: string;
  operation?: string;
}

function ArrayVisualization({
  values,
  activeIndex,
  variableName = 'array',
  operation = 'Viewing array',
}: ArrayVisualizationProps) {
  return (
    <div className="array-visualization">
      <div className="array-title">
        <strong>{variableName}</strong>

        <span>
          Array · {values.length} elements
        </span>
      </div>

      <div className="array-elements">
        {values.map((value, index) => (
          <div
            className={`array-element ${
              index === activeIndex ? 'active-element' : ''
            }`}
            key={index}
          >
            <strong>{value}</strong>
            <small>Index {index}</small>
          </div>
        ))}
      </div>

      {activeIndex >= 0 && activeIndex < values.length && (
        <p className="array-status">
          Accessing index {activeIndex}: {values[activeIndex]}
        </p>
      )}

      <p className="array-operation">
        Operation: {operation}
      </p>
    </div>
  );
}

export default ArrayVisualization;
