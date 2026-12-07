import { Router } from "express";
import { fetchInssMap } from "../repositories/inssRepository.js";

const router = Router();
router.get("/inss", async (_req, res) => {
  try {
    const data = await fetchInssMap();
    if (!data)
      return res
        .status(503)
        .json({ message: "A base INSS ainda não possui uma carga publicada." });
    res.set("Cache-Control", "private, max-age=60").json(data);
  } catch (error) {
    console.error("Falha ao consultar base publicada INSS:", error?.message);
    res
      .status(503)
      .json({
        message:
          "Não foi possível carregar as agências INSS. As demais camadas continuam disponíveis.",
      });
  }
});
export default router;
