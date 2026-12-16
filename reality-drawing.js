class RealityDrawing {
  constructor(ar, save) {
    this.ar = ar;
    this.save = save;
    this.captureId = 0;
    this.stage = ar.arStage;
    this.observation = new RealityObjectObservation(ar);
    this.button = document.getElementById('btn-reality-drawing');
    this.selection = document.getElementById('reality-selection');
    this.canvas = document.getElementById('reality-drawing');
    this.outline = document.getElementById('reality-selection-box');
    this.button.addEventListener('click', () => this.select(!this.selecting));
    this.selection.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
      this.start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      this.selection.setPointerCapture(event.pointerId);
    });
    this.selection.addEventListener('pointermove', event => {
      if (this.start?.id !== event.pointerId) return;
      this.positionOutline(this.area(event));
    });
    this.selection.addEventListener('pointerup', event => {
      if (this.start?.id !== event.pointerId) return;
      const box = this.area(event);
      const point = this.start;
      this.select(false);
      const items = this.ar.sceneObjects.filter(item => this.currentTrack(item));
      const hit = items.filter(item => sceneContains(item.box, point.x, point.y))
        .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
      if (box.w < 24 || box.h < 24) {
        this.extract(hit?.placement?.box || hit?.box || null, hit, point, false);
      } else {
        this.extract(box, null, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, true);
      }
    });
    this.selection.addEventListener('pointercancel', () => this.select(false));
    this.selection.addEventListener('lostpointercapture', () => {
      if (this.start) this.select(false);
    });
    this.selection.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.select(false);
    });
    document.getElementById('btn-reality-close').addEventListener('click', () => this.select(false));
  }

  rearReady() {
    const ar = this.ar;
    return ar.useCamera && ar.cameraReady && ar.currentFacing === 'environment' &&
      ar.cameraFeed.readyState >= 2 && ar.cameraFeed.videoWidth > 0;
  }

  refresh() {
    const ready = this.rearReady();
    this.button.hidden = !ready;
    this.button.disabled = !ready || !this.ar.peelCompleted || this.ar.isSpawning ||
      Boolean(this.request && !this.request.automatic);
  }

  select(value) {
    this.selecting = value && !this.button.disabled;
    this.button.setAttribute('aria-expanded', String(this.selecting));
    if (this.selecting) {
      if (this.request?.automatic) this.clearRequest();
      this.observation?.finish();
    }
    this.selection.hidden = !this.selecting;
    this.outline.hidden = true;
    this.start = null;
    if (this.selecting) document.getElementById('btn-reality-close').focus();
    else if (this.selection.contains(document.activeElement) && !this.button.hidden) this.button.focus();
  }

  getWorker() {
    return this.worker ??= new Worker(new URL('reality-worker.js', document.baseURI));
  }

  warm() {
    this.refresh();
    if (!this.rearReady() || this.worker) return;
    try { this.getWorker().postMessage({ warm: true }); } catch { /* The next capture can retry. */ }
  }

  prepareDuringPeel() {
    const request = this.request;
    if (!request?.processFrame || request.preparationFrame) return;
    request.preparationFrame = requestAnimationFrame(() => {
      request.preparationFrame = null;
      if (this.request !== request || !this.rearReady() || !request.processFrame) return;
      request.prepareEarly = true;
      request.processFrame();
    });
  }

  area(event) {
    return { x: Math.min(this.start.x, event.clientX), y: Math.min(this.start.y, event.clientY),
      w: Math.abs(event.clientX - this.start.x), h: Math.abs(event.clientY - this.start.y) };
  }

  positionOutline(box) {
    const rect = this.stage.getBoundingClientRect();
    this.outline.hidden = false;
    Object.assign(this.outline.style, {
      left: (box.x - rect.left) + 'px', top: (box.y - rect.top) + 'px',
      width: box.w + 'px', height: box.h + 'px'
    });
  }

  currentTrack(item) {
    return item && item.tracked !== false && item.label !== 'person' &&
      performance.now() - (item.placement?.measuredAt ?? item.seen ?? 0) < 650;
  }

  discover(surface, target) {
    if (!target || !this.rearReady()) return;
    const track = this.ar.sceneObjects.find(item => item.id === target.id);
    // The glitter anchor belongs to character discovery. Object extraction starts with the detector.
    this.extract(target.sizeLimit || target.box || surface, track, null, false, target.id, true);
  }

  extract(box, track, point, manualBox, id = track?.id, automatic = false) {
    if (!this.rearReady() || this.request) return;
    const video = this.ar.cameraFeed;
    const label = AR_EXPLORATION_LABELS[track?.label]?.[0] ||
      ({ 'teddy bear': '인형', lamp: '스탠드' })[track?.label] || '그림 사물';
    const request = { label, id, box, point, manualBox, automatic, attempt: 0,
      viewWidth: video.videoWidth, viewHeight: video.videoHeight };
    this.request = request;
    this.refresh();
    this.capture(request);
  }

  capture(request) {
    const video = this.ar.cameraFeed;
    if (this.request !== request) return;
    if (!this.rearReady() || video.videoWidth !== request.viewWidth || video.videoHeight !== request.viewHeight) {
      this.clearRequest();
      return;
    }
    const view = projectSceneRect(video, { x: 0, y: 0, w: 1, h: 1 }, false);
    const stage = this.stage.getBoundingClientRect();
    const toSensor = ({ x, y, w, h }) => ({ x: (x - view.x) / view.w, y: (y - view.y) / view.h,
      w: w / view.w, h: h / view.h });
    const target = this.ar.sceneObjects.find(item => item.id === request.id && this.currentTrack(item));
    const detections = this.ar.sceneObjects.filter(item => this.currentTrack(item) && item.raw &&
      !item.approximate && item.hits >= 3 && arExploreScore(item) >= .76);
    if (request.attempt && request.id != null && !target) {
      if (++request.attempt < 3) request.timer = setTimeout(() => this.capture(request), 240);
      else {
        request.worker = null;
        this.reveal();
      }
      return;
    }
    const screenBox = target?.placement?.box || target?.box || request.box;
    let raw = target?.raw || (screenBox && toSensor(screenBox));
    const full = target?.fullFrameBox;
    if (raw && full && target.cropped && performance.now() - full.seen < 620) {
      const overlap = sceneIntersect(raw, full.rect);
      if (overlap.w * overlap.h >= raw.w * raw.h * .72 &&
          full.rect.w * full.rect.h >= raw.w * raw.h * 1.12) raw = full.rect;
    }
    // Predict translation only. A clipped display rectangle must never shrink the detector bounds.
    const flow = target?.flowPlacement && target.flow?.rect;
    const object = raw && (flow ? { ...raw, x: flow.x + (flow.w - raw.w) / 2,
      y: flow.y + (flow.h - raw.h) / 2 } : raw);
    const visible = sceneIntersect(toSensor({ x: stage.left, y: stage.top, w: stage.width, h: stage.height }),
      { x: 0, y: 0, w: 1, h: 1 });
    const attempt = ++request.attempt;
    const captureId = ++this.captureId;
    const frame = document.createElement('canvas');
    const scale = Math.min(1, (attempt === 1 ? 640 : 768) / Math.max(video.videoWidth, video.videoHeight));
    frame.width = Math.round(video.videoWidth * scale);
    frame.height = Math.round(video.videoHeight * scale);
    const w = frame.width, h = frame.height;
    const toPixels = rect => ({ x: rect.x * w, y: rect.y * h, w: rect.w * w, h: rect.h * h });
    const region = object && toPixels(object);
    const touch = request.point && toSensor({ ...request.point, w: 0, h: 0 });
    const seed = touch ? toPixels(touch) : { x: region.x + region.w / 2, y: region.y + region.h / 2 };
    const foreground = target?.foreground;
    const prior = foreground && !flow && performance.now() - foreground.seen < 800 ?
      { ...toPixels(foreground.box), size: foreground.size, mask: foreground.mask } : null;
    request.anchor = object;
    try {
      const ctx = frame.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      let settled = false;
      const finish = ({ drawing, reason, interim }) => {
        if (this.request !== request || request.attempt !== attempt || !request.worker || settled) return;
        if (interim) { request.fallback = { drawing, reason }; return; }
        settled = true;
        clearTimeout(request.timer);
        request.reason = reason;
        if (!drawing && attempt < 3 && request.id != null) {
          request.timer = setTimeout(() => this.capture(request), 220);
          return;
        }
        request.worker = null;
        request.drawing = drawing;
        if (drawing) {
          request.rect = { x: drawing.x / w, y: drawing.y / h, w: drawing.width / w, h: drawing.height / h };
          const matching = detections.filter(item => sceneOverlap(item.raw, request.rect) >= .48);
          request.identity = matching.find(item => item.id === request.id) ||
            (request.id == null && matching.length === 1 ? matching[0] : null);
          if (document.documentElement.dataset.publicPreview !== 'true') request.analysis = startRealityVision(frame, drawing);
        }
        this.reveal();
      };
      const processFrame = () => {
        request.processFrame = null;
        try {
          const { data: pixels } = ctx.getImageData(0, 0, w, h);
          const worker = request.worker = this.getWorker();
          request.fallback = null;
          request.timer = setTimeout(() => finish(request.fallback || { reason: 'incomplete' }), attempt === 1 ? 4500 : 1500);
          worker.onmessage = event => { if (event.data.captureId === captureId) finish(event.data); };
          worker.onerror = worker.onmessageerror = () => {
            worker.terminate();
            if (this.worker === worker) this.worker = null;
            finish({ reason: 'incomplete' });
          };
          worker.postMessage({ pixels, w, h, region, seed, prior, visible: toPixels(visible), captureId,
            manualBox: request.manualBox, directTouch: Boolean(touch), pass: attempt }, [pixels.buffer]);
        } catch {
          this.clearRequest();
          showToast('카메라에서 사물을 읽지 못했어요. 사물 그림화 버튼으로 다시 시도해 주세요.');
        }
      };
      // Keep the discovery frame. Wait for the character's opening frames before reading its pixels.
      if (this.ar.peelCompleted || request.prepareEarly) processFrame();
      else request.processFrame = processFrame;
    } catch {
      this.clearRequest();
      showToast('카메라에서 사물을 읽지 못했어요. 사물 그림화 버튼으로 다시 시도해 주세요.');
    }
  }

  reveal() {
    const request = this.request;
    this.refresh();
    if (!request || request.worker || request.animation || !this.ar.peelCompleted || !this.rearReady()) return;
    if (request.processFrame) {
      this.prepareDuringPeel();
      return;
    }
    if (!request.drawing) {
      this.clearRequest();
      showToast(request.reason === 'clipped' ? '조금 뒤로 물러나 사물 전체가 화면 안에 들어오게 비춰 주세요.' :
        '사물 전체의 윤곽을 찾지 못했어요. 사물 전체를 비추거나 직접 영역을 선택해 주세요.');
      return;
    }
    const { drawing } = request;
    const fill = document.createElement('canvas');
    fill.width = drawing.width;
    fill.height = drawing.height;
    fill.getContext('2d').putImageData(new ImageData(drawing.fill, fill.width, fill.height), 0, 0);
    const sticker = document.createElement('canvas');
    sticker.width = fill.width;
    sticker.height = fill.height;
    const paint = sticker.getContext('2d');
    paint.drawImage(fill, 0, 0);
    const ink = this.drawingInk();
    this.trace(paint, drawing.contours, 1, 0, ink);
    const ctx = this.canvas.getContext('2d');
    const began = performance.now();
    const actorWidth = this.ar.navigationFootprint?.().w || 0;
    this.canvas.hidden = false;
    const render = now => {
      if (this.request !== request) return;
      if (!this.rearReady() || this.ar.cameraFeed.videoWidth !== request.viewWidth ||
          this.ar.cameraFeed.videoHeight !== request.viewHeight) { this.reset(); return; }
      const stage = this.stage.getBoundingClientRect();
      const density = Math.min(1.5, devicePixelRatio || 1);
      const w = Math.round(stage.width * density), h = Math.round(stage.height * density);
      if (w !== this.canvas.width || h !== this.canvas.height) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, stage.width, stage.height);
      const elapsed = (now - began) / 1000;
      const clip = n => Math.max(0, Math.min(1, n));
      const ease = n => { const t = clip(n); return t * t * (3 - 2 * t); };
      const tracked = this.ar.sceneObjects.find(item => item.id === request.id && this.currentTrack(item));
      const live = (tracked?.flowPlacement && tracked.flow?.rect) || tracked?.raw;
      const projected = projectSceneRect(this.ar.cameraFeed, request.rect, false);
      if (elapsed < 2.4) {
        const offset = live && request.anchor ? { x: live.x + live.w / 2 - request.anchor.x - request.anchor.w / 2,
          y: live.y + live.h / 2 - request.anchor.y - request.anchor.h / 2 } : request.offset;
        request.offset = offset;
        if (offset) {
          const sensor = projectSceneRect(this.ar.cameraFeed, { x: 0, y: 0, w: 1, h: 1 }, false);
          projected.x += offset.x * sensor.w;
          projected.y += offset.y * sensor.h;
        }
        request.source = projected;
      }
      const source = request.source || projected;
      const flight = ease((elapsed - 2.4) / .6);
      const peel = ease((elapsed - 1.6) / .8);
      const land = 1 - ease((elapsed - 3) / .5);
      const actorX = this.ar.charPos.x - stage.left;
      const actorY = this.ar.charPos.y - stage.top;
      const side = actorX < stage.width / 2 ? 1 : -1;
      const size = Math.min(stage.width * .31, stage.height * .33, Math.max(64, Math.max(source.w, source.h) * .67));
      const fit = size / Math.max(fill.width, fill.height);
      const tx = Math.max(size / 2 + 12, Math.min(stage.width - size / 2 - 12,
        actorX + side * Math.max(size * .8, 74, actorWidth / 2 + size / 2 + 48)));
      const ty = Math.max(size / 2 + 12, Math.min(stage.height - size / 2 - 110, actorY + 22));
      const cx = source.x - stage.left + source.w / 2;
      const cy = source.y - stage.top + source.h / 2;
      const x = cx + (tx - cx) * flight + 6 * peel * (1 - flight);
      const y = cy + (ty - cy) * flight - 17 * peel * (1 - flight) - 31 * Math.sin(flight * Math.PI) -
        (elapsed >= 3 ? 8 * Math.sin(land * Math.PI) : 0);
      const scale = 1 + .28 * Math.sin(flight * Math.PI);
      const dw = (source.w * (1 - flight) + fill.width * fit * flight) * scale;
      const dh = (source.h * (1 - flight) + fill.height * fit * flight) * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-.16 * peel * (1 - flight) + .12 * Math.sin(flight * Math.PI));
      ctx.scale(dw / fill.width, dh / fill.height);
      ctx.translate(-fill.width / 2, -fill.height / 2);
      if (elapsed < 1.6) {
        if (elapsed > .8) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, fill.width, fill.height * ease((elapsed - .8) / .8));
          ctx.clip();
          ctx.drawImage(fill, 0, 0);
          ctx.restore();
        }
        this.trace(ctx, drawing.contours, clip(elapsed / .8), Math.floor(elapsed * 9), ink);
      } else {
        ctx.shadowColor = 'rgba(56,37,45,.30)';
        ctx.shadowBlur = 6 * peel * density;
        ctx.shadowOffsetY = 5 * peel * density;
        if (elapsed < 2.4) this.curl(ctx, sticker, peel);
        else ctx.drawImage(sticker, 0, 0);
        ctx.shadowColor = 'transparent';
        if (elapsed >= 3) this.trace(ctx, drawing.contours, 1, Math.floor(elapsed * 9), ink);
      }
      ctx.restore();
      if (elapsed < 3.5) request.animation = requestAnimationFrame(render);
      else {
        const sprite = new Image();
        sprite.className = 'reality-sticker';
        sprite.alt = request.label;
        sprite.draggable = false;
        sprite.src = sticker.toDataURL('image/png');
        Object.assign(sprite.style, { left: x / stage.width * 100 + '%', top: y / stage.height * 100 + '%',
          width: dw / stage.width * 100 + '%', aspectRatio: fill.width + ' / ' + fill.height });
        this.sprite?.remove();
        this.sprite = sprite;
        this.stage.append(sprite);
        const analysis = request.analysis;
        request.analysis = null;
        this.clearRequest();
        this.observation?.land(sprite, request.identity, drawing, analysis);
        this.save(sprite.src, request.label).then(() => showToast('그림 사물을 앨범과 놀이방에 담았어요.'))
          .catch(() => showToast('그림 사물을 저장하지 못했어요. 저장 공간을 확인해 주세요.'));
      }
    };
    request.animation = requestAnimationFrame(render);
  }

  drawingInk() {
    const image = this.ar.characterImg;
    if (!image.complete || !image.naturalWidth) return '#543847';
    const sample = document.createElement('canvas');
    sample.width = sample.height = 28;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    let pixels;
    try {
      ctx.drawImage(image, 0, 0, 28, 28);
      pixels = ctx.getImageData(0, 0, 28, 28).data;
    } catch {
      return '#543847';
    }
    const tone = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 200 || (pixels[i] + pixels[i+1] + pixels[i+2]) / 3 > 158) continue;
      for (let c = 0; c < 3; c++) tone[c] += pixels[i+c];
      count++;
    }
    return count ? 'rgb(' + tone.map((value, c) => Math.round((value / count) * .38 + [84, 56, 71][c] * .62)).join(',') + ')' : '#543847';
  }

  trace(ctx, contours, progress, frame, ink) {
    if (!(progress > 0)) return;
    const total = contours.reduce((n, path) => n + path.length, 0);
    let remaining = Math.round(total * progress);
    ctx.beginPath();
    for (const path of contours) {
      if (remaining < 2) break;
      const count = Math.min(remaining, path.length);
      for (let i = 0; i < count; i++) {
        const [x, y] = path[i];
        const wobble = Math.sin(i * 1.85 + frame * .83) * .45;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x + wobble, y + wobble);
      }
      remaining -= count;
    }
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.lineWidth = .8;
    ctx.strokeStyle = '#835566a6';
    ctx.stroke();
  }

  curl(ctx, sticker, progress) {
    const start = Math.floor(sticker.width * (1 - progress));
    if (start > 0) ctx.drawImage(sticker, 0, 0, start, sticker.height, 0, 0, start, sticker.height);
    ctx.shadowColor = 'transparent';
    for (let x = start; x < sticker.width; x += 2) {
      const t = (x - start) / Math.max(1, sticker.width - start);
      const bend = Math.sin(t * Math.PI / 2) * Math.sin(progress * Math.PI);
      ctx.globalAlpha = .9;
      ctx.drawImage(sticker, x, 0, Math.min(2, sticker.width - x), sticker.height,
        x - bend * 7, -bend * 8, 2.2, sticker.height);
    }
    ctx.globalAlpha = 1;
  }

  clearRequest() {
    clearTimeout(this.request?.timer);
    this.request?.analysis?.cancel();
    if (this.request?.preparationFrame) cancelAnimationFrame(this.request.preparationFrame);
    if (this.request?.animation) cancelAnimationFrame(this.request.animation);
    this.request = null;
    this.canvas.hidden = true;
    this.refresh();
  }

  reset() {
    this.select(false);
    this.observation?.reset();
    this.clearRequest();
    this.worker?.terminate();
    this.worker = null;
    this.button.hidden = true;
    this.sprite?.remove();
    this.sprite = null;
  }
}

function startRealityVision(frame, drawing) {
  const controller = new AbortController();
  const state = { pending: true, text: '', cancel: () => controller.abort() };
  const timer = setTimeout(state.cancel, 106000);
  // The alpha channel isolates the subject. Keep the original camera colors and
  // use a solid surround so people or other objects behind it are excluded.
  async function analyze() {
    const shape = document.createElement('canvas');
    shape.width = drawing.width;
    shape.height = drawing.height;
    shape.getContext('2d').putImageData(new ImageData(drawing.fill, shape.width, shape.height), 0, 0);
    const photo = document.createElement('canvas');
    const scale = Math.min(1, 384 / Math.max(shape.width, shape.height));
    photo.width = Math.max(1, Math.round(shape.width * scale));
    photo.height = Math.max(1, Math.round(shape.height * scale));
    const ctx = photo.getContext('2d');
    const sx = photo.width / shape.width, sy = photo.height / shape.height;
    ctx.drawImage(frame, -drawing.x * sx, -drawing.y * sy, frame.width * sx, frame.height * sy);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(shape, 0, 0, photo.width, photo.height);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#efefed';
    ctx.fillRect(0, 0, photo.width, photo.height);
    const image = await new Promise(resolve => photo.toBlob(resolve, 'image/png'));
    if (!image || controller.signal.aborted) return;
    const response = await fetch('/api/reality/describe', { method: 'POST', body: image, signal: controller.signal });
    if (!response.ok) return;
    const result = await response.json();
    if (typeof result.text === 'string' && result.text.length <= 130) state.text = result.text;
  }
  Promise.resolve().then(analyze).catch(() => {}).finally(() => {
    clearTimeout(timer);
    state.pending = false;
  });
  return state;
}

function realityObjectDescription(identity, drawing) {
  const descriptions = {
    bottle: '병이네! 입구가 좁아서 안에 든 것을 조금씩 따르기 좋아.',
    chair: '의자야! 앉아서 잠깐 쉴 수 있게 해 줘.',
    'potted plant': '화분이야! 흙을 담아서 식물의 뿌리가 자랄 수 있게 해 줘.',
    book: '책이야! 한 장씩 넘기면 그림이나 이야기를 만날 수 있어.',
    lamp: '스탠드야! 불을 켜면 가까운 곳을 밝게 비춰 줘.',
    mirror: '거울이야! 빛을 반사해서 눈앞의 모습을 비춰 줘.',
    'toy car': '장난감 자동차야! 바퀴로 데굴데굴 움직일 수 있어.'
  };
  const known = descriptions[identity?.label] || AR_EXPLORATION_LABELS[identity?.label]?.[1] ||
    SCENE_ITEMS[identity?.label]?.[1];
  if (known) return known;
  const ratio = Math.max(1, drawing.width - 6) / Math.max(1, drawing.height - 6);
  if (ratio > 1.55) return '옆으로 넓은 모양이네! 어떤 물건인지 같이 살펴볼까?';
  if (ratio < .65) return '위아래로 길쭉한 모양이네! 어떤 물건인지 같이 살펴볼까?';
  return '내가 찾은 그림 사물이야! 어떤 모양인지 같이 살펴볼까?';
}

class RealityObjectObservation {
  constructor(ar) {
    this.ar = ar;
    this.bubble = document.createElement('button');
    this.bubble.type = 'button';
    this.bubble.className = 'character-speech reality-description';
    this.bubble.hidden = true;
    this.bubble.addEventListener('click', () => {
      if (this.phase !== 'describe') return;
      if (this.bubble.textContent !== this.text) this.showComplete(performance.now());
      else this.finish();
    });
    ar.arStage.append(this.bubble);
  }

  get busy() { return Boolean(this.phase); }

  land(sprite, identity, drawing, analysis = null) {
    this.finish();
    this.analysis?.cancel();
    this.analysis = analysis;
    this.deferred = false;
    this.sprite = sprite;
    this.identity = identity;
    this.fallbackText = realityObjectDescription(identity, drawing);
    this.phase = 'pending';
    sprite.tabIndex = 0;
    sprite.setAttribute('role', 'button');
    sprite.setAttribute('aria-label', sprite.alt + ' 설명 다시 보기');
    sprite.addEventListener('click', () => this.replay(sprite));
    sprite.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.replay(sprite);
    });
  }

  replay(sprite) {
    if (this.sprite !== sprite || this.ar.touchMove || this.ar.isDragging) return;
    if (this.phase === 'describe') this.showComplete(performance.now());
    else if (!this.phase) this.phase = 'pending';
  }

  update(now, elapsed) {
    const ar = this.ar;
    if (!this.phase) {
      if (!this.deferred || this.analysis?.pending || ar.activeGesture || ar.pinchStartDistance ||
          ar.realityDrawing?.selecting || ar.isDragging) return false;
      this.deferred = false;
      this.phase = 'pending';
    }
    if (!this.sprite?.isConnected || !ar.cameraReady || ar.currentFacing !== 'environment' ||
        !ar.peelCompleted || ar.isDragging) { this.finish(); return false; }
    if (ar.realityDrawing?.selecting || ar.activeGesture || ar.pinchStartDistance) {
      if (this.phase !== 'pending') this.finish();
      return false;
    }
    const stage = ar.arStage.getBoundingClientRect(), stamp = this.sprite.getBoundingClientRect();
    if (!(stage.width && stage.height && stamp.width && stamp.height)) return false;
    const view = { x: stage.left, y: stage.top, w: stage.width, h: stage.height };
    const box = { x: stamp.left, y: stamp.top, w: stamp.width, h: stamp.height };
    if (this.phase === 'pending') {
      this.phase = null;
      ar.interruptSceneVisit(true, true);
      clearTimeout(ar.motionTimeout);
      ar.stopMotion();
      ar.leaveGround();
      clearTimeout(ar.speechTimer);
      ar.speechEl.classList.remove('show');
      if (this.identity) {
        ar.describedObjects.add(this.identity.id);
        ar.visitedObjects.add(this.identity.id);
      }
      ar.charVel.x = ar.charVel.y = 0;
      this.parallax = { ...ar.deviceParallax };
      this.velocity = { x: 0, y: 0 };
      this.side = ar.charPos.x + this.parallax.x <= box.x + box.w / 2 ? -1 : 1;
      this.phase = 'turn';
      this.turnUntil = now + 200;
      this.walkUntil = now + 6000;
      ar.aimAtSceneObject({ box });
      ar.characterMesh?.play('observe');
      ar.bodyWrapper.classList.add('is-studying-sticker');
    }
    ar.charPos.x += this.parallax.x - ar.deviceParallax.x;
    ar.charPos.y += this.parallax.y - ar.deviceParallax.y;
    this.parallax = { ...ar.deviceParallax };
    const position = { x: ar.charPos.x + this.parallax.x, y: ar.charPos.y + this.parallax.y };
    if (this.phase === 'turn' && now >= this.turnUntil) {
      this.phase = 'walk';
      ar.bodyWrapper.classList.remove('is-studying-sticker');
    }
    if (this.phase === 'walk') {
      const footprint = ar.navigationFootprint();
      const halfW = Math.min(view.w * .35, Math.max(8, footprint.w / 2 || 8) + 13);
      const halfH = Math.min(view.h * .34, Math.max(8, footprint.h / 2 || 8) + 10);
      const route = arExploreRoute(position, box, view, { x: halfW, top: halfH, bottom: halfH }, this.side, box.y + box.h * .70);
      const next = route?.points[0];
      const distance = next ? Math.hypot(next.x - position.x, next.y - position.y) : 0;
      if (!next || now >= this.walkUntil || next === route.goal && distance < 3) {
        ar.stopMotion();
        ar.explorationWalking = false;
        ar.aimAtSceneObject({ box });
        ar.characterMesh?.play('reach');
        ar.bodyWrapper.classList.add('is-studying-sticker');
        this.phase = 'inspect';
        this.inspectUntil = now + 480;
        this.analysisUntil = now + 2200;
      } else if (elapsed > 0 && distance > 0) {
        const dx = next.x - position.x, dy = next.y - position.y;
        const steer = next === route.goal ? 1 : Math.max(1, 6 / distance);
        this.velocity = arFollowVelocity(this.velocity, dx * steer, dy * steer, 205, elapsed);
        const speed = Math.hypot(this.velocity.x, this.velocity.y);
        const step = Math.min(distance, speed * elapsed);
        // Advance along the collision-checked route even while easing around a corner.
        ar.charPos.x += dx / distance * step;
        ar.charPos.y += dy / distance * step;
        if (Math.abs(dx) > 5) ar.charFacing = Math.sign(dx);
        if (ar.characterMesh?.motion !== 'walk') ar.characterMesh?.play('walk');
        if (ar.characterMesh) ar.characterMesh.strideRate = arClamp(speed / 165, .58, 1.4);
        else ar.bodyWrapper.classList.add('is-walking');
        ar.explorationWalking = true;
      }
    }
    if (this.phase === 'inspect' && now >= this.inspectUntil) {
      if (!this.analysis?.pending) this.startDescription(now);
      else if (now >= this.analysisUntil) {
        this.deferred = true;
        this.finish();
        return false;
      }
    }
    if (this.phase === 'describe') {
      if (now >= this.dismissAt) { this.finish(); return true; }
      if (this.typedAt != null) {
        const count = Math.min(this.letters.length, 1 + Math.floor((now - this.typedAt) / 29));
        if (count !== this.typedCount) {
          this.typedCount = count;
          this.bubble.textContent = this.letters.slice(0, count).join('');
        }
        if (count >= this.letters.length) this.typedAt = null;
      }
      this.placeBubble(view, box, position);
    }
    return true;
  }

  startDescription(now) {
    this.deferred = false;
    this.text = this.analysis?.text || this.fallbackText;
    this.letters = Array.from(this.text);
    this.phase = 'describe';
    this.bubble.setAttribute('aria-label', this.text + ' 닫기');
    this.bubble.hidden = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.showComplete(now);
    else {
      this.typedAt = now;
      this.typedCount = 0;
      this.bubble.textContent = '';
      this.dismissAt = now + this.letters.length * 29 + 4900;
    }
  }

  showComplete(now) {
    this.typedAt = null;
    this.bubble.textContent = this.text;
    this.dismissAt = now + 4900;
  }

  placeBubble(view, object, position) {
    const actor = this.ar.characterScreenBounds();
    const { offsetWidth: width, offsetHeight: height } = this.bubble;
    const low = view.y + 62;
    const high = Math.max(low, view.y + view.h - height - 92);
    const left = view.x + 10;
    const right = Math.max(left, view.x + view.w - width - 10);
    const candidate = (x, y, below = false) => ({ x: arClamp(x, left, right), y: arClamp(y, low, high),
      w: width, h: height, below });
    const side = position.x <= object.x + object.w / 2 ? -1 : 1;
    const choices = [candidate(position.x - width / 2, actor.y - height - 11),
      candidate(position.x - width / 2 + side * (width * .42), actor.y - height - 11),
      candidate(position.x - width / 2, actor.y + actor.h + 10, true)];
    const area = rect => rect.w * rect.h;
    const overlap = rect => area(sceneIntersect(rect, object)) + area(sceneIntersect(rect, actor)) * 1.2;
    const best = choices.reduce((a, b) => overlap(b) < overlap(a) ? b : a);
    this.bubble.style.setProperty('--reality-tail', arClamp(position.x - best.x, 15, Math.max(15, width - 15)) + 'px');
    this.bubble.classList.toggle('tail-up', best.below);
    this.bubble.style.left = (best.x - view.x) + 'px';
    this.bubble.style.top = (best.y - view.y) + 'px';
  }

  finish() {
    if (!this.phase) return;
    const wasActive = this.phase !== 'pending';
    this.phase = null;
    this.bubble.hidden = true;
    if (!wasActive) return;
    const ar = this.ar;
    ar.bodyWrapper.classList.remove('is-studying-sticker');
    ar.stopMotion();
    if (ar.characterMesh) {
      ar.characterMesh.sceneAim = null;
      ar.characterMesh.strideRate = 1;
    }
    ar.explorationWalking = false;
    ar.nextSceneVisit = performance.now() + 500;
  }

  reset() {
    this.finish();
    this.analysis?.cancel();
    this.analysis = null;
    this.deferred = false;
    this.sprite = null;
  }
}
