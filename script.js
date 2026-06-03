/**
 * AuraWeather — script.js
 * Live city search with autocomplete, real weather data, full UI
 * API: Open-Meteo (free, no key needed)
 */

// ── State ────────────────────────────────────────────────
const S = {
  city:      null,          // { name, state, country, lat, lon }
  units:     'celsius',
  theme:     localStorage.getItem('aw-theme') || 'dark',
  history:   JSON.parse(localStorage.getItem('aw-history')   || '[]'),
  favs:      JSON.parse(localStorage.getItem('aw-favs')      || '[]'),
  suggests:  [],
  debounce:  null,
};

// ── DOM shortcuts ─────────────────────────────────────────
const el = id => document.getElementById(id);

const D = {
  body:         document.body,
  html:         document.documentElement,
  input:        el('cityInput'),
  searchBtn:    el('searchBtn'),
  geoBtn:       el('geoBtn'),
  themeBtn:     el('themeBtn'),
  btnC:         el('btnC'),
  btnF:         el('btnF'),
  favBtn:       el('favBtn'),

  welcome:      el('welcome'),
  content:      el('content'),
  loader:       el('loader'),
  toast:        el('toast'),
  toastMsg:     el('toastMsg'),

  suggestList:  el('suggestList'),
  histDrop:     el('histDrop'),
  histList:     el('histList'),
  clearHistBtn: el('clearHistBtn'),

  cityName:     el('cityName'),
  stateCountry: el('stateCountry'),
  dateStr:      el('dateStr'),
  timeStr:      el('timeStr'),
  mainIcon:     el('mainIcon'),
  tempVal:      el('tempVal'),
  wxDesc:       el('wxDesc'),
  feelsLike:    el('feelsLike'),

  sHum:         el('sHum'),
  sWind:        el('sWind'),
  sVis:         el('sVis'),
  sPres:        el('sPres'),

  hlHum:        el('hlHum'),
  barHum:       el('barHum'),
  hlWind:       el('hlWind'),
  windArrow:    el('windArrow'),
  windDir:      el('windDir'),
  hlVis:        el('hlVis'),
  hlPres:       el('hlPres'),
  sunRise:      el('sunRise'),
  sunSet:       el('sunSet'),

  hourlyScroll: el('hourlyScroll'),
  dailyList:    el('dailyList'),
};

// ── WMO Code Map ──────────────────────────────────────────
const WX_MAP = {
  0:  { label:'Clear Sky',             day:'ph-sun',            night:'ph-moon',           bg:'wx-clear' },
  1:  { label:'Mainly Clear',          day:'ph-cloud-sun',      night:'ph-cloud-moon',     bg:'wx-clear' },
  2:  { label:'Partly Cloudy',         day:'ph-cloud-sun',      night:'ph-cloud-moon',     bg:'wx-cloudy' },
  3:  { label:'Overcast',              day:'ph-cloud',          night:'ph-cloud',          bg:'wx-cloudy' },
  45: { label:'Foggy',                 day:'ph-cloud-fog',      night:'ph-cloud-fog',      bg:'wx-cloudy' },
  48: { label:'Rime Fog',              day:'ph-cloud-fog',      night:'ph-cloud-fog',      bg:'wx-cloudy' },
  51: { label:'Light Drizzle',         day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  53: { label:'Moderate Drizzle',      day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  55: { label:'Heavy Drizzle',         day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  61: { label:'Slight Rain',           day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  63: { label:'Moderate Rain',         day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  65: { label:'Heavy Rain',            day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  66: { label:'Freezing Rain',         day:'ph-cloud-snow',     night:'ph-cloud-snow',     bg:'wx-snow' },
  67: { label:'Heavy Freezing Rain',   day:'ph-cloud-snow',     night:'ph-cloud-snow',     bg:'wx-snow' },
  71: { label:'Slight Snow',           day:'ph-snowflake',      night:'ph-snowflake',      bg:'wx-snow' },
  73: { label:'Moderate Snow',         day:'ph-snowflake',      night:'ph-snowflake',      bg:'wx-snow' },
  75: { label:'Heavy Snow',            day:'ph-snowflake',      night:'ph-snowflake',      bg:'wx-snow' },
  77: { label:'Snow Grains',           day:'ph-snowflake',      night:'ph-snowflake',      bg:'wx-snow' },
  80: { label:'Slight Showers',        day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  81: { label:'Moderate Showers',      day:'ph-cloud-rain',     night:'ph-cloud-rain',     bg:'wx-rain' },
  82: { label:'Violent Showers',       day:'ph-cloud-lightning',night:'ph-cloud-lightning',bg:'wx-rain' },
  85: { label:'Slight Snow Showers',   day:'ph-cloud-snow',     night:'ph-cloud-snow',     bg:'wx-snow' },
  86: { label:'Heavy Snow Showers',    day:'ph-cloud-snow',     night:'ph-cloud-snow',     bg:'wx-snow' },
  95: { label:'Thunderstorm',          day:'ph-cloud-lightning',night:'ph-cloud-lightning',bg:'wx-thunder' },
  96: { label:'Storm + Hail',          day:'ph-cloud-lightning',night:'ph-cloud-lightning',bg:'wx-thunder' },
  99: { label:'Storm + Heavy Hail',    day:'ph-cloud-lightning',night:'ph-cloud-lightning',bg:'wx-thunder' },
};
const wx = code => WX_MAP[code] || WX_MAP[0];

// ── Init ──────────────────────────────────────────────────
function init() {
  applyTheme(S.theme);
  setupEvents();
  renderHistList();
  tickClock();
  setInterval(tickClock, 30000);

  // Auto-load last city
  if (S.history.length > 0) fetchByRecord(S.history[0]);
}

// ── Events ────────────────────────────────────────────────
function setupEvents() {
  // Search button
  D.searchBtn.addEventListener('click', onSearchClick);

  // Enter key
  D.input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // pick first suggestion if visible
      const first = D.suggestList.querySelector('li');
      if (first && !D.suggestList.classList.contains('hidden')) {
        first.click();
      } else {
        onSearchClick();
      }
    }
    if (e.key === 'Escape') closeDrops();
  });

  // Live type → suggestions
  D.input.addEventListener('input', () => {
    const q = D.input.value.trim();
    if (q.length < 2) {
      D.suggestList.classList.add('hidden');
      if (q.length === 0 && S.history.length > 0) {
        D.histDrop.classList.remove('hidden');
      } else {
        D.histDrop.classList.add('hidden');
      }
      return;
    }
    D.histDrop.classList.add('hidden');
    clearTimeout(S.debounce);
    S.debounce = setTimeout(() => getSuggestions(q), 350);
  });

  // Focus → show history if empty
  D.input.addEventListener('focus', () => {
    if (D.input.value.trim().length === 0 && S.history.length > 0) {
      D.histDrop.classList.remove('hidden');
    }
  });

  // Click outside → close dropdowns
  document.addEventListener('click', e => {
    if (!e.target.closest('#searchBox')) closeDrops();
  });

  D.clearHistBtn.addEventListener('click', clearHistory);
  D.geoBtn.addEventListener('click', getLocation);
  D.themeBtn.addEventListener('click', () => applyTheme(S.theme === 'dark' ? 'light' : 'dark'));
  D.btnC.addEventListener('click', () => setUnit('celsius'));
  D.btnF.addEventListener('click', () => setUnit('fahrenheit'));
  D.favBtn.addEventListener('click', toggleFav);

  // Quick chips
  document.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', () => {
      D.input.value = btn.dataset.q;
      closeDrops();
      onSearchClick();
    });
  });
}

// ── Search / Suggest ──────────────────────────────────────
async function getSuggestions(q) {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
    const res  = await fetch(url);
    const data = await res.json();

    S.suggests = data.results || [];
    renderSuggestions(S.suggests);
  } catch {
    D.suggestList.innerHTML = `<li class="no-result">Network error — check connection</li>`;
    D.suggestList.classList.remove('hidden');
  }
}

function renderSuggestions(list) {
  D.suggestList.innerHTML = '';

  if (list.length === 0) {
    D.suggestList.innerHTML = `<li class="no-result"><i class="ph ph-magnifying-glass"></i> No results found</li>`;
    D.suggestList.classList.remove('hidden');
    return;
  }

  list.forEach(loc => {
    const li  = document.createElement('li');
    const sub = [loc.admin1, loc.country].filter(Boolean).join(', ');
    li.innerHTML = `
      <i class="ph ph-map-pin"></i>
      <div>
        <span class="sug-name">${loc.name}</span>
        <span class="sug-sub">${sub}</span>
      </div>`;
    li.addEventListener('click', () => {
      D.input.value = '';
      closeDrops();
      pickLocation(loc);
    });
    D.suggestList.appendChild(li);
  });

  D.suggestList.classList.remove('hidden');
}

async function onSearchClick() {
  const q = D.input.value.trim();
  if (!q) return;
  closeDrops();

  // Match against cached suggestions first
  const match = S.suggests.find(l => l.name.toLowerCase() === q.toLowerCase());
  if (match) { D.input.value = ''; pickLocation(match); return; }

  // Fallback geocode
  showLoader();
  try {
    const url  = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`;
    const res  = await fetch(url);
    const data = await res.json();
    if (!data.results || !data.results.length) {
      hideLoader();
      toast(`"${q}" not found. Try typing more letters.`);
      return;
    }
    D.input.value = '';
    pickLocation(data.results[0]);
  } catch {
    hideLoader();
    toast('Network error. Please check your connection.');
  }
}

function pickLocation(loc) {
  S.city = {
    name:    loc.name,
    state:   loc.admin1    || '',
    country: loc.country   || '',
    code:    loc.country_code || '',
    lat:     loc.latitude,
    lon:     loc.longitude,
  };
  addHistory(S.city);
  fetchWeather();
}

function fetchByRecord(rec) {
  S.city = rec;
  fetchWeather();
}

// ── Weather Fetch ─────────────────────────────────────────
async function fetchWeather() {
  showLoader();
  const { lat, lon } = S.city;
  const unitQ = S.units === 'fahrenheit' ? '&temperature_unit=fahrenheit' : '';

  const url = [
    'https://api.open-meteo.com/v1/forecast',
    `?latitude=${lat}&longitude=${lon}`,
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature',
    ',is_day,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,visibility',
    '&hourly=temperature_2m,weather_code',
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
    '&timezone=auto&wind_speed_unit=kmh',
    unitQ,
  ].join('');

  try {
    const res  = await fetch(url);
    const data = await res.json();

    if (data.error) throw new Error(data.reason || 'API error');

    renderAll(data);
    D.welcome.classList.add('hidden');
    D.content.classList.remove('hidden');
  } catch (err) {
    toast('Failed to fetch weather. Please try again.');
    console.error(err);
  } finally {
    hideLoader();
  }
}

// ── Render All ────────────────────────────────────────────
function renderAll(data) {
  const cur = data.current;
  renderCurrent(cur);
  renderHighlights(cur, data.daily);
  renderHourly(data.hourly);
  renderDaily(data.daily);
  setBackground(cur.weather_code, cur.is_day);
  updateFavIcon();
}

// Current weather card
function renderCurrent(cur) {
  const info = wx(cur.weather_code);
  const isDay = !!cur.is_day;

  D.cityName.textContent     = S.city.name;
  D.stateCountry.textContent = [S.city.state, S.city.country].filter(Boolean).join(', ');

  D.mainIcon.className = `ph ${isDay ? info.day : info.night} cc-icon`;
  D.tempVal.textContent   = Math.round(cur.temperature_2m);
  D.wxDesc.textContent    = info.label;
  D.feelsLike.textContent = Math.round(cur.apparent_temperature);

  const vis = (cur.visibility / 1000).toFixed(1);
  D.sHum.textContent  = `${cur.relative_humidity_2m}%`;
  D.sWind.textContent = `${cur.wind_speed_10m} km/h`;
  D.sVis.textContent  = `${vis} km`;
  D.sPres.textContent = `${Math.round(cur.pressure_msl)} hPa`;
}

// Highlight cards
function renderHighlights(cur, daily) {
  const hum = cur.relative_humidity_2m;
  const vis = (cur.visibility / 1000).toFixed(1);

  D.hlHum.innerHTML  = `${hum}<small>%</small>`;
  D.barHum.style.width = `${hum}%`;

  D.hlWind.innerHTML = `${cur.wind_speed_10m}<small> km/h</small>`;
  D.windDir.textContent = degToCompass(cur.wind_direction_10m);
  D.windArrow.style.transform = `rotate(${cur.wind_direction_10m}deg)`;

  D.hlVis.innerHTML  = `${vis}<small> km</small>`;
  D.hlPres.innerHTML = `${Math.round(cur.pressure_msl)}<small> hPa</small>`;

  D.sunRise.textContent = fmtTime(daily.sunrise[0]);
  D.sunSet.textContent  = fmtTime(daily.sunset[0]);
}

// Hourly forecast (next 24 hours)
function renderHourly(hourly) {
  D.hourlyScroll.innerHTML = '';
  const now  = new Date();
  let start  = 0;

  // find index of current hour
  for (let i = 0; i < hourly.time.length; i++) {
    if (new Date(hourly.time[i]) >= now) { start = Math.max(0, i - 1); break; }
  }

  for (let i = start; i < Math.min(start + 24, hourly.time.length); i++) {
    const t    = new Date(hourly.time[i]);
    const h    = t.getHours();
    const day  = h >= 6 && h <= 18;
    const info = wx(hourly.weather_code[i]);
    const isNow = i === start;

    const div = document.createElement('div');
    div.className = 'hr-item' + (isNow ? ' hr-now' : '');
    div.innerHTML = `
      <span class="hr-time">${isNow ? 'Now' : fmtHour(t)}</span>
      <i class="ph ${day ? info.day : info.night} hr-icon"></i>
      <span class="hr-temp">${Math.round(hourly.temperature_2m[i])}°</span>`;
    D.hourlyScroll.appendChild(div);
  }
}

// 5-day forecast
function renderDaily(daily) {
  D.dailyList.innerHTML = '';

  for (let i = 1; i <= 5; i++) {
    if (!daily.time[i]) break;
    const d    = new Date(daily.time[i] + 'T12:00:00');
    const info = wx(daily.weather_code[i]);
    const max  = Math.round(daily.temperature_2m_max[i]);
    const min  = Math.round(daily.temperature_2m_min[i]);
    const dayN = d.toLocaleDateString('en-US', { weekday: 'short' });
    const datN = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const div = document.createElement('div');
    div.className = 'dy-item';
    div.innerHTML = `
      <div class="dy-names">
        <span class="dy-day">${dayN}</span>
        <span class="dy-date">${datN}</span>
      </div>
      <div class="dy-icon"><i class="ph ${info.day}" title="${info.label}"></i></div>
      <div class="dy-temps">
        <span class="dy-max">${max}°</span>
        <span class="dy-min">${min}°</span>
      </div>`;
    D.dailyList.appendChild(div);
  }
}

// Dynamic background
function setBackground(code, isDay) {
  const info = wx(code);
  let cls  = info.bg;

  // Strip old wx-* classes
  D.body.className = D.body.className.split(' ').filter(c => !c.startsWith('wx-')).join(' ');

  if (cls === 'wx-clear' || cls === 'wx-cloudy') cls += isDay ? '-day' : '-night';
  D.body.classList.add(cls);
}

// ── Clock ─────────────────────────────────────────────────
function tickClock() {
  const now = new Date();
  D.dateStr.textContent = now.toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric' });
  D.timeStr.textContent = now.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
}

// ── Theme ─────────────────────────────────────────────────
function applyTheme(t) {
  S.theme = t;
  D.html.setAttribute('data-theme', t);
  localStorage.setItem('aw-theme', t);
  const ic = D.themeBtn.querySelector('i');
  ic.className = t === 'dark' ? 'ph ph-sun' : 'ph ph-moon';
}

// ── Units ─────────────────────────────────────────────────
function setUnit(u) {
  if (S.units === u) return;
  S.units = u;
  D.btnC.classList.toggle('active', u === 'celsius');
  D.btnF.classList.toggle('active', u === 'fahrenheit');
  if (S.city) fetchWeather();
}

// ── Geolocation ───────────────────────────────────────────
function getLocation() {
  if (!navigator.geolocation) { toast('Geolocation not supported.'); return; }
  showLoader();
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      try {
        const r = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
        );
        const d = await r.json();
        S.city = {
          name:    d.city || d.locality || 'My Location',
          state:   d.principalSubdivision || '',
          country: d.countryName || '',
          code:    d.countryCode || '',
          lat, lon,
        };
      } catch {
        S.city = { name:'My Location', state:'', country:'', lat, lon };
      }
      addHistory(S.city);
      fetchWeather();
    },
    () => { hideLoader(); toast('Location access denied.'); },
    { timeout: 10000 }
  );
}

// ── Favorites ─────────────────────────────────────────────
function toggleFav() {
  if (!S.city) return;
  const key = `${S.city.name}|${S.city.country}`;
  const idx = S.favs.indexOf(key);
  if (idx > -1) {
    S.favs.splice(idx, 1);
    toast('Removed from favorites');
  } else {
    S.favs.push(key);
    toast('Added to favorites ❤️');
  }
  localStorage.setItem('aw-favs', JSON.stringify(S.favs));
  updateFavIcon();
}
function updateFavIcon() {
  if (!S.city) return;
  const key = `${S.city.name}|${S.city.country}`;
  const fav = S.favs.includes(key);
  D.favBtn.querySelector('i').className = fav ? 'ph-fill ph-heart' : 'ph ph-heart';
  D.favBtn.classList.toggle('favored', fav);
}

// ── History ───────────────────────────────────────────────
function addHistory(city) {
  S.history = S.history.filter(h => !(h.name === city.name && h.country === city.country));
  S.history.unshift(city);
  if (S.history.length > 8) S.history.pop();
  localStorage.setItem('aw-history', JSON.stringify(S.history));
  renderHistList();
}
function renderHistList() {
  D.histList.innerHTML = '';
  if (!S.history.length) {
    D.histList.innerHTML = '<li class="no-result">No recent searches</li>';
    return;
  }
  S.history.forEach(h => {
    const li  = document.createElement('li');
    const sub = [h.state, h.country].filter(Boolean).join(', ');
    li.innerHTML = `
      <i class="ph ph-clock-counter-clockwise"></i>
      <div>
        <span class="sug-name">${h.name}</span>
        <span class="sug-sub">${sub}</span>
      </div>`;
    li.addEventListener('click', () => {
      closeDrops(); D.input.value = '';
      fetchByRecord(h);
    });
    D.histList.appendChild(li);
  });
}
function clearHistory() {
  S.history = [];
  localStorage.setItem('aw-history', JSON.stringify(S.history));
  renderHistList();
  closeDrops();
}

// ── Dropdowns ─────────────────────────────────────────────
function closeDrops() {
  D.suggestList.classList.add('hidden');
  D.histDrop.classList.add('hidden');
}

// ── UI helpers ────────────────────────────────────────────
function showLoader() { D.loader.classList.remove('hidden'); }
function hideLoader() { D.loader.classList.add('hidden'); }

let _toastTimer = null;
function toast(msg) {
  D.toastMsg.textContent = msg;
  D.toast.classList.remove('hidden');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => D.toast.classList.add('hidden'), 3500);
}

// ── Helpers ───────────────────────────────────────────────
function degToCompass(d) {
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(d / 22.5) % 16];
}
function fmtTime(iso) {
  if (!iso) return '--';
  return new Date(iso).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' });
}
function fmtHour(d) {
  return d.toLocaleTimeString('en-US', { hour:'numeric', hour12:true });
}

// ── Start ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
