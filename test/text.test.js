import { test } from 'node:test';
import assert from 'node:assert/strict';
import { srtToVtt, toVtt, parseLrc, activeLine, baseName } from '../src/media/text.js';

test('srtToVtt añade la cabecera y cambia la coma decimal por punto', () => {
  const srt = '1\r\n00:00:01,500 --> 00:00:03,000\r\nHola\r\n';
  assert.equal(srtToVtt(srt), 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nHola\n');
});

test('toVtt no modifica un archivo que ya es WebVTT', () => {
  const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\nHola\n';
  assert.equal(toVtt(vtt, 'a.srt'), vtt);
});

test('parseLrc ordena las líneas y admite varias marcas por línea', () => {
  const lines = parseLrc('[00:10.50]Segunda\n[00:02.00][00:20.00]Estribillo\n[ar:Autor]');
  assert.deepEqual(lines.map((l) => l.t), [2, 10.5, 20]);
  assert.equal(lines[0].text, 'Estribillo');
});

test('activeLine devuelve la última línea que ya ha empezado', () => {
  const lines = [{ t: 0 }, { t: 5 }, { t: 10 }];
  assert.equal(activeLine(lines, -1), -1);
  assert.equal(activeLine(lines, 7), 1);
  assert.equal(activeLine(lines, 30), 2);
});

test('baseName quita la extensión para emparejar archivos', () => {
  assert.equal(baseName('Canción.MP3'), baseName('canción.lrc'));
});
