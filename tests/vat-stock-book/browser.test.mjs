import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile, access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// Optional real-Chromium coverage. All requests are fulfilled locally; this
// suite cannot reach Airtable, OpenAI, the production site, or any live record.
// Install Playwright and a Chromium browser to run it on another machine.
const require=createRequire(import.meta.url);
let chromium,iphone;
try {
 const playwright=require('playwright');
 chromium=playwright.chromium;
 iphone=playwright.devices['iPhone 13'];
} catch {}
const root=fileURLToPath(new URL('../../',import.meta.url));
const executable=process.env.CHROMIUM_PATH||'/usr/bin/chromium';
let hasBrowser=false;
try { await access(executable);hasBrowser=true; }catch {}
const enabled=!!chromium&&hasBrowser;

const cars=[
 {id:'recOld',Make_Model:'Example older vehicle',Registration:'OLD 123',VIN:'VINOLD123',Status:'Available',Price:9999},
 {id:'recSold',Make_Model:'Example recovered vehicle',Registration:'SOLD 456',VIN:'VINSOLD456',Status:'Sold',Price:8888}
];
const purchase={purchaseDate:'2026-09-10',purchaseClass:'margin',supplierType:'private',supplierName:'Test seller',supplierAddress:'1 Example Street',purchaseInvoice:'TEST-P-1',purchaseEvidence:'Test fixture invoice',purchasePrice:'6000.00',purchaseInvoiceChecked:true,eligibilityConfirmed:true};

async function setup(browser,options={}) {
 const context=await browser.newContext(options.context);
 const page=await context.newPage();
 const calls=[], errors=[], dialogs=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{
  dialogs.push({type:d.type(),message:d.message()});
  if(options.dialog)return options.dialog(d);
  return d.type()==='confirm'?d.accept():d.dismiss();
 });
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  const fulfill=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname!=='vat-workflow.test')return route.abort();
  if(p.startsWith('/api/')) {
   const body=req.postData()?JSON.parse(req.postData()):null;
   calls.push({path:p,method:req.method(),body});
   const custom=await options.api?.({path:p,method:req.method(),body,calls});
   if(custom!==undefined)return fulfill(custom.body,custom.status||200);
   if(p==='/api/login-check')return fulfill({loggedIn:true});
   if(p==='/api/all')return fulfill(cars);
   if(p==='/api/vat/stock')return fulfill({records:[],recovery:[{car_id:'recSold',description:cars[1].Make_Model,registration:cars[1].Registration,vin:cars[1].VIN,reason:'Sold without an entry. Verify invoice sale date.'}]});
   const m=p.match(/^\/api\/vat\/car\/(recOld|recSold)(?:\/(enrol|complete))?$/);
   if(m) {
    const car=cars.find(c=>c.id===m[1]);
    if(req.method()==='GET')return fulfill({record:null,requiresPurchase:true,legacy:false,vehicle:car});
    if(m[2]==='enrol')return fulfill({ok:true,record:{car_id:car.id,stock_no:1,revision:1,completed_at:null,data:body.data},recovery:car.Status==='Sold'});
    if(m[2]==='complete')return fulfill({error:'Complete the highlighted accounting details',errors:{salesInvoice:'Enter the verified sales invoice number'}},422);
   }
   return fulfill({error:'Unexpected API request'},500);
  }
  if(p==='/admin-dashboard.html'||p==='/admin-dashboard.js'||p==='/admin-stock-mobile.js') {
   return route.fulfill({contentType:p.endsWith('.js')?'text/javascript':'text/html',body:await readFile(path.join(root,path.basename(p)),'utf8')});
  }
  if(p==='/styles.css') {
   let css='';try{css=await readFile(path.join(root,'styles.css'),'utf8');}catch{}
   return route.fulfill({contentType:'text/css',body:css});
  }
  return route.fulfill({status:200,body:'',contentType:p.endsWith('.js')?'text/javascript':'text/plain'});
 });
 await page.goto('https://vat-workflow.test/admin-dashboard.html');
 await page.waitForSelector('#stockTable tr[data-id="recOld"]',{state:'attached'});
 return {page,calls,errors,dialogs,close:()=>context.close()};
}

async function blankAccounting(page) {
 const values=await page.evaluate(()=>Object.fromEntries(['purchaseDate','purchasePrice','purchaseClass','supplierType','supplierName','saleDate','salePrice','salesInvoice','buyerName'].map(k=>[k,document.querySelector(`#vatForm [name="${k}"]`).value])));
 assert.deepEqual(values,{purchaseDate:'',purchasePrice:'',purchaseClass:'',supplierType:'',supplierName:'',saleDate:'',salePrice:'',salesInvoice:'',buyerName:''});
}

async function stockAction(page,id,name) {
 const row=page.locator(`tr[data-id="${id}"]`);
 await row.getByRole('button',{name:'Actions',exact:true}).click();
 await page.getByRole('dialog',{name:'Vehicle actions'}).getByRole('button',{name,exact:true}).click();
}

test('narrow PC and iPad windows keep the horizontal stock table',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const viewport={width:390,height:844};
 const iPadUserAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
 try {
  for(const context of [{viewport},{viewport,userAgent:iPadUserAgent,isMobile:true,hasTouch:true}]) {
   const {page,close}=await setup(browser,{context});
   try {
    await page.locator('#stockView.stock-table-ready').waitFor();
    assert.equal(await page.locator('#stockMobileList').isVisible(),false);
    const wrap=page.locator('#stockView .admin-table-wrap');
    assert(await wrap.evaluate(el=>el.scrollWidth>el.clientWidth));
    await wrap.evaluate(el=>{el.scrollLeft=250;});
    assert(await wrap.evaluate(el=>el.scrollLeft>0));
   }finally{await close();}
  }
 }finally{await browser.close();}
});

test('tablet Actions reopens outside the stock scroll area without a native modal',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const {page,calls,errors,close}=await setup(browser,{context:{viewport:{width:820,height:1180},hasTouch:true}});
 try {
  const trigger=page.locator('tr[data-id="recOld"]').getByRole('button',{name:'Actions',exact:true});
  await page.locator('#stockView .admin-table-wrap').evaluate(el=>{el.scrollLeft=450;});
  await page.evaluate(()=>{HTMLDialogElement.prototype.showModal=undefined;});
  await trigger.tap();
  const menu=page.getByRole('dialog',{name:'Vehicle actions'});
  await menu.waitFor();
  assert.equal(await menu.evaluate(el=>el.parentElement===document.body),true);
  const labels=['Accounts','Scan document','PDI checklist','Generate AI advert copy','Mark inactive','Mark available'];
  assert.deepEqual(await menu.locator('.stock-action-list button').allTextContents(),labels);
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
  await trigger.evaluate(el=>{el.click();el.click();el.click();});
  assert.deepEqual(await menu.locator('.stock-action-list button').allTextContents(),labels);
  assert.deepEqual(errors,[]);
  assert.equal(calls.some(c=>c.method==='POST'),false);
 }finally{await close();await browser.close();}
});

test('real Chromium: Sold opens blank accounting and carries the unsaved asking price',{skip:!enabled&&'Playwright or Chromium unavailable'},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const {page,calls,errors,close}=await setup(browser);
 try {
  const row=page.locator('tr[data-id="recOld"]');
  assert.deepEqual(await row.locator('td.col-actions').getByRole('button').allTextContents(),['Save','Actions']);
  await row.locator('td.col-price input').fill('10000');
  await row.locator('td.col-status select').selectOption('Sold');
  await page.waitForSelector('#vatDialog[open]');
  assert.equal(await page.locator('#vat-section-Sale').isVisible(),true);
  assert.equal(await page.locator('[name="registration"]').inputValue(),'OLD 123');
  await blankAccounting(page);
  await page.getByRole('tab',{name:'Advert',exact:true}).click();
  assert.equal(await page.locator('[name="advert_Price"]').inputValue(),'10000.00');
  assert.equal(calls.some(c=>c.method==='POST'),false);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('real Chromium: Sold dropdown routes to the same form and restores availability',{skip:!enabled&&'Playwright or Chromium unavailable'},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const {page,calls,errors,close}=await setup(browser);
 try {
  await page.locator('tr[data-id="recOld"] td.col-status select').selectOption('Sold');
  await page.waitForSelector('#vatDialog[open]');
  assert.equal(await page.locator('tr[data-id="recOld"] td.col-status select').inputValue(),'Available');
  await blankAccounting(page);
  assert.equal(calls.some(c=>c.path.startsWith('/api/update/')),false);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('real Chromium: availability shortcuts send only Status, while Save submits other row edits',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const updatePath='/api/update/recOld';
 const {page,calls,errors,close}=await setup(browser,{api:({path})=>{
  if(path===updatePath||path==='/api/stock/refresh')return {body:{ok:true}};
 }});
 try {
  const row=page.locator('tr[data-id="recOld"]');
  for(const status of ['Inactive','Available']) {
   await row.locator('td.col-price input').fill('10000');
   await stockAction(page,'recOld',`Mark ${status.toLowerCase()}`);
   await row.locator(`td.col-status option:checked[value="${status}"]`).waitFor({state:'attached'});
   assert.equal(await row.locator('td.col-price input').inputValue(),'9999');
  }
  const updates=()=>calls.filter(c=>c.path===updatePath).map(c=>c.body);
  assert.deepEqual(updates(),[{Status:'Inactive'},{Status:'Available'}]);
  await row.locator('td.col-price input').fill('10000');
  await row.locator('td.col-status select').selectOption('Inactive');
  const saved=page.waitForResponse(r=>new URL(r.url()).pathname===updatePath);
  await row.getByRole('button',{name:'Save',exact:true}).click();
  await saved;
  assert.equal(updates().length,3);
  assert.equal(updates()[2].Status,'Inactive');
  assert.equal(updates()[2].Price,10000);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('real Chromium: recovery queue survives report filters; opening preserves Sold and AI controls',{skip:!enabled&&'Playwright or Chromium unavailable'},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const {page,calls,errors,close}=await setup(browser);
 try {
  assert.equal(await page.locator('tr[data-id="recOld"] button').filter({hasText:/^AI$/}).count(),1);
  await page.locator('.admin-tab[data-view="stockbook"]').click();
  await page.waitForSelector('#vatRecoveryRows button');
  await page.locator('#vatDateFrom').fill('2030-01-01');
  await page.locator('#vatDateFrom').dispatchEvent('change');
  assert.equal(await page.locator('#vatRecoveryRows .vat-review-card').count(),1);
  await page.locator('#vatRecoveryRows button').filter({hasText:/^Record purchase and sale$/}).click();
  await page.waitForSelector('#vatDialog[open]');
  await blankAccounting(page);
  assert.equal(await page.locator('[name="advert_Status"]').inputValue(),'Sold');
  assert.equal(await page.locator('[name="advert_Status"]').isDisabled(),true);
  assert.equal(await page.locator('#vatReserve').isVisible(),false);
  assert.equal(calls.some(c=>c.method==='POST'),false);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('real Chromium: verified historical review leaves VAT screen and exports, and Accounts can revoke it',{skip:!enabled&&'Playwright or Chromium unavailable'},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 let review=null;
 const recovery={car_id:'recSold',description:cars[1].Make_Model,registration:cars[1].Registration,vin:cars[1].VIN,reason:'Verify the retained sale evidence.'};
 const {page,calls,errors,dialogs,close}=await setup(browser,{api:async({path:p,method,body})=>{
  if(p==='/api/vat/stock')return {body:{records:[],recovery:review?[]:[recovery],reviewedHistorical:review?[{...recovery,...review}]:[]}};
  if(p==='/api/vat/car/recSold'&&method==='GET')return {body:{record:null,vehicle:cars[1],requiresPurchase:true,historicalReview:review}};
  if(p==='/api/vat/car/recSold/historical-review') {
   if(!body.confirmed)return {status:422,body:{error:'Check the retained records and confirm the sale date.',errors:{confirmed:'Confirmation is required'}}};
   review={review_id:7,active:true,sale_date:body.saleDate,evidence:body.evidence,actor:'test-staff',reviewed_at:'2026-12-07T12:00:00Z',matchesCurrentIdentity:true};
   return {body:{ok:true,historicalReview:review}};
  }
  if(p==='/api/vat/car/recSold/historical-revoke') {
   assert.equal(body.reviewId,review.review_id);
   review=null;return {body:{ok:true}};
  }
 }});
 try {
  await page.locator('.admin-tab[data-view="stockbook"]').click();
  await page.locator('#vatRecoveryRows button').filter({hasText:/^Review sale before VAT registration$/}).click();
  await page.waitForSelector('#vatHistoryDialog[open]');
  assert.equal(await page.locator('#vatHistoricalSaleDate').inputValue(),'');
  assert.equal(await page.locator('#vatHistoricalEvidence').inputValue(),'');
  assert.equal(await page.locator('#vatHistoricalConfirmed').isChecked(),false);
  assert.equal(await page.locator('#vatHistoricalSaleDate').getAttribute('max'),'2026-10-31');
  assert.equal(await page.locator('#vatHistoricalForm [name="purchaseDate"],#vatHistoricalForm [name="purchasePrice"],#vatHistoricalForm [name="salePrice"]').count(),0);
  assert.equal(calls.some(c=>c.method==='POST'),false);

  await page.locator('#vatHistoricalSaleDate').fill('2026-10-22');
  await page.locator('#vatHistoricalEvidence').fill('Retained test invoice HIST-22');
  await page.locator('#vatHistoricalSave').click();
  await page.waitForSelector('#vatHistoricalConfirmed[aria-invalid="true"]');
  assert.equal(await page.locator('#vatHistoricalSaleDate').inputValue(),'2026-10-22');
  assert.equal(await page.locator('#vatHistoricalEvidence').inputValue(),'Retained test invoice HIST-22');
  await page.locator('#vatHistoricalConfirmed').check();
  await page.locator('#vatHistoricalSave').click();
  await page.waitForFunction(()=>!document.getElementById('vatHistoryDialog').open);
  assert.equal(await page.locator('#vatRecoveryRows .vat-review-card').count(),0);
  assert.equal(await page.locator('#vatReviewedHistoricalRows,#vatReviewedHistoricalTitle').count(),0);
  assert.doesNotMatch(await page.locator('#vatStockView').textContent(),/HIST-22|2026-10-22|Reviewed sales before VAT registration/);
  await page.locator('#vatDateFrom').fill('2030-01-01');
  await page.locator('#vatDateFrom').dispatchEvent('change');
  await page.locator('#vatClassFilter').selectOption('margin');
  assert.equal(await page.locator('#vatRecoveryRows .vat-review-card').count(),0);
  assert.equal(await page.locator('#vatStockRows .vat-ledger-row').count(),0);
  assert.match(await page.locator('#vatReportNote').textContent(),/^0 entries/);
  const downloadEvent=page.waitForEvent('download');
  await page.locator('#vatExport').click();
  const download=await downloadEvent;
  const exported=await readFile(await download.path(),'utf8');
  assert.match(exported,/Stock number/);
  assert.doesNotMatch(exported,/HIST-22|2026-10-22|Example recovered vehicle|SOLD 456/);
  await page.locator('.admin-tab[data-view="stock"]').click();
  await stockAction(page,'recSold','Accounts');
  await page.waitForSelector('#vatHistoryDialog[open]');
  await page.waitForSelector('#vatHistoricalOutcome:not([hidden])');
  assert.match(await page.locator('#vatHistoricalFacts').textContent(),/2026-10-22/);
  assert.match(await page.locator('#vatHistoricalFacts').textContent(),/HIST-22/);
  assert.equal(await page.locator('#vatDialog').evaluate(e=>e.open),false);
  await page.locator('#vatHistoricalRevoke').click();
  await page.waitForSelector('#vatHistoricalReason[aria-invalid="true"]');
  assert.equal(calls.filter(c=>c.path.endsWith('/historical-revoke')).length,0);
  await page.locator('#vatHistoricalReason').fill('Test evidence corrected; review needed.');
  await page.locator('#vatHistoricalRevoke').click();
  await page.waitForSelector('#vatDialog[open]');
  assert.equal(await page.locator('#vatRecoveryRows .vat-review-card').count(),1);
  assert.equal(await page.locator('#vatReviewedHistoricalRows,#vatReviewedHistoricalTitle').count(),0);
  assert.equal(await page.locator('[name="advert_Status"]').inputValue(),'Sold');
  await blankAccounting(page);
  assert.equal(calls.filter(c=>c.path.endsWith('/historical-review')).length,2);
  assert.equal(calls.filter(c=>c.path.endsWith('/historical-revoke')).length,1);
  assert.equal(calls.filter(c=>c.method==='POST'&&!c.path.endsWith('/historical-review')&&!c.path.endsWith('/historical-revoke')).length,0);
  assert.equal(dialogs.filter(d=>d.type==='confirm'&&d.message.includes('Revoke this historical-sale review')).length,1);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('real Chromium: enrollment then rejected sale preserves typed fields and supports retry without reenrollment',{skip:!enabled&&'Playwright or Chromium unavailable'},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const {page,calls,errors,close}=await setup(browser);
 try {
  await stockAction(page,'recSold','Accounts');
  await page.waitForSelector('#vatDialog[open]');
  await page.evaluate(data=>{
   for(const [key,value]of Object.entries({...data,buyerName:'Test buyer',buyerAddress:'2 Example Street',saleDate:'2026-12-05',salePrice:'7000.00',saleEvidence:'Retained test sale invoice',saleConfirmed:true})) {
    const e=document.querySelector(`#vatForm [name="${key}"]`);
    if(typeof value==='boolean')e.checked=value;else e.value=value;
    e.dispatchEvent(new Event('input',{bubbles:true}));
   }
  },purchase);
  await page.locator('#vatComplete').click();
  await page.waitForSelector('[name="salesInvoice"][aria-invalid="true"]');
  assert.equal(await page.locator('[name="buyerName"]').inputValue(),'Test buyer');
  assert.equal(await page.locator('#vatForm [name="saleDate"]').inputValue(),'2026-12-05');
  assert.equal(await page.locator('[name="salePrice"]').inputValue(),'7000.00');
  assert.equal(await page.locator('[name="advert_Status"]').inputValue(),'Sold');
  assert.equal(await page.locator('[name="registration"]').evaluate(e=>e.readOnly),true);
  await page.locator('[name="salesInvoice"]').fill('TEST-S-1');
  await page.locator('#vatComplete').click();
  await page.waitForFunction(()=>document.querySelector('#vatComplete').disabled===false);
  assert.equal(calls.filter(c=>c.path.endsWith('/enrol')).length,1);
  assert.equal(calls.filter(c=>c.path.endsWith('/complete')).length,2);
  assert.equal(calls.find(c=>c.path.endsWith('/enrol')).body.vehicle.Status,'Sold');
  assert.equal(calls.some(c=>c.path.startsWith('/api/update/')||c.path==='/api/create'),false);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});


test('Document review fills a draft only and leaves legal checks blank',{skip:!enabled}, async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 try {
  const {page,calls,errors}=await setup(browser,{api:({path})=>path==='/api/document-draft'?{body:{draft:{
   description:'Test car',registration:'ZZ99 ABC',supplierName:'BCA',hammer:'100',fees:'25',purchasePrice:'125',eligibilityConfirmed:true,purchaseClass:'margin'
  }}}:undefined});
  page.setDefaultTimeout(4000);
  await page.locator('#addCarBtn').click();
  const dialog=page.locator('dialog[open]');
  await dialog.locator('input[type=file]').setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
  assert(!calls.some(c=>c.path==='/api/document-draft'));
  await page.getByText('Send to OpenAI & read',{exact:true}).click();
  await page.getByText('Fill selected fields',{exact:true}).click();
  const field=k=>page.locator('#vatForm [name="'+k+'"]');
  assert.equal(await field('purchasePrice').inputValue(),'125');
  assert.equal(await field('advert_Status').inputValue(),'In_prep');
  assert.equal(await field('purchaseClass').inputValue(),'');
  assert.equal(await field('eligibilityConfirmed').isChecked(),false);
  assert.equal(await field('purchaseInvoiceChecked').isChecked(),false);
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/api/document-draft']);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});


test('Scan document on an existing stock row preserves manual data and requires approval',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 try{
  const {page,calls,errors,dialogs}=await setup(browser,{dialog:d=>d.dismiss(),api:({path})=>{
   if(path==='/api/vat/car/recOld')return {body:{vehicle:cars[0],record:{car_id:'recOld',stock_no:9,revision:1,data:{
    registration:'OLD 123',vin:'VINOLD123',description:'Original car',supplierName:'Manual seller',purchasePrice:'5000'}}}};
   if(path==='/api/document-draft')return {body:{draft:{registration:'OLD123',supplierName:'Other seller',purchasePrice:'6000',purchaseInvoice:'TEST-007',advert_Mileage:'54000'}}};
  }});
  await page.setViewportSize({width:820,height:1180});
  page.setDefaultTimeout(5000);
  assert.equal(await page.locator('tr[data-id="recSold"]').getByRole('button',{name:'Scan document',includeHidden:true}).count(),0);
  await stockAction(page,'recOld','Scan document');
  assert.equal(await page.getByRole('button',{name:'Take photo'}).count(),0);
  await page.getByLabel('Vehicle document').setInputFiles({name:'purchase.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
  await page.getByText('Send to OpenAI & read',{exact:true}).click();
  await page.getByText('Fill selected fields',{exact:true}).click();
  const value=k=>page.locator('#vatForm [name="'+k+'"]').inputValue();
  assert.equal(await value('supplierName'),'Manual seller');
  assert.equal(Number(await value('purchasePrice')),5000);
  assert.equal(await value('purchaseInvoice'),'TEST-007');
  assert.equal(await value('advert_Mileage'),'54000');
  await page.locator('#vatSave').click();
  await page.waitForFunction(()=>!document.querySelector('#vatSave').disabled);
  assert(dialogs.some(d=>d.message.includes('Approve saving')));
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/api/document-draft']);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('iPad camera photos are prepared and previewed locally before the explicit Send',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 const maxBytes=5*1024*1024;
 const {page,calls,errors,close}=await setup(browser,{
  context:{viewport:{width:1024,height:768},hasTouch:true,isMobile:true},
  api:({path})=>path==='/api/document-draft'?{body:{draft:{registration:'OLD123',purchaseInvoice:'CAMERA-TEST'}}}:undefined,
 });
 try {
  await page.evaluate(()=>Object.defineProperties(navigator,{
   platform:{value:'MacIntel'},maxTouchPoints:{value:5},
  }));
  await stockAction(page,'recOld','Scan document');
  const send=page.getByRole('button',{name:'Send to OpenAI & read'});
  const camera=page.locator('input[type=file][capture="environment"]');
  const takePhoto=page.getByRole('button',{name:'Take photo'});
  assert.equal(await camera.getAttribute('accept'),'image/*');
  await page.getByText(/up to about 5 MB/).waitFor();
  const chooserEvent=page.waitForEvent('filechooser');
  await takePhoto.click();
  const chooser=await chooserEvent;
  assert.equal(await chooser.element().getAttribute('capture'),'environment');
  await chooser.setFiles({name:'unreadable.heic',mimeType:'image/heic',buffer:Buffer.from('unreadable')});
  await page.getByText(/Could not prepare this photo/).waitFor();
  assert(await send.isDisabled());
  assert(await takePhoto.isEnabled());

  const data=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');
   canvas.width=3600;
   canvas.height=400;
   return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  // Trailing padding makes the JPEG exceed the limit without a large test fixture.
  const largePhoto=Buffer.concat([Buffer.from(data,'base64'),Buffer.alloc(maxBytes)]);
  await camera.setInputFiles({name:'capture.jpg',mimeType:'image/jpeg',buffer:largePhoto});
  const photo=page.getByRole('img',{name:'Document photo'});
  await photo.waitFor();
  assert.equal(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth;}),3200);
  assert.equal(calls.some(c=>c.method==='POST'),false);
  await send.click();
  await page.getByRole('button',{name:'Fill selected fields'}).waitFor();
  const uploads=calls.filter(c=>c.method==='POST');
  assert.deepEqual(uploads.map(c=>c.path),['/api/document-draft']);
  assert.match(uploads[0].body.file,/^data:image\/jpeg;base64,\/9j\//);
  assert(Buffer.from(uploads[0].body.file.split(',')[1],'base64').length<=maxBytes);
  assert.deepEqual(errors,[]);
 }finally{await close();await browser.close();}
});

test('BCA review requires verified registration and matching VIN before draft transfer',{skip:!enabled},async()=>{
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});
 try{
  const vin='ABC12345678901234';
  const {page,calls,errors}=await setup(browser,{context:iphone,api:({path})=>{
   if(path==='/api/vat/car/recOld')return {body:{vehicle:{...cars[0],vin,VIN:vin,Registration:'AB12 CDE'},record:null}};
   if(path==='/api/document-draft')return {body:{draft:{registration:'PR9L5J',vin,hammer:'100',fees:'25',purchasePrice:'125',supplierName:'BCA',supplierStockNo:'ACCOUNT/TEST',vehicleLine:'PR9L5J/U048PR AB12 CDE Test vehicle',purchaseInvoice:'REF55'}}};
  }});
  page.setDefaultTimeout(5000);
  await page.locator('.stock-mobile-card[data-id="recOld"]').click();
  await stockAction(page,'recOld','Scan document');
  await page.getByRole('button',{name:'Take photo'}).waitFor();
  await page.getByLabel('Vehicle document').setInputFiles({name:'purchase.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
  await page.getByText('Send to OpenAI & read',{exact:true}).click();
  const apply=page.getByText('Fill selected fields',{exact:true});
  await apply.waitFor();
  assert(await apply.isDisabled());
  await page.getByLabel('Type the registration printed').fill('AB12 CDE');
  assert(await apply.isDisabled());
  await page.getByLabel('I checked both').check();
  const stock=page.getByLabel('Proposed Supplier stock-book');
  assert.equal(await stock.inputValue(),'PR9L5J/U048PR');
  await apply.click();
  const value=k=>page.locator('#vatForm [name="'+k+'"]').inputValue();
  assert.equal(await value('supplierStockNo'),'');
  assert.equal(await value('registration'),'AB12 CDE');
  assert.equal(await value('purchaseInvoice'),'REF55');
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/api/document-draft']);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
