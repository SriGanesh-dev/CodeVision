export type SupportedLanguage = 'Python' | 'Java' | 'C';

export function isSupportedLanguage(value: string): value is SupportedLanguage {
  return value === 'Python' || value === 'Java' || value === 'C';
}

export const STARTER_CODE: Record<SupportedLanguage, string> = {
  Python: 'numbers = [10, 20, 30]\ntotal = 0\n\nfor n in numbers:\n    total += n\n\nprint(total)',
  Java: `public class Main {
    public static void main(String[] args) {
        int total = 0;
        for (int i = 1; i <= 3; i++) {
            total += i;
        }
        System.out.println(total);
    }
}`,
  C: `#include <stdio.h>

int main(void) {
    int total = 0;
    for (int i = 0; i < 3; i++) {
        total += i;
    }
    printf("%d\\n", total);
    return 0;
}`,
};

export interface CodeExample {
  id: string;
  title: string;
  category: 'Array' | 'Stack' | 'Queue' | 'Linked List' | 'Tree / BST' | 'Heap' | 'Graph' | 'Hash Table' | 'Trie' | 'Recursion';
  language: SupportedLanguage;
  description: string;
  code: string;
  input: string;
  expectedOutput: string;
}

export const CODE_EXAMPLES: CodeExample[] = [
  {
    id: 'python-sum-list',
    title: 'Sum a list',
    category: 'Array',
    language: 'Python',
    description: 'Watch a loop accumulate a total.',
    code: STARTER_CODE.Python,
    input: '',
    expectedOutput: '60',
  },
  {
    id: 'python-stack',
    title: 'Use a stack',
    category: 'Stack',
    language: 'Python',
    description: 'Push values onto a list, then pop the top.',
    code: 'stack = []\nstack.append(10)\nstack.append(20)\nstack.append(30)\ntop = stack.pop()\nprint(top)',
    input: '',
    expectedOutput: '30',
  },
  {
    id: 'python-queue',
    title: 'Use a queue',
    category: 'Queue',
    language: 'Python',
    description: 'Enqueue with append and dequeue with popleft.',
    code: `from collections import deque

queue = deque()
queue.append("A")
queue.append("B")
queue.append("C")
first = queue.popleft()
print(first)`,
    input: '',
    expectedOutput: 'A',
  },
  {
    id: 'python-linked-list',
    title: 'Linked list chain',
    category: 'Linked List',
    language: 'Python',
    description: 'Build and traverse a singly linked list.',
    code: `class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

head = Node(10, Node(20, Node(30, Node(40))))
curr = head
while curr:
    print(curr.value)
    curr = curr.next`,
    input: '',
    expectedOutput: '10\n20\n30\n40',
  },
  {
    id: 'python-bst',
    title: 'Binary search tree',
    category: 'Tree / BST',
    language: 'Python',
    description: 'Build a BST and inspect its shape.',
    code: `class TreeNode:
    def __init__(self, value, left=None, right=None):
        self.value = value
        self.left = left
        self.right = right

bst = TreeNode(
    50,
    TreeNode(30, TreeNode(20), TreeNode(40)),
    TreeNode(70, TreeNode(60), TreeNode(80)),
)
print(bst.value)`,
    input: '',
    expectedOutput: '50',
  },
  {
    id: 'python-heap',
    title: 'Min-Heap (heapq)',
    category: 'Heap',
    language: 'Python',
    description: 'Push values into a heap and pop the smallest.',
    code: `import heapq

heap = []
for val in [30, 10, 50, 5, 20]:
    heapq.heappush(heap, val)
smallest = heapq.heappop(heap)
print(smallest)`,
    input: '',
    expectedOutput: '5',
  },
  {
    id: 'python-graph-bfs',
    title: 'Graph BFS traversal',
    category: 'Graph',
    language: 'Python',
    description: 'Traverse an adjacency-list graph level by level.',
    code: `from collections import deque

graph = {
    "A": ["B", "C"],
    "B": ["D", "E"],
    "C": ["F"],
    "D": [],
    "E": ["F"],
    "F": [],
}

queue = deque(["A"])
visited = []
while queue:
    node = queue.popleft()
    if node in visited:
        continue
    visited.append(node)
    for nxt in graph[node]:
        queue.append(nxt)
print(" ".join(visited))`,
    input: '',
    expectedOutput: 'A B C D E F',
  },
  {
    id: 'python-hash-table',
    title: 'Word frequency map',
    category: 'Hash Table',
    language: 'Python',
    description: 'Count occurrences in a Python dictionary.',
    code: `words = ["cat", "dog", "cat", "bird", "dog", "cat"]
counts = {}
for word in words:
    counts[word] = counts.get(word, 0) + 1
print(counts["cat"])`,
    input: '',
    expectedOutput: '3',
  },
  {
    id: 'python-trie',
    title: 'Prefix trie',
    category: 'Trie',
    language: 'Python',
    description: 'Insert words into a nested prefix trie.',
    code: `trie = {}
for word in ["cat", "car", "dog"]:
    node = trie
    for ch in word:
        if ch not in node:
            node[ch] = {}
        node = node[ch]
    node["end"] = True
print("done")`,
    input: '',
    expectedOutput: 'done',
  },
  {
    id: 'python-fibonacci',
    title: 'Recursive Fibonacci',
    category: 'Recursion',
    language: 'Python',
    description: 'Inspect the live call stack during recursion.',
    code: `def fib(n):
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

result = fib(4)
print(result)`,
    input: '',
    expectedOutput: '3',
  },
  {
    id: 'java-sum-loop',
    title: 'Sum a loop',
    category: 'Array',
    language: 'Java',
    description: 'Trace a loop updating a variable.',
    code: STARTER_CODE.Java,
    input: '',
    expectedOutput: '6',
  },
  {
    id: 'java-queue',
    title: 'Use a queue',
    category: 'Queue',
    language: 'Java',
    description: 'Add two values to a queue and remove the first.',
    code: `import java.util.ArrayDeque;
import java.util.Queue;

public class Main {
    public static void main(String[] args) {
        Queue<Integer> queue = new ArrayDeque<>();
        queue.add(10);
        queue.add(20);
        System.out.println(queue.remove());
    }
}`,
    input: '',
    expectedOutput: '10',
  },
  {
    id: 'java-priority-queue',
    title: 'Min-Heap (PriorityQueue)',
    category: 'Heap',
    language: 'Java',
    description: 'Insert values into a PriorityQueue and poll min.',
    code: `import java.util.PriorityQueue;

public class Main {
    public static void main(String[] args) {
        PriorityQueue<Integer> heap = new PriorityQueue<>();
        heap.add(30);
        heap.add(10);
        heap.add(20);
        System.out.println(heap.poll());
    }
}`,
    input: '',
    expectedOutput: '10',
  },
  {
    id: 'c-sum-loop',
    title: 'Sum a loop',
    category: 'Array',
    language: 'C',
    description: 'Trace a loop updating a variable.',
    code: STARTER_CODE.C,
    input: '',
    expectedOutput: '3',
  },
  {
    id: 'c-read-input',
    title: 'Read two numbers',
    category: 'Array',
    language: 'C',
    description: 'Read values from stdin and print their sum.',
    code: `#include <stdio.h>

int main(void) {
    int first = 0;
    int second = 0;
    if (scanf("%d %d", &first, &second) != 2) {
        return 1;
    }
    printf("%d\\n", first + second);
    return 0;
}`,
    input: '6 7\n',
    expectedOutput: '13',
  },
];
