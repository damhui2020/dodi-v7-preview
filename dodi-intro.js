/* The cover documents keep their original assets. This bridge configures the room chooser in the app. */
function connectDodiV6(frame, routes) {
  let connectedDocument = null;
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (doc?.URL === 'about:blank' || (doc && doc === connectedDocument)) return;
    const start = doc?.getElementById('start');
    const replay = doc?.getElementById('replay');
    const rooms = doc?.getElementById('rooms');
    const cards = rooms?.querySelectorAll('article');
    if (!start || !replay || cards?.length !== 3) {
      routes.unavailable();
      return;
    }

    const title = rooms.querySelector('h1');
    title.tabIndex = -1;
    start.addEventListener('click', event => {
      if (!event.isTrusted) event.stopImmediatePropagation();
    }, true);
    const replayLabel = replay?.textContent;
    start.addEventListener('click', () => {
      if (replay) replay.textContent = '↻ 처음으로';
      title.focus();
    });
    replay?.addEventListener('click', () => {
      replay.textContent = replayLabel;
    });

    const roomStyles = doc.createElement('style');
    roomStyles.textContent = `
      #rooms {
        box-sizing: border-box; overflow-y: auto; padding: clamp(18px, 4dvh, 38px) clamp(14px, 5vw, 60px) 70px;
      }
      .dodi-room-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
      #rooms h1 { margin: 0; font-size: clamp(18px, 3vw, 39px); word-break: keep-all; }
      #rooms h1:focus { outline: none; }
      #rooms article:focus-visible, .dodi-room-ar:focus-visible { outline: 3px dashed #634d8a; outline-offset: 3px; }
      .dodi-room-ar {
        display: inline-flex; align-items: center; gap: 7px; color: #342850; background: #e6d8fa;
        flex: none; min-height: 48px; padding: 7px clamp(9px, 2vw, 18px); border: 1px solid #a892c4;
        border-radius: 16px 13px 18px 14px; font: 800 clamp(13px, 1.7vw, 16px)/1 system-ui; cursor: pointer;
      }
      .dodi-room-ar svg { width: 25px; height: 25px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      #rooms .book-room-grid {
        display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: clamp(10px, 2vw, 22px);
        height: auto; min-height: 0;
      }
      #rooms .book-room-grid > article {
        display: grid; grid-template: minmax(0, 1fr) auto auto / minmax(0, 1fr); align-items: center; gap: 4px;
        min-width: 0; height: clamp(166px, 34dvh, 340px); padding: clamp(11px, 1.8vw, 22px);
        border-radius: 25px 28px 23px 26px; cursor: pointer;
      }
      #rooms .book-room-grid img {
        width: 100%; height: 100%; min-width: 0; min-height: 0; max-height: none; object-fit: contain;
      }
      #rooms .book-room-grid b { font-size: clamp(13px, 2.45vw, 27px); line-height: 1.1; }
      #rooms .book-room-grid span { font-size: clamp(11px, 1.65vw, 18px); line-height: 1.25; word-break: keep-all; }
      #rooms .book-room-card { background: #f7c4db; }
    `;
    doc.head.append(roomStyles);
    const roomHeader = doc.createElement('header');
    roomHeader.className = 'dodi-room-header';
    title.before(roomHeader);
    roomHeader.append(title);
    if (routes.ar) {
      const arButton = doc.createElement('button');
      arButton.id = 'dodi-room-ar';
      arButton.className = 'dodi-room-ar';
      arButton.type = 'button';
      arButton.innerHTML = '<svg viewBox="0 0 28 27" aria-hidden="true"><path d="M3 9l5-.4 2-4 8 .2 2 3.5 5 .5-.3 14L3 23Z M22 12l-2 .2"/><path d="M18 15.8c.2 2.6-1.5 4.3-4.1 4.4-2.5.1-4.7-1.8-4.6-4.2 0-2.5 2-4.3 4.6-4.4 2.2 0 4 1.8 4.1 4.2Z"/></svg>AR 모드';
      arButton.addEventListener('click', () => routes.ar(arButton));
      roomHeader.append(arButton);
    }
    if (routes.book) {
      const picker = rooms.querySelector('section');
      const card = doc.createElement('article');
      card.className = 'book-room-card';
      card.id = 'dodi-book-room';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', '그림일기');
      card.innerHTML = '<img class="room-illustration" src="dodi-room-illustrations/adventure-book.png" alt="">' +
        '<b>ADVENTURE BOOK</b><span>나와 친구의 그림일기</span>';
      card.addEventListener('click', event => { if (event.isTrusted) routes.book(card); });
      card.addEventListener('keydown', event => {
        if (!event.isTrusted || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        routes.book(card);
      });
      picker.classList.add('book-room-grid');
      picker.append(card);
    }

    const destinations = [
      ['gallery', '우리들의 그림 전시관'],
      ['adventure', '그리고 찾는 모험방'],
      ['playroom', '친구들과 함께 노는 방']
    ];
    const useRoomIllustrations = new URLSearchParams(frame.ownerDocument.location.search).get('roomArt') !== 'original';
    cards.forEach((card, index) => {
      const [key, caption] = destinations[index];
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.querySelector('small')?.remove();
      card.querySelector('span').textContent = caption;
      const image = card.querySelector('img');
      image.alt = '';
      if (useRoomIllustrations) {
        const original = image.src;
        image.classList.add('room-illustration');
        image.addEventListener('error', () => {
          image.classList.remove('room-illustration');
          image.src = original;
        }, { once: true });
        image.src = `/dodi-room-illustrations/${key}.png`;
      }
      card.addEventListener('click', event => {
        if (event.isTrusted) routes[key](card);
      });
      card.addEventListener('keydown', event => {
        if (!event.isTrusted || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        routes[key](card);
      });
    });
    connectedDocument = doc;
    routes.ready();
  });

  frame.src = frame.dataset.src;
}

// Each image opening is measured in percent of its transparent brick-frame asset.
const DODI_GALLERY_OPENINGS = [[29.1, 17.1, 13.2, 16.6], [29.1, 18.6, 13.2, 18.6],
  [29.1, 16.1, 13, 15.8], [29.1, 17.6, 11.7, 17.9], [29.1, 18.4, 11.5, 16.6],
  [29.1, 16.6, 11.7, 16.6]];

function frameDodiDrawing(image, index) {
  const variant = index % DODI_GALLERY_OPENINGS.length;
  const button = document.createElement('button');
  button.className = 'dodi-gallery-frame';
  button.type = 'button';
  button.setAttribute('aria-label', image.alt + ' 크게 보기');
  const mat = document.createElement('span');
  mat.className = 'dodi-gallery-mat';
  mat.style.inset = DODI_GALLERY_OPENINGS[variant].map(value => value + '%').join(' ');
  mat.append(image);
  const frame = new Image();
  frame.src = 'gallery-brick-frames/frame-' + (variant + 1) + '.png';
  frame.className = 'dodi-gallery-bricks';
  frame.alt = '';
  frame.draggable = false;
  frame.decoding = 'async';
  frame.loading = 'lazy';
  button.append(mat, frame);
  button.addEventListener('click', () => {
    const preview = document.getElementById('dodi-gallery-picture');
    const enlarged = preview.querySelector('img');
    enlarged.src = image.src;
    enlarged.alt = image.alt;
    installExhibitionShare(image, image.dataset.originalDrawing === 'true');
    preview.showModal();
    preview.addEventListener('close', () => {
      enlarged.removeAttribute('src');
      button.focus({ preventScroll: true });
    }, { once: true });
  });
  return button;
}

async function openDodiGallery(store, opener, chooseCharacter) {
  const dialog = document.getElementById('dodi-gallery');
  const status = document.getElementById('dodi-gallery-status');
  const grid = document.getElementById('dodi-gallery-drawings');
  if (dialog.open) return;
  const choosing = Boolean(chooseCharacter);
  const classic = new URLSearchParams(location.search).get('gallery') === 'classic';
  dialog.dataset.mode = choosing ? 'ar' : classic ? 'classic' : 'gallery';
  document.getElementById('dodi-gallery-title').textContent = choosing ? 'AR에서 만날 친구 고르기' : '우리들의 그림 전시관';
  document.getElementById('btn-adventure-gallery').hidden = choosing;
  let selected = false;
  grid.replaceChildren();
  status.textContent = '그림을 불러오는 중이에요…';
  dialog.showModal();
  dialog.addEventListener('close', () => { if (!selected) opener.focus(); }, { once: true });
  try {
    const records = (await store.list()).filter(record => !choosing || record.kind !== 'reality-object');
    if (!dialog.open) return;
    status.textContent = records.length ? '' : choosing
      ? '아직 저장한 친구가 없어요. ADVENTURE에서 친구를 그리고 찾아보세요.'
      : '아직 전시할 그림이 없어요. 모험방에서 친구를 그려 찾아보세요.';
    const items = records.sort((first, second) => first.createdAt - second.createdAt).map((record, index) => {
      const tile = document.createElement('li');
      const image = document.createElement('img');
      image.src = record.dataUrl;
      image.dataset.originalDrawing = String(record.kind !== 'reality-object');
      image.alt = record.kind === 'reality-object' ? record.label || '그림 사물' : `그림 친구 ${index + 1}`;
      image.loading = 'lazy';
      if (choosing) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', '그림 친구 ' + (index + 1) + '와 AR 시작');
        button.append(image);
        button.addEventListener('click', () => {
          if (selected) return;
          selected = true;
          dialog.close();
          chooseCharacter(record);
        });
        tile.append(button);
      } else {
        tile.append(classic ? image : frameDodiDrawing(image, index));
      }
      return tile;
    });
    grid.replaceChildren(...items);
  } catch {
    if (dialog.open) status.textContent = '저장된 그림을 불러오지 못했어요.';
  }
}
