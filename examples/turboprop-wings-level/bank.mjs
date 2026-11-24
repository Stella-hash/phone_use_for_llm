// C-400 HUD in the 1000 × 461 landscape layout. The two roll pointers rotate
// about the same point. Which pointer moves depends on the selected camera.
const centerX = 138.2;
const centerY = 84;
const radians = Math.PI / 180;

function greenAt(image, x, y) {
  const i = 4 * (y * image.width + x);
  const r = image.data[i];
  const g = image.data[i + 1];
  const b = image.data[i + 2];
  return Math.max(0, Math.min(1, (g - Math.max(r, b) + 5) / 95));
}

function sample(image, x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const top = (1 - fx) * greenAt(image, ix, iy) + fx * greenAt(image, ix + 1, iy);
  const bottom = (1 - fx) * greenAt(image, ix, iy + 1) + fx * greenAt(image, ix + 1, iy + 1);
  return (1 - fy) * top + fy * bottom;
}

// Each outline is a set of samples in tangential and radial screen pixels.
// Compare the ink with nearby empty space so a solid patch does not match.
const inner = {
  ink: [[0,54],[-1,52],[1,52],[-2,51.5],[2,51.5],[-3.5,48.5],[3.5,48.5],
    [-4,47],[-2,47],[0,47],[2,47],[4,47]],
  clear: [[0,55.5],[-4,52],[4,52],[-6,49],[6,49],[-2,45],[0,45],[2,45]]
};
const outer = {
  ink: [[-1.7,60],[-0.7,60],[0.7,60],[1.7,60],[-1,58.8],[1,58.8],[0,57.5]],
  clear: [[-3.5,60],[3.5,60],[-2.6,57.5],[2.6,57.5],[0,56],[0,62]]
};

function pointer(image, shape) {
  const scores = [];
  for (let degree = -42; degree <= 42; degree += 0.5) {
    const sin = Math.sin(degree * radians);
    const cos = Math.cos(degree * radians);
    const mean = points => {
      let sum = 0;
      for (const [across, radius] of points) {
        sum += sample(image, centerX + radius * sin + across * cos, centerY - radius * cos + across * sin);
      }
      return sum / points.length;
    };
    scores.push({ degree, score: mean(shape.ink) - mean(shape.clear) });
  }
  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  const rival = scores.find(candidate => Math.abs(candidate.degree - best.degree) > 4);
  // An isolated scale tick can be the strongest match when the real pointer
  // is clipped. Require both outline contrast and a distinct angular peak.
  if (best.score < 0.47 || best.score - rival.score < 0.12) return null;
  return best.degree;
}

// Positive means the right wing is low. An unrecognized HUD yields no angle.
export function readBank(image) {
  if (image?.width !== 1000 || image.height !== 461 ||
      !(image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray) ||
      image.data.length !== 4 * image.width * image.height) return null;

  // The two vertical speed and altitude tapes anchor this HUD layout.
  for (const x of [94, 182]) {
    let visible = 0;
    for (let y = 42; y < 129; y += 3) {
      if (greenAt(image, x, y) > 0.24) visible++;
    }
    if (visible < 15) return null;
  }
  const reference = pointer(image, outer);
  const indicator = pointer(image, inner);
  if (reference === null || indicator === null) return null;
  return reference - indicator;
}
