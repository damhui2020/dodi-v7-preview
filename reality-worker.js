/* Segment the camera frame locally, then crop only the accepted mask for drawing. */
function pixelForeground(pixels, w, h, region, threshold) {
  const n = w * h;
  const backdrop = new Uint8Array(n);
  const queue = new Int32Array(n);
  const left = 0, top = 0, right = w - 1, bottom = h - 1;
  const delta = (a, b) => {
    a *= 4;
    b *= 4;
    return Math.abs(pixels[a] - pixels[b]) + Math.abs(pixels[a + 1] - pixels[b + 1]) +
      Math.abs(pixels[a + 2] - pixels[b + 2]);
  };
  let read = 0, write = 0;
  const mark = i => { if (!backdrop[i]) { backdrop[i] = 1; queue[write++] = i; } };
  for (let x = left; x <= right; x++) { mark(top * w + x); mark(bottom * w + x); }
  for (let y = top + 1; y < bottom; y++) { mark(y * w + left); mark(y * w + right); }
  while (read < write) {
    const i = queue[read++];
    const x = i % w, y = Math.floor(i / w);
    if (x > left && !backdrop[i - 1] && delta(i, i - 1) < threshold) mark(i - 1);
    if (x < right && !backdrop[i + 1] && delta(i, i + 1) < threshold) mark(i + 1);
    if (y > top && !backdrop[i - w] && delta(i, i - w) < threshold) mark(i - w);
    if (y < bottom && !backdrop[i + w] && delta(i, i + w) < threshold) mark(i + w);
  }
  const mask = new Uint8Array(n);
  // Recover enclosed gaps (such as the opening in a cup handle) whose color
  // closely matches nearby background. Limit this to common boundary colors.
  const palette = new Map();
  for (let sample = 0; sample < write; sample += 11) {
    const i = queue[sample], x = i % w, y = Math.floor(i / w);
    if (region && x > region.x && x < region.x + region.w && y > region.y && y < region.y + region.h) continue;
    const p = i * 4;
    const key = (pixels[p] >> 4) * 256 + (pixels[p + 1] >> 4) * 16 + (pixels[p + 2] >> 4);
    const color = palette.get(key);
    if (color) color.count++;
    else palette.set(key, { i, count: 1 });
  }
  const common = [...palette.values()].filter(color => color.count >= 5)
    .sort((a, b) => b.count - a.count).slice(0, 5);
  for (let y = top + 1; y < bottom; y++) for (let x = left + 1; x < right; x++) {
    const i = y * w + x;
    if (!backdrop[i] && !common.some(color => delta(i, color.i) < 17)) mask[i] = 1;
  }
  return mask;
}

function maskComponents(mask, w, h, seed) {
  const labels = new Int32Array(mask.length);
  const queue = new Int32Array(mask.length);
  const components = [];
  let id = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    labels[start] = ++id;
    queue[0] = start;
    let left = w, top = h, right = 0, bottom = 0, distance = Infinity, count = 1;
    for (let read = 0; read < count; read++) {
      const i = queue[read], x = i % w, y = Math.floor(i / w);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      distance = Math.min(distance, (x - seed.x) ** 2 + (y - seed.y) ** 2);
      for (let row = Math.max(0, y - 1); row <= Math.min(h - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++) {
          const j = row * w + col;
          if (!mask[j] || labels[j]) continue;
          labels[j] = id;
          queue[count++] = j;
        }
      }
    }
    if (count >= 8) components.push({ id, left, top, right, bottom, count, distance });
  }
  return { labels, components };
}

// Normalized edge landmarks read from the registered reference crops. These
// constrain where we look for a live boundary, never supply output pixels.
const PRODUCT_PROFILES = {
  vita500: [[[0,.33,.84],[.035,.29,.91],[.15,.26,.91],[.20,.33,.85],[.32,.19,.91],
    [.47,.08,.98],[.85,.05,.97],[.94,.06,.92],[.99,.23,.80],[1,.34,.69]]],
  haneulbori: [[[0,.30,.68],[.02,.25,.73],[.09,.25,.74],[.13,.32,.70],[.17,.17,.85],
    [.23,.04,.97],[.30,.02,.99],[.88,.02,.99],[.97,.06,.95],[1,.24,.72]]],
  'airpods-case': [
    [[0,.60,.84],[.04,.43,.92],[.14,.19,.97],[.25,.05,.99],[.47,.02,1],
      [.72,.07,.96],[.87,.13,.83],[.97,.21,.59],[1,.31,.45]],
    [[0,.29,.73],[.05,.14,.86],[.17,.04,.95],[.36,.01,.99],
      [.68,.02,.99],[.86,.08,.94],[.96,.20,.82],[1,.35,.66]]
  ]
};

function profileRow(profile, v, mirrored) {
  const i = profile.findIndex(row => row[0] >= v);
  if (i < 1) return null;
  const [av, al, ar] = profile[i - 1], [bv, bl, br] = profile[i];
  const t = (v - av) / (bv - av);
  const left = al + (bl - al) * t, right = ar + (br - ar) * t;
  return mirrored ? [1 - right, 1 - left] : [left, right];
}

function fitProductProfile(mask, { pixels, w, h, region, product }) {
  const profiles = PRODUCT_PROFILES[product.id];
  if (!profiles || product.shape === 'bottle' && region.h < region.w * 1.45) return null;
  const read = (x, y) => Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)));
  const edgeGap = Math.max(2, region.w * .045);
  let best = null;
  for (const profile of profiles) for (const mirrored of product.shape === 'case' ? [false, true] : [false]) {
    const upright = product.shape === 'bottle';
    for (const dx of [-.045, 0, .045]) for (const dy of upright ? [-.012, 0, .016] : [-.03, 0, .03]) {
      for (const sx of [.9, 1, 1.075]) for (const sy of upright ? [.99, 1.02, 1.05] : [.95, 1, 1.05]) {
        const pw = region.w * sx, ph = region.h * sy;
        const x = region.x + (region.w - pw) / 2 + dx * region.w;
        const y = region.y + (region.h - ph) / 2 + dy * region.h;
        let coverage = 0, score = 0;
        for (let row = 1; row < 20; row++) {
          const v = row / 20, line = profileRow(profile, v, mirrored), py = y + ph * v;
          const left = x + pw * line[0], right = x + pw * line[1];
          coverage += mask[read((left + right) / 2, py)];
          for (const [boundary, direction] of [[left, 1], [right, -1]]) {
            const inner = read(boundary + edgeGap * direction, py), outer = read(boundary - edgeGap * direction, py);
            const contrast = Math.abs(pixels[4 * inner] - pixels[4 * outer]) +
              Math.abs(pixels[4 * inner + 1] - pixels[4 * outer + 1]) + Math.abs(pixels[4 * inner + 2] - pixels[4 * outer + 2]);
            score += mask[inner] * (1.1 + Math.min(contrast / 150, .65)) - mask[outer] * .65;
          }
        }
        score += coverage * 2 - (Math.abs(dx) + Math.abs(dy) + Math.abs(1 - sx) + Math.abs(1 - sy)) * 22;
        if (coverage >= 13 && (!best || score > best.score)) best = { profile, mirrored, x, y, w: pw, h: ph, score };
      }
    }
  }
  return best;
}

function handPixels(points, w, h) {
  if (!points?.length) return null;
  const mask = new Uint8Array(w * h);
  const chains = [[0,1,2,3,4], [0,5,6,7,8], [0,9,10,11,12], [0,13,14,15,16], [0,17,18,19,20]];
  for (const hand of points) {
    if (!hand[17] || !hand[5]) continue;
    const span = Math.hypot((hand[5].x - hand[17].x) * w, (hand[5].y - hand[17].y) * h);
    const radius = Math.max(3, span * .115);
    for (const chain of chains) for (let i = 1; i < chain.length; i++) {
      const a = hand[chain[i - 1]], b = hand[chain[i]];
      if (!a || !b) continue;
      const ax = a.x * w, ay = a.y * h, dx = b.x * w - ax, dy = b.y * h - ay;
      const length = dx * dx + dy * dy;
      for (let y = Math.max(0, Math.floor(Math.min(ay, ay + dy) - radius)); y <= Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + radius)); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, ax + dx) - radius)); x <= Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + radius)); x++) {
          const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
          if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 < radius * radius) mask[y * w + x] = 1;
        }
      }
    }
  }
  return mask;
}

function constrainProductMask(mask, data) {
  const { pixels, w, h, region, product, handStencil } = data;
  if (!product || !region) return mask;
  const fitted = fitProductProfile(mask, data);
  const top = Math.max(0, Math.floor(region.y - 1));
  const bottom = Math.min(h, Math.ceil(region.y + region.h + 1));
  const left = Math.max(0, Math.floor(region.x - 1));
  const right = Math.min(w, Math.ceil(region.x + region.w + 1));
  const clean = new Uint8Array(mask.length);
  const caseShape = product.shape === 'case';
  const neck = product.id && !caseShape && region.h > region.w * 1.5;
  for (let y = top; y < bottom; y++) {
    const row = y * w;
    const v = (y + .5 - region.y) / region.h;
    // The known narrow neck is a search guide. Pixels still need foreground support.
    const shoulder = product.id === 'haneulbori' ? .26 : .37;
    const neckInset = neck ? Math.max(0, Math.min(1, (shoulder - v) / (shoulder - .13))) * .16 : 0;
    const line = fitted && profileRow(fitted.profile, (y - fitted.y) / fitted.h, fitted.mirrored);
    if (fitted && !line && (y < fitted.y - 2 || y > fitted.y + fitted.h + 2)) continue;
    const tolerance = Math.max(2, region.w * .062);
    const lo = Math.max(left, line ? Math.floor(fitted.x + line[0] * fitted.w - tolerance) : Math.floor(left + region.w * neckInset));
    const hi = Math.min(right, line ? Math.ceil(fitted.x + line[1] * fitted.w + tolerance) : Math.ceil(right - region.w * neckInset));
    for (let x = lo; x < hi; x++) {
      const p = (row + x) * 4;
      const r = pixels[p], g = pixels[p + 1], b = pixels[p + 2];
      const margin = Math.min(x - lo, hi - 1 - x) / region.w;
      // The amber bottle has a dark glass base that the visual model sometimes drops.
      // Admit only dark camera pixels inside its body, where connected to the glass above.
      const base = product.id === 'vita500' && v > .86 && v < 1 && margin > .065 && r + g + b < 168 &&
        y > top && (clean[row + x - w] || clean[row + x - w - 1] || clean[row + x - w + 1]);
      if (!mask[row + x] && !base) continue;
      const rim = margin < .22 || caseShape && (v < .16 || v > .84);
      const skinAtEdge = rim && r > 85 && r > g * 1.075 && g > b * 1.035 &&
        b > r * .49 && b < r * .91;
      const nonCase = caseShape && rim && (Math.max(r, g, b) - Math.min(r, g, b) > 30 || r + g + b < 315);
      if (skinAtEdge || nonCase || (handStencil?.[row + x] && rim && (r > g * 1.065 && r - b > 21))) continue;
      clean[row + x] = 1;
    }
  }
  const refined = clean.slice();
  for (let y = Math.max(1, top); y < Math.min(h - 1, bottom); y++) {
    for (let x = Math.max(1, left); x < Math.min(w - 1, right); x++) {
      const p = y * w + x;
      if (clean[p] && clean[p - 1] && clean[p + 1] && clean[p - w] && clean[p + w]) continue;
      const neighbors = clean[p - w - 1] + clean[p - w] + clean[p - w + 1] + clean[p - 1] +
        clean[p + 1] + clean[p + w - 1] + clean[p + w] + clean[p + w + 1];
      if (neighbors <= 2) refined[p] = 0;
      else if (neighbors >= 7 && mask[p] && !handStencil?.[p]) refined[p] = 1;
    }
  }
  return refined;
}

function objectMask(mask, data, model) {
  const { w, h, region, seed, visible, manualBox, directTouch, product } = data;
  if (product) mask = constrainProductMask(mask, data);
  const { labels, components } = maskComponents(mask, w, h, seed);
  const expected = region || { x: 0, y: 0, w, h };
  const minimum = Math.max(45, region ? expected.w * expected.h * .018 : 85);
  const intersection = part => Math.max(0, Math.min(part.right + 1, expected.x + expected.w) - Math.max(part.left, expected.x)) *
    Math.max(0, Math.min(part.bottom + 1, expected.y + expected.h) - Math.max(part.top, expected.y));
  const density = part => part.count / ((part.right - part.left + 1) * (part.bottom - part.top + 1));
  const sceneBounds = expected.w * expected.h;
  const radius = directTouch && !region ? Math.max(10, Math.min(w, h) * .05) : Math.min(expected.w, expected.h) * .48;
  // A detection box can cover the seat alone. Use overlap to identify the object,
  // while allowing an associated silhouette to extend past the box on every side.
  const choices = components.filter(part => part.count >= minimum && part.distance <= radius ** 2 &&
    (!region || intersection(part) >= sceneBounds * (manualBox ? .15 : .12)) &&
    (!region || part.count <= sceneBounds * 4 || density(part) < .46));
  choices.sort((a, b) => a.distance - b.distance || b.count - a.count);
  const main = choices[0];
  if (!main) return { reason: 'incomplete' };
  const { left: l, top: t, right: r, bottom: b } = main;
  const gap = Math.max(5, Math.min(r - l, b - t) * .10);
  const parts = model && !product ? components.filter(part => part === main || (part.count >= 10 &&
    (intersection(part) > 0 || part.left >= l - gap && part.right <= r + gap || part.top >= t - gap && part.bottom <= b + gap) &&
    part.left <= r + gap && part.right >= l - gap && part.top <= b + gap && part.bottom >= t - gap)) : [main];
  const left = Math.min(...parts.map(part => part.left)), top = Math.min(...parts.map(part => part.top));
  const right = Math.max(...parts.map(part => part.right)), bottom = Math.max(...parts.map(part => part.bottom));
  const width = right - left + 1, height = bottom - top + 1;
  const count = parts.reduce((sum, part) => sum + part.count, 0);
  if (left < visible.x + 2 || top < visible.y + 2 || right >= visible.x + visible.w - 2 ||
      bottom >= visible.y + visible.h - 2) return { reason: 'clipped' };
  if (count > w * h * .69 || width < 6 || height < 6) return { reason: 'incomplete' };
  if (region) {
    const edgeSlack = manualBox ? .29 : .18;
    const minimumWidth = product ? .69 : manualBox ? .64 : .80;
    const minimumHeight = product?.id ? .88 : manualBox ? .64 : .80;
    if (width < region.w * minimumWidth || height < region.h * minimumHeight ||
        left > region.x + region.w * edgeSlack || top > region.y + region.h * edgeSlack ||
        right < region.x + region.w * (1 - edgeSlack) || bottom < region.y + region.h * (1 - edgeSlack)) {
      return { reason: 'incomplete' };
    }
  }
  const selected = new Set(parts.map(part => part.id));
  mask.fill(0);
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const i = y * w + x;
    if (selected.has(labels[i])) mask[i] = 1;
  }
  return { mask, left, top, width, height, count, product };
}

function colorDistance(r, g, b, swatch) {
  return (r - swatch[0]) ** 2 + (g - swatch[1]) ** 2 + (b - swatch[2]) ** 2;
}

function nearestColor(r, g, b, palette) {
  let best = 0, distance = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const cost = colorDistance(r, g, b, palette[i]);
    if (cost < distance) { distance = cost; best = i; }
  }
  return best;
}

function drawingPalette(pixels, w, result) {
  const buckets = new Map();
  for (let y = 0; y < result.height; y += 2) for (let x = 0; x < result.width; x += 2) {
    const at = (result.top + y) * w + result.left + x;
    if (!result.mask[at]) continue;
    const p = 4 * at, r = pixels[p], g = pixels[p + 1], b = pixels[p + 2];
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const entry = buckets.get(key) || [0, 0, 0, 0];
    entry[0] += r; entry[1] += g; entry[2] += b; entry[3]++;
    buckets.set(key, entry);
  }
  const clusters = [...buckets.values()].sort((a, b) => b[3] - a[3])
    .map(([r, g, b, n]) => ({ rgb: [r / n, g / n, b / n], n }));
  if (!clusters.length) return [[236, 228, 216]];
  const palette = [clusters[0].rgb];
  const limit = result.product?.id === 'airpods-case' ? 5 : 9;
  while (palette.length < limit && palette.length < clusters.length) {
    let best, score = 0;
    for (const cell of clusters) {
      const distance = Math.min(...palette.map(swatch => colorDistance(...cell.rgb, swatch)));
      const weight = distance * Math.sqrt(cell.n);
      if (distance > 420 && weight > score) { best = cell; score = weight; }
    }
    if (!best) break;
    palette.push(best.rgb);
  }
  for (let step = 0; step < 3; step++) {
    const sum = palette.map(() => [0, 0, 0, 0]);
    for (const { rgb, n } of clusters) {
      const dest = sum[nearestColor(...rgb, palette)];
      dest[0] += rgb[0] * n; dest[1] += rgb[1] * n; dest[2] += rgb[2] * n; dest[3] += n;
    }
    for (let i = 0; i < palette.length; i++) {
      const [r, g, b, n] = sum[i];
      if (n) palette[i] = [r / n, g / n, b / n];
    }
  }
  return palette;
}

function drawingPaths(edges, stride, minimum) {
  const seen = new Set();
  const paths = [];
  const follow = (start, first) => {
    const path = [start];
    let a = start, b = first;
    while (b !== undefined) {
      const key = a + ':' + b;
      if (seen.has(key)) break;
      seen.add(key);
      path.push(b);
      if (b === start) break;
      a = b;
      b = edges.get(a)?.find(next => !seen.has(a + ':' + next));
    }
    if (path.length < minimum) return;
    const points = path.map(i => [i % stride, Math.floor(i / stride)]);
    const smoothed = points.filter((_, i) => i % 2 === 0 || i === points.length - 1).map(([x, y], i) => {
      const index = i * 2;
      if (!index || index >= points.length - 2) return [x, y];
      const before = points[index - 1], after = points[index + 1];
      return [(x * 2 + before[0] + after[0]) / 4, (y * 2 + before[1] + after[1]) / 4];
    });
    paths.push(smoothed);
  };
  const incoming = new Set([...edges.values()].flat());
  for (const [start, next] of edges) if (!incoming.has(start)) for (const end of next) follow(start, end);
  for (const [start, next] of edges) for (const end of next) follow(start, end);
  return paths.sort((a, b) => b.length - a.length);
}

function findCaseSeam(pixels, sourceWidth, left, top, width, height, contains) {
  // A seam is added only if the camera has a continuous dark ridge within the case.
  const luminance = (x, y) => {
    const offset = ((top + y) * sourceWidth + left + x) * 4;
    return (pixels[offset] + pixels[offset + 1] * 2 + pixels[offset + 2]) / 4;
  };
  const x0 = Math.round(width * .12), x1 = Math.round(width * .88);
  const step = Math.max(2, Math.round(width / 56));
  let best = null;
  for (let slope = -.52; slope <= .52; slope += .024) {
    for (let y0 = Math.round(height * .24); y0 < height * .62; y0 += 2) {
      let strength = 0, hits = 0, usable = 0;
      for (let x = x0; x <= x1; x += step) {
        const y = Math.round(y0 + (x - width / 2) * slope);
        if (y < 3 || y > height - 4 || !contains(x + 3, y + 1) || !contains(x + 3, y + 5)) continue;
        usable++;
        let contrast = 0;
        for (let shift = -1; shift <= 1; shift++) {
          const row = y + shift;
          contrast = Math.max(contrast, Math.min(luminance(x, row - 2), luminance(x, row + 2)) - luminance(x, row));
        }
        if (contrast > 2.4) { hits++; strength += Math.min(14, contrast); }
      }
      if (usable < 16 || hits / usable < .54) continue;
      const score = strength / usable + hits / usable * 5;
      if (!best || score > best.score) best = { slope, y0, score };
    }
  }
  if (!best || best.score < 6.1) return null;
  const points = [];
  for (let x = 2; x < width - 2; x += step) {
    const y = Math.round(best.y0 + (x - width / 2) * best.slope);
    if (contains(x + 3, y + 1) && contains(x + 3, y + 5)) points.push([x + 3, y + 3]);
  }
  return points.length >= 12 ? points : null;
}

function renderDrawing(pixels, w, result) {
  const pad = 3;
  const width = result.width + pad * 2, height = result.height + pad * 2;
  const x0 = result.left - pad, y0 = result.top - pad;
  const fill = new Uint8ClampedArray(width * height * 4);
  const plane = new Int8Array(width * height).fill(-1);
  const edges = new Map(), seams = new Map();
  const palette = drawingPalette(pixels, w, result);
  const stride = width + 1;
  const add = (map, a, b) => {
    const route = map.get(a) || [];
    route.push(b);
    map.set(a, route);
  };
  const contains = (x, y) => x >= pad && x < width - pad && y >= pad && y < height - pad &&
    result.mask[(y0 + y) * w + x0 + x];
  for (let y = pad; y < height - pad; y++) for (let x = pad; x < width - pad; x++) {
    if (!contains(x, y)) continue;
    const p = ((y0 + y) * w + x0 + x) * 4;
    const original = [pixels[p], pixels[p + 1], pixels[p + 2]];
    const average = original.map(value => value * 2);
    let count = 2;
    for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      if (!contains(x + dx, y + dy)) continue;
      const q = p + (dy * w + dx) * 4;
      if (colorDistance(pixels[q], pixels[q + 1], pixels[q + 2], original) > 2500) continue;
      for (let c = 0; c < 3; c++) average[c] += pixels[q + c];
      count++;
    }
    plane[y * width + x] = nearestColor(average[0] / count, average[1] / count, average[2] / count, palette);
  }
  const colorAt = (x, y) => plane[y * width + x];
  const edgeTone = [0, 0, 0];
  let edgeCount = 0;
  for (let y = pad; y < height - pad; y++) for (let x = pad; x < width - pad; x++) {
    const index = colorAt(x, y);
    if (index < 0) continue;
    const neighbors = [colorAt(x, y - 1), colorAt(x + 1, y), colorAt(x, y + 1), colorAt(x - 1, y)];
    const majority = neighbors.find(value => value >= 0 && neighbors.filter(other => other === value).length >= 3);
    const swatch = palette[majority ?? index];
    const dst = (y * width + x) * 4;
    const grain = Math.sin(x * 1.17 + y * 1.93) * 1.15 + (((x * 73856093 ^ y * 19349663) >>> 0) % 9 - 4) * .22;
    const paper = [249, 245, 236];
    for (let c = 0; c < 3; c++) fill[dst + c] = swatch[c] * .95 + paper[c] * .05 + grain;
    fill[dst + 3] = 255;
    const a = y * stride + x;
    if (neighbors[0] < 0) add(edges, a, a + 1);
    if (neighbors[1] < 0) add(edges, a + 1, a + stride + 1);
    if (neighbors[2] < 0) add(edges, a + stride + 1, a + stride);
    if (neighbors[3] < 0) add(edges, a + stride, a);
    if (neighbors.some(value => value < 0)) {
      edgeCount++;
      for (let c = 0; c < 3; c++) edgeTone[c] += swatch[c];
    }
    const major = other => other >= 0 && other !== index && colorDistance(...palette[index], palette[other]) >
      (result.product?.id === 'airpods-case' ? 380 : 1700);
    if (major(neighbors[1])) add(seams, a + 1, a + stride + 1);
    if (major(neighbors[2])) add(seams, a + stride, a + stride + 1);
  }
  const outline = edgeTone.map(value => Math.round(32 + (value / Math.max(1, edgeCount)) * .34));
  const ink = 'rgb(' + outline.join(',') + ')';
  const contours = drawingPaths(edges, stride, 9);
  const interior = drawingPaths(seams, stride, Math.max(9, Math.min(width, height) * .13)).slice(0, 32);
  if (result.product?.id === 'airpods-case') {
    const seam = findCaseSeam(pixels, w, result.left, result.top, result.width, result.height, contains);
    if (seam) interior.unshift(seam);
  }
  return { fill, contours, interior, ink, width, height, x: x0, y: y0 };
}

let segmenterPromise;
let segmenterReady = false;
function loadObjectSegmenter() {
  const cdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';
  return segmenterPromise ??= import(cdn + '/vision_bundle.mjs').then(async ({ FilesetResolver, InteractiveSegmenter }) => {
    const wasm = await FilesetResolver.forVisionTasks(cdn + '/wasm');
    return InteractiveSegmenter.createFromOptions(wasm, { canvas: new OffscreenCanvas(2, 2),
      baseOptions: { modelAssetPath, delegate: 'CPU' }, outputCategoryMask: true, outputConfidenceMasks: false });
  }).then(segmenter => {
    segmenterReady = true;
    return segmenter;
  }).catch(() => null);
}

function interiorPoint(mask, w, h, seed) {
  let point = seed, best = Infinity;
  for (let y = 3; y < h - 3; y += 2) for (let x = 3; x < w - 3; x += 2) {
    const i = y * w + x;
    if (!mask[i] || !mask[i - 3] || !mask[i + 3] || !mask[i - 3 * w] || !mask[i + 3 * w]) continue;
    const distance = (x - seed.x) ** 2 + (y - seed.y) ** 2;
    if (distance < best) { best = distance; point = { x, y }; }
  }
  return point;
}

function modelMask(segmenter, canvas, data, point) {
  const { w, h } = data;
  let result = { reason: 'incomplete' };
  const keypoint = { x: Math.max(.001, Math.min(.999, point.x / w)), y: Math.max(.001, Math.min(.999, point.y / h)) };
  segmenter.segment(canvas, { keypoint }, ({ categoryMask }) => {
    if (!categoryMask) return;
    const categories = categoryMask.getAsUint8Array(), mw = categoryMask.width, mh = categoryMask.height;
    // The segmenter returned 0 for the object and 255 for the background in Chrome.
    // Resolve the background class on the image border so decoding also works
    // with the raw category indices if the browser supplies that representation.
    const border = new Uint32Array(256);
    for (let x = 0; x < mw; x++) {
      border[categories[x]]++;
      border[categories[(mh - 1) * mw + x]]++;
    }
    for (let y = 1; y < mh - 1; y++) {
      border[categories[y * mw]]++;
      border[categories[(y + 1) * mw - 1]]++;
    }
    let background = 0;
    for (let i = 1; i < border.length; i++) if (border[i] > border[background]) background = i;
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      mask[y * w + x] = Number(categories[Math.floor(y * mh / h) * mw + Math.floor(x * mw / w)] !== background);
    }
    result = objectMask(mask, data, true);
  });
  return result;
}

function preferWholeMask(first, second, allowNested = false) {
  if (!first.mask) {
    if (second.mask || first.reason !== 'clipped') return second;
    return first;
  }
  if (!second.mask) return first;
  const [smaller, larger] = first.count < second.count ? [first, second] : [second, first];
  let shared = 0;
  for (let i = 0; i < smaller.mask.length; i++) shared += smaller.mask[i] && larger.mask[i];
  // A larger mask must contain the same object and bring useful silhouette
  // pixels such as a handle or leg. Reject incompatible neighboring objects.
  const compatibleSize = shared >= larger.count * .42 || (allowNested && shared >= smaller.count * .94);
  if (shared >= smaller.count * .80 && compatibleSize && larger.count >= smaller.count * 1.025) {
    return larger;
  }
  return first;
}

function extendedTip(result, region, w, h) {
  if (!result.mask || !region) return null;
  const vertical = result.height / region.h > 1.45 && result.height >= result.width;
  const horizontal = result.width / region.w > 1.45 && result.width > result.height;
  if (!vertical && !horizontal) return null;
  const length = vertical ? result.height : result.width;
  const breadth = vertical ? result.width : result.height;
  const along = vertical ? result.top : result.left;
  const across = vertical ? result.left : result.top;
  const reference = vertical ? region.y + region.h / 2 : region.x + region.w / 2;
  const forward = reference < along + length / 2;
  const crossSection = along + Math.floor(length * (forward ? .96 : .04));
  let count = 0, sum = 0;
  for (let i = across; i < across + breadth; i++) {
    if (result.mask[vertical ? crossSection * w + i : i * w + crossSection]) { count++; sum += i; }
  }
  if (!count) return null;
  const tip = along + length * (forward ? 1.045 : -.045);
  const point = vertical ? { x: sum / count, y: tip } : { x: tip, y: sum / count };
  return point.x > 1 && point.x < w - 2 && point.y > 1 && point.y < h - 2 ? point : null;
}

async function segmentFrame(data, reportFallback) {
  const { pixels, w, h, region, seed, prior, visible, manualBox } = data;
  if (region && !manualBox && (region.x < visible.x + 1 || region.y < visible.y + 1 ||
      region.x + region.w > visible.x + visible.w - 1 || region.y + region.h > visible.y + visible.h - 1)) {
    return { reason: 'clipped' };
  }
  const loading = loadObjectSegmenter();
  data.handStencil = handPixels(data.handPoints, w, h);
  const local = preferWholeMask(objectMask(pixelForeground(pixels, w, h, region, 43), data, false),
    objectMask(pixelForeground(pixels, w, h, region, 25), data, false));
  if (!segmenterReady && !data.product?.id) reportFallback(local);
  const segmenter = await loading;
  if (!segmenter) return data.product?.id ? { reason: 'incomplete' } : local;
  try {
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0);
    const priorMask = prior?.mask.some(Boolean) ? new Uint8Array(w * h) : null;
    if (priorMask) {
      for (let y = Math.max(0, Math.ceil(prior.y)); y < Math.min(h, prior.y + prior.h); y++) {
        for (let x = Math.max(0, Math.ceil(prior.x)); x < Math.min(w, prior.x + prior.w); x++) {
          const u = Math.floor((x - prior.x) / prior.w * prior.size);
          const v = Math.floor((y - prior.y) / prior.h * prior.size);
          priorMask[y * w + x] = prior.mask[v * prior.size + u];
        }
      }
    }
    const guide = local.mask || priorMask;
    const point = !data.directTouch && guide ? interiorPoint(guide, w, h, seed) : seed;
    let model = modelMask(segmenter, canvas, data, point);
    const estimated = preferWholeMask(model, local, true);
    const bounds = estimated.mask ? { x: estimated.left, y: estimated.top, w: estimated.width, h: estimated.height } : region;
    if (bounds) {
      const fractions = data.pass > 1 ? [[.28, .82], [.72, .24]] : [[.58, .89], [.45, .19]];
      let previous = point;
      for (const [fx, fy] of fractions) {
        const aim = { x: bounds.x + bounds.w * fx, y: bounds.y + bounds.h * fy };
        const extentGuide = estimated.mask || guide;
        const secondary = extentGuide ? interiorPoint(extentGuide, w, h, aim) : aim;
        if (Math.hypot(secondary.x - point.x, secondary.y - point.y) < 10 ||
            Math.hypot(secondary.x - previous.x, secondary.y - previous.y) < 10) continue;
        const candidate = modelMask(segmenter, canvas, data, secondary);
        model = preferWholeMask(model, candidate, true);
        previous = secondary;
      }
    }
    const tip = data.product ? null : extendedTip(model, region, w, h);
    if (tip) model = preferWholeMask(model, modelMask(segmenter, canvas, data, tip), true);
    if (model.reason === 'clipped') return model;
    return data.product?.id ? model : preferWholeMask(model, local);
  } catch {
    return data.product?.id ? { reason: 'incomplete' } : local;
  }
}

if (typeof self !== 'undefined') self.onmessage = async ({ data }) => {
  if (data.warm) { await loadObjectSegmenter(); return; }
  const send = (result, interim = false) => {
    const drawing = result.mask ? renderDrawing(data.pixels, data.w, result) : null;
    self.postMessage({ drawing, interim, reason: result.reason, captureId: data.captureId }, drawing ? [drawing.fill.buffer] : []);
  };
  try {
    send(await segmentFrame(data, fallback => { if (fallback.mask) send(fallback, true); }));
  } catch {
    send({ reason: 'incomplete' });
  }
};
