function adventureId() {
  return crypto.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

class AdventureBookStore {
  open() {
    this.database ||= new Promise((resolve, reject) => {
      const request = indexedDB.open('dodi-adventure-book', 1);
      request.onupgradeneeded = () => {
        for (const name of ['pages', 'photos', 'characters', 'drafts']) {
          request.result.createObjectStore(name, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); this.database = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Adventure book database is blocked'));
    }).catch(error => { this.database = null; throw error; });
    return this.database;
  }

  async transact(names, mode, action) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(names, mode);
      let request;
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error || new Error('Adventure book save was interrupted'));
      try { request = action(name => transaction.objectStore(name)); }
      catch (error) { transaction.abort(); reject(error); }
    });
  }

  list(name) { return this.transact([name], 'readonly', store => store(name).getAll()); }
  get(name, id) { return this.transact([name], 'readonly', store => store(name).get(id)); }
  put(name, value) { return this.transact([name], 'readwrite', store => store(name).put(value)); }
  delete(name, id) { return this.transact([name], 'readwrite', store => store(name).delete(id)); }

  savePhoto(photo, character) {
    return this.transact(['photos', 'characters'], 'readwrite', store => {
      if (character?.id) store('characters').put(character);
      store('photos').add(photo);
    });
  }

  savePage(page, character) {
    return this.transact(['pages', 'drafts', 'characters'], 'readwrite', store => {
      if (character?.id) store('characters').put(character);
      store('pages').put(page);
      store('drafts').delete('current');
    });
  }
}

class AdventureBook {
  constructor(dialog, drawingStore) {
    this.dialog = dialog;
    this.drawingStore = drawingStore;
    this.store = new AdventureBookStore();
    this.pageIndex = 0;
    this.photoLimit = 12;
    this.urls = [];
    this.pending = Promise.resolve();
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.leave();
    });
    this.dialog.addEventListener('close', () => this.releaseURLs());
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button[data-book]');
      if (!button || button.disabled) return;
      if (button.getAttribute('aria-busy') === 'true') return;
      button.setAttribute('aria-busy', 'true');
      Promise.resolve().then(() => this.action(button.dataset.book, button)).catch(error => this.error(error))
        .finally(() => button.removeAttribute('aria-busy'));
    });
  }

  error(error) {
    console.warn('Adventure book:', error?.message);
    const message = error?.name === 'QuotaExceededError' ?
      '저장 공간이 부족해요. 기기의 저장 공간을 확인한 뒤 다시 저장해 주세요.' :
      '그림일기를 열거나 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
    const status = this.dialog.querySelector('[data-book-status]');
    if (this.dialog.open && status) status.textContent = message;
    else showToast(message);
  }

  releaseURLs() {
    this.urls.splice(0).forEach(url => URL.revokeObjectURL(url));
  }

  photoURL(blob) {
    const url = URL.createObjectURL(blob);
    this.urls.push(url);
    return url;
  }

  pageDate(time) {
    return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(time);
  }

  button(action, label, extra = '') {
    return '<button type="button" data-book="' + action + '" ' + extra + '>' + label + '</button>';
  }

  show(screen, content, header = '') {
    this.releaseURLs();
    this.screen = screen;
    this.dialog.dataset.screen = screen;
    this.dialog.innerHTML = '<header class="book-toolbar">' + header +
      this.button('leave', screen === 'ink' ? '일기 편집으로' : screen === 'photo' ? '닫기' :
        this.dialog.hasAttribute('data-embedded') ? '그림일기방으로' :
        document.getElementById('ar-view').classList.contains('active') ? '탐험으로 돌아가기' : '공간 선택으로 돌아가기', 'class="book-close"') +
      '</header><div class="book-content">' + content + '</div><p class="book-status" data-book-status role="status"></p>';
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
    this.dialog.querySelector('h2')?.focus({ preventScroll: true });
  }

  async load() {
    await this.pending.catch(() => {});
    const [pages, photos, characters, draft] = await Promise.all([
      this.store.list('pages'), this.store.list('photos'), this.store.list('characters'), this.store.get('drafts', 'current')
    ]);
    this.pages = pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    this.photos = photos.sort((a, b) => b.createdAt - a.createdAt);
    this.photoById = new Map(photos.map(photo => [photo.id, photo]));
    this.characterById = new Map(characters.map(character => [character.id, character]));
    this.draft = draft?.page || null;
  }

  async openCover(character = null) {
    this.currentCharacter = character;
    await this.load();
    const last = this.pages.at(-1);
    let cover = character || this.characterById.get(last?.characterId) ||
      this.characterById.get(this.photos[0]?.characterId);
    if (!cover) {
      try { cover = (await this.drawingStore.list()).filter(record => record.kind !== 'reality-object').sort((a, b) => b.createdAt - a.createdAt)[0]; }
      catch { /* The collection may be unavailable while the book remains usable. */ }
    }
    this.show('cover', '<article class="book-cover"><span>MY ADVENTURE BOOK</span>' +
      '<h2 tabindex="-1">나와 친구의 그림일기</h2><img class="book-friend" alt="내가 그린 친구" hidden>' +
      '<p>우리의 탐험 ' + this.pages.length + '쪽</p><div class="book-actions">' +
      this.button('new', this.draft ? '쓰던 일기 이어 쓰기' : '사진 골라 일기 쓰기', 'class="book-primary"') +
      this.button('contents', '그림일기 열기') + '</div></article>');
    const image = this.dialog.querySelector('.book-friend');
    if (cover?.dataUrl) { image.src = cover.dataUrl; image.hidden = false; }
  }

  async openWriter(character = null, photoId = null) {
    this.currentCharacter = character;
    await this.load();
    if (!this.draft) this.newDraft();
    if (photoId && !this.draft.photoIds.includes(photoId) && this.draft.photoIds.length < 6) {
      this.togglePhoto(photoId);
    }
    this.showComposer();
  }

  newDraft() {
    const now = Date.now();
    this.draft = { id: adventureId(), createdAt: now, date: now, order: now,
      characterId: this.currentCharacter?.id ?? this.photos[0]?.characterId ?? null,
      photoIds: [], title: null, body: null, layout: 'spread' };
    this.saveDraft();
  }

  saveDraft() {
    const record = structuredClone({ id: 'current', page: this.draft });
    const character = this.currentCharacter;
    const write = this.pending.catch(() => {}).then(async () => {
      if (character?.id) {
        await this.store.put('characters', character);
        this.characterById?.set(character.id, character);
        if (this.currentCharacter === character) this.currentCharacter = null;
      }
      await this.store.put('drafts', record);
    });
    this.pending = write;
    write.catch(error => this.error(error));
  }

  leave() {
    if (this.screen === 'ink') {
      this.finishInk();
      return;
    }
    this.pendingPhoto = null;
    this.dialog.close();
  }

  async previewCapture(ar, character, onKeep) {
    if (this.capturing || this.dialog.open) return;
    this.capturing = true;
    try {
      const photo = { id: adventureId(), createdAt: Date.now(), characterId: character?.id ?? null,
        blob: await AdventurePhoto.capture(ar) };
      this.pendingPhoto = { photo, character, onKeep };
      this.show('photo', '<section class="book-photo-preview"><h2 tabindex="-1">탐험 사진</h2><img alt="촬영한 탐험 사진">' +
        '<div class="book-actions">' + this.button('leave', '다시 찍기') +
        this.button('keep-photo', '사진 저장', 'class="book-primary"') +
        this.button('write-photo', '사진으로 일기 쓰기') + '</div></section>');
      this.dialog.querySelector('.book-photo-preview img').src = this.photoURL(photo.blob);
    } catch (error) {
      console.warn('Adventure capture:', error.message);
      showToast('카메라에 친구가 보일 때 다시 찍어 주세요.');
    } finally { this.capturing = false; }
  }

  async keepPhoto(write) {
    const capture = this.pendingPhoto;
    if (!capture || this.savingPhoto) return;
    this.savingPhoto = true;
    try {
      await this.store.savePhoto(capture.photo, capture.character);
      this.pendingPhoto = null;
      try { await capture.onKeep?.(await AdventurePhoto.dataURL(capture.photo.blob)); }
      catch (error) { console.warn('Polaroid album copy:', error.message); }
      if (write) await this.openWriter(capture.character, capture.photo.id);
      else {
        this.dialog.close();
        showToast('탐험 사진을 저장했어요.');
      }
    } finally { this.savingPhoto = false; }
  }

  showContents() {
    const list = this.pages.map((page, index) => '<li>' + this.button('read:' + index,
      '<span>' + (index + 1) + '쪽</span><canvas aria-label="손글씨 제목"></canvas><small>' +
      this.pageDate(page.date) + '</small>') + '</li>').join('');
    this.show('contents', '<section class="book-list"><h2 tabindex="-1">모아보기</h2>' +
      (list ? '<ol>' + list + '</ol>' : '<p>탐험 사진과 손글씨로 첫 페이지를 채워 보세요.</p>') +
      this.button('new', this.draft ? '쓰던 일기 이어 쓰기' : '새 페이지', 'class="book-primary"') + '</section>',
    this.button('cover', '표지'));
    this.dialog.querySelectorAll('ol canvas').forEach((canvas, index) =>
      adventurePaintInk(canvas, this.pages[index].title, ADVENTURE_SLOTS.title));
  }

  photoSpread(page, reordering) {
    return '<div class="book-spread ' + (page.layout === 'column' || page.photoIds.length === 1 ? 'book-column' : '') + '">' +
      page.photoIds.map((id, index) => this.photoById.has(id) ? '<figure><img data-book-photo="' + index +
        '" alt="탐험 사진 ' + (index + 1) + '">' +
        (reordering && page.photoIds.length > 1 ? '<figcaption>' +
          this.button('earlier:' + index, '←', 'aria-label="사진을 앞으로"' + (!index ? ' disabled' : '')) +
          this.button('later:' + index, '→', 'aria-label="사진을 뒤로"' + (index === page.photoIds.length - 1 ? ' disabled' : '')) +
          '</figcaption>' : '') + '</figure>' : '').join('') + '</div>';
  }

  sheet(page, pageNumber, editing) {
    return '<article class="book-paper" data-book-paper><time>' + this.pageDate(page.date) + '</time>' +
      '<div class="book-title-ink"><canvas data-ink="title" aria-label="손글씨 제목"></canvas>' +
      (editing ? this.button('ink:title', page.title?.strokes.length ? '제목 고치기' : '제목 쓰기') : '') + '</div>' +
      this.photoSpread(page, editing) +
      '<div class="book-body-ink"><canvas data-ink="body" aria-label="손글씨 본문과 그림"></canvas>' +
      (editing ? this.button('ink:body', page.body?.strokes.length ? '글과 그림 고치기' : '글과 그림 쓰기') : '') +
      '</div><span class="book-number">' + pageNumber + '쪽</span></article>';
  }

  hydrateSheet(page) {
    this.dialog.querySelectorAll('[data-ink]').forEach(canvas => {
      const key = canvas.dataset.ink;
      const ink = page[key];
      const slot = ADVENTURE_SLOTS[key];
      if (ink?.strokes.length && !ink.placement) ink.placement = adventureInkPlacement(ink.strokes, slot);
      adventurePaintInk(canvas, ink, slot);
    });
    this.dialog.querySelectorAll('[data-book-photo]').forEach(image => {
      const photo = this.photoById.get(page.photoIds[Number(image.dataset.bookPhoto)]);
      if (photo) image.src = this.photoURL(photo.blob);
    });
  }

  showPage(index, direction = '') {
    this.pageIndex = index;
    const item = this.pages[index];
    if (!item) return this.showContents();
    this.show('page', '<h2 class="book-sr" tabindex="-1">그림일기 ' + (index + 1) + '쪽</h2>' +
      this.sheet(item, index + 1, false) + '<nav class="book-actions" aria-label="페이지 이동">' +
      this.button('previous', '← 이전 쪽', index === 0 ? 'disabled' : '') +
      this.button('next', '다음 쪽 →', index === this.pages.length - 1 ? 'disabled' : '') + '</nav>',
    this.button('contents', '모아보기') + this.button('edit', '수정') + this.button('delete', '삭제'));
    if (direction) this.dialog.querySelector('[data-book-paper]').classList.add('book-turn-' + direction);
    this.hydrateSheet(item);
  }

  showComposer() {
    const page = this.draft;
    const existing = this.pages.findIndex(item => item.id === page.id);
    const choices = this.photos.slice(0, this.photoLimit).map((photo, index) => this.button('select:' + index,
      '<img alt="탐험 사진 ' + (index + 1) + '">', 'data-photo-choice="' + index + '" aria-pressed="' +
      page.photoIds.includes(photo.id) + '"')).join('');
    this.show('compose', '<section class="book-compose"><h2 tabindex="-1">' + (existing >= 0 ? '일기 고치기' : '새 그림일기') +
      '</h2><div class="book-photos"><h3>탐험 사진 고르기</h3>' +
      (choices ? '<div class="book-photo-choices">' + choices + '</div>' : '<p>AR 탐험에서 사진을 찍으면 여기에 나타나요.</p>') +
      (this.photos.length > this.photoLimit ? this.button('more-photos', '이전 사진 더 보기') : '') +
      '</div>' + this.sheet(page, existing >= 0 ? existing + 1 : this.pages.length + 1, true) +
      '<div class="book-actions">' + (page.photoIds.length > 1 ? this.button('layout',
        page.layout === 'spread' ? '사진 세로로 놓기' : '사진 나란히 놓기') : '') +
      this.button('save', '페이지 저장', 'class="book-primary"') + '</div></section>',
    this.button('contents', '모아보기'));
    this.hydrateSheet(page);
    this.dialog.querySelectorAll('[data-photo-choice]').forEach(button => {
      button.firstElementChild.src = this.photoURL(this.photos[Number(button.dataset.photoChoice)].blob);
    });
    if (page.title?.placement?.scale < .32 || page.body?.placement?.scale < .32) {
      this.status('글씨가 작게 보이면 내용을 두 쪽에 나눠 써 보세요.');
    }
  }

  status(message) { this.dialog.querySelector('[data-book-status]').textContent = message; }

  togglePhoto(id) {
    const page = this.draft;
    if (page.photoIds.includes(id)) page.photoIds = page.photoIds.filter(value => value !== id);
    else {
      if (page.photoIds.length >= 6) { this.status('한 쪽에 사진을 여섯 장까지 붙일 수 있어요.'); return false; }
      if (!page.photoIds.length) {
        const photo = this.photoById.get(id);
        page.date = photo?.createdAt ?? page.date;
        page.characterId = photo?.characterId || page.characterId;
      }
      page.photoIds.push(id);
    }
    this.saveDraft();
    return true;
  }

  openInk(field) {
    this.inkField = field;
    this.show('ink', '<section class="book-write"><h2 tabindex="-1">' + (field === 'title' ? '제목을 써요' : '글이나 그림을 남겨요') +
      '</h2><div class="book-ink-tools" aria-label="손글씨 도구">' +
      this.button('tool:pencil', '연필', 'aria-pressed="true"') +
      this.button('tool:color', '색연필', 'aria-pressed="false"') +
      this.button('tool:eraser', '지우개', 'aria-pressed="false"') +
      '<label>색 <input type="color" value="#292e48" aria-label="획 색상"></label>' +
      '<label>굵기 <select aria-label="획 굵기"><option value="3">가는</option><option value="5" selected>보통</option>' +
      '<option value="10">굵은</option><option value="17">아주 굵은</option></select></label>' +
      this.button('undo', '되돌리기', 'disabled') + this.button('redo', '다시 실행', 'disabled') +
      this.button('clear', '전체 지우기') + '</div><canvas class="book-board" aria-label="손글씨를 쓰는 종이"></canvas>' +
      '<div class="book-actions">' + this.button('done', '작성 완료', 'class="book-primary"') + '</div></section>');
    const board = this.dialog.querySelector('.book-board');
    this.editor = new AdventureInkEditor(board, this.draft[field]?.strokes ?? [], strokes => {
      this.draft[field] = { strokes, placement: null };
      this.updateHistory();
      this.saveDraft();
    });
    this.dialog.querySelector('input').addEventListener('input', event => {
      this.editor.color = event.target.value;
      this.setTool('color');
    });
    this.dialog.querySelector('select').addEventListener('change', event => { this.editor.width = Number(event.target.value); });
  }

  setTool(tool) {
    this.editor.tool = tool;
    this.dialog.querySelectorAll('[data-book^="tool:"]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.book === 'tool:' + tool)));
  }

  updateHistory() {
    this.dialog.querySelector('[data-book="undo"]').disabled = !this.editor.undoStack.length;
    this.dialog.querySelector('[data-book="redo"]').disabled = !this.editor.redoStack.length;
  }

  finishInk() {
    this.editor.finish();
    const strokes = this.editor.strokes;
    this.draft[this.inkField] = { strokes, placement: adventureInkPlacement(strokes, ADVENTURE_SLOTS[this.inkField]) };
    this.editor = null;
    this.saveDraft();
    this.showComposer();
  }

  async savePage() {
    const page = this.draft;
    if (this.savingPage) return;
    if (!page.photoIds.length || (!page.title?.placement && !page.body?.placement)) {
      this.status('사진을 한 장 붙이고 제목이나 글을 손으로 써 보세요.');
      return;
    }
    this.savingPage = true;
    try {
      await this.pending;
      await this.store.savePage(page, this.characterById.get(page.characterId));
      await this.load();
      this.showPage(this.pages.findIndex(item => item.id === page.id));
    } finally { this.savingPage = false; }
  }

  async action(action, button) {
    const [name, index] = action.split(':');
    switch (name) {
      case 'leave': this.leave(); break;
      case 'cover': await this.openCover(this.currentCharacter); break;
      case 'contents': this.showContents(); break;
      case 'new': if (!this.draft) this.newDraft(); this.showComposer(); break;
      case 'read': this.showPage(Number(index)); break;
      case 'previous': this.showPage(this.pageIndex - 1, 'back'); break;
      case 'next': this.showPage(this.pageIndex + 1, 'forward'); break;
      case 'keep-photo': await this.keepPhoto(false); break;
      case 'write-photo': await this.keepPhoto(true); break;
      case 'select': if (this.togglePhoto(this.photos[Number(index)].id)) this.showComposer(); break;
      case 'more-photos': this.photoLimit += 12; this.showComposer(); break;
      case 'layout':
        this.draft.layout = this.draft.layout === 'column' ? 'spread' : 'column';
        this.saveDraft();
        this.showComposer();
        break;
      case 'earlier':
      case 'later': {
        const photos = this.draft.photoIds, from = Number(index), to = from + (name === 'earlier' ? -1 : 1);
        if (to < 0 || to >= photos.length) break;
        [photos[from], photos[to]] = [photos[to], photos[from]];
        this.saveDraft();
        this.showComposer();
        break;
      }
      case 'edit': {
        const page = this.pages[this.pageIndex];
        if (this.draft && this.draft.id !== page.id && !confirm('쓰기 중인 임시 일기 대신 이 페이지를 수정할까요?')) break;
        if (this.draft?.id !== page.id) this.draft = structuredClone(page);
        this.saveDraft();
        this.showComposer();
        break;
      }
      case 'delete': {
        const page = this.pages[this.pageIndex];
        if (!confirm('이 일기 페이지를 지울까요?')) break;
        await this.pending;
        await this.store.delete('pages', page.id);
        if (this.draft?.id === page.id) await this.store.delete('drafts', 'current');
        await this.load();
        this.showContents();
        break;
      }
      case 'ink': this.openInk(index); break;
      case 'tool': this.setTool(index); break;
      case 'undo': this.editor.undo(); break;
      case 'redo': this.editor.redo(); break;
      case 'clear': if (this.editor.strokes.length && confirm('이 칸의 글과 그림을 지울까요?')) this.editor.change([]); break;
      case 'done': this.finishInk(); break;
      case 'save': await this.savePage(); break;
      default: button.blur(); break;
    }
  }
}
