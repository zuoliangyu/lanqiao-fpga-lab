import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { circuit } from '../site/engine.js';

const source = n => readFileSync(new URL('../site/samples/lesson00' + n + '.vo', import.meta.url), 'utf8');
const net = n => circuit(source(n));
function byte(m, name = 'led') {
  const bits = m.read();
  let result = 0;
  for (let i = 0; i < 8; i++) result |= bits[name + '[' + i + ']'] << i;
  return result;
}

const fixed = net(1);
assert.equal(byte(fixed), 254);
assert.equal(byte(circuit(source(1).replace('.i(gnd)', '.i(vcc)'))), 255);
assert.throws(() => circuit('module top(); endmodule'));
assert.throws(() => circuit(source(1).replace('.oe(vcc)', '.oe(gnd)')));
assert.throws(() => circuit(source(1).replace('cycloneive_io_obuf', 'mystery')));
assert.throws(() => circuit(source(1).replace('assign led[0]', 'assign led[3]')));
assert.throws(() => circuit(source(2).replace('.d(\\timer|Add0~0_combout )', '.d(unknown)')));
console.log('001 · Constant wiring and invalid inputs OK');

const count = net(3);
assert.equal(byte(count), 255);
assert.throws(() => count.advance(-1));
assert.throws(() => count.set('clk', 1));
assert.throws(() => count.set('s1', 2));
count.set('s1', 0);
count.advance(1500000);
assert.equal(byte(count), 255);
count.advance(1);
assert.equal(byte(count), 254);
count.advance(1600000);
assert.equal(byte(count), 254);
count.set('s1', 1);
count.advance(1600000);
count.set('s1', 0);
count.advance(1600000);
assert.equal(byte(count), 253);
count.set('rst_n', 0);
assert.equal(byte(count), 255);
count.reset();
assert.equal(byte(count), 255);
console.log('003 · Press, hold, release and reset OK');

const display = net(4);
const digits = [0xf9, 0xa4, 0xb0, 0x19, 0x92, 0x82, 0xf8, 0x80];
for (const [i, mask] of digits.entries()) {
  assert.equal(byte(display,'wela'), 255 ^ (1 << i));
  assert.equal(byte(display,'dula'), mask);
  display.advance(50000);
}
assert.equal(byte(display,'wela'), 254);
console.log('004 · Scan of 1234.5678 OK');

const uart = net(6);
assert.equal(uart.read().uart_tx, 1);
for (const value of [0x41, 0x5a, 0x00, 0xff]) {
  const period = 434;
  let rxBits = [0,...Array.from({length:8},(_,i) => value >> i & 1),1];
  for (let bit of rxBits) {
    uart.set('uart_rx', bit);
    uart.advance(period);
  }
  assert.equal(byte(uart), value ^ 255);
  // The echo starts just after the receiver samples the stop bit.
  assert.equal(uart.read().uart_tx, 0);
  let echoed = 0;
  for (let bit = 0; bit < 8; bit++) {
    uart.advance(period);
    echoed |= uart.read().uart_tx << bit;
  }
  assert.equal(echoed, value);
  uart.advance(period);
  assert.equal(uart.read().uart_tx, 1);
  uart.advance(period);
}
console.log('006 · UART 8N1 echo OK');

const tone = net(5);
tone.advance(24999);
assert.equal(tone.read().buzz, 0);
tone.advance(1);
assert.equal(tone.read().buzz, 1);
tone.advance(25000);
assert.equal(tone.read().buzz, 0);
tone.advance(4950000);
assert.equal(tone.read().ld1, 1);
tone.advance(25001);
assert.equal(tone.read().buzz, 0);
console.log('005 · 1 kHz tone, 100 ms gate OK');

const run = net(2);
assert.equal(byte(run), 254);
run.advance(12499999);
assert.equal(byte(run), 254);
run.advance(1);
assert.equal(byte(run), 253);
console.log('002 · Exact 250 ms boundary OK');

// When the open-drain SDA releases, only the external value should be seen.
// At the first START the internal driver pulls the pin low even against a 1.
const bus = net(7);
assert.deepEqual(bus.info.inouts, ['iic_sda']);
assert.equal(bus.driving('iic_sda'), null);
bus.set('iic_sda', 0);
assert.equal(bus.read().iic_sda, 0);
bus.set('iic_sda', 1);
assert.equal(bus.pin('iic_sda'), 1);
bus.advance(129);
assert.equal(bus.driving('iic_sda'), 0);
assert.equal(bus.read().iic_sda, 0);
bus.reset();
assert.equal(bus.driving('iic_sda'), null);
assert.equal(bus.pin('iic_sda'), 1);
assert.throws(() => bus.set('iic_scl', 0));
console.log('007 · Open-drain arbitration and release OK');

const mem = circuit(readFileSync(new URL('../site/samples/P004.vo', import.meta.url),'utf8'));
assert.equal(mem.info.inouts.length, 8);
for (let i = 0; i < 4; i++) assert.equal(mem.pin('key_in['+i+']'), 1);
for (const [i, name] of mem.info.inouts.entries()) {
  assert.equal(mem.driving(name), null);
  mem.set(name, (0xa5 >> i) & 1);
}
assert.equal(byte(mem,'ram_data'), 0xa5);
console.log('P004 · Independent external drive on eight released pins OK');

// Inspect all eight M9K bit planes on the actual 011 receiver path, without
// the event accelerator, so this test is also a reference for accelerated I/O.
const design = readFileSync(new URL('../site/samples/lesson011.vo', import.meta.url),'utf8');
let blocks;
const board = circuit(design, model => { blocks = model.ram; });
assert.equal(board.info.ram, 8);
assert.throws(() => circuit(design.replace('.port_a_data_width = 1;', '.port_a_data_width = 2;')), /M9K/);
board.advance(30);
for (let value of [0xff,0,0xff]) {
  for (let level of [0,...Array.from({length:8},(_,i) => value >> i & 1),1]) {
    board.set('uart_rx',level);
    board.advance(434);
  }
}
for (const block of blocks) assert.deepEqual([...block.storage.slice(0,4)], [1,0,1,0]);
board.reset();
for (const block of blocks) assert.equal(block.storage.some(Boolean), false);
console.log('011 · Dual-port M9K write addressing and reset OK');
