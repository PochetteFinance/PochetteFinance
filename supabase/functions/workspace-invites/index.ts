import { createWorkspaceInvitesHandler } from './handler.ts';

Deno.serve(createWorkspaceInvitesHandler((name) => Deno.env.get(name)));
