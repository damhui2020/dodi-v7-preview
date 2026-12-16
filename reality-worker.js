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

function objectMask(mask, { w, h, region, seed, visible, manualBox, directTouch }, model) {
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
  const parts = model ? components.filter(part => part === main || (part.count >= 10 &&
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
    if (width < region.w * (manualBox ? .64 : .80) || height < region.h * (manualBox ? .64 : .80) ||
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
  return { mask, left, top, width, height, count };
}

function renderDrawing(pixels, w, result) {
  const pad = 3;
  const width = result.width + pad * 2, height = result.height + pad * 2;
  const x0 = result.left - pad, y0 = result.top - pad;
  const fill = new Uint8ClampedArray(width * height * 4);
  const edges = new Map();
  const seen = new Set();
  const samples = [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, 2]];
  const paperColor = [250, 237, 226];
  const has = (x, y) => x >= pad && y >= pad && x < width - pad && y < height - pad &&
    result.mask[(y + y0) * w + x + x0];
  const stride = width + 1;
  const edge = (a, b) => {
    const route = edges.get(a) || [];
    route.push(b);
    edges.set(a, route);
  };
  for (let y = pad; y < height - pad; y++) for (let x = pad; x < width - pad; x++) {
    if (!has(x, y)) continue;
    const dst = (y * width + x) * 4;
    const src = ((y + y0) * w + x + x0) * 4;
    const hash = ((x * 73856093 ^ y * 19349663) >>> 0) % 101;
    const grain = (hash / 100 - .5) * 23 + Math.sin(x * .75 + y * 1.68 + Math.sin(y * .34)) * 7;
    let red = pixels[src], green = pixels[src + 1], blue = pixels[src + 2], count = 1;
    for (const [dx, dy] of samples) {
      if (!has(x + dx, y + dy)) continue;
      const sample = src + (dy * w + dx) * 4;
      const difference = Math.abs(pixels[src] - pixels[sample]) + Math.abs(pixels[src + 1] - pixels[sample + 1]) +
        Math.abs(pixels[src + 2] - pixels[sample + 2]);
      if (difference < 105) {
        red += pixels[sample]; green += pixels[sample + 1]; blue += pixels[sample + 2]; count++;
      }
    }
    const paper = hash > 91 ? .22 : .07;
    const color = [red, green, blue];
    for (let c = 0; c < 3; c++) {
      fill[dst + c] = Math.round(color[c] / (count * 23)) * 23 * (.86 - paper) + paperColor[c] * (.14 + paper) + grain;
    }
    fill[dst + 3] = 255;
    const a = y * stride + x;
    if (!has(x, y - 1)) edge(a, a + 1);
    if (!has(x + 1, y)) edge(a + 1, a + stride + 1);
    if (!has(x, y + 1)) edge(a + stride + 1, a + stride);
    if (!has(x - 1, y)) edge(a + stride, a);
  }
  const contours = [];
  for (const [start, next] of edges) for (const first of next) {
    if (seen.has(start * (stride * (height + 1)) + first)) continue;
    const points = [start];
    let a = start, b = first;
    while (b !== undefined) {
      const key = a * (stride * (height + 1)) + b;
      if (seen.has(key)) break;
      seen.add(key);
      points.push(b);
      if (b === start) break;
      a = b;
      b = edges.get(a)?.find(target => !seen.has(a * (stride * (height + 1)) + target));
    }
    if (points.length > 9) contours.push(points.filter((_, i) => i % 2 === 0 || i === points.length - 1)
      .map(i => [i % stride, Math.floor(i / stride)]));
  }
  contours.sort((a, b) => b.length - a.length);
  return { fill, contours, width, height, x: x0, y: y0 };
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
  const local = preferWholeMask(objectMask(pixelForeground(pixels, w, h, region, 43), data, false),
    objectMask(pixelForeground(pixels, w, h, region, 25), data, false));
  if (!segmenterReady) reportFallback(local);
  const segmenter = await loading;
  if (!segmenter) return local;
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
    const tip = extendedTip(model, region, w, h);
    if (tip) model = preferWholeMask(model, modelMask(segmenter, canvas, data, tip), true);
    if (model.reason === 'clipped') return model;
    return preferWholeMask(model, local);
  } catch {
    return local;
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
