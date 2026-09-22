import { Router } from 'express';
import { ApiError, sendApiError } from '../domain/apiError.js';
import { historicalFilters } from '../domain/historicalRecords.js';
import { historicalRecordsRepository } from '../repositories/historicalRecordsRepository.js';
import { createHistoricalRecordsService } from '../services/historicalRecordsService.js';

const router = Router();
const service = createHistoricalRecordsService(historicalRecordsRepository);
const handler = (action) => async (req, res) => {
  try { await action(req, res); } catch (error) { sendApiError(res, error, req, 'Erro no registro retroativo:'); }
};
router.param('id', (req, _res, next, id) => {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) {
    return next(new ApiError('Identificador inválido.'));
  }
  next();
});
router.get('/', handler(async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await historicalRecordsRepository.list(req.user, historicalFilters(req.query)));
}));
router.get('/:id', handler(async (req, res) => {
  const record = await historicalRecordsRepository.get(req.params.id, req.user);
  res.set('Cache-Control', 'no-store').set('ETag', `"${record.version}"`).json({ record });
}));
router.post('/', handler(async (req, res) => {
  const result = await service.save({ user: req.user, body: req.body, key: req.get('Idempotency-Key') });
  res.set('Idempotency-Replayed', String(result.replayed)).set('ETag', `"${result.record.version}"`).status(201).json({ record: result.record });
}));
router.put('/:id', handler(async (req, res) => {
  const result = await service.save({ user: req.user, body: req.body, id: req.params.id, version: req.get('If-Match') });
  res.set('ETag', `"${result.record.version}"`).json({ record: result.record });
}));
router.use((error, req, res, _next) => sendApiError(res, error, req));
export default router;
