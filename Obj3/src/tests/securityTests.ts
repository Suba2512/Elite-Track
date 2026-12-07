import assert from 'node:assert';
import crypto from 'node:crypto';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { createApp } from '../app.js';
import { ENV } from '../config/env.js';
import { runMigrations } from '../db/migrate.js';
import { runSeeds } from '../db/seed.js';
import { queryOne } from '../db/database.js';
import { TokenVerifier } from '../middleware/authMiddleware.js';
import { WhatsAppService } from '../services/notifications/WhatsAppService.js';
import { StudentRecordDB } from '../models/types.js';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    -> ${err?.message || err}`);
    failed++;
  }
}

/**
 * In-process Express HTTP dispatcher (exercises full Express middleware stack,
 * cors, headers, rawBody JSON parser, rate limiter, JWT auth & routers without opening network ports).
 */
async function dispatchApp(
  app: ReturnType<typeof createApp>,
  opts: { method?: string; path: string; headers?: Record<string, string>; body?: string }
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; bodyText: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const method = (opts.method || 'GET').toUpperCase();
    const rawBody = opts.body ? Buffer.from(opts.body, 'utf8') : undefined;

    const reqSocket = new PassThrough() as any;
    reqSocket.remoteAddress = '127.0.0.1';
    reqSocket.destroy = () => {};

    const req = new http.IncomingMessage(reqSocket);
    req.method = method;
    req.url = opts.path;

    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.headers || {})) {
      normalizedHeaders[k.toLowerCase()] = v;
    }
    if (rawBody && !normalizedHeaders['content-length']) {
      normalizedHeaders['content-length'] = String(rawBody.length);
    }
    req.headers = normalizedHeaders;

    const resChunks: Buffer[] = [];
    const resSocket = new PassThrough();
    resSocket.on('data', (chunk) => resChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));

    const res = new http.ServerResponse(req);
    res.assignSocket(resSocket as any);

    res.on('finish', () => {
      const rawOutput = Buffer.concat(resChunks).toString('utf8');
      const headerEndIdx = rawOutput.indexOf('\r\n\r\n');
      const bodyText = headerEndIdx >= 0 ? rawOutput.slice(headerEndIdx + 4) : rawOutput;

      const outHeaders: Record<string, string | string[] | undefined> = {};
      for (const [k, v] of Object.entries(res.getHeaders())) {
        outHeaders[k.toLowerCase()] = v as any;
      }

      resolve({
        status: res.statusCode,
        headers: outHeaders,
        bodyText,
        json: () => JSON.parse(bodyText),
      });
    });

    (app as any)(req, res, (err: any) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      if (rawBody) {
        req.push(rawBody);
      }
      req.push(null);
    });
  });
}

async function runSecurityTests() {
  console.log('================================================================');
  console.log(' ELITE TRACK BACKEND SECURITY TEST SUITE (Phase 2)');
  console.log('================================================================\n');

  runMigrations();
  runSeeds();

  const mockVerifier: TokenVerifier = async (token: string) => {
    if (token === 'valid-student-jwt') {
      return {
        userId: 'stu-01',
        email: 'ananya.22cs001@nec.edu.in',
        role: 'student',
        department: 'Computer Science & Engineering',
      };
    }
    if (token === 'valid-hod-jwt') {
      return {
        userId: 'hod-cse-1',
        email: 'hodcse@nec.edu.in',
        role: 'hod',
        department: 'Computer Science & Engineering',
      };
    }
    if (token === 'valid-admin-jwt') {
      return {
        userId: 'admin-root-1',
        email: 'smslgr2512@gmail.com',
        role: 'super_admin',
        department: 'Administration',
      };
    }
    return null;
  };

  const prevSecret = ENV.WHATSAPP_APP_SECRET;
  ENV.WHATSAPP_APP_SECRET = 'test_meta_app_secret_for_hmac_2026';

  const app = createApp({
    tokenVerifier: mockVerifier,
    allowedOrigins: ['http://localhost:3000'],
  });

  try {
    await test('Security Headers: Helmet-equivalent headers present and X-Powered-By disabled', async () => {
      const res = await dispatchApp(app, { path: '/api/health' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
      assert.strictEqual(res.headers['x-frame-options'], 'DENY');
      assert.strictEqual(res.headers['referrer-policy'], 'no-referrer');
      assert.strictEqual(res.headers['x-powered-by'], undefined);
    });

    await test('Rejects unauthenticated requests even with forged x-role=admin and x-student-id headers', async () => {
      const res = await dispatchApp(app, {
        path: '/api/auth/students',
        headers: { 'x-role': 'admin', 'x-student-id': 'stu-01' },
      });
      assert.strictEqual(res.status, 401);

      const announceRes = await dispatchApp(app, {
        method: 'POST',
        path: '/api/notifications/announce',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
        body: JSON.stringify({ title: 'Fake', message: 'Attack', viaWhatsapp: true }),
      });
      assert.strictEqual(announceRes.status, 401);
    });

    await test('Rejects invalid and expired JWT tokens with 401', async () => {
      for (const badToken of ['invalid.jwt.token', 'expired-student-jwt', '']) {
        const res = await dispatchApp(app, {
          path: '/api/auth/me',
          headers: badToken ? { Authorization: `Bearer ${badToken}` } : {},
        });
        assert.strictEqual(res.status, 401);
      }
    });

    await test('Ignores forged x-role: admin header when authenticated as student (403 Forbidden)', async () => {
      const headers = {
        Authorization: 'Bearer valid-student-jwt',
        'x-role': 'admin',
        'Content-Type': 'application/json',
      };

      const endpoints = [
        { method: 'GET', path: '/api/auth/students' },
        { method: 'GET', path: '/api/discovery/status' },
        { method: 'POST', path: '/api/discovery/run', body: '{}' },
        { method: 'POST', path: '/api/notifications/announce', body: '{"title":"T","message":"M"}' },
        { method: 'POST', path: '/api/opportunities/opp-google/approve', body: '{}' },
      ];

      for (const ep of endpoints) {
        const res = await dispatchApp(app, {
          method: ep.method,
          path: ep.path,
          headers,
          body: ep.body,
        });
        assert.strictEqual(res.status, 403, `${ep.method} ${ep.path} must return 403 for student`);
      }
    });

    await test('Enforces least privilege for HOD vs Faculty/Super Admin mutations', async () => {
      const hodHeaders = {
        Authorization: 'Bearer valid-hod-jwt',
        'Content-Type': 'application/json',
      };
      const statusRes = await dispatchApp(app, { path: '/api/discovery/status', headers: hodHeaders });
      assert.strictEqual(statusRes.status, 200);

      const announceRes = await dispatchApp(app, {
        method: 'POST',
        path: '/api/notifications/announce',
        headers: hodHeaders,
        body: JSON.stringify({ title: 'T', message: 'M' }),
      });
      assert.strictEqual(announceRes.status, 403);
    });

    await test('Allows legitimate verified Super Admin JWT access to /api/auth/me and /api/auth/students', async () => {
      const res = await dispatchApp(app, {
        path: '/api/auth/me',
        headers: { Authorization: 'Bearer valid-admin-jwt' },
      });
      assert.strictEqual(res.status, 200);
      const data = res.json();
      assert.strictEqual(data.role, 'super_admin');
      assert.strictEqual(data.email, 'smslgr2512@gmail.com');

      const rosterRes = await dispatchApp(app, {
        path: '/api/auth/students',
        headers: { Authorization: 'Bearer valid-admin-jwt' },
      });
      assert.strictEqual(rosterRes.status, 200);
    });

    await test('CORS: blocks untrusted origins and permits configured frontend origin without wildcard', async () => {
      const badRes = await dispatchApp(app, {
        path: '/api/health',
        headers: { Origin: 'https://malicious-site.example.com' },
      });
      assert.strictEqual(badRes.status, 403);
      assert.strictEqual(badRes.headers['access-control-allow-origin'], undefined);

      const goodRes = await dispatchApp(app, {
        path: '/api/health',
        headers: { Origin: 'http://localhost:3000' },
      });
      assert.strictEqual(goodRes.status, 200);
      assert.strictEqual(goodRes.headers['access-control-allow-origin'], 'http://localhost:3000');
    });

    await test('WhatsApp Webhook: rejects missing or tampered X-Hub-Signature-256 and accepts valid HMAC', async () => {
      const rawPayload = JSON.stringify({ entry: [] });

      const missingRes = await dispatchApp(app, {
        method: 'POST',
        path: '/api/whatsapp/webhook',
        headers: { 'Content-Type': 'application/json' },
        body: rawPayload,
      });
      assert.strictEqual(missingRes.status, 401);

      const forgedRes = await dispatchApp(app, {
        method: 'POST',
        path: '/api/whatsapp/webhook',
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': 'sha256=' + '0'.repeat(64),
        },
        body: rawPayload,
      });
      assert.strictEqual(forgedRes.status, 401);

      const validHmac =
        'sha256=' +
        crypto.createHmac('sha256', ENV.WHATSAPP_APP_SECRET).update(rawPayload, 'utf8').digest('hex');

      const validRes = await dispatchApp(app, {
        method: 'POST',
        path: '/api/whatsapp/webhook',
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': validHmac,
        },
        body: rawPayload,
      });
      assert.strictEqual(validRes.status, 200);
    });

    await test('Automated WhatsApp sending remains strictly disabled unless explicitly enabled', async () => {
      const student = queryOne<StudentRecordDB>('SELECT * FROM students WHERE id = ?', ['stu-01'])!;
      const res = await WhatsAppService.sendToStudent(
        student,
        'Should not send',
        'opp-google',
        'new_opportunity',
        `disabled-check-${Date.now()}`
      );
      assert.strictEqual(res.success, false);
      assert(res.error?.includes('disabled'));
    });

    await test('Rate Limiter: enforces 429 after exceeding /api/auth threshold', async () => {
      let saw429 = false;
      for (let i = 0; i < 35; i++) {
        const r = await dispatchApp(app, {
          path: '/api/auth/me',
          headers: { Authorization: 'Bearer valid-admin-jwt' },
        });
        if (r.status === 429) {
          saw429 = true;
          break;
        }
      }
      assert.strictEqual(saw429, true, 'Sensitive auth endpoint should rate-limit rapid bursts');
    });
  } finally {
    ENV.WHATSAPP_APP_SECRET = prevSecret;
  }

  console.log('\n================================================================');
  console.log(` SECURITY TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

runSecurityTests();
