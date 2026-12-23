import {setupPanel} from './settings.js';
import {lessons as samples,lessonId,sampleFile,groupOf,controller} from './course.js';
import {paint,toVCD} from './trace.js';

const $=id=>document.getElementById(id);
const num=n=>n.toLocaleString('en-US');
const byte=v=>v.toString(16).padStart(2,'0').toUpperCase();
const binary=v=>v.toString(2).padStart(8,'0');
const limits=[1,2,10,25,100,250,500,1000,1250,5000,25000,50000,100000,250000,500000,2500000];
let current,frame,token=0,cursorX=null,audio,osc,gain,listen=false;
function tell(msg=''){$('alert').textContent=msg;$('alert').hidden=!msg}
const send=(op,fields={})=>current?.postMessage({op,...fields});
const step=n=>send('step',{n});
const hardware=controller($,send,step,byte);
let activeNo=0;
const groups=['基础模块','考点精讲','历届真题'].map(name=>{
  const g=document.createElement('optgroup');g.label=name;$('samples').append(g);return g
});
for(const [i,[label]] of samples.entries())groups[groupOf(i+1)].append(new Option(lessonId(i+1)+'　'+label,i+1));
$('samples').onchange=()=>openNet(Number($('samples').value));
let activeText='',checkJob,activeMapping=[];
const updateSetup=setupPanel($,send,mapping=>openNet(activeNo,null,{mapping,name:$('filename').textContent,text:activeText}));
for(const [i,a] of samples.entries())$('target').add(new Option(lessonId(i+1)+' '+a[0],i+1));
function cancelCheck(){
  if(checkJob){clearTimeout(checkJob.timeout);checkJob.terminate();checkJob=null}
  $('check').textContent='本课自检';$('report').textContent='';$('report').className=''
}
$('target').onchange=()=>{cancelCheck();$('check').disabled=!$('target').value};
$('check').onclick=()=>{
  if(checkJob){cancelCheck();return}
  const job=checkJob=workerFactory();
  $('check').textContent='取消自检';$('report').textContent='独立副本验证中…';$('report').className='';
  function finish(error,result){
    if(job!==checkJob)return;
    cancelCheck();$('report').className=error?'fail':'ok';
    $('report').textContent=error?'未通过 · '+error:'通过 · '+result
  }
  job.timeout=setTimeout(()=>finish('验证超时'),60000);
  job.onmessage=e=>finish(e.data.error,e.data.result);
  job.onerror=e=>finish(e.message);
  job.postMessage({op:'check',text:activeText,mapping:activeMapping,lesson:Number($('target').value)})
};
const lamps=Array.from({length:8},(_,i)=>{
  const lamp=document.createElement('div');lamp.className='lamp';lamp.innerHTML='<i></i>LD'+(i+1);
  $('leds').append(lamp);return lamp
});
/* Seven-segment paths from lanqiao-mcu-lab
MIT License

Copyright (c) 2026 lanqiao-mcu-lab contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const paths=[
  'M13 4 H43 L48 9 L42 14 H14 L8 9Z', 'M45 15 L50 10 L54 15 L50 43 L44 48 L40 43Z',
  'M44 52 L49 47 L52 52 L48 80 L42 85 L38 80Z', 'M10 82 H37 L42 87 L36 92 H8 L3 87Z',
  'M5 52 L10 47 L14 52 L10 80 L5 85 L1 80Z', 'M9 15 L14 10 L18 15 L14 43 L9 48 L5 43Z',
  'M13 43 H39 L44 48 L38 53 H12 L7 48Z',
];
const digits=Array.from({length:8},()=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 64 100');
  svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<g>'+paths.map(p=>'<path d="'+p+'"/>').join('')+'<circle cx="58" cy="87" r="4"/></g>';
  $('display').append(svg);
  return Array.from(svg.firstChild.children)
});
for(const n of limits)$('interval').add(new Option(num(n)+' 拍',n));
function audioLevel(){
  if(gain)gain.gain.setTargetAtTime(listen&&frame?.instrument.hz > 0 ? 0.042 : 0,audio.currentTime,.012);
  if(osc&&frame?.instrument.hz)osc.frequency.setTargetAtTime(Math.min(16000,frame.instrument.hz),audio.currentTime,.01);
  $('listen').textContent=listen?'关闭试听':'开启试听'
}
$('listen').onclick=async()=>{
  try{
    if(!audio){audio=new AudioContext();osc=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;osc.connect(gain).connect(audio.destination);osc.start()}
    await audio.resume();listen=!listen;audioLevel()
  }catch{tell('此浏览器没有启用 Web Audio，仍可查看频率。')}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden){listen=false;audioLevel()}});
function configure(info,name,no){
  const {lut,ff}=info;

  activeNo=no;$('samples').value=no;
  document.querySelector('.guide').hidden=false;
  $('filename').textContent=name;
  $('stats').textContent=lut+' LUT　·　'+ff+' 触发器'+(info.ram?' · '+info.ram+' RAM':'');
  $('title').textContent=no?samples[no-1][1]:'本地导入';
  $('guide').textContent=no?samples[no-1][2]:'可直接仿真。如需自检，在此选择对照课程，再点顶栏“本课自检”。';
  hardware.attach(info,no);

  $('hex').checked=false;$('pending').textContent='';
  listen=false;audioLevel()
}
function clearStatus(f){
  $('state').textContent=f.mode==='run'?'运行中':f.mode?'推进中':!f.info.timed?'已求值':f.cycles?'已暂停':'已就绪';
  $('state').classList.toggle('live',!!f.mode)
}
function consoleText(){
  if(!frame)return;
  const a=frame.instrument,txt=$('hex').checked?Array.from(a.rx,c=>byte(c.charCodeAt(0))).join(' '):a.rx.replace(/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,c=>'⟨'+byte(c.charCodeAt(0))+'⟩');
  const log=$('console');if(log.textContent!==(txt||'等待回显…')){log.textContent=txt||'等待回显…';log.scrollTop=log.scrollHeight}
  $('pending').textContent='接收 '+a.rx.length+' B'+(a.pending?' · 待发 '+a.pending:'')
}
function draw(){if(frame)$('cursor').textContent=paint($('chart'),frame,cursorX)}
function update(f){
  frame=f;const {pins,cycles,info,instrument,mode}=f,busy=!!mode;
  clearStatus(f);
  updateSetup(f);
  $('chart').title=f.channels.join('\n');
  for(let el of [$('run'),$('go'),$('step'),$('amount'),...document.querySelectorAll('[data-ms]')])el.disabled=!info.timed||busy;
  $('reset').disabled=false;$('pause').disabled=!busy;
  hardware.update(f);
  $('cycles').textContent=num(cycles);
  $('elapsed').textContent=cycles<50&&cycles?cycles*20+' ns':Number((cycles/50000).toFixed(5))+' ms';
  $('speed').textContent=f.rate>0?f.rate.toFixed(2)+' MHz':'—';
  $('remaining').textContent=f.remaining?'余 '+num(f.remaining)+' 拍':'';
  const bus=name=>lamps.reduce((v,_,i)=>v|((pins[name+'['+i+']']||0)<<i),0);
  const connected='wela[0]' in pins && 'dula[0]' in pins;
  digits.forEach((els,i)=>els.forEach((el,j)=>el.classList.toggle('lit',connected&&!!(instrument.digits[i]&(1<<j)))));
  $('value').textContent=connected?'8 位 · 低电平有效':'8 位 · 未接入';
  const note=connected?'wela '+binary(bus('wela'))+'　dula '+binary(bus('dula')):'数码管未接入';
  $('display').title=note;
  $('display').setAttribute('aria-label',note);
  {
    lamps.forEach((l,i)=>{
      const v=pins['led['+i+']']??pins['ld'+(i+1)];
      l.className='lamp'+(v===undefined?' na':v?'':' on');

    });
    $('ledInfo').textContent='led[0]' in pins?'led[7:0]　'+binary(bus('led'))+'　0x'+byte(bus('led')):'ld1' in pins?'ld1 = '+pins.ld1:'无 LED 端口';

  }
  if(info.outputs.includes('buzz')){$('hz').textContent=instrument.hz?Math.round(instrument.hz)+' Hz':'未检测到周期';audioLevel()}
  if(info.inputs.includes('uart_rx'))consoleText();
  $('interval').value=f.stride;$('interval').disabled=!info.timed;
  $('trigger').disabled=!info.timed;$('trigger').value=f.edge;
  $('traceNote').textContent=f.freeze?'波形已冻结 · 清空可重新触发':f.edge?'首通道边沿捕获中':info.timed?(f.stride===1?'逐拍采样 · 上升沿后电平':'间隔 '+Number((f.stride/50).toFixed(3))+' µs · 采样波形'):'静态输出 · 无时钟沿';
  draw()
}
function workerFactory(){return new Worker(new URL('./worker.js',import.meta.url),{type:'module'})}
async function example(no){
  const response=await fetch('samples/'+sampleFile(no));
  if(!response.ok)throw Error('找不到示例文件');return response.text()
}
async function openNet(no,file,reload){
  const seq=++token;
  if(current)send('stop');
  tell('');$('state').textContent='载入中';listen=false;audioLevel();
  let candidate;
  function fail(msg){
    candidate?.terminate();
    if(seq!==token)return;
    $('samples').value=activeNo;tell(msg);if(frame)clearStatus(frame);else $('state').textContent='等待程序'
  }
  try{
    if(file?.size>8000000)throw Error('文件超过 8 MB，请选择更小的 .vo 功能网表。');
    if(file&&!/\.vo$/i.test(file.name))throw Error('请上传 Quartus 导出的 .vo 功能网表，不支持 .v 源码或 .sof、.pof 下载文件。');
    const text=reload?reload.text:file?await file.text():await example(no);
    if(seq!==token)return;
    candidate=workerFactory();
    let timer=setTimeout(()=>fail('解析超时，请检查网表规模和导出格式。'),8000);
    candidate.onerror=e=>{clearTimeout(timer);fail(e.message||'无法初始化仿真线程。请使用离线版 HTML，或通过本地服务打开。')};
    candidate.onmessage=({data})=>{
      clearTimeout(timer);
      if(candidate===current){if(data.error)tell(data.error);else update(data);return}
      if(seq!==token){candidate.terminate();return}
      if(data.error){fail('未载入新文件。'+data.error);return}
      current?.terminate();current=candidate;
      cancelCheck();activeText=text;$('check').disabled=!no;
      $('target').hidden=!!no;$('target').value=no||'';
      activeMapping=reload?.mapping||[];data.mapping=activeMapping;
      configure(data.info,reload?reload.name:file?file.name:sampleFile(no),no);
      update(data);
      if(reload)return;
      if(no===4)step(400000);if(no===5)step(250000);
      if(no>=7)step(no===14?2100000:800000)
    };
    candidate.postMessage({op:'load',text,mapping:reload?.mapping})
  }catch(e){fail(e.message)}
}
$('demo').onclick=()=>openNet(4);
$('load').onclick=()=>$('pick').click();
$('pick').onchange=e=>{let f=e.target.files[0];if(f)openNet(0,f);e.target.value=''};
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drop')};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drop')};
document.ondrop=e=>{e.preventDefault();document.body.classList.remove('drop');const f=e.dataTransfer.files[0];if(f)openNet(0,f)};
$('run').onclick=()=>send('run');$('pause').onclick=()=>send('stop');$('reset').onclick=()=>{listen=false;audioLevel();send('reset');tell('')};
$('step').onclick=()=>step(1);
$('go').onclick=()=>{tell('');step(Number($('amount').value))};
$('amount').onkeydown=e=>{if(e.key==='Enter')$('go').click()};
for(let el of document.querySelectorAll('[data-ms]'))el.onclick=()=>step(+el.dataset.ms*50000);

$('serial').onsubmit=e=>{
  e.preventDefault();tell('');let text=$('tx').value;
  if($('hex').checked){
    text=text.replace(/\s/g,'');
    if(!/^(?:[\da-f]{2})+$/i.test(text))return tell('HEX 格式需要成对的十六进制字符，例如 41 55 AA。');
    text=text.match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join('')
  }
  if(text)send('send',{text})
};
$('hex').onchange=()=>{
  let x=$('tx').value;
  if($('hex').checked)$('tx').value=Array.from(x,c=>byte(c.charCodeAt(0))).join(' ').slice(0,95);
  else $('tx').value=/^(?:[\da-f]{2}\s*)+$/i.test(x)?x.match(/[\da-f]{2}/ig).map(h=>String.fromCharCode(parseInt(h,16))).join(''):'';
  $('tx').maxLength=$('hex').checked?95:32;consoleText()
};
$('clear').onclick=()=>send('clear');$('wipe').onclick=()=>send('wipe');

$('hold').addEventListener('change',()=>{if(frame)hardware.update(frame)});
$('trigger').onchange=()=>send('trigger',{edge:$('trigger').value});
$('bank').onchange=()=>send('bank',{bank:$('bank').value});
$('interval').onchange=()=>send('stride',{n:+$('interval').value});
$('save').onclick=()=>{
  if(!frame)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([toVCD(frame)],{type:'text/plain'}));
  a.download='CT137A-'+frame.cycles+'.vcd';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
};
$('chart').onpointermove=e=>{cursorX=e.offsetX;draw()};$('chart').onpointerleave=()=>{cursorX=null;draw()};
new ResizeObserver(draw).observe($('chart'));
$('help').onclick=()=>$('manual').showModal();
$('interval').value='1250';
