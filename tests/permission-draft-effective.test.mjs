import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewPermissionMatrix, canUseDraftPermission } from '../src/lib/permissionAdminModel.ts';

test('Apoio pode consultar estrutura quando recebe exceção; não ganha administração', () => {
  const base = createPreviewPermissionMatrix().rolePermissions.apoio;
  assert.equal(canUseDraftPermission('apoio', 'warehouse.layout.view', base, { 'warehouse.layout.view': 'allow' }), true);
  assert.equal(canUseDraftPermission('apoio', 'warehouse.layout.manage', base, { 'warehouse.layout.manage': 'allow' }), false);
});

test('correção física respeita as dependências de consulta do backend', () => {
  const base = {
    ...createPreviewPermissionMatrix().rolePermissions.apoio,
    'stock.search': true,
    'divergences.view': false,
    'stock.physical_correction': true,
  };
  const overrides = { 'stock.physical_correction': 'allow' };
  assert.equal(canUseDraftPermission('apoio', 'stock.physical_correction', base, overrides), false);
});

test('correção física é permitida quando a própria ação e suas duas dependências estão liberadas', () => {
  const base = {
    ...createPreviewPermissionMatrix().rolePermissions.apoio,
    'stock.search': true,
    'divergences.view': true,
    'stock.physical_correction': false,
  };
  const overrides = { 'stock.physical_correction': 'allow' };
  assert.equal(canUseDraftPermission('apoio', 'stock.physical_correction', base, overrides), true);
});

test('negar uma dependência no rascunho bloqueia permissões dependentes', () => {
  const base = {
    ...createPreviewPermissionMatrix().rolePermissions.apoio,
    'stock.search': true,
    'divergences.view': true,
  };
  const overrides = { 'stock.search': 'deny', 'warehouse.layout.view': 'allow' };
  assert.equal(canUseDraftPermission('apoio', 'warehouse.layout.view', base, overrides), false);
});

test('visualizar o mapa não concede correção física nem edição de metadados', () => {
  const base = { ...createPreviewPermissionMatrix().rolePermissions.apoio, 'stock.search': true };
  const overrides = { 'map.view': 'allow' };
  assert.equal(canUseDraftPermission('apoio', 'map.view', base, overrides), true);
  assert.equal(canUseDraftPermission('apoio', 'stock.physical_correction', base, overrides), false);
  assert.equal(canUseDraftPermission('apoio', 'map.metadata.edit', base, overrides), false);
});
