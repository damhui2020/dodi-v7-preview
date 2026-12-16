const arClamp = (value, low, high) => Math.min(high, Math.max(low, value));
const arMedian = values => {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const arIdentity = () => [1, 0, 0, 1, 0, 0];
const arMap = ([a, b, c, d, x, y], u, v) => ({ x: a * u + c * v + x, y: b * u + d * v + y });
function arCompose(outer, [a, b, c, d, x, y]) {
  const p = arMap(outer, x, y);
  return [outer[0] * a + outer[2] * b, outer[1] * a + outer[3] * b,
    outer[0] * c + outer[2] * d, outer[1] * c + outer[3] * d, p.x, p.y];
}

function arInverse([a, b, c, d, x, y]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * y - d * x) / det, (b * x - a * y) / det];
}

function arFitAffine(first, second, third) {
  const source = [second.x - first.x, second.y - first.y, third.x - first.x, third.y - first.y, first.x, first.y];
  if (Math.abs(source[0] * source[3] - source[1] * source[2]) < 0.017) return null;
  return arCompose([second.u - first.u, second.v - first.v, third.u - first.u, third.v - first.v,
    first.u, first.v], arInverse(source));
}

// Match stationary camera features and fit a local affine projection with outlier rejection.
function cameraWarp(previous, current, width, height, objects, radius = 4) {
  const shifts = [];
  const border = radius + 2;
  for (let y = border; y < height - border; y += 6) {
    for (let x = border; x < width - border; x += 6) {
      if (objects.some(box => x / width > box.x - 0.04 && x / width < box.x + box.w + 0.04 &&
          y / height > box.y - 0.06 && y / height < box.y + box.h + 0.06)) continue;
      const patch = [];
      for (let py = -2; py <= 2; py++) {
        for (let px = -2; px <= 2; px++) patch.push(previous[(y + py) * width + x + px]);
      }
      if (Math.max(...patch) - Math.min(...patch) < 28) continue;
      let best = Infinity;
      let nextBest = Infinity;
      let shift;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          let error = 0;
          for (let py = -2; py <= 2; py++) {
            for (let px = -2; px <= 2; px++) {
              error += Math.abs(patch[(py + 2) * 5 + px + 2] - current[(y + py + dy) * width + x + px + dx]);
            }
          }
          if (error < best) { nextBest = best; best = error; shift = { dx, dy }; }
          else nextBest = Math.min(nextBest, error);
        }
      }
      if (best < 460 && nextBest - best > 19) shifts.push({ ...shift,
        x: x / width, y: y / height, u: (x + shift.dx) / width, v: (y + shift.dy) / height });
    }
  }
  if (shifts.length < 4) return null;
  const translation = [1, 0, 0, 1, arMedian(shifts.map(shift => shift.dx)) / width,
    arMedian(shifts.map(shift => shift.dy)) / height];
  const error = (matrix, { x, y, u, v }) => {
    const next = arMap(matrix, x, y);
    return Math.hypot((next.x - u) * width, (next.y - v) * height);
  };
  let seed = 449;
  const pick = () => shifts[(seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % shifts.length];
  let best = translation;
  let score = shifts.reduce((sum, point) => sum + Math.max(0, 1 - error(best, point) / 1.65), 0);
  for (let i = 0; shifts.length >= 7 && i < 64; i++) {
    const matrix = arFitAffine(pick(), pick(), pick());
    if (!matrix || Math.abs(matrix[0] - 1) > 0.23 || Math.abs(matrix[3] - 1) > 0.23 ||
        Math.abs(matrix[1]) > 0.24 || Math.abs(matrix[2]) > 0.24) continue;
    const candidate = shifts.reduce((sum, point) => sum + Math.max(0, 1 - error(matrix, point) / 1.65), 0) - 0.65;
    if (candidate > score) { best = matrix; score = candidate; }
  }
  const inliers = shifts.filter(point => error(best, point) < 1.65);
  if (inliers.length < Math.max(4, shifts.length * 0.62)) return null;
  if (best !== translation && (Math.max(...inliers.map(point => point.x)) - Math.min(...inliers.map(point => point.x)) < 0.25 ||
      Math.max(...inliers.map(point => point.y)) - Math.min(...inliers.map(point => point.y)) < 0.25)) return translation;
  return best;
}

class ARRelativeDepth {
  constructor() {
    this.frame = document.createElement('canvas');
    this.motion = document.createElement('canvas');
    this.motion.width = 64;
    this.motion.height = 48;
    this.motionContext = this.motion.getContext('2d', { willReadFrequently: true });
    this.generation = 0;
    this.inputEdge = 224;
    this.reset();
  }

  reset() {
    this.generation++;
    this.map = null;
    this.lastMotion = null;
    this.warp = arIdentity();
    this.inverseWarp = this.warp;
    this.keyframe = null;
    this.firstFrame = null;
    this.lastCorrection = 0;
    this.tracking = true;
    this.nextDepth = 0;
    this.nextMotion = 0;
    this.lastVideoTime = -1;
    if (this.status === 'unavailable') this.status = null;
  }

  sample(video, now, objects) {
    if (document.hidden || !video.videoWidth || now < this.nextMotion || video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    this.nextMotion = now + 110;
    const { width, height } = this.motion;
    this.motionContext.drawImage(video, 0, 0, width, height);
    const rgba = this.motionContext.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] =
      (77 * rgba[i * 4] + 150 * rgba[i * 4 + 1] + 29 * rgba[i * 4 + 2]) >> 8;
    this.trackFrame(gray, width, height, now, objects);
    if (!this.tracking || this.pending || now < this.nextDepth || this.status === 'unavailable') return;
    if (!this.worker) {
      try {
        this.worker = new Worker('ar-depth-worker.js');
        this.status = 'loading';
        this.worker.onmessage = ({ data }) => this.receive(data);
        this.worker.onerror = event => this.fail(event.message);
      } catch (error) {
        this.fail(error.message);
        return;
      }
    }
    const scale = this.inputEdge / Math.max(video.videoWidth, video.videoHeight);
    const inputWidth = Math.max(70, Math.round(video.videoWidth * scale / 14) * 14);
    const inputHeight = Math.max(70, Math.round(video.videoHeight * scale / 14) * 14);
    if (this.frame.width !== inputWidth || this.frame.height !== inputHeight) {
      this.frame.width = inputWidth;
      this.frame.height = inputHeight;
    }
    const context = this.frame.getContext('2d');
    context.drawImage(video, 0, 0, this.frame.width, this.frame.height);
    const image = context.getImageData(0, 0, this.frame.width, this.frame.height);
    this.pending = { generation: this.generation, at: now, warp: this.warp };
    this.worker.postMessage({ image }, [image.data.buffer]);
  }

  trackFrame(gray, width, height, now, objects) {
    const last = this.lastMotion;
    const key = this.keyframe;
    const moved = last && gray.filter((pixel, i) => Math.abs(pixel - last.gray[i]) > 30).length / gray.length;
    const incremental = last && this.tracking && now - last.seen < 450 &&
      cameraWarp(last.gray, gray, width, height, [...last.objects, ...objects]);
    const shouldCorrect = !incremental || now - this.lastCorrection > 470;
    let reference = key;
    let direct = key && shouldCorrect && cameraWarp(key.gray, gray, width, height, [...key.objects, ...objects], 7);
    if (!direct && !this.tracking && this.firstFrame && this.firstFrame !== key) {
      reference = this.firstFrame;
      direct = cameraWarp(reference.gray, gray, width, height, [...reference.objects, ...objects], 7);
    }
    if (direct) {
      this.warp = arCompose(direct, reference.warp);
      this.tracking = true;
      this.lastCorrection = now;
    } else if (incremental) {
      this.warp = arCompose(incremental, this.warp);
    } else if (last && (moved > 0.30 || (now - last.seen >= 450 && moved > 0.07)) && this.tracking) {
      this.tracking = false;
      this.map = null;
      this.generation++;
    }
    this.inverseWarp = arInverse(this.warp);
    this.lastMotion = { gray, seen: now, objects, warp: this.warp };
    this.firstFrame ||= this.lastMotion;
    if (!key || (this.tracking && !direct && incremental && now - key.seen > 900 &&
        Math.hypot(this.warp[4] - key.warp[4], this.warp[5] - key.warp[5]) > 0.09)) this.keyframe = this.lastMotion;
  }

  fail(message) {
    console.warn('Camera depth unavailable:', message);
    this.status = 'unavailable';
    this.pending = null;
    this.worker?.terminate();
    this.worker = null;
  }

  receive(result) {
    const request = this.pending;
    this.pending = null;
    if (result.error) { this.fail(result.error); return; }
    const now = performance.now();
    this.status = 'ready';
    if (result.inferenceMs > 2450 && this.inputEdge > 168) this.inputEdge -= 28;
    this.inferenceMs = result.inferenceMs;
    this.nextDepth = now + arClamp(result.inferenceMs * 0.44, 600, 1450);
    if (!request || request.generation !== this.generation || now - request.at > 5200) return;
    this.acceptMap(result, request.at, request.warp);
  }

  acceptMap({ values, width, height }, at, warp) {
    const sorted = [...values].filter(Number.isFinite).sort((a, b) => a - b);
    if (sorted.length < values.length * 0.98) return;
    const low = sorted[Math.floor(sorted.length * 0.10)];
    const high = sorted[Math.floor(sorted.length * 0.93)];
    if (high - low < 0.015) return;
    const previous = this.map;
    const smooth = previous && at - previous.at < 4500;
    this.map = { values, width, height, at, warp, currentWarp: null, lookup: null,
      low: smooth ? previous.low * 0.46 + low * 0.54 : low,
      high: smooth ? previous.high * 0.46 + high * 0.54 : high };
  }

  ready(now) { return !!this.map && now - this.map.at < 5400; }

  at(x, y) {
    const map = this.map;
    if (!map) return null;
    if (map.currentWarp !== this.warp) {
      map.currentWarp = this.warp;
      map.lookup = arCompose(map.warp, this.inverseWarp);
    }
    const { x: u, y: v } = arMap(map.lookup, x, y);
    if (Math.hypot(u - x, v - y) > 0.17) return null;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const col = Math.min(map.width - 1, Math.floor(u * map.width));
    const row = Math.min(map.height - 1, Math.floor(v * map.height));
    const depth = map.values[row * map.width + col];
    return Number.isFinite(depth) ? arClamp((depth - map.low) / (map.high - map.low), 0, 1) : null;
  }

  sampleScreen(view, x, y, mirrored) {
    const u = (x - view.x) / view.w;
    return this.at(mirrored ? 1 - u : u, (y - view.y) / view.h);
  }

  referencePoint(view, x, y, mirrored) {
    const u = (x - view.x) / view.w;
    return arMap(this.inverseWarp, mirrored ? 1 - u : u, (y - view.y) / view.h);
  }

  screenPoint(view, point, mirrored) {
    const { x, y } = arMap(this.warp, point.x, point.y);
    return { x: view.x + (mirrored ? 1 - x : x) * view.w, y: view.y + y * view.h };
  }

  zoom() {
    const [a, b, c, d] = this.warp;
    return Math.sqrt(Math.abs(a * d - b * c));
  }
}

// Intersect actual hand landmarks with a nearby item boundary, excluding large surfaces.
function handContactsObject(track, hands) {
  const { x, y, w, h } = track.raw;
  if (track.label === 'person' || track.label === 'chair' || track.label === 'dining table' || w * h > 0.32) return false;
  return hands.some(points => {
    const palm = Math.hypot(points[0].x - points[9].x, points[0].y - points[9].y);
    const margin = arClamp(palm * 0.27, 0.015, 0.046);
    const near = point => point.x > x - margin && point.x < x + w + margin &&
      point.y > y - margin && point.y < y + h + margin;
    return [4, 8, 12, 16, 20].filter(index => near(points[index])).length >= 2;
  });
}

function arSupportPoint(depth, view, object, side, viewport, mirrored) {
  const box = object.box;
  const person = object.label === 'person';
  const lifted = object.held || object.label === 'person';
  const minX = Math.max(12, Math.min(viewport.w * 0.25, 28));
  const x = person && box.y + box.h < viewport.h - 54 ?
    arClamp(box.x + box.w * 0.5, minX, viewport.w - minX) :
    arClamp(side < 0 ? box.x - 28 : box.x + box.w + 28, minX, viewport.w - minX);
  if (person && box.y + box.h >= viewport.h - 54 && x >= box.x && x <= box.x + box.w) return null;
  const base = Math.min(viewport.h - 36, box.y + box.h);
  const distance = depth.sampleScreen(view, box.x + box.w / 2, box.y + box.h * 0.67, mirrored);
  const lower = lifted ? Math.min(viewport.h - 36, Math.max(base + 28, viewport.h * 0.57)) :
    Math.max(80, base - 17);
  let best = null;
  for (let y = lower; y <= Math.min(viewport.h - 36, base + (lifted ? viewport.h : 92)); y += 8) {
    const center = depth.sampleScreen(view, x, y, mirrored);
    const left = depth.sampleScreen(view, x - 12, y + 5, mirrored);
    const right = depth.sampleScreen(view, x + 12, y + 5, mirrored);
    const above = depth.sampleScreen(view, x, y - 8, mirrored);
    const below = depth.sampleScreen(view, x, y + 10, mirrored);
    if ([center, left, right, above, below].some(value => value === null) || above - below > 0.09) continue;
    const spread = Math.max(center, left, right, above, below) - Math.min(center, left, right, above, below);
    if (spread > 0.23) continue;
    const z = arMedian([center, left, right]);
    const approach = distance === null ? 0 : Math.abs(z - distance) * (lifted ? 0.69 : 0.48);
    const cost = spread * 2.2 + approach + Math.abs(y - (lifted ? lower + 16 : base + 6)) / 360 -
      arClamp(below - above, 0, 0.12) * 0.35;
    if (!best || cost < best.cost) best = { x, y, near: z, cost };
  }
  return best;
}

// Depth Anything supplies inverse relative depth. These coordinates share that scene-relative scale.
function arWorldFromScreen(depth, view, point, mirrored) {
  const ray = depth.referencePoint(view, point.x, point.y, mirrored);
  const z = 1 / (0.48 + arClamp(point.near, 0, 1) * 0.82);
  return { x: (ray.x - 0.5) * z, y: (0.5 - ray.y) * z, z };
}

function arProjectWorld(depth, view, world, mirrored) {
  const { x, y } = depth.screenPoint(view, { x: 0.5 + world.x / world.z, y: 0.5 - world.y / world.z }, mirrored);
  return { x, y, near: arClamp((1 / world.z - 0.48) / 0.82, 0, 1) };
}

function arWalkWorld(depth, view, world, goal, mirrored, elapsed, strideLength) {
  const from = arProjectWorld(depth, view, world, mirrored);
  const to = arProjectWorld(depth, view, goal, mirrored);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const depthDelta = to.near - from.near;
  const rate = 0.8 + 0.44 * from.near;
  const speed = arClamp(strideLength, 26, 142) * rate / 0.85;
  const distance = Math.hypot(dx, dy, depthDelta * view.h * 0.45);
  const arrived = distance < 9;
  const fraction = arrived ? 1 : Math.min(1, elapsed * speed / distance);
  const step = Object.fromEntries(Object.keys(world).map(key => [key, world[key] + (goal[key] - world[key]) * fraction]));
  return { world: step, arrived, dx, dy, depthDelta, rate };
}

function arObstacleOnPath(feet, goal, obstacles, width) {
  const dx = goal.x - feet.x;
  const dy = goal.y - feet.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 100) return null;
  let first = null;
  for (const { box, near } of obstacles) {
    const x = box.x + box.w / 2;
    const y = box.y + box.h * 0.91;
    const along = ((x - feet.x) * dx + (y - feet.y) * dy) / lengthSquared;
    if (along <= 0.06 || along >= 0.94 || along >= (first?.along ?? 1)) continue;
    const passageX = feet.x + dx * along;
    const passageY = feet.y + dy * along;
    const footprintX = box.w * 0.56 + width;
    const footprintY = Math.max(13, box.h * 0.14) + width * 0.35;
    if (Math.abs(passageX - x) > footprintX || Math.abs(passageY - y) > footprintY ||
        Math.abs(near - (feet.near + (goal.near - feet.near) * along)) > 0.16) continue;
    first = { along, x, y, footprintX, footprintY };
  }
  return first;
}
