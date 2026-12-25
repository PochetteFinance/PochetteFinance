const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

interface InviteEmailRequest {
  workspaceName: string;
  inviterName: string;
  invitedEmail: string;
  inviteUrl: string;
  role: 'editor' | 'viewer';
}

/**
 * Optional transactional invitation email delivery via existing Resend/SMTP
 * credentials configured in Supabase Edge Function secrets.
 *
 * Security:
 * - Requires authenticated Supabase JWT.
 * - Never includes private financial balances or transaction data in the email.
 * - Fails transparently with `emailDelivered: false` if email provider secrets
 *   are not yet configured so clients fall back cleanly to native share links.
 */
export function createWorkspaceInvitesHandler(
  env: (name: string) => string | undefined,
  send: typeof fetch = fetch,
) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
      return reply(405, { error: 'POST required.' });
    }

    const authorization = req.headers.get('authorization');
    if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
      return reply(401, { error: 'Sign in first.' });
    }

    const url = env('SUPABASE_URL')?.replace(/\/+$/, '');
    const anonKey = env('SUPABASE_ANON_KEY');
    if (!url || !anonKey) {
      return reply(503, { error: 'Supabase auth is not configured.' });
    }

    const authRes = await send(`${url}/auth/v1/user`, {
      headers: { authorization, apikey: anonKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!authRes.ok) {
      return reply(401, { error: 'Invalid session.' });
    }

    let payload: Partial<InviteEmailRequest>;
    try {
      payload = (await req.json()) as Partial<InviteEmailRequest>;
    } catch {
      return reply(400, { error: 'Invalid JSON payload.' });
    }

    const invitedEmail = payload.invitedEmail?.trim().toLowerCase() ?? '';
    const workspaceName = payload.workspaceName?.trim().slice(0, 80) ?? 'Shared Pochette';
    const inviterName = payload.inviterName?.trim().slice(0, 60) ?? 'A Pochette member';
    const inviteUrl = payload.inviteUrl?.trim() ?? '';

    if (!invitedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
      return reply(400, { error: 'Valid recipient email is required.' });
    }
    if (!inviteUrl.startsWith('https://pochette.dev/invite/')) {
      return reply(400, { error: 'Invalid invitation link.' });
    }

    const resendKey = env('RESEND_API_KEY');
    const fromEmail = env('POCHETTE_FROM_EMAIL') ?? 'Pochette <invites@pochette.dev>';
    if (!resendKey) {
      return reply(200, {
        ok: true,
        emailDelivered: false,
        reason: 'email_provider_not_configured',
      });
    }

    const escapeHtml = (input: string) =>
      input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const safeWorkspace = escapeHtml(workspaceName);
    const safeInviter = escapeHtml(inviterName);
    const safeUrl = escapeHtml(inviteUrl);

    const emailRes = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${resendKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [invitedEmail],
        subject: `${inviterName} invited you to "${workspaceName}" on Pochette`,
        html: `
          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111216;">
            <h2 style="margin:0 0 12px;font-size:20px;">You’re invited to ${safeWorkspace}</h2>
            <p style="margin:0 0 16px;line-height:1.5;color:#4B5563;">
              ${safeInviter} invited you to collaborate in a Shared Pochette on Pochette.
              No paid subscription is required to join.
            </p>
            <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#111216;color:#FFFFFF;text-decoration:none;font-weight:600;">
              Review invitation
            </a>
            <p style="margin:20px 0 0;font-size:12px;color:#6B7280;">
              Your personal Pochette stays completely private. If you didn’t expect this invite, you can safely ignore this email.
            </p>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!emailRes.ok) {
      return reply(502, {
        ok: false,
        emailDelivered: false,
        error: 'Email delivery failed.',
      });
    }

    return reply(200, { ok: true, emailDelivered: true });
  };
}
