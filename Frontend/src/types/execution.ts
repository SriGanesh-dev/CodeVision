
export interface Variable {
  name: string;
  value: string | number | boolean | null;
  type: string;
}

export interface ExecutionStep {
  step: number;
  line: number;
  variables: Variable[];
  output?: string;

  // Optional DSA information
  dataStructure?: {
    type: 'array' | 'stack' | 'queue' | 'linked-list';
    name: string;
    values: number[];
    activeIndex: number;
    operation?: string;
  };
}

export type ExecutionStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'error';
