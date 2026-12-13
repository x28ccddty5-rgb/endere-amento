import type { Divergencia } from "../types";

const normalizeStock = (value: unknown): string =>
  String(value ?? "").trim().toUpperCase().replace(/^E/, "");

const normalizeModule = (value: unknown): string => {
  const raw = String(value ?? "").trim().toUpperCase().replace(/^[RM]/, "");
  return /^\d+$/.test(raw) ? String(Number(raw)) : raw;
};

const normalizeSku = (value: unknown): string => {
  const sku = String(value ?? "").trim().toUpperCase();
  return !sku || sku === "VAZIO" ? "" : sku.startsWith("S") ? sku.slice(1) : sku;
};

const addCandidate = (set: Set<string>, value: unknown) => {
  const sku = normalizeSku(value);
  if (/^[A-Z0-9]+$/.test(sku)) set.add(sku);
};

/**
 * Returns only an unambiguous E1 SKU identity. Old divergences sometimes contain
 * refAtual=Vazio/refNova blank, while their observation still records "item 713".
 * Ambiguous rows deliberately return null and are kept separate in the list.
 */
export function getE1DivergenceSku(divergence: Divergencia): string | null {
  const stock = normalizeStock(divergence.estoque);
  if (stock !== "1") return null;

  const candidates = new Set<string>();
  addCandidate(candidates, divergence.refAtual);
  addCandidate(candidates, divergence.refNova);

  const slotId = String(divergence.slotId ?? "").trim();
  const slotMatch = /^1-(\d+)-([A-Z0-9]+)$/i.exec(slotId);
  if (slotMatch) addCandidate(candidates, slotMatch[2]);

  const observation = String(divergence.observacao ?? "");
  const itemMatches = observation.matchAll(/\b(?:item|sku|refer[eê]ncia)\s*[:#-]?\s*([A-Z0-9]+)\b/gi);
  for (const itemMatch of itemMatches) addCandidate(candidates, itemMatch[1]);

  return candidates.size === 1 ? Array.from(candidates)[0] : null;
}

/** E1 is a logical SKU row; E2/E3 remain grouped by physical address. */
export function getDivergenceGroupKey(divergence: Divergencia): string {
  const stock = normalizeStock(divergence.estoque);
  const module = normalizeModule(divergence.modulo);
  if (stock === "1") {
    const sku = getE1DivergenceSku(divergence);
    return sku
      ? `1|${module}|SKU|${sku}`
      : `1|${module}|AMBIGUOUS|${divergence.id}`;
  }
  return `${stock}|${module}|POS|${String(divergence.posicao ?? "").trim().toUpperCase()}`;
}

export interface GroupedDivergence extends Divergencia {
  qtdDivergencias: number;
  divergenceIds: string[];
  groupSku: string | null;
}

export function groupDivergences(divergences: Divergencia[]): GroupedDivergence[] {
  const groups = new Map<string, GroupedDivergence>();

  for (const divergence of divergences) {
    const key = getDivergenceGroupKey(divergence);
    const current = groups.get(key);
    if (current) {
      current.qtdDivergencias += 1;
      current.divergenceIds.push(divergence.id);
      continue;
    }
    groups.set(key, {
      ...divergence,
      qtdDivergencias: 1,
      divergenceIds: [divergence.id],
      groupSku: normalizeStock(divergence.estoque) === "1" ? getE1DivergenceSku(divergence) : null,
    });
  }

  return Array.from(groups.values()).sort((a, b) => {
    const stockA = Number(normalizeStock(a.estoque)) || 0;
    const stockB = Number(normalizeStock(b.estoque)) || 0;
    const moduleA = Number(normalizeModule(a.modulo)) || 0;
    const moduleB = Number(normalizeModule(b.modulo)) || 0;
    return stockA - stockB || moduleA - moduleB ||
      String(a.posicao ?? "").localeCompare(String(b.posicao ?? ""), "pt-BR", { numeric: true }) ||
      String(a.groupSku ?? a.id).localeCompare(String(b.groupSku ?? b.id), "pt-BR", { numeric: true });
  });
}
