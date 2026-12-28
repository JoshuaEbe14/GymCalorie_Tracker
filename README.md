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


## 3D Anatomy Viewer (Male & Female + Commercial Pack Drop-In)

EvidFit renders a real-time Three.js **Fresnel Hologram Shader** (translucent glowing blue outer silhouette + dark charcoal unselected muscles + glowing neon-emerald primary & cyan secondary muscles) plus a lightweight **2D Male/Female SVG fallback** (`2D Lite` toggle).

- **Automatic Sex Routing:** Automatically loads the Female anatomy view whenever `profile.sex === 'FEMALE'` (and Male for `'MALE'`), with an in-viewer `Male / Female` switcher and `Hologram / X-Ray` look toggle.
- **Commercial Male & Female GLB Pack Drop-In (Zero Code Changes):** Out of the box, EvidFit bundles Z-Anatomy (`public/models/muscular.glb`) with smooth anatomical female proportion morphing. If you purchase a commercial Male & Female GLB muscle pack (such as the CGTrader/TurboSquid 43-exercise male + female GLB pack), simply drop the GLB files at:
  - `public/models/male/muscular.glb`
  - `public/models/female/muscular.glb`
  EvidFit automatically detects and loads them, maps both Latin Z-Anatomy names and 20-group commercial pack muscle names through one shared mapper (`src/domain/anatomyMapper.ts`), and plays embedded GLTF animations if present.
