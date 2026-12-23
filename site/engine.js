// Two-state functional subset of Quartus 18.1 Cyclone IV E simulation netlists.
// No user-provided text is executed. The only scheduled event is a rising edge.
export function circuit(text, makeFast) {
  function check(ok, why) {
    if (!ok) throw new Error(why.slice(0, 160));
  }
  check(typeof text === 'string' && text.length <= 8000000, '请选择不超过 8 MB 的 .vo 文件');
  const source = text.replace(/\/\/[^\r\n]*/g, '').replace(/^`timescale[^\r\n]*/gm, '').trim();
  check(/^module\s/.test(source) && /\bendmodule$/.test(source), '需要 Quartus 导出的单模块 Verilog 功能网表');
  const statements = source.slice(0, -9).split(';');
  check(statements.length < 50000, '网表语句过多');
  const header = statements.shift().match(/^module\s+[a-zA-Z_]\w*\s*\(([^()]*)\)$/);
  check(header, '模块接口无法识别');
  const ports = header[1].split(',').map(x => x.trim());
  const declared = new Set(), inputs = [], outputs = [], dual = [];
  const nets = new Set(), units = new Map(), params = [], assigns = new Map();
  const memoryAttributes = {
    clk0_core_clock_enable: '"ena0"', mixed_port_feed_through_mode: '"dont_care"',
    data_interleave_offset_in_bits: '1', data_interleave_width_in_bits: '1',
    operation_mode: '"dual_port"', ram_block_type: '"M9K"',
    port_a_byte_enable_clock: '"none"', port_b_address_clock: '"clock1"', port_b_read_enable_clock: '"clock1"'
  };
  for (const port of ['port_a_', 'port_b_']) {
    Object.assign(memoryAttributes, {
      [port + 'address_clear']: '"none"', [port + 'data_out_clear']: '"none"',
      [port + 'data_out_clock']: '"none"', [port + 'data_width']: '1',
      [port + 'first_address']: '0', [port + 'read_during_write_mode']: '"new_data_with_nbe_read"'
    });
  }
  const memoryKeys = 'address_width first_bit_number last_address logical_ram_depth logical_ram_width';
  const portRules = {
    cycloneive_ram_block: [
      'portawe portare portaaddrstall portbwe portbre portbaddrstall clk0 clk1 ena0 ena1 ena2 ena3 clr0 clr1 portadatain portaaddr portabyteenamasks portbdatain portbaddr portbbyteenamasks devclrn devpor portadataout portbdataout',
      [...Object.keys(memoryAttributes), 'logical_ram_name', ...['port_a_', 'port_b_'].flatMap(p => memoryKeys.split(' ').map(k => p+k))].join(' ')
    ],
    cycloneive_io_ibuf: ['i ibar o', 'bus_hold simulate_z_as'],
    cycloneive_io_obuf: ['i oe seriesterminationcontrol devoe o obar', 'bus_hold open_drain_output'],
    cycloneive_lcell_comb: ['dataa datab datac datad cin combout cout', 'lut_mask sum_lutc_input'],
    dffeas: ['clk d asdata clrn aload sclr sload ena devclrn devpor q prn', 'is_wysiwyg power_up']
  };
  function declare(name) {
    check(!nets.has(name) && nets.size < 50000, '重复定义或超过规模限制：' + name);
    nets.add(name);
  }
  for (let line of statements) {
    line = line.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^(input|output|inout|wire|tri1)\s+(?:\[(\d+):(\d+)\]\s+)?([a-zA-Z_]\w*|\\\S+)$/))) {
      const [, kind, hi, lo, name] = m;
      const pins = kind === 'input' ? inputs : kind === 'output' ? outputs : kind === 'inout' ? dual : null;
      if (pins) {
        check(!name.startsWith('\\') && !declared.has(name), '不支持的端口名：' + name);
        declared.add(name);
      }
      if (kind === 'tri1') check(['devclrn', 'devpor', 'devoe'].includes(name) && !hi, '不支持三态总线');
      const start = Math.min(+lo,+hi) || 0, end = Math.max(+lo,+hi) || 0;
      check(end < 10000, '总线宽度超出支持范围');
      for (let i=start; i<=end; i++) {
        // Keep an escaped scalar named \foo[0] distinct from bit 0 of \foo .
        const bit = hi === undefined ? name : name + (name[0] === '\\' ? ' ' : '') + '[' + i + ']';
        declare(bit);
        if (pins) pins.push(bit);
      }
    } else if ((m = line.match(/^assign\s+(\S+)\s*=\s*(.+)$/))) {
      check(!assigns.has(m[1]), '重复赋值：' + m[1]);
      assigns.set(m[1], m[2].trim());
    } else if ((m = line.match(/^defparam\s+(\S+)\s*\.(\w+)\s*=\s*(.+)$/))) {
      params.push(m);
    } else if ((m = line.match(/^(cycloneive_io_[io]buf|cycloneive_lcell_comb|cycloneive_ram_block|dffeas)\s+(\S+)\s*\(([\s\S]*)\)$/))) {
      const [, type, name, body] = m;
      check(!units.has(name) && units.size < 16000, '实例重复或超过 16000 个：' + name);
      const p = Object.create(null), attr = Object.create(null);
      const expected = portRules[type][0].split(' ');
      for (const entry of body.split(/\)\s*,/).map((s,i,a) => i===a.length-1?s:s+')')) {
        const r = entry.trim().match(/^\.(\w+)\(([^()]*)\)$/);
        check(r && expected.includes(r[1]) && !(r[1] in p), '不支持的端口连接：' + entry);
        p[r[1]] = r[2].trim().replace(/\s+/g, ' ');
      }
      check(expected.every(k => k in p), '原语缺少端口：' + name);
      units.set(name, {type, p, attr});
    } else throw new Error('不支持的语句或原语：' + line.slice(0, 90));
  }
  check(ports.length === declared.size && new Set(ports).size === ports.length && ports.every(k => declared.has(k)), '端口声明不匹配');
  inputs.push(...dual); outputs.push(...dual);
  check(outputs.length > 0 && outputs.length <= 256 && inputs.length <= 128, '输入或输出端口数量不支持');
  for (const [, name, key, val] of params) {
    const u = units.get(name);
    check(u && portRules[u.type][1].split(' ').includes(key) && !(key in u.attr), '未知或重复参数：' + name + '.' + key);
    u.attr[key] = val.trim();
  }
  const ids = new Map(), driven = new Set();
  function drive(name) {
    check(nets.has(name) && !driven.has(name), '缺少声明或多重驱动：' + name);
    driven.add(name);
  }
  function id(name) {
    check(ids.has(name), '无法解析或悬空的信号：' + name);
    return ids.get(name);
  }
  function allocate(name) {
    const index = ids.size;
    ids.set(name, index);
    return index;
  }
  for (const [name, val] of [['gnd', "1'b0"], ['vcc', "1'b1"], ['unknown', "1'bx"]]) {
    check(assigns.get(name) === val, '缺少标准常量：' + name);
    drive(name);
    if (name !== 'unknown') allocate(name);
  }
  const ramDefs = [];
  for (const name of assigns.keys()) check(['gnd','vcc','unknown'].includes(name) || outputs.includes(name) || name.startsWith('\\'), '仅支持标准常量和输出端口赋值');
  for (const name of inputs) { drive(name); allocate(name); }
  const dualInputs = new Map(), ibufs = new Map(), obufs = new Map(), regs = [], cells = [];
  for (const {type, p, attr} of units.values()) {
    if (type === 'cycloneive_io_ibuf') {
      check(inputs.includes(p.i) && p.ibar === 'gnd' && attr.bus_hold === '"false"' && attr.simulate_z_as === '"z"', '不支持的输入配置：' + p.i);
      drive(p.o);
      if (dual.includes(p.i)) dualInputs.set(p.i, p.o);
      else ids.set(p.o, id(p.i));
      ibufs.set(p.o, p.i);
    } else if (type === 'cycloneive_io_obuf') {
      check(p.oe && !p.obar && p.devoe === 'devoe' && nets.has('devoe') &&
        /^16'b0{16}$/.test(p.seriesterminationcontrol) && ['"true"', '"false"'].includes(attr.open_drain_output) && attr.bus_hold === '"false"', '不支持特殊输出配置');
      check(!obufs.has(p.o), '重复的输出缓冲器：' + p.o);
      if (!dual.includes(p.o)) drive(p.o);
      obufs.set(p.o, {src:p.i, oe:p.oe, openDrain:attr.open_drain_output === '"true"'});
    } else if (type === 'cycloneive_ram_block') {
      check(Object.entries(memoryAttributes).every(([k,v])=>attr[k]===v), '仅支持双口单比特 M9K 功能配置');
      const width = +attr.port_a_address_width;
      check(Number.isInteger(width) && width>0 && width<=13 && ramDefs.length<128 &&
        attr.port_a_first_bit_number === attr.port_b_first_bit_number &&
        attr.port_a_logical_ram_width === attr.port_b_logical_ram_width, '不支持的 M9K 地址或位宽');
      for (const prefix of ['port_a_', 'port_b_']) {
        check(+attr[prefix+'address_width']===width && +attr[prefix+'last_address']===(1<<width)-1 &&
          +attr[prefix+'logical_ram_depth']===(1<<width), '仅支持等宽、整块 M9K 地址空间');
      }
      check(p.portawe===p.ena0 && p.clk0===p.clk1 && p.portadatain.startsWith('{') &&
        [p.portare,p.portbre,p.ena1,p.ena2,p.ena3].every(x=>x==='vcc') &&
        [p.portaaddrstall,p.portbaddrstall,p.portbwe,p.clr0,p.clr1].every(x=>x==='gnd') &&
        p.portabyteenamasks==="1'b1" && p.portbbyteenamasks==="1'b1" && p.portbdatain==="1'b0" &&
        !p.portadataout && p.devclrn==='devclrn' && p.devpor==='devpor', '不支持的 M9K 控制配置');
      const out = p.portbdataout + (p.portbdataout[0]==='\\' ? ' ' : '') + '[0]';
      drive(out);
      allocate(out);
      ramDefs.push({p,width,out});
    } else if (type === 'dffeas') {
      check(p.aload === 'gnd' && p.prn === 'vcc' && attr.power_up === '"low"' && attr.is_wysiwyg === '"true"' &&
        p.devclrn === 'devclrn' && p.devpor === 'devpor' && nets.has('devclrn') && nets.has('devpor'), '不支持的寄存器配置：' + p.q);
      drive(p.q); allocate(p.q); regs.push(p);
    } else {
      check(/^16'h[0-9a-f]{4}$/i.test(attr.lut_mask) && ['"datac"', '"cin"'].includes(attr.sum_lutc_input), '不支持的 LUT 配置');
      check(p.combout || p.cout, '没有输出的逻辑单元');
      if (p.combout) drive(p.combout);
      if (p.cout) drive(p.cout);
      cells.push({p, mask:parseInt(attr.lut_mask.slice(4),16), cin:attr.sum_lutc_input === '"cin"'});
    }
  }
  const ramOutputs = new Set(ramDefs.map(m=>m.out));
  for (const [alias, net] of assigns) if (alias.startsWith('\\')) {
    check(ramOutputs.has(net), '不支持的内部连接：'+alias);
    drive(alias); ids.set(alias,id(net));
  }
  // Infer the clock from the actual clock pins, not a particular RTL spelling.
  const clocks=new Set([...regs.map(p=>ibufs.get(p.clk)),...ramDefs.map(({p})=>ibufs.get(p.clk0))]);
  const clockName=clocks.size?[...clocks][0]:null;
  check(!clocks.size||(clocks.size===1&&inputs.includes(clockName)&&!dual.includes(clockName)), '仅支持单个直连输入的上升沿时钟');
  const resets=new Set(regs.map(p=>ibufs.get(p.clrn)).filter(Boolean));
  const clock = ids.get(clockName);
  function dataId(s) {
    const index = id(s);
    check(index !== clock, '暂不支持时钟用作数据信号');
    return index;
  }

  // A pad is a three-input LUT: select the internal value while driving,
  // otherwise the external input. An open-drain 1 releases the bus.
  const lutCount = cells.length, bus = [];
  for (const name of dual) {
    const out = obufs.get(assigns.get(name) ?? name);
    check(out && dualInputs.has(name), '双向引脚缺少输入或输出缓冲器：' + name);
    const pad = dualInputs.get(name);
    const a = out.src.replace(/^!/, ''), b = out.oe.replace(/^!/, '');
    let mask = 0;
    for (let x = 0; x < 8; x++) {
      const value = (x & 1) ^ Number(out.src.startsWith('!'));
      const enable = ((x >> 1) & 1) ^ Number(out.oe.startsWith('!'));
      const y = enable && !(out.openDrain && value) ? value : x >> 2;
      mask |= y << x;
    }
    cells.push({p:{dataa:a,datab:b,datac:name,datad:'gnd',cin:'gnd',combout:pad}, mask, cin:false});
    bus.push({name, pad, ...out});
  }
  // Schedule each cell once after all upstream LUT outputs are available.
  const ready = [], waiting = new Map(), ops = [];
  for (const cell of cells) {
    const {p} = cell;
    cell.sources = [p.dataa, p.datab, p.datac, p.datad, p.cin];
    cell.unresolved = 0;
    for (const name of cell.sources) {
      if (ids.has(name)) continue;
      check(driven.has(name), '未驱动的 LUT 输入：' + name);
      if (!waiting.has(name)) waiting.set(name, []);
      waiting.get(name).push(cell);
      cell.unresolved++;
    }
    if (!cell.unresolved) ready.push(cell);
  }
  function dest(name) {
    if (!name) return 0;
    const index = allocate(name);
    for (const next of waiting.get(name) || []) if (!--next.unresolved) ready.push(next);
    return index;
  }
  for (const {p, mask, cin, sources} of ready) {
    const [a,b,c,d,carry] = sources.map(dataId);
    ops.push(a,b,cin ? carry : c,d,carry,mask,dest(p.combout),dest(p.cout));
  }
  check(ready.length === cells.length, '发现组合环路或无法求值的逻辑连接');
  const pins = outputs.map(name => {
    if (dualInputs.has(name)) return [name, id(dualInputs.get(name)), 0];
    if (assigns.has(name)) drive(name);
    const o = obufs.get(assigns.get(name) ?? name);
    check(o && o.oe === 'vcc' && !o.openDrain, '输出未连接或为特殊三态：' + name);
    return [name, dataId(o.src.replace(/^!/,'')), Number(o.src.startsWith('!'))];
  });
  check(obufs.size === outputs.length, '输出缓冲器与端口数量不符');
  function ffSignal(name) {
    if (!name.startsWith('!')) return dataId(name);
    if (!ids.has(name)) {
      const src = dataId(name.slice(1));
      ops.push(src, 0, 0, 0, 0, 0x5555, allocate(name), 0);
    }
    return id(name);
  }
  const inouts = bus.map(({name,pad,src,oe,openDrain}) => ({
    name,pad:id(pad),src:ffSignal(src),oe:ffSignal(oe),external:id(name),openDrain
  }));
  const fields = new Map(pins.map(p => [p[0], p]));
  const dualMap = new Map(inouts.map(o => [o.name, o]));
  const ff = [], clear = [], ram = [];
  function vector(bus, width) {
    check(/^\{[^{}]*\}$/.test(bus), 'M9K 总线格式不支持');
    const names=bus.slice(1,-1).split(',').map(s=>s.trim());
    check(names.length===width,'M9K 总线位数错误');
    return names.reverse().map(ffSignal);
  }
  for (const {p,width,out} of ramDefs) {
    check(ibufs.get(p.clk0)===clockName, 'M9K 必须使用同一个 clk');
    ram.push({we:ffSignal(p.portawe),addrA:vector(p.portaaddr,width),addrB:vector(p.portbaddr,width),
      di:vector(p.portadatain,1)[0],q:id(out),storage:new Uint8Array(1<<width)});
  }
  const knownQ = new Set(regs.map(r => r.q));
  for (const p of regs) {
    check(ibufs.get(p.clk) === clockName && (ibufs.has(p.clrn) || knownQ.has(p.clrn) || p.clrn === 'vcc'), '仅支持 clk 上升沿及低有效异步清零：' + p.clrn);
    clear.push(id(p.clrn));
    ff.push(ffSignal(p.d),ffSignal(p.ena),id(p.q),ffSignal(p.sclr),ffSignal(p.sload),ffSignal(p.asdata));
  }
  const v = new Uint8Array(ids.size + 1), next = new Uint8Array(regs.length);
  // Disconnected outputs get a dedicated sink instead of overwriting gnd.
  for (let i=0; i<ops.length; i+=8) {
    if (!ops[i+6]) ops[i+6] = ids.size;
    if (!ops[i+7]) ops[i+7] = ids.size;
  }
  const op = Uint32Array.from(ops), f = Uint32Array.from(ff);
  const clrn = Uint32Array.from(clear);
  const fast = makeFast?.({op, f, v, ids, clrn, inouts, ram});
  let dirty = true;
  const hasDerivedClear = regs.some(p=>knownQ.has(p.clrn));
  const simple = regs.every(p => p.sclr === 'gnd' && p.sload === 'gnd');
  function evaluate() {
    for (let i=0; i<op.length; i+=8) {
      const ab = v[op[i]] | (v[op[i+1]] << 1), mask = op[i+5];
      v[op[i+6]] = mask >> (ab | (v[op[i+2]] << 2) | (v[op[i+3]] << 3)) & 1;
      v[op[i+7]] = mask >> (ab | (v[op[i+4]] << 2)) & 1;
    }
  }
  function asyncClear() {
    let again;
    do {
      again = false;
      for (let j=0; j<clrn.length; j++) {
        const q=f[6*j+2];
        if (!v[clrn[j]] && v[q]) { v[q]=0; again=true; dirty=true; }
      }
    } while (again);
  }
  function reset() {
    v.fill(0); v[1]=1;
    for (const name of inputs) {
      v[id(name)] = Number(resets.has(name) || name === 'rst_n' || name === 'uart_rx' || name === 'flash_miso' ||
        dualMap.has(name) || /^s\d+$/.test(name) || /^key_in\[/.test(name));
    }
    for (const r of ram) r.storage.fill(0);
    dirty=true;
    if (fast) fast.reset();
  }
  function set(name,value) {
    check(inputs.includes(name) && name !== clockName, '输入端口不支持手动驱动：' + name);
    check([0,1,true,false].includes(value), '引脚电平只能为 0 或 1');
    const i=id(name);
    if (v[i] === Number(value)) return;
    v[i]=Number(value);
    dirty=true;
    if (fast) fast.set(i);
    else if (resets.has(name) && !value) asyncClear();
  }
  function address(bits) {
    let x=0;
    for (let i=bits.length-1; i>=0; --i) x=x*2+v[bits[i]];
    return x;
  }
  function advance(n) {
    check(Number.isSafeInteger(n) && n>=0, '拍数应为非负整数');
    if ((!regs.length && !ram.length) || !n) return;
    if (fast) { fast.advance(n); return; }
    for (let t=0; t<n; t++) {
      evaluate();
      for (let j=0,i=0; i<f.length; i+=6,j++) {
        next[j] = !v[clrn[j]] ? 0 : !v[f[i+1]] ? v[f[i+2]] :
          simple ? v[f[i]] : v[f[i+3]] ? 0 : v[f[i+4]] ? v[f[i+5]] : v[f[i]];
      }
      // All memory inputs see pre-edge Qs. The supported mixed-port collision
      // mode is "dont_care"; this two-state simulation resolves it write-first.
      for (const m of ram) {
        if (v[m.we]) m.storage[address(m.addrA)]=v[m.di];
        m.next=m.storage[address(m.addrB)];
      }
      for (const m of ram) v[m.q]=m.next;
      for (let j=0,i=2; i<f.length; i+=6,j++) v[f[i]]=next[j];
      if (hasDerivedClear) asyncClear();
    }
    dirty=true;
  }
  function settle() {
    if (fast) fast.settle();
    else if (dirty) { evaluate(); dirty=false; }
  }
  function read() {
    settle();
    const result = {};
    for (const [name, index, invert] of pins) result[name] = v[index] ^ invert;
    return result;
  }
  function pin(name) {
    settle();
    const p=fields.get(name);
    if (p) return v[p[1]] ^ p[2];
    if (ids.has(name)) return v[id(name)];
    throw Error('未知引脚：' + name);
  }
  function driving(name) {
    settle();
    const p=dualMap.get(name);
    if (p) return !v[p.oe] || (p.openDrain && v[p.src]) ? null : v[p.src];
    return fields.has(name) ? pin(name) : null;
  }
  reset();
  const internal=[...ids.keys()].filter(name=>nets.has(name)&&!fields.has(name)&&!inputs.includes(name)&&!ibufs.has(name)&&!['gnd','vcc'].includes(name));
  const catalog={clock:clockName,inputs,outputs,inouts:dual,internal};
  return {catalog,info:{clock:clockName,inputs,outputs,inouts:dual,ff:regs.length,lut:lutCount,ram:ram.length},reset,set,advance,read,pin,driving};
}
