import type { AnalyzedLine } from './codeAnalyzer.js';

export type ExecutionStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'error'
  | 'stopped';

export interface SourceLocation {
  line: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
}

export type RuntimePrimitive = string | number | boolean | null;

export interface RuntimeArray {
  type: 'array';
  items: RuntimeValue[];
}

export interface RuntimeObject {
  type: 'object';
  properties: Record<string, RuntimeValue>;
}

export interface RuntimeReference {
  type: 'reference';
  objectId: string;
}

export interface RuntimeSpecial {
  type: 'special';
  value: 'undefined' | 'NaN' | 'Infinity' | '-Infinity';
}

export type RuntimeValue =
  | RuntimePrimitive
  | RuntimeArray
  | RuntimeObject
  | RuntimeReference
  | RuntimeSpecial;

export interface VariableState {
  name: string;
  value: RuntimeValue;
  scopeId?: string;
  previousValue?: RuntimeValue;
}

export interface FunctionFrame {
  frameId: string;
  functionName: string;
  arguments: Record<string, RuntimeValue>;
  callLine: number;
}

export type ExecutionEventType =
  | 'program_started'
  | 'program_completed'
  | 'program_stopped'
  | 'line_executed'
  | 'variable_declared'
  | 'variable_updated'
  | 'variable_deleted'
  | 'expression_evaluated'
  | 'condition_evaluated'
  | 'loop_started'
  | 'loop_iteration'
  | 'loop_ended'
  | 'function_called'
  | 'function_returned'
  | 'input_requested'
  | 'input_received'
  | 'output'
  | 'error';

export interface EventBase {
  schemaVersion: '1.0';
  executionId: string;
  step: number;
  timestamp: number;
  source: SourceLocation | null;
  eventType: ExecutionEventType;
}

export interface LineExecutedEvent extends EventBase {
  eventType: 'line_executed';
  data: { code: string };
}

export interface VariableDeclaredEvent extends EventBase {
  eventType: 'variable_declared';
  data: { variable: VariableState };
}

export interface VariableUpdatedEvent extends EventBase {
  eventType: 'variable_updated';
  data: { variable: VariableState };
}

export interface ExpressionEvaluatedEvent extends EventBase {
  eventType: 'expression_evaluated';
  data: { expression: string; result: RuntimeValue };
}

export interface ConditionEvaluatedEvent extends EventBase {
  eventType: 'condition_evaluated';
  data: { expression: string; result: boolean; branch: 'true' | 'false' };
}

export interface LoopStartedEvent extends EventBase {
  eventType: 'loop_started';
  data: { loopId: string; loopType: 'for' | 'while' };
}

export interface LoopIterationEvent extends EventBase {
  eventType: 'loop_iteration';
  data: { loopId: string; iteration: number };
}

export interface LoopEndedEvent extends EventBase {
  eventType: 'loop_ended';
  data: { loopId: string; totalIterations: number };
}

export interface FunctionCalledEvent extends EventBase {
  eventType: 'function_called';
  data: { frame: FunctionFrame };
}

export interface FunctionReturnedEvent extends EventBase {
  eventType: 'function_returned';
  data: {
    frameId: string;
    functionName: string;
    returnValue: RuntimeValue;
  };
}

export interface OutputEvent extends EventBase {
  eventType: 'output';
  data: { stream: 'stdout' | 'stderr'; text: string };
}

export interface ProgramStartedEvent extends EventBase {
  eventType: 'program_started';
  data: { language: string };
}

export interface ProgramCompletedEvent extends EventBase {
  eventType: 'program_completed';
  data: { exitCode: number };
}

export interface ErrorEvent extends EventBase {
  eventType: 'error';
  data: { errorType: string; message: string; traceback?: string };
}

export type ExecutionEvent =
  | ProgramStartedEvent
  | ProgramCompletedEvent
  | LineExecutedEvent
  | VariableDeclaredEvent
  | VariableUpdatedEvent
  | ExpressionEvaluatedEvent
  | ConditionEvaluatedEvent
  | LoopStartedEvent
  | LoopIterationEvent
  | LoopEndedEvent
  | FunctionCalledEvent
  | FunctionReturnedEvent
  | OutputEvent
  | ErrorEvent;

export interface ExecutionSession {
  executionId: string;
  status: ExecutionStatus;
  events: ExecutionEvent[];
  output: string;
  error: string | null;
}

export interface EventBuildOptions {
  executionId: string;
  language?: 'python';
  startTimestamp?: number;
  includeLifecycleEvents?: boolean;
}

export function inferRuntimeValue(expression: string | undefined): RuntimeValue {
  if (expression === undefined) return null;

  const value = expression.trim();
  if (/^-?\d+$/.test(value)) return Number(value);
  if (/^-?(?:\d+\.\d*|\d*\.\d+)$/.test(value)) return Number(value);
  if (value === 'True' || value === 'true') return true;
  if (value === 'False' || value === 'false') return false;
  if (value === 'None' || value === 'null') return null;
  if (value === 'NaN') return { type: 'special', value: 'NaN' };
  if (value === 'Infinity') return { type: 'special', value: 'Infinity' };
  if (value === '-Infinity') return { type: 'special', value: '-Infinity' };

  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  if (value.startsWith('[') && value.endsWith(']')) {
    const items = value
      .slice(1, -1)
      .split(',')
      .map((item) => inferRuntimeValue(item.trim()))
      .filter((item) => item !== null || value.slice(1, -1).trim().length > 0);
    return { type: 'array', items };
  }

  if (value.startsWith('{') && value.endsWith('}')) {
    return { type: 'object', properties: {} };
  }

  return value;
}

export function buildExecutionEvents(
  analyzedLines: AnalyzedLine[],
  options: EventBuildOptions,
): ExecutionEvent[] {
  const executionId = options.executionId;
  let step = 1;
  let timestamp = options.startTimestamp ?? Date.now();
  let frameNumber = 0;
  const variables = new Map<string, VariableState>();
  const loopStates = new Map<string, number>();
  const frameStack: FunctionFrame[] = [];
  const events: ExecutionEvent[] = [];

  const base = (source: AnalyzedLine | null): EventBase => {
    const eventBase: EventBase = {
      schemaVersion: '1.0',
      executionId,
      step,
      timestamp,
      source: source
        ? {
            line: source.line,
            ...(source.endLine ? { endLine: source.endLine } : {}),
          }
        : null,
      eventType: 'line_executed',
    };
    step += 1;
    timestamp += 1;
    return eventBase;
  };

  if (options.includeLifecycleEvents !== false) {
    events.push({
      ...base(null),
      eventType: 'program_started',
      data: { language: options.language ?? 'python' },
    } as ProgramStartedEvent);
  }

  for (const line of analyzedLines) {
    events.push({
      ...base(line),
      eventType: 'line_executed',
      data: { code: line.source },
    } as LineExecutedEvent);

    if (line.type === 'declaration' || line.type === 'update') {
      if (!line.name) continue;

      const scopeId = line.scope;
      const key = `${scopeId ?? ''}:${line.name}`;
      const previous = variables.get(key);
      const value = inferRuntimeValue(line.expression);
      const variable: VariableState = {
        name: line.name,
        value,
        ...(scopeId ? { scopeId } : {}),
        ...(previous ? { previousValue: previous.value } : {}),
      };
      variables.set(key, variable);

      events.push({
        ...base(line),
        eventType: line.type === 'declaration' ? 'variable_declared' : 'variable_updated',
        data: { variable },
      } as VariableDeclaredEvent | VariableUpdatedEvent);
    }

    if (line.type === 'condition' && line.expression) {
      const literal = line.expression.trim();
      if (literal === 'True' || literal === 'true') {
        events.push({
          ...base(line),
          eventType: 'condition_evaluated',
          data: { expression: line.expression, result: true, branch: 'true' },
        } as ConditionEvaluatedEvent);
      } else if (literal === 'False' || literal === 'false') {
        events.push({
          ...base(line),
          eventType: 'condition_evaluated',
          data: { expression: line.expression, result: false, branch: 'false' },
        } as ConditionEvaluatedEvent);
      } else {
        events.push({
          ...base(line),
          eventType: 'expression_evaluated',
          data: { expression: line.expression, result: line.expression },
        } as ExpressionEvaluatedEvent);
      }
    }

    if (line.type === 'loop') {
      const loopId = `loop:${line.scope ?? '<module>'}:${line.line}`;
      if (!loopStates.has(loopId)) {
        loopStates.set(loopId, 0);
        events.push({
          ...base(line),
          eventType: 'loop_started',
          data: {
            loopId,
            loopType: line.source.trimStart().startsWith('for') ? 'for' : 'while',
          },
        } as LoopStartedEvent);
      }

      const iteration = (loopStates.get(loopId) ?? 0) + 1;
      loopStates.set(loopId, iteration);
      events.push({
        ...base(line),
        eventType: 'loop_iteration',
        data: { loopId, iteration },
      } as LoopIterationEvent);
    }

    if (line.type === 'function-declaration') {
      // Function declarations have no runtime call frame. The call event is
      // emitted by function-call lines that follow this declaration.
      continue;
    }

    if (line.type === 'function-call') {
      frameNumber += 1;
      const functionName = line.functionName ?? 'unknown';
      const frame: FunctionFrame = {
        frameId: `frame:${executionId}:${frameNumber}`,
        functionName,
        arguments: line.expression
          ? Object.fromEntries(line.expression.split(',').map((argument, index) => [
              `arg${index + 1}`,
              inferRuntimeValue(argument.trim()),
            ]))
          : {},
        callLine: line.line,
      };
      frameStack.push(frame);
      events.push({
        ...base(line),
        eventType: 'function_called',
        data: { frame },
      } as FunctionCalledEvent);
    }

    if (line.type === 'return') {
      const frame = frameStack.pop();
      events.push({
        ...base(line),
        eventType: 'expression_evaluated',
        data: {
          expression: line.expression ?? 'return',
          result: inferRuntimeValue(line.expression),
        },
      } as ExpressionEvaluatedEvent);

      if (frame) {
        events.push({
          ...base(line),
          eventType: 'function_returned',
          data: {
            frameId: frame.frameId,
            functionName: frame.functionName,
            returnValue: inferRuntimeValue(line.expression),
          },
        } as FunctionReturnedEvent);
      }
    }

    if (line.type === 'output') {
      events.push({
        ...base(line),
        eventType: 'output',
        data: {
          stream: 'stdout',
          text: line.expression ?? '',
        },
      } as OutputEvent);
    }
  }

  for (const [loopId, iterationCount] of loopStates) {
    events.push({
      ...base(null),
      eventType: 'loop_ended',
      data: { loopId, totalIterations: iterationCount },
    } as unknown as LoopEndedEvent);
  }

  if (options.includeLifecycleEvents !== false) {
    events.push({
      ...base(null),
      eventType: 'program_completed',
      data: { exitCode: 0 },
    } as unknown as ExecutionEvent);
  }

  return events;
}
