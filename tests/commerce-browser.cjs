// Servir o checkout na porta 8010. Usa uma API simulada; não toca no Supabase remoto.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/assets/js/app.js*',r=>r.fulfill({contentType:'text/javascript',body:''}));
 await page.route('**/assets/js/core/supabase-client.js',r=>r.fulfill({contentType:'text/javascript',body:`
 const products=[{id:'p',area:'papelaria',name:'Caderno <teste>',unit_price:25,stock:6,average_cost:10,stock_value:60},{id:'g',area:'gelinhos',name:'Kbom manga',unit_price:10,stock:0}];
 const recipes=[{service_id:'copy',supply_id:'paper',per_unit:1,per_job:0},{service_id:'copy',supply_id:'staples',per_unit:0,per_job:2}];
 products.push({id:'copy',area:'papelaria',name:'Cópia A4',kind:'service',unit_label:'página',unit_price:3,stock:0,stock_quantity:0},{id:'paper',area:'papelaria',name:'Papel A4',kind:'supply',unit_label:'folha',unit_price:0,stock:100,average_cost:1,stock_value:100},{id:'staples',area:'papelaria',name:'Agrafos',kind:'supply',unit_label:'agrafo',unit_price:0,stock:100,average_cost:0.2,stock_value:20});
 const moves=[{id:'s',product_id:'p',kind:'sale',quantity:4,total_amount:100,amount_paid:40,total_cost:40,customer_name:'Cliente',movement_date:'2026-10-19',notes:''}];
 export const supabase={from(table){let area,ids;const q={select(){return q},eq(k,v){area=v;return q},in(k,v){ids=v;return q},order(){return q},range(){return q},then(resolve){resolve({data:table==='financial_accounts'?[{id:'bank',name:'Conta teste'}]:table==='retail_stock'?products.filter(p=>p.area===area):table==='retail_service_components'?recipes:moves.filter(m=>ids.includes(m.product_id))})}};return q},async rpc(name,args){window.lastRpc={name,args:args.p_data||args,account:args.p_account};return {error:null}}};
 `}));
 await page.goto(process.env.TEST_BASE_URL || 'http://127.0.0.1:8010');
 await page.evaluate(async()=>{document.querySelector('#auth-view').hidden=true;document.querySelector('#app-view').hidden=false;const {renderRetail}=await import('/assets/js/pages/comercio.js');await renderRetail('papelaria')});
 assert.match(await page.locator('#page-content').innerText(),/40.00 MZN/);assert.match(await page.locator('#page-content').innerText(),/60.00 MZN/);
 assert.equal(await page.locator("#retail-stock-panel").isVisible(),true);
 assert.equal(await page.locator("#retail-movement").isVisible(),false);
 await page.locator("[data-retail-tab=sale]").click();
 assert.equal(await page.locator('#retail-sale-fields').isVisible(),true);
 assert.equal(await page.locator('#retail-products-panel').isVisible(),false);
 assert.equal(await page.locator('#retail-payments-panel').isVisible(),false);
 assert.equal(await page.locator('[name=packaging_cost]').count(),0);
 await page.locator('[data-retail-tab=entry]').click();
 await page.locator('[name=quantity]').fill('10');
 await page.locator('[name=entry_cost]').fill('100');
 await page.locator('#retail-movement [name=funding_source]').selectOption('capital');
 assert.match(await page.locator('#retail-cost-preview').innerText(),/10.00 MZN/);
 await page.locator('[name=product_id]').selectOption('p');
 if(await page.locator('#retail-movement [name=account_id]').isEnabled()){
   assert.equal(await page.locator('#retail-movement [name=account_id]').inputValue(),'');
   await page.locator('#retail-movement [name=account_id]').selectOption('bank');
 }
 await page.locator('#retail-movement button').click();
 await page.waitForFunction(()=>window.lastRpc?.args.p_entry_cost===100);
 assert.doesNotMatch((await page.evaluate(()=>window.lastRpc)).args.p_notes||'',/embalagens/);
 await page.locator('[data-retail-tab=sale]').click();
 await page.locator('[name=product_id]').selectOption('p');
 assert.equal(await page.locator('#retail-sale-fields').isVisible(),true);
 assert.equal(await page.locator('[name=price]').count(),0);
 assert.equal(await page.locator('[name=paid]').isVisible(),false);
 await page.locator('[name=quantity]').fill('2');
 await page.locator('[name=payment_method]').selectOption('mpesa');
 assert.match(await page.locator('#retail-sale-preview').innerText(),/50.00 MZN/);
 assert.match(await page.locator('#retail-sale-preview').innerText(),/10.00 MZN/);
 if(await page.locator('#retail-movement [name=account_id]').isEnabled()){
   assert.equal(await page.locator('#retail-movement [name=account_id]').inputValue(),'');
   await page.locator('#retail-movement [name=account_id]').selectOption('bank');
 }
 await page.locator('#retail-movement button').click();
 await page.waitForFunction(()=>window.lastRpc?.args.p_payment_method==='mpesa');
 const call=await page.evaluate(()=>window.lastRpc);assert.equal(call.name,'jeni_retail');assert.equal(call.args.p_payment_method,'mpesa');assert.equal(call.args.p_quantity,2);assert.equal(call.args.p_paid,null);assert.equal(call.args.p_customer,null);
 await page.locator('[name=payment_method]').selectOption('credit');
 assert.equal(await page.locator('[name=credit_customer]').isVisible(),true);
 assert.equal(await page.locator('[name=credit_customer]').getAttribute('required'),'');
 await page.locator('[name=payment_method]').selectOption('cash');
 assert.equal(await page.locator('[name=credit_customer]').isVisible(),false);
 await page.locator('#retail-movement [name=product_id]').selectOption('copy');
 await page.locator('#retail-movement [name=quantity]').fill('10');
 assert.match(await page.locator('#retail-sale-preview').innerText(),/30.00 MZN/);
 assert.match(await page.locator('#retail-sale-preview').innerText(),/10.40 MZN/);
 assert.equal(await page.locator('#retail-movement [name=product_id] option[value=staples]').count(),0);
 if(await page.locator('#retail-movement [name=account_id]').isEnabled()){
   assert.equal(await page.locator('#retail-movement [name=account_id]').inputValue(),'');
   await page.locator('#retail-movement [name=account_id]').selectOption('bank');
 }
 await page.locator('#retail-movement button').click();
 await page.waitForFunction(()=>window.lastRpc?.args.p_product==='copy');
 assert.equal((await page.evaluate(()=>window.lastRpc)).args.p_quantity,10);
 await page.locator('[data-retail-tab=products]').click();
 assert.equal(await page.locator('#retail-service-panel').isVisible(),true);
 await page.locator('#retail-product [name=product_kind]').selectOption('supply');
 assert.equal(await page.locator('#retail-product [name=unit_price]').isVisible(),false);
 await page.locator('[data-retail-tab=entry]').click();
 assert.equal(await page.locator('#retail-movement [name=product_id] option[value=copy]').count(),0);
 assert.equal(await page.locator('#retail-movement [name=product_id] option[value=staples]').count(),1);
 await page.evaluate(async()=>{const {renderRetail}=await import('/assets/js/pages/comercio.js');await renderRetail('gelinhos')});
 await page.locator('[data-retail-tab=entry]').click();
 assert.equal(await page.locator('#retail-cost-calculator').getAttribute('open'),null);
 await page.locator('[name=quantity]').fill('10');
 await page.locator('#retail-movement [name=funding_source]').selectOption('sales');
 await page.locator('#retail-cost-calculator summary').click();
 await page.locator('[name=materials_cost]').fill('80');
 await page.locator('[name=packaging_cost]').fill('20');
 assert.equal(await page.locator('[name=entry_cost]').inputValue(),'100.00');
 assert.match(await page.locator('#retail-cost-preview').innerText(),/10.00 MZN/);
 await page.locator('[name=product_id]').selectOption('g');
 if(await page.locator('#retail-movement [name=account_id]').isEnabled()){
   assert.equal(await page.locator('#retail-movement [name=account_id]').inputValue(),'');
   await page.locator('#retail-movement [name=account_id]').selectOption('bank');
 }
 await page.locator('#retail-movement button').click();
 await page.waitForFunction(()=>window.lastRpc?.args.p_product==='g');
 assert.equal((await page.evaluate(()=>window.lastRpc)).args.p_entry_cost,100);
 assert.match((await page.evaluate(()=>window.lastRpc)).args.p_notes,/embalagens 20/);
 assert.match(await page.locator('#page-content').innerText(),/Kbom manga/);assert.doesNotMatch(await page.locator('#page-content').innerText(),/Caderno/);
 assert.deepEqual(errors,[]);console.log('PASS: renderização das duas áreas, valores recebidos/pendentes e formulário de venda no Chromium (API simulada).');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
