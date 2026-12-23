import {board} from './board.js';

export const lessons=[
 ['第一盏灯','检查输出极性','LD1 接 led[0]，低电平点亮。输出为常量，载入后直接看结果。'],
 ['流水灯','验证换位时刻','先推进 12,499,999 拍，再单步一次。观察亮点是否从 LD1 移到 LD2。'],
 ['按键消抖','观察三次采样','连续点按三次 S1。灯组应依次显示 1、2、3 的二进制值。保持按下只加一次。'],
 ['数码管扫描','观察位选信号','每 1 ms 选通一位。载入示例后自动推进 8 ms，观察下方八路信号如何轮流拉低。'],
 ['蜂鸣器','测量音调与节拍','每秒的前 100 ms 输出 1 kHz，LD1 同时点亮。载入后先推进 5 ms。'],
 ['串口回显','发送一个字节','发送 A 或十六进制 41。回显应相同，LD1 和 LD7 同时点亮。'],
 ['ADC 采样','读电位器 RV1','拖动滑块或输入 0～255，点击采样。观察最右三位和 LD1 错误灯，再切到 I²C 波形。'],
 ['DAC 输出','写入 DAC5571','点按 S1，目标依次为 064、128、192、255、000。对比 TP1 的理想电压。'],
 ['EEPROM','断电前后怎么判断','S1 修改，S2 保存。观察 F0 与 LD3，先试不保存就复位，再试保存后复位。复位后推进 10 ms 重读。'],
 ['实时时钟','读取 DS1302','设置时间后点复位，再推进 10 ms 重读。或持续运行，约每 200 ms 采集一次。'],
 ['五页综合实验','追踪一次切页','S1 轮换欢迎、ADC、存储、时间、校时。S2 选位置，S3/S4 加减，离页提交。串口试发 hello。'],
 ['长按与连发','步长和重复计数','S1 加、S2 减、S3 切换步长、S4 清零。选 750 ms 按 S1，观察 500 ms 后的连加。'],
 ['PWM 与测频','观察 LD1 波形','S1 改占空比，S2 切 1 / 2 kHz，S3 启停。下方选 LED 总线。左四位需完整 1 秒仿真时间才更新。'],
 ['ADC 滤波','比较单点与平均值','默认每 16 个样本更新均值。改 RV1 后多推进几次，观察毫伏值和 LD2。S1 切换单点模式。'],
 ['外扩 SRAM','写入并读回','S1 地址加一，S2 数据加一。S3 写后读回，S4 仅读。先在地址 0 写 A5，再访问地址 1。'],
 ['SPI Flash','读取器件 ID','S1 读取 EF 40 18，S2 读取 FFF000 的四个测试字节。课程工程默认禁止写入。'],
 ['串行工序控制器','试验 127 与 128','ADC ≥ 128 才能按 S1 启动。S2 调整 N，S3 暂停。检测阶段 ADC < 32 则报警，S4 复位故障。'],
 ['可编程脉冲','录入与播放','调 RV1 设占空比，S2 选时长，S1 保存。S3 单次、S4 循环；同键停止。切到 P73 查脉宽。']
];
export const lessonId=n=>n<12?String(n).padStart(3,'0'):n<17?'P00'+(n-11):'T00'+(n-16);
export const sampleFile=n=>(n<12?'lesson':'')+lessonId(n)+'.vo';
export const groupOf=n=>n<12?0:n<17?1:2;
export function controller($,send,step,byte){
  let parts,showMeter=false;
  const keys=Array.from({length:4},(_,i)=>{
    const k=document.createElement('button');
    k.id='s'+(i+1);k.innerHTML='<b>S'+(i+1)+'</b><small>PIN_'+(88+i)+'</small>';
    k.onclick=()=>$('hold').checked?send('key',{index:i}):send('pulse',{index:i,ms:Number($('duration').value)});
    k.disabled=true;$('keypad').append(k);return k
  });
  document.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||$('manual').open||e.target.closest('input,select,textarea'))return;
    if(/^[1-4]$/.test(e.key))keys[Number(e.key)-1].click()
  });
  const cells=Array.from({length:256},(_,i)=>{
    if(i%16===0){const b=document.createElement('b');b.textContent=byte(i);$('eeprom').append(b)}
    const c=document.createElement('span');c.textContent='FF';c.title='0x'+byte(i);$('eeprom').append(c);return c
  });
  const faultControls=document.querySelectorAll('[data-addr]');
  $('hold').onchange=()=>{if(!$('hold').checked)send('release')};
  for(const e of faultControls)e.onchange=()=>send('disconnect',{addr:Number(e.dataset.addr),value:e.checked});
  $('adc').oninput=()=>{const value=+$('adc').value;$('adcNum').value=value;send('adc',{value})};
  $('adcNum').onchange=()=>{
    if(!$('adcNum').value||!$('adcNum').validity.valid){$('adcNum').value=$('adc').value;return}
    $('adc').value=$('adcNum').value;$('adc').oninput()
  };
  $('applyADC').onclick=()=>step(500000);
  $('setTime').onclick=()=>{const s=$('rtc').value;send('rtc',{value:s.length===5?s+':00':s})};
  function attach(info,no){
    parts=info?board(info):{groups:{},keys:[],led:[]};
    const {display,groups,iic,rtc,tone,uart}=parts;
    $('empty').hidden=!!display;$('display').hidden=!display;$('bits').hidden=!display;
    if(info&&!display)$('empty').innerHTML='<strong>当前网表未连接数码管</strong><p>可在下方查看 LED，或在右栏观察端口电平</p>';
    $('value').textContent=display?'扫描中':'COM1–COM8';
    const options=Object.entries(groups).map(([v,o])=>new Option(o.label,v));
    $('bank').replaceChildren(...(options.length?options:[new Option('未接入','')]));
    $('bank').disabled=options.length<2;
    $('trigger').value='';$('interval').value=1250;
    const disable=(ids,on)=>{for(const id of ids)$(id).disabled=!on};
    disable(['amount','go','step','run','interval','trigger'],info?.ff);
    disable(['save','wipe'],info);
    disable(['listen'],tone);
    disable(['tx','send','hex','clear'],uart);
    disable(['adc','adcNum','applyADC'],iic);
    disable(['setTime','rtc'],rtc);
    disable(['hold','duration'],parts.keys.length);
    for(const b of document.querySelectorAll('[data-ms]'))b.disabled=!info?.ff;
    for(const e of faultControls){e.checked=false;e.disabled=!iic}
    $('faults').open=false;$('hold').checked=false;
    $('duration').value=no>=12&&no<=16?12:no>16?25:50;
    showMeter=no===13;
    $('tx').value=uart?(no===11?'hello':'A'):'';$('tx').maxLength=32;
    $('baud').textContent=uart?'115200 · 8N1':'未配置';
    $('console').textContent=uart?'等待回显…':'等待 UART 输出…';
    $('rtc').value='12:34:56';$('adcNum').value=$('adc').value='128';
    $('adcValue').textContent=$('iicStats').textContent='未接入';
    $('time').textContent='—:—:—';
    $('ramValue').textContent=$('cmd').textContent=$('dac').textContent=$('hz').textContent='—';
    $('flashValue').textContent=$('writes').textContent='';
    $('amount').value=!info?1:no===13?50000000:no===12?37500000:display?400000:parts.keys.length?1500001:uart?12500:tone?250000:12499999;
    for(const c of cells){c.textContent='FF';c.className=''}
  }
  function update(f){
    const {mode,held,probe,instrument:{devices:d}}=f;
    const busy=!!mode;
    keys.forEach((k,i)=>{
      k.disabled=!parts.keys[i]||(busy&&(mode!=='run'||f.remaining>0));
      k.setAttribute('aria-pressed',String(!!(held&(1<<i))))
    });
    $('hold').disabled=!parts.keys.length||(busy&&f.remaining>0);
    $('duration').disabled=!parts.keys.length||(busy&&mode!=='run')||$('hold').checked;
    $('applyADC').disabled=!parts.iic||busy;
    $('send').disabled=!parts.uart||(busy&&mode!=='run');
    if(parts.iic){
      $('adcValue').textContent=d.adc+' / 255';
      if(document.activeElement!==$('adcNum'))$('adcNum').value=d.adc;
      if(document.activeElement!==$('adc'))$('adc').value=d.adc;
      $('dac').textContent=d.dac+' · '+(d.dac*3.3/256).toFixed(3)+' V（理想）';
      $('iicStats').textContent='总线读 '+d.i2c.reads+' / 写 '+d.i2c.writes;
      d.eeprom.forEach((value,i)=>{
        if(cells[i].textContent!==byte(value)){cells[i].textContent=byte(value);cells[i].className=value===255?'':'used'}
      })
    }
    if(parts.rtc)$('time').textContent=d.rtc;
    if(d.sram){
      $('writes').textContent=d.sram.writes+' 次写入';
      $('ramValue').textContent='地址 '+byte(d.sram.addr).padStart(5,'0')+'　数据 '+byte(d.sram.data)
    }
    if(d.flash){
      $('cmd').textContent='命令 '+byte(d.flash.cmd);
      $('flashValue').textContent='ID '+d.flash.id+'　·　FFF000 测试值 '+d.flash.data
    }
    $('pulseName').textContent=parts.pulse?'P73 脉冲输出':showMeter?'LD1 低有效':'脉冲输出';
    $('meter').textContent=probe&&(parts.pulse||probe.hz||showMeter)?
      (probe.hz?Math.round(probe.hz)+' Hz　':'')+(probe.duty==null?'等待完整周期':probe.duty.toFixed(1)+' %'):'—';
  }
  attach(null,0);
  return {attach,update}
}
