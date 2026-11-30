import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const tolerance = 3;
const actionLimit = 3;
const windowMs = 10_000;
const confirmationGapMs = 500;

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

export function activeSceneStop({ phase, sceneVisible }) {
  if (phase === 'training') return 'training_prompt';
  if (phase !== 'alignment') return 'phase_unrecognized';
  if (sceneVisible !== true) return 'scene_unrecognized';
  return null;
}

// One operator request, from its first screenshot to handback. A pulse always
// includes a release. The confirming capture must start at least 500 ms after
// the preceding in-band observation returned.
export async function runLevel(mode, { observe, act, now = () => performance.now(), wait = delay }) {
  if (!['read', 'level', 'fixed'].includes(mode)) throw new Error('Choose read, level or fixed');
  const started = now();
  const deadline = started + windowMs;
  const samples = [], actions = [], seen = new Set();
  const finish = status => ({ mode, status, samples, actions });
  let confirmAfter = null;

  while (samples.length < 12) {
    if (confirmAfter !== null) {
      const remaining = confirmAfter - now();
      if (remaining > 0) await wait(Math.ceil(remaining));
    }
    const before = now();
    if (before >= deadline) return finish('time_limit');
    let view;
    try { view = await observe(); }
    catch { return finish('observation_failed'); }
    const received = now();
    const { id, bankDeg, stickVisible } = view;
    if (!id || seen.has(id)) return finish('frame_not_fresh');
    seen.add(id);
    samples.push({ captureStartedMs: Math.round(before - started), elapsedMs: Math.round(received - started),
      bankDeg, stickVisible });
    if (stickVisible !== true) return finish('stick_unavailable');
    if (!Number.isFinite(bankDeg)) return finish('bank_unreadable');
    if (mode === 'read') return finish('read');
    const sceneStop = activeSceneStop(view);
    if (sceneStop) return finish(sceneStop);
    if (received >= deadline) return finish('time_limit');
    if (received - before > 2500) return finish('observation_too_slow');
    if (Math.abs(bankDeg) > 35) return finish('outside_bank_range');

    if (Math.abs(bankDeg) <= tolerance) {
      if (confirmAfter !== null && before >= confirmAfter) return finish('level_observed_twice');
      confirmAfter = received + confirmationGapMs;
      if (confirmAfter >= deadline) return finish('time_limit');
      continue;
    }
    confirmAfter = null;
    if (mode === 'fixed' && actions.length) continue;
    if (actions.length >= actionLimit) return finish('action_limit');
    const pulse = rollPulse(bankDeg, mode);
    if (now() + pulse.holdMs + 1000 > deadline) return finish('time_limit');
    const action = { sample: samples.length, dx: pulse.dx, holdMs: pulse.holdMs, receipt: 'unknown' };
    actions.push(action);
    try { action.receipt = await act(id, pulse.samples); }
    catch { return finish('input_uncertain'); }
    if (action.receipt === 'not_sent') return finish('input_not_sent');
    if (action.receipt !== 'sent_unverified') return finish('input_uncertain');
  }
  return finish('sample_limit');
}
