import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const replacement = new URL('../../admin-dashboard.js', import.meta.url);
const source = readFileSync(replacement, 'utf8');
const aiBaseline=JSON.parse(readFileSync(new URL('./fixtures/ai-baseline-sha256.json',import.meta.url),'utf8'));
const sha256=value=>createHash('sha256').update(value).digest('hex');

// Execute actual functions from the complete replacement, without running the
// dashboard's startup/login code. Parsing incremental lines finds the closing
// brace correctly even when functions contain template literals or comments.
function functionSource(name, code = source) {
  const start = code.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.notEqual(start, -1, `Missing function ${name}`);
  let candidate = '';
  for (const line of code.slice(start).split('\n')) {
    candidate += line + '\n';
    try { new vm.Script(candidate); return candidate; } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  assert.fail(`Cannot parse function ${name}`);
}

function context(names, globals = {}) {
  const ctx = vm.createContext({
    console,
    alert: message => assert.fail(`Unexpected alert: ${message}`),
    fetch: () => assert.fail('Tests must never contact a live service'),
    ...globals,
  });
  vm.runInContext(names.map(name => functionSource(name)).join('\n'), ctx);
  return ctx;
}
const plain = value => JSON.parse(JSON.stringify(value));

class Element {
  constructor() {
    this.dataset = {}; this.children = [];
    this.events = {};
    this.attributes = {};
    this.textContent = '';
    this.innerHTML = '';
    this.value = '';
    this.disabled = false;
    this.readOnly = false;
    this.classList = { toggle() {} };
  }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; this.textContent = ''; }
  addEventListener(type, handler) { this.events[type] = handler; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  focus() { this.focused = true; }
}
function documentStub() {
  const elements = new Map();
  return {
    elements,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement() { return new Element(); },
  };
}

test('complete replacement dashboard parses as a script', () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: replacement.pathname }));
});

test('Mark sold always opens the sale check with unsaved row fields', async () => {
  const calls = [];
  const row = {};
  const ctx = context(['markSold'], {
    table: { querySelector: selector => { assert.equal(selector, 'tr[data-id="recOld"]'); return row; } },
    collectFieldsFromRow: actual => { assert.equal(actual, row); return { Price: 9999, Status: 'Sold' }; },
    openVat: (...args) => calls.push(args),
    vatRequest: () => assert.fail('Legacy classification cannot bypass the form'),
    quickStatusUpdate: () => assert.fail('Sold cannot use the ordinary update path'),
  });
  await ctx.markSold('recOld');
  assert.deepEqual(plain(calls), [['recOld', { Price: 9999, Status: 'Sold' }, 'Sale']]);
});

test('Save with Sold opens the sale form before any ordinary update', async () => {
  const calls = [];
  const row = { querySelector: selector => ({ querySelector: () => ({ value: selector === 'td.col-status' ? 'Sold' : '' }) }) };
  const ctx = context(['save', 'collectFieldsFromRow'], {
    txt: value => value === '' ? null : value.trim(),
    num: value => value === '' ? null : Number(value),
    openVat: (...args) => calls.push(args),
    setRowBusy: () => assert.fail('Must open the sale check before an update'),
    vatRequest: () => assert.fail('No creation-date/legacy exemption is allowed'),
  });
  await ctx.save('recOld', { closest: () => row });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'recOld');
  assert.equal(calls[0][1].Status, 'Sold');
  assert.equal(calls[0][2], 'Sale');
});

test('quick status helper routes even a normalised Sold request to the form', async () => {
  const calls = [];
  const ctx = context(['quickStatusUpdate', 'normaliseStatus'], {
    markSold: (...args) => { calls.push(args); return 'form-opened'; },
    setRowBusy: () => assert.fail('Sold must not begin an ordinary update'),
  });
  const button = {};
  assert.equal(await ctx.quickStatusUpdate('recOld', 'sold', button), 'form-opened');
  assert.deepEqual(calls, [['recOld', button]]);
});

test('Sold dropdown resets the visible selection and opens the sale check', async () => {
  let handler;
  const calls = [];
  const ctx = vm.createContext({
    table: { addEventListener: (type, fn) => { assert.equal(type, 'change'); handler = fn; } },
    lastCars: [{ id: 'recOld', Status: 'Available' }],
    markSold: id => calls.push(id),
  });
  vm.runInContext(functionSource('normaliseStatus'), ctx);
  const start = source.indexOf("table?.addEventListener('change',async e=>{");
  assert.notEqual(start, -1);
  const end = source.indexOf('\n});', start);
  vm.runInContext(source.slice(start, end + 4), ctx);
  const target = { value: 'Sold', matches: () => true, closest: () => ({ dataset: { id: 'recOld' } }) };
  await handler({ target });
  assert.equal(target.value, 'Available');
  assert.deepEqual(calls, ['recOld']);
});

function openContext(response, local = []) {
  const draws = [];
  const messages = [];
  const ctx = context(['openVat', 'normaliseStatus'], {
    lastCars: local,
    vatActive: null, vatNewFields: null, vatRecoveringSold: false, vatSection: '', vatAdvert: {},
    vatRequest: async path => { assert.equal(path, 'car/recOld'); return response; },
    vatDraw: data => draws.push(plain(data)),
    vatShow: title => messages.push(title),
    vatStatus: message => messages.push(message),
  });
  return { ctx, draws, messages };
}

test('legacy no-row recovery seeds actual identity only, never dates or advert price', async () => {
  const { ctx, draws } = openContext({
    legacy: true, record: null,
    vehicle: { Make_Model: 'Synthetic test car', Registration: 'TEST-001', VIN: 'TESTVIN0000000001', Status: 'Available', Price: 12000, createdTime: '2026-10-01' },
  });
  await ctx.openVat('recOld', {}, 'Sale');
  assert.deepEqual(draws, [{ description: 'Synthetic test car', registration: 'TEST-001', vin: 'TESTVIN0000000001' }]);
  for (const name of ['purchaseDate', 'purchasePrice', 'supplierType', 'purchaseClass', 'saleDate', 'salePrice', 'buyerName']) {
    assert.equal(ctx.vatActive.data[name], undefined, `${name} must await verified input`);
  }
  assert.equal(ctx.vatActive.car_id, 'recOld');
  assert.equal(ctx.vatActive.stock_no, null);
  assert.equal(ctx.vatSection, 'Sale');
  assert.equal(ctx.vatAdvert.Price, 12000, 'Advert price stays separate from sale consideration');
});

test('already-Sold recovery keeps Sold despite pending advert edits and leaves sale date blank', async () => {
  const { ctx, draws } = openContext({
    record: null, vehicle: { Make_Model: 'Synthetic test car', Registration: 'TEST-001', Status: 'Sold', Price: 12000 },
  }, [{ id: 'recOld', Status: 'Available' }]);
  await ctx.openVat('recOld', { Status: 'Available' }, 'Sale');
  assert.equal(ctx.vatRecoveringSold, true);
  assert.equal(ctx.vatAdvert.Status, 'Sold');
  assert.equal(draws[0].saleDate, undefined);
  assert.equal(draws[0].salePrice, undefined);
});

test('a Sold selection on an unsold legacy vehicle remains its actual status until completion', async () => {
  const { ctx } = openContext({ record: null, vehicle: { Status: 'Reserved', Make_Model: 'Older vehicle' } });
  await ctx.openVat('recOld', { Status: 'Sold' }, 'Sale');
  assert.equal(ctx.vatRecoveringSold, false);
  assert.equal(ctx.vatAdvert.Status, 'Reserved');
});

test('new acquisitions also start without assumed dates or supplier classification', async () => {
  const draws = [];
  const ctx = context(['beginVatPurchase'], {
    vatSection: '', vatActive: null, vatRecoveringSold: false, vatNewFields: null, vatAdvert: {}, vatCreateKey: null,
    crypto: { randomUUID: () => 'test-request' },
    vatDraw: (...args) => draws.push(plain(args)), vatShow() {}, vatStatus() {},
  });
  await ctx.beginVatPurchase({ Make_Model: 'Car', Registration: 'ABC', VIN: 'VIN', Price: 5000 });
  assert.deepEqual(draws, [[{ description: 'Car', registration: 'ABC', vin: 'VIN' }, true]]);
});

test('recovery form lets staff fill a missing VIN and locks actual identity and Sold status', () => {
  const document = documentStub();
  const fields = Object.fromEntries(['description', 'registration', 'vin', 'unregistered', 'advert_Status'].map(key => [key, new Element()]));
  const form = new Element();
  form.elements = { namedItem: key => fields[key] };
  form.querySelectorAll = () => Object.values(fields);
  form.querySelector = () => null;
  const ctx = context(['vatDraw'], {
    document, vatForm: form, vatDialog: new Element(),
    vatActive: { stock_no: null, data: { description: 'Synthetic test car', registration: 'TEST-001', vin: '' } },
    vatRecoveringSold: true, vatFields: [], vatAdvertFields: [], vatAdvert: {}, vatSection: 'Sale', vatDirty: true,
    vatPreview() {}, vatActivateSection() {}, vatDateLimits() {},
  });
  ctx.vatDraw(ctx.vatActive.data);
  assert.equal(fields.description.readOnly, true);
  assert.equal(fields.registration.readOnly, true);
  assert.equal(fields.vin.readOnly, false);
  assert.equal(fields.advert_Status.disabled, true);
  assert.equal(document.getElementById('vatReserve').hidden, true);
  assert.equal(document.getElementById('vatComplete').hidden, false);
});

test('sale validation failure after enrollment preserves typed facts and retry uses the enrolled revision', async () => {
  const document = documentStub();
  const fields = Object.fromEntries(['description', 'registration', 'vin', 'unregistered', 'saleDate', 'buyerName'].map(key => [key, new Element()]));
  fields.saleDate.value = '2026-12-05';
  fields.buyerName.value = 'Verified buyer entered by staff';
  const buttons = [new Element(), new Element()];
  const typed = { description: 'Synthetic test car', registration: 'TEST-001', vin: 'TESTVIN0000000001', purchasePrice: '10000.00', saleDate: '2026-12-05', buyerName: fields.buyerName.value };
  const requests = [];
  const errors = [];
  const ctx = context(['vatCommit'], {
    document, vatDialog: { querySelectorAll: () => buttons }, vatForm: { dataset: {}, elements: { namedItem: key => fields[key] } },
    vatActive: { car_id: 'recOld', stock_no: null, revision: null }, vatRecoveringSold: true, vatNewFields: null, vatDirty: true,
    vatCollect: () => typed, vatAdvertCollect: () => ({ Status: 'Available', Price: 12000 }), confirm: () => true,
    vatDraw: () => assert.fail('A failed completion must not replace the form'),
    vatErrors: error => errors.push(error),
    vatRequest: async (path, body) => {
      requests.push({ path, body: plain(body) });
      if (path.endsWith('/enrol')) return { record: { car_id: 'recOld', stock_no: 7, revision: 1, data: { description: 'Synthetic test car' } } };
      const error = new Error('Enter missing invoice'); error.fields = { salesInvoice: 'Required' }; throw error;
    },
  });
  await ctx.vatCommit(true);
  assert.deepEqual(requests.map(item => item.path), ['car/recOld/enrol', 'car/recOld/complete']);
  assert.equal(requests[1].body.data.saleDate, '2026-12-05');
  assert.equal(requests[1].body.data.buyerName, fields.buyerName.value);
  assert.equal(requests[1].body.vehicle.Status, 'Sold');
  assert.equal(fields.saleDate.value, '2026-12-05');
  assert.equal(ctx.vatDirty, true);
  assert.equal(ctx.vatActive.stock_no, 7);
  assert.equal(errors[0].fields.salesInvoice, 'Required');
  assert.ok(buttons.every(button => button.disabled === false));
  await ctx.vatCommit(true);
  assert.deepEqual(requests.map(item => item.path), ['car/recOld/enrol', 'car/recOld/complete', 'car/recOld/complete']);
  assert.equal(requests[2].body.revision, 1);
});

test('validation errors mark and focus the field without clearing other input', () => {
  const saleDate = new Element(); saleDate.value = '2026-12-05';
  const invoice = new Element(); invoice.value = ''; invoice.closest = () => ({ id: 'vat-section-Sale' });
  const hint = new Element();
  const messages = [];
  const ctx = context(['vatErrors'], {
    vatForm: {
      elements: { namedItem: name => name === 'salesInvoice' ? invoice : saleDate },
      querySelectorAll: selector => selector === '[data-error]' ? [hint] : [invoice],
      querySelector: selector => selector === '[aria-invalid=true]' ? invoice : hint,
    },
    vatActivateSection: section => assert.equal(section, 'Sale'),
    vatStatus: (...args) => messages.push(args), vatSectionErrors() {},
  });
  ctx.vatErrors({ message: 'Incomplete', fields: { salesInvoice: 'Required' } });
  assert.equal(saleDate.value, '2026-12-05');
  assert.equal(invoice.attributes['aria-invalid'], 'true');
  assert.equal(invoice.focused, true);
  assert.equal(hint.textContent, 'Required');
  assert.equal(messages[0][1], true);
});

test('Sold recovery remains visible outside purchase/sale date and VAT treatment filters', async () => {
  const document = documentStub();
  document.getElementById('vatDateFrom').value = '2099-01-01';
  document.getElementById('vatDateTo').value = '2099-12-31';
  document.getElementById('vatDateBasis').value = 'saleDate';
  document.getElementById('vatClassFilter').value = 'qualifying';
  const calls = [], historicalCalls = [];
  const ctx = context(['loadVatStock', 'renderVatStock', 'renderVatRecovery', 'vatFilteredRecords', 'escapeHtml'], {
    document, vatRecords: [], vatRecovery: [],
    vatRangeLabel: () => '2099 only',
    vatRequest: async () => ({ records: [{ car_id: 'recComplete', completed_at: '2026-12-05', stock_no: 1, data: { saleDate: '2026-12-05', purchaseDate: '2026-10-01', purchaseClass: 'margin' } }], recovery: [{ car_id: 'recOld', description: '<img src=x onerror=alert(1)>', registration: 'TEST-001', reason: 'Missing record' }] }),
    openVat: (...args) => calls.push(args),
    openHistoricalReview: (...args) => historicalCalls.push(args),
  });
  await ctx.loadVatStock();
  assert.match(document.getElementById('vatStockRows').innerHTML, /No stock-book entries/);
  const recovery = document.getElementById('vatRecoveryRows');
  assert.equal(recovery.children.length, 1);
  const card = recovery.children[0];
  assert.equal(card.children[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(card.innerHTML, '', 'Untrusted identity is rendered as text, not markup');
  assert.doesNotMatch(recovery.textContent, /unavailable/);
  const [accounts, historical] = card.children[3].children;
  await accounts.events.click();
  assert.deepEqual(plain(calls), [['recOld', {}, 'Sale']]);
  await historical.events.click();
  assert.deepEqual(plain(historicalCalls), [['recOld']]);
});

test('a failed recovery read clears stale audit data and does not claim an empty audit', async () => {
  const document = documentStub();
  const ctx = context(['loadVatStock'], {
    document, vatRecords: [{ car_id: 'old' }], vatRecovery: [{ car_id: 'old' }],
    vatRequest: async () => { throw new Error('Second Airtable page unavailable'); },
    renderVatStock: () => assert.fail('A partial audit cannot be rendered as complete'),
    renderVatRecovery: () => assert.fail('A partial audit cannot be rendered as complete'),
  });
  await ctx.loadVatStock();
  assert.deepEqual(plain(ctx.vatRecords), []);
  assert.deepEqual(plain(ctx.vatRecovery), []);
  assert.match(document.getElementById('vatRecoveryRows').textContent, /unavailable/);
});

test('VAT Stock Book omits reviewed pre-registration history returned by the private API', async () => {
  const document = documentStub();
  document.getElementById('vatDateBasis').value = 'purchaseDate';
  const ctx = context(['loadVatStock', 'renderVatStock', 'renderVatRecovery', 'vatFilteredRecords', 'escapeHtml'], {
    document, vatRecords: [], vatRecovery: [], vatRangeLabel: () => 'All VAT entries',
    vatRequest: async () => ({
      records: [], recovery: [],
      reviewedHistorical: [{ car_id: 'recHistorical', description: 'SYNTHETIC PRIOR SALE', registration: 'TEST-002', sale_date: '2026-10-31', evidence: 'SYNTHETIC RETAINED EVIDENCE' }],
    }),
  });
  await ctx.loadVatStock();
  const rendered = [...document.elements.values()].map(element => element.innerHTML + element.textContent).join('\n');
  assert.doesNotMatch(rendered, /SYNTHETIC PRIOR SALE|TEST-002|SYNTHETIC RETAINED EVIDENCE/);
  assert.equal(document.elements.has('vatReviewedHistoricalRows'), false);
  assert.equal(document.getElementById('vatRecoveryRows').children.length, 0);
  assert.deepEqual(plain(ctx.vatRecords), []);
  const html = readFileSync(new URL('../../admin-dashboard.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id=["']vatReviewedHistorical(?:Rows|Title)?["']/);
});

test('an active historical review opens its review controls instead of a VAT draft', async () => {
  const response = { historicalReview: { active: true, review_id: 17, sale_date: '2026-10-31' }, vehicle: { Status: 'Sold', Make_Model: 'Synthetic test car' }, record: null };
  const calls = [];
  const ctx = context(['openVat'], {
    lastCars: [],
    vatRequest: async () => response,
    openHistoricalReview: (...args) => calls.push(args),
    vatDraw: () => assert.fail('An excluded historical sale must not become a VAT draft'),
  });
  await ctx.openVat('recHistorical', {}, 'Sale');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'recHistorical');
  assert.equal(calls[0][1], response);
});

test('historical review starts with blank date and evidence and does not preconfirm the outcome', async () => {
  const document = documentStub();
  const fields = Object.fromEntries(['saleDate', 'evidence', 'confirmed', 'reason'].map(key => [key, new Element()]));
  const form = document.getElementById('vatHistoricalForm');
  fields.saleDate.value = '1999-01-01'; fields.evidence.value = 'An earlier unsaved review'; fields.confirmed.checked = true;
  form.reset = () => { for (const field of Object.values(fields)) { field.value = ''; field.checked = false; } };
  form.querySelectorAll = () => [];
  const dialog = document.getElementById('vatHistoryDialog');
  dialog.showModal = () => { dialog.open = true; };
  const ctx = context(['openHistoricalReview', 'normaliseStatus'], {
    document, lastCars: [], vatHistoricalCar: null, vatHistoricalReview: null, vatHistoricalDirty: true,
    historicalReviewStatus() {},
  });
  await ctx.openHistoricalReview('recHistorical', { record: null, vehicle: { Status: 'Sold', Make_Model: 'Synthetic test car' } });
  assert.equal(fields.saleDate.value, '');
  assert.equal(fields.evidence.value, '');
  assert.equal(fields.confirmed.checked, false);
  assert.equal(ctx.vatHistoricalCar, 'recHistorical');
  assert.equal(dialog.open, true);
  assert.equal(document.getElementById('vatHistoricalSave').hidden, false);
  assert.equal(document.getElementById('vatHistoricalRevoke').hidden, true);
});

test('a rejected historical review preserves the entered date, evidence and dirty state', async () => {
  const document = documentStub();
  const fields = {
    saleDate: { value: '2026-11-01' }, evidence: { value: 'SYNTHETIC invoice retained in test fixture' }, confirmed: { checked: true },
  };
  document.getElementById('vatHistoricalForm').elements = { namedItem: key => fields[key] };
  const buttons = [new Element(), new Element()];
  const dialog = document.getElementById('vatHistoryDialog');
  dialog.open = true; dialog.querySelectorAll = () => buttons;
  dialog.close = () => assert.fail('A rejected review must remain open for correction');
  const requests = [], errors = [];
  const ctx = context(['saveHistoricalReview'], {
    document, vatHistoricalCar: 'recHistorical', vatHistoricalDirty: true,
    vatRequest: async (path, body) => { requests.push({ path, body }); const error = new Error('Date is not before registration'); error.fields = { saleDate: 'Must be before 1 November' }; throw error; },
    historicalReviewErrors: error => errors.push(error),
    loadVatStock: () => assert.fail('A rejected review must not imply successful reload'),
  });
  await ctx.saveHistoricalReview();
  assert.deepEqual(plain(requests), [{ path: 'car/recHistorical/historical-review', body: { saleDate: '2026-11-01', evidence: fields.evidence.value, confirmed: true } }]);
  assert.equal(fields.saleDate.value, '2026-11-01');
  assert.equal(ctx.vatHistoricalDirty, true);
  assert.equal(dialog.open, true);
  assert.equal(errors[0].fields.saleDate, 'Must be before 1 November');
  assert.ok(buttons.every(button => button.disabled === false));
});

test('saving a historical exclusion closes the dialog and refreshes VAT without opening review details', async () => {
  const document = documentStub();
  const fields = {
    saleDate: { value: '2026-10-31' }, evidence: { value: 'SYNTHETIC retained sale document' }, confirmed: { checked: true },
  };
  document.getElementById('vatHistoricalForm').elements = { namedItem: key => fields[key] };
  const buttons = [new Element(), new Element()];
  const dialog = document.getElementById('vatHistoryDialog');
  dialog.open = true; dialog.querySelectorAll = () => buttons;
  let closeCount = 0;
  dialog.close = () => { dialog.open = false; closeCount++; };
  const calls = [];
  const ctx = context(['saveHistoricalReview'], {
    document, vatHistoricalCar: 'recHistorical', vatHistoricalDirty: true,
    vatRequest: async (path, body) => { calls.push({ path, body: plain(body) }); return { ok: true }; },
    loadVatStock: async () => {
      assert.equal(dialog.open, false, 'The form closes after the confirmed save');
      calls.push('refresh-vat'); document.getElementById('vatReportNote').textContent = '0 entries';
    },
    openHistoricalReview: () => assert.fail('Success must not reopen historical facts and revoke controls'),
    historicalReviewErrors: error => assert.fail(error.message),
  });
  await ctx.saveHistoricalReview();
  assert.deepEqual(calls, [{ path: 'car/recHistorical/historical-review', body: { saleDate: '2026-10-31', evidence: fields.evidence.value, confirmed: true } }, 'refresh-vat']);
  assert.equal(closeCount, 1);
  assert.equal(dialog.open, false);
  assert.equal(ctx.vatHistoricalDirty, false);
  assert.ok(buttons.every(button => button.disabled === false));
});

test('revocation sends the exact review ID and reason then reopens accounting review', async () => {
  const document = documentStub();
  document.getElementById('vatHistoricalForm').elements = { namedItem: () => ({ value: 'Synthetic evidence correction' }) };
  const buttons = [new Element()];
  const dialog = document.getElementById('vatHistoryDialog'); dialog.querySelectorAll = () => buttons; dialog.close = () => { dialog.open = false; };
  const calls = [];
  const ctx = context(['revokeHistoricalReview'], {
    document, vatHistoricalCar: 'recHistorical', vatHistoricalReview: { review_id: 17 }, vatHistoricalDirty: true,
    confirm: () => true,
    vatRequest: async (path, body) => calls.push({ path, body: plain(body) }),
    loadVatStock: async () => calls.push('reload'), openVat: async (...args) => calls.push(plain(args)),
  });
  await ctx.revokeHistoricalReview();
  assert.deepEqual(calls, [{ path: 'car/recHistorical/historical-revoke', body: { reviewId: 17, reason: 'Synthetic evidence correction' } }, 'reload', ['recHistorical', {}, 'Sale']]);
  assert.equal(ctx.vatHistoricalReview, null);
  assert.equal(ctx.vatHistoricalDirty, false);
  assert.equal(buttons[0].disabled, false);
});

test('Accounts still exposes safe review facts and revocation for an active exclusion', async () => {
  const document = documentStub();
  const form = document.getElementById('vatHistoricalForm');
  form.reset = () => {}; form.querySelectorAll = () => [];
  const dialog = document.getElementById('vatHistoryDialog');
  dialog.showModal = () => { dialog.open = true; };
  const ctx = context(['openHistoricalReview', 'normaliseStatus'], {
    document, lastCars: [], vatHistoricalCar: null, vatHistoricalReview: null, vatHistoricalDirty: true,
    historicalReviewStatus() {},
  });
  await ctx.openHistoricalReview('recHistorical', {
    record: null, vehicle: { Status: 'Sold', Make_Model: 'Synthetic test car' },
    historicalReview: { active: true, review_id: 'synthetic-review', sale_date: '2026-10-31', evidence: '<script>inert synthetic evidence</script>', actor: 'Synthetic reviewer', reviewed_at: '2026-12-07T10:00:00Z' },
  });
  assert.equal(document.getElementById('vatHistoricalEntry').hidden, true);
  assert.equal(document.getElementById('vatHistoricalOutcome').hidden, false);
  assert.equal(document.getElementById('vatHistoricalSave').hidden, true);
  assert.equal(document.getElementById('vatHistoricalRevoke').hidden, false);
  assert.equal(document.getElementById('vatHistoricalReason').focused, true);
  const facts = document.getElementById('vatHistoricalFacts');
  assert.equal(facts.children[3].textContent, '<script>inert synthetic evidence</script>');
  assert.equal(facts.innerHTML, '');
  assert.equal(dialog.open, true);
});

test('AI review, generation, approval and associated event wiring are byte-preserved from captured production dashboard', () => {
  for (const name of ['setAiReviewOpen', 'updateAiFullCount', 'openAiReview', 'closeAiReview', 'copyTextToClipboard', 'approveAiFromReview', 'generateAI']) {
    assert.equal(sha256(functionSource(name)), aiBaseline.dashboardFunctionSha256[name], `${name} must stay unchanged`);
  }
  const aiSection = code => code.slice(code.indexOf('/* ---------- AI review modal ---------- */'), code.indexOf('const num ='));
  assert.equal(sha256(aiSection(source)), aiBaseline.dashboardReviewSectionSha256);
});

test('Reserved opens Deposit with pending edits and defers the status change', async () => {
  const calls = [];
  const row = { querySelector: selector => ({ querySelector: () => ({ value: selector === 'td.col-status' ? 'Reserved' : selector === 'td.col-price' ? '9999' : '' }) }) };
  const ctx = context(['save', 'collectFieldsFromRow'], {
    lastCars: [{ id: 'recOld', Status: 'Available' }],
    txt: value => value || null,
    num: value => value ? Number(value) : null,
    openVat: (...args) => calls.push(args),
    setRowBusy: () => assert.fail('Premature status update'),
  });
  await ctx.save('recOld', { closest: () => row });
  assert.equal(calls.length, 1);
  const [[id, fields, section]] = calls;
  assert.equal(id, 'recOld');
  assert.equal(section, 'Deposit');
  assert.equal(fields.Price, 9999);
  assert.equal(fields.Status, undefined);
});

