import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {sampleFile} from '../site/course.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const page=await b.newPage({viewport:{width:1440,height:900},offline:true});
page.setDefaultTimeout(15000);
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
const txt=id=>page.locator('#'+id).innerText();
const click=id=>page.click('#'+id);
const wait=async(id,value)=>page.waitForFunction(([id,value])=>document.getElementById(id).innerText.includes(value),[id,value]);
async function load(n){
 await page.selectOption('#samples',String(n));await wait('filename',sampleFile(n));
 await wait('state','已暂停');console.log(n,await txt('cycles'),await txt('speed'),await txt('value'));
 assert.equal(await page.isVisible('#alert'),false)
}
async function press(id){
 const old=await txt('cycles');
 await click(id);await page.waitForFunction(o=>document.getElementById('cycles').innerText!==o,old);await wait('state','已暂停')
}
const shot=async n=>page.screenshot({path:'lab-'+n+'.png',fullPage:true});
try{
 await page.goto(pathToFileURL(path.resolve('CT137A-离线实验台.html')).href);
 await wait('state','等待程序');
 await load(7);await click('check');await wait('report','通过 ·');assert.equal(await txt('cycles'),'800,000');
 await page.locator('#faults summary').click();await page.check('[data-addr="84"]');await press('applyADC');assert(await page.locator('#leds .lamp').first().evaluate(e=>e.classList.contains('on')));
 await page.uncheck('[data-addr="84"]');await page.fill('#adcNum','255');await page.press('#adcNum','Enter');await page.press('#adcNum','Tab');await press('applyADC');await wait('adcValue','255 / 255');
 await load(8);await press('s1');await wait('dac','64');
 await load(9);await press('s1');await press('s2');assert.equal(await page.locator('#eeprom span').nth(240).textContent(),'00');await shot(9);
 await click('reset');await wait('state','已就绪');await press('go');assert.equal(await page.locator('#eeprom span').nth(240).textContent(),'00');
 await load(10);await page.fill('#rtc','12:34:56');await click('setTime');await wait('time','12:34:56');
 await load(11);await shot('integrated');await press('send');await wait('console','world');await shot(11);
 await load(12);assert(await page.isDisabled('#tx'));assert.equal(await txt('dac'),'—');assert.equal(await txt('time'),'—:—:—');await click('run');await wait('state','运行中');await click('s1');
 await page.waitForSelector('#s1[aria-pressed=true]');await page.waitForSelector('#s1[aria-pressed=false]');await click('pause');await wait('state','已暂停');await press('s1');await page.check('#hold');await click('s2');await page.waitForSelector('#s2[aria-pressed=true]');await page.uncheck('#hold');await page.waitForSelector('#s2[aria-pressed=false]');
 await load(13);await page.selectOption('#bank','led');await page.selectOption('#trigger','rise');await page.fill('#amount','200000');await press('go');await wait('traceNote','冻结');
 await load(14);await shot(14);
 await load(15);await press('s3');await wait('writes','1 次');
 await load(16);await page.selectOption('#bank','flash');await page.selectOption('#trigger','fall');await press('s1');await wait('cmd','9F');await wait('traceNote','冻结');await shot(16);
 await load(17);await press('s1');await shot(17);
 await load(18);await press('s1');await press('s3');await wait('meter','Hz');await shot(18);
 assert.deepEqual(errors,[]);console.log('All 12 additional lessons passed');
}catch(e){console.log(errors,await txt('filename'),await txt('alert'),await txt('state'));await shot('err');throw e}
finally{await b.close()}
