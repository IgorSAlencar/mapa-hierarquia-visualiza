import { apiFetch } from "@/lib/apiClient";

export interface InssAgencyPoint {
  id: string;
  kind: "inss";
  code: string;
  name: string;
  uf: string;
  municipality: string | null;
  municipalityPrevidCode: string;
  municipalityIbgeCode: string | null;
  address: string | null;
  openingHours: string | null;
  lngLat: [number, number];
  lastCheckedAt: string;
  currentCheckOk: boolean;
  sourceUrl: string;
  operatingStatus: "unconfirmed";
}
export interface InssMapData {
  metadata: {
    runId: string | number;
    period: string;
    publishedAt: string;
    catalogUnits: number;
    points: number;
    outdatedPoints: number;
    pendingCoordinates: number;
    unmatchedIbge: number;
  };
  points: InssAgencyPoint[];
}
export async function fetchInssMap(signal?: AbortSignal): Promise<InssMapData> {
  const response = await apiFetch(
    `${import.meta.env.VITE_API_BASE_URL ?? ""}/api/map/inss`,
    { signal },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.message ?? "Não foi possível carregar as agências INSS.",
    );
  }
  const data = (await response.json()) as InssMapData;
  if (!Array.isArray(data.points) || !data.metadata)
    throw new Error("Resposta da base INSS inválida.");
  return data;
}
