/**
 * 아이패드 인앱 드로잉 & AR 탐험 시뮬레이터 통합 스크립트 (script.js)
 * 
 * 1. SoundFX: Web Audio API 기반 오디오 신디사이저 (은은한 글리터 차임, 2초 서스테인 마법 하프, 카메라 셔터 등)
 * 2. PolaroidStorage: LocalStorage 기반 폴라로이드 사진 데이터 관리 (FIFO 최대 16장)
 * 3. DrawingCanvas: 
 *    - 고해상도 Canvas & 애플 펜슬 필압 지원
 *    - 스마트 면 채우기(Auto-fill) 입체 볼륨 몰핑
 *    - [요구사항 1] 동물/인물 vs 사물 자동 감지 & 수동 의인화 전환 토글 지원
 * 4. ARSimulator:
 *    - 정확한 글리터 좌표 기반 캐릭터 스폰
 *    - 3.5초 동안 하단부터 선명해지며 들리는 Sticker Peel
 *    - 사물: 귀여운 눈과 팔다리 생성 / 동물·인물: 원래 그린 얼굴 유지
 *    - [요구사항 2] AR 스냅샷(사진 촬영) 기능: 카메라 배경 + 살아있는 캐릭터 + 말풍선 합성
 * 5. PolaroidAlbumUI:
 *    - [요구사항 3] 앱 내 감성 폴라로이드 앨범 갤러리 뷰/모달, 다운로드, 삭제, 상세 미리보기
 */

// ==========================================
// 1. 사운드 이펙트 신디사이저 (Web Audio API)
// ==========================================
class SoundFX {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      try { this.ctx = new AudioContext(); } catch { return; }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playDraw() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(300 + Math.random() * 80, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.012, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.05);
    } catch(e) {}
  }

  playPop() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(750, this.ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.16, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.13);
    } catch(e) {}
  }

  playBoing() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(620, this.ctx.currentTime + 0.14);
      osc.frequency.exponentialRampToValueAtTime(320, this.ctx.currentTime + 0.28);
      gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.29);
    } catch(e) {}
  }

  // 잔잔하고 은은한 글리터 크리스탈 차임
  playGlitterChime() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760 + (Math.random() - 0.5) * 80, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.025, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0005, this.ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.62);
    } catch(e) {}
  }

  // 2.0초 동안 스으으윽 차오르는 서스테인 마법 하프 사운드
  playMaterializeAura(onStart) {
    this.init();
    try {
      const notes = [440, 554.37, 659.25, 830.61, 880, 1108.73, 1318.51, 1661.22, 1760];
      const firstNote = this.ctx.currentTime;
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const start = firstNote + idx * 0.19;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.005, start);
        gain.gain.linearRampToValueAtTime(0.07, start + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 1.1);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        if (idx === 0 && onStart) {
          if (this.ctx.state === 'running') onStart();
          else {
            const context = this.ctx;
            const reportStart = () => {
              if (context.state === 'suspended' || context.state === 'interrupted') return;
              context.removeEventListener('statechange', reportStart);
              if (context.state === 'running') onStart();
            };
            context.addEventListener('statechange', reportStart);
            reportStart();
          }
        }
        osc.stop(start + 1.15);
      });
    } catch(e) {}
  }

  playSuccess() {
    this.init();
    try {
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const startTime = this.ctx.currentTime + i * 0.09;
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.14, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + 0.35);
      });
    } catch(e) {}
  }

  playShutter() {
    this.init();
    try {
      // 카메라 셔터 찰칵 기계음 사운드 합성
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(160, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(80, this.ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, this.ctx.currentTime + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.09);

      // 후반 미러 리턴 클릭
      setTimeout(() => {
        if (!this.ctx) return;
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(240, this.ctx.currentTime);
        gain2.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain2.gain.exponentialRampToValueAtTime(0.005, this.ctx.currentTime + 0.08);
        osc2.connect(gain2);
        gain2.connect(this.ctx.destination);
        osc2.start();
        osc2.stop(this.ctx.currentTime + 0.08);
      }, 70);
    } catch(e) {}
  }

  // 상호작용 원목 블록 딸깍 소리
  playWoodBlock() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800 + Math.random() * 150, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(320, this.ctx.currentTime + 0.07);
      gain.gain.setValueAtTime(0.22, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.07);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.07);
    } catch(e) {}
  }

  // 폭신폭신 쿠션 스퀴시 소리
  playSquish() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(380, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(620, this.ctx.currentTime + 0.08);
      osc.frequency.exponentialRampToValueAtTime(260, this.ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.16, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, this.ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.17);
    } catch(e) {}
  }

  // 장난감 자동차/기차 클랙슨
  playToyHorn() {
    this.init();
    try {
      [587.33, 880].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const start = this.ctx.currentTime + idx * 0.07;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.005, start + 0.12);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.12);
      });
    } catch(e) {}
  }

  // 곰돌이 인형 까르르 기쁨 소리
  playGiggle() {
    this.init();
    try {
      const pitches = [523.25, 659.25, 783.99, 1046.5];
      pitches.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const start = this.ctx.currentTime + i * 0.06;
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.1, start);
        gain.gain.exponentialRampToValueAtTime(0.002, start + 0.1);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.1);
      });
    } catch(e) {}
  }

  // 화분 잎사귀 사각사각 소리
  playRustle() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400 + Math.random() * 200, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.03, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.25);
    } catch(e) {}
  }

  // 삼각 가랜드 살랑 윈드차임 소리
  playWindChime() {
    this.init();
    try {
      [1318.51, 1567.98, 1760, 2093].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const start = this.ctx.currentTime + i * 0.05;
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.035, start);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.45);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch(e) {}
  }
}

const sfx = new SoundFX();


// ==========================================
// 2. [요구사항 3] 폴라로이드 앨범 저장소 매니저
// ==========================================
class PolaroidStorage {
  static STORAGE_KEY = 'ar_polaroid_photos_v2';
  static MAX_PHOTOS = 16;

  static getPhotos() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.warn('앨범 읽기 실패:', e);
      return [];
    }
  }

  static getPhotoById(id) {
    const photos = this.getPhotos();
    return photos.find(p => p.id === id) || null;
  }

  static addPhoto(photoItem) {
    try {
      let photos = this.getPhotos();
      photos.unshift(photoItem);
      if (photos.length > this.MAX_PHOTOS) {
        photos = photos.slice(0, this.MAX_PHOTOS);
      }
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(photos));
      return true;
    } catch (e) {
      console.warn('앨범 저장소 한도 도달, 오래된 항목 정리 후 재시도:', e);
      try {
        let photos = this.getPhotos();
        photos = photos.slice(0, Math.floor(this.MAX_PHOTOS / 2));
        photos.unshift(photoItem);
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(photos));
        return true;
      } catch (err2) {
        return false;
      }
    }
  }

  static deletePhoto(id) {
    try {
      let photos = this.getPhotos();
      photos = photos.filter(p => p.id !== id);
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(photos));
      return true;
    } catch (e) {
      return false;
    }
  }

  static clearAll() {
    try {
      localStorage.removeItem(this.STORAGE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }
}


// ==========================================
// 3. 1단계: 드로잉 캔버스 & 스마트 면 채우기 & [요구사항 1] 그림 유형 분석
// ==========================================
class DrawingCanvas {
  constructor(canvasId, containerId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.container = document.getElementById(containerId);
    this.guide = document.getElementById('canvas-guide');

    this.currentColor = '#FF385C';
    this.currentSize = 10;
    this.isEraser = false;
    this.isRainbow = false;
    this.rainbowHue = 0;

    this.hasDrawnAnything = false;
    this.history = [];
    this.maxHistory = 15;
    this.strokeCount = 0;

    // [요구사항 1] 그림 유형 관리: 'auto' | 'object' | 'creature'
    this.userSelectedType = null; // null(자동 감지 사용) 또는 'object' | 'creature'(사용자 수동 지정)
    this.detectedType = 'object';  // 자동 분석 결과

    this.initCanvasSize();
    this.bindEvents();
    this.updateDrawingTypeBadge();
  }

  initCanvasSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.round(this.canvas.clientWidth * dpr);
    const height = Math.round(this.canvas.clientHeight * dpr);
    if (!width || !height) return;
    if (this.dpr === dpr && width === this.canvas.width && height === this.canvas.height) return;
    this.input?.finish();

    // Fit from the last edited bitmap, never from an intermediate rotation frame.
    if (this.hasDrawnAnything && !this.resizeSource) {
      const source = document.createElement('canvas');
      source.width = this.canvas.width;
      source.height = this.canvas.height;
      source.getContext('2d').drawImage(this.canvas, 0, 0);
      this.resizeSource = source;
      for (const stroke of this.history) stroke.beforeResize = stroke.placement;
    }
    this.canvas.width = width;
    this.canvas.height = height;
    const source = this.resizeSource;
    if (source) {
      const scale = Math.min(width / source.width, height / source.height);
      const x = (width - source.width * scale) / 2, y = (height - source.height * scale) / 2;
      this.ctx.drawImage(source, x, y, source.width * scale, source.height * scale);
      for (const stroke of this.history) {
        const base = stroke.beforeResize;
        stroke.placement = { x: x + base.x * scale, y: y + base.y * scale, scale: base.scale * scale };
      }
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
    this.dpr = dpr;
  }

  handleResize() {
    this.initCanvasSize();
  }

  bindEvents() {
    const resize = () => this.handleResize();
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(resize);
      this.resizeObserver.observe(this.canvas);
    }

    this.input = new DodiStrokeInput(this.canvas, {
      size: () => ({ w: this.canvas.width / this.dpr, h: this.canvas.height / this.dpr }),
      start: type => this.beginStroke(type),
      paint: points => this.paintStroke(points),
      end: commit => this.endStroke(commit)
    });

    // 색상 팔레트
    document.querySelectorAll('.color-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('btn-eraser').classList.remove('active');
        this.isEraser = false;

        const color = btn.dataset.color;
        if (color === 'rainbow') {
          this.isRainbow = true;
        } else {
          this.isRainbow = false;
          this.currentColor = color;
        }
        sfx.playPop();
      });
    });

    // 브러시 크기
    document.querySelectorAll('.size-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentSize = parseInt(btn.dataset.size, 10);
        sfx.playPop();
      });
    });

    // 지우개
    const eraserBtn = document.getElementById('btn-eraser');
    eraserBtn.addEventListener('click', () => {
      this.isEraser = !this.isEraser;
      eraserBtn.classList.toggle('active', this.isEraser);
      sfx.playPop();
    });

    document.getElementById('btn-undo').addEventListener('click', () => this.undo());
    document.getElementById('btn-clear').addEventListener('click', () => this.clearAll());

    // [요구사항 1] 그림 유형 수동 전환 토글 버튼 및 뱃지 이벤트
    const typeSwitchBtn = document.getElementById('btn-toggle-drawing-type');
    const typeBadge = document.getElementById('drawing-type-badge');
    if (typeSwitchBtn) {
      typeSwitchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleDrawingType();
      });
    }
    if (typeBadge) {
      typeBadge.addEventListener('click', () => {
        this.toggleDrawingType();
      });
    }
  }

  beginStroke(type) {
    clearTimeout(this.typeTimer);
    this.stroke = {
      type, eraser: this.isEraser, rainbow: this.isRainbow, color: this.currentColor,
      size: this.currentSize, tiles: new Map(), placement: { x: 0, y: 0, scale: 1 }, lastSound: performance.now()
    };
    this.guide.style.opacity = '0';
    sfx.playDraw();
  }

  paintStroke(points) {
    const stroke = this.stroke;
    const ctx = this.ctx;
    const width = point => stroke.eraser ? stroke.size * 2.2 : Math.max(2, stroke.size *
      (stroke.type === 'pen' ? .3 + point.p * 1.4 : .6 + point.p * .8));
    // Copy untouched tiles before submitting any drawing commands for this frame.
    // Interleaved canvas copies force the renderer to consume pending drawing work.
    let last = stroke.last;
    const segments = points.map(point => {
      const previous = last || point;
      const lineWidth = (width(previous) + width(point)) / 2;
      this.preserveTiles(stroke, previous, point, lineWidth / 2 + 2);
      last = point;
      return { previous, point, lineWidth };
    });
    ctx.globalCompositeOperation = stroke.eraser ? 'destination-out' : 'source-over';
    for (const { previous, point, lineWidth } of segments) {
      ctx.beginPath();
      if (stroke.rainbow && !stroke.eraser) {
        this.rainbowHue = (this.rainbowHue + 4) % 360;
        ctx.strokeStyle = 'hsl(' + this.rainbowHue + ', 95%, 60%)';
      } else {
        ctx.strokeStyle = stroke.color;
      }
      if (previous.x === point.x && previous.y === point.y) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.arc(point.x, point.y, lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.lineWidth = lineWidth;
        ctx.moveTo(previous.x, previous.y);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }
      stroke.last = point;
    }
    if (performance.now() - stroke.lastSound >= 150) {
      stroke.lastSound = performance.now();
      sfx.playDraw();
    }
  }

  preserveTiles(stroke, a, b, padding) {
    const tileSize = 192;
    const left = Math.max(0, Math.floor((Math.min(a.x, b.x) - padding) * this.dpr / tileSize) * tileSize);
    const top = Math.max(0, Math.floor((Math.min(a.y, b.y) - padding) * this.dpr / tileSize) * tileSize);
    const right = Math.min(this.canvas.width, (Math.max(a.x, b.x) + padding) * this.dpr);
    const bottom = Math.min(this.canvas.height, (Math.max(a.y, b.y) + padding) * this.dpr);
    for (let y = top; y < bottom; y += tileSize) {
      for (let x = left; x < right; x += tileSize) {
        const key = x + ',' + y;
        if (stroke.tiles.has(key)) continue;
        const tile = document.createElement('canvas');
        tile.width = Math.min(tileSize, this.canvas.width - x);
        tile.height = Math.min(tileSize, this.canvas.height - y);
        tile.getContext('2d').drawImage(this.canvas, x, y, tile.width, tile.height, 0, 0, tile.width, tile.height);
        stroke.tiles.set(key, { x, y, tile });
      }
    }
  }

  restoreStroke(stroke) {
    this.ctx.globalCompositeOperation = 'source-over';
    const offset = stroke.placement;
    this.ctx.save();
    this.ctx.resetTransform();
    for (const { x, y, tile } of stroke.tiles.values()) {
      const left = Math.round(offset.x + x * offset.scale), top = Math.round(offset.y + y * offset.scale);
      const w = Math.round(offset.x + (x + tile.width) * offset.scale) - left;
      const h = Math.round(offset.y + (y + tile.height) * offset.scale) - top;
      this.ctx.clearRect(left, top, w, h);
      this.ctx.drawImage(tile, left, top, w, h);
    }
    this.ctx.restore();
  }

  endStroke(commit) {
    const stroke = this.stroke;
    this.stroke = null;
    if (commit) {
      this.resizeSource = null;
      this.history.push(stroke);
      if (this.history.length >= this.maxHistory) this.history.shift();
      this.strokeCount++;
      this.hasDrawnAnything = true;
      this.scheduleDrawingType();
    } else {
      this.restoreStroke(stroke);
      this.guide.style.opacity = this.hasDrawnAnything ? '0' : '1';
    }
  }

  scheduleDrawingType() {
    clearTimeout(this.typeTimer);
    if (this.userSelectedType !== null) return;
    this.typeTimer = setTimeout(() => {
      if (this.stroke || this.userSelectedType !== null) return;
      this.detectedType = this.detectDrawingType();
      this.updateDrawingTypeBadge();
    }, 220);
  }

  undo() {
    this.input.finish();
    this.resizeSource = null;
    const stroke = this.history.pop();
    if (!stroke) {
      this.clearAll(false);
      return;
    }
    this.restoreStroke(stroke);
    this.strokeCount = Math.max(0, this.strokeCount - 1);
    this.hasDrawnAnything = this.strokeCount > 0;
    this.guide.style.opacity = this.hasDrawnAnything ? '0' : '1';
    this.scheduleDrawingType();
    sfx.playPop();
  }

  clearAll(playSound = true) {
    this.input.finish(false);
    this.resizeSource = null;
    clearTimeout(this.typeTimer);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.history = [];
    this.hasDrawnAnything = false;
    this.strokeCount = 0;
    this.guide.style.opacity = '1';
    this.userSelectedType = null;
    this.detectedType = 'object';
    this.updateDrawingTypeBadge();
    if (playSound) sfx.playPop();
  }

  // ========================================================
  // [요구사항 1 핵심 알고리즘] 동물/인물 vs 무생물(사물) 자동 분석
  // ========================================================
  detectDrawingType(rawData) {
    if (!this.hasDrawnAnything) return 'object';

    const w = this.canvas.width;
    const h = this.canvas.height;
    const data = (rawData || this.ctx.getImageData(0, 0, w, h)).data;

    let minX = w, minY = h, maxX = 0, maxY = 0;
    let strokePixelCount = 0;

    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        const alpha = data[(y * w + x) * 4 + 3];
        if (alpha > 30) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          strokePixelCount++;
        }
      }
    }

    if (strokePixelCount < 12) return 'object';

    const boxW = maxX - minX;
    const boxH = maxY - minY;
    if (boxW < 20 || boxH < 20) return 'object';

    // 어린이의 얼굴/동물 그림 특징:
    // 상단 18% ~ 62% 영역에 좌우 대칭적인 눈/코/수염 등의 독립된 획 또는 내부 밀도가 존재함
    const upperYStart = Math.floor(minY + boxH * 0.18);
    const upperYEnd = Math.floor(minY + boxH * 0.62);
    const midX = minX + boxW * 0.5;

    let leftUpperCount = 0;
    let rightUpperCount = 0;

    for (let y = upperYStart; y <= upperYEnd; y += 4) {
      for (let x = Math.floor(minX + boxW * 0.14); x <= Math.floor(maxX - boxW * 0.14); x += 4) {
        const idx = (y * w + x) * 4;
        if (data[idx + 3] > 35) {
          if (x < midX - boxW * 0.08) {
            leftUpperCount++;
          } else if (x > midX + boxW * 0.08) {
            rightUpperCount++;
          }
        }
      }
    }

    const minSide = Math.min(leftUpperCount, rightUpperCount);
    const maxSide = Math.max(leftUpperCount, rightUpperCount);
    const balanceRatio = maxSide > 0 ? (minSide / maxSide) : 0;

    // 양쪽에 균형 있는 눈/얼굴 구성 요소가 감지되거나, 획 수가 많고 얼굴 부위가 찬 경우 동물/인물로 분류
    const hasBilateralEyeFeatures = (minSide >= 7 && balanceRatio > 0.38);
    const hasFaceComplexity = (this.strokeCount >= 3 && (leftUpperCount + rightUpperCount) >= 18 && balanceRatio > 0.3);

    if (hasBilateralEyeFeatures || hasFaceComplexity) {
      return 'creature';
    }
    return 'object';
  }

  getEffectiveDrawingType() {
    return this.userSelectedType !== null ? this.userSelectedType : this.detectedType;
  }

  toggleDrawingType() {
    const current = this.getEffectiveDrawingType();
    const next = current === 'object' ? 'creature' : 'object';
    this.userSelectedType = next;
    this.updateDrawingTypeBadge();
    sfx.playBoing();

    if (next === 'object') {
      showToast('✏️ 사물 모드 선택: 귀여운 눈과 팔다리가 추가돼요!');
    } else {
      showToast('🐶 동물/인물 모드 선택: 원래 그린 얼굴을 그대로 유지해요!');
    }
  }

  updateDrawingTypeBadge() {
    const badge = document.getElementById('drawing-type-badge');
    const iconEl = document.getElementById('type-icon');
    const labelEl = document.getElementById('type-label');
    if (!badge || !iconEl || !labelEl) return;

    const effective = this.getEffectiveDrawingType();
    const isManual = this.userSelectedType !== null;

    if (effective === 'creature') {
      labelEl.textContent = isManual ? '동물/인물 모드 (얼굴 유지)' : '자동 감지: 동물/인물 (얼굴 유지)';
      badge.classList.add('type-creature');
      badge.classList.remove('type-object');
    } else {
      labelEl.textContent = isManual ? '사물 모드 (눈·팔다리 생성)' : '자동 감지: 사물 (눈·팔다리 생성)';
      badge.classList.add('type-object');
      badge.classList.remove('type-creature');
    }
  }

  exportAutoFilledCharacter() {
    this.input.finish();
    clearTimeout(this.typeTimer);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const rawData = this.ctx.getImageData(0, 0, w, h);
    if (this.userSelectedType === null) {
      this.detectedType = this.detectDrawingType(rawData);
      this.updateDrawingTypeBadge();
    }
    const data = rawData.data;

    let minX = w, minY = h, maxX = 0, maxY = 0;
    let found = false;
    let sumR = 0, sumG = 0, sumB = 0, strokePixelCount = 0;

    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const idx = (y * w + x) * 4;
        const alpha = data[idx + 3];
        if (alpha > 30) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;

          sumR += data[idx];
          sumG += data[idx + 1];
          sumB += data[idx + 2];
          strokePixelCount++;
        }
      }
    }

    if (!found) return null;

    const avgR = strokePixelCount ? Math.round(sumR / strokePixelCount) : 240;
    const avgG = strokePixelCount ? Math.round(sumG / strokePixelCount) : 205;
    const avgB = strokePixelCount ? Math.round(sumB / strokePixelCount) : 175;

    // 그림 분위기에 자연스럽게 어울리는 부드러운 수채화/파스텔 톤 (색칠 안 된 빈 영역에만 채움)
    const bodyFillR = Math.min(252, Math.round(avgR * 0.28 + 250 * 0.72));
    const bodyFillG = Math.min(250, Math.round(avgG * 0.28 + 245 * 0.72));
    const bodyFillB = Math.min(246, Math.round(avgB * 0.28 + 236 * 0.72));

    const padding = Math.round(16 * this.dpr);
    minX = Math.max(0, minX - padding);
    minY = Math.max(0, minY - padding);
    maxX = Math.min(w, maxX + padding);
    maxY = Math.min(h, maxY + padding);

    const cropW = maxX - minX;
    const cropH = maxY - minY;

    const croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = cropW;
    croppedCanvas.height = cropH;
    const cropCtx = croppedCanvas.getContext('2d');
    cropCtx.drawImage(this.canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

    const cropImgData = cropCtx.getImageData(0, 0, cropW, cropH);
    const cData = cropImgData.data;

    // 모폴로지 팽창 갭 메우기 (외부 배경만 정확히 분리하기 위함)
    const grid = new Uint8Array(cropW * cropH);
    const strokeThreshold = 32;
    const gapRadius = Math.max(2, Math.round(3 * this.dpr));

    for (let y = 0; y < cropH; y++) {
      for (let x = 0; x < cropW; x++) {
        if (cData[(y * cropW + x) * 4 + 3] > strokeThreshold) {
          for (let dy = -gapRadius; dy <= gapRadius; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= cropH) continue;
            for (let dx = -gapRadius; dx <= gapRadius; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= cropW) continue;
              grid[ny * cropW + nx] = 1;
            }
          }
        }
      }
    }

    // 외곽 BFS 플러드필 (불필요한 외부 배경만 투명하게 유지)
    const queue = [];
    for (let x = 0; x < cropW; x++) {
      if (grid[x] === 0) { grid[x] = 2; queue.push(x, 0); }
      const bottomIdx = (cropH - 1) * cropW + x;
      if (grid[bottomIdx] === 0) { grid[bottomIdx] = 2; queue.push(x, cropH - 1); }
    }
    for (let y = 0; y < cropH; y++) {
      const leftIdx = y * cropW;
      if (grid[leftIdx] === 0) { grid[leftIdx] = 2; queue.push(0, y); }
      const rightIdx = y * cropW + (cropW - 1);
      if (grid[rightIdx] === 0) { grid[rightIdx] = 2; queue.push(cropW - 1, y); }
    }

    let head = 0;
    while (head < queue.length) {
      const qx = queue[head++];
      const qy = queue[head++];

      const neighbors = [
        [qx + 1, qy], [qx - 1, qy],
        [qx, qy + 1], [qx, qy - 1]
      ];

      for (let i = 0; i < 4; i++) {
        const nx = neighbors[i][0];
        const ny = neighbors[i][1];
        if (nx >= 0 && nx < cropW && ny >= 0 && ny < cropH) {
          const nIdx = ny * cropW + nx;
          if (grid[nIdx] === 0) {
            grid[nIdx] = 2;
            queue.push(nx, ny);
          }
        }
      }
    }

    // 형태 분석 (표정 위치 & 팔다리 어울림 여부 판단)
    let interiorCount = 0;
    let upperSumX = 0, upperSumY = 0, upperCount = 0;
    for (let y = 0; y < cropH; y += 2) {
      for (let x = 0; x < cropW; x += 2) {
        const i = y * cropW + x;
        if (grid[i] !== 2) {
          interiorCount++;
          if (y >= cropH * 0.18 && y <= cropH * 0.56) {
            upperSumX += x;
            upperSumY += y;
            upperCount++;
          }
        }
      }
    }

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = cropW;
    finalCanvas.height = cropH;
    const finalCtx = finalCanvas.getContext('2d');

    // [Layer 1] 색칠되지 않은 내부 빈 공간만 자연스럽게 채움 (이미 칠한 색상은 100% 보존, 플라스틱 광택/흰색 테두리 없음)
    const fillCanvas = document.createElement('canvas');
    fillCanvas.width = cropW;
    fillCanvas.height = cropH;
    const fillCtx = fillCanvas.getContext('2d');
    const fillImgData = fillCtx.createImageData(cropW, cropH);
    const fData = fillImgData.data;

    for (let i = 0; i < cropW * cropH; i++) {
      if (grid[i] !== 2) {
        const pIdx = i * 4;
        // 이미 아이가 색칠한 불투명 픽셀은 덮지 않고, 비어있는 내부 영역만 부드러운 색으로 채움
        if (cData[pIdx + 3] < 40) {
          const x = i % cropW;
          const y = Math.floor(i / cropW);
          // 수채화/크레용 느낌의 아주 미세한 종이 질감 변화
          const paperGrain = (((x * 17 + y * 31) % 11) - 5) * 1.4;
          fData[pIdx] = Math.max(0, Math.min(255, bodyFillR + paperGrain));
          fData[pIdx + 1] = Math.max(0, Math.min(255, bodyFillG + paperGrain));
          fData[pIdx + 2] = Math.max(0, Math.min(255, bodyFillB + paperGrain));
          fData[pIdx + 3] = 228;
        }
      }
    }
    fillCtx.putImageData(fillImgData, 0, 0);

    // [Layer 2] 비어있던 내부 채움 위에 아이가 직접 그린 선과 색상 원본을 그대로 결합
    finalCtx.drawImage(fillCanvas, 0, 0);
    finalCtx.drawImage(croppedCanvas, 0, 0);

    const drawingType = this.getEffectiveDrawingType();
    const aspectRatio = cropW / Math.max(1, cropH);
    const faceCenterXRatio = upperCount > 0 ? Math.max(0.3, Math.min(0.7, (upperSumX / upperCount) / cropW)) : 0.5;
    const faceCenterYRatio = upperCount > 0 ? Math.max(0.24, Math.min(0.55, (upperSumY / upperCount) / cropH)) : 0.36;

    // 사물 형태에 따라 팔다리 어울림 판단 (가로로 넓은 자동차/구름 등은 팔다리 생략, 직립형 사물은 자연스럽게 추가)
    const allowArms = drawingType === 'object' && aspectRatio < 1.55 && interiorCount > 180;
    const allowLegs = drawingType === 'object' && aspectRatio > 0.45 && aspectRatio < 1.5 && interiorCount > 240;

    return {
      dataUrl: finalCanvas.toDataURL('image/png'),
      drawingType,
      shapeMetrics: {
        cropW,
        cropH,
        aspectRatio,
        faceCenterXRatio,
        faceCenterYRatio,
        allowArms,
        allowLegs
      }
    };
  }
}


// ==========================================
// 4. 2 & 3단계: AR 탐험 시뮬레이터 엔진
// ==========================================
function arCharacterFit(object, width, height, area = width * height) {
  const objectArea = object.area ?? object.w * object.h;
  return Math.min(object.w / width, object.h / height, Math.sqrt(objectArea / area));
}

function arSmoothCharacterFit(previous, desired, limit, elapsed) {
  if (previous == null) return Math.min(desired, limit);
  if (previous > limit) return limit;
  if (Math.abs(desired - previous) < previous * 0.025) return previous;
  return Math.min(limit, previous + (desired - previous) * (1 - Math.exp(-5 * elapsed)));
}

function arDrawingBounds(img) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = img.naturalWidth;
  const height = canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d');
  context.drawImage(img, 0, 0);
  return arAlphaBounds(context, width, height) || { x: 0, y: 0, w: width, h: height, area: width * height };
}

function arAlphaBounds(context, width, height) {
  const { data } = context.getImageData(0, 0, width, height);
  let left = width, top = height, right = 0, bottom = 0, area = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
      area++;
    }
  }
  return area ? { x: left, y: top, w: right - left, h: bottom - top, area } : null;
}

class ARSimulator {
  constructor() {
    this.arView = document.getElementById('ar-view');
    this.arStage = document.getElementById('ar-stage');
    this.drawingView = document.getElementById('drawing-view');
    this.cameraFeed = document.getElementById('camera-feed');
    this.virtualRoomBg = document.getElementById('virtual-room-bg');
    this.statusText = document.getElementById('camera-status-text');

    this.exploreHud = document.getElementById('ar-explore-hud');
    this.hintGlitter = document.getElementById('ar-hint-glitter');
    this.bloomHalo = document.getElementById('ar-bloom-halo');

    this.characterEl = document.getElementById('ar-character');
    this.characterImg = document.getElementById('character-img');
    this.speechEl = document.getElementById('character-speech');
    this.faceOverlay = document.getElementById('character-face');
    this.limbs = {
      armLeft: document.getElementById('limb-arm-left'),
      armRight: document.getElementById('limb-arm-right'),
      legLeft: document.getElementById('limb-leg-left'),
      legRight: document.getElementById('limb-leg-right')
    };

    this.stream = null;
    this.useCamera = true; // [아이패드 실제 카메라 우선] 후면 카메라로 실제 방 안 공간 비추기
    this.drawingType = 'object'; // 'object' | 'creature'
    this.faceIndex = 0;
    this.faces = ['cute', 'cool', 'surprised', 'raw'];

    this.mode = 'HINT_SEARCHING';
    this.hintPos = { x: 0, y: 0 };
    this.charPos = { x: 0, y: 0 };
    this.charVel = { x: 0, y: 0 };
    this.touchMove = null;
    this.lastTouchMove = null;
    this.charScale = 1;
    this.charFacing = 1; // 1: 오른쪽 봄, -1: 왼쪽 봄 (걷는 방향 플립)
    this.isDragging = false;
    this.isSpawning = false; // 등장 중 물리 루프 위치 덮어쓰기 방지
    this.dragOffset = { x: 0, y: 0 };
    this.speechTimer = null;
    this.autoBehaviorTimer = null;
    this.motionTimeout = null;
    this.bodyWrapper = document.getElementById('character-body-wrapper');
    this.drawingBoundsMarker = document.createElement('span');
    this.drawingBoundsMarker.style.cssText = 'position:absolute;pointer-events:none';
    this.bodyWrapper.append(this.drawingBoundsMarker);
    this.rigGeneration = 0;
    this.characterMesh = null;

    // [공간 AR 기능 - 자이로스코프 공간 패럴랙스 & 핀치 줌]
    this.deviceParallax = { x: 0, y: 0 };
    this.parallaxTarget = { x: 0, y: 0 };
    this.visitVelocity = { x: 0, y: 0 };
    this.initialGamma = null;
    this.initialBeta = null;
    this.hasOrientationPermission = false;
    this.pinchStartDistance = null;
    this.initialScaleOnPinch = 1;

    // [신규] 영상통화 스타일 작은 전면 카메라 창 (Picture-in-Picture)
    this.pipCard = document.getElementById('ar-pip-window');
    this.pipVideo = document.getElementById('pip-video');
    this.pipFallback = document.getElementById('pip-fallback-view');
    this.pipTitleText = document.getElementById('pip-title-text');
    this.pipLiveDot = document.getElementById('pip-live-dot');
    this.pipRestoreBtn = document.getElementById('btn-pip-restore');
    this.pipStream = null;
    this.isDualCameraActive = false;
    this.isPipMinimized = false;
    this.currentFacing = 'environment'; // 'environment' (후면) | 'user' (전면)
    this.pipPos = { x: 24, y: 76 };
    this.isPipDragging = false;

    // [신규] MediaPipe 실시간 손동작 인식 프로퍼티
    this.gestureHudBadge = document.getElementById('gesture-hud-badge');
    this.gestureHudIcon = document.getElementById('gesture-hud-icon');
    this.gestureHudText = document.getElementById('gesture-hud-text');
    this.hands = null;
    this.handFrame = document.createElement('canvas');
    this.isHandsReady = false;
    this.isHandProcessing = false;
    this.handLoopTimer = null;
    this.gestureGate = new ARGestureGate();
    this.gestureCooldownUntil = 0;
    this.activeGesture = null;

    this.peelCanvas = document.getElementById('peel-reveal-canvas');
    this.peelAnimId = null;
    this.shapeMetrics = null;
    this.scene = new ARSceneRecognition();
    const prepareScene = () => this.scene.prepare();
    if ('requestIdleCallback' in window) requestIdleCallback(prepareScene, { timeout: 900 });
    else setTimeout(prepareScene, 0);
    this.depth = new ARRelativeDepth();
    this.contactShadow = document.getElementById('ar-contact-shadow');
    this.sceneObjects = [];
    this.describedObjects = new Set();
    this.objectExploration = new ARObjectExploration();
    this.carriedObject = new ARCarriedObject();
    this.renderRate = new ARSampleRate();
    this.handRate = new ARSampleRate();
    this.carryRate = new ARSampleRate();
    this.visitedObjects = new Set();
    this.cameraGeneration = 0;
    this.cameraReady = false;
    this.exploreText = document.getElementById('explore-hud-text');
    this.reselectHint = document.createElement('button');
    this.reselectHint.type = 'button';
    this.reselectHint.className = 'ar-reselect-hint';
    this.reselectHint.textContent = '다른 사물 찾기';
    this.reselectHint.hidden = true;
    this.reselectHint.addEventListener('click', () => {
      this.hintId = null;
      this.paintHint(null, null, true);
      this.hintStatus = { state: 'ended', reason: 'reselect' };
      this.reselectHint.hidden = true;
    });
    this.exploreHud.append(this.reselectHint);
    {
      const enabled = new URLSearchParams(location.search).get('arDebug') === '1';
      this.debugOverlay = document.createElement('div');
      this.debugOverlay.className = 'ar-debug-overlay';
      this.debugOverlay.setAttribute('aria-hidden', 'true');
      this.debugOverlay.hidden = !enabled;
      this.debugMarks = Object.fromEntries(['object', 'hint', 'origin', 'actor', 'roi', 'palm', 'carried'].map(name => {
        const mark = document.createElement('div');
        mark.className = 'ar-debug-' + name;
        mark.hidden = true;
        this.debugOverlay.append(mark);
        return [name, mark];
      }));
      this.arDebug = document.createElement('pre');
      this.arDebug.className = 'ar-debug';
      this.arDebug.setAttribute('aria-hidden', 'true');
      this.arDebug.hidden = !enabled;
      const classes = document.createElement('details');
      classes.className = 'ar-debug-classes';
      classes.hidden = !enabled;
      const summary = document.createElement('summary');
      summary.textContent = 'COCO 80 클래스';
      const classList = document.createElement('div');
      classList.textContent = SCENE_COCO_CLASSES.join(', ');
      classes.append(summary, classList);
      this.debugPaths = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.debugOverlay.append(this.debugPaths);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ar-debug-toggle';
      toggle.hidden = !enabled;
      toggle.textContent = 'AR 디버그';
      toggle.setAttribute('aria-pressed', String(enabled));
      toggle.addEventListener('click', () => {
        this.arDebug.hidden = this.debugOverlay.hidden = !this.arDebug.hidden;
        classes.hidden = this.arDebug.hidden;
        toggle.setAttribute('aria-pressed', String(!this.arDebug.hidden));
      });
      this.arView.append(this.debugOverlay, this.arDebug, classes, toggle);
    }

    this.bindEvents();
    this.bindPipInteractions();
    this.bindPlayroomInteractions();
    this.bindSpatialPinchAndTap();
    this.bindEyeGaze();
    this.startPhysicsLoop();
  }

  bindEvents() {
    // 상단 툴바 카메라 전환 버튼
    const btnToggleCam = document.getElementById('btn-toggle-cam');
    if (btnToggleCam) {
      btnToggleCam.addEventListener('click', () => {
        this.switchCamera();
      });
    }

    document.getElementById('btn-switch-bg').addEventListener('click', () => {
      this.toggleBackgroundMode();
      sfx.playPop();
    });

    document.getElementById('btn-back-drawing').addEventListener('click', () => {
      this.closeAR();
      sfx.playPop();
    });

    document.getElementById('btn-toggle-face').addEventListener('click', () => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
      this.cycleFace();
      sfx.playBoing();
    });

    // [신규] 손동작 대체 실행 툴바 버튼 연결 (손 흔들기 / 하트 / 점프 / 잠자기)
    const bindActionBtn = (id, fn) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
          this.stopTouchMove();
          fn();
        });
      }
    };

    bindActionBtn('btn-action-wave', () => this.triggerGestureReaction('HAND_WAVE', true));
    bindActionBtn('btn-action-walk', () => this.startWalkingMotion());
    bindActionBtn('btn-action-heart', () => this.triggerGestureReaction('HAND_HEART', true));
    bindActionBtn('btn-action-jump', () => this.triggerGestureReaction('OPEN_PALM', true));
    bindActionBtn('btn-action-sleep', () => this.triggerGestureReaction('CLOSED_FIST', true));

    // [요구사항 2] AR 스냅샷(사진 촬영) 버튼 연결
    document.getElementById('btn-take-photo').addEventListener('click', () => {
      if (this.adventureBook && this.useCamera) {
        if (!this.cameraReady || !this.peelCompleted || this.isSpawning) {
          showToast('친구가 다 나타나면 함께 사진을 찍어 보세요.');
          return;
        }
        this.playSnapshotFeedback();
        this.adventureBook.previewCapture(this, this.adventureCharacter, dataUrl => this.saveSnapshot(dataUrl, false));
      } else {
        this.takeSnapshot();
      }
    });

    this.arView.addEventListener('pointerdown', event => {
      this.requestOrientationPermissionOnce();
      if (event.target.closest('button, #ar-pip-window')) return;
      if (this.isSpawning && this.spawnTiming && sceneContains(this.spawnTiming.surface, event.clientX, event.clientY)) {
        this.spawnTiming.blocked++;
        return;
      }
      if (this.mode === 'CHARACTER_ACTIVE') {
        if (event.isPrimary !== false && event.button === 0 &&
            !event.target.closest('#ar-character, .interactive-toy, .ar-header, input, select, a, [role="button"], dialog')) {
          this.beginTouchMove(event.clientX, event.clientY);
        }
        return;
      }
      if (this.mode !== 'HINT_SEARCHING') return;
      const hint = this.visibleHint;
      const stage = this.arStage.getBoundingClientRect();
      const now = performance.now();
      if (!hint || hint.id !== this.hintId || !this.cameraReady || stage.width !== this.cameraViewport?.w ||
          stage.height !== this.cameraViewport?.h || stage.left !== this.cameraViewport?.x ||
          stage.top !== this.cameraViewport?.y || !(hint.liveUntil == null ? this.isCurrentPlacement(hint, now) :
            hint.liveUntil >= now && hint.sourceWidth === this.cameraFeed.videoWidth &&
              hint.sourceHeight === this.cameraFeed.videoHeight)) return;
      if (!sceneContains(hint.box, event.clientX, event.clientY) ||
          (hint.cells && !hint.cells.some(cell => sceneContains(cell, event.clientX, event.clientY)))) return;
      this.triggerCharacterSpawn(hint.box, hint);
    });
    this.arView.addEventListener('click', () => this.enableObjectSpeech(), true);

    this.bindCharacterInteraction();
  }

  // [아이패드 공간 AR 대안 1 & 2: 기기 센서 패럴랙스 + 핀치 줌 + 바닥 탭 이동]
  requestOrientationPermissionOnce() {
    if (this.hasOrientationPermission) return;
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission()
        .then(permissionState => {
          if (permissionState === 'granted') {
            this.hasOrientationPermission = true;
            this.initOrientationListener();
          }
        })
        .catch(err => console.log('Orientation permission error:', err));
    } else if (typeof window !== 'undefined' && 'ondeviceorientation' in window) {
      this.hasOrientationPermission = true;
      this.initOrientationListener();
    }
  }

  initOrientationListener() {
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma === null || e.beta === null) return;
      if (this.initialGamma === null) {
        this.initialGamma = e.gamma;
        this.initialBeta = e.beta;
      }
      // 아이패드 기울기 변화량에 반대로 캐릭터 위치 오프셋 부여 (원근감 공간 고정)
      const deltaGamma = e.gamma - this.initialGamma;
      const deltaBeta = e.beta - this.initialBeta;

      // 부드러운 패럴랙스 감도 (최대 50px 범위)
      this.parallaxTarget.x = Math.max(-50, Math.min(50, -deltaGamma * 1.8));
      this.parallaxTarget.y = Math.max(-50, Math.min(50, -deltaBeta * 1.8));
    }, true);
  }

  // [공간 AR 대안 3: 바닥 터치 공간 배치 & 핀치 투 줌 크기 조절]
  bindSpatialPinchAndTap() {
    const stage = document.getElementById('ar-stage');
    if (!stage) return;

    stage.addEventListener('touchstart', (e) => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
      if (e.touches.length === 2) {
        this.stopTouchMove();
        this.leaveGround();
        // 두 손가락 핀치 제스처 시작
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pinchStartDistance = Math.hypot(dx, dy);
        this.initialScaleOnPinch = this.charScale;
      }
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && this.pinchStartDistance) {
        // 두 손가락 핀치 줌으로 캐릭터 원근감 크기 조절
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const currentDist = Math.hypot(dx, dy);
        const factor = currentDist / this.pinchStartDistance;
        this.charScale = Math.max(0.4, Math.min(2.4, this.initialScaleOnPinch * factor));
        this.updateCharacterTransform();
      }
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) {
        this.pinchStartDistance = null;
      }
    }, { passive: true });

    // 바닥 빈 공간 탭 시 캐릭터가 그 공간 위치로 이동 (Tap-to-Place)
    stage.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning || this.isDragging) return;
      if (this.useCamera && this.currentFacing === 'environment') return;
      if (e.target.closest('#ar-character') || e.target.closest('.interactive-toy') || e.target.closest('button') || e.target.closest('#ar-pip-window') || e.target.closest('#btn-pip-restore')) return;

      this.interruptSceneVisit();
      this.leaveGround();
      const targetX = e.clientX;
      const targetY = e.clientY;
      const dx = targetX - this.charPos.x;

      this.charFacing = dx >= 0 ? 1 : -1;
      this.charVel.x = (targetX - this.charPos.x) * 0.12;
      this.charVel.y = (targetY - this.charPos.y) * 0.12;

      this.spawnCelebrationStars(targetX, targetY, 4);
      sfx.playPop();

      const walkMsg = ['저기로 쫑쫑 걸어갈게요! 🏃', '여기 바닥에 자리 잡았어요! 🎈', '새로운 위치로 퐁! ✨'];
      this.showCharacterSpeech(walkMsg[Math.floor(Math.random() * walkMsg.length)]);
    });
  }

  // [상호작용 요소 추가] 놀이방 배경 곳곳의 사물 터치 인터랙션
  bindPlayroomInteractions() {
    const triggerToy = (el, animClass, sfxFn, emojis, toastMsg) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!this.useCamera && this.mode === 'HINT_SEARCHING' && !this.isSpawning) {
          const rect = el.getBoundingClientRect();
          this.triggerCharacterSpawn({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
          return;
        }
        el.classList.remove(animClass);
        void el.offsetWidth;
        el.classList.add(animClass);
        sfxFn();

        const rect = el.getBoundingClientRect();
        this.spawnToyParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, emojis);

        if (this.mode === 'CHARACTER_ACTIVE' && this.characterEl.style.display !== 'none') {
          this.showCharacterSpeech(toastMsg);
        } else {
          showToast(toastMsg);
        }
      });
    };

    triggerToy(document.getElementById('toy-blocks'), 'anim-wobble', () => sfx.playWoodBlock(), ['🪵', '⭐', '✨', '🔺', '🟨'], '와르르! 원목 블록 탑이 흔들려요! 🪵');
    triggerToy(document.getElementById('toy-cushion'), 'anim-squish', () => sfx.playSquish(), ['☁️', '💖', '✨', '🌸', '🤍'], '폭신폭신~ 구름 쿠션이 말랑해요! ☁️');
    triggerToy(document.getElementById('toy-car'), 'anim-roll', () => sfx.playToyHorn(), ['🚗', '💨', '⭐', '🎉'], '부릉부릉! 장난감 자동차가 달려요! 🚗');
    triggerToy(document.getElementById('toy-teddy'), 'anim-bounce', () => sfx.playGiggle(), ['🧸', '💖', '⭐', '🎈'], '안녕! 나랑 같이 놀자~ 🧸');
    triggerToy(document.getElementById('toy-plant'), 'anim-shake', () => sfx.playRustle(), ['🌿', '🌱', '💧', '✨'], '초록 잎사귀가 살랑살랑 흔들려요! 🌿');
    triggerToy(document.getElementById('item-garland'), 'anim-sway', () => sfx.playWindChime(), ['✨', '🌟', '💛', '💫'], '알록달록 가랜드가 바람에 살랑살랑~ 🎐');
    triggerToy(document.getElementById('item-window'), 'anim-wobble', () => sfx.playSuccess(), ['☀️', '☁️', '🕊️', '✨'], '따스한 햇살이 방 안을 비춰요! ☀️');
    triggerToy(document.getElementById('item-wall-art'), 'anim-wobble', () => sfx.playPop(), ['🌈', '🎨', '✨', '💖'], '내가 좋아하는 무지개 액자에요! 🌈');
  }

  spawnToyParticles(x, y, emojis = ['⭐', '✨', '💖'], count = 8) {
    const stage = document.getElementById('ar-stage');
    if (!stage) return;
    for (let i = 0; i < count; i++) {
      const star = document.createElement('div');
      star.className = 'floating-star';
      star.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      star.style.left = `${x}px`;
      star.style.top = `${y}px`;

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const distance = 40 + Math.random() * 60;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance;

      star.style.setProperty('--tx', `${tx}px`);
      star.style.setProperty('--ty', `${ty}px`);

      stage.appendChild(star);
      setTimeout(() => star.remove(), 1100);
    }
  }

  // ========================================================
  // 영상통화 PiP 창 드래그 & 최소화/복원 & 카메라 전환
  // ========================================================
  bindPipInteractions() {
    if (!this.pipCard) return;

    let startX = 0, startY = 0;
    let initialLeft = 24, initialTop = 76;

    const onPointerDown = (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();

      this.isPipDragging = true;
      this.pipCard.classList.add('dragging');

      const rect = this.pipCard.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
      startX = e.clientX;
      startY = e.clientY;

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp, { passive: false });
      window.addEventListener('pointercancel', onPointerUp, { passive: false });
    };

    const onPointerMove = (e) => {
      if (!this.isPipDragging) return;
      e.preventDefault();
      e.stopPropagation();

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const cardW = this.pipCard.offsetWidth;
      const cardH = this.pipCard.offsetHeight;
      const minX = 12;
      const maxX = window.innerWidth - cardW - 12;
      const minY = 54;
      const maxY = window.innerHeight - cardH - 64;

      const newLeft = Math.max(minX, Math.min(maxX, initialLeft + dx));
      const newTop = Math.max(minY, Math.min(maxY, initialTop + dy));

      this.pipPos.x = newLeft;
      this.pipPos.y = newTop;
      this.pipCard.style.left = `${newLeft}px`;
      this.pipCard.style.top = `${newTop}px`;
    };

    const onPointerUp = () => {
      if (!this.isPipDragging) return;
      this.isPipDragging = false;
      this.pipCard.classList.remove('dragging');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    this.pipCard.addEventListener('pointerdown', onPointerDown);

    const btnMinimize = document.getElementById('btn-pip-minimize');
    if (btnMinimize) {
      btnMinimize.addEventListener('click', (e) => {
        e.stopPropagation();
        this.minimizePip();
      });
    }

    if (this.pipRestoreBtn) {
      this.pipRestoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.restorePip();
      });
    }

    const btnPipSwitch = document.getElementById('btn-pip-switch-cam');
    if (btnPipSwitch) {
      btnPipSwitch.addEventListener('click', (e) => {
        e.stopPropagation();
        this.switchCamera();
      });
    }

    const btnPipSwapNow = document.getElementById('btn-pip-swap-now');
    if (btnPipSwapNow) {
      btnPipSwapNow.addEventListener('click', (e) => {
        e.stopPropagation();
        this.switchCamera();
      });
    }
  }

  minimizePip() {
    this.isPipMinimized = true;
    if (this.pipCard) this.pipCard.classList.add('minimized');
    if (this.pipRestoreBtn) this.pipRestoreBtn.classList.remove('hidden');
    sfx.playPop();
    showToast('내 얼굴 창을 접었어요. 👤 버튼을 눌러 다시 열 수 있어요!');
  }

  restorePip() {
    this.isPipMinimized = false;
    if (this.pipCard) this.pipCard.classList.remove('minimized');
    if (this.pipRestoreBtn) this.pipRestoreBtn.classList.add('hidden');
    sfx.playPop();
  }

  async switchCamera() {
    if (this.cameraOpening) return;
    sfx.playPop();
    const nextFacing = this.currentFacing === 'environment' ? 'user' : 'environment';
    await this.startCamera(nextFacing);
  }

  usesSingleCamera() {
    return /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  releaseCameraStreams() {
    this.isDualCameraActive = false;
    this.pipStream?.getTracks().forEach(track => track.stop());
    this.stream?.getTracks().forEach(track => track.stop());
    this.pipStream = null;
    this.stream = null;
    if (this.pipVideo) this.pipVideo.srcObject = null;
    this.cameraFeed.srcObject = null;
  }

  playCameraPreview(video, stream) {
    const track = stream.getVideoTracks()[0];
    if (!track) return Promise.reject(new Error('No video track'));
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', 'true');
    video.srcObject = stream;

    return new Promise((resolve, reject) => {
      const finish = error => {
        clearTimeout(timeout);
        video.removeEventListener('loadeddata', checkFrame);
        video.removeEventListener('playing', checkFrame);
        track.removeEventListener('unmute', checkFrame);
        track.removeEventListener('ended', onEnded);
        if (error) reject(error);
        else resolve();
      };
      const checkFrame = () => {
        if (video.srcObject === stream && !video.paused && video.readyState >= 2 &&
            video.videoWidth > 0 && track.readyState === 'live' && !track.muted) finish();
      };
      const onEnded = () => finish(new DOMException('Camera track ended before preview', 'NotReadableError'));
      const timeout = setTimeout(() => finish(new DOMException('Camera preview did not receive a frame', 'TimeoutError')), 3500);
      video.addEventListener('loadeddata', checkFrame);
      video.addEventListener('playing', checkFrame);
      track.addEventListener('unmute', checkFrame);
      track.addEventListener('ended', onEnded);
      video.play().then(checkFrame, finish);
    });
  }

  async startCamera(facingMode = 'environment', mainOnly = false) {
    this.realityObservation?.finish();
    const generation = ++this.cameraGeneration;
    this.cameraOpening = generation;
    this.cameraReady = false;
    this.releaseCameraStreams();
    this.currentFacing = facingMode;
    this.setupPipFallback();
    this.stopHandDetectionLoop();
    this.scene.reset();
    this.resetSpatialScene();
    this.hintTiming = null;
    this.hintStatus = { state: 'waiting', reason: 'camera reset' };
    this.sceneObjects = [];
    this.hintId = null;
    this.cameraSourceKey = null;
    this.paintHint(null);
    try {
      const isRear = facingMode === 'environment';
      this.statusText.textContent = isRear
        ? '후면 카메라 연결 중... 📷'
        : '전면 셀카 카메라 연결 중... 🤳';

      const singleCamera = mainOnly || this.usesSingleCamera();
      const constraints = {
        video: {
          facingMode: singleCamera && !isRear ? { exact: facingMode } : { ideal: facingMode },
          width: { ideal: isRear ? 1920 : 1280 },
          height: { ideal: isRear ? 1080 : 720 }
        },
        audio: false
      };

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('카메라 API를 사용할 수 없습니다. (HTTPS 또는 localhost 접속 필요)');
      }

      const openPreview = async () => {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (generation !== this.cameraGeneration) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        this.stream = stream;
        await this.playCameraPreview(this.cameraFeed, stream);
      };
      try {
        await openPreview();
      } catch (error) {
        if (generation !== this.cameraGeneration) return;
        if (!singleCamera || !['AbortError', 'NotReadableError', 'TimeoutError'].includes(error.name)) throw error;
        this.releaseCameraStreams();
        await openPreview();
      }
      if (generation !== this.cameraGeneration) return;

      this.useCamera = true;
      this.cameraReady = true;
      this.cameraFeed.style.opacity = '1';
      this.virtualRoomBg.classList.remove('active');
      this.statusText.textContent = isRear
        ? 'AR 실제 방 공간 (후면) 📷'
        : 'AR 내 얼굴 셀카 공간 (전면) 🤳';

      this.cameraFeed.style.transform = isRear
        ? 'none'
        : 'scaleX(-1)';

      showToast(isRear
        ? '📷 실제 후면 카메라가 켜졌어요! 주변 공간을 비춰보세요.'
        : '🤳 전면 카메라가 켜졌어요! 손동작을 보여주세요.');

      if (this.mode === 'HINT_SEARCHING') this.arView.dataset.phase = 'seek';
      this.startSceneSampling(generation);
      this.initHandTracking();
      await this.startPipCamera(generation, singleCamera);
    } catch (err) {
      if (generation !== this.cameraGeneration) return;
      console.warn('카메라 사용 불가, 가상 룸으로 전환:', err);
      this.fallbackToVirtualRoom();
      if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        showToast('⚠️ 카메라는 보안상 HTTPS(https://...) 또는 localhost 접속에서만 켜집니다!');
      } else {
        showToast('🧸 카메라 영상을 받을 수 없어 가상 놀이방을 열었어요. 카메라를 다시 눌러 보세요.');
      }
    } finally {
      if (this.cameraOpening === generation) this.cameraOpening = null;
    }
  }

  startSceneSampling(generation) {
    clearTimeout(this.sceneSampleTimer);
    const sample = () => {
      if (generation !== this.cameraGeneration || !this.cameraReady || !this.useCamera) return;
      const seek = this.mode === 'HINT_SEARCHING';
      const focus = seek || this.isSpawning ? this.hintId :
        this.touchMove?.targetId ?? this.realityObservation?.target?.id ?? this.carriedObject.lock?.sourceId ??
        this.sceneVisit ?? this.observedObject ??
        this.followedObject?.id ?? this.revealFit?.id;
      this.scene.sample(this.cameraFeed, performance.now(), focus, this.objectHands, seek || this.isSpawning || this.peelCompleted, this.isHandProcessing);
      this.sceneSampleTimer = setTimeout(sample, 28);
    };
    this.sceneSampleTimer = setTimeout(sample, 0);
  }

  async startPipCamera(generation, singleCamera) {
    if (!this.pipCard) return;

    this.pipCard.style.display = 'flex';
    if (!this.isPipMinimized) {
      this.pipCard.classList.remove('minimized');
      if (this.pipRestoreBtn) this.pipRestoreBtn.classList.add('hidden');
    }

    // iPadOS can mute the main track as soon as a second camera is requested.
    this.setupPipFallback();
    if (singleCamera) return;

    const pipTargetFacing = this.currentFacing === 'environment' ? 'user' : 'environment';
    const isUserFacing = pipTargetFacing === 'user';
    if (this.pipTitleText) {
      this.pipTitleText.textContent = isUserFacing ? '내 얼굴 (전면)' : '방 공간 (후면)';
    }

    let candidate;
    try {
      const pipConstraints = {
        video: {
          facingMode: { ideal: pipTargetFacing },
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      };

      candidate = await navigator.mediaDevices.getUserMedia(pipConstraints);
      if (generation !== this.cameraGeneration) {
        candidate.getTracks().forEach(track => track.stop());
        return;
      }
      this.pipStream = candidate;
      const mainTrack = this.stream && this.stream.getVideoTracks()[0];
      if (!mainTrack || mainTrack.readyState !== 'live' || mainTrack.muted) {
        throw new Error('Second camera interrupted the main preview');
      }

      // A single physical webcam can satisfy both ideal-facing requests.
      const mainDeviceId = mainTrack.getSettings?.().deviceId;
      const pipDeviceId = candidate.getVideoTracks()[0]?.getSettings?.().deviceId;
      if (mainDeviceId && mainDeviceId === pipDeviceId) {
        candidate.getTracks().forEach(track => track.stop());
        this.pipStream = null;
        this.setupPipFallback();
        return;
      }

      this.pipVideo.style.display = 'block';
      await this.playCameraPreview(this.pipVideo, candidate);
      if (generation !== this.cameraGeneration) return;
      if (mainTrack.readyState !== 'live' || mainTrack.muted) {
        throw new Error('Second camera interrupted the main preview');
      }
      if (this.pipFallback) this.pipFallback.classList.add('hidden');
      if (this.pipLiveDot) this.pipLiveDot.classList.remove('standby');
      this.isDualCameraActive = true;
      if (this.pipTitleText) {
        this.pipTitleText.textContent = isUserFacing ? '내 얼굴 (LIVE 🟢)' : '방 공간 (LIVE 🟢)';
      }
    } catch (e) {
      if (generation !== this.cameraGeneration) return;
      console.info('동시 카메라 미지원 환경 (대체 모드로 안전 작동):', e.name);
      candidate?.getTracks().forEach(track => track.stop());
      this.pipStream = null;
      this.pipVideo.srcObject = null;
      this.isDualCameraActive = false;
      this.setupPipFallback();
      const mainTrack = this.stream?.getVideoTracks()[0];
      if (!mainTrack || mainTrack.readyState !== 'live' || mainTrack.muted) {
        await this.startCamera(this.currentFacing, true);
      }
    }
  }

  setupPipFallback() {
    if (this.pipVideo) this.pipVideo.style.display = 'none';
    if (this.pipFallback) this.pipFallback.classList.remove('hidden');
    if (this.pipLiveDot) this.pipLiveDot.classList.add('standby');

    const isRear = this.currentFacing === 'environment';
    const statusEl = this.pipFallback ? this.pipFallback.querySelector('.pip-fallback-status') : null;
    const btnSwap = this.pipFallback ? this.pipFallback.querySelector('.btn-pip-swap-action') : null;
    const avatarEl = this.pipFallback ? this.pipFallback.querySelector('.pip-fallback-avatar') : null;

    if (isRear) {
      if (this.pipTitleText) this.pipTitleText.textContent = '내 얼굴 (전환 대기)';
      if (statusEl) statusEl.textContent = '후면 카메라 탐험 중';
      if (btnSwap) btnSwap.textContent = '🔄 전면(내 얼굴) 전환';
      if (avatarEl) avatarEl.textContent = '👦';
    } else {
      if (this.pipTitleText) this.pipTitleText.textContent = '방 공간 (전환 대기)';
      if (statusEl) statusEl.textContent = '전면 셀카 모드 실행 중';
      if (btnSwap) btnSwap.textContent = '🔄 후면(방 탐험) 전환';
      if (avatarEl) avatarEl.textContent = '🏠';
    }
  }

  fallbackToVirtualRoom() {
    this.realityObservation?.finish();
    this.cameraGeneration++;
    this.cameraReady = false;
    this.useCamera = false;
    this.scene.reset();
    this.resetSpatialScene();
    this.sceneObjects = [];
    this.hintId = null;
    this.paintHint(null);
    this.cameraViewport = null;
    this.reselectHint.hidden = true;
    this.interruptSceneVisit();
    this.stopHandDetectionLoop();
    this.cameraOpening = null;
    this.releaseCameraStreams();
    if (this.pipCard) this.pipCard.style.display = 'none';
    if (this.pipRestoreBtn) this.pipRestoreBtn.classList.add('hidden');
    this.cameraFeed.style.opacity = '0';
    this.virtualRoomBg.classList.add('active');
    this.statusText.textContent = '가상 놀이방 탐험 🧸';
    this.exploreText.textContent = '가상 놀이방의 장난감을 터치해 친구를 찾아보세요.';
    this.updateGestureHud('🖐️', '가상 공간 (하단 버튼으로 동작!)', '');
  }

  toggleBackgroundMode() {
    if (this.useCamera) {
      this.fallbackToVirtualRoom();
      showToast('🧸 가상 놀이방 배경으로 전환했어요!');
    } else {
      this.startCamera();
    }
  }

  openARWithHint(imageDataUrl, drawingType = 'object', shapeMetrics = null, posePromise = null, onDiscover = null) {
    this.realityObservation?.finish();
    this.enableObjectSpeech();
    this.mode = 'HINT_SEARCHING';
    this.isSpawning = false;
    this.drawingType = drawingType;
    this.shapeMetrics = shapeMetrics;
    this.onDiscover = onDiscover;

    this.resetPeelReveal();
    this.resetCharacterMesh();
    this.spawnTiming = null;
    this.preparedReveal = null;
    this.interruptSceneVisit();
    this.describedObjects.clear();
    this.realityObservation?.resetSession();
    this.visitedObjects.clear();
    this.peelCompleted = false;
    this.photoInviteShown = false;
    this.poseResult = posePromise ? null : { pose: null, state: 'no-pose' };
    this.arView.classList.toggle('dodi-is-awakening', Boolean(posePromise));
    const generation = this.rigGeneration;
    if (posePromise) {
      this.bodyWrapper.classList.add('rig-preparing');
      posePromise.then(result => {
        if (generation !== this.rigGeneration) return;
        this.arView.classList.remove('dodi-is-awakening');
        this.poseResult = result;
        this.poseReadyAt = performance.now();
        this.queueCharacterMesh();
        this.finishCharacterAppearance();
      });
    }

    // AR 화면을 열기 전에 이전 캐릭터를 숨기고 새 그림을 준비한다.
    this.characterEl.style.display = 'none';
    this.characterEl.style.opacity = '0';
    this.characterImg.src = imageDataUrl;
    this.poseReadyAt = posePromise ? null : performance.now();
    this.characterImg.decode().then(() => {
      if (generation !== this.rigGeneration) return;
      this.prepareCharacterReveal();
      this.queueCharacterMesh();
    }).catch(() => {}); // The existing onload path can still start the reveal.
    this.drawingView.inert = true;
    this.drawingView.classList.add('hidden');
    this.arView.inert = false;
    this.arView.dataset.phase = 'hide';
    this.arView.classList.add('active');

    // 그림 특성(동물/인물 vs 사물 형태 비율)에 맞춘 자연스러운 표정/팔다리 설정
    this.applyDrawingTypeToLimbs(drawingType, shapeMetrics);

    this.populateSurfaceGlitter();
    this.paintHint(null);
    this.reselectHint.hidden = true;
    this.exploreText.textContent = '카메라에 주변 사물을 보여주세요.';
    this.exploreHud.classList.remove('hidden');
    Promise.resolve(this.startCamera()).finally(() => {
      if (generation === this.rigGeneration && this.mode === 'HINT_SEARCHING') this.arView.dataset.phase = 'seek';
    });
  }

  populateSurfaceGlitter() {
    if (!this.hintGlitter || this.hintGlitter.childElementCount) return;

    const points = [[50, 50], [32, 39], [63, 34], [38, 65], [66, 62]];
    points.forEach(([x, y], index) => {
      const dot = document.createElement('span');
      dot.className = 'surface-glitter-dot';
      dot.style.left = x + '%';
      dot.style.top = y + '%';
      dot.style.width = dot.style.height = index === 0 ? '38%' : '18%';
      dot.style.setProperty('--dur', (2.2 + index * 0.28) + 's');
      dot.style.setProperty('--delay', (-0.84 + index * 0.15) + 's');
      dot.style.setProperty('--peak', (0.58 + index * 0.06).toFixed(2));

      this.hintGlitter.appendChild(dot);
    });
  }

  // [요구사항 01] 동물/인물 원본 유지 + 사물만 형태에 어울리는 눈·입·팔다리 부여
  applyDrawingTypeToLimbs(type, shapeMetrics = null) {
    const showArm = (type === 'object') && (shapeMetrics ? shapeMetrics.allowArms : true);
    const showLeg = (type === 'object') && (shapeMetrics ? shapeMetrics.allowLegs : true);

    if (this.limbs.armLeft) this.limbs.armLeft.style.display = showArm ? 'block' : 'none';
    if (this.limbs.armRight) this.limbs.armRight.style.display = showArm ? 'block' : 'none';
    if (this.limbs.legLeft) this.limbs.legLeft.style.display = showLeg ? 'block' : 'none';
    if (this.limbs.legRight) this.limbs.legRight.style.display = showLeg ? 'block' : 'none';

    const mouth = document.getElementById('character-mouth');
    if (mouth) mouth.classList.remove('surprised', 'calm');

    if (type === 'creature') {
      // 동물·사람: 원래 그린 생김새, 비율, 특징 그대로 유지 (중복 눈/입/팔다리 미추가)
      this.faceOverlay.style.display = 'none';
      this.faceIndex = 3;
    } else {
      // 무생물(사물): 그림 상단 내측에 자연스러운 눈·입·표정 배치
      this.faceOverlay.style.display = 'flex';
      this.faceIndex = 0;
      if (shapeMetrics) {
        this.faceOverlay.style.left = `${(shapeMetrics.faceCenterXRatio * 100).toFixed(1)}%`;
        this.faceOverlay.style.top = `${(shapeMetrics.faceCenterYRatio * 100).toFixed(1)}%`;
      } else {
        this.faceOverlay.style.left = '50%';
        this.faceOverlay.style.top = '34%';
      }
    }
  }

  // ========================================================
  // [요구사항 03, 04, 05] 3.5초 투명도 서서히 증가 + 하단→중단→상단 Sticker Peel 등장
  // (갑작스러운 팝업/폭발/과도한 확대/바운스 없이 자연스럽게 분리)
  // ========================================================
  isCurrentPlacement(item, now) {
    const generic = item.label === SCENE_GENERIC_OBJECT;
    const age = generic ? 720 : Math.min(620, Math.max(340, this.scene.detectionInterval * 2));
    const threshold = generic ? 0.70 : item.label === 'bottle' ? 0.43 : 0.56;
    const confirmed = item.hits >= (generic ? 3 : item.label === 'bottle' && item.score < .56 ? 3 : 2) ||
      (generic && item.hits === 2 && item.rawScore >= .90 && item.score >= .90 && item.stableOverlap >= .60) ||
      (!generic && item.hits === 1 && item.rawScore >= .82);
    return !item.approximate && item.sourceWidth > 0 && item.sourceHeight > 0 &&
      item.sourceWidth === this.cameraFeed.videoWidth && item.sourceHeight === this.cameraFeed.videoHeight &&
      now - item.measuredAt <= (item.visual ? 300 : age) && (item.visual || item.misses === 0) &&
      item.score >= threshold && item.rawScore >= threshold && confirmed;
  }

  paintHint(target, viewport, fade = false) {
    const changed = target && this.visibleHint?.id !== target.id;
    this.visibleHint = target;
    this.hintGlitter.classList.toggle('hidden', !target);
    this.hintGlitter.classList.toggle('hint-fade', !target && fade);
    if (!target) {
      this.hintLock = null;
      return;
    }
    const { x, y, w, h } = target.anchor;
    const center = { x: x + w / 2, y: y + h / 2 };
    const support = target.cells?.find(cell => sceneContains(cell, center.x, center.y)) || target.box;
    if (!changed && support) {
      center.x = arClamp(this.hintPos.x + (center.x - this.hintPos.x) * .68,
        support.x + w / 2, support.x + support.w - w / 2);
      center.y = arClamp(this.hintPos.y + (center.y - this.hintPos.y) * .68,
        support.y + h / 2, support.y + support.h - h / 2);
    }
    this.hintPos = center;
    const style = this.hintGlitter.style;
    const left = this.hintPos.x - viewport.x + 'px', top = this.hintPos.y - viewport.y + 'px';
    if (style.left !== left) style.left = left;
    if (style.top !== top) style.top = top;
    if (style.width !== w + 'px') style.width = w + 'px';
    if (style.height !== h + 'px') style.height = h + 'px';
    if (changed) this.hintTiming = { id: target.id, score: target.rawScore, firstSeen: target.firstSeen,
      detectedAt: target.firstDetectedAt, confirmedAt: target.detectedAt, sparkleAt: performance.now() };
  }

  updateRevealFit(elapsed) {
    const fit = this.revealFit;
    if (!fit?.drawing || (fit.scale != null && fit.tracked === false)) return;
    const { box, drawing } = fit;
    const limit = Math.min(arCharacterFit(box, drawing.w, drawing.h, drawing.area),
      arCharacterFit(fit.firstBox || box, drawing.w, drawing.h, drawing.area));
    // The projected detection already includes camera zoom. Apply only independent actor movement later.
    fit.scale = arSmoothCharacterFit(fit.scale, limit * 0.85, limit, elapsed);
  }

  maintainHint(items, now, viewport) {
    const current = this.hintLock;
    const locked = current && items.find(item => item.id === current.id);
    const placement = locked?.placement;
    const leaving = locked && (!placement || placement.box.w < 9 || placement.box.h < 9) && !locked.flowPlacement;
    if (current && !leaving) {
      const strong = placement?.anchor && locked.seen > (locked.flowRejectedFrom ?? -Infinity);
      const weak = placement && !placement.misses && arExploreScore(placement) >=
        (placement.label === SCENE_GENERIC_OBJECT ? .60 : placement.label === 'bottle' ? .40 : .49) &&
        placement.measuredAt > current.measuredAt && now - placement.measuredAt < 360 &&
        sceneOverlap(placement.box, current.target.box) >= .52;
      const visual = locked?.flowPlacement;
      if (strong || weak) {
        const accepted = strong ? placement : { ...placement, anchor: sceneHintPatch(placement.box, placement.cells) };
        const liveUntil = Math.min(now + 90, Math.max(accepted.measuredAt, accepted.detectedAt || 0) + 425);
        if (accepted.anchor && liveUntil >= now) {
          const recover = current.missAt != null;
          const advanced = accepted.measuredAt > current.measuredAt;
          current.missAt = null;
          current.measuredAt = Math.max(current.measuredAt, accepted.measuredAt);
          current.target = visual || accepted;
          if (recover || advanced) this.hintStatus = { state: recover ? 'recovered' : 'tracking',
            reason: weak && !strong ? 'matched detection' : 'same ID' };
          return { ...current.target, liveUntil };
        }
      }
      current.missAt ??= now;
      const budget = Math.min(420, current.missAt + 420 - now);
      if (visual && budget > 0 && now - visual.detectedFrom <= 540) {
        current.target = visual;
        this.hintStatus = { state: 'brief miss', reason: 'visual match', missAt: current.missAt };
        return { ...visual, liveUntil: now + Math.min(85, budget) };
      }
    }
    const candidates = items.map(item => item.placement).filter(item => item?.anchor &&
      now <= Math.max(item.measuredAt, item.detectedAt || 0) + 425);
    const named = candidates.filter(item => item.label !== SCENE_GENERIC_OBJECT);
    const chosen = candidates.find(item => item.id === this.hintId) || (named.length ? named : candidates)
      .reduce((best, item) => !best || item.score > best.score ? item : best, null);
    if (chosen && (!current || chosen.id !== current.id)) {
      this.hintLock = { id: chosen.id, measuredAt: chosen.measuredAt, target: chosen, missAt: null };
      this.hintStatus = { state: 'confirmed', reason: 'first reliable detection' };
      return chosen;
    }
    if (current) {
      const timedOut = current.missAt != null && now - current.missAt >= 420;
      this.hintStatus = { state: 'ended', reason: leaving ? 'out of view' : timedOut ? 'grace expired' : 'position unverified',
        missAt: current.missAt };
      this.paintHint(null, viewport, Boolean(timedOut && locked?.flowPlacement));
    } else if (items.some(item => item.id !== this.hintId && !item.approximate && !item.misses)) {
      this.hintStatus = { state: 'candidate', reason: 'awaiting confirmation' };
    }
    return null;
  }

  prepareCharacterReveal() {
    const img = this.characterImg;
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const maxDim = Math.min(360, innerWidth * 0.56, innerHeight * 0.56);
    const scale = Math.min(maxDim / Math.max(img.naturalWidth, img.naturalHeight), 1);
    const drawW = img.naturalWidth * scale, drawH = img.naturalHeight * scale;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const previous = this.preparedReveal;
    if (previous?.drawW === drawW && previous.drawH === drawH && previous.dpr === dpr) return previous;
    const alpha = arDrawingBounds(img);
    const drawing = { x: alpha.x * scale, y: alpha.y * scale, w: alpha.w * scale,
      h: alpha.h * scale, area: alpha.area * scale ** 2 };
    const padX = 48, padY = 64;
    const canvasW = drawW + padX * 2, canvasH = drawH + padY * 2;
    const raster = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(drawW);
      canvas.height = Math.ceil(drawH);
      return canvas;
    };
    const srcCanvas = raster(), shadowCanvas = raster();
    srcCanvas.getContext('2d').drawImage(img, 0, 0, drawW, drawH);
    const shadow = shadowCanvas.getContext('2d');
    shadow.shadowColor = 'rgba(15, 20, 28, 0.55)';
    shadow.shadowBlur = 5;
    shadow.shadowOffsetX = shadowCanvas.width + 16;
    shadow.drawImage(srcCanvas, -shadow.shadowOffsetX, 0);
    const peelCanvas = this.peelCanvas;
    peelCanvas.width = Math.round(canvasW * dpr);
    peelCanvas.height = Math.round(canvasH * dpr);
    peelCanvas.style.width = `${canvasW}px`;
    peelCanvas.style.height = `${canvasH}px`;
    img.style.width = `${drawW}px`;
    img.style.height = `${drawH}px`;
    const pCtx = peelCanvas.getContext('2d');
    pCtx.setTransform(peelCanvas.width / canvasW, 0, 0, peelCanvas.height / canvasH, 0, 0);
    previous?.mesh?.dispose();
    return this.preparedReveal = { drawW, drawH, drawing, padX, padY, canvasW, canvasH,
      peelCanvas, pCtx, srcCanvas, shadowCanvas, dpr, readyAt: performance.now() };
  }

  queueCharacterMesh() {
    const ready = this.preparedReveal;
    if (!ready || ready.meshQueued || ready.meshPrepared || !this.poseResult?.pose || this.isSpawning) return;
    ready.meshQueued = true;
    const generation = this.rigGeneration;
    const prepare = () => {
      ready.meshQueued = false;
      if (generation !== this.rigGeneration || this.preparedReveal !== ready || this.isSpawning) return;
      ready.mesh = AnimatedDrawingMesh.create(this.characterImg, this.poseResult.pose, ready.drawW, ready.drawH, ready.drawing);
      ready.meshPrepared = true;
      ready.meshReadyAt = performance.now();
      if (this.spawnTiming) this.spawnTiming.meshReadyAt = ready.meshReadyAt;
      this.finishCharacterAppearance();
    };
    if ('requestIdleCallback' in window) requestIdleCallback(prepare, { timeout: 180 });
    else requestAnimationFrame(prepare);
  }

  triggerCharacterSpawn(surface, target = null) {
    if (this.mode !== 'HINT_SEARCHING' || !surface || surface.w <= 0 || surface.h <= 0) return;
    // Lock the exact hit placement before waiting for the drawing or the pose model.
    if (target) {
      const limit = target.sizeLimit;
      const w = Math.min(surface.w, limit?.w ?? surface.w);
      const h = Math.min(surface.h, limit?.h ?? surface.h);
      const area = Math.min(w * h, surface.area ?? surface.w * surface.h,
        limit?.area ?? Infinity);
      const firstBox = { ...surface, w, h, area };
      this.revealFit = { ...target, box: firstBox, firstBox, tracked: true };
    }
    if (target) this.hintStatus = { state: 'ended', reason: 'discovered' };
    const timing = this.spawnTiming = { clickAt: performance.now(), surface, blocked: 0,
      imageReadyAt: this.preparedReveal?.readyAt, meshReadyAt: this.preparedReveal?.meshReadyAt };
    this.paintHint(null, this.cameraViewport, Boolean(target));
    this.mode = 'CHARACTER_ACTIVE';
    this.isSpawning = true;
    this.arView.classList.remove('dodi-is-awakening');
    this.characterEl.style.display = 'none';
    this.characterEl.style.opacity = '0';
    const contact = target?.anchor || surface;
    const spawnX = contact.x + contact.w / 2;
    const spawnY = contact.y + contact.h / 2;
    const surfaceX = (spawnX - surface.x) / surface.w;
    const surfaceY = (spawnY - surface.y) / surface.h;
    this.revealOrigin = { x: spawnX, y: spawnY };
    const viewportX = this.cameraViewport?.x ?? 0, viewportY = this.cameraViewport?.y ?? 0;
    const halo = this.bloomHalo;
    halo.style.left = `${spawnX - viewportX}px`;
    halo.style.top = `${spawnY - viewportY}px`;
    halo.style.setProperty('--confirm-size', `${Math.max(24, Math.min(62, Math.max(contact.w, contact.h) * 1.25))}px`);
    halo.style.display = 'block';
    halo.classList.add('click-confirmed');

    this.charPos = {
      x: spawnX - (this.useCamera ? this.deviceParallax.x : 0),
      y: spawnY - (this.useCamera ? this.deviceParallax.y : 0)
    };
    this.charVel = { x: 0, y: 0 };
    this.charFacing = 1;
    this.charScale = 1;
    this.pinchStartDistance = null;

    this.exploreHud.classList.add('hidden');

    // 은은한 발견 사운드 (폭발 이펙트 없이 잔잔한 울림)
    sfx.playMaterializeAura(() => { timing.audioAt = performance.now(); });
    this.realityObservation?.discover(target);

    const startPeelAnimation = () => {
      if (!this.isSpawning || this.mode !== 'CHARACTER_ACTIVE') return;
      this.characterImg.onload = null;
      const ready = this.prepareCharacterReveal();
      if (!ready) return;
      const { drawW, drawH, drawing, padX, padY, canvasW, canvasH, peelCanvas, pCtx, srcCanvas, shadowCanvas } = ready;
      timing.imageReadyAt = ready.readyAt;
      if (this.revealFit) {
        this.revealFit.drawing = drawing;
        this.updateRevealFit(0);
      }
      const acceptedScale = this.revealFit?.scale;
      const duration = 1620;
      let exit = null;
      const curlWidth = drawing.w * 1.025 + 1;
      const curlHeight = drawing.h + 1;
      const smoothStep = (value) => {
        const t = Math.max(0, Math.min(1, value));
        return t * t * (3 - 2 * t);
      };

      const renderFrame = (now) => {
        if (!this.isSpawning || this.mode !== 'CHARACTER_ACTIVE') return;

        const fit = this.revealFit;
        const viewport = this.cameraViewport || { x: 0, y: 0, w: innerWidth, h: innerHeight };
        const firstFrame = timing.peelAt == null;
        if (firstFrame) {
          timing.peelAt = performance.now();
        }
        const p = firstFrame ? 0 : Math.max(0, Math.min(1, (now - timing.clickAt) / duration));
        // The accepted surface is the reveal anchor even if a detector frame subsequently drops.
        const box = fit && surface;
        let peelScale = 1;
        let roomRestricted = false;
        if (box) {
          // Leave room for the original paper curl and its contact shadow.
          const cap = arCharacterFit(fit.firstBox, curlWidth, curlHeight);
          if (!exit) {
            const edges = [
              { axis: 'x', side: -1, room: box.x - viewport.x, distance: surfaceX, size: drawing.w },
              { axis: 'x', side: 1, room: viewport.x + viewport.w - box.x - box.w, distance: 1 - surfaceX, size: drawing.w },
              { axis: 'y', side: 1, room: viewport.y + viewport.h - box.y - box.h, distance: 1 - surfaceY, size: drawing.h },
              { axis: 'y', side: -1, room: box.y - viewport.y, distance: surfaceY, size: drawing.h }
            ];
            const available = edges.filter(edge => edge.room >= edge.size * cap * .72 + 3);
            exit = available.find(edge => edge.axis === 'x') ? available.filter(edge => edge.axis === 'x')
              .sort((a, b) => a.distance - b.distance)[0] :
              (available.length ? available : edges).sort((a, b) => b.room / b.size - a.room / a.size)[0];
          }
          const roomScale = (exit.room - 3) / exit.size;
          roomRestricted = roomScale < cap * .18;
          peelScale = Math.max(0, Math.min(acceptedScale, cap, roomRestricted ? Infinity : roomScale));
          const halfW = drawing.w * peelScale / 2, halfH = drawing.h * peelScale / 2;
          let x = arClamp(box.x + box.w * surfaceX, box.x + halfW, box.x + box.w - halfW);
          let y = arClamp(box.y + box.h * surfaceY, box.y + halfH, box.y + box.h - halfH);
          const horizontal = exit.axis === 'x';
          const half = horizontal ? halfW : halfH;
          const edge = box[exit.axis] + (exit.side > 0 ? (horizontal ? box.w : box.h) : 0);
          const travel = smoothStep((p - .14) / .86);
          if (!roomRestricted) {
            if (horizontal) x += (edge + exit.side * (half + 3) - x) * travel;
            else y += (edge + exit.side * (half + 3) - y) * travel;
          }
          this.charPos.x = x + (drawW / 2 - drawing.x - drawing.w / 2) * peelScale - this.deviceParallax.x;
          this.charPos.y = y + (drawH / 2 - drawing.y - drawing.h / 2) * peelScale - this.deviceParallax.y;
        }
        const activeX = this.charPos.x + (this.useCamera ? this.deviceParallax.x : 0);
        const activeY = this.charPos.y + (this.useCamera ? this.deviceParallax.y : 0);
        peelCanvas.style.left = `${activeX - viewport.x}px`;
        peelCanvas.style.top = `${activeY - viewport.y}px`;
        peelCanvas.style.transform = `translate(-50%, -50%) scale(${peelScale})`;
        this.peelRenderScale = peelScale;

        pCtx.clearRect(0, 0, canvasW, canvasH);
        peelCanvas.style.display = 'block';

        if (p === 0) {
          this.peelAnimId = requestAnimationFrame(renderFrame);
          return;
        }
        if (p < 1) {
          this.drawStickerPeel(pCtx, srcCanvas, shadowCanvas, drawing, padX, padY, p);
          if (p > 0 && peelScale > 0) this.recordFirstPeelPixels(timing, peelCanvas);

          this.peelAnimId = requestAnimationFrame(renderFrame);
        } else {
          // Hand off to the original drawing at the same position and scale.
          this.peelAnimId = null;
          peelCanvas.style.display = 'none';
          this.hintGlitter.classList.add('hidden');

          this.isSpawning = false;
          this.characterEl.style.transition = 'none';
          this.characterEl.style.opacity = '1';
          this.characterEl.style.filter = 'none';
          this.characterEl.style.display = 'inline-flex';

          if (fit) {
            fit.scale = acceptedScale;
            this.renderScale = peelScale;
          }
          this.peelCompleted = true;
          this.arView.dataset.phase = 'play';
          timing.completeAt = performance.now();
          if (!this.arDebug.hidden) timing.firstVisibleAt ??= timing.completeAt;
          const onDiscover = this.onDiscover;
          this.onDiscover = null;
          onDiscover?.();
          this.finishCharacterAppearance();
          this.updateCharacterTransform();
          void this.characterEl.offsetHeight;
          this.characterEl.style.transition = 'filter 0.3s';
        }
      };

      this.peelAnimId = requestAnimationFrame(renderFrame);
    };

    if (this.characterImg.complete && this.characterImg.naturalWidth > 0) {
      startPeelAnimation();
    } else {
      this.characterImg.onload = startPeelAnimation;
    }
  }

  drawStickerPeel(context, source, shadow, drawing, padX, padY, progress) {
    const { x, y, w, h } = drawing;
    const ease = value => value < .5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
    // Original crease timing, compressed into the current reveal duration.
    const crease = h * (1 - ease(arClamp((progress - .14) / .72, 0, 1)));
    const flatten = 1 - ease(arClamp((progress - .82) / .18, 0, 1));
    const opacity = (progress + .04 * Math.min(1, progress / .08) * (1 - progress)) ** .72;
    const curlRatio = Math.min(1, h / 80);
    const left = padX + x, top = padY + y;
    const overflow = w * .0125 + .5;
    context.save();
    context.beginPath();
    context.rect(left - overflow, top - .5, w + overflow * 2, h + 1);
    context.clip();

    // The area above the crease stays flat against the surface.
    if (crease > 0) {
      context.globalAlpha = opacity * .94;
      context.drawImage(source, x, y, w, crease, left, top, w, crease);
    }
    for (let row = crease; row < h; row += 2) {
      const strip = Math.min(2, h - row);
      const distance = (row - crease) / h;
      const bend = Math.sin(Math.min(1, distance * 2.5) * Math.PI * .5) * flatten;
      const lift = -bend * (14 + distance * 16) * curlRatio;
      const width = w * (1 + bend * .025) *
        (1 - Math.sin(Math.min(1, distance * 3.2) * Math.PI) * .032 * flatten);
      const dstX = left + (w - width) / 2;
      const dstY = top + row + lift;
      if (bend > .02) {
        context.globalAlpha = opacity * .24 * bend;
        context.drawImage(shadow, x, y + row, w, strip, left + bend * 4,
          top + row + 4 + bend * 8, w, strip);
      }
      context.globalAlpha = opacity;
      context.drawImage(source, x, y + row, w, strip, dstX, dstY, width, strip * (1 + bend * .02));
      if (distance < .14 && flatten > .1) {
        context.globalCompositeOperation = 'source-atop';
        context.fillStyle = 'rgba(255, 252, 240, 0.11)';
        context.globalAlpha = (1 - distance / .14) * flatten * opacity;
        context.fillRect(dstX, dstY, width, strip);
        context.globalCompositeOperation = 'source-over';
      }
    }
    context.restore();
  }

  finishCharacterAppearance() {
    if (!this.peelCompleted || !this.poseResult || this.characterMesh) return;
    const prepared = this.preparedReveal;
    if (this.poseResult.pose && !prepared?.meshPrepared) {
      this.queueCharacterMesh();
      return;
    }
    this.bodyWrapper.classList.remove('rig-preparing');
    this.characterMesh = prepared?.mesh || null;
    if (prepared) prepared.mesh = null;
    if (this.characterMesh) {
      const mesh = this.characterMesh;
      this.bodyWrapper.append(mesh.canvas);
      this.bodyWrapper.classList.add('rig-active');
      mesh.canvas.addEventListener('webglcontextlost', () => {
        if (this.characterMesh !== mesh) return;
        this.resetCharacterMesh();
        this.applyDrawingTypeToLimbs(this.drawingType, this.shapeMetrics);
      });
    }
    if (!this.objectUtterance && this.describedObjects.size === 0) {
      if (this.useCamera && !this.photoInviteShown) {
        this.photoInviteShown = true;
        this.showCharacterSpeech('반가워! 우리 같이 사진 한 장 찍을까?', 3800);
      } else if (!this.photoInviteShown) {
        this.showCharacterSpeech('숨어 있던 친구를 찾았어요! 반가워요 ✨');
      }
    }
    this.startAutonomousBehavior();
  }

  resetCharacterMesh() {
    this.rigGeneration++;
    const mesh = this.characterMesh;
    this.characterMesh = null;
    this.bodyWrapper.classList.remove('rig-preparing', 'rig-active');
    mesh?.dispose();
    this.preparedReveal?.mesh?.dispose();
    this.preparedReveal = null;
  }

  recordFirstPeelPixels(timing, peelCanvas) {
    if (timing.firstVisibleAt != null || this.arDebug.hidden) return;
    if (!this.peelProbe) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      this.peelProbe = canvas.getContext('2d', { willReadFrequently: true });
    }
    const probe = this.peelProbe;
    probe.clearRect(0, 0, 64, 64);
    probe.drawImage(peelCanvas, 0, 0, 64, 64);
    const pixels = probe.getImageData(0, 0, 64, 64).data;
    let covered = 0;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] >= 68 && ++covered >= 3) {
        timing.firstVisibleAt = performance.now();
        return;
      }
    }
  }

  resetPeelReveal() {
    this.revealFit = null;
    this.revealOrigin = null;
    this.peelRenderScale = null;
    this.renderedBounds = null;
    this.renderScale = null;
    this.peelCanvas.style.removeProperty('transform');
    this.characterImg.onload = null;
    if (this.peelAnimId !== null) {
      cancelAnimationFrame(this.peelAnimId);
      this.peelAnimId = null;
    }
    this.peelCanvas.style.display = 'none';
    this.bloomHalo.classList.remove('click-confirmed');
    this.bloomHalo.style.display = 'none';
  }

  closeAR() {
    this.realityObservation?.finish();
    this.cameraGeneration++;
    this.cameraReady = false;
    this.scene.reset();
    this.resetSpatialScene();
    this.sceneObjects = [];
    this.interruptSceneVisit();
    clearInterval(this.autoBehaviorTimer);
    clearTimeout(this.motionTimeout);
    this.resetPeelReveal();
    this.onDiscover = null;
    this.resetCharacterMesh();
    this.stopHandDetectionLoop();
    this.stopMotion();

    this.cameraOpening = null;
    this.releaseCameraStreams();
    if (this.pipCard) {
      this.pipCard.style.display = 'none';
      this.pipCard.classList.remove('minimized');
    }
    if (this.pipRestoreBtn) this.pipRestoreBtn.classList.add('hidden');
    this.arView.classList.remove('active');
    this.arView.inert = true;
    this.drawingView.classList.remove('hidden');
    this.drawingView.inert = false;
    this.characterEl.style.display = 'none';
    this.characterEl.style.opacity = '0';
    this.bloomHalo.classList.remove('active');
    this.paintHint(null);
    this.reselectHint.hidden = true;
    this.exploreHud.classList.add('hidden');
    this.isSpawning = false;
    this.mode = 'HINT_SEARCHING';
    PolaroidAlbumUI.updateBadges();
  }

  bindCharacterInteraction() {
    let startX = 0, startY = 0;
    let lastX = 0, lastY = 0;
    let movedDistance = 0;

    const onPointerDown = (e) => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
      if (e.target.closest('#ar-pip-window') || e.target.closest('#btn-pip-restore')) return;
      e.preventDefault();
      this.stopTouchMove();
      this.interruptSceneVisit();
      this.leaveGround();
      this.isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDistance = 0;

      this.dragOffset.x = this.charPos.x - e.clientX;
      this.dragOffset.y = this.charPos.y - e.clientY;
      this.charVel = { x: 0, y: 0 };

      document.querySelectorAll('.eye').forEach(eye => eye.classList.add('wink'));
      sfx.playBoing();
    };

    const onPointerMove = (e) => {
      if (!this.isDragging || this.isSpawning) return;
      e.preventDefault();

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDistance += Math.hypot(dx, dy);

      this.charVel.x = dx * 0.7;
      this.charVel.y = dy * 0.7;

      lastX = e.clientX;
      lastY = e.clientY;

      this.charPos.x = e.clientX + this.dragOffset.x;
      this.charPos.y = e.clientY + this.dragOffset.y;
      this.updateCharacterTransform();
    };

    const onPointerUp = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      document.querySelectorAll('.eye').forEach(eye => eye.classList.remove('wink'));

      if (movedDistance < 10) {
        this.reactToTap();
      } else {
        sfx.playPop();
      }
    };

    this.characterEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  reactToTap() {
    const reactions = [
      '간지러워요! 히히히 😆',
      '나랑 같이 신나게 놀자! 🎈',
      '둥둥 날아다니고 걸어다녀요! 🚀',
      '손을 흔들며 반갑게 인사해요! 👋',
      '네 방 안 구경 정말 재미있다! 🌈',
      '또 날 콕 찔러봐! 퐁!'
    ];
    const quote = reactions[Math.floor(Math.random() * reactions.length)];
    this.showCharacterSpeech(quote);

    sfx.playBoing();
    this.spawnCelebrationStars(this.charPos.x, this.charPos.y, 8);

    // 탭 시 활기찬 손 흔들기 또는 점프 모션 발동
    if (Math.random() > 0.45) {
      this.startWavingMotion(2200);
    } else {
      this.startJumpingMotion();
    }
  }

  showCharacterSpeech(text, duration = 2800) {
    clearTimeout(this.speechTimer);
    this.speechEl.textContent = text;
    this.speechEl.classList.add('show');
    this.speechTimer = setTimeout(() => {
      this.speechEl.classList.remove('show');
    }, duration);
  }

  // [신규] 손 흔들기 / 걷기 모션 수동 토글
  toggleMotionAction() {
    const wrapper = document.getElementById('character-body-wrapper');
    if (!wrapper) return;
    if (wrapper.classList.contains('is-waving')) {
      this.startWalkingMotion(3200);
      showToast('🏃 캐릭터가 씩씩하게 걸어가요!');
    } else {
      this.startWavingMotion(2800);
      showToast('👋 캐릭터가 반갑게 손을 흔들어요!');
    }
  }

  // [신규] 자율 살아있는 움직임 루프 (걷기, 손 흔들기, 폴짝 점프)
  startAutonomousBehavior() {
    clearInterval(this.autoBehaviorTimer);
    this.autoBehaviorTimer = setInterval(() => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning || this.isDragging || this.touchMove ||
          this.realityObservation?.busy) return;
      if (Date.now() < this.gestureCooldownUntil + 1200) return;
      if (this.ground || this.sceneVisit || this.observeUntil || this.objectUtterance || this.carriedFollow ||
          (this.useCamera && this.waitingForTrackedObject)) return;

      const actions = ['walk', 'wave', 'jump', 'walk'];
      const action = actions[Math.floor(Math.random() * actions.length)];

      if (action === 'walk') {
        this.startWalkingMotion(2600);
      } else if (action === 'wave') {
        this.startWavingMotion(2200);
      } else if (action === 'jump') {
        this.startJumpingMotion();
      }
    }, 4500);
  }

  startWalkingMotion(duration = 2600) {
    if (this.isDragging || this.isSpawning) return;
    this.interruptSceneVisit();
    this.leaveGround();
    const dir = Math.random() > 0.5 ? 1 : -1;
    this.charFacing = dir;
    this.charVel.x = dir * (2.2 + Math.random() * 1.4);
    this.characterMesh?.play('walk');

    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-waving', 'is-jumping', 'is-heart', 'is-sleeping');
      wrapper.classList.add('is-walking');
    }

    clearTimeout(this.motionTimeout);
    this.motionTimeout = setTimeout(() => {
      this.stopMotion();
    }, duration);
  }

  startWavingMotion(duration = 2200, handX = null) {
    if (this.isDragging || this.isSpawning) return;
    this.interruptSceneVisit();
    this.charVel.x = 0;
    this.charVel.y = 0;
    if (handX !== null) this.charFacing = handX >= this.charPos.x + this.deviceParallax.x ? 1 : -1;
    this.characterMesh?.play('wave');

    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-walking', 'is-jumping', 'is-heart', 'is-sleeping');
      wrapper.classList.add('is-waving');
    }
    sfx.playBoing();

    const hasArm = this.characterMesh || this.limbs.armRight?.style.display !== 'none';
    const greetings = [
      '안녕! 반가워! 손을 흔들어요! 👋✨',
      '나랑 같이 놀자! 히히히~ 🎈',
      '네가 그려준 팔다리로 씩씩하게 움직여요! 💖',
      '쿵짝쿵짝~ 신나게 걸어다녀요! 🎶',
      '손을 활짝 흔들며 인사해요! 👋'
    ];
    this.showCharacterSpeech(hasArm ? greetings[Math.floor(Math.random() * greetings.length)] : '안녕! 반가워! ✨');

    clearTimeout(this.motionTimeout);
    this.motionTimeout = setTimeout(() => {
      this.stopMotion();
    }, duration);
  }

  startJumpingMotion() {
    if (this.isDragging || this.isSpawning) return;
    this.interruptSceneVisit();
    this.leaveGround();
    this.charVel.y = -9.5;
    this.charVel.x = (Math.random() - 0.5) * 5;
    this.characterMesh?.play('jump');

    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-walking', 'is-waving', 'is-heart', 'is-sleeping');
      wrapper.classList.add('is-jumping');
    }
    sfx.playSuccess();
    this.spawnCelebrationStars(this.charPos.x, this.charPos.y, 8);
    this.showCharacterSpeech('폴짝! 기분 최고야! 🌟');

    clearTimeout(this.motionTimeout);
    this.motionTimeout = setTimeout(() => {
      this.stopMotion();
    }, 1200);
  }

  stopMotion() {
    this.characterMesh?.play('idle');
    if (this.characterMesh) this.characterMesh.walkDirection = null;
    delete this.characterEl.dataset.walkDirection;
    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-walking', 'is-waving', 'is-jumping', 'is-heart', 'is-sleeping');
    }
    this.activeGesture = null;
  }

  startHeartMotion(duration = 2600) {
    if (this.isDragging || this.isSpawning) return;
    this.interruptSceneVisit();
    this.charVel.x *= 0.1;
    this.characterMesh?.play('idle');
    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-walking', 'is-waving', 'is-jumping', 'is-sleeping');
      wrapper.classList.add('is-heart');
    }
    sfx.playSuccess();
    this.spawnToyParticles(this.charPos.x, this.charPos.y - 20, ['💖', '💕', '💗', '💓', '✨'], 12);
    this.showCharacterSpeech('하트 뿅뿅! 너무 고마워 사랑해! 💖🥰');

    clearTimeout(this.motionTimeout);
    this.motionTimeout = setTimeout(() => {
      this.stopMotion();
    }, duration);
  }

  startSleepingMotion(duration = 3200) {
    if (this.isDragging || this.isSpawning) return;
    this.interruptSceneVisit();
    this.charVel.x = 0;
    this.charVel.y = 0;
    this.characterMesh?.play('idle');
    const wrapper = document.getElementById('character-body-wrapper');
    if (wrapper) {
      wrapper.classList.remove('is-walking', 'is-waving', 'is-jumping', 'is-heart');
      wrapper.classList.add('is-sleeping');
    }
    this.spawnToyParticles(this.charPos.x + 30, this.charPos.y - 60, ['💤', '🌙', '⭐'], 5);
    this.showCharacterSpeech('쿨쿨... 스르륵 잠이 와요... 💤🌙');

    clearTimeout(this.motionTimeout);
    this.motionTimeout = setTimeout(() => {
      this.stopMotion();
    }, duration);
  }

  // ========================================================
  // MediaPipe Hands 실시간 손동작 인식 (iPad Safari 호환)
  // ========================================================
  async initHandTracking() {
    if (this.hands) {
      this.startHandDetectionLoop();
      return;
    }

    if (typeof window.Hands === 'undefined') {
      this.updateGestureHud('🖐️', 'AI 미로드 (하단 버튼으로 동작 가능)', '');
      return;
    }

    try {
      this.updateGestureHud('⏳', '손동작 AI 모델 불러오는 중...', '');
      this.hands = new window.Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
      });

      this.hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 0, // 아이패드 Safari 고성능 경량 모델
        minDetectionConfidence: 0.66,
        minTrackingConfidence: 0.64
      });

      this.hands.onResults((results) => this.onHandResults(results));
      this.isHandsReady = true;
      this.updateGestureHud('🖐️', '손을 카메라에 보여주세요!', '');
      this.startHandDetectionLoop();
    } catch (err) {
      console.warn('MediaPipe Hands 초기화 실패:', err);
      this.isHandsReady = false;
      this.updateGestureHud('🖐️', '인식 대기 (하단 버튼 사용 가능)', '');
    }
  }

  startHandDetectionLoop() {
    this.stopHandDetectionLoop();
    const version = this.handLoopVersion;
    const sampleHand = async () => {
      if (!this.isHandsReady || !this.hands || this.isHandProcessing || !this.useCamera) return;
      if (!this.arView.classList.contains('active') || this.isSpawning || document.hidden) return;

      const now = performance.now();
      const exploring = this.peelCompleted && this.sceneObjects.some(item => arExploreScore(item) >= AR_EXPLORATION_MIN_SCORE);
      const pointing = this.objectExploration.ray?.vector && now - this.objectExploration.ray.at < 320;
      const samplingCarry = this.peelCompleted && (this.carriedObject.lock || this.carriedObject.pending ||
        (now - (this.objectHands?.at ?? -Infinity) < 330 && this.objectHands.points.length));
      const sampleObjectCamera = this.mode === 'HINT_SEARCHING' || samplingCarry || this.sceneObjects.some(item => item.held) ||
        pointing || (exploring ? now % 1750 < 1320 : Math.floor(now / 550) % 3 !== 2);
      const frontPreview = !sampleObjectCamera && this.currentFacing === 'environment' && this.isDualCameraActive &&
        !this.isPipMinimized && this.pipVideo?.readyState >= 2;
      const activeVideo = frontPreview ? this.pipVideo : this.cameraFeed;
      if (activeVideo.readyState < 2) return;
      if (this.handFrameSource !== activeVideo) this.resetHandGesture();
      const scale = Math.min(1, 360 / Math.max(activeVideo.videoWidth, activeVideo.videoHeight));
      const width = Math.round(activeVideo.videoWidth * scale);
      const height = Math.round(activeVideo.videoHeight * scale);
      if (!width || !height) return;
      if (this.handFrame.width !== width || this.handFrame.height !== height) {
        this.handFrame.width = width;
        this.handFrame.height = height;
      }

      this.isHandProcessing = true;
      this.handFrameGeneration = this.cameraGeneration;
      this.handFrameSource = activeVideo;
      this.handFrameSourceSize = activeVideo.videoWidth + 'x' + activeVideo.videoHeight;
      this.handFrameTime = performance.now();
      try {
        this.handFrame.getContext('2d').drawImage(activeVideo, 0, 0, width, height);
        await this.hands.send({ image: this.handFrame });
      } catch (e) {
        // 간헐적 프레임 스킵 무시
      } finally {
        this.isHandProcessing = false;
      }
    };
    const tick = async () => {
      const started = performance.now();
      await sampleHand();
      if (this.handLoopVersion !== version) return;
      const tracking = this.carriedObject.lock || this.carriedObject.pending || this.mode === 'HINT_SEARCHING';
      this.handLoopTimer = setTimeout(tick, Math.max(12, (tracking ? 90 : 110) - (performance.now() - started)));
    };
    this.handLoopTimer = setTimeout(tick, 0);
  }

  stopHandDetectionLoop() {
    this.handLoopVersion = (this.handLoopVersion || 0) + 1;
    if (this.handLoopTimer) {
      clearTimeout(this.handLoopTimer);
      this.handLoopTimer = null;
    }
    this.resetHandGesture();
  }

  resetHandGesture() {
    this.gestureGate.reset();
    this.handDiagnostics = null;
  }

  onHandResults(results) {
    if (!this.useCamera || this.handFrameGeneration !== this.cameraGeneration ||
        !this.arView.classList.contains('active')) return;
    const hands = results?.multiHandLandmarks || [];
    if (this.handFrameSource === this.cameraFeed) {
      this.handRate.tick(performance.now());
      this.objectHands = { points: hands, at: this.handFrameTime, sourceSize: this.handFrameSourceSize };
    }
    if (this.mode !== 'CHARACTER_ACTIVE') return;
    const aspect = this.handFrame.width / this.handFrame.height;
    const info = results?.multiHandedness || [];
    const reliable = hands.flatMap((points, index) => {
      const side = info[index]?.classification?.[0] || info[index];
      const pose = arHandPose(points, aspect);
      return pose.flat && Number.isFinite(side?.score) && side.score >= (pose.fingerHeart ? 0.52 : 0.77) ?
        [{ points, pose, label: side.label, score: side.score }] : [];
    });
    const now = this.handFrameTime;
    if (this.handFrameSource === this.cameraFeed && this.peelCompleted && this.handFrameSourceSize ===
        this.cameraFeed.videoWidth + 'x' + this.cameraFeed.videoHeight) {
      const mirrored = this.currentFacing === 'user';
      const rays = reliable.map(hand => arIndexRay(hand.points, hand.pose, point => projectSceneRect(this.cameraFeed,
        { x: point.x, y: point.y, w: 0, h: 0 }, mirrored))).filter(Boolean);
      this.objectExploration.setHand(rays.length === 1 ? rays[0] : null, now);
    }
    const gripping = this.handFrameSource === this.cameraFeed && (this.carriedObject.lock || this.carriedObject.pending ||
      reliable.some(hand => this.sceneObjects.some(item => item.held && handContactsObject(item, [hand.points]))));
    const single = reliable.length === 1 ? reliable[0] : null;
    const twoHeart = reliable.length === 2 && reliable.every(hand => hand.score >= 0.77) && reliable[0].label && reliable[1].label &&
      reliable[0].label !== reliable[1].label && arTwoHandHeart(reliable[0].pose, reliable[1].pose);
    const open = reliable.find(hand => hand.pose.open);
    const candidate = gripping ? null : (twoHeart || single?.pose.fingerHeart) ? 'HAND_HEART' :
      single?.pose.fist ? 'CLOSED_FIST' : open ? 'HAND_WAVE' : null;
    const gesture = this.gestureGate.update(candidate, now);
    this.handDiagnostics = { hands: hands.length, scores: reliable.map(hand => hand.score),
      candidate: candidate || (gripping ? 'HOLDING_OBJECT' : 'UNSURE'),
      confirmed: gesture || this.gestureGate.latched };
    if (!hands.length) {
      if (Date.now() > this.gestureCooldownUntil) {
        this.updateGestureHud('🖐️', '손을 카메라에 보여주세요!', '');
      }
      return;
    }

    if (gesture) {
      const wrist = (gesture === 'HAND_WAVE' ? open : reliable[0]).points[0];
      const handX = this.handFrameSource === this.pipVideo ? (1 - wrist.x) * window.innerWidth :
        projectSceneRect(this.cameraFeed, { x: wrist.x, y: wrist.y, w: 0, h: 0 }, this.currentFacing === 'user').x;
      this.triggerGestureReaction(gesture, false, handX);
    } else if (Date.now() > this.gestureCooldownUntil) {
      this.updateGestureHud('🖐️', '손바닥을 펼쳐 인사해 보세요!', '');
    }
  }

  updateGestureHud(icon, text, stateClass = '') {
    if (!this.gestureHudBadge) return;
    this.gestureHudBadge.classList.remove('gesture-wave', 'gesture-heart', 'gesture-jump', 'gesture-sleep');
    if (stateClass) this.gestureHudBadge.classList.add(stateClass);
    if (this.gestureHudIcon) this.gestureHudIcon.textContent = icon;
    if (this.gestureHudText) this.gestureHudText.textContent = text;
  }

  triggerGestureReaction(gesture, isManual = false, handX = null) {
    if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
    if (this.touchMove && !isManual) return;
    const now = Date.now();
    // 연속 재인식 무한 반복 방지 쿨다운 (수동 버튼 클릭 시 즉시 실행)
    if (!isManual && now < this.gestureCooldownUntil && this.activeGesture === gesture) {
      return;
    }
    if (!isManual && now < this.gestureCooldownUntil - 600) {
      return;
    }

    this.gestureCooldownUntil = now + 1800;

    if (gesture === 'HAND_WAVE') {
      this.updateGestureHud('👋', isManual ? '안녕~' : '손바닥 인식! 안녕~', 'gesture-wave');
      if (this.mode === 'CHARACTER_ACTIVE' && !this.isSpawning) {
        this.startWavingMotion(2200, handX);
      }
    } else if (gesture === 'HAND_HEART') {
      this.updateGestureHud('💖', '손하트 감지! 사랑 뿅뿅!', 'gesture-heart');
      if (this.mode === 'CHARACTER_ACTIVE' && !this.isSpawning) {
        this.startHeartMotion(2600);
      }
    } else if (gesture === 'OPEN_PALM') {
      this.updateGestureHud('✋', '손바닥 펼치기! 깡충 점프!', 'gesture-jump');
      if (this.mode === 'CHARACTER_ACTIVE' && !this.isSpawning) {
        this.startJumpingMotion();
      }
    } else if (gesture === 'CLOSED_FIST') {
      this.updateGestureHud('✊', '주먹 쥐기 감지! 쿨쿨 잠자기', 'gesture-sleep');
      if (this.mode === 'CHARACTER_ACTIVE' && !this.isSpawning) {
        this.startSleepingMotion(3000);
      }
    }
    this.activeGesture = gesture;
  }

  // [요구사항 05] 아이를 바라보는 자연스러운 시선 추적 (눈동자 움직임)
  bindEyeGaze() {
    window.addEventListener('pointermove', (e) => {
      if (this.mode !== 'CHARACTER_ACTIVE' || this.isSpawning) return;
      const dx = e.clientX - this.charPos.x;
      const dy = e.clientY - this.charPos.y;
      const dist = Math.hypot(dx, dy) || 1;
      const maxOffset = 3.2;
      const lookX = Math.max(-maxOffset, Math.min(maxOffset, (dx / dist) * maxOffset));
      const lookY = Math.max(-maxOffset, Math.min(maxOffset, (dy / dist) * maxOffset));
      document.documentElement.style.setProperty('--look-x', `${lookX.toFixed(1)}px`);
      document.documentElement.style.setProperty('--look-y', `${lookY.toFixed(1)}px`);
    });
  }

  cycleFace() {
    this.faceIndex = (this.faceIndex + 1) % this.faces.length;
    const currentMode = this.faces[this.faceIndex];

    const leftEye = document.getElementById('eye-left');
    const rightEye = document.getElementById('eye-right');
    const mouth = document.getElementById('character-mouth');

    const applyNaturalLimbs = (enable) => {
      if (this.drawingType === 'creature') {
        Object.values(this.limbs).forEach(el => { if (el) el.style.display = 'none'; });
        return;
      }
      const allowArm = enable && (this.shapeMetrics ? this.shapeMetrics.allowArms : true);
      const allowLeg = enable && (this.shapeMetrics ? this.shapeMetrics.allowLegs : true);
      if (this.limbs.armLeft) this.limbs.armLeft.style.display = allowArm ? 'block' : 'none';
      if (this.limbs.armRight) this.limbs.armRight.style.display = allowArm ? 'block' : 'none';
      if (this.limbs.legLeft) this.limbs.legLeft.style.display = allowLeg ? 'block' : 'none';
      if (this.limbs.legRight) this.limbs.legRight.style.display = allowLeg ? 'block' : 'none';
    };

    if (mouth) mouth.classList.remove('surprised', 'calm');

    if (currentMode === 'cute') {
      this.faceOverlay.style.display = 'flex';
      applyNaturalLimbs(true);
      leftEye.style.borderRadius = '50%';
      rightEye.style.borderRadius = '50%';
      this.showCharacterSpeech('반짝반짝 눈을 마주쳐요! 👀');
    } else if (currentMode === 'cool') {
      this.faceOverlay.style.display = 'flex';
      applyNaturalLimbs(true);
      leftEye.style.borderRadius = '6px 50% 50% 6px';
      rightEye.style.borderRadius = '50% 6px 6px 50%';
      if (mouth) mouth.classList.add('calm');
      this.showCharacterSpeech('은은한 미소 모드! 😊');
    } else if (currentMode === 'surprised') {
      this.faceOverlay.style.display = 'flex';
      applyNaturalLimbs(true);
      leftEye.style.borderRadius = '50%';
      rightEye.style.borderRadius = '50%';
      if (mouth) mouth.classList.add('surprised');
      this.showCharacterSpeech('우와아! 호기심 가득한 표정! 😲');
    } else {
      this.faceOverlay.style.display = 'none';
      applyNaturalLimbs(this.drawingType === 'object');
      this.showCharacterSpeech('내가 그린 원본 모습 그대로! 🎨');
    }
  }

  updateScene(now) {
    if (!this.useCamera || !this.cameraReady) return;
    if (this.revealFit) this.revealFit.tracked = false;
    if (this.cameraFeed.readyState < 2) {
      this.paintHint(null);
      return;
    }
    const stage = this.arStage.getBoundingClientRect();
    this.cameraViewport = { x: stage.left, y: stage.top, w: stage.width, h: stage.height };
    const viewport = this.cameraViewport;
    const sourceWidth = this.cameraFeed.videoWidth, sourceHeight = this.cameraFeed.videoHeight;
    const sourceKey = sourceWidth + 'x' + sourceHeight;
    if (!sourceWidth || !sourceHeight || !viewport.w || !viewport.h) return;
    if (this.cameraSourceKey && this.cameraSourceKey !== sourceKey) {
      this.scene.reset(); // Invalidate inference delivered for the previous camera orientation.
      this.paintHint(null);
      this.interruptSceneVisit();
      this.objectHands = null;
    }
    this.cameraSourceKey = sourceKey;
    const hands = this.objectHands;
    const mirrored = this.currentFacing === 'user';
    const tracks = this.scene.visible(now);
    const retainedId = this.hintLock?.id ?? this.carriedObject.lock?.sourceId ??
      (this.isSpawning ? this.revealFit?.id : null);
    const retained = this.scene.tracks.find(track => track.id === retainedId && !tracks.includes(track));
    if (retained) tracks.push(retained);
    this.spatialView = projectSceneRect(this.cameraFeed, { x: 0, y: 0, w: 1, h: 1 }, mirrored);
    if (this.peelCompleted && !this.isSpawning && !this.isDragging && !this.pinchStartDistance && !this.activeGesture) {
      const carried = this.carriedObject.update(tracks, !hands?.sourceSize || hands.sourceSize === sourceKey ? hands : null, now);
      this.scene.carriedAssociation = carried && { id: carried.sourceId, rect: carried.raw, at: carried.handAt };
    } else {
      this.scene.carriedAssociation = null;
    }
    if (this.visibleHint || this.revealFit || this.ground) this.depth.sample(this.cameraFeed, now, tracks
      .filter(track => track.label !== 'dining table').map(track => track.raw));
    const projected = tracks.flatMap(track => {
      const age = now - track.seen;
      if (track.handAnchor?.seen !== track.seen) track.handAnchor = null;
      if (hands && now - hands.at < 590 && track.lastHandSample !== hands.at) {
        track.lastHandSample = hands.at;
        const contact = hands.points.find(points => handContactsObject(track, [points]));
        track.handHits = contact ? (track.handHits || 0) + 1 : 0;
        if (track.handHits >= 2) {
          track.heldUntil = now + 1050;
          track.handAnchor ||= { seen: track.seen, origin: contact[9], palm: contact[9] };
        }
        if (track.handAnchor) {
          const palm = hands.points.map(hand => hand[9]).find(point =>
            Math.hypot(point.x - track.handAnchor.palm.x, point.y - track.handAnchor.palm.y) < 0.095);
          if (palm) track.handAnchor.palm = palm;
          else track.handAnchor = null;
        }
      }
      const tracked = { ...scenePredictedRect(track, now, track.rect) };
      if (track.handAnchor && age < 850 && now < track.heldUntil && now - (hands?.at ?? -Infinity) < 590) {
        const { origin, palm } = track.handAnchor;
        tracked.x = track.raw.x + arClamp(palm.x - origin.x, -0.19, 0.19);
        tracked.y = track.raw.y + arClamp(palm.y - origin.y, -0.19, 0.19);
      }
      const box = sceneIntersect(sceneProjectToView(this.spatialView, tracked, mirrored), viewport);
      const foreground = track.foreground?.mask.some(Boolean) && now - track.foreground.seen < 950 &&
        sceneOverlap(track.foreground.box, track.raw) >= 0.72 ? track.foreground : null;
      const visual = track.visual?.seen >= track.seen && now - track.visual.seen < 300 ? track.visual : null;
      const observed = visual?.rect || track.raw;
      const projected = sceneProjectToView(this.spatialView, observed, mirrored);
      const visible = sceneIntersect(projected, viewport);
      const cells = foreground ? sceneMaskCells(foreground, projected, mirrored, visible) : null;
      const area = cells ? cells.reduce((sum, cell) => sum + cell.w * cell.h, 0) : visible.w * visible.h;
      const placement = { id: track.id, label: track.label, score: track.score, rawScore: track.rawScore ?? track.score,
        hits: track.hits, stableOverlap: track.stableOverlap, misses: track.misses ?? 0,
        approximate: track.approximate, sourceWidth, sourceHeight, visual: Boolean(visual),
        firstSeen: track.firstSeen, firstDetectedAt: track.firstDetectedAt, detectedAt: track.detectedAt,
        measuredAt: visual?.seen ?? track.seen, box: { ...visible, area }, cells };
      const ready = this.isCurrentPlacement(placement, now);
      if (this.revealFit?.id === track.id && ready &&
          placement.measuredAt >= (this.revealFit.measuredAt ?? 0)) {
        this.revealFit.measuredAt = placement.measuredAt;
        this.revealFit.tracked = true;
      }
      const generic = track.label === SCENE_GENERIC_OBJECT;
      const fillsView = visible.w > viewport.w * 0.92 || visible.h > viewport.h * 0.92 ||
        visible.w * visible.h > viewport.w * viewport.h * 0.52;
      const handMoved = track.handAnchor && now - (hands?.at ?? -Infinity) < 330 &&
        !visual && sceneOverlap(tracked, track.raw) < .55;
      placement.anchor = ready && !handMoved && track.seen > (track.flowRejectedFrom ?? -Infinity) &&
        visible.w >= 9 && visible.h >= 9 && area > 0 && (!generic || !fillsView) ?
        sceneHintPatch(placement.box, cells) : null;
      let flowPlacement;
      if ((this.hintLock?.id === track.id || this.isSpawning && this.revealFit?.id === track.id) &&
          track.flow && now - track.flow.seen <= 100 &&
          track.flow.sourceTime >= track.seen - 140) {
        const flowView = sceneProjectToView(this.spatialView, track.flow.rect, mirrored);
        const flowBox = sceneIntersect(flowView, viewport);
        if (flowBox.w >= 9 && flowBox.h >= 9 && flowBox.w * flowBox.h >= flowView.w * flowView.h * .52) {
          const flowCells = foreground ? sceneMaskCells(foreground, flowView, mirrored, flowBox) : null;
          const anchor = sceneHintPatch(flowBox, flowCells);
          if (anchor) flowPlacement = { ...placement, box: { ...flowBox, area: flowCells ?
            flowCells.reduce((sum, cell) => sum + cell.w * cell.h, 0) : flowBox.w * flowBox.h },
            anchor, cells: flowCells, sizeLimit: placement.box, measuredAt: track.flow.seen, detectedFrom: track.flow.sourceTime };
        }
      }
      if (this.isSpawning && this.revealFit?.id === track.id && flowPlacement &&
          now - flowPlacement.detectedFrom <= 480 && flowPlacement.measuredAt >= this.revealFit.measuredAt) {
        this.revealFit.measuredAt = flowPlacement.measuredAt;
        this.revealFit.tracked = true;
      }
      return [{ ...track, tracked, box, placement, flowPlacement, foreground, held: now < track.heldUntil }];
    });
    this.sceneObjects = projected.filter(item => item.label !== 'person' && item.box.w >= 8 && item.box.h >= 8);
    this.updatePersonDistance(projected.find(item => item.label === 'person' && item.box.w >= 8 && item.box.h >= 8), now);
    if (this.mode !== 'HINT_SEARCHING') return;

    const previous = this.hintId;
    const target = this.maintainHint(projected.filter(item => item.label !== 'person'), now, viewport);
    if (target) {
      this.hintId = target.id;
      this.paintHint(target, viewport);
    } else if (this.visibleHint) {
      this.paintHint(null, viewport);
    }
    this.reselectHint.hidden = Boolean(target || previous == null ||
      tracks.some(item => item.id === previous && now - item.seen < 1100));
    if (!target) {
      const ready = this.scene.status === 'ready' || this.scene.localizerStatus === 'ready';
      this.setExploreText(previous != null ? '반짝이던 사물을 다시 비춰 주세요.' :
        ready ? '주변의 물체를 카메라에 천천히 비춰 보세요.' :
          this.scene.status === 'unavailable' && this.scene.localizerStatus === 'unavailable' ?
            '사물 인식을 시작하지 못했어요. 카메라를 다시 켜보세요.' : '사물 인식을 준비하고 있어요.');
      return;
    }
    this.setExploreText('반짝이는 곳을 클릭해 봐!');
    if (this.hintTiming?.id === target.id) this.hintTiming.guideAt ??= performance.now();
    if (previous !== target.id) sfx.playGlitterChime();
  }

  setExploreText(message) {
    if (this.exploreText.textContent !== message) this.exploreText.textContent = message;
  }

  resetSpatialScene() {
    this.stopTouchMove();
    this.lastTouchMove = null;
    this.touchRipple?.remove();
    this.interruptSceneVisit();
    this.depth.reset();
    this.leaveGround();
    this.objectHands = null;
    this.personDistance = null;
    this.personInterest = null;
    this.scenePerson = null;
    this.nextPersonInterest = 0;
    this.followedObject = null;
    this.observedObject = null;
  }

  leaveGround() {
    this.ground = null;
    this.wanderGoal = null;
    this.nextWander = 0;
    this.characterEl.classList.remove('spatially-grounded', 'spatial-tracking-lost');
    this.contactShadow.hidden = true;
    delete this.characterEl.dataset.walkDirection;
    this.clearOcclusion();
    if (this.characterMesh) this.characterMesh.strideRate = 1;
  }

  updatePersonDistance(person, now) {
    this.scenePerson = person || null;
    if (!person || !this.depth.ready(now)) {
      this.personDistance = null;
      return;
    }
    const mapTime = this.depth.map.at;
    const previous = this.personDistance;
    if (previous?.time === mapTime) return;
    const { x, y, w, h } = person.box;
    const center = x + w * 0.5;
    const mirrored = this.currentFacing === 'user';
    const top = this.depth.referencePoint(this.spatialView, center, y, mirrored);
    const bottom = this.depth.referencePoint(this.spatialView, center, y + h, mirrored);
    const height = Math.hypot(top.x - bottom.x, top.y - bottom.y);
    const near = this.depth.sampleScreen(this.spatialView, center, y + h * 0.45, mirrored);
    if (near === null) return;
    if (!previous || previous.id !== person.id) {
      this.personDistance = { id: person.id, time: mapTime, near, height, matches: 0 };
      return;
    }
    previous.time = mapTime;
    const nearer = near - previous.near;
    const growth = height / previous.height - 1;
    const moved = Math.abs(nearer) >= 0.105 && Math.abs(growth) >= 0.12 && Math.sign(nearer) === Math.sign(growth);
    previous.matches = moved ? previous.matches + 1 : 0;
    if (previous.matches >= 2 && now >= (this.nextPersonInterest || 0)) {
      this.personInterest = { id: person.id, approach: nearer > 0, until: now + 6000 };
      this.nextPersonInterest = now + 5500;
      this.personDistance = { id: person.id, time: mapTime, near, height, matches: 0 };
    } else if (Math.abs(growth) < 0.06) {
      previous.height += (height - previous.height) * 0.16;
      previous.near += (near - previous.near) * 0.16;
    }
  }

  followChangedObject(now) {
    const previous = this.followedObject;
    if (!previous || !this.depth.ready(now)) return null;
    const current = this.sceneObjects.find(item => item.id === previous.id);
    if (!current) return null;
    const view = this.spatialView;
    const mirrored = this.currentFacing === 'user';
    const x = current.box.x + current.box.w / 2;
    const y = current.box.y + current.box.h * 0.75;
    const point = this.depth.referencePoint(view, x, y, mirrored);
    const near = this.depth.sampleScreen(view, x, y, mirrored);
    const moved = Math.hypot((point.x - previous.x) * view.w, (point.y - previous.y) * view.h);
    const size = Math.sqrt(current.box.w * current.box.h) / this.depth.zoom();
    return moved > 42 || (near !== null && previous.near !== null &&
      (Math.abs(near - previous.near) > 0.11 || Math.abs(size / previous.size - 1) > 0.23))
      ? current : null;
  }

  rememberObject(target) {
    const x = target.box.x + target.box.w / 2;
    const y = target.box.y + target.box.h * 0.75;
    const view = this.spatialView;
    const mirrored = this.currentFacing === 'user';
    this.followedObject = { id: target.id,
      ...this.depth.referencePoint(view, x, y, mirrored),
      size: Math.sqrt(target.box.w * target.box.h) / this.depth.zoom(),
      near: this.depth.sampleScreen(view, x, y, mirrored) };
  }

  interruptSceneVisit(keepCarried = false, keepMotion = false) {
    this.realityObservation?.finish();
    if (this.sceneVisit != null || this.observeUntil || this.carriedFollow) {
      if (!keepMotion) this.stopMotion();
      this.charVel.x = this.charVel.y = 0;
    }
    this.sceneVisit = null;
    this.wanderGoal = null;
    this.observeUntil = 0;
    this.observedObject = null;
    this.explorationRoute = null;
    this.explorationRouteAt = -Infinity;
    this.explorationDistance = null;
    this.explorationSource = null;
    this.explorationWalking = false;
    this.visitVelocity = { x: 0, y: 0 };
    this.visitFootprint = null;
    this.waitingForTrackedObject = false;
    this.explorationState = 'waiting';
    if (!keepCarried) {
      this.carriedObject.reset();
      this.scene.carriedAssociation = this.carriedFollow = null;
    }
    this.objectExploration.reset();
    this.cancelObjectSpeech();
    this.nextSceneVisit = performance.now() + 1400;
  }

  touchObjectBox(item, view, now, mirrored = false) {
    if (!item) return null;
    const flow = item.flow;
    const liveFlow = flow && now - flow.seen <= 115 && now - flow.sourceTime <= 740 &&
      flow.sourceTime >= item.seen - 140;
    if (!liveFlow && !this.isCurrentPlacement(item.placement, now)) return null;
    const box = liveFlow
      ? sceneIntersect(sceneProjectToView(this.spatialView, flow.rect, mirrored), view)
      : item.box;
    return box.w >= 8 && box.h >= 8 ? box : null;
  }

  navigationFootprint() {
    const frame = this.characterMesh?.frameBounds || this.revealFit?.drawing || this.characterImg;
    const scale = this.renderScale ?? this.charScale;
    return { w: (frame.w ?? frame.offsetWidth) * scale, h: (frame.h ?? frame.offsetHeight) * scale };
  }

  beginTouchMove(x, y) {
    if (!this.useCamera || !this.cameraReady || this.currentFacing !== 'environment' ||
        !this.peelCompleted || this.isSpawning || this.isDragging || this.pinchStartDistance) return;
    const stage = this.arStage.getBoundingClientRect();
    const view = { x: stage.left, y: stage.top, w: stage.width, h: stage.height };
    if (!sceneContains(view, x, y)) return;
    const now = performance.now();
    const projection = projectSceneRect(this.cameraFeed, { x: 0, y: 0, w: 1, h: 1 }, false);
    const render = { x: x - view.x, y: y - view.y };
    const camera = projection.w > 0 && projection.h > 0 ? {
      x: (x - projection.x) / projection.w * this.cameraFeed.videoWidth,
      y: (y - projection.y) / projection.h * this.cameraFeed.videoHeight
    } : null;
    const previous = this.touchMove;
    const position = { x: this.charPos.x + this.deviceParallax.x, y: this.charPos.y + this.deviceParallax.y };
    const currentView = this.cameraViewport;
    let selection = null;
    if (this.spatialView && currentView && ['x', 'y', 'w', 'h'].every(key => currentView[key] === view[key])) {
      for (const item of this.sceneObjects) {
        const box = this.touchObjectBox(item, view, now);
        if (!box || !sceneContains(box, x, y)) continue;
        if (!selection || box.w * box.h < selection.box.w * selection.box.h) selection = { item, box };
      }
    }
    const velocity = previous?.velocity ?? this.carriedFollow?.velocity ?? { x: 0, y: 0 };
    // An intentional change of direction should start turning immediately, even mid-stride.
    const reversing = velocity.x * (x - position.x) + velocity.y * (y - position.y) < 0;
    const keepSpeed = reversing ? Math.min(1, 55 / Math.max(1, Math.hypot(velocity.x, velocity.y))) : 1;
    if (!previous) {
      clearTimeout(this.motionTimeout);
      this.interruptSceneVisit(true, true);
      if (this.activeGesture || !(this.characterMesh?.motion === 'walk' ||
          this.bodyWrapper.classList.contains('is-walking'))) this.stopMotion();
      this.carriedFollow = null;
      this.leaveGround();
    }
    if (selection && this.realityObservation?.target?.id !== selection.item.id) {
      this.realityObservation?.discover(selection.item);
    } else if (!selection) {
      this.realityObservation?.finish();
    }
    this.charVel.x = this.charVel.y = 0;
    const scale = this.renderScale ?? this.charScale;
    const footprint = this.navigationFootprint();
    this.touchMove = this.lastTouchMove = {
      tappedAt: now, screen: { x, y }, render, camera,
      relative: { x: render.x / view.w, y: render.y / view.h },
      goal: { x, y }, targetId: selection?.item.id ?? null,
      side: selection && position.x > selection.box.x + selection.box.w / 2 ? 1 : -1,
      scale,
      footprint: {
        x: Math.max(8, footprint.w / 2) + 8,
        y: Math.max(8, footprint.h / 2) + 8
      },
      parallax: { ...this.deviceParallax },
      velocity: { x: velocity.x * keepSpeed, y: velocity.y * keepSpeed }
    };
    if (Math.abs(x - position.x) > 5) this.charFacing = Math.sign(x - position.x);
    this.showTouchRipple(render);
  }

  showTouchRipple(point) {
    this.touchRipple?.remove();
    const ripple = document.createElement('span');
    ripple.className = 'ar-touch-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.left = point.x + 'px';
    ripple.style.top = point.y + 'px';
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    this.arStage.append(ripple);
    this.touchRipple = ripple;
  }

  stopTouchMove() {
    if (!this.touchMove) return;
    this.touchMove = null;
    this.stopMotion();
    this.explorationWalking = false;
    if (this.characterMesh) this.characterMesh.strideRate = 1;
    this.nextSceneVisit = performance.now() + 450;
    if (this.realityObservation) this.realityObservation.resumeAt = this.nextSceneVisit;
  }

  updateTouchMove(now, elapsed) {
    const move = this.touchMove;
    if (!move) return false;
    const view = this.cameraViewport;
    if (!this.cameraReady || !view?.w || !view.h) {
      this.stopTouchMove();
      return true;
    }
    // Camera motion changes the target projection, without adding a second jump from the gyro offset.
    this.charPos.x += move.parallax.x - this.deviceParallax.x;
    this.charPos.y += move.parallax.y - this.deviceParallax.y;
    Object.assign(move.parallax, this.deviceParallax);
    const position = { x: this.charPos.x + this.deviceParallax.x, y: this.charPos.y + this.deviceParallax.y };
    const halfW = Math.min(view.w / 2 - 1, move.footprint.x);
    const halfH = Math.min(view.h / 2 - 1, move.footprint.y);
    const item = move.targetId == null ? null : this.sceneObjects.find(item => item.id === move.targetId);
    const box = item && this.touchObjectBox(item, view, now);
    let next, boundary;
    if (box) {
      // Existing relative depth can suggest a reachable edge. The tracked box supplies screen position.
      const support = this.depth.ready(now) && this.spatialView &&
        arSupportPoint(this.depth, this.spatialView, { ...item, box }, move.side,
          { w: innerWidth, h: innerHeight }, false);
      const route = arExploreRoute(position, box, view, { x: halfW, top: halfH, bottom: halfH },
        move.side, support?.y ?? box.y + box.h * .69);
      if (route) {
        move.goal = route.goal;
        [next] = route.points;
        boundary = route.blocked;
      }
    } else if (move.targetId == null) {
      move.goal = {
        x: arClamp(view.x + view.w * move.relative.x, view.x + halfW, view.x + view.w - halfW),
        y: arClamp(view.y + view.h * move.relative.y, view.y + halfH, view.y + view.h - halfH)
      };
      next = move.goal;
    }
    if (next) move.missingAt = null;
    else {
      move.goal = null;
      move.missingAt ??= now;
      if (now - move.missingAt >= 420) {
        this.stopTouchMove();
        return true;
      }
      next = position;
    }

    const dx = next.x - position.x, dy = next.y - position.y;
    const distance = Math.hypot(dx, dy);
    const dt = Math.min(.04, elapsed);
    const speed = Math.hypot(move.velocity.x, move.velocity.y);
    if (next === move.goal && distance <= 3 && speed < 24) {
      if (box) this.aimAtSceneObject({ box });
      this.stopTouchMove();
      return true;
    }
    if (!dt) return true;

    // Keep enough drive to clear a route corner before applying the final stopping radius.
    const steer = next !== move.goal && distance > 0 ? Math.max(1, 5 / distance) : 1;
    const velocity = arFollowVelocity(move.velocity, dx * steer, dy * steer, 320, dt);
    const length = Math.hypot(velocity.x, velocity.y);
    const travel = Math.min(distance, length * dt);
    let stepX = velocity.x * travel / Math.max(1, length);
    let stepY = velocity.y * travel / Math.max(1, length);
    if (boundary && !arExploreInside(position, boundary) && arRayBox(position, { x: stepX, y: stepY }, boundary, 1)) {
      stepX = dx * travel / Math.max(1, distance);
      stepY = dy * travel / Math.max(1, distance);
    }
    move.velocity = next === position ? { x: 0, y: 0 } : { x: stepX / dt, y: stepY / dt };
    this.charPos.x += stepX;
    this.charPos.y += stepY;
    if (Math.hypot(stepX, stepY) > .1) {
      if (stepX * dx + stepY * dy > 0) move.responseMs ??= Math.max(0, performance.now() - move.tappedAt);
      if (Math.abs(move.velocity.x) > 10 && stepX * dx >= 0) this.charFacing = Math.sign(move.velocity.x);
      if (this.characterMesh?.motion !== 'walk') this.characterMesh?.play('walk');
      if (this.characterMesh) this.characterMesh.strideRate = arClamp(length / 165, .55, 1.8);
      else this.bodyWrapper.classList.add('is-walking');
      this.explorationWalking = true;
    } else if (!move.goal && this.explorationWalking) {
      this.stopMotion();
      this.explorationWalking = false;
    }
    return true;
  }

  updateCarriedFollow(now, elapsed) {
    const view = this.cameraViewport;
    if (!this.useCamera || !this.cameraReady || !this.peelCompleted || this.pinchStartDistance || this.activeGesture ||
        !view?.w || !view.h || !this.spatialView) return false;
    const tracked = this.carriedObject.target;
    const target = tracked && now - tracked.handAt <= AR_CARRIED_HAND_AGE &&
      now - tracked.measuredAt <= (tracked.location === 'visual' ? AR_CARRIED_VISUAL_AGE : AR_CARRIED_OBJECT_AGE) ? tracked : null;
    const mirrored = this.currentFacing === 'user';
    const observed = target && sceneProjectToView(this.spatialView, target.raw, mirrored);
    const box = observed && sceneIntersect(observed, view);
    if (!box || box.w < 8 || box.h < 8) {
      if (!this.carriedFollow) return false;
      this.carriedObject.lose();
      this.scene.carriedAssociation = null;
      this.waitForSceneVisit('tracking-lost');
      this.cancelObjectSpeech();
      this.carriedFollow = null;
      this.waitingForTrackedObject = true;
      this.nextSceneVisit = now + 650;
      return true;
    }

    const position = { x: this.charPos.x + this.deviceParallax.x, y: this.charPos.y + this.deviceParallax.y };
    const center = arCarriedCenter(observed);
    if (this.carriedFollow?.id !== target.id) {
      this.interruptSceneVisit(true);
      clearTimeout(this.motionTimeout);
      this.leaveGround(); // A carried object may move in screen space with no reachable ground surface.
      this.carriedFollow = { id: target.id, scale: this.renderScale, side: position.x <= center.x ? -1 : 1,
        footprint: this.navigationFootprint(),
        center, at: target.positionAt, objectVelocity: { x: 0, y: 0 }, velocity: { x: 0, y: 0 },
        observed, detectorAt: target.measuredAt, display: { ...observed }, state: 'approach', moving: true };
      this.visitedObjects.add(target.id);
    }
    this.visitedObjects.add(target.sourceId);
    const follow = this.carriedFollow;
    this.explorationSource = 'palm';
    this.charVel.x = this.charVel.y = 0;
    if (target.positionAt > follow.at) {
      this.carryRate.tick(now);
      const dt = Math.max(.018, (target.positionAt - follow.at) / 1000);
      const dx = center.x - follow.center.x, dy = center.y - follow.center.y;
      const delta = Math.hypot(dx, dy);
      const factor = delta < 1.25 ? 0 : Math.min(1 / dt, 950 / delta);
      if (delta >= 3 && follow.motionAt == null) {
        follow.motionAt = target.positionAt;
        follow.motionX = dx;
        follow.motionY = dy;
      }
      const blend = 1 - Math.exp(-dt * 24);
      follow.objectVelocity.x += (dx * factor - follow.objectVelocity.x) * blend;
      follow.objectVelocity.y += (dy * factor - follow.objectVelocity.y) * blend;
      follow.center = center;
      follow.at = target.positionAt;
    }
    if (target.positionAt >= follow.at || target.measuredAt > follow.detectorAt && target.positionAt >= follow.at - 85) {
      follow.observed = observed;
      follow.detectorAt = target.measuredAt;
    }
    // A short horizon catches up between input samples. It stops growing before the next slow inference.
    const freshness = Math.max(0, Math.min(1, (130 - (now - follow.at)) / 75));
    const lead = .055 * freshness;
    const leadX = arClamp(follow.objectVelocity.x * lead, -26, 26);
    const leadY = arClamp(follow.objectVelocity.y * lead, -26, 26);
    const objectSpeed = Math.hypot(follow.objectVelocity.x, follow.objectVelocity.y) * freshness;
    const response = 1 - Math.exp(-elapsed * (!follow.moving && objectSpeed > 35 ? 68 : 44));
    for (const key of ['x', 'y', 'w', 'h']) {
      const predicted = follow.observed[key] + (key === 'x' ? leadX : key === 'y' ? leadY : 0);
      follow.display[key] += (predicted - follow.display[key]) * response;
    }
    follow.actualCenter = arCarriedCenter(sceneProjectToView(this.spatialView, target.actualRaw, mirrored));
    follow.predictedCenter = arCarriedCenter(follow.display);
    follow.box = sceneIntersect(follow.display, view);
    const halfW = Math.max(8, follow.footprint.w / 2);
    const halfH = Math.max(8, follow.footprint.h / 2);
    const padding = { x: halfW + 8, top: halfH + 8, bottom: halfH + 8 };
    const route = arExploreRoute(position, follow.box, view, padding, follow.side, follow.predictedCenter.y);
    follow.goal = route?.goal ?? null;
    this.explorationRoute = route && { ...route, from: position };
    this.explorationDistance = Math.hypot(
      Math.max(box.x - position.x, position.x - box.x - box.w, 0),
      Math.max(box.y - position.y, position.y - box.y - box.h, 0));
    if (!route) {
      this.waitForSceneVisit('path-blocked');
      follow.state = 'blocked';
      follow.velocity = { x: 0, y: 0 };
      return true;
    }

    const next = route.points[0];
    const dx = next.x - position.x, dy = next.y - position.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.hypot(follow.velocity.x, follow.velocity.y);
    const idleRadius = objectSpeed > 35 ? 2.5 : 6;
    const stopped = route.points.length === 1 && distance <= (follow.moving ? 4 : idleRadius) &&
      speed < 23 && !arExploreInside(position, route.blocked);
    if (stopped) {
      if (follow.moving) {
        this.stopMotion();
        this.characterMesh?.play('observe');
      }
      follow.moving = false;
      this.explorationWalking = false;
      follow.state = this.explorationState = 'arrived';
      follow.velocity = { x: 0, y: 0 };
      this.aimAtSceneObject({ box: observed });
      if (!target.estimated) {
        if (this.describedObjects.has(target.sourceId)) this.describedObjects.add(target.id);
        this.describeSceneObject(target, true);
        if (this.describedObjects.has(target.id)) this.describedObjects.add(target.sourceId);
      }
      return true;
    }
    follow.moving = true;
    follow.state = follow.state === 'approach' && objectSpeed < 30 ? 'approach' : 'following';
    this.explorationState = target.estimated ? 'following-estimate' : follow.state;
    if (this.characterMesh && this.characterMesh.motion !== 'walk') this.characterMesh.play('walk');
    if (!this.characterMesh) this.bodyWrapper.classList.add('is-walking');
    this.explorationWalking = true;
    const dt = Math.min(.05, elapsed);
    const cap = Math.min(490, 190 + objectSpeed * .68);
    const velocity = arFollowVelocity(follow.velocity, dx, dy, cap, dt);
    const travel = Math.min(distance, Math.hypot(velocity.x, velocity.y) * dt);
    const direction = Math.hypot(velocity.x, velocity.y) || 1;
    let stepX = velocity.x / direction * travel, stepY = velocity.y / direction * travel;
    if (!arExploreInside(position, route.blocked) && arRayBox(position, { x: stepX, y: stepY }, route.blocked, 1)) {
      stepX = dx * travel / Math.max(1, distance);
      stepY = dy * travel / Math.max(1, distance);
    }
    if (dt > 0) follow.velocity = { x: stepX / dt, y: stepY / dt };
    if (Math.abs(follow.velocity.x) > 18) this.charFacing = Math.sign(follow.velocity.x);
    else if (follow.moving && Math.abs(dx) > 13 && speed < 18) this.charFacing = Math.sign(dx);
    if (this.characterMesh) this.characterMesh.strideRate = arClamp(Math.hypot(follow.velocity.x, follow.velocity.y) / 150, .53, 1.8);
    this.charPos.x += stepX;
    this.charPos.y += stepY;
    if (follow.motionAt != null && stepX * follow.motionX + stepY * follow.motionY > Math.hypot(follow.motionX, follow.motionY) * .55) {
      follow.responseMs = Math.max(0, now - follow.motionAt);
      follow.motionAt = null;
    } else if (now - follow.motionAt > 520) follow.motionAt = null;
    return true;
  }

  updateSceneVisit(now, elapsed) {
    if (!this.useCamera || !this.cameraReady || !this.peelCompleted || !this.poseResult ||
        this.isDragging || this.pinchStartDistance || this.activeGesture || now < this.nextSceneVisit) return;
    const view = this.cameraViewport;
    if (!view?.w || !view.h) return;
    const position = this.ground ? { x: this.ground.x, y: this.ground.y } :
      { x: this.charPos.x + this.deviceParallax.x, y: this.charPos.y + this.deviceParallax.y };
    const items = this.sceneObjects.filter(item => item.label !== SCENE_GENERIC_OBJECT &&
      arExploreScore(item) >= AR_EXPLORATION_MIN_SCORE && this.isCurrentPlacement(item.placement, now) &&
      item.placement.box.w > 12 && item.placement.box.h > 12).map(item => ({
        ...item, box: item.placement.box
      }));
    const selection = this.objectExploration.pick(items, view, now, this.sceneVisit ?? this.observedObject, this.visitedObjects);
    if (selection?.source === 'point' && selection.item.id !== this.sceneVisit &&
        !(this.observeUntil && selection.item.id === this.observedObject)) {
      this.observeUntil = 0;
      this.observedObject = null;
      this.beginObjectVisit(selection.item, position, now, 'point');
    }
    if (this.observeUntil) {
      if (this.objectUtterance || now < this.observeUntil) {
        const observed = items.find(item => item.id === this.observedObject) ||
          (this.scenePerson?.id === this.observedObject ? this.scenePerson : null);
        if (observed) this.aimAtSceneObject(observed);
        return;
      }
      this.observeUntil = 0;
      this.observedObject = null;
      this.stopMotion();
    }
    const visitor = this.personInterest && this.scenePerson?.id === this.personInterest.id &&
      now <= this.personInterest.until && this.isCurrentPlacement(this.scenePerson.placement, now) ? this.scenePerson : null;
    const pointing = this.objectExploration.ray?.vector && now - this.objectExploration.ray.at <= 320;
    const followed = !pointing && this.followChangedObject(now);
    let target = items.find(item => item.id === this.sceneVisit) ||
      (visitor?.id === this.sceneVisit ? visitor : null);
    if (this.sceneVisit == null) {
      const requested = selection?.item || (followed && items.find(item => item.id === followed.id)) ||
        (!pointing && !this.objectExploration.auto && visitor);
      if (requested) {
        target = requested;
        this.beginObjectVisit(target, position, now, selection?.source || 'follow');
      }
    }
    if (!target) {
      if (this.sceneVisit != null) {
        this.waitForSceneVisit('tracking-lost');
        if (now > this.visitDeadline) {
          this.interruptSceneVisit();
          this.explorationState = 'tracking-lost';
          this.waitingForTrackedObject = true;
        }
      } else if (!pointing && !this.objectExploration.auto) {
        this.explorationState = this.waitingForTrackedObject ? 'tracking-lost' : 'waiting';
        if (!this.waitingForTrackedObject) this.wanderOnSupport(now, elapsed);
      } else {
        this.explorationState = pointing ? 'pointing' : 'stabilizing';
        this.wanderGoal = null;
        if (this.characterMesh?.motion === 'walk') this.stopMotion();
      }
      return;
    }
    if (now > this.visitDeadline) {
      this.visitedObjects.add(target.id);
      if (target.label === 'person') this.personInterest = null;
      if (target.id === this.followedObject?.id) this.followedObject = null;
      this.interruptSceneVisit();
      return;
    }
    this.charVel.x = this.charVel.y = 0;
    const { box } = target;
    const face = box.x + box.w / 2 >= position.x ? 1 : -1;
    this.explorationDistance = Math.hypot(
      Math.max(box.x - position.x, position.x - box.x - box.w, 0),
      Math.max(box.y - position.y, position.y - box.y - box.h, 0));
    if (target.label !== 'person' && this.objectExploration.cameraNear(target, view)) {
      this.finishSceneVisit(target, face, now);
      return;
    }
    if (this.ground && !this.depth.tracking) { this.waitForSceneVisit('tracking-lost'); return; }
    const { w: width, h: height } = this.visitFootprint ??= this.navigationFootprint();
    const padding = { x: Math.max(12, width / 2 + 7), top: this.ground ? 7 : Math.max(12, height / 2 + 7),
      bottom: this.ground ? Math.max(16, height + 7) : Math.max(12, height / 2 + 7) };
    const measured = this.ground && this.depth.ready(now);
    const surface = measured && arSupportPoint(this.depth, this.spatialView, target, this.approachSide,
      { w: innerWidth, h: innerHeight }, this.currentFacing === 'user');
    if ((this.ground || target.held || target.label === 'person') && !surface) {
      this.waitForSceneVisit('waiting-for-surface');
      this.aimAtSceneObject(target);
      if (target.held && this.characterMesh?.motion !== 'look-up') this.characterMesh?.play('look-up');
      return;
    }
    const preferredY = surface?.y ?? box.y + box.h * 0.81;
    const cached = this.explorationRoute;
    const next = cached?.points[0];
    const reused = cached && now - this.explorationRouteAt < 90 && next &&
      Math.hypot(next.x - position.x, next.y - position.y) > 8 &&
      Math.abs(box.x - cached.box.x) + Math.abs(box.y - cached.box.y) +
      Math.abs(box.w - cached.box.w) + Math.abs(box.h - cached.box.h) < 6;
    const obstacles = this.ground || reused ? [] : items.filter(item => item.id !== target.id &&
      !item.held && item.label !== 'dining table' && item.box.w * item.box.h < view.w * view.h * 0.24)
      .slice(0, 3).map(item => item.box);
    const route = reused ? cached : arExploreRoute(position, box, view, padding, this.approachSide, preferredY, obstacles);
    if (!reused) this.explorationRouteAt = now;
    this.explorationRoute = route && { ...route, from: position, box };
    if (!route) { this.waitForSceneVisit('path-blocked'); return; }
    const [waypoint] = route.points;
    const distance = Math.hypot(waypoint.x - position.x, waypoint.y - position.y);
    const remaining = Math.hypot(route.goal.x - position.x, route.goal.y - position.y);
    const onEdge = this.ground ? remaining < 7 : remaining <= 1 ||
      (remaining < 3.5 && Math.hypot(this.visitVelocity.x, this.visitVelocity.y) < 27);
    if (route.points.length === 1 && onEdge && !arExploreInside(position, route.blocked)) {
      this.finishSceneVisit(target, face, now);
      return;
    }
    this.explorationState = 'walking';
    if (this.ground) {
      const mirrored = this.currentFacing === 'user';
      const near = this.supportDepthAt(waypoint.x, waypoint.y) ??
        this.depth.sampleScreen(this.spatialView, waypoint.x, waypoint.y, mirrored);
      if (near === null) { this.waitForSceneVisit('waiting-for-surface'); return; }
      const waypointChanged = !this.routeWaypoint ||
        Math.hypot(this.routeWaypoint.x - waypoint.x, this.routeWaypoint.y - waypoint.y) > 20;
      if (waypointChanged) this.spatialGoal = null;
      this.routeWaypoint = waypoint;
      if (this.moveOnSupport(target, { ...waypoint, near }, now, elapsed, route.blocked) && route.points.length === 1 &&
          Math.hypot(this.ground.x - route.goal.x, this.ground.y - route.goal.y) < 14 &&
          !arExploreInside(this.ground, route.blocked)) this.finishSceneVisit(target, face, now);
      return;
    }
    clearTimeout(this.motionTimeout);
    const dx = waypoint.x - position.x, dy = waypoint.y - position.y;
    const dt = Math.min(.05, elapsed);
    const steer = route.points.length > 1 && distance > 0 ? Math.max(1, 7 / distance) : 1;
    const velocity = arFollowVelocity(this.visitVelocity, dx * steer, dy * steer, 120, dt);
    const speed = Math.hypot(velocity.x, velocity.y);
    const travel = Math.min(distance, speed * dt);
    let stepX = velocity.x * travel / Math.max(1, speed);
    let stepY = velocity.y * travel / Math.max(1, speed);
    if (!arExploreInside(position, route.blocked) && arRayBox(position, { x: stepX, y: stepY }, route.blocked, 1)) {
      stepX = dx * travel / Math.max(1, distance);
      stepY = dy * travel / Math.max(1, distance);
    }
    if (dt > 0) this.visitVelocity = { x: stepX / dt, y: stepY / dt };
    if (Math.abs(velocity.x) > 10) this.charFacing = Math.sign(velocity.x);
    if (this.characterMesh && this.characterMesh.motion !== 'walk') this.characterMesh.play('walk');
    if (this.characterMesh) this.characterMesh.strideRate = arClamp(speed / 125, .55, 1.3);
    if (!this.characterMesh) this.bodyWrapper.classList.add('is-walking');
    this.explorationWalking = true;
    this.charPos.x += stepX;
    this.charPos.y += stepY;
    this.visitDeadline = now + 16000;
  }

  beginObjectVisit(target, position, now, source) {
    this.cancelObjectSpeech();
    this.visitFootprint = null;
    this.wanderGoal = null;
    this.spatialGoal = this.routeWaypoint = this.explorationRoute = null;
    this.explorationWalking = false;
    this.waitingForTrackedObject = false;
    this.explorationDistance = null;
    this.explorationState = 'selected';
    this.explorationSource = source;
    this.approachSide = position.x <= target.box.x + target.box.w / 2 ? -1 : 1;
    this.sceneVisit = target.id;
    this.visitDeadline = now + 16000;
    this.objectExploration.closeView = null;
  }

  waitForSceneVisit(state) {
    if (this.explorationWalking || this.characterMesh?.motion === 'walk') this.stopMotion();
    this.explorationWalking = false;
    this.visitVelocity = { x: 0, y: 0 };
    this.charVel.x = this.charVel.y = 0;
    if (state === 'tracking-lost' || state === 'waiting-for-surface') {
      this.explorationRoute = this.explorationDistance = this.spatialGoal = this.routeWaypoint = null;
    }
    this.explorationState = state;
  }

  moveOnSupport(target, surface, now, elapsed, selectedBoundary) {
    const mirrored = this.currentFacing === 'user';
    if (!this.ground) return false;
    if (target.label === 'person' && this.personInterest?.approach) surface.y = Math.min(surface.y, innerHeight - 58);
    const destination = arWorldFromScreen(this.depth, this.spatialView, surface, mirrored);
    this.spatialGoal ||= { ...destination };
    const blend = Math.min(1, elapsed * 4.5);
    for (const key of ['x', 'y', 'z']) this.spatialGoal[key] += (destination[key] - this.spatialGoal[key]) * blend;
    let goal = arProjectWorld(this.depth, this.spatialView, this.spatialGoal, mirrored);
    const crossesSelectedObject = point => selectedBoundary && !arExploreInside(this.ground, selectedBoundary) &&
      arRayBox(this.ground, { x: point.x - this.ground.x, y: point.y - this.ground.y }, selectedBoundary, 1);
    if (crossesSelectedObject(goal)) {
      if (crossesSelectedObject(surface)) { this.waitForSceneVisit('path-blocked'); return false; }
      this.spatialGoal = destination;
      goal = arProjectWorld(this.depth, this.spatialView, destination, mirrored);
    }
    const obstacles = this.sceneObjects.filter(item => item.id !== target.id && !item.held &&
      !['flower', 'dining table'].includes(item.label)).flatMap(item => {
      const { x, y, w, h } = item.box;
      const near = this.depth.sampleScreen(this.spatialView, x + w * 0.5, y + h * 0.87, mirrored);
      return near === null ? [] : [{ box: item.box, near }];
    });
    const block = arObstacleOnPath(this.ground, goal, obstacles,
      this.characterMesh.width * (this.renderScale ?? this.ground.scale) * 0.19);
    if (block) {
      // Keep the current side while the route bends around the obstacle's footprint.
      const side = this.ground.x <= block.x ? -1 : 1;
      const x = arClamp(block.x + side * (block.footprintX + 12), 24, innerWidth - 24);
      const y = arClamp(block.y + Math.sign(goal.y - this.ground.y || 1) * block.footprintY, 65, innerHeight - 38);
      const near = this.supportDepthAt(x, y);
      if (near !== null && !crossesSelectedObject({ x, y }) && Math.hypot(x - this.ground.x, y - this.ground.y) >= 10) {
        const waypoint = arWorldFromScreen(this.depth, this.spatialView, { x, y, near }, mirrored);
        this.walkWorldTo(waypoint, elapsed);
        this.visitDeadline = now + 16000;
      } else if (this.characterMesh.motion === 'walk') {
        this.stopMotion();
      }
      return false;
    }
    const arrived = this.walkWorldTo(this.spatialGoal, elapsed);
    if (!arrived) this.visitDeadline = now + 16000;
    return arrived;
  }

  walkWorldTo(destination, elapsed) {
    const mirrored = this.currentFacing === 'user';
    const step = arWalkWorld(this.depth, this.spatialView, this.ground.world, destination, mirrored, elapsed,
      this.characterMesh.walkingStride() * (this.renderScale ?? this.ground.scale));
    this.ground.world = step.world;
    Object.assign(this.ground, arProjectWorld(this.depth, this.spatialView, step.world, mirrored));
    if (!step.arrived) {
      clearTimeout(this.motionTimeout);
      if (Math.abs(step.dx) > 5) this.charFacing = Math.sign(step.dx);
      this.characterMesh.strideRate = step.rate;
      if (this.characterMesh.motion !== 'walk') this.characterMesh.play('walk');
      const direction = Math.abs(step.depthDelta) < 0.04 ? 'side' : step.depthDelta > 0 ? 'near' : 'far';
      this.characterEl.dataset.walkDirection = direction;
      this.characterMesh.walkDirection = direction;
    }
    return step.arrived;
  }

  wanderOnSupport(now, elapsed) {
    if (!this.ground || !this.characterMesh || !this.depth.ready(now)) return;
    this.nextWander ||= now + 7000;
    if (!this.wanderGoal && now >= this.nextWander) {
      this.nextWander = now + 9000;
      const mirrored = this.currentFacing === 'user';
      const side = this.ground.x > innerWidth * 0.65 ? -1 : this.ground.x < innerWidth * 0.35 ? 1 : this.charFacing;
      for (const dy of [-80, 70, -45, 48]) {
        const x = this.ground.x + side * (Math.abs(dy) > 60 ? 46 : 75);
        const y = this.ground.y + dy;
        if (x < 30 || x > innerWidth - 30 || y < 75 || y > innerHeight - 50 || this.sceneObjects.some(({ box, held }) =>
          !held && x > box.x - 34 && x < box.x + box.w + 34 && y > box.y - 34 && y < box.y + box.h + 34)) continue;
        const near = this.supportDepthAt(x, y);
        if (near === null || Math.abs(near - this.ground.near) > 0.30) continue;
        this.wanderGoal = arWorldFromScreen(this.depth, this.spatialView, { x, y, near }, mirrored);
        break;
      }
    }
    if (this.wanderGoal && this.walkWorldTo(this.wanderGoal, elapsed)) {
      this.wanderGoal = null;
      this.stopMotion();
      delete this.characterEl.dataset.walkDirection;
    }
  }

  finishSceneVisit(target, face, now) {
    this.stopMotion();
    this.explorationWalking = false;
    this.visitVelocity = { x: 0, y: 0 };
    this.explorationState = target.label === 'person' || this.describedObjects.has(target.id) ? 'observing' : 'describing';
    this.charFacing = face;
    this.aimAtSceneObject(target);
    this.characterMesh?.play(target.label === 'person' ? 'observe' : 'reach');
    this.sceneVisit = null;
    this.visitedObjects.add(target.id);
    this.observeUntil = now + 2700;
    this.observedObject = target.id;
    delete this.characterEl.dataset.walkDirection;
    if (target.label === 'person') {
      const approached = this.personInterest?.approach;
      this.personInterest = null;
      if (approached) this.showCharacterSpeech('가까이 왔네! 반가워!');
    } else {
      this.rememberObject(target);
      this.describeSceneObject(target);
    }
  }

  aimAtSceneObject(target) {
    const { x, y, w, h } = target.box;
    const dx = x + w * 0.5 - (this.ground?.x ?? this.charPos.x + this.deviceParallax.x);
    if (Math.abs(dx) > 8) this.charFacing = Math.sign(dx);
    if (!this.characterMesh) return;
    const scale = this.renderScale ?? this.charScale;
    const centerY = this.ground
      ? this.ground.y - this.characterMesh.footOffset() * scale : this.charPos.y + this.deviceParallax.y;
    if (scale <= 0) return;
    this.characterMesh.sceneAim = { x: Math.abs(dx) / scale,
      y: (y + h * 0.52 - centerY) / scale };
  }

  projectGround() {
    if (!this.ground || !this.spatialView) return;
    this.characterEl.classList.toggle('spatial-tracking-lost', !this.depth.tracking);
    if (!this.depth.tracking) return;
    Object.assign(this.ground, arProjectWorld(this.depth, this.spatialView, this.ground.world, this.currentFacing === 'user'));
  }

  supportDepthAt(x, y) {
    const mirrored = this.currentFacing === 'user';
    const depths = [[x, y], [x - 10, y + 5], [x + 10, y + 5], [x, y + 9]].map(([u, v]) =>
      this.depth.sampleScreen(this.spatialView, u, v, mirrored));
    return depths.some(value => value === null) || Math.max(...depths) - Math.min(...depths) > 0.23
      ? null : arMedian(depths);
  }

  groundAtCurrentFeet(now) {
    if (this.ground || !this.characterMesh || !this.cameraReady || !this.depth.tracking || !this.depth.ready(now) ||
        !this.spatialView || Math.hypot(this.charVel.x, this.charVel.y) > 0.25) return;
    const mirrored = this.currentFacing === 'user';
    const x = this.charPos.x + this.deviceParallax.x;
    const feet = this.charPos.y + this.deviceParallax.y + this.characterMesh.footOffset() * (this.renderScale ?? this.charScale);
    for (const y of [feet, feet + 8, feet + 16, feet + 24, feet - 8]) {
      if (y < 60 || y > innerHeight - 22) continue;
      const near = this.supportDepthAt(x, y);
      if (near === null) continue;
      this.ground = { x, y, near, scale: this.charScale, viewZoom: this.depth.zoom(),
        world: arWorldFromScreen(this.depth, this.spatialView, { x, y, near }, mirrored) };
      this.characterEl.classList.add('spatially-grounded');
      return;
    }
  }

  updateGroundAppearance(now, elapsed) {
    if (!this.ground || !this.characterMesh) return;
    const actor = this.ground;
    if (!this.depth.tracking) { this.contactShadow.hidden = true; return; }
    const maxScale = Math.min(1.34, innerHeight * 0.58 / this.characterMesh.height);
    const cameraZoom = arClamp(this.depth.zoom() / (actor.viewZoom || 1), 0.72, 1.38);
    actor.cameraZ = actor.world.z / cameraZoom;
    actor.startZ ??= actor.world.z;
    const scale = this.revealFit ? arClamp((0.44 + 0.57 / actor.world.z) / (0.44 + 0.57 / actor.startZ), 0.50, 1.34) :
      arClamp(0.44 + 0.57 / actor.cameraZ, 0.50, Math.max(0.55, maxScale));
    actor.scale += (scale - actor.scale) * Math.min(1, elapsed * 3.7);
    const display = actor.display ??= { x: actor.x, y: actor.y };
    const blend = 1 - Math.exp(-elapsed * 29);
    display.x += (actor.x - display.x) * blend;
    display.y += (actor.y - display.y) * blend;
    this.charScale = actor.scale;
    this.charPos.x = display.x - this.deviceParallax.x;
    this.charPos.y = display.y - this.characterMesh.footOffset() * (this.renderScale ?? this.charScale) - this.deviceParallax.y;
    const size = (this.revealFit?.drawing.w ?? this.characterMesh.width) * (this.renderScale ?? actor.scale);
    this.contactShadow.hidden = false;
    this.contactShadow.style.left = (display.x - (this.cameraViewport?.x ?? 0)) + 'px';
    this.contactShadow.style.top = (display.y + 1 - (this.cameraViewport?.y ?? 0)) + 'px';
    this.contactShadow.style.width = Math.max(18, size * 0.62) + 'px';
    this.contactShadow.style.height = Math.max(5, size * (0.07 + actor.near * 0.045)) + 'px';
    this.contactShadow.style.opacity = String(0.42 + actor.near * 0.35);
  }

  clearOcclusion() {
    if (!this.occludedCanvas) return;
    this.occludedCanvas.style.removeProperty('mask-image');
    this.occludedCanvas.style.removeProperty('-webkit-mask-image');
    this.occludedCanvas = null;
  }

  updateOcclusion(now) {
    if (!this.ground || !this.characterMesh || !this.depth.ready(now)) {
      this.clearOcclusion();
      return;
    }
    if (now < (this.nextOcclusion || 0)) return;
    this.nextOcclusion = now + 180;
    const candidates = [...this.sceneObjects, this.scenePerson].filter(item =>
      item?.foreground && now - item.foreground.seen < 1650 && sceneOverlap(item.foreground.box, item.raw) > 0.45);
    if (!candidates.length) { this.clearOcclusion(); return; }
    const sprite = this.characterMesh.canvas;
    const bounds = sprite.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) { this.clearOcclusion(); return; }
    const bitmap = this.occlusionBitmap ||= document.createElement('canvas');
    bitmap.width = bitmap.height = 72;
    const context = bitmap.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 72, 72);
    let changed = false;
    const mirrored = this.currentFacing === 'user';
    const groundNear = arClamp((1 / (this.ground.cameraZ || this.ground.world.z) - 0.48) / 0.82, 0, 1);
    for (const { foreground, tracked } of candidates) {
      const { mask, size } = foreground;
      const projected = projectSceneRect(this.cameraFeed, tracked, mirrored);
      if (projected.x + projected.w < bounds.left || projected.x > bounds.right ||
          projected.y + projected.h < bounds.top || projected.y > bounds.bottom) continue;
      for (let row = 0; row < size; row++) {
        const y = projected.y + (row + 0.5) * projected.h / size;
        if (y < bounds.top || y > bounds.bottom) continue;
        for (let column = 0; column < size; column++) {
          if (!mask[row * size + column]) continue;
          const u = (column + 0.5) / size;
          const x = projected.x + (mirrored ? 1 - u : u) * projected.w;
          if (x < bounds.left || x > bounds.right) continue;
          const near = this.depth.sampleScreen(this.spatialView, x, y, mirrored);
          if (near === null || near <= groundNear + 0.105) continue;
          const screenPosition = (x - bounds.left) / bounds.width;
          const localX = (this.charFacing < 0 ? 1 - screenPosition : screenPosition) * 72;
          const localY = (y - bounds.top) / bounds.height * 72;
          const w = 72 * projected.w / size / bounds.width;
          const h = 72 * projected.h / size / bounds.height;
          context.clearRect(localX - w / 2 - 0.35, localY - h / 2 - 0.35, w + 0.7, h + 0.7);
          changed = true;
        }
      }
    }
    if (!changed) { this.clearOcclusion(); return; }
    const maskURL = 'url(' + bitmap.toDataURL('image/png') + ')';
    sprite.style.maskImage = maskURL;
    sprite.style.webkitMaskImage = maskURL;
    sprite.style.maskSize = '100% 100%';
    sprite.style.webkitMaskSize = '100% 100%';
    this.occludedCanvas = sprite;
  }

  getObjectVoice() {
    return window.speechSynthesis?.getVoices().find(voice => voice.localService && /^ko(?:-|$)/i.test(voice.lang));
  }

  enableObjectSpeech() {
    if (this.speechEnabled || !window.SpeechSynthesisUtterance || navigator.userActivation?.isActive === false) return;
    if (!window.speechSynthesis) return;
    const voice = this.getObjectVoice();
    this.speechEnabled = true;
    const unlock = new SpeechSynthesisUtterance('안녕');
    if (voice) unlock.voice = voice;
    unlock.lang = voice?.lang || 'ko-KR';
    unlock.volume = 0;
    window.speechSynthesis.resume();
    window.speechSynthesis.speak(unlock);
  }

  cancelObjectSpeech() {
    const previous = this.objectUtterance;
    this.objectUtterance = null;
    if (previous) window.speechSynthesis?.cancel();
    clearTimeout(this.objectSpeechTimer);
    this.characterEl.classList.remove('is-describing');
    if (this.objectSpeechText && this.speechEl.textContent === this.objectSpeechText) {
      clearTimeout(this.speechTimer);
      this.speechEl.classList.remove('show');
    }
    this.objectSpeechText = null;
  }

  describeSceneObject(target, exactOnly = false) {
    if (this.describedObjects.has(target.id)) return;
    const product = observedProduct(target, performance.now());
    const [label, description] = AR_EXPLORATION_LABELS[target.label] || SCENE_ITEMS[target.label] || [];
    const confidence = arExploreScore(target);
    const exact = AR_CARRIED_LABELS[target.label] || description;
    if (!product && exactOnly && (!exact || confidence < .76 || target.hits < 3)) return;
    this.cancelObjectSpeech();
    this.describedObjects.add(target.id);
    const text = product?.speech || (exactOnly ? exact : !label ? '여기에 물체가 있네! 어떤 모양인지 같이 살펴볼까?' :
      confidence >= 0.76 && target.hits >= 3 ? description :
        label + '처럼 보여. 어떤 모양인지 같이 살펴볼까?');
    this.objectSpeechText = text;
    this.showCharacterSpeech(text, 6500);
    this.speakObjectText(text);
  }

  speakObjectText(text) {
    const synthesis = window.speechSynthesis;
    if (!this.speechEnabled || !synthesis) return;
    const voice = this.getObjectVoice();
    // Safari may have an empty voice list even after a tap. Let it resolve ko-KR in that case.
    if (!voice && synthesis.getVoices().length) return;
    const utterance = new SpeechSynthesisUtterance(text);
    this.objectUtterance = utterance;
    clearTimeout(this.objectSpeechTimer);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'ko-KR';
    utterance.rate = 0.90;
    utterance.onstart = () => {
      if (this.objectUtterance === utterance) this.characterEl.classList.add('is-describing');
    };
    utterance.onend = utterance.onerror = () => {
      if (this.objectUtterance !== utterance) return;
      clearTimeout(this.objectSpeechTimer);
      this.objectUtterance = null;
      this.characterEl.classList.remove('is-describing');
    };
    this.objectSpeechTimer = setTimeout(() => {
      if (this.objectUtterance === utterance) this.cancelObjectSpeech();
    }, Math.max(9000, text.length * 235));
    try {
      synthesis.speak(utterance);
    } catch {
      this.cancelObjectSpeech();
      return;
    }
    return utterance;
  }

  updateCharacterTransform() {
    const tilt = this.characterMesh ? 0 : this.charVel.x * 1.5;
    const viewX = this.cameraViewport?.x ?? 0, viewY = this.cameraViewport?.y ?? 0;
    const parallaxX = this.useCamera ? this.deviceParallax.x : 0;
    const parallaxY = this.useCamera ? this.deviceParallax.y : 0;
    const ground = this.ground && this.characterMesh && this.depth.tracking ? this.ground : null;

    // 걷는 방향에 맞춰 좌우 플립
    if (Math.abs(this.charVel.x) > 0.35) {
      this.charFacing = this.charVel.x > 0 ? 1 : -1;
      const wrapper = this.bodyWrapper;
      if (wrapper && !wrapper.classList.contains('is-waving') && !wrapper.classList.contains('is-jumping')) {
        wrapper.classList.add('is-walking');
      }
    } else if (!this.isDragging && !this.explorationWalking) {
      const wrapper = this.bodyWrapper;
      if (wrapper && wrapper.classList.contains('is-walking') && Math.abs(this.charVel.x) < 0.15) {
        wrapper.classList.remove('is-walking');
      }
    }

    const applyScale = (scale) => {
      if (ground) {
        this.charPos.y = (ground.display?.y ?? ground.y) - this.characterMesh.footOffset() * scale - parallaxY;
      }
      if (this.speechEl.classList.contains('show') && scale > 0) {
        // Keep type at screen size and facing the reader while the character moves.
        const inverse = 1 / scale;
        this.speechEl.style.scale = (this.charFacing * inverse) + ' ' + inverse;
      }
      this.characterEl.style.transform = `translate3d(${this.charPos.x + parallaxX - viewX}px, ${this.charPos.y + parallaxY - viewY}px, 0) translate(-50%, -50%) rotate(${tilt}deg) scale(${this.charFacing * scale}, ${scale})`;
    };
    const fit = this.revealFit;
    if (!fit) {
      applyScale(this.charScale);
      return;
    }
    const original = fit.firstBox || fit.box;
    const desired = Math.min(fit.scale * this.charScale, this.carriedFollow?.scale ?? Infinity,
      this.touchMove?.scale ?? Infinity);
    if (!(desired > 0)) {
      this.renderScale = 0;
      applyScale(0);
      return;
    }
    const meshBounds = this.characterMesh?.frameBounds;
    let frame;
    if (meshBounds) {
      // The active rig has no CSS body animation or outer tilt. Its visible WebGL bounds are already in CSS pixels.
      frame = { w: meshBounds.w + 2, h: meshBounds.h + 2 };
    } else {
      applyScale(desired);
      const composed = this.characterScreenBounds();
      frame = { w: composed.w / desired, h: composed.h / desired };
    }
    const limit = Math.min(desired, arCharacterFit(fit.box, frame.w, frame.h),
      arCharacterFit(original, frame.w, frame.h));
    this.renderScale = arSmoothCharacterFit(this.renderScale, desired, limit, this.characterFrameElapsed ?? 0);
    applyScale(this.renderScale);
  }

  characterScreenBounds() {
    const bounds = this.characterMesh?.frameBounds || this.revealFit?.drawing;
    if (bounds) {
      const guard = this.characterMesh?.frameBounds ? 1 : 0.5;
      Object.assign(this.drawingBoundsMarker.style, {
        left: (bounds.x - guard) + 'px', top: (bounds.y - guard) + 'px',
        width: (bounds.w + 2 * guard) + 'px', height: (bounds.h + 2 * guard) + 'px'
      });
    }
    let { left, top, right, bottom } = this.drawingBoundsMarker.getBoundingClientRect();
    if (!this.characterMesh?.frameBounds && !this.bodyWrapper.classList.contains('rig-preparing')) {
      for (const node of [...Object.values(this.limbs), this.faceOverlay, ...this.faceOverlay.children]) {
        if (!node?.getClientRects().length) continue;
        const box = node.getBoundingClientRect();
        left = Math.min(left, box.left);
        top = Math.min(top, box.top);
        right = Math.max(right, box.right);
        bottom = Math.max(bottom, box.bottom);
      }
    }
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  debugCharacterBounds() {
    const canvas = this.peelCanvas;
    if (!this.isSpawning) return this.renderScale > 0 ? this.characterScreenBounds() : null;
    if (canvas.style.display === 'none' || !(this.peelRenderScale > 0) || this.spawnTiming?.firstVisibleAt == null) return null;
    const alpha = arAlphaBounds(canvas.getContext('2d'), canvas.width, canvas.height);
    if (!alpha) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = rect.width / canvas.width, sy = rect.height / canvas.height;
    return { x: rect.left + alpha.x * sx, y: rect.top + alpha.y * sy, w: alpha.w * sx, h: alpha.h * sy };
  }

  updateARDebug(now) {
    if (!this.arDebug || this.arDebug.hidden || now < (this.nextDebugUpdate || 0)) return;
    this.nextDebugUpdate = now + 170;
    const detection = this.scene.debugDetection;
    const hand = this.handDiagnostics;
    const actor = this.ground;
    const fit = this.revealFit;
    const target = fit || this.visibleHint;
    const selectedId = this.touchMove?.targetId ?? this.realityObservation?.target?.id ??
      this.sceneVisit ?? this.observedObject ?? this.objectExploration.point?.id ??
      this.objectExploration.auto?.id;
    const selected = this.sceneObjects.find(item => item.id === selectedId) ||
      (selectedId != null && this.scenePerson?.id === selectedId ? this.scenePerson : null);
    const actorBounds = fit && this.debugCharacterBounds();
    const overlay = this.debugOverlay.getBoundingClientRect();
    const roi = this.scene.handRegion && this.cameraReady && this.spatialView &&
      sceneIntersect(sceneProjectToView(this.spatialView, this.scene.handRegion, this.currentFacing === 'user'),
        this.cameraViewport);
    const carry = this.carriedFollow;
    const palm = this.carriedObject.palm && this.spatialView && this.cameraReady &&
      sceneProjectToView(this.spatialView, this.carriedObject.palm.bounds, this.currentFacing === 'user');
    const anchors = { object: this.peelCompleted ? selected?.placement.box : target?.box, hint: this.visibleHint ? this.hintPos : null,
      origin: this.revealOrigin, actor: actorBounds, roi, palm, carried: carry?.box };
    for (const [name, mark] of Object.entries(this.debugMarks)) {
      const bounds = anchors[name];
      mark.hidden = !bounds || (name === 'object' && !this.peelCompleted && target?.tracked === false);
      if (!bounds) continue;
      mark.style.left = (bounds.x - overlay.left) + 'px';
      mark.style.top = (bounds.y - overlay.top) + 'px';
      if (bounds.w == null) continue;
      mark.style.width = bounds.w + 'px';
      mark.style.height = bounds.h + 'px';
    }
    const sizeLimit = fit?.firstBox || fit?.box;
    const warning = actorBounds && sizeLimit && (actorBounds.w > sizeLimit.w + 0.1 || actorBounds.h > sizeLimit.h + 0.1 ||
      actorBounds.w * actorBounds.h > sizeLimit.area + 0.1);
    const fmt = value => Number.isFinite(value) ? value.toFixed(2) : '—';
    const xy = point => point ? fmt(point.x) + ', ' + fmt(point.y) : '—';
    const sample = this.objectExploration.ray;
    const ray = sample && now - sample.at <= 320 ? sample.vector : null;
    const route = this.explorationRoute;
    const actorPoint = this.peelCompleted ? (actor || {
      x: this.charPos.x + this.deviceParallax.x, y: this.charPos.y + this.deviceParallax.y
    }) : null;
    this.drawExplorationDebug(overlay, ray, route, actorPoint);
    const objects = this.sceneObjects.map(item => `${item.label} #${item.id} ${fmt(item.score)}${item.held ? ' held' : ''}`);
    const timings = this.hintTiming;
    const spawn = this.spawnTiming;
    const carryState = carry ? ({ approach: '접근', following: '추적', arrived: '도착', blocked: '대기' })[carry.state] :
      this.carriedObject.lost ? '추적 실패' : '대기';
    const direction = carry?.velocity && Math.hypot(carry.velocity.x, carry.velocity.y) > .5 ?
      Math.atan2(carry.velocity.y, carry.velocity.x) * 180 / Math.PI : null;
    const ms = value => Number.isFinite(value) ? Math.round(value) + ' ms' : '—';
    const sinceStart = value => ms(value - this.scene.startedAt);
    const touch = this.lastTouchMove;
    const moveMode = this.touchMove ? '터치 이동' : this.realityObservation?.busy ? '사물 관찰' : this.carriedFollow ? '손 추적' :
      this.sceneVisit != null ? '사물 추적' : '대기';
    this.arDebug.textContent = [
      `Camera ${this.cameraFeed.videoWidth || '–'}×${this.cameraFeed.videoHeight || '–'} / ${fmt(this.scene.cameraFps)} FPS / view ${fmt(this.cameraViewport?.w)}×${fmt(this.cameraViewport?.h)}`,
      `표시 ${fmt(this.renderRate.read(now))} FPS / 손 ${fmt(this.handRate.read(now))} FPS / 사물 인식 ${fmt(this.scene.detectionRate.read(now))} FPS / 추적 ${fmt(this.carryRate.read(now) ?? this.scene.trackRate.read(now))} FPS`,
      `Cover ${fmt(this.spatialView?.x)}, ${fmt(this.spatialView?.y)} / ${this.currentFacing === 'user' ? 'mirrored' : 'rear'}`,
      `EfficientDet-Lite0 v1 ${this.scene.precision || ''} / MediaPipe 0.10.21 / ${this.scene.status || 'waiting'}`,
      `Detection ${this.scene.lastDetection !== null && now - this.scene.lastDetection < 1300 ? fmt(1000 / this.scene.detectionInterval) : '—'} FPS / Mobile Object Localizer v1 ${this.scene.localizerStatus || 'waiting'}`,
      `Last inference ${detection?.model || '—'} / ${detection?.input || '—'} / model ${ms(detection?.inferenceMs)} / frame to result ${ms(detection?.elapsed)}`,
      `DODI labels ${Object.keys(SCENE_ITEMS).join(', ')}, person`,
      `Candidates ${detection?.candidates.map(item => `${item.label} ${fmt(item.score)}`).join(', ') || '—'}`,
      `First object ${sinceStart(this.scene.firstDetectionAt ?? NaN)} / hand ROI ${roi?.w > 0 ? fmt(roi.w) + '×' + fmt(roi.h) + ' px' : '—'}`,
      `Hint #${timings?.id ?? '—'} / score ${fmt(timings?.score)} / first result ${sinceStart(timings?.detectedAt)} / sparkle ${sinceStart(timings?.sparkleAt)} / guide ${sinceStart(timings?.guideAt)}`,
      `Frame → hint ${ms(timings?.sparkleAt - timings?.firstSeen)} / confirmation → hint ${ms(timings?.sparkleAt - timings?.confirmedAt)} / hint → guide ${ms(timings?.guideAt - timings?.sparkleAt)}`,
      `등장 · 클릭 ${sinceStart(spawn?.clickAt)} / 효과음 ${ms(spawn?.audioAt - spawn?.clickAt)} / 이미지 준비 ${ms(spawn?.imageReadyAt - spawn?.clickAt)} / 관절 데이터 ${ms((this.poseReadyAt ?? NaN) - spawn?.clickAt)} / 메시 ${ms(spawn?.meshReadyAt - spawn?.clickAt)}`,
      `클릭 기준 · 모션 시작 ${ms(spawn?.peelAt - spawn?.clickAt)} / 최초 표시 ${ms(spawn?.firstVisibleAt - spawn?.clickAt)} / 완전 등장 ${ms(spawn?.completeAt - spawn?.clickAt)} / 중복 차단 ${spawn?.blocked ?? 0}회`,
      `Tracked ${objects.join(', ') || '—'}`,
      `Hand ${hand?.candidate || 'waiting'} → ${hand?.confirmed || '—'} (${hand?.scores.map(fmt).join(', ') || '—'})`,
      `Index PIP ${xy(ray?.joint)} / DIP ${xy(ray?.middle)} / tip ${xy(ray?.tip)} / direction ${ray ? xy({ x: ray.dx, y: ray.dy }) : '—'}`,
      `Exploration ${this.explorationState || 'waiting'} / input ${this.explorationSource || '—'} / selection ${selected ? '#' + selected.id + ' ' + selected.label + ' ' + fmt(arExploreScore(selected)) : '—'}`,
      `Position ${xy(actorPoint)} / goal ${xy(route?.goal)} / object edge ${fmt(this.explorationDistance)}px`,
      `이동 ${moveMode} / 터치 ${xy(touch?.screen)} / 카메라 ${xy(touch?.camera)} px / 렌더 ${xy(touch?.render)} CSS px`,
      `터치 목표 ${xy(touch?.goal)} / 사물 #${touch?.targetId ?? '—'} / 캐릭터 ${xy(actorPoint)} / 이동 시작 ${ms(touch?.responseMs)}`,
      `손바닥 ${palm ? xy(palm) + ' / ' + fmt(palm.w) + '×' + fmt(palm.h) : '—'} / 상태 ${carryState}${carry && this.carriedObject.target?.estimated ? ' (손 기준 추정)' : ''}`,
      `따라가는 물체 #${carry?.id ?? '—'} / 중심 ${xy(carry?.center)} / 목표 ${xy(carry?.goal)} / 캐릭터 ${xy(actorPoint)}`,
      `실측 ${xy(carry?.actualCenter)} / 예측 ${xy(carry?.predictedCenter)} / 신뢰도 ${fmt(this.carriedObject.target?.rawScore ?? this.visibleHint?.rawScore)}`,
      `이동 방향 ${fmt(direction)}° / 속도 ${fmt(carry?.velocity ? Math.hypot(carry.velocity.x, carry.velocity.y) : 0)} px/s / 반응 ${ms(carry?.responseMs)}`,
      `반짝임 #${this.visibleHint?.id ?? '—'} ${this.hintStatus?.state || 'waiting'} / ${this.hintStatus?.reason || '—'} / 연속 실패 ${ms(now - (this.hintStatus?.missAt ?? NaN))}`,
      `Depth ${this.depth.ready(now) ? 'ready' : this.depth.status || 'waiting'} ${this.depth.inputEdge}px${this.depth.inferenceMs ? ` ${Math.round(this.depth.inferenceMs)}ms` : ''} / tracking ${this.depth.tracking ? 'OK' : 'lost'}`,
      `XYZ relative ${fmt(actor?.world.x)}, ${fmt(actor?.world.y)}, ${fmt(actor?.world.z)} / camera Z ${fmt(actor?.cameraZ)}`,
      `Object ${target ? '#' + target.id + ' ' + target.label + ' score ' + fmt(target.score) : '—'} / ${fmt(target?.box.w)}×${fmt(target?.box.h)}px / ${fmt(target?.box.area)}px²`,
      `Character ${fmt(actorBounds?.w)}×${fmt(actorBounds?.h)}px / scale ${fmt(this.isSpawning ? this.peelRenderScale : this.renderScale)}`,
      warning ? '⚠ 캐릭터 렌더링 크기가 사물 상한을 넘었어요.' : '',
      `Ground depth ${fmt(actor?.near)} / target Z ${fmt(this.sceneVisit ? this.spatialGoal?.z : this.wanderGoal?.z)} / ${this.characterEl.dataset.walkDirection || 'idle'}`
    ].join('\n');
  }

  drawExplorationDebug(overlay, ray, route, actor) {
    this.debugPaths.replaceChildren();
    const add = (name, cls, attrs) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', name);
      node.setAttribute('class', cls);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      this.debugPaths.append(node);
    };
    const line = (points, cls) => add('polyline', cls, {
      points: points.map(p => (p.x - overlay.left) + ',' + (p.y - overlay.top)).join(' ')
    });
    const dot = (p, cls) => add('circle', cls, { cx: p.x - overlay.left, cy: p.y - overlay.top, r: 5 });
    if (ray) {
      const length = Math.hypot(overlay.width, overlay.height) * 0.69;
      line([ray.joint, ray.middle, ray.tip, { x: ray.tip.x + ray.dx * length, y: ray.tip.y + ray.dy * length }], 'ar-debug-ray');
      for (const point of [ray.joint, ray.middle, ray.tip]) dot(point, 'ar-debug-ray');
    }
    if (route) {
      line([route.from, ...route.points], 'ar-debug-route');
      dot(route.goal, 'ar-debug-route');
    }
    if (actor) dot(actor, 'ar-debug-position');
  }

  startPhysicsLoop() {
    let previousFrame = null;
    const loop = (now) => {
      const elapsed = previousFrame === null ? 0 : Math.max(0, Math.min(0.05, (now - previousFrame) / 1000));
      previousFrame = now;
      this.characterFrameElapsed = elapsed;
      if (this.arView.classList.contains('active')) {
        this.renderRate.tick(now);
        const blend = 1 - Math.exp(-elapsed * 21);
        this.deviceParallax.x += (this.parallaxTarget.x - this.deviceParallax.x) * blend;
        this.deviceParallax.y += (this.parallaxTarget.y - this.deviceParallax.y) * blend;
        this.updateScene(now);
        if (!this.isSpawning && !this.touchMove) this.updateRevealFit(elapsed);
      }

      // 2. 캐릭터 바운스 & 관성 물리 연산 (스폰 진행 중에는 위치 변경 차단)
      if (!this.isDragging && !this.isSpawning && this.mode === 'CHARACTER_ACTIVE' && this.characterEl.style.display !== 'none') {
        if (!this.updateTouchMove(now, elapsed) && !this.realityObservation?.update(now, elapsed) &&
            !this.updateCarriedFollow(now, elapsed)) {
          if (!(this.waitingForTrackedObject && this.carriedObject.lost)) this.groundAtCurrentFeet(now);
          this.projectGround();
          this.updateSceneVisit(now, elapsed);
        }
        const damping = 0.94 ** (elapsed * 60);
        const travel = (1 - damping) / (1 - 0.94);
        this.charPos.x += this.charVel.x * travel;
        this.charPos.y += this.charVel.y * travel;
        this.charVel.x *= damping;
        this.charVel.y *= damping;

        const margin = 100;
        const w = window.innerWidth;
        const h = window.innerHeight;

        if (this.charVel.x < 0 && this.charPos.x < margin) {
          this.charPos.x = margin;
          this.charVel.x *= -0.6;
        } else if (this.charVel.x > 0 && this.charPos.x > w - margin) {
          this.charPos.x = w - margin;
          this.charVel.x *= -0.6;
        }

        if (this.charVel.y < 0 && this.charPos.y < margin + 60) {
          this.charPos.y = margin + 60;
          this.charVel.y *= -0.6;
        } else if (this.charVel.y > 0 && this.charPos.y > h - margin - 80) {
          this.charPos.y = h - margin - 80;
          this.charVel.y *= -0.6;
        }

        this.characterMesh?.render(now);
        this.updateGroundAppearance(now, elapsed);
        this.updateCharacterTransform();
        this.updateOcclusion(now);
      } else {
        this.characterMesh?.render(now);
        if (this.isDragging && this.revealFit && !this.isSpawning) this.updateCharacterTransform();
      }
      if (this.arView.classList.contains('active')) this.updateARDebug(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  spawnFairyDust(x, y, count = 16) {
    const stage = document.getElementById('ar-stage');
    const sparkles = ['✨', '⭐', '💫', '💛', '🌟'];
    for (let i = 0; i < count; i++) {
      const star = document.createElement('div');
      star.className = 'floating-star';
      star.textContent = sparkles[Math.floor(Math.random() * sparkles.length)];
      star.style.left = `${x}px`;
      star.style.top = `${y}px`;

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const distance = 60 + Math.random() * 90;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance;

      star.style.setProperty('--tx', `${tx}px`);
      star.style.setProperty('--ty', `${ty}px`);

      stage.appendChild(star);
      setTimeout(() => star.remove(), 1200);
    }
  }

  spawnCelebrationStars(originX, originY, count = 12) {
    const stage = document.getElementById('ar-stage');
    const x = originX || this.charPos.x;
    const y = originY || this.charPos.y;
    const emojis = ['⭐', '✨', '💖', '🎉', '🌟', '🍭'];

    for (let i = 0; i < count; i++) {
      const star = document.createElement('div');
      star.className = 'floating-star';
      star.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      star.style.left = `${x}px`;
      star.style.top = `${y}px`;

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5);
      const distance = 80 + Math.random() * 120;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance;

      star.style.setProperty('--tx', `${tx}px`);
      star.style.setProperty('--ty', `${ty}px`);

      stage.appendChild(star);
      setTimeout(() => star.remove(), 1200);
    }
  }

  // ========================================================
  // [요구사항 2] AR 스냅샷(사진 촬영) & 폴라로이드 앨범 자동 저장
  // ========================================================
  playSnapshotFeedback() {
    sfx.playShutter();

    const flash = document.getElementById('flash-overlay');
    flash.classList.add('flash');
    setTimeout(() => flash.classList.remove('flash'), 180);
  }

  takeSnapshot() {
    this.playSnapshotFeedback();

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const snapshotCanvas = document.createElement('canvas');
    snapshotCanvas.width = w * dpr;
    snapshotCanvas.height = h * dpr;
    const ctx = snapshotCanvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // 1. 카메라 비디오 피드 또는 가상 방 배경 캡처
    if (this.useCamera && this.cameraFeed.readyState >= 2) {
      const vW = this.cameraFeed.videoWidth;
      const vH = this.cameraFeed.videoHeight;
      const ratio = Math.max(w / vW, h / vH);
      const centerShiftX = (w - vW * ratio) / 2;
      const centerShiftY = (h - vH * ratio) / 2;
      ctx.drawImage(this.cameraFeed, 0, 0, vW, vH, centerShiftX, centerShiftY, vW * ratio, vH * ratio);
    } else {
      // 차분한 파스텔 톤 어린이 놀이방 일러스트 배경 합성
      // 1. 벽면 상단 (아이보리 톤 & 도트)
      const wallH = h * 0.38;
      const wallGrad = ctx.createLinearGradient(0, 0, 0, wallH);
      wallGrad.addColorStop(0, '#F9F6F0');
      wallGrad.addColorStop(1, '#F3ECE1');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, w, wallH);

      // 창문 & 햇살
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(w * 0.78, wallH * 0.18, 76, 76);
      ctx.fillStyle = '#D4EAF7';
      ctx.fillRect(w * 0.78 + 4, wallH * 0.18 + 4, 68, 68);
      ctx.font = '28px sans-serif';
      ctx.fillText('☀️', w * 0.78 + 34, wallH * 0.18 + 32);
      ctx.font = '18px sans-serif';
      ctx.fillText('☁️', w * 0.78 + 10, wallH * 0.18 + 58);

      // 액자
      ctx.fillStyle = '#E5D5C0';
      ctx.fillRect(w * 0.09, wallH * 0.22, 68, 54);
      ctx.fillStyle = '#FDFBF7';
      ctx.fillRect(w * 0.09 + 3, wallH * 0.22 + 3, 62, 48);
      ctx.font = '24px sans-serif';
      ctx.fillText('🌈', w * 0.09 + 18, wallH * 0.22 + 34);

      // 원목 걸레받이 몰딩
      ctx.fillStyle = '#D4C3AC';
      ctx.fillRect(0, wallH - 10, w, 10);

      // 2. 파스텔 폼 퍼즐 매트 바닥
      const floorH = h - wallH;
      const tileCols = 4;
      const tileRows = 2;
      const tileW = w / tileCols;
      const tileH = floorH / tileRows;
      const tileColors = [
        ['#E2ECE8', '#F8F5EC', '#F4E9E6', '#E2ECF3'],
        ['#F8F2DF', '#EAE8F2', '#E2ECE8', '#F8F5EC']
      ];

      for (let r = 0; r < tileRows; r++) {
        for (let c = 0; c < tileCols; c++) {
          ctx.fillStyle = tileColors[r][c];
          ctx.fillRect(c * tileW, wallH + r * tileH, tileW - 2, tileH - 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
          ctx.strokeRect(c * tileW + 1, wallH + r * tileH + 1, tileW - 4, tileH - 4);
        }
      }

      // 3. 바닥 상호작용 사물 오버레이 (원목 블록, 구름 쿠션, 장난감 차, 곰돌이, 화분)
      // 블록 탑 (A, B, C, ▲)
      const bx = w * 0.08;
      const by = wallH + floorH * 0.62;
      ctx.fillStyle = '#A7C5D9'; ctx.fillRect(bx, by, 28, 18);
      ctx.fillStyle = '#F6D88E'; ctx.fillRect(bx, by - 20, 28, 18);
      ctx.fillStyle = '#ECA498'; ctx.fillRect(bx, by - 40, 28, 18);
      ctx.font = '14px sans-serif'; ctx.fillStyle = '#2B4E68'; ctx.fillText('▲', bx + 6, by - 46);

      // 구름 쿠션
      const cx = w * 0.3;
      const cy = wallH + floorH * 0.72;
      ctx.fillStyle = '#FFFDF8';
      ctx.beginPath();
      ctx.ellipse(cx + 30, cy + 18, 36, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '18px sans-serif'; ctx.fillText('⭐', cx + 45, cy + 6);

      // 장난감 자동차
      const carX = w * 0.54;
      const carY = wallH + floorH * 0.75;
      ctx.fillStyle = '#D98274';
      ctx.fillRect(carX, carY, 48, 14);
      ctx.fillStyle = '#B4C6D4';
      ctx.fillRect(carX + 10, carY - 12, 22, 12);
      ctx.fillStyle = '#2D3748';
      ctx.beginPath(); ctx.arc(carX + 8, carY + 14, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(carX + 40, carY + 14, 6, 0, Math.PI * 2); ctx.fill();

      // 곰돌이 인형
      const tx = w * 0.84;
      const ty = wallH + floorH * 0.65;
      ctx.font = '36px sans-serif';
      ctx.fillText('🧸', tx, ty);

      // 화분
      ctx.font = '30px sans-serif';
      ctx.fillText('🪴', w * 0.03, wallH + floorH * 0.45);
    }

    // 2. 캐릭터 및 의인화 요소 합성
    if (this.mode === 'CHARACTER_ACTIVE' && this.characterEl.style.display !== 'none') {
      const imgRect = this.characterImg.getBoundingClientRect();
      const cx = this.charPos.x;

      // 부드러운 캐릭터 바닥 그림자
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, imgRect.bottom + 12, imgRect.width * 0.42, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // 사물 의인화 활성화 상태일 때 형태에 어울리는 팔다리만 드로잉
      const showOverlays = !this.characterMesh && !this.bodyWrapper.classList.contains('rig-preparing');
      const armsVisible = showOverlays && this.limbs.armLeft && this.limbs.armLeft.style.display !== 'none';
      const legsVisible = showOverlays && this.limbs.legLeft && this.limbs.legLeft.style.display !== 'none';
      if (armsVisible || legsVisible) {
        ctx.save();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#2D3748';
        ctx.fillStyle = '#FFFFFF';

        if (armsVisible) {
          // 왼팔
          ctx.beginPath();
          ctx.arc(imgRect.left - 16, imgRect.top + imgRect.height * 0.38, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // 오른팔
          ctx.beginPath();
          ctx.arc(imgRect.right + 16, imgRect.top + imgRect.height * 0.38, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (legsVisible) {
          // 다리 & 신발
          ctx.fillStyle = '#2D3748';
          ctx.fillRect(imgRect.left + imgRect.width * 0.3 - 4, imgRect.bottom - 4, 8, 18);
          ctx.fillRect(imgRect.left + imgRect.width * 0.7 - 4, imgRect.bottom - 4, 8, 18);

          ctx.fillStyle = '#FF5A5F';
          ctx.beginPath();
          ctx.ellipse(imgRect.left + imgRect.width * 0.3, imgRect.bottom + 16, 12, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(imgRect.left + imgRect.width * 0.7, imgRect.bottom + 16, 12, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
      }

      // 그림 캐릭터 몸체
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      if (this.characterMesh) {
        const canvas = this.characterMesh.canvas;
        const rect = canvas.getBoundingClientRect();
        ctx.translate(this.charFacing < 0 ? rect.right : rect.left, rect.top);
        ctx.scale(this.charFacing, 1);
        ctx.drawImage(canvas, 0, 0, rect.width, rect.height);
      } else {
        ctx.drawImage(this.characterImg, imgRect.left, imgRect.top, imgRect.width, imgRect.height);
      }
      ctx.restore();

      // 의인화 얼굴 오버레이 (눈 + 시선 + 입 & 볼터치)
      const faceVisible = showOverlays && this.faceOverlay && this.faceOverlay.style.display !== 'none';
      if (faceVisible) {
        const eyeLeftEl = document.getElementById('eye-left');
        const eyeRightEl = document.getElementById('eye-right');
        const mouthEl = document.getElementById('character-mouth');
        if (eyeLeftEl && eyeRightEl) {
          const elRect = eyeLeftEl.getBoundingClientRect();
          const erRect = eyeRightEl.getBoundingClientRect();

          [elRect, erRect].forEach(r => {
            const ecx = r.left + r.width / 2;
            const ecy = r.top + r.height / 2;
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#2D3748';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ecx, ecy, r.width / 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#1A202C';
            ctx.beginPath();
            ctx.arc(ecx, ecy, r.width * 0.28, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(ecx + 2, ecy - 2, r.width * 0.1, 0, Math.PI * 2);
            ctx.fill();
          });

          if (mouthEl) {
            const mRect = mouthEl.getBoundingClientRect();
            const mcx = mRect.left + mRect.width / 2;
            const mcy = mRect.top + mRect.height / 2;
            ctx.strokeStyle = '#2D3748';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(mcx, mcy - 2, 8, 0.15 * Math.PI, 0.85 * Math.PI);
            ctx.stroke();
          }

          // 발그레한 볼터치
          ctx.fillStyle = 'rgba(255, 138, 158, 0.55)';
          ctx.beginPath();
          ctx.ellipse(elRect.left - 8, elRect.top + 22, 8, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(erRect.right + 8, erRect.top + 22, 8, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 말풍선 대사 합성 (표시 중일 때)
      if (this.speechEl.classList.contains('show') && this.speechEl.textContent.trim()) {
        const text = this.speechEl.textContent.trim();
        ctx.font = 'bold 15px -apple-system, sans-serif';
        const textMetrics = ctx.measureText(text);
        const bWidth = textMetrics.width + 28;
        const bHeight = 36;
        const bX = cx - bWidth / 2;
        const bY = imgRect.top - 54;

        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(bX, bY, bWidth, bHeight, 14);
        } else {
          ctx.rect(bX, bY, bWidth, bHeight);
        }
        ctx.fill();

        // 꼬리
        ctx.beginPath();
        ctx.moveTo(cx - 6, bY + bHeight);
        ctx.lineTo(cx, bY + bHeight + 8);
        ctx.lineTo(cx + 6, bY + bHeight);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#1A202C';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, bY + bHeight / 2);
        ctx.restore();
      }
    }

    // 2-2. 영상통화 작은 창(PiP) 합성
    if (this.pipCard && this.pipCard.style.display !== 'none' && !this.isPipMinimized) {
      const pipRect = this.pipCard.getBoundingClientRect();
      const px = pipRect.left;
      const py = pipRect.top;
      const pw = pipRect.width;
      const ph = pipRect.height;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(px, py, pw, ph, 18);
      } else {
        ctx.rect(px, py, pw, ph);
      }
      ctx.fillStyle = '#14171E';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.clip();

      if (this.isDualCameraActive && this.pipVideo && this.pipVideo.readyState >= 2) {
        ctx.save();
        ctx.translate(px + pw, py);
        ctx.scale(-1, 1);
        ctx.drawImage(this.pipVideo, 0, 0, pw, ph);
        ctx.restore();
      } else {
        ctx.fillStyle = '#1E2330';
        ctx.fillRect(px, py, pw, ph);
        ctx.font = '32px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.currentFacing === 'environment' ? '👦' : '🏠', px + pw / 2, py + ph / 2 - 6);
        ctx.font = 'bold 12px -apple-system, sans-serif';
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(this.currentFacing === 'environment' ? '내 얼굴' : '방 공간', px + pw / 2, py + ph - 20);
      }

      ctx.fillStyle = 'rgba(18, 22, 29, 0.78)';
      ctx.fillRect(px, py, pw, 28);
      ctx.fillStyle = this.isDualCameraActive ? '#06D6A0' : '#FFB703';
      ctx.beginPath();
      ctx.arc(px + 14, py + 14, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.pipTitleText ? this.pipTitleText.textContent : '내 얼굴', px + 24, py + 14);
      ctx.restore();
    }

    // 워터마크 브랜딩
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = 'bold 16px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('내 손으로 만든 AR 친구 🎨✨', 24, h - 24);

    // 3. 고품질 JPEG 압축 및 폴라로이드 앨범 저장소로 자동 저장
    this.saveSnapshot(snapshotCanvas.toDataURL('image/jpeg', 0.85));
  }

  saveSnapshot(photoDataUrl, notify = true) {
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const memoOptions = this.drawingType === 'object'
      ? ['내 손으로 생명을 불어넣은 사물 친구! ☕✨', '폴짝폴짝 걸어다니는 귀여운 친구! 🎈', '방 안을 함께 탐험한 특별한 순간 🌟']
      : ['내가 그린 얼굴 그대로 살아난 동물 친구! 🐶💖', '초롱초롱한 눈망울이 너무 사랑스러워! 🐾', '방 안을 함께 탐험한 특별한 순간 🌟'];
    const randomMemo = memoOptions[Math.floor(Math.random() * memoOptions.length)];

    const photoItem = {
      id: 'snap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      dataUrl: photoDataUrl,
      timestamp: Date.now(),
      dateStr: dateStr,
      timeStr: timeStr,
      memo: randomMemo,
      drawingType: this.drawingType || 'object'
    };

    PolaroidStorage.addPhoto(photoItem);
    PolaroidAlbumUI.updateBadges();

    if (notify) {
      sfx.playSuccess();
      showToast('📸 폴라로이드 사진이 내 앨범에 쏙 저장되었어요!');
    }
  }
}


// ==========================================
// 5. [요구사항 3] 폴라로이드 앨범 UI 및 갤러리 컨트롤러
// ==========================================
class PolaroidAlbumUI {
  static init(collection) {
    document.getElementById('btn-album-drawings').addEventListener('click', () => {
      this.close();
      collection.open();
    });
    // 앨범 열기 트리거
    const btnDrawingAlbum = document.getElementById('btn-drawing-album');
    const btnArAlbum = document.getElementById('btn-ar-album');
    if (btnDrawingAlbum) btnDrawingAlbum.addEventListener('click', () => this.open());
    if (btnArAlbum) btnArAlbum.addEventListener('click', () => this.open());

    // 앨범 닫기 트리거
    const btnCloseAlbum = document.getElementById('btn-close-album');
    const albumModal = document.getElementById('polaroid-album-modal');
    if (btnCloseAlbum) btnCloseAlbum.addEventListener('click', () => this.close());
    if (albumModal) {
      albumModal.addEventListener('click', (e) => {
        if (e.target.id === 'polaroid-album-modal') this.close();
      });
    }

    // 전체 비우기
    const btnClearAlbum = document.getElementById('btn-clear-album');
    if (btnClearAlbum) btnClearAlbum.addEventListener('click', () => this.clearAll());

    // 상세 미리보기 닫기
    const btnClosePreview = document.getElementById('btn-close-preview');
    const previewModal = document.getElementById('polaroid-preview-modal');
    if (btnClosePreview) btnClosePreview.addEventListener('click', () => this.closePreview());
    if (previewModal) {
      previewModal.addEventListener('click', (e) => {
        if (e.target.id === 'polaroid-preview-modal') this.closePreview();
      });
    }

    this.updateBadges();
  }

  static open() {
    const modal = document.getElementById('polaroid-album-modal');
    if (!modal) return;
    this.renderCards();
    modal.classList.remove('hidden');
    sfx.playPop();
  }

  static close() {
    const modal = document.getElementById('polaroid-album-modal');
    if (modal) modal.classList.add('hidden');
  }

  static closePreview() {
    const preview = document.getElementById('polaroid-preview-modal');
    if (preview) preview.classList.add('hidden');
  }

  static updateBadges() {
    const count = PolaroidStorage.getPhotos().length;
    const badgeDrawing = document.getElementById('drawing-album-count');
    const badgeAR = document.getElementById('ar-album-count');
    if (badgeDrawing) badgeDrawing.textContent = count;
    if (badgeAR) badgeAR.textContent = count;
  }

  static renderCards() {
    const grid = document.getElementById('album-cards-grid');
    if (!grid) return;
    const photos = PolaroidStorage.getPhotos();

    if (photos.length === 0) {
      grid.innerHTML = `
        <div class="album-empty-state">
          <span class="empty-icon">📷</span>
          <h3>아직 찍은 폴라로이드 사진이 없어요!</h3>
          <p>그림을 완성하고 AR 탐험 화면에서 📸 셔터 버튼을 눌러보세요.<br>친구와 함께한 순간이 예쁜 폴라로이드 카드로 남겨져요!</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = photos.map(photo => `
      <div class="polaroid-card" data-id="${photo.id}">
        <div class="polaroid-actions">
          <button class="btn-card-action btn-card-download" title="기기에 사진 저장" data-id="${photo.id}">💾</button>
          <button class="btn-card-action btn-card-delete" title="사진 삭제" data-id="${photo.id}">🗑️</button>
        </div>
        <div class="polaroid-photo-frame">
          <img class="polaroid-img" src="${photo.dataUrl}" alt="AR 폴라로이드 사진" loading="lazy">
        </div>
        <div class="polaroid-caption">
          <div class="polaroid-memo">${photo.memo}</div>
          <div class="polaroid-meta">
            <span class="polaroid-date">📅 ${photo.dateStr} ${photo.timeStr}</span>
            <span class="polaroid-tag">${photo.drawingType === 'object' ? '☕ 사물 친구' : '🐶 동물/인물'}</span>
          </div>
        </div>
      </div>
    `).join('');

    // 카드별 이벤트 바인딩
    grid.querySelectorAll('.polaroid-card').forEach(card => {
      const id = card.dataset.id;
      
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-card-action')) return;
        this.openPreview(id);
      });

      card.querySelector('.btn-card-download')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.downloadPhoto(id);
      });

      card.querySelector('.btn-card-delete')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deletePhoto(id);
      });
    });
  }

  static openPreview(id) {
    const photo = PolaroidStorage.getPhotoById(id);
    if (!photo) return;
    const previewModal = document.getElementById('polaroid-preview-modal');
    const previewCard = document.getElementById('polaroid-preview-card');
    if (!previewModal || !previewCard) return;

    previewCard.innerHTML = `
      <div class="polaroid-photo-frame">
        <img class="polaroid-img" src="${photo.dataUrl}" alt="AR 폴라로이드 사진">
      </div>
      <div class="polaroid-caption">
        <div class="polaroid-memo">${photo.memo}</div>
        <div class="polaroid-meta">
          <span class="polaroid-date">📅 ${photo.dateStr} ${photo.timeStr}</span>
          <span class="polaroid-tag">${photo.drawingType === 'object' ? '☕ 사물 친구' : '🐶 동물/인물'}</span>
        </div>
        <button class="btn-album-action" style="margin-top: 14px; width: 100%; padding: 12px; background: #FF5A5F; color: #FFF; font-size: 0.95rem; font-weight: 700; border-radius: 12px;" id="btn-preview-download">
          💾 이 폴라로이드 사진 기기에 저장하기
        </button>
      </div>
    `;

    previewCard.querySelector('#btn-preview-download')?.addEventListener('click', () => {
      this.downloadPhoto(id);
    });

    previewModal.classList.remove('hidden');
    sfx.playPop();
  }

  static downloadPhoto(id) {
    const photo = PolaroidStorage.getPhotoById(id);
    if (!photo) return;
    const a = document.createElement('a');
    a.href = photo.dataUrl;
    a.download = `AR-폴라로이드-${photo.dateStr.replace(/\./g, '')}-${id.slice(-6)}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('💾 사진이 기기에 다운로드되었습니다!');
    sfx.playSuccess();
  }

  static deletePhoto(id) {
    if (!confirm('이 폴라로이드 사진을 앨범에서 삭제할까요?')) return;
    PolaroidStorage.deletePhoto(id);
    this.updateBadges();
    this.renderCards();
    showToast('🗑️ 사진이 삭제되었습니다.');
    sfx.playBoing();
  }

  static clearAll() {
    const photos = PolaroidStorage.getPhotos();
    if (photos.length === 0) return;
    if (!confirm('앨범의 모든 폴라로이드 사진을 정말 비울까요?')) return;
    PolaroidStorage.clearAll();
    this.updateBadges();
    this.renderCards();
    showToast('✨ 앨범이 모두 비워졌습니다.');
    sfx.playBoing();
  }
}


// ==========================================
// 6. 통합 컨트롤러 및 진입점
// ==========================================
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

document.addEventListener('DOMContentLoaded', () => {
  // [iOS Safari Web Audio Unlock] 사용자 첫 터치 시 오디오 컨텍스트 언락
  window.addEventListener('pointerdown', () => {
    sfx.init();
  }, { once: true });

  const drawing = new DrawingCanvas('paintCanvas', 'canvas-container');
  const ar = new ARSimulator();
  const home = document.getElementById('dodi-home');
  const homeFrame = home.querySelector('iframe');
  const homeButton = document.getElementById('btn-dodi-home');
  const homeAvailable = typeof connectDodiV6 === 'function';
  const params = new URLSearchParams(location.search);
  const directDiary = params.get('room') === 'diary';
  const referrerOrigin = document.referrer ? new URL(document.referrer).origin : '';
  const diaryParent = directDiary && params.get('embed') === '1' && parent !== window &&
    ['http://localhost:8091', 'http://127.0.0.1:8091'].includes(referrerOrigin) ? referrerOrigin : '';
  let coverReady = false;
  let reopenCover = false;
  home.hidden = !homeAvailable || Boolean(diaryParent);
  ar.drawingView.inert = homeAvailable;
  const showDrawing = () => {
    home.hidden = true;
    ar.drawingView.inert = false;
  };
  const showCover = () => {
    ar.drawingView.inert = true;
    home.hidden = false;
    homeFrame.contentDocument.getElementById('replay').click();
    homeFrame.focus();
  };
  homeButton.addEventListener('click', () => {
    if (!homeAvailable) {
      location.reload();
      return;
    }
    if (coverReady && homeFrame.contentDocument?.getElementById('replay')) {
      showCover();
      return;
    }
    reopenCover = true;
    homeFrame.src = homeFrame.dataset.src;
  });
  const arBack = document.getElementById('btn-back-drawing');
  let arRoomOpener = null;
  arBack.addEventListener('click', () => {
    if (!arRoomOpener) return;
    const opener = arRoomOpener;
    arRoomOpener = null;
    arBack.querySelector('span').textContent = '다시 그리기';
    arBack.title = '드로잉 보드로 돌아가기';
    ar.drawingView.inert = true;
    home.hidden = false;
    opener.focus();
  });
  const openSavedCharacter = record => {
    PolaroidAlbumUI.close();
    if (ar.arView.classList.contains('active')) ar.closeAR();
    showDrawing();
    ar.adventureCharacter = { id: record.id, dataUrl: record.dataUrl };
    ar.openARWithHint(record.dataUrl, record.drawingType, record.shapeMetrics,
      Promise.resolve({ pose: record.pose, state: record.poseState }));
  };
  const collection = new DrawingSpace(openSavedCharacter);
  ar.realityObservation = new RealityObservation(ar);
  const book = new AdventureBook(document.getElementById('adventure-book'), collection.store);
  ar.adventureBook = book;
  if (diaryParent) {
    book.dialog.dataset.embedded = '';
    book.dialog.addEventListener('close', () => {
      parent.postMessage({ type: 'dodi-diary-closed' }, diaryParent);
    });
  }
  if (directDiary && (parent === window || diaryParent)) {
    book.openCover().then(() => {
      if (diaryParent) parent.postMessage({ type: 'dodi-diary-ready' }, diaryParent);
    }).catch(error => book.error(error));
  }
  document.getElementById('btn-adventure-write').addEventListener('click', () => {
    book.openWriter(ar.adventureCharacter).catch(error => book.error(error));
  });
  document.getElementById('btn-adventure-gallery').addEventListener('click', () => {
    book.openCover().catch(error => book.error(error));
  });
  PolaroidAlbumUI.init(collection);
  if (homeAvailable && !diaryParent) {
    connectDodiV6(homeFrame, {
      gallery: card => openDodiGallery(collection.store, card),
      ar: button => openDodiGallery(collection.store, button, record => {
        arRoomOpener = button;
        arBack.querySelector('span').textContent = '공간 선택';
        arBack.title = '공간 선택으로 돌아가기';
        sfx.init();
        openSavedCharacter(record);
      }),
      adventure: () => {
        showDrawing();
        document.getElementById('dodi-draw-title').focus();
      },
      playroom: card => {
        if (collection.visible) return;
        collection.open();
        collection.returnFocus = card;
      },
      book: card => {
        book.openCover().then(() => {
          book.dialog.addEventListener('close', () => card.focus({ preventScroll: true }), { once: true });
        }).catch(error => book.error(error));
      },
      ready: () => {
        coverReady = true;
        if (!reopenCover) return;
        reopenCover = false;
        showCover();
      },
      unavailable: () => {
        coverReady = reopenCover = false;
        showDrawing();
      }
    });
  }

  document.getElementById('btn-complete').addEventListener('click', () => {
    sfx.init();

    const result = drawing.exportAutoFilledCharacter();

    if (!result || !result.dataUrl) {
      sfx.playBoing();
      showToast('🎨 먼저 멋진 그림을 그려보세요!');
      return;
    }

    sfx.playSuccess();
    showDrawing();

    const posePromise = DrawingPose.forDrawing(result.dataUrl);
    result.id = adventureId();
    ar.adventureCharacter = { id: result.id, dataUrl: result.dataUrl };
    ar.openARWithHint(result.dataUrl, result.drawingType, result.shapeMetrics, posePromise,
      () => collection.discover(result, posePromise));
  });
});
