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
  let parts,keys=[],showMeter=false;
  for(let a=0;a<256;a+=16)$('address').add(new Option('0x'+byte(a),a));
  const pulse=i=>send('pulse',{index:i,ms:Number($('duration').value)});
  $('pulse').onclick=()=>pulse(0);
  $('hold').onchange=()=>{if(!$('hold').checked)send('release')};
  $('adc').oninput=()=>{
    const value=+$('adc').value;$('adcNum').value=value;send('adc',{value})
  };
  $('adcNum').onchange=()=>{
    if(!$('adcNum').value||!$('adcNum').validity.valid){$('adcNum').value=$('adc').value;return}
    $('adc').value=$('adcNum').value;$('adc').oninput()
  };
  $('applyADC').onclick=()=>step(500000);
  $('setTime').onclick=()=>{
    const s=$('rtc').value;
    send('rtc',{value:s.length===5?s+':00':s});
  };
  function tab(id){
    for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.dataset.pane===id));
    for(const pane of ['analog','rtcPanel','sound','uart'])$(pane).hidden=pane!==id;
    $('external').hidden=!['analog','rtcPanel'].includes(id)
  }
  for(const b of $('tabs').children)b.onclick=()=>tab(b.dataset.pane);
  for(const e of document.querySelectorAll('[data-addr]'))e.onchange=()=>send('disconnect',{addr:Number(e.dataset.addr),value:e.checked});
  function attach(info,no){
    parts=board(info);
    const {display,led,groups,iic,rtc,ram,flash,tone,uart}=parts;
    const other=iic||rtc||ram||flash;
    $('display').hidden=!display;$('leds').hidden=!led.length;
    $('bits').parentElement.classList.toggle('dual',!!(display&&led.length));
    $('outputName').textContent=display?(led.length?'数码管与指示灯':'八位数码管'):(led.length?'LED 指示灯':'输出端口');
    $('outputHint').textContent=display?'最近 8 ms 扫描显示':'当前点亮';
    $('polarity').textContent=display?'位选、段选均低有效':'低电平点亮　·　LD1 为最低位';
    const banks=Object.entries(groups);
    $('bank').replaceChildren(...banks.map(([v,o])=>new Option(o.label,v)));
    $('bank').hidden=banks.length<2;
    const features=[parts.keys.length?'按键输入':'',tone?'蜂鸣器':'',uart?'串口终端':'',other?'外设':''].filter(Boolean);
    $('buttons').hidden=!parts.keys.length;$('standard').hidden=!!features.length;
    $('sound').hidden=!tone;$('uart').hidden=!uart;$('external').hidden=!other;
    $('analog').hidden=!iic;$('rtcPanel').hidden=!rtc;$('ramPanel').hidden=!ram;$('flashPanel').hidden=!flash;
    $('perName').textContent=features.length>1?'外设与交互':features[0]||(info.ff?'时钟实验':'组合逻辑');
    $('perTag').textContent=uart?'115200 · 8N1':parts.keys.length?'按键低有效':iic?'I²C':rtc?'DS1302':tone?'buzz':info.ff?'上升沿触发':'无时钟';
    $('faults').open=false;
    for(const e of document.querySelectorAll('[data-addr]'))e.checked=false;
    $('tabs').hidden=!(uart&&iic&&rtc&&tone);
    if(!$('tabs').hidden)tab('analog');
    $('keypad').replaceChildren();
    keys=parts.keys.map((pin,i)=>{
      const k=document.createElement('button');
      k.id='s'+(i+1);k.textContent='S'+(i+1);k.title=pin;
      k.onclick=()=>$('hold').checked?send('key',{index:i}):pulse(i);
      $('keypad').append(k);return k
    });
    showMeter=no===13;
    const suggested=no>=12&&no<=16?12:no>16?25:50;
    $('duration').value=suggested;$('hold').checked=false;
    $('pulse').hidden=keys.length!==1;
    $('address').value=no===11?0:240;$('storage').open=no===9;
    $('tx').value=no===11?'hello':'A';$('tx').maxLength=32;
    $('rtc').value='12:34:56';$('adcNum').value=$('adc').value='128';
    $('amount').value=no===13?50000000:no===12?37500000:display?400000:keys.length?1500001:uart?12500:tone?250000:12499999;
    $('experiment').hidden=!info.ff;$('experiment').textContent=display?'推进 8 ms':'推进 250 ms';
    $('experiment').onclick=()=>step(display?400000:12500000);
    $('example').textContent=!info.ff?'当前输出不依赖时钟。更换网表后可直接比较电平。':display?'一轮扫描共 400,000 拍。复位后每次只走 1 ms，观察显示变化。':'250 ms 对应 12,500,000 个时钟周期。可暂停，也可只前进一个上升沿。';
  }
  function update(f){
    const {mode,held,probe,instrument:{devices:d}}=f;
    const busy=!!mode;
    keys.forEach((k,i)=>{
      k.disabled=busy&&(mode!=='run'||f.remaining>0);
      k.setAttribute('aria-pressed',String(!!(held&(1<<i))))
    });
    $('hold').disabled=busy&&f.remaining>0;$('duration').disabled=(busy&&mode!=='run')||$('hold').checked;
    $('keyHint').textContent=$('hold').checked?'点击锁定或松开，手动推进时钟。':'按下后自动松开并推进时钟。';
    $('pulse').disabled=(busy&&(mode!=='run'||f.remaining>0))||!!held||$('hold').checked;
    $('applyADC').disabled=busy;
    if(parts.iic){
      $('adcValue').textContent=d.adc+' / 255';
      if(document.activeElement!==$('adcNum'))$('adcNum').value=d.adc;
      if(document.activeElement!==$('adc'))$('adc').value=d.adc;
      $('dac').textContent='DAC '+d.dac+' · '+(d.dac*3.3/256).toFixed(3)+' V（理想）';
      $('iicStats').textContent='· 总线读 '+d.i2c.reads+' / 写 '+d.i2c.writes;
      const at=+$('address').value;
      $('eeprom').textContent=[at,at+8].map(a=>byte(a)+'　'+d.eeprom.slice(a,a+8).map(byte).join(' ')).join('\n')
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
    $('meter').hidden=!(probe&&(parts.pulse||probe.hz||showMeter));
    if(probe)$('meter').textContent=(parts.pulse?'P73':'LD1 低有效')+'　'+(probe.hz?Math.round(probe.hz)+' Hz　':'')+
      (probe.duty==null?'等待完整周期':probe.duty.toFixed(1)+' %')+'　·　2 µs 采样';
  }
  return {attach,update}
}
