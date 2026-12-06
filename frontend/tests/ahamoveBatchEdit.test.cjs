const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = fs.readFileSync(path.join(__dirname, '../src/components/ExternalHandoverBatchEditModal.tsx'), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

function find(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => find(child, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...find(node.props?.children, predicate)];
}

async function setup({ reconciled = false, saveError = false, detailChanges = {} } = {}) {
  const invoice = id => ({ id, code: `HD-${id}`, customer: null, total_amount: '100000', is_paid_by_transfer: false });
  const batch = { id: 1, code: 'BG-1', status: 'active', is_reconciled: reconciled, advance_method: 'mixed', shipping_fee: '10000', transfer_amount: '70000', cash_amount: '0', items: [{ is_active: true, invoice: invoice(1) }], ...detailChanges };
  const states = [];
  let cursor = 0;
  let loaded = false;
  let effect;
  const calls = [];
  const saved = [];
  const exports = {};
  const batchApi = {
      externalBatch: async () => batch,
      unauditedInvoiceByCode: async code => { assert.equal(code, 'HD-2'); return invoice(2); },
      updateExternalBatch: async (id, payload) => { calls.push({ id, payload }); if (saveError) throw Error('Không lưu được'); return { ...batch, ...payload.external_handoff }; },
  };
  function requireMock(name) {
    if (name === 'react') return { ...React, useState: initial => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    }, useEffect: fn => { if (!loaded) { effect = fn; loaded = true; } } };
    if (name === '../utils/format') return { money: String, numberText: String, normalizeInvoiceCodeSearch: value => value.trim(), formatNumberInput: String, normalizeNumberInput: value => value.replace(/,/g, '') };
    if (name === './InvoicePreviewButton') return { InvoicePreviewButton: props => React.createElement('span', null, props.invoice.code) };
    if (name === './Modal') return { Modal: () => null };
    return require(name);
  }
  vm.runInNewContext('(function(require,exports){' + code + '\n})')(requireMock, exports);
  const render = () => { cursor = 0; return exports.ExternalHandoverBatchEditModal({ batchId: 1, batchApi, onClose: () => {}, onSaved: value => saved.push(value) }); };
  render();
  effect();
  await new Promise(resolve => setImmediate(resolve));
  return { render, calls, saved };
}

async function addInvoice(h) {
  find(h.render(), node => node.type === 'input' && node.props.placeholder === 'Nhập hoặc quét mã rồi nhấn Enter')[0].props.onChange({ target: { value: 'HD-2' } });
  find(h.render(), node => node.type === 'button' && node.props.children === 'Thêm')[0].props.onClick();
  await new Promise(resolve => setImmediate(resolve));
}

test('edit draft adds and removes orders then saves actual mixed amounts', async () => {
  const h = await setup();
  let tree = h.render();
  await addInvoice(h);
  tree = h.render();
  find(tree, node => node.props?.['aria-label'] === 'Bỏ HD-1')[0].props.onClick();
  tree = h.render();
  const moneyInputs = find(tree, node => node.type === 'input' && node.props.inputMode === 'numeric');
  moneyInputs[1].props.onChange({ target: { value: '60,000' } });
  moneyInputs[2].props.onChange({ target: { value: '30,000' } });
  tree = h.render();
  await find(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.length, 1);
  assert.deepEqual(Array.from(h.calls[0].payload.invoice_ids), [2]);
  assert.equal(h.calls[0].payload.external_handoff.advance_method, 'mixed');
  assert.equal(h.calls[0].payload.external_handoff.transfer_amount, '60000');
  assert.equal(h.calls[0].payload.external_handoff.cash_amount, '30000');
  assert.equal(h.calls[0].payload.external_handoff.shipping_fee, '10000');
  assert.equal(h.saved.length, 1);
});

test('empty draft cannot be saved', async () => {
  const h = await setup();
  find(h.render(), node => node.props?.['aria-label'] === 'Bỏ HD-1')[0].props.onClick();
  await find(h.render(), node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.length, 0);
  assert(find(h.render(), node => node.type === 'button' && node.props.className === 'primary-button')[0].props.disabled);
});

test('save failure retains draft and reports error', async () => {
  const h = await setup({ saveError: true });
  await addInvoice(h);
  await find(h.render(), node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.saved.length, 0);
  assert.equal(find(h.render(), node => node.props?.['aria-label'] === 'Bỏ HD-2').length, 1);
  assert(find(h.render(), node => node.props?.role === 'alert').length > 0);
});

test('reconciled batch never exposes editable fields', async () => {
  const h = await setup({ reconciled: true });
  assert.equal(find(h.render(), node => node.type === 'fieldset').length, 0);
  assert(find(h.render(), node => node.props?.role === 'alert').length > 0);
});

test('combined method is fixed and transfer defaults to the current advance', async () => {
  const h = await setup();
  const method = find(h.render(), node => node.type === 'select')[0];
  assert.equal(method.props.value, 'mixed');
  assert.equal(method.props.disabled, true);
  const amounts = () => find(h.render(), node => node.type === 'input' && node.props.inputMode === 'numeric');
  assert.equal(amounts().length, 3);
  assert.equal(amounts()[1].props.value, '90000');
  await addInvoice(h);
  assert.equal(amounts()[1].props.value, '190000');
  amounts()[1].props.onChange({ target: { value: '50,000' } });
  find(h.render(), node => node.props?.['aria-label'] === 'Bỏ HD-1')[0].props.onClick();
  assert.equal(amounts()[1].props.value, '50000');
});

test('reopening saved payment values retains the manual transfer amount', async () => {
  const h = await setup({ detailChanges: { transfer_note: '70,000', cash_note: '0' } });
  const amounts = find(h.render(), node => node.type === 'input' && node.props.inputMode === 'numeric');
  assert.equal(amounts[1].props.value, '70000');
  assert.equal(amounts[2].props.value, '0');
});
