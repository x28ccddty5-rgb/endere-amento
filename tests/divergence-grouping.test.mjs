import test from 'node:test';
import assert from 'node:assert/strict';
import { getE1DivergenceSku, getDivergenceGroupKey, groupDivergences } from '../src/lib/divergenceGrouping.ts';

const divergence = (overrides = {}) => ({
  id: 'DIV-1', dataDivergencia: '2026-12-13', tipoDivergencia: 'Saldo Insuficiente',
  estoque: '1', modulo: '14', posicao: '', refAtual: '146', refNova: '146',
  saldoAntes: 200, movimentacao: -30, saldoFinal: 200, responsavel: 'Teste',
  status: 'Aberta', observacao: '', ...overrides,
});

test('E1 divergence groups by module and SKU instead of grouping all rows of the street', () => {
  const first = divergence({ id: 'DIV-1', refAtual: '146', refNova: '146' });
  const second = divergence({ id: 'DIV-2', refAtual: '713', refNova: '713' });
  assert.notEqual(getDivergenceGroupKey(first), getDivergenceGroupKey(second));
  assert.equal(groupDivergences([first, second]).length, 2);
});

test('legacy E1 divergence with Vazio and empty refs infers a SKU from the recorded item observation', () => {
  const row = divergence({ refAtual: 'Vazio', refNova: '', observacao: 'Tentativa de saída do item 713 em posição ocupada por Vazio.' });
  assert.equal(getE1DivergenceSku(row), '713');
});

test('ambiguous E1 references never merge unrelated SKU corrections', () => {
  const row = divergence({ refAtual: '146', refNova: '713', observacao: 'Conflicting sku' });
  assert.equal(getE1DivergenceSku(row), null);
  assert.ok(getDivergenceGroupKey(row).includes('AMBIGUOUS'));
  assert.equal(groupDivergences([row, divergence({ id: 'DIV-2', refAtual: 'Vazio', refNova: '' })]).length, 2);
});

test('E2/E3 continue grouping by full physical address', () => {
  const first = divergence({ id: 'DIV-1', estoque: '2', modulo: '37', posicao: 'C2', refAtual: '96201G' });
  const second = divergence({ id: 'DIV-2', estoque: '2', modulo: '37', posicao: 'C2', refAtual: '96201G' });
  const third = divergence({ id: 'DIV-3', estoque: '2', modulo: '37', posicao: 'C1', refAtual: '96201G' });
  const groups = groupDivergences([first, second, third]);
  assert.equal(groups.length, 2);
  assert.equal(groups.find(item => item.posicao === 'C2')?.qtdDivergencias, 2);
});

test('E1 SKU inference rejects disagreement between slot ID, references and any SKU mentioned in the observation', () => {
  const mismatch = divergence({
    id: 'DIV-AMBIGUOUS',
    refAtual: '146',
    refNova: '146',
    slotId: '1-14-146',
    observacao: 'Tentativa de saída do item 713; SKU 146 foi consultado.',
  });
  assert.equal(getE1DivergenceSku(mismatch), null);
  assert.ok(getDivergenceGroupKey(mismatch).includes('AMBIGUOUS'));
  const idMismatch = divergence({ id: 'DIV-ID', refAtual: '146', refNova: '146', slotId: '1-14-713' });
  assert.equal(getE1DivergenceSku(idMismatch), null);
});
