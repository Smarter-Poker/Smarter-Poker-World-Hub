import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Serve the existing loopback HTTP test application over TLS, with its headers intact. */
export async function createLoopbackHttpsOrigin(baseURL) {
  const upstream = new URL(baseURL);
  if (
    upstream.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(upstream.hostname) ||
    upstream.username || upstream.password || upstream.pathname !== '/' ||
    upstream.search || upstream.hash
  ) {
    throw new Error('The test TLS origin requires a loopback HTTP origin without credentials or a path.');
  }

  const directory = await mkdtemp(join(tmpdir(), 'footer-https-'));
  let server;
  const close = async () => {
    if (server?.listening) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    await rm(directory, { recursive: true, force: true });
  };

  try {
    const keyPath = join(directory, 'key.pem');
    const certPath = join(directory, 'cert.pem');
    await run('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout', keyPath, '-out', certPath,
    ]);
    const [key, certificate] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    server = createServer({ key, cert: certificate }, (incoming, outgoing) => {
      const request = httpRequest(upstream, {
        method: incoming.method,
        path: incoming.url,
        headers: {
          ...incoming.headers,
          'x-forwarded-proto': 'https',
          'x-forwarded-host': incoming.headers.host,
        },
      }, (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      });
      request.setTimeout(30_000, () => request.destroy(new Error('Local test upstream timed out.')));
      request.on('error', () => {
        if (!outgoing.headersSent) outgoing.writeHead(502, { 'content-type': 'text/plain' });
        outgoing.end('Local test upstream unavailable.');
      });
      incoming.on('aborted', () => request.destroy());
      outgoing.on('close', () => request.destroy());
      incoming.pipe(request);
    });
    server.on('clientError', (_error, socket) => socket.destroy());
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    return { origin: `https://127.0.0.1:${server.address().port}`, certificate, close };
  } catch (error) {
    await close();
    throw error;
  }
}
