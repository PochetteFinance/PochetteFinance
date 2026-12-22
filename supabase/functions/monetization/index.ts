// Supabase Edge Runtime — Authoritative monetization, promo-code validation,
// and referral attribution/reward endpoint.
import { createMonetizationHandler } from './handler.ts';

const env = (name: string) => Deno.env.get(name);
Deno.serve(createMonetizationHandler(env, fetch));
