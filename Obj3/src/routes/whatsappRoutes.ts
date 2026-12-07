import { Router, Request, Response } from 'express';
import { ENV } from '../config/env.js';
import { RawBodyRequest } from '../app.js';
import { WhatsAppService } from '../services/notifications/WhatsAppService.js';

export const whatsappRouter = Router();

/**
 * Meta WhatsApp Webhook Verification endpoint.
 * Documentation: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components
 */
whatsappRouter.get('/webhook', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && typeof token === 'string' && token === ENV.WHATSAPP_VERIFY_TOKEN) {
    console.log('[WhatsApp Webhook] Verification successful. Challenge confirmed.');
    res.status(200).send(challenge);
  } else {
    console.warn('[WhatsApp Webhook] Verification failed. Tokens do not match.');
    res.sendStatus(403);
  }
});

/**
 * Meta WhatsApp Webhook event intake with strict X-Hub-Signature-256 HMAC verification.
 */
whatsappRouter.post('/webhook', (req: RawBodyRequest, res: Response) => {
  const signature = req.header('x-hub-signature-256');
  const rawBody = req.rawBody;

  if (!ENV.WHATSAPP_APP_SECRET) {
    res.status(503).json({ error: 'Webhook verification secret is not configured on server.' });
    return;
  }

  if (!WhatsAppService.verifyWebhookSignature(rawBody, signature, ENV.WHATSAPP_APP_SECRET)) {
    console.warn('[WhatsApp Webhook] Rejected webhook with missing or invalid X-Hub-Signature-256.');
    res.status(401).json({ error: 'Unauthorized: Invalid webhook signature.' });
    return;
  }

  const result = WhatsAppService.processWebhookPayload(req.body);
  res.status(200).json({ status: 'ok', processed: result.processedCount });
});
