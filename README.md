# Diet Skill (Version 1.0)

**Diet Skill** is a static, offline-first Progressive Web App (PWA) for personal nutrition tracking. Built with zero backend, zero accounts, zero paid APIs, and zero mandatory build tools, it lets you tap food photographs to log sensible preset portions and automatically calculates daily **calories, protein, carbohydrates, fat, and fibre**.

---

## Key Features

- **One-Tap Preset Food Selection**: Tap any of the 53 locally stored food photographs to add its recommended portion immediately. Tapping again increments the portion (never silently overwrites), with one-tap **Undo**.
- **Two-Dish Daily Structure**:
  - **Fixed Daily Base (~410 kcal default)**: Automatically includes Sunflower Oil (30 ml / 240 kcal), Regular Curd (100 g / 61 kcal), Masala Allowance (100 kcal), and Coriander-Mint Chutney (20 g / 9 kcal) — counted exactly once per day and editable in Settings.
  - **Dish 1 — Protein Preparation**: Bone-in skinless Chicken Leg (with configurable **65% edible meat yield** so 500 g raw bone-in calculates as 325 g edible meat), Chicken Breast, Rohu Fish, Peeled Prawns (no shell adjustment), Whole Eggs, Soya Chunks, plus vegetables.
  - **Dish 2 — Flexible Meal**: 12 dry dals/pulses, Basmati Rice (enforced rule: never added standalone — automatically paired with a vegetable), Rava/Suji, Regular Potatoes, vegetables, fruits, seeds, and nuts.
- **Recipes & Custom Combinations**: 8 built-in balanced meal combinations plus a custom recipe builder.
- **History & Weekly Insights**: Local date-keyed daily logs preserved across days, 7-day averages (calories, protein, fibre), and side-by-side day comparison.
- **100% Local & Offline**: Versioned IndexedDB storage (`DietSkillDB`), Service Worker caching of all app shell files and all 54 local compressed food images (~858 KB total), JSON backup/restore, and CSV export.
- **Strictly Excluded in V1.0**: No AI models, no AI APIs, no cloud database, no mandatory accounts, no subscriptions.

---

## Project Structure

```text
diet-skill/
├── index.html          # Semantic mobile-first HTML5 shell (iPhone 16 Pro safe-area)
├── styles.css          # Warm off-white & deep forest green minimal UI
├── app.js              # Main ES module controller
├── db.js               # Versioned IndexedDB storage, JSON backup/restore, CSV export
├── manifest.json       # PWA Web App Manifest
├── service-worker.js   # Offline-first cache versioning & update notification
├── README.md           # Deployment, PWA install, offline & QA documentation
├── data/
│   ├── foods.js        # All 53 foods with USDA / IFCT 2017 reference values
│   ├── presets.js      # Default settings, fixed daily base & built-in recipes
│   └── nutrition.js    # Single central nutrition calculation engine
└── assets/
    ├── images/         # 54 compressed local food JPEGs + fallback.svg
    └── icons/          # icon-192.png, icon-512.png, apple-touch-icon.png, favicon-32.png
```

---

## Deploying to Free Cloudflare Pages (No Build Step Required)

### Option A: Direct Drag-and-Drop Upload (Fastest for Beginners)
1. Unzip `diet-skill.zip` on your computer so you have the `diet-skill/` folder.
2. Sign in to the free **Cloudflare Dashboard** (`dash.cloudflare.com`).
3. Go to **Workers & Pages** → **Create** → **Pages** → **Upload assets**.
4. Name your project (for example, `diet-skill`) and click **Create project**.
5. Drag and drop the `diet-skill/` folder onto the upload area and click **Deploy site**.
6. Cloudflare gives you a free HTTPS address (e.g. `https://diet-skill.pages.dev`).

### Option B: Connect a GitHub Repository (Recommended for Easy Updates)
1. Create a free GitHub repository and upload all files inside `diet-skill/` to the repository root.
2. In **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select your repository.
4. Set **Framework preset** to `None`, **Build command** to *(leave blank)*, and **Build output directory** to `/` (or `diet-skill` if kept in a subfolder).
5. Click **Save and Deploy**.

### Updating the Website Later
- When you modify code or nutrition data, increment `CACHE_VERSION` (e.g. `diet-skill-v1.0.1`) at the top of `service-worker.js`.
- Re-upload to Cloudflare Pages or push to GitHub.
- Open the app on your iPhone: an **"Update"** banner will appear at the top. Tapping **Update** refreshes the app while preserving all IndexedDB history, presets, and custom recipes.

---

## Installing as an App on iPhone (iPhone 16 Pro)

- **Safari on iPhone**:
  1. Open your `*.pages.dev` URL in Safari.
  2. Wait until the top-right status badge changes to **Offline Ready**.
  3. Tap the **Share** button (square with upward arrow) at the bottom.
  4. Scroll down and tap **Add to Home Screen**, then tap **Add**.
- **Google Chrome on iPhone**:
  1. Open your `*.pages.dev` URL in Chrome.
  2. Wait until the top-right badge shows **Offline Ready**.
  3. Tap the **Share** icon in the address bar and choose **Add to Home Screen** (note: iOS browser menu availability can vary by iOS/Chrome version).

> **Important iOS Storage Note**: On iPhone, Safari and Chrome both use WebKit and keep **separate** local storage. They do not share IndexedDB data with each other. Use **Settings → Export JSON Backup** and **Import JSON Backup** if you ever move between browsers or devices.

---

## Using Offline & Backing Up Data

1. Load the app once over HTTPS while online until the badge reads **Offline Ready**.
2. All 54 food photographs, scripts, and nutrition data are now cached locally on your device.
3. You can turn on Airplane Mode and open Diet Skill from your Home Screen normally.
4. Periodically tap **Settings → Export JSON Backup** to save a full copy of your daily logs, custom presets, recipes, and settings (or **Export CSV Report** to open your logs in Excel / Google Sheets / Apple Numbers).

---

## Nutrition Data Sources & Disclaimers

- Primary reference sources: **USDA FoodData Central** (raw poultry, fish/prawns, eggs, vegetables, fruits, nuts, seeds, dairy) and **ICMR-NIN Indian Food Composition Tables (IFCT 2017)** (Indian dals, pulses, Rohu fish).
- All nutrition figures are reference estimates and can vary by variety, brand, moisture content, and cooking method.
- **Chicken Leg Bone Adjustment**: Bone-in skinless chicken legs default to **65% edible meat yield** (`500 g × 65% = 325 g raw edible dark meat`). You can adjust this percentage anytime in **Settings**.

---

## Known Limitations (Version 1.0)

- **Local-only storage**: Data is stored strictly in IndexedDB on the current browser/device; clearing browser website data deletes local logs unless you keep a JSON backup.
- **Safari vs. Chrome isolation on iOS**: Home Screen PWAs launched from Safari and tabs in iPhone Chrome do not share IndexedDB storage.
- **Service Worker requires HTTPS (or `localhost`)**: Opening `index.html` directly via `file://` will block ES modules and Service Worker registration. Always test via a local HTTP server (e.g. `python3 -m http.server 8080`) or Cloudflare Pages HTTPS.
- **No physical iPhone hardware test in build sandbox**: Nutrition calculations, database completeness, JSON/CSV logic, and static asset integrity were verified programmatically in Node.js; Safari/Chrome touch & Add-to-Home-Screen behavior should be verified directly on your iPhone 16 Pro after deploying to Cloudflare Pages...
