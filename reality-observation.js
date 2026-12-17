function observedProduct(track, now) {
  return typeof dodiRegisteredIdentity === 'function' && dodiRegisteredIdentity(track, now)
    ? DODI_REGISTERED_OBJECTS[track.registered.id]
    : null;
}

async function describeCameraObject(video, rect, signal) {
  const region = sceneIntersect(rect, { x: 0, y: 0, w: 1, h: 1 });
  const w = region.w * video.videoWidth;
  const h = region.h * video.videoHeight;
  if (w < 12 || h < 12 || signal.aborted) return null;
  const ratio = Math.min(1, 384 / Math.max(w, h));
  const photo = document.createElement('canvas');
  photo.width = Math.max(1, Math.round(w * ratio));
  photo.height = Math.max(1, Math.round(h * ratio));
  // Only a temporary detector crop is sent to the local Vision service.
  photo.getContext('2d').drawImage(video, region.x * video.videoWidth, region.y * video.videoHeight,
    w, h, 0, 0, photo.width, photo.height);
  const body = await new Promise(resolve => photo.toBlob(resolve, 'image/png'));
  if (!body || signal.aborted) return null;
  const response = await fetch('/api/reality/describe', { method: 'POST', body, signal });
  if (response.status === 422) return null;
  if (!response.ok) throw new Error('Vision service unavailable');
  return response.json();
}

class RealityObservation {
  constructor(ar) {
    this.ar = ar;
    this.resetSession();
    this.bubble = document.createElement('button');
    this.bubble.type = 'button';
    this.bubble.className = 'character-speech reality-description';
    this.bubble.hidden = true;
    this.bubble.addEventListener('click', () => {
      if (this.bubble.textContent !== this.text) {
        this.typedAt = null;
        this.bubble.textContent = this.text;
      } else {
        this.hideBubble();
      }
    });
    ar.arStage.append(this.bubble);
  }

  get busy() { return Boolean(this.target); }

  resetSession() {
    this.samples = new Map();
    this.spoken = new Map();
    this.nextScan = this.nextVision = this.resumeAt = 0;
    this.visionNotice = false;
  }

  notice(message) {
    if (this.visionNotice) return;
    this.visionNotice = true;
    showToast(message);
  }

  discover(hint) {
    const ar = this.ar;
    if (hint?.id == null || !ar.cameraReady) return;
    this.finish();
    const now = performance.now();
    const track = ar.sceneObjects.find(item => item.id === hint.id) || hint;
    this.target = {
      id: hint.id, lastSeen: now, label: track.label, camera: ar.currentFacing,
      generation: ar.cameraGeneration, product: observedProduct(track, now),
      velocity: { x: 0, y: 0 }, started: now
    };
    this.nextScan = 0;
  }

  // Count independent camera measurements, not animation frames or predicted motion.
  scan(now, view) {
    const ar = this.ar;
    if (now < this.nextScan) return;
    this.nextScan = now + 95;
    const choices = [];
    for (const item of ar.sceneObjects) {
      if (!item.raw || item.approximate || item.label === 'person') continue;
      const box = ar.touchObjectBox(item, view, now, ar.currentFacing === 'user');
      const seen = item.seen ?? item.placement?.measuredAt;
      const score = item.score ?? item.placement?.score;
      const product = observedProduct(item, now);
      const generic = item.label === SCENE_GENERIC_OBJECT;
      if (!box || !Number.isFinite(seen) || now - seen > 700 || (item.misses || 0) > 0 ||
          !(score >= (product ? .43 : generic ? .72 : .60)) || Math.min(box.w, box.h) < 16) continue;
      const kind = product ? item.registered.id : item.label;
      let sample = this.samples.get(item.id);
      if (!sample || sample.kind !== kind || seen - sample.seen > 850) {
        sample = { kind, first: seen, seen, count: 1 };
        this.samples.set(item.id, sample);
      } else if (seen > sample.seen) {
        sample.count++;
        sample.seen = seen;
      }
      const distance = Math.hypot((box.x + box.w / 2 - view.x) / view.w - .5,
        (box.y + box.h / 2 - view.y) / view.h - .5);
      const rank = score * .62 + (.71 - distance) * .53 + (product ? .20 :
        DODI_DEVICE_INFO[kind] ? .10 : generic ? -.18 : 0);
      const ready = sample.count >= 2 && seen - sample.first >= (generic ? 700 : 420);
      choices.push({ item, box, kind, product, rank, ready });
    }
    for (const [id, sample] of this.samples) if (now - sample.seen > 1800) this.samples.delete(id);
    for (const [key, time] of this.spoken) if (now - time > 15000) this.spoken.delete(key);
    choices.sort((a, b) => b.rank - a.rank);
    const current = this.target;
    const match = current && choices.find(c => c.item.id === current.id);
    if (match?.ready && (match.product && current.product !== match.product || current.label !== match.item.label)) {
      this.discover(match.item);
      return;
    }
    if (current && !match && now - current.lastSeen < 540) return;
    if (current && match && (!current.done || !this.bubble.hidden || now < current.restUntil)) return;
    const best = choices.find(c => c.ready && c.item.id !== current?.id &&
      !ar.describedObjects.has(c.item.id) && !this.spoken.has(c.kind) &&
      !choices.some(other => other !== c && sceneOverlap(other.box, c.box) > .68 &&
        (other === match || other.product && !c.product || c.kind === SCENE_GENERIC_OBJECT && other.kind !== c.kind)));
    if (best) {
      this.discover(best.item);
      this.ar.aimAtSceneObject({ box: best.box });
    } else if (!current && choices[0]) {
      ar.aimAtSceneObject({ box: choices[0].box });
    }
  }

  analyze(target, track, now) {
    const ar = this.ar;
    if (target.product || target.analysis || target.done || !track?.raw || track.approximate ||
        ar.cameraFeed.readyState < 2 || now < this.nextVision) return;
    if (document.documentElement.dataset.publicPreview === 'true') {
      target.offline = true;
      this.notice('공개판에서는 기기에서 사물을 찾아요. 추가 설명은 발표 PC의 AI 연결용 링크에서 들을 수 있어요.');
      return;
    }
    const controller = target.analysis = new AbortController();
    target.pending = true;
    this.nextVision = now + 1500;
    const timer = setTimeout(() => controller.abort(new DOMException('Vision timeout', 'TimeoutError')), 106000);
    const video = ar.cameraFeed;
    const source = video.videoWidth + 'x' + video.videoHeight;
    const visual = track.visual && now - track.visual.seen < 300 ? track.visual.rect : null;
    const rect = (track.flowPlacement && track.flow?.rect) || visual || track.raw;
    describeCameraObject(video, rect, controller.signal).then(result => {
      const at = performance.now();
      const live = ar.sceneObjects.find(item => item.id === target.id);
      if (this.target !== target || controller.signal.aborted || !result || !ar.cameraReady ||
          ar.cameraGeneration !== target.generation || ar.currentFacing !== target.camera ||
          source !== video.videoWidth + 'x' + video.videoHeight || !live || live.label !== target.label ||
          observedProduct(live, at) || !ar.touchObjectBox(live, ar.cameraViewport, at, target.camera === 'user') ||
          at - (live.seen ?? live.placement.measuredAt) > 700) return;
      if ((target.label === 'bottle' || target.label === SCENE_GENERIC_OBJECT) &&
          Object.hasOwn(DODI_REGISTERED_OBJECTS, result.registeredId)) {
        target.product = DODI_REGISTERED_OBJECTS[result.registeredId];
      }
      if (typeof result.text === 'string' && result.text.length <= 130 &&
          (target.label !== 'bottle' || /^(병|물병|음료병|보리차병|음료수병)$/.test(result.name?.replace(/\s/g, '') || ''))) {
        target.text = result.text;
      }
    }).catch(() => {
      if (this.target === target && !target.product && (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError')) {
        target.offline = true;
        this.nextVision = performance.now() + 6000;
        this.notice('AI 서버에 연결하지 못했어요. 기기에서 확인한 사물만 설명할게요.');
      }
    }).finally(() => {
      clearTimeout(timer);
      target.pending = false;
    });
  }

  update(now, elapsed) {
    const ar = this.ar;
    const view = ar.cameraViewport;
    if (!ar.useCamera || !ar.cameraReady) {
      if (this.target) this.finish();
      return false;
    }
    if (!ar.peelCompleted || !view?.w || !view.h || ar.activeGesture || ar.pinchStartDistance ||
        ar.touchMove || now < this.resumeAt) return true;
    if (this.target && (ar.currentFacing !== this.target.camera || ar.cameraGeneration !== this.target.generation)) this.finish();
    this.scan(now, view);
    const target = this.target;
    if (!target) {
      if (now >= (this.lookAt || 0) && !ar.sceneObjects.length) {
        this.lookAt = now + 1900;
        this.lookRight = !this.lookRight;
        ar.aimAtSceneObject({ box: { x: view.x + view.w * (this.lookRight ? .82 : .18), y: view.y + view.h * .45, w: 1, h: 1 } });
      }
      return true;
    }
    const mirrored = target.camera === 'user';
    const track = ar.sceneObjects.find(item => item.id === target.id);
    const live = ar.touchObjectBox(track, view, now, mirrored);
    const carried = ar.carriedObject.target;
    const estimate = !live && ar.spatialView && carried?.sourceId === target.id &&
      now - carried.handAt <= AR_CARRIED_HAND_AGE && now - carried.measuredAt <= AR_CARRIED_OBJECT_AGE
      ? sceneIntersect(sceneProjectToView(ar.spatialView, carried.raw, mirrored), view) : null;
    const box = live || (estimate?.w >= 8 && estimate?.h >= 8 ? estimate : null);
    if (!box) {
      this.stopWalking();
      if (now - target.lastSeen > 720) this.finish();
      return true;
    }
    if (live) target.lastSeen = now;
    const sample = this.samples.get(target.id);
    const confirmed = sample && sample.count >= 2 && sample.seen - sample.first >= 360;
    if (!target.product && live) {
      target.product = observedProduct(track, now) || DODI_DEVICE_INFO[target.label];
      if (target.product && target.pending) target.analysis.abort();
    }
    if (!confirmed && !target.initialized) {
      ar.aimAtSceneObject({ box });
      if (now - target.started > 2100) this.finish();
      return true;
    }
    if (live && confirmed && track.label === target.label) this.analyze(target, track, now);
    if (!target.initialized) {
      target.initialized = true;
      target.parallax = { ...ar.deviceParallax };
      ar.leaveGround();
      clearTimeout(ar.motionTimeout);
      ar.stopMotion();
      ar.charVel.x = ar.charVel.y = 0;
    }

    ar.charPos.x += target.parallax.x - ar.deviceParallax.x;
    ar.charPos.y += target.parallax.y - ar.deviceParallax.y;
    Object.assign(target.parallax, ar.deviceParallax);
    const position = this.screenPosition();
    const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const objectSpeed = target.center && elapsed > 0
      ? Math.hypot(center.x - target.center.x, center.y - target.center.y) / elapsed : 0;
    target.center = center;
    target.side ??= position.x <= center.x ? -1 : 1;
    const { w, h } = ar.navigationFootprint();
    const halfW = Math.min(view.w * .35, Math.max(8, w / 2 || 8) + 13);
    const halfH = Math.min(view.h * .34, Math.max(8, h / 2 || 8) + 10);
    const route = arExploreRoute(position, box, view, { x: halfW, top: halfH, bottom: halfH },
      target.side, box.y + box.h * .70);
    const next = route?.points[0];
    const distance = next ? Math.hypot(next.x - position.x, next.y - position.y) : 0;
    const arrived = next === route?.goal && distance < (target.walking ? 3 : 8) && Boolean(next);
    if (!next) {
      this.stopWalking();
      ar.aimAtSceneObject({ box });
    } else if (arrived) {
      this.stopWalking();
      ar.aimAtSceneObject({ box });
    } else if (elapsed > 0 && distance > 0) {
      const dx = next.x - position.x, dy = next.y - position.y;
      const cap = Math.min(415, 210 + objectSpeed * .6);
      const steer = next === route.goal ? 1 : Math.max(1, 7 / distance);
      target.velocity = arFollowVelocity(target.velocity, dx * steer, dy * steer, cap, elapsed);
      const speed = Math.hypot(target.velocity.x, target.velocity.y);
      const step = Math.min(distance, speed * elapsed);
      ar.charPos.x += dx / distance * step;
      ar.charPos.y += dy / distance * step;
      if (Math.abs(dx) > 5) ar.charFacing = Math.sign(dx);
      if (ar.characterMesh?.motion !== 'walk') ar.characterMesh?.play('walk');
      if (ar.characterMesh) ar.characterMesh.strideRate = arClamp(speed / 165, .56, 1.7);
      else ar.bodyWrapper.classList.add('is-walking');
      target.walking = ar.explorationWalking = true;
    }
    if (live && confirmed && track.label === target.label && (arrived || !next)) this.present(now, target, arrived);
    this.updateBubble(now, view, box, position);
    return true;
  }

  screenPosition() {
    const { charPos, deviceParallax } = this.ar;
    return { x: charPos.x + deviceParallax.x, y: charPos.y + deviceParallax.y };
  }

  present(now, target, besideObject) {
    const { ar } = this;
    const known = (AR_EXPLORATION_LABELS[target.label] || SCENE_ITEMS[target.label])?.[1];
    const text = target.product?.speech || target.text || known;
    if (target.done) return;
    target.arrival ??= now;
    if (!text && !target.analysis && !target.offline) return;
    if (target.pending && now - target.arrival < (known ? 1900 : 12000)) return;
    const kind = this.samples.get(target.id)?.kind || target.label;
    const duplicate = this.spoken.has(kind) || (ar.describedObjects.has(target.id) && !target.product);
    target.done = true;
    target.restUntil = now + 900;
    ar.describedObjects.add(target.id);
    ar.visitedObjects.add(target.id);
    this.spoken.set(kind, now);
    if (duplicate) return;
    this.speak(now, text || (target.offline ? 'AI 연결이 없어 이 물건은 아직 잘 모르겠어.' :
      '어떤 물건인지 확실하지 않아. 같이 살펴볼까?'), besideObject, Boolean(text));
  }

  stopWalking() {
    const { ar, target } = this;
    if (!target?.walking) return;
    target.walking = ar.explorationWalking = false;
    target.velocity = { x: 0, y: 0 };
    ar.stopMotion();
    if (ar.characterMesh) ar.characterMesh.strideRate = 1;
  }

  speak(now, text, gesture = false, audio = true) {
    const ar = this.ar;
    this.text = text;
    clearTimeout(ar.speechTimer);
    ar.speechEl.classList.remove('show');
    if (gesture) ar.characterMesh?.play('reach');
    this.letters = Array.from(this.text);
    this.typedAt = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : now;
    this.bubble.textContent = this.typedAt === null ? this.text : this.letters[0];
    this.dismissAt = now + this.letters.length * 29 + 4900;
    this.bubble.setAttribute('aria-label', this.text + ' 닫기');
    this.bubble.hidden = false;
    ar.cancelObjectSpeech();
    if (audio) this.utterance = ar.speakObjectText(this.text);
  }

  updateBubble(now, view, box, position) {
    if (this.bubble.hidden) return;
    const reading = this.utterance && this.ar.objectUtterance === this.utterance;
    if (now >= this.dismissAt && !reading) {
      this.hideBubble();
      return;
    }
    if (this.typedAt != null) {
      const count = Math.min(this.letters.length, 1 + Math.floor((now - this.typedAt) / 29));
      const text = this.letters.slice(0, count).join('');
      if (this.bubble.textContent !== text) this.bubble.textContent = text;
      if (count >= this.letters.length) this.typedAt = null;
    }
    const actor = this.ar.characterScreenBounds();
    const { offsetWidth: w, offsetHeight: h } = this.bubble;
    const x = arClamp(position.x - w / 2, view.x + 10, Math.max(view.x + 10, view.x + view.w - w - 10));
    const top = view.y + 62;
    const bottom = Math.max(top, view.y + view.h - h - 92);
    const upper = arClamp(actor.y - h - 11, top, bottom);
    const lower = arClamp(actor.y + actor.h + 10, top, bottom);
    const overlap = y => [box, actor].reduce((sum, other) => {
      const hit = sceneIntersect({ x, y, w, h }, other);
      return sum + hit.w * hit.h;
    }, 0);
    const below = overlap(lower) < overlap(upper);
    this.bubble.style.setProperty('--reality-tail', arClamp(position.x - x, 15, Math.max(15, w - 15)) + 'px');
    this.bubble.classList.toggle('tail-up', below);
    this.bubble.style.left = (x - view.x) + 'px';
    this.bubble.style.top = ((below ? lower : upper) - view.y) + 'px';
  }

  hideBubble() {
    this.bubble.hidden = true;
    if (this.utterance && this.ar.objectUtterance === this.utterance) this.ar.cancelObjectSpeech();
    this.utterance = null;
  }

  finish() {
    this.target?.analysis?.abort();
    this.samples.clear();
    this.stopWalking();
    this.hideBubble();
    if (this.target?.initialized && this.ar.characterMesh) this.ar.characterMesh.sceneAim = null;
    this.target = null;
  }
}
