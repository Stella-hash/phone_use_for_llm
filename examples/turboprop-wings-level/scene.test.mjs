import assert from 'node:assert/strict';
import test from 'node:test';
import { alignmentPhase } from './scene.mjs';

const title = '"ALIGN WITH THE RUNWAY" (500,16)';
const instruction = '"Fly through the checkpoints to align the aircraft" (498,40)';
const prompt = '"PRESS TO CONTINUE WHEN READY..." (500,218)';
const captions = ['Screenshot of configured-usb-phone, 1000x461 pixels.', 'configured-usb-phone 的截图，1000x461 像素。'];
const block = text => ({ type: 'text', text });
const captionWith = (caption, ...rows) => block(caption + '\nOCR (x,y): ' + rows.join(' | '));

test('the current stage reads the same in both native caption languages', () => {
  for (const caption of captions) {
    assert.equal(alignmentPhase([block('unrelated text'), captionWith(caption, title, instruction)]), 'alignment');
    assert.equal(alignmentPhase([captionWith(caption, prompt)]), 'training');
    const stage = captionWith(caption, title, instruction), overlay = captionWith(caption, prompt);
    assert.equal(alignmentPhase([stage, overlay]), 'training');
    assert.equal(alignmentPhase([overlay, stage]), 'training');
  }
});

test('admission requires both labels in place in well-formed current-image OCR', () => {
  for (const rows of [[], [title], [instruction], [title.replace('500,16', '500,116'), instruction],
    [title, instruction.replace('498,40', '498,148')], [title, '"Fly toward the runway" (498,40)'],
    [title, instruction + ' | '], [title, instruction, 'unparseable record']]) {
    assert.equal(alignmentPhase([captionWith(captions[1], ...rows)]), 'unknown');
  }
  const oldOCR = captionWith(captions[0], title, instruction).text;
  assert.equal(alignmentPhase([captionWith(captions[1], title), captionWith(captions[1], instruction)]), 'unknown');
  const history = block(JSON.stringify({ session_resume: { checkpoint: oldOCR } }));
  assert.equal(alignmentPhase([block(captions[1]), history]), 'unknown');
  assert.equal(alignmentPhase([block(title + '\n' + instruction), history]), 'unknown');
  assert.equal(alignmentPhase([history, captionWith(captions[1], prompt)]), 'training');
  assert.equal(alignmentPhase([block(captions[1]), { type: 'image', text: oldOCR }]), 'unknown');
});
