import assert from 'node:assert/strict';
import test from 'node:test';
import { alignmentPhase } from './scene.mjs';

const title = '"ALIGN WITH THE RUNWAY" (500,16)';
const instruction = '"Fly through the checkpoints to align the aircraft" (498,40)';
const prompt = '"PRESS TO CONTINUE WHEN READY..." (500,218)';
const captions = ['Screenshot of configured-usb-phone, 1000x461 px.', 'configured-usb-phone 的截图，1000x461 像素。'];
const block = text => ({ type: 'text', text });
const captionWith = (caption, ...rows) => block(caption + '\nOCR (x,y): ' + rows.join(' | '));
const classify = content => alignmentPhase(content, { width: 1000, height: 461 });

test('the current stage reads the same in both native caption languages', () => {
  for (const caption of captions) {
    assert.equal(classify([block('unrelated text'), captionWith(caption, title, instruction)]), 'alignment');
    assert.equal(classify([captionWith(caption, prompt)]), 'training');
    assert.equal(classify([captionWith(caption, title, instruction, prompt)]), 'training');
    assert.equal(classify([captionWith(caption, prompt, title, instruction)]), 'training');
  }
});

test('admission requires both labels in place in well-formed current-image OCR', () => {
  for (const rows of [[], [title], [instruction], [title.replace('500,16', '500,116'), instruction],
    [title, instruction.replace('498,40', '498,148')], [title, '"Fly toward the runway" (498,40)'],
    [title, instruction + ' | '], [title, instruction, 'unparseable record']]) {
    assert.equal(classify([captionWith(captions[1], ...rows)]), 'unknown');
  }
  const oldOCR = captionWith(captions[0], title, instruction).text;
  const history = block(JSON.stringify({ session_resume: { checkpoint: oldOCR } }));
  assert.equal(classify([block(captions[1]), history]), 'unknown');
  assert.equal(classify([block(title + '\n' + instruction), history]), 'unknown');
  assert.equal(classify([history, captionWith(captions[1], prompt)]), 'training');
  assert.equal(classify([block(captions[1]), { type: 'image', text: oldOCR }]), 'unknown');
});

test('only one native caption matching the returned frame can supply the stage', () => {
  const stage = captionWith(captions[1], title, instruction);
  const unbound = captionWith('Previous observation', title, instruction);
  for (const content of [[unbound], [block(captions[1]), unbound], [unbound, stage],
    [stage, stage], [stage, block(captions[0])], [captionWith(captions[1].replace('461', '462'), title, instruction)],
    [block(stage.text + '\n' + stage.text)], [captionWith(captions[1], title), captionWith(captions[1], instruction)]]) {
    assert.equal(classify(content), 'unknown');
  }
  assert.equal(alignmentPhase([stage], { width: 999, height: 461 }), 'unknown');
  assert.equal(classify([stage, block(JSON.stringify({ session_resume: unbound.text }))]), 'alignment');
});
