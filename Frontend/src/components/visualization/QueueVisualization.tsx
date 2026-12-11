
interface QueueVisualizationProps {
  values: number[];
  activeIndex?: number;
  demo?: boolean;
}

function QueueVisualization({
  values,
  activeIndex = -1,
  demo = false,
}: QueueVisualizationProps) {
  return (
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>
          Queue {demo && <span className="demo-badge">Demo</span>}
        </strong>
        <span>FIFO · First In, First Out</span>
      </div>

      <div className="queue-container">
        {values.length === 0 ? (
          <p className="structure-empty">Queue is empty</p>
        ) : (
          values.map((value, index) => (
            <div
              key={index}
              className={`structure-node ${
                index === activeIndex ? 'structure-active' : ''
              }`}
            >
              {value}
              {index === 0 && <small>FRONT</small>}
              {index === values.length - 1 && <small>REAR</small>}
            </div>
          ))
        )}
      </div>

      <p className="structure-caption">
        Front → Rear · Enqueue adds, Dequeue removes
      </p>
    </div>
  );
}

export default QueueVisualization;
