// Supabase Edge Runtime — Verified Billing Provider Webhook Receiver.
// Remains disabled (HTTP 503) until BILLING_WEBHOOK_SECRET is configured.
import { createBillingWebhookHandler } from './handler.ts';

const env = (name: string) => Deno.env.get(name);
Deno.serve(createBillingWebhookHandler(env, fetch));
