import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../../admin-worker.js';

export const ID = 'recSyntheticOld';
export const OTHER_ID = 'recSyntheticNew';
export const car = (id = ID, extra = {}) => ({
  id, createdTime: '2026-09-01T00:00:00.000Z',
  fields: { Registration: 'TEST 001', Make_Model: 'Synthetic Test Vehicle', VIN: 'SYNTHETICVIN000001', Price: 99999, Status: 'Available', ...extra }
});
export const purchase = (extra = {}) => ({
  description: 'Synthetic Test Vehicle', registration: 'TEST 001', vin: 'SYNTHETICVIN000001',
  purchaseDate: '2026-10-15', supplierName: 'Synthetic seller', supplierAddress: 'Synthetic seller address',
  purchaseInvoice: 'TEST-P-001', purchaseEvidence: 'fixture://purchase', supplierType: 'private',
  purchaseClass: 'margin', purchasePrice: '6000.00', purchaseVat: '', supplierStockNo: '',
  purchaseInvoiceChecked: true, eligibilityConfirmed: true, unregistered: false, ...extra
});
export const sale = (extra = {}) => ({ ...purchase(),
  buyerName: 'Synthetic buyer', buyerAddress: 'Synthetic buyer address', saleDate: '2026-12-05',
  salePrice: '7200.00', salesInvoice: 'TEST-S-001', saleEvidence: 'fixture://sale', saleConfirmed: true, ...extra
});
export const response = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'Content-Type':'application/json'}});

class Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new Statement(this.db, this.sql, params); }
  async first(column) { const row = this.db.prepare(this.sql).get(...this.params); return row ? (column ? row[column] : {...row}) : null; }
  async all() { return {results: this.db.prepare(this.sql).all(...this.params).map(r => ({...r}))}; }
  async run() { return this.runSync(); }
  runSync() { const r = this.db.prepare(this.sql).run(...this.params); return {success: true, meta: {changes:Number(r.changes), last_row_id:Number(r.lastInsertRowid)}}; }
}
class D1 {
  constructor({historicalMigration=true} = {}) {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(readFileSync(new URL('./schema.fixture.sql', import.meta.url), 'utf8'));
    if (historicalMigration) this.sqlite.exec(readFileSync(new URL('../../migrations/0001_vat_historical_sales.sql', import.meta.url), 'utf8'));
  }
  prepare(sql) { return new Statement(this.sqlite, sql); }
  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try { const result = statements.map(s => s.runSync()); this.sqlite.exec('COMMIT'); return result; }
    catch (e) { this.sqlite.exec('ROLLBACK'); throw e; }
  }
  rows() { return this.sqlite.prepare('SELECT * FROM vat_stock').all(); }
  audit(event) { return this.sqlite.prepare(event ? 'SELECT * FROM vat_audit WHERE event = ?' : 'SELECT * FROM vat_audit').all(...(event ? [event] : [])); }
  seed(id, data, extra = {}) {
    this.sqlite.prepare('INSERT INTO vat_stock(car_id,data,request_key,revision,completed_at,snapshot,synced,advert_pending) VALUES(?,?,?,?,?,?,?,?)').run(
      id, JSON.stringify(data), extra.request_key ?? null, extra.revision ?? 1,
      extra.completed_at ?? null, extra.snapshot ? JSON.stringify(extra.snapshot) : null, extra.synced ?? 0, extra.advert_pending ?? 0);
  }
  close() { this.sqlite.close(); }
}
class KV {
  constructor(values = {}) { this.map = new Map(Object.entries(values)); }
  async get(key, opts) { const value = this.map.get(key); if (value === undefined) return null; return opts?.type === 'json' ? JSON.parse(value) : value; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
}

export function harness(t, records = [car()], options = {}) {
  const db = new D1(options), kv = new KV({'sess:test-session': JSON.stringify({user:'test-reviewer'})});
  const cars = new Map(records.map(r => [r.id, structuredClone(r)]));
  const requests = [];
  const state = {failPatch: false, failListOffset: null, pageSize: 2, openaiContent:'Synthetic research', openaiStatus:200};
  const env = {VAT_DB: db, ADMIN_SESSIONS_KV:kv, TRAFFIC_KV:kv, AIRTABLE_PAT:'synthetic-token', AIRTABLE_BASE_ID:'appSynthetic', AIRTABLE_TABLE_NAME:'Cars', OPENAI_API_KEY:'synthetic-key', OPENAI_MODEL:'test-model'};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input)), method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({url:url.toString(), method, body});
    if (url.origin === 'https://api.openai.com' && url.pathname === '/v1/chat/completions') return response({choices:[{message:{content:state.openaiContent}}]}, state.openaiStatus);
    if (url.origin !== 'https://api.airtable.com' || !url.pathname.startsWith('/v0/appSynthetic/Cars')) throw new Error(`Unexpected network request: ${method} ${url}`);
    const id = decodeURIComponent(url.pathname.slice('/v0/appSynthetic/Cars'.length).replace(/^\//, ''));
    if (!id && method === 'GET') {
      const offset = url.searchParams.get('offset') || '0';
      if (state.failListOffset === offset) return response({error:'synthetic list outage'}, 503);
      const start = Number(offset), all = [...cars.values()];
      return response({records:all.slice(start, start+state.pageSize), ...(start+state.pageSize<all.length ? {offset:String(start+state.pageSize)} : {})});
    }
    if (!id && method === 'POST') {
      const nextId = 'recUnexpectedCreated'; const created = {...car(nextId), fields:body.fields}; cars.set(nextId, created); return response(created);
    }
    if (!cars.has(id)) return response({error:'NOT_FOUND'},404);
    if (method === 'GET') return response(cars.get(id));
    if (method === 'PATCH') {
      if (state.failPatch) return response({error:'synthetic patch outage'},503);
      Object.assign(cars.get(id).fields, body.fields); return response(cars.get(id));
    }
    throw new Error(`Unexpected method: ${method}`);
  };
  t.after(() => { globalThis.fetch = originalFetch; db.close(); });
  const call = async (path, body, opts = {}) => {
    const req = new Request('https://admin.example.test'+path, {
      method: opts.method || (body === undefined ? 'GET' : 'POST'),
      headers: {Cookie: opts.auth === false ? '' : '__Host-p55admin=test-session', Origin:opts.origin || 'https://admin.example.test', ...(body === undefined ? {} : {'Content-Type':'application/json'})},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})
    });
    const result = await worker.fetch(req, env);
    return {status:result.status, body:await result.json(), headers:result.headers};
  };
  const enroll = (data = purchase(), vehicle) => call(`/api/vat/car/${ID}/enrol`, {data, ...(vehicle ? {vehicle} : {})});
  const mutations = () => requests.filter(r => r.method !== 'GET' && r.url.startsWith('https://api.airtable.com'));
  return {db,kv,cars,requests,state,env,call,enroll,mutations};
}
