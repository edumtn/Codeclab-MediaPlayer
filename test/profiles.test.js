import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/qc/profiles.js';

const song = (I, TP) => ({ audio: { codec_name: 'mp3' }, loudness: { I, TP, LRA: 6 } });

test('una canción a −14 LUFS y −1,5 dBTP es apta para Spotify', () => {
  const r = evaluate('music', song(-14, -1.5));
  assert.equal(r.status, 'ok');
});

test('una canción demasiado fuerte recibe un aviso y un fallo de pico real', () => {
  const r = evaluate('music', song(-6.5, -0.2));
  assert.equal(r.status, 'fail');
  assert.equal(r.rows.find((x) => x.name === 'Sonoridad integrada').status, 'warn');
});

test('EBU R128 tolera ±0,5 LU alrededor de −23 LUFS', () => {
  assert.equal(evaluate('tv', song(-23.4, -2)).rows[0].status, 'ok');
  assert.equal(evaluate('tv', song(-22.2, -2)).rows[0].status, 'warn');
  assert.equal(evaluate('tv', song(-20, -2)).rows[0].status, 'fail');
});
