import type {
  GraphEdgeSnapshot,
  GraphNodeSnapshot,
  StructureValue,
} from '../../types/execution';

interface GraphVisualizationProps {
  nodes: GraphNodeSnapshot[];
  edges: GraphEdgeSnapshot[];
  variableName: string;
  operation: string;
  estimated: boolean;
  activeValue?: StructureValue;
}

function GraphVisualization({
  nodes,
  edges,
  variableName,
  operation,
  estimated,
  activeValue,
}: GraphVisualizationProps) {
  const visibleNodes = nodes.slice(0, 24);
  const positions = new Map(
    visibleNodes.map((node, index) => {
      const angle = (2 * Math.PI * index) / Math.max(visibleNodes.length, 1) - Math.PI / 2;
      return [node.id, { x: 160 + 105 * Math.cos(angle), y: 115 + 78 * Math.sin(angle) }];
    }),
  );

  return (
    <section className="data-structure-container">
      <div className="data-structure-heading">
        <strong>{variableName}</strong>
        <span>
          Graph · {nodes.length} nodes · {edges.length} edges
          {estimated && <span className="demo-badge">Estimated</span>}
        </span>
      </div>
      {visibleNodes.length > 0 ? (
        <svg
          className="graph-canvas"
          viewBox="0 0 320 230"
          role="img"
          aria-label={`Graph visualization for ${variableName}`}
        >
          {edges.slice(0, 50).map((edge, index) => {
            const from = positions.get(edge.from);
            const to = positions.get(edge.to);
            if (!from || !to) return null;
            return (
              <line
                key={`${edge.from}-${edge.to}-${index}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                className="graph-edge"
              />
            );
          })}
          {visibleNodes.map((node) => {
            const point = positions.get(node.id);
            if (!point) return null;
            const isActive =
              activeValue !== undefined &&
              (node.id === String(activeValue) || node.label === String(activeValue));
            return (
              <g key={node.id}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r="20"
                  className={`graph-node${isActive ? ' graph-node-active' : ''}`}
                  aria-current={isActive ? 'true' : undefined}
                />
                <text x={point.x} y={point.y + 4} className="graph-node-label">
                  {node.label.slice(0, 8)}
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <p className="structure-empty">No graph nodes detected.</p>
      )}
      <p className="structure-caption">{operation || 'Current graph state'}</p>
    </section>
  );
}

export default GraphVisualization;
