import { spawnSync } from 'node:child_process';

export type TraceLanguage = 'python';

export type TraceEventType =
  | 'declaration'
  | 'update'
  | 'condition'
  | 'loop'
  | 'function-declaration'
  | 'function-call'
  | 'return'
  | 'output'
  | 'statement';

export interface AnalyzedLine {
  line: number;
  endLine?: number;
  source: string;
  type: TraceEventType;
  name?: string;
  expression?: string;
  functionName?: string;
  isRecursive?: boolean;
  scope?: string;
}

interface PythonAstResult {
  line: number;
  endLine: number;
  type: TraceEventType;
  name?: string;
  expression?: string;
  functionName?: string;
  isRecursive?: boolean;
  scope?: string;
}

const PYTHON_AST_SCRIPT = `
import ast
import json
import sys

code = sys.stdin.read()
lines = code.splitlines()

try:
    tree = ast.parse(code)
except SyntaxError as error:
    print(json.dumps({
        "error": "Invalid Python syntax",
        "line": error.lineno,
        "message": error.msg
    }))
    sys.exit(0)

events = []
scope_stack = ["<module>"]
declared_names = set()

def source_line(node):
    if hasattr(node, "lineno") and 1 <= node.lineno <= len(lines):
        return lines[node.lineno - 1].strip()
    return ""

def safe_unparse(node):
    if node is None:
        return None
    try:
        return ast.unparse(node)
    except Exception:
        return ast.dump(node)

def target_names(target):
    if isinstance(target, ast.Name):
        return [target.id]
    if isinstance(target, (ast.Tuple, ast.List)):
        names = []
        for item in target.elts:
            names.extend(target_names(item))
        return names
    if isinstance(target, ast.Attribute):
        return [ast.unparse(target)]
    if isinstance(target, ast.Subscript):
        return [ast.unparse(target)]
    return []

class TraceVisitor(ast.NodeVisitor):
    def visit_Assign(self, node):
        expression = safe_unparse(node.value)
        for target in node.targets:
            for name in target_names(target):
                variable_key = (scope_stack[-1], name)
                event_type = "update" if variable_key in declared_names else "declaration"
                declared_names.add(variable_key)
                events.append({
                    "line": node.lineno,
                    "endLine": getattr(node, "end_lineno", node.lineno),
                    "type": event_type,
                    "name": name,
                    "expression": expression,
                    "scope": scope_stack[-1]
                })
        self.generic_visit(node.value)

    def visit_AnnAssign(self, node):
        name_list = target_names(node.target)
        expression = safe_unparse(node.value)
        for name in name_list:
            variable_key = (scope_stack[-1], name)
            declared_names.add(variable_key)
            events.append({
                "line": node.lineno,
                "endLine": getattr(node, "end_lineno", node.lineno),
                "type": "declaration",
                "name": name,
                "expression": expression,
                "scope": scope_stack[-1]
            })
        if node.value is not None:
            self.generic_visit(node.value)

    def visit_AugAssign(self, node):
        name_list = target_names(node.target)
        expression = safe_unparse(node.value)
        for name in name_list:
            variable_key = (scope_stack[-1], name)
            declared_names.add(variable_key)
            events.append({
                "line": node.lineno,
                "endLine": getattr(node, "end_lineno", node.lineno),
                "type": "update",
                "name": name,
                "expression": expression,
                "scope": scope_stack[-1]
            })
        self.generic_visit(node.value)

    def visit_NamedExpr(self, node):
        name_list = target_names(node.target)
        expression = safe_unparse(node.value)
        for name in name_list:
            events.append({
                "line": node.lineno,
                "endLine": getattr(node, "end_lineno", node.lineno),
                "type": "update",
                "name": name,
                "expression": expression,
                "scope": scope_stack[-1]
            })
        self.generic_visit(node.value)

    def visit_If(self, node):
        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": "condition",
            "expression": safe_unparse(node.test),
            "scope": scope_stack[-1]
        })
        self.generic_visit(node.test)
        for item in node.body:
            self.visit(item)
        for item in node.orelse:
            self.visit(item)

    def visit_For(self, node):
        target_list = target_names(node.target)
        for name in target_list:
            variable_key = (scope_stack[-1], name)
            if variable_key not in declared_names:
                declared_names.add(variable_key)
                events.append({
                    "line": node.lineno,
                    "endLine": getattr(node, "end_lineno", node.lineno),
                    "type": "declaration",
                    "name": name,
                    "expression": "loop target",
                    "scope": scope_stack[-1]
                })
        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": "loop",
            "name": target_list[0] if target_list else None,
            "expression": safe_unparse(node.iter),
            "scope": scope_stack[-1]
        })
        self.generic_visit(node.iter)
        for item in node.body:
            self.visit(item)
        for item in node.orelse:
            self.visit(item)

    def visit_While(self, node):
        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": "loop",
            "expression": safe_unparse(node.test),
            "scope": scope_stack[-1]
        })
        self.generic_visit(node.test)
        for item in node.body:
            self.visit(item)
        for item in node.orelse:
            self.visit(item)

    def visit_FunctionDef(self, node):
        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": "function-declaration",
            "name": node.name,
            "expression": ", ".join(arg.arg for arg in node.args.args),
            "scope": scope_stack[-1]
        })
        scope_stack.append(node.name)
        for argument in node.args.args:
            declared_names.add((node.name, argument.arg))
            events.append({
                "line": node.lineno,
                "endLine": getattr(node, "end_lineno", node.lineno),
                "type": "declaration",
                "name": argument.arg,
                "expression": "function parameter",
                "scope": node.name
            })
        for item in node.body:
            self.visit(item)
        scope_stack.pop()

    def visit_AsyncFunctionDef(self, node):
        self.visit_FunctionDef(node)

    def visit_Call(self, node):
        function_name = None
        try:
            function_name = ast.unparse(node.func)
        except Exception:
            function_name = getattr(node.func, "id", None)

        if isinstance(node.func, ast.Name):
            function_name = node.func.id
            event_type = "output" if function_name == "print" else "function-call"
        else:
            event_type = "function-call"

        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": event_type,
            "functionName": function_name,
            "expression": ", ".join(safe_unparse(arg) for arg in node.args),
            "isRecursive": isinstance(node.func, ast.Name)
                          and scope_stack[-1] == node.func.id,
            "scope": scope_stack[-1]
        })
        self.generic_visit(node)

    def visit_Return(self, node):
        events.append({
            "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno),
            "type": "return",
            "expression": safe_unparse(node.value),
            "scope": scope_stack[-1]
        })
        if node.value is not None:
            self.visit(node.value)

TraceVisitor().visit(tree)

print(json.dumps({
    "events": sorted(events, key=lambda event: (event["line"], event["type"] != "statement"))
}))
`;

function findPythonExecutable(): string {
  for (const executable of ['python', 'python3', 'py']) {
    const result = spawnSync(executable, ['--version'], {
      encoding: 'utf8',
      stdio: 'pipe',
      timeout: 5_000,
    });

    if (!result.error) {
      return executable;
    }
  }

  throw new Error(
    'Python executable was not found. Install Python or run the analyzer inside an environment with python available.',
  );
}

export function analyzeCode(code: string, language: TraceLanguage = 'python'): AnalyzedLine[] {
  if (language !== 'python') {
    throw new TypeError(`Unsupported language: ${language}. codeAnalyzer currently supports Python only.`);
  }
  if (typeof code !== 'string') {
    throw new TypeError('code must be a string');
  }
  if (code.length === 0) {
    return [];
  }
  if (code.length > 100_000) {
    throw new RangeError('code must be 100,000 characters or fewer');
  }

  const sourceLines = code.split(/\r?\n/);
  const result = spawnSync(findPythonExecutable(), ['-c', PYTHON_AST_SCRIPT], {
    input: code,
    encoding: 'utf8',
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
    },
    timeout: 10_000,
    maxBuffer: 10 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(`Failed to run the Python AST analyzer: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || 'Python AST analyzer failed');
  }

  let parsed: { error?: string; line?: number; message?: string; events?: PythonAstResult[] };
  try {
    parsed = JSON.parse(result.stdout.trim()) as typeof parsed;
  } catch {
    throw new Error('Python AST analyzer returned invalid JSON');
  }

  if (parsed.error) {
    throw new SyntaxError(
      `${parsed.error}${parsed.line ? ` at line ${parsed.line}` : ''}${parsed.message ? `: ${parsed.message}` : ''}`,
    );
  }

  return (parsed.events ?? []).map((event) => {
    const source = sourceLines[event.line - 1]?.trim() ?? '';

    return {
      line: event.line,
      endLine: event.endLine,
      source,
      type: event.type,
      ...(event.name ? { name: event.name } : {}),
      ...(event.expression ? { expression: event.expression } : {}),
      ...(event.functionName ? { functionName: event.functionName } : {}),
      ...(event.isRecursive !== undefined ? { isRecursive: event.isRecursive } : {}),
      ...(event.scope ? { scope: event.scope } : {}),
    };
  });
}
