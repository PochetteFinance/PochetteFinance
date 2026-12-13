// Supabase Edge Runtime — permanently deletes the authenticated user's ledger data and auth account.
import { createDeleteAccountHandler } from './handler.ts';

Deno.serve(createDeleteAccountHandler((name) => Deno.env.get(name)));
