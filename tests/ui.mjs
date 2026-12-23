import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
for(const offline of [false,true]){
 const page=await b.newPage({viewport:{width:1440,height:900},offline});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 page.setDefaultTimeout(12000);
 const txt=id=>page.locator('#'+id).innerText();
 const click=id=>page.click('#'+id);
 const wait=async(id,value)=>page.waitForFunction(([id,value])=>document.getElementById(id).innerText.includes(value),[id,value]);
 const load=async n=>{await page.selectOption('#samples',String(n));await wait('filename','lesson00'+n+'.vo')};
 const advance=async n=>{await page.fill('#amount',String(n));await click('go')};
 try{
 await page.goto(offline?pathToFileURL(path.resolve('CT137A-离线实验台.html')).href:'http://127.0.0.1:8138');
 assert.equal(await txt('state'),'等待程序');assert((await txt('load')).includes('.vo')&&(await txt('empty')).includes('.vo'));assert(await page.isDisabled('#s1'));
 if(!offline)await page.screenshot({path:'desktop.png',fullPage:true});
 assert.equal(await page.locator('#display svg').count(),8);assert.equal(await page.locator('#display .lit').count(),0);
 await click('demo');await wait('cycles','400,000');await wait('state','已暂停');
 const digitMasks=await page.locator('#display svg g').evaluateAll(gs=>gs.map(g=>[...g.children].reduce((m,e,i)=>m|((e.classList.contains('lit'))<<i),0)));
 assert.deepEqual(digitMasks,[6,91,79,230,109,125,7,127]);
 await page.selectOption('#bank','dula');await page.waitForTimeout(100);await click('go');await wait('cycles','800,000');
 await page.selectOption('#bank','wela');await click('reset');await wait('state','已就绪');await click('go');await wait('cycles','400,000');await wait('state','已暂停');
 if(!offline){
  for(const [width,height] of [[1440,900],[1280,720],[1366,768],[1920,1080]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(120);
    await page.screenshot({path:'preview-'+width+'.png',fullPage:true});
    console.log('layout',width,await page.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight]));
  }
  await page.setViewportSize({width:1440,height:900});
 }
 await load(1);await wait('ledInfo','0xFE');assert.equal(await page.locator('#display .lit').count(),0);assert(await page.isVisible('#display'));assert(await page.isDisabled('#run'));
 await load(2);await advance(12499999);await wait('cycles','12,499,999');await wait('ledInfo','0xFE');await click('step');await wait('ledInfo','0xFD');
 await click('run');await page.waitForTimeout(160);await click('pause');await wait('state','已暂停');await click('reset');await wait('ledInfo','0xFE');
 await load(3);await wait('ledInfo','0xFF');await page.keyboard.press('1');await wait('cycles','5,000,000');await wait('ledInfo','0xFE');
 await load(5);await wait('hz','1000 Hz');await wait('cycles','250,000');
 await load(6);await click('send');await wait('console','A');await wait('ledInfo','0xBE');
 await page.check('#hex');await page.fill('#tx','00 FF 55 AA');await click('send');await wait('console','41 00 FF 55 AA');await wait('ledInfo','0x55');
 const download=page.waitForEvent('download');await click('save');
 const file=fs.readFileSync(await (await download).path(),'utf8');assert(file.includes('uart_tx')&&file.includes('uart_rx')&&file.includes('$enddefinitions'));
 await page.setInputFiles('#pick','site/samples/lesson002.vo');await wait('filename','lesson002.vo');
 assert.equal(await page.inputValue('#target'),'');assert(await page.isDisabled('#check'));assert(await page.isEnabled('#step'));
 await page.selectOption('#target','3');await click('check');await wait('report','未通过');
 assert.equal(await txt('cycles'),'0');assert(await page.isEnabled('#step'));
 await page.setInputFiles('#pick',{name:'wrong.sof',mimeType:'application/octet-stream',buffer:Buffer.from('abc')});
 await wait('alert','.vo');assert.equal(await txt('filename'),'lesson002.vo');
 await page.selectOption('#interval','1');await page.waitForTimeout(80);await advance(10);await wait('cursor','11 / 512');
 await page.setInputFiles('#pick',{name:'invalid.vo',mimeType:'text/plain',buffer:Buffer.from('bad')});await page.waitForSelector('#alert');assert.equal(await txt('filename'),'lesson002.vo');
 await click('step');await wait('cycles','11');
 const wave=page.waitForEvent('download');await click('save');
 const dump=fs.readFileSync(await (await wave).path(),'utf8');
 assert.deepEqual([...dump.matchAll(/^#(\d+)$/gm)].map(m=>Number(m[1])),Array.from({length:12},(_,i)=>20*i));
 assert.deepEqual(errors,[]);
 console.log('PASS',offline?'offline':'served');
 }catch(e){console.log(errors,await txt('alert'),await txt('filename'),await txt('bits'),await txt('cycles'));await page.screenshot({path:'failure.png'});throw e}
 await page.close();
}
}finally{await b.close()}
