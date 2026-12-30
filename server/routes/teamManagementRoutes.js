import { Router } from "express";
import { addTeamAdmin, listTeamAdmins, lookupTeamAdmin, removeTeamAdmin } from "../repositories/teamAdminRepository.js";
import { revokeAdminSessions } from "../auth/sessionStore.js";
import { getOwnSeats, getTeamSeat, updateTeamSeat, updateTeamSeats } from "../repositories/teamSeatRepository.js";
import { ApiError, sendApiError } from "../domain/apiError.js";
import { getTeamNetwork, getTeamNetworkDetails, getTeamPreview2027 } from "../repositories/teamNetworkRepository.js";
import {
  cancelTeamSituation,
  deleteTeamSituation,
  exportTeam,
  nextTeamBusinessDay,
  teamVacationPeriod,
  getTeamMember,
  listTeam,
  listCommercialPeers,
  listPeerVacations,
  saveTeamSituation,
} from "../repositories/teamManagementRepository.js";

const router = Router();
const handle = (action) => async (req, res) => {
  try {
    await action(req, res);
  } catch (error) {
    sendApiError(res, error, req, "Erro na gestão de equipe:");
  }
};
router.param("id", (req, res, next, id) => {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id))
    return sendApiError(res, new ApiError("Vínculo inválido."), req);
  next();
});
router.get(
  "/",
  handle(async (req, res) => {
    if (
      req.query.former != null &&
      !["true", "false"].includes(req.query.former)
    )
      throw new ApiError("Filtro de vínculos inválido.");
    res.json(await listTeam(req.user, req.query.former === "true"));
  }),
);
router.get(
  "/exportacao",
  handle(async (req, res) => {
    if (
      req.query.former != null &&
      !["true", "false"].includes(req.query.former)
    )
      throw new ApiError("Filtro de vínculos inválido.");
    res.json(await exportTeam(req.user, req.query.former === "true"));
  }),
);
router.get(
  "/retorno-previsto",
  handle(async (req, res) =>
    res.json(await nextTeamBusinessDay(req.query.fim)),
  ),
);
router.get(
  "/periodo-ferias",
  handle(async (req, res) =>
    res.json(await teamVacationPeriod(req.query.inicio, Number(req.query.diasCorridos))),
  ),
);
router.get("/calendario/pares", handle(async (req, res) => {
  res.json(await listPeerVacations(req.user, Number(req.query.ano)));
}));
router.get("/organograma/pares", handle(async (req, res) => {
  res.json(await listCommercialPeers(req.user));
}));
router.get(
  "/organograma/previa-2027",
  handle(async (req, res) => res.json(await getTeamPreview2027(req.user))),
);
router.get(
  "/organograma/previa-2027/:path/:kind",
  handle(async (req, res) => res.json(await getTeamPreview2027(req.user, req.params))),
);
router.get(
  "/organograma/rede",
  handle(async (req, res) => res.json(await getTeamNetwork(req.user))),
);
router.get(
  "/organograma/rede/:id/:kind",
  handle(async (req, res) => res.json(await getTeamNetworkDetails(req.user, req.params.id, req.params.kind))),
);
router.get("/administradores", handle(async (req, res) => {
  res.json(await listTeamAdmins(req.user));
}));
router.get("/administradores/funcionario", handle(async (req, res) => {
  res.json(await lookupTeamAdmin(req.user, req.query.funcional));
}));
router.post("/administradores", handle(async (req, res) => {
  res.status(201).json(await addTeamAdmin(req.user, req.body?.funcional, req.body?.manual));
}));
router.delete("/administradores/:funcional", handle(async (req, res) => {
  const removed = await removeTeamAdmin(req.user, req.params.funcional);
  revokeAdminSessions(removed.funcional);
  res.json(removed);
}));
router.get("/minhas-sedes", handle(async (req, res) => {
  res.json(await getOwnSeats(req.user));
}));
router.get("/sedes", handle(async (req, res) => {
  res.json(await getTeamSeat(req.user, null, true));
}));
router.put("/sedes", handle(async (req, res) => {
  res.json(await updateTeamSeats(req.user, req.body?.changes));
}));
router.get("/:id/sede", handle(async (req, res) => {
  res.json(await getTeamSeat(req.user, req.params.id, req.query.agencias === "1"));
}));
router.put("/:id/sede", handle(async (req, res) => {
  res.json(await updateTeamSeat(req.user, req.params.id, req.body));
}));
router.get(
  "/:id",
  handle(async (req, res) =>
    res.json(await getTeamMember(req.user, req.params.id)),
  ),
);
router.post(
  "/:id/situacoes",
  handle(async (req, res) => {
    res
      .status(201)
      .json(
        await saveTeamSituation(
          req.user,
          req.params.id,
          req.body,
          req.get("If-Match")?.replace(/^"|"$/g, ""),
        ),
      );
  }),
);
router.post(
  "/:id/situacoes/:eventId/cancelar",
  handle(async (req, res) => {
    if (
      !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(
        req.params.eventId,
      )
    )
      throw new ApiError("Registro inválido.");
    res.json(
      await cancelTeamSituation(
        req.user,
        req.params.id,
        req.params.eventId,
        req.body.reason,
        req.get("If-Match")?.replace(/^"|"$/g, ""),
      ),
    );
  }),
);
router.delete(
  "/:id/situacoes/:eventId",
  handle(async (req, res) => {
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(req.params.eventId))
      throw new ApiError("Registro inválido.");
    res.json(await deleteTeamSituation(
      req.user,
      req.params.id,
      req.params.eventId,
      req.get("If-Match")?.replace(/^"|"$/g, ""),
    ));
  }),
);
export default router;
