import type { WarehouseSlot } from "../types";

/**
 * The report follows the visible business columns selected in the table.
 * It exports the rows supplied by the shared filtered result and never includes
 * the technical database identifier (identificador técnico do banco).
 */

export interface StockSearchExportOptions {
  /** Displayed column keys from the Pesquisa de Estoque table, in UI order. */
  visibleColumnKeys?: readonly string[];
  /** Mirrors the visibility gates used by the table for the current role. */
  showStockDetails?: boolean;
  showSlotMetadata?: boolean;
}

export interface StockSearchExportColumn {
  key: string;
  spreadsheetKey: string;
  label: string;
  width: number;
  value: (slot: WarehouseSlot) => string | number;
  pdfValue: (slot: WarehouseSlot) => string | number;
}

const getLastMovementLabel = (slot: WarehouseSlot): string => {
  const date = String(slot.ultimaData ?? "").trim();
  const time = String(slot.ultimaHora ?? "").trim();
  return [date, time].filter(Boolean).join(" ");
};

const getRestrictionLabel = (slot: WarehouseSlot): string =>
  slot.galpao === "12" ? "autorizacao" : (slot.restricao || "nenhuma");

const cleanStock = (value: unknown): string =>
  String(value ?? "").trim().toUpperCase().replace(/^E/i, "");

const cleanModule = (value: unknown): string =>
  String(value ?? "").trim().toUpperCase().replace(/^(?:RM|[RM])/i, "");

const EXPORT_COLUMNS: readonly StockSearchExportColumn[] = [
  {
    key: "estoque", spreadsheetKey: "Estoque", label: "Estoque", width: 10,
    value: slot => `E${cleanStock(slot.estoque)}`,
    pdfValue: slot => `E${cleanStock(slot.estoque)}`,
  },
  {
    key: "galpao", spreadsheetKey: "Galpao", label: "Galpão", width: 10,
    value: slot => slot.galpao || "3",
    pdfValue: slot => slot.galpao || "3",
  },
  {
    key: "modulo", spreadsheetKey: "Modulo_Rua", label: "Módulo/Rua", width: 14,
    value: slot => cleanModule(slot.modulo),
    pdfValue: slot => cleanModule(slot.modulo),
  },
  {
    key: "posicao", spreadsheetKey: "Posicao", label: "Posição", width: 12,
    value: slot => slot.posicao || "Corredor",
    pdfValue: slot => slot.posicao || "Corredor",
  },
  {
    key: "referencia", spreadsheetKey: "Referencia_SKU", label: "SKU", width: 18,
    value: slot => slot.referencia || "",
    pdfValue: slot => slot.referencia || "-",
  },
  {
    key: "restricao", spreadsheetKey: "Restricao", label: "Restrição", width: 16,
    value: getRestrictionLabel,
    pdfValue: getRestrictionLabel,
  },
  {
    key: "descricao", spreadsheetKey: "Descricao_Produto", label: "Descrição", width: 48,
    value: slot => slot.descricao || "",
    pdfValue: slot => slot.descricao || "-",
  },
  {
    key: "saldo", spreadsheetKey: "Saldo_Pecas", label: "Saldo", width: 16,
    value: slot => Number(slot.saldo || 0),
    pdfValue: slot => Number(slot.saldo || 0).toLocaleString("pt-BR"),
  },
  {
    key: "dataChacote", spreadsheetKey: "Data_Chacote", label: "Data Chacote", width: 16,
    value: slot => slot.dataChacote || "",
    pdfValue: slot => slot.dataChacote || "-",
  },
  {
    key: "ultimaMov", spreadsheetKey: "Ultima_Movimentacao", label: "Última Movimentação", width: 22,
    value: getLastMovementLabel,
    pdfValue: slot => getLastMovementLabel(slot) || "-",
  },
  {
    key: "responsavel", spreadsheetKey: "Ultimo_Responsavel", label: "Responsável", width: 24,
    value: slot => slot.ultimoResponsavel || "",
    pdfValue: slot => slot.ultimoResponsavel || "-",
  },
  {
    key: "observacao", spreadsheetKey: "Observacao", label: "Observação", width: 42,
    value: slot => slot.observacao || "",
    pdfValue: slot => slot.observacao || "-",
  },
];

// This order matches the actual table header and body, not the older fixed export layout.
const UI_COLUMN_ORDER = [
  "estoque", "galpao", "modulo", "posicao", "referencia", "restricao",
  "descricao", "saldo", "dataChacote", "ultimaMov", "responsavel", "observacao",
] as const;

// Keep the default/no-options projection compatible with earlier report consumers.
const LEGACY_DEFAULT_ORDER = [
  "estoque", "modulo", "posicao", "referencia", "descricao", "saldo",
  "dataChacote", "ultimaMov", "responsavel", "galpao", "restricao", "observacao",
] as const;

const DETAIL_ONLY_COLUMNS = new Set(["saldo", "ultimaMov", "responsavel"]);
const METADATA_ONLY_COLUMNS = new Set(["galpao", "restricao", "dataChacote", "observacao"]);

export function getStockSearchExportColumns(
  options: StockSearchExportOptions = {},
): StockSearchExportColumn[] {
  const explicitVisibility = Array.isArray(options.visibleColumnKeys);
  const selected = explicitVisibility
    ? new Set(options.visibleColumnKeys)
    : new Set<string>(LEGACY_DEFAULT_ORDER);
  const order: readonly string[] = explicitVisibility ? UI_COLUMN_ORDER : LEGACY_DEFAULT_ORDER;
  const byKey = new Map(EXPORT_COLUMNS.map(column => [column.key, column]));

  return order
    .filter(key => selected.has(key))
    .filter(key => options.showStockDetails !== false || !DETAIL_ONLY_COLUMNS.has(key))
    .filter(key => options.showSlotMetadata !== false || !METADATA_ONLY_COLUMNS.has(key))
    .map(key => byKey.get(key))
    .filter((column): column is StockSearchExportColumn => Boolean(column));
}

export function getStockSearchSpreadsheetColumnWidths(
  options: StockSearchExportOptions = {},
): Array<{ wch: number }> {
  return getStockSearchExportColumns(options).map(column => ({ wch: column.width }));
}

export function createStockSearchSpreadsheetRow(
  slot: WarehouseSlot,
  options: StockSearchExportOptions = {},
): Record<string, string | number> {
  return Object.fromEntries(
    getStockSearchExportColumns(options).map(column => [column.spreadsheetKey, column.value(slot)]),
  );
}

export function getStockSearchPdfHeaders(
  options: StockSearchExportOptions = {},
): string[] {
  return getStockSearchExportColumns(options).map(column => column.label);
}

export function createStockSearchPdfRow(
  slot: WarehouseSlot,
  options: StockSearchExportOptions = {},
): Array<string | number> {
  return getStockSearchExportColumns(options).map(column => column.pdfValue(slot));
}
