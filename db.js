/**
 * Diet Skill V1.0 — Local IndexedDB Storage, Backup/Restore & CSV Export
 *
 * Uses a versioned IndexedDB database ("DietSkillDB", v1) with four object stores:
 *  - dailyLogs : keyed by local YYYY-MM-DD date string
 *  - settings  : keyed by 'user-settings'
 *  - presets   : keyed by foodId ({ foodId, qty, updatedAt })
 *  - recipes   : keyed by id (custom user-saved recipes)
 */

import { DEFAULT_SETTINGS } from './data/presets.js';
import { FOODS_BY_ID } from './data/foods.js';
import { calculateDailySummary, calculateFoodNutrition } from './data/nutrition.js';

const DB_NAME = 'DietSkillDB';
const DB_VERSION = 1;
const EXPORT_SCHEMA_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('dailyLogs')) {
        db.createObjectStore('dailyLogs', { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('presets')) {
        db.createObjectStore('presets', { keyPath: 'foodId' });
      }
      if (!db.objectStoreNames.contains('recipes')) {
        db.createObjectStore('recipes', { keyPath: 'id' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

function txRun(storeName, mode, operation) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);
        let result;
        if (req && typeof req === 'object' && 'onsuccess' in req) {
          req.onsuccess = () => {
            result = req.result;
          };
          req.onerror = () => reject(req.error);
        }
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error(`IndexedDB error in ${storeName}`));
        tx.onabort = () => reject(tx.error || new Error(`IndexedDB transaction aborted in ${storeName}`));
      })
  );
}

// ================= SETTINGS =================

export async function loadSettings() {
  const stored = await txRun('settings', 'readonly', (s) => s.get('user-settings'));
  if (!stored) {
    return structuredClone(DEFAULT_SETTINGS);
  }
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    fixedBase: {
      ...DEFAULT_SETTINGS.fixedBase,
      ...(stored.fixedBase || {})
    }
  };
}

export async function saveSettings(settings) {
  const payload = {
    ...DEFAULT_SETTINGS,
    ...settings,
    fixedBase: {
      ...DEFAULT_SETTINGS.fixedBase,
      ...(settings.fixedBase || {})
    },
    id: 'user-settings',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString()
  };
  await txRun('settings', 'readwrite', (s) => s.put(payload));
  return payload;
}

// ================= PRESETS =================

export async function loadPresets() {
  const rows = await txRun('presets', 'readonly', (s) => s.getAll());
  const map = {};
  (rows || []).forEach((r) => {
    if (r && r.foodId && typeof r.qty === 'number' && r.qty > 0) {
      map[r.foodId] = r.qty;
    }
  });
  return map;
}

export async function savePreset(foodId, qty) {
  const num = Number(qty);
  if (!foodId || !Number.isFinite(num) || num <= 0) return;
  await txRun('presets', 'readwrite', (s) =>
    s.put({ foodId, qty: num, updatedAt: new Date().toISOString() })
  );
}

export async function deletePreset(foodId) {
  await txRun('presets', 'readwrite', (s) => s.delete(foodId));
}

export async function clearAllPresets() {
  await txRun('presets', 'readwrite', (s) => s.clear());
}

// ================= DAILY LOGS =================

export async function loadDayLog(dateKey) {
  const stored = await txRun('dailyLogs', 'readonly', (s) => s.get(dateKey));
  if (!stored) {
    return { date: dateKey, schemaVersion: EXPORT_SCHEMA_VERSION, entries: [] };
  }
  return {
    date: dateKey,
    schemaVersion: stored.schemaVersion || EXPORT_SCHEMA_VERSION,
    entries: Array.isArray(stored.entries) ? stored.entries : [],
    oilTbsp: typeof stored.oilTbsp === 'number' ? stored.oilTbsp : null,
    fixedBaseOverrides: stored.fixedBaseOverrides || null,
    fixedBaseUnits: stored.fixedBaseUnits || {},
    waterMl: typeof stored.waterMl === 'number' ? stored.waterMl : 0,
    weightKg: typeof stored.weightKg === 'number' ? stored.weightKg : null,
    updatedAt: stored.updatedAt
  };
}

export async function saveDayLog(dayLog) {
  const payload = {
    date: dayLog.date,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    entries: Array.isArray(dayLog.entries) ? dayLog.entries : [],
    oilTbsp: typeof dayLog.oilTbsp === 'number' ? dayLog.oilTbsp : null,
    fixedBaseOverrides: dayLog.fixedBaseOverrides || null,
    fixedBaseUnits: dayLog.fixedBaseUnits || {},
    waterMl: typeof dayLog.waterMl === 'number' ? dayLog.waterMl : 0,
    weightKg: typeof dayLog.weightKg === 'number' ? dayLog.weightKg : null,
    updatedAt: new Date().toISOString()
  };
  await txRun('dailyLogs', 'readwrite', (s) => s.put(payload));
  return payload;
}

export async function loadAllDayLogs() {
  const logs = await txRun('dailyLogs', 'readonly', (s) => s.getAll());
  return (logs || []).sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function clearAllHistory() {
  await txRun('dailyLogs', 'readwrite', (s) => s.clear());
}

// ================= CUSTOM RECIPES =================

export async function loadCustomRecipes() {
  const rows = await txRun('recipes', 'readonly', (s) => s.getAll());
  return (rows || []).sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
}

export async function saveCustomRecipe(recipe) {
  const payload = {
    ...recipe,
    id: recipe.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    isBuiltIn: false,
    createdAt: recipe.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await txRun('recipes', 'readwrite', (s) => s.put(payload));
  return payload;
}

export async function deleteCustomRecipe(id) {
  await txRun('recipes', 'readwrite', (s) => s.delete(id));
}

// ================= BACKUP / RESTORE (JSON) =================

export async function exportAllDataJSON() {
  const [settings, presets, recipes, dailyLogs] = await Promise.all([
    loadSettings(),
    loadPresets(),
    loadCustomRecipes(),
    loadAllDayLogs()
  ]);

  return {
    app: 'Diet Skill',
    version: '1.0.0',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    presets,
    recipes,
    dailyLogs
  };
}

export async function importAllDataJSON(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backup file: expected a JSON object.');
  }
  if (data.app && data.app !== 'Diet Skill') {
    throw new Error('This JSON file is not a Diet Skill backup.');
  }
  if (typeof data.schemaVersion === 'number' && data.schemaVersion > EXPORT_SCHEMA_VERSION) {
    throw new Error(`Backup schema v${data.schemaVersion} is newer than this app version.`);
  }

  if (data.settings && typeof data.settings === 'object') {
    await saveSettings(data.settings);
  }

  if (data.presets && typeof data.presets === 'object') {
    await clearAllPresets();
    for (const [foodId, qty] of Object.entries(data.presets)) {
      if (FOODS_BY_ID[foodId] && typeof qty === 'number' && qty > 0) {
        await savePreset(foodId, qty);
      }
    }
  }

  if (Array.isArray(data.recipes)) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('recipes', 'readwrite');
      const store = tx.objectStore('recipes');
      store.clear();
      data.recipes.forEach((r) => {
        if (r && r.name && Array.isArray(r.items)) {
          store.put({ ...r, isBuiltIn: false });
        }
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  if (Array.isArray(data.dailyLogs)) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('dailyLogs', 'readwrite');
      const store = tx.objectStore('dailyLogs');
      store.clear();
      data.dailyLogs.forEach((log) => {
        if (log && typeof log.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.date)) {
          store.put({
            date: log.date,
            schemaVersion: EXPORT_SCHEMA_VERSION,
            entries: Array.isArray(log.entries) ? log.entries : [],
            updatedAt: log.updatedAt || new Date().toISOString()
          });
        }
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  return true;
}

// ================= CSV REPORT EXPORT =================

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function generateHistoryCSV() {
  const [settings, dailyLogs] = await Promise.all([loadSettings(), loadAllDayLogs()]);
  const header = [
    'Date',
    'Section',
    'Food',
    'Quantity',
    'Unit',
    'Calories (kcal)',
    'Protein (g)',
    'Carbs (g)',
    'Fat (g)',
    'Fibre (g)'
  ];
  const rows = [header];

  // Chronological order for spreadsheet readability
  const sorted = [...dailyLogs].sort((a, b) => (a.date > b.date ? 1 : -1));

  for (const log of sorted) {
    const summary = calculateDailySummary(log, settings);

    if (summary.fixedBase.enabled) {
      for (const item of summary.fixedBase.items) {
        rows.push([
          log.date,
          'Fixed Daily Base',
          item.name,
          item.qty,
          item.unit,
          item.macros.calories,
          item.macros.protein,
          item.macros.carbs,
          item.macros.fat,
          item.macros.fibre
        ]);
      }
    }

    for (const entry of log.entries || []) {
      const food = FOODS_BY_ID[entry.foodId];
      if (!food) continue;
      const calc = calculateFoodNutrition(food, entry.qty, settings);
      rows.push([
        log.date,
        entry.dish === 'dish1' ? 'Dish 1 (Protein)' : 'Dish 2 (Flexible)',
        food.name,
        entry.qty,
        food.unit,
        calc.calories,
        calc.protein,
        calc.carbs,
        calc.fat,
        calc.fibre
      ]);
    }

    const metaNote = `Target: ${summary.target} kcal` + (log.waterMl ? ` | Water: ${log.waterMl} ml` : '') + (log.weightKg ? ` | Weight: ${log.weightKg} kg` : '');
    rows.push([
      log.date,
      'DAILY TOTAL',
      metaNote,
      '',
      '',
      summary.totals.calories,
      summary.totals.protein,
      summary.totals.carbs,
      summary.totals.fat,
      summary.totals.fibre
    ]);
  }

  return rows.map((r) => r.map(csvEscape).join(',')).join('\n');
}


// ================= PRIVATE GITHUB GIST SYNC (PER-DATE MERGE) =================

const GH_SYNC_KEY = 'dietSkillGithubSync';
const GH_GIST_FILENAME = 'diet-skill-data.json';

export function loadGithubSyncConfig() {
  try {
    const raw = localStorage.getItem(GH_SYNC_KEY);
    if (!raw) return { token: '', gistId: '', autoSync: true, lastSyncedAt: null };
    const parsed = JSON.parse(raw);
    return {
      token: String(parsed.token || '').trim(),
      gistId: String(parsed.gistId || '').trim(),
      autoSync: parsed.autoSync !== false,
      lastSyncedAt: parsed.lastSyncedAt || null
    };
  } catch (_) {
    return { token: '', gistId: '', autoSync: true, lastSyncedAt: null };
  }
}

export function saveGithubSyncConfig(cfg) {
  const clean = {
    token: String(cfg.token || '').trim(),
    gistId: String(cfg.gistId || '').trim(),
    autoSync: cfg.autoSync !== false,
    lastSyncedAt: cfg.lastSyncedAt || null
  };
  try {
    localStorage.setItem(GH_SYNC_KEY, JSON.stringify(clean));
  } catch (_) {}
  return clean;
}

export function clearGithubSyncConfig() {
  try {
    localStorage.removeItem(GH_SYNC_KEY);
  } catch (_) {}
}

/**
 * Merge local and remote Diet Skill snapshots day-by-day using updatedAt timestamps
 * so logging on iPhone and laptop for different days never overwrites each other.
 */
export function mergeSnapshots(localData, remoteData) {
  if (!remoteData || typeof remoteData !== 'object') return localData;
  if (!localData || typeof localData !== 'object') return remoteData;

  const pickNewer = (a, b) => {
    const ta = a && a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const tb = b && b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return tb > ta ? b : a;
  };

  // Merge dailyLogs keyed by YYYY-MM-DD
  const logMap = new Map();
  for (const log of (remoteData.dailyLogs || [])) {
    if (log && log.date) logMap.set(log.date, log);
  }
  for (const log of (localData.dailyLogs || [])) {
    if (!log || !log.date) continue;
    const existing = logMap.get(log.date);
    logMap.set(log.date, existing ? pickNewer(existing, log) : log);
  }

  // Merge custom recipes by id
  const recMap = new Map();
  for (const r of (remoteData.recipes || [])) {
    if (r && r.id) recMap.set(r.id, r);
  }
  for (const r of (localData.recipes || [])) {
    if (!r || !r.id) continue;
    const existing = recMap.get(r.id);
    recMap.set(r.id, existing ? pickNewer(existing, r) : r);
  }

  const mergedSettings = pickNewer(remoteData.settings || {}, localData.settings || {});
  const mergedPresets = { ...(remoteData.presets || {}), ...(localData.presets || {}) };

  return {
    app: 'Diet Skill',
    version: '1.2.0',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: mergedSettings,
    presets: mergedPresets,
    recipes: Array.from(recMap.values()),
    dailyLogs: Array.from(logMap.values()).sort((a, b) => (a.date < b.date ? 1 : -1))
  };
}

export async function syncWithGithubGist(overrideConfig = null) {
  const cfg = overrideConfig ? saveGithubSyncConfig(overrideConfig) : loadGithubSyncConfig();
  if (!cfg.token) {
    throw new Error('Please enter your GitHub Personal Access Token first.');
  }
  if (!navigator.onLine) {
    throw new Error('You are currently offline. Local changes are safe and will sync when online.');
  }

  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };

  const localSnapshot = await exportAllDataJSON();

  // Case A: First device — auto-create a new Secret (private) Gist
  if (!cfg.gistId) {
    const createRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        description: 'Diet Skill — Private Personal Nutrition Sync Backup',
        public: false,
        files: {
          [GH_GIST_FILENAME]: { content: JSON.stringify(localSnapshot, null, 2) }
        }
      })
    });
    if (!createRes.ok) {
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(errBody.message || `GitHub error (${createRes.status}). Check token gist permission.`);
    }
    const created = await createRes.json();
    const updatedCfg = saveGithubSyncConfig({
      ...cfg,
      gistId: created.id,
      lastSyncedAt: new Date().toISOString()
    });
    return { config: updatedCfg, created: true, merged: localSnapshot };
  }

  // Case B: Existing Private Gist — pull, merge day-by-day, save locally, push merged snapshot
  const getRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
    method: 'GET',
    headers
  });
  if (!getRes.ok) {
    const errBody = await getRes.json().catch(() => ({}));
    throw new Error(errBody.message || `Could not read Gist (${getRes.status}). Check Gist ID and token.`);
  }
  const gist = await getRes.json();
  const remoteFile = gist.files && gist.files[GH_GIST_FILENAME];
  let merged = localSnapshot;

  if (remoteFile && remoteFile.content) {
    try {
      const remoteData = JSON.parse(remoteFile.content);
      merged = mergeSnapshots(localSnapshot, remoteData);
      await importAllDataJSON(merged);
    } catch (_) {
      merged = localSnapshot;
    }
  }

  const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      files: {
        [GH_GIST_FILENAME]: { content: JSON.stringify(merged, null, 2) }
      }
    })
  });
  if (!patchRes.ok) {
    const errBody = await patchRes.json().catch(() => ({}));
    throw new Error(errBody.message || `Could not save to Gist (${patchRes.status}).`);
  }

  const updatedCfg = saveGithubSyncConfig({
    ...cfg,
    lastSyncedAt: new Date().toISOString()
  });
  return { config: updatedCfg, created: false, merged };
}
