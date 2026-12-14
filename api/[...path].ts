import { app, appReady } from '../server.ts';

// All /api/* requests are forwarded to the Express routes. appReady ensures
// middleware and route registration finish before the request is dispatched.
export default async function handler(req: any, res: any): Promise<void> {
  try {
    await appReady;
    app(req, res);
  } catch (error) {
    console.error('Vercel API bootstrap failed:', error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'O servidor não conseguiu inicializar. Tente novamente.' }));
    }
  }
}
