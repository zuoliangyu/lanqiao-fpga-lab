import {connections,portKind,standardPin} from './wiring.js';

export function setupPanel($,send,remap){
  let net,records=[],ports=[],draft,selected=[],saved=[],mapping=[],lastDrives='';
  const label={input:'输入',output:'输出',inout:'双向'};
  const modes={low:'低电平',high:'高电平',square:'方波',pulse:'高脉冲'};
  const node=(tag,text,cls='')=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el};
  const button=(name,action,help)=>{const el=node('button',name,'mini');el.onclick=action;el.title=help||name;return el};
  const issue=msg=>$('settingError').textContent=msg;
  function tab(id){
    issue('');
    for(const b of $('tabs').querySelectorAll('button')){
      $(b.dataset.tab).hidden=b.dataset.tab!==id;b.setAttribute('aria-pressed',String(b.dataset.tab===id))
    }
  }
  for(const b of $('tabs').querySelectorAll('button'))b.onclick=()=>tab(b.dataset.tab);
  function list(){
    const q=$('query').value.trim().toLowerCase(),filter=$('filter').value;
    let hits=0;const items=document.createDocumentFragment();
    for(const [name,type] of records){
      if((filter&&filter!==type)||!name.toLowerCase().replaceAll(' ','').includes(q.replaceAll(' ','')))continue;
      if(++hits>150)continue;
      const row=node('label',''),box=document.createElement('input');
      box.type='checkbox';box.checked=selected.includes(name);box.setAttribute('aria-label',name);
      box.onchange=()=>{
        if(box.checked&&selected.length===9){box.checked=false;issue('最多选 9 路，请先取消一项。');return}
        if(box.checked)selected.push(name);else selected=selected.filter(x=>x!==name);
        chosen()
      };
      row.append(box,node('code',name),node('small',type));items.append(row)
    }
    $('found').replaceChildren(items);$('match').textContent='匹配 '+hits+' 路'+(hits>150?'，仅显示前 150 路，请继续筛选。':'')
  }
  function chosen(){
    issue('');$('total').textContent='已选 '+selected.length+' / 9';
    $('applyWatch').disabled=!selected.length;
    $('chosen').replaceChildren(...selected.map((name,i)=>{
      const row=node('div','','row');
      const up=button('↑',()=>{[selected[i],selected[i-1]]=[selected[i-1],selected[i]];chosen()},'上移');
      up.disabled=!i;
      row.append(node('small',i+1),node('code',name),up,button('×',()=>{selected.splice(i,1);chosen();list()},'移除'));
      return row
    }))
  }
  $('query').oninput=$('filter').onchange=list;
  $('unselect').onclick=()=>{selected=[];chosen();list()};
  $('applyWatch').onclick=()=>{
    saved=selected.slice();
    if(!$('bank').querySelector('[value=custom]'))$('bank').add(new Option('自定义信号','custom'));
    $('bank').disabled=false;$('bank').value='custom';
    send('signals',{signals:saved});$('setup').close()
  };
  const names={s1:'S1',s2:'S2',s3:'S3',s4:'S4',rst_n:'复位 rst_n',buzz:'蜂鸣器 buzz',pulse_out:'P73 脉冲输出'};
  function caption(pin){
    return names[pin]||(/^led\[/.test(pin)?'LD'+(+pin[4]+1)+' · '+pin:pin)
  }
  function wires(){
    const q=$('portSearch').value.trim().toLowerCase();
    const items=document.createDocumentFragment();
    for(const name of ports){
      if(!name.toLowerCase().includes(q))continue;
      const type=portKind(net,name),row=node('div','wireRow'),sel=document.createElement('select');
      sel.setAttribute('aria-label',name+' 映射');sel.className='mini';
      sel.add(new Option('不接外设',''));
      for(const pin of connections[type])sel.add(new Option(caption(pin),pin));
      sel.value=draft.get(name);
      sel.onchange=()=>{issue('');draft.set(name,sel.value)};
      row.append(node('small',label[type]),node('code',name),sel);
      const bus=name.match(/^(.+)\[(\d+)\]$/);
      if(bus){
        row.append(button('同组',e=>{
          e.preventDefault();
          const target=sel.value.match(/^(.+)\[(\d+)\]$/);
          if(sel.value&&!target){issue('请选择带位号的目标，如 led[0]。');return}
          const changes=[];
          for(const p of ports)if(p.startsWith(bus[1]+'[')&&portKind(net,p)===type){
            const dest=target?target[1]+'['+(Number(p.slice(bus[1].length+1,-1))-Number(bus[2])+Number(target[2]))+']':'';
            if(dest&&!connections[type].includes(dest)){issue('目标总线位数不足，请单独映射。');return}
            changes.push([p,dest])
          }
          for(const [p,dest] of changes)draft.set(p,dest);
          issue('');wires()
        },'按位号偏移映射整组总线'))
      }
      items.append(row)
    }
    $('connections').replaceChildren(items)
  }
  $('portSearch').oninput=wires;
  $('defaults').onclick=()=>{for(const p of ports)draft.set(p,standardPin(net,p));issue('');wires()};
  $('applyWires').onclick=()=>{
    const used=new Set(),changes=[];
    for(const [p,dest] of draft){
      if(dest&&used.has(dest)){issue('接线重复：'+caption(dest)+'。请先释放原端口。');return}
      used.add(dest);
      if(standardPin(net,p)!==dest)changes.push([p,dest])
    }
    $('setup').close();remap(changes)
  };
  function describe(){
    const kind=$('kind').value,width=Number($('width').value);
    $('durationField').hidden=!['square','pulse'].includes(kind);
    $('widthTitle').textContent=kind==='square'?'半周期（拍）':'脉宽（拍）';
    $('description').textContent=!$('pin').value?'当前没有可驱动的普通输入。':
      kind==='square'?'从高电平开始，每隔指定拍数翻转，直到改为自动。':
      kind==='pulse'?'立即输出高电平，经过指定拍数后保持低电平。':
      kind==='auto'?'取消手动驱动，恢复板载输入或默认电平。':'一直保持该电平，直到切换模式或复位。';
    if(!$('durationField').hidden&&width>=1&&$('width').validity.valid)
      $('description').textContent+=kind==='square'?' 频率约 '+(25000000/width).toLocaleString('zh-CN',{maximumFractionDigits:3})+' Hz。':' 脉宽 '+width*20+' ns。'
  }
  $('kind').onchange=$('width').oninput=describe;
  $('applyStim').onclick=()=>{
    const width=Number($('width').value),kind=$('kind').value;
    if(!$('durationField').hidden&&(!width||!$('width').validity.valid)){issue('请输入 1～100,000,000 之间的整数拍数。');return}
    issue('');send('stim',{pin:$('pin').value,kind,width})
  };
  function update(f){
    if(f.catalog){
      net=f.catalog;mapping=f.mapping||[];saved=[];lastDrives=null;
      ports=[...new Set([...net.inputs,...net.outputs])].filter(x=>x!==net.clock);
      records=ports.map(p=>[p,label[portKind(net,p)]]).concat(net.internal.map(p=>[p,'内部']));
      $('netClock').textContent=net.clock?'主时钟 '+net.clock+' · 50 MHz':'组合逻辑';
      $('pin').replaceChildren(...net.inputs.filter(x=>x!==net.clock&&!net.inouts.includes(x)).map(x=>new Option(x,x)));
      $('applyStim').disabled=!$('pin').value;
      $('signals').disabled=false;
      $('kind').value='low';$('width').value=10;describe()
    }
    if(f.bank==='custom')$('bank').value='custom';
    const stamp=JSON.stringify(f.stimuli);if(stamp===lastDrives)return;
    lastDrives=stamp;
    $('signals').textContent=f.stimuli.length?'信号设置 ('+f.stimuli.length+')':'信号设置';
    $('activeInputs').replaceChildren(...f.stimuli.map(([pin,g])=>{
      const row=node('div','','row');
      row.append(node('code',pin),node('span',modes[g.kind]+' · '+g.level),button('释放',()=>send('stim',{pin,kind:'auto'})));return row
    }));
    if(!f.stimuli.length)$('activeInputs').textContent='暂无手动激励'
  }
  $('signals').onclick=()=>{
    send('stop');tab('watch');
    $('query').value='';$('filter').value='';$('portSearch').value='';
    selected=saved.slice();draft=new Map(ports.map(p=>[p,standardPin(net,p)]));
    for(const [p,pin] of mapping)draft.set(p,pin);
    list();chosen();wires();$('setup').showModal()
  };
  return update
}
