/** Collect original pointer samples and paint them once per animation frame. */
class DodiStrokeInput {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.frame = null;
    this.lastPenAt = -Infinity;
    canvas.addEventListener('pointerdown', event => this.start(event));
    canvas.addEventListener('pointermove', event => this.move(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, event => this.end(event));
    }
    const prevent = event => { if (event.cancelable) event.preventDefault(); };
    for (const type of ['touchstart', 'touchmove', 'gesturestart', 'gesturechange', 'contextmenu']) {
      canvas.addEventListener(type, prevent, { passive: false });
    }
  }

  start(event) {
    if (event.button !== 0) return;
    if (event.pointerType === 'touch' &&
        (performance.now() - this.lastPenAt < 480 || Math.max(event.width, event.height) > 28)) return;
    if (this.active) {
      if (event.pointerType !== 'pen' || this.active.type !== 'touch') return;
      this.finish(false);
    }
    event.preventDefault();
    if (event.pointerType === 'pen') this.lastPenAt = performance.now();
    const rect = this.canvas.getBoundingClientRect();
    const { clientWidth, clientHeight, clientLeft, clientTop } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const { w, h } = this.handlers.size();
    this.active = { id: event.pointerId, type: event.pointerType || 'mouse', points: [],
      originX: rect.left + clientLeft, originY: rect.top + clientTop, sx: w / clientWidth, sy: h / clientHeight, w, h };
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* pointer not captured by the browser */ }
    this.handlers.start(this.active.type);
    this.enqueue(event);
  }

  enqueue(event, endpoint = false) {
    const stroke = this.active;
    const point = {
      x: Math.max(0, Math.min(stroke.w, (event.clientX - stroke.originX) * stroke.sx)),
      y: Math.max(0, Math.min(stroke.h, (event.clientY - stroke.originY) * stroke.sy)),
      p: Number.isFinite(event.pressure) ? event.pressure : .5,
      t: event.timeStamp
    };
    if (stroke.type === 'pen') {
      point.tiltX = event.tiltX;
      point.tiltY = event.tiltY;
    }
    const last = stroke.last;
    if (last && last.x === point.x && last.y === point.y &&
        (endpoint || (last.p === point.p && last.tiltX === point.tiltX && last.tiltY === point.tiltY))) return;
    stroke.last = point;
    stroke.points.push(point);
    if (this.frame === null) this.frame = requestAnimationFrame(() => this.flush());
  }

  move(event) {
    if (event.pointerId !== this.active?.id) return;
    event.preventDefault();
    if (this.active.type === 'pen') this.lastPenAt = performance.now();
    const samples = event.getCoalescedEvents?.();
    if (samples?.length) for (const sample of samples) this.enqueue(sample);
    this.enqueue(event);
  }

  end(event) {
    if (event.pointerId !== this.active?.id) return;
    if (event.type === 'pointerup') this.enqueue(event, true);
    this.finish();
  }

  flush() {
    this.frame = null;
    if (!this.active?.points.length) return;
    const points = this.active.points;
    this.active.points = [];
    this.handlers.paint(points);
  }

  finish(commit = true) {
    if (!this.active) return;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    if (commit) this.flush();
    const { id, type } = this.active;
    this.active = null;
    if (type === 'pen') this.lastPenAt = performance.now();
    try {
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    } catch { /* capture may already have ended */ }
    this.handlers.end(commit);
  }
}
