import {createRequire} from 'node:module';
import {sampleFile} from '../site/course.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
const p=await b.newPage();await p.goto('http://127.0.0.1:8138');
for(let n of [4,9,11,14,18]){
 if(n!==4){
   await p.locator('#categories button').nth(n<12?0:n<17?1:2).click();
   await p.locator('#samples button').nth(n-1).click();
   await p.waitForFunction(name=>document.getElementById('filename').textContent===name,sampleFile(n));
 }
 await p.waitForFunction(()=>document.getElementById('state').textContent==='已暂停');
 for(const [width,height] of [[1280,720],[1366,768],[1440,900],[1920,1080]]){
   await p.setViewportSize({width,height});
   const size=await p.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,Math.round(document.querySelector('#chart').getBoundingClientRect().bottom),Math.round(document.querySelector('.board').getBoundingClientRect().height)]);
   console.log(n,width,height,...size)
   if(width===1280&&n===11)await p.screenshot({path:'compact.png',fullPage:true})
 }
}
}finally{await b.close()}
