import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleSearchSortRules } from '../src/lib/searchSort.ts';

test('normal click replaces previous sort fields and makes the selected field primary', () => {
  const current = [
    { field: 'estoque', direction: 'asc' },
    { field: 'modulo', direction: 'desc' },
  ];
  assert.deepEqual(toggleSearchSortRules(current, 'dataChacote'), [
    { field: 'dataChacote', direction: 'asc' },
  ]);
});

test('normal click cycles the primary field from ascending to descending and then clears it', () => {
  const ascending = [{ field: 'dataChacote', direction: 'asc' }];
  const descending = [{ field: 'dataChacote', direction: 'desc' }];
  assert.deepEqual(toggleSearchSortRules(ascending, 'dataChacote'), descending);
  assert.deepEqual(toggleSearchSortRules(descending, 'dataChacote'), []);
});

test('Shift-click appends and toggles secondary sort keys without replacing the primary', () => {
  const primary = [{ field: 'estoque', direction: 'asc' }];
  assert.deepEqual(toggleSearchSortRules(primary, 'dataChacote', true), [
    { field: 'estoque', direction: 'asc' },
    { field: 'dataChacote', direction: 'asc' },
  ]);
  assert.deepEqual(toggleSearchSortRules([
    { field: 'estoque', direction: 'asc' },
    { field: 'dataChacote', direction: 'asc' },
  ], 'dataChacote', true), [
    { field: 'estoque', direction: 'asc' },
    { field: 'dataChacote', direction: 'desc' },
  ]);
});
