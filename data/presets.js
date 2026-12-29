/**
 * Diet Skill V1.0 — Default Settings, Fixed Daily Base & Built-In Recipes
 */

export const DEFAULT_SETTINGS = {
  schemaVersion: 1,
  dailyCalorieTarget: 1500,
  proteinTargetGrams: 100,
  fibreTargetGrams: 25,
  theme: 'system',
  chickenEdibleYield: 0.65, // 65% edible raw meat on bone-in skinless chicken legs
  showMacroPercentages: true,
  showFibreProminent: true,
  riceDefaultVegId: 'green-beans', // Default vegetable paired when tapping Basmati Rice
  fixedBase: {
    enabled: true,
    sunflowerOilMl: 30,       // 2 tbsp / 30 ml -> 240 kcal
    curdGrams: 100,           // 100 g regular curd -> 61 kcal
    masalaKcal: 100,          // Fixed masala & cooking spices allowance -> 100 kcal
    chutneyGrams: 20          // 20 g coriander-mint chutney -> 9 kcal
  }
};

/**
 * Reference nutrition basis for fixed daily base items
 * Total with defaults: 240 + 61 + 100 + 9 = 410 kcal
 */
export const FIXED_BASE_META = {
  sunflowerOil: {
    id: 'fixed-sunflower-oil',
    name: 'Sunflower Oil',
    image: 'assets/images/sunflower-oil.jpg',
    unit: 'ml',
    per100: { calories: 800, protein: 0.0, carbs: 0.0, fat: 90.7, fibre: 0.0 },
    desc: '2 tbsp / 30 ml daily cooking oil'
  },
  curd: {
    id: 'fixed-curd',
    name: 'Regular Curd',
    image: 'assets/images/regular-curd.jpg',
    unit: 'g',
    per100: { calories: 61, protein: 3.5, carbs: 4.7, fat: 3.3, fibre: 0.0 },
    desc: 'Plain whole-milk dahi'
  },
  masala: {
    id: 'fixed-masala',
    name: 'Masala Allowance',
    image: 'assets/images/ginger.jpg',
    unit: 'kcal',
    // Per 100 kcal allowance of mixed Indian spices/aromatics
    per100: { calories: 100, protein: 3.0, carbs: 14.0, fat: 3.5, fibre: 4.0 },
    desc: 'Fixed daily spice & tempering allowance'
  },
  chutney: {
    id: 'fixed-chutney',
    name: 'Coriander-Mint Chutney',
    image: 'assets/images/coriander-mint-chutney.jpg',
    unit: 'g',
    per100: { calories: 45, protein: 1.8, carbs: 7.5, fat: 0.8, fibre: 2.5 },
    desc: '20 g standard homemade preset'
  }
};

/**
 * Built-in recipes & balanced meal combinations (Part 11)
 * Note: Fixed daily base is never included inside recipes so it is never double-counted.
 */
export const DEFAULT_RECIPES = [
  {
    id: 'recipe-chicken-veg',
    name: 'Chicken Leg + Vegetables',
    dish: 'dish1',
    description: 'Bone-in skinless chicken legs (65% yield) with capsicum & onion.',
    isBuiltIn: true,
    items: [
      { foodId: 'chicken-leg', qty: 500 },
      { foodId: 'capsicum', qty: 120 },
      { foodId: 'onion', qty: 100 }
    ]
  },
  {
    id: 'recipe-chicken-spinach',
    name: 'Chicken Breast + Spinach',
    dish: 'dish1',
    description: 'Lean chicken breast cooked with fresh palak and tomatoes.',
    isBuiltIn: true,
    items: [
      { foodId: 'chicken-breast', qty: 250 },
      { foodId: 'spinach', qty: 150 },
      { foodId: 'tomatoes', qty: 120 }
    ]
  },
  {
    id: 'recipe-prawns-veg',
    name: 'Prawns + Vegetables',
    dish: 'dish1',
    description: 'Peeled raw prawns sautéed with broccoli and capsicum.',
    isBuiltIn: true,
    items: [
      { foodId: 'prawns', qty: 200 },
      { foodId: 'broccoli', qty: 150 },
      { foodId: 'capsicum', qty: 120 }
    ]
  },
  {
    id: 'recipe-rohu-veg',
    name: 'Rohu Fish + Vegetables',
    dish: 'dish1',
    description: 'Fresh Rohu fish curry with brinjal and tomatoes.',
    isBuiltIn: true,
    items: [
      { foodId: 'rohu-fish', qty: 250 },
      { foodId: 'brinjal', qty: 150 },
      { foodId: 'tomatoes', qty: 120 }
    ]
  },
  {
    id: 'recipe-dal-rice-veg',
    name: 'Dal + Rice + Vegetables',
    dish: 'dish2',
    description: 'Yellow moong dal paired with basmati rice and green beans.',
    isBuiltIn: true,
    items: [
      { foodId: 'moong-dal-yellow', qty: 70 },
      { foodId: 'basmati-rice', qty: 60 },
      { foodId: 'green-beans', qty: 150 }
    ]
  },
  {
    id: 'recipe-dal-potato-veg',
    name: 'Dal + Potatoes + Vegetables',
    dish: 'dish2',
    description: 'Toor dal with regular potatoes and cauliflower sabzi.',
    isBuiltIn: true,
    items: [
      { foodId: 'toor-dal', qty: 70 },
      { foodId: 'potatoes', qty: 200 },
      { foodId: 'cauliflower', qty: 150 }
    ]
  },
  {
    id: 'recipe-soya-veg',
    name: 'Soya Chunks + Vegetables',
    dish: 'dish1',
    description: 'High-protein dry soya chunks with cabbage and tomatoes.',
    isBuiltIn: true,
    items: [
      { foodId: 'soya-chunks', qty: 50 },
      { foodId: 'cabbage', qty: 150 },
      { foodId: 'tomatoes', qty: 120 }
    ]
  },
  {
    id: 'recipe-eggs-veg',
    name: 'Eggs + Vegetables',
    dish: 'dish1',
    description: '4 whole eggs with mushrooms, spinach, and onion.',
    isBuiltIn: true,
    items: [
      { foodId: 'eggs', qty: 4 },
      { foodId: 'mushrooms', qty: 150 },
      { foodId: 'spinach', qty: 150 }
    ]
  }
];
