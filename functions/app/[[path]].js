export function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();

  // File requests should retain Pages' normal asset handling.
  const file = url.pathname.split('/').at(-1);
  if (file && /\.[a-z0-9]+$/i.test(file) && !request.headers.get('accept')?.includes('text/html')) return next();

  // Serving the app shell internally keeps route parameters and auth
  // query strings/fragments in the browser's original URL.
  return env.ASSETS.fetch(new Request(new URL('/app/', url), { method: request.method }));
}
