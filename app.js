/**
 * Diet Skill V1.0 — Main Application Controller
 *
 * Pure Vanilla ES Module JavaScript. No backend, no build step, no external APIs.
 */

import { FOODS, FOODS_BY_ID, FOOD_CATEGORIES } from './data/foods.js';
import { DEFAULT_SETTINGS, DEFAULT_RECIPES } from './data/presets.js';
import {
  calculateFoodNutrition,
  calculateDailySummary,
  calculateRecipeNutrition,
  calculatePeriodAverages,
  getEffectivePresetQty,
  getLocalDateKey,
  hasVegetableInDish,
  round0,
  round1
} from './data/nutrition.js';
import {
  loadSettings,
  saveSettings,
  loadPresets,
  savePreset,
  deletePreset,
  clearAllPresets,
  loadDayLog,
  saveDayLog,
  loadAllDayLogs,
  clearAllHistory,
  loadCustomRecipes,
  saveCustomRecipe,
  deleteCustomRecipe,
  exportAllDataJSON,
  importAllDataJSON,
  generateHistoryCSV,
  loadGithubSyncConfig,
  saveGithubSyncConfig,
  clearGithubSyncConfig,
  syncWithGithubGist
} from './db.js';

// ================= APPLICATION STATE =================

const state = {
  todayKey: getLocalDateKey(),
  activeDateKey: getLocalDateKey(),
  activeView: 'today',
  activeCategory: 'all',
  targetDishMode: 'auto', // 'auto' | 'dish1' | 'dish2'
  searchQuery: '',
  settings: structuredClone(DEFAULT_SETTINGS),
  presets: {},
  dayLog: { date: getLocalDateKey(), entries: [] },
  allLogs: [],
  customRecipes: [],
  undoSnapshot: null, // Previous entries array for one-tap Undo
  editingEntryId: null,
  draftRecipeItems: [],
  isOfflineReady: false,
  waitingWorker: null
};

let toastTimer = null;
let autoSyncTimer = null;

// ================= INITIALIZATION =================

async function init() {
  try {
    state.settings = await loadSettings();
    state.presets = await loadPresets();
    state.customRecipes = await loadCustomRecipes();
    state.dayLog = await loadDayLog(state.activeDateKey);
    state.allLogs = await loadAllDayLogs();
  } catch (err) {
    console.error('Storage initialization error:', err);
    showToast('Local storage unavailable. Check private browsing settings.');
  }

  applyTheme(state.settings.theme);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme('system');
    });
  }
  bindEvents();
  renderAll();
  setupStickyCalorieObserver();
  registerServiceWorker();
  setupNetworkAndDateWatchers();
  setupIOSInstallHint();
  runStartupGithubSync();
}

// ================= SERVICE WORKER & OFFLINE STATUS =================


function setupIOSInstallHint() {
  const banner = document.getElementById('ios-install-banner');
  const dismissBtn = document.getElementById('btn-dismiss-ios-install');
  if (!banner || !dismissBtn) return;

  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem('dietSkillIosBannerDismissed') === '1'; } catch (_) {}

  if (isIOS && !isStandalone && !dismissed) {
    banner.classList.remove('hidden');
  }

  dismissBtn.addEventListener('click', () => {
    banner.classList.add('hidden');
    try { localStorage.setItem('dietSkillIosBannerDismissed', '1'); } catch (_) {}
  });
}


function applyTheme(themePref) {
  const pref = themePref || state.settings.theme || 'system';
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = pref === 'dark' || (pref === 'system' && prefersDark) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0D100F' : '#F7F6F2');
  }
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    btn.textContent = resolved === 'dark' ? '☀' : '☾';
    btn.setAttribute('aria-label', resolved === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
  }
}

function setupStickyCalorieObserver() {
  const card = document.querySelector('.progress-card');
  const strip = document.getElementById('sticky-kcal-strip');
  if (!card || !strip || typeof IntersectionObserver === 'undefined') return;
  const obs = new IntersectionObserver(
    (entries) => {
      const visible = entries[0].isIntersecting;
      const shouldShow = !visible && state.activeView === 'today';
      strip.classList.toggle('hidden', !shouldShow);
    },
    { threshold: 0.05 }
  );
  obs.observe(card);
}

async function runStartupGithubSync() {
  const cfg = loadGithubSyncConfig();
  if (!cfg.token || !cfg.gistId || !cfg.autoSync || !navigator.onLine) return;
  try {
    await syncWithGithubGist(cfg);
    state.settings = await loadSettings();
    state.presets = await loadPresets();
    state.customRecipes = await loadCustomRecipes();
    state.dayLog = await loadDayLog(state.activeDateKey);
    state.allLogs = await loadAllDayLogs();
    applyTheme(state.settings.theme);
    renderAll();
  } catch (err) {
    console.warn('Startup GitHub sync skipped:', err.message);
  }
}

function scheduleAutoSync() {
  const cfg = loadGithubSyncConfig();
  if (!cfg.token || !cfg.gistId || !cfg.autoSync || !navigator.onLine) return;
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(async () => {
    try {
      await syncWithGithubGist(cfg);
      renderGithubSyncUI();
    } catch (err) {
      console.warn('Background GitHub sync failed:', err.message);
    }
  }, 1500);
}

function renderGithubSyncUI() {
  const cfg = loadGithubSyncConfig();
  const tokEl = document.getElementById('gh-token-input');
  const idEl = document.getElementById('gh-gist-id-input');
  const autoEl = document.getElementById('gh-autosync-toggle');
  const badgeEl = document.getElementById('gh-sync-badge');
  const statusEl = document.getElementById('gh-sync-status');
  if (!tokEl || !idEl || !badgeEl || !statusEl) return;

  if (document.activeElement !== tokEl) tokEl.value = cfg.token;
  if (document.activeElement !== idEl) idEl.value = cfg.gistId;
  if (autoEl) autoEl.checked = cfg.autoSync !== false;

  if (cfg.token && cfg.gistId) {
    badgeEl.textContent = 'Connected';
    badgeEl.classList.add('ready');
    statusEl.textContent = cfg.lastSyncedAt
      ? `Synced to Private Gist · Last synced: ${new Date(cfg.lastSyncedAt).toLocaleString()}`
      : 'Connected to Private Gist.';
  } else {
    badgeEl.textContent = 'Off';
    badgeEl.classList.remove('ready');
    statusEl.textContent = 'Not connected.';
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    updateStatusBadge();
    return;
  }

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CACHE_READY') {
      state.isOfflineReady = true;
      updateStatusBadge();
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./service-worker.js');

      if (reg.waiting) {
        state.waitingWorker = reg.waiting;
        showUpdateBanner();
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            state.waitingWorker = newWorker;
            showUpdateBanner();
          }
        });
      });

      if (reg.active) {
        reg.active.postMessage({ type: 'CHECK_CACHE_READY' });
      }
    } catch (err) {
      console.warn('Service worker registration failed:', err);
      updateStatusBadge();
    }
  });
}

function showUpdateBanner() {
  document.getElementById('update-banner').classList.remove('hidden');
}

function updateStatusBadge() {
  const badge = document.getElementById('status-badge');
  if (!badge) return;
  badge.classList.remove('ready', 'offline');
  if (!navigator.onLine) {
    badge.textContent = 'Offline';
    badge.classList.add('offline');
  } else if (state.isOfflineReady) {
    badge.textContent = 'Offline Ready';
    badge.classList.add('ready');
  } else {
    badge.textContent = 'Online';
  }
}

function setupNetworkAndDateWatchers() {
  window.addEventListener('online', updateStatusBadge);
  window.addEventListener('offline', updateStatusBadge);
  updateStatusBadge();

  const checkDateRollover = async () => {
    const nowKey = getLocalDateKey();
    if (nowKey !== state.todayKey) {
      const wasViewingToday = state.activeDateKey === state.todayKey;
      state.todayKey = nowKey;
      if (wasViewingToday) {
        state.activeDateKey = nowKey;
        state.dayLog = await loadDayLog(nowKey);
        state.allLogs = await loadAllDayLogs();
        renderAll();
        showToast('New day started. Previous day saved in History.');
      } else {
        renderHeaderDate();
      }
    }
  };

  setInterval(checkDateRollover, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDateRollover();
  });
}

// ================= CORE FOOD ACTIONS =================

function resolveDishForFood(food) {
  if (food.requiresVegetables) return 'dish2';
  if (state.targetDishMode === 'dish1') return 'dish1';
  if (state.targetDishMode === 'dish2') return 'dish2';
  return food.defaultDish || 'dish2';
}

function createEntryId() {
  return `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function addFoodByTap(foodId) {
  const food = FOODS_BY_ID[foodId];
  if (!food) return;

  // Save snapshot for Undo
  state.undoSnapshot = structuredClone(state.dayLog.entries);

  const dish = resolveDishForFood(food);
  const presetQty = getEffectivePresetQty(foodId, state.presets);
  const entries = [...state.dayLog.entries];

  const addOrIncrement = (targetFoodId, qtyToAdd, targetDish) => {
    const existing = entries.find((e) => e.foodId === targetFoodId && e.dish === targetDish);
    if (existing) {
      existing.qty = round1(existing.qty + qtyToAdd);
      existing.updatedAt = new Date().toISOString();
      return { incremented: true, totalQty: existing.qty };
    }
    entries.push({
      id: createEntryId(),
      foodId: targetFoodId,
      qty: qtyToAdd,
      dish: targetDish,
      addedAt: new Date().toISOString()
    });
    return { incremented: false, totalQty: qtyToAdd };
  };

  let toastMsg = '';

  // Enforce Basmati Rice + Vegetable rule
  if (food.requiresVegetables) {
    const riceRes = addOrIncrement(food.id, presetQty, 'dish2');
    const alreadyHasVeg = hasVegetableInDish(entries, 'dish2');
    if (!alreadyHasVeg) {
      const vegId = state.settings.riceDefaultVegId || food.pairedVegId || 'green-beans';
      const vegFood = FOODS_BY_ID[vegId] || FOODS_BY_ID['green-beans'];
      const vegQty = getEffectivePresetQty(vegFood.id, state.presets);
      addOrIncrement(vegFood.id, vegQty, 'dish2');
      toastMsg = `Added ${food.shortName} (${presetQty} ${food.unit}) + ${vegFood.shortName} (${vegQty} ${vegFood.unit}) to Dish 2`;
    } else {
      toastMsg = riceRes.incremented
        ? `Added +${presetQty} ${food.unit} Basmati Rice (now ${riceRes.totalQty} ${food.unit})`
        : `Added Basmati Rice (${presetQty} ${food.unit}) to Dish 2`;
    }
  } else {
    const res = addOrIncrement(food.id, presetQty, dish);
    const dishLabel = dish === 'dish1' ? 'Dish 1' : 'Dish 2';
    toastMsg = res.incremented
      ? `Added +${presetQty} ${food.unit} ${food.shortName} (now ${res.totalQty} ${food.unit})`
      : `Added ${food.shortName} (${presetQty} ${food.unit}) to ${dishLabel}`;
  }

  await persistCurrentDay(entries);
  showToast(toastMsg, true);
}

async function addRecipeToToday(recipe) {
  if (!recipe || !Array.isArray(recipe.items) || !recipe.items.length) return;
  state.undoSnapshot = structuredClone(state.dayLog.entries);

  const entries = [...state.dayLog.entries];
  const dish = recipe.dish || 'dish1';

  for (const item of recipe.items) {
    const food = FOODS_BY_ID[item.foodId];
    if (!food) continue;
    const qty = Number(item.qty) || getEffectivePresetQty(food.id, state.presets);
    const existing = entries.find((e) => e.foodId === food.id && e.dish === dish);
    if (existing) {
      existing.qty = round1(existing.qty + qty);
      existing.updatedAt = new Date().toISOString();
    } else {
      entries.push({
        id: createEntryId(),
        foodId: food.id,
        qty,
        dish,
        addedAt: new Date().toISOString()
      });
    }
  }

  await persistCurrentDay(entries);
  switchView('today');
  showToast(`Added recipe "${recipe.name}"`, true);
}

async function removeEntry(entryId) {
  const entry = state.dayLog.entries.find((e) => e.id === entryId);
  if (!entry) return;
  const food = FOODS_BY_ID[entry.foodId];
  state.undoSnapshot = structuredClone(state.dayLog.entries);
  const next = state.dayLog.entries.filter((e) => e.id !== entryId);
  await persistCurrentDay(next);
  showToast(`Removed ${food ? food.shortName : 'item'}`, true);
}

async function undoLastAction() {
  if (!state.undoSnapshot) return;
  const restored = state.undoSnapshot;
  state.undoSnapshot = null;
  await persistCurrentDay(restored);
  hideToast();
  showToast('Last action undone.');
}

async function clearDish(dish) {
  const label = dish === 'dish1' ? 'Dish 1' : dish === 'dish2' ? 'Dish 2' : 'all meals for this day';
  const count = dish
    ? state.dayLog.entries.filter((e) => e.dish === dish).length
    : state.dayLog.entries.length;
  if (!count) {
    showToast(`No items in ${label}.`);
    return;
  }
  if (!window.confirm(`Clear ${count} item(s) from ${label}?`)) return;

  state.undoSnapshot = structuredClone(state.dayLog.entries);
  const next = dish ? state.dayLog.entries.filter((e) => e.dish !== dish) : [];
  await persistCurrentDay(next);
  showToast(`Cleared ${label}`, true);
}


async function adjustWaterMl(delta) {
  const current = Math.max(0, Number(state.dayLog.waterMl) || 0);
  const next = Math.max(0, current + delta);
  if (next === current && delta < 0) return;
  state.dayLog = {
    ...state.dayLog,
    date: state.activeDateKey,
    waterMl: next
  };
  await saveDayLog(state.dayLog);
  state.allLogs = await loadAllDayLogs();
  renderAll();
  scheduleAutoSync();
  showToast(`Water: ${next} ml (${round1(next / 250)} glasses)`);
}

function getPreviousDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

async function repeatYesterdayMeals() {
  const prevKey = getPreviousDateKey(state.activeDateKey);
  const prevLog = await loadDayLog(prevKey);
  if (!prevLog.entries || !prevLog.entries.length) {
    showToast('No logged meals found for yesterday.');
    return;
  }
  state.undoSnapshot = structuredClone(state.dayLog.entries);
  const copied = prevLog.entries.map((e) => ({
    ...e,
    id: createEntryId(),
    addedAt: new Date().toISOString()
  }));
  await persistCurrentDay(copied);
  showToast(`Copied ${copied.length} food(s) from ${prevKey}`, true);
}

async function adjustOilTbsp(delta) {
  const summary = calculateDailySummary(state.dayLog, state.settings);
  const current = summary.fixedBase.enabled ? (summary.fixedBase.oilTbsp ?? 0) : 0;
  const next = Math.max(0, current + delta);
  if (next === current && delta < 0) return;

  if (state.settings.fixedBase.enabled === false && delta > 0) {
    state.settings = await saveSettings({
      ...state.settings,
      fixedBase: { ...state.settings.fixedBase, enabled: true }
    });
  }

  const nextOverrides = { ...(state.dayLog.fixedBaseOverrides || {}), sunflowerOilMl: round1(next * 15) };
  state.dayLog = {
    ...state.dayLog,
    date: state.activeDateKey,
    oilTbsp: next,
    fixedBaseOverrides: nextOverrides
  };
  await saveDayLog(state.dayLog);
  state.allLogs = await loadAllDayLogs();
  renderAll();
  scheduleAutoSync();
  showToast(`Oil: ${next} tbsp (${next * 15} ml · ${next * 120} kcal)`);
}

async function persistCurrentDay(entries) {
  state.dayLog = {
    ...state.dayLog,
    date: state.activeDateKey,
    entries
  };
  await saveDayLog(state.dayLog);
  state.allLogs = await loadAllDayLogs();
  renderAll();
  scheduleAutoSync();
}

async function switchDate(offsetDays) {
  const [y, m, d] = state.activeDateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  const nextKey = getLocalDateKey(dt);
  await loadDateIntoView(nextKey);
}

async function loadDateIntoView(dateKey) {
  state.activeDateKey = dateKey;
  state.undoSnapshot = null;
  state.dayLog = await loadDayLog(dateKey);
  renderAll();
}

// ================= RENDERING =================

function renderAll() {
  renderHeaderDate();
  renderDashboard();
  renderCategoryTabs();
  renderFoodGrid();
  renderMealsAndLog();
  renderRecipes();
  renderHistory();
  renderSettings();
}


// ================= UNIT CONVERSION HELPERS (g, kg, ml, L, tbsp, eggs, kcal) =================

const UNIT_OPTIONS_BY_BASE = {
  g: [
    { unit: 'g', label: 'g', toBase: 1, step: 10 },
    { unit: 'kg', label: 'kg', toBase: 1000, step: 0.05 }
  ],
  ml: [
    { unit: 'tbsp', label: 'tbsp', toBase: 15, step: 1 },
    { unit: 'ml', label: 'ml', toBase: 1, step: 5 },
    { unit: 'L', label: 'L', toBase: 1000, step: 0.01 }
  ],
  eggs: [
    { unit: 'eggs', label: 'eggs', toBase: 1, step: 1 },
    { unit: 'g', label: 'g', toBase: 1 / 50, step: 25 }
  ],
  kcal: [
    { unit: 'kcal', label: 'kcal', toBase: 1, step: 10 }
  ]
};

function getUnitOptions(baseUnit) {
  return UNIT_OPTIONS_BY_BASE[baseUnit] || [{ unit: baseUnit, label: baseUnit, toBase: 1, step: 1 }];
}

function fromBaseUnit(baseVal, baseUnit, displayUnit) {
  const opts = getUnitOptions(baseUnit);
  const meta = opts.find((o) => o.unit === displayUnit) || opts[0];
  const raw = (Number(baseVal) || 0) / meta.toBase;
  return meta.toBase >= 1000 ? Math.round(raw * 1000) / 1000 : Math.round(raw * 100) / 100;
}

function toBaseUnit(displayVal, baseUnit, displayUnit) {
  const opts = getUnitOptions(baseUnit);
  const meta = opts.find((o) => o.unit === displayUnit) || opts[0];
  return Math.max(0, round1((Number(displayVal) || 0) * meta.toBase));
}

const FIXED_BASE_KEY_MAP = {
  'fixed-sunflower-oil': { field: 'sunflowerOilMl', baseUnit: 'ml', defaultDisplayUnit: 'tbsp' },
  'fixed-curd': { field: 'curdGrams', baseUnit: 'g', defaultDisplayUnit: 'g' },
  'fixed-masala': { field: 'masalaKcal', baseUnit: 'kcal', defaultDisplayUnit: 'kcal' },
  'fixed-chutney': { field: 'chutneyGrams', baseUnit: 'g', defaultDisplayUnit: 'g' }
};

function formatReadableDate(dateKey) {
  if (dateKey === state.todayKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `Today, ${dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function renderHeaderDate() {
  const el = document.getElementById('btn-today-label');
  if (el) el.textContent = formatReadableDate(state.activeDateKey);
}

function renderDashboard() {
  const summary = calculateDailySummary(state.dayLog, state.settings);

  document.getElementById('cal-consumed').textContent = round0(summary.totals.calories).toLocaleString();
  document.getElementById('cal-target').textContent = round0(summary.target).toLocaleString();

  const remValEl = document.getElementById('cal-remaining-val');
  const remLabEl = document.getElementById('cal-remaining-label');
  if (summary.isOverTarget) {
    remValEl.textContent = `+${round0(Math.abs(summary.remaining)).toLocaleString()}`;
    remValEl.classList.add('over');
    remLabEl.textContent = 'kcal over target';
  } else {
    remValEl.textContent = round0(summary.remaining).toLocaleString();
    remValEl.classList.remove('over');
    remLabEl.textContent = 'kcal remaining';
  }

  const fill = document.getElementById('cal-progress-fill');
  const bar = document.getElementById('cal-progress-bar');
  fill.style.width = `${summary.progressPct}%`;
  fill.classList.toggle('over', summary.isOverTarget);
  bar.setAttribute('aria-valuenow', String(round0(summary.progressPct)));

  document.getElementById('macro-protein').textContent = `${round1(summary.totals.protein)} g`;
  document.getElementById('macro-carbs').textContent = `${round1(summary.totals.carbs)} g`;
  document.getElementById('macro-fat').textContent = `${round1(summary.totals.fat)} g`;
  document.getElementById('macro-fibre').textContent = `${round1(summary.totals.fibre)} g`;

  const pGoal = document.getElementById('macro-protein-goal');
  const pFill = document.getElementById('macro-protein-fill');
  const fGoal = document.getElementById('macro-fibre-goal');
  const fFill = document.getElementById('macro-fibre-fill');
  if (pGoal && pFill) {
    pGoal.textContent = `/ ${round0(summary.proteinTarget)}g`;
    pFill.style.width = `${summary.proteinPct}%`;
  }
  if (fGoal && fFill) {
    fGoal.textContent = `/ ${round0(summary.fibreTarget)}g`;
    fFill.style.width = `${summary.fibrePct}%`;
  }

  // Update Sticky Mini Calorie Strip
  const stMain = document.getElementById('sticky-kcal-main');
  const stRem = document.getElementById('sticky-kcal-rem');
  const stFill = document.getElementById('sticky-bar-fill');
  if (stMain && stRem && stFill) {
    stMain.textContent = `${round0(summary.totals.calories).toLocaleString()} / ${round0(summary.target).toLocaleString()} kcal`;
    stRem.textContent = summary.isOverTarget
      ? `+${round0(Math.abs(summary.remaining))} over`
      : `${round0(summary.remaining)} left`;
    stRem.classList.toggle('over', summary.isOverTarget);
    stFill.style.width = `${summary.progressPct}%`;
    stFill.classList.toggle('over', summary.isOverTarget);
  }

  // Update Water KPI
  const waterMl = Math.max(0, Number(state.dayLog.waterMl) || 0);
  const wCount = document.getElementById('water-kpi-count');
  const wSub = document.getElementById('water-kpi-sub');
  if (wCount && wSub) {
    wCount.textContent = waterMl >= 1000 ? `${round1(waterMl / 1000)} L` : `${waterMl} ml`;
    const glasses = round1(waterMl / 250);
    wSub.textContent = `${glasses} ${glasses === 1 ? 'glass' : 'glasses'} (${waterMl} ml)`;
  }

  // Show "Repeat Yesterday" button when active day has 0 entries and yesterday has entries
  const repBtn = document.getElementById('btn-repeat-yesterday');
  if (repBtn) {
    const prevKey = getPreviousDateKey(state.activeDateKey);
    const prevHasEntries = state.allLogs.some((l) => l.date === prevKey && Array.isArray(l.entries) && l.entries.length > 0);
    repBtn.classList.toggle('hidden', state.dayLog.entries.length > 0 || !prevHasEntries);
  }

  const oilTbsp = summary.fixedBase.enabled ? (summary.fixedBase.oilTbsp ?? 0) : 0;
  const oilMl = oilTbsp * 15;
  const oilKcal = oilTbsp * 120;
  const oilCountEl = document.getElementById('oil-kpi-count');
  const oilSubEl = document.getElementById('oil-kpi-sub');
  if (oilCountEl && oilSubEl) {
    oilCountEl.textContent = `${oilTbsp} tbsp`;
    oilSubEl.textContent = `${oilMl} ml · ${oilKcal} kcal (1 tbsp = 120 kcal)`;
  }
}

function renderCategoryTabs() {
  const container = document.getElementById('category-tabs');
  const loggedUnique = new Set(state.dayLog.entries.map((e) => e.foodId)).size;
  const tabs = [
    { id: 'all', label: `All (${FOODS.length})` },
    { id: 'logged', label: `Logged Today (${loggedUnique})` },
    ...FOOD_CATEGORIES
  ];
  container.innerHTML = tabs
    .map(
      (cat) =>
        `<button class="cat-tab ${state.activeCategory === cat.id ? 'active' : ''}" role="tab" aria-selected="${state.activeCategory === cat.id}" data-cat="${cat.id}" type="button">${cat.label}</button>`
    )
    .join('');
}

function renderFoodGrid() {
  const grid = document.getElementById('food-grid');
  const q = state.searchQuery.trim().toLowerCase();

  const loggedSet = new Set(state.dayLog.entries.map((e) => e.foodId));
  const filtered = FOODS.filter((f) => {
    const matchCat =
      state.activeCategory === 'all' ||
      (state.activeCategory === 'logged' ? loggedSet.has(f.id) : f.category === state.activeCategory);
    const matchQuery =
      !q ||
      f.name.toLowerCase().includes(q) ||
      f.shortName.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No foods matched "${escapeHtml(state.searchQuery)}". Try another keyword or switch category.</div>`;
    return;
  }

  // Track quantities currently logged today per foodId
  const loggedQtyMap = {};
  for (const e of state.dayLog.entries) {
    loggedQtyMap[e.foodId] = round1((loggedQtyMap[e.foodId] || 0) + e.qty);
  }

  grid.innerHTML = filtered
    .map((food) => {
      const presetQty = getEffectivePresetQty(food.id, state.presets);
      const calc = calculateFoodNutrition(food, presetQty, state.settings);
      const loggedQty = loggedQtyMap[food.id] || 0;
      const isSelected = loggedQty > 0;
      const ruleTag = food.requiresVegetables
        ? `<span class="food-rule-tag">+ Auto Veg</span>`
        : food.isBoneInChicken
          ? `<span class="food-rule-tag">${Math.round(state.settings.chickenEdibleYield * 100)}% meat yield</span>`
          : '';

      return `
        <button class="food-card ${isSelected ? 'selected-today' : ''}" data-food-id="${food.id}" type="button" aria-label="Add ${escapeHtml(food.name)}, ${presetQty} ${food.unit}, ${round0(calc.calories)} calories">
          <div class="food-img-wrap">
            <img src="${food.image}" alt="${escapeHtml(food.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/images/fallback.svg';" />
            ${isSelected ? `<span class="food-count-badge">${loggedQty} ${food.unit}</span>` : ''}
            <span class="food-add-chip" aria-hidden="true">+</span>
          </div>
          <div class="food-card-body">
            <span class="food-name">${escapeHtml(food.shortName)}</span>
            <span class="food-meta">${presetQty} ${food.unit}${food.isBoneInChicken ? ` (${round0(calc.edibleQty)}g meat)` : ''}</span>
            <span class="food-kcal">${round0(calc.calories)} kcal · ${round1(calc.protein)}g P</span>
            ${ruleTag}
          </div>
        </button>
      `;
    })
    .join('');
}

function renderMealsAndLog() {
  const summary = calculateDailySummary(state.dayLog, state.settings);

  // Fixed Daily Base
  const fbKcalEl = document.getElementById('fixed-base-kcal');
  const fbListEl = document.getElementById('fixed-base-list');
  if (!summary.fixedBase.enabled) {
    fbKcalEl.textContent = '0 kcal (Off)';
    fbListEl.innerHTML = `<div class="empty-state">Fixed Daily Base is disabled in Settings.</div>`;
  } else {
    fbKcalEl.textContent = `${round0(summary.fixedBase.totals.calories)} kcal`;
    fbListEl.innerHTML = summary.fixedBase.items
      .map(
        (item) => `
        <div class="meal-row">
          <div class="meal-row-left">
            <img src="${item.image}" alt="" class="meal-thumb" loading="lazy" onerror="this.onerror=null;this.src='assets/images/fallback.svg';" />
            <div>
              <div class="meal-item-name">${escapeHtml(item.name)}</div>
              <div class="meal-item-sub">${escapeHtml(item.displayQty)} · P ${item.macros.protein}g · F ${item.macros.fat}g</div>
            </div>
          </div>
          <div class="meal-row-right">
            <span class="row-kcal">${round0(item.macros.calories)} kcal</span>
          </div>
        </div>
      `
      )
      .join('');
  }

  // Dish 1 & Dish 2
  renderDishSection('dish1', summary.dish1);
  renderDishSection('dish2', summary.dish2);

  // Full Editable Final Total & Daily Food Log (includes Fixed Daily Base + Dish 1 + Dish 2)
  const logCount = state.dayLog.entries.length + (summary.fixedBase.enabled ? summary.fixedBase.items.length : 0);
  document.getElementById('log-count-pill').textContent = `${logCount} ${logCount === 1 ? 'item' : 'items'}`;
  const logList = document.getElementById('daily-log-list');
  const rowsHtml = [];

  if (summary.fixedBase.enabled) {
    rowsHtml.push(`<div class="log-section-label">Fixed Daily Base (Editable for This Day)</div>`);
    const savedUnits = state.dayLog.fixedBaseUnits || {};
    summary.fixedBase.items.forEach((item) => {
      const cfg = FIXED_BASE_KEY_MAP[item.id];
      const dispUnit = savedUnits[item.id] || cfg.defaultDisplayUnit;
      const dispVal = fromBaseUnit(item.qty, cfg.baseUnit, dispUnit);
      const opts = getUnitOptions(cfg.baseUnit);
      const step = (opts.find((o) => o.unit === dispUnit) || opts[0]).step;
      rowsHtml.push(`
        <div class="inline-edit-row" data-fb-row="${item.id}">
          <div class="inline-edit-top">
            <div class="meal-row-left">
              <img src="${item.image}" alt="" class="meal-thumb" loading="lazy" onerror="this.onerror=null;this.src='assets/images/fallback.svg';" />
              <div style="min-width:0;">
                <div class="meal-item-name">${escapeHtml(item.name)}</div>
                <div class="meal-item-sub">Base · P ${item.macros.protein}g · C ${item.macros.carbs}g · F ${item.macros.fat}g · Fib ${item.macros.fibre}g</div>
              </div>
            </div>
            <span class="row-kcal">${round0(item.macros.calories)} kcal</span>
          </div>
          <div class="inline-edit-controls">
            <input class="inline-qty-input" type="number" inputmode="decimal" min="0" step="${step}" value="${dispVal}" data-inline-fb-qty="${item.id}" aria-label="${escapeHtml(item.name)} quantity" />
            <select class="inline-unit-select" data-inline-fb-unit="${item.id}" aria-label="${escapeHtml(item.name)} unit">
              ${opts.map((o) => `<option value="${o.unit}" ${o.unit === dispUnit ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>
          </div>
        </div>
      `);
    });
  }

  if (state.dayLog.entries.length) {
    rowsHtml.push(`<div class="log-section-label">Logged Foods (Dish 1 &amp; Dish 2)</div>`);
    state.dayLog.entries.forEach((entry) => {
      const food = FOODS_BY_ID[entry.foodId];
      if (!food) return;
      const calc = calculateFoodNutrition(food, entry.qty, state.settings);
      const dishLabel = entry.dish === 'dish1' ? 'Dish 1' : 'Dish 2';
      const dispUnit = entry.displayUnit || food.unit;
      const dispVal = fromBaseUnit(entry.qty, food.unit, dispUnit);
      const opts = getUnitOptions(food.unit);
      const step = (opts.find((o) => o.unit === dispUnit) || opts[0]).step;

      rowsHtml.push(`
        <div class="inline-edit-row" data-entry-row="${entry.id}">
          <div class="inline-edit-top">
            <div class="meal-row-left">
              <img src="${food.image}" alt="" class="meal-thumb" loading="lazy" onerror="this.onerror=null;this.src='assets/images/fallback.svg';" />
              <div style="min-width:0;">
                <div class="meal-item-name">${escapeHtml(food.name)}</div>
                <div class="meal-item-sub">${dishLabel}${food.isBoneInChicken ? ` · ${round0(calc.edibleQty)}g edible` : ''} · P ${calc.protein}g · C ${calc.carbs}g · F ${calc.fat}g · Fib ${calc.fibre}g</div>
              </div>
            </div>
            <span class="row-kcal">${round0(calc.calories)} kcal</span>
          </div>
          <div class="inline-edit-controls">
            <input class="inline-qty-input" type="number" inputmode="decimal" min="0" step="${step}" value="${dispVal}" data-inline-entry-qty="${entry.id}" aria-label="${escapeHtml(food.name)} quantity" />
            <select class="inline-unit-select" data-inline-entry-unit="${entry.id}" aria-label="${escapeHtml(food.name)} unit">
              ${opts.map((o) => `<option value="${o.unit}" ${o.unit === dispUnit ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>
            <button class="row-action-btn" data-edit-entry="${entry.id}" type="button">Options</button>
            <button class="row-action-btn del" data-del-entry="${entry.id}" type="button" aria-label="Remove ${escapeHtml(food.name)}">✕</button>
          </div>
        </div>
      `);
    });
  } else {
    rowsHtml.push(`<div class="empty-state">No Dish 1 or Dish 2 foods logged yet. Tap any food photo above, or edit the Fixed Daily Base above.</div>`);
  }

  logList.innerHTML = rowsHtml.join('');

  const footerEl = document.getElementById('final-total-footer');
  if (footerEl) {
    footerEl.innerHTML = `
      <div>
        <span class="eyebrow">Final Combined Total</span>
        <div class="final-total-kcal">${round0(summary.totals.calories).toLocaleString()} / ${round0(summary.target).toLocaleString()} kcal</div>
      </div>
      <div class="final-total-macros">
        P ${summary.totals.protein}g · C ${summary.totals.carbs}g · F ${summary.totals.fat}g · Fibre ${summary.totals.fibre}g
      </div>
    `;
  }
}

function renderDishSection(dishKey, dishData) {
  document.getElementById(`${dishKey}-kcal`).textContent = `${round0(dishData.totals.calories)} kcal`;
  document.getElementById(`${dishKey}-macros`).textContent =
    `P ${dishData.totals.protein}g · C ${dishData.totals.carbs}g · F ${dishData.totals.fat}g · Fibre ${dishData.totals.fibre}g`;

  const listEl = document.getElementById(`${dishKey}-list`);
  if (!dishData.entries.length) {
    listEl.innerHTML =
      dishKey === 'dish1'
        ? `<div class="empty-state">Tap a protein (Chicken, Prawns, Rohu, Eggs, Soya) or vegetable to start Dish 1.</div>`
        : `<div class="empty-state">Tap a dal, Basmati Rice + Veg, Potatoes, or Rava/Suji to start Dish 2.</div>`;
    return;
  }

  listEl.innerHTML = dishData.entries
    .map((entry) => {
      const food = FOODS_BY_ID[entry.foodId];
      if (!food) return '';
      const calc = calculateFoodNutrition(food, entry.qty, state.settings);
      return `
        <div class="meal-row">
          <div class="meal-row-left">
            <img src="${food.image}" alt="" class="meal-thumb" loading="lazy" onerror="this.onerror=null;this.src='assets/images/fallback.svg';" />
            <div style="min-width:0;">
              <div class="meal-item-name">${escapeHtml(food.shortName)}</div>
              <div class="meal-item-sub">${entry.qty} ${food.unit}${food.isBoneInChicken ? ` → ${round0(calc.edibleQty)}g meat` : ''} · P ${calc.protein}g · Fib ${calc.fibre}g</div>
            </div>
          </div>
          <div class="meal-row-right">
            <span class="row-kcal">${round0(calc.calories)} kcal</span>
            <button class="row-action-btn" data-edit-entry="${entry.id}" type="button">Edit</button>
          </div>
        </div>
      `;
    })
    .join('');
}

// ================= RECIPES VIEW =================

function renderRecipes() {
  const container = document.getElementById('recipes-list');
  const allRecipes = [...state.customRecipes, ...DEFAULT_RECIPES];

  container.innerHTML = allRecipes
    .map((recipe) => {
      const calc = calculateRecipeNutrition(recipe, state.settings);
      const dishLabel = recipe.dish === 'dish1' ? 'Dish 1' : 'Dish 2';
      const ingHtml = calc.items
        .map((it) => `<span class="ing-chip">${escapeHtml(it.food.shortName)} · ${it.qty} ${it.food.unit}</span>`)
        .join('');

      return `
        <article class="card recipe-card">
          <div>
            <div class="recipe-head">
              <div>
                <span class="meal-badge ${recipe.dish === 'dish1' ? 'badge-dish1' : 'badge-dish2'}">${dishLabel}${recipe.isBuiltIn ? '' : ' · Custom'}</span>
                <h3 class="recipe-name">${escapeHtml(recipe.name)}</h3>
                ${recipe.description ? `<p class="recipe-desc">${escapeHtml(recipe.description)}</p>` : ''}
              </div>
              ${!recipe.isBuiltIn ? `<button class="btn-text-danger" data-del-recipe="${recipe.id}" type="button">Delete</button>` : ''}
            </div>
            <div class="recipe-ingredients" style="margin-top:10px;">${ingHtml}</div>
          </div>

          <div class="recipe-foot">
            <div class="recipe-macros">
              <strong>${round0(calc.totals.calories)} kcal</strong><br />
              P ${calc.totals.protein}g · C ${calc.totals.carbs}g · F ${calc.totals.fat}g · Fib ${calc.totals.fibre}g
            </div>
            <button class="btn-primary-sm" data-add-recipe="${recipe.id}" type="button">Add to Today</button>
          </div>
        </article>
      `;
    })
    .join('');
}

// ================= HISTORY & INSIGHTS VIEW =================

function renderHistory() {
  // Include only logs that have entries or exist in DB
  const logs = state.allLogs.filter((l) => l && l.date);
  const last7 = logs.slice(0, 7);
  const avg = calculatePeriodAverages(last7, state.settings);

  document.getElementById('avg-7d-cal').textContent = `${avg.avgCalories.toLocaleString()} kcal`;
  document.getElementById('avg-7d-pro').textContent = `${avg.avgProtein} g`;
  document.getElementById('avg-7d-fib').textContent = `${avg.avgFibre} g`;
  const wtAvgEl = document.getElementById('avg-7d-wt');
  if (wtAvgEl) wtAvgEl.textContent = avg.avgWeightKg ? `${avg.avgWeightKg} kg` : '—';
  const wtDateEl = document.getElementById('weight-date-label');
  const wtInput = document.getElementById('input-morning-weight');
  if (wtDateEl && wtInput) {
    wtDateEl.textContent = formatReadableDate(state.activeDateKey);
    wtInput.value = typeof state.dayLog.weightKg === 'number' ? state.dayLog.weightKg : '';
  }

  // Compare selectors
  const selA = document.getElementById('compare-day-a');
  const selB = document.getElementById('compare-day-b');
  const compareRes = document.getElementById('compare-result');

  if (logs.length < 2) {
    selA.innerHTML = `<option value="">Need 2+ days</option>`;
    selB.innerHTML = `<option value="">Need 2+ days</option>`;
    compareRes.innerHTML = `<p class="field-hint">Log at least two separate dates to compare calories and macros side-by-side.</p>`;
  } else {
    const prevA = selA.value || logs[0].date;
    const prevB = selB.value || logs[1].date;
    const opts = logs.map((l) => `<option value="${l.date}">${l.date}</option>`).join('');
    selA.innerHTML = opts;
    selB.innerHTML = opts;
    selA.value = logs.some((l) => l.date === prevA) ? prevA : logs[0].date;
    selB.value = logs.some((l) => l.date === prevB) ? prevB : logs[1].date;
    renderDayComparison();
  }

  // History list
  const listEl = document.getElementById('history-list');
  if (!logs.length) {
    listEl.innerHTML = `<div class="empty-state">No historical days saved yet. Start tapping foods on Today to build your history.</div>`;
    return;
  }

  listEl.innerHTML = logs
    .map((log) => {
      const summary = calculateDailySummary(log, state.settings);
      const count = (log.entries || []).length;
      return `
        <button class="history-item" data-open-date="${log.date}" type="button">
          <div>
            <div class="history-date">${formatReadableDate(log.date)}</div>
            <div class="history-sub">${count} ${count === 1 ? 'food' : 'foods'} · P ${summary.totals.protein}g · Fib ${summary.totals.fibre}g${log.waterMl ? ` · 💧 ${log.waterMl}ml` : ''}${log.weightKg ? ` · ⚖ ${log.weightKg}kg` : ''}</div>
          </div>
          <div class="history-kcal">
            ${round0(summary.totals.calories).toLocaleString()} kcal
            <div class="history-sub">${summary.isOverTarget ? 'Over target' : `${round0(summary.remaining)} left`}</div>
          </div>
        </button>
      `;
    })
    .join('');
}

function renderDayComparison() {
  const dateA = document.getElementById('compare-day-a').value;
  const dateB = document.getElementById('compare-day-b').value;
  const container = document.getElementById('compare-result');
  const logA = state.allLogs.find((l) => l.date === dateA);
  const logB = state.allLogs.find((l) => l.date === dateB);
  if (!logA || !logB) {
    container.innerHTML = '';
    return;
  }
  const sA = calculateDailySummary(logA, state.settings).totals;
  const sB = calculateDailySummary(logB, state.settings).totals;

  const row = (label, a, b, unit) => {
    const diff = round1(a - b);
    const sign = diff > 0 ? '+' : '';
    return `<tr><td>${label}</td><td>${a} ${unit}</td><td>${b} ${unit}</td><td>${sign}${diff} ${unit}</td></tr>`;
  };

  container.innerHTML = `
    <table class="compare-table">
      <thead>
        <tr><th>Metric</th><th>${dateA.slice(5)}</th><th>${dateB.slice(5)}</th><th>Diff</th></tr>
      </thead>
      <tbody>
        ${row('Calories', round0(sA.calories), round0(sB.calories), 'kcal')}
        ${row('Protein', sA.protein, sB.protein, 'g')}
        ${row('Carbs', sA.carbs, sB.carbs, 'g')}
        ${row('Fat', sA.fat, sB.fat, 'g')}
        ${row('Fibre', sA.fibre, sB.fibre, 'g')}
      </tbody>
    </table>
  `;
}

// ================= SETTINGS VIEW =================

function renderSettings() {
  const s = state.settings;
  document.getElementById('set-cal-target').value = s.dailyCalorieTarget;
  document.getElementById('set-protein-target').value = s.proteinTargetGrams ?? 100;
  document.getElementById('set-fibre-target').value = s.fibreTargetGrams ?? 25;
  document.getElementById('set-theme').value = s.theme || 'system';
  document.getElementById('set-chicken-yield').value = Math.round(s.chickenEdibleYield * 100);
  document.getElementById('set-fb-enabled').checked = s.fixedBase.enabled !== false;
  document.getElementById('set-fb-oil').value = s.fixedBase.sunflowerOilMl;
  document.getElementById('set-fb-curd').value = s.fixedBase.curdGrams;
  document.getElementById('set-fb-masala').value = s.fixedBase.masalaKcal;
  document.getElementById('set-fb-chutney').value = s.fixedBase.chutneyGrams;

  // Populate rice-paired vegetable selector
  const riceVegSel = document.getElementById('set-rice-veg');
  const vegs = FOODS.filter((f) => f.category === 'vegetables');
  riceVegSel.innerHTML = vegs
    .map((v) => `<option value="${v.id}">${escapeHtml(v.name)}</option>`)
    .join('');
  riceVegSel.value = s.riceDefaultVegId || 'green-beans';

  renderGithubSyncUI();

  // Populate presets editor
  const presetsContainer = document.getElementById('presets-editor-list');
  presetsContainer.innerHTML = FOODS.map((f) => {
    const qty = getEffectivePresetQty(f.id, state.presets);
    const isCustom = state.presets[f.id] !== undefined && state.presets[f.id] !== f.defaultQty;
    return `
      <div class="preset-row">
        <div>
          <strong>${escapeHtml(f.shortName)}</strong>
          <span class="field-hint" style="display:inline;margin-left:4px;">(${f.unit})</span>
        </div>
        <div class="preset-row-controls">
          <input class="preset-input" type="number" inputmode="decimal" min="1" step="${f.step || 5}" value="${qty}" data-preset-food="${f.id}" aria-label="Default quantity for ${escapeHtml(f.name)}" />
          ${isCustom ? `<button class="btn-text-sm" data-reset-preset="${f.id}" type="button">Reset</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// ================= MODALS: EDIT PORTION & CUSTOM RECIPE =================

function openEditModal(entryId) {
  const entry = state.dayLog.entries.find((e) => e.id === entryId);
  if (!entry) return;
  const food = FOODS_BY_ID[entry.foodId];
  if (!food) return;

  state.editingEntryId = entryId;
  document.getElementById('edit-food-img').src = food.image;
  document.getElementById('edit-modal-title').textContent = food.name;
  document.getElementById('edit-food-basis').textContent = food.measurementDesc;

  const noteEl = document.getElementById('edit-food-note');
  if (food.note) {
    noteEl.textContent = food.note;
    noteEl.classList.remove('hidden');
  } else {
    noteEl.classList.add('hidden');
  }

  const qtyInput = document.getElementById('edit-qty-input');
  qtyInput.value = entry.qty;
  qtyInput.step = food.step || 10;
  document.getElementById('edit-qty-unit').textContent = food.unit;
  document.getElementById('edit-dish-select').value = entry.dish;
  document.getElementById('edit-save-preset').checked = false;

  updateEditModalPreview();
  document.getElementById('edit-modal').classList.remove('hidden');
}

function updateEditModalPreview() {
  const entry = state.dayLog.entries.find((e) => e.id === state.editingEntryId);
  if (!entry) return;
  const food = FOODS_BY_ID[entry.foodId];
  const qty = Math.max(0, Number(document.getElementById('edit-qty-input').value) || 0);
  const calc = calculateFoodNutrition(food, qty, state.settings);

  const preview = document.getElementById('edit-live-macros');
  preview.innerHTML = `
    <div><span>kcal</span><strong>${round0(calc.calories)}</strong></div>
    <div><span>Protein</span><strong>${calc.protein}g</strong></div>
    <div><span>Carbs</span><strong>${calc.carbs}g</strong></div>
    <div><span>Fat</span><strong>${calc.fat}g</strong></div>
    <div><span>Fibre</span><strong>${calc.fibre}g</strong></div>
  `;

  if (food.isBoneInChicken) {
    const noteEl = document.getElementById('edit-food-note');
    noteEl.textContent = `${qty} g bone-in × ${Math.round(state.settings.chickenEdibleYield * 100)}% edible yield = ${round1(calc.edibleQty)} g raw edible meat.`;
    noteEl.classList.remove('hidden');
  }
}

function closeEditModal() {
  state.editingEntryId = null;
  document.getElementById('edit-modal').classList.add('hidden');
}

function openRecipeModal() {
  state.draftRecipeItems = [];
  document.getElementById('recipe-name-input').value = '';
  document.getElementById('recipe-dish-select').value = 'dish1';

  const picker = document.getElementById('recipe-food-picker');
  picker.innerHTML = FOODS.map(
    (f) => `<option value="${f.id}">${escapeHtml(f.name)} (${getEffectivePresetQty(f.id, state.presets)} ${f.unit})</option>`
  ).join('');

  renderRecipeDraft();
  document.getElementById('recipe-modal').classList.remove('hidden');
}

function closeRecipeModal() {
  document.getElementById('recipe-modal').classList.add('hidden');
}

function renderRecipeDraft() {
  const listEl = document.getElementById('recipe-draft-items');
  const totalsEl = document.getElementById('recipe-draft-totals');

  if (!state.draftRecipeItems.length) {
    listEl.innerHTML = `<div class="empty-state">Add 2 or more ingredients to build your recipe.</div>`;
    totalsEl.innerHTML = `<div><span>kcal</span><strong>0</strong></div><div><span>P</span><strong>0g</strong></div><div><span>C</span><strong>0g</strong></div><div><span>F</span><strong>0g</strong></div><div><span>Fib</span><strong>0g</strong></div>`;
    return;
  }

  const calc = calculateRecipeNutrition({ items: state.draftRecipeItems }, state.settings);
  listEl.innerHTML = state.draftRecipeItems
    .map((item, idx) => {
      const food = FOODS_BY_ID[item.foodId];
      return `
        <div class="meal-row">
          <div class="meal-item-name">${escapeHtml(food.shortName)} (${item.qty} ${food.unit})</div>
          <button class="row-action-btn del" data-remove-draft="${idx}" type="button">✕</button>
        </div>
      `;
    })
    .join('');

  totalsEl.innerHTML = `
    <div><span>kcal</span><strong>${round0(calc.totals.calories)}</strong></div>
    <div><span>P</span><strong>${calc.totals.protein}g</strong></div>
    <div><span>C</span><strong>${calc.totals.carbs}g</strong></div>
    <div><span>F</span><strong>${calc.totals.fat}g</strong></div>
    <div><span>Fib</span><strong>${calc.totals.fibre}g</strong></div>
  `;
}

// ================= NAVIGATION & TOAST =================

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const strip = document.getElementById('sticky-kcal-strip');
  if (strip && viewName !== 'today') strip.classList.add('hidden');
  if (viewName === 'history') renderHistory();
  if (viewName === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function showToast(message, showUndo = false) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toast-message');
  const undoBtn = document.getElementById('btn-toast-undo');

  msgEl.textContent = message;
  undoBtn.classList.toggle('hidden', !showUndo);
  toast.classList.remove('hidden');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, showUndo ? 4500 : 2800);
}

function hideToast() {
  document.getElementById('toast').classList.add('hidden');
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ================= EVENT BINDINGS =================

function bindEvents() {
  // Bottom Nav & Header Settings
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('btn-header-settings').addEventListener('click', () => switchView('settings'));

  // Oil 1-tbsp & Water 250 ml KPI quick buttons
  document.getElementById('btn-oil-plus').addEventListener('click', () => adjustOilTbsp(1));
  document.getElementById('btn-oil-minus').addEventListener('click', () => adjustOilTbsp(-1));
  document.getElementById('btn-water-plus').addEventListener('click', () => adjustWaterMl(250));
  document.getElementById('btn-water-minus').addEventListener('click', () => adjustWaterMl(-250));
  document.getElementById('btn-repeat-yesterday').addEventListener('click', repeatYesterdayMeals);

  // Header Dark Mode quick toggle
  document.getElementById('btn-theme-toggle').addEventListener('click', async () => {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const nextTheme = current === 'dark' ? 'light' : 'dark';
    state.settings = await saveSettings({ ...state.settings, theme: nextTheme });
    applyTheme(nextTheme);
    renderSettings();
  });

  // Morning Weight Save in History
  document.getElementById('btn-save-weight').addEventListener('click', async () => {
    const raw = document.getElementById('input-morning-weight').value.trim();
    const val = raw === '' ? null : round1(Number(raw));
    if (val !== null && (!Number.isFinite(val) || val < 20 || val > 250)) {
      showToast('Enter a valid weight between 20 and 250 kg.');
      return;
    }
    state.dayLog = { ...state.dayLog, date: state.activeDateKey, weightKg: val };
    await saveDayLog(state.dayLog);
    state.allLogs = await loadAllDayLogs();
    renderHistory();
    showToast(val ? `Saved weight: ${val} kg` : 'Cleared weight for this day.');
  });

  // Date navigation
  document.getElementById('btn-prev-day').addEventListener('click', () => switchDate(-1));
  document.getElementById('btn-next-day').addEventListener('click', () => switchDate(1));
  document.getElementById('btn-today-label').addEventListener('click', () => loadDateIntoView(state.todayKey));

  // Service worker update apply
  document.getElementById('btn-apply-update').addEventListener('click', () => {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });

  // Target Dish segmented control
  document.querySelectorAll('[data-target-dish]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.targetDishMode = btn.dataset.targetDish;
      document.querySelectorAll('[data-target-dish]').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    });
  });

  // Search & Category Tabs
  document.getElementById('food-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderFoodGrid();
  });

  document.getElementById('category-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.activeCategory = btn.dataset.cat;
    renderCategoryTabs();
    renderFoodGrid();
  });

  // Quick Add Food Grid (One-tap selection)
  document.getElementById('food-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-food-id]');
    if (!card) return;
    addFoodByTap(card.dataset.foodId);
  });

  // Clear meal buttons
  document.getElementById('btn-clear-dish1').addEventListener('click', () => clearDish('dish1'));
  document.getElementById('btn-clear-dish2').addEventListener('click', () => clearDish('dish2'));
  document.getElementById('btn-clear-day').addEventListener('click', () => clearDish(null));

  // Inline Final Total quantity & unit editing (Fixed Base + Logged Foods)
  const logContainer = document.getElementById('daily-log-list');
  logContainer.addEventListener('change', async (e) => {
    // 1. Fixed Daily Base quantity change
    const fbQtyEl = e.target.closest('[data-inline-fb-qty]');
    if (fbQtyEl) {
      const id = fbQtyEl.dataset.inlineFbQty;
      const cfg = FIXED_BASE_KEY_MAP[id];
      const unitSel = logContainer.querySelector(`[data-inline-fb-unit="${id}"]`);
      const dispUnit = unitSel ? unitSel.value : cfg.defaultDisplayUnit;
      const baseVal = toBaseUnit(fbQtyEl.value, cfg.baseUnit, dispUnit);
      const nextOverrides = { ...(state.dayLog.fixedBaseOverrides || {}), [cfg.field]: baseVal };
      state.dayLog = {
        ...state.dayLog,
        date: state.activeDateKey,
        fixedBaseOverrides: nextOverrides,
        oilTbsp: id === 'fixed-sunflower-oil' ? round1(baseVal / 15) : state.dayLog.oilTbsp
      };
      await saveDayLog(state.dayLog);
      state.allLogs = await loadAllDayLogs();
      renderAll();
      return;
    }

    // 2. Fixed Daily Base unit switch (converts current display value seamlessly)
    const fbUnitEl = e.target.closest('[data-inline-fb-unit]');
    if (fbUnitEl) {
      const id = fbUnitEl.dataset.inlineFbUnit;
      const nextUnits = { ...(state.dayLog.fixedBaseUnits || {}), [id]: fbUnitEl.value };
      state.dayLog = { ...state.dayLog, date: state.activeDateKey, fixedBaseUnits: nextUnits };
      await saveDayLog(state.dayLog);
      renderAll();
      return;
    }

    // 3. Logged food entry quantity change
    const entryQtyEl = e.target.closest('[data-inline-entry-qty]');
    if (entryQtyEl) {
      const id = entryQtyEl.dataset.inlineEntryQty;
      const entry = state.dayLog.entries.find((x) => x.id === id);
      if (!entry) return;
      const food = FOODS_BY_ID[entry.foodId];
      const unitSel = logContainer.querySelector(`[data-inline-entry-unit="${id}"]`);
      const dispUnit = unitSel ? unitSel.value : food.unit;
      const baseVal = toBaseUnit(entryQtyEl.value, food.unit, dispUnit);
      if (baseVal <= 0) {
        await removeEntry(id);
        return;
      }
      state.undoSnapshot = structuredClone(state.dayLog.entries);
      const nextEntries = state.dayLog.entries.map((x) =>
        x.id === id ? { ...x, qty: baseVal, displayUnit: dispUnit, updatedAt: new Date().toISOString() } : x
      );
      await persistCurrentDay(nextEntries);
      return;
    }

    // 4. Logged food entry unit switch (e.g. g <-> kg, eggs <-> g)
    const entryUnitEl = e.target.closest('[data-inline-entry-unit]');
    if (entryUnitEl) {
      const id = entryUnitEl.dataset.inlineEntryUnit;
      const nextEntries = state.dayLog.entries.map((x) =>
        x.id === id ? { ...x, displayUnit: entryUnitEl.value } : x
      );
      await persistCurrentDay(nextEntries);
    }
  });

  // Delegated Edit/Delete buttons in Meals & Daily Log
  document.getElementById('view-today').addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-entry]');
    if (editBtn) {
      openEditModal(editBtn.dataset.editEntry);
      return;
    }
    const delBtn = e.target.closest('[data-del-entry]');
    if (delBtn) {
      removeEntry(delBtn.dataset.delEntry);
    }
  });

  // Toast Undo
  document.getElementById('btn-toast-undo').addEventListener('click', undoLastAction);

  // Edit Portion Modal
  document.getElementById('btn-close-edit').addEventListener('click', closeEditModal);
  document.getElementById('edit-modal').addEventListener('click', (e) => {
    if (e.target.id === 'edit-modal') closeEditModal();
  });

  document.getElementById('edit-qty-input').addEventListener('input', updateEditModalPreview);

  document.getElementById('btn-qty-minus').addEventListener('click', () => {
    const entry = state.dayLog.entries.find((e) => e.id === state.editingEntryId);
    if (!entry) return;
    const food = FOODS_BY_ID[entry.foodId];
    const input = document.getElementById('edit-qty-input');
    const step = food.step || 10;
    input.value = Math.max(1, round1((Number(input.value) || 0) - step));
    updateEditModalPreview();
  });

  document.getElementById('btn-qty-plus').addEventListener('click', () => {
    const entry = state.dayLog.entries.find((e) => e.id === state.editingEntryId);
    if (!entry) return;
    const food = FOODS_BY_ID[entry.foodId];
    const input = document.getElementById('edit-qty-input');
    const step = food.step || 10;
    input.value = round1((Number(input.value) || 0) + step);
    updateEditModalPreview();
  });

  document.getElementById('btn-edit-reset-default').addEventListener('click', () => {
    const entry = state.dayLog.entries.find((e) => e.id === state.editingEntryId);
    if (!entry) return;
    const food = FOODS_BY_ID[entry.foodId];
    document.getElementById('edit-qty-input').value = food.defaultQty;
    updateEditModalPreview();
  });

  document.getElementById('btn-edit-save').addEventListener('click', async () => {
    const entry = state.dayLog.entries.find((e) => e.id === state.editingEntryId);
    if (!entry) return;
    const qty = Number(document.getElementById('edit-qty-input').value);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Please enter a valid quantity greater than 0.');
      return;
    }

    const newDish = document.getElementById('edit-dish-select').value;
    const saveAsDefault = document.getElementById('edit-save-preset').checked;

    state.undoSnapshot = structuredClone(state.dayLog.entries);
    const updated = state.dayLog.entries.map((e) =>
      e.id === entry.id ? { ...e, qty: round1(qty), dish: newDish, updatedAt: new Date().toISOString() } : e
    );

    if (saveAsDefault) {
      await savePreset(entry.foodId, round1(qty));
      state.presets = await loadPresets();
    }

    await persistCurrentDay(updated);
    closeEditModal();
    showToast(saveAsDefault ? 'Updated portion & saved new default.' : 'Portion updated.', true);
  });

  document.getElementById('btn-edit-delete').addEventListener('click', async () => {
    const id = state.editingEntryId;
    closeEditModal();
    if (id) await removeEntry(id);
  });

  // Recipes View Events
  document.getElementById('btn-open-recipe-modal').addEventListener('click', openRecipeModal);
  document.getElementById('btn-close-recipe').addEventListener('click', closeRecipeModal);
  document.getElementById('btn-recipe-cancel').addEventListener('click', closeRecipeModal);
  document.getElementById('recipe-modal').addEventListener('click', (e) => {
    if (e.target.id === 'recipe-modal') closeRecipeModal();
  });

  document.getElementById('btn-recipe-add-ing').addEventListener('click', () => {
    const foodId = document.getElementById('recipe-food-picker').value;
    const qty = getEffectivePresetQty(foodId, state.presets);
    const existing = state.draftRecipeItems.find((i) => i.foodId === foodId);
    if (existing) {
      existing.qty = round1(existing.qty + qty);
    } else {
      state.draftRecipeItems.push({ foodId, qty });
    }
    renderRecipeDraft();
  });

  document.getElementById('recipe-draft-items').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-draft]');
    if (!btn) return;
    state.draftRecipeItems.splice(Number(btn.dataset.removeDraft), 1);
    renderRecipeDraft();
  });

  document.getElementById('btn-recipe-save').addEventListener('click', async () => {
    const name = document.getElementById('recipe-name-input').value.trim();
    const dish = document.getElementById('recipe-dish-select').value;
    if (!name) {
      showToast('Please enter a recipe name.');
      return;
    }
    if (!state.draftRecipeItems.length) {
      showToast('Add at least one ingredient.');
      return;
    }

    // Enforce Basmati Rice + Vegetable rule inside custom recipes too
    const hasRice = state.draftRecipeItems.some((i) => i.foodId === 'basmati-rice');
    const hasVeg = state.draftRecipeItems.some((i) => FOODS_BY_ID[i.foodId]?.category === 'vegetables');
    if (hasRice && !hasVeg) {
      showToast('Basmati Rice must include at least one vegetable.');
      return;
    }

    await saveCustomRecipe({
      name,
      dish,
      description: 'Custom saved combination',
      items: state.draftRecipeItems
    });
    state.customRecipes = await loadCustomRecipes();
    closeRecipeModal();
    renderRecipes();
    showToast(`Saved custom recipe "${name}".`);
  });

  document.getElementById('recipes-list').addEventListener('click', async (e) => {
    const addBtn = e.target.closest('[data-add-recipe]');
    if (addBtn) {
      const id = addBtn.dataset.addRecipe;
      const all = [...state.customRecipes, ...DEFAULT_RECIPES];
      const recipe = all.find((r) => r.id === id);
      if (recipe) await addRecipeToToday(recipe);
      return;
    }
    const delBtn = e.target.closest('[data-del-recipe]');
    if (delBtn) {
      if (!window.confirm('Delete this custom recipe?')) return;
      await deleteCustomRecipe(delBtn.dataset.delRecipe);
      state.customRecipes = await loadCustomRecipes();
      renderRecipes();
      showToast('Custom recipe deleted.');
    }
  });

  // History View Events
  document.getElementById('compare-day-a').addEventListener('change', renderDayComparison);
  document.getElementById('compare-day-b').addEventListener('change', renderDayComparison);
  document.getElementById('history-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-open-date]');
    if (!btn) return;
    await loadDateIntoView(btn.dataset.openDate);
    switchView('today');
  });

  // Settings View Events
  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const calTarget = Math.max(800, Number(document.getElementById('set-cal-target').value) || 1500);
    const proteinTarget = Math.max(30, Number(document.getElementById('set-protein-target').value) || 100);
    const fibreTarget = Math.max(10, Number(document.getElementById('set-fibre-target').value) || 25);
    const themePref = document.getElementById('set-theme').value || 'system';
    const yieldPct = Math.min(100, Math.max(30, Number(document.getElementById('set-chicken-yield').value) || 65));
    const updated = {
      ...state.settings,
      dailyCalorieTarget: calTarget,
      proteinTargetGrams: proteinTarget,
      fibreTargetGrams: fibreTarget,
      theme: themePref,
      chickenEdibleYield: yieldPct / 100,
      riceDefaultVegId: document.getElementById('set-rice-veg').value || 'green-beans',
      fixedBase: {
        enabled: document.getElementById('set-fb-enabled').checked,
        sunflowerOilMl: Math.max(0, Number(document.getElementById('set-fb-oil').value) || 0),
        curdGrams: Math.max(0, Number(document.getElementById('set-fb-curd').value) || 0),
        masalaKcal: Math.max(0, Number(document.getElementById('set-fb-masala').value) || 0),
        chutneyGrams: Math.max(0, Number(document.getElementById('set-fb-chutney').value) || 0)
      }
    };
    state.settings = await saveSettings(updated);
    applyTheme(state.settings.theme);
    renderAll();
    showToast('Settings saved.');
  });

  document.getElementById('btn-reset-settings').addEventListener('click', async () => {
    if (!window.confirm('Reset calorie target, chicken yield, and fixed daily base to defaults?')) return;
    state.settings = await saveSettings(structuredClone(DEFAULT_SETTINGS));
    applyTheme(state.settings.theme);
    renderAll();
    showToast('Settings reset to defaults.');
  });

  document.getElementById('presets-editor-list').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-preset-food]');
    if (!input) return;
    const foodId = input.dataset.presetFood;
    const qty = Number(input.value);
    if (!Number.isFinite(qty) || qty <= 0) return;
    await savePreset(foodId, round1(qty));
    state.presets = await loadPresets();
    renderAll();
    showToast(`Saved default preset for ${FOODS_BY_ID[foodId].shortName}.`);
  });

  document.getElementById('presets-editor-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-reset-preset]');
    if (!btn) return;
    await deletePreset(btn.dataset.resetPreset);
    state.presets = await loadPresets();
    renderAll();
    showToast('Preset reset to built-in default.');
  });

  document.getElementById('btn-reset-all-presets').addEventListener('click', async () => {
    if (!window.confirm('Reset all custom food portion presets back to built-in defaults?')) return;
    await clearAllPresets();
    state.presets = {};
    renderAll();
    showToast('All presets reset to defaults.');
  });

  // GitHub Private Gist Sync controls
  document.getElementById('btn-gh-sync-now').addEventListener('click', async () => {
    const token = document.getElementById('gh-token-input').value.trim();
    const gistId = document.getElementById('gh-gist-id-input').value.trim();
    const autoSync = document.getElementById('gh-autosync-toggle').checked;
    const statusEl = document.getElementById('gh-sync-status');
    statusEl.textContent = 'Syncing with GitHub...';
    try {
      const res = await syncWithGithubGist({ token, gistId, autoSync });
      state.settings = await loadSettings();
      state.presets = await loadPresets();
      state.customRecipes = await loadCustomRecipes();
      state.dayLog = await loadDayLog(state.activeDateKey);
      state.allLogs = await loadAllDayLogs();
      applyTheme(state.settings.theme);
      renderAll();
      showToast(res.created ? 'Created Private Gist & synced! Copy the Gist ID for your laptop.' : 'Synced with GitHub Gist.');
    } catch (err) {
      statusEl.textContent = `Sync error: ${err.message}`;
      showToast(`Sync failed: ${err.message}`);
    }
  });

  document.getElementById('btn-copy-gist-id').addEventListener('click', () => {
    const val = document.getElementById('gh-gist-id-input').value.trim();
    if (!val) {
      showToast('No Gist ID yet — tap Connect & Sync Now first.');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(() => showToast('Gist ID copied.')).catch(() => {
        const el = document.getElementById('gh-gist-id-input');
        el.select();
        document.execCommand('copy');
        showToast('Gist ID copied.');
      });
    } else {
      const el = document.getElementById('gh-gist-id-input');
      el.select();
      document.execCommand('copy');
      showToast('Gist ID copied.');
    }
  });

  document.getElementById('btn-gh-disconnect').addEventListener('click', async () => {
    if (!window.confirm('Disconnect GitHub Sync on this device? Your local data and Private Gist will stay intact.')) return;
    clearGithubSyncConfig();
    renderGithubSyncUI();
    showToast('GitHub Sync disconnected.');
  });

  // Export JSON / Import JSON / Export CSV / Clear History
  document.getElementById('btn-export-json').addEventListener('click', async () => {
    const payload = await exportAllDataJSON();
    downloadFile(
      JSON.stringify(payload, null, 2),
      `diet-skill-backup-${state.todayKey}.json`,
      'application/json'
    );
    showToast('JSON backup exported.');
  });

  document.getElementById('input-import-json').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!window.confirm('Importing this backup will replace your current local Diet Skill logs and settings. Continue?')) {
        e.target.value = '';
        return;
      }
      await importAllDataJSON(parsed);
      state.settings = await loadSettings();
      state.presets = await loadPresets();
      state.customRecipes = await loadCustomRecipes();
      state.dayLog = await loadDayLog(state.activeDateKey);
      state.allLogs = await loadAllDayLogs();
      renderAll();
      showToast('Backup restored successfully.');
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btn-export-csv').addEventListener('click', async () => {
    const csv = await generateHistoryCSV();
    downloadFile(csv, `diet-skill-report-${state.todayKey}.csv`, 'text/csv;charset=utf-8');
    showToast('CSV report exported.');
  });

  document.getElementById('btn-clear-history').addEventListener('click', async () => {
    if (!window.confirm('Permanently delete ALL logged daily history? Settings and custom recipes will be kept.')) return;
    await clearAllHistory();
    state.dayLog = { date: state.activeDateKey, entries: [] };
    state.allLogs = [];
    renderAll();
    showToast('All daily history cleared.');
  });
}

init();
