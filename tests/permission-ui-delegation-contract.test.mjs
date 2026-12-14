import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async (path) => readFile(new URL(path, import.meta.url), 'utf8');

const warehouse = await read('../src/components/WarehouseLayoutPanel.tsx');
const map = await read('../src/components/InteractiveMapa.tsx');
const app = await read('../src/App.tsx');

test('estrutura avalia consulta antes de retornar o painel somente leitura', () => {
  const viewGate = warehouse.indexOf('if (!canViewStructure)');
  const readOnlyGate = warehouse.indexOf('if (!admin)', viewGate);
  assert.ok(viewGate >= 0);
  assert.ok(readOnlyGate > viewGate);
  assert.doesNotMatch(warehouse, /Somente usuários Administrador podem configurar a estrutura física do estoque\./);
});

test('mapa usa a permissão efetiva para habilitar correção, não o papel fixo', () => {
  assert.match(map, /canCorrectPhysicalStock: boolean/);
  assert.match(map, /const isReadOnly = !canCorrectPhysicalStock/);
  assert.doesNotMatch(map, /import \{ isAdmin \} from "\.\.\/constants\/permissions"/);
});

test('App passa permissões granulares no desktop e no mobile e mantém revalidação no servidor', () => {
  assert.match(app, /canView: permissionEnforcementEnabled[\s\S]*?warehouse\.layout\.view/);
  assert.match(app, /canManage: permissionEnforcementEnabled[\s\S]*?warehouse\.layout\.manage/);
  assert.match(app, /canCorrectPhysicalStock=\{[\s\S]*?stock\.physical_correction/);
  assert.match(app, /requestAppMutationPermission\("stock\.physical_correction"/);
  const start = app.indexOf('warehouseConfigProps={{');
  const end = app.indexOf('        }}', start);
  const mobileProps = app.slice(start, end);
  assert.match(mobileProps, /canView:/);
  assert.match(mobileProps, /canManage:/);
});
