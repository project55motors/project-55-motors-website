import { readFileSync } from 'node:fs';
import test from 'node:test';
const dashboard=readFileSync(new URL('../../admin-dashboard.js',import.meta.url),'utf8');
const worker=readFileSync(new URL('../../admin-worker.js',import.meta.url),'utf8');
const checks=dashboard.slice(dashboard.indexOf('function checkImportedDuplicates('),dashboard.indexOf('function documentAssistant('));
const reader=worker.slice(worker.indexOf('async function readStockDocument('));
test('Document checks and isolated draft endpoint',async()=>{
  const run=new Function('fetch',checks+reader+'\nreturn '+exercise.toString())(undefined);
  await run();
});

async function exercise(){
 const bca={supplierName:'BCA',hammer:'13800',fees:'723.20',purchasePrice:'14523.20'};
 const assert=(ok)=>{if(!ok)throw Error('check failed')};
 assert(!checkDocument('purchase',bca,{}).length);
 assert(checkDocument('purchase',{...bca,fees:'723.19'},{}).length);
 assert(checkDocument('sale',{},{}).length);
 assert(!checkDocument('purchase',{registration:'XX11 AAA'},{registration:'xx11aaa'}).length);
 assert(checkDocument('purchase',{vin:'1',registration:'A'},{vin:'2',registration:'A'}).length);
 assert(!checkDocument('purchase',{supplierName:'Private'},{}).length);
 for(const args of [[{vin:'abc'},[],[{VIN:'ABC'}]],[{salesInvoice:'123'},[{data:{salesInvoice:'123'}}],[]],[{purchaseInvoice:'123',supplierName:'BCA'},[{data:{purchaseInvoice:'123',supplierName:'bca'}}],[]]]){
   let blocked=false;try{checkImportedDuplicates(...args)}catch{blocked=true}assert(blocked);
 }
 let calls=0, expected='fake'; fetch=fakeFetch;
 const env={DOCUMENT_IMPORT:'enabled',OPENAI_API_KEY:'fake'};
 const req={method:'POST',url:'https://example.org/api/document-draft',headers:{get:k=>({'Origin':'https://example.org','Content-Type':'application/json','Content-Length':'100'})[k]},json:async()=>({kind:'purchase',file:'data:application/pdf;base64,JVBERi0x'})};
 const json=(obj,status=200)=>({obj,status});
 assert((await readStockDocument(req,{},json)).status===503);
 assert((await readStockDocument({...req,method:'GET'},env,json)).status===403);
 assert((await readStockDocument({...req,json:async()=>({kind:'purchase',file:'https://example.org'})},env,json)).status===400);
 assert((await readStockDocument(req,env,json)).status===200);
 assert((await readStockDocument(req,{...env,OPEN_API_KEY:'alternate'},json)).status===200);
 expected='alternate';
 assert((await readStockDocument(req,{DOCUMENT_IMPORT:'enabled',OPEN_API_KEY:'alternate'},json)).status===200);
 assert((await readStockDocument(req,{DOCUMENT_IMPORT:'enabled'},json)).status===503);
 assert((await readStockDocument({...req,json:async()=>({kind:'sale',file:'data:application/pdf;base64,JVBERi0x'})},env,json)).status===400);
 assert(calls===3);
 var sample={purchaseInvoice:'INVOICE TEST-055',purchasePrice:'13800.00',hammer:'13800.00',fees:'723.20'};
 const read=async()=> (await readStockDocument(req,{...env,OPENAI_API_KEY:expected},json)).obj.draft;
 const missing=await read();
 assert(!missing.purchasePrice && !missing.registration && missing.warning);
 Object.assign(sample,{grossTotal:'14523.20',vehicleLine:'Toyota Yaris 1.8 GRMN | MY06 ALL'});
 const corrected=await read();
 assert(corrected.registration==='MY06 ALL' && corrected.purchaseInvoice==='TEST-055' && corrected.purchasePrice==='14523.20');
 sample.grossTotal='14523.21';
 assert(!(await read()).purchasePrice);
 sample={purchasePrice:'5750',registration:'AB12 CDE',purchaseDate:'2026-10-22',sellerSigned:'2026-10-31',buyerSigned:'2026-10-31',vinCorrection:'yes',vin:'ABC12345678901234'};
 const receipt=await read();
 assert(!receipt.purchaseDate && receipt.warning.includes('2026-10-31') && receipt.warning.includes('VIN correction'));
 assert(receipt.purchasePrice==='5750' && !receipt.purchaseInvoice && !receipt.purchaseVat);
 sample.purchaseDate='2026-10-31';
 assert((await read()).purchaseDate==='2026-10-31');
 async function fakeFetch(url,options){
   calls++;
   assert(options.headers.Authorization==='Bearer '+expected);
   const payload=JSON.parse(options.body);
   assert(payload.store===false && !payload.text.format.schema.required.includes('eligibilityConfirmed'));
   const draft=Object.fromEntries(payload.text.format.schema.required.map(k=>[k,'']));
   Object.assign(draft,sample);
   return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft)}]}]})};
 }
}
