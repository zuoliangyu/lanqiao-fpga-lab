import {makeFast} from '../site/fast.js';
import {circuit} from '../site/engine.js';
import {Instruments} from '../site/instruments.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
function demo(name){
  const model=circuit(fs.readFileSync('site/samples/'+name+'.vo','utf8'),makeFast);
  const i=new Instruments(model);
  const count=clocks=>i.advance(clocks);
  const key=(idx,n=600000,release=600000)=>{
    const pin='key_in['+(idx-1)+']';
    model.set(pin,0);count(n);model.set(pin,1);count(release)
  };
  const read=()=>i.read().digits.map(m=>{
    let j=[63,6,91,79,102,109,125,7,127,111,119,124,57,94,121,113].indexOf(m&127);
    return j===-1?'_':j.toString(16)
  }).join('');
  return {model,i,count,key,read};
}
const a=demo('P001');
a.count(900000);a.key(1);console.log(a.read());assert.equal(a.read().slice(-4),'0001');
a.key(3);a.key(1);assert.equal(a.read().slice(-4),'0011');a.key(4);
a.key(1,37500000);console.log('P001 held',a.read());assert.equal(a.read().slice(-4),'0040');
const b=demo('P002');b.count(900000);b.key(1);b.key(2);b.count(50000000);
console.log('P002',b.read());assert.equal(b.read(),'20000060');
const c=demo('T001');c.i.setADC(127);c.count(900000);c.key(1,1000000,1000000);assert.equal(c.model.pin('led[0]'),0);
c.i.setADC(128);c.count(900000);c.key(1,1000000,1000000);console.log('T001 LOAD',c.read());assert.equal(c.model.pin('led[1]'),0);
c.key(3,1000000,1000000);assert.equal(c.model.pin('pulse_out'),0);
const d=demo('T002');d.i.setADC(51);d.count(1000000);d.key(1,1100000,1100000);d.key(3,1100000,1100000);console.log('T002 play',d.read());assert.equal(d.model.pin('led[1]'),0);
let high=0;for(let z=0;z<50000;z++){d.count(1);high+=d.model.pin('pulse_out')}
console.log('T002 high clocks',high);assert(Math.abs(high-10000)<=1);
d.key(3,1100000,1100000);assert.equal(d.model.pin('led[0]'),0)
