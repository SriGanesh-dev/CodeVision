import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import {
  ensureMysqlSchema,
  getMysqlPool,
  isMysqlConfigured,
  MAX_PROGRESS_ITEMS_PER_USER,
  MAX_USERS,
} from '../db/mysql.js';
import {
  decodeProgressArray,
  encodeProgressArray,
  type DsaItemStatus,
} from '../db/progressCodec.js';

export type { DsaItemStatus } from '../db/progressCodec.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  progress: Record<string, DsaItemStatus>;
}

interface StoredUser extends PublicUser {
  passwordHash: string;
  passwordSalt: string;
}

interface UserRow extends RowDataPacket {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  progress_data: string;
  created_at: string;
}

interface CountRow extends RowDataPacket {
  total: number;
}

interface TokenPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const TOKEN_SECRET =
  process.env.AUTH_SECRET?.trim() || randomBytes(32).toString('hex');

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signToken(payload: TokenPayload): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const signature = createHmac('sha256', TOKEN_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${signature}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  if (!header || !body || !signature) return null;

  const data = `${header}.${body}`;
  const expected = createHmac('sha256', TOKEN_SECRET).update(data).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp <= now) return null;
    return decoded;
  } catch {
    return null;
  }
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

function sanitizeProgress(
  progress: Record<string, DsaItemStatus>,
): Record<string, 'learning' | 'solved'> {
  const sanitized: Record<string, 'learning' | 'solved'> = {};
  let count = 0;
  for (const [key, value] of Object.entries(progress)) {
    if (count >= MAX_PROGRESS_ITEMS_PER_USER) break;
    if (
      typeof key === 'string' &&
      key.length > 0 &&
      key.length <= 120 &&
      (value === 'learning' || value === 'solved')
    ) {
      sanitized[key] = value;
      count += 1;
    }
  }
  return sanitized;
}

export class AuthService {
  private usersByEmail = new Map<string, StoredUser>();
  private usersById = new Map<string, StoredUser>();
  private readonly useMysql: boolean;

  constructor(options: { useMysql?: boolean; seedDemoUser?: boolean } = {}) {
    this.useMysql = options.useMysql ?? isMysqlConfigured();
    if (!this.useMysql && options.seedDemoUser) {
      const salt = randomBytes(16).toString('hex');
      const demoUser: StoredUser = {
        id: 'demo-user-0001',
        name: 'Demo Developer',
        email: 'demo@codevision.dev',
        passwordSalt: salt,
        passwordHash: hashPassword('demo1234', salt),
        createdAt: new Date().toISOString(),
        progress: {},
      };
      this.usersByEmail.set(demoUser.email, demoUser);
      this.usersById.set(demoUser.id, demoUser);
    }
  }

  get storageBackend(): 'mysql-tidb' | 'memory' {
    return this.useMysql ? 'mysql-tidb' : 'memory';
  }

  private toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      progress: { ...user.progress },
    };
  }

  private issueToken(user: Pick<PublicUser, 'id' | 'email'>): string {
    const now = Math.floor(Date.now() / 1000);
    return signToken({
      sub: user.id,
      email: user.email,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    });
  }

  async register(
    name: string,
    email: string,
    password: string,
  ): Promise<{ user: PublicUser; token: string }> {
    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 60) {
      throw new AuthError('Display name must be between 2 and 60 characters.', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new AuthError('Please enter a valid email address.', 400);
    }
    if (password.length < 6 || password.length > 128) {
      throw new AuthError('Password must be between 6 and 128 characters.', 400);
    }

    const salt = randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    const id = randomUUID();
    const createdAt = new Date().toISOString();

    if (this.useMysql) {
      await ensureMysqlSchema();
      const db = getMysqlPool();
      const [countRows] = await db.execute<CountRow[]>('SELECT COUNT(*) AS total FROM users');
      if ((countRows[0]?.total ?? 0) >= MAX_USERS) {
        throw new AuthError('Account limit reached for this free-tier instance.', 429);
      }
      const [existing] = await db.execute<UserRow[]>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [normalizedEmail],
      );
      if (existing.length > 0) {
        throw new AuthError('An account with this email already exists.', 409);
      }
      await db.execute(
        'INSERT INTO users (id, name, email, password_hash, password_salt, progress_data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, trimmedName, normalizedEmail, hash, salt, '[]', createdAt],
      );
      const user: PublicUser = {
        id,
        name: trimmedName,
        email: normalizedEmail,
        createdAt,
        progress: {},
      };
      return { user, token: this.issueToken(user) };
    }

    if (this.usersById.size >= MAX_USERS) {
      throw new AuthError('Account limit reached for this free-tier instance.', 429);
    }
    if (this.usersByEmail.has(normalizedEmail)) {
      throw new AuthError('An account with this email already exists.', 409);
    }

    const user: StoredUser = {
      id,
      name: trimmedName,
      email: normalizedEmail,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt,
      progress: {},
    };
    this.usersByEmail.set(normalizedEmail, user);
    this.usersById.set(user.id, user);
    return { user: this.toPublicUser(user), token: this.issueToken(user) };
  }

  async login(email: string, password: string): Promise<{ user: PublicUser; token: string }> {
    const normalizedEmail = email.trim().toLowerCase();

    if (this.useMysql) {
      await ensureMysqlSchema();
      const db = getMysqlPool();
      const [rows] = await db.execute<UserRow[]>(
        'SELECT id, name, email, password_hash, password_salt, progress_data, created_at FROM users WHERE email = ? LIMIT 1',
        [normalizedEmail],
      );
      const row = rows[0];
      if (!row) throw new AuthError('Invalid email or password.', 401);

      const expected = Buffer.from(row.password_hash, 'hex');
      const actual = Buffer.from(hashPassword(password, row.password_salt), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new AuthError('Invalid email or password.', 401);
      }

      const user: PublicUser = {
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
        progress: decodeProgressArray(row.progress_data),
      };
      return { user, token: this.issueToken(user) };
    }

    const user = this.usersByEmail.get(normalizedEmail);
    if (!user) throw new AuthError('Invalid email or password.', 401);

    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(hashPassword(password, user.passwordSalt), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new AuthError('Invalid email or password.', 401);
    }
    return { user: this.toPublicUser(user), token: this.issueToken(user) };
  }

  async getUserById(id: string): Promise<PublicUser | null> {
    if (this.useMysql) {
      await ensureMysqlSchema();
      const db = getMysqlPool();
      const [rows] = await db.execute<UserRow[]>(
        'SELECT id, name, email, progress_data, created_at FROM users WHERE id = ? LIMIT 1',
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
        progress: decodeProgressArray(row.progress_data),
      };
    }

    const user = this.usersById.get(id);
    return user ? this.toPublicUser(user) : null;
  }

  async updateProgress(
    userId: string,
    progress: Record<string, DsaItemStatus>,
  ): Promise<PublicUser> {
    const sanitized = sanitizeProgress(progress);

    if (this.useMysql) {
      await ensureMysqlSchema();
      const db = getMysqlPool();
      const encoded = encodeProgressArray(sanitized);
      await db.execute('UPDATE users SET progress_data = ? WHERE id = ?', [encoded, userId]);
      const [rows] = await db.execute<UserRow[]>(
        'SELECT id, name, email, progress_data, created_at FROM users WHERE id = ? LIMIT 1',
        [userId],
      );
      const row = rows[0];
      if (!row) throw new AuthError('User not found.', 404);
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
        progress: decodeProgressArray(row.progress_data),
      };
    }

    const user = this.usersById.get(userId);
    if (!user) throw new AuthError('User not found.', 404);
    user.progress = sanitized;
    return this.toPublicUser(user);
  }
}

const isTestProcess =
  process.env.NODE_ENV === 'test' ||
  process.execArgv.some((arg) => arg.includes('--test')) ||
  process.argv.some((arg) => arg.includes('--test'));

export const authService = new AuthService({
  useMysql: isTestProcess ? false : isMysqlConfigured(),
  seedDemoUser: true,
});
