import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read=name=>fs.readFileSync('site/'+name,'utf8').trim();
const bundle=names=>names.map(name=>read(name).replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
const worker=bundle(['engine.js','fast.js','devices.js','instruments.js','board.js','wiring.js','check.js','worker.js']);
const {sampleFile}=await import('../site/course.js');
const data=Object.fromEntries(Array.from({length:18},(_,i)=>[i+1,read('samples/'+sampleFile(i+1))]));
const app=bundle(['board.js','wiring.js','settings.js','course.js','trace.js','app.js']).replace('const lessons=', 'const samples=')
 .replace(/function workerFactory\(\)[\s\S]*?async function openNet/,()=>`
 const WORKER_URL=URL.createObjectURL(new Blob([${JSON.stringify(worker)}],{type:'text/javascript'}));
 const EXAMPLES=${JSON.stringify(data)};
 function workerFactory(){return new Worker(WORKER_URL)}
 async function example(no){return EXAMPLES[no]}
 async function openNet`);
if(app.includes('import.meta')||!app.includes('WORKER_URL'))throw Error('离线打包不完整');
const html=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
 .replace('<script type="module" src="app.js"></script>',()=>'<script type="module">'+app.replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync('CT137A-离线实验台.html',html);
