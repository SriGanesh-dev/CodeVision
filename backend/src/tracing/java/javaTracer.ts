import { randomUUID } from 'node:crypto';
import type { ExecutionEvent } from '../eventBuilder.js';
import { MAX_SOURCE_CODE_LENGTH } from '../../execution/executionLimits.js';

export type JavaTraceEventType =
  | 'declaration'
  | 'update'
  | 'condition'
  | 'loop'
  | 'function-declaration'
  | 'function-call'
  | 'return'
  | 'output'
  | 'statement';

export interface JavaAnalyzedLine {
  line: number;
  endLine: number;
  source: string;
  type: JavaTraceEventType;
  name?: string;
  expression?: string;
  functionName?: string;
  isRecursive?: boolean;
  scope?: string;
}

export interface JavaTraceProgram {
  source: string;
  marker: string;
}

const MODIFIERS =
  'public|private|protected|static|final|abstract|synchronized|native|strictfp|default|volatile|transient';

function stripComments(code: string): string[] {
  let inBlockComment = false;
  let inString = false;
  let inChar = false;
  const lines: string[] = [];

  for (const rawLine of code.split(/\r?\n/)) {
    let cleaned = '';

    for (let index = 0; index < rawLine.length; index += 1) {
      const char = rawLine[index];
      const next = rawLine[index + 1];

      if (inBlockComment) {
        if (char === '*' && next === '/') {
          inBlockComment = false;
          index += 1;
        }
        continue;
      }

      if (char === '/' && next === '*') {
        inBlockComment = true;
        index += 1;
        continue;
      }

      if (inString) {
        cleaned += char;
        if (char === '\\' && index + 1 < rawLine.length) {
          cleaned += rawLine[++index];
        } else if (char === '"') {
          inString = false;
        }
        continue;
      }

      if (inChar) {
        cleaned += char;
        if (char === '\\' && index + 1 < rawLine.length) {
          cleaned += rawLine[++index];
        } else if (char === "'") {
          inChar = false;
        }
        continue;
      }

      if (char === '"') {
        inString = true;
        cleaned += char;
        continue;
      }
      if (char === "'") {
        inChar = true;
        cleaned += char;
        continue;
      }
      if (char === '/' && next === '/') break;

      cleaned += char;
    }

    lines.push(cleaned.trim());
  }

  return lines;
}

function validateJavaStructure(code: string): { line?: number; message: string } | null {
  let braceDepth = 0;
  let parenthesisDepth = 0;
  let bracketDepth = 0;
  let inString = false;
  let inChar = false;
  let inBlockComment = false;

  const lines = code.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (line === undefined) continue;

    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      const next = line[index + 1];

      if (inBlockComment) {
        if (char === '*' && next === '/') {
          inBlockComment = false;
          index += 1;
        }
        continue;
      }
      if (inString) {
        if (char === '\\') {
          index += 1;
        } else if (char === '"') {
          inString = false;
        }
        continue;
      }
      if (inChar) {
        if (char === '\\') {
          index += 1;
        } else if (char === "'") {
          inChar = false;
        }
        continue;
      }
      if (char === '/' && next === '*') {
        inBlockComment = true;
        index += 1;
        continue;
      }
      if (char === '/' && next === '/') break;
      if (char === '"') {
        inString = true;
        continue;
      }
      if (char === "'") {
        inChar = true;
        continue;
      }
      if (char === '{') braceDepth += 1;
      if (char === '}') braceDepth -= 1;
      if (char === '(') parenthesisDepth += 1;
      if (char === ')') parenthesisDepth -= 1;
      if (char === '[') bracketDepth += 1;
      if (char === ']') bracketDepth -= 1;

      if (braceDepth < 0) {
        return { line: lineIndex + 1, message: 'Unexpected closing brace' };
      }
      if (parenthesisDepth < 0) {
        return { line: lineIndex + 1, message: 'Unexpected closing parenthesis' };
      }
      if (bracketDepth < 0) {
        return { line: lineIndex + 1, message: 'Unexpected closing bracket' };
      }
    }

    if (inString) {
      return { line: lineIndex + 1, message: 'Unterminated string literal' };
    }
    if (inChar) {
      return { line: lineIndex + 1, message: 'Unterminated character literal' };
    }
  }

  if (braceDepth !== 0) {
    return { line: lines.length, message: 'Unclosed brace' };
  }
  if (parenthesisDepth !== 0) {
    return { line: lines.length, message: 'Unclosed parenthesis' };
  }
  if (bracketDepth !== 0) {
    return { line: lines.length, message: 'Unclosed bracket' };
  }

  return null;
}

function findJavaScope(
  scopeStack: string[],
  code: string,
): string {
  const method = [...scopeStack].reverse().find((scope) => scope.startsWith('method:'));
  if (method) return method.slice('method:'.length);
  const className = [...scopeStack].reverse().find((scope) => scope.startsWith('class:'));
  if (className) return className.slice('class:'.length);
  return '<module>';
}

function findMethodDeclaration(line: string): { name: string; params: string } | null {
  const constructor = line.match(
    new RegExp(`^(?:${MODIFIERS})(?:\\s+)*([A-Za-z_$][\\w$]*)\\s*\\(([^)]*)\\)\\s*(?:throws?\\s+[^{]+)?\\{?$`),
  );
  if (constructor) return { name: constructor[1] ?? '', params: constructor[2] ?? '' };

  const method = line.match(
    new RegExp(
      `^(?:(?:${MODIFIERS})\\s+)*(?:<[\\w\\s,?+.]+>\\s*)?[A-Za-z_$][\\w$.<>,?\\[\\]]*(?:\\s+[A-Za-z_$][\\w$]*)*\\s+([A-Za-z_$][\\w$]*)\\s*\\(([^)]*)\\)\\s*(?:throws\\s+[^{]+)?\\{?$`,
    ),
  );
  if (method) return { name: method[1] ?? '', params: method[2] ?? '' };

  return null;
}

function findVariableDeclaration(line: string): { name: string; expression?: string } | null {
  const declaration = line.match(
    new RegExp(
      `^(?:(?:${MODIFIERS})\\s+)*([A-Za-z_$][\\w$]*(?:\\s*<[^;]+>)?(?:\\s*\\[[\\]\\s]*)*)\\s+([A-Za-z_$][\\w$]*)\\s*(?:=\\s*(.+))?;?$`,
    ),
  );
  if (!declaration) return null;

  const name = declaration[2];
  if (!name) return null;
  return {
    name,
    ...(declaration[3] ? { expression: declaration[3].replace(/;\s*$/, '').trim() } : {}),
  };
}

function extractCalls(line: string): Array<{ functionName: string; expression: string }> {
  const calls: Array<{ functionName: string; expression: string }> = [];
  const callRegex = /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(([^()]*)\)/g;

  for (const match of line.matchAll(callRegex)) {
    const fullName = match[1] ?? '';
    if (!fullName) continue;
    if (/^(?:if|for|while|switch|catch|synchronized|assert)$/.test(fullName)) continue;
    calls.push({
      functionName: fullName.includes('.') ? fullName : fullName,
      expression: (match[2] ?? '').trim(),
    });
  }

  return calls;
}

export function analyzeJavaCode(code: string): JavaAnalyzedLine[] {
  if (typeof code !== 'string') {
    throw new TypeError('code must be a string');
  }
  if (code.length === 0) return [];
  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    throw new RangeError(`code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer`);
  }

  const syntaxError = validateJavaStructure(code);
  if (syntaxError) {
    throw new SyntaxError(
      `Invalid Java syntax${syntaxError.line ? ` at line ${syntaxError.line}` : ''}: ${syntaxError.message}`,
    );
  }

  const sourceLines = stripComments(code);
  const events: JavaAnalyzedLine[] = [];
  const scopeStack = ['<module>'];
  const braceScopes: Array<string | null> = [];
  const declaredNames = new Set<string>();
  let currentClass = '<module>';
  let currentMethod: string | null = null;

  for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex += 1) {
    const source = sourceLines[lineIndex]?.trim() ?? '';
    const lineNumber = lineIndex + 1;
    if (!source) continue;

    const scope = findJavaScope(scopeStack, source);
    const classMatch = source.match(
      new RegExp(`^(?:(?:${MODIFIERS})\\s+)*(?:class|interface|enum|record)\\s+([A-Za-z_$][\\w$]*)`),
    );
    const method = findMethodDeclaration(source);

    if (classMatch) {
      currentClass = classMatch[1] ?? '<module>';
      braceScopes.push(`class:${currentClass}`);
    } else if (method) {
      const methodScope = `${currentClass}.${method.name}`;
      scopeStack.push(`method:${methodScope}`);
      currentMethod = methodScope;
      braceScopes.push(`method:${methodScope}`);

      events.push({
        line: lineNumber,
        endLine: lineNumber,
        source,
        type: 'function-declaration',
        name: method.name,
        expression: method.params,
        functionName: method.name,
        scope: methodScope,
      });

      for (const parameter of method.params.split(',')) {
        const match = parameter.trim().match(/(?:^|\s)([A-Za-z_$][\w$]*)(?:\s*=\s*[^,]+)?$/);
        if (!match) continue;
        const parameterName = match[1];
        if (!parameterName) continue;
        const key = `${methodScope}:${parameterName}`;
        declaredNames.add(key);
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type: 'declaration',
          name: parameterName,
          expression: 'method parameter',
          scope: methodScope,
        });
      }
    } else if (/^(?:if|for|while|do|switch|else|catch|try|synchronized)\b/.test(source)) {
      braceScopes.push(null);
    }

    if (classMatch || method) {
      // Scope and method declaration are handled above.
    } else {
      const ifMatch = source.match(/^(?:else\s+)?if\s*\(([^)]*)\)/);
      if (ifMatch) {
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type: 'condition',
          expression: ifMatch[1]?.trim(),
          scope,
        });
      } else if (/^else\s*(?:if\b.*)?\{?\s*$/.test(source)) {
        events.push({
          line: lineNumber,
          endLine: lineNumber,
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
        const enhanced = initializer.match(/^(?:[\w.<>\[\]?$]+\s+)+([A-Za-z_$][\w$]*)\s*:\s*(.+)$/);

        if (enhanced) {
          const name = enhanced[1];
          const iterable = enhanced[2];
          if (name) {
            declaredNames.add(`${scope}:${name}`);
            events.push({
              line: lineNumber,
              endLine: lineNumber,
              source,
              type: 'declaration',
              name,
              expression: 'enhanced for target',
              scope,
            });
          }
          events.push({
            line: lineNumber,
            endLine: lineNumber,
            source,
            type: 'loop',
            name,
            expression: iterable,
            scope,
          });
        } else {
          const declaration = initializer.match(
            /^(?:(?:MODIFIERS)\s+)*[\w.<>\[\]?$]+\s+([A-Za-z_$][\w$]*)\s*=?\s*(.*)$/,
          );
          if (declaration?.[1]) {
            const name = declaration[1];
            declaredNames.add(`${scope}:${name}`);
            events.push({
              line: lineNumber,
              endLine: lineNumber,
              source,
              type: 'declaration',
              name,
              expression: declaration[2]?.trim() || '0',
              scope,
            });
          }
          events.push({
            line: lineNumber,
            endLine: lineNumber,
            source,
            type: 'loop',
            expression: condition || initializer,
            name: updater || undefined,
            scope,
          });
        }
      }

      const whileMatch = source.match(/^while\s*\(([^)]*)\)/);
      if (whileMatch) {
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type: 'loop',
          expression: whileMatch[1]?.trim(),
          scope,
        });
      }

      const declaration = findVariableDeclaration(source);
      if (declaration) {
        const key = `${scope}:${declaration.name}`;
        const type = declaredNames.has(key) ? 'update' : 'declaration';
        declaredNames.add(key);
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type,
          name: declaration.name,
          expression: declaration.expression,
          scope,
        });
      }

      const assignment = source.match(
        /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]+\])*)\s*(\+\+|--|[+\-*\/%&|^]?=)\s*(.*);?\s*$/,
      );
      if (assignment && !declaration) {
        const name = assignment[1]?.trim();
        if (name) {
          const key = `${scope}:${name}`;
          declaredNames.add(key);
          events.push({
            line: lineNumber,
            endLine: lineNumber,
            source,
            type: 'update',
            name,
            expression: `${assignment[2] ?? ''} ${assignment[3]?.replace(/;\s*$/, '').trim() ?? ''}`.trim(),
            scope,
          });
        }
      } else {
        const postfix = source.match(
          /^(\+\+|--)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]+\])*)(\+\+|--)?;?\s*$/,
        );
        if (postfix && !declaration) {
          const name = postfix[2];
          if (name) {
            events.push({
              line: lineNumber,
              endLine: lineNumber,
              source,
              type: 'update',
              name,
              expression: `${postfix[1] ?? ''}${postfix[3] ?? ''}`,
              scope,
            });
          }
        }
      }

      const returnMatch = source.match(/^return(?:\s+(.*))?;?\s*$/);
      if (returnMatch) {
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type: 'return',
          expression: returnMatch[1]?.replace(/;\s*$/, '').trim(),
          scope,
        });
      }
      const inlineReturn = source.match(/\breturn(?:\s+(.*))?;\s*$/);
      if (!returnMatch && inlineReturn) {
        events.push({
          line: lineNumber,
          endLine: lineNumber,
          source,
          type: 'return',
          expression: inlineReturn[1]?.replace(/;\s*$/, '').trim(),
          scope,
        });
      }

      for (const call of extractCalls(source)) {
        const shortName = call.functionName.split('.').at(-1) ?? call.functionName;
        const isOutput =
          call.functionName === 'System.out.println' ||
          call.functionName === 'System.out.print' ||
          call.functionName === 'System.err.println';

        if (isOutput) {
          events.push({
            line: lineNumber,
            endLine: lineNumber,
            source,
            type: 'output',
            functionName: call.functionName,
            expression: call.expression,
            scope,
          });
        } else if (!/^(?:this|super|new)$/.test(shortName)) {
          events.push({
            line: lineNumber,
            endLine: lineNumber,
            source,
            type: 'function-call',
            functionName: call.functionName,
            expression: call.expression,
            isRecursive: currentMethod !== null && shortName === currentMethod.split('.').at(-1),
            scope,
          });
        }
      }
    }

    if (!source.includes('{') && source.endsWith('}') && method) {
      braceScopes.pop();
      scopeStack.pop();
      currentMethod = null;
    }

    const openingBraces = (source.match(/\{/g) ?? []).length;
    const closingBraces = (source.match(/\}/g) ?? []).length;
    for (let index = 0; index < closingBraces; index += 1) {
      const popped = braceScopes.pop();
      if (popped?.startsWith('method:')) {
        scopeStack.pop();
        currentMethod = null;
      } else if (popped?.startsWith('class:')) {
        // Class scope remains represented in scopeStack by its current brace scope.
      }
    }

    if (classMatch || method) {
      // Opening brace scopes were already pushed without processing opening-brace count.
      // Pop closure is handled above from closing braces.
    }

    if (openingBraces > 1) {
      // Rare: keep all extra braces balanced with generic scopes.
      for (let index = 1; index < openingBraces; index += 1) braceScopes.push(null);
    }
  }

  return events.sort((left, right) => left.line - right.line);
}

const JAVA_TRACE_PREFIX = '@@VISUALIZE_JAVA_TRACE:';

export function createJavaTraceProgram(
  code: string,
  executionId: string,
): JavaTraceProgram {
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
    marker: `${JAVA_TRACE_PREFIX}${randomUUID().replace(/-/g, '')}@@`,
  };
}

export function parseJavaTraceOutput(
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
      throw new Error('Java tracer emitted an event that does not match the shared schema');
    }
    events.push(parsed);
  }

  return events;
}
