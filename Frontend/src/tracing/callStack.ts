import type { CallFrame, StepOperationBadge } from '../types/execution';

export function formatCallArguments(rawArgs: unknown): Record<string, string> {
  if (!rawArgs || typeof rawArgs !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawArgs as Record<string, unknown>)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value);
    } else if (value === null) {
      out[key] = 'null';
    } else if (typeof value === 'object') {
      const rv = value as { type?: string; items?: unknown[]; properties?: Record<string, unknown>; value?: string };
      if (rv.type === 'array' && Array.isArray(rv.items)) {
        out[key] = `[${rv.items.slice(0, 6).map((v) => String(v)).join(', ')}${rv.items.length > 6 ? ', …' : ''}]`;
      } else if (rv.type === 'special' && rv.value) {
        out[key] = rv.value;
      } else {
        out[key] = '{…}';
      }
    }
  }
  return out;
}

export function inferOperationBadge(sourceLine: string): StepOperationBadge | undefined {
  const trimmed = sourceLine.trim();
  if (!trimmed) return undefined;

  if (/\breturn\b/.test(trimmed)) return { kind: 'return', label: 'return' };
  if (/\.heappush\b|\bheapq\.heappush\b/.test(trimmed)) return { kind: 'push', label: 'heappush' };
  if (/\.heappop\b|\bheapq\.heappop\b/.test(trimmed)) return { kind: 'pop', label: 'heappop' };
  if (/\.popleft\s*\(|\.dequeue\s*\(|\.poll\s*\(|\.remove\s*\(/.test(trimmed)) {
    return { kind: 'dequeue', label: 'dequeue' };
  }
  if (/\.pop\s*\(/.test(trimmed)) return { kind: 'pop', label: 'pop' };
  if (/\.enqueue\s*\(|\.offer\s*\(/.test(trimmed)) return { kind: 'enqueue', label: 'enqueue' };
  if (/\.push\s*\(|\.append\s*\(|\.add\s*\(/.test(trimmed)) return { kind: 'push', label: 'push' };
  if (/,\s*[^,=]+\s*=\s*[^,=]+,/.test(trimmed)) return { kind: 'swap', label: 'swap' };
  if (/\b(if|elif|while)\b/.test(trimmed)) return { kind: 'compare', label: 'branch' };
  if (/\.get\s*\(|visited/.test(trimmed)) return { kind: 'visit', label: 'visit' };
  return undefined;
}

export function snapshotCallStack(frames: CallFrame[]): CallFrame[] {
  return frames.map((frame, index) => ({
    ...frame,
    depth: index,
    arguments: { ...frame.arguments },
  }));
}
