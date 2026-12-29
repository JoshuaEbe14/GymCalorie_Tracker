# EvidFit — Evidence-Based Fitness, Nutrition & AI Coach App

EvidFit is a cross-platform, offline-first fitness and nutrition tracking app implementing the architecture in [fitness_app_architecture.md](./fitness_app_architecture.md). It runs seamlessly:

1. **In any Web Browser** (desktop & mobile)
2. **As a Standalone Installable App on iPhone & Android via PWA** (Add to Home Screen, offline service worker, safe-area insets)
3. **As Native iOS & Android Apps via Capacitor** (`ios/` for Xcode / App Store and `android/` for Android Studio / Google Play)

## Architecture Highlights

- **Hexagonal / Ports & Adapters (`src/domain/`, `src/ports/`, `src/adapters/`, `src/services/`):**
  - Pure zero-I/O domain engine with 20 automated unit & safety tests (`npm test`).
  - Versioned `EvidenceRegistry` (`BM-1..8`, `JT-1..17`, `JD-1..14`, `MH-1..4`) powering the zero-LLM **"Why?"** button and clickable source citations.
  - Append-only `DecisionRecord` audit trail for every nutrition check-in, diet break, recovery trim, or exercise swap.
- **Evidence-Based Nutrition & Safety:**
  - Ethnicity-adjusted BMI (`STANDARD` / `ASIAN` NICE NG246), WHtR, U.S. Navy tape BF% vs DEXA/InBody confidence hierarchy, and 7-phenotype Body Type assessment.
  - 14-day EWMA smoothed trend weight (`ignoreWaterShift` toggle) + adaptive TDEE expenditure back-solver (never auto-adds noisy smartwatch calories, MH-1).
  - Free barcode scanning forever (verified local DB + Open Food Facts fallback), verified search badges, MH-2 compliant AI Photo Meal Decomposer (+cooking oil/sauce prompt), fraction/percent/grams portion picker, and total-cooked-weight batch recipes.
  - `SafetyGuard` (under-18 & pregnancy maintenance lock, max 1%/wk loss cap, sustainable BF% floors) + `SaferMode` (redacts calorie numbers & streaks at both UI and AI tool boundaries).
- **Hypertrophy Training & Recovery:**
  - Mandatory injury pre-screen gate, Jeff Nippard split library (Standard, Minimalist `<45m`, Return Ramp), JT-1 hard-set muscle counting, multi-gym profiles, concurrent sport adjustments (JT-17), instant machine swaps, distinct warm-up/working rest timers, and 30-second post-workout pain/RPE review.
- **Domain-Driven AI Coach & Permanent Memory:**
  - Fixed clinician-reviewed safety templates for ED, acute injury, medical diagnosis, and PED queries.
  - Deterministic Rule ID resolution + numeric grounding validation + interactive `ActionCard` confirmation.
  - Account-bound `CoachMemoryEntry` storage, JSON/CSV archive export, and optional Node sync server (`server/index.ts`).

## Quick Start (Web Browser)

```bash
npm install
npm test        # Run all 20 domain & AI safety unit tests
npm run dev     # Start dev server at http://localhost:5173
```

Optional local Cloud Sync API server:

```bash
npm run server  # Starts REST sync API at http://localhost:8787
```

## Install on iPhone & Android

### Option A: Instant Standalone App (PWA — Zero Store Review)
1. Deploy `dist/` (built with `npm run build`) to HTTPS hosting (e.g., Vercel, Netlify, Firebase Hosting, Cloudflare Pages).
2. **iPhone (Safari):** Open the URL → tap **Share** → **Add to Home Screen**.
3. **Android (Chrome):** Open the URL → tap **Install App** banner or menu → **Add to Home screen**.

### Option B: Native iOS & Android App Store Builds (Capacitor)
The native `android/` Capacitor project is already generated and synced with all 6 native plugins (`@capacitor/app`, `haptics`, `keyboard`, `local-notifications`, `preferences`, `status-bar`), and `capacitor.config.ts` is pre-configured for both iOS and Android.

```bash
# Open native Android project in Android Studio
npm run cap:android

# Initialize and open native iPhone project in Xcode (requires Xcode + CocoaPods)
brew install cocoapods
npx cap add ios
npm run cap:ios
```


## Colour Themes

The app is dark by default and each tab group has its own two-colour theme, with the dark colour carrying the page and the lighter one used as the accent:

| Tabs | Theme |
|------|-------|
| Workout | Navy + neon cyan |
| Diary | Beige cream + black |
| Today, Trends, Reports, Coach, Settings | Navy + baby blue |

- **Where the colours live:** `src/styles/tokens.css`. `App.tsx` sets `data-section` on `<html>` from the active tab and the matching `:root[data-section=…]` block swaps the tokens, so components only ever use `var(--bg)`, `var(--surface)`, `var(--brand)` and so on. The dark panels around the 3D model use the `--hud-*` tokens.
- **3D model colours:** WebGL cannot read CSS variables, so the model's palette for each theme is in `src/components/sectionTheme.ts`. Muscle is neon cyan on Workout and pinkish red on Diary. Tests in `src/components/__tests__/views.test.ts` fail if the Workout card's accent and muscle tags drift from the model's colours, or if a theme's text stops meeting WCAG AA contrast on its dark surfaces.
- **Data colours stay put:** protein, carbs, fat and fibre, plus the success / warning colours, are the same on every tab so a macro never changes colour between screens.
- **Light mode:** still available from the sun/moon button and Settings → Color Scheme; each theme has a light variant in the same hues.

## 3D Anatomy Viewer

**Workout · 3D Muscles** renders a clickable anatomical muscle model (`src/components/MuscleHologram3D.tsx` + `muscleHologramEngine.ts`): dark muscle tissue with fibre striations and red/blue surface vessels inside a translucent wire-lattice body shell, with the targeted groups glowing in the tab theme's primary and secondary highlight colours (neon cyan for the main movers and violet for the muscles that assist, on the Workout tab).

- **Tap to inspect:** Tap any muscle to isolate its training group, see which anatomical muscles make up that group, and glide the camera in to frame it. Tap a different muscle and the camera moves there; tap empty space or `Zoom Out · Full Body` to pull back. Drag sideways to rotate (vertical swipes still scroll the page).
- **Male / Female:** Female proportions are applied in the vertex shader, so both sexes share one mesh. The view follows `profile.sex`, with an in-viewer `Male / Female` switcher and a `2D Lite` SVG fallback for devices without WebGL.
- **Model asset:** `public/models/anatomy_hologram.glb` (~1.6 MB, Draco) is generated from the bundled Z-Anatomy atlases (`muscular.glb`, `skeletal.glb`) by `node scripts/build-anatomy-hologram.mjs`. Re-run the script after changing which muscles are shown, the fibre layouts, the vessel paths or the skin shell. Atlas mesh names are mapped to training groups by `src/domain/anatomyMapper.ts`; the per-group muscle lists shown in the UI live in `src/domain/muscleAnatomy.ts`.
- **Licence:** The model is derived from Z-Anatomy / BodyParts3D (CC BY-SA); see `public/models/Z_ANATOMY_LICENSE.txt` and `ANATOMY_HOLOGRAM_NOTICE.txt`.

**Diary · 3D Body Composition Map** (`src/components/BodyCompositionMap.tsx`) uses the same model to show where the user's muscle and fat sit:

- **Muscle (default):** each arm, the trunk and each leg is lit by its lean mass from the latest InBody / DEXA scan's segmental lean analysis: pinkish red when inside the typical band, yellow below it and blue above it (arms 85–115 % of ideal, trunk and legs 90–110 %), brighter the more muscle it carries. Tap a segment on the model or its card to zoom in and see its lean mass, % of ideal, left-right balance and the weekly sets the training plan gives it.
- **No scan, or a scan without segments:** segments are estimated from height, weight, sex and body-fat %, marked `≈ / Estimated`, and not rated against a band (`src/domain/bodyComposition.ts`).
- **Fat:** subcutaneous depots are drawn as a warm layer on the skin and visceral fat as a glowing mass inside the abdomen, sized from the scan's visceral fat area (`analyzeBodyFatStorage` in `src/domain/nutritionQuality.ts`).

The older smooth-mannequin viewer (`ClinicalAnatomy3D.tsx`, `mannequin_male.glb` / `mannequin_female.glb`) is no longer used by any screen.
