import type { WarehouseSlot } from "../types";
import { parseChacoteDate } from "./consultorEngine";

export type ChacoteSortDirection = "asc" | "desc";

const compareNumericOrText = (left: unknown, right: unknown, prefixPattern?: RegExp): number => {
  const leftText = String(left ?? "").trim().replace(prefixPattern ?? /$^/, "");
  const rightText = String(right ?? "").trim().replace(prefixPattern ?? /$^/, "");
  const leftNumber = leftText === "" ? null : Number(leftText);
  const rightNumber = rightText === "" ? null : Number(rightText);

  if (leftNumber !== null && Number.isFinite(leftNumber) && rightNumber !== null && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }

  return leftText.localeCompare(rightText, "pt-BR", { numeric: true, sensitivity: "base" });
};

const compareAddress = (a: WarehouseSlot, b: WarehouseSlot): number =>
  compareNumericOrText(a.estoque, b.estoque, /^E/i) ||
  compareNumericOrText(a.modulo, b.modulo, /^(?:RM|[RM])/i) ||
  String(a.posicao ?? "").localeCompare(String(b.posicao ?? ""), "pt-BR", { numeric: true, sensitivity: "base" }) ||
  String(a.referencia ?? "").localeCompare(String(b.referencia ?? ""), "pt-BR", { numeric: true, sensitivity: "base" });

/**
 * Sort by Chacote date with one stable, contiguous group for missing/invalid dates.
 * Missing dates stay first as an operational exception; valid dates are fully
 * chronological. Equal dates (and missing dates) are deterministically ordered by address.
 */
export const sortWarehouseSlotsByChacoteDate = (
  rows: readonly WarehouseSlot[],
  direction: ChacoteSortDirection,
): WarehouseSlot[] => rows
  .map((slot, originalIndex) => ({ slot, originalIndex, timestamp: parseChacoteDate(slot.dataChacote) }))
  .sort((a, b) => {
    if (a.timestamp === null && b.timestamp !== null) return -1;
    if (a.timestamp !== null && b.timestamp === null) return 1;

    if (a.timestamp !== null && b.timestamp !== null && a.timestamp !== b.timestamp) {
      return direction === "asc"
        ? a.timestamp - b.timestamp
        : b.timestamp - a.timestamp;
    }

    return compareAddress(a.slot, b.slot) || a.originalIndex - b.originalIndex;
  })
  .map(item => item.slot);
