import { randomUUID } from 'node:crypto';
import type { ExecutionEvent } from '../eventBuilder.js';
import { MAX_SOURCE_CODE_LENGTH } from '../../execution/executionLimits.js';

export type CTraceEventType =
  | 'declaration'
  | 'update'
  | 'condition'
  | 'loop'
  | 'function-declaration'
  | 'function-call'
  | 'return'
  | 'output'
  | 'statement';

export interface CAnalyzedLine {
  line: number;
  endLine: number;
  source: string;
  type: CTraceEventType;
  name?: string;
  expression?: string;
  functionName?: string;
  isRecursive?: boolean;
  scope?: string;
}

function stripComments(code: string): string[] {
  let blockComment = false;
  let stringLiteral = false;
  let charLiteral = false;
  const result: string[] = [];

  for (const rawLine of code.split(/\r?\n/)) {
    let cleaned = '';
    for (let index = 0; index < rawLine.length; index += 1) {
      const char = rawLine[index];
      const next = rawLine[index + 1];
      if (blockComment) {
        if (char === '*' && next === '/') {
          blockComment = false;
          index += 1;
        }
        continue;
      }
      if (char === '/' && next === '*') {
        blockComment = true;
        index += 1;
        continue;
      }
      if (stringLiteral) {
        cleaned += char;
        if (char === '\\' && index + 1 < rawLine.length) cleaned += rawLine[++index];
        else if (char === '"') stringLiteral = false;
        continue;
      }
      if (charLiteral) {
        cleaned += char;
        if (char === '\\' && index + 1 < rawLine.length) cleaned += rawLine[++index];
        else if (char === "'") charLiteral = false;
        continue;
      }
      if (char === '"') {
        stringLiteral = true;
        cleaned += char;
        continue;
      }
      if (char === "'") {
        charLiteral = true;
        cleaned += char;
        continue;
      }
      if (char === '/' && next === '/') break;
      cleaned += char;
    }
    result.push(cleaned.trim());
  }
  return result;
}

function validateCStructure(code: string): { line?: number; message: string } | null {
  let braces = 0;
  let parentheses = 0;
  let brackets = 0;
  let blockComment = false;
  let stringLiteral = false;
  let charLiteral = false;
  const lines = code.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      const next = line[index + 1];
      if (blockComment) {
        if (char === '*' && next === '/') {
          blockComment = false;
          index += 1;
        }
        continue;
      }
      if (stringLiteral) {
        if (char === '\\') index += 1;
        else if (char === '"') stringLiteral = false;
        continue;
      }
      if (charLiteral) {
        if (char === '\\') index += 1;
        else if (char === "'") charLiteral = false;
        continue;
      }
      if (char === '/' && next === '*') {
        blockComment = true;
        index += 1;
        continue;
      }
      if (char === '/' && next === '/') break;
      if (char === '"') {
        stringLiteral = true;
        continue;
      }
      if (char === "'") {
        charLiteral = true;
        continue;
      }
      if (char === '{') braces += 1;
      if (char === '}') braces -= 1;
      if (char === '(') parentheses += 1;
      if (char === ')') parentheses -= 1;
      if (char === '[') brackets += 1;
      if (char === ']') brackets -= 1;
      if (braces < 0) return { line: lineIndex + 1, message: 'Unexpected closing brace' };
      if (parentheses < 0) return { line: lineIndex + 1, message: 'Unexpected closing parenthesis' };
      if (brackets < 0) return { line: lineIndex + 1, message: 'Unexpected closing bracket' };
    }
  }
  if (stringLiteral) return { line: lines.length, message: 'Unterminated string literal' };
  if (charLiteral) return { line: lines.length, message: 'Unterminated character literal' };
  if (braces !== 0) return { line: lines.length, message: 'Unclosed brace' };
  if (parentheses !== 0) return { line: lines.length, message: 'Unclosed parenthesis' };
  if (brackets !== 0) return { line: lines.length, message: 'Unclosed bracket' };
  return null;
}

function extractCalls(line: string): Array<{ functionName: string; expression: string }> {
  const calls: Array<{ functionName: string; expression: string }> = [];
  const regex = /([A-Za-z_][\w]*)\s*\(([^()]*)\)/g;
  for (const match of line.matchAll(regex)) {
    const functionName = match[1];
    if (!functionName) continue;
    if (/^(?:if|for|while|switch|sizeof)$/.test(functionName)) continue;
    calls.push({ functionName, expression: (match[2] ?? '').trim() });
  }
  return calls;
}

export function analyzeCCode(code: string): CAnalyzedLine[] {
  if (typeof code !== 'string') throw new TypeError('code must be a string');
  if (code.length === 0) return [];
  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    throw new RangeError(`code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer`);
  }

  const syntaxError = validateCStructure(code);
  if (syntaxError) {
    throw new SyntaxError(
      `Invalid C syntax${syntaxError.line ? ` at line ${syntaxError.line}` : ''}: ${syntaxError.message}`,
    );
  }

  const lines = stripComments(code);
  const events: CAnalyzedLine[] = [];
  const scopeStack = ['<module>'];
  const declaredNames = new Set<string>();
  let currentFunction: string | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const source = lines[index]?.trim() ?? '';
    const line = index + 1;
    if (!source) continue;

    const scope = scopeStack[scopeStack.length - 1] ?? '<module>';
    const functionMatch = source.match(
      /^(?:static\s+|extern\s+|inline\s+)*(?:signed\s+|unsigned\s+|long\s+|short\s+)*(?:[A-Za-z_][\w]*(?:\s*\*+)?)\s+([A-Za-z_][\w]*)\s*\(([^)]*)\)\s*\{?\s*$/,
    );

    if (functionMatch && !source.startsWith('#')) {
      const functionName = functionMatch[1] ?? 'unknown';
      currentFunction = functionName;
      scopeStack.push(functionName);
      events.push({
        line,
        endLine: line,
        source,
        type: 'function-declaration',
        name: functionName,
        expression: functionMatch[2] ?? '',
        functionName,
        scope: functionName,
      });

      for (const parameter of (functionMatch[2] ?? '').split(',')) {
        const match = parameter.trim().match(
          /(?:^|\s)(?:const\s+)?(?:[A-Za-z_][\w]*(?:\s*\*+)?)\s+([A-Za-z_][\w]*)$/,
        );
        if (!match?.[1]) continue;
        const parameterName = match[1];
        declaredNames.add(`${functionName}:${parameterName}`);
        events.push({
          line,
          endLine: line,
          source,
          type: 'declaration',
          name: parameterName,
          expression: 'function parameter',
          scope: functionName,
        });
      }
    } else {
      const ifMatch = source.match(/^(?:else\s+)?if\s*\(([^)]*)\)/);
      if (ifMatch) {
        events.push({
          line,
          endLine: line,
          source,
          type: 'condition',
          expression: ifMatch[1]?.trim(),
          scope,
        });
      } else if (/^else\s*\{?\s*$/.test(source)) {
        events.push({
          line,
          endLine: line,
          source,
          type: 'condition',
          expression: 'else',
          scope,
        });
      }

      const forMatch = source.match(/^for\s*\(([^)]*)\)/);
      if (forMatch) {
        const parts = (forMatch[1] ?? '').split(';');
        const initializer = parts[0]?.trim() ?? '';
        const condition = parts[1]?.trim() ?? '';
        const updater = parts[2]?.trim() ?? '';
        const variable = initializer.match(
          /^(?:const\s+|volatile\s+|register\s+|static\s+)*(?:[A-Za-z_][\w]*(?:\s*\*+)?)\s+([A-Za-z_][\w]*)\s*(?:=\s*(.*))?$/,
        );
        if (variable?.[1]) {
          declaredNames.add(`${scope}:${variable[1]}`);
          events.push({
            line,
            endLine: line,
            source,
            type: 'declaration',
            name: variable[1],
            expression: variable[2]?.trim() || '0',
            scope,
          });
        }
        events.push({
          line,
          endLine: line,
          source,
          type: 'loop',
          expression: condition || initializer,
          name: updater || undefined,
          scope,
        });
      }

      const whileMatch = source.match(/^(?:do\s*)?while\s*\(([^)]*)\)/);
      if (whileMatch) {
        events.push({
          line,
          endLine: line,
          source,
          type: 'loop',
          expression: whileMatch[1]?.trim(),
          scope,
        });
      }

      const declaration = source.match(
        /^(?:const\s+|volatile\s+|register\s+|static\s+|extern\s+)*(?:unsigned\s+|signed\s+|long\s+|short\s+)*(?:[A-Za-z_][\w]*(?:\s*\*+)?)\s+([A-Za-z_][\w]*(?:\[[^\]]*\])*)\s*(?:=\s*(.+))?;\s*$/,
      );
      if (declaration?.[1]) {
        const name = declaration[1].replace(/\[[^\]]*\]$/, '');
        const key = `${scope}:${name}`;
        const type = declaredNames.has(key) ? 'update' : 'declaration';
        declaredNames.add(key);
        events.push({
          line,
          endLine: line,
          source,
          type,
          name,
          expression: declaration[2]?.replace(/;\s*$/, '').trim(),
          scope,
        });
      }

      const assignment = source.match(
        /^([A-Za-z_][\w]*(?:\[[^\]]+\])*(?:->[A-Za-z_][\w]*)*(?:\.[A-Za-z_][\w]*)*)\s*(\+\+|--|[+\-*\/%&|^]?=)\s*(.*);\s*$/,
      );
      if (assignment && !declaration) {
        const name = assignment[1]?.trim();
        if (name) {
          declaredNames.add(`${scope}:${name}`);
          events.push({
            line,
            endLine: line,
            source,
            type: 'update',
            name,
            expression: `${assignment[2] ?? ''} ${assignment[3]?.replace(/;\s*$/, '').trim() ?? ''}`.trim(),
            scope,
          });
        }
      }

      const postfix = source.match(/^(\+\+|--)?([A-Za-z_][\w]*(?:\[[^\]]+\])*)(\+\+|--)?;\s*$/);
      if (postfix && !assignment && !declaration) {
        const name = postfix[2];
        if (name) {
          events.push({
            line,
            endLine: line,
            source,
            type: 'update',
            name,
            expression: `${postfix[1] ?? ''}${postfix[3] ?? ''}`,
            scope,
          });
        }
      }

      const returnMatch = source.match(/^return(?:\s+(.*))?;\s*$/);
      if (returnMatch) {
        events.push({
          line,
          endLine: line,
          source,
          type: 'return',
          expression: returnMatch[1]?.replace(/;\s*$/, '').trim(),
          scope,
        });
      }

      for (const call of extractCalls(source)) {
        const isOutput = call.functionName === 'printf' || call.functionName === 'puts';
        if (isOutput) {
          events.push({
            line,
            endLine: line,
            source,
            type: 'output',
            functionName: call.functionName,
            expression: call.expression,
            scope,
          });
        } else if (!/^(?:malloc|calloc|realloc|free)$/.test(call.functionName)) {
          events.push({
            line,
            endLine: line,
            source,
            type: 'function-call',
            functionName: call.functionName,
            expression: call.expression,
            isRecursive: currentFunction !== null && call.functionName === currentFunction,
            scope,
          });
        }
      }
    }

    const closingBraces = (source.match(/\}/g) ?? []).length;
    for (let closing = 0; closing < closingBraces; closing += 1) {
      if (scopeStack.length > 1) {
        scopeStack.pop();
        currentFunction =
          scopeStack[scopeStack.length - 1] === '<module>'
            ? null
            : scopeStack[scopeStack.length - 1] ?? null;
      }
    }
  }

  return events.sort((left, right) => left.line - right.line);
}

export interface CTraceProgram {
  source: string;
  marker: string;
}

const C_TRACE_PREFIX = '@@VISUALIZE_C_TRACE:';

export function createCTraceProgram(
  code: string,
  executionId: string,
): CTraceProgram {
  if (typeof code !== 'string' || code.length === 0) {
    throw new TypeError('code must be a non-empty string');
  }
  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    throw new RangeError(`code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer`);
  }
  if (!executionId.trim()) {
    throw new TypeError('executionId must be a non-empty string');
  }
  return {
    source: code,
    marker: `${C_TRACE_PREFIX}${randomUUID().replace(/-/g, '')}@@`,
  };
}

export function parseCTraceOutput(
  stderr: string,
  marker: string,
  executionId: string,
): ExecutionEvent[] {
  const events: ExecutionEvent[] = [];

  for (const line of stderr.split(/\r?\n/)) {
    if (!line.startsWith(marker)) continue;
    const parsed = JSON.parse(line.slice(marker.length)) as ExecutionEvent;
    if (
      parsed.schemaVersion !== '1.0' ||
      parsed.executionId !== executionId ||
      typeof parsed.step !== 'number'
    ) {
      throw new Error('C tracer emitted an event that does not match the shared schema');
    }
    events.push(parsed);
  }
  return events;
}
