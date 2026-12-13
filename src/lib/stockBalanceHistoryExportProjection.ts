export interface StockBalanceHistoryExportRecord {
  reference: string;
  description: string;
  pieces_e1: number;
  pieces_e2: number;
  pieces_e3: number;
  total_pieces: number;
  occupied_addresses: number;
  is_unidentified: boolean;
  created_at: string;
}

export type StockBalanceNumberFormatter = (value: number | null | undefined) => string;
export type StockBalanceTimestampFormatter = (value: string | null | undefined) => string;

export const getStockBalanceHistoryPdfHeaders = (includeDesktopFields: boolean): string[] =>
  includeDesktopFields
    ? ["Referencia", "Descricao", "Situacao", "Capturado em", "E1 (pecas)", "E2 (pecas)", "E3 (pecas)", "Saldo total", "Posicoes"]
    : ["Referencia", "Descricao", "E1 (pecas)", "E2 (pecas)", "E3 (pecas)", "Saldo total", "Posicoes"];

export const createStockBalanceHistorySpreadsheetRow = (
  row: StockBalanceHistoryExportRecord,
  includeDesktopFields = false,
): Record<string, string | number> => {
  const base = {
    Referencia: row.is_unidentified ? "SEM REFERENCIA" : row.reference,
    Descricao: row.description || "",
    Saldo_E1_Pecas: Number(row.pieces_e1 || 0),
    Saldo_E2_Pecas: Number(row.pieces_e2 || 0),
    Saldo_E3_Pecas: Number(row.pieces_e3 || 0),
    Saldo_Total_Pecas: Number(row.total_pieces || 0),
    Posicoes_Com_Saldo: Number(row.occupied_addresses || 0),
  };

  return includeDesktopFields
    ? {
        Referencia: base.Referencia,
        Descricao: base.Descricao,
        Situacao_Referencia: row.is_unidentified ? "Sem referência" : "Identificada",
        Capturado_Em: row.created_at || "",
        Saldo_E1_Pecas: base.Saldo_E1_Pecas,
        Saldo_E2_Pecas: base.Saldo_E2_Pecas,
        Saldo_E3_Pecas: base.Saldo_E3_Pecas,
        Saldo_Total_Pecas: base.Saldo_Total_Pecas,
        Posicoes_Com_Saldo: base.Posicoes_Com_Saldo,
      }
    : base;
};

export const createStockBalanceHistoryPdfRow = (
  row: StockBalanceHistoryExportRecord,
  includeDesktopFields: boolean,
  formatNumber: StockBalanceNumberFormatter,
  formatTimestamp: StockBalanceTimestampFormatter,
): string[] => {
  const reference = row.is_unidentified ? "SEM REFERENCIA" : row.reference;
  const base = [
    reference,
    row.description || "-",
    formatNumber(row.pieces_e1),
    formatNumber(row.pieces_e2),
    formatNumber(row.pieces_e3),
    formatNumber(row.total_pieces),
    formatNumber(row.occupied_addresses),
  ];

  return includeDesktopFields
    ? [
        reference,
        row.description || "-",
        row.is_unidentified ? "Sem referencia" : "Identificada",
        formatTimestamp(row.created_at),
        ...base.slice(2),
      ]
    : base;
};
