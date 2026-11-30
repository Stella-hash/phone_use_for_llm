// The native screenshot's caption is localized. Its same-image OCR rows use
// JSON-quoted text and pixel centers in either language. Other text blocks
// include the frame metadata and history from previous sessions.
export function alignmentPhase(content, frame) {
  const prefix = 'OCR (x,y): ';
  let rows;
  for (const block of content) {
    if (block.type !== 'text' || typeof block.text !== 'string') continue;
    if (/^\s*[\[{]/.test(block.text)) continue; // Native frame and session metadata.
    const lines = block.text.split(/\r?\n/);
    const size = /^Screenshot of configured-usb-phone, (\d+)x(\d+) px\.$/.exec(lines[0])
      ?? /^configured-usb-phone 的截图，(\d+)x(\d+) 像素。$/.exec(lines[0]);
    if (!size) {
      if (lines.some(line => line.startsWith(prefix))) return 'unknown';
      continue;
    }
    if (rows !== undefined || Number(size[1]) !== frame?.width || Number(size[2]) !== frame?.height
      || lines.length !== 2 || !lines[1].startsWith(prefix)) return 'unknown';
    rows = lines[1].slice(prefix.length);
  }
  if (!rows || rows.endsWith(' | ')) return 'unknown';
  let title = false, instruction = false;
  const record = /("(?:[^"\\]|\\.)*") \((\d+),(\d+)\)(?: \| |$)/gy;
  while (record.lastIndex < rows.length) {
    const match = record.exec(rows);
    if (!match) return 'unknown';
    let label;
    try { label = JSON.parse(match[1]).normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase(); }
    catch { return 'unknown'; }
    if (/LANDING TRAINING|PRESS TO CONTINUE|DO THIS NOW|SET THE THROTTLE|SLOW DOWN|LEVEL PAUSED|LEVEL FAILED/.test(label)) {
      return 'training';
    }
    const x = Number(match[2]), y = Number(match[3]);
    if (label === 'ALIGN WITH THE RUNWAY' && x >= 480 && x <= 520 && y >= 9 && y <= 23) title = true;
    if (/\bCHECKPOINTS\b/.test(label) && x >= 460 && x <= 540 && y >= 32 && y <= 47) instruction = true;
  }
  return title && instruction ? 'alignment' : 'unknown';
}

// Look for the rendered instruction card as well as reading its words. Its
// gray bevel spans the top center, with a green title and a two-line body.
export function alignmentPanelVisible({ width, height, data }) {
  if (width !== 1000 || height !== 461 || data?.length !== width * height * 4) return false;
  const gray = i => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) <= 6;
  let bevel = 0;
  for (let x = 390; x < 610; x += 4) {
    const top = 4 * (3 * width + x), bottom = 4 * (67 * width + x);
    if (data[top] > 125 && data[top] < 180 && gray(top)
      && data[bottom] >= 45 && data[bottom] <= 80 && gray(bottom)) bevel++;
  }
  if (bevel < 42) return false;

  const green = (r, g, b) => g - Math.max(r, b) > 55;
  const white = (r, g, b) => Math.min(r, g, b) > 140 && Math.max(r, g, b) - Math.min(r, g, b) < 30;
  function hasLettering(left, right, top, bottom, ink) {
    let count = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const i = 4 * (y * width + x);
        if (ink(data[i], data[i + 1], data[i + 2])) count++;
      }
    }
    const fraction = count / ((right - left) * (bottom - top));
    return fraction >= 0.09 && fraction <= 0.55;
  }
  return [417, 475, 531].every(x => hasLettering(x, x + 50, 10, 24, green))
    && hasLettering(384, 530, 33, 47, white) && hasLettering(384, 465, 45, 59, green);
}
