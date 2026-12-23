import {circuit} from '../site/engine.js';
import {makeFast} from '../site/fast.js';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
for(const name of readdirSync('site/samples').filter(x=>x.endsWith('.vo'))){
 const text=readFileSync('site/samples/'+name,'utf8');
 const normal=circuit(text),fast=circuit(text,makeFast);
 for(let i=0;i<22;i++){
   for(let pin of normal.info.inputs)if(pin!=='clk'){
     const v=pin==='rst_n'?+(i!==10):+(i%3===0);
     normal.set(pin,v);fast.set(pin,v)
   }
   const n=i%4===0?1:201+i;
   normal.advance(n);fast.advance(n);assert.deepEqual(fast.read(),normal.read(),name+' '+i);
 }
 fast.reset();let t=performance.now();fast.advance(100000);
 console.log(name,fast.info.ff,((performance.now()-t)).toFixed(1)+' ms')
}
