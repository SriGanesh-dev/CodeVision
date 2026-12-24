import { randomUUID } from 'node:crypto';
import type { ExecutionEvent } from '../eventBuilder.js';
import { MAX_SOURCE_CODE_LENGTH } from '../../execution/executionLimits.js';

const TRACE_PREFIX = '@@VISUALIZE_TRACE:';

export interface PythonTraceProgram {
  source: string;
  marker: string;
}

export interface ParsedPythonTrace {
  events: ExecutionEvent[];
  stderr: string;
}

const TRACE_RUNNER = String.raw`
import ast
import base64
import collections
import contextlib
import json
import math
import sys
import time
import types
import traceback

TRACE_ID = __TRACE_ID__
TRACE_MARKER = __TRACE_MARKER__
USER_FILENAME = "<visualize-user-code>"
SOURCE = base64.b64decode(__SOURCE_BASE64__).decode("utf-8")
STEP = 1
ACTIVE_FRAMES = []
FRAME_STATE = {}

def emit(event_type, line=None, data=None):
    global STEP
    event = {
        "schemaVersion": "1.0",
        "executionId": TRACE_ID,
        "step": STEP,
        "timestamp": int(time.time() * 1000),
        "source": {"line": line} if line is not None else None,
        "eventType": event_type,
        "data": data or {},
    }
    STEP += 1
    sys.__stderr__.write(TRACE_MARKER + json.dumps(event, separators=(",", ":")) + "\n")
    sys.__stderr__.flush()

def encode_value(value, seen=None, depth=0):
    if seen is None:
        seen = {}
    if value is None or isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, type):
        return {"type": "special", "value": "<class {}>".format(value.__name__)}
    if isinstance(value, types.ModuleType):
        return {"type": "special", "value": "<module {}>".format(value.__name__)}
    if callable(value):
        return {"type": "special", "value": "<callable>"}
    if isinstance(value, float):
        if math.isnan(value):
            return {"type": "special", "value": "NaN"}
        if math.isinf(value):
            return {"type": "special", "value": "Infinity" if value > 0 else "-Infinity"}
        return value
    if depth >= 5:
        return {"type": "object", "properties": {"__truncated__": True}}
    if isinstance(value, (list, tuple, collections.deque, dict)):
        object_id = str(id(value))
        if object_id in seen:
            return {"type": "reference", "objectId": object_id}
        seen[object_id] = True
        if isinstance(value, (list, tuple, collections.deque)):
            return {
                "type": "array",
                "items": [encode_value(item, seen, depth + 1) for item in value],
            }
        properties = {}
        for key, item in value.items():
            if isinstance(key, (str, int, float, bool)):
                properties[str(key)] = encode_value(item, seen, depth + 1)
        return {"type": "object", "properties": properties}
    if hasattr(value, "__dict__"):
        object_id = str(id(value))
        if object_id in seen:
            return {"type": "reference", "objectId": object_id}
        seen[object_id] = True
        properties = {
            key: encode_value(item, seen, depth + 1)
            for index, (key, item) in enumerate(vars(value).items())
            if index < 100 and not key.startswith("__")
        }
        properties["__class__"] = type(value).__name__
        return {"type": "object", "properties": properties}
    return {
        "type": "object",
        "properties": {"__class__": type(value).__name__},
    }

def safe_json(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))

def traced_condition(line, expression, value):
    result = bool(value)
    emit("condition_evaluated", line, {
        "expression": expression,
        "result": result,
        "branch": "true" if result else "false",
    })
    return result

@contextlib.contextmanager
def traced_loop(line, column, loop_type):
    frame = sys._getframe(2)
    loop_id = "{}:{}:{}".format(id(frame), line, column)
    emit("loop_started", line, {"loopId": loop_id, "loopType": loop_type})
    try:
        yield loop_id
    finally:
        state = FRAME_STATE.get(id(frame), {})
        count = state.get("loops", {}).get(loop_id, 0)
        emit("loop_ended", line, {"loopId": loop_id, "totalIterations": count})

def loop_iteration(line, column):
    frame = sys._getframe(1)
    loop_id = "{}:{}:{}".format(id(frame), line, column)
    state = FRAME_STATE.setdefault(id(frame), {"locals": {}, "last_line": None, "loops": {}})
    count = state.setdefault("loops", {}).get(loop_id, 0) + 1
    state["loops"][loop_id] = count
    emit("loop_iteration", line, {"loopId": loop_id, "iteration": count})

def snapshot_frame_variables(frame, line):
    frame_id = id(frame)
    scope_id = "<module>" if frame.f_code.co_name == "<module>" else "frame:{}:{}".format(TRACE_ID, frame_id)
    state = FRAME_STATE.setdefault(frame_id, {"locals": {}, "last_line": None, "loops": {}})
    previous_locals = state.get("locals", {})
    current_locals = {
        name: encode_value(value)
        for name, value in frame.f_locals.items()
        if not name.startswith("__visualize_trace_") and not name.startswith("__")
        and not isinstance(value, (type, types.ModuleType)) and not callable(value)
    }
    change_line = state.get("last_line") or line
    for name, value in current_locals.items():
        if name not in previous_locals:
            emit("variable_declared", change_line, {
                "variable": {
                    "name": name,
                    "value": value,
                    "scopeId": scope_id,
                }
            })
        elif safe_json(previous_locals[name]) != safe_json(value):
            emit("variable_updated", change_line, {
                "variable": {
                    "name": name,
                    "value": value,
                    "previousValue": previous_locals[name],
                    "scopeId": scope_id,
                }
            })
    state["locals"] = current_locals

class Instrumenter(ast.NodeTransformer):
    def visit_If(self, node):
        node = self.generic_visit(node)
        expression = ast.unparse(node.test)
        node.test = ast.copy_location(
            ast.Call(
                func=ast.Name(id=__CONDITION_HELPER__, ctx=ast.Load()),
                args=[ast.Constant(node.lineno), ast.Constant(expression), node.test],
                keywords=[],
            ),
            node.test,
        )
        return node

    def visit_While(self, node):
        node = self.generic_visit(node)
        expression = ast.unparse(node.test)
        node.test = ast.copy_location(
            ast.Call(
                func=ast.Name(id=__CONDITION_HELPER__, ctx=ast.Load()),
                args=[ast.Constant(node.lineno), ast.Constant(expression), node.test],
                keywords=[],
            ),
            node.test,
        )
        return self.wrap_loop(node, "while")

    def visit_For(self, node):
        node = self.generic_visit(node)
        return self.wrap_loop(node, "for")

    def visit_AsyncFor(self, node):
        node = self.generic_visit(node)
        return self.wrap_loop(node, "for")

    def wrap_loop(self, node, loop_type):
        line = node.lineno
        column = node.col_offset
        node.body.insert(
            0,
            ast.copy_location(
                ast.Expr(
                    value=ast.Call(
                        func=ast.Name(id=__ITERATION_HELPER__, ctx=ast.Load()),
                        args=[ast.Constant(line), ast.Constant(column)],
                        keywords=[],
                    )
                ),
                node,
            ),
        )
        wrapper = ast.With(
            items=[
                ast.withitem(
                    context_expr=ast.Call(
                        func=ast.Name(id=__LOOP_HELPER__, ctx=ast.Load()),
                        args=[ast.Constant(line), ast.Constant(column), ast.Constant(loop_type)],
                        keywords=[],
                    )
                )
            ],
            body=[node],
            type_comment=None,
        )
        return ast.copy_location(wrapper, node)

class TraceOutput:
    def __init__(self, stream):
        self.stream = stream

    def write(self, text):
        if text:
            emit("output", None, {"stream": "stdout", "text": text})
        return self.stream.write(text)

    def flush(self):
        return self.stream.flush()

    def __getattr__(self, name):
        return getattr(self.stream, name)

def trace(frame, event, arg):
    if frame.f_code.co_filename != USER_FILENAME:
        return None

    frame_id = id(frame)
    function_name = frame.f_code.co_name
    line = frame.f_lineno

    if event == "call":
        if function_name != "<module>":
            argument_count = frame.f_code.co_argcount + frame.f_code.co_kwonlyargcount
            argument_names = frame.f_code.co_varnames[:argument_count]
            arguments = {
                name: encode_value(frame.f_locals[name])
                for name in argument_names
                if name in frame.f_locals
            }
            recursive = any(item["functionName"] == function_name for item in ACTIVE_FRAMES)
            call_line = frame.f_back.f_lineno if frame.f_back else line
            frame_data = {
                "frameId": "frame:{}:{}".format(TRACE_ID, frame_id),
                "functionName": function_name,
                "arguments": arguments,
                "callLine": call_line,
            }
            ACTIVE_FRAMES.append(frame_data)
            emit("function_called", call_line, {"frame": frame_data})
            state = FRAME_STATE.setdefault(frame_id, {"locals": {}, "last_line": line, "loops": {}})
        else:
            state = FRAME_STATE.setdefault(frame_id, {"locals": {}, "last_line": None, "loops": {}})
        return trace

    state = FRAME_STATE.setdefault(frame_id, {"locals": {}, "last_line": None, "loops": {}})

    if event == "line":
        snapshot_frame_variables(frame, line)
        state["last_line"] = line
        emit("line_executed", line, {"code": linecache.getline(USER_FILENAME, line).rstrip("\n")})
        return trace

    if event == "return":
        snapshot_frame_variables(frame, line)
        if function_name != "<module>":
            active = next((item for item in reversed(ACTIVE_FRAMES) if item["frameId"] == "frame:{}:{}".format(TRACE_ID, frame_id)), None)
            if active is not None:
                emit("function_returned", line, {
                    "frameId": active["frameId"],
                    "functionName": function_name,
                    "returnValue": encode_value(arg),
                })
                ACTIVE_FRAMES.remove(active)
        FRAME_STATE.pop(frame_id, None)
        return trace

    return trace

import linecache
linecache.cache[USER_FILENAME] = (len(SOURCE), None, SOURCE.splitlines(True), USER_FILENAME)

emit("program_started", None, {"language": "python"})
namespace = {
    "__name__": "__main__",
    __CONDITION_HELPER__: traced_condition,
    __LOOP_HELPER__: traced_loop,
    __ITERATION_HELPER__: loop_iteration,
}

try:
    parsed = ast.parse(SOURCE, filename=USER_FILENAME)
    instrumented = Instrumenter().visit(parsed)
    ast.fix_missing_locations(instrumented)
    sys.stdout = TraceOutput(sys.stdout)
    sys.settrace(trace)
    exec(compile(instrumented, USER_FILENAME, "exec"), namespace, namespace)
    sys.settrace(None)
    emit("program_completed", None, {"exitCode": 0})
except BaseException as error:
    sys.settrace(None)
    emit("error", getattr(error, "lineno", None), {
        "errorType": type(error).__name__,
        "message": str(error),
        "traceback": traceback.format_exc(),
    })
    raise
finally:
    sys.settrace(None)
`;

const allowedEventTypes = new Set([
  'program_started',
  'program_completed',
  'line_executed',
  'variable_declared',
  'variable_updated',
  'condition_evaluated',
  'loop_started',
  'loop_iteration',
  'loop_ended',
  'function_called',
  'function_returned',
  'output',
  'error',
]);

export function createPythonTraceProgram(
  code: string,
  executionId: string,
): PythonTraceProgram {
  if (typeof code !== 'string' || code.length === 0) {
    throw new TypeError('code must be a non-empty string');
  }
  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    throw new RangeError(`code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer`);
  }
  if (!executionId.trim()) {
    throw new TypeError('executionId must be a non-empty string');
  }

  const token = randomUUID().replace(/-/g, '');
  const helperPrefix = `__visualize_trace_${token}_`;
  const marker = `${TRACE_PREFIX}${token}@@`;
  const replacements: Record<string, string> = {
    __TRACE_ID__: JSON.stringify(executionId),
    __TRACE_MARKER__: JSON.stringify(marker),
    __SOURCE_BASE64__: JSON.stringify(Buffer.from(code, 'utf8').toString('base64')),
    __CONDITION_HELPER__: JSON.stringify(`${helperPrefix}condition`),
    __LOOP_HELPER__: JSON.stringify(`${helperPrefix}loop`),
    __ITERATION_HELPER__: JSON.stringify(`${helperPrefix}iteration`),
  };

  let source = TRACE_RUNNER;
  for (const [placeholder, value] of Object.entries(replacements)) {
    source = source.replaceAll(placeholder, value);
  }

  return { source, marker };
}

export function parsePythonTraceOutput(
  stderr: string,
  marker: string,
  executionId: string,
): ParsedPythonTrace {
  const events: ExecutionEvent[] = [];
  const remainingLines: string[] = [];

  for (const line of stderr.split(/\r?\n/)) {
    if (!line.startsWith(marker)) {
      remainingLines.push(line);
      continue;
    }

    const rawEvent = line.slice(marker.length);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawEvent);
    } catch {
      throw new Error('Python tracer emitted an invalid JSON event');
    }

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('schemaVersion' in parsed) ||
      parsed.schemaVersion !== '1.0' ||
      !('executionId' in parsed) ||
      parsed.executionId !== executionId ||
      !('eventType' in parsed) ||
      typeof parsed.eventType !== 'string' ||
      !allowedEventTypes.has(parsed.eventType) ||
      !('step' in parsed) ||
      typeof parsed.step !== 'number'
    ) {
      throw new Error('Python tracer emitted an event that does not match the shared schema');
    }

    events.push(parsed as ExecutionEvent);
  }

  return {
    events,
    stderr: remainingLines.join('\n'),
  };
}
