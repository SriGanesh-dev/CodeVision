import { randomUUID } from 'node:crypto';
import { analyzeCode, type TraceLanguage } from './codeAnalyzer.js';
import { buildExecutionEvents, type ExecutionEvent } from './eventBuilder.js';

export interface StaticTraceResponse {
  executionId: string;
  status: 'completed' | 'error';
  language: TraceLanguage;
  analysisMode: 'static';
  events: ExecutionEvent[];
  output: string;
  error: string | null;
}

export function buildStaticTrace(
  code: string,
  language: TraceLanguage = 'python',
  executionId: string = randomUUID(),
): StaticTraceResponse {
  try {
    const analyzedLines = analyzeCode(code, language);
    const events = buildExecutionEvents(analyzedLines, {
      executionId,
      language,
    });
    const output = events
      .filter((event) => event.eventType === 'output')
      .map((event) => ('text' in event.data ? event.data.text : ''))
      .join('');

    return {
      executionId,
      status: 'completed',
      language,
      analysisMode: 'static',
      events,
      output,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid source code';
    let step = 1;
    const timestamp = Date.now();
    const events: ExecutionEvent[] = [
      {
        schemaVersion: '1.0',
        executionId,
        step,
        timestamp,
        source: null,
        eventType: 'program_started',
        data: { language },
      },
      {
        schemaVersion: '1.0',
        executionId,
        step: ++step,
        timestamp: timestamp + 1,
        source: null,
        eventType: 'error',
        data: {
          errorType: error instanceof SyntaxError ? 'SyntaxError' : 'AnalysisError',
          message,
        },
      },
    ];

    return {
      executionId,
      status: 'error',
      language,
      analysisMode: 'static',
      events,
      output: '',
      error: message,
    };
  }
}
