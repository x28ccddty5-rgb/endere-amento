import test from 'node:test';
import assert from 'node:assert/strict';
import { sortWarehouseSlotsByChacoteDate } from '../src/lib/chacoteSorting.ts';

const fixture = [
  { id: 'date-late', estoque: '3', modulo: '1', posicao: 'A1', referencia: 'B', dataChacote: '10/12/2026' },
  { id: 'no-date-late-address', estoque: '2', modulo: '20', posicao: 'A1', referencia: 'X', dataChacote: 'NT' },
  { id: 'date-early', estoque: '2', modulo: '10', posicao: 'A1', referencia: 'A', dataChacote: '02/12/2026' },
  { id: 'no-date-first-address', estoque: '1', modulo: '2', posicao: 'A1', referencia: 'C', dataChacote: '' },
  { id: 'invalid-date', estoque: '2', modulo: '21', posicao: 'A1', referencia: 'Y', dataChacote: 'N/T' },
];

test('ascending Chacote sort keeps missing dates in one group then orders valid dates oldest first', () => {
  assert.deepEqual(
    sortWarehouseSlotsByChacoteDate(fixture, 'asc').map(row => row.id),
    ['no-date-first-address', 'no-date-late-address', 'invalid-date', 'date-early', 'date-late'],
  );
});

test('descending Chacote sort keeps missing dates in one group then orders valid dates newest first', () => {
  assert.deepEqual(
    sortWarehouseSlotsByChacoteDate(fixture, 'desc').map(row => row.id),
    ['no-date-first-address', 'no-date-late-address', 'invalid-date', 'date-late', 'date-early'],
  );
});

test('MobileShell uses the shared Chacote sort helper rather than an independent comparator', async () => {
  const { readFileSync } = await import('node:fs');
  const mobile = readFileSync(new URL('../src/components/mobile/MobileShell.tsx', import.meta.url), 'utf8');
  assert.match(mobile, /sortWarehouseSlotsByChacoteDate\(/);
  assert.doesNotMatch(mobile, /const parseChacoteDate =/);
});
