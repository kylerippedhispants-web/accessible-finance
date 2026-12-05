import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createGzip } from 'node:zlib';

const root = resolve('dist');
const port = process.argv[2] === undefined ? 4173 : Number(process.argv[2]);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff2': 'font/woff2',
};

function fileStat(path) {
  try {
    return statSync(path);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  }
}

const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    if (pathname.includes('\0')) throw new URIError('Invalid path');
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Bad Request');
    return;
  }
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let target = resolve(root, normalize(relativePath));

  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  try {
    if (fileStat(target)?.isDirectory()) target = join(target, 'index.html');
    // Match Netlify's public pretty URLs, not just the source .html filenames.
    if (!fileStat(target)?.isFile() && !extname(target) && fileStat(`${target}.html`)?.isFile()) {
      target = `${target}.html`;
    }
    if (!fileStat(target)?.isFile() && pathname.startsWith('/planner/')) {
      target = join(root, 'planner', 'index.html');
    }
    if (!fileStat(target)?.isFile()) {
      target = join(root, '404.html');
      response.statusCode = 404;
    }
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Unable to read preview file');
    return;
  }

  const type = mimeTypes[extname(target).toLowerCase()] ?? 'application/octet-stream';
  response.setHeader('Content-Type', type);
  // Video controls request byte ranges to read metadata and seek, as on Netlify.
  if (type === 'video/mp4') {
    const { size } = statSync(target);
    response.setHeader('Accept-Ranges', 'bytes');
    let start = 0, end = size - 1;
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(Number(range[2]), end);
      if (start > end || start >= size) {
        response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
        return;
      }
      response.statusCode = 206;
      response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    response.setHeader('Content-Length', end - start + 1);
    if (request.method === 'HEAD') response.end();
    else {
      const stream = createReadStream(target, { start, end });
      response.on('close', () => stream.destroy());
      stream.on('error', () => response.destroy()).pipe(response);
    }
    return;
  }
  const compressible = /^(?:text\/|application\/json|image\/svg\+xml)/.test(type);
  if (compressible) response.setHeader('Vary', 'Accept-Encoding');
  const compression = compressible && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(request.headers['accept-encoding'] ?? '');
  const stream = createReadStream(target);
  stream.on('error', (error) => {
    if (response.headersSent) {
      response.destroy();
      return;
    }
    const missing = error.code === 'ENOENT' || error.code === 'ENOTDIR';
    response.removeHeader('Content-Encoding');
    response.writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end(missing ? 'Not Found' : 'Unable to read preview file');
  });
  response.on('close', () => stream.destroy());
  if (compression) {
    const gzip = createGzip();
    response.setHeader('Content-Encoding', 'gzip');
    gzip.on('error', (error) => response.destroy(error));
    response.on('close', () => gzip.destroy());
    stream.pipe(gzip).pipe(response);
  } else {
    stream.pipe(response);
  }
}).listen(port, '127.0.0.1', () => {
  process.stdout.write(`Built site: http://127.0.0.1:${server.address().port}\n`);
});
