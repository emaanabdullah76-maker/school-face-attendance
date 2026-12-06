import express from 'express';
import { createAuthRouter } from '../server/authRouter';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use(createAuthRouter());

export default app;
