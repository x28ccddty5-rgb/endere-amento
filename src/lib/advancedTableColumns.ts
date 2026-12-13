import type { AdvancedTableColumn } from "./advancedTableModel";

const STOCK_OPTIONS = [
  { value: "1", label: "Estoque 1" },
  { value: "2", label: "Estoque 2" },
  { value: "3", label: "Estoque 3" },
] as const;

const WAREHOUSE_OPTIONS = [
  { value: "3", label: "Galpão 3" },
  { value: "12", label: "Galpão 12" },
] as const;

const RESTRICTION_OPTIONS = [
  { value: "nenhuma", label: "Nenhuma" },
  { value: "teste", label: "Teste" },
  { value: "autorizacao", label: "Solicitar autorização" },
  { value: "outra", label: "Outro motivo" },
] as const;

const MOVEMENT_TYPE_OPTIONS = [
  { value: "Entrada", label: "Entrada" },
  { value: "Saída", label: "Saída" },
] as const;

export const STOCK_SEARCH_TABLE_COLUMNS: readonly AdvancedTableColumn[] = [
  { key: "estoque", label: "Estoque", type: "select", options: STOCK_OPTIONS },
  { key: "modulo", label: "Módulo / Rua", type: "number", numberFormat: "module" },
  { key: "endereco", label: "Endereço completo", type: "text", filterOnly: true },
  { key: "posicao", label: "Posição", type: "text" },
  { key: "referencia", label: "Referência SKU", type: "text" },
  { key: "restricao", label: "Restrição", type: "select", options: RESTRICTION_OPTIONS },
  { key: "descricao", label: "Descrição do Item", type: "text" },
  { key: "saldo", label: "Saldo (peças)", type: "number" },
  { key: "dataChacote", label: "Data Chacote", type: "text" },
  { key: "ultimaMov", label: "Última movimentação", type: "date" },
  { key: "responsavel", label: "Responsável", type: "text" },
  { key: "observacao", label: "Observação", type: "text" },
  { key: "galpao", label: "Galpão", type: "select", options: WAREHOUSE_OPTIONS, defaultVisible: false },
];

export const UNITARY_POSITION_TABLE_COLUMNS: readonly AdvancedTableColumn[] = [
  { key: "estoque", label: "Estoque", type: "select", options: STOCK_OPTIONS },
  { key: "modulo", label: "Módulo / Rua", type: "number", numberFormat: "module" },
  { key: "endereco", label: "Endereço completo", type: "text", filterOnly: true },
  { key: "posicao", label: "Posição", type: "text" },
  { key: "referencia", label: "Referência SKU", type: "text" },
  { key: "descricao", label: "Descrição Produto", type: "text" },
  { key: "saldo", label: "Saldo (peças)", type: "number" },
  { key: "ultimoResponsavel", label: "Último Operador", type: "text" },
  { key: "restricao", label: "Restrição", type: "select", options: RESTRICTION_OPTIONS, defaultVisible: false },
  { key: "galpao", label: "Galpão", type: "select", options: WAREHOUSE_OPTIONS, defaultVisible: false },
  { key: "dataChacote", label: "Data Chacote", type: "text", defaultVisible: false },
  { key: "ultimaMov", label: "Última movimentação", type: "date", defaultVisible: false },
  { key: "observacao", label: "Observação", type: "text", defaultVisible: false },
];

export const MOVEMENT_HISTORY_TABLE_COLUMNS: readonly AdvancedTableColumn[] = [
  { key: "dataLancamento", label: "Data Registro", type: "date" },
  { key: "quemLancou", label: "Efetuado por", type: "text" },
  { key: "estoque", label: "Estoque", type: "select", options: STOCK_OPTIONS },
  { key: "galpao", label: "Galpão", type: "select", options: WAREHOUSE_OPTIONS },
  { key: "modulo", label: "Módulo / Rua", type: "number", numberFormat: "module" },
  { key: "endereco", label: "Endereço completo", type: "text", filterOnly: true },
  { key: "posicao", label: "Posição", type: "text" },
  { key: "referencia", label: "Referência SKU", type: "text" },
  { key: "quantidade", label: "Quantidade (peças)", type: "number" },
  { key: "tipo", label: "Tipo", type: "select", options: MOVEMENT_TYPE_OPTIONS },
  { key: "dataChacote", label: "Data Chacote", type: "text" },
  { key: "responsavel", label: "Responsável Físico", type: "text" },
  { key: "observacao", label: "Observação", type: "text" },
  { key: "hora", label: "Hora", type: "text" },
  { key: "id", label: "ID Movimento", type: "text", defaultVisible: false },
  { key: "naturezaTransacao", label: "Natureza da Transação", type: "text", defaultVisible: false },
  { key: "saldoAnterior", label: "Saldo Anterior (peças)", type: "number", defaultVisible: false },
  { key: "saldoFinal", label: "Saldo Final (peças)", type: "number", defaultVisible: false },
  { key: "restricao", label: "Restrição", type: "select", options: RESTRICTION_OPTIONS, defaultVisible: false },
];

export const DAILY_STOCK_HISTORY_TABLE_COLUMNS: readonly AdvancedTableColumn[] = [
  { key: "reference", label: "Referência", type: "text" },
  { key: "description", label: "Descrição", type: "text" },
  { key: "pieces_e1", label: "Saldo E1 (peças)", type: "number" },
  { key: "pieces_e2", label: "Saldo E2 (peças)", type: "number" },
  { key: "pieces_e3", label: "Saldo E3 (peças)", type: "number" },
  { key: "total_pieces", label: "Saldo Total (peças)", type: "number" },
  { key: "occupied_addresses", label: "Posições com Saldo", type: "number" },
  { key: "referenceStatus", label: "Situação da Referência", type: "select", defaultVisible: false, options: [
    { value: "identified", label: "Identificada" },
    { value: "unidentified", label: "Sem referência" },
  ] },
  { key: "capturedAt", label: "Capturada em", type: "date", defaultVisible: false },
];
