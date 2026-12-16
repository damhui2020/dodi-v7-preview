class AdventurePhoto {
  static pose(element, root) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const w = parseFloat(style.width), h = parseFloat(style.height);
    if (!(w > 0 && h > 0) || style.display === 'none' || style.visibility === 'hidden' || !rect.width) return null;
    let matrix = new DOMMatrix();
    let opacity = 1;
    for (let node = element; node && node !== root; node = node.parentElement) {
      const computed = getComputedStyle(node);
      if (computed.display === 'none' || computed.visibility === 'hidden') return null;
      if (computed.transform !== 'none') matrix = new DOMMatrix(computed.transform).multiply(matrix);
      opacity *= Number(computed.opacity);
    }
    return { w, h, opacity, matrix, style, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  static paint(context, pose, draw) {
    const { matrix: m, x, y, w, h } = pose;
    context.save();
    context.globalAlpha *= pose.opacity;
    context.transform(m.a, m.b, m.c, m.d, x, y);
    context.translate(-w / 2, -h / 2);
    draw(w, h);
    context.restore();
  }

  static svg(element, pose) {
    const copy = element.cloneNode(true);
    copy.setAttribute('width', pose.w);
    copy.setAttribute('height', pose.h);
    const markup = new XMLSerializer().serializeToString(copy);
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    return image.decode().then(() => image);
  }

  static async capture(ar) {
    const video = ar.cameraFeed;
    const stage = ar.arStage.getBoundingClientRect();
    const view = video.getBoundingClientRect();
    if (!ar.cameraReady || !ar.peelCompleted || ar.isSpawning || !video.videoWidth || video.readyState < 2 ||
        !(stage.width > 0 && stage.height > 0)) throw new Error('AR photo is not ready');
    const canvas = document.createElement('canvas');
    const resolution = Math.min(devicePixelRatio || 1, 1600 / Math.max(stage.width, stage.height));
    canvas.width = Math.round(stage.width * resolution);
    canvas.height = Math.round(stage.height * resolution);
    const context = canvas.getContext('2d', { alpha: false });
    context.setTransform(canvas.width / stage.width, 0, 0, canvas.height / stage.height,
      -stage.left * canvas.width / stage.width, -stage.top * canvas.height / stage.height);

    const cover = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
    const w = video.videoWidth * cover, h = video.videoHeight * cover;
    const x = view.left + (view.width - w) / 2, y = view.top + (view.height - h) / 2;
    context.save();
    if (ar.currentFacing === 'user') {
      context.translate(2 * x + w, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, x, y, w, h);
    context.restore();

    const sticker = ar.realityDrawing?.sprite;
    if (sticker?.complete && sticker.naturalWidth) {
      const bounds = sticker.getBoundingClientRect();
      context.drawImage(sticker, bounds.left, bounds.top, bounds.width, bounds.height);
    }

    const subject = ar.characterMesh?.canvas || ar.characterImg;
    const subjectPose = this.pose(subject, ar.arStage);
    if (!subjectPose) throw new Error('The character is not visible');

    // Freeze the current rig texture before waiting on any fallback SVG decoding.
    const sprite = document.createElement('canvas');
    sprite.width = subject instanceof HTMLCanvasElement ? subject.width : subject.naturalWidth;
    sprite.height = subject instanceof HTMLCanvasElement ? subject.height : subject.naturalHeight;
    const spriteContext = sprite.getContext('2d');
    spriteContext.drawImage(subject, 0, 0);
    if (ar.occludedCanvas === subject && ar.occlusionBitmap) {
      spriteContext.globalCompositeOperation = 'destination-in';
      spriteContext.drawImage(ar.occlusionBitmap, 0, 0, sprite.width, sprite.height);
    }

    const limbs = !ar.characterMesh ? Object.values(ar.limbs).flatMap(limb => {
      const svg = limb?.querySelector('svg');
      const pose = svg && this.pose(svg, ar.arStage);
      return pose ? [{ pose, image: this.svg(svg, pose) }] : [];
    }) : [];
    const face = !ar.characterMesh ? [...ar.faceOverlay.querySelectorAll('.eye, .eye-pupil, .character-mouth, .blush-left, .blush-right')]
      .flatMap(element => {
        const pose = this.pose(element, ar.arStage);
        if (!pose) return [];
        const { backgroundColor, borderColor, borderWidth, borderRadius, borderBottomWidth } = pose.style;
        return [{ pose, backgroundColor, borderColor, borderWidth: parseFloat(borderWidth) || 0,
          radius: borderRadius.endsWith('%') ? Math.min(pose.w, pose.h) * parseFloat(borderRadius) / 100 : parseFloat(borderRadius) || 0,
          mouth: element.classList.contains('character-mouth'), borderBottomWidth: parseFloat(borderBottomWidth) || 0 }];
      }) : [];
    const limbImages = await Promise.allSettled(limbs.map(limb => limb.image));
    limbImages.forEach((result, index) => {
      if (result.status === 'fulfilled') this.paint(context, limbs[index].pose, (width, height) =>
        context.drawImage(result.value, 0, 0, width, height));
    });
    this.paint(context, subjectPose, (width, height) => context.drawImage(sprite, 0, 0, width, height));
    for (const feature of face) {
      this.paint(context, feature.pose, (width, height) => {
        context.beginPath();
        if (feature.mouth && feature.borderBottomWidth > 0) {
          context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, .15 * Math.PI, .85 * Math.PI);
          context.strokeStyle = feature.borderColor;
          context.lineWidth = feature.borderBottomWidth;
          context.stroke();
        } else {
          if (context.roundRect) context.roundRect(0, 0, width, height, Math.min(feature.radius, width / 2, height / 2));
          else context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
          context.fillStyle = feature.backgroundColor;
          context.fill();
          if (feature.borderWidth) {
            context.lineWidth = feature.borderWidth;
            context.strokeStyle = feature.borderColor;
            context.stroke();
          }
        }
      });
    }
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) :
      reject(new Error('Photo encoding failed')), 'image/jpeg', .88));
  }

  static dataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
}
