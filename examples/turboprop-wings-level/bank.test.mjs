import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { readBank } from './bank.mjs';
import { runLevel } from './level.mjs';
import { gamePorts } from './run.mjs';

// Draw lines, including the scale ticks that a clipped roll marker leaves
// behind. These fixtures contain no captured game art.
function line(image, [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  for (let y = Math.floor(Math.min(y1, y2) - 1); y <= Math.ceil(Math.max(y1, y2) + 1); y++) {
    for (let x = Math.floor(Math.min(x1, x2) - 1); x <= Math.ceil(Math.max(x1, x2) + 1); x++) {
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
      const distance = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
      const i = (y * image.width + x) * 4 + 1;
      image.data[i] = Math.max(image.data[i], Math.round(215 * Math.max(0, 1 - distance)));
    }
  }
}

function mark(image, angle, vertices) {
  const a = angle * Math.PI / 180;
  const points = vertices.map(([u, r]) => [
    138.2 + r * Math.sin(a) + u * Math.cos(a),
    84 - r * Math.cos(a) + u * Math.sin(a)
  ]);
  for (let i = 1; i < points.length; i++) line(image, points[i - 1], points[i]);
}

function hud({ reference = 0, indicator = 0, showReference = true, showIndicator = true, tapes = true } = {}) {
  const image = { width: 1000, height: 461, data: Buffer.alloc(1000 * 461 * 4) };
  if (tapes) {
    for (const x of [94, 182]) line(image, [x, 38], [x, 133]);
  }
  for (const offset of [-30, -20, -10, 10, 20, 30]) {
    mark(image, reference + offset, [[0, 57.2], [0, 60.1]]);
  }
  if (showReference) {
    mark(image, reference, [[-2.1, 60.1], [2.1, 60.1], [0, 56.9], [-2.1, 60.1]]);
  }
  if (showIndicator) {
    mark(image, indicator, [[0, 54.3], [-4.2, 47], [4.2, 47], [0, 54.3]]);
    mark(image, indicator, [[-1.7, 51.7], [1.7, 51.7]]);
  }
  return image;
}

test('bank sign follows the angle between the two pointers in both cameras', () => {
  for (const [reference, indicator] of [[0, 0], [26, 0], [-34, 0], [0, -9], [0, 14]]) {
    const expected = reference - indicator;
    const angle = readBank(hud({ reference, indicator }));
    assert.ok(angle !== null && Math.abs(angle - expected) <= 1.5, `expected ${expected}°, got ${angle}`);
  }
});

test('a missing or out-of-range pointer cannot be replaced by a scale tick', () => {
  assert.equal(readBank(hud({ showReference: false })), null);
  assert.equal(readBank(hud({ showIndicator: false })), null);
  assert.equal(readBank(hud({ reference: -65 })), null);
});

test('missing HUD tapes, competing pointers and changed geometry are unreadable', () => {
  assert.equal(readBank(hud({ tapes: false })), null);
  const image = hud();
  mark(image, 19, [[-2.1, 60.1], [2.1, 60.1], [0, 56.9], [-2.1, 60.1]]);
  assert.equal(readBank(image), null);
  assert.equal(readBank({ ...image, height: 462 }), null);
});

test('instrument marks on a blank screen or a generic banner cannot admit game input', async () => {
  const caption = 'configured-usb-phone 的截图，1000x461 像素。\nOCR (x,y): '
    + '"ALIGN WITH THE RUNWAY" (500,16) | "Fly through the checkpoints" (498,40)';
  for (const withBanner of [false, true]) {
    const image = hud({ reference: 18 });
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    for (const [x, y, rgb] of [[875, 360, [236, 91, 88]], [880, 372, [126, 126, 126]], [880, 404, [86, 86, 86]]]) {
      image.data.set(rgb, 4 * (y * image.width + x));
    }
    if (withBanner) {
      for (let y = 0; y < 70; y++) {
        for (let x = 360; x < 640; x++) image.data.set([120, 155, 120], 4 * (y * image.width + x));
      }
    }
    const result = { content: [{ type: 'text', text: caption },
      { type: 'image', mimeType: 'image/png', data: PNG.sync.write(image).toString('base64') }],
      structuredContent: { frame: { id: 'decoy', one_use: true, coordinates: 'image-pixels', width: 1000, height: 461 } } };
    const calls = [];
    const ports = gamePorts({ async callTool({ name }) { calls.push(name); return result; } });
    const flight = await runLevel('level', ports);
    assert.equal(flight.samples[0].stickVisible, true);
    assert.ok(Math.abs(flight.samples[0].bankDeg) > 3);
    assert.equal(flight.status, 'scene_unrecognized');
    assert.deepEqual(flight.actions, []);
    assert.equal(await ports.act('decoy', []), 'not_sent');
    assert.deepEqual(calls, ['screenshot']);
  }
});
