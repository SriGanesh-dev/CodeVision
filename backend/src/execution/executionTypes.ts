
export type ExecutionStatus =
  | "queued"
  | "running"
  | "completed"
  | "error"
  | "stopped";

export interface PythonExecutionRequest {
  code: string;
  input?: string;
}

export interface ExecutionEvent {
  step: number;
  line: number | null;
  eventType: "output" | "error";
  variables: Record<string, unknown>;
  output: string;
}

export interface ExecutionSession {
  id: string;
  status: ExecutionStatus;
  events: ExecutionEvent[];
  output: string;
  error: string | null;
  containerName: string;
  stopRequested: boolean;
}
