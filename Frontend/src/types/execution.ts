export interface Variable {
  name: string;
  value: string | number | boolean | null;
  type: string;
  scopeId?: string;
}

export type StructureValue = string | number | boolean | null;

export interface TreeNodeSnapshot {
  id: string;
  value: StructureValue;
  children: TreeNodeSnapshot[];
  terminal?: boolean;
}

export interface GraphNodeSnapshot {
  id: string;
  label: string;
}

export interface GraphEdgeSnapshot {
  from: string;
  to: string;
}

export interface HashTableEntrySnapshot {
  key: string;
  value: StructureValue;
}

export type DataStructureVisualization =
  | { kind: 'tree' | 'trie'; root: TreeNodeSnapshot | null }
  | { kind: 'graph'; nodes: GraphNodeSnapshot[]; edges: GraphEdgeSnapshot[] }
  | { kind: 'hash-table'; entries: HashTableEntrySnapshot[] };

export interface DataStructureSnapshot {
  name: string;
  values: StructureValue[];
  operation: string;
  activeIndex?: number;
  activeValue?: StructureValue;
  activeKey?: string;
  estimated: boolean;
  detected: boolean;
  visualization?: DataStructureVisualization;
}

export interface DataStructureSnapshots {
  arrays: DataStructureSnapshot[];
  stacks: DataStructureSnapshot[];
  queues: DataStructureSnapshot[];
  linkedLists: DataStructureSnapshot[];
  binarySearchTrees: DataStructureSnapshot[];
  trees: DataStructureSnapshot[];
  heaps: DataStructureSnapshot[];
  graphs: DataStructureSnapshot[];
  hashTables: DataStructureSnapshot[];
  tries: DataStructureSnapshot[];
}

export interface ExecutionStep {
  step: number;
  line: number;
  variables: Variable[];
  output?: string;
  dataStructures: DataStructureSnapshots;
}

export type ExecutionStatus = 'idle' | 'running' | 'paused' | 'completed' | 'error' | 'stopped';
