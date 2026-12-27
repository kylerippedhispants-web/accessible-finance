import type { IncomingMessage, ServerResponse } from 'node:http';
import { askMoney } from '../netlify/functions/planner-ai.mjs';

// Run the Netlify handler in the local Vite server. Do not forward arbitrary headers.
export async function serveMoneyAI(req: IncomingMessage, res: ServerResponse, env: Record<string, string>, secure: boolean) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.writeHead(405).end(); return; }
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  const headers = new Headers();
  for (const name of ['origin', 'authorization', 'x-planner-guest', 'cookie', 'content-type', 'content-encoding', 'content-length']) {
    const value = req.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) { res.writeHead(413).end(); return; }
    chunks.push(chunk);
  }
  const origin = (secure ? 'https://' : 'http://') + req.headers.host;
  const result = await askMoney(new Request(origin + '/.netlify/functions/planner-ai', {
    method: 'POST', headers, body: Buffer.concat(chunks), signal: abort.signal,
  }), env);
  result.headers.forEach((value, name) => res.setHeader(name, value));
  res.writeHead(result.status).end(Buffer.from(await result.arrayBuffer()));
}
