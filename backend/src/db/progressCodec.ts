export type DsaItemStatus = 'not_started' | 'learning' | 'solved';

/**
 * Ordered catalog matching Frontend/src/data/striverDsaMap.ts.
 * Index + 1 is stored in a single compact integer array per user row:
 *   +n => solved
 *   -n => learning
 * Omitted => not_started
 */
export const PROBLEM_ID_CATALOG: readonly string[] = [
  's1-io',
  's1-gcd',
  's1-prime',
  's1-fib',
  's1-freq',
  's2-selection',
  's2-bubble',
  's2-insertion',
  's2-shell',
  's2-merge',
  's2-quick',
  's2-heap',
  's2-counting',
  's3-two-sum',
  's3-kadane',
  's3-dutch',
  's3-stock',
  's3-subarray-k',
  's3-merge-inv',
  's4-bs',
  's4-rotated',
  's4-koko',
  's4-agg-cows',
  's4-median',
  's5-parens',
  's5-anagram',
  's5-lps',
  's5-atoi',
  's6-ll',
  's6-reverse',
  's6-cycle',
  's6-lru-k',
  's7-subsets',
  's7-comb',
  's7-nqueens',
  's7-sudoku',
  's8-pow2',
  's8-single',
  's8-divide',
  's9-stack',
  's9-queue',
  's9-nge',
  's9-hist',
  's9-lru',
  's10-lswrc',
  's10-max-ones',
  's10-min-win',
  's11-min-heap',
  's11-kth',
  's11-merge-k',
  's11-median',
  's12-cookies',
  's12-meetings',
  's12-candy',
  's13-trav',
  's13-height',
  's13-lca',
  's13-serialize',
  's14-build',
  's14-validate',
  's14-kth',
  's14-recover',
  's15-bfs',
  's15-dfs',
  's15-topo',
  's15-dijkstra',
  's15-kruskal',
  's16-climb',
  's16-rob',
  's16-lis',
  's16-knapsack',
  's16-edit',
  's17-impl',
  's17-xor',
];

const ID_TO_CODE = new Map<string, number>(
  PROBLEM_ID_CATALOG.map((id, index) => [id, index + 1]),
);

/**
 * Encodes a progress map into a compact JSON string of signed integers.
 * Example: { 's1-io': 'solved', 's1-prime': 'learning' } => "[1,-3]"
 */
export function encodeProgressArray(progress: Record<string, DsaItemStatus>): string {
  const nums: number[] = [];
  for (const [id, status] of Object.entries(progress)) {
    const code = ID_TO_CODE.get(id);
    if (!code) continue;
    if (status === 'solved') nums.push(code);
    else if (status === 'learning') nums.push(-code);
  }
  nums.sort((a, b) => Math.abs(a) - Math.abs(b));
  return JSON.stringify(nums);
}

/**
 * Decodes a compact JSON string of signed integers back into a progress map.
 */
export function decodeProgressArray(raw: string | null | undefined): Record<string, DsaItemStatus> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return {};
    const out: Record<string, DsaItemStatus> = {};
    for (const entry of parsed) {
      if (typeof entry !== 'number' || !Number.isInteger(entry) || entry === 0) continue;
      const index = Math.abs(entry) - 1;
      const id = PROBLEM_ID_CATALOG[index];
      if (!id) continue;
      out[id] = entry > 0 ? 'solved' : 'learning';
    }
    return out;
  } catch {
    return {};
  }
}
