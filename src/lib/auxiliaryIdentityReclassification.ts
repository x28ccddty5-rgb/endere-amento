import type { Divergencia, Galpao, Restricao, WarehouseSlot } from "../types";

const normalizeStock = (value: unknown): string => String(value ?? "").trim().toUpperCase().replace(/^E/, "");
const normalizeModule = (value: unknown): string => {
  const raw = String(value ?? "").trim().toUpperCase().replace(/^[RM]/, "");
  return /^\d+$/.test(raw) ? String(Number(raw)) : raw;
};
const normalizeRestriction = (value: unknown): Restricao | null => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return ["nenhuma", "teste", "autorizacao", "outra"].includes(normalized)
    ? normalized as Restricao
    : null;
};
const isBalance = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;

export interface BuildAuxiliaryIdentityReclassificationInput {
  slot: WarehouseSlot;
  targetGalpao: Galpao;
  targetRestricao: Restricao;
}

export interface AuxiliaryIdentityReclassificationPlan {
  estoque: "2" | "3";
  modulo: string;
  posicao: string;
  referencia: string;
  oldId: string;
  newId: string;
  encodedRestriction: Restricao;
  storedRestriction: Restricao | null;
  targetGalpao: Galpao;
  targetRestricao: Restricao;
  preservedBalance: number;
  slotAfter: WarehouseSlot;
}

export class AuxiliaryIdentityReclassificationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AuxiliaryIdentityReclassificationError";
  }
}

const fail = (code: string, message: string): never => {
  throw new AuxiliaryIdentityReclassificationError(code, message);
};


/**
 * Validates every open divergence that the reclassification RPC is about to
 * close. A stale slot_id alone is not enough to close a divergence whose SKU
 * evidence points at another item.
 */
export function assertAuxiliaryReclassificationDivergencesMatchSlot(
  divergences: Divergencia[],
  slot: WarehouseSlot,
): void {
  const stock = normalizeStock(slot.estoque);
  const module = normalizeModule(slot.modulo);
  const position = String(slot.posicao ?? "").trim().toUpperCase();
  const sku = String(slot.referencia ?? "").trim().toUpperCase();
  for (const divergence of divergences) {
    if (normalizeStock(divergence.estoque) !== stock ||
        normalizeModule(divergence.modulo) !== module ||
        String(divergence.posicao ?? "").trim().toUpperCase() !== position ||
        divergence.slotId !== slot.id || divergence.status !== "Aberta") {
      return fail("DIVERGENCE_SCOPE_MISMATCH", `A divergência ${divergence.id} não pertence exatamente ao endereço e ID auxiliar selecionados.`);
    }
    for (const field of [divergence.refAtual, divergence.refNova]) {
      const reference = String(field ?? "").trim().toUpperCase();
      if (reference && reference !== "VAZIO" && reference !== sku) {
        return fail("DIVERGENCE_SKU_MISMATCH", `A divergência ${divergence.id} contém referência ${reference}, diferente do SKU ${sku}.`);
      }
    }
    const mentions = Array.from(
      String(divergence.observacao ?? "").matchAll(/\b(?:item|sku|refer[eê]ncia)\s*[:#-]?\s*([A-Z0-9]+)\b/gi),
      match => String(match[1] ?? "").trim().toUpperCase(),
    );
    if (mentions.some(reference => reference !== sku)) {
      return fail("DIVERGENCE_OBSERVATION_SKU_MISMATCH", `A observação da divergência ${divergence.id} menciona outro SKU. A correção foi bloqueada.`);
    }
  }
}

/** Pure, fail-closed plan. Persistence and concurrency checks remain in PostgreSQL. */
export function buildAuxiliaryIdentityReclassificationPlan(
  input: BuildAuxiliaryIdentityReclassificationInput,
): AuxiliaryIdentityReclassificationPlan {
  const { slot } = input;
  const stock = normalizeStock(slot.estoque);
  const module = normalizeModule(slot.modulo);
  const position = String(slot.posicao ?? "").trim().toUpperCase();
  const sku = String(slot.referencia ?? "").trim().toUpperCase();
  const oldId = String(slot.id ?? "").trim();
  if (stock !== "2" && stock !== "3") return fail("E2_E3_ONLY", "A reclassificação de ID auxiliar é exclusiva dos estoques E2/E3.");
  if (!/^\d+$/.test(module) || Number(module) <= 0 || module !== String(Number(module)) || !position) {
    return fail("NON_CANONICAL_ADDRESS", "O endereço físico não está normalizado. Atualize o cadastro antes de reclassificar.");
  }
  if (!/^[A-Z0-9]+$/.test(sku) || sku === "VAZIO" || !isBalance(slot.saldo)) {
    return fail("INVALID_SLOT_IDENTITY", "SKU ou saldo inválido. Nenhum dado será alterado.");
  }
  const addressId = `${stock}-${module}-${position}`;
  const marker = `${addressId}::ITEM::`;
  if (!oldId.startsWith(marker)) return fail("NON_CANONICAL_AUXILIARY_ID", "O ID não corresponde ao endereço físico atual.");
  const suffix = oldId.slice(marker.length);
  const [encodedSku = "", encodedRestriction = "", ...extraParts] = suffix.split("::");
  const parsedRestriction = normalizeRestriction(encodedRestriction);
  if (extraParts.length || encodedSku !== sku || !parsedRestriction) {
    return fail("AUXILIARY_ID_SUFFIX_INVALID", "O sufixo do ID não confirma o SKU e a restrição armazenados.");
  }
  const storedRestriction = normalizeRestriction(slot.restricao);
  if (!storedRestriction || storedRestriction === parsedRestriction) {
    return fail("NO_RESTRICTION_MISMATCH", "O registro não possui uma divergência de restrição compatível com esta operação.");
  }
  if (input.targetGalpao !== "3" && input.targetGalpao !== "12") {
    return fail("INVALID_WAREHOUSE", "Selecione o Galpão 3 ou 12.");
  }
  const targetRestriction = normalizeRestriction(input.targetRestricao);
  if (!targetRestriction) return fail("INVALID_RESTRICTION", "Selecione uma restrição válida.");
  if (input.targetGalpao === "12" && targetRestriction !== "autorizacao") {
    return fail("WAREHOUSE_RESTRICTION_MISMATCH", "O Galpão 12 exige restrição Autorização.");
  }
  const newId = `${marker}${sku}::${targetRestriction}`;
  return {
    estoque: stock,
    modulo: module,
    posicao: position,
    referencia: sku,
    oldId,
    newId,
    encodedRestriction: parsedRestriction,
    storedRestriction,
    targetGalpao: input.targetGalpao,
    targetRestricao: targetRestriction,
    preservedBalance: slot.saldo,
    slotAfter: {
      ...slot,
      id: newId,
      galpao: input.targetGalpao,
      restricao: targetRestriction,
    },
  };
}
