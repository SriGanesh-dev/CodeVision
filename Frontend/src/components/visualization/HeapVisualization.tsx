import type { StructureValue } from '../../types/execution';

interface HeapVisualizationProps {
  values: StructureValue[];
  variableName: string;
  operation: string;
  estimated: boolean;
}

function HeapNode({
  values,
  index,
  activeIndex,
}: {
  values: StructureValue[];
  index: number;
  activeIndex?: number;
}) {
  if (index >= values.length) return null;
  const left = index * 2 + 1;
  const right = left + 1;

  return (
    <li>
      <div
        className={`heap-node${activeIndex === index ? ' structure-active' : ''}`}
        aria-current={activeIndex === index ? 'true' : undefined}
      >
        {String(values[index])}
      </div>
      {(left < values.length || right < values.length) && (
        <ul>
          {left < values.length ? (
            <HeapNode values={values} index={left} activeIndex={activeIndex} />
          ) : (
            <li />
          )}
          {right < values.length ? (
            <HeapNode values={values} index={right} activeIndex={activeIndex} />
          ) : (
            <li />
          )}
        </ul>
      )}
    </li>
  );
}

function HeapVisualization({
  values,
  variableName,
  operation,
  estimated,
  activeIndex,
}: HeapVisualizationProps & { activeIndex?: number }) {
  return (
    <section className="data-structure-container">
      <div className="data-structure-heading">
        <strong>{variableName}</strong>
        <span>
          Heap · {values.length} items
          {estimated && <span className="demo-badge">Estimated</span>}
        </span>
      </div>
      {values.length > 0 ? (
        <div className="tree-canvas" role="img" aria-label={`Heap visualization for ${variableName}`}>
          <ul className="tree-root">
            <HeapNode values={values} index={0} activeIndex={activeIndex} />
          </ul>
        </div>
      ) : (
        <p className="structure-empty">Heap is empty.</p>
      )}
      <p className="structure-caption">{operation || 'Level-order layout'}</p>
    </section>
  );
}

export default HeapVisualization;
