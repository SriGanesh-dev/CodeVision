import type {
  CallFrame,
  DataStructureSnapshot,
  DataStructureSnapshots,
  GraphEdgeSnapshot,
  GraphNodeSnapshot,
  HashTableEntrySnapshot,
  ExecutionStep,
  StepOperationBadge,
  StructureValue,
  TreeNodeSnapshot,
  Variable,
} from './types/execution';
import {
  formatCallArguments,
  inferOperationBadge,
  snapshotCallStack,
} from './tracing/callStack';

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

type StructureKind =
  | 'array'
  | 'stack'
  | 'queue'
  | 'linked-list'
  | 'binary-search-tree'
  | 'tree'
  | 'heap'
  | 'graph'
  | 'hash-table'
  | 'trie';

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
    !['array', 'stack', 'queue', 'heap'].includes(variable.type) ||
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
          ? (current.properties as Record<string, unknown>)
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

function findVariable(variables: Map<string, Variable>, name: string): Variable | undefined {
  return Array.from(variables.values()).find((variable) => variable.name === name);
}

interface LoopVariableBinding {
  variable: string;
  line: number;
}

function findLoopVariables(code: string): Map<string, LoopVariableBinding> {
  const loopVariables = new Map<string, LoopVariableBinding>();
  const loopPatterns = [
    /\bfor\s+([A-Za-z_$][\w$]*)\s+in\s+([A-Za-z_$][\w$]*)/i,
    /\bfor\s*\(\s*(?:[\w$.<>]+\s+)?([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)\s*\)/i,
  ];

  code.split(/\r?\n/).forEach((line, index) => {
    for (const pattern of loopPatterns) {
      const match = line.match(pattern);
      if (match?.[1] && match[2]) {
        loopVariables.set(match[2], { variable: match[1], line: index + 1 });
      }
    }
  });
  return loopVariables;
}

function findActiveIndex(
  name: string,
  kind: StructureKind,
  values: StructureValue[],
  operation: string,
  variables: Map<string, Variable>,
  loopVariables: Map<string, LoopVariableBinding>,
  loopIterations: Map<string, number>,
  endedLoops: Set<string>,
): number | undefined {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const access = operation.match(
    new RegExp(`\\b${escapedName}\\s*\\[\\s*([^\\]]+)\\s*\\]`),
  );
  if (access?.[1]) {
    const expression = access[1].trim();
    const numericIndex = /^\d+$/.test(expression)
      ? Number.parseInt(expression, 10)
      : findVariable(variables, expression)?.value;
    if (
      typeof numericIndex === 'number' &&
      Number.isInteger(numericIndex) &&
      numericIndex >= 0 &&
      numericIndex < values.length
    ) {
      return numericIndex;
    }
  }

  const loopBinding = loopVariables.get(name);
  if (loopIterations.has(name)) {
    const iteration = loopIterations.get(name);
    if (iteration !== undefined && iteration >= 0 && iteration < values.length) return iteration;
  }
  if (endedLoops.has(name)) return undefined;
  const loopVariable = loopBinding?.variable;
  if (loopVariable && new RegExp(`\\b${loopVariable}\\b`).test(operation)) {
    const currentValue = findVariable(variables, loopVariable)?.value;
    const index = values.findIndex((value) => Object.is(value, currentValue));
    if (index >= 0) return index;
  }

  const method = operation.match(
    /\b(push|append|offer|enqueue|addFirst|addLast|pop|poll|popleft|dequeue|removeFirst|removeLast)\s*\(/i,
  )?.[1]?.toLowerCase();
  if (!method) {
    return kind === 'linked-list' && values.length > 0 && /\.next\s*=/.test(operation)
      ? values.length - 1
      : undefined;
  }
  if (values.length === 0) return undefined;
  if (['addfirst'].includes(method)) return 0;
  if (['push', 'append', 'offer', 'enqueue', 'addlast'].includes(method)) {
    return values.length - 1;
  }
  if (method === 'pop' || method === 'removelast') {
    if (kind === 'stack') return values.length - 1;
    return kind === 'queue' ? 0 : undefined;
  }
  if (['poll', 'popleft', 'dequeue', 'removefirst'].includes(method)) return 0;
  return undefined;
}

function resolveOperationArgument(
  operation: string,
  variables: Map<string, Variable>,
  argumentIndex = 0,
): StructureValue | undefined {
  const call = operation.match(/\b[A-Za-z_$][\w$]*\s*\(([^()]*)\)/);
  const expression = call?.[1]?.split(',')[argumentIndex]?.trim();
  if (!expression) return undefined;
  const variable = findVariable(variables, expression);
  return variable ? variable.value : parseOperationValue(expression);
}

function inferStructureKind(name: string, code: string): StructureKind | undefined {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (
    new RegExp(
      `\\b(?:BinarySearchTree|BinaryTreeSearch|BST)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`,
      'i',
    ).test(code) ||
    /binary.?search.?tree|\bbst\b/i.test(name) ||
    (/^root$/i.test(name) && /\b(?:BinarySearchTree|BST)\b/i.test(code))
  ) {
    return 'binary-search-tree';
  }
  if (
    new RegExp(`\\b(?:Trie|TrieNode)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code) ||
    /trie/i.test(name)
  ) {
    return 'trie';
  }
  if (
    new RegExp(`\\b(?:Graph|AdjacencyList)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(code) ||
    /graph|adjacency/i.test(name)
  ) {
    return 'graph';
  }
  if (
    new RegExp(
      `\\b(?:HashMap|HashTable|Hashtable|Map|Dictionary)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`,
      'i',
    ).test(code) ||
    /hash.?map|hash.?table|dictionary|^map$/i.test(name)
  ) {
    return 'hash-table';
  }
  if (
    new RegExp(
      `\\b(?:PriorityQueue|MinHeap|MaxHeap|BinaryHeap|Heap)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`,
      'i',
    ).test(code) ||
    /heap/i.test(name)
  ) {
    return 'heap';
  }
  if (
    new RegExp(
      `\\b(?:BinaryTree|TreeNode|Tree)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`,
      'i',
    ).test(code) ||
    /tree.?node|^tree$|^root$/i.test(name) &&
      (/\b(?:TreeNode|BinaryTree|class\s+Tree)\b/i.test(code) ||
        /(?:\.|->)(?:left|right|children)\b/.test(code))
  ) {
    return 'tree';
  }
  if (
    new RegExp(
      `\\b(?:LinkedList|Linked\\s*List|ListNode|Node)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`,
      'i',
    ).test(code) ||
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
    new RegExp(`\\b(?:Queue|Deque|ArrayDeque)\\s*(?:<[^>]*>)?\\s+${escapedName}\\b`, 'i').test(
      code,
    ) ||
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
    /\b(BinarySearchTree|BinaryTree|BST|TreeNode|Tree|TrieNode|Trie|Graph|AdjacencyList|HashMap|HashTable|Hashtable|Map|Dictionary|PriorityQueue|MinHeap|MaxHeap|BinaryHeap|Heap|Stack|Queue|Deque|ArrayDeque|LinkedList|ArrayList|List|Vector|ListNode|Node)\s*(?:<[^;{}]*>)?\s+([A-Za-z_$][\w$]*)/gi;

  for (const match of code.matchAll(declarationPattern)) {
    const name = match[2];
    if (!name) continue;
    const kind = inferStructureKind(name, code);
    if (kind) kinds.set(name, kind);
  }

  const hasNodeClass = /\bclass\s+(?:ListNode|Node)\b/.test(code);
  const hasTreeNodeClass = /\bclass\s+(?:TreeNode|BinaryTree|Tree|BST)\b/.test(code);
  for (const line of code.split(/\r?\n/)) {
    const listAssignment = line.match(/\b([A-Za-z_$][\w$]*)\s*=\s*\[[^\]]*\]/);
    if (listAssignment?.[1]) {
      const name = listAssignment[1];
      const kind = inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }

    const assignment = line.match(
      /\b([A-Za-z_$][\w$]*)\s*=\s*(?:collections\.)?(deque|Stack|Queue|LinkedList|TreeNode|BinaryTree|Tree|BST|BinarySearchTree|Trie|TrieNode|Graph|HashMap|HashTable|PriorityQueue|Heap)\s*\(/i,
    );
    if (assignment?.[1]) {
      const name = assignment[1];
      const kind = inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }

    const methodCall = line.match(
      /\b([A-Za-z_$][\w$]*)\s*\.\s*(push|append|pop|enqueue|dequeue|offer|poll|popleft|add|remove|addFirst|addLast|removeFirst|removeLast)\s*\(/i,
    );
    if (methodCall?.[1]) {
      const name = methodCall[1];
      const method = methodCall[2]?.toLowerCase();
    const inferredKind = inferStructureKind(name, code);
      const popAtFront =
        method === 'pop' &&
        new RegExp(
          `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\.\\s*pop\\s*\\(\\s*0\\s*\\)`,
          'i',
        ).test(line);
      const kind =
        inferredKind ??
        (method === 'enqueue' ||
        method === 'dequeue' ||
        method === 'offer' ||
        method === 'poll' ||
        method === 'popleft' ||
        (method === 'pop' && (popAtFront || /queue/i.test(name)))
          ? 'queue'
          : method === 'addfirst' ||
              method === 'addlast' ||
              method === 'removefirst' ||
              method === 'removelast'
            ? 'linked-list'
            : method === 'push' || (method === 'pop' && !popAtFront)
              ? 'stack'
              : undefined);
      if (kind) kinds.set(name, kind);
    }

    if (hasNodeClass || hasTreeNodeClass) {
      const nodeAssignment = line.match(
        /(?<![\w.])([A-Za-z_$][\w$]*)\s*=\s*(?:ListNode|TreeNode|BinaryTree|Tree|BST|Node)\s*\(/,
      );
      if (nodeAssignment?.[1]) {
        const name = nodeAssignment[1];
        kinds.set(name, inferStructureKind(name, code) ?? (hasTreeNodeClass ? 'tree' : 'linked-list'));
      }
    }

    const cStructure = line.match(
      /\b(?:int|char|float|double|long|short|struct\s+[A-Za-z_$][\w$]*)\s+([A-Za-z_$][\w$]*)\s*(?:\[[^\]]*\])?/i,
    );
    if (cStructure?.[1]) {
      const name = cStructure[1];
      const kind = inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }

    const nodePointer = line.match(
      /\b(?:struct\s+)?(TreeNode|BinaryTree|Tree|BST|TrieNode|Trie|ListNode|Node)\s*\*+\s*([A-Za-z_$][\w$]*)/i,
    );
    if (nodePointer?.[2]) {
      const name = nodePointer[2];
      kinds.set(name, inferStructureKind(name, code) ?? 'linked-list');
    }

    const heapOperation = line.match(/\b(?:heapq\.)?heap(?:push|pop)\s*\(\s*([A-Za-z_$][\w$]*)/i);
    if (heapOperation?.[1]) kinds.set(heapOperation[1], 'heap');

    const dictionaryAssignment = line.match(/\b([A-Za-z_$][\w$]*)\s*=\s*\{/);
    if (dictionaryAssignment?.[1]) {
      const name = dictionaryAssignment[1];
      const kind = inferStructureKind(name, code);
      if (kind) kinds.set(name, kind);
    }
  }

  return kinds;
}

function normalizeRuntimeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeRuntimeValue);
  if (typeof value !== 'object' || value === null) return value;
  const record = value as Record<string, unknown>;
  if (record.type === 'reference') return { __reference: true };
  if (record.type === 'special') return record.value ?? null;
  if (record.type === 'array') {
    return Array.isArray(record.items) ? record.items.map(normalizeRuntimeValue) : [];
  }
  if (record.type === 'object') {
    const properties =
      typeof record.properties === 'object' && record.properties !== null
        ? (record.properties as Record<string, unknown>)
        : {};
    return {
      ...Object.fromEntries(
        Object.entries(properties).map(([key, property]) => [key, normalizeRuntimeValue(property)]),
      ),
      ...(typeof properties.__class__ === 'string' ? {} : { __class__: record.className }),
    };
  }
  return Object.fromEntries(
    Object.entries(record).map(([key, property]) => [key, normalizeRuntimeValue(property)]),
  );
}

function getRuntimeObject(variable: Variable | undefined): unknown {
  if (!variable || typeof variable.value !== 'string') return undefined;
  try {
    return normalizeRuntimeValue(JSON.parse(variable.value) as unknown);
  } catch {
    return undefined;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asStructureValue(value: unknown, fallback: StructureValue = null): StructureValue {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null
  ) {
    return value;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return fallback;
}

function buildTreeNode(
  value: unknown,
  id: string,
  fallbackValue: StructureValue,
  seen: Set<object>,
  depth: number,
): TreeNodeSnapshot | null {
  if (value === null || value === undefined || depth > 10) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return { id, value, children: [] };
  }
  const record = asRecord(value);
  if (!record || record.__reference === true || seen.has(record)) return null;
  seen.add(record);

  const payload = record.value ?? record.data ?? record.val ?? record.key ?? record.character ?? record.char;
  const nestedRoot = record.root;
  if (
    nestedRoot !== undefined &&
    payload === undefined &&
    record.left === undefined &&
    record.right === undefined &&
    record.children === undefined
  ) {
    return buildTreeNode(nestedRoot, id, fallbackValue, seen, depth + 1);
  }

  const children: TreeNodeSnapshot[] = [];
  for (const side of ['left', 'right']) {
    const child = buildTreeNode(record[side], `${id}.${side}`, null, seen, depth + 1);
    if (child) children.push(child);
  }
  const childCollection = record.children ?? record.child;
  if (Array.isArray(childCollection)) {
    childCollection.forEach((childValue, index) => {
      const child = buildTreeNode(childValue, `${id}.${index}`, index, seen, depth + 1);
      if (child) children.push(child);
    });
  } else {
    const childRecord = asRecord(childCollection);
    if (childRecord) {
      for (const [key, childValue] of Object.entries(childRecord)) {
        const child = buildTreeNode(childValue, `${id}.${key}`, key, seen, depth + 1);
        if (child) children.push(child);
      }
    }
  }

  const terminal = Boolean(record.isEnd ?? record.isWord ?? record.terminal ?? record.endOfWord);
  return {
    id,
    value: asStructureValue(payload, fallbackValue),
    children,
    ...(terminal ? { terminal: true } : {}),
  };
}

function parseTreeVisualization(variable: Variable | undefined, kind: 'tree' | 'trie') {
  const root = getRuntimeObject(variable);
  return {
    kind,
    root: buildTreeNode(root, 'root', 'root', new Set(), 0),
  } as const;
}

function nodeIdentity(value: unknown, fallback: string): string {
  const record = asRecord(value);
  const identity = record?.id ?? record?.name ?? record?.label ?? record?.value;
  return identity === undefined || identity === null ? fallback : String(identity);
}

function parseGraphVisualization(variable: Variable | undefined): {
  kind: 'graph';
  nodes: GraphNodeSnapshot[];
  edges: GraphEdgeSnapshot[];
} {
  const raw = getRuntimeObject(variable);
  const root = asRecord(raw);
  const nodes = new Map<string, GraphNodeSnapshot>();
  const edges = new Map<string, GraphEdgeSnapshot>();
  const addNode = (value: unknown, fallback: string) => {
    const id = nodeIdentity(value, fallback);
    const record = asRecord(value);
    const labelValue = record?.label ?? record?.value ?? record?.name ?? id;
    nodes.set(id, { id, label: String(labelValue) });
    return id;
  };
  const addEdge = (fromValue: unknown, toValue: unknown) => {
    const from = addNode(fromValue, String(fromValue));
    const to = addNode(toValue, String(toValue));
    edges.set(`${from}->${to}`, { from, to });
  };

  if (root) {
    const listedNodes = root.nodes ?? root.vertices;
    if (Array.isArray(listedNodes)) {
      listedNodes.forEach((node, index) => addNode(node, String(index)));
    }

    const listedEdges = root.edgeList ?? root.connections ?? (Array.isArray(root.edges) ? root.edges : undefined);
    if (Array.isArray(listedEdges)) {
      for (const edge of listedEdges) {
        if (Array.isArray(edge) && edge.length >= 2) {
          addEdge(edge[0], edge[1]);
          continue;
        }
        const edgeRecord = asRecord(edge);
        if (edgeRecord) {
          const from = edgeRecord.from ?? edgeRecord.source ?? edgeRecord.u;
          const to = edgeRecord.to ?? edgeRecord.target ?? edgeRecord.v;
          if (from !== undefined && to !== undefined) addEdge(from, to);
        }
      }
    }

    const adjacency = root.adjacencyList ?? root.adjacency ?? root.edges ?? root;
    const adjacencyRecord = asRecord(adjacency);
    if (adjacencyRecord) {
      for (const [vertex, neighbors] of Object.entries(adjacencyRecord)) {
        if (['__class__', 'nodes', 'vertices', 'edges', 'edgeList', 'connections'].includes(vertex)) {
          continue;
        }
        addNode(vertex, vertex);
        const neighborList = Array.isArray(neighbors) ? neighbors : [neighbors];
        for (const neighbor of neighborList) {
          if (neighbor !== null && neighbor !== undefined && typeof neighbor !== 'object') {
            addEdge(vertex, neighbor);
          } else if (asRecord(neighbor)) {
            addEdge(vertex, nodeIdentity(neighbor, vertex));
          }
        }
      }
    }
  }

  return { kind: 'graph', nodes: [...nodes.values()], edges: [...edges.values()] };
}

function parseHashTableEntries(variable: Variable | undefined): HashTableEntrySnapshot[] {
  const root = getRuntimeObject(variable);
  const entries = new Map<string, HashTableEntrySnapshot>();
  const visited = new Set<object>();

  const visit = (value: unknown, depth: number) => {
    if (depth > 10 || value === null || value === undefined) return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    const record = asRecord(value);
    if (!record || record.__reference === true || visited.has(record)) return;
    visited.add(record);
    if ('key' in record && 'value' in record) {
      const key = String(record.key);
      entries.set(key, { key, value: asStructureValue(record.value) });
      visit(record.next, depth + 1);
      return;
    }
    const entryList = record.entries ?? record.table ?? record.buckets ?? record.nodes;
    if (entryList !== undefined) {
      visit(entryList, depth + 1);
      return;
    }
    for (const [key, entryValue] of Object.entries(record)) {
      if (['__class__', 'size', 'threshold', 'modCount', 'loadFactor'].includes(key)) continue;
      entries.set(key, { key, value: asStructureValue(entryValue) });
    }
  };

  visit(root, 0);
  return [...entries.values()];
}

function parseHeapValues(
  variable: Variable | undefined,
  simulated: StructureValue[] | undefined,
): StructureValue[] {
  const direct = parseArray(variable);
  if (direct) return direct;
  const record = asRecord(getRuntimeObject(variable));
  const items = record?.queue ?? record?.values ?? record?.items ?? record?.elements ?? record?.heap;
  if (Array.isArray(items)) return items.map((value) => asStructureValue(value));
  return simulated ?? [];
}

function createVisualization(
  kind: StructureKind,
  variable: Variable | undefined,
): DataStructureSnapshot['visualization'] {
  if (kind === 'tree' || kind === 'binary-search-tree') {
    return parseTreeVisualization(variable, 'tree');
  }
  if (kind === 'trie') return parseTreeVisualization(variable, 'trie');
  if (kind === 'graph') return parseGraphVisualization(variable);
  if (kind === 'hash-table') {
    return { kind: 'hash-table', entries: parseHashTableEntries(variable) };
  }
  return undefined;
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

  const linkedListCall =
    /\b(insert|insertNode|appendNode|addNode|deleteNode|removeNode)\s*\(([^()]*)\)/gi;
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

  const advanceHead = line.match(/^\s*([A-Za-z_$][\w$]*)\s*=\s*\1\s*(?:\.next|->next)\s*;?\s*$/);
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
  loopVariables: Map<string, LoopVariableBinding>,
  loopIterations: Map<string, number>,
  endedLoops: Set<string>,
  operation: string,
  estimated: boolean,
): DataStructureSnapshots {
  const arrays = Array.from(variables.values())
    .filter(
      (variable) =>
        variable.type === 'array' &&
        (!kinds.has(variable.name) || kinds.get(variable.name) === 'array'),
    )
    .map((variable) => {
      const values = parseArray(variable) ?? [];
      const currentOperation = structureOperations.get(variable.name) ?? operation;
      const activeIndex = findActiveIndex(
        variable.name,
        'array',
        values,
        currentOperation,
        variables,
        loopVariables,
        loopIterations,
        endedLoops,
      );
      return {
        name: variable.name,
        values,
        operation: currentOperation,
        ...(activeIndex !== undefined ? { activeIndex } : {}),
        estimated,
        detected: true,
      };
    });

  const structures = {
    stack: [] as DataStructureSnapshot[],
    queue: [] as DataStructureSnapshot[],
    'linked-list': [] as DataStructureSnapshot[],
    'binary-search-tree': [] as DataStructureSnapshot[],
    tree: [] as DataStructureSnapshot[],
    heap: [] as DataStructureSnapshot[],
    graph: [] as DataStructureSnapshot[],
    'hash-table': [] as DataStructureSnapshot[],
    trie: [] as DataStructureSnapshot[],
  };

  for (const [name, kind] of kinds) {
    const variable = findVariable(variables, name);
    const simulated = simulatedValues.get(name);
    if (!variable && !simulated) continue;
    const values =
      kind === 'heap'
        ? parseHeapValues(variable, simulated)
        : (estimated ? simulated : undefined) ??
          parseArray(variable) ??
          parseLinkedList(variable) ??
          simulated ??
          [];
    const structureOperation = structureOperations.get(name) ?? operation;
    const activeIndex = findActiveIndex(
      name,
      kind,
      values,
      structureOperation,
      variables,
      loopVariables,
      loopIterations,
      endedLoops,
    );
    const activeValue =
      activeIndex !== undefined
        ? values[activeIndex]
        : resolveOperationArgument(structureOperation, variables);
    const activeKey =
      kind === 'hash-table'
        ? resolveOperationArgument(structureOperation, variables)
        : undefined;
    if (kind === 'array') {
      if (!arrays.some((array) => array.name === name)) {
        arrays.push({
          name,
          values,
          operation: structureOperation || operation,
          ...(activeIndex !== undefined ? { activeIndex } : {}),
          estimated,
          detected: true,
        });
      }
      continue;
    }
    const visualization = createVisualization(kind, variable);
    structures[kind].push({
      name,
      values,
      operation: structureOperation,
      ...(activeIndex !== undefined ? { activeIndex } : {}),
      ...(activeValue !== undefined ? { activeValue } : {}),
      ...(activeKey !== undefined ? { activeKey: String(activeKey) } : {}),
      estimated,
      detected: true,
      ...(visualization ? { visualization } : {}),
    });
  }

  return {
    arrays: arrays.length > 0 ? arrays : [{ ...EMPTY_SNAPSHOT, name: 'array', estimated }],
    stacks:
      structures.stack.length > 0
        ? structures.stack
        : [{ ...EMPTY_SNAPSHOT, name: 'stack', estimated }],
    queues:
      structures.queue.length > 0
        ? structures.queue
        : [{ ...EMPTY_SNAPSHOT, name: 'queue', estimated }],
    linkedLists:
      structures['linked-list'].length > 0
        ? structures['linked-list']
        : [{ ...EMPTY_SNAPSHOT, name: 'linked list', estimated }],
    binarySearchTrees:
      structures['binary-search-tree'].length > 0
        ? structures['binary-search-tree']
        : [{ ...EMPTY_SNAPSHOT, name: 'binary search tree', estimated }],
    trees:
      structures.tree.length > 0
        ? structures.tree
        : [{ ...EMPTY_SNAPSHOT, name: 'tree', estimated }],
    heaps:
      structures.heap.length > 0
        ? structures.heap
        : [{ ...EMPTY_SNAPSHOT, name: 'heap', estimated }],
    graphs:
      structures.graph.length > 0
        ? structures.graph
        : [{ ...EMPTY_SNAPSHOT, name: 'graph', estimated }],
    hashTables:
      structures['hash-table'].length > 0
        ? structures['hash-table']
        : [{ ...EMPTY_SNAPSHOT, name: 'hash table', estimated }],
    tries:
      structures.trie.length > 0
        ? structures.trie
        : [{ ...EMPTY_SNAPSHOT, name: 'trie', estimated }],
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
      new RegExp(
        `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:\\.next|->next)\\s*=`,
        'i',
      ).test(line)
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
    const existing = Array.from(variables.entries()).find(([, variable]) => variable.name === name);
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
  const loopVariables = findLoopVariables(code);
  const loopIterations = new Map<string, number>();
  const endedLoops = new Set<string>();
  const simulatedValues = new Map<string, StructureValue[]>();
  const structureOperations = new Map<string, string>();
  const steps: ExecutionStep[] = [];
  const callFrames: CallFrame[] = [];
  let output = '';
  let lastOperation = '';
  let lastBadge: StepOperationBadge | undefined;
  let lastStep: ExecutionStep | undefined;

  const snapshots = () =>
    createSnapshots(
      variables,
      kinds,
      simulatedValues,
      structureOperations,
      loopVariables,
      loopIterations,
      endedLoops,
      lastOperation,
      analysisMode !== 'runtime',
    );

  for (const event of events) {
    if (event.eventType === 'loop_iteration' || event.eventType === 'loop_ended') {
      const loop = Array.from(loopVariables.entries()).find(
        ([, binding]) => binding.line === event.source?.line,
      );
      if (loop) {
        const [name] = loop;
        if (event.eventType === 'loop_iteration') {
          const iteration = event.data.iteration;
          if (typeof iteration === 'number' && Number.isInteger(iteration) && iteration > 0) {
            loopIterations.set(name, iteration - 1);
            endedLoops.delete(name);
          }
        } else {
          loopIterations.delete(name);
          endedLoops.add(name);
        }
        if (event.eventType === 'loop_iteration' && lastStep) {
          lastStep.dataStructures = snapshots();
        }
      }
    }

    if (event.eventType === 'variable_declared' || event.eventType === 'variable_updated') {
      const rawVariable = event.data.variable;
      if (typeof rawVariable !== 'object' || rawVariable === null) continue;
      const record = rawVariable as Record<string, unknown>;
      if (typeof record.name !== 'string') continue;
      const scopeId = typeof record.scopeId === 'string' ? record.scopeId : undefined;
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
            assignment?.[1] === '+=' &&
            typeof previousValue === 'number' &&
            typeof assignedValue === 'number'
              ? previousValue + assignedValue
              : assignment?.[1] === '-=' &&
                  typeof previousValue === 'number' &&
                  typeof assignedValue === 'number'
                ? previousValue - assignedValue
                : assignment?.[1] === '*=' &&
                    typeof previousValue === 'number' &&
                    typeof assignedValue === 'number'
                  ? previousValue * assignedValue
                  : assignment?.[1] === '/=' &&
                      typeof previousValue === 'number' &&
                      typeof assignedValue === 'number'
                    ? previousValue / assignedValue
                    : assignedValue;
          variables.set(arrayKey, {
            ...arrayVariable,
            value: JSON.stringify(values),
          });
        }
      }

      if (lastStep && (analysisMode === 'runtime' || event.source?.line === lastStep.line)) {
        lastStep.variables = Array.from(variables.values());
        lastStep.dataStructures = snapshots();
      }
    }

    if (event.eventType === 'function_called') {
      const frameId = typeof event.data.frameId === 'string' ? event.data.frameId : `frame-${steps.length + 1}`;
      const functionName = typeof event.data.functionName === 'string' ? event.data.functionName : 'fn';
      const callLine = typeof event.data.callLine === 'number' ? event.data.callLine : event.source?.line;
      callFrames.push({
        frameId,
        functionName,
        callLine,
        arguments: formatCallArguments(event.data.arguments),
        depth: callFrames.length,
      });
      lastBadge = { kind: 'call', label: `call ${functionName}()` };
      if (lastStep) {
        lastStep.callStack = snapshotCallStack(callFrames);
        lastStep.operationBadge = lastBadge;
      }
    }

    if (event.eventType === 'function_returned') {
      const frameId = event.data.frameId;
      if (typeof frameId === 'string') {
        const frameIdx = callFrames.findIndex((frame) => frame.frameId === frameId);
        if (frameIdx !== -1) callFrames.splice(frameIdx, 1);
        for (const [key, variable] of variables) {
          if (variable.scopeId === frameId) variables.delete(key);
        }
        const retVal = event.data.returnValue;
        const formattedRet = retVal !== undefined ? String(toDisplayValue(retVal)) : '';
        lastBadge = {
          kind: 'return',
          label: formattedRet ? `return ${formattedRet.slice(0, 12)}` : 'return',
        };
        if (lastStep) {
          lastStep.variables = Array.from(variables.values());
          lastStep.callStack = snapshotCallStack(callFrames);
          lastStep.operationBadge = lastBadge;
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
          : (code.split(/\r?\n/)[line - 1] ?? '');

      if (language !== 'python') {
        applyEstimatedOperation(lastOperation, kinds, simulatedValues);
        syncEstimatedContainerVariables(variables, simulatedValues);
      }
      updateStructureOperations(lastOperation, kinds, structureOperations);
      for (const variable of variables.values()) {
        if (
          variable.type === 'array' &&
          !kinds.has(variable.name) &&
          new RegExp(`\\b${variable.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(
            lastOperation,
          )
        ) {
          structureOperations.set(variable.name, lastOperation.trim());
        }
      }

      lastBadge = inferOperationBadge(lastOperation);
      lastStep = {
        step: steps.length + 1,
        line,
        variables: Array.from(variables.values()),
        callStack: snapshotCallStack(callFrames),
        ...(lastBadge ? { operationBadge: lastBadge } : {}),
        output,
        dataStructures: snapshots(),
      };
      steps.push(lastStep);
    }
  }

  return steps;
}
