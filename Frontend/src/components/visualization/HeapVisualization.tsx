import { useMemo, useState } from 'react';
import type { StructureValue } from '../../types/execution';

interface HeapVisualizationProps {
  values: StructureValue[];
  variableName: string;
  operation: string;
  estimated: boolean;
  activeIndex?: number;
}

interface HeapLayoutNode {
  index: number;
  value: StructureValue;
  x: number;
  y: number;
  depth: number;
  parentIndex: number | null;
}

function detectHeapOrder(values: StructureValue[]): 'Min-Heap' | 'Max-Heap' | 'Heap' {
  if (values.length < 2) return 'Heap';
  const nums = values.map((v) => (typeof v === 'number' ? v : Number.NaN));
  if (nums.some((n) => Number.isNaN(n))) return 'Heap';

  let isMin = true;
  let isMax = true;
  for (let i = 0; i < nums.length; i++) {
    const left = 2 * i + 1;
    const right = 2 * i + 2;
    if (left < nums.length) {
      if (nums[i] > nums[left]) isMin = false;
      if (nums[i] < nums[left]) isMax = false;
    }
    if (right < nums.length) {
      if (nums[i] > nums[right]) isMin = false;
      if (nums[i] < nums[right]) isMax = false;
    }
  }
  if (isMin && !isMax) return 'Min-Heap';
  if (isMax && !isMin) return 'Max-Heap';
  return 'Heap';
}

function computeHeapLayout(values: StructureValue[]) {
  if (values.length === 0) return null;

  const totalLevels = Math.floor(Math.log2(values.length)) + 1;
  const maxLeaves = Math.pow(2, totalLevels - 1);
  const unitWidth = 54;
  const levelHeight = 68;
  const padX = 34;
  const padY = 34;
  const width = Math.max(maxLeaves * unitWidth + padX * 2, 260);
  const height = Math.max((totalLevels - 1) * levelHeight + padY * 2 + 12, 150);

  const nodes: HeapLayoutNode[] = values.map((value, index) => {
    const depth = Math.floor(Math.log2(index + 1));
    const levelStart = Math.pow(2, depth) - 1;
    const posInLevel = index - levelStart;
    const nodesInLevel = Math.pow(2, depth);
    const usableWidth = width - padX * 2;
    const x = padX + ((posInLevel + 0.5) / nodesInLevel) * usableWidth;
    const y = padY + depth * levelHeight;
    const parentIndex = index === 0 ? null : Math.floor((index - 1) / 2);
    return { index, value, x, y, depth, parentIndex };
  });

  return { nodes, width, height, totalLevels };
}

function HeapVisualization({
  values,
  variableName,
  operation,
  estimated,
  activeIndex,
}: HeapVisualizationProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const heapOrder = useMemo(() => detectHeapOrder(values), [values]);
  const layout = useMemo(() => computeHeapLayout(values), [values]);
  const highlightedIndex = hoveredIndex ?? activeIndex;

  return (
    <section className="viz-card">
      <div className="viz-card-header">
        <div className="viz-card-title">
          <strong>{variableName}</strong>
          <span className="viz-type-pill viz-type-heap">{heapOrder}</span>
          <span className={`viz-mode-badge ${estimated ? 'viz-mode-estimated' : 'viz-mode-runtime'}`}>
            {estimated ? 'Est' : 'Live'}
          </span>
        </div>
        <div className="viz-card-meta">
          <span className="viz-count">
            {values.length} item{values.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {layout ? (
        <>
          <div className="viz-svg-stage" role="img" aria-label={`Heap visualization for ${variableName}`}>
            <svg
              className="viz-heap-svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width="100%"
              style={{ maxHeight: 240 }}
            >
              {/* Parent-to-child edges */}
              {layout.nodes.map((node) => {
                if (node.parentIndex === null) return null;
                const parent = layout.nodes[node.parentIndex];
                const isEdgeActive =
                  highlightedIndex === node.index || highlightedIndex === parent.index;
                const midY = (parent.y + 18 + (node.y - 18)) / 2;
                return (
                  <path
                    key={`e-${node.index}`}
                    d={`M ${parent.x} ${parent.y + 18} C ${parent.x} ${midY}, ${node.x} ${midY}, ${node.x} ${node.y - 18}`}
                    className={`svg-edge svg-heap-edge${isEdgeActive ? ' svg-edge-active' : ''}`}
                  />
                );
              })}

              {/* Heap tree nodes */}
              {layout.nodes.map((node) => {
                const isActive = activeIndex === node.index;
                const isHovered = hoveredIndex === node.index;
                const isParentOfHovered =
                  hoveredIndex !== null && Math.floor((hoveredIndex - 1) / 2) === node.index;
                const label = String(node.value);
                return (
                  <g
                    key={`n-${node.index}`}
                    transform={`translate(${node.x}, ${node.y})`}
                    className="svg-node-group"
                    onMouseEnter={() => setHoveredIndex(node.index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    {isActive && <circle r={24} className="svg-pulse-ring" />}
                    <circle
                      r={18}
                      className={[
                        'svg-heap-node',
                        node.index === 0 ? 'svg-heap-node-root' : '',
                        isActive ? 'svg-node-active' : '',
                        (isHovered || isParentOfHovered) && !isActive ? 'svg-node-hovered' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-current={isActive ? 'true' : undefined}
                    />
                    <text
                      y={4}
                      className={`svg-node-text${isActive ? ' svg-node-text-active' : ''}`}
                    >
                      {label.length > 5 ? `${label.slice(0, 4)}…` : label}
                    </text>
                    <text y={-23} className="svg-index-tag">
                      [{node.index}]
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Synchronized underlying array strip */}
          <div className="heap-array-strip" aria-label="Heap array representation">
            <span className="heap-strip-label">Array</span>
            <div className="heap-strip-cells">
              {values.map((val, idx) => {
                const isActive = activeIndex === idx;
                const isHovered = hoveredIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`heap-strip-cell${isActive ? ' active' : ''}${isHovered && !isActive ? ' hovered' : ''}`}
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    <strong>{String(val)}</strong>
                    <small>{idx}</small>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="viz-empty-inline">Heap is empty.</div>
      )}

      <div className="viz-card-footer">
        <span className="viz-op-text">
          {hoveredIndex !== null && hoveredIndex < values.length
            ? `Index [${hoveredIndex}] = ${String(values[hoveredIndex])}${
                hoveredIndex > 0 ? ` · parent [${Math.floor((hoveredIndex - 1) / 2)}]` : ' · root'
              }${2 * hoveredIndex + 1 < values.length ? ` · left [${2 * hoveredIndex + 1}]` : ''}${
                2 * hoveredIndex + 2 < values.length ? ` · right [${2 * hoveredIndex + 2}]` : ''
              }`
            : operation || 'Level-order binary heap layout'}
        </span>
      </div>
    </section>
  );
}

export default HeapVisualization;
