import { Router } from 'express';
import { sendApiError } from '../domain/apiError.js';
import { getPadePerformance } from '../repositories/padeRepository.js';
import { getPadeTeam, getPadePortfolio, getPadeHierarchy } from '../repositories/padeTeamRepository.js';

const router = Router();
router.get('/desempenho', async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store').json(await getPadePerformance(req.user, req.query.period));
  } catch (error) {
    sendApiError(res, error, req, 'Erro no desempenho PADE:');
  }
});
for (const [path, read] of [['/equipe', getPadeTeam], ['/carteira', getPadePortfolio], ['/hierarquia', getPadeHierarchy]]) {
  router.get(path, async (req, res) => {
    try {
      res.set('Cache-Control', 'private, no-store').json(await read(req.user, req.query));
    } catch (error) {
      sendApiError(res, error, req, 'Erro na gestão da equipe PADE:');
    }
  });
}
export default router;
