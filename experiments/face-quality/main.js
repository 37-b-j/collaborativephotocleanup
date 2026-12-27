// User interface for the face quality test page.
import { initDetector, analyzePhoto } from './detect.js';
import { photoScore, rank, reason, DEFAULT_BLINK_LIMIT } from './score.js';

const MAX_PHOTOS = 20;
const STORAGE_KEY = 'faceQualityTest.v1';

const $ = (id) => document.getElementById(id);
const els = {
  input: $('file-input'),
  hint: $('select-hint'),
  status: $('status'),
  progress: $('progress'),
  errors: $('errors'),
  result: $('result'),
  suggestion: $('suggestion'),
  cards: $('cards'),
  limit: $('blink-limit'),
  limitValue: $('blink-limit-value'),
  blind: $('blind-mode'),
  heading: $('result-heading'),
  counter: $('counter'),
  resetCounter: $('reset-counter'),
};

let photos = [];        // { id, name, url, faces, wholeSharp, score }
let seriesId = null;
let favoriteId = null;
let suggestedId = null;
let busy = false;

/* ---------- theme ---------- */

function applyTheme() {
  const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
applyTheme();
if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) mq.addEventListener('change', applyTheme);
}

/* ---------- small DOM helpers (text only via textContent) ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function setStatus(text) {
  els.status.textContent = text;
}

function showError(text) {
  els.errors.appendChild(el('li', '', text));
  els.errors.hidden = false;
}

function formatMB(bytes) {
  return (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB';
}

function percent(v) {
  return Math.round(Math.max(0, Math.min(1, v)) * 100) + ' %';
}

function fmt(v) {
  return v.toFixed(2).replace('.', ',');
}

/* ---------- match counter in localStorage ---------- */

function loadStore() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && typeof data.series === 'object' && data.series) return data;
  } catch (err) {
    console.warn('localStorage not available', err);
  }
  return { series: {} };
}

function saveStore(store) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('localStorage not writable', err);
  }
}

let store = loadStore();

function renderCounter() {
  const values = Object.values(store.series);
  const same = values.filter(Boolean).length;
  els.counter.textContent = values.length === 0
    ? 'Noch keine Serie bewertet'
    : same + ' von ' + values.length + (values.length === 1 ? ' Serie gleich' : ' Serien gleich');
}

els.resetCounter.addEventListener('click', () => {
  store = { series: {} };
  saveStore(store);
  favoriteId = null;
  renderCounter();
  renderResult();
});

/* ---------- blink limit slider ---------- */

function blinkLimit() {
  const v = Number(els.limit.value);
  return Number.isFinite(v) ? v : DEFAULT_BLINK_LIMIT;
}

function renderLimitValue() {
  els.limitValue.textContent = fmt(blinkLimit());
}

els.limit.addEventListener('input', () => {
  renderLimitValue();
  if (photos.length > 0 && !busy) {
    rescore();
    renderResult();
  }
});

/* ---------- scoring ---------- */

function rescore() {
  const limit = blinkLimit();
  for (const p of photos) p.score = photoScore(p.faces, p.wholeSharp, limit);
}

function chooseFavorite(id) {
  favoriteId = id;
  if (seriesId) {
    // Each series counts once; changing the choice updates the entry.
    store.series[seriesId] = favoriteId === suggestedId;
    saveStore(store);
  }
  renderCounter();
  renderResult();
}

/* ---------- rendering ---------- */

function eyesText(score) {
  if (score.count === 0) return 'keine Gesichter';
  return score.closed === 0 ? 'alle offen' : score.closed + ' zu';
}

function faceList(photo, limit) {
  const list = el('ul', 'faces');
  photo.faces.forEach((face, i) => {
    const closed = face.blink > limit;
    const item = el('li', closed ? 'face closed' : 'face');
    face.thumb.className = 'face-thumb';
    face.thumb.setAttribute('role', 'img');
    face.thumb.setAttribute('aria-label', 'Gesicht ' + (i + 1));
    item.appendChild(face.thumb);
    item.appendChild(el('span', 'face-eye', (closed ? 'Auge zu ' : 'Auge auf ') + fmt(face.blink)));
    item.appendChild(el('span', 'face-smile', 'Lächeln ' + percent(face.smile)));
    list.appendChild(item);
  });
  return list;
}

function renderSuggestion(best, ranked) {
  clear(els.suggestion);
  els.suggestion.appendChild(el('p', 'badge', 'Vorschlag'));
  const img = el('img', 'suggestion-img');
  img.src = best.url;
  img.alt = 'Vorgeschlagenes Foto';
  els.suggestion.appendChild(img);
  els.suggestion.appendChild(el('p', 'reason', reason(best, ranked)));
  els.suggestion.appendChild(el('p', 'file-name', best.name));
  if (favoriteId) {
    const same = favoriteId === suggestedId;
    els.suggestion.appendChild(el('p', same ? 'verdict same' : 'verdict differs',
      same ? 'Stimmt überein' : 'Anders als der Vorschlag'));
  }
}

function renderCard(photo, position, maxSharp, limit, blind) {
  const card = el('li', 'card');
  if (!blind && photo.id === suggestedId) card.classList.add('suggested');
  if (photo.id === favoriteId) card.classList.add('favorite');

  const img = el('img', 'card-img');
  img.src = photo.url;
  img.alt = 'Foto ' + position;
  img.loading = 'lazy';
  card.appendChild(img);

  const body = el('div', 'card-body');
  body.appendChild(el('p', 'card-title', blind ? photo.name : position + '. ' + photo.name));
  if (!blind) {
    const s = photo.score;
    const facts = el('dl', 'facts');
    const add = (label, value) => {
      facts.appendChild(el('dt', '', label));
      facts.appendChild(el('dd', '', value));
    };
    add('Gesichter', String(s.count));
    add('Augen', eyesText(s));
    add('Lächeln', s.count > 0 ? percent(s.smile) : '–');
    add('Schärfe', maxSharp > 0 ? percent(s.sharp / maxSharp) : '–');
    body.appendChild(facts);

    if (photo.faces.length > 0) body.appendChild(faceList(photo, limit));
  }

  const btn = el('button', 'fav-btn', photo.id === favoriteId ? 'Mein Favorit (gewählt)' : 'Mein Favorit');
  btn.type = 'button';
  btn.setAttribute('aria-pressed', photo.id === favoriteId ? 'true' : 'false');
  btn.addEventListener('click', () => chooseFavorite(photo.id));
  body.appendChild(btn);

  card.appendChild(body);
  return card;
}

function renderResult() {
  const ok = photos.filter((p) => p.score);
  if (ok.length === 0) {
    els.result.hidden = true;
    return;
  }
  const limit = blinkLimit();
  const ranked = rank(ok);
  suggestedId = ranked[0].id;
  if (seriesId && favoriteId && store.series[seriesId] !== undefined) {
    // Keep the counter in line when the slider changes the suggestion.
    const same = favoriteId === suggestedId;
    if (store.series[seriesId] !== same) {
      store.series[seriesId] = same;
      saveStore(store);
      renderCounter();
    }
  }
  const maxSharp = Math.max(...ranked.map((p) => p.score.sharp));
  // Blind mode: hide the suggestion until the user has chosen a favorite.
  const blind = els.blind.checked && !favoriteId;
  els.suggestion.hidden = blind;
  els.heading.textContent = blind ? 'Wähle deinen Favoriten' : 'Alle Fotos in Rangfolge';
  clear(els.suggestion);
  if (!blind) renderSuggestion(ranked[0], ranked);
  clear(els.cards);
  const shown = blind ? ok : ranked;
  shown.forEach((p, i) => els.cards.appendChild(renderCard(p, i + 1, maxSharp, limit, blind)));
  els.result.hidden = false;
}

els.blind.addEventListener('change', () => {
  if (photos.length > 0 && !busy) renderResult();
});

/* ---------- processing ---------- */

function releasePhotos() {
  for (const p of photos) {
    if (p.url) URL.revokeObjectURL(p.url);
    for (const f of p.faces || []) { f.thumb.width = 0; f.thumb.height = 0; }
  }
  photos = [];
}

async function ensureDetector() {
  setStatus('Modell wird geladen …');
  els.progress.hidden = false;
  els.progress.removeAttribute('value');
  await initDetector((loaded, total) => {
    if (total > 0) {
      els.progress.max = total;
      els.progress.value = loaded;
      setStatus('Modell wird geladen: ' + formatMB(loaded) + ' von ' + formatMB(total));
    } else {
      setStatus('Modell wird geladen: ' + formatMB(loaded));
    }
  });
}

async function handleFiles(fileList) {
  if (busy) return;
  let files = Array.from(fileList || []).filter((f) => !f.type || f.type.startsWith('image/'));
  els.hint.textContent = '';
  if (files.length === 0) return;
  if (files.length > MAX_PHOTOS) {
    els.hint.textContent = 'Höchstens ' + MAX_PHOTOS + ' Fotos. Es werden die ersten ' + MAX_PHOTOS + ' verwendet.';
    files = files.slice(0, MAX_PHOTOS);
  } else if (files.length < 2) {
    els.hint.textContent = 'Wähle mindestens 2 ähnliche Fotos für einen Vergleich.';
  }

  busy = true;
  els.input.disabled = true;
  releasePhotos();
  clear(els.errors);
  els.errors.hidden = true;
  els.result.hidden = true;
  favoriteId = null;
  suggestedId = null;
  seriesId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  try {
    await ensureDetector();
  } catch (err) {
    console.error(err);
    setStatus('Das Modell konnte nicht geladen werden.');
    showError(String(err && err.message ? err.message : err));
    els.progress.hidden = true;
    busy = false;
    els.input.disabled = false;
    return;
  }

  els.progress.max = files.length;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    setStatus('Foto ' + (i + 1) + ' von ' + files.length);
    els.progress.value = i;
    const photo = { id: 'p' + i, name: file.name || 'Foto ' + (i + 1), url: null, faces: [], wholeSharp: 0, score: null };
    try {
      // Sequential on purpose: one photo at a time keeps memory low on phones.
      const res = await analyzePhoto(file);
      photo.faces = res.faces;
      photo.wholeSharp = res.wholeSharp;
      photo.url = URL.createObjectURL(file);
      photos.push(photo);
    } catch (err) {
      console.error(err);
      showError(photo.name + ': konnte nicht ausgewertet werden');
    }
  }
  els.progress.value = files.length;
  els.progress.hidden = true;
  const failed = files.length - photos.length;
  setStatus(photos.length + ' von ' + files.length + ' Fotos ausgewertet' + (failed > 0 ? ', ' + failed + ' mit Fehler' : ''));

  rescore();
  busy = false;
  els.input.disabled = false;
  els.input.value = '';
  renderResult();
}

els.input.addEventListener('change', () => handleFiles(els.input.files));
window.addEventListener('pagehide', releasePhotos);

renderLimitValue();
renderCounter();
