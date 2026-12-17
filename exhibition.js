function installExhibitionDrawing(ar, store) {
  const button = document.getElementById('exhibition-illustrate');
  const arView = ar.arView;
  const stage = ar.arStage;
  const video = ar.cameraFeed;
  const panel = document.createElement('div');
  panel.className = 'exhibition-sticker-actions';
  panel.hidden = true;
  const save = document.createElement('button');
  const close = document.createElement('button');
  for (const item of [save, close]) {
    item.type = 'button';
    item.className = 'ar-btn';
  }
  save.textContent = '놀이방에 담기';
  close.textContent = '닫기';
  panel.append(save, close);
  stage.append(panel);

  let worker, sprite, timer, picking = false;
  const ready = () => arView.classList.contains('active') && ar.peelCompleted && !ar.isSpawning &&
    ar.useCamera && ar.cameraReady && video.readyState >= 2;
  const setPicking = value => {
    picking = value;
    button.setAttribute('aria-pressed', String(value));
    button.textContent = value ? '선택 취소' : '사물 그림화';
  };
  const abort = () => {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    button.disabled = false;
    setPicking(false);
  };
  const clearArt = () => {
    sprite?.remove();
    sprite = null;
    panel.hidden = true;
  };
  close.onclick = clearArt;
  new MutationObserver(() => {
    button.hidden = arView.dataset.phase !== 'play';
    if (!ready()) {
      abort();
      clearArt();
    }
  }).observe(arView, { attributes: true, attributeFilter: ['data-phase', 'class'] });

  button.onclick = () => {
    if (picking) return setPicking(false);
    if (!ready()) return showToast('카메라를 켜고 그림 친구를 먼저 찾아주세요.');
    setPicking(true);
    showToast('카메라 속 사물을 누르면 그림으로 만들어요.');
  };

  function paint(drawing, view, camera) {
    const paper = document.createElement('canvas');
    const { width, height, fill, contours, interior, ink } = drawing;
    paper.width = width;
    paper.height = height;
    const ctx = paper.getContext('2d');
    ctx.putImageData(new ImageData(fill, width, height), 0, 0);
    ctx.strokeStyle = ink;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [paths, size] of [[contours, 1.6], [interior, .8]]) {
      ctx.lineWidth = size;
      for (const points of paths || []) {
        if (points.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const point of points.slice(1)) ctx.lineTo(...point);
        ctx.stroke();
      }
    }
    clearArt();
    const art = sprite = new Image();
    art.alt = '카메라에서 만든 그림 사물';
    art.className = 'exhibition-sticker';
    const normalized = { x: drawing.x / camera.w, y: drawing.y / camera.h, w: width / camera.w, h: height / camera.h };
    const projected = sceneProjectToView(camera.view, normalized, camera.mirrored);
    const ratio = Math.min(1, view.width * .62 / projected.w, view.height * .58 / projected.h);
    const w = projected.w * ratio, h = projected.h * ratio;
    Object.assign(art.style, {
      width: (w / view.width * 100) + '%',
      left: arClamp(projected.x + projected.w / 2 - view.left - w / 2, 6, Math.max(6, view.width - w - 6)) / view.width * 100 + '%',
      top: arClamp(projected.y + projected.h / 2 - view.top - h / 2, 6, Math.max(6, view.height - h - 6)) / view.height * 100 + '%'
    });
    if (camera.mirrored) art.classList.add('mirrored');
    art.src = paper.toDataURL();
    stage.insertBefore(art, panel);
    panel.hidden = false;
    save.disabled = false;
    save.textContent = '놀이방에 담기';
    save.onclick = async () => {
      save.disabled = true;
      try {
        await store.add({ id: adventureId(), kind: 'reality-object', label: '탐험에서 만든 그림 사물',
          dataUrl: art.src, createdAt: Date.now(), spacePosition: { x: .57, y: .68 } });
        if (sprite === art) save.textContent = '담았어요';
      } catch {
        if (sprite === art) save.disabled = false;
        showToast('그림을 이 기기에 저장하지 못했어요.');
      }
    };
  }

  stage.addEventListener('pointerdown', event => {
    if (!picking || event.isPrimary === false || event.button !== 0 || event.target.closest('button')) return;
    event.stopPropagation();
    setPicking(false);
    if (!ready()) return;
    const view = stage.getBoundingClientRect();
    const viewport = { x: view.left, y: view.top, w: view.width, h: view.height };
    const mirrored = ar.currentFacing === 'user';
    const projection = projectSceneRect(video, { x: 0, y: 0, w: 1, h: 1 }, false);
    const hits = ar.sceneObjects.map(item => ({ item, box: ar.touchObjectBox(item, viewport, performance.now(), mirrored) }))
      .filter(({ box }) => box && sceneContains(box, event.clientX, event.clientY))
      .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
    const hit = hits[0];
    const pixelScale = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    const w = canvas.width = Math.round(video.videoWidth * pixelScale);
    const h = canvas.height = Math.round(video.videoHeight * pixelScale);
    const sensorX = x => (x - projection.x) / projection.w * w;
    const sensorY = y => (y - projection.y) / projection.h * h;
    const project = box => ({
      x: sensorX(mirrored ? projection.x * 2 + projection.w - box.x - box.w : box.x),
      y: sensorY(box.y), w: box.w / projection.w * w, h: box.h / projection.h * h
    });
    const visible = sceneIntersect(project(viewport), { x: 0, y: 0, w, h });
    const seed = { x: mirrored ? w - sensorX(event.clientX) : sensorX(event.clientX), y: sensorY(event.clientY) };
    const normalized = hit?.item.flowPlacement && hit.item.flow?.rect || hit?.item.raw;
    const region = normalized ? { x: normalized.x * w, y: normalized.y * h, w: normalized.w * w, h: normalized.h * h } :
      (hit && project(hit.box));
    const productId = observedProduct(hit?.item, performance.now()) && hit.item.registered.id;
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const job = worker = new Worker('reality-worker.js');
      const generation = ar.cameraGeneration;
      button.disabled = true;
      button.textContent = '사물을 그리는 중…';
      const settle = result => {
        if (worker !== job) return;
        abort();
        if (!ready() || generation !== ar.cameraGeneration) return;
        if (result?.drawing) paint(result.drawing, view, { w, h, view: projection, mirrored });
        else showToast('사물의 전체 모양이 보이도록 비춘 뒤 다시 눌러 주세요.');
      };
      timer = setTimeout(() => settle(null), 20000);
      job.onmessage = ({ data }) => { if (!data.interim) settle(data); };
      job.onerror = () => settle(null);
      const product = productId ? { id: productId, shape: productId === 'airpods-case' ? 'case' : 'bottle' } : null;
      const hands = ar.objectHands;
      const handPoints = hands?.sourceSize === `${video.videoWidth}x${video.videoHeight}` &&
        performance.now() - hands.at < 240 ? hands.points : null;
      job.postMessage({ pixels, w, h, seed, region, visible, product, handPoints, directTouch: !region }, [pixels.buffer]);
    } catch {
      abort();
      showToast('카메라에서 그림을 만들지 못했어요. 다시 시도해 주세요.');
    }
  }, true);
}

function installExhibitionShare(image, isDrawing) {
  const button = document.getElementById('exhibition-share');
  button.hidden = !isDrawing || !image.src.startsWith('data:image/png;base64,');
  button.onclick = !button.hidden ? async () => {
    const file = new File([Uint8Array.from(atob(image.src.split(',')[1]), byte => byte.charCodeAt(0))],
      'DODI-drawing.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '내가 그린 도디 친구' });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } : null;
}
