# Developer 2: Static Code Analysis and Trace Engine

The Developer 2 module provides language-independent static trace event generation without starting or modifying the Docker execution engine.

## Input

Send a JSON POST request to `/api/trace`:

```json
{
  "executionId": "optional-client-id",
  "language": "python",
  "code": "a = 10\nb = 20\nc = a + b\nprint(c)"
}
```

- `code`: required string, maximum 100,000 characters.
- `language`: `python`, `java`, or `c`. Static analysis and trace event conversion are available for all three languages.
- `executionId`: optional string. A UUID is generated when omitted.

## Output

The response contains a `status`, `language`, `analysisMode`, JSON-serializable `events`, collected estimated `output`, and `error`.

```json
{
  "executionId": "e457...",
  "status": "completed",
  "language": "python",
  "analysisMode": "static",
  "events": [
    {
      "schemaVersion": "1.0",
      "executionId": "e457...",
      "step": 1,
      "timestamp": 1730000000000,
      "source": null,
      "eventType": "program_started",
      "data": {
        "language": "python"
      }
    },
    {
      "schemaVersion": "1.0",
      "executionId": "e457...",
      "step": 2,
      "timestamp": 1730000000001,
      "source": {
        "line": 3,
        "endLine": 3
      },
      "eventType": "variable_declared",
      "data": {
        "variable": {
          "name": "c",
          "value": 30,
          "scopeId": "<module>",
          "estimated": true
        }
      }
    },
    {
      "schemaVersion": "1.0",
      "executionId": "e457...",
      "step": 3,
      "timestamp": 1730000000002,
      "source": null,
      "eventType": "program_completed",
      "data": {
        "exitCode": 0
      }
    }
  ],
  "output": "30",
  "error": null
}
```

## Reusable modules

All Developer 2 tracing modules are separated below `backend/src/tracing/`:

- `codeAnalyzer.ts`: Python AST plus Java and C static source routing.
- `python/pythonTracer.ts`: Python runtime tracer prototype.
- `java/javaTracer.ts`: Java static source analysis and runtime tracer integration interface.
- `c/cTracer.ts`: C static source analysis and runtime tracer integration interface.
- `traceService.ts`: reusable trace orchestration independent of Express and Docker.
- `eventBuilder.ts`: shared event interfaces and static event construction.
- `index.ts`: reusable exports for the complete tracing module.

Variable values produced by static analysis are marked with `estimated: true`.
