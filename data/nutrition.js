/**
 * Diet Skill V1.0 — Central Nutrition Calculation Engine
 *
 * Single source of truth for all calorie and macronutrient math across
 * Dashboard, Dish 1, Dish 2, Recipes, Settings, and History/Insights.
 */

import { FOODS_BY_ID } from './foods.js';
import { DEFAULT_SETTINGS, FIXED_BASE_META } from './presets.js';

export function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

export function round0(n) {
  return Math.round(Number(n) || 0);
}

export function emptyMacros() {
  return { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
}

export function addMacros(a, b) {
  return {
    calories: round1((a.calories || 0) + (b.calories || 0)),
    protein: round1((a.protein || 0) + (b.protein || 0)),
    carbs: round1((a.carbs || 0) + (b.carbs || 0)),
    fat: round1((a.fat || 0) + (b.fat || 0)),
    fibre: round1((a.fibre || 0) + (b.fibre || 0))
  };
}

/**
 * Resolve effective preset quantity for a food (user override or built-in default).
 */
export function getEffectivePresetQty(foodId, userPresets = {}) {
  const food = FOODS_BY_ID[foodId];
  if (!food) return 0;
  const custom = userPresets && userPresets[foodId];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
    return custom;
  }
  return food.defaultQty;
}

/**
 * Central single-food nutrition calculator.
 * Handles:
 *  - per_100g foods (raw meat, prawns, dry dal, dry rice, vegetables, fruits, nuts, dairy)
 *  - bone-in chicken leg yield adjustment (qty * chickenEdibleYield -> edible g -> per_100g)
 *  - per_unit foods (whole eggs)
 */
export function calculateFoodNutrition(foodOrId, quantity, settings = DEFAULT_SETTINGS) {
  const food = typeof foodOrId === 'string' ? FOODS_BY_ID[foodOrId] : foodOrId;
  const qty = Math.max(0, Number(quantity) || 0);
  if (!food || qty === 0) {
    return {
      ...emptyMacros(),
      rawQty: qty,
      edibleQty: 0,
      yieldApplied: null
    };
  }

  const ref = food.nutrition;
  let factor = 0;
  let edibleQty = qty;
  let yieldApplied = null;

  if (food.basisType === 'per_unit') {
    factor = qty;
    edibleQty = qty * (food.gramsPerUnit || 50);
  } else {
    if (food.isBoneInChicken) {
      const yieldPct =
        settings && typeof settings.chickenEdibleYield === 'number'
          ? Math.min(1, Math.max(0.2, settings.chickenEdibleYield))
          : (food.defaultEdibleYield || 0.65);
      edibleQty = round1(qty * yieldPct);
      yieldApplied = yieldPct;
      factor = edibleQty / 100;
    } else {
      edibleQty = qty;
      factor = qty / 100;
    }
  }

  return {
    calories: round1(ref.calories * factor),
    protein: round1(ref.protein * factor),
    carbs: round1(ref.carbs * factor),
    fat: round1(ref.fat * factor),
    fibre: round1(ref.fibre * factor),
    rawQty: qty,
    edibleQty,
    yieldApplied
  };
}

/**
 * Calculate Fixed Daily Food Base breakdown & totals.
 * Always counted exactly once per day when enabled.
 */
export function calculateFixedBase(settings = DEFAULT_SETTINGS, dayOilTbsp = null, dayOverrides = null) {
  const fb = (settings && settings.fixedBase) || DEFAULT_SETTINGS.fixedBase;
  if (fb.enabled === false) {
    return { items: [], totals: emptyMacros(), enabled: false, oilTbsp: 0, oilMl: 0 };
  }

  const ov = (dayOverrides && typeof dayOverrides === 'object') ? dayOverrides : {};
  let oilMl;
  if (typeof ov.sunflowerOilMl === 'number' && Number.isFinite(ov.sunflowerOilMl) && ov.sunflowerOilMl >= 0) {
    oilMl = round1(ov.sunflowerOilMl);
  } else if (typeof dayOilTbsp === 'number' && Number.isFinite(dayOilTbsp) && dayOilTbsp >= 0) {
    oilMl = round1(dayOilTbsp * 15);
  } else {
    oilMl = Math.max(0, Number(fb.sunflowerOilMl ?? 30));
  }
  const oilTbsp = round1(oilMl / 15);
  const curdG = typeof ov.curdGrams === 'number' && Number.isFinite(ov.curdGrams) && ov.curdGrams >= 0 ? round1(ov.curdGrams) : Math.max(0, Number(fb.curdGrams ?? 100));
  const masalaKcal = typeof ov.masalaKcal === 'number' && Number.isFinite(ov.masalaKcal) && ov.masalaKcal >= 0 ? round1(ov.masalaKcal) : Math.max(0, Number(fb.masalaKcal ?? 100));
  const chutneyG = typeof ov.chutneyGrams === 'number' && Number.isFinite(ov.chutneyGrams) && ov.chutneyGrams >= 0 ? round1(ov.chutneyGrams) : Math.max(0, Number(fb.chutneyGrams ?? 20));

  const scale = (per100, qty) => ({
    calories: round1((per100.calories * qty) / 100),
    protein: round1((per100.protein * qty) / 100),
    carbs: round1((per100.carbs * qty) / 100),
    fat: round1((per100.fat * qty) / 100),
    fibre: round1((per100.fibre * qty) / 100)
  });

  const items = [
    {
      ...FIXED_BASE_META.sunflowerOil,
      qty: oilMl,
      displayQty: `${oilTbsp} tbsp (${oilMl} ml)`,
      macros: scale(FIXED_BASE_META.sunflowerOil.per100, oilMl)
    },
    {
      ...FIXED_BASE_META.curd,
      qty: curdG,
      displayQty: `${curdG} g`,
      macros: scale(FIXED_BASE_META.curd.per100, curdG)
    },
    {
      ...FIXED_BASE_META.masala,
      qty: masalaKcal,
      displayQty: `${masalaKcal} kcal allowance`,
      macros: scale(FIXED_BASE_META.masala.per100, masalaKcal)
    },
    {
      ...FIXED_BASE_META.chutney,
      qty: chutneyG,
      displayQty: `${chutneyG} g`,
      macros: scale(FIXED_BASE_META.chutney.per100, chutneyG)
    }
  ];

  const totals = items.reduce((acc, item) => addMacros(acc, item.macros), emptyMacros());
  return { items, totals, enabled: true, oilTbsp, oilMl };
}

/**
 * Calculate totals for a list of logged meal entries (e.g. Dish 1 or Dish 2).
 */
export function calculateEntriesTotals(entries = [], settings = DEFAULT_SETTINGS) {
  return entries.reduce((acc, entry) => {
    const calc = calculateFoodNutrition(entry.foodId, entry.qty, settings);
    return addMacros(acc, calc);
  }, emptyMacros());
}

/**
 * Calculate full daily summary combining Fixed Base (once), Dish 1, and Dish 2.
 */
export function calculateDailySummary(dayLog, settings = DEFAULT_SETTINGS) {
  const entries = (dayLog && Array.isArray(dayLog.entries)) ? dayLog.entries : [];
  const dish1Entries = entries.filter((e) => e.dish === 'dish1');
  const dish2Entries = entries.filter((e) => e.dish !== 'dish1');

  const dayOilTbsp = dayLog && typeof dayLog.oilTbsp === 'number' ? dayLog.oilTbsp : null;
  const dayOverrides = dayLog && dayLog.fixedBaseOverrides ? dayLog.fixedBaseOverrides : null;
  const fixedBase = calculateFixedBase(settings, dayOilTbsp, dayOverrides);
  const dish1Totals = calculateEntriesTotals(dish1Entries, settings);
  const dish2Totals = calculateEntriesTotals(dish2Entries, settings);

  const combined = addMacros(addMacros(fixedBase.totals, dish1Totals), dish2Totals);
  const target = Math.max(500, Number(settings?.dailyCalorieTarget ?? 1500));
  const proteinTarget = Math.max(10, Number(settings?.proteinTargetGrams ?? 100));
  const fibreTarget = Math.max(5, Number(settings?.fibreTargetGrams ?? 25));
  const remaining = round1(target - combined.calories);
  const progressPct = Math.min(100, Math.max(0, round1((combined.calories / target) * 100)));
  const proteinPct = Math.min(100, Math.max(0, round1((combined.protein / proteinTarget) * 100)));
  const fibrePct = Math.min(100, Math.max(0, round1((combined.fibre / fibreTarget) * 100)));

  return {
    fixedBase,
    dish1: { entries: dish1Entries, totals: dish1Totals },
    dish2: { entries: dish2Entries, totals: dish2Totals },
    totals: combined,
    target,
    proteinTarget,
    fibreTarget,
    proteinPct,
    fibrePct,
    remaining,
    isOverTarget: combined.calories > target,
    progressPct
  };
}

/**
 * Calculate nutrition for a recipe (never includes fixed base to prevent double counting).
 */
export function calculateRecipeNutrition(recipe, settings = DEFAULT_SETTINGS) {
  const items = (recipe && Array.isArray(recipe.items)) ? recipe.items : [];
  const enriched = items
    .map((item) => {
      const food = FOODS_BY_ID[item.foodId];
      if (!food) return null;
      return {
        ...item,
        food,
        macros: calculateFoodNutrition(food, item.qty, settings)
      };
    })
    .filter(Boolean);

  const totals = enriched.reduce((acc, it) => addMacros(acc, it.macros), emptyMacros());
  return { items: enriched, totals };
}

/**
 * Calculate averages across an array of daily log records (for History & Insights).
 */
export function calculatePeriodAverages(dayLogs = [], settings = DEFAULT_SETTINGS) {
  if (!dayLogs.length) {
    return {
      daysCount: 0,
      avgCalories: 0,
      avgProtein: 0,
      avgCarbs: 0,
      avgFat: 0,
      avgFibre: 0
    };
  }
  const sum = dayLogs.reduce((acc, log) => {
    const summary = calculateDailySummary(log, settings);
    return addMacros(acc, summary.totals);
  }, emptyMacros());

  const n = dayLogs.length;
  const weights = dayLogs.map((l) => l.weightKg).filter((w) => typeof w === 'number' && Number.isFinite(w) && w > 0);
  const avgWeightKg = weights.length ? round1(weights.reduce((a, b) => a + b, 0) / weights.length) : null;
  return {
    daysCount: n,
    avgCalories: round0(sum.calories / n),
    avgProtein: round1(sum.protein / n),
    avgCarbs: round1(sum.carbs / n),
    avgFat: round1(sum.fat / n),
    avgFibre: round1(sum.fibre / n),
    avgWeightKg
  };
}

/**
 * Format local YYYY-MM-DD date string safely (uses local device timezone, never UTC ISO slice).
 */
export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Check if Dish 2 currently has at least one vegetable logged (for Basmati Rice rule).
 */
export function hasVegetableInDish(entries = [], dish = 'dish2') {
  return entries.some((entry) => {
    if (entry.dish !== dish) return false;
    const food = FOODS_BY_ID[entry.foodId];
    return food && food.category === 'vegetables';
  });
}
