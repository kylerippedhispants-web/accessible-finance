// The app's guest and account services handle quota, moderation and OpenAI.
import { randomBytes } from 'node:crypto';

const responseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i;
const maxQuestionBytes = 4096;
const maxAnswerBytes = 8192;
const guestCookie = 'af_money_guest';

// Only a guest's first explicit online submission needs a quota cookie.
// Require it back before sending anything to the metered guest service.
function guestIdentity(request: Request, url: URL): string | Response {
  const secure = url.protocol === 'https:';
  if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return failure(403);
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(guestCookie + '='));
  const id = cookie?.slice(guestCookie.length + 1);
  if (id && /^[a-f0-9]{64}$/.test(id)) return id;

  const reset = new Date();
  reset.setUTCHours(24, 0, 0, 0);
  const value = guestCookie + '=' + randomBytes(32).toString('hex') +
    '; Path=/.netlify/functions/planner-ai; HttpOnly; SameSite=Strict; Expires=' + reset.toUTCString() +
    (secure ? '; Secure' : '');
  return new Response(null, { status: 204, headers: { ...responseHeaders, 'Set-Cookie': value } });
}

function failure(status: number) {
  return new Response(null, {
    status,
    headers: status === 405 ? { ...responseHeaders, Allow: 'POST' } : responseHeaders,
  });
}

function publicKey(key: string) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  // Only legacy public anon keys can be used here, never service-role JWTs.
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'))?.role === 'anon';
  } catch {
    return false;
  }
}

// Bound the actual bytes too: the content length may be absent or inaccurate.
async function readJson(message: Request | Response, limit: number): Promise<unknown> {
  const length = message.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw new RangeError();
  if (!message.body) return null;
  const reader = message.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        void reader.cancel().catch(() => {});
        throw new RangeError();
      }
      bytes.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
}

function readQuestion(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1
    || !('question' in body) || typeof body.question !== 'string' || body.question.length > 400) return null;
  const question = body.question.trim();
  if (!question || Array.from(question).some(char => char < ' ' && !'\t\n\r'.includes(char))
    || /(?:\d[\s-]*){8}|[\w.+-]+@[\w.-]+\.\w+|\bsk-[a-z0-9_-]{10,}|\b(?:pin|password|passcode|cvv|cvc|sin|ssn)\b.{0,12}\d/i.test(question)) return null;
  return question;
}

export default function plannerAi(request: Request): Promise<Response> {
  return askMoney(request, process.env);
}

// Vite and Netlify supply the same public Planner configuration on the server.
export async function askMoney(request: Request, env: Record<string, string | undefined>): Promise<Response> {
  if (request.method !== 'POST') return failure(405);
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (!origin || origin === 'null' || origin !== url.origin) return failure(403);
  const authorization = request.headers.get('authorization');
  const guest = request.headers.get('x-planner-guest') === '1';
  if (guest && authorization !== null) return failure(400);
  if (!guest && (!authorization || !/^Bearer [\w.-]+$/i.test(authorization))) return failure(401);
  if (!json.test(request.headers.get('content-type') ?? '') || request.headers.has('content-encoding')) return failure(415);

  const project = env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '') ?? '';
  const apikey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(project) || !publicKey(apikey)) return failure(503);

  let question;
  try {
    question = readQuestion(await readJson(request, maxQuestionBytes));
  } catch (error) {
    return failure(error instanceof RangeError ? 413 : 400);
  }
  if (!question) return failure(400);

  const headers: Record<string, string> = {
    apikey, 'Content-Type': 'application/json', 'X-Money-Assistant': '2',
  };
  if (guest) {
    const installation = guestIdentity(request, url);
    if (installation instanceof Response) return installation;
    headers['X-Money-Installation'] = installation;
  } else if (authorization) {
    headers.Authorization = authorization;
  }

  // A failed request can consume quota, so never retry on the user's behalf.
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(22_000)]);
  try {
    signal.throwIfAborted();
    const endpoint = guest ? 'guest-money' : 'ask-money';
    const result = await fetch(project + '/functions/v1/' + endpoint, {
      method: 'POST', redirect: 'error', credentials: 'omit', signal,
      headers,
      body: JSON.stringify({ question }),
    });
    signal.throwIfAborted();
    if (result.redirected) return failure(502);
    if (result.status !== 200) {
      return failure([400, 401, 403, 429, 503, 504].includes(result.status) ? result.status : 502);
    }
    if (!json.test(result.headers.get('content-type') ?? '')) return failure(502);
    const answer = await readJson(result, maxAnswerBytes);
    signal.throwIfAborted();
    // The Planner validates the exact intent and parameters before using
    // any of its own local calculations. Never forward raw provider errors.
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)
      || !('intent' in answer) || typeof answer.intent !== 'string' || !answer.intent.trim()) return failure(502);
    return Response.json(answer, { headers: responseHeaders });
  } catch {
    return failure(signal.aborted ? 504 : 502);
  }
}
