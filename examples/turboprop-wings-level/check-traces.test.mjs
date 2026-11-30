import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pairedTable, verifyTable } from './check-traces.mjs';

const trace = JSON.parse(await readFile(new URL('paired-traces.json', import.meta.url), 'utf8'));
const readme = await readFile(new URL('README.md', import.meta.url), 'utf8');

test('the twelve archived traces reproduce the published six-pair table', () => {
  verifyTable(pairedTable(trace), readme);
});

test('the comparison requires the original candidate and adjacent samples around seven seconds', () => {
  const wrongCandidate = structuredClone(trace);
  wrongCandidate.reportedCandidate = 'phone_use_for_llm@' + '0'.repeat(40);
  assert.throws(() => pairedTable(wrongCandidate), /historical candidate/);

  const early = structuredClone(trace);
  early.trials[0].followupSamples = early.trials[0].followupSamples.filter(([, end]) => end > 7000);
  assert.throws(() => pairedTable(early), /endpoint/);

  const late = structuredClone(trace);
  const followup = late.trials[0].followupSamples;
  followup.splice(followup.findIndex(([, end]) => end > 7000), 1);
  assert.throws(() => pairedTable(late), /endpoint/);
});

test('the comparison rejects incomplete pairs, a mismatched pulse, or incomplete time coverage', () => {
  const duplicate = structuredClone(trace);
  duplicate.trials[1] = duplicate.trials[0];
  assert.throws(() => pairedTable(duplicate), /Duplicate condition/);

  const shifted = structuredClone(trace);
  shifted.trials[0].pulses[0].afterSample = 2;
  assert.throws(() => pairedTable(shifted), /decision sample/);

  const overlapping = structuredClone(trace);
  overlapping.trials[0].pulses[0].receiptMs = overlapping.trials[0].decisionSamples[1][0] + 1;
  assert.throws(() => pairedTable(overlapping), /capture interval/);

  const short = structuredClone(trace);
  short.trials[0].followupSamples = short.trials[0].followupSamples.filter(([, end]) => end <= 7000);
  assert.throws(() => pairedTable(short), /coverage/);
});

test('a later out-of-band sample revokes an early confirmation in the seven-second window', () => {
  const drift = structuredClone(trace);
  const trial = drift.trials[0];
  const inWindow = trial.followupSamples.filter(([, end]) => end <= 7000);
  inWindow.at(-2)[2] = -4;
  assert.match(pairedTable(drift)[2], /\| — \| — \|$/);
  assert.throws(() => verifyTable(pairedTable(drift), readme), /README differs/);
});
