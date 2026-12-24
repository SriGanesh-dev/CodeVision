

The `/api/trace` endpoint compiles and executes Java and C in isolated Docker
containers and returns runtime line/variable events. Python tracing uses the
existing isolated Python container. Java and C accept optional standard input
through the `input` request field.

Build all three runner images from the `backend` directory:

```powershell
docker build -f Dockerfile.python -t visualize-python .
docker build -f Dockerfile.java -t visualize-java .
docker build -f Dockerfile.c -t visualize-c .
```

Send a JSON POST request to `/api/trace`:

```json
{
  "executionId": "optional-client-id",
  "language": "python",
  "input": "",
  "code": "a = 10\nb = 20\nc = a + b\nprint(c)"
}
```

Check backend liveness with `GET /api/health`. Check Docker and all required
runtime images with `GET /api/health/ready`; it returns `200` when ready and
`503` with Docker/image availability details otherwise.

- `code`: required string, maximum 100,000 characters.
- `language`: `python`, `java`, or `c`; all three return runtime traces.
- `input`: optional standard input, maximum 10,000 characters.
- `executionId`: optional string. A UUID is generated when omitted.

## Output

The response contains a `status`, `language`, `analysisMode`, JSON-serializable
`events`, `output`, and `error`. Runtime variable values and repeated loop
iterations reflect actual execution.

```json
{
  "executionId": "e457...",
  "status": "completed",
  "language": "python",
  "analysisMode": "runtime",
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
          "scopeId": "<module>"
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
- `python/pythonTracer.ts`: Python runtime tracer instrumentation.
- `java/javaTracer.ts`: Java source validation and trace-event parsing.
- `c/cTracer.ts`: C source validation and trace-event parsing.
- `traceService.ts`: reusable trace orchestration independent of Express and Docker.
- `runtimeTraceService.ts`: Python runtime trace orchestration through the Docker runner.
- `compiledRuntimeTraceService.ts`: Java/C compile, runtime trace and cancellation orchestration.
- `eventBuilder.ts`: shared event interfaces and static event construction.
- `index.ts`: reusable exports for the complete tracing module.

Java tracing uses JDI line stepping. C tracing uses GDB line stepping; the C
container adds `SYS_PTRACE` while retaining Docker's default seccomp profile.
All compiled code runs without network access, as a non-root user, with
read-only source mounts and CPU, memory, process, time, and output limits.

## Limits and execution scheduling

The backend applies these shared limits:

| Limit | Default |
| --- | ---: |
| JSON request body | 512 KiB |
| Source code | 100,000 characters |
| Standard input | 10,000 characters |
| Direct execution stdout | 20,000 UTF-8 bytes |
| Direct execution stderr | 20,000 UTF-8 bytes |
| Runtime trace stdout/stderr streams | 1,000,000 UTF-8 bytes each |

Python execution uses an in-memory FIFO scheduler with these defaults:

| Environment variable | Default |
| --- | ---: |
| `MAX_CONCURRENT_EXECUTIONS` | `3` |
| `MAX_QUEUED_EXECUTIONS` | `20` |
| `MAX_QUEUE_WAIT_MS` | `60000` |

The scheduler validates these values at backend startup. A full queue returns
HTTP `429`; an accepted queued execution returns status `queued`. Queued jobs
expire with an error after the configured wait and can be canceled using the
existing stop endpoint. Traces submitted to `/api/trace` use this same capacity
and FIFO queue; a full trace queue returns HTTP `429`, and an expired trace
wait returns HTTP `503`. The frontend can stop active or queued traces through
`POST /api/trace/:id/stop`. Scheduler state is single-instance and in-memory:
queued/running session state is not shared between backend instances and is
lost when the process restarts.

Python source files are mounted read-only into isolated containers. The
temporary directory grants traversal but not listing permissions so the
container's non-root UID `10001` can read the source file. Docker availability
and image availability can be checked with `docker info` and
`docker image inspect visualize-python`.

## Frontend API configuration and deployment

The Vite development server proxies `/api` to `http://localhost:3000`.
Production builds can set `VITE_API_BASE_URL` (see `Frontend/.env.example`) to
the public backend origin. This value is bundled into browser code and must
never contain secrets.

The backend listens on port `3000` by default; set `PORT` to a valid port when
deploying behind a reverse proxy.

For same-origin production hosting, configure a reverse proxy to serve the
frontend and forward `/api/*` to the backend. For a separate frontend and
backend origin, configure the backend's deployment layer to allow the frontend
origin with CORS and set `VITE_API_BASE_URL` to that backend origin. The
backend currently does not serve the built frontend or configure CORS itself.
