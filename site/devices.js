// CT137A 外接器件。所有时长都按虚拟的 50 MHz 时钟计算，复位不抹掉板外存储。
const DEV_HZ = 50_000_000;
const EEPROM = 0x50, ADC = 0x54, DAC = 0x4c;

class IICBus {
  constructor(model, memory) {
    this.m = model;
    this.mem = memory;
    memory.eeprom ??= new Uint8Array(256).fill(255);
    memory.adc ??= 128;
    memory.dac ??= 0;
    this.stats = {addr: 0, reads: 0, writes: 0};
    this.ptr = 0;
    this.page = new Map();
    this.phase = 'idle';
    this.scl = this.sda = 1;
    model.set('iic_sda', 1);
  }
  // 第 9 位由接收方拉低应答。地址是七位地址，读写位单独处理。
  accept(byte, now) {
    if (this.address) {
      this.address = false;
      this.addr = this.stats.addr = byte >> 1;
      if(this.mem.disconnected?.has(this.addr))return false;
      this.reading = !!(byte & 1);
      this.index = 0;
      if (this.addr === ADC) {
        this.sample = this.mem.adc;
        return true;
      }
      if (this.addr === DAC) return !this.reading;
      return this.addr === EEPROM && !(now < this.mem.busyUntil);
    }
    if (this.addr === EEPROM) {
      if (!this.index) this.ptr = byte;
      else {
        this.page.set(this.ptr, byte);
        this.ptr = (this.ptr & 248) | ((this.ptr + 1) & 7);
      }
    } else if (this.addr === DAC) {
      if (!this.index) this.high = byte;
      else this.mem.dac = ((this.high & 15) << 4) | (byte >> 4);
    } else this.adcReg = byte;
    this.stats.writes++;
    this.index++;
    return true;
  }
  nextByte() {
    if (this.addr === EEPROM) {
      const v = this.mem.eeprom[this.ptr];
      this.ptr = (this.ptr + 1) & 255;
      return v;
    }
    // ADC081C021 转换寄存器 D11:D4，两个字节属于同一次转换。
    if (this.adcReg) return 0;
    return this.index++ & 1 ? (this.sample << 4) & 255 : this.sample >> 4;
  }
  step(now) {
    const scl = this.m.pin('iic_scl');
    const sda = this.m.driving('iic_sda') ?? 1;
    if (scl && this.scl && sda !== this.sda) {
      if (!sda) {
        this.address = true;
        this.phase = 'accept';
        this.bits = this.value = 0;
        this.page.clear();
      } else {
        if (this.page.size) {
          for (const [address, byte] of this.page) this.mem.eeprom[address] = byte;
          this.mem.busyUntil = now + 250000; // AT24C02 写周期 5 ms
          this.page.clear();
        }
        this.phase = 'idle';
      }
      this.m.set('iic_sda', 1);
    } else if (scl && !this.scl) {
      if (this.phase === 'accept') {
        this.value = (this.value << 1) | sda;
        if (++this.bits === 8) {
          this.ack = this.accept(this.value, now);
          this.phase = 'ackSetup';
        }
      } else if (this.phase === 'send' && ++this.bits === 8) {
        this.stats.reads++;
        this.phase = 'release';
      } else if (this.phase === 'masterAck') this.phase = sda ? 'idle' : 'sendFirst';
    } else if (!scl && this.scl) {
      if (this.phase === 'ackSetup') {
        this.m.set('iic_sda', this.ack ? 0 : 1);
        this.phase = 'ack';
      } else if (this.phase === 'ack') {
        this.phase = !this.ack ? 'idle' : this.reading ? 'sendFirst' : 'accept';
        this.bits = this.value = 0;
        this.m.set('iic_sda', 1);
      } else if (this.phase === 'release') {
        this.m.set('iic_sda', 1);
        this.phase = 'masterAck';
      }
      if (this.phase === 'sendFirst') {
        this.value = this.nextByte();
        this.bits = 0;
        this.phase = 'send';
      }
      if (this.phase === 'send') this.m.set('iic_sda', (this.value >> (7 - this.bits)) & 1);
    }
    this.scl = scl;
    this.sda = sda;
  }
}

function bcd(n) { return 16 * Math.floor(n / 10) + n % 10; }
function unbcd(n) { return (n >> 4) * 10 + (n & 15); }

// 本课程使用的 DS1302 单寄存器命令，低位先行。CE 拉高，写入上升沿，读出下降沿。
class RTC {
  constructor(model, memory, now) {
    this.m = model;
    this.r = memory.rtc ??= {bytes: [0,0,0,1,1,1,0x24,0], base: now};
    this.ce = this.clk = 0;
    model.set('ds1302_data', 1);
  }
  sync(now) {
    const r = this.r, b = r.bytes;
    const delta = Math.floor((now - r.base) / DEV_HZ);
    if (!delta || (b[0] & 128)) return;
    r.base += delta * DEV_HZ;
    const h12 = b[2] & 128;
    const hour = h12 ? unbcd(b[2] & 31) % 12 + (b[2] & 32 ? 12 : 0) : unbcd(b[2]);
    const t = hour * 3600 + unbcd(b[1]) * 60 + unbcd(b[0]) + delta;
    const h = Math.floor(t / 3600) % 24;
    b[0] = bcd(t % 60);
    b[1] = bcd(Math.floor(t / 60) % 60);
    b[2] = h12 ? 128 | (h >= 12 ? 32 : 0) | bcd(h % 12 || 12) : bcd(h);
    if (t >= 86400) {
      const days = Math.floor(t / 86400);
      const d = new Date(Date.UTC(2000 + unbcd(b[6]), unbcd(b[4]) - 1, unbcd(b[3]) + days));
      b[3] = bcd(d.getUTCDate());
      b[4] = bcd(d.getUTCMonth() + 1);
      b[5] = (b[5] - 1 + days) % 7 + 1;
      b[6] = bcd(d.getUTCFullYear() % 100);
    }
  }
  set(text, now) {
    if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(text)) throw Error('请按 HH:MM:SS 设置 24 小时时间');
    this.sync(now);
    this.r.bytes.splice(0, 3, ...text.split(':').reverse().map(v => bcd(Number(v))));
    this.r.base = now;
  }
  text(now) {
    this.sync(now);
    const b = this.r.bytes;
    const h = b[2]&128 ? unbcd(b[2]&31)%12 + (b[2]&32 ? 12 : 0) : unbcd(b[2]);
    return [h, unbcd(b[1]), unbcd(b[0]&127)].map(v => String(v).padStart(2,'0')).join(':');
  }
  step(now) {
    const ce = this.m.pin('ds1302_ce');
    if (!ce) {
      if (this.ce) this.m.set('ds1302_data', 1);
      this.ce = 0;
      return;
    }
    if (!this.ce) {
      this.ce = 1;
      this.bits = this.value = this.clk = 0;
    }
    const clk = this.m.pin('ds1302_sclk');
    if (this.clk === clk) return;
    this.clk = clk;
    if (clk) {
      this.value |= (this.m.driving('ds1302_data') ?? 1) << this.bits;
      if (++this.bits === 8) {
        this.sync(now);
        this.reg = (this.value & 0xf0) === 0x80 ? (this.value >> 1) & 7 : -1;
        this.reading = this.value & 1;
        this.reply = this.r.bytes[this.reg] ?? 255;
      } else if (this.bits === 16 && !this.reading && this.reg >= 0) {
        if (this.reg === 7 || !(this.r.bytes[7] & 128)) {
          this.r.bytes[this.reg] = this.value >> 8;
          if (this.reg === 0) this.r.base = now;
        }
      }
    } else if (this.bits >= 8 && this.bits < 16 && this.reading) {
      this.m.set('ds1302_data', (this.reply >> (this.bits - 8)) & 1);
    }
  }
}

const RAM_ADDR = Array.from({length:17},(_,i)=>'ram_addr['+i+']');
const RAM_DATA = Array.from({length:8},(_,i)=>'ram_data['+i+']');

class AsyncRAM {
  constructor(model, memory) {
    this.m = model;
    this.bytes = memory.ram ??= new Uint8Array(1<<17);
    this.stats = {addr:0, data:0, writes:0};
    this.reading = this.writing = false;
    this.output(255);
  }
  output(value) {
    for (let i=0;i<8;i++) this.m.set(RAM_DATA[i], (value>>i)&1);
  }
  step() {
    const m = this.m;
    const active = !m.pin('ram_ce_n');
    const writing = active && !m.pin('ram_we_n');
    const reading = active && !writing && !m.pin('ram_oe_n');
    if (!writing && this.writing) {
      this.bytes[this.stats.addr] = this.stats.data;
      this.stats.writes++;
    }
    if (this.reading && !reading) this.output(255);
    this.writing = writing;
    this.reading = reading;
    if (!reading && !writing) return;
    let addr=0;
    for (let i=0;i<17;i++) addr |= m.pin(RAM_ADDR[i])<<i;
    this.stats.addr = addr;
    if (writing) {
      let data=0;
      for (let i=0;i<8;i++) {
        const bit = m.driving(RAM_DATA[i]);
        if (bit === null) { this.writing = false; return; }
        data |= bit<<i;
      }
      this.stats.data = data;
    } else this.output(this.stats.data = this.bytes[addr]);
  }
}

// W25Q128JV 教学版默认只读。按配套 testbench 在最后一扇区放置演示字。
class Flash {
  constructor(model) {
    this.m = model;
    this.id = [0xef,0x40,0x18];
    this.data = [0xa5,0x5a,0x3c,0xc3];
    this.cmd = 0;
    this.cs = 1;
    model.set('flash_miso', 1);
  }
  step() {
    const cs = this.m.pin('flash_cs_n');
    if (cs) {
      if (!this.cs) this.m.set('flash_miso',1);
      this.cs = 1;
      return;
    }
    if (this.cs) {
      this.cs = 0;
      this.bits = this.clk = this.value = 0;
    }
    const clk = this.m.pin('flash_sck');
    if (clk === this.clk) return;
    this.clk = clk;
    if (clk) {
      this.value = (this.value << 1) | this.m.pin('flash_mosi');
      if (++this.bits === 8) this.cmd = this.value;
      if (this.bits === 32) this.addr = this.value & 0xffffff;
    } else {
      let byte = 255;
      if (this.cmd === 0x9f && this.bits >= 8) byte = this.id[(this.bits >> 3) - 1] ?? 255;
      if (this.cmd === 3 && this.bits >= 32) {
        const addr = (this.addr + (this.bits >> 3) - 4) & 0xffffff;
        byte = this.data[addr - 0xfff000] ?? 255;
      }
      this.m.set('flash_miso',(byte >> (7 - (this.bits & 7))) & 1);
    }
  }
}

// 各步长均短于对应工程最短控制脉冲；RTC 片选拉高后再切换为细采样。
export class BoardDevices {
  constructor(model, memory) {
    const out = model.info.outputs, input = model.info.inputs;
    this.memory = memory;
    this.base = memory.clocks ?? 0;
    if (out.includes('iic_scl') && input.includes('iic_sda')) this.iic = new IICBus(model,memory);
    if (out.includes('ds1302_ce') && input.includes('ds1302_data')) this.rtc = new RTC(model,memory,this.base);
    if (out.includes('ram_ce_n') && input.includes('ram_data[0]')) this.ram = new AsyncRAM(model,memory);
    if (out.includes('flash_cs_n') && input.includes('flash_miso')) this.flash = new Flash(model);
    this.next = 0;
    this.step(0);
  }
  step(t) {
    const now = this.base + t;
    this.iic?.step(now);
    this.rtc?.step(now);
    this.flash?.step();
    this.ram?.step();
    this.next = t + Math.min(this.iic ? 50 : Infinity, this.rtc ? (this.rtc.ce ? 25 : 200) : Infinity,
      this.ram ? 2 : Infinity, this.flash ? 12 : Infinity);
  }
  read(t) {
    const m = this.memory, out = {};
    if (this.iic) Object.assign(out, {adc:m.adc,dac:m.dac,eeprom:Array.from(m.eeprom),i2c:{...this.iic.stats}});
    if (this.rtc) out.rtc = this.rtc.text(this.base + t);
    if (this.ram) out.sram = {...this.ram.stats};
    if (this.flash) out.flash = {id:'EF4018',data:'A55A3CC3',cmd:this.flash.cmd};
    return out;
  }
}
