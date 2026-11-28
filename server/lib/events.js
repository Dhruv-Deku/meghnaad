// Server-Sent Events: every connected screen hears about new rain reports instantly.
const clients = new Set();

export function subscribe(req, res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('event: hello\ndata: {}\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  clients.add(res);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
}

export function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

export const listeners = () => clients.size;
