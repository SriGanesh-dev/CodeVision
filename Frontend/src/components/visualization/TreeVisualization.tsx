import { useMemo, useRef, useState } from 'react';
import type {
  StepOperationBadge,
  StructureValue,
  TreeNodeSnapshot,
} from '../../types/execution';

interface TreeVisualizationProps {
  root: TreeNodeSnapshot | null;
  variableName: string;
  variant: 'binary-search-tree' | 'tree' | 'trie';
  operation: string;
  estimated: boolean;
  activeValue?: StructureValue;
  badge?: StepOperationBadge;
}

interface PositionedNode {
  id: string;
  value: StructureValue;
  terminal?: boolean;
  x: number;
  y: number;
  depth: number;
  isActive: boolean;
  isOnActivePath: boolean;
  path: string;
  childrenCount: number;
}

interface PositionedEdge {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isActive: boolean;
}

type TraversalOrder = 'inorder' | 'preorder' | 'postorder' | 'level';

const NODE_H_GAP = 68;
const LEVEL_V_GAP = 74;
const NODE_RADIUS = 20;
const PADDING_X = 44;
const PADDING_Y = 40;

function layoutTree(
  root: TreeNodeSnapshot,
  activeValue: StructureValue | undefined,
  isTrie: boolean,
) {
  let nextLeafX = 0;
  let maxDepth = 0;
  const nodes: PositionedNode[] = [];
  const edges: PositionedEdge[] = [];

  function visit(
    node: TreeNodeSnapshot,
    depth: number,
    parentPath: string,
  ): { x: number; y: number; hasActive: boolean } {
    maxDepth = Math.max(maxDepth, depth);
    const currentPath = `${parentPath}${node.value === null ? '' : String(node.value)}`;
    const isActive =
      activeValue !== undefined &&
      (isTrie && typeof activeValue === 'string'
        ? currentPath === activeValue
        : Object.is(node.value, activeValue));

    const y = PADDING_Y + depth * LEVEL_V_GAP;
    let x: number;
    let childHasActive = false;

    const childPositions: Array<{ id: string; x: number; y: number; hasActive: boolean }> = [];
    if (node.children.length === 0) {
      x = PADDING_X + nextLeafX * NODE_H_GAP;
      nextLeafX += 1;
    } else {
      for (const child of node.children) {
        const pos = visit(child, depth + 1, currentPath);
        childPositions.push({ id: child.id, ...pos });
        if (pos.hasActive) childHasActive = true;
      }
      x = (childPositions[0].x + childPositions[childPositions.length - 1].x) / 2;
    }

    const isOnActivePath = isActive || childHasActive;
    for (const childPos of childPositions) {
      edges.push({
        id: `${node.id}->${childPos.id}`,
        x1: x,
        y1: y + NODE_RADIUS,
        x2: childPos.x,
        y2: childPos.y - NODE_RADIUS,
        isActive: childPos.hasActive,
      });
    }

    nodes.push({
      id: node.id,
      value: node.value,
      terminal: node.terminal,
      x,
      y,
      depth,
      isActive,
      isOnActivePath,
      path: currentPath,
      childrenCount: node.children.length,
    });

    return { x, y, hasActive: isOnActivePath };
  }

  visit(root, 0, '');

  const minX = Math.min(...nodes.map((n) => n.x));
  const maxX = Math.max(...nodes.map((n) => n.x));
  const contentWidth = Math.max(maxX - minX + PADDING_X * 2, 260);
  const shiftX = PADDING_X - minX + (contentWidth - (maxX - minX + PADDING_X * 2)) / 2;

  for (const node of nodes) node.x += shiftX;
  for (const edge of edges) {
    edge.x1 += shiftX;
    edge.x2 += shiftX;
  }

  const height = Math.max(PADDING_Y * 2 + maxDepth * LEVEL_V_GAP + 12, 160);
  return {
    nodes,
    edges,
    width: contentWidth,
    height,
    nodeCount: nodes.length,
    maxDepth: maxDepth + 1,
  };
}

function computeTraversals(root: TreeNodeSnapshot) {
  const preorder: string[] = [];
  const inorder: string[] = [];
  const postorder: string[] = [];
  const level: string[] = [];

  const val = (n: TreeNodeSnapshot) => (n.value === null ? '∅' : String(n.value));

  function walkPre(n: TreeNodeSnapshot) {
    preorder.push(val(n));
    for (const c of n.children) walkPre(c);
  }
  function walkIn(n: TreeNodeSnapshot) {
    if (n.children.length > 0) walkIn(n.children[0]);
    inorder.push(val(n));
    for (let i = 1; i < n.children.length; i++) walkIn(n.children[i]);
  }
  function walkPost(n: TreeNodeSnapshot) {
    for (const c of n.children) walkPost(c);
    postorder.push(val(n));
  }

  const q: TreeNodeSnapshot[] = [root];
  while (q.length > 0) {
    const cur = q.shift()!;
    level.push(val(cur));
    for (const c of cur.children) q.push(c);
  }

  walkPre(root);
  walkIn(root);
  walkPost(root);

  return { inorder, preorder, postorder, level };
}

function formatNodeLabel(value: StructureValue): string {
  if (value === null) return '∅';
  const str = String(value);
  return str.length > 6 ? `${str.slice(0, 5)}…` : str;
}

function TreeVisualization({
  root,
  variableName,
  variant,
  operation,
  estimated,
  activeValue,
  badge,
}: TreeVisualizationProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [traversal, setTraversal] = useState<TraversalOrder>('inorder');

  const label =
    variant === 'binary-search-tree'
      ? 'BST'
      : variant === 'trie'
        ? 'Trie'
        : 'Tree';

  const layout = useMemo(
    () => (root ? layoutTree(root, activeValue, variant === 'trie') : null),
    [root, activeValue, variant],
  );

  const traversals = useMemo(
    () => (root && variant !== 'trie' ? computeTraversals(root) : null),
    [root, variant],
  );

  const hoveredNode = layout?.nodes.find((n) => n.id === hoveredId) ?? null;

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
          <span className="viz-type-pill viz-type-tree">{label}</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
          {badge && (
            <span className={`step-op-badge badge-${badge.kind}`}>{badge.label}</span>
          )}
        </div>
        <div className="viz-card-meta">
          {layout && (
            <span className="viz-count">
              {layout.nodeCount}n · h={layout.maxDepth}
            </span>
          )}
          {layout && (
            <div className="viz-zoom-controls" aria-label="Zoom and pan controls">
              <button
                type="button"
                title="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              >
                −
              </button>
              <button type="button" title="Reset pan and zoom" onClick={resetView}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                title="Zoom in"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
              >
                +
              </button>
            </div>
          )}
        </div>
      </div>

      {layout ? (
        <>
          <div
            className={`viz-svg-stage viz-pannable${isDragging ? ' is-dragging' : ''}`}
            role="img"
            aria-label={`${label} visualization for ${variableName}`}
            title="Drag to pan canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <svg
              className="viz-tree-svg"
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            >
              {layout.edges.map((edge) => {
                const midY = (edge.y1 + edge.y2) / 2;
                const d = `M ${edge.x1} ${edge.y1} C ${edge.x1} ${midY}, ${edge.x2} ${midY}, ${edge.x2} ${edge.y2}`;
                return (
                  <path
                    key={edge.id}
                    d={d}
                    className={`svg-edge${edge.isActive ? ' svg-edge-active' : ''}`}
                  />
                );
              })}

              {layout.nodes.map((node) => {
                const isRoot = node.depth === 0;
                const isHovered = hoveredId === node.id;
                return (
                  <g
                    key={node.id}
                    className={`svg-node-group${node.isActive ? ' svg-node-group-active' : ''}`}
                    transform={`translate(${node.x}, ${node.y})`}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    {node.isActive && <circle r={NODE_RADIUS + 6} className="svg-pulse-ring" />}
                    <circle
                      r={NODE_RADIUS}
                      className={[
                        'svg-tree-node',
                        isRoot ? 'svg-tree-node-root' : '',
                        node.terminal ? 'svg-tree-node-terminal' : '',
                        node.isActive ? 'svg-node-active' : '',
                        isHovered && !node.isActive ? 'svg-node-hovered' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-current={node.isActive ? 'true' : undefined}
                    />
                    <text
                      y={4}
                      className={`svg-node-text${node.isActive ? ' svg-node-text-active' : ''}`}
                    >
                      {formatNodeLabel(node.value)}
                    </text>
                    {node.terminal && (
                      <g transform={`translate(0, ${NODE_RADIUS + 1})`}>
                        <rect x={-14} y={-5} width={28} height={11} rx={4} className="svg-end-pill" />
                        <text y={3} className="svg-end-pill-text">
                          END
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {traversals && (
            <div className="tree-traversal-bar">
              <div className="traversal-tabs" role="tablist" aria-label="Tree traversal order">
                {(
                  [
                    ['inorder', 'In'],
                    ['preorder', 'Pre'],
                    ['postorder', 'Post'],
                    ['level', 'Level'],
                  ] as const
                ).map(([key, short]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={traversal === key}
                    className={traversal === key ? 'active' : ''}
                    onClick={() => setTraversal(key)}
                  >
                    {short}
                  </button>
                ))}
              </div>
              <div className="traversal-seq">
                {traversals[traversal].join(' → ')}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="viz-empty-inline">{label} is empty.</div>
      )}

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {hoveredNode
            ? `${variant === 'trie' ? `Prefix "${hoveredNode.path}"` : `Node ${String(hoveredNode.value)}`} · depth ${hoveredNode.depth} · ${hoveredNode.childrenCount} child${hoveredNode.childrenCount === 1 ? '' : 'ren'}`
            : operation || 'Drag canvas to pan · hover node to inspect'}
        </span>
      </div>
    </section>
  );
}

export default TreeVisualization;
