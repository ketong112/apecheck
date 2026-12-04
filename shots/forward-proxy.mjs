// Tiny local CONNECT forwarder so headless Chromium can reach the internet
// through the VM's authenticated egress proxy. Credentials are read from
// the environment at runtime and never written to disk.
import http from 'node:http';
import net from 'node:net';

const upstream = new URL(process.env.https_proxy || process.env.HTTPS_PROXY);
const auth = 'Basic ' + Buffer.from(decodeURIComponent(upstream.username) + ':' + decodeURIComponent(upstream.password)).toString('base64');
const UP_HOST = upstream.hostname;
const UP_PORT = Number(upstream.port) || 3128;
const LISTEN_PORT = 18080;

const server = http.createServer();
server.on('connect', (req, clientSocket, head) => {
  const [host, port] = req.url.split(':');
  const upstreamSocket = net.connect(UP_PORT, UP_HOST, () => {
    upstreamSocket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Authorization: ${auth}\r\n\r\n`);
  });
  let established = false;
  upstreamSocket.once('data', (chunk) => {
    const res = chunk.toString();
    if (!/^HTTP\/1\.1 200/.test(res)) {
      clientSocket.end();
      upstreamSocket.end();
      return;
    }
    established = true;
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head && head.length) upstreamSocket.write(head);
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });
  upstreamSocket.on('error', () => { if (!established) clientSocket.end(); });
  clientSocket.on('error', () => upstreamSocket.end());
});
server.on('request', (req, res) => {
  // Plain-HTTP fallback: forward absolute-form requests.
  const target = new URL(req.url);
  const proxyReq = http.request({
    host: UP_HOST, port: UP_PORT, method: req.method, path: req.url,
    headers: { ...req.headers, 'Proxy-Authorization': auth, host: target.host },
  }, (proxyRes) => { res.writeHead(proxyRes.statusCode, proxyRes.headers); proxyRes.pipe(res); });
  proxyReq.on('error', () => res.writeHead(502).end());
  req.pipe(proxyReq);
});
server.listen(LISTEN_PORT, '127.0.0.1', () => console.log('forwarder listening on 127.0.0.1:' + LISTEN_PORT));
