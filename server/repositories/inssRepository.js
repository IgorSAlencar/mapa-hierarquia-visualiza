import { pool } from "../db/sqlServer.js";

export async function fetchInssMap() {
  const result = await pool.request().execute("TESTE.dbo.SP_INSS_MAPA");
  const metadata = result.recordsets?.[0]?.[0];
  if (!metadata) return null;
  return {
    metadata,
    points: (result.recordsets?.[1] ?? []).map((row) => ({
      ...row,
      id: `inss:${row.code}`,
      kind: "inss",
      lngLat: [row.longitude, row.latitude],
      operatingStatus: "unconfirmed",
    })),
  };
}
