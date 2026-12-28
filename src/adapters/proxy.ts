import { createServer, request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';

export interface Proxy {
  readonly url: string;
  close(): Promise<void>;
}

/**
 * Única salida del navegador de QA. Solo deja pasar los sitios de la lista: así una página o un texto del código
 * no pueden hacer que QA lleve información a otro lado.
 */
export async function allowOnly(hosts: readonly string[]): Promise<Proxy> {
  const allowed = new Set(hosts.map((host) => host.toLowerCase()));
  const server = createServer((incoming, outgoing) => {
    const target = URL.canParse(incoming.url ?? '') ? new URL(incoming.url ?? '') : null;
    if (target?.protocol !== 'http:' || !allowed.has(`${target.hostname}:${target.port || '80'}`)) {
      outgoing.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Sitio bloqueado por la fábrica');
      return;
    }
    const forwarded = request(target, { method: incoming.method, headers: incoming.headers }, (reply) => {
      outgoing.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(outgoing);
    });
    forwarded.on('error', () => outgoing.destroy());
    outgoing.on('close', () => forwarded.destroy());
    incoming.pipe(forwarded);
  });
  server.on('connect', (incoming, socket, head) => {
    const [, host, port] = /^\[?([^\]]+)\]?:(\d+)$/.exec(incoming.url ?? '') ?? [];
    socket.on('error', () => socket.destroy());
    if (host === undefined || !allowed.has(`${host.toLowerCase()}:${port ?? ''}`)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const tunnel = connect(Number(port), host, () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      tunnel.write(head);
      tunnel.pipe(socket).pipe(tunnel);
    });
    tunnel.on('error', () => socket.destroy());
    socket.on('close', () => tunnel.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => { resolve(); });
        server.closeAllConnections();
      }),
  };
}
