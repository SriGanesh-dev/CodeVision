import assert from "node:assert/strict";
import { once } from "node:events";
import test, { after, before } from "node:test";

import app from "./app.js";
import {
  MAX_REQUEST_BODY_BYTES,
  MAX_SOURCE_CODE_LENGTH,
  MAX_STDIN_LENGTH,
} from "./execution/executionLimits.js";

let origin = "";
let server: ReturnType<typeof app.listen>;

before(async () => {
  server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  origin = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${origin}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("trace rejects source longer than the shared limit", async () => {
  const response = await postJson("/api/trace", {
    language: "java",
    code: "x".repeat(MAX_SOURCE_CODE_LENGTH + 1),
  });
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /characters or fewer/);
});

test("execution rejects source and stdin beyond shared limits", async () => {
  const sourceResponse = await postJson("/api/execute", {
    code: "x".repeat(MAX_SOURCE_CODE_LENGTH + 1),
  });
  assert.equal(sourceResponse.status, 413);

  const stdinResponse = await postJson("/api/execute", {
    code: "print(input())",
    input: "x".repeat(MAX_STDIN_LENGTH + 1),
  });
  assert.equal(stdinResponse.status, 400);
  assert.match((await stdinResponse.json()).message, /Input must be/);
});

test("JSON parser returns consistent client errors", async () => {
  const malformed = await fetch(`${origin}/api/trace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  });
  assert.equal(malformed.status, 400);
  assert.match((await malformed.json()).error, /valid JSON/);

  const tooLarge = await fetch(`${origin}/api/trace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: "x".repeat(MAX_REQUEST_BODY_BYTES) }),
  });
  assert.equal(tooLarge.status, 413);
  assert.match((await tooLarge.json()).error, /maximum allowed size/);
});

test("trace stop endpoint reports unknown execution IDs", async () => {
  const response = await fetch(
    `${origin}/api/trace/not-a-running-trace/stop`,
    { method: "POST" },
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "Trace is not running.");
});

test("runtime readiness reports Docker and required image status", async () => {
  const response = await fetch(`${origin}/api/health/ready`);
  assert.ok(response.status === 200 || response.status === 503);
  const payload = await response.json();
  assert.equal(payload.status, response.status === 200 ? "ready" : "not_ready");
  assert.equal(typeof payload.dockerAvailable, "boolean");
  assert.equal(typeof payload.images.python, "boolean");
  assert.equal(typeof payload.images.java, "boolean");
  assert.equal(typeof payload.images.c, "boolean");
});
