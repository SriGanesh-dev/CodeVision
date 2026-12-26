import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

type StoredUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
};

const dataDirectory = path.resolve(process.cwd(), 'data');
const usersFile = path.join(dataDirectory, 'users.json');
const users = new Map<string, StoredUser>();
const secret =
  process.env.JWT_SECRET ||
  process.env.JWS_SECRET ||
  crypto.randomBytes(48).toString('base64url');

if (!process.env.JWT_SECRET && !process.env.JWS_SECRET) {
  console.warn(
    'JWT_SECRET is not set. Using an ephemeral development secret; set JWT_SECRET in production.',
  );
}

function loadUsers() {
  try {
    if (!fs.existsSync(usersFile)) return;
    const stored = JSON.parse(fs.readFileSync(usersFile, 'utf8')) as StoredUser[];
    for (const user of stored) users.set(user.email, user);
  } catch (error) {
    console.error('Could not load authentication users:', error);
  }
}

function saveUsers() {
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.writeFileSync(usersFile, JSON.stringify([...users.values()], null, 2), 'utf8');
}

function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password: string, hash: string, salt: string) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function base64UrlEncode(value: string | Buffer) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function publicUser(user: StoredUser): AuthUser {
  return { id: user.id, name: user.name, email: user.email };
}

loadUsers();

export function registerUser(name: string, email: string, password: string): AuthUser {
  const normalizedEmail = email.trim().toLowerCase();
  if (users.has(normalizedEmail)) {
    throw new Error('An account with this email already exists.');
  }
  const { hash, salt } = hashPassword(password);
  const user: StoredUser = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: hash,
    salt,
    createdAt: new Date().toISOString(),
  };
  users.set(normalizedEmail, user);
  saveUsers();
  return publicUser(user);
}

export function authenticateUser(email: string, password: string): AuthUser | null {
  const user = users.get(email.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.passwordHash, user.salt)) return null;
  return publicUser(user);
}

export function createJws(user: AuthUser) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWS' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: 'codevision',
      aud: 'codevision-web',
      sub: user.id,
      name: user.name,
      email: user.email,
      iat: now,
      exp: now + 60 * 60,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(unsigned)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${unsigned}.${signature}`;
}

export function verifyJws(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return null;
  const unsigned = `${headerPart}.${payloadPart}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(unsigned)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  const actualBuffer = Buffer.from(signaturePart);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256' || header.typ !== 'JWS') return null;
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as {
      sub?: string;
      name?: string;
      email?: string;
      iss?: string;
      aud?: string;
      exp?: number;
    };
    if (
      payload.iss !== 'codevision' ||
      payload.aud !== 'codevision-web' ||
      typeof payload.sub !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { id: payload.sub, name: payload.name, email: payload.email };
  } catch {
    return null;
  }
}
