// Supabase Edge Runtime — stateless, strictly read-only Binance proxy for Web clients.
// Never persists or logs user API keys or secrets.
import { createBinanceProxyHandler } from './handler.ts';

Deno.serve(createBinanceProxyHandler(fetch));
