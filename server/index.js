import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import authRoutes from './routes/authRoutes.js';
import mapRoutes from './routes/mapRoutes.js';
import inssRoutes from './routes/inssRoutes.js';
import expressoRoutes from './routes/expressoRoutes.js';
import commercialStructureRoutes from './routes/commercialStructureRoutes.js';
import visitRoutesRoutes from './routes/visitRoutesRoutes.js';
import visitsRoutes from './routes/visitsRoutes.js';
import notificationsRoutes from './routes/notificationsRoutes.js';
import historicalRecordsRoutes from './routes/historicalRecordsRoutes.js';
import padeRoutes from './routes/padeRoutes.js';
import teamManagementRoutes from './routes/teamManagementRoutes.js';
import { requireAuth } from './auth/authMiddleware.js';
import { poolConnect } from './db/sqlServer.js';
import { correlationId } from './middleware/correlationId.js';
import {
  DEV_API_PORT,
  DEV_API_PROXY_TARGET,
  DEV_API_URL,
  DEV_BASE_URL,
  DEV_FRONTEND_PORT,
} from '../dev.network.js';

const app = express();
const port = DEV_API_PORT;
const defaultFrontendOrigin = `${DEV_BASE_URL}:${DEV_FRONTEND_PORT}`;
const allowedOrigins = new Set(
  String(process.env.CORS_ORIGINS ?? `${defaultFrontendOrigin},http://localhost:${DEV_FRONTEND_PORT}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);

app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Origem não autorizada pelo CORS.'));
  },
}));
// A geometria GeoJSON completa precisa atravessar a API sem ser truncada.
app.use(express.json({ limit: '6mb' }));
app.use(correlationId);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRoutes);
app.use('/api', requireAuth);
app.use('/api/map', mapRoutes);
app.use('/api/map', inssRoutes);
app.use('/api/expresso', expressoRoutes);
app.use('/api/estrutura', commercialStructureRoutes);
app.use('/api/roteiros', visitRoutesRoutes);
app.use('/api/visitas', visitsRoutes);
app.use('/api/notificacoes', notificationsRoutes);
app.use('/api/registros-historicos', historicalRecordsRoutes);
app.use('/api/pade', padeRoutes);
app.use('/api/gestao-equipe', teamManagementRoutes);

poolConnect
  .then(() => {
    app.listen(port, process.env.API_BIND_HOST || '0.0.0.0', () => {
      console.log(`API SQL: ${DEV_API_URL} | proxy Vite → ${DEV_API_PROXY_TARGET}`);
    });
  })
  .catch((error) => {
    console.error('Falha ao iniciar API por erro de conexão SQL:', error);
    process.exit(1);
  });
