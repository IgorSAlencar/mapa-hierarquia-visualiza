import type { InssAgencyPoint } from "./inssApi";

export interface InssSearchOption {
  id: string;
  label: string;
  detail: string;
  kind: "inss";
  point: InssAgencyPoint;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterInssSearchOptions(
  points: InssAgencyPoint[],
  query: string,
  limit = 6,
): InssSearchOption[] {
  const normalized = normalize(query);
  if (normalized.length < 2) return [];
  const term = normalized
    .replace(/\binss\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = term.split(" ").filter(Boolean);
  return points
    .flatMap((point) => {
      const label =
        point.name
          .replace(/^AG[ÊE]NCIA DA PREVID[ÊE]NCIA SOCIAL\s*/iu, "")
          .trim() || point.name;
      const haystack = normalize(
        [
          "inss",
          point.code,
          point.name,
          point.municipality,
          point.uf,
          point.address,
        ]
          .filter(Boolean)
          .join(" "),
      );
      if (!tokens.every((token) => haystack.includes(token))) return [];
      const code = normalize(point.code);
      const rank =
        term && (code === term || String(Number(code)) === term)
          ? 0
          : term && code.startsWith(term)
            ? 1
            : term && normalize(label).startsWith(term)
              ? 2
              : 3;
      const option: InssSearchOption = {
        id: `search-${point.id}`,
        kind: "inss",
        label,
        detail: [
          point.code,
          [point.municipality, point.uf].filter(Boolean).join("/"),
        ].join(" · "),
        point,
      };
      return [{ option, rank }];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.option.label.localeCompare(b.option.label, "pt-BR") ||
        a.option.id.localeCompare(b.option.id),
    )
    .slice(0, limit)
    .map((entry) => entry.option);
}
