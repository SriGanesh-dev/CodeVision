import com.sun.jdi.ArrayReference;
import com.sun.jdi.BooleanValue;
import com.sun.jdi.ByteValue;
import com.sun.jdi.CharValue;
import com.sun.jdi.DoubleValue;
import com.sun.jdi.Field;
import com.sun.jdi.FloatValue;
import com.sun.jdi.IntegerValue;
import com.sun.jdi.LocalVariable;
import com.sun.jdi.LongValue;
import com.sun.jdi.Method;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.PrimitiveValue;
import com.sun.jdi.ShortValue;
import com.sun.jdi.StringReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.Value;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.VMDisconnectedException;
import com.sun.jdi.connect.Connector;
import com.sun.jdi.connect.LaunchingConnector;
import com.sun.jdi.event.ClassPrepareEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.EventIterator;
import com.sun.jdi.event.EventQueue;
import com.sun.jdi.event.ExceptionEvent;
import com.sun.jdi.event.MethodEntryEvent;
import com.sun.jdi.event.StepEvent;
import com.sun.jdi.event.VMDeathEvent;
import com.sun.jdi.event.VMStartEvent;
import com.sun.jdi.request.ClassPrepareRequest;
import com.sun.jdi.request.ExceptionRequest;
import com.sun.jdi.request.EventRequestManager;
import com.sun.jdi.request.MethodEntryRequest;
import com.sun.jdi.request.StepRequest;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;

public final class JavaTraceDriver {
    private static String marker;
    private static String executionId;
    private static String sourceName;
    private static List<String> sourceLines;
    private static int step = 1;
    private static final Map<String, Map<String, String>> previousVariables = new HashMap<>();

    public static void main(String[] args) throws Exception {
        Properties config = new Properties();
        try (InputStream input = Files.newInputStream(Path.of("/workspace/trace.properties"))) {
            config.load(input);
        }
        marker = decode(config.getProperty("marker", ""));
        executionId = decode(config.getProperty("executionId", ""));
        sourceName = decode(config.getProperty("sourceName", ""));
        sourceLines = List.of(decode(config.getProperty("source", "")).split("\\R", -1));
        String mainClass = decode(config.getProperty("mainClass", ""));
        String inputText = decode(config.getProperty("input", ""));
        emit("program_started", null, "{\"language\":\"java\"}");

        LaunchingConnector connector = BootstrapConnector.create();
        Map<String, Connector.Argument> arguments = connector.defaultArguments();
        arguments.get("main").setValue(mainClass);
        Connector.Argument options = arguments.get("options");
        if (options != null) options.setValue("-cp /tmp/classes");
        Connector.Argument suspend = arguments.get("suspend");
        if (suspend != null) suspend.setValue("true");

        VirtualMachine vm = connector.launch(arguments);
        Thread stdout = forward(vm.process().getInputStream(), System.out);
        Thread stderr = forward(vm.process().getErrorStream(), System.err);
        Thread stdin = forwardInput(vm.process().getOutputStream(), inputText);
        EventRequestManager requests = vm.eventRequestManager();
        ClassPrepareRequest prepare = requests.createClassPrepareRequest();
        prepare.addClassFilter(mainClass);
        prepare.enable();
        ExceptionRequest exceptions = requests.createExceptionRequest(null, false, true);
        exceptions.setSuspendPolicy(ExceptionRequest.SUSPEND_EVENT_THREAD);
        exceptions.enable();
        vm.resume();

        boolean completed = false;
        EventQueue queue = vm.eventQueue();
        while (!completed) {
            try {
                com.sun.jdi.event.EventSet eventSet = queue.remove(1_000);
                if (eventSet == null) continue;
                EventIterator iterator = eventSet.eventIterator();
                while (iterator.hasNext()) {
                    Event event = iterator.nextEvent();
                    if (event instanceof VMStartEvent) {
                        continue;
                    }
                    if (event instanceof ClassPrepareEvent prepared) {
                        MethodEntryRequest entry = requests.createMethodEntryRequest();
                        entry.addClassFilter(prepared.referenceType());
                        entry.enable();
                        prepare.disable();
                    } else if (event instanceof MethodEntryEvent entered) {
                        Method method = entered.method();
                        if (method.name().equals("main") && method.isStatic()) {
                            MethodEntryRequest entry = (MethodEntryRequest) entered.request();
                            entry.disable();
                            StepRequest lineStep = requests.createStepRequest(
                                    entered.thread(),
                                    StepRequest.STEP_LINE,
                                    StepRequest.STEP_INTO);
                            lineStep.addClassExclusionFilter("java.*");
                            lineStep.addClassExclusionFilter("javax.*");
                            lineStep.addClassExclusionFilter("jdk.*");
                            lineStep.addClassExclusionFilter("sun.*");
                            lineStep.enable();
                        }
                    } else if (event instanceof StepEvent lineStep) {
                        capture(lineStep);
                    } else if (event instanceof ExceptionEvent thrown) {
                        String message = thrown.exception().referenceType().name();
                        emit("error", lineNumber(thrown.location()), "{\"errorType\":\"JavaException\",\"message\":" + quote(message) + "}");
                    } else if (event instanceof VMDeathEvent) {
                        completed = true;
                    }
                }
                eventSet.resume();
            } catch (VMDisconnectedException disconnected) {
                completed = true;
            }
        }

        int exitCode = vm.process().waitFor();
        stdout.join(1_000);
        stderr.join(1_000);
        stdin.join(1_000);
        if (exitCode == 0) {
            emit("program_completed", null, "{\"exitCode\":0}");
        } else {
            emit("error", null, "{\"errorType\":\"JavaExit\",\"message\":" + quote("Java exited with code " + exitCode) + "}");
            System.exit(exitCode);
        }
    }

    private static void capture(StepEvent event) {
        int line = lineNumber(event.location());
        if (line < 1 || line > sourceLines.size()) return;
        try {
            if (!event.location().sourceName().equals(sourceName)) return;
        } catch (Exception missingSource) {
            return;
        }
        emit("line_executed", line, "{\"code\":" + quote(sourceLines.get(line - 1)) + "}");

        int frameDepth;
        try {
            frameDepth = event.thread().frameCount();
        } catch (Exception unavailableDepth) {
            return;
        }
        String scope = event.thread().uniqueID() + ":" + frameDepth + ":" +
                event.location().declaringType().name() + "." + event.location().method().name();
        Map<String, String> current = new LinkedHashMap<>();
        try {
            for (LocalVariable local : event.thread().frame(0).visibleVariables()) {
                Value value = event.thread().frame(0).getValue(local);
                current.put(local.name(), encode(value, new HashSet<>(), 0));
            }
        } catch (Exception unavailableLocals) {
            current.clear();
        }
        Map<String, String> previous = previousVariables.put(scope, current);
        for (Map.Entry<String, String> variable : current.entrySet()) {
            String before = previous == null ? null : previous.get(variable.getKey());
            if (variable.getValue().equals(before)) continue;
            String type = previous == null || before == null ? "variable_declared" : "variable_updated";
            String data = "{\"variable\":{\"name\":" + quote(variable.getKey()) +
                    ",\"value\":" + variable.getValue() +
                    ",\"scopeId\":" + quote(scope) + "}}";
            emit(type, line, data);
        }
    }

    private static int lineNumber(com.sun.jdi.Location location) {
        try {
            return location.lineNumber();
        } catch (Exception unavailable) {
            return -1;
        }
    }

    private static String encode(Value value, Set<Long> seen, int depth) {
        if (value == null) return "null";
        if (value instanceof StringReference string) return quote(string.value());
        if (value instanceof BooleanValue bool) return Boolean.toString(bool.value());
        if (value instanceof CharValue character) return quote(Character.toString(character.value()));
        if (value instanceof ByteValue || value instanceof ShortValue || value instanceof IntegerValue || value instanceof LongValue) {
            return value.toString();
        }
        if (value instanceof FloatValue || value instanceof DoubleValue) {
            double number = ((PrimitiveValue) value).doubleValue();
            return Double.isFinite(number) ? Double.toString(number) : "{\"type\":\"special\",\"value\":\"NaN\"}";
        }
        if (depth >= 5) return "{\"type\":\"object\",\"properties\":{\"__truncated__\":true}}";
        if (value instanceof ArrayReference array) {
            List<String> items = new ArrayList<>();
            int size = Math.min(array.length(), 100);
            for (int index = 0; index < size; index++) {
                items.add(encode(array.getValue(index), seen, depth + 1));
            }
            return "{\"type\":\"array\",\"items\":[" + String.join(",", items) + "]}";
        }
        if (!(value instanceof ObjectReference object)) return quote(value.toString());
        long id = object.uniqueID();
        if (!seen.add(id)) return "{\"type\":\"reference\",\"objectId\":" + quote(Long.toString(id)) + "}";

        Map<String, String> properties = new LinkedHashMap<>();
        try {
            List<Field> fields = object.referenceType().allFields();
            Map<Field, Value> fieldValues = object.getValues(fields);
            int count = 0;
            for (Field field : fields) {
                if (field.isStatic() || field.isSynthetic() || count >= 100) continue;
                Value fieldValue = fieldValues.get(field);
                if (fieldValue == null) continue;
                properties.put(field.name(), encode(fieldValue, seen, depth + 1));
                count++;
            }
            properties.put("__class__", quote(object.referenceType().name()));
        } catch (Exception unavailableFields) {
            properties.put("__class__", quote(object.referenceType().name()));
        }
        List<String> encoded = new ArrayList<>();
        for (Map.Entry<String, String> property : properties.entrySet()) {
            encoded.add(quote(property.getKey()) + ":" + property.getValue());
        }
        return "{\"type\":\"object\",\"properties\":{" + String.join(",", encoded) + "}}";
    }

    private static String quote(String value) {
        StringBuilder result = new StringBuilder("\"");
        for (int index = 0; index < value.length(); index++) {
            char character = value.charAt(index);
            switch (character) {
                case '"': result.append("\\\""); break;
                case '\\': result.append("\\\\"); break;
                case '\n': result.append("\\n"); break;
                case '\r': result.append("\\r"); break;
                case '\t': result.append("\\t"); break;
                default:
                    if (character < 0x20) result.append(String.format("\\u%04x", (int) character));
                    else result.append(character);
            }
        }
        return result.append('"').toString();
    }

    private static void emit(String eventType, Integer line, String data) {
        String source = line == null || line < 1 ? "null" : "{\"line\":" + line + "}";
        String event = "{\"schemaVersion\":\"1.0\",\"executionId\":" + quote(executionId) +
                ",\"step\":" + step++ + ",\"timestamp\":" + System.currentTimeMillis() +
                ",\"source\":" + source + ",\"eventType\":" + quote(eventType) +
                ",\"data\":" + data + "}";
        System.err.println(marker + event);
        System.err.flush();
    }

    private static String decode(String value) {
        return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
    }

    private static Thread forward(InputStream source, java.io.PrintStream target) {
        Thread thread = new Thread(() -> {
            try (source) {
                source.transferTo(target);
                target.flush();
            } catch (Exception error) {
                System.err.println("Could not read Java execution output: " + error.getMessage());
            }
        });
        thread.setDaemon(true);
        thread.start();
        return thread;
    }

    private static Thread forwardInput(java.io.OutputStream target, String input) {
        Thread thread = new Thread(() -> {
            try (target) {
                target.write(input.getBytes(StandardCharsets.UTF_8));
                target.flush();
            } catch (Exception error) {
                System.err.println("Could not send Java program input: " + error.getMessage());
            }
        });
        thread.setDaemon(true);
        thread.start();
        return thread;
    }

    private static final class BootstrapConnector {
        static LaunchingConnector create() {
            return com.sun.jdi.Bootstrap.virtualMachineManager().defaultConnector();
        }
    }
}
