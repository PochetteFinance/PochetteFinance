// Supabase Edge Runtime. Only Supabase Auth receives the user's bearer token.
// No service role, database access, tools, prompt logs or conversation storage.
import { createHandler } from "./handler.ts";

Deno.serve(createHandler((name) => Deno.env.get(name)));
