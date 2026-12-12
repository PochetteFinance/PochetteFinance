import { createHandler } from './handler.ts';

const config: Record<string, string> = {
  SUPABASE_URL: 'https://example.test',
  SUPABASE_ANON_KEY: 'public',
  GEMINI_API_KEY: 'private',
};
const summary = { baseCurrency: 'USD', summary: { expenseMinor: 2150 } };
const payload = { question: 'What did I spend?', summary };
function request(body: unknown = payload, token = 'Bearer session') {
  return new Request('https://example.test', {
    method: 'POST',
    headers: { authorization: token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
function assert(value: unknown): asserts value {
  if (!value) throw new Error('Assertion failed');
}
function setup(authStatus = 200, modelStatus = 200) {
  const calls: Request[] = [];
  const handler = createHandler((name) => config[name], async (url, init) => {
    const req = new Request(url, init);
    if (req.url.endsWith('/auth/v1/user')) return Response.json({ id: 'user' }, { status: authStatus });
    calls.push(req);
    return Response.json({
      candidates: [{
        finishReason: 'STOP',
        content: {
          parts: [{ thought: true, text: 'internal' }, { text: 'First ' }, { text: 'second' }],
        },
      }],
    }, { status: modelStatus });
  });
  return { handler, calls };
}
Deno.test('requires a valid session', async () => {
  const { handler, calls } = setup(401);
  assert((await handler(request(payload, ''))).status === 401);
  assert((await handler(request())).status === 401);
  assert(!calls.length);
});
Deno.test('summary only, no credentials in model prompt or URL', async () => {
  const { handler, calls } = setup();
  const result = await (await handler(request())).json();
  assert(result.answer === 'First second' && result.provider === 'gemini');
  const req = calls[0];
  assert(!req.headers.has('authorization') && req.headers.get('x-goog-api-key') === 'private');
  const body = await req.text();
  assert(!req.url.includes('private') && !body.includes('private') && !body.includes('session'));
  const prompt = JSON.parse(body).contents[0].parts[0].text;
  assert(prompt.includes('2150') && !prompt.includes('"ledger"'));
});
Deno.test('includes shared transactions but strips private fields', async () => {
  const { handler, calls } = setup();
  const ledger = {
    baseCurrency: 'USD',
    accounts: [],
    transactions: [{ merchant: 'Cafe', notes: 'secret note', deviceId: 'secret id' }],
  };
  assert((await handler(request({ ...payload, ledger }))).ok);
  const body = await calls[0].text();
  assert(body.includes('Cafe') && !body.includes('secret'));
});
Deno.test('rejects invalid or oversized input and intercepts write commands', async () => {
  const { handler, calls } = setup();
  assert((await handler(request({ ...payload, ledger: [] }))).status === 400);
  assert((await handler(request({ ...payload, question: 'x'.repeat(4000001) }))).status === 413);
  assert(
    (await (await handler(request({ ...payload, question: 'Delete my transactions' }))).json())
      .provider === 'policy_guard',
  );
  assert(!calls.length);
});
Deno.test('provider errors are sanitized', async () => {
  const { handler } = setup(200, 500);
  const res = await handler(request());
  assert(res.status === 502 && !(await res.text()).includes('internal'));
});
Deno.test('warm worker throttles repeated requests', async () => {
  const { handler, calls } = setup();
  for (let i = 0; i < 30; i++) assert((await handler(request())).ok);
  assert((await handler(request())).status === 429 && calls.length === 30);
});

function sequence(...responses: (Response | Error)[]) {
  const calls: string[] = [];
  const handler = createHandler((name) => config[name], async (url) => {
    if (String(url).endsWith('/auth/v1/user')) return Response.json({ id: 'user' });
    calls.push(String(url));
    const next = responses.shift();
    if (!next || next instanceof Error) throw next;
    return next;
  });
  return { handler, calls };
}
const success = () =>
  Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }] });
Deno.test('quota cooldown skips exhausted models on the next question', async () => {
  const { handler, calls } = sequence(
    new Response(null, { status: 429, headers: { 'Retry-After': '30' } }),
    new Response(null, { status: 503 }),
    success(),
    success(),
  );
  assert((await handler(request())).ok);
  assert((await handler(request())).ok);
  assert(
    calls.length === 4 && calls[0].includes('3.5-flash-lite') && calls[1].includes('3.1-flash-lite') &&
      calls[2].includes('3.6-flash') && calls[3] === calls[2],
  );
});
Deno.test('timeout and empty answer fall through to a complete response', async () => {
  const { handler, calls } = sequence(
    new DOMException('timeout', 'TimeoutError'),
    Response.json({ candidates: [] }),
    success(),
  );
  assert((await handler(request())).ok && calls.length === 3);
});
Deno.test('stop on authentication errors or content blocks', async () => {
  for (
    const res of [
      new Response(null, { status: 403 }),
      Response.json({ promptFeedback: { blockReason: 'SAFETY' } }),
      Response.json({ candidates: [{ finishReason: 'SAFETY' }] }),
    ]
  ) {
    const { handler, calls } = sequence(res, success());
    assert(!(await handler(request())).ok && calls.length === 1);
  }
});
Deno.test('all models busy returns 429 without retry storms', async () => {
  const { handler, calls } = sequence(...[1, 2, 3].map(() => new Response(null, { status: 429 })));
  for (let i = 0; i < 2; i++) assert((await handler(request())).status === 429);
  assert(calls.length === 3);
});
