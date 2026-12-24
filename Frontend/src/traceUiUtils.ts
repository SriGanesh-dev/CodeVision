import type { TraceEvent } from './traceToSteps';

export function normalizeOutput(output: string): string {
  return output.replace(/\r\n/g, '\n').replace(/\n+$/, '');
}

export function getErrorLine(
  events: TraceEvent[] = [],
  message: string | null = '',
): number | undefined {
  const eventLine = events.find(
    (event) => event.eventType === 'error' && Number.isInteger(event.source?.line),
  )?.source?.line;
  if (eventLine) return eventLine;
  const match = (message ?? '').match(/(?:\.py|\.java|\.c):(\d+)(?::\d+)?|line\s+(\d+)/i);
  const line = Number(match?.[1] ?? match?.[2]);
  return Number.isInteger(line) && line > 0 ? line : undefined;
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof TypeError &&
    /failed to fetch|networkerror|load failed/i.test(error.message)
  ) {
    return 'Could not reach the backend API. Check that the backend is running and the API URL is configured.';
  }
  return error instanceof Error ? error.message : fallback;
}
