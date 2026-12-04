import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Loudness, dbfs } from '../src/audio/loudness.js';

// Energía por canal que corresponde a una sonoridad dada (BS.1770, dos canales)
const energy = (lufs) => 10 ** ((lufs + 0.691) / 10) / 2;
const block = (lufs) => ({ ms: [energy(lufs), energy(lufs)], peak: [0.5, 0.5], tp: [0.5, 0.5] });

test('una señal constante a −23 LUFS da −23 LUFS integrados', () => {
  const m = new Loudness();
  for (let i = 0; i < 50; i++) m.push(block(-23));
  assert.ok(Math.abs(m.i - -23) < 0.01, `I = ${m.i}`);
  assert.ok(Math.abs(m.s - -23) < 0.01);
});

test('la puerta absoluta de −70 LUFS ignora el silencio', () => {
  const m = new Loudness();
  for (let i = 0; i < 30; i++) m.push(block(-23));
  for (let i = 0; i < 30; i++) m.push({ ms: [0, 0], peak: [0, 0], tp: [0, 0] });
  // Solo cuentan las tres ventanas de 400 ms que solapan el final de la señal
  assert.ok(Math.abs(m.i - -23) < 0.5, `I = ${m.i}`);
  assert.ok(m.gated.length < 35);
});

test('la puerta relativa de −10 LU descarta los pasajes muy suaves', () => {
  const m = new Loudness();
  for (let i = 0; i < 40; i++) m.push(block(-20));
  for (let i = 0; i < 40; i++) m.push(block(-45));
  assert.ok(Math.abs(m.i - -20) < 0.5, `I = ${m.i}`);
});

test('dbfs convierte amplitud lineal a decibelios', () => {
  assert.equal(dbfs(1), 0);
  assert.ok(Math.abs(dbfs(0.5) - -6.0206) < 1e-3);
  assert.equal(dbfs(0), -Infinity);
});
