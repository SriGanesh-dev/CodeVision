import json
import os
import re
import threading
import time
import tty

import pty

import gdb

with open("/workspace/trace-config.json", encoding="utf-8") as config_file:
    config = json.load(config_file)

execution_id = config["executionId"]
marker = config["marker"]
source_name = os.path.basename(config["sourceName"])
source_lines = config["source"].splitlines()
step_number = 1
previous = {}
declaration_lines = {}
declaration_pattern = re.compile(
    r"(?:^|[;({])\s*(?:(?:const|volatile|register|static|extern|unsigned|signed|long|short)\s+)*"
    r"(?:struct\s+[A-Za-z_]\w*|[A-Za-z_]\w*(?:\s*\*+)?)\s+"
    r"([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?==|;|,|\))"
)
for line_number, source_line in enumerate(source_lines, start=1):
    for declaration in declaration_pattern.finditer(source_line):
        declaration_lines.setdefault(declaration.group(1), []).append(line_number)
terminal_master, terminal_slave = pty.openpty()
tty.setraw(terminal_slave)
gdb.execute("set inferior-tty " + os.ttyname(terminal_slave), to_string=True)
os.set_blocking(terminal_master, False)


def feed_stdin():
    input_bytes = config.get("input", "").encode("utf-8")
    while input_bytes:
        try:
            written = os.write(terminal_master, input_bytes)
            input_bytes = input_bytes[written:]
        except OSError:
            return


def drain_output():
    while True:
        try:
            output = os.read(terminal_master, 4096)
        except BlockingIOError:
            return
        except OSError:
            return
        if not output:
            return
        emit("output", None, {"stream": "stdout", "text": output.decode("utf-8", "replace")})


def emit(event_type, line, data):
    global step_number
    event = {
        "schemaVersion": "1.0",
        "executionId": execution_id,
        "step": step_number,
        "timestamp": int(time.time() * 1000),
        "source": {"line": line} if line and line > 0 else None,
        "eventType": event_type,
        "data": data,
    }
    step_number += 1
    gdb.write(marker + json.dumps(event, separators=(",", ":")) + "\n", gdb.STDERR)
    gdb.flush(gdb.STDERR)


def encode(value, seen=None, depth=0):
    if seen is None:
        seen = set()
    if value is None:
        return None
    value_type = value.type.strip_typedefs()
    code = value_type.code
    if code == gdb.TYPE_CODE_BOOL:
        return bool(int(value))
    if code == gdb.TYPE_CODE_INT or code == gdb.TYPE_CODE_ENUM:
        return int(value)
    if code == gdb.TYPE_CODE_FLT:
        number = float(value.cast(gdb.lookup_type("double")))
        return number if number == number and abs(number) != float("inf") else {
            "type": "special",
            "value": "NaN" if number != number else ("Infinity" if number > 0 else "-Infinity"),
        }
    if depth >= 5:
        return {"type": "object", "properties": {"__truncated__": True}}
    if code == gdb.TYPE_CODE_ARRAY:
        target = value_type.target().strip_typedefs()
        if target.code == gdb.TYPE_CODE_INT and target.name in ("char", "signed char", "unsigned char"):
            try:
                return value.string(errors="replace", length=512)
            except gdb.error:
                pass
        size = min(int(value_type.sizeof // max(target.sizeof, 1)), 100)
        return {
            "type": "array",
            "items": [encode(value[index], seen, depth + 1) for index in range(size)],
        }
    if code == gdb.TYPE_CODE_PTR:
        address = int(value)
        if address == 0:
            return None
        target = value_type.target().strip_typedefs()
        if target.code == gdb.TYPE_CODE_INT and target.name in ("char", "signed char", "unsigned char"):
            try:
                return value.string(errors="replace", length=512)
            except gdb.error:
                pass
        object_id = format(address, "x")
        if object_id in seen:
            return {"type": "reference", "objectId": object_id}
        seen.add(object_id)
        try:
            return encode(value.dereference(), seen, depth + 1)
        except gdb.error:
            return {"type": "reference", "objectId": object_id}
    if code in (gdb.TYPE_CODE_STRUCT, gdb.TYPE_CODE_UNION):
        properties = {"__class__": value_type.name or "struct"}
        for index, field in enumerate(value_type.fields()):
            if index >= 100 or field.name is None:
                continue
            try:
                properties[field.name] = encode(value[field], seen, depth + 1)
            except gdb.error:
                continue
        return {"type": "object", "properties": properties}
    return str(value)


def capture(include_variables=True):
    frame = gdb.selected_frame()
    sal = frame.find_sal()
    if not sal or not sal.symtab or sal.line < 1:
        return
    if os.path.basename(sal.symtab.fullname()) != source_name:
        return
    line = sal.line
    code = source_lines[line - 1] if line <= len(source_lines) else ""
    emit("line_executed", line, {"code": code})
    if not include_variables:
        return

    scope_parts = []
    current = frame
    while current is not None:
        scope_parts.append(current.name() or "frame")
        current = current.older()
    scope_id = ":".join(scope_parts)
    values = {}
    block = frame.block()
    while block is not None and not block.is_global:
        for symbol in block:
            if not symbol.is_variable or not symbol.name:
                continue
            declarations = declaration_lines.get(symbol.name, [])
            visible_declarations = [declared_line for declared_line in declarations if declared_line <= sal.line]
            if declarations and (
                not visible_declarations or max(visible_declarations) == sal.line
            ):
                continue
            try:
                values[symbol.name] = encode(frame.read_var(symbol))
            except (gdb.error, RuntimeError):
                continue
        block = block.superblock

    before = previous.get(scope_id, {})
    for name, value in values.items():
        serialized = json.dumps(value, sort_keys=True, separators=(",", ":"))
        if before.get(name) == serialized:
            continue
        emit(
            "variable_updated" if name in before else "variable_declared",
            line,
            {"variable": {"name": name, "value": value, "scopeId": scope_id}},
        )
        before[name] = serialized
    previous[scope_id] = before


gdb.execute("set pagination off", to_string=True)
gdb.execute("set confirm off", to_string=True)
gdb.execute("set print elements 100", to_string=True)
gdb.execute("set print pretty off", to_string=True)
emit("program_started", None, {"language": "c"})

try:
    gdb.execute("start", to_string=True)
    threading.Thread(target=feed_stdin, daemon=True).start()
    capture(False)
    drain_output()
    for _ in range(10_000):
        try:
            gdb.execute("step", to_string=True)
        except gdb.error:
            break
        drain_output()
        inferior = gdb.selected_inferior()
        if not inferior or inferior.pid == 0:
            break
        capture()
    info = gdb.execute("info program", to_string=True)
    if "exited normally" in info or "not being run" in info:
        emit("program_completed", None, {"exitCode": 0})
    else:
        match = re.search(r"exited with code (\d+)", info)
        if match:
            exit_code = int(match.group(1))
            if exit_code == 0:
                emit("program_completed", None, {"exitCode": 0})
            else:
                emit("error", None, {"errorType": "CExit", "message": "Program exited with code " + str(exit_code)})
        else:
            emit("error", None, {"errorType": "CRuntimeError", "message": info.strip() or "C execution stopped unexpectedly."})
except gdb.error as error:
    emit("error", None, {"errorType": "CRuntimeError", "message": str(error)})
