import {wireModel,Stimuli} from './wiring.js';
import {selfCheck} from './check.js';
import {circuit} from './engine.js';
import {makeFast} from './fast.js';
import {board} from './board.js';
import {Instruments} from './instruments.js';

let raw,stim,signalSet,custom=[],first=true;
let model,io,parts,memory,channels,bank,stride,nextSample,timeline,held,mode,queue,pendingTimer;
let baseline,begun,lastUpdate,rate=0,probe,edge,freeze,postTrigger;
function init(text,mapping){
  raw=circuit(text,makeFast);
  model=wireModel(raw,mapping);
  signalSet=new Set([...raw.info.inputs,...raw.info.outputs,...raw.catalog.internal]);
  signalSet.delete(raw.info.clock);
  parts=board(model.info);
  memory={disconnected:new Set()};
  bank=Object.keys(parts.groups)[0];
  channels=parts.groups[bank].signals;
  stride=parts.groups[bank].stride;
  reset()
}
function sample(){
  if(freeze)return;
  const word=channels.reduce((w,p,i)=>w|((bank==='custom'?raw:model).pin(p)<<i),0);
  if(timeline.at(-1)?.[0]===io.time)timeline.pop();
  if(edge&&timeline.length&&postTrigger<0){
    const before=timeline.at(-1)[1]&1,after=word&1;
    if(after!==before&&after===Number(edge==='rise'))postTrigger=365;
  }
  timeline.push([io.time,word]);
  if(timeline.length>1024)timeline=timeline.slice(-512);
  if(postTrigger>=0&&postTrigger--===0)freeze=true
}
function clearTrace(trigger=''){
  edge=trigger;postTrigger=-1;freeze=false;timeline=[];sample();nextSample=io.time+stride;
}
function reset(){
  clearTimeout(pendingTimer);pendingTimer=null;
  model.reset();stim=new Stimuli(model);io=new Instruments(model,memory);
  held=0;mode='';queue=[];rate=0;
  parts.keys.forEach(pin=>model.set(pin,1));
  const pin=parts.pulse?'pulse_out':parts.led.includes('led[0]')&&parts.display?'led[0]':null;
  probe=pin?{pin,prev:0,rise:null,fall:null,hz:0,duty:null,next:0}:null;
  clearTrace();publish()
}
function publish(){
  lastUpdate=performance.now();
  const rows=timeline.slice(-512);
  self.postMessage({catalog:first?raw.catalog:undefined,stimuli:[...stim.active],info:model.info,pins:model.read(),instrument:io.read(),cycles:io.time,mode,held,channels,stride,rows,rate,bank,edge,freeze,probe,
    remaining:queue.reduce((s,x)=>s+x[0],0)});first=false;
}
function setKeys(mask){
  parts.keys.forEach((pin,i)=>model.set(pin,1-((mask>>i)&1)));
  held=mask;sample()
}
function measure(){
  const t=io.time,p=probe,b=model.pin(p.pin)^(p.pin==='led[0]'?1:0);
  if(b!==p.prev){
    if(b){
      if(p.rise!==null&&p.fall>p.rise){
        p.hz=50000000/(t-p.rise);p.duty=100*(p.fall-p.rise)/(t-p.rise);
      }
      p.rise=t;
    }else p.fall=t;
    p.prev=b
  }
  if(t-(p.rise??0)>150000){p.hz=0;p.duty=b*100;p.rise=null}
  p.next=t+100
}
function advance(n){
  const end=io.time+n;
  if(!edge&&nextSample+512*stride<=end)nextSample+=Math.floor((end-nextSample)/stride-511)*stride;
  while(io.time<end){
    const until=Math.min(end,stim.next,freeze?Infinity:nextSample,probe?probe.next:Infinity);
    io.advance(until-io.time);
    if(io.time===stim.next)stim.edge(io.time);
    if(io.time===nextSample){sample();nextSample+=stride}
    if(probe&&io.time===probe.next)measure()
  }
}
function stop(){
  const release=mode==='pulse'||(mode==='run'&&queue.length>0);
  mode='';queue=[];clearTimeout(pendingTimer);pendingTimer=null;
  if(release)setKeys(0);
  sample();publish()
}
function tick(){
  pendingTimer=null;
  if(!mode)return;
  const start=performance.now();
  try{
    do {
      let n=stride<25&&edge&&!freeze?1024:20000;
      if(queue.length){
        let job=queue[0];if(job[1]!==undefined&&held!==job[1])setKeys(job[1]);
        n=Math.min(n,job[0]);job[0]-=n;if(!job[0])queue.shift();
      }
      advance(n);
      const now=performance.now();
      if(now-begun>5)rate=(io.time-baseline)/(now-begun)/1000;
      if(mode!=='run'&&!queue.length){stop();return}
    }while(performance.now()-start<22);
    if(performance.now()-lastUpdate>=80)publish();
    pendingTimer=setTimeout(tick,0);
  }catch(e){stop();self.postMessage({error:e.message})}
}
function begin(kind,jobs){
  if(mode||!model.info.timed)return;
  queue=jobs;mode=kind;baseline=io.time;begun=performance.now();rate=0;
  publish();pendingTimer=setTimeout(tick,0)
}
self.onmessage=({data:m})=>{
  try{
    switch(m.op){
      case 'check':self.postMessage({result:selfCheck(m.text,m.lesson,m.mapping)});break;
      case 'load':init(m.text,m.mapping);break;
      case 'stim':
        stim.apply(m.pin,m.kind,m.width,io.time);sample();publish();break;
      case 'signals': {
        const list=m.signals;
        if(!Array.isArray(list)||!list.length||list.length>9||new Set(list).size!==list.length||list.some(p=>!signalSet.has(p)))
          throw Error('请选择 1～9 个可观察信号');
        custom=list;bank='custom';channels=custom;stride=1;clearTrace();publish();break;
      }
      case 'reset':reset();break;
      case 'stop':stop();break;
      case 'run':begin('run',[]);break;
      case 'step':
        if(!Number.isSafeInteger(m.n)||m.n<1||m.n>1e8)throw Error('拍数范围是 1 到 100,000,000。');
        begin('step',[[m.n]]);break;
      case 'pulse': {
        if(held||queue.length||(mode&&mode!=='run'))return;
        const n=m.ms*50000;
        if(!parts.keys[m.index]||!Number.isSafeInteger(n)||n<50000||n>1e8)throw Error('请选择可用按键和按下时长。');
        const jobs=[[n,1<<m.index],[Math.min(n,2500000),0]];
        if(mode==='run'){queue=jobs;publish()}else begin('pulse',jobs);
        break;
      }
      case 'release':if(mode!=='pulse')setKeys(0);publish();break;
      case 'key':
        if(!queue.length&&parts.keys[m.index])setKeys(held^(1<<m.index));
        publish();break;
      case 'disconnect':if(m.value)memory.disconnected.add(m.addr);else memory.disconnected.delete(m.addr);publish();break;
      case 'adc':io.setADC(m.value);publish();break;
      case 'rtc':io.setRTC(m.value);publish();break;
      case 'send':
        if(io.read().pending>256)throw Error('串口队列已满，请等待发送完成。');
        io.send(m.text);sample();
        if(!mode)begin('send',[[Math.max(12500,(io.read().pending+2)*4800)+(parts.display?650000:0)]]);
        else publish();
        break;
      case 'clear':io.clear();publish();break;
      case 'stride':
        if(!Number.isSafeInteger(m.n)||m.n<1||m.n>2500000)throw Error('无效采样间隔');
        stride=m.n;clearTrace(edge);publish();break;
      case 'bank': {
        const group=m.bank==='custom'&&custom.length?{signals:custom,stride:1}:parts.groups[m.bank];
        if(!group)throw Error('此网表没有对应的信号');
        channels=group.signals;bank=m.bank;stride=group.stride;clearTrace();publish();break;
      }
      case 'trigger':clearTrace(m.edge);publish();break;
      case 'wipe':clearTrace(edge);publish();break;
    }
  }catch(e){self.postMessage({error:e.message})}
};
