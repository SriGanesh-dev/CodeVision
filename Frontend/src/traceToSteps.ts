import type {
  DataStructureSnapshot,
  DataStructureSnapshots,
  ExecutionStep,
  StructureValue,
  Variable,
} from './types/execution';

export interface TraceEvent {
  step: number;
  source: { line: number } | null;
  eventType: string;
  data: Record<string, unknown>;
}

interface RuntimeValue {
  type?: 'array' | 'object' | 'reference' | 'special';
  items?: unknown[];
  properties?: Record<string, unknown>;
  value?: string;
}

type StructureKind = 'array' | 'stack' | 'queue' | 'linked-list';

const EMPTY_SNAPSHOT: DataStructureSnapshot = {
  name: '',
  values: [],
  operation: '',
  estimated: false,
  detected: false,
};

function toDisplayValue(value: unknown): StructureValue {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null
  ) {
    return value;
  }
  if (typeof value !== 'object') return String(value);

  const runtimeValue = value as RuntimeValue;
  if (runtimeValue.type === 'array') {
    return JSON.stringify((runtimeValue.items ?? []).map(toDisplayValue));
  }
  if (runtimeValue.type === 'object') {
    return JSON.stringify(runtimeValue.properties ?? {});
  }
  if (runtimeValue.type === 'special') return runtimeValue.value ?? 'undefined';
  return String(value);
}

function getRuntimeType(value: unknown): string {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'string';
  if (value === null) return 'null';
  if (typeof value === 'object' && value !== null) {
    const runtimeValue = value as RuntimeValue;
    if (runtimeValue.type === 'array') return 'array';
    if (runtimeValue.type === 'object') return 'object';
  }
  return 'unknown';
}

function parseArray(variable: Variable | undefined): StructureValue[] | undefined {
  if (
    !variable ||
    !['array', 'stack', 'queue'].includes(variable.type) ||
    typeof variable.value !== 'string'
  ) {
    return undefined;
  }

  try {
    const values: unknown = JSON.parse(variable.value);
    return Array.isArray(values) ? values.map(toDisplayValue) : undefined;
  } catch {
    return undefined;
  }
}

function parseLinkedList(variable: Variable | undefined): StructureValue[] | undefined {
  if (
    !variable ||
    !['object', 'linked-list'].includes(variable.type) ||
    typeof variable.value !== 'string'
  ) {
    return undefined;
  }

  try {
    let node: unknown = JSON.parse(variable.value);
    const values: StructureValue[] = [];
    const seen = new Set<object>();
    while (typeof node === 'object' && node !== null && !seen.has(node)) {
      seen.add(node);
      const current = node as Record<string, unknown>;
      const properties =
        current.type === 'object' && typeof current.properties === 'object'
          ? current.properties as Record<string, unknown>
          : current;
      const value = properties.value ?? properties.data ?? properties.val;
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        value === null
      ) {
        values.push(value);
      }
      node = properties.next;
    }
    return values;
  } catch {
    return undefined;
  }
}

function findVariable(
  variables: Map<string, Variable>,
  name: string,
): Variable | undefined {
  return Array.from(variables.values()).find((variable) => variable.name === name);
}

function inferStructureKind(name: string, code: string): StructureKind | undefined {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (
    new RegExp(`\\b(?:LinkedList|Linked\\s*List|ListNode|Node)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code) ||
    /linked.?list|list.?node/i.test(name)
  ) {
    return 'linked-list';
  }
  if (
    new RegExp(`\\b(?:Stack)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code) ||
    /stack/i.test(name)
  ) {
    return 'stack';
  }
  if (
    new RegExp(`\\b(?:Queue|Deque|ArrayDeque)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code) ||
    /queue/i.test(name)
  ) {
    return 'queue';
  }
  if (
    new RegExp(`\\b(?:ArrayList|List|Vector)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code)
  ) {
    return 'array';
  }
  return undefined;
}

function findStructureKinds(code: string): Map<string, StructureKind> {
  const kinds = new Map<string, StructureKind>();
  const declarationPattern =
    /\b(Stack|Queue|Deque|ArrayDeque|LinkedList|ArrayList|List|Vector|ListNode|Node)\s*(?:<[^>]*>)?\s+([A-Za-z_$][\w$]*)/gi;

  for (const match of code.matchAll(declarationPattern)) {
    const type = match[1]?.toLowerCase();
    const name = match[2];
    if (!name || !type) continue;
    kinds.set(
      name,
      type === 'stack'
        ? 'stack'
        : type === 'linkedlist' || type === 'listnode' || type === 'node'
          ? 'linked-list'
          : type === 'arraylist' || type === 'list' || type === 'vector'
            ? 'array'
            : 'queue',
    );
  }

  const hasNodeClass = /\bclass\s+(?:ListNode|Node)\b/.test(code);
  for (const line of code.split(/\r?\n/)) {
    const listAssignment = line.match(
      /\b([A-Za-z_$][\w$]*)\s*=\s*\[[^\]]*\]/,
    );
    if (listAssignment?.[1]) {
      const name = listAssignment[1];
      const kind = inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }

    const assignment = line.match(
      /\b([A-Za-z_$][\w$]*)\s*=\s*(?:collections\.)?(deque|Stack|Queue|LinkedList)\s*\(/i,
    );
    if (assignment?.[1]) {
      const name = assignment[1];
      const constructor = assignment[2]?.toLowerCase();
      const constructorKind =
        constructor === 'stack'
          ? 'stack'
          : constructor === 'linkedlist'
            ? 'linked-list'
            : 'queue';
      kinds.set(name, inferStructureKind(name, code) ?? constructorKind);
    }

    const methodCall = line.match(
      /\b([A-Za-z_$][\w$]*)\s*\.\s*(push|append|pop|enqueue|dequeue|offer|poll|popleft|add|remove|addFirst|addLast|removeFirst|removeLast)\s*\(/i,
    );
    if (methodCall?.[1]) {
      const name = methodCall[1];
      const method = methodCall[2]?.toLowerCase();
      const popAtFront =
        method === 'pop' &&
        new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\.\\s*pop\\s*\\(\\s*0\\s*\\)`, 'i').test(line);
      const kind =
        method === 'enqueue' || method === 'dequeue' ||
        method === 'offer' || method === 'poll' || method === 'popleft' ||
        (method === 'pop' && (popAtFront || /queue/i.test(name)))
          ? 'queue'
          : method === 'addfirst' || method === 'addlast' ||
              method === 'removefirst' || method === 'removelast'
            ? 'linked-list'
            : method === 'push' || (method === 'pop' && !popAtFront)
              ? 'stack'
              : inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }

    if (hasNodeClass) {
      const nodeAssignment = line.match(/(?<![\w.])([A-Za-z_$][\w$]*)\s*=\s*(?:ListNode|Node)\s*\(/);
      if (nodeAssignment?.[1]) kinds.set(nodeAssignment[1], 'linked-list');
    }

    const cStructure = line.match(
      /\b(?:int|char|float|double|long|short|struct\s+[A-Za-z_$][\w$]*)\s+([A-Za-z_$][\w$]*(?:stack|queue|linked.?list)[A-Za-z_$\w]*)\s*(?:\[[^\]]*\])?/i,
    );
    if (cStructure?.[1]) {
      const name = cStructure[1];
      kinds.set(name, inferStructureKind(name, code) ?? 'array');
    }

    const nodePointer = line.match(
      /\b(?:struct\s+)?(?:ListNode|Node)\s*\*+\s*([A-Za-z_$][\w$]*)/i,
    );
    if (nodePointer?.[1]) kinds.set(nodePointer[1], 'linked-list');
  }

  return kinds;
}

function parseOperationValue(value: string): StructureValue {
  const trimmed = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed === 'true' || trimmed === 'false') return trimmed === 'true';
  if (trimmed === 'null' || trimmed === 'None') return null;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function applyEstimatedOperation(
  line: string,
  kinds: Map<string, StructureKind>,
  values: Map<string, StructureValue[]>,
): void {
  const methodPattern =
    /\b([A-Za-z_$][\w$]*)\s*\.\s*(push|append|add|offer|enqueue|addFirst|addLast|pop|remove|poll|popleft|dequeue|removeFirst|removeLast)\s*\(([^()]*)\)/gi;

  for (const match of line.matchAll(methodPattern)) {
    const name = match[1];
    const method = match[2]?.toLowerCase();
    if (!name || !method) continue;
    const kind = kinds.get(name) ?? inferStructureKind(name, line);
    if (!kind) continue;
    kinds.set(name, kind);

    const items = [...(values.get(name) ?? [])];
    if (['push', 'append', 'add', 'offer', 'enqueue', 'addlast'].includes(method)) {
      items.push(parseOperationValue(match[3] ?? ''));
    } else if (['addfirst'].includes(method)) {
      items.unshift(parseOperationValue(match[3] ?? ''));
    } else if (method === 'remove' && kind === 'array') {
      const index = Number.parseInt(match[3] ?? '', 10);
      if (Number.isInteger(index) && index >= 0 && index < items.length) {
        items.splice(index, 1);
      } else {
        items.shift();
      }
    } else if (['pop', 'remove', 'poll', 'popleft', 'dequeue', 'removefirst'].includes(method)) {
      if (kind === 'stack' || method === 'pop') items.pop();
      else items.shift();
    } else if (method === 'removelast') {
      items.pop();
    }
    values.set(name, items);
  }

  const functionPattern = /\b(push|pop|enqueue|dequeue)\s*\(([^()]*)\)/gi;
  for (const match of line.matchAll(functionPattern)) {
    const method = match[1]?.toLowerCase();
    const args = (match[2] ?? '').split(',').map((argument) => argument.trim());
    const firstArgument = args[0]?.replace(/^[&*]+/, '');
    const name = firstArgument?.match(/^[A-Za-z_$][\w$]*/)?.[0];
    if (!method || !name) continue;
    const kind = kinds.get(name) ?? inferStructureKind(name, line);
    if (!kind) continue;
    kinds.set(name, kind);

    const items = [...(values.get(name) ?? [])];
    if (method === 'push' || method === 'enqueue') {
      items.push(parseOperationValue(args[args.length - 1] ?? ''));
    } else if (method === 'pop') {
      items.pop();
    } else {
      items.shift();
    }
    values.set(name, items);
  }

  const linkedListCall = /\b(insert|insertNode|appendNode|addNode|deleteNode|removeNode)\s*\(([^()]*)\)/gi;
  for (const match of line.matchAll(linkedListCall)) {
    const method = match[1]?.toLowerCase();
    const args = (match[2] ?? '').split(',').map((argument) => argument.trim());
    const name = args[0]?.replace(/^[&*]+/, '').match(/^[A-Za-z_$][\w$]*/)?.[0];
    if (!method || !name || kinds.get(name) !== 'linked-list') continue;
    const items = [...(values.get(name) ?? [])];
    if (method.startsWith('delete') || method.startsWith('remove')) {
      items.shift();
    } else {
      items.push(parseOperationValue(args[args.length - 1] ?? ''));
    }
    values.set(name, items);
  }

  const nodeCreation = line.match(
    /\b(?:Node|ListNode)\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+(?:Node|ListNode)\s*\(\s*([^()]*)\)/,
  );
  if (nodeCreation?.[1] && kinds.get(nodeCreation[1]) === 'linked-list') {
    values.set(nodeCreation[1], [parseOperationValue(nodeCreation[2] ?? '')]);
  }

  const nextCreation = line.match(
    /\b([A-Za-z_$][\w$]*)\s*(?:\.next|->next)\s*=\s*(?:new\s+)?(?:Node|ListNode)\s*\(\s*([^()]*)\)/,
  );
  if (nextCreation?.[1] && kinds.get(nextCreation[1]) === 'linked-list') {
    const items = [...(values.get(nextCreation[1]) ?? [])];
    items.push(parseOperationValue(nextCreation[2] ?? ''));
    values.set(nextCreation[1], items);
  }

  const advanceHead = line.match(
    /^\s*([A-Za-z_$][\w$]*)\s*=\s*\1\s*(?:\.next|->next)\s*;?\s*$/,
  );
  if (advanceHead?.[1] && kinds.get(advanceHead[1]) === 'linked-list') {
    const items = [...(values.get(advanceHead[1]) ?? [])];
    items.shift();
    values.set(advanceHead[1], items);
  }
}

function createSnapshots(
  variables: Map<string, Variable>,
  kinds: Map<string, StructureKind>,
  simulatedValues: Map<string, StructureValue[]>,
  structureOperations: Map<string, string>,
  operation: string,
  estimated: boolean,
): DataStructureSnapshots {
  const arrays = Array.from(variables.values())
    .filter(
      (variable) =>
        variable.type === 'array' &&
        (!kinds.has(variable.name) || kinds.get(variable.name) === 'array'),
    )
    .map((variable) => ({
      name: variable.name,
      values: parseArray(variable) ?? [],
      operation: structureOperations.get(variable.name) ?? operation,
      estimated,
      detected: true,
    }));

  const structures = {
    stack: [] as DataStructureSnapshot[],
    queue: [] as DataStructureSnapshot[],
    'linked-list': [] as DataStructureSnapshot[],
  };

  for (const [name, kind] of kinds) {
    const variable = findVariable(variables, name);
    const simulated = simulatedValues.get(name);
    const values =
      (estimated ? simulated : undefined) ??
      parseArray(variable) ??
      parseLinkedList(variable) ??
      simulated ??
      [];
    const structureOperation = structureOperations.get(name) ?? '';
    if (kind === 'array') {
      if (!arrays.some((array) => array.name === name)) {
        arrays.push({
          name,
          values,
          operation: structureOperation || operation,
          estimated,
          detected: true,
        });
      }
      continue;
    }
    structures[kind].push({
      name,
      values,
      operation: structureOperation,
      estimated,
      detected: true,
    });
  }

  return {
    arrays: arrays.length > 0
      ? arrays
      : [{ ...EMPTY_SNAPSHOT, name: 'array', estimated }],
    stacks: structures.stack.length > 0
      ? structures.stack
      : [{ ...EMPTY_SNAPSHOT, name: 'stack', estimated }],
    queues: structures.queue.length > 0
      ? structures.queue
      : [{ ...EMPTY_SNAPSHOT, name: 'queue', estimated }],
    linkedLists: structures['linked-list'].length > 0
      ? structures['linked-list']
      : [{ ...EMPTY_SNAPSHOT, name: 'linked list', estimated }],
  };
}

function updateStructureOperations(
  line: string,
  kinds: Map<string, StructureKind>,
  operations: Map<string, string>,
): void {
  const methodPattern =
    /\b([A-Za-z_$][\w$]*)\s*\.\s*(push|append|pop|enqueue|dequeue|offer|poll|popleft|add|remove|addFirst|addLast|removeFirst|removeLast)\s*\(([^()]*)\)/gi;
  for (const match of line.matchAll(methodPattern)) {
    const name = match[1];
    if (name && kinds.has(name)) {
      operations.set(name, `${match[2]}(${(match[3] ?? '').trim()})`);
    }
  }

  const functionPattern = /\b(push|pop|enqueue|dequeue)\s*\(([^()]*)\)/gi;
  for (const match of line.matchAll(functionPattern)) {
    const argumentsList = (match[2] ?? '').split(',').map((item) => item.trim());
    const firstArgument = argumentsList[0]?.replace(/^[&*]+/, '');
    const name = firstArgument?.match(/^[A-Za-z_$][\w$]*/)?.[0];
    if (name && kinds.has(name)) {
      operations.set(name, `${match[1]}(${argumentsList.join(', ')})`);
    }
  }

  for (const [name, kind] of kinds) {
    if (
      kind === 'linked-list' &&
      new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:\\.next|->next)\\s*=`, 'i').test(line)
    ) {
      operations.set(name, line.trim());
    }
  }
}

function syncEstimatedContainerVariables(
  variables: Map<string, Variable>,
  simulatedValues: Map<string, StructureValue[]>,
): void {
  for (const [name, values] of simulatedValues) {
    const existing = Array.from(variables.entries()).find(
      ([, variable]) => variable.name === name,
    );
    const key = existing?.[0] ?? `:${name}`;
    variables.set(key, {
      name,
      value: JSON.stringify(values),
      type: 'array',
      ...(existing?.[1].scopeId ? { scopeId: existing[1].scopeId } : {}),
    });
  }
}

export function convertTraceEvents(
  events: TraceEvent[],
  code: string,
  language: string,
  analysisMode: string,
): ExecutionStep[] {
  const variables = new Map<string, Variable>();
  const kinds = findStructureKinds(code);
  const simulatedValues = new Map<string, StructureValue[]>();
  const structureOperations = new Map<string, string>();
  const steps: ExecutionStep[] = [];
  let output = '';
  let lastOperation = '';
  let lastStep: ExecutionStep | undefined;

  const snapshots = () =>
    createSnapshots(
      variables,
      kinds,
      simulatedValues,
      structureOperations,
      lastOperation,
      analysisMode !== 'runtime',
    );

  for (const event of events) {
    if (
      event.eventType === 'variable_declared' ||
      event.eventType === 'variable_updated'
    ) {
      const rawVariable = event.data.variable;
      if (typeof rawVariable !== 'object' || rawVariable === null) continue;
      const record = rawVariable as Record<string, unknown>;
      if (typeof record.name !== 'string') continue;
      const scopeId =
        typeof record.scopeId === 'string' ? record.scopeId : undefined;
      const variableKey = `${scopeId ?? ''}:${record.name}`;
      variables.set(variableKey, {
        name: record.name,
        value: toDisplayValue(record.value),
        type: kinds.get(record.name) ?? getRuntimeType(record.value),
        ...(scopeId ? { scopeId } : {}),
      });
      if (
        getRuntimeType(record.value) === 'array' &&
        !kinds.has(record.name) &&
        lastOperation.includes(record.name)
      ) {
        structureOperations.set(record.name, lastOperation.trim());
      }
      const indexedName = record.name.match(/^([A-Za-z_$][\w$]*)\[(\d+)\]$/);
      if (indexedName?.[1] && indexedName[2]) {
        const arrayKey = `${scopeId ?? ''}:${indexedName[1]}`;
        const arrayVariable = variables.get(arrayKey);
        const values = parseArray(arrayVariable);
        const index = Number.parseInt(indexedName[2], 10);
        if (values && index >= 0 && index < values.length && arrayVariable) {
          const assignment =
            typeof record.value === 'string'
              ? record.value.trim().match(/^(\+=|-=|\*=|\/=|=)\s*(.*)$/)
              : null;
          const assignedValue = assignment
            ? parseOperationValue(assignment[2] ?? '')
            : toDisplayValue(record.value);
          const previousValue = values[index];
          values[index] =
            assignment?.[1] === '+=' && typeof previousValue === 'number' && typeof assignedValue === 'number'
              ? previousValue + assignedValue
              : assignment?.[1] === '-=' && typeof previousValue === 'number' && typeof assignedValue === 'number'
                ? previousValue - assignedValue
                : assignment?.[1] === '*=' && typeof previousValue === 'number' && typeof assignedValue === 'number'
                  ? previousValue * assignedValue
                  : assignment?.[1] === '/=' && typeof previousValue === 'number' && typeof assignedValue === 'number'
                    ? previousValue / assignedValue
                    : assignedValue;
          variables.set(arrayKey, {
            ...arrayVariable,
            value: JSON.stringify(values),
          });
        }
      }

      if (
        lastStep &&
        (analysisMode === 'runtime' || event.source?.line === lastStep.line)
      ) {
        lastStep.variables = Array.from(variables.values());
        lastStep.dataStructures = snapshots();
      }
    }

    if (event.eventType === 'function_returned') {
      const frameId = event.data.frameId;
      if (typeof frameId === 'string') {
        for (const [key, variable] of variables) {
          if (variable.scopeId === frameId) variables.delete(key);
        }
        if (lastStep) {
          lastStep.variables = Array.from(variables.values());
          lastStep.dataStructures = snapshots();
        }
      }
    }

    if (event.eventType === 'output') {
      const text = typeof event.data.text === 'string' ? event.data.text : '';
      output += text;
      if (lastStep) lastStep.output = output;
    }

    if (event.eventType === 'line_executed') {
      const line = event.source?.line;
      if (!line) continue;
      lastOperation =
        typeof event.data.code === 'string'
          ? event.data.code
          : code.split(/\r?\n/)[line - 1] ?? '';

      if (language !== 'python') {
        applyEstimatedOperation(lastOperation, kinds, simulatedValues);
        syncEstimatedContainerVariables(variables, simulatedValues);
      }
      updateStructureOperations(lastOperation, kinds, structureOperations);
      for (const variable of variables.values()) {
        if (
          variable.type === 'array' &&
          !kinds.has(variable.name) &&
          new RegExp(`\\b${variable.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lastOperation)
        ) {
          structureOperations.set(variable.name, lastOperation.trim());
        }
      }

      lastStep = {
        step: steps.length + 1,
        line,
        variables: Array.from(variables.values()),
        output,
        dataStructures: snapshots(),
      };
      steps.push(lastStep);
    }
  }

  return steps;
}
