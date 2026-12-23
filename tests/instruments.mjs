import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { circuit } from '../site/engine.js';
import { Instruments } from '../site/instruments.js';

function load(n) {
  const file = new URL('../site/samples/lesson00' + n + '.vo', import.meta.url);
  const model = circuit(readFileSync(file, 'utf8'));
  return [model, new Instruments(model)];
}

// 不接仪表时只转交一次，零拍不推进。
{
  const calls = [];
  const panel = new Instruments({info: {inputs: [], outputs: []}, advance(n) { calls.push(n); }});
  panel.advance(0);
  panel.advance(12500000);
  assert.deepEqual(calls, [12500000]);
  assert.throws(() => panel.advance(-1), RangeError);
  assert.throws(() => panel.send('A'), /uart_rx/);
}

{
  const [model, panel] = load(4);
  const all = [0x06, 0x5b, 0x4f, 0xe6, 0x6d, 0x7d, 0x07, 0x7f];
  panel.advance(49999);
  assert.deepEqual(panel.read().digits, [6, 0, 0, 0, 0, 0, 0, 0]);
  panel.advance(1);
  assert.equal(model.read()['wela[1]'], 0);
  assert.equal(panel.read().digits[1], 0x5b);
  panel.advance(350000);
  assert.deepEqual(panel.read().digits, all);
  panel.advance(37037);
  assert.deepEqual(panel.read().digits, all);
  model.reset();
  assert.deepEqual(new Instruments(model).read().digits, [6, 0, 0, 0, 0, 0, 0, 0]);
  console.log('004  八位段码与小数点、切位边界、复位通过');
}

{
  const [model, panel] = load(5);
  panel.advance(24999);
  assert.equal(model.read().buzz, 0);
  panel.advance(1);
  assert.equal(model.read().buzz, 1);
  panel.advance(50000);
  assert.equal(panel.read().hz, 1000);
  assert.equal(model.read().ld1, 0);
  panel.advance(5000000 - 75000);
  assert.equal(model.read().ld1, 1);
  panel.advance(60000);
  assert.equal(panel.read().hz, 0);
  assert.equal(model.read().buzz, 0);
  console.log('005  1 kHz、100 ms 发声窗、停振通过');
}

{
  const [model, panel] = load(6);
  assert.equal(panel.uart_rx, 1);
  panel.send('A');
  assert.equal(panel.read().pending, 1);
  assert.equal(panel.uart_rx, 0);
  panel.advance(433);
  assert.equal(panel.uart_rx, 0);
  panel.advance(1);
  assert.equal(panel.read().uart_rx, 1);
  panel.advance(9 * 434);
  assert.equal(panel.read().pending, 0);
  assert.equal(panel.read().rx, '');
  const lights = () => {
    const pins = model.read();
    let lit = 0;
    for (let i = 0; i < 8; ++i) lit |= (1 - pins['led[' + i + ']']) << i;
    return lit;
  };
  assert.equal(lights(), 0x41);
  panel.advance(5000);
  assert.equal(panel.read().rx, 'A');
  panel.clear();
  assert.equal(panel.read().rx, '');
  const bytes = Uint8Array.of(0x00, 0xff, 0x55, 0xaa);
  panel.send(bytes);
  for (let i = 0; i < 620; i++) panel.advance(41);
  assert.equal(lights(), 0xaa);
  assert.equal(panel.read().pending, 0);
  assert.equal(panel.read().rx, String.fromCharCode(...bytes));
  assert.throws(() => panel.send('蓝'), /单字节/);
  console.log('006  115200 8N1、收发时序、LED、连续 00 FF 55 AA 回显通过');
}
