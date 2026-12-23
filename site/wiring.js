// Virtual connections only. No modification of the uploaded file or QSF.
const vector=(name,n)=>Array.from({length:n},(_,i)=>name+'['+i+']');
export const connections={
  input:['s1','s2','s3','s4','rst_n','uart_rx','flash_miso'],
  output:[...vector('led',8),...vector('dula',8),...vector('wela',8),'buzz','uart_tx','pulse_out','iic_scl','ds1302_ce','ds1302_sclk','flash_cs_n','flash_sck','flash_mosi','ram_ce_n','ram_oe_n','ram_we_n',...vector('ram_addr',17)],
  inout:['iic_sda','ds1302_data',...vector('ram_data',8)]
};
export function portKind(info,p){
  return info.inouts.includes(p)?'inout':info.inputs.includes(p)?'input':'output'
}
export function standardPin(info,p){
  if(p===info.clock)return 'clk';
  if(portKind(info,p)==='input'&&/^key_in\[[0-3]\]$/.test(p))return 's'+(+p[7]+1);
  if(portKind(info,p)==='output'&&/^ld[1-8]$/.test(p))return 'led['+(+p[2]-1)+']';
  return connections[portKind(info,p)].includes(p)?p:''
}
export function wireModel(raw,changes=[]){
  const {inputs,outputs,inouts,clock}=raw.info;
  const ports=new Set([...inputs,...outputs]);
  const edits=new Map(changes),forward=new Map(),back=new Map(),external=new Map(),drivers=new Map();
  const slots=new Set();
  for(const [name,pin] of edits){
    if(!ports.has(name)||name===clock||!(pin===''||connections[portKind(raw.info,name)].includes(pin)))
      throw Error('无效接线：'+name+' → '+pin);
  }
  for(const p of ports){
    let pin=edits.has(p)?edits.get(p):standardPin(raw.info,p);
    if(pin&&slots.has(pin))throw Error('接线重复：'+pin+'。请先释放原端口。');
    if(pin)slots.add(pin);
    // Preserve the original course aliases (ld1 and key_in[0]) when possible.
    const logical=edits.has(p)?(pin||'@'+p):p;
    forward.set(p,logical);back.set(logical,p)
  }
  const rename=p=>forward.get(p);
  const requirePins=(test,pins)=>{
    if(test){
      const missing=pins.filter(p=>!back.has(p));
      if(missing.length)throw Error('请同时接入 '+missing.join('、'))
    }
  };
  requirePins(back.has('ram_ce_n')&&back.has('ram_data[0]'),['ram_we_n','ram_oe_n',...vector('ram_data',8),...vector('ram_addr',17)]);
  requirePins(back.has('flash_cs_n')&&back.has('flash_miso'),['flash_mosi','flash_sck']);
  requirePins(back.has('ds1302_ce')&&back.has('ds1302_data'),['ds1302_sclk']);
  const info={...raw.info,inputs:inputs.map(rename),outputs:outputs.map(rename),inouts:inouts.map(rename),
    timed:!!(raw.info.ff||raw.info.ram||inputs.some(p=>p!==clock))};
  function reset(){
    raw.reset();external.clear();drivers.clear();
    for(const p of inputs)if(p!==clock){
      const pin=rename(p);
      const value=Number(/^s[1-4]$|^key_in\[|^uart_rx$|^flash_miso$|^rst_n$/.test(pin)||inouts.includes(p)||raw.pin(p));
      drivers.set(p,value);raw.set(p,value)
    }
  }
  function set(name,v){
    const p=back.get(name);drivers.set(p,v);
    if(!external.has(p))raw.set(p,v)
  }
  function force(p,v){
    if(!drivers.has(p))throw Error('该端口不可手动驱动：'+p);
    if(v===null){external.delete(p);raw.set(p,drivers.get(p))}
    else{raw.set(p,v);external.set(p,v)}
  }
  function read(){
    const pins=raw.read(),result=Object.create(null);
    for(const p of outputs)result[rename(p)]=pins[p];
    return result
  }
  reset();
  return {info,reset,set,read,advance:raw.advance,force,
    pin:p=>raw.pin(back.get(p)??p),driving:p=>raw.driving(back.get(p)??p)}
}

// The applied level is sampled at the next rising edge. Durations use integer cycles.
export class Stimuli {
  constructor(model){this.model=model;this.active=new Map();this.next=Infinity}
  apply(pin,kind,width,time){
    if(!['auto','low','high','square','pulse'].includes(kind))throw Error('未知激励');
    const timed=kind==='pulse'||kind==='square';
    if(timed&&(!Number.isSafeInteger(width)||width<1||width>100000000))throw Error('宽度需要 1～100,000,000 拍的整数');
    const level=kind==='auto'?null:Number(kind!=='low');
    this.model.force(pin,level);
    if(kind==='auto')this.active.delete(pin);
    else this.active.set(pin,{kind,width,level,at:timed?time+width:Infinity});
    this.reschedule()
  }
  reschedule(){this.next=Infinity;for(const g of this.active.values())this.next=Math.min(this.next,g.at)}
  edge(time){
    for(const [p,g] of this.active)if(g.at===time){
      g.level^=1;this.model.force(p,g.level);
      if(g.kind==='pulse'){g.kind='low';g.at=Infinity}else g.at+=g.width
    }
    this.reschedule()
  }
}
