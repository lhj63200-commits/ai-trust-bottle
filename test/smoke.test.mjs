import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWidgetBundle } from '../sidecars/trust_bottle/widget_runtime.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('plugin.json and sidecar.json are valid JSON with matching metadata', () => {
  const plugin = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'));
  const sidecar = JSON.parse(readFileSync(join(root, 'sidecars/trust_bottle/sidecar.json'), 'utf8'));
  assert.equal(plugin.name, 'ai-trust-bottle');
  assert.equal(sidecar.command, 'node');
  assert.deepEqual(sidecar.args, ['server.mjs']);
});

test('buildWidgetBundle produces syntactically valid JS with easter eggs', () => {
  const bundle = buildWidgetBundle(123456, { trust: 85, streak: 0 });
  assert.match(bundle.hash, /^[0-9a-f]{16}$/);
  assert.doesNotThrow(() => new Function(bundle.code));
  assert.match(bundle.code, /AI许愿王/);
  assert.match(bundle.code, /JEPA开源/);
  assert.match(bundle.code, /一次跑通/);
  assert.match(bundle.code, /改坏代码/);
});
