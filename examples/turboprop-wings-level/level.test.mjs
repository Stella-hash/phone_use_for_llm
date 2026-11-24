import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { neutralStickVisible, runLevel } from './level.mjs';
import { gamePorts } from './run.mjs';

async function fly(mode, frames, receipt = 'sent_unverified') {
  const inputs = [];
  let reads = 0;
  let elapsed = 0;
  const result = await runLevel(mode, {
    now: () => elapsed,
    async observe() {
      const frame = frames[reads++];
      if (frame === undefined) throw new Error('No more observations');
      const view = typeof frame === 'number' ? { bankDeg: frame } : frame;
      elapsed += view.captureMs ?? 100;
      return { id: String(reads), stickVisible: true, ...view };
    },
    async act(id, samples) {
      inputs.push({ id, samples });
      if (receipt instanceof Error) throw receipt;
      return receipt;
    },
  });
  return { result, inputs, reads };
}

test('adaptive corrections use the latest signed error and require two consecutive in-band frames', async () => {
  const { result, reads, inputs } = await fly('level', [18, 2, -8, 1, -2]);
  assert.equal(result.status, 'level_observed_twice');
  assert.equal(reads, 5);
  assert.deepEqual(inputs.map(input => input.id), ['1', '3']);
  assert.ok(result.actions[0].holdMs > result.actions[1].holdMs);
  for (const [index, { samples }] of inputs.entries()) {
    assert.deepEqual(samples[0].contacts, [{ id: 1, x: 880, y: 370 }]);
    assert.equal(Math.sign(samples[1].contacts[0].x - 880), index === 0 ? -1 : 1);
    assert.equal(samples[1].contacts[0].y, 370);
    assert.deepEqual(samples.at(-1).contacts, []);
    assert.ok(samples.at(-1).at_ms > samples.at(-2).at_ms);
  }
});

test('fixed uses one identical duration on either side and observes the result', async () => {
  const left = await fly('fixed', [-6, 9, 5, 1, 2]);
  const right = await fly('fixed', [20, 8, 0, 2]);
  for (const flight of [left, right]) {
    assert.equal(flight.result.status, 'level_observed_twice');
    assert.equal(flight.inputs.length, 1);
  }
  assert.equal(left.result.actions[0].holdMs, right.result.actions[0].holdMs);
  assert.equal(left.result.actions[0].dx, -right.result.actions[0].dx);
});

test('read is observation-only and active control stops on unsuitable or late views', async () => {
  for (const [mode, view, status] of [
    ['read', 18, 'read'],
    ['level', { bankDeg: 18, stickVisible: false }, 'stick_unavailable'],
    ['level', { bankDeg: null }, 'bank_unreadable'],
    ['level', { bankDeg: 18, trainingPrompt: true }, 'training_prompt'],
    ['level', { bankDeg: 18, captureMs: 3000 }, 'observation_too_slow'],
    ['level', { bankDeg: 18, captureMs: 10500 }, 'time_limit'],
    ['level', 40, 'outside_bank_range'],
  ]) {
    const flight = await fly(mode, [view]);
    assert.equal(flight.result.status, status);
    assert.equal(flight.inputs.length, 0);
  }
});

test('a duplicate frame or lost observation cannot confirm a pulse', async () => {
  const same = { id: 'same', bankDeg: 1 };
  const duplicate = await fly('level', [8, same, same]);
  assert.equal(duplicate.result.status, 'frame_not_fresh');
  assert.equal(duplicate.inputs.length, 1);
  const lost = await fly('level', [8, 1]);
  assert.equal(lost.result.status, 'observation_failed');
  assert.equal(lost.inputs.length, 1);
});

test('uncertain input is never repeated and three unsuccessful corrections end the request', async () => {
  for (const [receipt, status] of [
    ['not_sent', 'input_not_sent'], ['unconfirmed', 'input_uncertain'], [new Error('disconnected'), 'input_uncertain'],
  ]) {
    const flight = await fly('level', [10, 10], receipt);
    assert.equal(flight.result.status, status);
    assert.equal(flight.inputs.length, 1);
    assert.equal(flight.reads, 1);
  }
  const flight = await fly('level', [11, 10, 8, 7]);
  assert.equal(flight.result.status, 'action_limit');
  assert.equal(flight.inputs.length, 3);
});

test('neutral stick recognition requires the red button, shaft and base in this layout', () => {
  const image = new PNG({ width: 1000, height: 461 });
  const samples = [[875, 360, [236, 91, 88]], [880, 372, [126, 126, 126]], [880, 404, [86, 86, 86]]];
  for (const [x, y, rgb] of samples) image.data.set(rgb, 4 * (y * image.width + x));
  assert.equal(neutralStickVisible(image), true);
  for (const [x, y, rgb] of samples) {
    const offset = 4 * (y * image.width + x);
    image.data[offset] = 0;
    assert.equal(neutralStickVisible(image), false);
    image.data.set(rgb, offset);
  }
});

test('MCP screenshots require a PNG paired with its own pixel geometry and one-use token', async () => {
  const png = PNG.sync.write(new PNG({ width: 2, height: 3 }));
  const block = { type: 'image', mimeType: 'image/png', data: png.toString('base64') };
  const frame = { id: 'capture', width: 2, height: 3, coordinates: 'image-pixels', one_use: true };
  const result = { content: [block, { type: 'text', text: 'Screenshot\nPRESS TO CONTINUE' }], structuredContent: { frame } };
  const ports = gamePorts({ callTool: async () => result });
  const observation = await ports.observe();
  assert.equal(observation.id, 'capture');
  assert.equal(observation.stickVisible, false);
  assert.equal(observation.bankDeg, null);
  assert.equal(observation.trainingPrompt, true);
  for (const change of [{ width: 3 }, { height: 2 }, { id: '' }, { coordinates: 'normalized' }, { one_use: false }]) {
    result.structuredContent.frame = { ...frame, ...change };
    await assert.rejects(ports.observe());
  }
  result.structuredContent.frame = frame;
  result.content = [{ ...block, mimeType: 'image/jpeg' }];
  await assert.rejects(ports.observe());
});

test('MCP touch binds exactly one request to the source frame and verifies the receipt', async () => {
  const samples = [{ at_ms: 0, contacts: [{ id: 1, x: 880, y: 370 }] }, { at_ms: 100, contacts: [] }];
  const receipt = { based_on_frame_id: 'capture', requests_started: 1, requests_acknowledged: 1, status: 'sent_unverified' };
  const result = { structuredContent: {} };
  const ports = gamePorts({ async callTool(request) {
    assert.deepEqual(request, { name: 'act', arguments: {
      steps: [{ type: 'touch', frame_id: 'capture', samples }], observe: 'none', include_image: false,
    } });
    return result;
  } });
  for (const [change, expected] of [
    [{}, 'sent_unverified'], [{ status: 'not_sent' }, 'not_sent'],
    [{ based_on_frame_id: 'other' }, 'unconfirmed'], [{ requests_started: 2 }, 'unconfirmed'],
    [{ requests_acknowledged: 0 }, 'unconfirmed'], [{ status: 'unconfirmed' }, 'unconfirmed'],
    [{ status: 'not_sent', based_on_frame_id: 'other' }, 'unconfirmed'],
  ]) {
    result.structuredContent.input_receipt = { ...receipt, ...change };
    assert.equal(await ports.act('capture', samples), expected);
  }
  result.structuredContent.input_receipt = receipt;
  result.isError = true;
  assert.equal(await ports.act('capture', samples), 'unconfirmed');
});
