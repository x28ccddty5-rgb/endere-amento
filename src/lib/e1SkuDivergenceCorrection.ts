import type { Divergencia, Galpao, HistoricoMov, Product, Restricao, WarehouseSlot } from "../types";
import { getE1DivergenceSku } from "./divergenceGrouping";

const normalizeModule = (value: unknown): string => {
  const raw = String(value ?? "").trim().toUpperCase().replace(/^[RM]/, "");
  return /^\d+$/.test(raw) ? String(Number(raw)) : raw;
};
const normalizeSku = (value: unknown): string => {
  const clean = String(value ?? "").trim().toUpperCase();
  return clean.startsWith("S") ? clean.slice(1) : clean;
};
const normalizeRestriction = (value: unknown): Restricao => {
  const restriction = String(value ?? "nenhuma").trim().toLowerCase();
  return ["teste", "autorizacao", "outra"].includes(restriction)
    ? restriction as Restricao
    : "nenhuma";
};
const isIntegerBalance = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;

export interface E1SkuCorrectionMetadata {
  galpao: Galpao;
  restricao: Restricao;
  dataChacote: string;
}

export interface BuildE1SkuCorrectionPlanInput {
  divergence: Divergencia;
  moduleSlots: WarehouseSlot[];
  moduleDivergences: Divergencia[];
  products: Product[];
  sku: string;
  physicalBalance: number;
  physicalCountConfirmed: boolean;
  metadataForNewSlot?: E1SkuCorrectionMetadata;
  correctionId: string;
  operator: string;
  date: string;
  time: string;
  observation?: string;
}

export interface E1SkuCorrectionPlan {
  estoque: "1";
  modulo: string;
  sku: string;
  slotId: string;
  existingSlot: WarehouseSlot | null;
  finalSlot: WarehouseSlot | null;
  expectedModuleSlots: WarehouseSlot[];
  expectedOpenModuleDivergences: Divergencia[];
  targetDivergenceIds: string[];
  correctedDivergences: Divergencia[];
  history: HistoricoMov;
  correctionId: string;
  physicalBalance: number;
  saldoAnterior: number;
  delta: number;
}

export class E1SkuCorrectionPlanError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "E1SkuCorrectionPlanError";
  }
}

const fail = (code: string, message: string): never => {
  throw new E1SkuCorrectionPlanError(code, message);
};

export function buildE1SkuDivergenceCorrectionPlan(
  input: BuildE1SkuCorrectionPlanInput,
): E1SkuCorrectionPlan {
  const module = normalizeModule(input.divergence.modulo);
  const sku = normalizeSku(input.sku);
  if (String(input.divergence.estoque).replace(/^E/i, "") !== "1") {
    return fail("E1_ONLY", "Esta correção individual é exclusiva do Estoque 1.");
  }
  if (!/^\d+$/.test(module) || Number(module) <= 0 || module !== String(Number(module))) {
    return fail("NON_CANONICAL_MODULE", "O módulo E1 não está normalizado. Atualize o cadastro antes de corrigir.");
  }
  if (!/^[A-Z0-9]+$/.test(sku) || sku === "VAZIO") {
    return fail("INVALID_SKU", "Informe um SKU válido para a correção individual.");
  }
  if (!isIntegerBalance(input.physicalBalance)) {
    return fail("INVALID_PHYSICAL_BALANCE", "Informe uma quantidade física inteira, entre zero e 2.147.483.647.");
  }
  if (input.physicalCountConfirmed !== true) {
    return fail("PHYSICAL_COUNT_CONFIRMATION_REQUIRED", "Confirme que a contagem física deste SKU foi realizada antes de corrigir.");
  }
  if (!input.operator.trim()) return fail("MISSING_OPERATOR", "Não foi possível identificar o responsável pela correção.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return fail("INVALID_TIMESTAMP", "A data/hora informada para a correção é inválida.");
  }

  const matchingProducts = input.products.filter(item => normalizeSku(item.referencia) === sku);
  if (matchingProducts.length === 0) return fail("UNKNOWN_SKU", `O SKU ${sku} não está cadastrado na Base de Dados.`);
  if (matchingProducts.length > 1) return fail("AMBIGUOUS_SKU_CATALOG", `O SKU ${sku} aparece mais de uma vez na Base de Dados. Não será escolhida uma descrição automaticamente.`);
  const product = matchingProducts[0];

  const moduleSlots = input.moduleSlots.filter(slot =>
    String(slot.estoque).replace(/^E/i, "") === "1" && normalizeModule(slot.modulo) === module,
  );
  if (moduleSlots.some(slot => String(slot.posicao ?? "") !== "")) {
    return fail("E1_POSITION_NOT_EMPTY", "O snapshot E1 contém uma posição física inesperada. Nenhum dado será alterado.");
  }
  const targetSlotId = `1-${module}-${sku}`;
  const sameSkuRows = moduleSlots.filter(slot => normalizeSku(slot.referencia) === sku || slot.id === targetSlotId);
  if (sameSkuRows.length > 1) {
    return fail("DUPLICATE_E1_SKU", `Há mais de um registro para o SKU ${sku} no módulo ${module}. A correção exige revisão manual.`);
  }

  const existingSlot = sameSkuRows[0] ?? null;
  if (existingSlot) {
    if (existingSlot.id !== targetSlotId || normalizeSku(existingSlot.referencia) !== sku ||
        existingSlot.estoque.replace(/^E/i, "") !== "1" || normalizeModule(existingSlot.modulo) !== module ||
        String(existingSlot.posicao ?? "") !== "" || !isIntegerBalance(existingSlot.saldo)) {
      return fail("E1_SLOT_IDENTITY_MISMATCH", `O registro atual do SKU ${sku} não possui identidade E1 canônica. Não será reaproveitado automaticamente.`);
    }
  }

  const selectedSnapshot = input.moduleDivergences.find(div => div.id === input.divergence.id);
  const selectedOriginFields: Array<keyof Divergencia> = [
    "dataDivergencia", "tipoDivergencia", "estoque", "modulo", "posicao",
    "refAtual", "refNova", "saldoAntes", "movimentacao", "responsavel",
    "status", "dataChacote", "observacao", "slotId", "restricao",
  ];
  if (!selectedSnapshot || selectedOriginFields.some(field =>
    String(selectedSnapshot[field] ?? "") !== String(input.divergence[field] ?? "")
  )) {
    return fail("DIVERGENCE_SNAPSHOT_CONFLICT", "A divergência selecionada mudou desde a consulta. Atualize o módulo antes de corrigir.");
  }

  const targetDivergences = input.moduleDivergences.filter(div =>
    div.status === "Aberta" &&
    String(div.estoque).replace(/^E/i, "") === "1" &&
    normalizeModule(div.modulo) === module &&
    getE1DivergenceSku(div) === sku,
  );
  if (!targetDivergences.some(div => div.id === input.divergence.id)) {
    return fail("DIVERGENCE_SKU_NOT_CONFIRMED", "A divergência selecionada não confirma o SKU informado. Confira a referência antes de continuar.");
  }
  if (targetDivergences.length === 0) {
    return fail("NO_TARGET_DIVERGENCES", "Não há divergências abertas identificadas para este SKU e módulo.");
  }

  const saldoAnterior = existingSlot?.saldo ?? 0;
  const delta = input.physicalBalance - saldoAnterior;
  let finalSlot: WarehouseSlot | null = null;
  const dataChacote = existingSlot?.dataChacote ?? input.metadataForNewSlot?.dataChacote ?? "";
  const galpao = existingSlot?.galpao ?? input.metadataForNewSlot?.galpao;
  const restricao = normalizeRestriction(existingSlot?.restricao ?? input.metadataForNewSlot?.restricao);
  if (existingSlot && existingSlot.galpao === "12" && restricao !== "autorizacao") {
    return fail("EXISTING_E1_GALPAO_RESTRICTION_MISMATCH", "O registro existente está no Galpão 12, mas não possui restrição Autorização. Corrija os metadados antes da conferência física.");
  }

  if (input.physicalBalance > 0 && !existingSlot) {
    if (!input.metadataForNewSlot) {
      return fail("NEW_E1_METADATA_REQUIRED", "O SKU não possui registro atual. Informe Galpão e Restrição para criar somente a linha deste SKU.");
    }
    if (input.metadataForNewSlot.galpao !== "3" && input.metadataForNewSlot.galpao !== "12") {
      return fail("INVALID_NEW_E1_WAREHOUSE", "Selecione o Galpão 3 ou 12 para cadastrar o SKU conferido.");
    }
    if (!["nenhuma", "teste", "autorizacao", "outra"].includes(input.metadataForNewSlot.restricao)) {
      return fail("INVALID_NEW_E1_RESTRICTION", "Selecione uma restrição válida para o SKU conferido.");
    }
    if (input.metadataForNewSlot.galpao === "12" && input.metadataForNewSlot.restricao !== "autorizacao") {
      return fail("GALPAO_RESTRICTION_MISMATCH", "O Galpão 12 exige restrição Autorização.");
    }
    if (!/^(|NT|\d{2}\/\d{2}\/\d{4})$/.test(dataChacote)) {
      return fail("INVALID_CHACOTE", "A data de Chacote deve estar vazia, NT ou no formato DD/MM/AAAA.");
    }
    finalSlot = {
      id: targetSlotId,
      estoque: "1",
      modulo: module,
      posicao: "",
      referencia: sku,
      descricao: product.descricao,
      saldo: input.physicalBalance,
      dataChacote,
      ultimaData: input.date,
      ultimaHora: input.time,
      ultimoResponsavel: input.operator.trim(),
      galpao: input.metadataForNewSlot.galpao,
      restricao: input.metadataForNewSlot.restricao,
      observacao: input.observation?.trim() ?? "",
    };
  } else if (input.physicalBalance > 0 && existingSlot) {
    finalSlot = {
      ...existingSlot,
      saldo: input.physicalBalance,
      ultimaData: input.date,
      ultimaHora: input.time,
      ultimoResponsavel: input.operator.trim(),
    };
  }

  const correctedDivergences = targetDivergences.map(div => ({
    ...div,
    status: "Corrigida" as const,
    refNova: sku,
    saldoFinal: input.physicalBalance,
    dataCorrecao: input.date,
    corrigidoPor: input.operator.trim(),
    observacao: [
      div.observacao?.trim(),
      `Correção física individual E1: módulo ${module}, SKU ${sku}; saldo anterior ${saldoAnterior}; saldo físico conferido ${input.physicalBalance}; correção ${input.correctionId}.`,
      input.observation?.trim(),
    ].filter(Boolean).join(" "),
    slotId: targetSlotId,
    correcaoId: input.correctionId,
  }));

  const tipo: HistoricoMov["tipo"] = delta > 0 ? "Entrada" : delta < 0 ? "Saída" : "Conferência";
  const history: HistoricoMov = {
    id: `E1CORR-${input.correctionId}`,
    dataLancamento: input.date,
    quemLancou: input.operator.trim(),
    data: input.date,
    estoque: "1",
    modulo: module,
    posicao: "",
    referencia: sku,
    quantidade: Math.abs(delta),
    tipo,
    dataChacote,
    hora: input.time,
    responsavel: input.operator.trim(),
    observacao: [
      `Conferência/correção física individual E1 do SKU ${sku} no módulo ${module}. Saldo anterior ${saldoAnterior}; saldo final ${input.physicalBalance}.`,
      input.observation?.trim(),
    ].filter(Boolean).join(" "),
    galpao,
    slotId: targetSlotId,
    restricao,
    naturezaTransacao: "correcao_fisica",
    saldoAnterior,
    saldoFinal: input.physicalBalance,
    correcaoId: input.correctionId,
  };

  return {
    estoque: "1",
    modulo: module,
    sku,
    slotId: targetSlotId,
    existingSlot,
    finalSlot,
    expectedModuleSlots: moduleSlots,
    expectedOpenModuleDivergences: input.moduleDivergences.filter(div => div.status === "Aberta" && String(div.estoque).replace(/^E/i, "") === "1" && normalizeModule(div.modulo) === module),
    targetDivergenceIds: targetDivergences.map(div => div.id),
    correctedDivergences,
    history,
    correctionId: input.correctionId,
    physicalBalance: input.physicalBalance,
    saldoAnterior,
    delta,
  };
}
