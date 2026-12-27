import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import plannerAi from '../netlify/functions/planner-ai.mjs';

const origin = 'https://planner.example.test';
const project = 'https://example.supabase.co';
const publicKey = 'sb_publishable_example';
const bearer = 'Bearer fictional.test.session';
const question = 'What does financial independence mean?';
const answer = { version: 2, intent: 'explain', explanation: 'An educational example.' };
const call = vi.fn<typeof fetch>();

function request(body: unknown = { question }, headers: Record<string, string> = {}, signal?: AbortSignal) {
  return new Request(origin + '/.netlify/functions/planner-ai', {
    method: 'POST',
    headers: { origin, authorization: bearer, 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal,
  });
}

function legacyKey(role: string) {
  return 'test.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature';
}

function guest(headers: Record<string, string> = {}, body: unknown = { question }) {
  return new Request(origin + '/.netlify/functions/planner-ai', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', 'x-planner-guest': '1', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', project + '/');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', publicKey);
  vi.stubGlobal('fetch', call.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Planner AI bridge', () => {
  it('establishes one guest identity and sends only the question to the app guest endpoint', async () => {
    const first = await plannerAi(guest({ 'x-money-installation': 'a'.repeat(64) }));
    expect(first.status).toBe(204);
    expect(call).not.toHaveBeenCalled();
    const setCookie = first.headers.get('set-cookie')!;
    const [cookie] = setCookie.split(';');
    expect(cookie).toMatch(/^af_money_guest=[a-f0-9]{64}$/);
    expect(setCookie).toContain('Path=/.netlify/functions/planner-ai; HttpOnly; SameSite=Strict;');
    expect(setCookie).toContain('00:00:00 GMT; Secure');
    expect(first.headers.get('cache-control')).toBe('no-store');
    const id = cookie.split('=')[1];
    expect(id).not.toBe('a'.repeat(64));
    call.mockResolvedValueOnce(Response.json(answer)).mockResolvedValueOnce(new Response(null, { status: 429 }));
    const input = { cookie: 'unrelated=private; ' + cookie, 'x-money-installation': 'b'.repeat(64) };
    const result = await plannerAi(guest(input));
    expect(await result.json()).toEqual(answer);
    expect(result.headers.get('set-cookie')).toBeNull();
    const limited = await plannerAi(guest(input));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('set-cookie')).toBeNull();
    expect(call).toHaveBeenCalledTimes(2);
    for (const [url, options] of call.mock.calls) {
      expect(url).toBe(project + '/functions/v1/guest-money');
      expect(options?.headers).toEqual({
        apikey: publicKey, 'Content-Type': 'application/json', 'X-Money-Assistant': '2', 'X-Money-Installation': id,
      });
      expect(options?.body).toBe(JSON.stringify({ question }));
    }
  });

  it('refuses mixed access, foreign origins, sensitive inputs and extra guest data', async () => {
    const cookie = 'af_money_guest=' + 'b'.repeat(64);
    for (const req of [
      guest({ cookie, authorization: bearer }), guest({ cookie, origin: 'https://example.invalid' }),
      guest({ cookie }, { question, history: [] }), guest({ cookie }, { question: 'PIN 1234' }),
    ]) {
      const result = await plannerAi(req);
      expect([400, 403]).toContain(result.status);
      expect(result.headers.has('set-cookie')).toBe(false);
    }
    expect((await plannerAi(guest({ cookie: 'af_money_guest=broken' }))).status).toBe(204);
    expect(call).not.toHaveBeenCalled();
  });

  it('sends only the trimmed question and signed-in service headers to the configured project', async () => {
    call.mockResolvedValue(Response.json(answer, { headers: { 'set-cookie': 'ignored' } }));
    const result = await plannerAi(request({ question: '  ' + question + '  ' }, {
      'content-type': 'application/json; charset=UTF-8',
      'x-money-assistant': '3', cookie: 'ignored', apikey: 'ignored',
    }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(answer);
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(result.headers.has('set-cookie')).toBe(false);
    expect(call).toHaveBeenCalledExactlyOnceWith(project + '/functions/v1/ask-money', {
      method: 'POST', body: JSON.stringify({ question }), redirect: 'error', credentials: 'omit',
      headers: { apikey: publicKey, Authorization: bearer, 'Content-Type': 'application/json', 'X-Money-Assistant': '2' },
      signal: expect.any(AbortSignal),
    });
  });

  it('handles a legacy anon key, the exact question limit and a structured lookup', async () => {
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', legacyKey('anon'));
    const lookup = { intent: 'netWorth', period: 'thisMonth', subject: null };
    call.mockResolvedValue(Response.json(lookup));
    const result = await plannerAi(request({ question: 'a'.repeat(400) }));
    expect(await result.json()).toEqual(lookup);
  });

  it('requires same-origin JSON POST and an explicit guest or account request', async () => {
    const url = origin + '/.netlify/functions/planner-ai';
    const cases: [Request, number][] = [
      [new Request(url), 405],
      [new Request(url, { method: 'POST' }), 403],
      [new Request(url, { method: 'POST', headers: { origin } }), 401],
      [request(undefined, { origin: origin + '.invalid' }), 403],
      [request(undefined, { authorization: 'Basic example' }), 401],
      [request(undefined, { 'content-type': 'text/plain' }), 415],
      [request(undefined, { 'content-encoding': 'gzip' }), 415],
      [request(undefined, { 'content-length': '4097' }), 413],
      [request(' '.repeat(4096) + '{}', { 'content-length': '2' }), 413],
    ];
    for (const [input, status] of cases) {
      const result = await plannerAi(input);
      expect(result.status).toBe(status);
      expect(result.headers.has('access-control-allow-origin')).toBe(false);
    }
    expect(call).not.toHaveBeenCalled();
  });

  it('does not relay plan fields, prior turns, malformed inputs or common identifiers', async () => {
    for (const body of [
      '{', null, [], { question: 42 }, { question, plan: {} }, { question, history: [] },
      { question: '   ' }, { question: 'a'.repeat(401) }, { question: 'test\u0000test' },
      { question: 'test@example.invalid' }, { question: '123 456 789' }, { question: 'PIN is 1234' },
    ]) {
      expect((await plannerAi(request(body))).status).toBe(400);
    }
    expect(call).not.toHaveBeenCalled();
  });

  it('fails closed on an unexpected host, missing key or privileged credentials', async () => {
    for (const url of ['', 'http://example.supabase.co', project + '.invalid', project + '/extra', project + '?query',
      'https://user@example.supabase.co']) {
      vi.stubEnv('VITE_SUPABASE_URL', url);
      expect((await plannerAi(request())).status).toBe(503);
    }
    vi.stubEnv('VITE_SUPABASE_URL', project);
    for (const key of ['', 'private', 'sb_secret_example', legacyKey('service_role')]) {
      vi.stubEnv('VITE_SUPABASE_ANON_KEY', key);
      expect((await plannerAi(request())).status).toBe(503);
    }
    expect(call).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429, 503, 504])('returns status %i without copying upstream details or retrying', async status => {
    call.mockResolvedValue(new Response('provider details', { status }));
    const result = await plannerAi(request());
    expect(result.status).toBe(status);
    expect(await result.text()).toBe('');
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('rejects redirects, malformed replies, oversized bytes, and network errors', async () => {
    for (const response of [
      Response.redirect(origin), new Response('test'), Response.json([]), Response.json({ error: 'details' }),
      Response.json({ intent: 1 }), Response.json({ ...answer, explanation: 'é'.repeat(4100) }),
      new Response('bad json', { headers: { 'content-type': 'application/json' } }),
    ]) {
      call.mockResolvedValueOnce(response);
      const result = await plannerAi(request());
      expect(result.status).toBe(502);
      expect(await result.text()).toBe('');
    }
    call.mockRejectedValueOnce(new Error('connection failed'));
    expect((await plannerAi(request())).status).toBe(502);
  });

  it('cancels a pending request and discards even a late success', async () => {
    const controller = new AbortController();
    call.mockImplementationOnce(async () => {
      controller.abort();
      return Response.json(answer);
    });
    const result = await plannerAi(request(undefined, {}, controller.signal));
    expect(call.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(result.status).toBe(504);
    expect(await result.text()).toBe('');
  });

  it('applies an independent deadline before calling the upstream service', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    const result = await plannerAi(request());
    expect(timeout).toHaveBeenCalledWith(22_000);
    expect(result.status).toBe(504);
    expect(call).not.toHaveBeenCalled();
  });
});
