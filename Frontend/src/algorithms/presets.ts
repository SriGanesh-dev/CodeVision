import type {
  CallFrame,
  DataStructureSnapshots,
  ExecutionStep,
  GraphEdgeSnapshot,
  GraphNodeSnapshot,
  StepOperationBadge,
  Variable,
} from '../types/execution';

export type AlgorithmPresetId =
  | 'bubble-sort'
  | 'selection-sort'
  | 'insertion-sort'
  | 'shell-sort'
  | 'merge-sort'
  | 'quick-sort'
  | 'heap-sort'
  | 'counting-sort'
  | 'binary-search'
  | 'bfs'
  | 'dfs'
  | 'dijkstra';

export interface AlgorithmPresetMeta {
  id: AlgorithmPresetId;
  name: string;
  category: 'Sorting' | 'Searching' | 'Graph';
  complexity: string;
  space: string;
  description: string;
  defaultInput: string;
  code: string; // Python
  codeJava: string; // Java
}

function emptyStructures(): DataStructureSnapshots {
  return {
    arrays: [],
    stacks: [],
    queues: [],
    linkedLists: [],
    binarySearchTrees: [],
    trees: [],
    heaps: [],
    graphs: [],
    hashTables: [],
    tries: [],
  };
}

function parseNumberList(raw: string, fallback: number[]): number[] {
  const nums = raw
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  return nums.length >= 2 ? nums.slice(0, 12) : fallback;
}

export const ALGORITHM_PRESETS: AlgorithmPresetMeta[] = [
  {
    id: 'bubble-sort',
    name: 'Bubble Sort',
    category: 'Sorting',
    complexity: 'O(n²)',
    space: 'O(1)',
    description: 'Compare adjacent pairs and bubble the largest element to the end.',
    defaultInput: '64, 34, 25, 12, 22, 11, 90',
    code: `def bubble_sort(arr):
    n = len(arr)
    for i in range(n):
        for j in range(0, n - i - 1):
            if arr[j] > arr[j + 1]:
                arr[j], arr[j + 1] = arr[j + 1], arr[j]
    return arr`,
    codeJava: `static void bubbleSort(int[] arr) {
    int n = arr.length;
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n - i - 1; j++) {
            if (arr[j] > arr[j + 1]) {
                int tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
            }
        }
    }
}`,
  },
  {
    id: 'selection-sort',
    name: 'Selection Sort',
    category: 'Sorting',
    complexity: 'O(n²)',
    space: 'O(1)',
    description: 'Repeatedly select the minimum element and swap it into place.',
    defaultInput: '29, 10, 14, 37, 13, 25',
    code: `def selection_sort(arr):
    n = len(arr)
    for i in range(n):
        min_idx = i
        for j in range(i + 1, n):
            if arr[j] < arr[min_idx]:
                min_idx = j
        arr[i], arr[min_idx] = arr[min_idx], arr[i]
    return arr`,
    codeJava: `static void selectionSort(int[] arr) {
    int n = arr.length;
    for (int i = 0; i < n; i++) {
        int minIdx = i;
        for (int j = i + 1; j < n; j++) {
            if (arr[j] < arr[minIdx]) {
                minIdx = j;
            }
        }
        int tmp = arr[i];
        arr[i] = arr[minIdx];
        arr[minIdx] = tmp;
    }
}`,
  },
  {
    id: 'insertion-sort',
    name: 'Insertion Sort',
    category: 'Sorting',
    complexity: 'O(n²)',
    space: 'O(1)',
    description: 'Build the sorted prefix one element at a time by shifting.',
    defaultInput: '12, 11, 13, 5, 6, 9',
    code: `def insertion_sort(arr):
    for i in range(1, len(arr)):
        key = arr[i]
        j = i - 1
        while j >= 0 and arr[j] > key:
            arr[j + 1] = arr[j]
            j -= 1
        arr[j + 1] = key
    return arr`,
    codeJava: `static void insertionSort(int[] arr) {
    for (int i = 1; i < arr.length; i++) {
        int key = arr[i];
        int j = i - 1;
        while (j >= 0 && arr[j] > key) {
            arr[j + 1] = arr[j];
            j--;
        }
        arr[j + 1] = key;
    }
}`,
  },
  {
    id: 'shell-sort',
    name: 'Shell Sort',
    category: 'Sorting',
    complexity: 'O(n log² n)',
    space: 'O(1)',
    description: 'Gap-based insertion sort that shrinks the gap by half each pass.',
    defaultInput: '23, 12, 1, 8, 34, 54, 2, 3',
    code: `def shell_sort(arr):
    gap = len(arr) // 2
    while gap > 0:
        for i in range(gap, len(arr)):
            temp = arr[i]
            j = i
            while j >= gap and arr[j - gap] > temp:
                arr[j] = arr[j - gap]
                j -= gap
            arr[j] = temp
        gap //= 2`,
    codeJava: `static void shellSort(int[] arr) {
    for (int gap = arr.length / 2; gap > 0; gap /= 2) {
        for (int i = gap; i < arr.length; i++) {
            int temp = arr[i];
            int j = i;
            while (j >= gap && arr[j - gap] > temp) {
                arr[j] = arr[j - gap];
                j -= gap;
            }
            arr[j] = temp;
        }
    }
}`,
  },
  {
    id: 'merge-sort',
    name: 'Merge Sort',
    category: 'Sorting',
    complexity: 'O(n log n)',
    space: 'O(n)',
    description: 'Divide the array in half and merge sorted halves.',
    defaultInput: '38, 27, 43, 3, 9, 82, 10',
    code: `def merge_sort(arr, l, r):
    if l >= r:
        return
    mid = (l + r) // 2
    merge_sort(arr, l, mid)
    merge_sort(arr, mid + 1, r)
    merge(arr, l, mid, r)`,
    codeJava: `static void mergeSort(int[] arr, int l, int r) {
    if (l >= r) return;
    int mid = (l + r) / 2;
    mergeSort(arr, l, mid);
    mergeSort(arr, mid + 1, r);
    merge(arr, l, mid, r);
}`,
  },
  {
    id: 'quick-sort',
    name: 'Quick Sort',
    category: 'Sorting',
    complexity: 'O(n log n)',
    space: 'O(log n)',
    description: 'Partition around a pivot and recursively sort subarrays.',
    defaultInput: '38, 27, 43, 3, 9, 82, 10',
    code: `def quick_sort(arr, lo, hi):
    if lo >= hi:
        return
    p = partition(arr, lo, hi)
    quick_sort(arr, lo, p - 1)
    quick_sort(arr, p + 1, hi)`,
    codeJava: `static void quickSort(int[] arr, int lo, int hi) {
    if (lo >= hi) return;
    int p = partition(arr, lo, hi);
    quickSort(arr, lo, p - 1);
    quickSort(arr, p + 1, hi);
}`,
  },
  {
    id: 'heap-sort',
    name: 'Heap Sort',
    category: 'Sorting',
    complexity: 'O(n log n)',
    space: 'O(1)',
    description: 'Build a max-heap and repeatedly extract the maximum element.',
    defaultInput: '12, 11, 13, 5, 6, 7',
    code: `def heap_sort(arr):
    n = len(arr)
    for i in range(n // 2 - 1, -1, -1):
        heapify(arr, n, i)
    for end in range(n - 1, 0, -1):
        arr[0], arr[end] = arr[end], arr[0]
        heapify(arr, end, 0)`,
    codeJava: `static void heapSort(int[] arr) {
    int n = arr.length;
    for (int i = n / 2 - 1; i >= 0; i--) {
        heapify(arr, n, i);
    }
    for (int end = n - 1; end > 0; end--) {
        int tmp = arr[0];
        arr[0] = arr[end];
        arr[end] = tmp;
        heapify(arr, end, 0);
    }
}`,
  },
  {
    id: 'counting-sort',
    name: 'Counting Sort',
    category: 'Sorting',
    complexity: 'O(n + k)',
    space: 'O(k)',
    description: 'Count frequencies of non-negative integers and rebuild sorted output.',
    defaultInput: '4, 2, 2, 8, 3, 3, 1',
    code: `def counting_sort(arr):
    max_val = max(arr)
    count = [0] * (max_val + 1)
    for x in arr:
        count[x] += 1
    out = []
    for val, freq in enumerate(count):
        out.extend([val] * freq)
    return out`,
    codeJava: `static int[] countingSort(int[] arr) {
    int max = Arrays.stream(arr).max().orElse(0);
    int[] count = new int[max + 1];
    for (int x : arr) count[x]++;
    int idx = 0;
    for (int val = 0; val < count.length; val++) {
        while (count[val]-- > 0) arr[idx++] = val;
    }
    return arr;
}`,
  },
  {
    id: 'binary-search',
    name: 'Binary Search',
    category: 'Searching',
    complexity: 'O(log n)',
    space: 'O(1)',
    description: 'Halve the sorted search range until the target is found.',
    defaultInput: '3, 9, 14, 21, 29, 38, 45, 52 | 29',
    code: `def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1`,
    codeJava: `static int binarySearch(int[] arr, int target) {
    int lo = 0, hi = arr.length - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (arr[mid] == target) return mid;
        else if (arr[mid] < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1;
}`,
  },
  {
    id: 'bfs',
    name: 'Breadth-First Search',
    category: 'Graph',
    complexity: 'O(V + E)',
    space: 'O(V)',
    description: 'Explore a graph level-by-level using a FIFO queue.',
    defaultInput: 'A',
    code: `def bfs(graph, start):
    queue = deque([start])
    visited = []
    while queue:
        node = queue.popleft()
        if node not in visited:
            visited.append(node)
            for nxt in graph[node]:
                queue.append(nxt)`,
    codeJava: `static List<String> bfs(Map<String, List<String>> g, String start) {
    Queue<String> q = new ArrayDeque<>();
    List<String> visited = new ArrayList<>();
    q.add(start);
    while (!q.isEmpty()) {
        String node = q.remove();
        if (!visited.contains(node)) {
            visited.add(node);
            q.addAll(g.getOrDefault(node, List.of()));
        }
    }
    return visited;
}`,
  },
  {
    id: 'dfs',
    name: 'Depth-First Search',
    category: 'Graph',
    complexity: 'O(V + E)',
    space: 'O(V)',
    description: 'Explore as deep as possible along each branch with recursion.',
    defaultInput: 'A',
    code: `def dfs(graph, node, visited):
    visited.append(node)
    for nxt in graph[node]:
        if nxt not in visited:
            dfs(graph, nxt, visited)`,
    codeJava: `static void dfs(Map<String, List<String>> g, String node, List<String> visited) {
    visited.add(node);
    for (String nxt : g.getOrDefault(node, List.of())) {
        if (!visited.contains(nxt)) {
            dfs(g, nxt, visited);
        }
    }
}`,
  },
  {
    id: 'dijkstra',
    name: "Dijkstra's Shortest Path",
    category: 'Graph',
    complexity: 'O((V + E) log V)',
    space: 'O(V)',
    description: 'Compute shortest weighted paths from source A using a min-heap.',
    defaultInput: 'A',
    code: `def dijkstra(graph, start):
    dist = {v: float('inf') for v in graph}
    dist[start] = 0
    pq = [(0, start)]
    while pq:
        d, u = heapq.heappop(pq)
        for v, w in graph[u]:
            if d + w < dist[v]:
                dist[v] = d + w
                heapq.heappush(pq, (dist[v], v))`,
    codeJava: `static Map<String, Integer> dijkstra(Map<String, List<int[]>> g, String start) {
    Map<String, Integer> dist = new HashMap<>();
    PriorityQueue<int[]> pq = new PriorityQueue<>(Comparator.comparingInt(a -> a[0]));
    dist.put(start, 0);
    pq.add(new int[]{0, start.charAt(0)});
    while (!pq.isEmpty()) {
        int[] cur = pq.poll();
        // relax outgoing edges...
    }
    return dist;
}`,
  },
];

const DEMO_GRAPH_NODES: GraphNodeSnapshot[] = [
  { id: 'A', label: 'A' },
  { id: 'B', label: 'B' },
  { id: 'C', label: 'C' },
  { id: 'D', label: 'D' },
  { id: 'E', label: 'E' },
  { id: 'F', label: 'F' },
];

const DEMO_GRAPH_EDGES: GraphEdgeSnapshot[] = [
  { from: 'A', to: 'B', weight: 4 },
  { from: 'A', to: 'C', weight: 2 },
  { from: 'B', to: 'D', weight: 5 },
  { from: 'C', to: 'B', weight: 1 },
  { from: 'C', to: 'E', weight: 8 },
  { from: 'D', to: 'F', weight: 3 },
  { from: 'E', to: 'D', weight: 2 },
  { from: 'E', to: 'F', weight: 6 },
];

const DEMO_ADJ: Record<string, Array<{ to: string; w: number }>> = {
  A: [{ to: 'B', w: 4 }, { to: 'C', w: 2 }],
  B: [{ to: 'D', w: 5 }],
  C: [{ to: 'B', w: 1 }, { to: 'E', w: 8 }],
  D: [{ to: 'F', w: 3 }],
  E: [{ to: 'D', w: 2 }, { to: 'F', w: 6 }],
  F: [],
};

function makeStep(
  steps: ExecutionStep[],
  line: number,
  variables: Variable[],
  dataStructures: DataStructureSnapshots,
  badge?: StepOperationBadge,
  callStack?: CallFrame[],
  output?: string,
) {
  steps.push({
    step: steps.length + 1,
    line,
    variables,
    ...(badge ? { operationBadge: badge } : {}),
    ...(callStack ? { callStack } : {}),
    output: output ?? '',
    dataStructures,
  });
}

export function generateAlgorithmSteps(presetId: AlgorithmPresetId, input: string): ExecutionStep[] {
  const steps: ExecutionStep[] = [];

  if (presetId === 'bubble-sort') {
    const arr = parseNumberList(input, [64, 34, 25, 12, 22, 11, 90]);
    const n = arr.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i - 1; j++) {
        const cmpDs = emptyStructures();
        cmpDs.arrays.push({
          name: 'arr',
          values: [...arr],
          activeIndex: j,
          secondaryIndex: j + 1,
          operation: `Compare arr[${j}]=${arr[j]} and arr[${j + 1}]=${arr[j + 1]}`,
          badge: { kind: 'compare', label: `${arr[j]} vs ${arr[j + 1]}` },
          estimated: false,
          detected: true,
        });
        makeStep(steps, 5, [{ name: 'i', value: i, type: 'int' }, { name: 'j', value: j, type: 'int' }], cmpDs, { kind: 'compare', label: `compare ${arr[j]} vs ${arr[j + 1]}` });
        if (arr[j] > arr[j + 1]) {
          [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
          const swpDs = emptyStructures();
          swpDs.arrays.push({
            name: 'arr',
            values: [...arr],
            activeIndex: j,
            secondaryIndex: j + 1,
            operation: `Swapped [${j}] ↔ [${j + 1}]`,
            badge: { kind: 'swap', label: `swap(${j}, ${j + 1})` },
            estimated: false,
            detected: true,
          });
          makeStep(steps, 6, [{ name: 'i', value: i, type: 'int' }, { name: 'j', value: j, type: 'int' }], swpDs, { kind: 'swap', label: `swap(${j}, ${j + 1})` }, undefined, `[${arr.join(', ')}]`);
        }
      }
    }
    return steps;
  }

  if (presetId === 'selection-sort') {
    const arr = parseNumberList(input, [29, 10, 14, 37, 13, 25]);
    for (let i = 0; i < arr.length; i++) {
      let minIdx = i;
      for (let j = i + 1; j < arr.length; j++) {
        if (arr[j] < arr[minIdx]) minIdx = j;
        const ds = emptyStructures();
        ds.arrays.push({
          name: 'arr',
          values: [...arr],
          activeIndex: minIdx,
          secondaryIndex: j,
          operation: `Pass i=${i}: min=${arr[minIdx]} @ [${minIdx}], checking [${j}]=${arr[j]}`,
          badge: { kind: 'compare', label: `min=${arr[minIdx]}` },
          estimated: false,
          detected: true,
        });
        makeStep(steps, 6, [{ name: 'i', value: i, type: 'int' }, { name: 'j', value: j, type: 'int' }, { name: 'min_idx', value: minIdx, type: 'int' }], ds, { kind: 'compare', label: `min @ ${minIdx}` });
      }
      if (minIdx !== i) {
        [arr[i], arr[minIdx]] = [arr[minIdx], arr[i]];
        const ds = emptyStructures();
        ds.arrays.push({
          name: 'arr',
          values: [...arr],
          activeIndex: i,
          secondaryIndex: minIdx,
          operation: `Swap min into index ${i}`,
          badge: { kind: 'swap', label: `swap(${i}, ${minIdx})` },
          estimated: false,
          detected: true,
        });
        makeStep(steps, 8, [{ name: 'i', value: i, type: 'int' }, { name: 'min_idx', value: minIdx, type: 'int' }], ds, { kind: 'swap', label: `swap(${i}, ${minIdx})` }, undefined, `[${arr.join(', ')}]`);
      }
    }
    return steps;
  }

  if (presetId === 'insertion-sort') {
    const arr = parseNumberList(input, [12, 11, 13, 5, 6, 9]);
    for (let i = 1; i < arr.length; i++) {
      const key = arr[i];
      let j = i - 1;
      while (j >= 0 && arr[j] > key) {
        arr[j + 1] = arr[j];
        const ds = emptyStructures();
        ds.arrays.push({
          name: 'arr',
          values: [...arr],
          activeIndex: j,
          secondaryIndex: j + 1,
          operation: `Shift ${arr[j]} right for key=${key}`,
          badge: { kind: 'update', label: `shift ${arr[j]}` },
          estimated: false,
          detected: true,
        });
        makeStep(steps, 6, [{ name: 'i', value: i, type: 'int' }, { name: 'j', value: j, type: 'int' }, { name: 'key', value: key, type: 'int' }], ds, { kind: 'update', label: `shift [${j}]` });
        j--;
      }
      arr[j + 1] = key;
      const ds = emptyStructures();
      ds.arrays.push({
        name: 'arr',
        values: [...arr],
        activeIndex: j + 1,
        operation: `Inserted key=${key} at index ${j + 1}`,
        badge: { kind: 'insert', label: `insert ${key}` },
        estimated: false,
        detected: true,
      });
      makeStep(steps, 8, [{ name: 'key', value: key, type: 'int' }, { name: 'pos', value: j + 1, type: 'int' }], ds, { kind: 'insert', label: `insert @ ${j + 1}` }, undefined, `[${arr.join(', ')}]`);
    }
    return steps;
  }

  if (presetId === 'shell-sort') {
    const arr = parseNumberList(input, [23, 12, 1, 8, 34, 54, 2, 3]);
    let gap = Math.floor(arr.length / 2);
    while (gap > 0) {
      for (let i = gap; i < arr.length; i++) {
        const temp = arr[i];
        let j = i;
        while (j >= gap && arr[j - gap] > temp) {
          arr[j] = arr[j - gap];
          const ds = emptyStructures();
          ds.arrays.push({
            name: 'arr',
            values: [...arr],
            activeIndex: j,
            secondaryIndex: j - gap,
            operation: `gap=${gap}: shift [${j - gap}] → [${j}]`,
            badge: { kind: 'swap', label: `gap=${gap}` },
            estimated: false,
            detected: true,
          });
          makeStep(steps, 8, [{ name: 'gap', value: gap, type: 'int' }, { name: 'temp', value: temp, type: 'int' }, { name: 'j', value: j, type: 'int' }], ds, { kind: 'swap', label: `gap=${gap}` });
          j -= gap;
        }
        arr[j] = temp;
      }
      const ds = emptyStructures();
      ds.arrays.push({
        name: 'arr',
        values: [...arr],
        operation: `Completed pass with gap=${gap}`,
        badge: { kind: 'update', label: `gap ${gap} done` },
        estimated: false,
        detected: true,
      });
      makeStep(steps, 11, [{ name: 'gap', value: gap, type: 'int' }], ds, { kind: 'update', label: `gap=${gap} done` }, undefined, `[${arr.join(', ')}]`);
      gap = Math.floor(gap / 2);
    }
    return steps;
  }

  if (presetId === 'counting-sort') {
    const arr = parseNumberList(input, [4, 2, 2, 8, 3, 3, 1]).map((n) => Math.max(0, Math.min(20, Math.round(n))));
    const maxVal = Math.max(...arr, 0);
    const count = new Array<number>(maxVal + 1).fill(0);
    arr.forEach((x, idx) => {
      count[x] += 1;
      const ds = emptyStructures();
      ds.arrays.push({
        name: 'arr',
        values: [...arr],
        activeIndex: idx,
        operation: `Count value ${x}`,
        estimated: false,
        detected: true,
      });
      ds.arrays.push({
        name: 'count',
        values: [...count],
        activeIndex: x,
        operation: `count[${x}] = ${count[x]}`,
        badge: { kind: 'update', label: `count[${x}]++` },
        estimated: false,
        detected: true,
      });
      makeStep(steps, 5, [{ name: 'x', value: x, type: 'int' }, { name: 'count[x]', value: count[x], type: 'int' }], ds, { kind: 'update', label: `count[${x}]++` });
    });
    const out: number[] = [];
    for (let val = 0; val < count.length; val++) {
      for (let k = 0; k < count[val]; k++) out.push(val);
    }
    const ds = emptyStructures();
    ds.arrays.push({
      name: 'sorted',
      values: out,
      operation: 'Rebuilt sorted array from frequencies',
      badge: { kind: 'found', label: 'sorted' },
      estimated: false,
      detected: true,
    });
    makeStep(steps, 9, [{ name: 'result', value: `[${out.join(', ')}]`, type: 'list' }], ds, { kind: 'found', label: 'sorted' }, undefined, `[${out.join(', ')}]`);
    return steps;
  }

  if (presetId === 'binary-search') {
    const [arrPart, targetPart] = input.split('|');
    const arr = parseNumberList(arrPart ?? '', [3, 9, 14, 21, 29, 38, 45, 52]).sort((a, b) => a - b);
    const target = Number.isFinite(Number(targetPart?.trim())) ? Number(targetPart?.trim()) : arr[Math.floor(arr.length / 2)];
    let lo = 0;
    let hi = arr.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const found = arr[mid] === target;
      const ds = emptyStructures();
      ds.arrays.push({
        name: 'arr',
        values: [...arr],
        activeIndex: mid,
        secondaryIndex: lo !== mid ? lo : hi !== mid ? hi : undefined,
        operation: found ? `Found ${target} at index ${mid}` : `Check mid=${mid} (${arr[mid]}) in [${lo}..${hi}]`,
        badge: found ? { kind: 'found', label: `found @ ${mid}` } : { kind: 'compare', label: `${arr[mid]} vs ${target}` },
        estimated: false,
        detected: true,
      });
      makeStep(steps, found ? 6 : arr[mid] < target ? 8 : 10, [{ name: 'lo', value: lo, type: 'int' }, { name: 'mid', value: mid, type: 'int' }, { name: 'hi', value: hi, type: 'int' }, { name: 'target', value: target, type: 'int' }], ds, found ? { kind: 'found', label: `found @ ${mid}` } : { kind: 'compare', label: `mid=${mid}` }, undefined, found ? `Found ${target} at index ${mid}` : '');
      if (found) break;
      if (arr[mid] < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return steps;
  }

  if (presetId === 'heap-sort') {
    const arr = parseNumberList(input, [12, 11, 13, 5, 6, 7]);
    const n = arr.length;
    const heapify = (size: number, i: number, stack: CallFrame[]) => {
      let largest = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < size && arr[l] > arr[largest]) largest = l;
      if (r < size && arr[r] > arr[largest]) largest = r;
      if (largest !== i) {
        [arr[i], arr[largest]] = [arr[largest], arr[i]];
        const ds = emptyStructures();
        ds.heaps.push({ name: 'max_heap', values: arr.slice(0, size), activeIndex: largest, operation: `Heapify swap [${i}] ↔ [${largest}]`, estimated: false, detected: true });
        ds.arrays.push({ name: 'arr', values: [...arr], activeIndex: i, secondaryIndex: largest, operation: `Swapped [${i}] ↔ [${largest}]`, badge: { kind: 'swap', label: `swap(${i}, ${largest})` }, estimated: false, detected: true });
        makeStep(steps, 4, [{ name: 'heap_size', value: size, type: 'int' }, { name: 'i', value: i, type: 'int' }], ds, { kind: 'swap', label: `heapify(${i})` }, stack);
        heapify(size, largest, [...stack, { frameId: `h-${steps.length}`, functionName: 'heapify', callLine: 4, arguments: { n: String(size), i: String(largest) }, depth: stack.length }]);
      }
    };
    for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
      heapify(n, i, [{ frameId: `b-${i}`, functionName: 'heapify', callLine: 4, arguments: { n: String(n), i: String(i) }, depth: 0 }]);
    }
    for (let end = n - 1; end > 0; end--) {
      [arr[0], arr[end]] = [arr[end], arr[0]];
      const ds = emptyStructures();
      ds.heaps.push({ name: 'max_heap', values: arr.slice(0, end), activeIndex: 0, operation: `Extracted max ${arr[end]}`, estimated: false, detected: true });
      ds.arrays.push({ name: 'arr', values: [...arr], activeIndex: end, operation: `Locked max ${arr[end]} at [${end}]`, badge: { kind: 'pop', label: `extract ${arr[end]}` }, estimated: false, detected: true });
      makeStep(steps, 6, [{ name: 'end', value: end, type: 'int' }, { name: 'max', value: arr[end], type: 'int' }], ds, { kind: 'pop', label: `extract ${arr[end]}` }, undefined, `[${arr.join(', ')}]`);
      heapify(end, 0, [{ frameId: `e-${end}`, functionName: 'heapify', callLine: 7, arguments: { n: String(end), i: '0' }, depth: 0 }]);
    }
    return steps;
  }

  if (presetId === 'quick-sort' || presetId === 'merge-sort') {
    const arr = parseNumberList(input, [38, 27, 43, 3, 9, 82, 10]);
    const frames: CallFrame[] = [];
    if (presetId === 'quick-sort') {
      const qs = (lo: number, hi: number) => {
        if (lo >= hi) return;
        frames.push({ frameId: `qs-${lo}-${hi}-${steps.length}`, functionName: 'quick_sort', callLine: 4, arguments: { lo: String(lo), hi: String(hi) }, depth: frames.length });
        const pivot = arr[hi];
        let i = lo;
        for (let j = lo; j < hi; j++) {
          if (arr[j] < pivot) {
            [arr[i], arr[j]] = [arr[j], arr[i]];
            const ds = emptyStructures();
            ds.arrays.push({ name: 'arr', values: [...arr], activeIndex: i, secondaryIndex: j, operation: `Partition [${lo}..${hi}] pivot=${pivot}`, badge: { kind: 'swap', label: `swap(${i}, ${j})` }, estimated: false, detected: true });
            makeStep(steps, 4, [{ name: 'lo', value: lo, type: 'int' }, { name: 'hi', value: hi, type: 'int' }, { name: 'pivot', value: pivot, type: 'int' }], ds, { kind: 'swap', label: `swap(${i}, ${j})` }, [...frames]);
            i++;
          }
        }
        [arr[i], arr[hi]] = [arr[hi], arr[i]];
        const ds = emptyStructures();
        ds.arrays.push({ name: 'arr', values: [...arr], activeIndex: i, operation: `Pivot ${pivot} placed at [${i}]`, badge: { kind: 'found', label: `pivot @ ${i}` }, estimated: false, detected: true });
        makeStep(steps, 5, [{ name: 'pivotIdx', value: i, type: 'int' }], ds, { kind: 'call', label: `pivot @ ${i}` }, [...frames], `[${arr.join(', ')}]`);
        qs(lo, i - 1);
        qs(i + 1, hi);
        frames.pop();
      };
      qs(0, arr.length - 1);
      return steps;
    }
    const ms = (l: number, r: number) => {
      if (l >= r) return;
      frames.push({ frameId: `ms-${l}-${r}`, functionName: 'merge_sort', callLine: 5, arguments: { l: String(l), r: String(r) }, depth: frames.length });
      const mid = Math.floor((l + r) / 2);
      ms(l, mid);
      ms(mid + 1, r);
      const merged = [...arr.slice(l, mid + 1), ...arr.slice(mid + 1, r + 1)].sort((a, b) => a - b);
      for (let k = 0; k < merged.length; k++) arr[l + k] = merged[k];
      const ds = emptyStructures();
      ds.arrays.push({ name: 'arr', values: [...arr], activeIndex: l, secondaryIndex: r, operation: `Merged [${l}..${mid}] + [${mid + 1}..${r}]`, badge: { kind: 'update', label: `merge(${l}..${r})` }, estimated: false, detected: true });
      makeStep(steps, 7, [{ name: 'l', value: l, type: 'int' }, { name: 'mid', value: mid, type: 'int' }, { name: 'r', value: r, type: 'int' }], ds, { kind: 'update', label: `merge(${l}..${r})` }, [...frames], `[${arr.join(', ')}]`);
      frames.pop();
    };
    ms(0, arr.length - 1);
    return steps;
  }

  if (presetId === 'bfs') {
    const start = DEMO_ADJ[input.trim().toUpperCase()] ? input.trim().toUpperCase() : 'A';
    const queue = [start];
    const visited: string[] = [];
    while (queue.length > 0) {
      const node = queue.shift()!;
      if (visited.includes(node)) continue;
      visited.push(node);
      for (const edge of DEMO_ADJ[node] ?? []) {
        if (!visited.includes(edge.to) && !queue.includes(edge.to)) queue.push(edge.to);
      }
      const ds = emptyStructures();
      ds.graphs.push({ name: 'graph', values: DEMO_GRAPH_NODES.map((n) => n.label), activeValue: node, operation: `Visited ${node}`, badge: { kind: 'visit', label: `visit(${node})` }, estimated: false, detected: true, visualization: { kind: 'graph', nodes: DEMO_GRAPH_NODES, edges: DEMO_GRAPH_EDGES, directed: true } });
      ds.queues.push({ name: 'queue', values: [...queue], activeIndex: queue.length > 0 ? 0 : undefined, operation: `Frontier queue`, estimated: false, detected: true });
      makeStep(steps, 7, [{ name: 'node', value: node, type: 'str' }], ds, { kind: 'visit', label: `visit(${node})` }, undefined, visited.join(' → '));
    }
    return steps;
  }

  if (presetId === 'dfs') {
    const start = DEMO_ADJ[input.trim().toUpperCase()] ? input.trim().toUpperCase() : 'A';
    const visited: string[] = [];
    const frames: CallFrame[] = [];
    const dfs = (node: string) => {
      frames.push({ frameId: `dfs-${node}`, functionName: 'dfs', callLine: 1, arguments: { node }, depth: frames.length });
      visited.push(node);
      const ds = emptyStructures();
      ds.graphs.push({ name: 'graph', values: DEMO_GRAPH_NODES.map((n) => n.label), activeValue: node, operation: `DFS visiting ${node}`, badge: { kind: 'visit', label: `visit(${node})` }, estimated: false, detected: true, visualization: { kind: 'graph', nodes: DEMO_GRAPH_NODES, edges: DEMO_GRAPH_EDGES, directed: true } });
      ds.stacks.push({ name: 'visited', values: [...visited], activeIndex: visited.length - 1, operation: `Visited stack`, estimated: false, detected: true });
      makeStep(steps, 2, [{ name: 'node', value: node, type: 'str' }], ds, { kind: 'call', label: `dfs(${node})` }, [...frames], visited.join(' → '));
      for (const edge of DEMO_ADJ[node] ?? []) {
        if (!visited.includes(edge.to)) dfs(edge.to);
      }
      frames.pop();
    };
    dfs(start);
    return steps;
  }

  // Dijkstra
  const start = DEMO_ADJ[input.trim().toUpperCase()] ? input.trim().toUpperCase() : 'A';
  const dist: Record<string, number> = {};
  for (const n of DEMO_GRAPH_NODES) dist[n.id] = Number.POSITIVE_INFINITY;
  dist[start] = 0;
  const pq: Array<{ d: number; u: string }> = [{ d: 0, u: start }];
  while (pq.length > 0) {
    pq.sort((a, b) => a.d - b.d);
    const { d, u } = pq.shift()!;
    if (d > dist[u]) continue;
    for (const edge of DEMO_ADJ[u] ?? []) {
      if (d + edge.w < dist[edge.to]) {
        dist[edge.to] = d + edge.w;
        pq.push({ d: dist[edge.to], u: edge.to });
      }
    }
    const ds = emptyStructures();
    ds.graphs.push({ name: 'graph', values: DEMO_GRAPH_NODES.map((n) => n.label), activeValue: u, operation: `Relax edges from ${u} (dist=${d})`, badge: { kind: 'visit', label: `dist[${u}]=${d}` }, estimated: false, detected: true, visualization: { kind: 'graph', nodes: DEMO_GRAPH_NODES, edges: DEMO_GRAPH_EDGES, directed: true } });
    ds.hashTables.push({ name: 'dist', values: Object.keys(dist), operation: `Distances from ${start}`, activeKey: u, estimated: false, detected: true, visualization: { kind: 'hash-table', entries: Object.entries(dist).map(([key, val]) => ({ key, value: Number.isFinite(val) ? val : '∞' })) } });
    ds.heaps.push({ name: 'pq', values: pq.map((p) => `${p.u}:${p.d}`), activeIndex: 0, operation: 'Min-priority frontier', estimated: false, detected: true });
    makeStep(steps, 6, [{ name: 'u', value: u, type: 'str' }, { name: 'd', value: d, type: 'int' }], ds, { kind: 'update', label: `relax(${u})` }, undefined, Object.entries(dist).map(([k, v]) => `${k}=${Number.isFinite(v) ? v : '∞'}`).join('  '));
  }
  return steps;
}
