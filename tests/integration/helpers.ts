import { afterAll, beforeAll, expect } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import { POST as loginPOST } from '@/app/api/auth/login/route';

export const SEED_PASSWORD = 'Password123!';

/** Spin up an isolated in-memory MongoDB (or MONGODB_TEST_URI) for a test file. */
export function setupTestDatabase() {
  let mongod: MongoMemoryServer | null = null;

  beforeAll(async () => {
    if (process.env.MONGODB_TEST_URI) {
      process.env.MONGODB_URI = process.env.MONGODB_TEST_URI;
    } else {
      mongod = await MongoMemoryServer.create();
      process.env.MONGODB_URI = mongod.getUri();
    }
    process.env.JWT_ACCESS_SECRET =
      'test-access-secret-minimum-32-characters-long';
    process.env.JWT_REFRESH_SECRET =
      'test-refresh-secret-minimum-32-characters-long';
    process.env.KYC_ENCRYPTION_KEY =
      'test-kyc-encryption-key-minimum-32-characters';
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  });
}

export function jsonRequest(
  url: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> }
): NextRequest {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return new NextRequest(url, {
    method: init?.method || 'GET',
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    headers,
  });
}

export async function login(
  email: string,
  password: string = SEED_PASSWORD,
  headers?: Record<string, string>
) {
  return loginPOST(
    jsonRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      body: { email, password },
      headers,
    })
  );
}

export async function loginAndGetCookies(email: string): Promise<string> {
  const res = await login(email);
  expect(res.status).toBe(200);
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

export function authedRequest(
  url: string,
  cookieHeader: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> }
): NextRequest {
  return jsonRequest(url, {
    ...init,
    headers: { ...(init?.headers || {}), Cookie: cookieHeader },
  });
}

export function orgParams<T extends Record<string, string>>(params: T) {
  return { params: Promise.resolve(params) };
}
