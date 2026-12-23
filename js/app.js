import { FAMILY, CAPACITY, MAX_GUESTS, addDays, nightsOf, headcount, occupancyByNight, validateTrip } from './occupancy.js';
import { weekLanes, monthWeeks } from './runs.js';
import { listTrips, saveTrip, deleteTrip, listCleanings, saveCleaning, deleteCleaning, feedLinks } from './api.js';

const $ = id => document.getElementById(id);

/** Build an element. Children are added as text or nodes, never as HTML, so saved text is safe. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) node.style.setProperty(k, v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.filter(c => c != null && c !== ''));
  return node;
}

// ---------- Dates ----------
const pad = n => String(n).padStart(2, '0');
function todayIso() { // the phone's local date
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const fmt = (iso, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(iso));
const shortDate = iso => fmt(iso, { day: 'numeric', month: 'short' });
const longDate = iso => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function freeText(count) {
  const left = CAPACITY - count;
  return left > 0 ? `${left} free` : left === 0 ? 'Full' : `${-left} over`;
}

// ---------- State ----------
const state = { key: null, trips: [], cleanings: [], occ: new Map(), year: 0, month: 0, loaded: false };
const store = { // localStorage throws in some private modes; the app works without it
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* optional cache only */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* optional cache only */ } },
};

function setData(trips, cleanings) {
  state.trips = trips;
  state.cleanings = cleanings;
  state.occ = occupancyByNight(trips);
  state.loaded = true;
  render();
}

// ---------- People ----------
const colour = who => `var(--${who.toLowerCase()})`;
const disc = (who, label = who[0]) => el('span', { class: 'disc', '--c': colour(who), 'aria-hidden': 'true' }, label);

function people(t) {
  const list = FAMILY.filter(m => t.members.includes(m)).map(m => el('span', { class: 'person' }, disc(m), m));
  if (t.guests) list.push(el('span', { class: 'person' }, disc('Guests', String(t.guests)),
    t.guest_label || (t.guests === 1 ? 'guest' : 'guests')));
  return el('span', { class: 'people' }, ...list);
}

function broom() {
  const icon = el('span', { class: 'broom', 'aria-hidden': 'true' });
  icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 3l-7 7"/><path fill="currentColor" d="M11 8.5l4.500 4.500c-.5 4-3 7-6.500 8.500l-7-7C5 13.500 8 12 11 8.500Z"/></svg>';
  return icon;
}
const cleaningOn = d => state.cleanings.find(c => c.day === d);

// ---------- Rendering ----------
function renderHeader() {
  const count = state.occ.get(todayIso())?.count ?? 0;
  $('tonight').textContent = !state.loaded ? 'Loading…'
    : count === 0 ? `Empty tonight, all ${CAPACITY} beds free`
    : `${count} staying tonight, ${count > CAPACITY ? `${count - CAPACITY} over` : count === CAPACITY ? 'full' : plural(CAPACITY - count, 'bed') + ' free'}`;
}

function renderMonth() {
  const today = todayIso();
  const prefix = `${state.year}-${pad(state.month + 1)}`;
  $('month').textContent = fmt(`${prefix}-01`, { month: 'long', year: 'numeric' });
  $('today').hidden = today.startsWith(prefix);

  $('grid').replaceChildren(...monthWeeks(state.year, state.month).map(week => {
    const lanes = weekLanes(state.trips, week[0]);
    const days = week.map(d => {
      const count = state.occ.get(d)?.count ?? 0;
      const cls = ['day', count > 0 && 'used', count > CAPACITY && 'over', d === today && 'today',
        d < today && 'past', !d.startsWith(prefix) && 'outside'].filter(Boolean).join(' ');
      return el('button', {
        class: cls, 'aria-label': `${longDate(d)}, ${count} staying, ${freeText(count)}${cleaningOn(d) ? ', cleaners coming' : ''}`,
        'aria-current': d === today && 'date', onclick: () => showDay(d),
      }, el('span', { class: 'num' }, String(+d.slice(8))),
      el('span', { class: 'free' }, state.loaded ? freeText(count) : ''));
    });
    const runs = lanes.map(lane => el('div', { class: 'lane' }, ...lane.segments.map(s => {
      const run = el('div', {
        class: ['run', s.starts && 'starts', s.ends && 'ends', lane.who === 'Guests' && 'guests'].filter(Boolean).join(' '),
        '--c': colour(lane.who),
      }, disc(lane.who, s.label));
      run.style.left = `${s.from / 7 * 100}%`;
      run.style.width = `${(s.to - s.from) / 7 * 100}%`;
      return run;
    })));
    if (week.some(cleaningOn)) {
      runs.unshift(el('div', { class: 'lane' }, ...week.flatMap((d, i) => {
        if (!cleaningOn(d)) return [];
        const icon = broom();
        icon.style.left = `${(i + 0.5) / 7 * 100}%`;
        return [icon];
      })));
    }
    return el('div', { class: 'week', '--lanes': runs.length }, ...days,
      el('div', { class: 'lanes', 'aria-hidden': 'true' }, ...runs));
  }));
}

function renderTrips() {
  const tripRow = t => el('li', {}, el('button', { class: 'trip', onclick: () => showTrip(t) },
      el('span', {}, el('span', { class: 'when' }, `${shortDate(t.arrive)} – ${shortDate(t.depart)}`),
        el('div', { class: 'sub' }, plural(nightsOf(t).length, 'night'))),
      el('span', {}, people(t), t.note ? el('div', { class: 'sub' }, t.note) : null)));
  const cleaningRow = c => el('li', {}, el('button', { class: 'trip', onclick: () => openCleaning(c) },
    el('span', { class: 'when' }, fmt(c.day, { weekday: 'short', day: 'numeric', month: 'short' })),
    el('span', {}, el('span', { class: 'person' }, broom(), 'Cleaners'), c.note ? el('div', { class: 'sub' }, c.note) : null)));

  const today = todayIso();
  const upcoming = [
    ...state.trips.filter(t => t.depart >= today).map(t => ({ day: t.arrive, row: tripRow(t) })),
    ...state.cleanings.filter(c => c.day >= today).map(c => ({ day: c.day, row: cleaningRow(c) })),
  ].sort((a, b) => a.day.localeCompare(b.day));
  $('trips').replaceChildren(...(upcoming.length ? upcoming.map(u => u.row)
    : [el('li', { class: 'empty' }, state.loaded ? 'No trips planned yet. Add the first one below.' : 'Loading…')]));
}

function render() { renderHeader(); renderMonth(); renderTrips(); }

function drawRoutes() {
  // Each run starts at a named marker and finishes at the apartment door.
  const runs = [
    ['Ed', 46, 142, 'M46 142C60 176 92 168 112 190S160 212 178 226'],
    ['Tom', 112, 102, 'M112 102C104 138 142 146 146 172S172 196 186 208'],
    ['Will', 206, 72, 'M206 72C222 104 184 122 200 148S192 178 202 192'],
    ['Charlotte', 284, 102, 'M284 102C262 130 268 146 244 158S232 188 218 202'],
    ['Katie', 350, 140, 'M350 140C336 168 308 164 290 186S254 208 228 226'],
  ];
  $('routes').innerHTML = runs.map(([n, x, y, d]) => `<g style="--c:${colour(n)}"><path d="${d}"/>
    <circle cx="${x}" cy="${y}" r="10"/><text x="${x}" y="${y + 4.5}">${n[0]}</text>
    <text class="name" x="${x}" y="${y - 15}">${n}</text></g>`).join('');
}

// ---------- Sheets ----------
let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4500);
}

function openInfo(title, ...content) {
  $('info-title').textContent = title;
  $('info-body').replaceChildren(...content.filter(Boolean));
  if (!$('sheet-info').open) $('sheet-info').showModal();
  $('sheet-info').scrollTop = 0;
}

function showDay(d) {
  const staying = state.trips.filter(t => t.arrive <= d && d < t.depart);
  const leaving = state.trips.filter(t => t.depart === d);
  const count = state.occ.get(d)?.count ?? 0;
  const cleaning = cleaningOn(d);
  const row = t => el('div', { class: 'stay' }, people(t),
    el('span', { class: 'hint', style: 'margin:0' }, `${shortDate(t.arrive)} – ${shortDate(t.depart)}`),
    el('button', { class: 'secondary', onclick: () => showTrip(t) }, 'See this trip'));
  openInfo(longDate(d),
    el('p', { class: count > CAPACITY ? 'beds warn' : 'beds' },
      count === 0 ? `Nobody staying this night. All ${CAPACITY} beds free.`
        : count > CAPACITY ? `${count} people for ${CAPACITY} beds, ${count - CAPACITY} too many.`
        : count === CAPACITY ? `Full: ${count} people staying.`
        : `${plural(count, 'person').replace('persons', 'people')} staying, ${plural(CAPACITY - count, 'bed')} free.`),
    cleaning ? el('div', { class: 'stay' }, el('span', { class: 'person' }, broom(), 'Cleaners coming'),
      cleaning.note ? el('span', { class: 'hint', style: 'margin:0' }, cleaning.note) : null,
      el('button', { class: 'secondary', onclick: () => { $('sheet-info').close(); openCleaning(cleaning); } }, 'Change cleaners')) : null,
    ...staying.map(row),
    leaving.length ? el('p', {}, 'Leaving this day') : null, ...leaving.map(row),
    el('button', { class: 'primary', onclick: () => { $('sheet-info').close(); openForm(null, d); } }, 'Add a trip from this day'),
    cleaning ? null : el('button', { class: 'secondary', onclick: () => { $('sheet-info').close(); openCleaning(null, d); } }, 'Add cleaners on this day'));
}

function showTrip(t) {
  let armed = false;
  const del = el('button', { class: 'danger', onclick: async () => {
    if (!armed) {
      armed = true;
      del.textContent = 'Tap again to delete for everyone';
      del.classList.add('sure');
      return;
    }
    del.disabled = true;
    try {
      await deleteTrip(state.key, t.id);
      $('sheet-info').close();
      toast('Trip deleted');
    } catch (e) {
      if (e.status === 404) $('sheet-info').close();
      toast(e.message);
      del.disabled = false;
    }
    refresh();
  } }, 'Delete trip');
  openInfo(`${shortDate(t.arrive)} – ${shortDate(t.depart)}`,
    el('p', {}, `Arriving ${longDate(t.arrive)}, leaving ${longDate(t.depart)}. ${plural(nightsOf(t).length, 'night')}.`),
    people(t), t.note ? el('p', { class: 'beds' }, t.note) : null,
    el('button', { class: 'primary', onclick: () => { $('sheet-info').close(); openForm(t); } }, 'Change trip'), del);
}

function showExport() {
  const links = feedLinks(state.key);
  openInfo('Add to my calendar',
    el('p', {}, 'Every trip and cleaning day appears in your own calendar, and changes follow by themselves.'),
    el('a', { class: 'primary', href: links.apple }, 'iPhone Calendar'),
    el('p', { class: 'hint' }, 'Tap Subscribe when your phone asks. New trips can take a few hours to show up.'),
    el('a', { class: 'secondary', href: links.google, target: '_blank', rel: 'noopener' }, 'Google Calendar'),
    el('p', { class: 'hint' }, 'Do this one on a computer; Google’s phone app can’t add calendars. It then shows on your phone too. Changes can take a day.'),
    el('a', { class: 'secondary', href: links.download }, 'Download a copy'),
    el('p', { class: 'hint' }, 'A one-off file of today’s trips. It won’t update.'));
}

function showInstall() {
  openInfo('Put this on your home screen',
    el('ol', { class: 'steps' },
      el('li', {}, 'Open this page in Safari.'),
      el('li', {}, 'Tap the Share button, the square with an arrow pointing up. You may need to tap the three dots first.'),
      el('li', {}, 'Scroll down and tap Add to Home Screen.'),
      el('li', {}, 'Tap Add.')));
}

// ---------- Add / change form ----------
const form = { id: null, members: new Set(), guests: 0 };

const readForm = () => ({
  id: form.id, arrive: $('arrive').value, depart: $('depart').value,
  members: FAMILY.filter(m => form.members.has(m)), guests: form.guests,
  guest_label: form.guests ? $('guest-label').value.trim() : '', note: $('note').value.trim(),
});

function openForm(t, day) {
  const today = todayIso();
  form.id = t?.id ?? null;
  form.members = new Set(t?.members ?? []);
  form.guests = t?.guests ?? 0;
  $('form-title').textContent = t ? 'Change trip' : 'Add a trip';
  $('arrive').value = t?.arrive ?? day ?? today;
  $('depart').value = t?.depart ?? addDays($('arrive').value, 7);
  $('guest-label').value = t?.guest_label ?? '';
  $('note').value = t?.note ?? '';
  $('form-error').hidden = true;
  updateForm();
  $('sheet-form').showModal();
  $('sheet-form').scrollTop = 0;
}

function updateForm() {
  for (const b of $('who').children) b.setAttribute('aria-pressed', form.members.has(b.dataset.who));
  $('guests').textContent = form.guests;
  $('less').disabled = form.guests === 0;
  $('more').disabled = form.guests === MAX_GUESTS;
  $('guest-label-row').hidden = form.guests === 0;

  const t = readForm();
  const beds = $('beds');
  beds.classList.remove('warn');
  if (validateTrip(t).length) { beds.textContent = ''; return; }
  // Compare against everyone else's trips, leaving out the one being changed.
  const others = occupancyByNight(state.trips.filter(o => o.id !== t.id));
  const totals = nightsOf(t).map(night => ({ night, count: (others.get(night)?.count ?? 0) + headcount(t) }));
  const worst = totals.reduce((a, b) => (b.count > a.count ? b : a));
  const over = totals.filter(x => x.count > CAPACITY);
  if (over.length) {
    beds.classList.add('warn');
    beds.textContent = `Too many people on ${plural(over.length, 'night')}: ${worst.count} for ${CAPACITY} beds on ${shortDate(worst.night)}. You can still save.`;
  } else {
    beds.textContent = `${plural(totals.length, 'night')}. ` + (worst.count === CAPACITY
      ? `The apartment will be full on ${shortDate(worst.night)}.`
      : `At least ${plural(CAPACITY - worst.count, 'bed')} still free every night.`);
  }
}

async function submitForm(e) {
  e.preventDefault();
  const t = readForm();
  const problems = validateTrip(t);
  const error = $('form-error');
  error.hidden = !problems.length;
  error.textContent = problems.join(' ');
  if (problems.length) { error.scrollIntoView({ block: 'nearest' }); return; }
  $('save').disabled = true;
  $('save').textContent = 'Saving…';
  try {
    await saveTrip(state.key, t);
    $('sheet-form').close();
    [state.year, state.month] = [+t.arrive.slice(0, 4), +t.arrive.slice(5, 7) - 1];
    toast('Trip saved');
    refresh();
  } catch (err) { // keep the form open so nothing typed is lost
    error.textContent = `Not saved. ${err.message}`;
    error.hidden = false;
    error.scrollIntoView({ block: 'nearest' });
  } finally {
    $('save').disabled = false;
    $('save').textContent = 'Save trip';
  }
}

// ---------- Cleaners ----------
let editingCleaning = null;
let deleteArmed = false;

function openCleaning(c, day) {
  editingCleaning = c;
  deleteArmed = false;
  $('clean-title').textContent = c ? 'Change cleaners' : 'Add cleaners';
  $('clean-day').value = c?.day ?? day ?? todayIso();
  $('clean-note').value = c?.note ?? '';
  $('clean-error').hidden = true;
  $('clean-delete').hidden = !c;
  $('clean-delete').textContent = 'Delete cleaners';
  $('clean-delete').classList.remove('sure');
  updateCleaning();
  $('sheet-clean').showModal();
}

/** Say who will be around, so a clean isn't booked in the middle of someone's stay by accident. */
function updateCleaning() {
  const d = $('clean-day').value;
  if (!d) { $('clean-who').textContent = ''; return; }
  const leaving = state.trips.some(t => t.depart === d);
  const arriving = state.trips.some(t => t.arrive === d);
  const midStay = state.trips.filter(t => t.arrive < d && d < t.depart).reduce((n, t) => n + headcount(t), 0);
  $('clean-who').textContent = midStay ? `${midStay === 1 ? '1 person is' : `${midStay} people are`} in the middle of a stay that day.`
    : leaving && arriving ? 'Changeover day: one group leaves and another arrives.'
    : leaving ? 'People are leaving that day.'
    : arriving ? 'People are arriving that day.'
    : 'The apartment is empty that day.';
}

function cleaningError(message) {
  $('clean-error').textContent = message;
  $('clean-error').hidden = false;
}

async function submitCleaning(e) {
  e.preventDefault();
  const c = { id: editingCleaning?.id, day: $('clean-day').value, note: $('clean-note').value.trim() };
  if (!c.day) { cleaningError('Pick a day.'); return; }
  $('clean-error').hidden = true;
  $('clean-save').disabled = true;
  try {
    await saveCleaning(state.key, c);
    $('sheet-clean').close();
    [state.year, state.month] = [+c.day.slice(0, 4), +c.day.slice(5, 7) - 1];
    toast('Cleaners saved');
    refresh();
  } catch (err) {
    cleaningError(`Not saved. ${err.message}`);
  } finally {
    $('clean-save').disabled = false;
  }
}

async function removeCleaning() {
  const button = $('clean-delete');
  if (!deleteArmed) {
    deleteArmed = true;
    button.textContent = 'Tap again to delete for everyone';
    button.classList.add('sure');
    return;
  }
  button.disabled = true;
  try {
    await deleteCleaning(state.key, editingCleaning.id);
    $('sheet-clean').close();
    toast('Cleaners deleted');
    refresh();
  } catch (err) {
    cleaningError(`Not deleted. ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

// ---------- Loading ----------
function lock() {
  $('app').hidden = $('dock').hidden = true;
  $('locked').hidden = false;
  $('tonight').textContent = '';
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
}

let latest = 0;
async function refresh() {
  const mine = ++latest; // ignore replies that arrive after a newer request
  try {
    const [trips, cleanings] = await Promise.all([listTrips(state.key), listCleanings(state.key)]);
    if (mine !== latest) return;
    store.set('key', state.key);
    store.set('trips', JSON.stringify(trips));
    store.set('cleanings', JSON.stringify(cleanings));
    $('notice').hidden = true;
    setData(trips, cleanings);
  } catch (e) {
    if (mine !== latest) return;
    if (e.status === 403) { store.del('key'); store.del('trips'); store.del('cleanings'); lock(); return; }
    $('notice').replaceChildren(
      state.loaded ? 'Couldn’t check for changes, so this may be out of date. ' : `${e.message} `,
      el('button', { class: 'quiet', onclick: refresh }, 'Try again'));
    $('notice').hidden = false;
    if (!state.loaded) $('tonight').textContent = 'Couldn’t load the calendar';
  }
}

function moveMonth(step) {
  const d = new Date(Date.UTC(state.year, state.month + step, 1));
  [state.year, state.month] = [d.getUTCFullYear(), d.getUTCMonth()];
  renderMonth();
}
function goToday() {
  const t = todayIso();
  [state.year, state.month] = [+t.slice(0, 4), +t.slice(5, 7) - 1];
}

function start() {
  drawRoutes();
  const url = new URL(location.href);
  const saved = store.get('key');
  state.key = url.searchParams.get('k') || saved;
  if (!state.key) { lock(); return; }
  if (!url.searchParams.has('k')) { // so Add to Home Screen always captures the full link
    url.searchParams.set('k', state.key);
    history.replaceState(null, '', url);
  }

  $('who').append(...FAMILY.map(m => el('button', {
    type: 'button', class: 'pick', 'data-who': m, '--c': colour(m),
    onclick: () => { form.members.has(m) ? form.members.delete(m) : form.members.add(m); updateForm(); },
  }, disc(m), m)));

  $('prev').onclick = () => moveMonth(-1);
  $('next').onclick = () => moveMonth(1);
  $('today').onclick = () => { goToday(); renderMonth(); };
  $('add').onclick = () => openForm(null);
  $('add-clean').onclick = () => openCleaning(null);
  $('clean-day').onchange = updateCleaning;
  $('clean-form').onsubmit = submitCleaning;
  $('clean-delete').onclick = removeCleaning;
  $('open-export').onclick = showExport;
  $('open-install').onclick = showInstall;
  $('open-install').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  $('less').onclick = () => { form.guests = Math.max(0, form.guests - 1); updateForm(); };
  $('more').onclick = () => { form.guests = Math.min(MAX_GUESTS, form.guests + 1); updateForm(); };
  $('arrive').onchange = () => {
    if ($('arrive').value && $('depart').value <= $('arrive').value) $('depart').value = addDays($('arrive').value, 7);
    updateForm();
  };
  $('depart').onchange = updateForm;
  $('form').onsubmit = submitForm;
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  $('sheet-info').onclick = e => { if (e.target === $('sheet-info')) $('sheet-info').close(); };

  let touch = null;
  $('grid').addEventListener('touchstart', e => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  $('grid').addEventListener('touchend', e => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) moveMonth(dx < 0 ? 1 : -1);
  }, { passive: true });

  goToday();
  $('app').hidden = $('dock').hidden = false;
  render();
  if (state.key === saved) { // show the last copy at once, handy on mountain signal
    try { const c = JSON.parse(store.get('trips')); if (Array.isArray(c)) setData(c, JSON.parse(store.get('cleanings')) ?? []); } catch { store.del('trips'); }
  }
  refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

start();
