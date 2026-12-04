import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtTime, fmtNum, fmtBytes } from '../src/ui.js';

test('fmtTime muestra horas solo cuando hacen falta', () => {
  assert.equal(fmtTime(65), '1:05');
  assert.equal(fmtTime(3725), '1:02:05');
  assert.equal(fmtTime(NaN), '0:00');
});

test('fmtNum usa coma decimal y signo menos tipográfico', () => {
  assert.equal(fmtNum(-14.04), '−14,0');
  assert.equal(fmtNum(1234.5, 0), '1235');
});

test('fmtBytes elige la unidad y separa la cifra con un espacio fijo', () => {
  assert.equal(fmtBytes(1.5e6), '1,5 MB');
  assert.equal(fmtBytes(2.25e9), '2,25 GB');
});
