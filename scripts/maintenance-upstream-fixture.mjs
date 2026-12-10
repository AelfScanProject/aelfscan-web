import { createServer } from 'node:http';

let requests = 0;
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  response.setHeader('Cache-Control', 'no-store');
  if (request.url === '/__stats') {
    response.end(JSON.stringify({ requests }));
    return;
  }
  requests += 1;
  response.writeHead(503);
  response.end(JSON.stringify({ error: 'Upstream intentionally unavailable during maintenance verification' }));
});
server.on('error', (error) => {
  console.error('[maintenance-fixture]', error);
  process.exitCode = 1;
});
server.listen(3218, '127.0.0.1', () => console.log('Maintenance upstream fixture: http://127.0.0.1:3218'));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close());
}
