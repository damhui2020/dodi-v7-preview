/* Selection and navigation share the viewport-pixel projection used by AR scene tracks. */
const AR_EXPLORATION_MIN_SCORE = 0.62;
const AR_POINT_HOLD_MS = 500;
const AR_CAMERA_HOLD_MS = 950;
const AR_EXPLORATION_LABELS = {
  'potted plant': ['화분', '이건 화분이야! 식물이 뿌리를 내리고 자랄 수 있는 집이야.'],
  book: ['책', '이건 책이야! 책 속에는 재미있는 이야기와 새로운 지식이 들어 있어.'],
  chair: ['의자', '이건 의자야! 우리가 앉아서 쉴 수 있게 도와줘.'],
  cup: ['컵', '이건 컵이야! 물이나 음료를 담을 수 있어.']
};

const AR_CARRIED_HAND_AGE = 275;
const AR_CARRIED_OBJECT_AGE = 460;
const AR_CARRIED_VISUAL_AGE = 700;
const AR_CARRIED_LABELS = {
  'cell phone': '우와! 휴대폰이다!',
  bottle: '이건 물병이야! 목마를 때 마실 수 있어.',
  'airpods': '이건 이어폰이야! 음악을 들을 수 있어.',
  'airpods case': '이건 이어폰 케이스야!'
};

function arPalmGeometry(points) {
  const joints = [0, 5, 9, 13, 17].map(index => points?.[index]);
  if (joints.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  const [wrist, index, middle, ring, little] = joints;
  const knuckles = { x: (index.x + middle.x + ring.x + little.x) / 4, y: (index.y + middle.y + ring.y + little.y) / 4 };
  const length = Math.hypot(knuckles.x - wrist.x, knuckles.y - wrist.y);
  const width = Math.hypot(index.x - little.x, index.y - little.y);
  const size = Math.max(length, width);
  if (size < .023) return null;
  const center = { x: wrist.x * .38 + knuckles.x * .62, y: wrist.y * .38 + knuckles.y * .62 };
  const xs = joints.map(point => point.x), ys = joints.map(point => point.y);
  const bounds = { x: Math.min(...xs) - size * .13, y: Math.min(...ys) - size * .13,
    w: Math.max(...xs) - Math.min(...xs) + size * .26, h: Math.max(...ys) - Math.min(...ys) + size * .26 };
  return { points, wrist, center, knuckles, bounds, size };
}

function arCarriedCenter(box) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

function arFollowVelocity(velocity, dx, dy, topSpeed, elapsed) {
  const distance = Math.hypot(dx, dy);
  // The remaining distance limits braking speed even when the object was moving quickly.
  const desired = Math.min(topSpeed, Math.sqrt(2 * 1050 * Math.max(0, distance - 2)), distance * 10);
  const amount = desired / Math.max(1e-5, distance);
  const targetX = dx * amount, targetY = dy * amount;
  const forward = velocity.x * targetX + velocity.y * targetY >= 0;
  const accelerating = desired > Math.hypot(velocity.x, velocity.y);
  const blend = 1 - Math.exp(-elapsed * (forward && accelerating ? 26 : 16));
  const changeX = (targetX - velocity.x) * blend, changeY = (targetY - velocity.y) * blend;
  const limit = Math.min(1, 1750 * elapsed / Math.max(1e-5, Math.hypot(changeX, changeY)));
  return { x: velocity.x + changeX * limit, y: velocity.y + changeY * limit };
}

function arPalmContact(track, palm) {
  const box = track.raw;
  if (!box || !palm || track.approximate || ['person', 'chair', 'dining table'].includes(track.label) ||
      box.w * box.h > .32 || box.w <= 0 || box.h <= 0) return null;
  const { center, bounds, knuckles, wrist, size } = palm;
  const object = arCarriedCenter(box);
  const distance = point => Math.hypot(Math.max(box.x - point.x, point.x - box.x - box.w, 0),
    Math.max(box.y - point.y, point.y - box.y - box.h, 0));
  // An open palm can support an object across the knuckles or directly next to its visible edge.
  const overlap = sceneIntersect(box, bounds);
  const grip = handContactsObject(track, [palm.points]);
  const coversHand = sceneContains(box, wrist.x, wrist.y) &&
    box.w * box.h < bounds.w * bounds.h * 1.45 && [4, 8, 12, 16, 20].filter(index =>
      palm.points[index] && sceneContains(box, palm.points[index].x, palm.points[index].y)).length >= 3;
  if (coversHand) return null;
  const edge = Math.min(distance(center), distance(knuckles));
  const adjacent = edge <= Math.min(.033, size * .38) &&
    Math.hypot(object.x - center.x, object.y - center.y) <= size * 1.35 + Math.min(.13, Math.max(box.w, box.h) * .5);
  if (!grip && !(overlap.w > 0 && overlap.h > 0) && !adjacent) return null;
  if (!grip && sceneContains(box, wrist.x, wrist.y) && object.y > center.y + size * .33) return null;
  return edge / size + Math.hypot(object.x - center.x, object.y - center.y) / size * .18;
}

function arCarriedMotionAgrees(previousBox, box, previousPalm, palm) {
  const previous = arCarriedCenter(previousBox), next = arCarriedCenter(box);
  const handX = palm.center.x - previousPalm.center.x, handY = palm.center.y - previousPalm.center.y;
  const dx = next.x - previous.x, dy = next.y - previous.y;
  const handDistance = Math.hypot(handX, handY);
  return handDistance <= Math.max(.023, palm.size * .38) ||
    Math.hypot(dx - handX, dy - handY) <= Math.max(.033, palm.size * .65) ||
    dx * handX + dy * handY >= handDistance ** 2 * .30;
}

class ARCarriedObject {
  constructor() { this.reset(); }

  reset() {
    this.frames = [];
    this.nextPalmId = 1;
    this.pending = this.lock = this.target = this.palm = null;
    this.lost = false;
  }

  palmNear(palms, previous) {
    return palms.map(palm => ({ palm, distance: Math.hypot(palm.center.x - previous.center.x, palm.center.y - previous.center.y) }))
      .filter(({ palm, distance }) => distance <= Math.min(.20, Math.max(.075, previous.size * 1.8)) &&
        palm.size / previous.size > .45 && palm.size / previous.size < 2.2)
      .sort((a, b) => a.distance - b.distance)[0]?.palm;
  }

  update(tracks, hands, now) {
    if (hands && hands.at > (this.frames.at(-1)?.at ?? -Infinity)) {
      const previous = this.frames.at(-1);
      const available = previous && hands.at - previous.at <= AR_CARRIED_HAND_AGE ? [...previous.palms] : [];
      const palms = hands.points.map(arPalmGeometry).filter(Boolean).map(palm => {
        const match = this.palmNear(available, palm);
        if (match) available.splice(available.indexOf(match), 1);
        return { ...palm, id: match?.id ?? this.nextPalmId++ };
      });
      this.frames.push({ at: hands.at, palms });
      if (this.frames.length > 8) this.frames.shift();
    }
    const live = this.frames.at(-1);
    const palms = live && now - live.at <= AR_CARRIED_HAND_AGE ? live.palms : [];
    this.palm = palms[0] || null;
    this.target = null;
    if (this.lock) {
      const lock = this.lock;
      const palm = palms.find(item => item.id === lock.palm.id);
      if (!palm) return this.lose();
      this.palm = lock.palm = palm;
      const track = tracks.find(item => item.id === lock.sourceId && item.seen > lock.seen && !item.misses) ||
        tracks.find(item => item.seen > lock.seen && !item.misses && !item.approximate && arExploreScore(item) >= .70 &&
          (item.label === lock.track.label || item.label === SCENE_GENERIC_OBJECT || lock.track.label === SCENE_GENERIC_OBJECT) &&
          sceneOverlap(this.relativeBox(lock, this.measuredPalm(item, palm) || palm), item.raw) >= .61);
      if (track) {
        const measured = this.measuredPalm(track, palm);
        if (measured === undefined) return now - lock.seen <= AR_CARRIED_OBJECT_AGE ?
          this.estimate(lock, live.at, now) : this.lose();
        if (!measured || arPalmContact(track, measured) === null) return this.lose();
        if (!arCarriedMotionAgrees(lock.raw, track.raw, lock.measured, measured)) return this.lose();
        Object.assign(lock, { sourceId: track.id, raw: track.raw, track, seen: track.seen, measured });
      }
      const flow = tracks.find(item => item.id === lock.sourceId)?.flow;
      lock.visual = flow && flow.sourceTime >= lock.seen && now - flow.seen <= 100 &&
        sceneOverlap(flow.rect, this.relativeBox(lock, palm)) >= .40 ? flow : null;
      if (now - lock.seen > (lock.visual ? AR_CARRIED_VISUAL_AGE : AR_CARRIED_OBJECT_AGE)) return this.lose();
      return this.estimate(lock, live.at, now);
    }

    if (!palms.length) { this.pending = null; return null; }
    const current = this.pending;
    const pairs = tracks.filter(track => !track.misses && now - track.seen <= 360 &&
      (track.label === SCENE_GENERIC_OBJECT
        ? track.hits >= 3 && arExploreScore(track) >= .70 ||
          track.hits >= 2 && arExploreScore(track) >= .90 && track.stableOverlap >= .60
        : arExploreScore(track) >= .82 || track.hits >= 2 && arExploreScore(track) >= .61 ||
          track.label === 'bottle' && track.hits >= 3 && arExploreScore(track) >= .43)).flatMap(track => palms.flatMap(palm => {
      const measured = this.measuredPalm(track, palm);
      if (!measured) return [];
      const cost = arPalmContact(track, measured);
      if (cost === null || (current?.id === track.id && palm.id !== current.palm.id)) return [];
      return [{ track, palm, measured, cost: cost - (current?.id === track.id ? .25 : 0) }];
    })).sort((a, b) => a.cost - b.cost);
    const pair = pairs[0];
    if (!pair) { this.pending = null; return null; }
    const { track, palm, measured } = pair;
    this.palm = palm;
    if (current?.id !== track.id) {
      this.pending = { id: track.id, palm, at: live.at, seen: track.seen, raw: track.raw, measured };
      return null;
    }
    if (live.at <= current.at) return null;
    if (track.seen === current.seen && !arCarriedMotionAgrees(current.raw, track.raw, current.measured, palm)) return null;
    if (!arCarriedMotionAgrees(current.raw, track.raw, current.measured, measured)) {
      this.pending = null;
      return null;
    }
    this.lock = { id: track.id, sourceId: track.id, raw: track.raw, track, seen: track.seen, measured, palm };
    this.pending = null;
    this.lost = false;
    return this.estimate(this.lock, live.at, now);
  }

  measuredPalm(track, current) {
    // Align the hand to the image that actually produced the delayed object detection.
    if ((this.frames.at(-1)?.at ?? -Infinity) < track.seen - 110) return undefined;
    const frame = this.frames.filter(sample => Math.abs(sample.at - track.seen) <= 155)
      .reduce((best, sample) => !best || Math.abs(sample.at - track.seen) < Math.abs(best.at - track.seen) ? sample : best, null);
    return frame?.palms.find(palm => palm.id === current.id) || null;
  }

  relativeBox(lock, palm) {
    return { ...lock.raw, x: lock.raw.x + palm.center.x - lock.measured.center.x,
      y: lock.raw.y + palm.center.y - lock.measured.center.y };
  }

  estimate(lock, handAt, now) {
    const visual = lock.visual && now - lock.visual.seen <= 100 ? lock.visual : null;
    const raw = visual?.rect || (handAt > lock.seen ? this.relativeBox(lock, lock.palm) : lock.raw);
    const center = arCarriedCenter(raw);
    if (center.x < -.03 || center.x > 1.03 || center.y < -.03 || center.y > 1.03) return this.lose();
    this.target = { ...lock.track, id: lock.id, sourceId: lock.sourceId, raw, handAt, measuredAt: lock.seen,
      actualRaw: lock.raw, positionAt: visual?.seen ?? Math.max(handAt, lock.seen),
      location: visual ? 'visual' : handAt > lock.seen ? 'hand' : 'detector',
      estimated: !visual && (Math.hypot(raw.x - lock.raw.x, raw.y - lock.raw.y) > .004 || now - lock.seen > 240) };
    return this.target;
  }

  lose() {
    this.lock = this.pending = this.target = null;
    this.lost = true;
    return null;
  }
}

function arExploreScore(item) {
  return Math.min(item.score, item.rawScore ?? item.score);
}

function arIndexRay(points, pose, project) {
  if (!pose.flat || pose.open || pose.fist || pose.fingerHeart) return null;
  const { flat, dist, angle, palm } = pose;
  if (angle(flat[5], flat[6], flat[8]) > -0.72 || angle(flat[6], flat[7], flat[8]) > -0.68 ||
      dist(flat[0], flat[8]) < palm * 1.30 ||
      [9, 13, 17].filter(i => angle(flat[i], flat[i + 1], flat[i + 3]) < -0.65 &&
        dist(flat[0], flat[i + 3]) > dist(flat[0], flat[i + 1]) * 1.14).length > 1) return null;
  const [wrist, joint, middle, tip] = [0, 6, 7, 8].map(i => project(points[i]));
  const length = Math.hypot(tip.x - joint.x, tip.y - joint.y);
  if (length < 12) return null;
  const dx = (tip.x - joint.x) / length, dy = (tip.y - joint.y) / length;
  if ((tip.x - middle.x) * dx + (tip.y - middle.y) * dy < 3) return null;
  return { wrist, joint, middle, tip, dx, dy };
}

function arRayBox(origin, direction, box, limit = Infinity) {
  let enter = 0, leave = limit;
  for (const [axis, side] of [['x', 'w'], ['y', 'h']]) {
    const component = direction[axis], start = origin[axis];
    if (Math.abs(component) < 0.00001) {
      if (start < box[axis] || start > box[axis] + box[side]) return null;
      continue;
    }
    const a = (box[axis] - start) / component;
    const b = (box[axis] + box[side] - start) / component;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return null;
  }
  return { enter, leave };
}

function arExploreInside(point, box) {
  return point.x > box.x && point.x < box.x + box.w && point.y > box.y && point.y < box.y + box.h;
}

function arPointedObject(ray, items, viewport) {
  const range = Math.hypot(viewport.w, viewport.h) * 0.69;
  let best = null;
  for (const item of items) {
    const { box } = item;
    if (arExploreInside(ray.wrist, box) && arExploreInside(ray.joint, box)) continue;
    const hit = arRayBox(ray.tip, { x: ray.dx, y: ray.dy }, box, range);
    if (!hit || hit.leave < 3) continue;
    const dx = box.x + box.w / 2 - ray.tip.x;
    const dy = box.y + box.h / 2 - ray.tip.y;
    const offAxis = Math.abs(dx * ray.dy - dy * ray.dx);
    const alignment = offAxis / Math.max(24, Math.hypot(dx, dy));
    const cost = hit.enter / range * 0.57 + alignment * 0.31 + (1 - arExploreScore(item)) * 0.28;
    if (!best || cost < best.cost) best = { item, cost };
  }
  return best?.item || null;
}

class ARObjectExploration {
  constructor() { this.reset(); }

  reset() {
    this.auto = this.point = this.ray = this.closeView = null;
    this.lastHandAt = -Infinity;
    this.pointedId = null;
    this.pointReleasedAt = -Infinity;
  }

  setHand(ray, at) { this.ray = { vector: ray, at }; }

  pick(items, viewport, now, activeId, seenIds) {
    const ray = this.ray && now - this.ray.at <= 320 ? this.ray.vector : null;
    const pointed = ray && arPointedObject(ray, items, viewport);
    if (!pointed) {
      if (this.point) this.pointReleasedAt = now;
      this.point = null;
      if (now - this.pointReleasedAt > 280) this.pointedId = null;
    } else {
      if (this.ray.at !== this.lastHandAt) {
        const old = this.point;
        this.point = old?.id === pointed.id && this.ray.at - old.last <= 310
          ? { ...old, last: this.ray.at, samples: old.samples + 1 }
          : { id: pointed.id, at: this.ray.at, last: this.ray.at, samples: 1 };
        this.lastHandAt = this.ray.at;
      }
      this.auto = null;
      if (this.point && this.point.last - this.point.at >= AR_POINT_HOLD_MS && this.point.samples >= 4 &&
          this.pointedId !== pointed.id) {
        this.pointedId = pointed.id;
        return { item: pointed, source: 'point' };
      }
      return null;
    }
    if (activeId != null) { this.auto = null; return null; }
    const centered = items.flatMap(item => {
      if (seenIds.has(item.id)) return [];
      const { x, y, w, h } = item.box;
      const dx = (x + w / 2 - viewport.x) / viewport.w - 0.5;
      const dy = (y + h / 2 - viewport.y) / viewport.h - 0.5;
      return Math.abs(dx) <= 0.33 && Math.abs(dy) <= 0.31
        ? [{ item, cost: Math.hypot(dx, dy) - arExploreScore(item) * 0.035 }] : [];
    }).sort((a, b) => a.cost - b.cost);
    const first = centered[0];
    const current = centered.find(candidate => candidate.item.id === this.auto?.id);
    const item = current && current.cost <= first.cost + 0.045 ? current.item : first?.item;
    if (!item) { this.auto = null; return null; }
    const box = item.box;
    const measured = item.placement.measuredAt;
    const old = this.auto;
    const steady = old?.id === item.id && now - old.last <= 1700 &&
      Math.hypot((box.x + box.w / 2 - old.x) / viewport.w, (box.y + box.h / 2 - old.y) / viewport.h) < 0.075 &&
      Math.abs(Math.log(box.w * box.h / old.area)) < 0.64;
    if (!steady) {
      this.auto = { id: item.id, at: measured, last: measured, samples: 1,
        x: box.x + box.w / 2, y: box.y + box.h / 2, area: box.w * box.h };
      return null;
    }
    if (measured > old.last) { old.last = measured; old.samples++; }
    if (old.last - old.at < AR_CAMERA_HOLD_MS || old.samples < 3) return null;
    this.auto = null;
    return { item, source: 'camera' };
  }

  cameraNear(item, viewport) {
    const area = item.box.w * item.box.h / (viewport.w * viewport.h);
    const at = item.placement.measuredAt;
    if (this.closeView?.id !== item.id) {
      this.closeView = { id: item.id, baseline: area, at, nearSince: null };
      return false;
    }
    const view = this.closeView;
    if (at <= view.at) return false;
    view.at = at;
    view.baseline = Math.min(view.baseline, area);
    const dx = (item.box.x + item.box.w / 2 - viewport.x) / viewport.w - 0.5;
    const dy = (item.box.y + item.box.h / 2 - viewport.y) / viewport.h - 0.5;
    if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.28 || area < 0.12 ||
        (area < 0.29 && area < view.baseline * 1.36)) {
      view.nearSince = null;
      return false;
    }
    view.nearSince ??= at;
    return at - view.nearSince >= 220;
  }
}

function arExploreRoute(start, box, view, padding, side, preferredY, otherBoxes = []) {
  const inflate = area => ({ x: area.x - padding.x, y: area.y - padding.top,
    w: area.w + 2 * padding.x, h: area.h + padding.top + padding.bottom });
  const blocked = inflate(box);
  const walls = [blocked, ...otherBoxes.map(inflate).filter(area => !arExploreInside(start, area))];
  const left = blocked.x, right = blocked.x + blocked.w;
  const top = blocked.y, bottom = blocked.y + blocked.h;
  const valid = p => p.x >= view.x + padding.x && p.x <= view.x + view.w - padding.x &&
    p.y >= view.y + padding.bottom + 8 && p.y <= view.y + view.h - padding.top - 12 &&
    !walls.some(area => arExploreInside(p, area));
  const goalY = Math.max(view.y + padding.bottom + 8,
    Math.min(view.y + view.h - padding.top - 12, preferredY));
  const goalX = side < 0 ? left - 3 : right + 3;
  const otherX = side < 0 ? right + 3 : left - 3;
  const goals = [{ x: goalX, y: goalY }, { x: otherX, y: goalY },
    { x: box.x + box.w / 2, y: bottom + 3 }].filter(valid);
  const corners = walls.flatMap(rect => [rect.x - 3, rect.x + rect.w + 3].flatMap(x =>
    [rect.y - 3, rect.y + rect.h + 3].map(y => ({ x, y })))).filter(valid);
  // The drawing can originate on the object. In that case its first step leads straight out.
  const inside = arExploreInside(start, blocked);
  const escape = inside ? [{ x: left - 3, y: start.y }, { x: right + 3, y: start.y },
    { x: start.x, y: bottom + 3 }, { x: start.x, y: top - 3 }].filter(valid)
    .sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y))[0] : null;
  if (inside && !escape) return null;
  const from = escape || start;
  const unobstructed = (a, b) => {
    const vector = { x: b.x - a.x, y: b.y - a.y };
    return !walls.some(area => arRayBox(a, vector, area, 1)?.leave > 0.00001);
  };
  for (const goal of goals) {
    if (unobstructed(from, goal)) return { goal, points: escape ? [escape, goal] : [goal], blocked };
    const nodes = [from, ...corners, goal];
    const costs = nodes.map(() => Infinity), parent = new Map(), done = new Set();
    costs[0] = 0;
    while (done.size < nodes.length) {
      const current = costs.reduce((best, cost, index) =>
        !done.has(index) && cost < (costs[best] ?? Infinity) ? index : best, -1);
      if (current < 0 || nodes[current] === goal) break;
      done.add(current);
      for (const [index, node] of nodes.entries()) {
        if (done.has(index) || !unobstructed(nodes[current], node)) continue;
        const cost = costs[current] + Math.hypot(node.x - nodes[current].x, node.y - nodes[current].y);
        if (cost < costs[index]) { costs[index] = cost; parent.set(index, current); }
      }
    }
    let index = nodes.length - 1;
    if (!parent.has(index)) continue;
    const points = [];
    while (index > 0) { points.unshift(nodes[index]); index = parent.get(index); }
    if (escape) points.unshift(escape);
    return { goal, points, blocked };
  }
  return null;
}
