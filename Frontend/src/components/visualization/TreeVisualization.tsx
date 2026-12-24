import type { StructureValue, TreeNodeSnapshot } from '../../types/execution';

interface TreeVisualizationProps {
  root: TreeNodeSnapshot | null;
  variableName: string;
  variant: 'binary-search-tree' | 'tree' | 'trie';
  operation: string;
  estimated: boolean;
  activeValue?: StructureValue;
}

function TreeBranch({
  node,
  activeValue,
  isTrie,
  parentPath = '',
}: {
  node: TreeNodeSnapshot;
  activeValue?: StructureValue;
  isTrie: boolean;
  parentPath?: string;
}) {
  const currentPath = `${parentPath}${node.value === null ? '' : String(node.value)}`;
  const isActive =
    activeValue !== undefined &&
    (isTrie && typeof activeValue === 'string'
      ? currentPath === activeValue
      : Object.is(node.value, activeValue));
  return (
    <li>
      <div
        className={`tree-node${node.terminal ? ' tree-node-terminal' : ''}${isActive ? ' structure-active' : ''}`}
        aria-current={isActive ? 'true' : undefined}
      >
        <strong>{String(node.value)}</strong>
        {node.terminal && <small>END</small>}
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <TreeBranch
              key={child.id}
              node={child}
              activeValue={activeValue}
              isTrie={isTrie}
              parentPath={currentPath}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function TreeVisualization({
  root,
  variableName,
  variant,
  operation,
  estimated,
  activeValue,
}: TreeVisualizationProps) {
  const label =
    variant === 'binary-search-tree'
      ? 'Binary Search Tree'
      : variant === 'trie'
        ? 'Trie'
        : 'Tree';

  return (
    <section className="data-structure-container">
      <div className="data-structure-heading">
        <strong>{variableName}</strong>
        <span>
          {label}
          {estimated && <span className="demo-badge">Estimated</span>}
        </span>
      </div>
      {root ? (
        <div className="tree-canvas" role="img" aria-label={`${label} visualization for ${variableName}`}>
          <ul className="tree-root">
            <TreeBranch node={root} activeValue={activeValue} isTrie={variant === 'trie'} />
          </ul>
        </div>
      ) : (
        <p className="structure-empty">{label} is empty.</p>
      )}
      <p className="structure-caption">{operation || 'Current structure state'}</p>
    </section>
  );
}

export default TreeVisualization;
