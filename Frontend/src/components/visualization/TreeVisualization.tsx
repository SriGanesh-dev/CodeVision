import { useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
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
  animState?: 'added' | 'replaced';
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

function cloneTree(node: TreeNodeSnapshot | null): TreeNodeSnapshot | null {
  if (!node) return null;
  return { ...node, children: node.children.map((c) => cloneTree(c)!).filter(Boolean) };
}

function insertBst(node: TreeNodeSnapshot | null, val: number): TreeNodeSnapshot {
  if (!node || node.value === null) {
    return { id: `bst-${val}-${Math.random().toString(36).slice(2, 6)}`, value: val, children: [] };
  }
  const cur = Number(node.value);
  if (val === cur) return node;
  const left = node.children[0] ?? null;
  const right = node.children[1] ?? null;
  if (val < cur) {
    const nextLeft = insertBst(left, val);
    return { ...node, children: right ? [nextLeft, right] : [nextLeft] };
  }
  const nextRight = insertBst(right, val);
  return {
    ...node,
    children: left
      ? [left, nextRight]
      : [{ id: `empty-${node.id}`, value: null, children: [] }, nextRight],
  };
}

function deleteBst(node: TreeNodeSnapshot | null, val: number): TreeNodeSnapshot | null {
  if (!node || node.value === null) return node;
  if (Number(node.value) === val) {
    const realChildren = node.children.filter((c) => c.value !== null);
    if (realChildren.length === 0) return null;
    if (realChildren.length === 1) return realChildren[0];
    let succ = realChildren[1];
    while (succ.children[0] && succ.children[0].value !== null) {
      succ = succ.children[0];
    }
    const nextRight = deleteBst(realChildren[1], Number(succ.value));
    return {
      ...node,
      value: succ.value,
      children: nextRight ? [realChildren[0], nextRight] : [realChildren[0]],
    };
  }
  return {
    ...node,
    children: node.children
      .map((c) => deleteBst(c, val))
      .filter((c): c is TreeNodeSnapshot => c !== null),
  };
}

function replaceInTree(
  node: TreeNodeSnapshot | null,
  oldVal: number,
  newVal: number,
): { tree: TreeNodeSnapshot | null; replacedId: string | null } {
  if (!node) return { tree: null, replacedId: null };
  if (node.value !== null && Number(node.value) === oldVal) {
    return { tree: { ...node, value: newVal }, replacedId: node.id };
  }
  let replacedId: string | null = null;
  const children = node.children.map((c) => {
    const res = replaceInTree(c, oldVal, newVal);
    if (res.replacedId) replacedId = res.replacedId;
    return res.tree!;
  });
  return { tree: { ...node, children }, replacedId };
}

function layoutTree(
  root: TreeNodeSnapshot,
  activeValue: StructureValue | undefined,
  isTrie: boolean,
  animTarget: { value: StructureValue; kind: 'added' | 'replaced' } | null,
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
    const animState =
      animTarget && Object.is(node.value, animTarget.value) ? animTarget.kind : undefined;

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
      animState,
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
  const walkPre = (n: TreeNodeSnapshot) => {
    preorder.push(val(n));
    for (const c of n.children) walkPre(c);
  };
  const walkIn = (n: TreeNodeSnapshot) => {
    if (n.children.length > 0) walkIn(n.children[0]);
    inorder.push(val(n));
    for (let i = 1; i < n.children.length; i++) walkIn(n.children[i]);
  };
  const walkPost = (n: TreeNodeSnapshot) => {
    for (const c of n.children) walkPost(c);
    postorder.push(val(n));
  };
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
  const [overrideState, setOverrideState] = useState<{
    sourceRoot: TreeNodeSnapshot | null;
    root: TreeNodeSnapshot | null;
    badge?: StepOperationBadge;
    animTarget: { value: StructureValue; kind: 'added' | 'replaced' } | null;
  } | null>(null);
  const [valInput, setValInput] = useState('');
  const [repInput, setRepInput] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [traversal, setTraversal] = useState<TraversalOrder>('inorder');

  const isOverrideActive = overrideState !== null && overrideState.sourceRoot === root;
  const localRoot = isOverrideActive ? overrideState.root : root;
  const inlineBadge = isOverrideActive ? overrideState.badge : undefined;
  const animTarget = isOverrideActive ? overrideState.animTarget : null;

  const label = variant === 'binary-search-tree' ? 'BST' : variant === 'trie' ? 'Trie' : 'Tree';
  const displayBadge = inlineBadge ?? badge;
  const effectiveActive = animTarget?.value ?? activeValue;

  const layout = useMemo(
    () => (localRoot ? layoutTree(localRoot, effectiveActive, variant === 'trie', animTarget) : null),
    [localRoot, effectiveActive, variant, animTarget],
  );
  const traversals = useMemo(
    () => (localRoot && variant !== 'trie' ? computeTraversals(localRoot) : null),
    [localRoot, variant],
  );
  const hoveredNode = layout?.nodes.find((n) => n.id === hoveredId) ?? null;

  const handleAdd = () => {
    const num = Number(valInput.trim());
    if (!Number.isFinite(num)) {
      toast.warning('Enter a numeric value to add.');
      return;
    }
    const next = insertBst(cloneTree(localRoot), num);
    setOverrideState({
      sourceRoot: root,
      root: next,
      badge: { kind: 'insert', label: `+ add ${num}` },
      animTarget: { value: num, kind: 'added' },
    });
    setValInput('');
    toast.success(`Added node ${num}`, { duration: 1500 });
  };

  const handleDelete = () => {
    const num = Number(valInput.trim());
    if (!Number.isFinite(num)) {
      toast.warning('Enter a numeric value to delete.');
      return;
    }
    setOverrideState({
      sourceRoot: root,
      root: deleteBst(cloneTree(localRoot), num),
      badge: { kind: 'pop', label: `− del ${num}` },
      animTarget: null,
    });
    setValInput('');
    toast.info(`Deleted node ${num}`, { duration: 1500 });
  };

  const handleReplace = () => {
    const oldVal = Number(valInput.trim());
    const newVal = Number(repInput.trim());
    if (!Number.isFinite(oldVal) || !Number.isFinite(newVal)) {
      toast.warning('Enter node and replacement values.');
      return;
    }
    const res = replaceInTree(cloneTree(localRoot), oldVal, newVal);
    if (!res.replacedId) {
      toast.error(`Node ${oldVal} not found.`);
      return;
    }
    setOverrideState({
      sourceRoot: root,
      root: res.tree,
      badge: { kind: 'update', label: `↻ ${oldVal}→${newVal}` },
      animTarget: { value: newVal, kind: 'replaced' },
    });
    setValInput('');
    setRepInput('');
    toast.success(`Replaced ${oldVal} → ${newVal}`, { duration: 1500 });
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

  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-tree">{label}</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
          {displayBadge && (
            <span className={`step-op-badge badge-${displayBadge.kind}`}>{displayBadge.label}</span>
          )}
        </div>
        <div className="viz-card-meta">
          {layout && <span className="viz-count">{layout.nodeCount}n · h={layout.maxDepth}</span>}
          {layout && (
            <div className="viz-zoom-controls">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}>−</button>
              <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>{Math.round(zoom * 100)}%</button>
              <button type="button" onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}>+</button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Add / Delete / Replace toolbar right inside the visualization */}
      {variant !== 'trie' && (
        <div className="inline-mutate-bar">
          <input
            type="text"
            aria-label="Tree node value"
            placeholder="Node"
            value={valInput}
            onChange={(e) => setValInput(e.target.value)}
          />
          <button type="button" className="btn-mutate add" onClick={handleAdd} title="Add node">
            <Plus size={12} /> Add
          </button>
          <button type="button" className="btn-mutate del" onClick={handleDelete} title="Delete node">
            <Trash2 size={12} /> Del
          </button>
          <input
            type="text"
            aria-label="Replacement value"
            placeholder="New"
            value={repInput}
            onChange={(e) => setRepInput(e.target.value)}
          />
          <button type="button" className="btn-mutate rep" onClick={handleReplace} title="Replace node">
            <RefreshCw size={11} /> Replace
          </button>
        </div>
      )}

      {layout ? (
        <>
          <div
            className={`viz-svg-stage viz-pannable${isDragging ? ' is-dragging' : ''}`}
            role="img"
            aria-label={`${label} visualization for ${variableName}`}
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
                return (
                  <path
                    key={edge.id}
                    d={`M ${edge.x1} ${edge.y1} C ${edge.x1} ${midY}, ${edge.x2} ${midY}, ${edge.x2} ${edge.y2}`}
                    className={`svg-edge${edge.isActive ? ' svg-edge-active' : ''}`}
                  />
                );
              })}

              {layout.nodes.map((node) => (
                <g
                  key={node.id}
                  className={`svg-node-group${node.animState ? ` node-anim-${node.animState}` : ''}`}
                  transform={`translate(${node.x}, ${node.y})`}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  {(node.isActive || node.animState) && (
                    <circle
                      r={NODE_RADIUS + 6}
                      className={`svg-pulse-ring${node.animState === 'added' ? ' ring-add' : node.animState === 'replaced' ? ' ring-rep' : ''}`}
                    />
                  )}
                  <circle
                    r={NODE_RADIUS}
                    className={[
                      'svg-tree-node',
                      node.depth === 0 ? 'svg-tree-node-root' : '',
                      node.terminal ? 'svg-tree-node-terminal' : '',
                      node.isActive ? 'svg-node-active' : '',
                      hoveredId === node.id && !node.isActive ? 'svg-node-hovered' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                  <text y={4} className={`svg-node-text${node.isActive ? ' svg-node-text-active' : ''}`}>
                    {formatNodeLabel(node.value)}
                  </text>
                  {node.terminal && (
                    <g transform={`translate(0, ${NODE_RADIUS + 1})`}>
                      <rect x={-14} y={-5} width={28} height={11} rx={4} className="svg-end-pill" />
                      <text y={3} className="svg-end-pill-text">END</text>
                    </g>
                  )}
                </g>
              ))}
            </svg>
          </div>

          {traversals && (
            <div className="tree-traversal-bar">
              <div className="traversal-tabs" role="tablist">
                {([['inorder', 'In'], ['preorder', 'Pre'], ['postorder', 'Post'], ['level', 'Level']] as const).map(([key, short]) => (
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
              <div className="traversal-seq">{traversals[traversal].join(' → ')}</div>
            </div>
          )}
        </>
      ) : (
        <div className="viz-empty-inline">{label} is empty — add a node above.</div>
      )}

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {hoveredNode
            ? `Node ${String(hoveredNode.value)} · depth ${hoveredNode.depth} · ${hoveredNode.childrenCount} child${hoveredNode.childrenCount === 1 ? '' : 'ren'}`
            : operation || 'Use Add / Del / Replace above to animate changes'}
        </span>
      </div>
    </section>
  );
}

export default TreeVisualization;
