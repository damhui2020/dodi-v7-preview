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
  return response.ok ? response.json() : null;
}

class RealityObservation {
  constructor(ar) {
    this.ar = ar;
    this.bubble = document.createElement('button');
    this.bubble.type = 'button';
    this.bubble.className = 'character-speech reality-description';
    this.bubble.hidden = true;
    this.bubble.addEventListener('click', () => {
      if (this.bubble.textContent !== this.text) {
        this.typedAt = null;
        this.bubble.textContent = this.text;
      } else {
        if (this.target) this.target.provisional = false;
        this.hideBubble();
      }
    });
    ar.arStage.append(this.bubble);
  }

  get busy() { return Boolean(this.target); }

  discover(hint) {
    const ar = this.ar;
    if (hint?.id == null || !ar.cameraReady) return;
    this.finish();
    const now = performance.now();
    const track = ar.sceneObjects.find(item => item.id === hint.id);
    this.target = {
      id: hint.id, lastSeen: now, label: track?.label || hint.label, camera: ar.currentFacing,
      product: observedProduct(track, now), velocity: { x: 0, y: 0 }
    };
    this.analyze(this.target, track);
  }

  analyze(target, track) {
    const ar = this.ar;
    if (target.product || target.analysis || ar.describedObjects.has(target.id) ||
        !track?.raw || track.approximate || ar.cameraFeed.readyState < 2 ||
        /^(mouse|laptop|airpods case)$/.test(target.label) ||
        document.documentElement.dataset.publicPreview === 'true') return;
    const controller = target.analysis = new AbortController();
    // Capture before the character moves, and let local inference run during the peel and walk.
    target.pending = true;
    const timer = setTimeout(() => controller.abort(), 106000);
    const now = performance.now();
    const visual = track.visual && now - track.visual.seen < 300 ? track.visual.rect : null;
    const rect = (track.flowPlacement && track.flow?.rect) || visual || track.raw;
    describeCameraObject(ar.cameraFeed, rect, controller.signal).then(result => {
      if (this.target !== target || !result) return;
      // A read label can confirm a bottle, but cannot replace a different tracked object.
      if ((target.label === 'bottle' || target.label === SCENE_GENERIC_OBJECT) &&
          Object.hasOwn(DODI_REGISTERED_OBJECTS, result.registeredId) &&
          DODI_REGISTERED_OBJECTS[result.registeredId].label === 'bottle') {
        target.product ??= DODI_REGISTERED_OBJECTS[result.registeredId];
      }
      if (typeof result.text === 'string' && result.text.length <= 130 &&
          (target.label !== 'bottle' || /^(병|물병|음료병|보리차병|음료수병)$/.test(result.name?.replace(/\s/g, '') || ''))) {
        target.text = result.text;
      }
    }).catch(() => {}).finally(() => {
      clearTimeout(timer);
      target.pending = false;
    });
  }

  update(now, elapsed) {
    const { ar, target } = this;
    if (!target) return false;
    if (!ar.cameraReady || ar.currentFacing !== target.camera) {
      this.finish();
      return false;
    }
    const view = ar.cameraViewport;
    if (!ar.peelCompleted || !view?.w || !view.h || ar.activeGesture || ar.pinchStartDistance) return false;
    target.approachUntil ??= now + 1400;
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
      const actor = this.screenPosition();
      this.present(now, target, false);
      this.updateBubble(now, view, { x: actor.x, y: actor.y, w: 0, h: 0 }, actor);
      if (now - target.lastSeen > 1200 && this.bubble.hidden && ar.describedObjects.has(target.id)) {
        this.finish();
        return false;
      }
      return true;
    }
    if (live) target.lastSeen = now;
    if (!target.product) {
      target.product = observedProduct(track, now);
      if (target.product && target.pending) target.analysis.abort();
    }
    target.label = track?.label || target.label;
    if (!target.initialized) {
      target.initialized = true;
      target.parallax = { ...ar.deviceParallax };
      ar.leaveGround();
      clearTimeout(ar.motionTimeout);
      ar.stopMotion();
      ar.charVel.x = ar.charVel.y = 0;
    }
    this.analyze(target, track);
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
    this.present(now, target, Boolean(live && (arrived || !next)));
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
    if (ar.describedObjects.has(target.id)) {
      if (target.provisional && !this.bubble.hidden && (target.product || target.text) && this.text !== text) {
        target.provisional = false;
        this.speak(now, text);
      }
      return;
    }
    if (!besideObject && now < target.approachUntil) return;
    if (!text && target.pending && now < target.approachUntil + 850) return;
    ar.describedObjects.add(target.id);
    ar.visitedObjects.add(target.id);
    target.provisional = Boolean(!text && target.pending);
    this.speak(now, text || '어떤 물건인지 확실하지 않아. 같이 살펴볼까?', besideObject, !target.provisional);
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
    if (now >= this.dismissAt) {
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
    this.stopWalking();
    this.hideBubble();
    if (this.target?.initialized && this.ar.characterMesh) this.ar.characterMesh.sceneAim = null;
    this.target = null;
  }
}
