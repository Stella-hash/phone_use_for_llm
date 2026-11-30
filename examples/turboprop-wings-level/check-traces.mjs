import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const setupHolds = [475, 900, 1400];
const tableHeader = '| Starting input | Start, level / fixed | Last angle, level | Last angle, fixed | Confirmed, level | Confirmed, fixed |';

function exactFields(object, fields) {
  assert.deepEqual(Object.keys(object).sort(), [...fields].sort(), 'Unexpected fields in paired trace');
}

function summarize(trial) {
  exactFields(trial, ['setupDxPx', 'setupHoldMs', 'mode', 'decisionSamples', 'followupSamples', 'pulses']);
  const { setupDxPx, setupHoldMs, mode, decisionSamples, followupSamples, pulses } = trial;
  assert([-25, 25].includes(setupDxPx) && setupHolds.includes(setupHoldMs), 'Unknown starting input');
  assert(mode === 'level' || mode === 'fixed', 'Unknown comparison method');
  assert(Array.isArray(decisionSamples) && decisionSamples.length >= 2, 'Missing decision samples');
  assert(Array.isArray(followupSamples) && followupSamples.length > 0, 'Missing follow-up samples');
  const samples = [...decisionSamples, ...followupSamples];
  let previousReturn = -Infinity;
  for (const sample of samples) {
    assert(Array.isArray(sample) && sample.length === 3, 'Expected capture start, return and bank');
    const [start, end, bank] = sample;
    assert(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= previousReturn && start < end,
      'Overlapping or unordered captures');
    assert(Number.isFinite(bank) && Math.abs(bank) <= 35 && Number.isInteger(bank * 2), 'Invalid HUD bank reading');
    previousReturn = end;
  }
  const [, zero, initialBank] = samples[0];
  assert.equal(zero, 0, 'Origin must be the first returned decision frame');
  assert(Math.sign(initialBank) === Math.sign(setupDxPx) && Math.abs(initialBank) > 3, 'Invalid starting bank');
  const firstPastWindow = samples.findIndex(([, end]) => end > 7000);
  assert(firstPastWindow > 0, 'Observation coverage must extend past the comparison window');
  const lastInWindow = samples[firstPastWindow - 1][1];
  // The published endpoint range is rounded to tenths of a second. The
  // earliest observed endpoint is 5979 ms, which displays as 6.0 seconds.
  assert(lastInWindow >= 5950 && samples[firstPastWindow][1] - lastInWindow <= 1100,
    'Missing adjacent capture coverage at the seven-second endpoint');

  // These flights used the November 23 pulse law and the original two-frame
  // endpoint. Keep the historical evidence independent of later controller edits.
  const corrections = [];
  for (const [index, [, , bank]] of decisionSamples.entries()) {
    if (Math.abs(bank) > 3 && (mode === 'level' || corrections.length === 0)) corrections.push(index + 1);
  }
  assert.deepEqual(pulses.map(pulse => pulse.afterSample), corrections, 'Pulse does not match its decision sample');
  for (const pulse of pulses) {
    exactFields(pulse, ['afterSample', 'requestedMs', 'receiptMs', 'dxPx', 'holdMs', 'receipt']);
    const index = pulse.afterSample - 1;
    const [, sampleReturned, bank] = decisionSamples[index];
    const nextCaptureStart = samples[index + 1][0];
    assert(Number.isSafeInteger(pulse.requestedMs) && Number.isSafeInteger(pulse.receiptMs)
      && sampleReturned <= pulse.requestedMs && pulse.receiptMs <= nextCaptureStart, 'Pulse outside capture interval');
    const expectedHold = mode === 'fixed' ? 775 : Math.max(170, Math.min(1250, Math.round(50 * Math.abs(bank))));
    assert.equal(pulse.holdMs, expectedHold, 'Unexpected recorded hold');
    assert.equal(pulse.dxPx, -25 * Math.sign(bank), 'Unexpected recorded displacement');
    assert(pulse.receiptMs - pulse.requestedMs >= pulse.holdMs + 20, 'Receipt predates scheduled release');
    assert.equal(pulse.receipt, 'sent_unverified', 'Missing local pulse receipt');
  }

  let consecutive = 0;
  let confirmedMs = null;
  let lastBank = initialBank;
  for (const [, returnedMs, bank] of samples) {
    if (returnedMs > 7000) break;
    lastBank = bank;
    if (Math.abs(bank) <= 3) {
      if (++consecutive === 2) confirmedMs = returnedMs;
    } else {
      consecutive = 0;
      confirmedMs = null;
    }
  }
  return { initialBank, lastBank, confirmedMs };
}

const degrees = value => `${value < 0 ? '−' : value > 0 ? '+' : ''}${Math.abs(value)}°`;
const seconds = value => value === null ? '—' : `${(value / 1000).toFixed(1)} s`;

export function pairedTable(trace) {
  exactFields(trace, ['study', 'reportedCandidate', 'sampleColumns', 'trials']);
  assert.equal(trace.study, 'Turboprop C-400 Landing, Codex-E, 2026-11-23');
  assert.equal(trace.reportedCandidate, 'phone_use_for_llm@758d65ad8fbdc1881e09eb4230e9744f1a67b710',
    'Unexpected historical candidate');
  assert.deepEqual(trace.sampleColumns, ['captureStartMs', 'captureReturnedMs', 'bankDeg']);
  assert.equal(trace.trials.length, 12, 'Expected six paired conditions');
  const results = new Map();
  for (const trial of trace.trials) {
    const result = summarize(trial);
    const key = `${trial.setupDxPx}/${trial.setupHoldMs}/${trial.mode}`;
    assert(!results.has(key), 'Duplicate condition and method');
    results.set(key, result);
  }
  const rows = [tableHeader, '| --- | ---: | ---: | ---: | ---: | ---: |'];
  for (const hold of setupHolds) {
    for (const dx of [-25, 25]) {
      const level = results.get(`${dx}/${hold}/level`);
      const fixed = results.get(`${dx}/${hold}/fixed`);
      assert(level && fixed, 'Missing method in pair');
      const start = `${degrees(level.initialBank)} / ${degrees(fixed.initialBank)}`;
      const columns = [`${dx < 0 ? 'Left' : 'Right'} ${hold} ms`, start, degrees(level.lastBank),
        degrees(fixed.lastBank), seconds(level.confirmedMs), seconds(fixed.confirmedMs)];
      rows.push(`| ${columns.join(' | ')} |`);
    }
  }
  return rows;
}

export function verifyTable(rows, readme) {
  const lines = readme.split(/\r?\n/);
  const start = lines.indexOf(tableHeader);
  assert(start >= 0, 'Paired flights table missing from README');
  assert.deepEqual(lines.slice(start, start + rows.length), rows, 'README differs from the trace');
  assert(!lines[start + rows.length]?.startsWith('|'), 'Unexpected extra row in the README table');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [data, readme] = await Promise.all(['paired-traces.json', 'README.md'].map(
    name => readFile(new URL(name, import.meta.url), 'utf8')));
  const rows = pairedTable(JSON.parse(data));
  console.log(rows.join('\n'));
  verifyTable(rows, readme);
}
