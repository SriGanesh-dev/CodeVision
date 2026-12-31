import { useId, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  GraphEdgeSnapshot,
  GraphNodeSnapshot,
  StepOperationBadge,
  StructureValue,
} from '../../types/execution';

interface GraphVisualizationProps {
  nodes: GraphEdgeSnapshot extends never ? never : GraphNodeSnapshot[];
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
      map.set(node.id, { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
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
  const [overrideState, setOverrideState] = useState<{
    sourceNodes: GraphNodeSnapshot[];
    sourceEdges: GraphEdgeSnapshot[];
    nodes: GraphNodeSnapshot[];
    edges: GraphEdgeSnapshot[];
    badge?: StepOperationBadge;
    animNode: { id: string; kind: 'added' | 'replaced' } | null;
  } | null>(null);
  const [nodeInput, setNodeInput] = useState('');
  const [fromInput, setFromInput] = useState('');
  const [repInput, setRepInput] = useState('');

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDirected, setIsDirected] = useState(initialDirected);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const isOverrideActive =
    overrideState !== null &&
    overrideState.sourceNodes === nodes &&
    overrideState.sourceEdges === edges;
  const localNodes = isOverrideActive ? overrideState.nodes : nodes;
  const localEdges = isOverrideActive ? overrideState.edges : edges;
  const inlineBadge = isOverrideActive ? overrideState.badge : undefined;
  const animNode = isOverrideActive ? overrideState.animNode : null;

  const visibleNodes = useMemo(() => localNodes.slice(0, 24), [localNodes]);
  const visibleEdges = useMemo(() => localEdges.slice(0, 50), [localEdges]);
  const positions = useMemo(() => computeGraphPositions(visibleNodes), [visibleNodes]);

  const activeNodeId = useMemo(() => {
    if (animNode) return animNode.id;
    if (activeValue === undefined) return null;
    const target = String(activeValue);
    return visibleNodes.find((n) => n.id === target || n.label === target)?.id ?? null;
  }, [activeValue, animNode, visibleNodes]);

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

  const handleAdd = () => {
    const label = nodeInput.trim().toUpperCase();
    if (!label) {
      toast.warning('Enter a node label (e.g. G).');
      return;
    }
    const exists = localNodes.some((n) => n.id === label);
    const nextNodes = exists ? localNodes : [...localNodes, { id: label, label }];
    const from = fromInput.trim().toUpperCase() || localNodes[0]?.id || '';
    const nextEdges =
      from && from !== label && nextNodes.some((n) => n.id === from)
        ? [...localEdges, { from, to: label, weight: Math.floor(Math.random() * 7) + 1 }]
        : localEdges;
    setOverrideState({
      sourceNodes: nodes,
      sourceEdges: edges,
      nodes: nextNodes,
      edges: nextEdges,
      badge: { kind: 'insert', label: `+ add ${label}` },
      animNode: { id: label, kind: 'added' },
    });
    setNodeInput('');
    toast.success(`Added vertex ${label}`, { duration: 1500 });
  };

  const handleDelete = () => {
    const label = nodeInput.trim().toUpperCase();
    if (!localNodes.some((n) => n.id === label)) {
      toast.error(`Vertex ${label || '?'} not found.`);
      return;
    }
    setOverrideState({
      sourceNodes: nodes,
      sourceEdges: edges,
      nodes: localNodes.filter((n) => n.id !== label),
      edges: localEdges.filter((e) => e.from !== label && e.to !== label),
      badge: { kind: 'pop', label: `− del ${label}` },
      animNode: null,
    });
    setNodeInput('');
    toast.info(`Deleted vertex ${label}`, { duration: 1500 });
  };

  const handleReplace = () => {
    const oldL = nodeInput.trim().toUpperCase();
    const newL = repInput.trim().toUpperCase();
    if (!oldL || !newL) {
      toast.warning('Enter current and new labels.');
      return;
    }
    if (!localNodes.some((n) => n.id === oldL)) {
      toast.error(`Vertex ${oldL} not found.`);
      return;
    }
    setOverrideState({
      sourceNodes: nodes,
      sourceEdges: edges,
      nodes: localNodes.map((n) => (n.id === oldL ? { id: newL, label: newL } : n)),
      edges: localEdges.map((e) => ({
        ...e,
        from: e.from === oldL ? newL : e.from,
        to: e.to === oldL ? newL : e.to,
      })),
      badge: { kind: 'update', label: `↻ ${oldL}→${newL}` },
      animNode: { id: newL, kind: 'replaced' },
    });
    setNodeInput('');
    setRepInput('');
    toast.success(`Replaced ${oldL} → ${newL}`, { duration: 1500 });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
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

  const displayBadge = inlineBadge ?? badge;
  const focusedNode = visibleNodes.find((n) => n.id === hoveredId) ?? null;

  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-graph">Graph</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
          {displayBadge && (
            <span className={`step-op-badge badge-${displayBadge.kind}`}>{displayBadge.label}</span>
          )}
        </div>
        <div className="viz-card-meta">
          <button
            type="button"
            className={`graph-dir-toggle${isDirected ? ' active' : ''}`}
            onClick={() => setIsDirected((d) => !d)}
          >
            {isDirected ? 'Directed →' : 'Undirected —'}
          </button>
          <div className="viz-zoom-controls">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}>−</button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>{Math.round(zoom * 100)}%</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}>+</button>
          </div>
        </div>
      </div>

      {/* Inline Add / Delete / Replace controls directly inside the Graph card */}
      <div className="inline-mutate-bar">
        <input
          type="text"
          aria-label="Graph vertex"
          placeholder="Node"
          value={nodeInput}
          onChange={(e) => setNodeInput(e.target.value)}
        />
        <input
          type="text"
          aria-label="Connect from vertex"
          placeholder="From"
          value={fromInput}
          onChange={(e) => setFromInput(e.target.value)}
        />
        <button type="button" className="btn-mutate add" onClick={handleAdd}>
          <Plus size={12} /> Add
        </button>
        <button type="button" className="btn-mutate del" onClick={handleDelete}>
          <Trash2 size={12} /> Del
        </button>
        <input
          type="text"
          aria-label="Replace vertex with"
          placeholder="New"
          value={repInput}
          onChange={(e) => setRepInput(e.target.value)}
        />
        <button type="button" className="btn-mutate rep" onClick={handleReplace}>
          <RefreshCw size={11} /> Replace
        </button>
      </div>

      {visibleNodes.length > 0 ? (
        <div
          className={`viz-svg-stage viz-pannable${isDragging ? ' is-dragging' : ''}`}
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
              <marker id={`arrow-${markerId}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-default)" />
              </marker>
              <marker id={`arrow-active-${markerId}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
              </marker>
            </defs>

            {visibleEdges.map((edge, index) => {
              const from = positions.get(edge.from);
              const to = positions.get(edge.to);
              if (!from || !to) return null;
              const isIncident = focusId !== null && (edge.from === focusId || edge.to === focusId);
              const isDimmed = focusId !== null && !isIncident;

              const dx = to.x - from.x;
              const dy = to.y - from.y;
              const dist = Math.hypot(dx, dy) || 1;
              const sx = from.x + (dx / dist) * (NODE_RADIUS + 1);
              const sy = from.y + (dy / dist) * (NODE_RADIUS + 1);
              const ex = to.x - (dx / dist) * (isDirected ? NODE_RADIUS + 4 : NODE_RADIUS + 1);
              const ey = to.y - (dy / dist) * (isDirected ? NODE_RADIUS + 4 : NODE_RADIUS + 1);

              return (
                <g key={`${edge.from}-${edge.to}-${index}`}>
                  <line
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    className={`svg-graph-edge${isIncident ? ' svg-edge-active' : ''}${isDimmed ? ' svg-edge-dimmed' : ''}`}
                    markerEnd={isDirected ? `url(#${isIncident ? `arrow-active-${markerId}` : `arrow-${markerId}`})` : undefined}
                  />
                  {edge.weight !== undefined && (
                    <g transform={`translate(${(sx + ex) / 2}, ${(sy + ey) / 2})`} className={isDimmed ? 'svg-edge-dimmed' : ''}>
                      <rect x={-11} y={-8} width={22} height={15} rx={4} className="svg-weight-bg" />
                      <text y={3} className="svg-weight-text">{String(edge.weight)}</text>
                    </g>
                  )}
                </g>
              );
            })}

            {visibleNodes.map((node) => {
              const point = positions.get(node.id);
              if (!point) return null;
              const isActive = activeNodeId === node.id;
              const isAnim = animNode?.id === node.id;
              const isNeighbor = neighborIds.has(node.id);
              const isDimmed = focusId !== null && node.id !== focusId && !isNeighbor;

              return (
                <g
                  key={node.id}
                  transform={`translate(${point.x}, ${point.y})`}
                  className={`svg-node-group${isDimmed ? ' svg-node-dimmed' : ''}${isAnim ? ` node-anim-${animNode.kind}` : ''}`}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  {(isActive || isAnim) && (
                    <circle
                      r={NODE_RADIUS + 6}
                      className={`svg-pulse-ring${animNode?.kind === 'added' ? ' ring-add' : animNode?.kind === 'replaced' ? ' ring-rep' : ''}`}
                    />
                  )}
                  <circle
                    r={NODE_RADIUS}
                    className={[
                      'svg-graph-node',
                      isActive ? 'svg-node-active' : '',
                      isNeighbor && !isActive ? 'svg-graph-node-neighbor' : '',
                      hoveredId === node.id && !isActive ? 'svg-node-hovered' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                  <text y={4} className={`svg-node-text${isActive ? ' svg-node-text-active' : ''}`}>
                    {node.label.slice(0, 6)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <div className="viz-empty-inline">Graph is empty — add a vertex above.</div>
      )}

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {focusedNode
            ? `Vertex ${focusedNode.label} · ${neighborIds.size} neighbor${neighborIds.size === 1 ? '' : 's'}`
            : operation || `${localNodes.length} vertices · ${localEdges.length} edges`}
        </span>
      </div>
    </section>
  );
}

export default GraphVisualization;
