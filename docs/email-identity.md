# Pochette email identity

| Address | Use |
| --- | --- |
| `noreply@pochette.dev` | Outgoing authentication and transactional email |
| `support@pochette.dev` | Customer support, membership questions, and feedback |
| `hello@pochette.dev` | General inquiries and partnerships |
| `privacy@pochette.dev` | Privacy, data access, and account deletion requests |
| `security@pochette.dev` | Private vulnerability reports |

The app and landing page share the public addresses in `src/constants/contact.ts`. Contact links open a draft in the visitor's email client with a subject. They do not prefill account information, financial records, or diagnostics.

## Brevo and Supabase SMTP

1. In Brevo, check that the authenticated domain and existing DNS records are healthy. Add or verify the sender **Pochette <noreply@pochette.dev>**.
2. In the hosted Supabase project under **Authentication → Email → SMTP Settings**, enable custom SMTP. Set sender name to **Pochette**, sender email to `noreply@pochette.dev`, host to `smtp-relay.brevo.com`, and port to `587`. Use the SMTP login and SMTP key shown in Brevo. Keep the key in the Supabase dashboard. It does not belong in Cloudflare Pages variables, public app variables, or the repository.
3. Turn off click tracking or URL rewriting for auth emails in Brevo. Supabase verification links contain single-use tokens and should reach recipients intact.
4. Under **Authentication → URL Configuration**, keep Site URL `https://pochette.dev/app/`. Keep the exact web callbacks `https://pochette.dev/app/auth/confirmed` and `https://pochette.dev/app/reset-password`, the native callbacks `pochette://auth/confirmed` and `pochette://reset-password`, and any Render callbacks still in use.

[Brevo SMTP instructions](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) · [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## Install the auth templates

In the Supabase project under **Authentication → Email → Templates**, set the subject and paste the entire HTML file into the corresponding template editor.

| Supabase template | Subject | Repository file |
| --- | --- | --- |
| Confirm signup | Confirm your Pochette email | [confirmation.html](../supabase/templates/confirmation.html) |
| Reset password | Reset your Pochette password | [recovery.html](../supabase/templates/recovery.html) |
| Change email address | Confirm your Pochette email change | [email-change.html](../supabase/templates/email-change.html) |
| Magic link | Your Pochette sign-in link | [magic-link.html](../supabase/templates/magic-link.html) |
| Invite user | You’re invited to Pochette | [invite.html](../supabase/templates/invite.html) |

All buttons use Supabase's `{{ .ConfirmationURL }}`, which retains the authentication token and configured redirect. The email change template also uses `{{ .NewEmail }}` and can be used for each message in Supabase's secure email change flow. The app currently has signup and password recovery flows. The email change, magic link, and invitation templates are available for existing Supabase workflows, with no new app UI or auth methods enabled by installing the HTML.

Templates use presentation tables, inline styles, system fonts, and a small PNG from `https://pochette.dev/assets/pochette-mark.png`. The Pochette wordmark and action remain text so the message is readable with images blocked. [Supabase email template variables](https://supabase.com/docs/guides/auth/auth-email-templates)

## Cloudflare Email Routing

Brevo handles sending. Inbound support and inquiry addresses require separate routing.

1. In the Cloudflare zone for `pochette.dev`, set up **Email Routing**. If another service already handles inbound mail, confirm the intended MX migration before changing DNS. Retain the existing Brevo authentication records and a single valid policy record for each applicable SPF and DMARC name.
2. Verify the intended destination mailboxes. Add individual routes for `support`, `hello`, `privacy`, and `security`. Restrict the privacy and security destinations to the people responsible for those requests. `noreply` is an outbound sender and does not need an inbound route.
3. Send a test from a separate email account to each address and confirm receipt in the intended mailbox. Forwarding does not grant the ability to send replies from the Pochette address. Configure a verified outbound sender or mailbox before replying as that identity.
4. After installing the Supabase templates, request fresh signup and password reset emails using a test account. Confirm that links land on the correct web or mobile route and complete the flow. Test any enabled email change, invitation, or magic link flow separately. Check a received message in Gmail, Outlook, and Apple Mail, including a narrow screen and images blocked.

[Cloudflare Email Routing setup](https://developers.cloudflare.com/email-routing/get-started/enable-email-routing/)
