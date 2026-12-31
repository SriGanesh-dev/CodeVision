import { useCallback, useEffect, useRef, useState } from 'react';
import { convertTraceEvents, type TraceEvent } from '../traceToSteps';
import type { SupportedLanguage } from '../codeExamples';
import { getApiErrorMessage, getErrorLine } from '../traceUiUtils';
import type { ExecutionStep, ExecutionStatus } from '../types/execution';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export type TraceResponse = {
  events?: TraceEvent[];
  error?: string | null;
  status?: 'completed' | 'error' | 'stopped';
  output?: string;
  timedOut?: boolean;
  canceled?: boolean;
  analysisMode?: 'runtime' | 'static';
};

export type RuntimeReadiness = {
  state: 'checking' | 'ready' | 'not-ready' | 'unreachable';
  message: string;
};

export type ExecutionNotice = {
  kind: 'error' | 'timeout' | 'stopped';
  message: string;
  line?: number;
};

export async function requestTrace(
  code: string,
  language: SupportedLanguage,
  input: string,
  executionId: string,
  token: string,
): Promise<{ response: Response; payload: TraceResponse }> {
  const response = await fetch(`${API_BASE_URL}/api/trace`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      executionId,
      code,
      input,
      language: language.toLowerCase(),
    }),
  });
  return { response, payload: (await response.json()) as TraceResponse };
}

async function requestTraceStream(
  code: string,
  language: SupportedLanguage,
  input: string,
  executionId: string,
  token: string,
  onProgress?: (eventsSoFar: TraceEvent[]) => void,
): Promise<TraceResponse> {
  const response = await fetch(`${API_BASE_URL}/api/trace/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      executionId,
      code,
      input,
      language: language.toLowerCase(),
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error('SSE unavailable');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const allEvents: TraceEvent[] = [];
  let donePayload: TraceResponse = { status: 'completed', analysisMode: 'runtime' };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      let eventName = 'message';
      let dataLine = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine) as Record<string, unknown>;
      if (eventName === 'events' && Array.isArray(parsed.chunk)) {
        allEvents.push(...(parsed.chunk as TraceEvent[]));
        onProgress?.(allEvents);
      } else if (eventName === 'done') {
        donePayload = {
          status: parsed.status as TraceResponse['status'],
          analysisMode: parsed.analysisMode as TraceResponse['analysisMode'],
          output: typeof parsed.output === 'string' ? parsed.output : '',
          error: typeof parsed.error === 'string' ? parsed.error : null,
        };
      } else if (eventName === 'error') {
        throw new Error(typeof parsed.message === 'string' ? parsed.message : 'Streaming trace failed.');
      }
    }
  }

  return { ...donePayload, events: allEvents };
}

interface UseTraceRunnerOptions {
  token: string;
  setSteps: (steps: ExecutionStep[]) => void;
  setStatus: (status: ExecutionStatus) => void;
  setAnalysisMode: (mode: 'runtime' | 'estimated' | '') => void;
  setErrorLine: (line: number | null) => void;
  setExecutionNotice: (notice: ExecutionNotice | null) => void;
  onAfterRun?: (hasOutputOrError: boolean) => void;
}

export function useTraceRunner({
  token,
  setSteps,
  setStatus,
  setAnalysisMode,
  setErrorLine,
  setExecutionNotice,
  onAfterRun,
}: UseTraceRunnerOptions) {
  const [activeTraceId, setActiveTraceId] = useState<string | null>(null);
  const [runtimeReadiness, setRuntimeReadiness] = useState<RuntimeReadiness>({
    state: 'checking',
    message: 'Checking runtimes…',
  });
  const runGeneration = useRef(0);
  const stopRequested = useRef(false);

  const requestRuntimeReadiness = useCallback(async (): Promise<RuntimeReadiness> => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/health/ready`);
      const payload = (await response.json()) as {
        dockerAvailable?: unknown;
        images?: { python?: unknown; java?: unknown; c?: unknown };
      };
      if (
        typeof payload.dockerAvailable !== 'boolean' ||
        typeof payload.images?.python !== 'boolean' ||
        typeof payload.images.java !== 'boolean' ||
        typeof payload.images.c !== 'boolean'
      ) {
        throw new Error('Invalid runtime readiness response.');
      }
      const missingImages = [
        !payload.images.python ? 'Python' : null,
        !payload.images.java ? 'Java' : null,
        !payload.images.c ? 'C' : null,
      ].filter((lang): lang is string => lang !== null);
      const ready = response.ok && payload.dockerAvailable && missingImages.length === 0;
      return {
        state: ready ? 'ready' : 'not-ready',
        message: !payload.dockerAvailable
          ? 'Docker unavailable'
          : missingImages.length > 0
            ? `Missing: ${missingImages.join(', ')}`
            : ready
              ? 'Runtimes ready'
              : 'Runtimes not ready',
      };
    } catch (error) {
      return {
        state: 'unreachable',
        message:
          error instanceof Error && error.message !== 'Failed to fetch'
            ? error.message
            : 'Backend offline',
      };
    }
  }, []);

  const refreshRuntimeReadiness = useCallback(async () => {
    setRuntimeReadiness({ state: 'checking', message: 'Checking runtimes…' });
    setRuntimeReadiness(await requestRuntimeReadiness());
  }, [requestRuntimeReadiness]);

  useEffect(() => {
    let active = true;
    void requestRuntimeReadiness().then((readiness) => {
      if (active) setRuntimeReadiness(readiness);
    });
    return () => {
      active = false;
    };
  }, [requestRuntimeReadiness]);

  const runTrace = useCallback(
    async (code: string, language: SupportedLanguage, input: string) => {
      const executionId = crypto.randomUUID();
      const generation = ++runGeneration.current;
      stopRequested.current = false;
      setErrorLine(null);
      setActiveTraceId(executionId);
      setExecutionNotice(null);
      setStatus('running');

      try {
        let payload: TraceResponse;
        try {
          payload = await requestTraceStream(
            code,
            language,
            input,
            executionId,
            token,
            (events) => {
              if (runGeneration.current !== generation) return;
              const partialSteps = convertTraceEvents(events, code, language.toLowerCase(), 'runtime');
              if (partialSteps.length > 0) setSteps(partialSteps);
            },
          );
        } catch {
          const fallback = await requestTrace(code, language, input, executionId, token);
          if (!fallback.response.ok) {
            throw new Error(fallback.payload.error ?? 'Failed to trace code');
          }
          payload = fallback.payload;
        }

        if (runGeneration.current !== generation) return;
        const line = getErrorLine(payload.events, payload.error);
        setErrorLine(line ?? null);

        if (payload.canceled || payload.status === 'stopped') {
          setStatus('stopped');
          setExecutionNotice({ kind: 'stopped', message: 'Execution was canceled.' });
          return;
        }
        if (payload.timedOut) {
          setStatus('error');
          onAfterRun?.(true);
          setExecutionNotice({
            kind: 'timeout',
            message: payload.error ?? 'Execution exceeded the time limit.',
            ...(line ? { line } : {}),
          });
          return;
        }

        const mode = payload.analysisMode === 'runtime' ? 'runtime' : 'estimated';
        const tracedSteps = convertTraceEvents(
          payload.events ?? [],
          code,
          language.toLowerCase(),
          mode,
        );
        setAnalysisMode(mode);
        setSteps(tracedSteps);
        setStatus(payload.status === 'error' ? 'error' : tracedSteps.length > 0 ? 'paused' : 'idle');
        if (payload.output || payload.error) onAfterRun?.(true);
        if (payload.error) {
          setExecutionNotice({
            kind: /time limit|timed out|timeout/i.test(payload.error) ? 'timeout' : 'error',
            message: payload.error,
            ...(line ? { line } : {}),
          });
        }
      } catch (error) {
        if (runGeneration.current !== generation) return;
        setStatus('error');
        setErrorLine(null);
        onAfterRun?.(true);
        setExecutionNotice({
          kind: 'error',
          message: getApiErrorMessage(error, 'Failed to trace code.'),
        });
      } finally {
        if (runGeneration.current === generation) {
          setActiveTraceId((current) => (current === executionId ? null : current));
        }
      }
    },
    [onAfterRun, setAnalysisMode, setErrorLine, setExecutionNotice, setStatus, setSteps, token],
  );

  const stopTrace = useCallback(async () => {
    if (!activeTraceId) return;
    stopRequested.current = true;
    const generation = runGeneration.current;
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/trace/${encodeURIComponent(activeTraceId)}/stop`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? 'Could not cancel execution.');
      }
      if (runGeneration.current !== generation) return;
      setExecutionNotice({
        kind: 'stopped',
        message: 'Cancellation requested. Waiting for execution to stop.',
      });
    } catch (error) {
      if (runGeneration.current !== generation) return;
      setExecutionNotice({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not cancel execution.',
      });
    }
  }, [activeTraceId, setExecutionNotice, token]);

  const cancelPending = useCallback(() => {
    runGeneration.current += 1;
    stopRequested.current = true;
    setActiveTraceId(null);
  }, []);

  return {
    activeTraceId,
    setActiveTraceId,
    runtimeReadiness,
    refreshRuntimeReadiness,
    runTrace,
    stopTrace,
    cancelPending,
    runGeneration,
    stopRequested,
  };
}
