import { BoardDevices } from './devices.js';
// CT137A，50 MHz。只观察模型的实际输出，不从文件名或课程编号推算结果。
const BOARD_HZ = 50_000_000;
const SCAN_WINDOW = BOARD_HZ * 8 / 1000;
const BIT_CLOCKS = Math.floor(BOARD_HZ / 115200); // 与 uart_rx.v、uart_tx.v 的 BAUD_DIV 一致
const TX_POLL = Math.floor(BIT_CLOCKS / 16);
const DIGIT_PINS = Array.from({length: 8}, (_, i) => 'wela[' + i + ']');
const SEGMENT_PINS = Array.from({length: 8}, (_, i) => 'dula[' + i + ']');

export class Instruments {
  constructor(model, memory = {}) {
    this.devices = new BoardDevices(model, memory);
    this.model = model;
    const {inputs, outputs} = model.info;
    this.display = [...DIGIT_PINS, ...SEGMENT_PINS].every(pin => outputs.includes(pin));
    this.buzzer = outputs.includes('buzz');
    this.serialIn = inputs.includes('uart_rx');
    this.serialOut = outputs.includes('uart_tx');
    this.time = 0;
    this.lastLit = new Float64Array(64).fill(-Infinity);
    this.lastRise = -Infinity;
    this.period = 0;
    this.rx = '';
    this.queue = [];
    this.uart_rx = 1;
    this.driveAt = Infinity;
    this.sampleAt = Infinity;
    this.poll = this.serialOut ? TX_POLL : this.buzzer ? 250 : Infinity;
    this.scanAt = this.display ? 1000 : Infinity;
    this.pollAt = this.poll;
    if (this.serialIn) model.set('uart_rx', 1);
    if (this.display || this.poll !== Infinity) {
      const pins = model.read();
      this.prevBuzz = pins.buzz;
      this.prevTx = pins.uart_tx;
      if (this.display) this.sampleDisplay(pins);
    }
  }

  sampleDisplay(pins) {
    // 段、位都是低有效。窗口内有过点亮时间的段保留，COM1 在最左边。
    for (let pos = 0; pos < 8; pos++) {
      if (pins[DIGIT_PINS[pos]] !== 0) continue;
      for (let bit = 0; bit < 8; bit++) {
        if (pins[SEGMENT_PINS[bit]] === 0) this.lastLit[pos * 8 + bit] = this.time;
      }
    }
  }

  sampleBuzz(value) {
    // 两个上升沿之间量周期。停振后清空上一串脉冲，避免把静音间隔算成低频。
    if (this.time - this.lastRise > (this.period ? this.period * 1.5 : BOARD_HZ / 20)) {
      this.lastRise = -Infinity;
      this.period = 0;
    }
    if (value && !this.prevBuzz) {
      if (this.lastRise !== -Infinity) this.period = this.time - this.lastRise;
      this.lastRise = this.time;
    }
    this.prevBuzz = value;
  }

  send(text) {
    if (!this.serialIn) throw Error('当前网表没有 uart_rx 引脚');
    const data = typeof text === 'string' ? Array.from(text, c => c.codePointAt(0)) : text;
    if (!data.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) {
      throw Error('串口仅接受单字节字符或字节数组');
    }
    for (const byte of data) this.queue.push(byte);
    if (this.queue.length && this.driveAt === Infinity) {
      this.sendBit = 0;
      this.drive();
    }
  }

  drive() {
    if (this.sendBit === 10) {
      this.queue.shift();
      this.sendBit = 0;
    }
    if (!this.queue.length) {
      this.driveAt = Infinity;
      return; // 停止位已将线拉高
    }
    const bit = this.sendBit++;
    this.uart_rx = bit === 0 ? 0 : bit === 9 ? 1 : (this.queue[0] >> (bit - 1)) & 1;
    this.model.set('uart_rx', this.uart_rx);
    this.driveAt = this.time + BIT_CLOCKS;
  }

  observeTx(value) {
    if (this.sampleAt === Infinity && this.prevTx && !value) {
      this.receiveBit = -1;
      this.byte = 0;
      this.sampleAt = this.time + BIT_CLOCKS / 2;
    }
    this.prevTx = value;
    if (this.time !== this.sampleAt) return;
    const bit = this.receiveBit++;
    this.sampleAt += BIT_CLOCKS;
    if (bit < 0) {
      if (value) this.sampleAt = Infinity; // 半位后已恢复高电平，丢弃毛刺
    } else if (bit < 8) {
      this.byte |= value << bit;
    } else {
      if (value) this.rx = (this.rx + String.fromCharCode(this.byte)).slice(-4096);
      this.sampleAt = Infinity;
    }
  }

  advance(n) {
    if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(this.time + n)) {
      throw RangeError('时钟数必须是非负安全整数');
    }
    const end = this.time + n;
    // 保持跨调用的采样相位；单步、分批和一次推进结果一致。
    while (this.time < end) {
      const t = Math.min(end, this.pollAt, this.driveAt, this.sampleAt, this.scanAt, this.devices.next);
      this.model.advance(t - this.time);
      this.time = t;
      if (t === this.devices.next) this.devices.step(t);
      // 大工程每次串口轮询只取一个引脚；数码管独立按 20 µs 采样。
      if (t === this.scanAt) {
        this.sampleDisplay(this.model.read());
        this.scanAt += 1000;
      }
      if (this.serialOut && (t === this.pollAt || t === this.sampleAt)) {
        this.observeTx(this.model.pin("uart_tx"));
      }
      if (t === this.pollAt) {
        if (this.buzzer) this.sampleBuzz(this.model.pin("buzz"));
        this.pollAt += this.poll;
      }
      if (t === this.driveAt) this.drive();
    }
    this.devices.memory.clocks = this.devices.base + this.time;
  }

  setADC(code) {
    if (!Number.isInteger(code) || code < 0 || code > 255) throw Error('ADC 码值应在 0～255 之间');
    this.devices.memory.adc = code;
  }

  setRTC(text) {
    if (!this.devices.rtc) throw Error('本工程没有 DS1302');
    this.devices.rtc.set(text, this.devices.base + this.time);
  }

  clear() { this.rx = ''; }

  read() {
    const digits = Array(8).fill(0);
    if (this.display) {
      for (let i = 0; i < 64; i++) {
        if (this.time - this.lastLit[i] < SCAN_WINDOW) digits[i >> 3] |= 1 << (i & 7);
      }
    }
    return {
      digits, hz: this.period ? BOARD_HZ / this.period : 0,
      devices: this.devices.read(this.time),
      rx: this.rx, pending: this.queue.length, uart_rx: this.uart_rx
    };
  }
}


