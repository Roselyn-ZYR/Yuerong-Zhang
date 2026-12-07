if (document.readyState !== 'complete') {
  await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}
const field = document.querySelector('[data-accessory-field]');
const project = window.PORTFOLIO_PROJECTS?.find((item) => item.id === new URLSearchParams(location.search).get('id'));
if (field && project?.presentation === 'accessory-scatter') initialize();

function initialize() {
  let seed = crypto.getRandomValues(new Uint32Array(1))[0];
  field.dataset.layoutSeed = String(seed);
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pieces = project.accessories.filter((piece) => /^\d{2}$/.test(piece.id)).map((piece) => ({
    ...piece, src: `assets/images/accessories/${piece.id}.webp`,
    thumb: `assets/images/accessories/${piece.id}-thumb.webp`,
    original: `assets/images/polymer-clay-${piece.id}.jpg`
  }));
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  if (!pieces.length) return;
  const list = document.createElement('ul');
  list.className = 'accessory-scatter';
  const buttons = pieces.map((piece, index) => {
    const slot = document.createElement('li');
    slot.className = 'accessory-slot';
    slot.style.setProperty('--item-x', `${(random() - 0.5) * 16}px`);
    slot.style.setProperty('--item-y', `${(random() - 0.5) * 18}px`);
    slot.style.setProperty('--item-angle', `${(random() - 0.5) * 12}deg`);
    slot.style.setProperty('--item-scale', String(piece.scale || 0.9));
    const button = document.createElement('button');
    button.className = 'accessory-item';
    button.type = 'button';
    button.dataset.accessory = piece.id;
    button.setAttribute('aria-label', `View ${piece.label}`);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'accessory-viewer');
    const image = document.createElement('img');
    image.src = piece.thumb;
    image.alt = '';
    image.width = 480;
    image.height = 480;
    image.decoding = 'async';
    image.loading = index < 4 ? 'eager' : 'lazy';
    image.addEventListener('error', () => { image.src = piece.original; }, { once: true });
    button.append(image);
    button.addEventListener('click', () => open(index));
    slot.append(button);
    list.append(slot);
    return button;
  });
  field.replaceChildren(list);

  const dialog = document.createElement('dialog');
  dialog.id = 'accessory-viewer';
  dialog.className = 'accessory-viewer';
  dialog.setAttribute('aria-labelledby', 'accessory-viewer-title');
  const tool = (action, icon, label, extra = '') => `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${extra}><i data-lucide="${icon}" aria-hidden="true"></i></button>`;
  dialog.innerHTML = `<header class="accessory-viewer-header"><div><h2 id="accessory-viewer-title"></h2><p>Polymer clay, metal findings / 2026</p></div><div class="accessory-viewer-tools">${tool('original','image','Show original photograph','aria-pressed="false"')}${tool('out','zoom-out','Zoom out')}<output data-zoom aria-label="Zoom level">100%</output>${tool('in','zoom-in','Zoom in')}${tool('reset','maximize-2','Fit image')}${tool('close','x','Close detail','autofocus')}</div></header><div class="accessory-viewport" tabindex="0" aria-label="Accessory detail"><img alt="" draggable="false"></div><p class="accessory-image-status" role="status" hidden></p><footer class="accessory-viewer-footer">${tool('previous','arrow-left','Previous accessory')}<output data-position aria-label="Collection position"></output>${tool('next','arrow-right','Next accessory')}</footer>`;
  document.body.append(dialog);
  window.lucide?.createIcons();
  const viewport = dialog.querySelector('.accessory-viewport');
  const image = viewport.querySelector('img');
  const status = dialog.querySelector('.accessory-image-status');
  const originalButton = dialog.querySelector('[data-action="original"]');
  let current = 0;
  let zoom = 1;
  let original = false;
  let priorOverflow = '';
  let drag = null;

  function size(center = false) {
    if (!dialog.open || !image.naturalWidth) return;
    const cx = (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth);
    const cy = (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight);
    const fit = Math.min((viewport.clientWidth - 48) / image.naturalWidth, (viewport.clientHeight - 48) / image.naturalHeight, 1);
    image.style.width = `${Math.max(1, image.naturalWidth * fit * zoom)}px`;
    image.style.height = `${Math.max(1, image.naturalHeight * fit * zoom)}px`;
    viewport.dataset.zoomed = String(zoom > 1);
    dialog.querySelector('[data-zoom]').textContent = `${Math.round(zoom * 100)}%`;
    dialog.querySelector('[data-action="out"]').disabled = zoom <= 1;
    dialog.querySelector('[data-action="in"]').disabled = zoom >= 3;
    if (center) requestAnimationFrame(() => {
      viewport.scrollLeft = Math.max(0, cx * viewport.scrollWidth - viewport.clientWidth / 2);
      viewport.scrollTop = Math.max(0, cy * viewport.scrollHeight - viewport.clientHeight / 2);
    });
  }
  function setZoom(value) {
    zoom = Math.max(1, Math.min(3, value));
    size(true);
  }
  function show() {
    const piece = pieces[current];
    zoom = 1;
    status.hidden = true;
    image.hidden = false;
    dialog.querySelector('h2').textContent = piece.label;
    dialog.querySelector('[data-position]').textContent = `${current + 1} / ${pieces.length}`;
    originalButton.setAttribute('aria-pressed', String(original));
    originalButton.setAttribute('aria-label', original ? 'Show transparent cutout' : 'Show original photograph');
    originalButton.title = original ? 'Show transparent cutout' : 'Show original photograph';
    image.alt = `${piece.label}${original ? ', original photograph' : ''}`;
    image.src = original ? piece.original : piece.src;
    dialog.dataset.original = String(original);
    dialog.dataset.accessory = piece.id;
    if (image.complete) size();
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }
  function open(index) {
    current = index;
    original = false;
    priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    show();
  }
  function step(direction) {
    current = (current + direction + pieces.length) % pieces.length;
    show();
  }
  image.addEventListener('load', () => { size(); viewport.scrollLeft = 0; viewport.scrollTop = 0; });
  image.addEventListener('error', () => {
    if (!original) { original = true; show(); }
    else { image.hidden = true; status.textContent = 'Image unavailable.'; status.hidden = false; }
  });
  dialog.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') dialog.close();
    if (action === 'in') setZoom(zoom + 0.5);
    if (action === 'out') setZoom(zoom - 0.5);
    if (action === 'reset') setZoom(1);
    if (action === 'previous') step(-1);
    if (action === 'next') step(1);
    if (action === 'original') { original = !original; show(); }
    if (event.target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = priorOverflow;
    drag = null;
    viewport.classList.remove('is-dragging');
    buttons[current]?.focus({ preventScroll: true });
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' && zoom === 1) { event.preventDefault(); step(1); }
    if (event.key === 'ArrowLeft' && zoom === 1) { event.preventDefault(); step(-1); }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(zoom + 0.5); }
    if (event.key === '-') { event.preventDefault(); setZoom(zoom - 0.5); }
    if (event.key === '0') { event.preventDefault(); setZoom(1); }
  });
  viewport.addEventListener('dblclick', () => setZoom(zoom > 1 ? 1 : 2));
  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || zoom <= 1) return;
    drag = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('is-dragging');
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!drag) return;
    viewport.scrollLeft = drag.left - event.clientX + drag.x;
    viewport.scrollTop = drag.top - event.clientY + drag.y;
  });
  const stopDrag = () => { drag = null; viewport.classList.remove('is-dragging'); };
  viewport.addEventListener('pointerup', stopDrag);
  viewport.addEventListener('pointercancel', stopDrag);
  const observer = new ResizeObserver(() => size());
  observer.observe(viewport);
  window.addEventListener('pagehide', (event) => { if (!event.persisted) observer.disconnect(); });
  field.dataset.ready = 'true';
}
