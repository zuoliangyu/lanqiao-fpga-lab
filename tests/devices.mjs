import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { circuit } from '../site/engine.js';
import { makeFast } from '../site/fast.js';
import { Instruments } from '../site/instruments.js';

function load(name) {
  const url = new URL('../site/samples/' + name + '.vo', import.meta.url);
  const model = circuit(readFileSync(url, 'utf8'), makeFast);
  const memory = {};
  return {model, memory, io: new Instruments(model, memory)};
}
function digits(io) {
  const symbols = [0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f,0x77,0x7c,0x39,0x5e,0x79,0x71];
  return io.read().digits.map(mask => {
    const n = symbols.indexOf(mask & 127);
    return n < 0 ? '_' : n.toString(16);
  }).join('');
}
function press({model,io}, pin, cycles) {
  model.set(pin,0);
  io.advance(cycles);
  model.set(pin,1);
  io.advance(cycles);
}

{
  const {io,model} = load('lesson007');
  io.setADC(127);
  io.advance(510000);
  assert.equal(digits(io), '_____127');
  assert.equal(model.pin('ld1'), 1);
  io.setADC(255);
  io.advance(600000);
  assert.equal(digits(io), '_____255');
  assert.throws(()=>io.setADC(-1));
  console.log('007  ADC081C021 两字节读取 127 → 255');
}
{
  const board = load('lesson008');
  press(board,'s1',1750000);
  assert.equal(board.io.read().devices.dac, 64);
  assert.equal(digits(board.io),'_____064');
  console.log('008  DAC5571 两字节写入 64');
}
{
  const board = load('lesson009');
  const {io,model,memory} = board;
  io.advance(600000);
  assert.equal(digits(io), '_____255');
  press(board, 's1', 1750000);
  assert.equal(digits(io), '_____000');
  assert.equal(io.read().devices.eeprom[240], 255);
  press(board, 's2', 1750000);
  assert.equal(io.read().devices.eeprom[240], 0);
  assert.equal(model.pin('ld1'), 1);
  assert.equal(model.pin('ld3'), 1);
  model.reset();
  const again = new Instruments(model, memory);
  again.advance(600000);
  assert.equal(digits(again),'_____000');
  console.log('009  AT24C02 地址 F0 修改、确认、复位回读');
}
{
  const {io,model,memory} = load('lesson010');
  io.setRTC('23:59:58');
  io.advance(800000);
  assert.equal(digits(io),'__235958');
  assert.equal(io.read().digits[3] & 128, 128);
  assert.equal(io.read().digits[5] & 128, 128);
  model.reset();
  const again = new Instruments(model, memory);
  assert.equal(again.read().devices.rtc, '23:59:58');
  assert.throws(()=>again.setRTC('24:00:00'));
  console.log('010  DS1302 读时分秒，复位保持');
}
{
  const {io} = load('lesson011');
  io.setADC(199);
  io.send('hello');
  io.advance(800000);
  assert.equal(io.read().devices.dac,199);
  assert.equal(io.read().rx,'world\n');
  console.log('011  ADC / DAC 回环、UART hello');
}
{
  const {io} = load('P003');
  io.setADC(128);
  io.advance(2100000);
  assert.equal(digits(io),'01281650');
  assert.equal(io.read().devices.dac,128);
  console.log('P003  16 点平均得到 1650 mV');
}
{
  const board=load('P004');
  press(board,'key_in[2]',550000);
  assert.deepEqual(board.io.read().devices.sram,{addr:0,data:165,writes:1});
  assert.equal(digits(board.io),'000001a5');
  press(board,'key_in[3]',550000);
  assert.equal(digits(board.io),'000002a5');
  console.log('P004  SRAM 写入、校验和独立读取 A5');
}
{
  const board=load('P005');
  press(board,'key_in[0]',550000);
  assert.equal(board.io.read().devices.flash.cmd,0x9f);
  assert.equal(digits(board.io),'00ef4018');
  press(board,'key_in[1]',550000);
  assert.equal(board.io.read().devices.flash.cmd,3);
  assert.equal(digits(board.io),'a55a3cc3');
  console.log('P005  SPI 模式 0 读取 ID 与扇区测试字');
}
{
  const {io}=load('T001');
  io.setADC(127);
  io.advance(800000);
  assert.equal(digits(io).slice(3,6),'127');
  io.setADC(128);
  io.advance(800000);
  assert.equal(digits(io).slice(3,6),'128');
  console.log('T001  采样跨过 127 / 128 边界');
}
{
  const {io}=load('T002');
  io.setADC(128);
  io.advance(800000);
  assert.equal(digits(io).slice(3,5),'50');
  console.log('T002  中点 ADC 显示 50%');
}
