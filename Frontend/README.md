# CodeVision Frontend

## Run locally

Start the backend from the `backend` directory:

```powershell
npm install
npm run dev
```

In a second terminal, start the frontend from the `Frontend` directory:

```powershell
npm install
npm run dev
```

The Vite development server proxies `/api` requests to `http://localhost:3000`.
The backend runs Python, Java, and C programs in Docker containers. Build the
runtime images from the `backend` directory before running code; see the
[backend setup guide](../backend/README.md).

## Production API URL

Set `VITE_API_BASE_URL` to the public backend origin before building the
frontend. See `.env.example`. This value is bundled into browser code and must
not contain credentials or secrets. Production hosting must either proxy
frontend `/api/*` requests to the backend or configure the deployment layer to
allow the frontend origin with CORS.

The application checks `GET /api/health/ready` and shows whether Docker and all
three runtime images are available. The ordinary `/api/health` endpoint is a
lightweight liveness check; readiness may take several seconds while Docker is
starting.

## Learning workflow

Choose a language-specific example from **Load example…**, edit the program,
and run it to inspect the trace. Use the timeline to step or play through the
execution and adjust playback speed. Custom test cases run sequentially and
compare output while ignoring trailing line breaks. Project saving and sharing
are not included in this release.
