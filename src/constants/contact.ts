export const POCHETTE_EMAIL = {
  noreply: 'noreply@pochette.dev',
  support: 'support@pochette.dev',
  hello: 'hello@pochette.dev',
  privacy: 'privacy@pochette.dev',
  security: 'security@pochette.dev',
} as const;

export type ContactAddress = Exclude<keyof typeof POCHETTE_EMAIL, 'noreply'>;

export function contactHref(
  address: ContactAddress,
  subject: string,
  body?: string,
): `mailto:${string}` {
  const params = [`subject=${encodeURIComponent(subject)}`];
  if (body) {
    params.push(`body=${encodeURIComponent(body)}`);
  }
  return `mailto:${POCHETTE_EMAIL[address]}?${params.join('&')}`;
}
