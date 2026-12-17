const DODI_REGISTERED_OBJECTS = Object.freeze({
  vita500: { name: '비타500', label: 'bottle', material: '유리',
    speech: '이건 비타500이야! 유리로 만든 병에 음료가 들어 있어. 유리는 떨어뜨리면 깨질 수 있으니까 조심해!' },
  haneulbori: { name: '하늘보리', label: 'bottle', material: 'PET 플라스틱',
    speech: '이건 하늘보리야! 가벼운 페트병에 보리차가 들어 있어. 페트는 플라스틱의 한 종류야.' },
  'airpods-case': { name: '무선 이어폰 충전 케이스', label: 'airpods case', material: '플라스틱과 내부 전자 부품',
    speech: '이건 에어팟 충전 케이스야! 뚜껑을 열고 무선 이어폰을 넣으면 보관하고 충전할 수 있어.' }
});

// Classes supplied by the camera detector, without a brand-specific photo match.
const DODI_DEVICE_INFO = Object.freeze({
  mouse: { name: '마우스', speech: '이건 마우스야! 움직이면 화면의 화살표가 따라와. 버튼을 눌러 그림을 선택할 수 있어.' },
  laptop: { name: '노트북', speech: '이건 노트북이야! 화면을 펼쳐서 그림을 그리거나 공부하고, 친구와 이야기도 나눌 수 있어.' },
  tv: { name: '화면', speech: '이건 화면이야! 컴퓨터나 텔레비전에 연결된 화면으로 글과 그림, 영상을 볼 수 있어.' },
  computer: { name: '컴퓨터', speech: '이건 컴퓨터야! 키보드와 마우스로 글을 쓰거나 그림을 그릴 수 있어.' }
});

const DODI_REFERENCE_GRID = 30;

function dodiReferencePixels(image, box, tilt = 0, zoom = 1) {
  const size = DODI_REFERENCE_GRID, light = new Float32Array(size ** 2), colors = new Uint8Array(size ** 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = ((x + .5) / size - .5) * zoom, dy = ((y + .5) / size - .5) * zoom;
    const px = Math.floor((box.x + box.w * (.5 + dx - dy * tilt * .35)) * image.width);
    const py = Math.floor((box.y + box.h * (.5 + dy + dx * tilt)) * image.height);
    const p = (Math.max(0, Math.min(image.height - 1, py)) * image.width + Math.max(0, Math.min(image.width - 1, px))) * 4;
    const r = image.data[p], g = image.data[p + 1], b = image.data[p + 2];
    const index = y * size + x;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    light[index] = .30 * r + .59 * g + .11 * b;
    colors[index] = max < 63 ? 0 : max - min < Math.max(22, max * .13) ? (light[index] > 123 ? 1 : 0) :
      b > r * 1.12 && g > r * 1.12 ? 2 : r > b * 1.27 && r >= g * .97 ? (g < r * .49 ? 3 : 4) : 5;
  }
  return { light, colors };
}

function dodiReferenceDescriptor(image, box, tilt = 0, zoom = 1, profile = 'bottle') {
  const { light, colors } = dodiReferencePixels(image, box, tilt, zoom);
  const size = DODI_REFERENCE_GRID;
  const bands = profile === 'case' ? [[6, 11], [11, 16], [16, 22]] : [[1, 4], [6, 12], [15, 20], [20, 26]];
  const color = bands.map(([top, bottom]) => {
    const histogram = [0, 0, 0, 0, 0, 0];
    for (let y = top; y < bottom; y++) for (let x = 8; x < 22; x++) histogram[colors[y * size + x]]++;
    return histogram.map(count => count / ((bottom - top) * 14));
  });
  const edgeTop = profile === 'case' ? 7 : 14;
  const edgeBottom = profile === 'case' ? 19 : 27;
  const edge = [];
  for (let y = edgeTop; y < edgeBottom; y++) for (let x = 6; x < 24; x++) {
    const i = y * size + x;
    edge.push([light[i + 1] - light[i - 1], light[i + size] - light[i - size]]);
  }
  const values = edge.flat();
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return { color, edge: values.map(value => norm ? Math.round(255 * value / norm) : 0), norm };
}

function dodiMatchRegistered(image, box, sourceLabel = 'object', references = DODI_REFERENCE_DATA) {
  if (!image || !box || box.w * image.width < 20 || box.h * image.height < 20) return null;
  const ratio = box.w * image.width / (box.h * image.height);
  const profile = ratio < .65 ? 'bottle' : ratio >= .68 && ratio <= 2.65 ? 'case' : null;
  if (!profile || (sourceLabel === 'bottle' && profile !== 'bottle')) return null;
  const samples = [-.18, 0, .18].flatMap(tilt => [.91, 1, 1.07].map(zoom =>
    dodiReferenceDescriptor(image, box, tilt, zoom, profile)));
  let best = null, second = 0;
  for (const [id, data] of Object.entries(references)) {
    if (data.profile !== profile) continue;
    let score = 0;
    for (const sample of samples) {
      const [cap, neck, label, bottom] = sample.color;
      const plausible = id === 'vita500' ? cap[4] >= .39 && neck[0] + neck[4] >= .63 && label[4] + label[3] >= .20 :
        id === 'haneulbori' ? cap[1] >= .52 && label[2] + bottom[2] >= .17 && neck[4] >= .23 :
          cap[1] >= .64 && neck[1] >= .70 && label[1] >= .70 && sample.norm >= 40;
      if (!plausible) continue;
      for (const reference of data.variants) {
        const color = sample.color.reduce((sum, band, index) => sum +
          band.reduce((acc, value, bin) => acc + Math.sqrt(value * reference.color[index][bin]), 0), 0) / sample.color.length;
        const dot = sample.edge.reduce((sum, value, index) => sum + value * reference.edge[index], 0) / 65025;
        if (dot < (profile === 'case' ? .35 : .44)) continue;
        score = Math.max(score, color * .52 + Math.max(0, dot) * .48);
      }
    }
    if (score > (best?.score ?? 0)) { second = best?.score ?? 0; best = { id, score }; }
    else second = Math.max(second, score);
  }
  return best && best.score >= (profile === 'case' ? .61 : .64) && best.score - second >= .08 ? best : null;
}

function dodiRegisteredIdentity(track, now) {
  const evidence = track?.registered;
  return evidence?.hits >= 2 && now - evidence.seen <= 720 ? DODI_REGISTERED_OBJECTS[evidence.id] : null;
}

function dodiHasBottleFeatures(image, box) {
  const ratio = box.w * image.width / (box.h * image.height);
  if (ratio < .18 || ratio > .52 || box.h * image.height < 50) return false;
  const [cap, neck, label, bottom] = dodiReferenceDescriptor(image, box).color;
  const amberBottle = cap[4] > .43 && neck[0] + neck[3] + neck[4] > .76 && label[3] + label[4] > .38;
  const teaBottle = cap[1] > .60 && neck[4] > .43 && label[2] + bottom[2] > .38;
  return amberBottle || teaBottle;
}

if (typeof module !== 'undefined') module.exports = { DODI_REGISTERED_OBJECTS, dodiReferenceDescriptor,
  dodiMatchRegistered, dodiRegisteredIdentity, dodiHasBottleFeatures };
