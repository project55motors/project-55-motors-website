import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness, ID, OTHER_ID, car, purchase, sale} from './harness.mjs';
const sha256=value=>createHash('sha256').update(value).digest('hex');
const aiBaseline=JSON.parse(readFileSync(new URL('./fixtures/ai-baseline-sha256.json',import.meta.url),'utf8'));

test('VAT and Sold routes require a real session; cross-origin enrollment is rejected', async t => {
  const h=harness(t);
  for (const path of ['/api/vat/stock', `/api/vat/car/${ID}`, `/api/update/${ID}`]) {
    const r=await h.call(path, path.includes('update') ? {Status:'Sold'} : undefined, {auth:false});
    assert.equal(r.status,401);
  }
  assert.equal((await h.call(`/api/vat/car/${ID}/enrol`, {data:purchase()}, {origin:'https://other.example.test'})).status,403);
  assert.equal(h.db.rows().length,0); assert.equal(h.mutations().length,0);
});

test('a pre-upgrade vehicle opens enrollment without fabricated accounting facts', async t => {
  const h=harness(t);
  const r=await h.call(`/api/vat/car/${ID}`);
  assert.equal(r.status,200); assert.equal(r.body.record,null); assert.equal(r.body.requiresPurchase,true);
  assert.equal(r.body.vehicle.Price,99999);
  assert.equal(r.body.data?.salePrice,undefined); assert.equal(r.body.data?.purchaseDate,undefined);
  assert.notEqual(r.body.legacy,true, 'vehicle age cannot authorize a Sold bypass');
  assert.equal(h.db.rows().length,0); assert.equal(h.mutations().length,0);
});

test('direct Sold is blocked for old and new vehicles without purchase entries', async t => {
  const h=harness(t,[car(),{...car(OTHER_ID,{VIN:'SYNTHETICVIN000002'}),createdTime:'2026-12-01T00:00:00.000Z'}]);
  for (const id of [ID,OTHER_ID]) for (const payload of [{Status:'Sold'}, {fields:{Status:' sold '}}]) {
    const r=await h.call(`/api/update/${id}`,payload);
    assert.equal(r.status,409); assert.equal(h.cars.get(id).fields.Status,'Available');
  }
  assert.equal(h.mutations().length,0);
});

test('ordinary old-vehicle advert editing remains available before enrollment', async t => {
  const h=harness(t);
  const r=await h.call(`/api/update/${ID}`,{Short_Description:'Synthetic edit'});
  assert.equal(r.status,200); assert.equal(h.cars.get(ID).fields.Short_Description,'Synthetic edit');
  assert.equal(h.db.rows().length,0);
});

test('missing purchase facts cannot create a ledger entry or mark Sold', async t => {
  const h=harness(t);
  const r=await h.enroll({description:'Synthetic Test Vehicle', registration:'TEST 001'});
  assert.equal(r.status,422);
  for (const key of ['purchaseDate','purchaseInvoice','purchasePrice','supplierName','purchaseClass']) assert.ok(r.body.errors[key], key);
  assert.equal(h.db.rows().length,0); assert.equal(h.mutations().length,0);
  assert.equal((await h.call(`/api/vat/car/${ID}/complete`,{data:sale(),revision:1})).status,409);
});

test('enrollment creates one audited private entry and never creates another Cars record', async t => {
  const h=harness(t);
  const r=await h.enroll(purchase(),{Price:'99999',Short_Description:'Synthetic advert',purchasePrice:'SHOULD-NOT-LEAK'});
  assert.equal(r.status,200); assert.equal(r.body.record.car_id,ID); assert.ok(r.body.record.stock_no>0);
  assert.equal(h.cars.size,1); assert.equal(h.db.rows().length,1); assert.equal(h.db.audit().length,1);
  assert.equal(r.body.record.data.purchaseDate,'2026-10-15'); assert.equal(r.body.record.data.purchasePrice,'6000.00');
  assert.equal(r.body.record.completed_at,null);
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Sold'})).status,409);
  for(const req of h.mutations()) { assert.equal(req.method,'PATCH'); assert.equal(req.body.fields.purchasePrice,undefined); }
});

test('concurrent and replayed enrollment cannot duplicate the stock number or audit', async t => {
  const h=harness(t);
  const [a,b]=await Promise.all([h.enroll(),h.enroll()]);
  assert.equal(a.status,200); assert.equal(b.status,200);
  assert.equal(a.body.record.stock_no,b.body.record.stock_no);
  const replay=await h.enroll(); assert.equal(replay.status,200);
  assert.equal(h.db.rows().length,1); assert.equal(h.db.audit().length,1);
});

test('an orphan pending purchase must be linked rather than enrolled twice', async t => {
  const h=harness(t);
  h.db.seed('pending:synthetic',purchase(),{request_key:'00000000-0000-4000-8000-000000000001'});
  const r=await h.enroll(); assert.equal(r.status,409); assert.match(r.body.error,/pending|link|restore/i);
  assert.equal(h.db.rows().length,1); assert.equal(h.db.audit().length,0); assert.equal(h.mutations().length,0);
});

test('completion requires purchase and sale evidence, actual prices, buyer and resolved treatment', async t => {
  const h=harness(t); const enrolled=await h.enroll(); const revision=enrolled.body.record.revision;
  for (const [key,value] of [['purchasePrice',''],['purchaseEvidence',''],['supplierAddress',''],['buyerName',''],['buyerAddress',''],['saleDate',''],['salePrice',''],['salesInvoice',''],['saleEvidence',''],['purchaseClass','unconfirmed'],['saleConfirmed',false]]) {
    const r=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale({[key]:value})});
    assert.equal(r.status,422,key); assert.ok(r.body.errors[key],key);
    assert.equal(h.db.rows()[0].completed_at,null); assert.equal(h.cars.get(ID).fields.Status,'Available');
  }
});

test('VAT registration begins on 1 November; impossible, future and reversed dates are rejected', async t => {
  const h=harness(t); const enrolled=await h.enroll(); const revision=enrolled.body.record.revision;
  for(const date of ['2026-10-31','2026-02-30','2099-01-01','2026-10-14']) {
    const r=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale({saleDate:date})});
    assert.equal(r.status,422,date); assert.ok(r.body.errors.saleDate,date);
  }
  const r=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale({saleDate:'2026-11-01'})});
  assert.equal(r.status,200); assert.equal(r.body.record.snapshot.data.saleDate,'2026-11-01');
});

test('completion calculates VAT from consideration, snapshots facts and locks further edits', async t => {
  const h=harness(t); const enrolled=await h.enroll();
  const r=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()});
  assert.equal(r.status,200); assert.equal(r.body.synced,true); assert.equal(h.cars.get(ID).fields.Status,'Sold');
  assert.equal(r.body.record.snapshot.data.salePrice,'7200.00'); assert.equal(r.body.record.snapshot.calculation.vat,20000);
  assert.equal(r.body.record.snapshot.calculation.margin,120000); assert.equal(r.body.record.snapshot.actor,'test-reviewer');
  const frozen=JSON.stringify(r.body.record.snapshot);
  const replay=await h.call(`/api/vat/car/${ID}/complete`,{revision:1,data:sale({salePrice:'999.00'})});
  assert.equal(replay.status,200); assert.equal(replay.body.alreadyCompleted,true); assert.equal(JSON.stringify(replay.body.record.snapshot),frozen);
  assert.equal(h.db.audit('sale_completed').length,1);
  assert.equal((await h.call(`/api/vat/car/${ID}`,{revision:r.body.record.revision,data:sale()})).status,409);
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Available'})).status,409);
});

test('stale revisions and simultaneous completion cannot overwrite a sale or duplicate audit', async t => {
  const h=harness(t); const enrolled=await h.enroll(); const revision=enrolled.body.record.revision;
  const stale=await h.call(`/api/vat/car/${ID}`,{revision:revision+9,data:purchase({supplierName:'Changed'})});
  assert.equal(stale.status,409); assert.equal(h.db.rows()[0].revision,revision);
  const results=await Promise.all([h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale()}),h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale()})]);
  assert.ok(results.some(r=>r.status===200)); assert.ok(results.every(r=>[200,409].includes(r.status)));
  assert.equal(h.db.audit('sale_completed').length,1);
});

test('public sync failure preserves completed evidence and can be retried without another sale', async t => {
  const h=harness(t); const enrolled=await h.enroll(); h.state.failPatch=true;
  const r=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()});
  assert.equal(r.status,200); assert.equal(r.body.synced,false); assert.ok(r.body.record.completed_at);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  const timestamp=r.body.record.completed_at, snapshot=JSON.stringify(r.body.record.snapshot);
  h.state.failPatch=false;
  const synced=await h.call(`/api/vat/car/${ID}/sync`,{});
  assert.equal(synced.status,200); assert.equal(synced.body.synced,true); assert.equal(h.cars.get(ID).fields.Status,'Sold');
  assert.equal(synced.body.record.completed_at,timestamp); assert.equal(JSON.stringify(synced.body.record.snapshot),snapshot);
  assert.equal(h.db.audit('sale_completed').length,1);
});

test('already-Sold recovery preserves its status and operational sold timestamp', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const soldAt='1796428800000'; await h.kv.put('soldAt:'+ID,soldAt);
  const enrolled=await h.enroll(purchase(),h.cars.get(ID).fields);
  assert.equal(enrolled.status,200); assert.equal(h.cars.get(ID).fields.Status,'Sold'); assert.equal(h.mutations().length,0);
  const saved=await h.call(`/api/vat/car/${ID}`,{revision:enrolled.body.record.revision,data:sale(),vehicle:h.cars.get(ID).fields});
  assert.equal(saved.status,200); assert.equal(h.cars.get(ID).fields.Status,'Sold');
  const completed=await h.call(`/api/vat/car/${ID}/complete`,{revision:saved.body.record.revision,data:sale(),vehicle:h.cars.get(ID).fields});
  assert.equal(completed.status,200); assert.equal(completed.body.record.snapshot.data.saleDate,'2026-12-05');
  assert.equal(await h.kv.get('soldAt:'+ID),soldAt);
  await h.call(`/api/vat/car/${ID}/sync`,{}); assert.equal(await h.kv.get('soldAt:'+ID),soldAt);
  assert.ok(h.mutations().every(r=>r.body.fields.Status===undefined || r.body.fields.Status==='Sold'));
});

test('recovery queue reads every Airtable page and does not treat creation time as sale evidence', async t => {
  const records=[car(),car('recSoldUnknown',{Status:'Sold'}),car('recSoldOld',{Status:'Sold'}),car('recSoldIncomplete',{Status:'Sold'}),car('recCompleted',{Status:'Sold'})];
  const h=harness(t,records); h.db.seed('recSoldIncomplete',purchase());
  h.db.seed('recCompleted',sale(),{completed_at:'2026-12-05T12:00:00.000Z',snapshot:{data:sale()}});
  const r=await h.call('/api/vat/stock');
  assert.equal(r.status,200); assert.deepEqual(r.body.recovery.map(x=>x.car_id).sort(),['recSoldIncomplete','recSoldOld','recSoldUnknown']);
  assert.ok(r.body.recovery.every(x=>x.reason && x.saleDate===undefined));
  assert.equal(h.requests.filter(x=>x.method==='GET'&&new URL(x.url).pathname==='/v0/appSynthetic/Cars').length,3);
  assert.equal(h.mutations().length,0);
});

test('an incomplete recovery scan fails visibly instead of silently omitting later pages', async t => {
  const h=harness(t,[car(),car('recPageOne'),car('recPageTwo',{Status:'Sold'})]); h.state.failListOffset='2';
  const r=await h.call('/api/vat/stock'); assert.equal(r.status,503); assert.equal(r.body.recovery,undefined); assert.equal(h.mutations().length,0);
});

test('missing private database fails closed for Sold and accounting enrollment', async t => {
  const h=harness(t); delete h.env.VAT_DB;
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Sold'})).status,503);
  assert.equal((await h.enroll()).status,503); assert.equal(h.mutations().length,0);
});

test('accounting fields never cross the public Cars boundary', async t => {
  const h=harness(t); const enrolled=await h.enroll(purchase(),{...h.cars.get(ID).fields, purchasePrice:'private', buyerName:'private'});
  assert.equal(enrolled.status,200);
  const r=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale(),vehicle:{Price:'99999',Status:'Available',purchasePrice:'private',buyerName:'private'}});
  assert.equal(r.status,200);
  const privateKeys=['purchasePrice','purchaseDate','buyerName','buyerAddress','supplierName','supplierAddress','salesInvoice','salePrice','saleDate'];
  for(const req of h.mutations()) for(const key of privateKeys) assert.equal(req.body.fields[key],undefined,key);
  assert.equal((await h.call(`/api/update/${ID}`,{buyerName:'private'})).status,422);
});

test('repository AI implementation is byte-for-byte preserved', () => {
  const getSection=path=>{const s=readFileSync(new URL(path,import.meta.url),'utf8'); return s.slice(s.indexOf('    /* ---------- AI HELPERS ---------- */'),s.indexOf('    /* ---------- PATCH VEHICLE ---------- */'));};
  assert.equal(sha256(getSection('../../admin-worker.js')),aiBaseline.workerSectionSha256);
  assert.ok(getSection('../../admin-worker.js').length>10000);
});

test('AI research, advert generation and approval still perform their intended mocked operations', async t => {
  const h=harness(t);
  const research=await h.call(`/api/ai/research/${ID}`,{});
  assert.equal(research.status,200); assert.equal(h.cars.get(ID).fields.AI_Model_Research,'Synthetic research');
  h.state.openaiContent=JSON.stringify({website_short_description:'Synthetic short',website_full_description:'Synthetic full',motors_description:'Synthetic marketplace'});
  const generated=await h.call(`/api/ai/generate/${ID}`,{dealer_insight:'Synthetic inspector note'});
  assert.equal(generated.status,200); assert.equal(h.cars.get(ID).fields.AI_Website_Short_Description,'Synthetic short');
  assert.equal(h.cars.get(ID).fields.AI_Model_Version,'test-model'); assert.equal(h.cars.get(ID).fields.AI_Approved,false);
  const aiRequests=h.requests.filter(r=>r.url.startsWith('https://api.openai.com'));
  assert.equal(aiRequests.length,2); assert.ok(aiRequests[1].body.messages.some(x=>x.content.includes('Synthetic inspector note')));
  const approved=await h.call(`/api/ai/approve/${ID}`,{short_description:'Reviewed synthetic short',full_description:'Reviewed synthetic full'});
  assert.equal(approved.status,200); assert.equal(h.cars.get(ID).fields.Short_Description,'Reviewed synthetic short');
  assert.equal(h.cars.get(ID).fields.Full_Description,'Reviewed synthetic full'); assert.equal(h.cars.get(ID).fields.AI_Approved,true);
  assert.equal(h.db.rows().length,0);
});

test('source identity must match; genuinely missing VIN may be supplied from documents', async t => {
  const h=harness(t);
  const mismatched=await h.enroll(purchase({vin:'DIFFERENTVIN000001'}));
  assert.equal(mismatched.status,409); assert.ok(mismatched.body.errors.vin); assert.equal(h.db.rows().length,0);
  h.cars.get(ID).fields.VIN='';
  const missing=await h.enroll(purchase({vin:''})); assert.equal(missing.status,422); assert.ok(missing.body.errors.vin);
  const verified=await h.enroll(); assert.equal(verified.status,200); assert.equal(verified.body.record.data.vin,'SYNTHETICVIN000001');
});

test('required seller address and invalid money are rejected before purchase enrollment', async t => {
  const h=harness(t);
  const address=await h.enroll(purchase({supplierAddress:''})); assert.equal(address.status,422); assert.ok(address.body.errors.supplierAddress);
  for(const amount of ['-1.00','1.001','1e3','NaN','6,000.00']) {
    const r=await h.enroll(purchase({purchasePrice:amount})); assert.equal(r.status,422,amount); assert.ok(r.body.errors.purchasePrice);
  }
  assert.equal(h.db.rows().length,0);
});

test('margin eligibility and separately charged VAT are checked before completion', async t => {
  const h=harness(t);
  for(const data of [purchase({eligibilityConfirmed:false}),purchase({purchaseVat:'1.00'}),purchase({supplierType:'vat_registered',supplierStockNo:''})]) {
    assert.equal((await h.enroll(data)).status,422);
  }
  assert.equal(h.db.rows().length,0);
});

test('qualifying vehicles use normal output VAT and a loss on margin stock yields zero VAT', async t => {
  const h=harness(t);
  const enrolled=await h.enroll(purchase({purchaseClass:'qualifying',purchaseVat:'1000.00',eligibilityConfirmed:false}));
  assert.equal(enrolled.status,200);
  const completed=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale({purchaseClass:'qualifying',purchaseVat:'1000.00',eligibilityConfirmed:false})});
  assert.equal(completed.status,200); assert.equal(completed.body.record.snapshot.calculation.vat,120000);
  h.cars.set('recSyntheticLoss',car('recSyntheticLoss',{VIN:'SYNTHETICVIN000002'}));
  const p=purchase({vin:'SYNTHETICVIN000002'});
  const lossPurchase=await h.call('/api/vat/car/recSyntheticLoss/enrol',{data:p});
  const loss=await h.call('/api/vat/car/recSyntheticLoss/complete',{revision:lossPurchase.body.record.revision,data:sale({...p,salePrice:'5000.00'})});
  assert.equal(loss.status,200); assert.equal(loss.body.record.snapshot.calculation.vat,0); assert.equal(loss.body.record.snapshot.calculation.margin,-100000);
});

test('only an explained one-penny VAT rounding adjustment is accepted', async t => {
  const h=harness(t); const enrolled=await h.enroll(); const revision=enrolled.body.record.revision;
  for(const data of [sale({vatRecorded:'200.02',vatAdjustmentReason:'Synthetic rounding'}),sale({vatRecorded:'200.01'})]) {
    const r=await h.call(`/api/vat/car/${ID}/complete`,{revision,data}); assert.equal(r.status,422);
  }
  const r=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale({vatRecorded:'200.01',vatAdjustmentReason:'Synthetic invoice rounding'})});
  assert.equal(r.status,200); assert.equal(r.body.record.snapshot.calculation.adjustment,1);
});

test('a failed audit insertion rolls purchase enrollment back atomically', async t => {
  const h=harness(t);
  h.db.sqlite.exec("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON vat_audit BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const failed=await h.enroll(); assert.equal(failed.status,503); assert.equal(h.db.rows().length,0); assert.equal(h.mutations().length,0);
  h.db.sqlite.exec('DROP TRIGGER synthetic_audit_failure');
  const retried=await h.enroll(); assert.equal(retried.status,200); assert.equal(h.db.rows().length,1); assert.equal(h.db.audit().length,1);
});

test('recovery with a missing visibility timestamp uses verified sale date rather than recovery time', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]); const enrolled=await h.enroll();
  const completed=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()});
  assert.equal(completed.status,200);
  const verifiedTimestamp=String(Date.parse('2026-12-05T00:00:00Z'));
  assert.equal(await h.kv.get('soldAt:'+ID),verifiedTimestamp);
  await h.kv.delete('soldAt:'+ID);
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Sold'})).status,200);
  assert.equal(await h.kv.get('soldAt:'+ID),verifiedTimestamp);
});

test('date validation uses the UK calendar at a UTC/British Summer Time boundary', async t => {
  const h=harness(t), RealDate=globalThis.Date;
  class FixedDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : ['2026-06-30T23:30:00.000Z'])); }
    static now() { return RealDate.parse('2026-06-30T23:30:00.000Z'); }
  }
  globalThis.Date=FixedDate;
  try {
    const r=await h.enroll(purchase({purchaseDate:'2026-07-01'}));
    assert.equal(r.status,200, '1 July is today in London, although UTC is still 30 June');
    assert.equal(r.body.record.data.purchaseDate,'2026-07-01');
  } finally { globalThis.Date=RealDate; }
});

test('an audit failure during sale completion rolls back the snapshot and revision', async t => {
  const h=harness(t); const enrolled=await h.enroll(); const revision=enrolled.body.record.revision;
  h.db.sqlite.exec("CREATE TRIGGER synthetic_completion_failure BEFORE INSERT ON vat_audit WHEN NEW.event = 'sale_completed' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const failed=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale()});
  assert.equal(failed.status,503); assert.equal(h.db.rows()[0].completed_at,null); assert.equal(h.db.rows()[0].snapshot,null);
  assert.equal(h.db.rows()[0].revision,revision); assert.equal(h.cars.get(ID).fields.Status,'Available');
  h.db.sqlite.exec('DROP TRIGGER synthetic_completion_failure');
  const retried=await h.call(`/api/vat/car/${ID}/complete`,{revision,data:sale()});
  assert.equal(retried.status,200); assert.equal(h.db.audit('sale_completed').length,1);
});

test('stock held at VAT registration retains its original purchase date and cost on a later sale', async t => {
  // Synthetic facts exercise the rule; these amounts do not describe a real vehicle.
  const h=harness(t);
  const originalPurchase=purchase({purchaseDate:'2026-10-15',purchasePrice:'6000.00'});
  const enrolled=await h.enroll(originalPurchase);
  assert.equal(enrolled.status,200);
  assert.equal(enrolled.body.record.data.purchaseDate,'2026-10-15');
  assert.equal(enrolled.body.record.data.purchasePrice,'6000.00');
  const completed=await h.call(`/api/vat/car/${ID}/complete`,{
    revision:enrolled.body.record.revision,
    data:sale({...originalPurchase,saleDate:'2026-12-05',salePrice:'7200.00'})
  });
  assert.equal(completed.status,200);
  const snapshot=completed.body.record.snapshot;
  assert.equal(snapshot.data.purchaseDate,'2026-10-15');
  assert.equal(snapshot.data.purchasePrice,'6000.00');
  assert.equal(snapshot.data.saleDate,'2026-12-05');
  assert.equal(snapshot.calculation.purchase,600000);
  assert.equal(snapshot.calculation.margin,120000);
  assert.equal(h.db.audit('sale_completed').length,1);
});

test('current Available vehicles are excluded from Sold recovery with or without an incomplete purchase', async t => {
  const h=harness(t,[
    car(ID,{Status:'Available'}),
    car('recSyntheticAvailableLedger',{Status:'Available',VIN:'SYNTHETICVIN000002'}),
    car('recSyntheticSoldNeedsReview',{Status:'Sold',VIN:'SYNTHETICVIN000003'})
  ]);
  h.db.seed('recSyntheticAvailableLedger',purchase({vin:'SYNTHETICVIN000002'}));
  const result=await h.call('/api/vat/stock');
  assert.equal(result.status,200);
  assert.deepEqual(result.body.recovery.map(item=>item.car_id),['recSyntheticSoldNeedsReview']);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  assert.equal(h.cars.get('recSyntheticAvailableLedger').fields.Status,'Available');
  assert.equal(h.mutations().length,0);
});

test('a verified 31 October disposal stays historical and cannot complete the post-registration VAT workflow', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const enrolled=await h.enroll();
  assert.equal(enrolled.status,200);
  const historical=sale({saleDate:'2026-10-31'});
  const saved=await h.call(`/api/vat/car/${ID}`,{
    revision:enrolled.body.record.revision,data:historical,vehicle:h.cars.get(ID).fields
  });
  assert.equal(saved.status,200);
  assert.equal(saved.body.record.data.saleDate,'2026-10-31');
  const completed=await h.call(`/api/vat/car/${ID}/complete`,{
    revision:saved.body.record.revision,data:historical,vehicle:h.cars.get(ID).fields
  });
  assert.equal(completed.status,422);
  assert.ok(completed.body.errors.saleDate);
  const unchanged=await h.call(`/api/vat/car/${ID}`);
  assert.equal(unchanged.body.record.data.saleDate,'2026-10-31');
  assert.equal(unchanged.body.record.completed_at,null);
  assert.equal(unchanged.body.record.snapshot,null);
  assert.equal(h.db.audit('sale_completed').length,0);
  assert.equal(h.cars.get(ID).fields.Status,'Sold');
  assert.equal(h.mutations().length,0);
});

const historicalInput=(extra={})=>({saleDate:'2026-10-31',evidence:'fixture://verified-historical-disposal',confirmed:true,...extra});
const historicalReview=(h,extra={})=>h.call(`/api/vat/car/${ID}/historical-review`,historicalInput(extra));

test('historical review requires session, same origin, evidence, explicit confirmation and a pre-registration date', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  assert.equal((await h.call(`/api/vat/car/${ID}/historical-review`,historicalInput(),{auth:false})).status,401);
  assert.equal((await h.call(`/api/vat/car/${ID}/historical-review`,historicalInput(),{origin:'https://other.example.test'})).status,403);
  for(const data of [
    {saleDate:''},{saleDate:'2026-02-30'},{saleDate:'2026-11-01'},
    {saleDate:'2099-10-31'},{evidence:''},{confirmed:false},{confirmed:'true'}
  ]) {
    const result=await historicalReview(h,data);
    assert.equal(result.status,422,JSON.stringify(data));
  }
  assert.equal(h.db.audit().length,0);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.mutations().length,0);
});

test('historical review requires a currently Sold vehicle and rejects a completed VAT entry', async t => {
  const h=harness(t);
  assert.equal((await historicalReview(h)).status,409);
  h.cars.get(ID).fields.Status='Sold';
  h.db.seed(ID,sale(),{completed_at:'2026-12-05T12:00:00.000Z',snapshot:{data:sale()}});
  assert.equal((await historicalReview(h)).status,409);
  assert.equal(h.db.audit().length,0);
  assert.equal(h.mutations().length,0);
});

test('reviewed 31 October sale is separately audited without issuing stock or changing public Cars', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const reviewed=await historicalReview(h,{buyerName:'unexpected-private-data',purchasePrice:'unexpected-private-data'});
  assert.equal(reviewed.status,200);
  assert.ok(reviewed.body.historicalReview.review_id);
  assert.equal(reviewed.body.historicalReview.sale_date,'2026-10-31');
  assert.equal(reviewed.body.historicalReview.actor,'test-reviewer');
  assert.equal(reviewed.body.historicalReview.active,true);
  assert.equal(reviewed.body.historicalReview.matchesCurrentIdentity,true);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.db.audit().length,1);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.ok(opened.body.historicalReview);
  const listed=await h.call('/api/vat/stock');
  assert.equal(listed.status,200);
  assert.equal(listed.body.records.length,0);
  assert.equal(listed.body.recovery.length,0);
  assert.deepEqual(listed.body.reviewedHistorical.map(r=>r.car_id),[ID]);
  assert.ok(!JSON.stringify(reviewed.body).includes('unexpected-private-data'));
  assert.ok(!JSON.stringify(h.db.audit()).includes('unexpected-private-data'));
  const publicCars=await h.call('/api/all');
  assert.ok(!JSON.stringify(publicCars.body).includes('fixture://verified-historical-disposal'));
  assert.ok(!JSON.stringify(publicCars.body).includes('saleDate'));
  assert.equal(h.mutations().length,0);
});

test('duplicate and racing historical reviews reuse one review and one audit; conflicting facts are rejected', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const results=await Promise.all([historicalReview(h),historicalReview(h)]);
  assert.ok(results.every(r=>r.status===200));
  assert.equal(h.db.audit().length,1);
  const replay=await historicalReview(h);
  assert.equal(replay.status,200);
  assert.equal(h.db.audit().length,1);
  for(const conflictingFacts of [{saleDate:'2026-10-30'},{evidence:'fixture://different-historical-evidence'}]) {
    const conflict=await historicalReview(h,conflictingFacts);
    assert.equal(conflict.status,409);
  }
  assert.equal(h.db.audit().length,1);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.mutations().length,0);
});

test('historical review and its audit are atomic when an audit insert fails', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  h.db.sqlite.exec("CREATE TRIGGER synthetic_historical_audit_failure BEFORE INSERT ON vat_audit BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const failed=await historicalReview(h);
  assert.equal(failed.status,503);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.equal(opened.body.historicalReview,null);
  assert.equal(h.db.audit().length,0);
  h.db.sqlite.exec('DROP TRIGGER synthetic_historical_audit_failure');
  const retried=await historicalReview(h);
  assert.equal(retried.status,200);
  assert.equal(h.db.audit().length,1);
  assert.equal(h.mutations().length,0);
});

test('active historical review never authorizes Sold or VAT enrollment and completion', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  assert.equal((await historicalReview(h)).status,200);
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Sold'})).status,409);
  assert.equal((await h.enroll()).status,409);
  assert.equal((await h.call(`/api/vat/car/${ID}/complete`,{revision:1,data:sale()})).status,409);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.db.audit().length,1);
  assert.equal(h.mutations().length,0);
});

test('changed current vehicle identity prevents a historical review suppressing recovery', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  assert.equal((await historicalReview(h)).status,200);
  h.cars.get(ID).fields.Registration='DIFFERENT 002';
  h.cars.get(ID).fields.VIN='SYNTHETICVIN000002';
  const listed=await h.call('/api/vat/stock');
  assert.equal(listed.status,200);
  assert.deepEqual(listed.body.recovery.map(r=>r.car_id),[ID]);
  assert.equal(listed.body.reviewedHistorical.length,0);
  assert.equal(h.mutations().length,0);
});

test('historical review revocation requires reason/current review ID and keeps an audit trail', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const reviewed=await historicalReview(h);
  assert.equal(reviewed.status,200);
  const reviewId=reviewed.body.historicalReview.review_id;
  const revoke=(extra={})=>h.call(`/api/vat/car/${ID}/historical-revoke`,{reviewId,reason:'Synthetic correction evidence',...extra});
  assert.equal((await revoke({reason:''})).status,422);
  assert.equal((await revoke({reviewId:'00000000-0000-4000-8000-000000000000'})).status,409);
  const revoked=await revoke();
  assert.equal(revoked.status,200);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.ok(!opened.body.historicalReview?.active);
  const listed=await h.call('/api/vat/stock');
  assert.deepEqual(listed.body.recovery.map(item=>item.car_id),[ID]);
  assert.equal(listed.body.reviewedHistorical.length,0);
  assert.equal(h.db.audit().length,2);
  const replay=await revoke();
  assert.equal(replay.status,200);
  assert.equal(replay.body.alreadyRevoked,true);
  assert.equal(h.db.audit().length,2);
  const reReviewed=await historicalReview(h,{evidence:'fixture://rechecked-historical-sale'});
  assert.equal(reReviewed.status,200);
  assert.notEqual(reReviewed.body.historicalReview.review_id,reviewId);
  assert.equal((await revoke()).status,409);
  assert.equal(h.mutations().length,0);
});

test('historical revocation rolls back if writing its audit fails', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const reviewed=await historicalReview(h);
  assert.equal(reviewed.status,200);
  const reviewId=reviewed.body.historicalReview.review_id;
  h.db.sqlite.exec("CREATE TRIGGER synthetic_revoke_audit_failure BEFORE INSERT ON vat_audit BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const failed=await h.call(`/api/vat/car/${ID}/historical-revoke`,{reviewId,reason:'Synthetic correction'});
  assert.equal(failed.status,503);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.equal(opened.body.historicalReview.active,true);
  assert.equal(opened.body.historicalReview.review_id,reviewId);
  assert.equal(h.db.audit().length,1);
  h.db.sqlite.exec('DROP TRIGGER synthetic_revoke_audit_failure');
  assert.equal((await h.call(`/api/vat/car/${ID}/historical-revoke`,{reviewId,reason:'Synthetic correction'})).status,200);
  assert.equal(h.db.audit().length,2);
  assert.equal(h.mutations().length,0);
});

test('reopening a historical sale invalidates its old review and never bypasses the next Sold completion', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  assert.equal((await historicalReview(h)).status,200);
  const reopened=await h.call(`/api/update/${ID}`,{Status:'Available'});
  assert.equal(reopened.status,200);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.ok(!opened.body.historicalReview?.active);
  assert.equal((await historicalReview(h)).status,409);
  assert.equal((await h.call(`/api/update/${ID}`,{Status:'Sold'})).status,409);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  assert.equal(h.db.rows().length,0);
  assert.equal(h.db.audit().length,2);
  // Simulate a separate read-only source finding Sold again: the old review
  // must no longer suppress recovery for this later disposition.
  h.cars.get(ID).fields.Status='Sold';
  const listed=await h.call('/api/vat/stock');
  assert.deepEqual(listed.body.recovery.map(item=>item.car_id),[ID]);
  assert.equal(listed.body.reviewedHistorical.length,0);
  assert.equal(h.mutations().length,1);
});

test('missing historical migration fails visibly and makes no record or public mutation', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})],{historicalMigration:false});
  const result=await historicalReview(h);
  assert.equal(result.status,503);
  assert.match(result.body.error,/historical|migration/i);
  const listed=await h.call('/api/vat/stock');
  assert.equal(listed.status,503);
  assert.equal(listed.body.reviewedHistorical,undefined);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.db.audit().length,0);
  assert.equal(h.mutations().length,0);
});

test('historical review keeps an incomplete purchase intact but out of VAT exports until revoked', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const enrolled=await h.enroll();
  assert.equal(enrolled.status,200);
  const originalRow={...h.db.rows()[0]};
  const reviewed=await historicalReview(h);
  assert.equal(reviewed.status,200);
  assert.equal((await h.call(`/api/vat/car/${ID}`,{revision:enrolled.body.record.revision,data:purchase()})).status,409);
  assert.equal((await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()})).status,409);
  const excluded=await h.call('/api/vat/stock');
  assert.equal(excluded.status,200);
  assert.equal(excluded.body.records.length,0);
  assert.equal(excluded.body.recovery.length,0);
  assert.deepEqual(excluded.body.reviewedHistorical.map(r=>r.car_id),[ID]);
  assert.deepEqual({...h.db.rows()[0]},originalRow);
  const revoked=await h.call(`/api/vat/car/${ID}/historical-revoke`,{reviewId:reviewed.body.historicalReview.review_id,reason:'Synthetic historical review correction'});
  assert.equal(revoked.status,200);
  const restored=await h.call('/api/vat/stock');
  assert.deepEqual(restored.body.records.map(r=>r.car_id),[ID]);
  assert.deepEqual(restored.body.recovery.map(r=>r.car_id),[ID]);
  assert.equal(restored.body.reviewedHistorical.length,0);
  assert.deepEqual({...h.db.rows()[0]},originalRow);
  assert.equal(h.mutations().length,0);
});

test('a historical review based on a stale Sold read cannot race a reopen into an active exclusion', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const mockedFetch=globalThis.fetch;
  let release,seen;
  const waiting=new Promise(resolve=>{release=resolve;});
  const observed=new Promise(resolve=>{seen=resolve;});
  let paused=false;
  globalThis.fetch=async(input,options={})=>{
    const result=await mockedFetch(input,options);
    if(!paused && (options.method||'GET')==='GET' && new URL(String(input)).pathname.endsWith('/Cars/'+ID)) {
      paused=true;seen();await waiting;
    }
    return result;
  };
  const reviewPromise=historicalReview(h);
  await observed;
  const reopened=await h.call(`/api/update/${ID}`,{Status:'Available'});
  release();
  assert.equal(reopened.status,200);
  const reviewed=await reviewPromise;
  assert.equal(reviewed.status,409);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.ok(!opened.body.historicalReview?.active);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  assert.equal(h.db.audit('historical_sale_reviewed').length,0);
});

test('historical review and VAT completion racing on an incomplete row cannot both issue conflicting results', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const enrolled=await h.enroll();
  assert.equal(enrolled.status,200);
  const results=await Promise.all([
    historicalReview(h),
    h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()})
  ]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const opened=await h.call(`/api/vat/car/${ID}`);
  assert.notEqual(!!opened.body.record.completed_at,!!opened.body.historicalReview?.active);
  assert.equal(h.db.audit().length,2, 'purchase plus exactly one successful disposition audit');
});

test('an issued VAT entry remains in reports even if an inconsistent historical review is injected', async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  assert.equal((await historicalReview(h)).status,200);
  // Deliberately inconsistent fixture simulates preexisting/manual corruption.
  // The public API itself rejects issuing these two dispositions together.
  h.db.seed(ID,sale(),{completed_at:'2026-12-05T12:00:00.000Z',snapshot:{data:sale()}});
  const listed=await h.call('/api/vat/stock');
  assert.equal(listed.status,200);
  assert.deepEqual(listed.body.records.map(r=>r.car_id),[ID]);
  assert.ok(listed.body.records[0].completed_at);
  assert.equal(listed.body.reviewedHistorical.length,0);
  assert.equal(h.mutations().length,0);
});

test('an in-flight reopen blocks concurrent VAT completion before its pending Available patch', {timeout:3000}, async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const enrolled=await h.enroll();
  const mockedFetch=globalThis.fetch;
  let release,seen;
  const waiting=new Promise(resolve=>{release=resolve;});
  const observed=new Promise(resolve=>{seen=resolve;});
  let paused=false;
  globalThis.fetch=async(input,options={})=>{
    if(!paused && options.method==='PATCH' && JSON.parse(options.body||'{}').fields?.Status==='Available') {
      paused=true;seen();await waiting;
    }
    return mockedFetch(input,options);
  };
  const reopenPromise=h.call(`/api/update/${ID}`,{Status:'Available'});
  await observed;
  let completion;
  try { completion=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()}); }
  finally { release(); }
  const reopened=await reopenPromise;
  assert.equal(completion.status,409);
  assert.equal(reopened.status,200);
  assert.equal(h.db.rows()[0].completed_at,null);
  assert.equal(h.cars.get(ID).fields.Status,'Available');
  assert.equal(h.db.audit('sale_completed').length,0);
});

test('a stale reopener cannot overwrite Sold after VAT completion has issued the snapshot', {timeout:3000}, async t => {
  const h=harness(t,[car(ID,{Status:'Sold'})]);
  const enrolled=await h.enroll();
  const originalPrepare=h.db.prepare;
  let release,seen;
  const waiting=new Promise(resolve=>{release=resolve;});
  const observed=new Promise(resolve=>{seen=resolve;});
  let paused=false;
  h.db.prepare=function(sql) {
    const statement=originalPrepare.call(this,sql);
    if(!paused && /^SELECT \* FROM vat_stock WHERE car_id\s*=\s*\?$/i.test(sql)) {
      const originalBind=statement.bind;
      statement.bind=function(...values) {
        const bound=originalBind.apply(this,values), originalFirst=bound.first;
        bound.first=async function(...args) {
          const snapshot=await originalFirst.apply(this,args);
          if(!paused) {paused=true;seen();await waiting;}
          return snapshot;
        };
        return bound;
      };
    }
    return statement;
  };
  const reopenPromise=h.call(`/api/update/${ID}`,{Status:'Available'});
  await observed;
  let completion;
  try { completion=await h.call(`/api/vat/car/${ID}/complete`,{revision:enrolled.body.record.revision,data:sale()}); }
  finally { release(); }
  const reopened=await reopenPromise;
  assert.equal(completion.status,200);
  assert.equal(reopened.status,409);
  assert.ok(h.db.rows()[0].completed_at);
  assert.equal(h.cars.get(ID).fields.Status,'Sold');
  assert.equal(h.db.audit('sale_completed').length,1);
  assert.ok(h.mutations().every(req=>req.body.fields.Status!=='Available'));
});

test('new purchase creation works with the supplied core schema and no vat_config table', async t => {
  const h=harness(t,[]);
  const config=h.db.sqlite.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='vat_config'").get();
  assert.equal(config,undefined);
  const payload={
    fields:{Make_Model:'Synthetic Test Vehicle',Registration:'TEST 001',VIN:'SYNTHETICVIN000001',Status:'Available',Price:99999},
    purchase:purchase(),requestKey:'00000000-0000-4000-8000-000000000001'
  };
  const created=await h.call('/api/create',payload);
  assert.equal(created.status,200);
  assert.ok(created.body.id);
  assert.equal(h.cars.size,1);
  const rows=h.db.rows();
  assert.equal(rows.length,1);
  assert.equal(rows[0].car_id,created.body.id);
  assert.equal(rows[0].request_key,payload.requestKey);
  assert.ok(!rows[0].car_id.startsWith('pending:'));
  assert.equal(JSON.parse(rows[0].data).purchasePrice,'6000.00');
  assert.match(rows[0].created_at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const audit=h.db.audit('purchase_created');
  assert.equal(audit.length,1);
  assert.equal(audit[0].car_id,created.body.id);
  assert.match(audit[0].at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(audit[0].recorded_at,undefined);
  const replay=await h.call('/api/create',payload);
  assert.equal(replay.status,200);
  assert.equal(replay.body.id,created.body.id);
  assert.equal(h.cars.size,1);
  assert.equal(h.db.rows().length,1);
  assert.equal(h.db.audit('purchase_created').length,1);
  assert.equal(h.mutations().length,1);
  assert.equal(h.mutations()[0].method,'POST');
  assert.equal(h.mutations()[0].body.fields.purchasePrice,undefined);
});

test('new purchase creation fails before a claim or Cars write when the historical migration is missing', async t => {
  const h=harness(t,[],{historicalMigration:false});
  const result=await h.call('/api/create',{
    fields:{Make_Model:'Synthetic Test Vehicle',Registration:'TEST 001',VIN:'SYNTHETICVIN000001',Status:'Available'},
    purchase:purchase(),requestKey:'00000000-0000-4000-8000-000000000001'
  });
  assert.equal(result.status,503);
  assert.match(result.body.error,/migration/i);
  assert.equal(h.db.rows().length,0);
  assert.equal(h.db.audit().length,0);
  assert.equal(h.cars.size,0);
  assert.equal(h.mutations().length,0);
});
