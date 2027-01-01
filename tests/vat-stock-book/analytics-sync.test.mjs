import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../admin-worker.js';

const base = 'appAAAAAAAAAAAAAA';
const table = 'tblBBBBBBBBBBBBBB';
const day = '2026-12-31';
const when = Date.parse('2027-01-01T02:15:00Z');
const id = 'recbLtcCRFmlfjUP9';
const path = '/stock/mini-countryman-jcw-20-dw20-jcw-' + id;
const dayViews = {day,total:11,byPath:{[path]:3,[path.toLowerCase()+'?fbclid=private-query']:4,'/':2,'/contact?email=never-copy':1,'/unexpected/visitor-data':1},byCountry:{GB:9,US:2},byReferrer:{direct:8,'m.facebook.com':2,'private-host.example':1}};
const dayEvents = {day,total:4,byEvent:{vehicle_video_play:2,vehicle_enquire_click:1,'untrusted-user-label':1},byPath:{[path+'?session=never-copy']:3,'/':1}};

function makeEnv(overrides={}) {
  const reads = [];
  const byKey = new Map([['a:day:'+day,dayViews],['e:day:'+day,dayEvents]]);
  const env = {
    AIRTABLE_PAT:'test-token',
    AIRTABLE_BASE_ID:base,
    AIRTABLE_TABLE_NAME:'Cars',
    ANALYTICS_DAILY_TABLE_ID:table,
    TRAFFIC_KV:{async get(keys, options) {
      assert.ok(Array.isArray(keys));
      assert.ok(keys.length<=100);
      assert.equal(options.type,'json');
      reads.push(keys);
      return new Map(keys.map(key=>[key, byKey.get(key) ?? null]));
    }, async put(){throw Error('Unexpected KV write');}},
    ...overrides
  };
  return {env, reads};
}

test('scheduled sync backfills 60 complete days, preserves aggregates and excludes raw values', async () => {
  const {env,reads}=makeEnv();
  const originalFetch=globalThis.fetch;
  const writes=[];
  const saved=new Map();
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,'https://api.airtable.com/v0/'+base+'/'+table);
    assert.equal(options.method,'PATCH');
    const body=JSON.parse(options.body);
    assert.deepEqual(body.performUpsert,{fieldsToMergeOn:['Date_UTC']});
    assert.ok(body.records.length<=10);
    for (const {fields} of body.records) {
      assert.equal(typeof fields.Synced_UTC,'string');
      saved.set(fields.Date_UTC,fields);
    }
    writes.push(body);
    return new Response(JSON.stringify({records:body.records.map((r,i)=>({id:'test'+i,...r}))}),{status:200});
  };
  try {
    await worker.scheduled({scheduledTime:when},env);
    assert.equal(reads.length,2);
    assert.equal(reads[0].length,60);
    assert.equal(reads[1].length,60);
    assert.ok(!reads.flat().some(k=>k.endsWith('2027-01-01')));
    assert.equal(writes.length,6);
    assert.equal(saved.size,60);
    assert.equal([...saved.keys()][0],'2026-11-02');
    assert.equal([...saved.keys()].at(-1),day);
    const d=saved.get(day);
    assert.equal(d.Page_Views,11);
    assert.deepEqual(JSON.parse(d.Vehicle_Views_JSON),{[id.toLowerCase()]:7});
    assert.deepEqual(JSON.parse(d.Other_Pages_JSON),{homepage:2,contact:1,other:1});
    assert.equal(d.Lead_Actions,4);
    assert.deepEqual(JSON.parse(d.Action_Counts_JSON),{vehicle_video_play:2,vehicle_enquire_click:1,other_action:1});
    assert.deepEqual(JSON.parse(d.Vehicle_Action_Pages_JSON),{[id.toLowerCase()]:3});
    assert.deepEqual(JSON.parse(d.Countries_JSON),{GB:9,US:2});
    assert.deepEqual(JSON.parse(d.Traffic_Sources_JSON),{direct_unknown:8,facebook:2,other:1});
    assert.equal(d.View_Data_Present,true);
    assert.equal(d.Event_Data_Present,true);
    assert.equal(saved.get('2026-12-30').View_Data_Present,false);
    assert.equal(saved.get('2026-12-30').Event_Data_Present,false);
    assert.equal(saved.get('2026-12-30').Page_Views,0);
    assert.doesNotMatch(JSON.stringify(writes),/private-query|never-copy|private-host|visitor-data|untrusted-user-label|test-token/);
    await worker.scheduled({scheduledTime:when},env);
    assert.equal(saved.size,60,'same dates must be upserted, not duplicated');
  } finally { globalThis.fetch=originalFetch; }
});

test('missing or invalid destination fails closed', async () => {
  const {env,reads}=makeEnv({ANALYTICS_DAILY_TABLE_ID:''});
  await assert.rejects(()=>worker.scheduled({scheduledTime:when},env),/not configured/);
  assert.equal(reads.length,0);
});

test('corrupt daily aggregate fails before any external write', async () => {
  const {env}=makeEnv({TRAFFIC_KV:{get:async keys=>new Map(keys.map(k=>[k,k==='a:day:'+day?{...dayViews,total:-1}:null]))}});
  const originalFetch=globalThis.fetch;
  let called=false;
  globalThis.fetch=async()=>{called=true;throw Error('unexpected');};
  try {await assert.rejects(()=>worker.scheduled({scheduledTime:when},env),/Invalid analytics count/);assert.equal(called,false);}
  finally{globalThis.fetch=originalFetch;}
});

test('Airtable write failure stops the job instead of reporting success',async()=>{
  const {env}=makeEnv();
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;return new Response('sensitive body', {status:429});};
  try {await assert.rejects(()=>worker.scheduled({scheduledTime:when},env),/HTTP 429/);assert.equal(calls,1);}
  finally{globalThis.fetch=originalFetch;}
});

test('unauthed analytics and events HTTP routes still return 401', async () => {
  for (const route of ['analytics','events']) {
    const resp=await worker.fetch(new Request('https://project55motors.co.uk/api/'+route+'?days=7'),{});
    assert.equal(resp.status,401);
    assert.deepEqual(await resp.json(),{error:'Unauthorized'});
  }
});
