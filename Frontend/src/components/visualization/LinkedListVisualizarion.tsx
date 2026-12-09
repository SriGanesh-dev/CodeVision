
interface LinkedListVisualizationProps {
  values: number[];
  activeIndex?: number;
}

function LinkedListVisualization({
  values,
  activeIndex = -1,
}: LinkedListVisualizationProps) {
  return (
    <div className="data-structure-container">
      <div className="data-structure-heading">
        <strong>Linked List</strong>
        <span>Singly Linked List</span>
      </div>

      {values.length === 0 ? (
        <p className="structure-empty">Linked list is empty</p>
      ) : (
        <div className="linked-list-container">
          <span className="head-label">HEAD</span>

          {values.map((value, index) => (
            <div className="linked-list-item" key={index}>
              <div
                className={`linked-node ${
                  index === activeIndex ? 'structure-active' : ''
                }`}
              >
                <strong>{value}</strong>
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
        Each node stores data and a pointer to the next node.
      </p>
    </div>
  );
}

export default LinkedListVisualization;
