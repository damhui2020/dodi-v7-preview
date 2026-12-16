/* Meta's models supply COCO joint positions. The browser textures the mesh with the saved drawing. */
class DrawingPose {
  static async forDrawing(dataUrl) {
    if (document.documentElement.dataset.publicPreview === 'true') return { pose: null, state: 'unavailable' };
    const image = new Image();
    image.src = dataUrl;
    try {
      const pose = await this.estimate(image);
      return { pose, state: pose ? 'rigged' : 'no-pose' };
    } catch (error) {
      console.warn('Drawing pose unavailable:', error.message);
      return { pose: null, state: 'unavailable' };
    }
  }

  static async estimate(image) {
    await image.decode();
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    const input = document.createElement('canvas');
    input.width = Math.max(1, Math.round(image.naturalWidth * scale));
    input.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = input.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, input.width, input.height);
    context.drawImage(image, 0, 0, input.width, input.height);

    const signal = AbortSignal.timeout(28000);
    const detections = await this.predict('detect', input, signal);
    const best = detections.filter(item => item.score >= 0.6 && item.bbox?.length === 4 &&
      item.bbox.every(Number.isFinite)).sort((a, b) => b.score - a.score)[0];
    if (!best) return null;

    const [left, top, right, bottom] = best.bbox;
    const x = Math.max(0, Math.floor(left));
    const y = Math.max(0, Math.floor(top));
    const width = Math.min(input.width, Math.ceil(right)) - x;
    const height = Math.min(input.height, Math.ceil(bottom)) - y;
    if (width < 15 || height < 15) return null;

    const crop = document.createElement('canvas');
    crop.width = width;
    crop.height = height;
    crop.getContext('2d').drawImage(input, x, y, width, height, 0, 0, width, height);
    const poses = await this.predict('pose', crop, signal);
    if (poses.length !== 1) return null;
    const keypoints = poses[0].keypoints;
    if (keypoints?.length !== 17) return null;

    const required = [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
    if (required.some(index => {
      const [px, py, confidence] = keypoints[index] || [];
      return ![px, py, confidence].every(Number.isFinite) || confidence < 0.2 ||
        px < -width * 0.1 || px > width * 1.1 || py < -height * 0.1 || py > height * 1.1;
    })) return null;

    const points = keypoints.map(point => [
      (x + Math.max(0, Math.min(width, Number(point?.[0]) || 0))) / input.width,
      (y + Math.max(0, Math.min(height, Number(point?.[1]) || 0))) / input.height
    ]);
    if ([[5, 7], [7, 9], [6, 8], [8, 10], [11, 13], [13, 15], [12, 14], [14, 16]]
      .some(([a, b]) => Math.hypot((points[a][0] - points[b][0]) * input.width,
        (points[a][1] - points[b][1]) * input.height) < 2)) return null;
    return { version: 1, points };
  }

  static async predict(stage, canvas, signal) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not encode model input');
    const response = await fetch('/api/animated-drawings/' + stage, {
      method: 'POST', body: blob, signal
    });
    if (!response.ok) throw new Error('Drawing model unavailable');
    const output = await response.json();
    if (!Array.isArray(output)) throw new Error('Unexpected drawing model result');
    return output;
  }
}

class AnimatedDrawingMesh {
  static create(image, pose, width, height, drawingBounds = null) {
    if (pose?.version !== 1 || pose.points?.length !== 17) return null;
    try {
      return new this(image, pose.points, width, height, drawingBounds);
    } catch (error) {
      console.warn('Drawing mesh unavailable:', error.message);
      return null;
    }
  }

  constructor(image, points, width, height, drawingBounds) {
    this.width = width;
    this.height = height;
    this.padding = Math.max(16, Math.ceil(Math.max(width, height) * 0.36));
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'animated-drawing-mesh';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', '관절이 움직이는 그림 캐릭터');
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round((width + this.padding * 2) * pixelRatio);
    this.canvas.height = Math.round((height + this.padding * 2) * pixelRatio);
    this.canvas.style.width = (width + this.padding * 2) + 'px';
    this.canvas.style.height = (height + this.padding * 2) + 'px';
    this.canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.canvas.hidden = true;
    });
    this.buildSkeleton(points);
    this.buildMesh(drawingBounds);
    this.setupGraphics(image);
    this.angles = new Float32Array(this.bones.length);
    this.previousAngles = this.angles.slice();
    this.transforms = this.bones.map(() => ({ x: 0, y: 0, angle: 0, cos: 1, sin: 0 }));
    this.motion = 'idle';
    this.started = null;
    this.render(0);
    this.started = null;
  }

  buildSkeleton(points) {
    const [nose, , , , , leftShoulder, rightShoulder, leftElbow, rightElbow,
      leftHand, rightHand, leftHip, rightHip, leftKnee, rightKnee, leftFoot, rightFoot] =
      points.map(([x, y]) => ({ x: x * this.width, y: y * this.height }));
    const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const hip = middle(leftHip, rightHip);
    const shoulder = middle(leftShoulder, rightShoulder);
    const handTip = (wrist, elbow) => ({
      x: wrist.x + (wrist.x - elbow.x) * 0.22,
      y: wrist.y + (wrist.y - elbow.y) * 0.22
    });
    this.bones = [
      { name: 'torso', parent: -1, start: hip, end: shoulder },
      { name: 'head', parent: 0, start: shoulder,
        end: { x: nose.x, y: Math.max(0, nose.y - Math.abs(shoulder.y - nose.y) * 0.45) } },
      { name: 'leftArm', parent: 0, start: leftShoulder, end: leftElbow },
      { name: 'leftForearm', parent: 2, start: leftElbow, end: leftHand },
      { name: 'rightArm', parent: 0, start: rightShoulder, end: rightElbow },
      { name: 'rightForearm', parent: 4, start: rightElbow, end: rightHand },
      { name: 'leftThigh', parent: 0, start: leftHip, end: leftKnee },
      { name: 'leftShin', parent: 6, start: leftKnee, end: leftFoot },
      { name: 'rightThigh', parent: 0, start: rightHip, end: rightKnee },
      { name: 'rightShin', parent: 8, start: rightKnee, end: rightFoot },
      { name: 'leftWrist', parent: 3, start: leftHand, end: handTip(leftHand, leftElbow) },
      { name: 'rightWrist', parent: 5, start: rightHand, end: handTip(rightHand, rightElbow) }
    ];
  }

  buildMesh(drawingBounds) {
    const step = Math.max(this.width, this.height) / 44;
    const columns = Math.ceil(this.width / step);
    const rows = Math.ceil(this.height / step);
    const uv = [];
    const triangles = [];
    this.vertices = [];

    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const v = row / rows;
        const x = this.width * u;
        const y = this.height * v;
        const weights = this.bones.map(({ start, end }, index) => {
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const t = Math.max(0, Math.min(1,
            ((x - start.x) * dx + (y - start.y) * dy) / Math.max(1, dx * dx + dy * dy)));
          return { index, distance: Math.hypot(x - start.x - t * dx, y - start.y - t * dy) };
        }).sort((a, b) => a.distance - b.distance).slice(0, 3);
        let total = 0;
        for (const weight of weights) {
          weight.value = 1 / Math.pow(weight.distance + step * 0.7, 4);
          total += weight.value;
        }
        for (const weight of weights) weight.value /= total;
        this.vertices.push({ x, y, weights });
        uv.push(u, v);
        if (row < rows && column < columns) {
          const current = row * (columns + 1) + column;
          const below = current + columns + 1;
          triangles.push(current, current + 1, below, current + 1, below + 1, below);
        }
      }
    }
    this.uv = new Float32Array(uv);
    this.indices = new Uint16Array(triangles);
    this.positions = new Float32Array(uv.length);
    if (drawingBounds) {
      const { x, y, w, h } = drawingBounds;
      // Include the vertices of every triangle that can sample the drawing, plus texture filtering.
      const reachX = this.width / columns + 1, reachY = this.height / rows + 1;
      this.visibleVertices = this.vertices.map(vertex =>
        vertex.x >= x - reachX && vertex.x <= x + w + reachX &&
        vertex.y >= y - reachY && vertex.y <= y + h + reachY);
    }
  }

  setupGraphics(image) {
    const gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;
    this.program = gl.createProgram();
    const sources = [
      [gl.VERTEX_SHADER, 'attribute vec2 position; attribute vec2 uv; varying vec2 textureUV;' +
        'void main() { gl_Position = vec4(position, 0.0, 1.0); textureUV = uv; }'],
      [gl.FRAGMENT_SHADER, '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
        'varying vec2 textureUV; uniform sampler2D drawing;' +
        'void main() { gl_FragColor = texture2D(drawing, textureUV); }']
    ];
    for (const [type, source] of sources) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(this.program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
    gl.useProgram(this.program);

    this.buffers = [];
    this.positionBuffer = this.attributeBuffer('position', this.positions, gl.DYNAMIC_DRAW);
    this.attributeBuffer('uv', this.uv, gl.STATIC_DRAW);
    const elements = gl.createBuffer();
    this.buffers.push(elements);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indices, gl.STATIC_DRAW);

    const textureSource = document.createElement('canvas');
    const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
    textureSource.width = Math.max(1, Math.round(image.naturalWidth * scale));
    textureSource.height = Math.max(1, Math.round(image.naturalHeight * scale));
    textureSource.getContext('2d').drawImage(image, 0, 0, textureSource.width, textureSource.height);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureSource);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
  }

  attributeBuffer(name, data, usage) {
    const gl = this.gl;
    const buffer = gl.createBuffer();
    this.buffers.push(buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const location = gl.getAttribLocation(this.program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    return buffer;
  }

  play(motion) {
    if (motion === 'walk' && this.motion === 'walk') return;
    this.motion = motion;
    this.started = null;
    this.walkPhase = 0;
    this.walkRate = null;
    this.previousFrame = null;
    this.previousAngles.set(this.angles);
  }

  footOffset() {
    const soles = [7, 9].map(index => {
      const bone = this.bones[index];
      const pose = this.transforms[index];
      return pose.y + pose.sin * (bone.end.x - bone.start.x) + pose.cos * (bone.end.y - bone.start.y);
    });
    return Math.min(this.height, Math.max(...soles) + this.height * 0.045) - this.height / 2;
  }

  walkingStride() {
    const ankleSpan = [6, 7, 8, 9].reduce((sum, index) => {
      const { start, end } = this.bones[index];
      return sum + Math.hypot(end.x - start.x, end.y - start.y);
    }, 0);
    return ankleSpan * 0.73;
  }

  reachAngles(arm, forearm, x, y) {
    const upper = this.bones[arm];
    const lower = this.bones[forearm];
    const upperRest = Math.atan2(upper.end.y - upper.start.y, upper.end.x - upper.start.x);
    const lowerRest = Math.atan2(lower.end.y - lower.start.y, lower.end.x - lower.start.x);
    const a = Math.hypot(upper.end.y - upper.start.y, upper.end.x - upper.start.x);
    const b = Math.hypot(lower.end.y - lower.start.y, lower.end.x - lower.start.x);
    const dx = x - upper.start.x;
    const dy = y - upper.start.y;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const distance = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 0.01, (a + b) * 0.98);
    const turn = (target, rest) => Math.atan2(Math.sin(target - rest), Math.cos(target - rest));
    const bend = Math.acos(clamp((distance ** 2 - a ** 2 - b ** 2) / (2 * a * b), -1, 1));
    const shoulder = Math.atan2(dy, dx) + Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
    return [clamp(turn(shoulder, upperRest), -1.9, 1.9), clamp(turn(-bend, lowerRest - upperRest), -1.4, 1.4)];
  }

  render(now) {
    if (this.canvas.hidden) return;
    if (this.started === null) this.started = now;
    const seconds = Math.max(0, (now - this.started) / 1000);
    const blend = Math.min(1, seconds / 0.25);
    const elapsed = this.previousFrame == null ? 0 : Math.max(0, Math.min(0.35, (now - this.previousFrame) / 1000));
    this.previousFrame = now;
    if (this.motion === 'walk') {
      const dt = Math.min(.05, elapsed);
      const rate = this.strideRate ?? 1;
      this.walkRate ??= rate;
      this.walkRate += (rate - this.walkRate) * (1 - Math.exp(-dt * 18));
      this.walkPhase += dt * Math.PI * 2 / .85 * this.walkRate;
    }
    const step = Math.sin(this.walkPhase || 0);
    const breathe = Math.sin(seconds * Math.PI * 2 / 3.2);
    const idle = [0.014 * breathe, 0.045 * breathe, 0.04 * breathe, 0, -0.04 * breathe, 0, 0, 0, 0, 0];
    let targets = idle;
    if (this.motion === 'walk') {
      const depthWalk = this.walkDirection === 'near' || this.walkDirection === 'far';
      const stride = depthWalk ? 0.35 : 0.48;
      const knee = depthWalk ? 0.68 : 0.55;
      targets = [0.045 * step + (this.walkDirection === 'far' ? 0.034 : 0), -0.03 * step, 0.27 * step, 0.16,
        -0.27 * step, -0.16, -stride * step, knee * Math.max(0, step), stride * step, -knee * Math.max(0, -step)];
    } else if (this.motion === 'wave') {
      const upper = this.bones[4];
      const currentAngle = Math.atan2(upper.end.y - upper.start.y, upper.end.x - upper.start.x);
      const side = Math.sign(upper.start.x - this.bones[0].end.x) || 1;
      const raised = Math.atan2(-0.72, side) - currentAngle;
      const shoulder = Math.atan2(Math.sin(raised), Math.cos(raised));
      targets = [0, 0.045 * breathe, 0, 0, shoulder, -side * (0.62 + 0.31 * Math.sin(seconds * 10)),
        0, 0, 0, 0, 0, side * 0.31 * Math.sin(seconds * 10 + Math.PI / 3)];
    } else if (this.motion === 'jump') {
      const bend = 0.35 * Math.sin(Math.min(1, seconds) * Math.PI);
      targets = [0, 0, -bend, -bend, bend, bend, bend, -bend, -bend, bend];
    } else if (this.motion === 'nod') {
      targets = [0, 0.18 * Math.sin(seconds * 6), 0, 0, 0, 0, 0, 0, 0, 0];
    } else if (this.motion === 'observe') {
      targets = [0, 0.12 + 0.045 * Math.sin(seconds * 4), 0, 0, 0, 0, 0, 0, 0, 0];
    } else if (this.motion === 'look-up') {
      targets = [0, -0.20 - 0.035 * Math.sin(seconds * 4), 0, 0, 0, 0, 0, 0, 0, 0];
    } else if (this.motion === 'reach') {
      const { x, y } = this.sceneAim || { x: this.width * 0.6, y: 0 };
      const lift = Math.max(-0.24, Math.min(0.18, y / this.height));
      const reach = Math.min(1, seconds / 0.45) * Math.max(0, Math.min(1, (2.4 - seconds) / 0.65));
      const arm = this.bones[2].start.x > this.bones[4].start.x ? 2 : 4;
      const [shoulder, elbow] = this.reachAngles(arm, arm + 1, this.width / 2 + x, this.height / 2 + y);
      targets = [0.025 * reach, lift + 0.03 * breathe, 0, 0, 0, 0, 0, 0, 0, 0];
      targets[arm] = shoulder * reach;
      targets[arm + 1] = elbow * reach;
      targets[arm === 2 ? 10 : 11] = -0.10 * reach;
    }
    for (let i = 0; i < this.bones.length; i++) {
      const { start, parent } = this.bones[i];
      const pose = this.transforms[i];
      const offset = this.previousAngles[i] + blend * ((targets[i] ?? 0) - this.previousAngles[i]);
      this.angles[i] = offset;
      if (parent < 0) {
        pose.x = start.x;
        pose.y = start.y;
        pose.angle = offset;
      } else {
        const transform = this.transforms[parent];
        const px = start.x - this.bones[parent].start.x;
        const py = start.y - this.bones[parent].start.y;
        pose.x = transform.x + transform.cos * px - transform.sin * py;
        pose.y = transform.y + transform.sin * px + transform.cos * py;
        pose.angle = transform.angle + offset;
      }
      pose.cos = Math.cos(pose.angle);
      pose.sin = Math.sin(pose.angle);
    }
    const fullWidth = this.width + this.padding * 2;
    const fullHeight = this.height + this.padding * 2;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let i = 0; i < this.vertices.length; i++) {
      const { x, y, weights } = this.vertices[i];
      let px = 0;
      let py = 0;
      for (const { index, value } of weights) {
        const start = this.bones[index].start;
        const pose = this.transforms[index];
        const dx = x - start.x;
        const dy = y - start.y;
        px += value * (pose.x + pose.cos * dx - pose.sin * dy);
        py += value * (pose.y + pose.sin * dx + pose.cos * dy);
      }
      this.positions[i * 2] = 2 * (px + this.padding) / fullWidth - 1;
      this.positions[i * 2 + 1] = 1 - 2 * (py + this.padding) / fullHeight;
      if (this.visibleVertices?.[i]) {
        left = Math.min(left, px);
        top = Math.min(top, py);
        right = Math.max(right, px);
        bottom = Math.max(bottom, py);
      }
    }
    if (this.visibleVertices) this.frameBounds = { x: left, y: top, w: right - left, h: bottom - top };
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.positions);
    gl.drawElements(gl.TRIANGLES, this.indices.length, gl.UNSIGNED_SHORT, 0);
  }

  dispose() {
    this.canvas.remove();
    for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
    this.gl.deleteTexture(this.texture);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

