import crypto from 'node:crypto';
import {
  ALLOWED_DEMO_TABLES,
  SQLGuardError,
  validateAndEnforceLimit,
} from '../web/src/ai/sqlGuard.js';

const MAX_QUESTION_LEN = 300;
const CACHE_TTL_SEC = 86400; // 24h
const IP_DAILY_CAP = 20;
const GLOBAL_DAILY_CAP = 100;
const LLM_TIMEOUT_MS = 15000;
const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_MODEL = 'openai/gpt-oss-120b';

// Compact exact schema context derived from web/public/data/agg_tables.json & ai/metrics.yml (minimized tokens for Groq 8K TPM headroom)
const SERVER_SYSTEM_PROMPT = `Return ONLY valid JSON: {"action":"answer"|"clarify"|"refuse","reason":"...","sql":"..."}.
Aggregated DuckDB tables ONLY (no order_id, customer_id, or review text):
agg_monthly(purchase_month, delivered_orders, new_delivered_customers, eligible_90d_customers, repeat_90d_customers, repeat_90d_rate, late_orders, late_rate, total_order_value, avg_order_value, mean_review_score, LOW_N)
agg_category(order_category, delivered_orders, eligible_90d_customers, repeat_90d_customers, repeat_90d_rate, late_orders, late_rate, total_order_value, avg_order_value, mean_review_score, share_1_2_star, LOW_N)
agg_state(customer_state, delivered_orders, eligible_90d_customers, repeat_90d_customers, repeat_90d_rate, late_orders, late_rate, total_order_value, avg_order_value, mean_review_score, LOW_N)
agg_payment_type(primary_payment_type, delivered_orders, eligible_90d_customers, repeat_90d_customers, repeat_90d_rate, avg_installments, total_order_value, avg_order_value, mean_review_score, LOW_N)
agg_delay_bucket(delay_bucket ['early','on time','1-3 days late','4-7 days late','8+ days late'], bucket_sort_order, delivered_orders, mean_delay_days, reviewed_orders, low_star_orders, mean_review_score, share_1_2_star, eligible_90d_customers, repeat_90d_customers, repeat_90d_rate, LOW_N)
Rules:
1. repeat_90d_rate = SUM(repeat_90d_customers)*1.0/SUM(eligible_90d_customers); late_rate = SUM(late_orders)*1.0/SUM(delivered_orders).
2. Exclude LOW_N=TRUE rows (WHERE NOT LOW_N) before ranking states, categories, or payment types unless an explicit min count is specified.
3. Read-only SELECT or WITH ONLY; no comments (-- or /* */), semicolons, or LIMIT > 1000.
4. Return action="refuse" for customer/order IDs, review text, DDL/DML, system tables, or unrelated topics; "clarify" if metric/window is ambiguous.`;

// Warm-instance memory fallback when Vercel KV / Upstash env vars are unset
const memCache = new Map();
const memCounters = new Map();

function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function kvCmd(kv, ...args) {
  const res = await fetch(`${kv.url}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kv.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`KV error HTTP ${res.status}`);
  const data = await res.json();
  return data.result;
}

async function cacheGet(key) {
  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCmd(kv, 'GET', key);
      return raw ? JSON.parse(raw) : null;
    } catch {}
  }
  const hit = memCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  if (hit) memCache.delete(key);
  return null;
}

async function cacheSet(key, val, ttlSec = CACHE_TTL_SEC) {
  const kv = getKvConfig();
  if (kv) {
    try {
      await kvCmd(kv, 'SET', key, JSON.stringify(val), 'EX', String(ttlSec));
      return;
    } catch {}
  }
  if (memCache.size > 500) memCache.clear();
  memCache.set(key, { val, exp: Date.now() + ttlSec * 1000 });
}

async function incrWithTtl(key, ttlSec = CACHE_TTL_SEC) {
  const kv = getKvConfig();
  if (kv) {
    try {
      const n = Number(await kvCmd(kv, 'INCR', key));
      if (n === 1) await kvCmd(kv, 'EXPIRE', key, String(ttlSec));
      return n;
    } catch {}
  }
  const cur = memCounters.get(key);
  const now = Date.now();
  if (!cur || cur.exp <= now) {
    memCounters.set(key, { count: 1, exp: now + ttlSec * 1000 });
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function resolveCorsOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return null; // same-origin / server curl

  const allowEnv = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (allowEnv.includes(origin)) return origin;

  const host = req.headers.host || '';
  if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
    return origin;
  }

  const isProd = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  if (!isProd && /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) {
    return origin;
  }

  return false;
}

function parseLlmJson(rawText) {
  let txt = String(rawText || '').trim();
  txt = txt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(txt);
  } catch {
    const m = txt.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Model response was not valid JSON.');
  }
}

async function callGroqChat({ baseUrl, apiKey, model, question, maxCompletionTokens }) {
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      reasoning_effort: 'low',
      max_completion_tokens: maxCompletionTokens,
      messages: [
        { role: 'system', content: SERVER_SYSTEM_PROMPT },
        { role: 'user', content: question },
      ],
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  });
  return resp;
}

function sendJson(res, status, payload, corsOrigin = null) {
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 4096) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  const cors = resolveCorsOrigin(req);
  if (cors === false) {
    return sendJson(res, 403, { error_code: 'CORS_DENIED', message: 'Cross-origin request rejected.' });
  }

  if (req.method === 'OPTIONS') {
    if (cors) res.setHeader('Access-Control-Allow-Origin', cors);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.statusCode = 204;
    return res.end();
  }

  const apiKey = (process.env.LLM_API_KEY || process.env.GROQ_API_KEY || '').trim();
  const baseUrl = (process.env.LLM_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/$/, '');
  const model = (process.env.MODEL_NAME || DEFAULT_MODEL).trim();

  if (req.method === 'GET') {
    return sendJson(res, 200, { ok: true, live_enabled: Boolean(apiKey), model }, cors);
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST with JSON { question }.' }, cors);
  }

  if (!apiKey) {
    return sendJson(
      res,
      503,
      {
        error_code: 'LIVE_UNAVAILABLE',
        message: 'Live natural-language querying is disabled on this server (no API key configured). Pre-computed examples still execute locally in your browser.',
      },
      cors,
    );
  }

  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    const code = err?.message === 'BODY_TOO_LARGE' ? 413 : 400;
    return sendJson(res, code, { error_code: 'INVALID_BODY', message: 'Request body must be small JSON { "question": "..." }.' }, cors);
  }

  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question) {
    return sendJson(res, 400, { error_code: 'EMPTY_QUESTION', message: 'Please enter a question about Olist.' }, cors);
  }
  if (question.length > MAX_QUESTION_LEN) {
    return sendJson(res, 400, { error_code: 'TOO_LONG', message: `Question exceeds ${MAX_QUESTION_LEN}-character limit.` }, cors);
  }

  // 1. Check 24h normalized question cache first (never charges quota)
  const normQ = question.toLowerCase().replace(/\s+/g, ' ');
  const cacheKey = `ask:cache:v1:${model}:${sha256(normQ)}`;
  const cached = await cacheGet(cacheKey);
  if (cached) {
    return sendJson(res, 200, { ...cached, cached: true }, cors);
  }

  // 2. Enforce per-IP (20/day) and global (100/day) UTC quota
  const day = new Date().toISOString().slice(0, 10);
  const rawIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'anon';
  const ipHash = sha256(rawIp).slice(0, 16);
  const ipKey = `ask:quota:ip:${day}:${ipHash}`;
  const globKey = `ask:quota:global:${day}`;

  const [ipCount, globalCount] = await Promise.all([incrWithTtl(ipKey), incrWithTtl(globKey)]);
  if (ipCount > IP_DAILY_CAP || globalCount > GLOBAL_DAILY_CAP) {
    return sendJson(
      res,
      429,
      {
        error_code: 'QUOTA_EXCEEDED',
        message: 'Demo quota reached, try the example questions.',
      },
      cors,
    );
  }

  // 3. Call Groq OpenAI-compatible API (15s timeout, empty-content retry once at 2500 tokens)
  let groqResp;
  try {
    groqResp = await callGroqChat({ baseUrl, apiKey, model, question, maxCompletionTokens: 1500 });
    if (groqResp.ok) {
      let data = await groqResp.json();
      let content = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!content) {
        groqResp = await callGroqChat({ baseUrl, apiKey, model, question, maxCompletionTokens: 2500 });
        if (groqResp.ok) {
          data = await groqResp.json();
          content = String(data?.choices?.[0]?.message?.content || '').trim();
        }
      }
      if (!groqResp.ok) {
        return handleGroqHttpFailure(groqResp.status, res, cors);
      }

      if (!content) {
        return sendJson(res, 502, { error_code: 'EMPTY_MODEL_RESPONSE', message: 'The model returned an empty answer. Try rephrasing your question.' }, cors);
      }

      const parsed = parseLlmJson(content);
      const action = String(parsed?.action || 'answer').toLowerCase();
      const reason = String(parsed?.reason || '').trim();
      const rawSql = String(parsed?.sql || '').trim();

      if (action === 'refuse' || action === 'clarify') {
        const result = {
          status: action,
          action,
          reason: reason || (action === 'clarify' ? 'Please clarify which metric or grouping you want.' : 'Request is outside read-only aggregated Olist views.'),
          sql: '',
          cached: false,
          remaining_ip_quota: Math.max(0, IP_DAILY_CAP - ipCount),
          disclaimer: `Generated by Groq (${model}). Queries run locally in your browser against aggregated Olist summaries only.`,
        };
        await cacheSet(cacheKey, result);
        return sendJson(res, 200, result, cors);
      }

      // Enforce SQL Guard before caching or returning
      let guardedSql;
      try {
        guardedSql = validateAndEnforceLimit(rawSql, { allowedTables: ALLOWED_DEMO_TABLES });
      } catch (err) {
        const msg = err instanceof SQLGuardError ? err.message : 'Query blocked by read-only SQL guard.';
        return sendJson(
          res,
          200,
          {
            status: 'refuse',
            action: 'refuse',
            reason: `Generated SQL was blocked by safety rules: ${msg}`,
            sql: '',
            cached: false,
            remaining_ip_quota: Math.max(0, IP_DAILY_CAP - ipCount),
            disclaimer: `Generated by Groq (${model}).`,
          },
          cors,
        );
      }

      const okResult = {
        status: 'ok',
        action: 'answer',
        reason,
        sql: guardedSql,
        cached: false,
        remaining_ip_quota: Math.max(0, IP_DAILY_CAP - ipCount),
        disclaimer: `Generated by Groq (${model}). Executed locally inside browser DuckDB-WASM.`,
      };
      await cacheSet(cacheKey, okResult);
      return sendJson(res, 200, okResult, cors);
    }

    return handleGroqHttpFailure(groqResp.status, res, cors);
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return sendJson(res, 504, { error_code: 'TIMEOUT', message: 'The model timed out after 15 seconds. Please retry or click a pre-computed example.' }, cors);
    }
    return sendJson(res, 502, { error_code: 'PARSE_OR_NETWORK_ERROR', message: 'Could not reach or parse the model response cleanly. Try one of the verified example questions.' }, cors);
  }
}

function handleGroqHttpFailure(status, res, cors) {
  if (status === 429) {
    return sendJson(res, 429, { error_code: 'UPSTREAM_RATE_LIMIT', message: 'Groq free-tier rate limit reached momentarily. Please wait a moment or run a pre-computed example.' }, cors);
  }
  if (status === 401 || status === 403) {
    return sendJson(res, 503, { error_code: 'LIVE_UNAVAILABLE', message: 'Live model credentials were rejected by the upstream service. Try pre-computed examples below.' }, cors);
  }
  return sendJson(res, 502, { error_code: 'UPSTREAM_ERROR', message: `Model service error (HTTP ${status}). Try one of the verified example tabs below.` }, cors);
}
