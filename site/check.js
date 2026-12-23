// Independent black-box checks. All observations come from the user-selected netlist.
import { wireModel } from './wiring.js';
import { circuit } from './engine.js';
import { makeFast } from './fast.js';
import { Instruments } from './instruments.js';
import { board } from './board.js';

export function selfCheck(text,lesson,mapping){
  const m=wireModel(circuit(text,makeFast),mapping),mem={},parts=board(m.info);
  let panel=new Instruments(m,mem);
  const step=n=>panel.advance(n);
  const check=(actual,expected,name)=>{
    if(actual!==expected)throw Error(name+' 应为 '+expected+'，实测 '+actual);
  };
  const press=(index,n=600000)=>{
    const k=parts.keys[index-1];
    if(!k)throw Error('缺少 S'+index+' 输入');
    m.set(k,0);step(n);m.set(k,1);step(n)
  };
  const leds=()=>Array.from({length:8},(_,i)=>m.pin('led['+i+']')).reduce((x,b,i)=>x|((1-b)<<i),0);
  const view=()=>panel.read().digits.map(v=>{
    const i=[63,6,91,79,102,109,125,7,127,111,119,124,57,94,121,113].indexOf(v&127);
    return i<0?'_':i.toString(16)
  }).join('');
  const adc=n=>{panel.setADC(n);step(800000)};
  switch(lesson){
    case 1:check(leds(),1,'灯组');return '仅 LD1 亮';
    case 2:step(12499999);check(leds(),1,'换位前');step(1);check(leds(),2,'换位后');return '第 1250 万拍换位';
    case 3:press(1,1800000);check(leds(),1,'第一次');press(1,1800000);check(leds(),2,'第二次');return '两次按键计数正确';
    case 4:step(400000);check(view(),'12345678','显示');check(panel.read().digits[3]>>7,1,'小数点');return '扫描出 1234.5678';
    case 5:step(100000);check(panel.read().hz,1000,'音调');step(5000000);check(panel.read().hz,0,'静音');return '1 kHz 及静音';
    case 6:panel.send('A');step(12000);check(panel.read().rx,'A','串口');check(leds(),65,'灯组');return '回显 A，灯组 41h';
    case 7:adc(127);check(view().slice(-3),'127','ADC');adc(255);check(view().slice(-3),'255','ADC');return 'ADC 127 → 255';
    case 8:press(1,1800000);check(panel.read().devices.dac,64,'DAC');check(view().slice(-3),'064','目标');return 'S1 使 DAC 变为 64';
    case 9:step(600000);press(1,1800000);check(mem.eeprom[240],255,'保存前');press(2,1800000);check(mem.eeprom[240],0,'保存后');m.reset();panel=new Instruments(m,mem);step(600000);check(view().slice(-3),'000','复位读回');return 'F0 保存与复位读回';
    case 10:panel.setRTC('23:59:58');step(800000);check(view().slice(-6),'235958','时钟');return '读取 23:59:58';
    case 11:panel.send('hello');adc(199);check(panel.read().rx,'world\n','回显');check(panel.read().devices.dac,199,'回环');return '串口及 ADC/DAC 回环';
    case 12:step(800000);press(1);press(3);press(1);check(view().slice(-4),'0011','步长');return '步长 1 → 10';
    case 13:{
      step(800000);press(1);press(2);check(view().slice(-4),'0060','占空比');
      let active=0;for(let i=0;i<25000;i++){active+=1-m.pin('led[0]');step(1)}
      check(active,15000,'亮灯拍数');return '25000 拍中亮 15000 拍';
    }
    case 14:panel.setADC(128);step(2100000);check(view(),'01281650','平均值');return '128 对应 1650 mV';
    case 15:press(3);check(view(),'000001a5','写后读回');press(4);check(view(),'000002a5','独立读');return '地址 0 写读 A5';
    case 16:press(1);check(view(),'00ef4018','JEDEC ID');press(2);check(view(),'a55a3cc3','扇区');return 'ID 及扇区读取';
    case 17:adc(127);press(1,1000000);check(m.pin('led[0]'),0,'等待灯');adc(128);press(1,1000000);check(m.pin('led[1]'),0,'启动灯');return '127 拒绝，128 启动';
    case 18:{
      adc(51);press(1,1100000);press(3,1100000);let high=0;
      for(let i=0;i<50000;i++){step(1);high+=m.pin('pulse_out')}
      if(Math.abs(high-10000)>1)throw Error('期望约 10000 个高电平，实测 '+high);
      return 'P73 高电平 '+high+' 拍'
    }
    default:throw Error('请选择对照课程');
  }
}
