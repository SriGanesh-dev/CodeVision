export interface ComplexityEstimate {
  time: string;
  space: string;
  timeReason: string;
  spaceReason: string;
}

function stripCommentsAndStrings(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/#.*$/gm, '')
    .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '');
}

/**
 * Lightweight static heuristic estimator for Time & Space Complexity
 * across Python, Java, and C snippets.
 */
export function estimateComplexity(code: string, language: string): ComplexityEstimate {
  const cleaned = stripCommentsAndStrings(code);
  if (!cleaned.trim()) {
    return {
      time: 'O(1)',
      space: 'O(1)',
      timeReason: 'No executable statements',
      spaceReason: 'Constant memory',
    };
  }

  const lines = cleaned.split(/\r?\n/);
  const lang = language.toLowerCase();

  // Detect function names and recursion (including double recursion like fib(n-1)+fib(n-2))
  let hasRecursion = false;
  let maxSelfCalls = 0;
  const fnNames = new Set<string>();
  const fnPattern =
    lang === 'python'
      ? /^\s*def\s+([A-Za-z_]\w*)\s*\(/
      : /\b([A-Za-z_]\w*)\s*\([^;]*\)\s*\{/;

  for (const line of lines) {
    const match = line.match(fnPattern);
    const name = match?.[1];
    if (name && !['if', 'for', 'while', 'switch', 'catch'].includes(name)) {
      fnNames.add(name);
    }
  }

  for (const fn of fnNames) {
    const callMatches = cleaned.match(new RegExp(`\\b${fn}\\s*\\(`, 'g')) ?? [];
    // First match is the definition itself; remaining are calls
    const callCount = Math.max(0, callMatches.length - 1);
    if (callCount > 0) {
      hasRecursion = true;
      maxSelfCalls = Math.max(maxSelfCalls, callCount);
    }
  }

  // Estimate maximum loop nesting depth
  let maxLoopDepth = 0;
  let currentDepth = 0;
  const indentStack: number[] = [];

  if (lang === 'python') {
    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;
      const indent = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
      while (indentStack.length > 0 && indent <= indentStack[indentStack.length - 1]!) {
        indentStack.pop();
      }
      if (/^\s*(for|while)\b/.test(rawLine)) {
        indentStack.push(indent);
        maxLoopDepth = Math.max(maxLoopDepth, indentStack.length);
      }
    }
  } else {
    const braceLoopStack: boolean[] = [];
    for (const rawLine of lines) {
      const isLoop = /\b(for|while)\s*\(/.test(rawLine);
      const opens = (rawLine.match(/\{/g) ?? []).length;
      const closes = (rawLine.match(/\}/g) ?? []).length;
      if (isLoop && opens === 0) {
        maxLoopDepth = Math.max(maxLoopDepth, currentDepth + 1);
      }
      for (let i = 0; i < opens; i++) {
        braceLoopStack.push(i === 0 && isLoop);
        if (i === 0 && isLoop) {
          currentDepth += 1;
          maxLoopDepth = Math.max(maxLoopDepth, currentDepth);
        }
      }
      for (let i = 0; i < closes; i++) {
        if (braceLoopStack.pop()) currentDepth = Math.max(0, currentDepth - 1);
      }
    }
  }

  // Detect logarithmic shrink patterns
  const hasLogPattern =
    /\/\/\s*2|>>\s*1|\/=\s*2|\*=\s*2|\bmid\b|\bheapq\b|\bPriorityQueue\b/.test(cleaned);
  const hasSortCall = /\.sort\s*\(|sorted\s*\(|Arrays\.sort/.test(cleaned);

  // Determine Time Complexity
  let time = 'O(1)';
  let timeReason = 'Single-pass constant work';

  if (hasRecursion && maxSelfCalls >= 2) {
    time = hasLogPattern || /\b(merge|partition|mid)\b/i.test(cleaned) ? 'O(n log n)' : 'O(2ⁿ)';
    timeReason =
      time === 'O(n log n)'
        ? 'Divide-and-conquer recursion'
        : 'Branching recursion (multiple self-calls)';
  } else if (maxLoopDepth >= 3) {
    time = 'O(n³)';
    timeReason = `${maxLoopDepth} nested loops detected`;
  } else if (maxLoopDepth === 2) {
    time = 'O(n²)';
    timeReason = '2 nested loops detected';
  } else if (hasSortCall) {
    time = 'O(n log n)';
    timeReason = 'Built-in sorting call';
  } else if (maxLoopDepth === 1 && hasLogPattern) {
    time = 'O(log n)';
    timeReason = 'Loop shrinks problem size by half';
  } else if (maxLoopDepth === 1 || hasRecursion) {
    time = 'O(n)';
    timeReason = hasRecursion ? 'Linear recursion depth' : 'Single loop traversal';
  }

  // Estimate Space Complexity
  const has2D = /\[\s*\[|new\s+\w+\s*\[[^\]]+\]\s*\[/.test(cleaned);
  const hasCollectionAlloc =
    /\[\s*\]|\{\s*\}|\bdeque\s*\(|\bset\s*\(|\bdict\s*\(|\blist\s*\(|new\s+(?:ArrayList|HashMap|HashSet|LinkedList|PriorityQueue|ArrayDeque|Stack)\b/.test(
      cleaned,
    );
  const hasLoopGrowth =
    maxLoopDepth >= 1 && /\.(?:append|push|add|put|insert)\s*\(/.test(cleaned);

  let space = 'O(1)';
  let spaceReason = 'Fixed scalar variables only';

  if (has2D) {
    space = 'O(n²)';
    spaceReason = '2D matrix / nested collection allocation';
  } else if (hasLoopGrowth || hasCollectionAlloc) {
    space = 'O(n)';
    spaceReason = hasLoopGrowth
      ? 'Collection grows inside a loop'
      : 'Dynamic collection allocation';
  } else if (hasRecursion) {
    space = 'O(n)';
    spaceReason = 'Call stack grows with recursion depth';
  }

  return { time, space, timeReason, spaceReason };
}
