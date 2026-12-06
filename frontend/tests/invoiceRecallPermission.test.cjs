const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');

function render(permissions) {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/InvoiceDetailPage.tsx'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  let cursor = 0;
  const invoice = { id: 42, code: 'HD-RECALL', status: 'created', audit_label: 'internal_shipper', assigned_shipper_id: 3, is_paid_by_transfer: true, customer: null };
  function mocked(name) {
    if (name === 'react') return { ...React, useEffect() {}, useState: initial => [cursor++ === 0 ? invoice : initial, () => {}] };
    if (name === '../auth/AuthContext') return { useAuth: () => ({ hasPermission: code => permissions.includes(code) }) };
    if (name === '../api/client') return { api: {} };
    if (name === '../utils/format') return { dateTime: () => '', utcDateTime: () => '' };
    if (name.startsWith('../components/')) {
      const component = name.split('/').pop();
      return { [component]: () => null };
    }
    return require(name);
  }
  const exports = {};
  vm.runInNewContext('(function(require,exports){' + js + '\n})')(mocked, exports);
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(exports.InvoiceDetailPage)));
}

test('recall-only and existing shipping managers see the detail recall button', () => {
  assert(render(['invoices.view', 'shipping.recall']).includes('Thu hồi</button>'));
  assert(render(['invoices.view', 'shipping.manage']).includes('Thu hồi</button>'));
  assert(!render(['invoices.view', 'invoices.audit']).includes('Thu hồi</button>'));
});
