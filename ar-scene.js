/* Camera pixels stay in this tab. The only remote requests here download model assets. */
const SCENE_VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const SCENE_MODELS = 'https://storage.googleapis.com/mediapipe-models';
const SCENE_SEGMENT_CLASSES = {
  chair: 'chair', 'dining table': 'diningtable', 'potted plant': 'pottedplant',
  cat: 'cat', dog: 'dog', bottle: 'bottle', person: 'person'
};
const SCENE_ITEMS = {
  'dining table': ['테이블', '이건 테이블이야! 그 위에 책이나 컵을 올려둘 수 있어.'],
  chair: ['의자', '이건 의자야! 잠깐 앉아 쉬어 갈 수 있어.'],
  book: ['책', '이건 책이야! 어떤 이야기가 숨어 있을까?'],
  cup: ['컵', '이건 컵이야! 물을 담아 마실 수 있어.'],
  bottle: ['병', '이건 병이야! 안에 물을 담을 수 있어.'],
  backpack: ['가방', '이건 가방이야! 필요한 물건을 담을 수 있어.'],
  handbag: ['가방', '이건 가방이야! 필요한 물건을 담을 수 있어.'],
  'cell phone': ['휴대폰', '이건 휴대폰이야! 전화하거나 사진을 찍을 수 있어.'],
  laptop: ['노트북', '이건 노트북이야! 글을 쓰거나 그림을 그릴 수 있어.'],
  mouse: ['마우스', '이건 마우스야! 화면의 화살표를 움직일 수 있어.'],
  tv: ['화면', '이건 화면이야! 그림이나 글자를 크게 볼 수 있어.'],
  'airpods case': ['무선 이어폰 충전 케이스', '이건 무선 이어폰을 보관하고 충전하는 케이스야!'],
  keyboard: ['키보드', '이건 키보드야! 버튼을 눌러 글자를 쓸 수 있어.'],
  suitcase: ['여행 가방', '이건 여행 가방이야! 여행에 필요한 물건을 담을 수 있어.'],
  'potted plant': ['화분', '이건 화분이야! 식물이 자라는 작은 집 같아.'],
  vase: ['꽃병', '이건 꽃병이야! 꽃을 꽂아 둘 수 있어.'],
  flower: ['꽃', '꽃처럼 보여! 꽃잎은 어떤 색일까?'],
  apple: ['사과', '이건 사과야! 손에 들 수 있는 과일이야.'],
  orange: ['오렌지', '오렌지처럼 보여! 둥근 과일이야.'],
  banana: ['바나나', '이건 바나나야! 모양이 초승달처럼 생겼어.'],
  'sports ball': ['공', '이건 공이야! 굴리거나 던져서 놀 수 있어.'],
  'teddy bear': ['곰 인형', '이건 곰 인형이야! 우리랑 같이 놀 수 있겠네.'],
  cat: ['고양이', '고양이처럼 보여! 조용히 지켜볼까?'],
  dog: ['강아지', '강아지처럼 보여! 조용히 인사해 볼까?']
};

function sceneOverlap(a, b) {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const shared = width * height;
  return shared / Math.max(0.0001, a.w * a.h + b.w * b.h - shared);
}

const SCENE_GENERIC_OBJECT = 'object';
const SCENE_LOCALIZER = 'model-runtime/mobile-object-localizer-v1.tflite';
const SCENE_FULL_FRAME = { x: 0, y: 0, w: 1, h: 1 };
const SCENE_COCO_CLASSES = [
  'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light',
  'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow',
  'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
  'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard',
  'tennis racket', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple',
  'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
  'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone',
  'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear',
  'hair drier', 'toothbrush'
];

function sceneHandRegion(points, focus = null) {
  if (!points?.[9]) return null;
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  if (![...xs, ...ys].every(Number.isFinite)) return null;
  const left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
  if (Math.max(w, h) < 0.025) return null;
  const cropW = Math.max(.32, Math.min(.76, Math.max(w * 2.15, focus ? Math.abs(focus.x + focus.w / 2 - left - w / 2) * 2 + focus.w : 0)));
  const cropH = Math.max(.40, Math.min(.82, Math.max(h * 2.2, focus ? Math.abs(focus.y + focus.h / 2 - top - h / 2) * 2 + focus.h : 0)));
  return { x: Math.max(0, Math.min(1 - cropW, left + (w - cropW) / 2)),
    y: Math.max(0, Math.min(1 - cropH, top + (h - cropH) / 2 - cropH * .12)), w: cropW, h: cropH };
}

class ARSampleRate {
  tick(now) {
    this.from ??= now;
    this.count = (this.count || 0) + 1;
    if (now - this.from < 850) return;
    this.value = (this.count - 1) * 1000 / (now - this.from);
    this.from = now;
    this.count = 1;
  }
  read(now) { return now - (this.from ?? -Infinity) < 1350 ? this.value : null; }
}

function sceneDetectionBox({ categories, boundingBox }, width, height, crop, localizing = false, referenceOnly = false) {
  const detection = categories?.[0];
  if (!boundingBox || !Number.isFinite(detection?.score)) return [];
  const name = detection.categoryName;
  if (!localizing && !Object.hasOwn(SCENE_ITEMS, name) && name !== 'person' && !(referenceOnly && name === 'remote')) return [];
  // Both Lite0 variants classified a photographed earbud case as a mouse (up to 0.875).
  // Keep that ambiguous result in the generic localizer path.
  if (!localizing && name === 'mouse' && detection.score < (referenceOnly ? .57 : .90)) return [];
  const label = localizing ? SCENE_GENERIC_OBJECT : name;
  const { originX, originY, width: w, height: h } = boundingBox;
  const rect = sceneIntersect({
    x: crop.x + crop.w * originX / width, y: crop.y + crop.h * originY / height,
    w: crop.w * w / width, h: crop.h * h / height
  }, crop);
  if (![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) || rect.w <= 0 || rect.h <= 0) return [];
  if (localizing && (detection.score < 0.50 || rect.w < crop.w * 0.045 || rect.h < crop.h * 0.045 ||
      rect.w * rect.h > crop.w * crop.h * 0.65)) return [];
  if (crop !== SCENE_FULL_FRAME && (originX < 2 || originY < 2 || originX + w > width - 2 || originY + h > height - 2)) return [];
  return [{ label, score: detection.score, rect }];
}

function scenePredictedRect(track, now, basis = track.raw) {
  if (track.visual?.seen >= track.seen && now - track.visual.seen < 430) return track.visual.rect;
  if (!track.velocity) return basis;
  const elapsed = Math.max(0, Math.min(360, now - track.seen));
  return Object.fromEntries(Object.entries(basis).map(([key, value]) =>
    [key, (key === 'w' || key === 'h' ? Math.max(0.025, value + track.velocity[key] * elapsed) : value + track.velocity[key] * elapsed)]));
}

function sceneBottlePatch(pixels, width, height, box) {
  const values = [];
  for (let row = 0; row < 7; row++) {
    const y = Math.round((box.y + box.h * (0.14 + row * 0.12)) * (height - 1));
    for (let col = 0; col < 5; col++) {
      const x = Math.round((box.x + box.w * (0.24 + col * 0.13)) * (width - 1));
      if (x < 0 || x >= width || y < 0 || y >= height) return null;
      const index = (y * width + x) * 4;
      values.push((pixels[index] * 3 + pixels[index + 1] * 6 + pixels[index + 2]) / 10);
    }
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const deviations = values.map(value => value - mean);
  const energy = Math.hypot(...deviations);
  return energy < 65 ? null : deviations.map(value => value / energy);
}

function sceneMatchBottle(pixels, width, height, visual) {
  const prior = visual.rect;
  let best = null;
  for (const scale of [1, 0.86, 1.15]) {
    const w = prior.w * scale;
    const h = prior.h * scale;
    if (w < visual.basis.w * 0.60 || w > visual.basis.w * 1.60) continue;
    for (let dy = -8; dy <= 8; dy += 2) for (let dx = -9; dx <= 9; dx += 3) {
      const box = { x: prior.x + (prior.w - w) / 2 + dx / width,
        y: prior.y + (prior.h - h) / 2 + dy / height, w, h };
      const patch = sceneBottlePatch(pixels, width, height, box);
      if (!patch) continue;
      const score = patch.reduce((sum, value, i) => sum + value * visual.patch[i], 0);
      const merit = score - 0.0018 * Math.hypot(dx, dy) - (scale === 1 ? 0 : 0.012);
      if (!best || merit > best.merit) best = { box, score, merit };
    }
  }
  return best?.score >= 0.86 ? best.box : null;
}

function sceneObjectEdges(pixels, width, height, box) {
  const luminance = (x, y) => {
    const col = Math.round(x * (width - 1)), row = Math.round(y * (height - 1));
    if (col < 0 || col >= width || row < 0 || row >= height) return NaN;
    const i = (row * width + col) * 4;
    return (pixels[i] * 3 + pixels[i + 1] * 6 + pixels[i + 2]) / 10;
  };
  const dx = Math.max(box.w * .055, .95 / width), dy = Math.max(box.h * .055, .95 / height);
  const edges = [[], [], [], []];
  for (const fraction of [.26, .42, .58, .74]) {
    const x = box.x + box.w * fraction, y = box.y + box.h * fraction;
    const right = box.x + box.w, bottom = box.y + box.h;
    edges[0].push(luminance(box.x + dx, y) - luminance(box.x - dx, y));
    edges[1].push(luminance(right - dx, y) - luminance(right + dx, y));
    edges[2].push(luminance(x, box.y + dy) - luminance(x, box.y - dy));
    edges[3].push(luminance(x, bottom - dy) - luminance(x, bottom + dy));
  }
  if (edges.filter(side => side.every(Number.isFinite) && Math.hypot(...side) >= 35).length < 2) return null;
  const values = edges.flat();
  if (!values.every(Number.isFinite)) return null;
  const norm = Math.hypot(...values);
  return values.map(value => value / norm);
}

// Correlate the textured interior of one confirmed object on a small camera image.
// A competing match off the same peak makes the location ambiguous.
function sceneMatchObject(pixels, width, height, visual, hint, radius = 6) {
  const candidates = [];
  const prior = visual.rect;
  const center = hint || prior;
  for (const scale of visual.edge ? [1, .95, 1.05] : [1, .9, 1.11]) {
    const w = prior.w * scale, h = prior.h * scale;
    if (w < visual.basis.w * .64 || w > visual.basis.w * 1.52) continue;
    for (let dy = -radius; dy <= radius; dy += 2) for (let dx = -radius; dx <= radius; dx += 2) {
      const box = { x: center.x + (center.w - w) / 2 + dx / width,
        y: center.y + (center.h - h) / 2 + dy / height, w, h };
      const patch = (visual.edge ? sceneObjectEdges : sceneBottlePatch)(pixels, width, height, box);
      if (!patch) continue;
      const score = patch.reduce((sum, value, i) => sum + value * visual.patch[i], 0);
      candidates.push({ box, score, merit: score - .002 * Math.hypot(dx, dy) - (scale === 1 ? 0 : .013) });
    }
  }
  const best = candidates.reduce((winner, item) => !winner || item.merit > winner.merit ? item : winner, null);
  if (!best || best.score < .885) return null;
  const distinct = candidates.every(other => other.merit <= best.merit - .045 ||
    Math.hypot((other.box.x + other.box.w / 2 - best.box.x - best.box.w / 2) * width,
      (other.box.y + other.box.h / 2 - best.box.y - best.box.h / 2) * height) <= 4);
  return distinct ? best.box : null;
}

class ARSceneRecognition {
  constructor() {
    this.frame = document.createElement('canvas');
    this.frameContext = this.frame.getContext('2d', { willReadFrequently: true });
    this.classifierCrop = document.createElement('canvas');
    this.bottleFrame = document.createElement('canvas');
    this.bottleFrame.width = 96;
    this.bottleFrame.height = 72;
    this.bottleContext = this.bottleFrame.getContext('2d', { willReadFrequently: true });
    this.textureFrame = document.createElement('canvas');
    this.textureFrame.width = 128;
    this.textureFrame.height = 96;
    this.textureContext = this.textureFrame.getContext('2d', { willReadFrequently: true });
    this.registrationFrame = document.createElement('canvas');
    this.registrationContext = this.registrationFrame.getContext('2d', { willReadFrequently: true });
    this.workers = new Map();
    this.useDetectorWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
    this.frameGeneration = 0;
    this.reset();
  }

  reset() {
    this.frameGeneration++;
    this.frameMeterVideo?.cancelVideoFrameCallback?.(this.frameMeterId);
    this.frameMeterVideo = null;
    this.cameraFrameNumber = null;
    this.tracks = [];
    this.nextSample = 0;
    this.nextRegistration = 0;
    this.nextRegistrationLocalization = 0;
    this.lastLocalizerFrame = -1;
    this.nextClassification = 0;
    this.nextSegmentation = 0;
    this.cropIndex = 0;
    this.flowerWindow = null;
    this.lastDetectorFrame = -1;
    this.lastDetection = null;
    this.detectionInterval = 300;
    this.detectorFrameCount = 0;
    this.localizerFrameCount = 0;
    this.nextDetail = 0;
    this.nextLocalize = 0;
    this.locationFollowup = null;
    this.localizerInferenceMs = 0;
    this.localizerStatus = this.localizer || this.workers.get('object-localizer')?.ready ? 'ready' :
      this.workers.get('object-localizer')?.warming ? 'loading' : null;
    this.nextBottleTrack = 0;
    this.bottleVideoTime = -1;
    this.startedAt = null;
    this.firstDetectionAt = null;
    this.cameraMeter = null;
    this.cameraFps = null;
    this.handRegion = null;
    this.carriedAssociation = null;
    this.textureFrames = [];
    this.texture = null;
    this.lastTextureFrame = -1;
    this.trackRate = new ARSampleRate();
    this.detectionRate = new ARSampleRate();
    this.priorityCrop = null;
    this.debugDetection = null;
    this.nextId ??= 1;
    if (this.status === 'unavailable') {
      this.workers.delete('detector');
      this.status = null;
    }
  }

  async load() {
    this.status = 'loading';
    try {
      const { FilesetResolver, ObjectDetector } = await import(SCENE_VISION + '/vision_bundle.mjs');
      const wasm = await FilesetResolver.forVisionTasks(SCENE_VISION + '/wasm');
      const create = precision => ObjectDetector.createFromOptions(wasm, {
        baseOptions: {
          delegate: 'CPU',
          modelAssetPath: SCENE_MODELS + '/object_detector/efficientdet_lite0/' + precision + '/1/efficientdet_lite0.tflite'
        },
        runningMode: 'VIDEO', maxResults: 12, scoreThreshold: 0.33
      });
      this.precision = 'float32';
      try {
        this.detector = await create(this.precision);
      } catch {
        this.precision = 'int8';
        this.detector = await create(this.precision);
      }
      this.status = 'ready';
    } catch (error) {
      this.status = 'unavailable';
      console.warn('Camera object detection unavailable:', error.message);
    }
  }

  async loadLocalizer() {
    this.localizerStatus = 'loading';
    try {
      const { FilesetResolver, ObjectDetector } = await import(SCENE_VISION + '/vision_bundle.mjs');
      const wasm = await FilesetResolver.forVisionTasks(SCENE_VISION + '/wasm');
      this.localizer = await ObjectDetector.createFromOptions(wasm, {
        baseOptions: { delegate: 'CPU', modelAssetPath: SCENE_LOCALIZER },
        runningMode: 'VIDEO', maxResults: 6, scoreThreshold: 0.50
      });
      this.localizerStatus = 'ready';
    } catch (error) {
      this.localizerStatus = 'unavailable';
      console.warn('General object localization unavailable:', error.message);
    }
  }

  prepare() {
    if (this.status) return;
    if (!this.useDetectorWorker) {
      this.load();
      return;
    }
    this.status = 'loading';
    this.warmWorker('detector');
  }

  warmWorker(type, label) {
    const entry = this.getWorker(type);
    if (!entry || entry.ready || entry.warming) return;
    entry.warming = true;
    entry.warmTimeout = setTimeout(() => entry.fail('Model initialization timed out'), 15000);
    entry.worker.postMessage({ type, label, warm: true });
  }

  cameraFrame(video, now) {
    if (typeof video.requestVideoFrameCallback === 'function') {
      if (this.frameMeterVideo !== video) {
        this.frameMeterVideo?.cancelVideoFrameCallback?.(this.frameMeterId);
        this.frameMeterVideo = video;
        const generation = this.frameGeneration;
        const measure = (at, metadata) => {
          if (generation !== this.frameGeneration || video !== this.frameMeterVideo) return;
          this.cameraFrameNumber = metadata.presentedFrames;
          this.measureCameraFps(this.cameraFrameNumber, at);
          this.frameMeterId = video.requestVideoFrameCallback(measure);
        };
        this.frameMeterId = video.requestVideoFrameCallback(measure);
      }
      return this.cameraFrameNumber ?? video.currentTime;
    }
    const frame = video.getVideoPlaybackQuality?.().totalVideoFrames || video.webkitDecodedFrameCount;
    if (frame) this.measureCameraFps(frame, now);
    return frame || video.currentTime;
  }

  measureCameraFps(frame, now) {
    this.cameraMeter ??= { frame, now };
    const elapsed = now - this.cameraMeter.now;
    if (elapsed < 1000) return;
    this.cameraFps = (frame - this.cameraMeter.frame) * 1000 / elapsed;
    this.cameraMeter = { frame, now };
  }

  sample(video, now, selectedId, hands, seek = false, handBusy = false) {
    if (video.readyState < 2 || !video.videoWidth || document.hidden) return;
    this.startedAt ??= now;
    const frame = this.cameraFrame(video, now);

    if (seek || this.carriedAssociation || hands?.points.length && now - hands.at < 330) {
      this.sampleTexture(video, frame, now, selectedId);
    } else {
      this.followBottleTexture(video, now, selectedId);
    }
    this.prepare();
    const selected = this.tracks.find(track => track.id === selectedId && now - track.seen < this.visibilityWindow());
    const recentHands = hands && now - hands.at < 330 ? hands.points : [];
    const hand = recentHands.find(points => selected && this.handNearBox(points, selected.raw)) ||
      recentHands[this.detectorFrameCount % (recentHands.length || 1)];
    this.handRegion = sceneHandRegion(hand, this.carriedAssociation?.rect ||
      (hand && selected && this.handNearBox(hand, selected.raw) ? selected.raw : null));
    const handFocus = Boolean(this.handRegion);
    const textureActive = this.carriedAssociation && this.texture?.trackedAt >= now - 100;

    // Let the first named detections finish before starting secondary WASM tasks.
    const useWorker = this.useDetectorWorker;
    const named = this.tracks.filter(track => track.label !== 'person' && track.label !== SCENE_GENERIC_OBJECT &&
      !track.approximate && track.misses === 0 && now - track.seen < 400 && track.rawScore >= 0.56 &&
      (!hand || this.handNearBox(hand, track.raw)));
    const known = named.some(track => track.hits >= 2 || track.rawScore >= .82);
    const regularLocalization = handFocus || !known || selected?.label === SCENE_GENERIC_OBJECT;
    const registrationLocalization = seek && typeof dodiMatchRegistered === 'function' &&
      this.detectorFrameCount >= 2 && now >= this.nextRegistrationLocalization &&
      !this.tracks.some(track => track.label === 'airpods case' && now - track.seen < 550);
    const needsLocalization = regularLocalization || registrationLocalization;
    if ((this.detectorFrameCount >= 2 && needsLocalization || this.status === 'unavailable') && !this.localizerStatus) {
      if (useWorker && this.workers.get('object-localizer') !== null) {
        this.localizerStatus = 'loading';
        this.warmWorker('object-localizer', SCENE_LOCALIZER);
      } else {
        this.loadLocalizer();
      }
    }
    const detailReady = this.workers.get('detector-detail')?.ready;
    if (useWorker && !known && !textureActive && this.detectorFrameCount >= 3 &&
        !this.workers.has('detector-detail')) this.warmWorker('detector-detail');

    const primaryBusy = this.workers.get('detector')?.pending || this.workers.get('detector-detail')?.pending;
    const localizerBusy = this.workers.get('object-localizer')?.pending;
    const locate = this.localizerStatus === 'ready' && needsLocalization && now >= this.nextLocalize &&
      (!textureActive || !primaryBusy) && (!handFocus || !handBusy || useWorker) &&
      frame !== this.lastLocalizerFrame && !localizerBusy;
    const primaryDue = now >= this.nextSample && frame !== this.lastDetectorFrame && !primaryBusy &&
      (!textureActive || !localizerBusy) && (!handFocus || !handBusy || useWorker) &&
      (!textureActive || now - (this.lastDetection ?? -Infinity) > 460);
    if (!locate && !primaryDue) return;
    const detailTrack = this.tracks.some(track => track.fullModel === 'detector-detail' && track.label !== 'person' &&
      now - track.seen < 650 && track.rawScore >= .43);
    const detailNeeded = detailTrack || !named.length && (this.tracks.some(track =>
      track.label === SCENE_GENERIC_OBJECT && now - track.seen < 450) || now - this.startedAt > 900);
    const repeatCrop = !locate && now - (this.priorityCrop?.at ?? -Infinity) < 360;
    const detail = !locate && !repeatCrop && !textureActive && detailReady && detailNeeded && now >= this.nextDetail &&
      (!handFocus || known || this.localizerFrameCount >= 4);
    if (this.status !== 'ready' && !locate) return;
    const type = locate ? 'object-localizer' : detail ? 'detector-detail' : 'detector';
    const followup = locate && this.locationFollowup && now - this.locationFollowup.at < 330 ? this.locationFollowup : null;
    const useCrop = locate ? handFocus ? followup?.cropped ?? this.localizerFrameCount % 2 === 0 : this.localizerFrameCount % 2 === 1 :
      detail ? handFocus : this.detectorFrameCount % 2 === 0;
    const focus = selected && scenePredictedRect(selected, now);
    const center = focus ? {
      x: Math.max(0, Math.min(.14, focus.x + (focus.w - .86) / 2)),
      y: Math.max(0, Math.min(.14, focus.y + (focus.h - .86) / 2)), w: .86, h: .86
    } : { x: .07, y: .07, w: .86, h: .86 };
    const crop = repeatCrop ? this.handRegion || this.priorityCrop.box :
      useCrop ? this.handRegion || (!known && !locate ? center : SCENE_FULL_FRAME) : SCENE_FULL_FRAME;
    const edge = locate ? 320 : 512;
    const sourceW = crop.w * video.videoWidth, sourceH = crop.h * video.videoHeight;
    const centerCrop = crop === center || repeatCrop && !this.handRegion && this.priorityCrop.center;
    const widthBasis = centerCrop ? video.videoWidth : sourceW;
    const heightBasis = centerCrop ? video.videoHeight : sourceH;
    const scale = Math.min(1, edge / Math.max(widthBasis, heightBasis));
    const width = Math.max(1, Math.round(widthBasis * scale)), height = Math.max(1, Math.round(heightBasis * scale));
    const input = this.frame;

    try {
      if (input.width !== width || input.height !== height) {
        input.width = width;
        input.height = height;
      }
      this.frameContext.drawImage(video, crop.x * video.videoWidth, crop.y * video.videoHeight,
        sourceW, sourceH, 0, 0, width, height);
      let registration;
      if (typeof dodiMatchRegistered === 'function' && now >= this.nextRegistration) {
        this.nextRegistration = now + 120;
        const target = this.registrationFrame;
        const scale = Math.min(1, 360 / Math.max(width, height));
        target.width = Math.max(1, Math.round(width * scale));
        target.height = Math.max(1, Math.round(height * scale));
        this.registrationContext.drawImage(input, 0, 0, target.width, target.height);
        registration = this.registrationContext.getImageData(0, 0, target.width, target.height);
      }

      const accept = ({ detections, inferenceMs, precision }) => {
        const completed = performance.now();
        this.detectionRate.tick(completed);
        if (!locate && this.lastDetection !== null) {
          const interval = Math.min(1000, completed - this.lastDetection);
          this.detectionInterval = this.detectionInterval * 0.65 + interval * 0.35;
        }
        if (!locate) this.lastDetection = completed;
        if (locate) this.localizerInferenceMs = inferenceMs;
        let boxes = detections.flatMap(result => sceneDetectionBox(result, width, height, crop, locate));
        if (registration) {
          const probes = locate ? boxes : detections.flatMap(result => sceneDetectionBox(result, width, height, crop, false, true));
          const eligible = probes.filter(box => [SCENE_GENERIC_OBJECT, 'bottle', 'mouse', 'remote'].includes(box.label));
          for (const probe of eligible.slice(0, 4)) {
            const rect = { x: (probe.rect.x - crop.x) / crop.w, y: (probe.rect.y - crop.y) / crop.h,
              w: probe.rect.w / crop.w, h: probe.rect.h / crop.h };
            const match = dodiMatchRegistered(registration, rect, probe.label);
            if (match) {
              const { label } = DODI_REGISTERED_OBJECTS[match.id];
              const replacement = { ...probe, label, registered: match, score: Math.max(probe.score, .87) };
              boxes = boxes.filter(box => sceneOverlap(box.rect, probe.rect) < .80 ||
                (!box.registered && !eligible.some(item => item.label === box.label)));
              boxes.push(replacement);
            } else if (probe.label === 'mouse' && probe.score >= .75 && probe.score < .90 &&
                rect.h * registration.height > rect.w * registration.width * 1.18) {
              boxes.push(probe); // Upright elongated mouse proposals are distinct from the rounded case.
            }
            if (!match) {
              const checked = boxes.find(box => box.label === probe.label && sceneOverlap(box.rect, probe.rect) >= .90);
              if (checked) checked.referenceChecked = true;
            }
          }
        }
        const accepted = locate ? boxes.filter(box => box.registered || !recentHands.some(points => this.coversHand(box.rect, points))) : boxes;
        this.debugDetection = { input: crop === SCENE_FULL_FRAME ? 'full' : (hand ? 'hand ROI' : 'crop'),
          width, height, model: locate ? 'Mobile Object Localizer v1' :
          'EfficientDet-Lite' + (detail ? '2' : '0') + ' ' + (precision || 'float32') + ' v1',
          inferenceMs, elapsed: completed - now, candidates: accepted.slice(0, 6).map(({ label, score }) => ({ label, score })) };
        if (completed - now > 650) return; // This frame can no longer place an interactive hint.
        if (accepted.some(box => box.label !== 'person')) this.firstDetectionAt ??= completed;
        this.update(accepted, now, type, completed, crop);
        if (locate && handFocus && !textureActive && this.tracks.some(track => track.seen === now &&
            track.label === SCENE_GENERIC_OBJECT && track.hits === 1 && track.rawScore >= .73)) {
          this.locationFollowup = { at: completed, cropped: crop !== SCENE_FULL_FRAME };
        }
        if (!repeatCrop && !locate && !detail && crop !== SCENE_FULL_FRAME &&
            accepted.some(box => box.label !== 'person' && box.score >= .56)) {
          this.priorityCrop = { box: crop, at: completed, center: centerCrop };
        }
      };
      const worker = useWorker && this.workers.get(type)?.ready;
      if (worker) {
        if (!this.runAuxiliary(type, input, locate ? SCENE_LOCALIZER : null, accept)) return;
      } else {
        const detector = locate ? this.localizer : this.detector;
        if (!detector) return;
        const start = performance.now();
        const detections = detector.detectForVideo(input, now).detections;
        accept({ detections, inferenceMs: performance.now() - start, precision: this.precision });
      }
      if (locate) {
        if (!regularLocalization) this.nextRegistrationLocalization = now + 650;
        if (followup && this.locationFollowup === followup) this.locationFollowup = null;
        this.lastLocalizerFrame = frame;
        this.localizerFrameCount++;
        this.nextLocalize = now + Math.max(textureActive ? 290 : handFocus ? 120 : 160, (this.localizerInferenceMs || 0) * 2);
      } else {
        if (repeatCrop) this.priorityCrop = null;
        this.lastDetectorFrame = frame;
        this.nextSample = now + (worker ? handFocus && !known ? 195 : 95 : 155);
        this.detectorFrameCount++;
        if (detail) this.nextDetail = now + (detailTrack ? 340 : 470);
      }

      const auxiliaryDue = !useWorker || !this.workers.get('surface')?.pending && !this.workers.get('flower')?.pending;
      if (auxiliaryDue && !this.carriedAssociation && selected && SCENE_SEGMENT_CLASSES[selected.label] && now >= this.nextSegmentation &&
          crop === SCENE_FULL_FRAME && this.detectionInterval < 260) {
        this.nextSegmentation = now + 1050;
        const box = { ...selected.raw };
        this.runAuxiliary('surface', input, SCENE_SEGMENT_CLASSES[selected.label], result => {
          if (result.pixels && this.tracks.includes(selected) && sceneOverlap(selected.raw, box) >= 0.60) {
            this.refineSurface(selected, box, result, now);
          }
        });
      } else if (auxiliaryDue && !handFocus && this.detectorFrameCount >= 9 && !known && crop === SCENE_FULL_FRAME &&
          now >= this.nextClassification && this.detectionInterval < 210) {
        this.nextClassification = now + 1800;
        this.classifyCrop();
      }
    } catch (error) {
      console.warn('Camera frame could not be classified:', error.message);
      this.nextSample = now + 500;
    }
  }

  handNearBox(points, box) {
    const region = sceneHandRegion(points);
    return region && sceneOverlap(region, box) > .03;
  }

  coversHand(box, points) {
    const palm = points[9], wrist = points[0], little = points[17], index = points[5];
    if (!palm || !wrist || !little || !index) return false;
    const width = Math.hypot(index.x - little.x, index.y - little.y);
    return box.w >= width * .7 && sceneContains(box, palm.x, palm.y) && sceneContains(box, wrist.x, wrist.y);
  }

  sampleTexture(video, frame, now, selectedId) {
    const interval = selectedId == null ? 48 : 28;
    if (!this.textureContext || frame === this.lastTextureFrame || now - (this.textureFrames.at(-1)?.at ?? -Infinity) < interval) return;
    this.lastTextureFrame = frame;
    const { width, height } = this.textureFrame;
    this.textureContext.drawImage(video, 0, 0, width, height);
    const pixels = this.textureContext.getImageData(0, 0, width, height).data;
    this.textureFrames.push({ pixels, at: now });
    if (this.textureFrames.length > 16) this.textureFrames.shift();
    const track = this.tracks.find(item => item.id === selectedId);
    if (!track || track.approximate || now - track.seen > 740) { this.texture = null; return; }

    let texture = this.texture;
    if (texture?.id !== track.id) texture = this.texture = null;
    if (texture?.sourceTime !== track.seen && !track.misses && track.rawScore >= (track.label === 'object' ? .62 : .43)) {
      const seed = this.textureFrames.reduce((best, entry) =>
        Math.abs(entry.at - track.seen) < Math.abs((best?.at ?? -Infinity) - track.seen) ? entry : best, null);
      if (seed && Math.abs(seed.at - track.seen) <= 48 && Math.min(track.raw.w * width, track.raw.h * height) >= 3) {
        const interior = sceneBottlePatch(seed.pixels, width, height, track.raw);
        const patch = interior || sceneObjectEdges(seed.pixels, width, height, track.raw);
        if (patch) texture = this.texture = { id: track.id, sourceTime: track.seen, basis: track.raw,
          rect: track.raw, patch, edge: !interior, failures: 0, trackedAt: -Infinity };
      }
    }
    if (!texture || now - texture.sourceTime > 740) return;
    const association = this.carriedAssociation;
    const handHint = association?.id === track.id && now - association.at < 145 ? association.rect : null;
    const prior = texture.rect;
    const radius = now - texture.trackedAt < 130 ? 6 : 10;
    const matches = sceneMatchObject(pixels, width, height, texture, handHint, radius) ||
      (handHint && sceneOverlap(handHint, prior) < .5 ? sceneMatchObject(pixels, width, height, texture, null, radius) : null);
    if (!matches) {
      texture.failures++;
      if (texture.failures >= 2) {
        track.flow = null;
        if (Number.isFinite(texture.trackedAt)) track.flowRejectedFrom = texture.sourceTime;
      }
      return;
    }
    texture.failures = 0;
    texture.rect = matches;
    texture.trackedAt = now;
    track.flow = { rect: matches, seen: now, sourceTime: texture.sourceTime };
    track.flowRejectedFrom = null;
    this.trackRate.tick(now);
  }

  followBottleTexture(video, now, selectedId) {
    if (!this.bottleContext || now < this.nextBottleTrack || video.currentTime === this.bottleVideoTime) return;
    const track = this.tracks.find(item => item.id === selectedId && item.label === 'bottle') ||
      this.tracks.find(item => item.label === 'bottle' && item.hits >= 3 && item.score >= 0.48);
    if (!track || now - track.seen >= 6300 || track.misses >= 3) return;
    this.nextBottleTrack = now + 160;
    this.bottleVideoTime = video.currentTime;
    const { width, height } = this.bottleFrame;
    this.bottleContext.drawImage(video, 0, 0, width, height);
    const pixels = this.bottleContext.getImageData(0, 0, width, height).data;
    if (track.visual?.sourceTime !== track.seen) {
      const patch = sceneBottlePatch(pixels, width, height, track.raw);
      track.visual = patch ? { basis: track.raw, rect: track.raw, patch, sourceTime: track.seen, seen: track.seen } : null;
      return;
    }
    const box = sceneMatchBottle(pixels, width, height, track.visual);
    if (box) Object.assign(track.visual, { rect: box, seen: now });
  }

  getWorker(type) {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    if (!this.workers.has(type)) {
      try {
        const worker = new Worker('ar-scene-worker.js');
        const entry = { worker, pending: null };
        this.workers.set(type, entry);
        const fail = error => {
          console.warn('Camera auxiliary task ' + type + ' unavailable:', error);
          clearTimeout(entry.warmTimeout);
          worker.terminate();
          this.workers.set(type, null);
          if (type === 'object-localizer') this.localizerStatus = null;
          if (type === 'detector' && this.useDetectorWorker) {
            this.useDetectorWorker = false;
            this.load();
          }
        };
        entry.fail = fail;
        worker.onerror = event => fail(event.message);
        worker.onmessage = ({ data }) => {
          if (data.error) { fail(data.error); return; }
          if (data.ready) {
            clearTimeout(entry.warmTimeout);
            entry.ready = true;
            entry.warming = false;
            if (type === 'detector') {
              this.status = 'ready';
              this.precision = data.precision;
              if (this.startedAt === null && !this.localizerStatus) {
                this.localizerStatus = 'loading';
                this.warmWorker('object-localizer', SCENE_LOCALIZER);
              }
            }
            if (type === 'object-localizer') this.localizerStatus = 'ready';
            return;
          }
          const request = entry.pending;
          entry.pending = null;
          if (request && request.generation === this.frameGeneration &&
              performance.now() - request.started < (type === 'flower' ? 2700 : 4000) &&
              !document.hidden) request.onResult(data);
        };
      } catch (error) {
        console.warn('Camera auxiliary task could not start:', error.message);
        this.workers.set(type, null);
        if (type === 'detector') {
          this.useDetectorWorker = false;
          this.load();
        }
      }
    }
    return this.workers.get(type);
  }

  runAuxiliary(type, canvas, label, onResult) {
    const entry = this.getWorker(type);
    if (!entry || entry.warming || entry.pending) return;
    const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    entry.pending = { generation: this.frameGeneration, started: performance.now(), onResult };
    entry.worker.postMessage({ type, label, image, timestamp: entry.pending.started }, [image.data.buffer]);
    return true;
  }

  refineSurface(track, box, { label, pixels, width, height }, captured) {
      const { x, y, w, h } = box;
      const left = Math.max(0, Math.ceil(x * width));
      const right = Math.min(width, Math.floor((x + w) * width));
      const top = Math.max(0, Math.ceil(y * height));
      const bottom = Math.min(height, Math.floor((y + h) * height));
      const centerX = (left + right) / 2;
      const centerY = (top + bottom) / 2;
      let anchor = null;
      let distance = Infinity;
      const radius = Math.max(2, Math.round(Math.min(right - left, bottom - top) * 0.09));
      // Keep the whole marker inside a foreground patch, away from silhouettes and holes.
      for (let row = top + radius; row < bottom - radius; row += 2) {
        for (let col = left + radius; col < right - radius; col += 2) {
          const delta = (row - centerY) ** 2 + (col - centerX) ** 2;
          if (delta >= distance || pixels[row * width + col] !== label) continue;
          let solid = true;
          for (let i = row - radius; i <= row + radius && solid; i++) {
            for (let j = col - radius; j <= col + radius; j++) {
              if (pixels[i * width + j] !== label) { solid = false; break; }
            }
          }
          if (solid) {
            distance = delta;
            anchor = { x: (col - radius) / width, y: (row - radius) / height,
              w: 2 * radius / width, h: 2 * radius / height };
          }
        }
      }
      track.surface = anchor ? { seen: captured, rect: {
        ...anchor, x: (anchor.x - x) / w, y: (anchor.y - y) / h, w: anchor.w / w, h: anchor.h / h
      } } : null;
      const size = 32;
      const mask = new Uint8Array(size * size);
      for (let row = 0; row < size; row++) {
        const py = Math.floor((y + h * (row + 0.5) / size) * height);
        if (py < 0 || py >= height) continue;
        for (let column = 0; column < size; column++) {
          const px = Math.floor((x + w * (column + 0.5) / size) * width);
          if (px >= 0 && px < width) mask[row * size + column] = pixels[py * width + px] === label ? 1 : 0;
        }
      }
      track.foreground = { seen: captured, mask, size, box };
  }

  classifyCrop() {
    // Classify an actual pixel crop. The crop supplies an approximate region for supported flowers.
    const windows = [[0.23, 0.17], [0.04, 0.13], [0.48, 0.13], [0.23, 0.36]];
    const index = this.flowerWindow ?? this.cropIndex++ % windows.length;
    const [x, y] = windows[index];
    const w = 0.48;
    const h = 0.54;
    const crop = this.classifierCrop;
    crop.width = Math.round(this.frame.width * w);
    crop.height = Math.round(this.frame.height * h);
    crop.getContext('2d').drawImage(this.frame, this.frame.width * x, this.frame.height * y,
      crop.width, crop.height, 0, 0, crop.width, crop.height);
    const captured = performance.now();
    this.runAuxiliary('flower', crop, null, ({ category }) => {
      if (!category || !/^(daisy|yellow lady'?s slipper|rapeseed)/i.test(category.categoryName)) {
        this.flowerWindow = null;
        return;
      }
      this.flowerWindow = index;
      this.update([{ label: 'flower', score: category.score, rect: { x, y, w, h }, approximate: true }], captured);
    });
  }

  update(boxes, now, fullModel = null, completed = now, crop = SCENE_FULL_FRAME) {
    // Keep the identity longer than the visible marker to bridge slow inference frames.
    this.tracks = this.tracks.filter(track => now - track.seen < (track.fullModel === 'detector-detail' ? 8500 : this.visibilityWindow() + 1250));
    const matched = new Set();
    for (const box of boxes.sort((a, b) => b.score - a.score)) {
      if (box.label === SCENE_GENERIC_OBJECT && this.tracks.some(track => !track.approximate && track.label !== SCENE_GENERIC_OBJECT &&
        now - track.seen < 460 && track.misses === 0 && (track.hits >= 2 && track.score >= .56 || track.rawScore >= .82) &&
        sceneOverlap(track.raw, box.rect) >= 0.44)) continue;
      const candidates = this.tracks.filter(track => !matched.has(track.id) && (track.label === box.label ||
        (!box.approximate && box.label !== 'person' && box.score >= .56 &&
          track.label === SCENE_GENERIC_OBJECT && track.seen <= now && sceneOverlap(track.raw, box.rect) >= 0.44)))
        .map(track => {
          const carried = this.carriedAssociation;
          const a = carried?.id === track.id && now >= track.seen && Math.abs(now - carried.at) <= 175
            ? carried.rect : scenePredictedRect(track, now);
          const b = box.rect;
          const overlap = sceneOverlap(a, b);
          const distance = Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
          const sameScale = a.w / b.w > 0.53 && a.w / b.w < 1.9 && a.h / b.h > 0.53 && a.h / b.h < 1.9;
          const rawOverlap = sceneOverlap(track.raw, b);
          const partiallyVisible = box.label === 'bottle' && Math.max(overlap, rawOverlap) >= 0.12 && distance < 0.20;
          return { track, overlap: Math.max(overlap, rawOverlap * 0.96), distance,
            near: partiallyVisible || sameScale && distance < Math.min(0.20, Math.max(a.w, a.h) * 0.68) };
        })
        .filter(({ overlap, near }) => overlap >= 0.22 || near)
        .sort((a, b) => Number(b.track.label === box.label) - Number(a.track.label === box.label) ||
          b.overlap - a.overlap || a.distance - b.distance);
      let track = candidates[0]?.track;
      if (track) {
        if (track.seen > now || (box.approximate && !track.approximate)) continue;
        const renamed = track.label !== box.label;
        // Two different bottles may occupy the very same detector box in consecutive frames.
        if (renamed || now - track.seen > 900) track.registered = null;
        track.label = box.label;
        track.approximate = Boolean(box.approximate);
        const dt = Math.max(100, now - track.seen);
        track.velocity ||= { x: 0, y: 0, w: 0, h: 0 };
        for (const key of ['x', 'y', 'w', 'h']) track.velocity[key] = track.velocity[key] * 0.35 +
          Math.max(-0.00065, Math.min(0.00065, (box.rect[key] - track.raw[key]) / dt)) * 0.65;
        track.seen = now;
        track.detectedAt = completed;
        if (renamed || dt > (box.label === SCENE_GENERIC_OBJECT ? 800 : 650)) {
          track.hits = 0;
          track.firstSeen = now;
          track.firstDetectedAt = completed;
          track.score = box.score;
          track.rect = { ...box.rect };
        }
        track.misses = 0;
        track.hits++;
        track.stableOverlap = sceneOverlap(track.raw, box.rect);
        track.raw = box.rect;
        if (crop === SCENE_FULL_FRAME && !box.approximate) track.fullFrameBox = { rect: box.rect, seen: now };
        track.rawScore = box.score;
        track.fullModel = fullModel || track.fullModel;
        track.cropped = crop !== SCENE_FULL_FRAME;
        track.score = 0.4 * track.score + 0.6 * box.score;
        for (const key of ['x', 'y', 'w', 'h']) {
          track.rect[key] += (box.rect[key] - track.rect[key]) * 0.57;
        }
      } else {
        track = { id: this.nextId++, label: box.label, seen: now, score: box.score, hits: 1, fullModel,
          fullFrameBox: crop === SCENE_FULL_FRAME && !box.approximate ? { rect: box.rect, seen: now } : null,
          cropped: crop !== SCENE_FULL_FRAME,
          firstSeen: now, firstDetectedAt: completed, detectedAt: completed,
          raw: box.rect, rawScore: box.score, rect: { ...box.rect }, approximate: Boolean(box.approximate) };
        this.tracks.push(track);
      }
      if (box.registered) {
        const prior = track.registered;
        track.registered = { id: box.registered.id, seen: now,
          hits: prior?.id === box.registered.id && now - prior.seen <= 720 ? prior.hits + 1 : 1, misses: 0 };
      } else if (!box.approximate && track.registered) {
        if (box.referenceChecked) track.registered.misses++;
        if (track.registered.misses >= 2 || now - track.registered.seen > 720) track.registered = null;
      }
      matched.add(track.id);
    }
    if (fullModel) for (const track of this.tracks) {
      const covered = crop === SCENE_FULL_FRAME ||
        sceneContains(crop, track.raw.x + track.raw.w / 2, track.raw.y + track.raw.h / 2);
      const comparable = track.cropped === (crop !== SCENE_FULL_FRAME);
      if (covered && comparable && track.seen < now && track.label !== 'flower' && track.fullModel === fullModel &&
          !matched.has(track.id)) {
        track.misses = (track.misses || 0) + 1;
      }
    }
  }

  visible(now) {
    const maxAge = this.visibilityWindow();
    return this.tracks.filter(track => (now - track.seen < maxAge ||
      track.visual && now - track.visual.seen < 430 && now - track.seen < 6300) && (track.misses ?? 0) < 3 &&
      (track.hits >= 2 && track.score >= 0.56 || track.hits >= 3 && track.label === 'bottle' && track.score >= 0.42 ||
        track.hits === 1 && !track.approximate && track.label !== SCENE_GENERIC_OBJECT && track.rawScore >= 0.82));
  }

  visibilityWindow() {
    return Math.max(1050, Math.min(3800, this.detectionInterval * 2.5));
  }
}

function projectSceneRect(video, rect, mirrored) {
  const view = video.getBoundingClientRect();
  const scale = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  return sceneProjectToView({ x: view.left + (view.width - w) / 2, y: view.top + (view.height - h) / 2, w, h },
    rect, mirrored);
}

function sceneProjectToView(view, rect, mirrored) {
  const x = mirrored ? 1 - rect.x - rect.w : rect.x;
  return { x: view.x + x * view.w, y: view.y + rect.y * view.h, w: rect.w * view.w, h: rect.h * view.h };
}

function sceneIntersect(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x),
    h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

function sceneContains(box, x, y) {
  return x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h;
}

function sceneMaskCells(foreground, projected, mirrored, visible) {
  const { size, mask } = foreground;
  const w = projected.w / size, h = projected.h / size;
  const runs = [];
  let previous = new Map();
  for (let row = 0; row < size; row++) {
    const current = new Map();
    for (let col = 0; col < size;) {
      if (!mask[row * size + col]) { col++; continue; }
      const first = col++;
      while (col < size && mask[row * size + col]) col++;
      const key = first * size + col - 1;
      const run = previous.get(key) || { x: first, y: row, w: col - first, h: 0 };
      if (!run.h) runs.push(run);
      run.h++;
      current.set(key, run);
    }
    previous = current;
  }
  return runs.map(run => sceneIntersect({
    x: projected.x + (mirrored ? size - run.x - run.w : run.x) * w,
    y: projected.y + run.y * h, w: run.w * w, h: run.h * h
  }, visible)).filter(rect => rect.w > 0 && rect.h > 0);
}

function sceneHintPatch(box, cells) {
  if (!cells) {
    const w = Math.min(44, box.w * 0.64), h = Math.min(44, box.h * 0.64);
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }
  // Keep the whole glow inside one foreground cell. Favor solid interior over a thin mask edge.
  const centerX = box.x + box.w / 2, centerY = box.y + box.h / 2;
  let patch = null, merit = -Infinity;
  for (const cell of cells) {
    const x = cell.x + cell.w / 2, y = cell.y + cell.h / 2;
    const score = 2 * Math.min(cell.w, cell.h) - Math.hypot(x - centerX, y - centerY);
    if (Math.min(cell.w, cell.h) < 2 || score <= merit) continue;
    const w = Math.min(26, cell.w), h = Math.min(26, cell.h);
    patch = { x: x - w / 2, y: y - h / 2, w, h };
    merit = score;
  }
  return patch;
}

function arHandPose(points, aspect) {
  if (points?.length !== 21 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return {};
  const flat = points.map(p => ({ x: p.x * aspect, y: p.y, z: (p.z || 0) * aspect }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const palm = dist(flat[0], flat[9]);
  if (palm < 0.038) return {};
  const angle = (a, b, c) => {
    const u = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
    const v = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
    const lengths = dist(a, b) * dist(c, b);
    return lengths > 1e-8 ? (u.x * v.x + u.y * v.y + u.z * v.z) / lengths : 1;
  };
  const extended = m => angle(flat[m], flat[m + 1], flat[m + 3]) < -0.70 &&
    dist(flat[0], flat[m + 3]) > dist(flat[0], flat[m + 1]) * 1.17;
  const curled = m => angle(flat[m], flat[m + 1], flat[m + 3]) > -0.48 &&
    dist(flat[0], flat[m + 3]) < dist(flat[0], flat[m + 1]) * 1.04;
  const index = extended(5);
  const folded = [9, 13, 17].every(curled);
  const [a, b, c, d] = [3, 4, 7, 8].map(i => flat[i]);
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const determinant = cross(a, b, d) - cross(a, b, c);
  const thumbT = (cross(c, d, a) / determinant);
  const indexT = -cross(a, b, c) / determinant;
  const thumbZ = a.z + thumbT * (b.z - a.z);
  const indexZ = c.z + indexT * (d.z - c.z);
  const projectedLengths = Math.hypot(a.x - b.x, a.y - b.y) * Math.hypot(c.x - d.x, c.y - d.y);
  const overlap = Math.abs(determinant) > projectedLengths * 0.42 &&
    thumbT > -0.20 && thumbT < 1.02 && indexT > 0.02 && indexT < 0.94 &&
    Math.abs(thumbZ - indexZ) < palm * 0.46;
  const fingertips = dist(b, d) / palm;
  const pinch = fingertips < 0.24;
  const indexLength = dist(flat[0], d) / palm;
  const fingerHeart = folded && overlap && fingertips > 0.065 && fingertips < 0.43 &&
    indexLength > 1.23 && angle(flat[5], flat[6], d) < -0.34 && angle(flat[2], a, b) < -0.32;
  return { flat, palm, dist, angle, fingerHeart,
    open: [5, 9, 13, 17].every(extended) && !pinch,
    fist: folded && !index && curled(5) && dist(b, flat[9]) < palm * 0.80 };
}

function arTwoHandHeart(left, right) {
  if (!left.flat || !right.flat || left.open || right.open || left.fist || right.fist) return false;
  const [a, b] = left.flat[0].x < right.flat[0].x ? [left, right] : [right, left];
  const size = (a.palm + b.palm) / 2;
  const [p, q] = [a.flat, b.flat];
  if (a.dist(p[4], q[4]) > size * 0.22 || a.dist(p[8], q[8]) > size * 0.22 ||
      q[0].x - p[0].x < size * 1.06) return false;
  const middle = (p[8].x + q[8].x) / 2;
  const gap = (p[4].y + q[4].y - p[8].y - q[8].y) / (2 * size);
  return gap > 0.44 && gap < 1.5 && Math.abs((p[4].x + q[4].x) / 2 - middle) < size * 0.35 &&
    p[6].x < middle - size * 0.20 && q[6].x > middle + size * 0.20 &&
    p[6].y < p[8].y + size * 0.10 && q[6].y < q[8].y + size * 0.10 &&
    [a, b].every(hand => {
      const f = hand.flat;
      const bend = hand.angle(f[5], f[6], f[8]);
      return bend > -0.94 && bend < 0.35;
    });
}

class ARGestureGate {
  constructor() { this.reset(); }

  reset() {
    this.candidate = null;
    this.last = null;
    this.latched = null;
    this.releaseAt = null;
    this.count = 0;
  }

  update(candidate, now) {
    if (candidate === this.latched && candidate) {
      this.releaseAt = null;
      return null;
    }
    if (this.latched) {
      this.releaseAt ??= now;
      if (now - this.releaseAt < 260) return null;
      this.latched = null;
      this.releaseAt = null;
    }
    if (candidate !== this.candidate || this.last === null || now - this.last > 360) {
      this.candidate = candidate;
      this.since = now;
      this.count = 0;
    }
    this.last = now;
    this.count++;
    const hold = candidate === 'HAND_WAVE' ? 180 : 230;
    if (!candidate || this.count < 3 || now - this.since < hold) return null;
    this.latched = candidate;
    return candidate;
  }
}
