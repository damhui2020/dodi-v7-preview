const ADVENTURE_BOARD = { w: 1000, h: 600 };
const ADVENTURE_SLOTS = { title: { w: 720, h: 104 }, body: { w: 720, h: 248 } };

function adventureStroke(context, stroke, includeStart = true) {
  const radius = point => stroke.width * (stroke.input === 'pen' ? .3 + point.p * 1.4 : 1) / 2;
  context.save();
  context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  context.globalAlpha = stroke.tool === 'color' ? .82 : 1;
  context.fillStyle = context.strokeStyle = stroke.color;
  context.lineCap = 'round';
  const first = stroke.points[0];
  if (first && includeStart) {
    context.beginPath();
    context.arc(first.x, first.y, radius(first), 0, Math.PI * 2);
    context.fill();
  }
  let previous = first;
  for (let i = 1; i < stroke.points.length; i++) {
    const point = stroke.points[i];
    context.lineWidth = radius(previous) + radius(point);
    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    previous = point;
  }
  context.restore();
}

function adventureInkPlacement(strokes, slot) {
  if (!strokes.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = ADVENTURE_BOARD.w;
  canvas.height = ADVENTURE_BOARD.h;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  strokes.forEach(stroke => adventureStroke(context, stroke));
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (!pixels[(y * canvas.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  const w = right - left + 1, h = bottom - top + 1;
  const scale = Math.min(1, (slot.w - 24) / w, (slot.h - 20) / h);
  return { x: 12 - left * scale, y: (slot.h - h * scale) / 2 - top * scale, scale,
    bounds: { x: left, y: top, w, h } };
}

function adventurePaintInk(canvas, ink, slot) {
  const density = Math.min(devicePixelRatio || 1, 3);
  canvas.width = Math.round(slot.w * density);
  canvas.height = Math.round(slot.h * density);
  canvas.style.aspectRatio = slot.w + ' / ' + slot.h;
  if (!ink?.placement) return;
  const context = canvas.getContext('2d');
  const { x, y, scale } = ink.placement;
  context.setTransform(scale * density, 0, 0, scale * density, x * density, y * density);
  context.beginPath();
  context.rect(0, 0, ADVENTURE_BOARD.w, ADVENTURE_BOARD.h);
  context.clip();
  ink.strokes.forEach(stroke => adventureStroke(context, stroke));
}

class AdventureInkEditor {
  constructor(canvas, strokes, onChange) {
    this.canvas = canvas;
    this.strokes = strokes;
    this.onChange = onChange;
    this.undoStack = [];
    this.redoStack = [];
    this.tool = 'pencil';
    this.color = '#292e48';
    this.width = 5;
    this.density = Math.min(devicePixelRatio || 1, 3);
    canvas.width = ADVENTURE_BOARD.w * this.density;
    canvas.height = ADVENTURE_BOARD.h * this.density;
    this.context = canvas.getContext('2d');
    this.context.setTransform(this.density, 0, 0, this.density, 0, 0);
    this.redraw();
    this.input = new DodiStrokeInput(canvas, {
      size: () => ADVENTURE_BOARD,
      start: type => {
        this.active = { tool: this.tool, color: this.color,
          width: this.tool === 'eraser' ? this.width * 3 : this.width, input: type, points: [] };
      },
      paint: points => {
        const stroke = this.active;
        const previous = stroke.points.at(-1);
        for (const point of points) stroke.points.push(point);
        adventureStroke(this.context, { ...stroke, points: previous ? [previous, ...points] : points }, !previous);
      },
      end: commit => {
        const stroke = this.active;
        this.active = null;
        if (!commit) {
          this.redraw();
          return;
        }
        this.undoStack.push(this.strokes);
        this.redoStack = [];
        this.strokes = [...this.strokes, stroke];
        this.onChange(this.strokes);
      }
    });
  }

  redraw() {
    this.context.clearRect(0, 0, ADVENTURE_BOARD.w, ADVENTURE_BOARD.h);
    this.strokes.forEach(stroke => adventureStroke(this.context, stroke));
  }

  finish() {
    this.input.finish();
  }

  change(strokes) {
    this.finish();
    this.undoStack.push(this.strokes);
    this.redoStack = [];
    this.replace(strokes);
  }

  replace(strokes) {
    this.strokes = strokes;
    this.redraw();
    this.onChange(strokes);
  }

  undo() {
    this.finish();
    if (!this.undoStack.length) return;
    this.redoStack.push(this.strokes);
    this.replace(this.undoStack.pop());
  }

  redo() {
    this.finish();
    if (!this.redoStack.length) return;
    this.undoStack.push(this.strokes);
    this.replace(this.redoStack.pop());
  }
}
