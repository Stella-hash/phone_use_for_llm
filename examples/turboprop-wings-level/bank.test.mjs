import assert from 'node:assert/strict';
import test from 'node:test';
import { readBank } from './bank.mjs';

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
