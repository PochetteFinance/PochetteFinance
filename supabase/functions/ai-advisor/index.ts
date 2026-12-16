// Supabase Edge Runtime. Queries only the signed-in user's synced tables via RLS
// using their Bearer JWT. No service_role, no conversation storage, strictly read-only.
import { createAdvisorHandler } from "./handler.ts";

import { membershipGate } from "../_shared/membership.ts";
const env = (name: string) => Deno.env.get(name);
Deno.serve(createAdvisorHandler(env, fetch, membershipGate(env)));
