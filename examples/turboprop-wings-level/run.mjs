import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { PNG } from 'pngjs';
import { readBank } from './bank.mjs';
import { activeSceneStop, neutralStickVisible, runLevel } from './level.mjs';
import { alignmentPanelVisible, alignmentPhase } from './scene.mjs';

export function inputReceiptStatus(result, id) {
  const receipt = result.structuredContent?.input_receipt;
  if (receipt?.based_on_frame_id != null && receipt.based_on_frame_id !== id) return 'unconfirmed';
  if (receipt?.status === 'not_sent') return 'not_sent';
  if (result.isError || receipt?.based_on_frame_id !== id || receipt.requests_started !== 1
    || receipt.requests_acknowledged !== 1 || receipt.status !== 'sent_unverified') return 'unconfirmed';
  return 'sent_unverified';
}

export function gamePorts(client) {
  const call = (name, args) => client.callTool({ name, arguments: args });
  let latest;
  return {
    async observe() {
      // A new capture invalidates the preceding local decision, even if the
      // capture fails or a slower, earlier observation finishes afterwards.
      const pending = Symbol();
      latest = pending;
      const result = await call('screenshot', {});
      const frame = result.structuredContent?.frame;
      const images = result.content?.filter(item => item.type === 'image');
      if (result.isError || images?.length !== 1 || images[0].mimeType !== 'image/png' || typeof frame?.id !== 'string' || !frame.id
        || frame.one_use !== true || frame.coordinates !== 'image-pixels') {
        throw new Error('A fresh PNG screenshot and its one-use frame are required');
      }
      const image = PNG.sync.read(Buffer.from(images[0].data, 'base64'));
      if (image.width !== frame.width || image.height !== frame.height) throw new Error('Frame size mismatch');
      const view = { id: frame.id, stickVisible: neutralStickVisible(image), bankDeg: readBank(image),
        phase: alignmentPhase(result.content, frame), sceneVisible: alignmentPanelVisible(image) };
      if (latest === pending && view.stickVisible && Number.isFinite(view.bankDeg) && !activeSceneStop(view)) {
        latest = view.id;
      }
      return view;
    },
    async act(id, samples) {
      if (typeof id !== 'string' || latest !== id) return 'not_sent';
      latest = undefined;
      const result = await call('act', {
        steps: [{ type: 'touch', frame_id: id, samples }], observe: 'none', include_image: false,
      });
      return inputReceiptStatus(result, id);
    },
  };
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { launcher: { type: 'string' } } });
  const [mode = 'read'] = positionals;
  if (positionals.length > 1 || !['read', 'level', 'fixed'].includes(mode)) {
    throw new Error('Usage: node run.mjs [read|level|fixed] [--launcher /path/to/ios/phone.mjs]');
  }
  const launcher = values.launcher ? path.resolve(values.launcher) : fileURLToPath(new URL('../../ios/phone.mjs', import.meta.url));
  const client = new Client({ name: 'turboprop-wings-level', version: '1.0.0' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [launcher, 'mcp'] });
  try {
    await client.connect(transport);
    const context = await client.callTool({ name: 'session_context', arguments: {} });
    if (context.isError) throw new Error('Could not read iPhone session context');
    const result = await runLevel(mode, gamePorts(client));
    console.log(JSON.stringify(result, null, 2));
    if (!['read', 'level_observed_twice'].includes(result.status)) process.exitCode = 2;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
