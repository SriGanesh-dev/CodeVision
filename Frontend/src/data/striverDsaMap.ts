import type { AlgorithmPresetId } from '../algorithms/presets';

export type DsaDifficulty = 'Easy' | 'Medium' | 'Hard';
export type DsaItemStatus = 'not_started' | 'learning' | 'solved';

export interface StriverProblem {
  id: string;
  title: string;
  difficulty: DsaDifficulty;
  pattern: string;
  algoPreset?: AlgorithmPresetId;
  exampleId?: string;
}

export interface StriverStep {
  stepNumber: number;
  title: string;
  shortTitle: string;
  summary: string;
  problems: StriverProblem[];
}

export const STRIVER_DSA_STEPS: StriverStep[] = [
  {
    stepNumber: 1,
    title: 'Learn the Basics',
    shortTitle: 'Basics',
    summary: 'I/O, loops, basic math, recursion, and hashing fundamentals.',
    problems: [
      { id: 's1-io', title: 'User Input / Output & Loops', difficulty: 'Easy', pattern: 'Basics', exampleId: 'c-read-input' },
      { id: 's1-gcd', title: 'GCD / HCF (Euclidean Algorithm)', difficulty: 'Easy', pattern: 'Math' },
      { id: 's1-prime', title: 'Check for Prime', difficulty: 'Easy', pattern: 'Math' },
      { id: 's1-fib', title: 'Fibonacci Number (Recursion)', difficulty: 'Easy', pattern: 'Recursion', exampleId: 'python-fibonacci' },
      { id: 's1-freq', title: 'Count Frequencies of Elements', difficulty: 'Easy', pattern: 'Hashing', exampleId: 'python-hash-table' },
    ],
  },
  {
    stepNumber: 2,
    title: 'Learn Important Sorting Techniques',
    shortTitle: 'Sorting',
    summary: 'Master quadratic and divide-and-conquer sorting algorithms.',
    problems: [
      { id: 's2-selection', title: 'Selection Sort', difficulty: 'Easy', pattern: 'Sorting', algoPreset: 'selection-sort' },
      { id: 's2-bubble', title: 'Bubble Sort', difficulty: 'Easy', pattern: 'Sorting', algoPreset: 'bubble-sort' },
      { id: 's2-insertion', title: 'Insertion Sort', difficulty: 'Easy', pattern: 'Sorting', algoPreset: 'insertion-sort' },
      { id: 's2-shell', title: 'Shell Sort', difficulty: 'Medium', pattern: 'Sorting', algoPreset: 'shell-sort' },
      { id: 's2-merge', title: 'Merge Sort', difficulty: 'Medium', pattern: 'Divide & Conquer', algoPreset: 'merge-sort' },
      { id: 's2-quick', title: 'Quick Sort', difficulty: 'Medium', pattern: 'Divide & Conquer', algoPreset: 'quick-sort' },
      { id: 's2-heap', title: 'Heap Sort', difficulty: 'Medium', pattern: 'Heap', algoPreset: 'heap-sort' },
      { id: 's2-counting', title: 'Counting Sort', difficulty: 'Easy', pattern: 'Non-Comparison', algoPreset: 'counting-sort' },
    ],
  },
  {
    stepNumber: 3,
    title: 'Solve Problems on Arrays',
    shortTitle: 'Arrays',
    summary: 'Two pointers, prefix sums, Kadane’s algorithm, and matrix tricks.',
    problems: [
      { id: 's3-two-sum', title: 'Two Sum', difficulty: 'Easy', pattern: 'Hashing' },
      { id: 's3-kadane', title: "Kadane's Algorithm (Max Subarray)", difficulty: 'Medium', pattern: 'DP / Greedy' },
      { id: 's3-dutch', title: 'Sort Colors (0s, 1s, 2s)', difficulty: 'Medium', pattern: 'Two Pointers' },
      { id: 's3-stock', title: 'Best Time to Buy & Sell Stock', difficulty: 'Easy', pattern: 'Greedy' },
      { id: 's3-subarray-k', title: 'Subarray Sum Equals K', difficulty: 'Medium', pattern: 'Prefix Sum' },
      { id: 's3-merge-inv', title: 'Count Inversions', difficulty: 'Hard', pattern: 'Merge Sort', algoPreset: 'merge-sort' },
    ],
  },
  {
    stepNumber: 4,
    title: 'Binary Search [1D, 2D, Search Space]',
    shortTitle: 'Binary Search',
    summary: 'Classic search, lower/upper bounds, and binary search on answers.',
    problems: [
      { id: 's4-bs', title: 'Binary Search to Find X', difficulty: 'Easy', pattern: 'BS 1D', algoPreset: 'binary-search' },
      { id: 's4-rotated', title: 'Search in Rotated Sorted Array', difficulty: 'Medium', pattern: 'BS 1D' },
      { id: 's4-koko', title: 'Koko Eating Bananas', difficulty: 'Medium', pattern: 'BS on Answer' },
      { id: 's4-agg-cows', title: 'Aggressive Cows', difficulty: 'Hard', pattern: 'BS on Answer' },
      { id: 's4-median', title: 'Median of Two Sorted Arrays', difficulty: 'Hard', pattern: 'BS Partition' },
    ],
  },
  {
    stepNumber: 5,
    title: 'Strings [Basic & Medium]',
    shortTitle: 'Strings',
    summary: 'Palindromes, anagrams, rolling hash, and parsing.',
    problems: [
      { id: 's5-parens', title: 'Remove Outermost Parentheses', difficulty: 'Easy', pattern: 'Stack / String' },
      { id: 's5-anagram', title: 'Valid Anagram', difficulty: 'Easy', pattern: 'Hashing' },
      { id: 's5-lps', title: 'Longest Palindromic Substring', difficulty: 'Medium', pattern: 'Expand Center' },
      { id: 's5-atoi', title: 'String to Integer (atoi)', difficulty: 'Medium', pattern: 'Parsing' },
    ],
  },
  {
    stepNumber: 6,
    title: 'Learn LinkedList',
    shortTitle: 'Linked List',
    summary: 'Singly & doubly linked lists, fast/slow pointers, and reversal.',
    problems: [
      { id: 's6-ll', title: 'Traverse & Build Linked List', difficulty: 'Easy', pattern: 'Singly LL', exampleId: 'python-linked-list' },
      { id: 's6-reverse', title: 'Reverse a Linked List', difficulty: 'Easy', pattern: 'Pointer Flip' },
      { id: 's6-cycle', title: 'Detect Loop (Floyd’s Cycle)', difficulty: 'Medium', pattern: 'Fast & Slow' },
      { id: 's6-lru-k', title: 'Reverse Nodes in K-Group', difficulty: 'Hard', pattern: 'LL Groups' },
    ],
  },
  {
    stepNumber: 7,
    title: 'Recursion & Backtracking',
    shortTitle: 'Recursion',
    summary: 'Subsets, permutations, combinations, and constraint solving.',
    problems: [
      { id: 's7-subsets', title: 'Generate All Subsets (Power Set)', difficulty: 'Medium', pattern: 'Backtracking' },
      { id: 's7-comb', title: 'Combination Sum', difficulty: 'Medium', pattern: 'Backtracking' },
      { id: 's7-nqueens', title: 'N-Queens', difficulty: 'Hard', pattern: 'Backtracking' },
      { id: 's7-sudoku', title: 'Sudoku Solver', difficulty: 'Hard', pattern: 'Backtracking' },
    ],
  },
  {
    stepNumber: 8,
    title: 'Bit Manipulation',
    shortTitle: 'Bits',
    summary: 'Bit masks, XOR properties, and power-of-two tricks.',
    problems: [
      { id: 's8-pow2', title: 'Check if Number is Power of 2', difficulty: 'Easy', pattern: 'Bit Mask' },
      { id: 's8-single', title: 'Single Number (XOR)', difficulty: 'Easy', pattern: 'XOR' },
      { id: 's8-divide', title: 'Divide Two Integers', difficulty: 'Medium', pattern: 'Bit Shift' },
    ],
  },
  {
    stepNumber: 9,
    title: 'Stack and Queues',
    shortTitle: 'Stack & Queue',
    summary: 'LIFO/FIFO fundamentals, monotonic stacks, and LRU cache.',
    problems: [
      { id: 's9-stack', title: 'Implement Stack', difficulty: 'Easy', pattern: 'LIFO', exampleId: 'python-stack' },
      { id: 's9-queue', title: 'Implement Queue', difficulty: 'Easy', pattern: 'FIFO', exampleId: 'python-queue' },
      { id: 's9-nge', title: 'Next Greater Element', difficulty: 'Medium', pattern: 'Monotonic Stack' },
      { id: 's9-hist', title: 'Largest Rectangle in Histogram', difficulty: 'Hard', pattern: 'Monotonic Stack' },
      { id: 's9-lru', title: 'LRU Cache', difficulty: 'Hard', pattern: 'HashMap + DLL' },
    ],
  },
  {
    stepNumber: 10,
    title: 'Sliding Window & Two Pointer',
    shortTitle: 'Sliding Window',
    summary: 'Variable and fixed window patterns on arrays and strings.',
    problems: [
      { id: 's10-lswrc', title: 'Longest Substring Without Repeating Chars', difficulty: 'Medium', pattern: 'Sliding Window' },
      { id: 's10-max-ones', title: 'Max Consecutive Ones III', difficulty: 'Medium', pattern: 'Sliding Window' },
      { id: 's10-min-win', title: 'Minimum Window Substring', difficulty: 'Hard', pattern: 'Sliding Window' },
    ],
  },
  {
    stepNumber: 11,
    title: 'Heaps (Priority Queue)',
    shortTitle: 'Heaps',
    summary: 'Min/Max heaps, Top-K patterns, and streaming medians.',
    problems: [
      { id: 's11-min-heap', title: 'Min-Heap Push / Pop', difficulty: 'Easy', pattern: 'Heap', exampleId: 'python-heap' },
      { id: 's11-kth', title: 'Kth Largest Element in Array', difficulty: 'Medium', pattern: 'Top-K' },
      { id: 's11-merge-k', title: 'Merge K Sorted Lists', difficulty: 'Hard', pattern: 'K-Way Merge' },
      { id: 's11-median', title: 'Find Median from Data Stream', difficulty: 'Hard', pattern: 'Two Heaps' },
    ],
  },
  {
    stepNumber: 12,
    title: 'Greedy Algorithms',
    shortTitle: 'Greedy',
    summary: 'Interval scheduling, jumps, and optimal local choices.',
    problems: [
      { id: 's12-cookies', title: 'Assign Cookies', difficulty: 'Easy', pattern: 'Greedy' },
      { id: 's12-meetings', title: 'N Meetings in One Room', difficulty: 'Medium', pattern: 'Intervals' },
      { id: 's12-candy', title: 'Candy Distribution', difficulty: 'Hard', pattern: 'Two-Pass Greedy' },
    ],
  },
  {
    stepNumber: 13,
    title: 'Binary Trees',
    shortTitle: 'Binary Trees',
    summary: 'Traversals, height, diameter, views, and lowest common ancestor.',
    problems: [
      { id: 's13-trav', title: 'Inorder / Preorder / Postorder / Level Order', difficulty: 'Easy', pattern: 'Traversal', exampleId: 'python-bst' },
      { id: 's13-height', title: 'Maximum Depth & Diameter', difficulty: 'Easy', pattern: 'DFS' },
      { id: 's13-lca', title: 'Lowest Common Ancestor', difficulty: 'Medium', pattern: 'DFS' },
      { id: 's13-serialize', title: 'Serialize & Deserialize Binary Tree', difficulty: 'Hard', pattern: 'BFS' },
    ],
  },
  {
    stepNumber: 14,
    title: 'Binary Search Trees',
    shortTitle: 'BST',
    summary: 'Search, insert, delete, validate BST, and inorder successor.',
    problems: [
      { id: 's14-build', title: 'Build & Inspect a BST', difficulty: 'Easy', pattern: 'BST', exampleId: 'python-bst' },
      { id: 's14-validate', title: 'Validate Binary Search Tree', difficulty: 'Medium', pattern: 'Range DFS' },
      { id: 's14-kth', title: 'Kth Smallest Element in BST', difficulty: 'Medium', pattern: 'Inorder' },
      { id: 's14-recover', title: 'Recover BST', difficulty: 'Hard', pattern: 'Inorder' },
    ],
  },
  {
    stepNumber: 15,
    title: 'Graphs [BFS, DFS, Shortest Path, MST]',
    shortTitle: 'Graphs',
    summary: 'Traversals, topo sort, Dijkstra, Bellman-Ford, and DSU.',
    problems: [
      { id: 's15-bfs', title: 'BFS Traversal of Graph', difficulty: 'Easy', pattern: 'BFS', algoPreset: 'bfs' },
      { id: 's15-dfs', title: 'DFS Traversal of Graph', difficulty: 'Easy', pattern: 'DFS', algoPreset: 'dfs' },
      { id: 's15-topo', title: 'Topological Sort (Kahn’s Algorithm)', difficulty: 'Medium', pattern: 'DAG' },
      { id: 's15-dijkstra', title: "Dijkstra's Shortest Path", difficulty: 'Medium', pattern: 'Weighted Graph', algoPreset: 'dijkstra' },
      { id: 's15-kruskal', title: 'Minimum Spanning Tree (Kruskal / DSU)', difficulty: 'Hard', pattern: 'MST' },
    ],
  },
  {
    stepNumber: 16,
    title: 'Dynamic Programming',
    shortTitle: 'DP',
    summary: 'Memoization, tabulation, knapsack, subsequences, and grids.',
    problems: [
      { id: 's16-climb', title: 'Climbing Stairs', difficulty: 'Easy', pattern: '1D DP' },
      { id: 's16-rob', title: 'House Robber', difficulty: 'Medium', pattern: '1D DP' },
      { id: 's16-lis', title: 'Longest Increasing Subsequence', difficulty: 'Medium', pattern: 'DP + BS' },
      { id: 's16-knapsack', title: '0/1 Knapsack', difficulty: 'Medium', pattern: 'Knapsack' },
      { id: 's16-edit', title: 'Edit Distance', difficulty: 'Hard', pattern: 'String DP' },
    ],
  },
  {
    stepNumber: 17,
    title: 'Tries',
    shortTitle: 'Tries',
    summary: 'Prefix trees for fast string lookup and bitwise XOR queries.',
    problems: [
      { id: 's17-impl', title: 'Implement Trie (Prefix Tree)', difficulty: 'Medium', pattern: 'Trie', exampleId: 'python-trie' },
      { id: 's17-xor', title: 'Maximum XOR of Two Numbers', difficulty: 'Hard', pattern: 'Bitwise Trie' },
    ],
  },
];

export const ALL_STRIVER_PROBLEMS = STRIVER_DSA_STEPS.flatMap((s) => s.problems);
