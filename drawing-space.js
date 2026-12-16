class DrawingSpaceStore {
  open() {
    if (!this.database) {
      this.database = new Promise((resolve, reject) => {
        const request = indexedDB.open('drawn-world-collection', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('drawings', { keyPath: 'id' });
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); this.database = null; };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Drawing space database is busy'));
      }).catch(error => { this.database = null; throw error; });
    }
    return this.database;
  }

  async transaction(mode, action) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('drawings', mode);
      const request = action(transaction.objectStore('drawings'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  list() { return this.transaction('readonly', store => store.getAll()); }
  add(record) { return this.transaction('readwrite', store => store.add(record)); }
  delete(id) { return this.transaction('readwrite', store => store.delete(id)); }

  update(id, changes) {
    return this.transaction('readwrite', store => {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) store.put({ ...request.result, ...changes });
      };
      return request;
    });
  }
}

class DrawingSpace {
  constructor(showInAR) {
    this.store = new DrawingSpaceStore();
    this.background = document.getElementById('app-container');
    this.panel = document.getElementById('drawing-space');
    this.stage = document.getElementById('drawing-space-stage');
    this.status = document.getElementById('drawing-space-status');
    this.controls = document.getElementById('drawing-space-controls');
    this.actors = new Map();
    this.pendingPoses = new Set();
    this.frame = null;
    this.generation = 0;
    this.visible = false;
    this.selected = null;
    this.pointer = null;
    this.useHideout = new URLSearchParams(location.search).get('playroom') !== 'classic';
    if (this.useHideout) {
      this.stage.classList.add('drawing-space-hideout');
      this.backdrop = document.createElement('img');
      this.backdrop.className = 'drawing-space-backdrop';
      this.backdrop.alt = '';
      this.backdrop.draggable = false;
      this.backdrop.addEventListener('load', () => this.updateFloor());
      this.stage.prepend(this.backdrop);
      this.floorObserver = new ResizeObserver(() => this.updateFloor());
      this.floorObserver.observe(this.stage);
    }

    document.getElementById('btn-close-drawing-space').addEventListener('click', () => this.close());
    document.getElementById('btn-collection-ar').addEventListener('click', () => {
      if (!this.selected) return;
      const { record } = this.selected;
      this.close();
      showInAR(record);
    });
    document.getElementById('btn-collection-delete').addEventListener('click', async () => {
      const actor = this.selected;
      if (!actor || !confirm('이 그림을 공간에서 삭제할까요?')) return;
      try {
        await this.store.delete(actor.record.id);
        this.remove(actor);
        this.updateStatus();
      } catch {
        this.status.textContent = '그림을 삭제하지 못했어요.';
      }
    });

    this.stage.addEventListener('pointerdown', event => this.startPointer(event));
    this.stage.addEventListener('pointermove', event => this.movePointer(event));
    this.stage.addEventListener('pointerup', event => this.endPointer(event));
    this.stage.addEventListener('pointercancel', event => this.endPointer(event, true));
    this.stage.addEventListener('lostpointercapture', event => this.endPointer(event, true));
    this.panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.close();
    });
  }

  async discover(drawing, posePromise) {
    const record = { ...drawing, id: drawing.id || crypto.randomUUID?.() || String(Date.now()) + Math.random(),
      createdAt: Date.now(), pose: null, poseState: 'pending', spacePosition: this.randomPoint() };
    this.pendingPoses.add(record.id);
    try {
      await this.store.add(record);
      if (this.visible) this.addActor(record);
      await this.savePose(record.id, posePromise);
    } catch {
      showToast('그림을 이 브라우저에 저장하지 못했어요.');
    } finally {
      this.pendingPoses.delete(record.id);
    }
  }

  async discoverObject(dataUrl, label) {
    const record = { id: adventureId(), kind: 'reality-object', label, dataUrl,
      createdAt: Date.now(), spacePosition: this.randomPoint() };
    await this.store.add(record);
    if (this.visible) this.addActor(record);
    return record;
  }

  async savePose(id, posePromise) {
    const { pose, state } = await posePromise;
    await this.store.update(id, { pose, poseState: state });
    const actor = this.actors.get(id);
    if (actor) {
      actor.record = { ...actor.record, pose, poseState: state };
      this.installAppearance(actor);
    }
  }

  async resumePoses(records, generation) {
    for (const record of records) {
      if (generation !== this.generation) return;
      if (record.poseState !== 'pending' || this.pendingPoses.has(record.id)) continue;
      this.pendingPoses.add(record.id);
      try {
        await this.savePose(record.id, DrawingPose.forDrawing(record.dataUrl));
      } catch {
        this.status.textContent = '그림 친구의 관절을 저장하지 못했어요.';
      } finally {
        this.pendingPoses.delete(record.id);
      }
    }
  }

  async open() {
    if (this.visible) return;
    this.visible = true;
    this.returnFocus = document.getElementById(document.getElementById('ar-view').classList.contains('active')
      ? 'btn-ar-album' : 'btn-drawing-album');
    this.background.inert = true;
    this.panel.hidden = false;
    if (this.backdrop && !this.backdrop.hasAttribute('src')) {
      this.backdrop.src = 'playroom-hideout/under-stairs-v1.png';
    }
    this.updateFloor();
    document.getElementById('btn-close-drawing-space').focus();
    const generation = ++this.generation;
    this.status.textContent = '그림 친구를 불러오는 중이에요…';
    try {
      const records = await this.store.list();
      if (generation !== this.generation) return;
      records.sort((a, b) => a.createdAt - b.createdAt);
      for (const [index, record] of records.entries()) this.addActor(record, index);
      this.updateStatus();
      this.previousFrame = null;
      this.frame = requestAnimationFrame(time => this.tick(time));
      this.resumePoses(records, generation);
    } catch {
      if (generation === this.generation) this.status.textContent = '그림을 불러오지 못했어요.';
    }
  }

  close() {
    if (!this.visible) return;
    this.visible = false;
    this.generation++;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    const pointer = this.pointer;
    if (pointer?.dragging) this.persist(pointer.actor);
    this.pointer = null;
    for (const actor of this.actors.values()) this.remove(actor);
    this.panel.hidden = true;
    this.background.inert = false;
    this.returnFocus?.focus();
  }

  randomPoint() {
    return { x: 0.1 + Math.random() * 0.8, y: 0.18 + Math.random() * 0.68 };
  }

  addActor(record, index = 0) {
    if (this.actors.has(record.id)) return;
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'drawing-space-actor';
    node.hidden = true;
    const object = record.kind === 'reality-object';
    node.classList.toggle('drawing-space-object', object);
    node.setAttribute('aria-label', object ? record.label || '그림 사물' : '그림 친구 ' + (index + 1));
    node.setAttribute('aria-pressed', 'false');
    const art = document.createElement('span');
    art.className = 'drawing-space-art';
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.className = 'drawing-space-image';
    art.append(image);
    const limbs = document.createElement('span');
    limbs.className = 'drawing-space-limbs';
    limbs.setAttribute('aria-hidden', 'true');
    for (const name of ['arm-left', 'arm-right', 'leg-left', 'leg-right']) {
      const joint = document.createElement('span');
      joint.className = 'drawing-space-limb ' + name;
      joint.append(document.createElement('span'));
      limbs.append(joint);
    }
    if (!object) art.append(limbs);
    node.append(art);
    const position = this.constrain(record.spacePosition || this.randomPoint());
    const actor = { record, node, art, image, position,
      target: record.spaceTarget ? this.constrain(record.spaceTarget) : null,
      directed: !!record.spaceTarget, facing: record.spaceFacing || 1,
      motion: null, nextWalk: null, reactUntil: null, mesh: null };
    this.actors.set(record.id, actor);
    node.addEventListener('click', event => {
      if (event.detail === 0) { this.select(actor); this.react(actor); }
    });
    this.stage.append(node);
    this.place(actor);
    this.setMotion(actor, 'idle');
    image.src = record.dataUrl;
    image.decode().then(() => {
      if (this.actors.get(record.id) === actor) {
        this.installAppearance(actor);
        node.hidden = false;
      }
    }).catch(() => {
      if (this.actors.get(record.id) === actor) {
        this.remove(actor);
        this.updateStatus();
      }
    });
    this.updateStatus();
  }

  installAppearance(actor) {
    if (!actor.image.naturalWidth || actor.mesh) return;
    const size = Math.max(58, Math.min(110, this.stage.clientWidth * 0.18));
    const scale = size / Math.max(actor.image.naturalWidth, actor.image.naturalHeight);
    const width = Math.max(1, Math.round(actor.image.naturalWidth * scale));
    const height = Math.max(1, Math.round(actor.image.naturalHeight * scale));
    actor.art.style.width = width + 'px';
    actor.art.style.height = height + 'px';
    // Browsers limit simultaneous WebGL contexts. Additional friends use the articulated fallback.
    if (actor.record.kind !== 'reality-object' && [...this.actors.values()].filter(friend => friend.mesh).length < 6) {
      actor.mesh = AnimatedDrawingMesh.create(actor.image, actor.record.pose, width, height);
    }
    if (!actor.mesh) return;
    const mesh = actor.mesh;
    mesh.play(actor.motion);
    actor.art.append(mesh.canvas);
    actor.node.classList.add('has-mesh');
    mesh.canvas.addEventListener('webglcontextlost', () => {
      if (actor.mesh !== mesh) return;
      actor.mesh = null;
      mesh.dispose();
      actor.node.classList.remove('has-mesh');
    });
  }

  updateStatus() {
    this.status.textContent = this.actors.size ? '' : 'AR에서 반짝이는 곳을 찾아보세요. 발견한 그림 친구가 여기에 모여요.';
  }

  remove(actor) {
    if (this.selected === actor) this.select(null);
    this.actors.delete(actor.record.id);
    const mesh = actor.mesh;
    actor.mesh = null;
    mesh?.dispose();
    actor.node.remove();
  }

  select(actor) {
    this.selected?.node.setAttribute('aria-pressed', 'false');
    this.selected = actor;
    actor?.node.setAttribute('aria-pressed', 'true');
    for (const button of this.controls.querySelectorAll('button')) button.disabled = !actor ||
      (button.id === 'btn-collection-ar' && actor.record.kind === 'reality-object');
  }

  setMotion(actor, motion) {
    if (actor.motion === motion) return;
    actor.motion = motion;
    actor.node.dataset.motion = motion;
    actor.mesh?.play(motion === 'rest' ? 'idle' : motion);
  }

  updateFloor() {
    if (!this.backdrop || !this.visible) return;
    const height = this.stage.clientHeight;
    const width = this.stage.clientWidth;
    if (!height || !width) return;
    const imageRatio = this.backdrop.naturalWidth / this.backdrop.naturalHeight || 1.6;
    const paintedHeight = Math.max(height, width / imageRatio);
    // Same center/bottom crop as the backdrop. The back of the walkable floor is measured in image space.
    const back = Math.max(height * 0.24, height - paintedHeight * (1 - 0.62));
    const front = height - Math.max(14, height * 0.035);
    this.floor = { back, travel: Math.max(1, front - back) };
    for (const actor of this.actors.values()) this.place(actor);
  }

  place(actor) {
    const { x, y } = actor.position;
    actor.node.style.left = x * 100 + '%';
    if (this.floor) {
      actor.node.style.top = (this.floor.back + y * this.floor.travel) + 'px';
      actor.node.style.setProperty('--depth', 0.65 + y * 0.42);
      actor.node.style.setProperty('--floor-order', Math.round(y * 100));
    } else {
      actor.node.style.top = y * 100 + '%';
    }
    actor.art.style.setProperty('--facing', actor.record.kind === 'reality-object' ? 1 : actor.facing);
  }

  react(actor) {
    if (actor.record.kind === 'reality-object') {
      const friend = this.nearest(actor.position);
      if (!friend) return;
      const dx = (friend.position.x < actor.position.x ? -1 : 1) * 70 / this.stage.clientWidth;
      friend.target = this.constrain({ x: actor.position.x + dx, y: actor.position.y });
      friend.directed = true;
      friend.reactUntil = null;
      friend.restNear = actor.record.label === '의자';
      return;
    }
    actor.restNear = false;
    actor.target = null;
    actor.directed = false;
    actor.reactUntil = performance.now() + 1300;
    actor.nextWalk = actor.reactUntil + 1600;
    this.setMotion(actor, actor.record.pose && Math.random() < 0.45 ? 'nod' : 'wave');
    this.persist(actor);
  }

  point(event) {
    const rect = this.stage.getBoundingClientRect();
    const y = event.clientY - rect.top;
    return { x: (event.clientX - rect.left) / Math.max(1, rect.width),
      y: this.floor ? (y - this.floor.back) / this.floor.travel : y / Math.max(1, rect.height) };
  }

  constrain(point) {
    const marginX = Math.min(0.25, 55 / Math.max(1, this.stage.clientWidth));
    const marginY = this.floor ? 0 : Math.min(0.25, 62 / Math.max(1, this.stage.clientHeight));
    return { x: Math.max(marginX, Math.min(1 - marginX, point.x)),
      y: Math.max(marginY, Math.min(1 - marginY, point.y)) };
  }

  startPointer(event) {
    if (this.pointer || event.button !== 0) return;
    const node = event.target.closest('.drawing-space-actor');
    const actor = node && [...this.actors.values()].find(friend => friend.node === node);
    if (actor) this.select(actor);
    const point = this.point(event);
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, point, actor, dragging: false,
      offset: actor && { x: actor.position.x - point.x, y: actor.position.y - point.y } };
    this.stage.setPointerCapture(event.pointerId);
  }

  movePointer(event) {
    const pointer = this.pointer;
    if (!pointer?.actor || pointer.id !== event.pointerId) return;
    if (!pointer.dragging && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 6) return;
    const actor = pointer.actor;
    pointer.dragging = true;
    actor.target = null;
    actor.directed = false;
    actor.reactUntil = null;
    actor.restNear = false;
    this.setMotion(actor, 'idle');
    const point = this.point(event);
    actor.position = this.constrain({ x: point.x + pointer.offset.x, y: point.y + pointer.offset.y });
    this.place(actor);
  }

  endPointer(event, cancelled = false) {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.pointer = null;
    if (pointer.dragging) {
      pointer.actor.nextWalk = performance.now() + 5000;
      this.persist(pointer.actor);
    } else if (!cancelled && pointer.actor) {
      this.react(pointer.actor);
    } else if (!cancelled && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) {
      const point = this.constrain(this.point(event));
      const actor = this.selected || this.nearest(point);
      if (actor) {
        this.select(actor);
        actor.restNear = false;
        actor.target = point;
        actor.directed = true;
        actor.reactUntil = null;
        this.persist(actor);
      }
    }
  }

  nearest(point) {
    let nearest = null;
    let best = Infinity;
    const height = this.floor?.travel ?? this.stage.clientHeight;
    for (const actor of this.actors.values()) {
      if (actor.record.kind === 'reality-object') continue;
      const distance = Math.hypot((point.x - actor.position.x) * this.stage.clientWidth,
        (point.y - actor.position.y) * height);
      if (distance < best) { nearest = actor; best = distance; }
    }
    return nearest;
  }

  persist(actor) {
    this.store.update(actor.record.id, { spacePosition: actor.position,
      spaceTarget: actor.directed ? actor.target : null, spaceFacing: actor.facing })
      .catch(() => { this.status.textContent = '그림 친구의 위치를 저장하지 못했어요.'; });
  }

  tick(now) {
    if (!this.visible) return;
    const elapsed = this.previousFrame === null ? 0 : Math.max(0, Math.min(0.05, (now - this.previousFrame) / 1000));
    this.previousFrame = now;
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.floor?.travel ?? this.stage.clientHeight);
    for (const actor of this.actors.values()) {
      if (actor.nextWalk === null) actor.nextWalk = now + 1600 + Math.random() * 2700;
      if (this.pointer?.actor !== actor) {
        if (actor.reactUntil !== null && now >= actor.reactUntil) {
          actor.reactUntil = null;
          this.setMotion(actor, 'idle');
        }
        if (!actor.target && actor.reactUntil === null && now >= actor.nextWalk && actor.record.kind !== 'reality-object') {
          actor.restNear = false;
          actor.target = this.constrain(this.randomPoint());
        }
        if (actor.target) {
          const dx = actor.target.x - actor.position.x;
          const dy = actor.target.y - actor.position.y;
          const distance = Math.hypot(dx * width, dy * height);
          const step = (actor.directed ? 165 : 78) * elapsed;
          if (distance <= Math.max(1, step)) {
            actor.position = actor.target;
            actor.target = null;
            actor.nextWalk = now + (actor.directed ? 5500 : 1200 + Math.random() * 3600);
            if (actor.directed) {
              actor.directed = false;
              this.persist(actor);
            }
            this.setMotion(actor, actor.restNear ? 'rest' : 'idle');
          } else {
            if (Math.abs(dx * width) > 3) actor.facing = Math.sign(dx);
            actor.position = { x: actor.position.x + dx * step / distance,
              y: actor.position.y + dy * step / distance };
            this.setMotion(actor, actor.record.kind === 'reality-object' ? 'idle' : 'walk');
          }
          this.place(actor);
        }
      }
      actor.mesh?.render(now);
    }
    this.frame = requestAnimationFrame(time => this.tick(time));
  }
}
