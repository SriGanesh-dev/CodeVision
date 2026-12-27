import { useId, useMemo, useRef, useState } from 'react';
import type {
  GraphEdgeSnapshot,
  GraphNodeSnapshot,
  StepOperationBadge,
  StructureValue,
} from '../../types/execution';

interface GraphVisualizationProps {
  nodes: GraphNodeSnapshot[];
  edges: GraphEdgeSnapshot[];
  variableName: string;
  operation: string;
  estimated: boolean;
  activeValue?: StructureValue;
  directed?: boolean;
  badge?: StepOperationBadge;
}

const SVG_WIDTH = 400;
const SVG_HEIGHT = 250;
const NODE_RADIUS = 19;

function computeGraphPositions(nodes: GraphNodeSnapshot[]) {
  const cx = SVG_WIDTH / 2;
  const cy = SVG_HEIGHT / 2;
  const count = nodes.length;
  const map = new Map<string, { x: number; y: number }>();

  if (count === 1) {
    map.set(nodes[0].id, { x: cx, y: cy });
    return map;
  }

  if (count <= 10) {
    const rx = Math.min(145, 62 + count * 12);
    const ry = Math.min(92, 48 + count * 8);
    nodes.forEach((node, index) => {
      const angle = (2 * Math.PI * index) / count - Math.PI / 2;
      map.set(node.id, {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      });
    });
    return map;
  }

  const innerCount = Math.ceil(count * 0.35);
  const outerCount = count - innerCount;
  nodes.forEach((node, index) => {
    if (index < innerCount) {
      const angle = (2 * Math.PI * index) / innerCount - Math.PI / 2;
      map.set(node.id, { x: cx + 68 * Math.cos(angle), y: cy + 48 * Math.sin(angle) });
    } else {
      const j = index - innerCount;
      const angle = (2 * Math.PI * j) / outerCount - Math.PI / 2 + Math.PI / outerCount;
      map.set(node.id, { x: cx + 156 * Math.cos(angle), y: cy + 98 * Math.sin(angle) });
    }
  });
  return map;
}

function GraphVisualization({
  nodes,
  edges,
  variableName,
  operation,
  estimated,
  activeValue,
  directed: initialDirected = true,
  badge,
}: GraphVisualizationProps) {
  const markerId = useId().replace(/:/g, '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDirected, setIsDirected] = useState(initialDirected);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const visibleNodes = useMemo(() => nodes.slice(0, 24), [nodes]);
  const visibleEdges = useMemo(() => edges.slice(0, 50), [edges]);
  const positions = useMemo(() => computeGraphPositions(visibleNodes), [visibleNodes]);

  const activeNodeId = useMemo(() => {
    if (activeValue === undefined) return null;
    const target = String(activeValue);
    const match = visibleNodes.find((n) => n.id === target || n.label === target);
    return match?.id ?? null;
  }, [activeValue, visibleNodes]);

  const focusId = hoveredId ?? activeNodeId;

  const neighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!focusId) return set;
    for (const edge of visibleEdges) {
      if (edge.from === focusId) set.add(edge.to);
      if (edge.to === focusId) set.add(edge.from);
    }
    return set;
  }, [focusId, visibleEdges]);

  const focusedNode = visibleNodes.find((n) => n.id === hoveredId) ?? null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    setPan({
      x: dragStart.current.px + (e.clientX - dragStart.current.x),
      y: dragStart.current.py + (e.clientY - dragStart.current.y),
    });
  };

  const onPointerUp = () => {
    setIsDragging(false);
    dragStart.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-graph">Graph</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
          {badge && (
            <span className={`step-op-badge badge-${badge.kind}`}>{badge.label}</span>
          )}
        </div>
        <div className="viz-card-meta">
          <button
            type="button"
            className={`graph-dir-toggle${isDirected ? ' active' : ''}`}
            title="Toggle directed/undirected edges"
            onClick={() => setIsDirected((d) => !d)}
          >
            {isDirected ? 'Directed →' : 'Undirected —'}
          </button>
          <div className="viz-zoom-controls" aria-label="Zoom controls">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            >
              −
            </button>
            <button type="button" onClick={resetView} title="Reset pan and zoom">
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {visibleNodes.length > 0 ? (
        <div
          className={`viz-svg-stage viz-pannable${isDragging ? ' is-dragging' : ''}`}
          title="Drag to pan canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <svg
            className="viz-graph-svg"
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            role="img"
            aria-label={`Graph visualization for ${variableName}`}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            <defs>
              <marker
                id={`arrow-${markerId}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-default)" />
              </marker>
              <marker
                id={`arrow-active-${markerId}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
              </marker>
            </defs>

            {visibleEdges.map((edge, index) => {
              const from = positions.get(edge.from);
              const to = positions.get(edge.to);
              if (!from || !to) return null;

              const isIncident =
                focusId !== null && (edge.from === focusId || edge.to === focusId);
              const isDimmed = focusId !== null && !isIncident;

              if (edge.from === edge.to) {
                const lx = from.x;
                const ly = from.y - NODE_RADIUS;
                return (
                  <g key={`${edge.from}-${edge.to}-${index}`}>
                    <path
                      d={`M ${lx - 8} ${ly + 2} C ${lx - 26} ${ly - 32}, ${lx + 26} ${ly - 32}, ${lx + 8} ${ly + 2}`}
                      className={`svg-graph-edge${isIncident ? ' svg-edge-active' : ''}${isDimmed ? ' svg-edge-dimmed' : ''}`}
                      markerEnd={
                        isDirected
                          ? `url(#${isIncident ? `arrow-active-${markerId}` : `arrow-${markerId}`})`
                          : undefined
                      }
                    />
                  </g>
                );
              }

              const dx = to.x - from.x;
              const dy = to.y - from.y;
              const dist = Math.hypot(dx, dy) || 1;
              const startX = from.x + (dx / dist) * (NODE_RADIUS + 1);
              const startY = from.y + (dy / dist) * (NODE_RADIUS + 1);
              const endOffset = isDirected ? NODE_RADIUS + 4 : NODE_RADIUS + 1;
              const endX = to.x - (dx / dist) * endOffset;
              const endY = to.y - (dy / dist) * endOffset;
              const midX = (startX + endX) / 2;
              const midY = (startY + endY) / 2;

              return (
                <g key={`${edge.from}-${edge.to}-${index}`}>
                  <line
                    x1={startX}
                    y1={startY}
                    x2={endX}
                    y2={endY}
                    className={`svg-graph-edge${isIncident ? ' svg-edge-active' : ''}${isDimmed ? ' svg-edge-dimmed' : ''}`}
                    markerEnd={
                      isDirected
                        ? `url(#${isIncident ? `arrow-active-${markerId}` : `arrow-${markerId}`})`
                        : undefined
                    }
                  />
                  {edge.weight !== undefined && (
                    <g transform={`translate(${midX}, ${midY})`} className={isDimmed ? 'svg-edge-dimmed' : ''}>
                      <rect x={-11} y={-8} width={22} height={15} rx={4} className="svg-weight-bg" />
                      <text y={3} className="svg-weight-text">
                        {String(edge.weight)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {visibleNodes.map((node) => {
              const point = positions.get(node.id);
              if (!point) return null;
              const isActive = activeNodeId === node.id;
              const isHovered = hoveredId === node.id;
              const isNeighbor = neighborIds.has(node.id);
              const isDimmed =
                focusId !== null && node.id !== focusId && !isNeighbor;

              return (
                <g
                  key={node.id}
                  transform={`translate(${point.x}, ${point.y})`}
                  className={`svg-node-group${isDimmed ? ' svg-node-dimmed' : ''}`}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  {isActive && <circle r={NODE_RADIUS + 6} className="svg-pulse-ring" />}
                  <circle
                    r={NODE_RADIUS}
                    className={[
                      'svg-graph-node',
                      isActive ? 'svg-node-active' : '',
                      isNeighbor && !isActive ? 'svg-graph-node-neighbor' : '',
                      isHovered && !isActive ? 'svg-node-hovered' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-current={isActive ? 'true' : undefined}
                  />
                  <text
                    y={4}
                    className={`svg-node-text${isActive ? ' svg-node-text-active' : ''}`}
                  >
                    {node.label.slice(0, 6)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <div className="viz-empty-inline">No graph nodes detected.</div>
      )}

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {focusedNode
            ? `Node ${focusedNode.label} · ${neighborIds.size} neighbor${neighborIds.size === 1 ? '' : 's'}`
            : operation || `${nodes.length} nodes · ${edges.length} edges · drag to pan`}
        </span>
      </div>
    </section>
  );
}

export default GraphVisualization;
