/* ============================================================
   AETHER WEATHER — app.js  v2
   • Multi-source geocoding fallback (Open-Meteo → Nominatim)
   • Interactive Leaflet map (click-to-weather)
   • Improved error messages & retry logic
   ============================================================ */
'use strict';

// ── API endpoints (all free, no key needed) ─────────────────
const GEO_OPEN_METEO = 'https://geocoding-api.open-meteo.com/v1/search';
const GEO_NOMINATIM  = 'https://nominatim.openstreetmap.org/search';
const GEO_REVERSE    = 'https://nominatim.openstreetmap.org/reverse';
const WEATHER_URL    = 'https://api.open-meteo.com/v1/forecast';
const AQI_URL        = 'https://air-quality-api.open-meteo.com/v1/air-quality';

// Map tile layers
const MAP_TILES = {
  standard:  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  dark:      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
};
const MAP_ATTR = {
  standard:  '© <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  satellite: '© Esri, DigitalGlobe',
  dark:      '© <a href="https://openstreetmap.org">OpenStreetMap</a> © <a href="https://carto.com">CARTO</a>',
};

// ── WMO weather code mapping ─────────────────────────────────
const WMO = {
  0:  { desc:'Clear sky',               icon:'01d', night:'01n' },
  1:  { desc:'Mainly clear',            icon:'02d', night:'02n' },
  2:  { desc:'Partly cloudy',           icon:'03d', night:'03n' },
  3:  { desc:'Overcast',                icon:'04d', night:'04d' },
  45: { desc:'Foggy',                   icon:'50d', night:'50n' },
  48: { desc:'Freezing fog',            icon:'50d', night:'50n' },
  51: { desc:'Light drizzle',           icon:'09d', night:'09n' },
  53: { desc:'Drizzle',                 icon:'09d', night:'09n' },
  55: { desc:'Heavy drizzle',           icon:'09d', night:'09n' },
  56: { desc:'Freezing drizzle',        icon:'09d', night:'09n' },
  57: { desc:'Heavy freezing drizzle',  icon:'09d', night:'09n' },
  61: { desc:'Light rain',              icon:'10d', night:'10n' },
  63: { desc:'Rain',                    icon:'10d', night:'10n' },
  65: { desc:'Heavy rain',              icon:'10d', night:'10n' },
  66: { desc:'Freezing rain',           icon:'13d', night:'13n' },
  67: { desc:'Heavy freezing rain',     icon:'13d', night:'13n' },
  71: { desc:'Light snow',              icon:'13d', night:'13n' },
  73: { desc:'Snow',                    icon:'13d', night:'13n' },
  75: { desc:'Heavy snow',              icon:'13d', night:'13n' },
  77: { desc:'Snow grains',             icon:'13d', night:'13n' },
  80: { desc:'Light showers',           icon:'09d', night:'09n' },
  81: { desc:'Showers',                 icon:'09d', night:'09n' },
  82: { desc:'Heavy showers',           icon:'09d', night:'09n' },
  85: { desc:'Snow showers',            icon:'13d', night:'13n' },
  86: { desc:'Heavy snow showers',      icon:'13d', night:'13n' },
  95: { desc:'Thunderstorm',            icon:'11d', night:'11n' },
  96: { desc:'Thunderstorm w/ hail',    icon:'11d', night:'11n' },
  99: { desc:'Severe thunderstorm',     icon:'11d', night:'11n' },
};

// ── State ────────────────────────────────────────────────────
const state = {
  unit: 'metric', theme: 'dark', lang: 'en',
  favorites: [], recent: [],
  currentCity: null, currentData: null,
  lastQuery: null,   // for retry
  map: null, mapMarker: null, mapTileLayer: null, mapLayer: 'standard',
};

// ── Languages ─────────────────────────────────────────────────
const LANGS = [
  { code:'en', label:'English',   flag:'🇬🇧' },
  { code:'es', label:'Español',   flag:'🇪🇸' },
  { code:'fr', label:'Français',  flag:'🇫🇷' },
  { code:'de', label:'Deutsch',   flag:'🇩🇪' },
  { code:'it', label:'Italiano',  flag:'🇮🇹' },
  { code:'pt', label:'Português', flag:'🇧🇷' },
  { code:'ru', label:'Русский',   flag:'🇷🇺' },
  { code:'zh', label:'中文',       flag:'🇨🇳' },
  { code:'ja', label:'日本語',     flag:'🇯🇵' },
  { code:'ar', label:'العربية',   flag:'🇸🇦' },
  { code:'hi', label:'हिन्दी',    flag:'🇮🇳' },
  { code:'ko', label:'한국어',     flag:'🇰🇷' },
];

// ── DOM refs ──────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const el = {
  bgScene:$('bgScene'), bgCanvas:$('bgCanvas'), particles:$('particles'),
  searchInput:$('searchInput'), clearBtn:$('clearBtn'), locBtn:$('locBtn'),
  suggestions:$('suggestions'), quickChips:$('quickChips'),
  loaderWrap:$('loaderWrap'), loaderMsg:$('loaderMsg'),
  errorCard:$('errorCard'), errorMsg:$('errorMsg'),
  errorDismiss:$('errorDismiss'), errorRetry:$('errorRetry'),
  weatherContent:$('weatherContent'),
  cityName:$('cityName'), dateTime:$('dateTime'),
  weatherAnim:$('weatherAnim'), weatherIcon:$('weatherIcon'),
  temperature:$('temperature'), description:$('description'),
  feelsLike:$('feelsLike'), tempRange:$('tempRange'),
  humidity:$('humidity'), humidityBar:$('humidityBar'),
  windSpeed:$('windSpeed'), windArrow:$('windArrow'),
  pressure:$('pressure'), visibility:$('visibility'),
  sunrise:$('sunrise'), sunset:$('sunset'),
  uvIndex:$('uvIndex'), cloudCover:$('cloudCover'),
  rainChance:$('rainChance'), moonIcon:$('moonIcon'), moonPhase:$('moonPhase'),
  aqiValue:$('aqiValue'), aqiBadge:$('aqiBadge'),
  hourlyTrack:$('hourlyTrack'), weeklyList:$('weeklyList'),
  unitToggle:$('unitToggle'), themeToggle:$('themeToggle'),
  favBtn:$('favBtn'), langBtn:$('langBtn'), langClose:$('langClose'),
  langPicker:$('langPicker'), langGrid:$('langGrid'),
  mapToggleBtn:$('mapToggleBtn'), mapPanel:$('mapPanel'),
  mapPopup:$('mapPopup'), mapPopupClose:$('mapPopupClose'),
  mapPopupIcon:$('mapPopupIcon'), mapPopupCity:$('mapPopupCity'),
  mapPopupTemp:$('mapPopupTemp'), mapPopupDesc:$('mapPopupDesc'),
  mapPopupLoad:$('mapPopupLoad'),
};

// ═══════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════
function init() {
  loadStorage();
  applyTheme();
  renderQuickChips();
  renderLangGrid();
  attachEvents();
  initCanvasAnimation();
  updateDateTime();
  setInterval(updateDateTime, 1000);
}

// ── Storage ───────────────────────────────────────────────────
function loadStorage() {
  try {
    const s = JSON.parse(localStorage.getItem('aether_v2') || '{}');
    if (s.unit)      state.unit      = s.unit;
    if (s.theme)     state.theme     = s.theme;
    if (s.lang)      state.lang      = s.lang;
    if (s.favorites) state.favorites = s.favorites;
    if (s.recent)    state.recent    = s.recent.slice(0, 8);
    el.unitToggle.textContent = state.unit === 'metric' ? '°C' : '°F';
  } catch(_) {}
}
function saveStorage() {
  try {
    localStorage.setItem('aether_v2', JSON.stringify({
      unit:state.unit, theme:state.theme, lang:state.lang,
      favorites:state.favorites, recent:state.recent,
    }));
  } catch(_) {}
}

// ── Theme ──────────────────────────────────────────────────
function applyTheme() { document.documentElement.setAttribute('data-theme', state.theme); }
function toggleTheme() { state.theme = state.theme === 'dark' ? 'light' : 'dark'; applyTheme(); saveStorage(); }

// ── Units ──────────────────────────────────────────────────
function toggleUnit() {
  state.unit = state.unit === 'metric' ? 'imperial' : 'metric';
  el.unitToggle.textContent = state.unit === 'metric' ? '°C' : '°F';
  saveStorage();
  if (state.currentData) renderAll(state.currentData);
}

// ═══════════════════════════════════════════════════════════
// EVENTS
// ═══════════════════════════════════════════════════════════
function attachEvents() {
  el.themeToggle.addEventListener('click', toggleTheme);
  el.unitToggle.addEventListener('click', toggleUnit);
  el.locBtn.addEventListener('click', fetchByLocation);
  el.errorDismiss.addEventListener('click', hideError);
  el.errorRetry.addEventListener('click', () => { hideError(); if (state.lastQuery) doSearch(state.lastQuery); });
  el.favBtn.addEventListener('click', toggleFavorite);
  el.langBtn.addEventListener('click', () => { el.langPicker.hidden = !el.langPicker.hidden; });
  el.langClose.addEventListener('click', () => { el.langPicker.hidden = true; });
  el.langPicker.addEventListener('click', e => { if (e.target === el.langPicker) el.langPicker.hidden = true; });
  el.mapToggleBtn.addEventListener('click', toggleMap);
  el.mapPopupClose.addEventListener('click', () => { el.mapPopup.hidden = true; });
  el.mapPopupLoad.addEventListener('click', () => {
    if (state._mapClickData) {
      const { lat, lon, label } = state._mapClickData;
      el.mapPopup.hidden = true;
      fetchWeather(lat, lon, label);
    }
  });

  el.searchInput.addEventListener('input', debounce(onSearchInput, 320));
  el.searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = el.searchInput.value.trim();
      closeSuggestions();
      if (q) doSearch(q);
    }
  });
  el.clearBtn.addEventListener('click', () => {
    el.searchInput.value = ''; el.clearBtn.hidden = true; closeSuggestions();
  });
  document.addEventListener('click', e => {
    if (!el.suggestions.contains(e.target) && e.target !== el.searchInput) closeSuggestions();
    if (!el.langPicker.contains(e.target) && e.target !== el.langBtn) el.langPicker.hidden = true;
  });

  // Map layer buttons
  document.querySelectorAll('.map-layer-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.map-layer-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      switchMapLayer(btn.dataset.layer);
    });
  });
}

// ═══════════════════════════════════════════════════════════
// GEOCODING — multi-source with fallback
// ═══════════════════════════════════════════════════════════

/**
 * Try Open-Meteo geocoder first (great city coverage),
 * then fall back to Nominatim (OSM) which covers villages,
 * postal codes, landmarks, and local names in all scripts.
 */
async function geocodeQuery(query, count = 6) {
  // ── Source 1: Open-Meteo (fast, worldwide cities) ─────
  try {
    const url = `${GEO_OPEN_METEO}?name=${encodeURIComponent(query)}&count=${count}&language=${state.lang}`;
    const res = await fetchWithTimeout(url, 5000);
    if (res.ok) {
      const data = await res.json();
      if (data.results?.length) {
        return data.results.map(r => ({
          lat: r.latitude, lon: r.longitude,
          name: r.name,
          admin: r.admin1 || '',
          country: r.country || '',
          countryCode: r.country_code || '',
          label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
          source: 'open-meteo',
        }));
      }
    }
  } catch(_) {}

  // ── Source 2: Nominatim / OSM (broader coverage) ─────
  try {
    const url = `${GEO_NOMINATIM}?q=${encodeURIComponent(query)}&format=json&limit=${count}&addressdetails=1&accept-language=${state.lang}`;
    const res = await fetchWithTimeout(url, 6000, { 'User-Agent': 'AetherWeatherApp/2.0' });
    if (res.ok) {
      const data = await res.json();
      if (data.length) {
        return data.map(r => {
          const a    = r.address || {};
          const name = a.city || a.town || a.village || a.hamlet || a.county || r.display_name.split(',')[0];
          const admin = a.state || a.region || '';
          const country = a.country || '';
          return {
            lat: parseFloat(r.lat), lon: parseFloat(r.lon),
            name, admin, country,
            countryCode: (a.country_code || '').toUpperCase(),
            label: [name, admin, country].filter(Boolean).join(', '),
            source: 'nominatim',
          };
        });
      }
    }
  } catch(_) {}

  return []; // both sources failed
}

/** Reverse geocode lat/lon → label string */
async function reverseGeocode(lat, lon) {
  try {
    const url = `${GEO_REVERSE}?lat=${lat}&lon=${lon}&format=json&addressdetails=1&accept-language=${state.lang}`;
    const res = await fetchWithTimeout(url, 5000, { 'User-Agent': 'AetherWeatherApp/2.0' });
    if (res.ok) {
      const d = await res.json();
      const a = d.address || {};
      const name    = a.city || a.town || a.village || a.hamlet || a.county || 'This location';
      const country = a.country || '';
      return [name, country].filter(Boolean).join(', ');
    }
  } catch(_) {}
  return 'This location';
}

// ── Timeout-aware fetch ─────────────────────────────────────
async function fetchWithTimeout(url, ms = 8000, headers = {}) {
  const ctrl = new AbortController();
  const tid  = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    clearTimeout(tid);
    return res;
  } catch(e) {
    clearTimeout(tid);
    throw e;
  }
}

// ═══════════════════════════════════════════════════════════
// SEARCH & SUGGESTIONS
// ═══════════════════════════════════════════════════════════
let suggAbort = null;

async function onSearchInput() {
  const q = el.searchInput.value.trim();
  el.clearBtn.hidden = q.length === 0;
  if (q.length < 2) { closeSuggestions(); return; }
  try {
    if (suggAbort) suggAbort.abort();
    suggAbort = new AbortController();
    const results = await geocodeQuery(q, 6);
    renderSuggestions(results);
  } catch(_) {}
}

function renderSuggestions(list) {
  if (!list.length) { closeSuggestions(); return; }
  // Deduplicate by approximate coordinates
  const seen = new Set();
  const unique = list.filter(r => {
    const key = `${r.lat.toFixed(2)},${r.lon.toFixed(2)}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });

  el.suggestions.innerHTML = unique.map(r => {
    const flag = countryFlag(r.countryCode);
    return `<div class="suggestion-item"
        data-lat="${r.lat}" data-lon="${r.lon}"
        data-name="${escAttr(r.name)}" data-label="${escAttr(r.label)}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
      <div>
        <div>${escHtml(r.name)}${flag ? ' ' + flag : ''}</div>
        <div class="suggestion-meta">${escHtml([r.admin, r.country].filter(Boolean).join(', '))}</div>
      </div>
    </div>`;
  }).join('');
  el.suggestions.hidden = false;
  el.suggestions.querySelectorAll('.suggestion-item').forEach(item => {
    item.addEventListener('click', () => {
      const { lat, lon, name, label } = item.dataset;
      el.searchInput.value = name;
      closeSuggestions();
      fetchWeather(parseFloat(lat), parseFloat(lon), label || name);
    });
  });
}
function closeSuggestions() { el.suggestions.hidden = true; el.suggestions.innerHTML = ''; }

// ── Main search entry point ──────────────────────────────────
async function doSearch(query) {
  if (!query) return;
  state.lastQuery = query;
  showLoader(true, 'Looking up location…');
  hideError();
  try {
    const results = await geocodeQuery(query, 1);
    if (!results.length) {
      throw new GeoError(query);
    }
    const r = results[0];
    el.searchInput.value = r.name;
    await fetchWeather(r.lat, r.lon, r.label);
  } catch(err) {
    showLoader(false);
    if (err instanceof GeoError) {
      showError(
        `"${err.query}" wasn't found. Try adding a country — e.g. "${err.query}, India" — or check the spelling.`,
        true
      );
    } else {
      showError(err.message || 'Something went wrong. Please try again.', true);
    }
  }
}

class GeoError extends Error {
  constructor(query) { super('Not found'); this.query = query; }
}

// ── Geolocation ─────────────────────────────────────────────
function fetchByLocation() {
  if (!navigator.geolocation) { showError('Geolocation is not supported by your browser.'); return; }
  el.locBtn.style.opacity = '0.5';
  showLoader(true, 'Getting your location…');
  navigator.geolocation.getCurrentPosition(
    async pos => {
      el.locBtn.style.opacity = '';
      const { latitude: lat, longitude: lon } = pos.coords;
      const label = await reverseGeocode(lat, lon);
      await fetchWeather(lat, lon, label);
      if (state.map) state.map.setView([lat, lon], 10);
    },
    err => {
      el.locBtn.style.opacity = '';
      showLoader(false);
      const msgs = {
        1: 'Location permission denied. Please allow location access in your browser settings.',
        2: 'Your location is currently unavailable. Try searching manually.',
        3: 'Location request timed out. Please try again.',
      };
      showError(msgs[err.code] || 'Could not get your location.');
    },
    { timeout: 10000 }
  );
}

// ═══════════════════════════════════════════════════════════
// FETCH WEATHER (Open-Meteo — worldwide, no key needed)
// ═══════════════════════════════════════════════════════════
async function fetchWeather(lat, lon, label) {
  showLoader(true, 'Fetching weather data…');
  hideError();
  try {
    const isImp   = state.unit === 'imperial';
    const tUnit   = isImp ? 'fahrenheit' : 'celsius';
    const wUnit   = isImp ? 'mph' : 'ms';

    const current = [
      'temperature_2m','apparent_temperature','relative_humidity_2m',
      'weather_code','wind_speed_10m','wind_direction_10m',
      'surface_pressure','visibility','cloud_cover',
      'precipitation_probability','uv_index','is_day',
    ].join(',');

    const hourly  = ['temperature_2m','weather_code','precipitation_probability','is_day'].join(',');
    const daily   = ['temperature_2m_max','temperature_2m_min','weather_code','sunrise','sunset','precipitation_probability_max'].join(',');

    const wxUrl = `${WEATHER_URL}?latitude=${lat}&longitude=${lon}` +
      `&current=${current}&hourly=${hourly}&daily=${daily}` +
      `&temperature_unit=${tUnit}&wind_speed_unit=${wUnit}` +
      `&forecast_days=7&timezone=auto`;

    const aqiUrl = `${AQI_URL}?latitude=${lat}&longitude=${lon}&current=european_aqi`;

    const [wxRes, aqiRes] = await Promise.all([
      fetchWithTimeout(wxUrl, 10000),
      fetchWithTimeout(aqiUrl, 8000).catch(() => null),
    ]);

    if (!wxRes.ok) {
      const body = await wxRes.text().catch(() => '');
      throw new Error(`Weather service returned error ${wxRes.status}. ${body.slice(0,120)}`);
    }

    const wx  = await wxRes.json();
    const aqi = aqiRes?.ok ? await aqiRes.json().catch(() => null) : null;

    if (!wx.current) throw new Error('No weather data was returned. The coordinates may be over the ocean or an invalid area.');

    state.currentData = { wx, aqi, lat, lon, label };
    state.currentCity = label;
    addToRecent(label);
    renderAll(state.currentData);
    showLoader(false);
    el.weatherContent.hidden = false;

    // Pan map to location if open
    if (state.map) {
      state.map.setView([lat, lon], 8, { animate: true });
      placeMapMarker(lat, lon);
    }
  } catch(err) {
    showLoader(false);
    showError(err.message || 'Failed to load weather. Please try again.');
  }
}

// ═══════════════════════════════════════════════════════════
// RENDER
// ═══════════════════════════════════════════════════════════
function renderAll({ wx, aqi, label }) {
  renderCurrent(wx, label);
  renderDetails(wx, aqi);
  renderHourly(wx);
  renderWeekly(wx);
  renderBackground(wx);
  updateFavBtn();
}

function getWMO(code, isDay) {
  const entry = WMO[code] ?? WMO[3];
  return { desc: entry.desc, icon: isDay ? entry.icon : (entry.night || entry.icon) };
}
function owmIcon(code) { return `https://openweathermap.org/img/wn/${code}@2x.png`; }

function renderCurrent(wx, label) {
  const c = wx.current;
  const d = wx.daily;
  const isDay = c.is_day === 1;
  const { desc, icon } = getWMO(c.weather_code, isDay);
  el.cityName.textContent    = label || 'Unknown location';
  el.weatherIcon.src         = owmIcon(icon);
  el.weatherIcon.alt         = desc;
  el.description.textContent = desc;
  el.temperature.textContent = formatTemp(c.temperature_2m);
  el.feelsLike.textContent   = `Feels like ${formatTemp(c.apparent_temperature)}`;
  if (d?.temperature_2m_max?.length) {
    el.tempRange.textContent = `H: ${formatTemp(d.temperature_2m_max[0])}  /  L: ${formatTemp(d.temperature_2m_min[0])}`;
  }
}

function renderDetails(wx, aqiData) {
  const c = wx.current, d = wx.daily;
  const hum = c.relative_humidity_2m ?? 0;
  el.humidity.textContent    = `${hum}%`;
  el.humidityBar.style.width = `${hum}%`;

  const wUnit = state.unit === 'metric' ? 'm/s' : 'mph';
  el.windSpeed.textContent       = c.wind_speed_10m != null ? `${Math.round(c.wind_speed_10m)} ${wUnit}` : 'N/A';
  el.windArrow.style.transform   = `rotate(${c.wind_direction_10m || 0}deg)`;
  el.pressure.textContent        = c.surface_pressure != null ? `${Math.round(c.surface_pressure)} hPa` : 'N/A';
  el.visibility.textContent      = c.visibility != null ? `${(c.visibility/1000).toFixed(1)} km` : 'N/A';

  if (d?.sunrise?.length) {
    el.sunrise.textContent = fmtISOTime(d.sunrise[0]);
    el.sunset.textContent  = fmtISOTime(d.sunset[0]);
  }
  el.uvIndex.textContent    = c.uv_index != null ? uvLabel(c.uv_index) : 'N/A';
  el.cloudCover.textContent = c.cloud_cover != null ? `${c.cloud_cover}%` : 'N/A';
  el.rainChance.textContent = c.precipitation_probability != null ? `${c.precipitation_probability}%` : 'N/A';

  const moon = getMoonPhase();
  el.moonIcon.textContent  = moon.icon;
  el.moonPhase.textContent = moon.label;

  if (aqiData?.current?.european_aqi != null) {
    const v = aqiData.current.european_aqi;
    let cat, cls;
    if      (v <= 20)  { cat='Good';         cls='aqi-good'; }
    else if (v <= 40)  { cat='Fair';          cls='aqi-moderate'; }
    else if (v <= 60)  { cat='Moderate';      cls='aqi-unhealthy'; }
    else if (v <= 80)  { cat='Poor';          cls='aqi-danger'; }
    else if (v <= 100) { cat='Very Poor';     cls='aqi-hazardous'; }
    else               { cat='Hazardous';     cls='aqi-hazardous'; }
    el.aqiValue.textContent = `${v} — ${cat}`;
    el.aqiBadge.textContent = cat;
    el.aqiBadge.className   = `aqi-badge ${cls}`;
  } else {
    el.aqiValue.textContent = 'N/A';
    el.aqiBadge.textContent = '';
    el.aqiBadge.className   = 'aqi-badge';
  }
}

function renderHourly(wx) {
  const { time, temperature_2m: temps, weather_code: codes, precipitation_probability: pops, is_day: dayArr } = wx.hourly;
  const nowISO  = new Date().toISOString().slice(0, 13);
  let start = time.findIndex(t => t.startsWith(nowISO));
  if (start < 0) start = 0;
  el.hourlyTrack.innerHTML = time.slice(start, start + 12).map((t, i) => {
    const idx = start + i;
    const { icon } = getWMO(codes[idx], dayArr?.[idx] === 1);
    const pop  = pops?.[idx];
    return `<div class="hourly-card ${i===0?'now':''}">
      <div class="hourly-time">${i===0 ? 'Now' : fmtISOTime(t)}</div>
      <img class="hourly-icon" src="${owmIcon(icon)}" alt="" loading="lazy">
      <div class="hourly-temp">${formatTemp(temps[idx])}</div>
      ${pop != null ? `<div class="hourly-rain">💧 ${pop}%</div>` : ''}
    </div>`;
  }).join('');
}

function renderWeekly(wx) {
  const d = wx.daily;
  if (!d?.time?.length) return;
  const highs = d.temperature_2m_max, lows = d.temperature_2m_min;
  const gMax = Math.max(...highs), gMin = Math.min(...lows);
  const range = gMax - gMin || 1;
  const unit  = state.unit === 'metric' ? '°C' : '°F';
  el.weeklyList.innerHTML = d.time.map((t, i) => {
    const label = i === 0 ? 'Today' : new Date(t+'T12:00:00').toLocaleDateString([], { weekday:'long' });
    const { icon, desc } = getWMO(d.weather_code[i], true);
    const high = Math.round(highs[i]), low = Math.round(lows[i]);
    const barW = Math.round(((high - gMin) / range) * 100);
    return `<div class="weekly-row">
      <div class="weekly-day">${label}</div>
      <div class="weekly-desc">
        <img class="weekly-icon" src="${owmIcon(icon)}" alt="${desc}" loading="lazy">
        <span>${desc}</span>
      </div>
      <div class="weekly-bar-wrap"><div class="weekly-bar-fill" style="width:${barW}%"></div></div>
      <div class="weekly-temps">
        <span class="weekly-high">${high}${unit}</span>
        <span class="weekly-low">${low}${unit}</span>
      </div>
    </div>`;
  }).join('');
}

// ── Background / particles ───────────────────────────────────
function renderBackground(wx) {
  const code = wx.current.weather_code, isDay = wx.current.is_day === 1;
  el.bgScene.className = 'bg-scene';
  let cls;
  if      (code === 0 || code === 1)                       cls = isDay ? 'bg-sunny'   : 'bg-night';
  else if (code <= 3)                                       cls = 'bg-cloudy';
  else if (code <= 48)                                      cls = 'bg-mist';
  else if (code <= 67 || (code >= 80 && code <= 82))       cls = 'bg-rainy';
  else if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) cls = 'bg-snowy';
  else if (code >= 95)                                      cls = 'bg-thunder';
  else                                                      cls = isDay ? 'bg-sunny' : 'bg-night';
  el.bgScene.classList.add(cls);
  spawnParticles(cls);
}

function spawnParticles(cls) {
  el.particles.innerHTML = el.weatherAnim.innerHTML = '';
  const n = window.innerWidth < 500 ? 20 : 40;
  if (cls === 'bg-rainy') {
    for (let i=0;i<n;i++) {
      const d=document.createElement('div'); d.className='rain-drop';
      d.style.cssText=`left:${rand(0,100)}vw;height:${rand(12,28)}px;animation-duration:${rand(.6,1.2)}s;animation-delay:${rand(0,2)}s;opacity:${rand(.3,.7)};`;
      el.particles.appendChild(d);
    }
  } else if (cls === 'bg-snowy') {
    for (let i=0;i<n;i++) {
      const d=document.createElement('div'); d.className='snow-flake';
      d.textContent=['❄','❅','❆'][i%3];
      d.style.cssText=`left:${rand(0,100)}vw;font-size:${rand(10,20)}px;animation-duration:${rand(4,10)}s;animation-delay:${rand(0,6)}s;opacity:${rand(.5,1)};`;
      el.particles.appendChild(d);
    }
  } else if (cls === 'bg-sunny') {
    const sun=document.createElement('div');
    sun.style.cssText='position:absolute;top:50px;right:60px;width:80px;height:80px;border-radius:50%;background:radial-gradient(circle,#fde047,#f97316);box-shadow:0 0 40px #fde04766;animation:floatIcon 6s ease-in-out infinite;';
    el.weatherAnim.appendChild(sun);
    for (let i=0;i<8;i++) {
      const r=document.createElement('div'); r.className='sun-ray';
      r.style.cssText=`position:absolute;top:90px;right:100px;transform-origin:0 0;transform:rotate(${i*45}deg) translateY(-70px);animation-delay:${i*.2}s;`;
      el.weatherAnim.appendChild(r);
    }
  } else if (cls === 'bg-cloudy') {
    for (let i=0;i<5;i++) {
      const c=document.createElement('div'); c.className='cloud-puff';
      c.style.cssText=`width:${rand(60,120)}px;height:${rand(25,50)}px;top:${rand(10,60)}%;animation-duration:${rand(20,50)}s;animation-delay:${rand(-20,0)}s;opacity:${rand(.4,.8)};`;
      el.particles.appendChild(c);
    }
  } else if (cls === 'bg-thunder') {
    for (let i=0;i<n/2;i++) {
      const r=document.createElement('div'); r.className='rain-drop';
      r.style.cssText=`left:${rand(0,100)}vw;height:${rand(16,32)}px;animation-duration:${rand(.4,.9)}s;animation-delay:${rand(0,1.5)}s;opacity:.6;`;
      el.particles.appendChild(r);
    }
    for (let i=0;i<4;i++) {
      const l=document.createElement('div'); l.className='lightning';
      l.style.cssText=`width:3px;left:${rand(10,90)}vw;top:${rand(5,30)}%;height:${rand(30,70)}px;animation-delay:${rand(0,6)}s;animation-duration:${rand(3,7)}s;`;
      el.particles.appendChild(l);
    }
  } else if (cls === 'bg-night') {
    for (let i=0;i<60;i++) {
      const s=document.createElement('div'); s.className='star';
      s.style.cssText=`left:${rand(0,100)}vw;top:${rand(0,60)}vh;animation-duration:${rand(2,5)}s;animation-delay:${rand(0,4)}s;opacity:${rand(.2,.9)};width:${rand(1,3)}px;height:${rand(1,3)}px;`;
      el.particles.appendChild(s);
    }
  }
}

// ═══════════════════════════════════════════════════════════
// INTERACTIVE MAP
// ═══════════════════════════════════════════════════════════
function toggleMap() {
  const hidden = el.mapPanel.hidden;
  el.mapPanel.hidden = !hidden;
  el.mapToggleBtn.classList.toggle('map-active', hidden);
  if (hidden) initMap();
}

function initMap() {
  if (state.map) {
    // Already initialised — just invalidate size (panel may have been hidden)
    setTimeout(() => state.map.invalidateSize(), 50);
    return;
  }

  // Center: use current location if known, else world center
  const center = state.currentData
    ? [state.currentData.lat, state.currentData.lon]
    : [20, 0];
  const zoom = state.currentData ? 8 : 3;

  const map = L.map('leafletMap', {
    center, zoom,
    zoomControl: true,
    attributionControl: true,
  });
  state.map = map;

  // Default tile layer
  const tile = L.tileLayer(MAP_TILES[state.mapLayer], {
    attribution: MAP_ATTR[state.mapLayer],
    maxZoom: 18,
  }).addTo(map);
  state.mapTileLayer = tile;

  // If we already have data, drop a marker
  if (state.currentData) placeMapMarker(state.currentData.lat, state.currentData.lon);

  // Click handler — quick weather preview
  map.on('click', async (e) => {
    const { lat, lng: lon } = e.latlng;
    placeMapMarker(lat, lon);
    el.mapPopup.hidden = false;
    el.mapPopupCity.textContent = 'Loading…';
    el.mapPopupTemp.textContent = '';
    el.mapPopupDesc.textContent = '';
    el.mapPopupIcon.src = '';

    try {
      // Fetch quick weather for the clicked point
      const isImp = state.unit === 'imperial';
      const wxUrl = `${WEATHER_URL}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
        `&current=temperature_2m,weather_code,is_day` +
        `&temperature_unit=${isImp ? 'fahrenheit' : 'celsius'}` +
        `&timezone=auto`;

      const [wxRes, label] = await Promise.all([
        fetchWithTimeout(wxUrl, 8000),
        reverseGeocode(lat, lon),
      ]);

      if (!wxRes.ok) throw new Error('Weather fetch failed');
      const wx = await wxRes.json();
      const c  = wx.current;
      const { desc, icon } = getWMO(c.weather_code, c.is_day === 1);

      state._mapClickData = { lat, lon, label };
      el.mapPopupCity.textContent = label;
      el.mapPopupTemp.textContent = formatTemp(c.temperature_2m);
      el.mapPopupDesc.textContent = desc;
      el.mapPopupIcon.src = owmIcon(icon);
    } catch(_) {
      el.mapPopupCity.textContent = 'Could not fetch weather here.';
    }
  });

  setTimeout(() => map.invalidateSize(), 100);
}

function switchMapLayer(name) {
  state.mapLayer = name;
  if (!state.map) return;
  if (state.mapTileLayer) state.mapTileLayer.remove();
  state.mapTileLayer = L.tileLayer(MAP_TILES[name], {
    attribution: MAP_ATTR[name], maxZoom: 18,
  }).addTo(state.map);
}

function placeMapMarker(lat, lon) {
  if (!state.map) return;
  if (state.mapMarker) state.mapMarker.remove();
  const icon = L.divIcon({ className: '', html: '<div class="map-ping"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
  state.mapMarker = L.marker([lat, lon], { icon }).addTo(state.map);
}

// ═══════════════════════════════════════════════════════════
// CANVAS AMBIENT
// ═══════════════════════════════════════════════════════════
function initCanvasAnimation() {
  const canvas = el.bgCanvas, ctx = canvas.getContext('2d');
  function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }
  resize(); window.addEventListener('resize', resize);
  const orbs = Array.from({length:4},()=>({
    x:rand(0,innerWidth), y:rand(0,innerHeight),
    vx:rand(-.15,.15), vy:rand(-.15,.15),
    r:rand(120,260), hue:rand(200,280), alpha:rand(.04,.1),
  }));
  (function frame(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    orbs.forEach(o=>{
      o.x+=o.vx; o.y+=o.vy;
      if(o.x<-o.r) o.x=canvas.width+o.r;
      if(o.x>canvas.width+o.r) o.x=-o.r;
      if(o.y<-o.r) o.y=canvas.height+o.r;
      if(o.y>canvas.height+o.r) o.y=-o.r;
      const g=ctx.createRadialGradient(o.x,o.y,0,o.x,o.y,o.r);
      g.addColorStop(0,`hsla(${o.hue},80%,60%,${o.alpha})`);
      g.addColorStop(1,'transparent');
      ctx.fillStyle=g;
      ctx.fillRect(0,0,canvas.width,canvas.height);
    });
    requestAnimationFrame(frame);
  })();
}

// ═══════════════════════════════════════════════════════════
// FAVORITES / RECENT / CHIPS
// ═══════════════════════════════════════════════════════════
function toggleFavorite() {
  if (!state.currentCity) return;
  const idx = state.favorites.indexOf(state.currentCity);
  if (idx > -1) state.favorites.splice(idx, 1);
  else state.favorites.unshift(state.currentCity);
  saveStorage(); updateFavBtn(); renderQuickChips();
}
function updateFavBtn() {
  const on = state.favorites.includes(state.currentCity);
  el.favBtn.classList.toggle('active', on);
  el.favBtn.title = on ? 'Remove from favorites' : 'Save to favorites';
}
function addToRecent(city) {
  state.recent = [city, ...state.recent.filter(c=>c!==city)].slice(0,8);
  saveStorage(); renderQuickChips();
}
function renderQuickChips() {
  const faves = state.favorites.map(c=>({label:`⭐ ${c}`,city:c,type:'fav'}));
  const recs  = state.recent.filter(c=>!state.favorites.includes(c)).map(c=>({label:c,city:c,type:'recent'}));
  const all   = [...faves,...recs].slice(0,10);
  el.quickChips.innerHTML = all.map(({label,city,type})=>
    `<div class="chip ${type==='fav'?'chip-fav':''}" data-city="${escAttr(city)}">
      ${escHtml(label)}
      <button class="chip-remove" data-city="${escAttr(city)}" data-type="${type}" title="Remove">×</button>
    </div>`).join('');
  el.quickChips.querySelectorAll('.chip').forEach(chip=>{
    chip.addEventListener('click',e=>{
      if(e.target.classList.contains('chip-remove'))return;
      doSearch(chip.dataset.city);
    });
  });
  el.quickChips.querySelectorAll('.chip-remove').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const{city,type}=btn.dataset;
      if(type==='fav') state.favorites=state.favorites.filter(c=>c!==city);
      else             state.recent=state.recent.filter(c=>c!==city);
      saveStorage(); renderQuickChips();
    });
  });
}

// ═══════════════════════════════════════════════════════════
// LANGUAGE PICKER
// ═══════════════════════════════════════════════════════════
function renderLangGrid() {
  el.langGrid.innerHTML = LANGS.map(l=>
    `<div class="lang-item ${l.code===state.lang?'active':''}" data-code="${l.code}">
      ${l.flag} ${l.label}
    </div>`).join('');
  el.langGrid.querySelectorAll('.lang-item').forEach(item=>{
    item.addEventListener('click',()=>{
      state.lang=item.dataset.code; saveStorage(); renderLangGrid();
      el.langPicker.hidden=true;
      if(state.currentData) fetchWeather(state.currentData.lat,state.currentData.lon,state.currentData.label);
    });
  });
}

// ═══════════════════════════════════════════════════════════
// UI HELPERS
// ═══════════════════════════════════════════════════════════
function showLoader(on, msg='Fetching weather…') {
  el.loaderWrap.hidden = !on;
  if (el.loaderMsg) el.loaderMsg.textContent = msg;
  if (on) el.weatherContent.hidden = true;
}
function showError(msg, showRetry=false) {
  el.errorMsg.textContent  = msg;
  el.errorCard.hidden      = false;
  el.errorRetry.hidden     = !showRetry;
  el.errorCard.scrollIntoView({ behavior:'smooth', block:'nearest' });
}
function hideError() { el.errorCard.hidden = true; }
function updateDateTime() {
  el.dateTime.textContent = new Date().toLocaleString([],{
    weekday:'long', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit',
  });
}

// ═══════════════════════════════════════════════════════════
// FORMATTERS / UTILS
// ═══════════════════════════════════════════════════════════
function formatTemp(t) {
  if (t==null) return '—';
  return `${Math.round(t)}${state.unit==='metric'?'°C':'°F'}`;
}
function fmtISOTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:true});
}
function uvLabel(v) {
  if (v<=2)  return `${Math.round(v)} Low`;
  if (v<=5)  return `${Math.round(v)} Moderate`;
  if (v<=7)  return `${Math.round(v)} High`;
  if (v<=10) return `${Math.round(v)} Very High`;
  return `${Math.round(v)} Extreme`;
}
function getMoonPhase() {
  const cycle=29.53059, known=new Date('2000-01-06');
  const phase=((((Date.now()-known)/86400000)%cycle)+cycle)%cycle;
  return [
    {max:1.85, icon:'🌑',label:'New Moon'},
    {max:7.38, icon:'🌒',label:'Waxing Crescent'},
    {max:9.22, icon:'🌓',label:'First Quarter'},
    {max:14.77,icon:'🌔',label:'Waxing Gibbous'},
    {max:16.61,icon:'🌕',label:'Full Moon'},
    {max:22.15,icon:'🌖',label:'Waning Gibbous'},
    {max:23.99,icon:'🌗',label:'Last Quarter'},
    {max:29.53,icon:'🌘',label:'Waning Crescent'},
  ].find(p=>phase<=p.max) || {icon:'🌑',label:'New Moon'};
}
function countryFlag(code) {
  if (!code || code.length !== 2) return '';
  return Array.from(code.toUpperCase()).map(c=>String.fromCodePoint(0x1F1E6-65+c.charCodeAt(0))).join('');
}
function rand(a,b) { return Math.random()*(b-a)+a; }
function debounce(fn,ms) { let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escAttr(s) { return String(s).replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

// ═══════════════════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════════════════
init();

const last = state.recent[0];
if (last) doSearch(last);
else if (navigator.geolocation) fetchByLocation();
