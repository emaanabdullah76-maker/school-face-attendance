import express, { type NextFunction, type Request, type Response } from 'express';
import { createAuthRouter } from '../server/authRouter';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const jsonParser = express.json({ limit: '64kb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.body !== undefined && typeof req.body === 'object' && req.body !== null) {
    next();
    return;
  }
  jsonParser(req, res, next);
});

app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.url && !req.url.startsWith('/api/')) {
    req.url = req.url.startsWith('/') ? `/api${req.url}` : `/api/${req.url}`;
  }
  next();
});

app.use(createAuthRouter());

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Internal server error.';
  res.status(500).json({ error: message });
});

export default app;
