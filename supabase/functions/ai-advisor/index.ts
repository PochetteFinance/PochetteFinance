// Supabase Edge Runtime. Queries only the signed-in user's synced tables via RLS
// using their Bearer JWT. No service_role, no conversation storage, strictly read-only.
import { createAdvisorHandler } from "./handler.ts";

Deno.serve(createAdvisorHandler((name) => Deno.env.get(name)));
