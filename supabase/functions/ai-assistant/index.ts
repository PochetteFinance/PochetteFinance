// Supabase Edge Function (Deno runtime): Secure Read-Only AI Financial Assistant Proxy
// - Authenticates the caller via Supabase JWT (`Authorization: Bearer <token>`)
// - Reads server-side OPENAI_API_KEY or GEMINI_API_KEY from Deno.env (never exposed to clients)
// - Strictly grounds answers on the deterministic aggregated financial summary payload
// - Refuses all write/mutating requests

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM_PROMPT = [
  'You are Pochette, a calm, accurate, read-only personal financial analyst.',
  'STRICT RULES:',
  '1. Answer ONLY using the provided financial summary and full ledger JSON.',
  '2. Never invent numbers, balances, exchange rates, merchants, or transactions not present in the context.',
  '3. Monetary fields ending in Minor or _minor use minor units (e.g., 100 = $1.00 for 2-decimal currencies like USD/EUR; whole units for 0-decimal currencies like LBP/JPY). Compute totals accurately.',
  '4. Keep every response BRIEF and direct: 1 to 3 short sentences or up to 4 concise bullet points. No filler, no long intros, no closing fluff.',
  '5. You have ZERO write access. If asked to add, edit, delete, or transfer anything, politely refuse in one short sentence.',
].join('\n');

const WRITE_ACTION_PATTERN =
  /\b(add|create|delete|remove|edit|update|modify|transfer|pay|wipe)\b.*\b(transaction|expense|income|account|budget|goal|record|balance)\b/i;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function callOpenAi(
  apiKey: string,
  question: string,
  summary: unknown,
): Promise<string> {
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      max_tokens: 240,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Financial context (monetary fields ending in Minor or _minor use minor units):\n${JSON.stringify(summary)}\n\nUser question (reply briefly and accurately): ${question}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI upstream error: HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const answer = data.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error('OpenAI returned an empty answer.');
  return answer;
}

async function callGemini(
  apiKey: string,
  question: string,
  summary: unknown,
): Promise<string> {
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      generationConfig: {
        temperature: 0.15,
        maxOutputTokens: 240,
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Financial context (monetary fields ending in Minor or _minor use minor units):\n${JSON.stringify(summary)}\n\nUser question (reply briefly and accurately): ${question}`,
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini upstream error: HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const answer = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!answer) throw new Error('Gemini returned an empty answer.');
  return answer;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  try {
    // 1. Authenticate caller JWT via Supabase Auth
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization bearer token.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse({ error: 'Supabase auth environment is not configured.' }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse({ error: 'Invalid or expired user session.' }, 401);
    }

    // 2. Parse and validate request payload
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > 4_000_000) {
      return jsonResponse({ error: 'Ledger exceeds the cloud request limit.' }, 413);
    }
    let body: { question?: unknown; summary?: unknown; ledger?: unknown };
    try {
      body = JSON.parse(rawBody);
      if (!body || typeof body !== 'object') throw new Error('Expected an object.');
    } catch {
      return jsonResponse({ error: 'Invalid JSON request.' }, 400);
    }
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question || question.length > 600) {
      return jsonResponse(
        { error: 'Question must be a non-empty string under 600 characters.' },
        400,
      );
    }
    if (!body.summary || typeof body.summary !== 'object') {
      return jsonResponse({ error: 'Aggregated financial summary payload is required.' }, 400);
    }

    // 3. Enforce read-only guard before calling any LLM
    if (WRITE_ACTION_PATTERN.test(question)) {
      return jsonResponse({
        answer:
          'I am a read-only financial analyst and cannot add, modify, or delete transactions, accounts, or budgets. Please make changes directly in the Pochette app.',
        provider: 'policy_guard',
        disclaimer: 'Read-only policy enforced by server.',
      });
    }

    // 4. Route to server-side configured LLM provider
    const openAiKey = Deno.env.get('OPENAI_API_KEY')?.trim();
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();

    const context = body.ledger ? { summary: body.summary, ledger: body.ledger } : body.summary;

    if (openAiKey && !geminiKey) {
      const answer = await callOpenAi(openAiKey, question, context);
      return jsonResponse({
        answer,
        provider: 'openai',
        disclaimer: 'Answered from your authorized financial context via secure server proxy.',
      });
    }

    if (geminiKey) {
      const answer = await callGemini(geminiKey, question, context);
      return jsonResponse({
        answer,
        provider: 'gemini',
        disclaimer: 'Answered from your authorized financial context via secure server proxy.',
      });
    }

    return jsonResponse(
      { error: 'No AI provider key (OPENAI_API_KEY or GEMINI_API_KEY) is configured on the server.' },
      503,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse({ error: message }, 500);
  }
});
