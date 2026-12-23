import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
for(const offline of [false,true]){
 const page=await b.newPage({viewport:{width:1280,height:720},offline});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 page.setDefaultTimeout(5800);
 const click=id=>page.click('#'+id),select=(id,v)=>page.selectOption('#'+id,v);
 const wait=async(id,value)=>page.waitForFunction(([id,value])=>document.getElementById(id).innerText.includes(value),[id,value]);
 const tab=k=>page.click('[data-tab="'+k+'"]');
 const close=()=>page.locator('#setup form button').click();
 const snap=async name=>{if(!offline)await page.screenshot({path:name+'.png'})};
 try{
 await page.goto(offline?pathToFileURL(path.resolve('CT137A-离线实验台.html')).href:'http://127.0.0.1:8138/');
 await page.setInputFiles('#pick','tests/fixtures/testpins.vo');await wait('filename','testpins.vo');
 await click('signals');await tab('wires');
 const route=(from,to)=>page.getByLabel(from+' 映射',{exact:true}).selectOption(to);
 await route('button','s1');await route('go','s1');await click('applyWires');await wait('settingError','接线重复');
 await route('go','');await route('lights[0]','led[0]');await page.locator('#connections button').first().click();
 await snap('pin-map');await click('applyWires');await wait('ledInfo','0xFF');
 await page.check('#hold');await click('s1');await page.waitForSelector('#s1[aria-pressed=true]');
 await click('signals');await page.fill('#query','count');await page.getByLabel('count[0]',{exact:true}).check();
 await page.fill('#query','');for(const value of ['button','go','lights[0]'])await page.getByLabel(value,{exact:true}).check();
 await snap('watch');await click('applyWatch');await wait('traceNote','逐拍');
 const stim=async(kind,width)=>{
   await click('signals');await tab('inputs');await select('pin','go');await select('kind',kind);
   if(width)await page.fill('#width',String(width));
   await click('applyStim');if(kind!=='auto')await wait('activeInputs','go');await snap('stim');await close();
 };
 const advance=async(n,t)=>{await page.fill('#amount',String(n));await click('go');await wait('cycles',String(t));await wait('state','已暂停')};
 await stim('square',2);await advance(8,8);await wait('ledInfo','0xFB');
 await stim('pulse',3);await advance(6,14);await wait('ledInfo','0xF8');
 await stim('high');await advance(2,16);await wait('ledInfo','0xF6');
 await stim('low');await advance(4,20);await wait('ledInfo','0xF6');
 await snap('signals-test');
 const download=page.waitForEvent('download');await click('save');
 const vcd=fs.readFileSync(await (await download).path(),'utf8');
 assert(vcd.includes('count_0')&&vcd.includes('lights_0')&&vcd.includes('#400'));
 await click('reset');await wait('ledInfo','0xFF');await wait('state','已就绪');
 await click('signals');await tab('inputs');await wait('activeInputs','暂无');await close();
 await click('signals');await tab('wires');await route('button','s3');await click('applyWires');
 await page.waitForSelector('#s3:enabled');assert(await page.isDisabled('#s1'));
 assert.deepEqual(errors,[]);console.log(offline?'offline':'served','OK');
 }catch(e){console.log(errors,await page.locator('#alert').textContent(),await page.locator('#settingError').textContent());await page.screenshot({path:'test-err.png'});throw e}
 await page.close()
}
}finally{await b.close()}
