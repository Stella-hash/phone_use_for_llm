import { performance } from 'node:perf_hooks';

const tolerance = 3;
const actionLimit = 3;
const windowMs = 10_000;

// On the 1000 × 461 layout, the neutral stick has a red button, a gray shaft
// and a darker gray base. Check the actual target before touching its center.
export function neutralStickVisible({ width, height, data }) {
  if (width !== 1000 || height !== 461 || data?.length !== width * height * 4) return false;
  function matches(x, y, rgb) {
    const offset = 4 * (y * width + x);
    return rgb.every((value, channel) => Math.abs(data[offset + channel] - value) <= 12);
  }
  return matches(875, 360, [236, 91, 88]) && matches(880, 372, [126, 126, 126])
    && matches(880, 404, [86, 86, 86]);
}

export function rollPulse(bankDeg, mode) {
  const dx = -Math.sign(bankDeg) * 25;
  // A 775 ms counter-pulse leveled the 15.5° calibration bank. Give the
  // timed comparison that same pulse at every starting angle.
  const holdMs = mode === 'fixed' ? 775 : Math.round(Math.min(1250, Math.max(170, 50 * Math.abs(bankDeg))));
  const tip = { id: 1, x: 880 + dx, y: 370 };
  const samples = [
    { at_ms: 0, contacts: [{ id: 1, x: 880, y: 370 }] },
    { at_ms: 75, contacts: [tip] },
    { at_ms: holdMs, contacts: [tip] },
    { at_ms: holdMs + 20, contacts: [] },
  ];
  return { dx, holdMs, samples };
}

// One operator request, from its first screenshot to handback. A pulse always
// includes a release. Only a subsequent independent screenshot can confirm level.
export async function runLevel(mode, { observe, act, now = () => performance.now() }) {
  if (!['read', 'level', 'fixed'].includes(mode)) throw new Error('Choose read, level or fixed');
  const started = now();
  const samples = [], actions = [], seen = new Set();
  const finish = status => ({ mode, status, samples, actions });
  let inBand = 0;

  while (now() - started < windowMs && samples.length < 12) {
    const before = now();
    let view;
    try { view = await observe(); }
    catch { return finish('observation_failed'); }
    const { id, bankDeg, stickVisible, trainingPrompt } = view;
    if (!id || seen.has(id)) return finish('frame_not_fresh');
    seen.add(id);
    const elapsedMs = Math.round(now() - started);
    samples.push({ elapsedMs, bankDeg, stickVisible });
    if (!stickVisible) return finish('stick_unavailable');
    if (!Number.isFinite(bankDeg)) return finish('bank_unreadable');
    if (mode === 'read') return finish('read');
    if (trainingPrompt) return finish('training_prompt');
    if (elapsedMs >= windowMs) return finish('time_limit');
    if (now() - before > 2500) return finish('observation_too_slow');
    if (Math.abs(bankDeg) > 35) return finish('outside_bank_range');

    if (Math.abs(bankDeg) <= tolerance) {
      if (++inBand === 2) return finish('level_observed_twice');
      continue;
    }
    inBand = 0;
    if (mode === 'fixed' && actions.length) continue;
    if (actions.length >= actionLimit) return finish('action_limit');
    const pulse = rollPulse(bankDeg, mode);
    if (elapsedMs + pulse.holdMs + 1000 > windowMs) return finish('time_limit');
    const action = { sample: samples.length, dx: pulse.dx, holdMs: pulse.holdMs, receipt: 'unknown' };
    actions.push(action);
    try { action.receipt = await act(id, pulse.samples); }
    catch { return finish('input_uncertain'); }
    if (action.receipt === 'not_sent') return finish('input_not_sent');
    if (action.receipt !== 'sent_unverified') return finish('input_uncertain');
  }
  return finish(samples.length >= 12 ? 'sample_limit' : 'time_limit');
}
