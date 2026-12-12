import assert from 'node:assert';
process.env.OBJ3_DISABLE_REMOTE_SYNC = 'true';
import crypto from 'node:crypto';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { createApp } from '../app.js';
import { ENV } from '../config/env.js';
import { runMigrations } from '../db/migrate.js';
import { runSeeds } from '../db/seed.js';
import { queryOne, execute } from '../db/database.js';
import {
  AccountDeactivatedError,
  AuthServiceUnavailableError,
  TokenVerifier,
  validateSupabaseJwtStructureAndClaims,
  verifySupabaseJwt,
} from '../middleware/authMiddleware.js';
import { AdminDataStore } from '../routes/adminRoutes.js';
import { parseHackerRankContestSlug } from '../routes/assessmentRoutes.js';
import { extractSafePlatformHandle, parseCodeChefSolvedCount } from '../routes/codingRoutes.js';
import { CodeChefAdapter } from '../services/discovery/CodeChefAdapter.js';
import { CodeforcesAdapter } from '../services/discovery/CodeforcesAdapter.js';
import { CodeGalattaAdapter } from '../services/discovery/CodeGalattaAdapter.js';
import { DevpostAdapter, parseDevpostSubmissionDates } from '../services/discovery/DevpostAdapter.js';
import { DiscoveryEngine } from '../services/discovery/DiscoveryEngine.js';
import { LeetCodeAdapter } from '../services/discovery/LeetCodeAdapter.js';
import { MyCareernetAdapter } from '../services/discovery/MyCareernetAdapter.js';
import { SourceAdapter } from '../services/discovery/SourceAdapter.js';
import { SupabaseSyncService } from '../services/sync/SupabaseSyncService.js';
import {
  NightlyCodingReportService,
  getIstClockParts,
} from '../services/scheduler/NightlyCodingReportService.js';
import { WhatsAppService } from '../services/notifications/WhatsAppService.js';
import { OpportunityRecord, StudentRecordDB } from '../models/types.js';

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
    if (token === 'valid-principal-jwt') {
      return {
        userId: 'principal-1',
        email: 'principal@nec.edu.in',
        role: 'principal',
        department: 'Administration',
      };
    }
    if (token === 'valid-faculty-cse-jwt') {
      return {
        userId: 'faculty-cse-1',
        email: 'bsp@nec.edu.in',
        role: 'faculty',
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
    if (token === 'valid-placement-oversight-jwt') {
      return {
        userId: 'ganesh-1',
        email: 'ganesh@uniqshift.com',
        role: 'hod',
        department: 'Elite Squad Overview',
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

    const signHs256Jwt = (payload: Record<string, any>, secret: string, alg = 'HS256') => {
      const h = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url');
      const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const sig = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
      return `${h}.${p}.${sig}`;
    };

    await test('JWT Claim Validator: rejects expired, future nbf, wrong iss, wrong aud, and bad HS256 signature', async () => {
      const secret = 'test-supabase-jwt-secret-key-2026';
      const now = Math.floor(Date.now() / 1000);
      const validPayload = {
        sub: 'user-123',
        aud: 'authenticated',
        iss: 'https://demo.supabase.co/auth/v1',
        exp: now + 3600,
        nbf: now - 10,
      };

      const ok = validateSupabaseJwtStructureAndClaims(signHs256Jwt(validPayload, secret), {
        supabaseUrl: 'https://demo.supabase.co',
        jwtSecret: secret,
        nowSeconds: now,
      });
      assert.strictEqual(ok.valid, true);

      const badSig = validateSupabaseJwtStructureAndClaims(signHs256Jwt(validPayload, 'wrong-secret'), {
        supabaseUrl: 'https://demo.supabase.co',
        jwtSecret: secret,
        nowSeconds: now,
      });
      assert.strictEqual(badSig.valid, false);

      const expired = validateSupabaseJwtStructureAndClaims(
        signHs256Jwt({ ...validPayload, exp: now - 5 }, secret),
        { supabaseUrl: 'https://demo.supabase.co', jwtSecret: secret, nowSeconds: now }
      );
      assert.strictEqual(expired.valid, false);

      const wrongIss = validateSupabaseJwtStructureAndClaims(
        signHs256Jwt({ ...validPayload, iss: 'https://evil.example.com/auth/v1' }, secret),
        { supabaseUrl: 'https://demo.supabase.co', jwtSecret: secret, nowSeconds: now }
      );
      assert.strictEqual(wrongIss.valid, false);

      const wrongAud = validateSupabaseJwtStructureAndClaims(
        signHs256Jwt({ ...validPayload, aud: 'anon' }, secret),
        { supabaseUrl: 'https://demo.supabase.co', jwtSecret: secret, nowSeconds: now }
      );
      assert.strictEqual(wrongAud.valid, false);

      const unsignedNone = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(validPayload)).toString('base64url')}.signatureplaceholder`;
      const noneRes = validateSupabaseJwtStructureAndClaims(unsignedNone, {
        supabaseUrl: 'https://demo.supabase.co',
        jwtSecret: secret,
        nowSeconds: now,
      });
      assert.strictEqual(noneRes.valid, false);

      // ES256/RS256 token passes structure checks even if HS256 secret is present so /auth/v1/user verifies it cleanly
      const es256Res = validateSupabaseJwtStructureAndClaims(signHs256Jwt(validPayload, 'asymmetric-mock-key', 'ES256'), {
        supabaseUrl: 'https://demo.supabase.co',
        jwtSecret: secret,
        nowSeconds: now,
      });
      assert.strictEqual(es256Res.valid, true);
      assert.strictEqual(es256Res.alg, 'ES256');
      assert.strictEqual(es256Res.localSignatureVerified, false);
    });

    await test('verifySupabaseJwt: fails closed for unapproved users and preserves the approved super_admin role', async () => {
      const secret = 'test-supabase-jwt-secret-key-2026';
      const now = Math.floor(Date.now() / 1000);
      const jwt = signHs256Jwt(
        {
          sub: 'admin-uuid-1',
          email: 'smslgr2512@gmail.com',
          aud: 'authenticated',
          iss: 'https://demo.supabase.co/auth/v1',
          exp: now + 3600,
        },
        secret
      );

      // Missing service role key -> AuthServiceUnavailableError (503)
      await assert.rejects(
        () =>
          verifySupabaseJwt(jwt, {
            envOverride: {
              SUPABASE_URL: 'https://demo.supabase.co',
              SUPABASE_SERVICE_ROLE_KEY: '',
              SUPABASE_JWT_SECRET: secret,
            },
          }),
        AuthServiceUnavailableError
      );

      // Unconfirmed email -> null (401)
      const unconfirmed = await verifySupabaseJwt(jwt, {
        envOverride: {
          SUPABASE_URL: 'https://demo.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
          SUPABASE_JWT_SECRET: secret,
        },
        fetchImpl: (async (url: string) => {
          if (url.includes('/auth/v1/user')) {
            return new Response(JSON.stringify({ id: 'admin-uuid-1', email: 'smslgr2512@gmail.com' }), { status: 200 });
          }
          return new Response('[]', { status: 200 });
        }) as typeof fetch,
      });
      assert.strictEqual(unconfirmed, null);

      const passwordProvider = await verifySupabaseJwt(jwt, {
        envOverride: {
          SUPABASE_URL: 'https://demo.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
          SUPABASE_JWT_SECRET: secret,
        },
        fetchImpl: (async (url: string) => {
          if (url.includes('/auth/v1/user')) {
            return new Response(
              JSON.stringify({
                id: 'admin-uuid-1',
                email: 'smslgr2512@gmail.com',
                email_confirmed_at: new Date().toISOString(),
                app_metadata: { provider: 'email', providers: ['email'] },
              }),
              { status: 200 }
            );
          }
          return new Response('[]', { status: 200 });
        }) as typeof fetch,
      });
      assert.strictEqual(passwordProvider, null);

      // Approved roster lookup succeeds, profile DB 500 -> AuthServiceUnavailableError
      await assert.rejects(
        () =>
          verifySupabaseJwt(jwt, {
            envOverride: {
              SUPABASE_URL: 'https://demo.supabase.co',
              SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
              SUPABASE_JWT_SECRET: secret,
            },
            fetchImpl: (async (url: string) => {
              if (url.includes('/auth/v1/user')) {
                return new Response(
                  JSON.stringify({
                    id: 'admin-uuid-1',
                    email: 'smslgr2512@gmail.com',
                    email_confirmed_at: new Date().toISOString(),
                    app_metadata: { provider: 'google', providers: ['google'] },
                  }),
                  { status: 200 }
                );
              }
              if (url.includes('/approved_users')) {
                return new Response(JSON.stringify([{ email: 'smslgr2512@gmail.com' }]), { status: 200 });
              }
              return new Response('DB down', { status: 500 });
            }) as typeof fetch,
          }),
        AuthServiceUnavailableError
      );

      // Missing profile row -> null (no silent student fallback!)
      const missingProfile = await verifySupabaseJwt(jwt, {
        envOverride: {
          SUPABASE_URL: 'https://demo.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
          SUPABASE_JWT_SECRET: secret,
        },
        fetchImpl: (async (url: string) => {
          if (url.includes('/auth/v1/user')) {
            return new Response(
              JSON.stringify({
                id: 'admin-uuid-1',
                email: 'smslgr2512@gmail.com',
                email_confirmed_at: new Date().toISOString(),
                app_metadata: { provider: 'google', providers: ['google'] },
              }),
              { status: 200 }
            );
          }
          if (url.includes('/approved_users')) {
            return new Response(JSON.stringify([{ email: 'smslgr2512@gmail.com' }]), { status: 200 });
          }
          return new Response('[]', { status: 200 });
        }) as typeof fetch,
      });
      assert.strictEqual(missingProfile, null);

      // Existing profile is insufficient if the identity has been removed from the approved roster.
      const revokedApproval = await verifySupabaseJwt(jwt, {
        envOverride: {
          SUPABASE_URL: 'https://demo.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
          SUPABASE_JWT_SECRET: secret,
        },
        fetchImpl: (async (url: string) => {
          if (url.includes('/auth/v1/user')) {
            return new Response(
              JSON.stringify({
                id: 'admin-uuid-1',
                email: 'smslgr2512@gmail.com',
                email_confirmed_at: new Date().toISOString(),
                app_metadata: { provider: 'google', providers: ['google'] },
              }),
              { status: 200 }
            );
          }
          if (url.includes('/approved_users')) {
            return new Response('[]', { status: 200 });
          }
          return new Response(
            JSON.stringify([{ id: 'admin-uuid-1', role: 'super_admin', department: 'Administration' }]),
            { status: 200 }
          );
        }) as typeof fetch,
      });
      assert.strictEqual(revokedApproval, null);

      // Valid Super Admin DB row -> succeeds with exact super_admin role
      const verifiedAdmin = await verifySupabaseJwt(jwt, {
        envOverride: {
          SUPABASE_URL: 'https://demo.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
          SUPABASE_JWT_SECRET: secret,
        },
        fetchImpl: (async (url: string) => {
          if (url.includes('/auth/v1/user')) {
            return new Response(
              JSON.stringify({
                id: 'admin-uuid-1',
                email: 'smslgr2512@gmail.com',
                email_confirmed_at: new Date().toISOString(),
                app_metadata: { provider: 'google', providers: ['google'] },
              }),
              { status: 200 }
            );
          }
          if (url.includes('/approved_users')) {
            return new Response(JSON.stringify([{ email: 'smslgr2512@gmail.com' }]), { status: 200 });
          }
          return new Response(
            JSON.stringify([{ id: 'admin-uuid-1', role: 'super_admin', department: 'Administration' }]),
            { status: 200 }
          );
        }) as typeof fetch,
      });
      assert.strictEqual(verifiedAdmin?.role, 'super_admin');
      assert.strictEqual(verifiedAdmin?.email, 'smslgr2512@gmail.com');

      // Deactivated account (is_active = false) -> throws AccountDeactivatedError -> middleware responds 403
      await assert.rejects(
        () =>
          verifySupabaseJwt(jwt, {
            envOverride: {
              SUPABASE_URL: 'https://demo.supabase.co',
              SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
              SUPABASE_JWT_SECRET: secret,
            },
            fetchImpl: (async (url: string) => {
              if (url.includes('/auth/v1/user')) {
                return new Response(
                  JSON.stringify({
                    id: 'admin-uuid-1',
                    email: 'smslgr2512@gmail.com',
                    email_confirmed_at: new Date().toISOString(),
                    app_metadata: { provider: 'google', providers: ['google'] },
                  }),
                  { status: 200 }
                );
              }
              if (url.includes('/approved_users')) {
                return new Response(JSON.stringify([{ email: 'smslgr2512@gmail.com' }]), { status: 200 });
              }
              return new Response(
                JSON.stringify([{ id: 'admin-uuid-1', role: 'student', department: 'CSE', is_active: false }]),
                { status: 200 }
              );
            }) as typeof fetch,
          }),
        AccountDeactivatedError
      );

      const deactivatedApp = createApp({
        tokenVerifier: async () => {
          throw new AccountDeactivatedError('Deactivated account');
        },
      });
      const deactivatedRes = await dispatchApp(deactivatedApp, {
        path: '/api/auth/me',
        headers: { Authorization: `Bearer ${jwt}` },
      });
      assert.strictEqual(deactivatedRes.status, 403);
    });

    await test('Server Coding Sync: ignores client metrics, enforces student/HOD/Principal/Faculty/Admin scope & fails honestly', async () => {
      let persistedPayload: any = null;
      let manualCodeChefPayload: { studentId: string; handle: string; solvedCount: number } | null = null;
      let codingFetchCalls = 0;
      let deletedProfilePayload: { studentId: string; platform: string } | null = null;
      assert.strictEqual(
        extractSafePlatformHandle('CodeChef', 'https://www.codechef.com/users/gennady.korotkevich'),
        'gennady.korotkevich'
      );
      assert.strictEqual(extractSafePlatformHandle('CodeChef', 'https://example.com/users/fake'), '');
      assert.strictEqual(
        parseCodeChefSolvedCount(
          '<section class="rating-data-section problems-solved"><h3>Total Problems Solved: 1,234</h3></section>'
        ),
        1234
      );
      assert.strictEqual(
        parseCodeChefSolvedCount('<section class="problems-solved"><h3>Problems Authored: 8</h3></section>'),
        null
      );
      assert.strictEqual(
        parseCodeChefSolvedCount('<h3>Total Problems Solved: 100</h3>'),
        null
      );
      const syncApp = createApp({
        tokenVerifier: mockVerifier,
        codingTargetResolver: async (studentId) => {
          if (studentId === 'stu-cse-1') return { id: 'stu-cse-1', role: 'student', department: 'CSE' };
          if (studentId === 'stu-it-1') return { id: 'stu-it-1', role: 'student', department: 'Information Technology' };
          if (studentId === 'hod-cse-1') return { id: 'hod-cse-1', role: 'hod', department: 'CSE' };
          return null;
        },
        codingFetcher: async (platform, handle) => {
          codingFetchCalls += 1;
          if (handle === 'down_handle') {
            return { success: false, platform, handle, solvedCount: 0, error: 'Upstream unavailable' };
          }
          return {
            success: true,
            platform,
            handle,
            solvedCount: 142,
            easySolved: 80,
            mediumSolved: 50,
            hardSolved: 12,
          };
        },
        codingPersister: async (studentId, dbPlatform, stats) => {
          persistedPayload = { studentId, dbPlatform, stats };
        },
        codingManualCodeChefPersister: async (studentId, handle, solvedCount) => {
          manualCodeChefPayload = { studentId, handle, solvedCount };
        },
        codingProfileDeleter: async (studentId, platform) => {
          deletedProfilePayload = { studentId, platform };
        },
      });

      // Student cannot sync another student's ID
      const otherRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: {
          Authorization: 'Bearer valid-student-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform: 'LeetCode',
          handleOrUrl: 'https://leetcode.com/u/valid_handle',
          studentId: 'other-student',
        }),
      });
      assert.strictEqual(otherRes.status, 403);

      const autoCodeChefRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'CodeChef', handleOrUrl: 'https://www.codechef.com/users/someone' }),
      });
      assert.strictEqual(autoCodeChefRes.status, 400);
      assert.strictEqual(codingFetchCalls, 0);

      const fetchCodeChefRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/codechef/fetch',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ handleOrUrl: 'https://www.codechef.com/users/gennady.korotkevich' }),
      });
      assert.strictEqual(fetchCodeChefRes.status, 200);
      assert.strictEqual(fetchCodeChefRes.json().solvedCount, 142);
      assert.strictEqual(fetchCodeChefRes.json().verified, false);
      assert.strictEqual(codingFetchCalls, 1);

      const facultyCodeChefFetchRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/codechef/fetch',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ handleOrUrl: 'gennady.korotkevich' }),
      });
      assert.strictEqual(facultyCodeChefFetchRes.status, 403);

      const failedCodeChefFetchRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/codechef/fetch',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ handleOrUrl: 'down_handle' }),
      });
      assert.strictEqual(failedCodeChefFetchRes.status, 502);

      const manualCodeChefRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/manual',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handleOrUrl: 'https://www.codechef.com/users/gennady.korotkevich',
          solvedCount: 27,
        }),
      });
      assert.strictEqual(manualCodeChefRes.status, 200);
      assert.strictEqual(manualCodeChefRes.json().verified, false);
      assert.deepStrictEqual(manualCodeChefPayload, {
        studentId: 'stu-01',
        handle: 'gennady.korotkevich',
        solvedCount: 27,
      });

      const facultyManualCodeChefRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/manual',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ handleOrUrl: 'someone', solvedCount: 27 }),
      });
      assert.strictEqual(facultyManualCodeChefRes.status, 403);

      const invalidManualCodeChefRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/profile/manual',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ handleOrUrl: 'gennady.korotkevich', solvedCount: -1 }),
      });
      assert.strictEqual(invalidManualCodeChefRes.status, 400);

      // HOD and Principal cannot trigger service_role overwrite on students
      const hodCrossRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-hod-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'stu-cse-1' }),
      });
      assert.strictEqual(hodCrossRes.status, 403);

      const principalCrossRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-principal-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'stu-cse-1' }),
      });
      assert.strictEqual(principalCrossRes.status, 403);

      // CSE Faculty cannot overwrite an IT student's profile
      const facultyCrossDeptRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'stu-it-1' }),
      });
      assert.strictEqual(facultyCrossDeptRes.status, 403);

      // CSE Faculty can verify a CSE student, and Super Admin can verify across departments
      const facultySameDeptRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'stu-cse-1' }),
      });
      assert.strictEqual(facultySameDeptRes.status, 200);
      assert.strictEqual(persistedPayload?.studentId, 'stu-cse-1');

      const adminCrossRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'stu-it-1' }),
      });
      assert.strictEqual(adminCrossRes.status, 200);
      assert.strictEqual(persistedPayload?.studentId, 'stu-it-1');

      // Cannot target a non-student role even as Super Admin
      const nonStudentTargetRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: { Authorization: 'Bearer valid-admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'LeetCode', handleOrUrl: 'real_coder', studentId: 'hod-cse-1' }),
      });
      assert.strictEqual(nonStudentTargetRes.status, 403);

      // Client-fabricated counts in request body are completely ignored; only fetcher values persist
      const okRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: {
          Authorization: 'Bearer valid-student-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform: 'LeetCode',
          handleOrUrl: 'https://leetcode.com/u/real_coder',
          solvedCount: 99999,
          verificationType: 'Auto-verified',
        }),
      });
      assert.strictEqual(okRes.status, 200);
      const okData = okRes.json();
      assert.strictEqual(okData.solvedCount, 142);
      assert.strictEqual(okData.verified, true);
      assert.strictEqual(persistedPayload?.stats?.solvedCount, 142);
      assert.strictEqual(persistedPayload?.studentId, 'stu-01');

      // Honest 502 failure without fabricating stats
      const failRes = await dispatchApp(syncApp, {
        method: 'POST',
        path: '/api/coding/sync',
        headers: {
          Authorization: 'Bearer valid-student-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform: 'LeetCode',
          handleOrUrl: 'down_handle',
        }),
      });
      assert.strictEqual(failRes.status, 502);
      assert.strictEqual(failRes.json().verified, false);

      const deleteOwnProfileRes = await dispatchApp(syncApp, {
        method: 'DELETE',
        path: '/api/coding/profile',
        headers: {
          Authorization: 'Bearer valid-student-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ platform: 'LeetCode' }),
      });
      assert.strictEqual(deleteOwnProfileRes.status, 200);
      assert.deepStrictEqual(deletedProfilePayload, { studentId: 'stu-01', platform: 'LeetCode' });

      const facultyDeleteProfileRes = await dispatchApp(syncApp, {
        method: 'DELETE',
        path: '/api/coding/profile',
        headers: {
          Authorization: 'Bearer valid-faculty-cse-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ platform: 'LeetCode' }),
      });
      assert.strictEqual(facultyDeleteProfileRes.status, 403);
    });

    await test('Auth Middleware fails closed with 503 when verifier throws AuthServiceUnavailableError', async () => {
      const brokenAuthApp = createApp({
        tokenVerifier: async () => {
          throw new AuthServiceUnavailableError('Supabase lookup offline');
        },
      });
      const res = await dispatchApp(brokenAuthApp, {
        path: '/api/auth/me',
        headers: { Authorization: 'Bearer some-jwt' },
      });
      assert.strictEqual(res.status, 503);
    });

    await test('Opportunities API: students never receive Fetched/Expired items; faculty receives full review queue with normalized fields', async () => {
      const stuRes = await dispatchApp(app, {
        path: '/api/opportunities',
        headers: { Authorization: 'Bearer valid-student-jwt' },
      });
      assert.strictEqual(stuRes.status, 200);
      const stuOpps = stuRes.json().opportunities as any[];
      assert(stuOpps.length > 0, 'Student should see approved non-expired Obj3 opportunities');
      assert(
        stuOpps.every(
          (o) =>
            o.pipelineStage === 'Approved' &&
            o.eventStatus !== 'Expired' &&
            o.eventStatus !== 'Completed'
        ),
        'Student feed must never expose unapproved or expired opportunities'
      );

      const facRes = await dispatchApp(app, {
        path: '/api/opportunities',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt' },
      });
      assert.strictEqual(facRes.status, 200);
      const facOpps = facRes.json().opportunities as any[];
      assert(
        facOpps.some((o) => o.pipelineStage === 'Fetched'),
        'Faculty queue should include pending Fetched opportunities for review'
      );
      assert(
        facOpps.every(
          (o) =>
            o.eventStatus !== 'Expired' &&
            o.eventStatus !== 'Completed' &&
            o.eventStatus !== 'Cancelled' &&
            typeof o.daysLeft === 'number' &&
            typeof o.deadline === 'string' &&
            typeof o.source === 'string'
        ),
        'Faculty default queue must exclude expired/completed events and expose normalized fields'
      );
    });

    // =========================================================================
    // SUPER ADMIN AUTHORIZATION, PRIVACY & DISCOVERY RELIABILITY TESTS
    // =========================================================================
    const mockAdminStore: AdminDataStore = {
      async checkSupabaseConnectivity() {
        return { connected: true, latencyMs: 12, isActiveColumnSupported: true };
      },
      async listUsers() {
        return {
          source: 'supabase',
          isActiveColumnSupported: true,
          users: [
            {
              id: 'stu-01',
              email: 'ananya.22cs001@nec.edu.in',
              full_name: 'Ananya S',
              role: 'student',
              department: 'Computer Science & Engineering',
              batch_year: '2025-2029',
              forum_name: 'CSE - Core',
              roll_no: '22CS001',
              onboarding_completed: true,
              is_active: true,
              account_status: 'active',
              created_at: '2026-08-01T00:00:00Z',
            },
            {
              id: 'admin-root-1',
              email: 'smslgr2512@gmail.com',
              full_name: 'Super Admin',
              role: 'super_admin',
              department: 'Administration',
              account_status: 'active',
              is_active: true,
            },
          ],
        };
      },
      async getUserDetail(userId) {
        if (userId !== 'stu-01') return { user: null };
        return {
          user: {
            id: 'stu-01',
            email: 'ananya.22cs001@nec.edu.in',
            full_name: 'Ananya S',
            role: 'student',
            department: 'Computer Science & Engineering',
            account_status: 'active',
          },
        };
      },
      async listApprovedUsers() {
        return { entries: [{ email: 'pending.faculty@nec.edu.in', role: 'faculty', department: 'IT' }] };
      },
      async upsertApprovedUser() {
        return { ok: true };
      },
      async revokeApprovedUser() {
        return { ok: true };
      },
      async updateUserRole(input) {
        if (input.userId === 'admin-root-1') return { ok: false, status: 403, error: 'Protected Super Admin' };
        return { ok: true };
      },
      async setUserActiveStatus(input) {
        if (input.userId === 'admin-root-1') return { ok: false, status: 403, error: 'Protected Super Admin' };
        return { ok: true };
      },
      async listCohorts() {
        return { cohorts: [{ id: 'coh-1', name: 'NEC 2025-2029', batch_year: '2025-2029', forum_name: 'CSE', is_active: true }] };
      },
      async createCohort(input) {
        return { ok: true, cohort: { id: 'coh-2', ...input, is_active: true } };
      },
      async toggleCohortStatus() {
        return { ok: true };
      },
      async listAuditLogs() {
        return {
          logs: [
            {
              id: 'aud-1',
              admin_id: 'admin-root-1',
              action: 'approved_users_upsert',
              target_type: 'approved_users',
              details: { email: 'pending.faculty@nec.edu.in' },
              created_at: new Date().toISOString(),
            },
          ],
        };
      },
      async listCodingAggregates() {
        return { rows: [{ student_id: 'stu-01', platform: 'leetcode', total_solved: 240, verification_status: 'auto_verified' }] };
      },
    };

    const isolatedApp = createApp({
      tokenVerifier: mockVerifier,
      allowedOrigins: ['http://localhost:3000'],
      adminStore: mockAdminStore,
    });

    await test('Role Separation: strictly enforces requireSuperAdmin (403 for Student/Faculty/HOD/Principal, 200 for Super Admin)', async () => {
      const adminProtectedEndpoints = [
        { method: 'GET', path: '/api/admin/overview' },
        { method: 'GET', path: '/api/admin/users' },
        { method: 'POST', path: '/api/admin/approvals', body: JSON.stringify({ email: 'a@nec.edu.in', role: 'faculty' }) },
        { method: 'PATCH', path: '/api/admin/users/stu-01/role', body: JSON.stringify({ role: 'faculty' }) },
        { method: 'GET', path: '/api/admin/audit-logs' },
        { method: 'GET', path: '/api/admin/system-health' },
        { method: 'GET', path: '/api/admin/notifications' },
        { method: 'POST', path: '/api/admin/notifications/notif-1/retry', body: '{}' },
        { method: 'POST', path: '/api/discovery/run', body: '{}' },
        { method: 'GET', path: '/api/notifications/logs' },
        { method: 'POST', path: '/api/notifications/notif-1/retry', body: '{}' },
      ];

      const nonAdminTokens = [
        'valid-student-jwt',
        'valid-faculty-cse-jwt',
        'valid-hod-jwt',
        'valid-principal-jwt',
      ];

      for (const token of nonAdminTokens) {
        for (const ep of adminProtectedEndpoints) {
          const r = await dispatchApp(isolatedApp, {
            method: ep.method,
            path: ep.path,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
              'x-role': 'super_admin',
            },
            body: ep.body,
          });
          assert.strictEqual(r.status, 403, `${token} MUST get 403 on ${ep.method} ${ep.path} (got ${r.status})`);
        }
      }

      // Unauthenticated requests must receive 401
      const unauthAdmin = await dispatchApp(isolatedApp, { path: '/api/admin/overview' });
      assert.strictEqual(unauthAdmin.status, 401);

      // Legitimate Super Admin succeeds
      for (const ep of [
        '/api/admin/overview',
        '/api/admin/users',
        '/api/admin/audit-logs',
        '/api/admin/system-health',
        '/api/admin/notifications',
        '/api/admin/opportunities',
      ]) {
        const res = await dispatchApp(isolatedApp, {
          path: ep,
          headers: { Authorization: 'Bearer valid-admin-jwt' },
        });
        assert.strictEqual(res.status, 200, `Super Admin should access ${ep} (got ${res.status})`);
      }

      // Preserves legitimate Faculty opportunity workflow while blocking Principal/HOD/Student
      const facPreview = await dispatchApp(isolatedApp, {
        method: 'POST',
        path: '/api/notifications/preview',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ opportunityId: 'opp-google' }),
      });
      assert.strictEqual(facPreview.status, 200, 'Faculty mentor must retain preview capability');

      const priApprove = await dispatchApp(isolatedApp, {
        method: 'POST',
        path: '/api/opportunities/opp-google/verify',
        headers: { Authorization: 'Bearer valid-principal-jwt', 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.strictEqual(priApprove.status, 403, 'Principal cannot perform Faculty verification mutation');
    });

    await test('Student Privacy: /api/auth/students excludes email & WhatsApp number and scopes HOD to own department', async () => {
      const hodRes = await dispatchApp(isolatedApp, {
        path: '/api/auth/students',
        headers: { Authorization: 'Bearer valid-hod-jwt' },
      });
      assert.strictEqual(hodRes.status, 200);
      const hodStudents = hodRes.json().students as any[];
      assert(hodStudents.length > 0, 'CSE HOD should receive CSE batch students');
      for (const s of hodStudents) {
        assert.strictEqual(s.email, undefined, 'General roster must NOT leak email');
        assert.strictEqual(s.whatsapp_number, undefined, 'General roster must NOT leak whatsapp_number');
        assert.strictEqual(s.whatsapp_consent, undefined, 'General roster must NOT leak consent flag');
        assert(
          String(s.department).toLowerCase().includes('cse') ||
            String(s.department).toLowerCase().includes('computer science'),
          `CSE HOD received non-CSE student (${s.department})`
        );
      }

      // Public /api/health reports database connection state
      const healthRes = await dispatchApp(isolatedApp, { path: '/api/health' });
      assert.strictEqual(healthRes.status, 200);
      assert.strictEqual(healthRes.json().database, 'connected');

      // Find an IT/AI&DS student in SQLite to prove HOD cross-dept detail lookup is 403
      const nonCse = queryOne<{ id: string }>(
        "SELECT id FROM students WHERE LOWER(department) NOT LIKE '%cse%' AND LOWER(department) NOT LIKE '%computer science%' LIMIT 1"
      );
      if (nonCse) {
        const detailForbidden = await dispatchApp(isolatedApp, {
          path: `/api/auth/students/${nonCse.id}`,
          headers: { Authorization: 'Bearer valid-hod-jwt' },
        });
        assert.strictEqual(detailForbidden.status, 403, 'HOD must get 403 on cross-department student detail');
      }

      // General Placement & Training oversight (ganesh@uniqshift.com) views all departments without email/WhatsApp PII
      const placementRes = await dispatchApp(isolatedApp, {
        path: '/api/auth/students',
        headers: { Authorization: 'Bearer valid-placement-oversight-jwt' },
      });
      assert.strictEqual(placementRes.status, 200);
      const placementStudents = placementRes.json().students as any[];
      assert(placementStudents.length > hodStudents.length, 'Placement oversight should span all departments');
      for (const s of placementStudents) {
        assert.strictEqual(s.email, undefined);
        assert.strictEqual(s.whatsapp_number, undefined);
      }

      // Admin user directory never leaks phone numbers and protects super_admin role
      const adminUsersRes = await dispatchApp(isolatedApp, {
        path: '/api/admin/users',
        headers: { Authorization: 'Bearer valid-admin-jwt' },
      });
      assert.strictEqual(adminUsersRes.status, 200);
      for (const u of adminUsersRes.json().users) {
        assert.strictEqual(u.phone_number, undefined);
        assert.strictEqual(u.whatsapp_number, undefined);
      }

      const downgradeSelf = await dispatchApp(isolatedApp, {
        method: 'PATCH',
        path: '/api/admin/users/admin-root-1/role',
        headers: { Authorization: 'Bearer valid-admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'faculty' }),
      });
      assert.strictEqual(downgradeSelf.status, 403);
    });

    await test('Discovery Adapter Reliability: bounded retries, honest partial fallback statuses, and timestamp integrity', async () => {
      class RetryProbeAdapter extends SourceAdapter {
        readonly sourceId = 'src-probe';
        readonly platform = 'Devpost' as const;
        readonly sourceType = 'hackathon' as const;
        readonly fetchingMethod = 'Probe';
        async getCapabilityStatus() {
          return 'Active' as const;
        }
        async fetchEvents() {
          return { sourceId: this.sourceId, platform: this.platform, status: 'success' as const, events: [], durationMs: 0 };
        }
        async probeRetry(fetchImpl: typeof fetch) {
          return this.fetchWithRetry('https://example.test/api', {}, { fetchImpl, maxRetries: 2, baseDelayMs: 25, timeoutMs: 500 });
        }
      }

      const probe = new RetryProbeAdapter();
      let retryCalls = 0;
      const retrySuccess = await probe.probeRetry((async () => {
        retryCalls++;
        if (retryCalls === 1) return new Response('Server error', { status: 500 });
        return new Response('OK', { status: 200 });
      }) as typeof fetch);
      assert.strictEqual(retryCalls, 2);
      assert.strictEqual(retrySuccess.attempts, 2);
      assert.strictEqual(retrySuccess.response.status, 200);

      let notFoundCalls = 0;
      const skip404 = await probe.probeRetry((async () => {
        notFoundCalls++;
        return new Response('Not Found', { status: 404 });
      }) as typeof fetch);
      assert.strictEqual(notFoundCalls, 1, '404 must not trigger retries');
      assert.strictEqual(skip404.attempts, 1);

      // MyCareernet & CodeGalatta must NEVER masquerade fallback/unsupported records as live 'success'
      const mcnRes = await new MyCareernetAdapter().fetchEvents();
      assert.strictEqual(mcnRes.status, 'partial');
      assert.strictEqual(mcnRes.fetchMode, 'unsupported_static');
      assert.strictEqual(mcnRes.isFallback, true);
      assert.strictEqual(await new MyCareernetAdapter().getCapabilityStatus(), 'Unsupported');

      // Reset src-mycareernet last_successful_fetch and confirm DiscoveryEngine keeps it null on partial/fallback
      execute("UPDATE opportunity_sources SET last_successful_fetch = NULL WHERE id = 'src-mycareernet'");
      const eng = new DiscoveryEngine();
      await eng.runDiscovery('src-mycareernet');
      const mcnRow = queryOne<{ integration_status: string; last_successful_fetch: string | null }>(
        "SELECT integration_status, last_successful_fetch FROM opportunity_sources WHERE id = 'src-mycareernet'"
      )!;
      assert.strictEqual(mcnRow.integration_status, 'Unsupported');
      assert.strictEqual(mcnRow.last_successful_fetch, null, 'Fallback/unsupported runs must NEVER overwrite last_successful_fetch');

      // Verify Devpost parses real submission_period_dates, strips HTML from prizes, and filters for reputed organizers
      const crossYear = parseDevpostSubmissionDates('Nov 11, 2026 - Jan 11, 2027', Date.UTC(2026, 11, 10));
      assert(crossYear && crossYear.startIso.startsWith('2026-11-11') && crossYear.deadlineIso.startsWith('2027-01-11'));
      const sameYear = parseDevpostSubmissionDates('Oct 27 - Dec 22, 2026', Date.UTC(2026, 11, 10));
      assert(sameYear && sameYear.startIso.startsWith('2026-10-27') && sameYear.deadlineIso.startsWith('2026-12-22'));

      const origFetchLive = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            hackathons: [
              {
                id: 31572,
                title: 'Codegeist 2026',
                url: 'https://codegeist2026.devpost.com/',
                open_state: 'open',
                submission_period_dates: 'Oct 27 - Dec 22, 2026',
                prize_amount: '$<span data-currency-value>120,000</span>',
                displayed_location: { location: 'Online' },
                organization_name: 'Atlassian',
                featured: true,
                managed_by_devpost_badge: true,
                invite_only: false,
                registrations_count: 9197,
              },
              {
                id: 99999,
                title: 'Tiny Private Local Event',
                url: 'https://tiny-local.devpost.com/',
                open_state: 'open',
                submission_period_dates: 'Dec 01 - 30, 2026',
                prize_amount: '$0',
                displayed_location: { location: 'Online' },
                organization_name: 'RandomGroup',
                featured: false,
                managed_by_devpost_badge: false,
                invite_only: false,
                registrations_count: 12,
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch;
      try {
        const liveDevpost = await new DevpostAdapter().fetchEvents();
        assert.strictEqual(liveDevpost.status, 'success');
        assert.strictEqual(liveDevpost.isFallback, false);
        assert.strictEqual(liveDevpost.events.length, 1, 'Low-traction unknown events must be filtered out');
        assert.strictEqual(liveDevpost.events[0].company, 'Atlassian');
        assert.strictEqual(liveDevpost.events[0].prizeOrPerk, '$120,000 Prize Pool');
        assert(liveDevpost.events[0].registrationDeadline.startsWith('2026-12-22'));
      } finally {
        globalThis.fetch = origFetchLive;
      }

      // Ensure live fallback adapters record partial + error
      const origFetch = globalThis.fetch;
      globalThis.fetch = (async () => {
        throw new Error('Simulated offline socket');
      }) as typeof fetch;
      try {
        for (const adapter of [
          new DevpostAdapter(),
          new CodeforcesAdapter(),
          new CodeChefAdapter(),
          new LeetCodeAdapter(),
          new CodeGalattaAdapter(),
        ]) {
          // Clear CF static cache by reading only fallback path when cache stale/unavailable
          const r = await adapter.fetchEvents();
          if (r.status === 'success') {
            assert.strictEqual(r.fetchMode, 'cached_live', `${adapter.sourceId} may only succeed from a live cache`);
            assert.strictEqual(r.isFallback, false);
          } else if (r.status === 'partial') {
            assert.strictEqual(r.fetchMode, 'fallback_curated', `${adapter.sourceId} must identify curated fallback data`);
            assert.strictEqual(r.isFallback, true);
            assert(Boolean(r.error), `${adapter.sourceId} must preserve error reason`);
          } else {
            assert.strictEqual(r.status, 'failed');
            assert.strictEqual(r.fetchMode, 'failed', `${adapter.sourceId} must identify failed live fetches`);
            assert.strictEqual(r.isFallback, false);
            assert.strictEqual(r.events.length, 0, `${adapter.sourceId} must not return records as live after fetch failure`);
            assert(Boolean(r.error), `${adapter.sourceId} must preserve error reason`);
          }
        }
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    await test('SupabaseSyncService: idempotent Postgres opportunity upsert, legacy compatibility fallback, and cold-start hydration', async () => {
      const sampleOpp: OpportunityRecord = {
        id: 'opp-sync-1',
        external_id: 'cf-9999',
        title: 'Codeforces Global Round 99',
        organizer: 'Codeforces',
        company: 'Codeforces',
        sponsors: ['Codeforces'],
        category: 'Contest',
        opportunity_type: 'Competitive Programming',
        platform: 'Codeforces',
        source_url: 'https://codeforces.com/contest/9999',
        registration_url: 'https://codeforces.com/contest/9999',
        description: 'Official contest',
        eligibility: 'All coders',
        prize_or_perk: 'Rating',
        event_start: new Date(Date.now() + 5 * 86400000).toISOString(),
        event_end: new Date(Date.now() + 5 * 86400000 + 7200000).toISOString(),
        registration_deadline: new Date(Date.now() + 5 * 86400000).toISOString(),
        timezone: 'Asia/Kolkata',
        event_mode: 'online',
        contest_rating_type: 'Rated',
        tags: ['Codeforces'],
        verification_status: 'VERIFIED',
        approval_status: 'Approved',
        event_status: 'Upcoming',
        is_registration_url_valid: true,
        duplicate_group_id: null,
        is_duplicate_flagged: false,
        confidence_score: 0.95,
        discovered_at: new Date().toISOString(),
        last_verified_at: new Date().toISOString(),
        published_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const envOverride = {
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
        NODE_ENV: 'production',
      };

      // 1. Extended schema upsert succeeds cleanly
      let postedBody: any = null;
      const syncOk = await SupabaseSyncService.syncOpportunity(sampleOpp, {
        envOverride,
        fetchImpl: (async (_url: string, init?: RequestInit) => {
          postedBody = JSON.parse(String(init?.body || '{}'));
          return new Response('', { status: 201 });
        }) as typeof fetch,
      });
      assert.strictEqual(syncOk.synced, true);
      assert.strictEqual(syncOk.mode, 'upsert_external_key');
      assert.strictEqual(postedBody.external_key, 'codeforces:cf-9999');
      assert.strictEqual(postedBody.status, 'approved');

      // 2. Legacy fallback when external_key column is absent (400 -> base insert)
      let insertBody: any = null;
      const fallbackSync = await SupabaseSyncService.syncOpportunity(sampleOpp, {
        envOverride,
        fetchImpl: (async (url: string, init?: RequestInit) => {
          if (url.includes('on_conflict=external_key')) {
            return new Response('column external_key does not exist', { status: 400 });
          }
          if (url.includes('select=id')) {
            return new Response('[]', { status: 200 });
          }
          insertBody = JSON.parse(String(init?.body || '{}'));
          return new Response('', { status: 201 });
        }) as typeof fetch,
      });
      assert.strictEqual(fallbackSync.synced, true);
      assert.strictEqual(fallbackSync.mode, 'legacy_fallback');
      assert.strictEqual(insertBody.external_key, undefined);
      assert.strictEqual(insertBody.status, 'approved');

      // 3. Cold-start hydration imports missing Supabase row into SQLite
      const hydrated = await SupabaseSyncService.hydrateFromSupabase({
        envOverride,
        fetchImpl: (async (url: string) => {
          if (url.includes('discovery_sources')) {
            return new Response('[]', { status: 200 });
          }
          return new Response(
            JSON.stringify([
              {
                id: 'a1111111-1111-4111-8111-111111111111',
                external_key: 'devpost:hydrated-hack-2026',
                title: 'Hydrated Cloud Hackathon 2026',
                company_or_organizer: 'Google',
                description: 'Restored from Postgres',
                category: 'hackathon',
                eligibility: 'All Students',
                registration_url: 'https://devpost.com/hydrated-hack-2026',
                registration_deadline: new Date(Date.now() + 12 * 86400000).toISOString(),
                source: 'devpost',
                platform: 'Devpost',
                status: 'approved',
                approval_stage: 'Approved',
                event_status: 'Upcoming',
                updated_at: new Date().toISOString(),
                created_at: new Date().toISOString(),
              },
            ]),
            { status: 200 }
          );
        }) as typeof fetch,
      });
      assert.strictEqual(hydrated.hydratedOpportunities, 1);
      const restored = queryOne<OpportunityRecord>(
        "SELECT * FROM opportunities WHERE external_id = 'hydrated-hack-2026'"
      );
      assert.strictEqual(restored?.approval_status, 'Approved');
    });

    await test('NightlyCodingReportService: computes IST 22:00 clock, syncs LC/CF handles, notifies ONLY faculty recipients idempotently', async () => {
      // 16:30 UTC == 22:00 IST (UTC+5:30)
      const ist10PmUtc = new Date('2026-12-10T16:30:00.000Z');
      const istParts = getIstClockParts(ist10PmUtc);
      assert.strictEqual(istParts.dateKey, '2026-12-10');
      assert.strictEqual(istParts.hour, 22);
      assert.strictEqual(istParts.minute, 0);

      let persistedCalls = 0;
      let dispatchedRows: Array<any> = [];
      let sentAlready = false;

      const summary = await NightlyCodingReportService.executeNightlyCodingReport({
        mode: 'scheduled_10pm_ist',
        now: ist10PmUtc,
        force: false,
        deps: {
          fetchProfiles: async () => [
            { id: 'stu-1', full_name: 'Aarav', role: 'student', department: 'CSE', is_active: true },
            { id: 'stu-2', full_name: 'Diya', role: 'student', department: 'IT', is_active: true },
            { id: 'fac-1', full_name: 'Prof. Karthik', role: 'faculty', department: 'CSE', is_active: true },
            { id: 'fac-2', full_name: 'Prof. Meera', role: 'faculty', department: 'IT', is_active: true },
            { id: 'hod-1', full_name: 'Dr. Ramesh', role: 'hod', department: 'CSE', is_active: true },
          ],
          fetchCodingProfiles: async () => [
            { student_id: 'stu-1', platform: 'leetcode', handle_or_url: 'aarav_lc', total_solved: 100 },
            { student_id: 'stu-1', platform: 'codeforces', handle_or_url: 'aarav_cf', total_solved: 40 },
            { student_id: 'stu-2', platform: 'leetcode', handle_or_url: 'diya_lc', total_solved: 85 },
          ],
          fetchStats: async (platform, handle) => ({
            success: true,
            platform,
            handle,
            solvedCount: handle === 'aarav_lc' ? 120 : handle === 'aarav_cf' ? 55 : 90,
          }),
          persistStats: async () => {
            persistedCalls += 1;
          },
          hasNotificationForDate: async () => sentAlready,
          insertNotifications: async (rows) => {
            dispatchedRows = rows;
            sentAlready = true;
            return rows.length;
          },
        },
      });

      assert.strictEqual(persistedCalls, 3);
      assert.strictEqual(summary.profilesRefreshed, 3);
      assert.strictEqual(summary.studentCount, 2);
      assert.strictEqual(summary.facultyRecipients, 2);
      assert.strictEqual(summary.notificationsSent, 2);
      assert.strictEqual(summary.totals.leetcodeSolved, 210);
      assert.strictEqual(summary.totals.codeforcesSolved, 55);
      assert.deepStrictEqual(
        dispatchedRows.map((r) => r.recipient_id).sort(),
        ['fac-1', 'fac-2']
      );
      assert.strictEqual(dispatchedRows[0].type, 'announcement');
      assert.strictEqual(dispatchedRows[0].reference_id, 'daily-coding-report-2026-12-10');

      // Second call same IST day with force:false must skip idempotently
      const dupRun = await NightlyCodingReportService.executeNightlyCodingReport({
        mode: 'scheduled_10pm_ist',
        now: ist10PmUtc,
        force: false,
        deps: {
          hasNotificationForDate: async () => sentAlready,
        },
      });
      assert.strictEqual(dupRun.skippedReason, 'ALREADY_DISPATCHED_TODAY');
      assert.strictEqual(dupRun.notificationsSent, 0);

      // Verify POST /api/admin/coding/daily-report blocks non-super_admin roles
      const facultyDeny = await dispatchApp(app, {
        method: 'POST',
        path: '/api/admin/coding/daily-report',
        headers: {
          Authorization: 'Bearer valid-faculty-cse-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ skipRemoteSync: true }),
      });
      assert.strictEqual(facultyDeny.status, 403);
    });

    await test('Assessment import helpers: staff-only screenshot OCR & HackerRank URL SSRF validation', async () => {
      assert.strictEqual(
        parseHackerRankContestSlug('https://www.hackerrank.com/contests/nec-dsa-round-1/leaderboard'),
        'nec-dsa-round-1'
      );
      assert.strictEqual(parseHackerRankContestSlug('https://evil.example.com/contests/hack/leaderboard'), null);

      const assessApp = createApp({
        tokenVerifier: mockVerifier,
        assessmentDeps: {
          geminiApiKeyOverride: 'test-key-present',
          screenshotExtractor: async () => [
            { rank: 1, identifier: '22cs001_hr', score: 94, status: 'Submitted' },
          ],
          hackerRankFetcher: async (slug) => ({
            ok: true,
            statusCode: 200,
            rows: [{ rank: 1, identifier: `${slug}_top`, score: 100, status: 'Submitted' }],
          }),
        },
      });

      // Students, HOD, and Principal must receive 403 Forbidden (only Faculty may import/upload assessment results)
      const stuShotDeny = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/extract-screenshot',
        headers: { Authorization: 'Bearer valid-student-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png' }),
      });
      assert.strictEqual(stuShotDeny.status, 403);

      const hodShotDeny = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/extract-screenshot',
        headers: { Authorization: 'Bearer valid-hod-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png' }),
      });
      assert.strictEqual(hodShotDeny.status, 403);

      const principalHrDeny = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/fetch-hackerrank',
        headers: { Authorization: 'Bearer valid-principal-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contestUrl: 'https://www.hackerrank.com/contests/nec-test/leaderboard' }),
      });
      assert.strictEqual(principalHrDeny.status, 403);

      // Non-HackerRank URL rejected cleanly with 400
      const badUrlRes = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/fetch-hackerrank',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contestUrl: 'https://internal.local/admin' }),
      });
      assert.strictEqual(badUrlRes.status, 400);

      // Faculty screenshot extraction succeeds with structured rows
      const okShot = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/extract-screenshot',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png', maxMarks: 100 }),
      });
      assert.strictEqual(okShot.status, 200);
      assert.strictEqual(okShot.json().rows[0].score, 94);

      // Super Admin previewing Faculty Workspace also succeeds cleanly (200)
      const adminPreviewShot = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/extract-screenshot',
        headers: { Authorization: 'Bearer valid-admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png', maxMarks: 100 }),
      });
      assert.strictEqual(adminPreviewShot.status, 200);

      // Faculty public HackerRank fetch succeeds
      const okHr = await dispatchApp(assessApp, {
        method: 'POST',
        path: '/api/assessments/fetch-hackerrank',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contestUrl: 'https://www.hackerrank.com/contests/nec-test/leaderboard' }),
      });
      assert.strictEqual(okHr.status, 200);
      assert.strictEqual(okHr.json().rows[0].identifier, 'nec-test_top');

      // Missing Gemini API key fails closed cleanly with 503
      const noKeyApp = createApp({
        tokenVerifier: mockVerifier,
        assessmentDeps: { geminiApiKeyOverride: '' },
      });
      const unconfRes = await dispatchApp(noKeyApp, {
        method: 'POST',
        path: '/api/assessments/extract-screenshot',
        headers: { Authorization: 'Bearer valid-faculty-cse-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png' }),
      });
      assert.strictEqual(unconfRes.status, 503);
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
