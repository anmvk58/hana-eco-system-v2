const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');

function compile(name, mockRequire, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, `../src/components/${name}.tsx`), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext('(function(require,exports){' + js + '\n})', globals)(mockRequire, exports);
  return exports;
}

const { Modal } = compile('Modal', require);
function setup(canView) {
  return compile('InvoiceReceiptModal', name => {
    if (name === '../auth/AuthContext') return { useAuth: () => ({ hasPermission: code => canView && code === 'invoices.view' }) };
    if (name === './Modal') return { Modal };
    if (name === './InvoiceReceipt') return { InvoiceReceipt: () => React.createElement('div', null, 'Bill preview') };
    return require(name);
  }).InvoiceReceiptModal;
}
const invoice = { id: 42, code: 'HD2612060001' };

test('invoice code in receipt modal opens matching detail in a new tab', () => {
  const Component = setup(true);
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Component, { invoice, onClose() {} })));
  assert(html.includes('href="/invoices/42"'));
  assert(html.includes('target="_blank"'));
  assert(html.includes('rel="noopener noreferrer"'));
  assert(html.includes('aria-label="Hóa đơn HD2612060001"'));
  assert(html.includes('Bill preview'));
});

test('receipt remains accessible without invoice detail permission', () => {
  const Component = setup(false);
  const html = renderToStaticMarkup(React.createElement(Component, { invoice, onClose() {} }));
  assert(!html.includes('href='));
  assert(html.includes(invoice.code));
  assert(html.includes('Bill preview'));
});

test('receipt modal retains the existing close handler', () => {
  let closed = false;
  const Component = setup(true);
  const modal = Component({ invoice, onClose() { closed = true; } });
  modal.props.onClose();
  assert.equal(closed, true);
});

function previewButton(props) {
  const states = [];
  let cursor = 0;
  const Component = compile('InvoicePreviewButton', name => {
    if (name === 'react') return { useState: initial => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = value; }];
    } };
    if (name === 'react-dom') return { createPortal: element => element };
    if (name === './InvoiceReceiptModal') return { InvoiceReceiptModal: () => null };
    return require(name);
  }, { document: { body: {} } }).InvoicePreviewButton;
  return () => { cursor = 0; return Component(props); };
}

test('session invoice code opens a bill popup without navigating', () => {
  const render = previewButton({ invoice });
  let tree = render();
  const button = tree.props.children[0];
  assert.equal(button.type, 'button');
  assert.equal(button.props.href, undefined);
  assert.equal(button.props.target, undefined);
  button.props.onClick();
  tree = render();
  assert.equal(tree.props.children[2].props.invoice.id, invoice.id);
  tree.props.children[2].props.onClose();
  assert.equal(render().props.children[2], null);
});

test('COD session invoice loads its bill without navigating', async () => {
  let calls = 0;
  const render = previewButton({ code: invoice.code, loadInvoice: async () => { calls++; return invoice; } });
  render().props.children[0].props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(render().props.children[2].props.invoice.id, invoice.id);
});

test('failed bill load reports an error and permits retry', async () => {
  const render = previewButton({ code: invoice.code, loadInvoice: async () => { throw Error('Không tải được'); } });
  render().props.children[0].props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(render().props.children[1].props.role, 'alert');
  assert.equal(render().props.children[0].props.disabled, false);
});
