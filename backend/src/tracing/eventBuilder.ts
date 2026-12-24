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
  estimated?: boolean;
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
  | 'error'
  | 'data_structure_created'
  | 'data_structure_operation'
  | 'data_structure_updated';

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

export interface ProgramStoppedEvent extends EventBase {
  eventType: 'program_stopped';
  data: { reason: string };
}

export interface VariableDeletedEvent extends EventBase {
  eventType: 'variable_deleted';
  data: { name: string; scopeId?: string };
}

export interface InputRequestedEvent extends EventBase {
  eventType: 'input_requested';
  data: { prompt?: string };
}

export interface InputReceivedEvent extends EventBase {
  eventType: 'input_received';
  data: { value: string };
}

export type DataStructureType =
  | 'array'
  | 'stack'
  | 'queue'
  | 'linked_list'
  | 'tree'
  | 'general_tree'
  | 'binary_search_tree'
  | 'graph'
  | 'heap'
  | 'hash_table'
  | 'trie';

export interface DataStructureCreatedEvent extends EventBase {
  eventType: 'data_structure_created';
  data: {
    structureId: string;
    structureType: DataStructureType;
    initialState: RuntimeValue;
  };
}

export interface DataStructureOperationEvent extends EventBase {
  eventType: 'data_structure_operation';
  data: {
    structureId: string;
    structureType: DataStructureType;
    operation: string;
    arguments?: RuntimeValue[];
  };
}

export interface DataStructureUpdatedEvent extends EventBase {
  eventType: 'data_structure_updated';
  data: {
    structureId: string;
    structureType: DataStructureType;
    previousState: RuntimeValue;
    currentState: RuntimeValue;
  };
}

export type ExecutionEvent =
  | ProgramStartedEvent
  | ProgramCompletedEvent
  | ProgramStoppedEvent
  | LineExecutedEvent
  | VariableDeclaredEvent
  | VariableUpdatedEvent
  | VariableDeletedEvent
  | ExpressionEvaluatedEvent
  | ConditionEvaluatedEvent
  | LoopStartedEvent
  | LoopIterationEvent
  | LoopEndedEvent
  | FunctionCalledEvent
  | FunctionReturnedEvent
  | InputRequestedEvent
  | InputReceivedEvent
  | OutputEvent
  | ErrorEvent
  | DataStructureCreatedEvent
  | DataStructureOperationEvent
  | DataStructureUpdatedEvent;

export interface ExecutionSession {
  executionId: string;
  status: ExecutionStatus;
  events: ExecutionEvent[];
  output: string;
  error: string | null;
}

export interface EventBuildOptions {
  executionId: string;
  language?: 'python' | 'java' | 'c';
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

  if (
    (value.startsWith('{') && value.endsWith('}')) ||
    (/^new\s+\w+(?:<[^>]+>)?(?:\[[^\]]*\])*\s*\{/.test(value) && value.endsWith('}'))
  ) {
    const arrayContent = value.startsWith('{')
      ? value.slice(1, -1)
      : value.slice(value.indexOf('{') + 1, -1);
    const items = arrayContent
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => inferRuntimeValue(item));
    return { type: 'array', items };
  }

  if (value.startsWith('{') && value.endsWith('}')) {
    return { type: 'object', properties: {} };
  }

  return value;
}

function runtimeValueAsExpression(value: RuntimeValue): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'None';
  if (typeof value === 'object' && 'items' in value) {
    return `[${value.items.map((item) => runtimeValueAsExpression(item)).join(', ')}]`;
  }
  return 'None';
}

export function evaluateEstimatedExpression(
  expression: string | undefined,
  variables: Map<string, VariableState>,
): RuntimeValue {
  const inferred = inferRuntimeValue(expression);
  if (expression === undefined) return inferred;
  if (typeof inferred !== 'string') return inferred;

  let resolved = expression.trim();
  for (const [key, variable] of variables) {
    const name = key.includes(':') ? key.slice(key.lastIndexOf(':') + 1) : key;
    if (!name) continue;
    resolved = resolved.replace(
      new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'),
      runtimeValueAsExpression(variable.value),
    );
  }

  resolved = resolved
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null');

  if (/^-?\d+(?:\.\d+)?$/.test(resolved)) {
    return resolved.includes('.') ? Number(resolved) : Number.parseInt(resolved, 10);
  }

  const arithmetic = resolved.match(
    /^(-?\d+(?:\.\d+)?)\s*(\*\*|\/\/|[+\-*\/%])\s*(-?\d+(?:\.\d+)?)$/,
  );
  if (arithmetic) {
    const left = Number(arithmetic[1]);
    const right = Number(arithmetic[3]);
    const operator = arithmetic[2];
    if (operator === '+') return left + right;
    if (operator === '-') return left - right;
    if (operator === '*') return left * right;
    if (operator === '/') return right === 0 ? { type: 'special', value: 'undefined' } : left / right;
    if (operator === '//') return right === 0 ? { type: 'special', value: 'undefined' } : Math.floor(left / right);
    if (operator === '%') return right === 0 ? { type: 'special', value: 'undefined' } : left % right;
    if (operator === '**') return left ** right;
  }

  if (
    (resolved.startsWith('"') && resolved.endsWith('"')) ||
    (resolved.startsWith("'") && resolved.endsWith("'"))
  ) {
    return resolved.slice(1, -1);
  }
  return inferRuntimeValue(resolved);
}

export function evaluateEstimatedCondition(
  expression: string,
  variables: Map<string, VariableState>,
): boolean | null {
  let resolved = expression.trim();
  for (const [key, variable] of variables) {
    const name = key.includes(':') ? key.slice(key.lastIndexOf(':') + 1) : key;
    resolved = resolved.replace(
      new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'),
      runtimeValueAsExpression(variable.value),
    );
  }
  resolved = resolved
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/\band\b/g, '&&')
    .replace(/\bor\b/g, '||')
    .replace(/\bnot\b/g, '!');

  const comparison = resolved.match(
    /^(-?\d+(?:\.\d+)?|"[^"]*"|'[^']*'|true|false|null|\S+)\s*(==|!=|<=|>=|<|>)\s*(-?\d+(?:\.\d+)?|"[^"]*"|'[^']*'|true|false|null|\S+)$/,
  );
  if (!comparison) {
    if (resolved === 'true') return true;
    if (resolved === 'false') return false;
    return null;
  }

  const parseOperand = (operand: string): RuntimeValue => {
    if (/^-?\d+(?:\.\d+)?$/.test(operand)) return Number(operand);
    if (operand === 'true') return true;
    if (operand === 'false') return false;
    if (operand === 'null') return null;
    if (
      (operand.startsWith('"') && operand.endsWith('"')) ||
      (operand.startsWith("'") && operand.endsWith("'"))
    ) return operand.slice(1, -1);
    return operand;
  };

  const left = parseOperand(comparison[1] ?? '');
  const right = parseOperand(comparison[3] ?? '');
  const operator = comparison[2];
  if (typeof left === 'number' && typeof right === 'number') {
    if (operator === '<') return left < right;
    if (operator === '<=') return left <= right;
    if (operator === '>') return left > right;
    if (operator === '>=') return left >= right;
  }
  if (operator === '==') return left === right;
  if (operator === '!=') return left !== right;
  return null;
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
      const value = evaluateEstimatedExpression(line.expression, variables);
      const variable: VariableState = {
        name: line.name,
        value,
        ...(scopeId ? { scopeId } : {}),
        ...(previous ? { previousValue: previous.value } : {}),
        estimated: true,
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
      const evaluated = evaluateEstimatedCondition(literal, variables);
      if (evaluated !== null) {
        events.push({
          ...base(line),
          eventType: 'condition_evaluated',
          data: {
            expression: line.expression,
            result: evaluated,
            branch: evaluated ? 'true' : 'false',
          },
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

      let estimatedIterations = 1;
      if (line.source.trimStart().startsWith('for') && line.expression) {
        const rangeMatch = line.expression.match(/^range\(([^)]*)\)$/);
        if (rangeMatch) {
          const args = (rangeMatch[1] ?? '').split(',').map((item) => item.trim());
          if (args.length === 1 && /^-?\d+$/.test(args[0] ?? '')) {
            estimatedIterations = Math.max(0, Number.parseInt(args[0] ?? '0', 10));
          } else if (
            args.length === 2 &&
            /^-?\d+$/.test(args[0] ?? '') &&
            /^-?\d+$/.test(args[1] ?? '')
          ) {
            estimatedIterations = Math.max(
              0,
              Number.parseInt(args[1] ?? '0', 10) -
                Number.parseInt(args[0] ?? '0', 10),
            );
          }
        }
      }

      loopStates.set(loopId, estimatedIterations);
      for (let iteration = 1; iteration <= estimatedIterations; iteration += 1) {
        events.push({
          ...base(line),
          eventType: 'loop_iteration',
          data: { loopId, iteration },
        } as LoopIterationEvent);
      }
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
      const estimatedValue = evaluateEstimatedExpression(line.expression, variables);
      const text =
        typeof estimatedValue === 'string'
          ? estimatedValue
          : estimatedValue === null
            ? 'null'
            : typeof estimatedValue === 'object'
              ? JSON.stringify(estimatedValue)
              : String(estimatedValue);
      events.push({
        ...base(line),
        eventType: 'output',
        data: {
          stream: 'stdout',
          text,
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
