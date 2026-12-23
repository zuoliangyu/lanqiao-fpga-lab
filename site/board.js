// Port names define the board connections. The file name never selects the circuit.
export function board(info) {
  const {inputs,outputs}=info,all=new Set([...inputs,...outputs]);
  const bus=name=>outputs.filter(p=>p.startsWith(name+'[')).sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));
  const keys=[];
  for(const p of inputs){
    if(/^s[1-4]$/.test(p))keys[Number(p[1])-1]=p;
    if(/^key_in\[[0-3]\]$/.test(p))keys[Number(p[7])]=p;
  }
  const led=outputs.filter(x=>/^led\[\d\]$|^ld[1-8]$/.test(x)).sort();
  const display=bus('dula').length===8&&bus('wela').length===8;
  const uart=all.has('uart_rx')&&all.has('uart_tx'),pulse=all.has('pulse_out');
  const iic=all.has('iic_scl'),rtc=all.has('ds1302_ce'),ram=all.has('ram_we_n'),flash=all.has('flash_cs_n'),tone=all.has('buzz');
  const groups={};
  function add(name,label,signals,stride){
    signals=signals.filter(x=>x&&all.has(x)).slice(0,9);
    if(signals.length)groups[name]={label,signals,stride}
  }
  if(display){
    add('wela','位选 wela',bus('wela'),1250);
    add('dula','段选 dula',bus('dula'),1250)
  }
  if(pulse)add('pulse','P73 脉冲',['pulse_out',...led.slice(0,6)],250);
  if(iic)add('iic','I²C 总线',['iic_scl','iic_sda'],10);
  if(rtc)add('rtc','DS1302',['ds1302_ce','ds1302_sclk','ds1302_data'],10);
  if(uart)add('uart','串口 RX / TX',['uart_rx','uart_tx',...led.slice(0,4)],25);
  if(tone)add('buzz','蜂鸣器',['buzz',...led.slice(0,4)],1000);
  if(ram){
    add('ram','SRAM 控制',['ram_ce_n','ram_oe_n','ram_we_n',...bus('ram_addr').slice(0,5)],1);
    add('data','SRAM 数据',bus('ram_data'),1);
  }
  if(flash)add('flash','SPI Flash',['flash_cs_n','flash_sck','flash_mosi','flash_miso'],2);
  if(keys.length)add('keys','按键与灯组',[...keys,...led],25000);
  if(led.length)add('led','LED 总线',led,display?250:250000);
  if(!Object.keys(groups).length)add('out','输出端口',outputs,1);
  return {display,keys,led,uart,pulse,iic,rtc,ram,flash,tone,groups}
}
