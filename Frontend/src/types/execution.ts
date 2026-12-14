
export interface Variable {
  name: string;
  value: string | number | boolean | null;
  type: string;
  scopeId?: string;
}

export type StructureValue = string | number | boolean | null;

export interface DataStructureSnapshot {
  name: string;
  values: StructureValue[];
  operation: string;
  estimated: boolean;
  detected: boolean;
}

export interface DataStructureSnapshots {
  arrays: DataStructureSnapshot[];
  stacks: DataStructureSnapshot[];
  queues: DataStructureSnapshot[];
  linkedLists: DataStructureSnapshot[];
}

export interface ExecutionStep {
  step: number;
  line: number;
  variables: Variable[];
  output?: string;
  dataStructures: DataStructureSnapshots;
}

export type ExecutionStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'error';
