import http from 'node:http';
import type { Logger } from 'pino';

export interface HealthState {
  ready: boolean;
  activeJobs: number;
  startedAt: string;
}

/** Minimal health endpoint for Railway/Fly health checks: GET /healthz → 200 when ready. */
export function startHealthServer(port: number, state: HealthState, log: Logger): http.Server {
  const server = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/') {
      const status = state.ready ? 200 : 503;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: state.ready,
          activeJobs: state.activeJobs,
          startedAt: state.startedAt,
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port, () => log.info({ port }, 'health server listening'));
  return server;
}
