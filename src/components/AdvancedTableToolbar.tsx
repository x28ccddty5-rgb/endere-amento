import React, { useEffect, useMemo, useRef, useState } from "react";
import { Columns3, Filter, Plus, RefreshCw, X } from "lucide-react";
import {
  getAdvancedTableDisplayColumns,
  getAdvancedTableOperators,
  getAdvancedTableOperatorLabel,
  type AdvancedTableColumn,
  type AdvancedTableFilter,
  type AdvancedTableOperator,
} from "../lib/advancedTableModel";

interface AdvancedTableToolbarProps {
  columns: readonly AdvancedTableColumn[];
  filters: readonly AdvancedTableFilter[];
  onFiltersChange: (filters: AdvancedTableFilter[]) => void;
  visibleColumns: readonly string[];
  onVisibleColumnsChange: (columns: string[]) => void;
  resultCount: number;
  onClearFilters: () => void;
  hasActiveFilters?: boolean;
  onRefresh?: () => void;
  resultLabel?: string;
}

const FILTER_CONTROL_CLASS = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const TOOLBAR_BUTTON_CLASS = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition";

const getInitialOperator = (column?: AdvancedTableColumn): AdvancedTableOperator =>
  column?.type === "text" ? "contains" : "equals";

const isEmptyOperator = (operator: AdvancedTableOperator): boolean =>
  operator === "isEmpty" || operator === "isNotEmpty";

const parseModuleOrNumber = (value: string, column?: AdvancedTableColumn): number | null => {
  const normalized = column?.numberFormat === "module"
    ? value.trim().replace(/^(?:RM|[MR])/i, "")
    : value.trim();
  if (!normalized) return null;
  const result = Number(normalized.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(result) ? result : null;
};

export const AdvancedTableToolbar: React.FC<AdvancedTableToolbarProps> = ({
  columns,
  filters,
  onFiltersChange,
  visibleColumns,
  onVisibleColumnsChange,
  resultCount,
  onClearFilters,
  hasActiveFilters = filters.length > 0,
  onRefresh,
  resultLabel = "registros",
}) => {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [draftColumnKey, setDraftColumnKey] = useState(columns[0]?.key ?? "");
  const selectedColumn = columns.find(column => column.key === draftColumnKey) ?? columns[0];
  const availableOperators = selectedColumn ? getAdvancedTableOperators(selectedColumn.type) : [];
  const [draftOperator, setDraftOperator] = useState<AdvancedTableOperator>(getInitialOperator(selectedColumn));
  const [draftValue, setDraftValue] = useState("");
  const [draftValueTo, setDraftValueTo] = useState("");

  const displayColumns = useMemo(() => getAdvancedTableDisplayColumns(columns), [columns]);
  const visibleColumnSet = useMemo(() => new Set(visibleColumns), [visibleColumns]);
  const isBetween = draftOperator === "between";
  const rangeStart = isBetween ? parseModuleOrNumber(draftValue, selectedColumn) : null;
  const rangeEnd = isBetween ? parseModuleOrNumber(draftValueTo, selectedColumn) : null;
  const canApplyDraft = isEmptyOperator(draftOperator) || (isBetween
    ? rangeStart !== null && rangeEnd !== null && rangeStart <= rangeEnd
    : draftValue.trim() !== "");

  useEffect(() => {
    if (!columns.some(column => column.key === draftColumnKey)) {
      const first = columns[0];
      setDraftColumnKey(first?.key ?? "");
      setDraftOperator(getInitialOperator(first));
      setDraftValue("");
      setDraftValueTo("");
    }
  }, [columns, draftColumnKey]);

  useEffect(() => {
    if (!availableOperators.includes(draftOperator)) {
      setDraftOperator(availableOperators[0] ?? "equals");
      setDraftValue("");
      setDraftValueTo("");
    }
  }, [availableOperators, draftOperator]);

  useEffect(() => {
    if (!filtersOpen && !columnsOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !toolbarRef.current?.contains(event.target)) {
        setFiltersOpen(false);
        setColumnsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        setColumnsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filtersOpen, columnsOpen]);

  const addFilter = () => {
    if (!selectedColumn || !canApplyDraft) return;
    onFiltersChange([
      ...filters,
      {
        id: globalThis.crypto?.randomUUID?.() ?? `filter-${Date.now()}-${filters.length}`,
        columnKey: selectedColumn.key,
        operator: draftOperator,
        value: isEmptyOperator(draftOperator) ? "" : draftValue.trim(),
        ...(isBetween ? { valueTo: draftValueTo.trim() } : {}),
      },
    ]);
    setDraftValue("");
    setDraftValueTo("");
  };

  const toggleColumn = (key: string, checked: boolean) => {
    const next = checked
      ? [...visibleColumns, key]
      : visibleColumns.filter(item => item !== key);
    if (next.length === 0) return;
    onVisibleColumnsChange(displayColumns.map(column => column.key).filter(keyValue => next.includes(keyValue)));
  };

  const restoreDefaultColumns = () => onVisibleColumnsChange(
    displayColumns.filter(column => column.defaultVisible !== false).map(column => column.key),
  );

  const restoreAllColumns = () => onVisibleColumnsChange(displayColumns.map(column => column.key));
  const removeFilter = (id: string) => onFiltersChange(filters.filter(filter => filter.id !== id));

  return (
    <section
      ref={toolbarRef}
      className={`relative rounded-xl border border-slate-200 bg-white p-3 shadow-xs ${filtersOpen || columnsOpen ? "z-40" : "z-10"}`}
      aria-label="Filtros e colunas da tabela"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => { setFiltersOpen(value => !value); setColumnsOpen(false); }}
            className={`${TOOLBAR_BUTTON_CLASS} ${filtersOpen ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            <Filter className="h-3.5 w-3.5" /> Filtros
            {filters.length > 0 && <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[9px] text-blue-800">{filters.length}</span>}
          </button>
          {filtersOpen && (
            <div
              role="dialog"
              aria-label="Adicionar filtro por coluna"
              className="absolute left-0 top-full z-50 mt-2 w-[min(720px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xl sm:p-4"
            >
              <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">Adicionar filtro por coluna</div>
              <div className={`grid grid-cols-1 gap-2 sm:items-end ${isBetween ? "sm:grid-cols-[minmax(120px,1fr)_minmax(120px,1fr)_minmax(110px,.8fr)_minmax(110px,.8fr)_auto]" : "sm:grid-cols-[minmax(130px,1.1fr)_minmax(130px,1fr)_minmax(150px,1.2fr)_auto]"}`}>
                <label className="text-[10px] font-bold text-slate-500">
                  Coluna
                  <select
                    value={selectedColumn?.key ?? ""}
                    onChange={event => {
                      const next = columns.find(column => column.key === event.target.value);
                      setDraftColumnKey(next?.key ?? "");
                      setDraftOperator(getInitialOperator(next));
                      setDraftValue("");
                      setDraftValueTo("");
                    }}
                    className={`${FILTER_CONTROL_CLASS} mt-1`}
                  >
                    {columns.map(column => <option key={column.key} value={column.key}>{column.label}</option>)}
                  </select>
                </label>
                <label className="text-[10px] font-bold text-slate-500">
                  Operador
                  <select
                    value={draftOperator}
                    onChange={event => {
                      setDraftOperator(event.target.value as AdvancedTableOperator);
                      setDraftValue("");
                      setDraftValueTo("");
                    }}
                    className={`${FILTER_CONTROL_CLASS} mt-1`}
                  >
                    {availableOperators.map(operator => <option key={operator} value={operator}>{getAdvancedTableOperatorLabel(operator)}</option>)}
                  </select>
                </label>
                {isEmptyOperator(draftOperator) ? (
                  <div className="text-[10px] font-bold text-slate-500">
                    Valor
                    <span className="mt-1 flex h-9 items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs text-slate-400">Não precisa informar</span>
                  </div>
                ) : isBetween ? (
                  <>
                    <label className="text-[10px] font-bold text-slate-500">
                      De
                      <input
                        type={selectedColumn?.numberFormat === "module" ? "text" : "number"}
                        inputMode="numeric"
                        value={draftValue}
                        onChange={event => setDraftValue(event.target.value)}
                        placeholder={selectedColumn?.numberFormat === "module" ? "M10" : "Mínimo"}
                        className={`${FILTER_CONTROL_CLASS} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold text-slate-500">
                      Até
                      <input
                        type={selectedColumn?.numberFormat === "module" ? "text" : "number"}
                        inputMode="numeric"
                        value={draftValueTo}
                        onChange={event => setDraftValueTo(event.target.value)}
                        placeholder={selectedColumn?.numberFormat === "module" ? "M20" : "Máximo"}
                        className={`${FILTER_CONTROL_CLASS} mt-1`}
                      />
                    </label>
                  </>
                ) : (
                  <label className="text-[10px] font-bold text-slate-500">
                    Valor
                    {selectedColumn?.type === "select" ? (
                      <select value={draftValue} onChange={event => setDraftValue(event.target.value)} className={`${FILTER_CONTROL_CLASS} mt-1`}>
                        <option value="">Selecione...</option>
                        {(selectedColumn.options ?? []).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    ) : (
                      <input
                        type={selectedColumn?.type === "number" && selectedColumn.numberFormat !== "module" ? "number" : selectedColumn?.type === "date" ? "date" : "text"}
                        inputMode={selectedColumn?.type === "number" ? "decimal" : undefined}
                        value={draftValue}
                        onChange={event => setDraftValue(event.target.value)}
                        placeholder={selectedColumn?.numberFormat === "module" ? "Ex.: M10" : "Informe o valor"}
                        className={`${FILTER_CONTROL_CLASS} mt-1`}
                      />
                    )}
                  </label>
                )}
                <button
                  type="button"
                  disabled={!selectedColumn || !canApplyDraft}
                  onClick={addFilter}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar
                </button>
              </div>
              {filters.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  {filters.map(filter => {
                    const column = columns.find(item => item.key === filter.columnKey);
                    if (!column) return null;
                    const value = isEmptyOperator(filter.operator)
                      ? ""
                      : filter.operator === "between"
                        ? `${filter.value} a ${filter.valueTo ?? ""}`
                        : filter.value;
                    return (
                      <span key={filter.id} className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
                        <strong className="text-slate-800">{column.label}</strong>
                        <span>{getAdvancedTableOperatorLabel(filter.operator)}</span>
                        {value && <span className="max-w-40 truncate text-blue-700">{value}</span>}
                        <button type="button" onClick={() => removeFilter(filter.id)} aria-label={`Remover filtro ${column.label}`} className="ml-0.5 text-slate-400 hover:text-red-600">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10px] text-slate-400">Adicione um ou mais critérios. Os filtros são combinados entre si.</p>
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            aria-expanded={columnsOpen}
            onClick={() => { setColumnsOpen(value => !value); setFiltersOpen(false); }}
            className={`${TOOLBAR_BUTTON_CLASS} ${columnsOpen ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            <Columns3 className="h-3.5 w-3.5" /> Colunas
          </button>
          {columnsOpen && (
            <div
              role="dialog"
              aria-label="Exibir ou ocultar colunas"
              className="absolute left-0 top-full z-50 mt-2 w-[min(430px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xl sm:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">Exibir / ocultar colunas</div>
                <div className="flex gap-2">
                  <button type="button" onClick={restoreAllColumns} className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Reexibir todas</button>
                  <button type="button" onClick={restoreDefaultColumns} className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Ocultar extras</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {displayColumns.map(column => (
                  <label key={column.key} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={visibleColumnSet.has(column.key)}
                      disabled={visibleColumnSet.has(column.key) && visibleColumns.length === 1}
                      onChange={event => toggleColumn(column.key, event.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>{column.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClearFilters}
          disabled={!hasActiveFilters}
          className={`${TOOLBAR_BUTTON_CLASS} border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Limpar filtros
        </button>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            title="Atualizar dados da tabela"
            aria-label="Atualizar dados da tabela"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-blue-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
        <span className="ml-auto text-[11px] font-semibold tabular-nums text-slate-500">
          {resultCount.toLocaleString("pt-BR")} {resultLabel}
        </span>
      </div>
    </section>
  );
};
