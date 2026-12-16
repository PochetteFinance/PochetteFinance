// Supabase Edge Runtime. Only Supabase Auth receives the user's bearer token.
// No service role, database access, tools, prompt logs or conversation storage.
import { createHandler } from "./handler.ts";

import { membershipGate } from "../_shared/membership.ts";
const env = (name: string) => Deno.env.get(name);
Deno.serve(createHandler(env, fetch, membershipGate(env)));
