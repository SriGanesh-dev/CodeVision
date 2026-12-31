import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { Express } from "express";

import {
  MAX_REQUEST_BODY_BYTES,
  MAX_SOURCE_CODE_LENGTH,
  MAX_STDIN_LENGTH,
} from "./execution/executionLimits.js";

let origin = "";
let app: Express;
let server: ReturnType<Express["listen"]>;
let testDataDirectory = "";
let previousDataDirectory: string | undefined;

before(async () => {
  previousDataDirectory = process.env.CODEVISION_DATA_DIR;
  testDataDirectory = await mkdtemp(path.join(tmpdir(), "codevision-auth-test-"));
  process.env.CODEVISION_DATA_DIR = testDataDirectory;
  app = (await import("./app.js")).default;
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
  if (previousDataDirectory === undefined) {
    delete process.env.CODEVISION_DATA_DIR;
  } else {
    process.env.CODEVISION_DATA_DIR = previousDataDirectory;
  }
  await rm(testDataDirectory, { recursive: true, force: true });
});

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${origin}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("auth routes register, sign in, and return the current user", async () => {
  const credentials = {
    name: "Test User",
    email: "auth-route-test@example.test",
    password: "test-password-123",
  };
  const registerResponse = await postJson("/api/auth/register", credentials);
  assert.equal(registerResponse.status, 201);
  const registered = (await registerResponse.json()) as {
    token: string;
    user: { id: string; name: string; email: string };
  };
  assert.ok(registered.token);
  assert.equal(registered.user.name, credentials.name);
  assert.equal(registered.user.email, credentials.email);

  const loginResponse = await postJson("/api/auth/login", {
    email: credentials.email,
    password: credentials.password,
  });
  assert.equal(loginResponse.status, 200);
  const loggedIn = (await loginResponse.json()) as { token: string };
  assert.ok(loggedIn.token);

  const meResponse = await fetch(`${origin}/api/auth/me`, {
    headers: { Authorization: `Bearer ${loggedIn.token}` },
  });
  assert.equal(meResponse.status, 200);
  assert.deepEqual((await meResponse.json()).user, registered.user);
});

test("auth routes return JSON validation and duplicate-account errors", async () => {
  const invalidResponse = await postJson("/api/auth/register", {});
  assert.equal(invalidResponse.status, 400);
  assert.match((await invalidResponse.json()).error, /Display name/);

  const credentials = {
    name: "Test User",
    email: "duplicate-test@example.test",
    password: "test-password-123",
  };
  assert.equal((await postJson("/api/auth/register", credentials)).status, 201);
  const duplicateResponse = await postJson("/api/auth/register", credentials);
  assert.equal(duplicateResponse.status, 409);
  assert.match((await duplicateResponse.json()).error, /already exists/);
});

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
