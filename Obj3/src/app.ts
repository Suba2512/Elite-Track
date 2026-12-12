import express, { Request } from 'express';
import cors from 'cors';
import { ENV } from './config/env.js';
import { queryOne } from './db/database.js';
import { authMiddleware, TokenVerifier } from './middleware/authMiddleware.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createRateLimiter, securityHeaders } from './middleware/securityMiddleware.js';
import { AdminDataStore, createAdminRouter } from './routes/adminRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import {
  CodingMetricsPersister,
  CodingProfileDeleter,
  SelfReportedCodeChefPersister,
  CodingSyncFetcher,
  TargetStudentResolver,
  codingRouter,
  createCodingRouter,
} from './routes/codingRoutes.js';
import { discoveryRouter } from './routes/discoveryRoutes.js';
import { notificationRouter } from './routes/notificationRoutes.js';
import { opportunityRouter } from './routes/opportunityRoutes.js';
import { studentRouter } from './routes/studentRoutes.js';
import { whatsappRouter } from './routes/whatsappRoutes.js';
import { assessmentRouter, createAssessmentRouter, HackerRankFetcherFn, ScreenshotExtractorFn } from './routes/assessmentRoutes.js';
import { DiscoveryEngine } from './services/discovery/DiscoveryEngine.js';

export interface AppSecurityOptions {
  tokenVerifier?: TokenVerifier;
  allowedOrigins?: string[];
  codingFetcher?: CodingSyncFetcher;
  codingPersister?: CodingMetricsPersister;
  codingManualCodeChefPersister?: SelfReportedCodeChefPersister;
  codingProfileDeleter?: CodingProfileDeleter;
  codingTargetResolver?: TargetStudentResolver;
  adminStore?: AdminDataStore;
  discoveryEngine?: DiscoveryEngine;
  assessmentDeps?: {
    screenshotExtractor?: ScreenshotExtractorFn;
    hackerRankFetcher?: HackerRankFetcherFn;
    geminiApiKeyOverride?: string;
  };
}

export interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

export function createApp(options: AppSecurityOptions = {}) {
  const application = express();
  const allowedOrigins = (options.allowedOrigins || ENV.ALLOWED_ORIGINS).map((o) =>
    o.trim().replace(/\/+$/, '')
  );

  application.disable('x-powered-by');
  application.use(securityHeaders);

  // Strict origin allowlist CORS (never wildcard '*')
  application.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          // Allow non-browser / same-host requests (webhooks & health checks still enforce auth/HMAC)
          return callback(null, true);
        }
        const normalized = origin.trim().replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error('CORS_ORIGIN_NOT_ALLOWED'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization'],
      credentials: true,
    })
  );

  // Reject disallowed CORS errors cleanly with 403 instead of 500 stack leakage
  application.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.message === 'CORS_ORIGIN_NOT_ALLOWED') {
      res.status(403).json({ error: 'Forbidden: Origin not allowed by CORS policy.' });
      return;
    }
    next(err);
  });

  // Preserve exact raw bytes for Meta X-Hub-Signature-256 verification (allow larger payloads for screenshot uploads)
  application.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );
  application.use(express.urlencoded({ extended: true, limit: '1mb' }));
  application.use(requestLogger);

  // Rate limiters
  const apiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120, keyPrefix: 'api' });
  const sensitiveRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'sensitive' });

  // Public health check endpoint (verifies database readiness cleanly)
  application.get('/api/health', (_req, res) => {
    try {
      queryOne('SELECT 1 AS ok');
      res.json({
        status: 'ok',
        database: 'connected',
        service: 'Elite Track Discovery & Distribution Backend (Obj3)',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'unavailable',
        service: 'Elite Track Discovery & Distribution Backend (Obj3)',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Root landing handler
  application.get('/', (_req, res) => {
    res.redirect(302, ENV.APP_URL);
  });

  application.use('/api', apiRateLimiter);
  application.use('/api/notifications', sensitiveRateLimiter);
  application.use('/api/auth', sensitiveRateLimiter);

  // Meta WhatsApp Webhook mounts before Bearer auth and verifies its own secret/HMAC
  application.use('/api/whatsapp', whatsappRouter);

  // Server-side Supabase JWT Authentication context middleware for all protected /api routes
  application.use(
    options.tokenVerifier ? (createAuthMiddlewareWrapper(options.tokenVerifier) as any) : (authMiddleware as any)
  );

  // Protected API Endpoints
  application.use('/api/discovery', discoveryRouter);
  application.use('/api/opportunities', opportunityRouter);
  application.use('/api/student', studentRouter);
  application.use('/api/notifications', notificationRouter);
  application.use('/api/auth', authRouter);
  application.use(
    '/api/admin',
    createAdminRouter({
      store: options.adminStore,
      discoveryEngine: options.discoveryEngine,
    })
  );
  application.use(
    '/api/assessments',
    options.assessmentDeps ? createAssessmentRouter(options.assessmentDeps) : assessmentRouter
  );
  application.use(
    '/api/coding',
    options.codingFetcher || options.codingPersister || options.codingManualCodeChefPersister ||
    options.codingProfileDeleter || options.codingTargetResolver
      ? createCodingRouter({
          fetcher: options.codingFetcher,
          persister: options.codingPersister,
          manualCodeChefPersister: options.codingManualCodeChefPersister,
          profileDeleter: options.codingProfileDeleter,
          targetResolver: options.codingTargetResolver,
        })
      : codingRouter
  );

  // Centralized error handling
  application.use(errorHandler);

  return application;
}

import { createAuthMiddleware } from './middleware/authMiddleware.js';
function createAuthMiddlewareWrapper(verifier: TokenVerifier) {
  return createAuthMiddleware(verifier);
}

export const app = createApp();
