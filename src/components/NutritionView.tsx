import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  ChefHat,
  Copy,
  Info,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Video,
  VideoOff,
  Zap,
} from 'lucide-react';
import { MealPhotoEstimatorAdapter, VerifiedFoodAdapter } from '../adapters/foodDataAdapter';
import { NativeBridge } from '../adapters/nativeBridge';
import { analyzeMuscleDistribution, latestBodyCompReport } from '../domain/bodyComposition';
import { NutritionPlanner } from '../domain/nutrition';
import {
  analyzeBodyFatStorage,
  categorizeDailyProteinsAndFats,
} from '../domain/nutritionQuality';
import { createSampleInBody770Report } from '../domain/reportEngine';
import type { FoodItem, MealSlot, PhotoEstimate, Portion, PortionKind } from '../domain/types';
import { useApp } from '../services/appStore';
import { BodyCompositionMap } from './BodyCompositionMap';
import { CircularRing, MacroTargetsCard, SmartwatchAutoStrip } from './EnergyRings';
import { ModalDialog } from './ModalDialog';

const MEAL_GROUPS: Array<{ slot: MealSlot; title: string }> = [
  { slot: 'BREAKFAST', title: 'Breakfast' },
  { slot: 'LUNCH', title: 'Lunch' },
  { slot: 'DINNER', title: 'Dinner' },
  { slot: 'SNACK', title: 'Snacks' },
];

export const NutritionView: React.FC = () => {
  const {
    state,
    todayIso,
    latestWeightKg,
    bfpEstimate,
    todayLogs,
    todayTotals,
    dedupedWearables,
    allFoods,
    logFood,
    quickAddFood,
    deleteFoodLog,
    copyYesterdayLogs,
    logSavedMeal,
    saveMealAsTemplate,
    consumePhotoQuota,
    addCustomFood,
    addBodyCompReport,
    notify,
  } = useApp();

  const qualityBreakdown = categorizeDailyProteinsAndFats(todayLogs);
  // Latest by scan date, not by when it was entered: an older scan can be added after a newer one
  const latestScan = latestBodyCompReport(state.bodyCompReports);
  const fatStorage = analyzeBodyFatStorage({
    latestReport: latestScan,
    fallbackWeightKg: latestWeightKg,
    fallbackBfPct: bfpEstimate.pct,
    sex: state.profile.sex,
    todayIso,
  });
  const muscleDistribution = analyzeMuscleDistribution({
    latestReport: latestScan,
    fallbackWeightKg: latestWeightKg,
    fallbackBfPct: bfpEstimate.pct,
    sex: state.profile.sex,
    heightCm: state.profile.heightCm,
    todayIso,
  });

  const safer = state.profile.saferModeEnabled;
  const targets = state.targets;
  const remKcal = Math.max(0, targets.kcal - todayTotals.kcal);
  const remProtein = Math.max(0, targets.proteinG - todayTotals.proteinG);

  const todayWatch = dedupedWearables.filter((s) => s.date === todayIso);
  const activeKcal = todayWatch.find((s) => s.type === 'ACTIVE_KCAL')?.value ?? 0;
  const bmrApprox = Math.round(targets.estimatedMaintenanceKcal * 0.72);
  const totalBurned = bmrApprox + activeKcal + Math.round(todayTotals.kcal * 0.1);

  // Clean Add Food Modal (Cronometer style — keeps the main Diary uncluttered!)
  const [addOpen, setAddOpen] = useState(false);
  const [mode, setMode] = useState<'SEARCH' | 'BARCODE' | 'PHOTO' | 'BATCH' | 'QUICK'>('SEARCH');
  const [mealSlot, setMealSlot] = useState<MealSlot>('DINNER');

  // Search & Portion
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodItem[]>(allFoods);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(allFoods[0] ?? null);
  const [portionKind, setPortionKind] = useState<PortionKind>('GRAMS');
  const [portionValue, setPortionValue] = useState<number>(150);
  const [servingLabel, setServingLabel] = useState<string>('');

  // Barcode & Live Camera Scanner
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeResult, setBarcodeResult] = useState<FoodItem | null>(null);
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Recent unique foods for 1-tap repeat logging
  const recentFoods = useMemo(() => {
    const seen = new Set<string>();
    const list: FoodItem[] = [];
    for (const log of [...state.foodLogs].reverse()) {
      if (seen.has(log.foodItemId)) continue;
      const match = allFoods.find((f) => f.id === log.foodItemId);
      if (match) {
        seen.add(log.foodItemId);
        list.push(match);
      }
      if (list.length >= 6) break;
    }
    return list;
  }, [state.foodLogs, allFoods]);

  const stopCameraScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!addOpen || mode !== 'BARCODE') {
      stopCameraScanner();
    }
    return () => stopCameraScanner();
  }, [addOpen, mode]);

  const startCameraBarcodeScanner = async () => {
    setCameraStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Camera API unavailable in this browser — type a barcode below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
      });

      const BarcodeCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (!BarcodeCtor) {
        setCameraStatus('Camera live! Browser lacks native BarcodeDetector — enter code manually or test on Chrome/Android/iOS Capacitor.');
        return;
      }

      const detector = new BarcodeCtor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
      setCameraStatus('Point camera at a food barcode…');

      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const code = codes[0].rawValue;
              setBarcodeInput(code);
              stopCameraScanner();
              setCameraStatus(`Scanned barcode: ${code}`);
              await handleBarcodeLookup(code);
              return;
            }
          }
        } catch {
          // Ignore single frame decode errors
        }
        if (streamRef.current) {
          setTimeout(scanLoop, 350);
        }
      };
      setTimeout(scanLoop, 500);
    } catch {
      setCameraStatus('Camera permission denied or no camera detected — enter barcode below.');
    }
  };

  // Photo estimator
  const [photoNote, setPhotoNote] = useState('');
  const [photoEstimate, setPhotoEstimate] = useState<PhotoEstimate | null>(null);

  // Batch recipe
  const [recipeName, setRecipeName] = useState('High-Protein Turkey Chili');
  const [cookedWeightG, setCookedWeightG] = useState(1200);
  const [batchItems, setBatchItems] = useState<Array<{ foodId: string; grams: number }>>([
    { foodId: 'fdc-lean-beef', grams: 500 },
    { foodId: 'fdc-lentils-cooked', grams: 400 },
  ]);

  // Quick Add
  const [quickLabel, setQuickLabel] = useState('Protein Shake');
  const [quickKcal, setQuickKcal] = useState(240);
  const [quickProtein, setQuickProtein] = useState(30);

  useEffect(() => {
    VerifiedFoodAdapter.searchFood(query, state.customFoods).then(setResults);
  }, [query, state.customFoods]);

  const openAddForMeal = (slot: MealSlot, initialMode: typeof mode = 'SEARCH') => {
    setMealSlot(slot);
    setMode(initialMode);
    setAddOpen(true);
  };

  const buildPortion = (food: FoodItem): Portion => ({
    kind: portionKind,
    value: portionValue,
    servingLabel: servingLabel || food.servingSizes[0]?.label,
    packageGrams: food.servingSizes[food.servingSizes.length - 1]?.grams ?? 100,
  });

  const handleLogFood = async (food: FoodItem, method: 'SEARCH' | 'BARCODE') => {
    await NativeBridge.hapticTap('LIGHT');
    logFood(food, buildPortion(food), mealSlot, method);
    setAddOpen(false);
  };

  const handleBarcodeLookup = async (code: string) => {
    setBarcodeBusy(true);
    const hit = await VerifiedFoodAdapter.lookupBarcode(code, state.customFoods);
    setBarcodeBusy(false);
    setBarcodeResult(hit);
    if (!hit) notify('Barcode not found — try Search or Quick Add.');
  };

  const handlePhotoAnalyze = async (fileName: string) => {
    if (!consumePhotoQuota()) return;
    const est = await MealPhotoEstimatorAdapter.estimateMealFromPhoto(fileName, photoNote);
    setPhotoEstimate(est);
  };

  const confirmPhotoEstimate = async () => {
    if (!photoEstimate) return;
    await NativeBridge.hapticTap('MEDIUM');
    for (const ing of photoEstimate.ingredients.filter((i) => i.included)) {
      const synthetic: FoodItem = {
        id: `photo-item-${ing.id}`,
        name: ing.name,
        per100g: {
          kcal: ing.kcalPer100g,
          proteinG: ing.proteinPer100g,
          fatG: ing.fatPer100g,
          carbG: ing.carbPer100g,
          fiberG: ing.fiberPer100g,
        },
        servingSizes: [{ label: `${ing.estimatedGrams}g`, grams: ing.estimatedGrams }],
        source: 'USER_CUSTOM',
        verificationBadge: 'COMMUNITY',
      };
      logFood(synthetic, { kind: 'GRAMS', value: ing.estimatedGrams }, mealSlot, 'PHOTO');
    }
    if (photoEstimate.oilSauceAdded && photoEstimate.oilTablespoons > 0) {
      const oil = allFoods.find((f) => f.id === 'fdc-olive-oil');
      if (oil) {
        logFood(oil, { kind: 'GRAMS', value: Math.round(photoEstimate.oilTablespoons * 14) }, mealSlot, 'PHOTO');
      }
    }
    setPhotoEstimate(null);
    setPhotoNote('');
    setAddOpen(false);
  };

  const mealIdeas = NutritionPlanner.suggestMeals(remKcal, remProtein, state.dietaryProfile, safer);

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      {/* Clean Header */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Food Diary</h1>
          <p className="card-subtitle">
            Verified nutrition &amp; automatic smartwatch energy balance
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-ghost btn-sm" onClick={copyYesterdayLogs}>
            <Copy size={14} aria-hidden="true" /> Copy Prev
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => openAddForMeal('DINNER', 'BARCODE')}
          >
            <QrCode size={14} aria-hidden="true" /> Scan
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openAddForMeal('DINNER', 'SEARCH')}
          >
            <Plus size={15} aria-hidden="true" /> Add Food
          </button>
        </div>
      </div>

      {/* Automatic Smartwatch Energy Integration */}
      <SmartwatchAutoStrip />

      {/* Fast Repeat Logging: 1-Tap Saved Meals & Recents */}
      {(state.savedMeals.length > 0 || recentFoods.length > 0) && (
        <section className="card card-compact stack" style={{ gap: '0.55rem' }}>
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.88rem' }}>
              <Bookmark size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              1-Tap Repeat Logging (Saved Meals &amp; Recents)
            </strong>
            <span className="card-subtitle" style={{ fontSize: '0.76rem' }}>
              Log repeat meals in 1 tap
            </span>
          </div>
          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            {state.savedMeals.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => logSavedMeal(tpl.id)}
                title={`Log all ${tpl.items.length} items (${tpl.totalProteinG}g P)`}
              >
                + {tpl.name} {!safer ? `(${tpl.totalKcal} kcal · ${tpl.totalProteinG}g P)` : `(${tpl.totalProteinG}g P)`}
              </button>
            ))}
            {recentFoods.slice(0, 3).map((rf) => (
              <button
                key={rf.id}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  logFood(
                    rf,
                    { kind: 'GRAMS', value: rf.servingSizes[0]?.grams ?? 100 },
                    mealSlot,
                    'SEARCH'
                  )
                }
              >
                ↻ {rf.name.split(',')[0]}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Cronometer-Style Top Summary: Rings + Macro Bars */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Calories Summary</h2>
              <p className="card-subtitle">
                {safer ? 'SaferMode hides calorie totals' : 'Consumed vs. Watch Burned & Remaining'}
              </p>
            </div>
          </div>

          {!safer ? (
            <>
              <div className="energy-rings-grid">
                <CircularRing
                  value={todayTotals.kcal}
                  max={targets.kcal}
                  label="Consumed"
                  sublabel={`Target ${targets.kcal}`}
                  color="var(--brand)"
                />
                <CircularRing
                  value={totalBurned}
                  max={targets.estimatedMaintenanceKcal + 400}
                  label="Burned"
                  sublabel={`Watch +${activeKcal}`}
                  color="var(--success)"
                />
                <CircularRing
                  value={remKcal}
                  max={targets.kcal}
                  label="Remaining"
                  sublabel="Adaptive"
                  color="var(--carbs)"
                />
              </div>
              <div
                className="row-wrap tabular"
                style={{
                  marginTop: '0.85rem',
                  paddingTop: '0.7rem',
                  borderTop: '1px solid var(--border)',
                  justifyContent: 'center',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                }}
              >
                <span>BMR ~{bmrApprox} kcal</span>
                <span>·</span>
                <span>Watch Active ~{activeKcal} kcal</span>
                <span>·</span>
                <span title="Wearable calorie estimates are shown for activity tracking without auto-inflating your adaptive target.">
                  <Info size={12} style={{ verticalAlign: '-2px' }} aria-hidden="true" /> Adaptive budget protected
                </span>
              </div>
            </>
          ) : (
            <p className="card-subtitle">
              Calorie totals are hidden while SaferMode is enabled. Focus on balanced protein,
              fiber, and enjoyable meals.
            </p>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Macronutrient Targets</h2>
              <p className="card-subtitle">
                {Math.round(remProtein)}g protein remaining today
              </p>
            </div>
          </div>
          <MacroTargetsCard
            protein={todayTotals.proteinG}
            proteinTarget={targets.proteinG}
            carbs={todayTotals.carbG}
            carbsTarget={targets.carbG}
            fat={todayTotals.fatG}
            fatTarget={targets.fatG}
            fiber={todayTotals.fiberG}
            fiberTarget={targets.fiberG}
            saferMode={safer}
          />
        </section>
      </div>

      {/* Categorized Protein Quality & Fat Quality Breakdown */}
      <div className="grid-2">
        <section className="card stack">
          <div className="row-between">
            <div>
              <h2 className="card-title">Protein Sources Breakdown</h2>
              <p className="card-subtitle">Complete vs. plant protein quality today</p>
            </div>
            <span className="badge badge-success tabular">
              {qualityBreakdown.proteins.totalProteinG}g total
            </span>
          </div>

          <div className="stacked-bar" aria-label="Protein categories bar">
            {qualityBreakdown.proteins.items.map((item) => (
              <div
                key={item.key}
                className="stacked-seg"
                style={{ width: `${item.pct}%`, background: item.color }}
                title={`${item.label}: ${item.grams}g (${item.pct}%)`}
              />
            ))}
          </div>

          <div className="stack" style={{ gap: '0.5rem' }}>
            {qualityBreakdown.proteins.items.map((item) => (
              <div key={item.key} className="row-between" style={{ fontSize: '0.84rem' }}>
                <div>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <span className="legend-dot" style={{ background: item.color }} />
                    <strong>{item.label}</strong>
                  </div>
                  <div className="card-subtitle" style={{ fontSize: '0.75rem', marginLeft: '0.9rem' }}>
                    {item.examples}
                  </div>
                </div>
                <span className="tabular" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {item.grams}g ({item.pct}%)
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="card stack">
          <div className="row-between">
            <div>
              <h2 className="card-title">Dietary Fat Quality Breakdown</h2>
              <p className="card-subtitle">Heart-healthy unsaturated, Omega-3 &amp; saturated fats</p>
            </div>
            <span className="badge badge-warm tabular">
              Sat: {qualityBreakdown.fats.saturatedPctOfTotalKcal}% kcal
            </span>
          </div>

          <div className="stacked-bar" aria-label="Fat categories bar">
            {qualityBreakdown.fats.items.map((item) => (
              <div
                key={item.key}
                className="stacked-seg"
                style={{ width: `${item.pct}%`, background: item.color }}
                title={`${item.label}: ${item.grams}g (${item.pct}%)`}
              />
            ))}
          </div>

          <div className="stack" style={{ gap: '0.5rem' }}>
            {qualityBreakdown.fats.items.map((item) => (
              <div key={item.key} className="row-between" style={{ fontSize: '0.84rem' }}>
                <div>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <span className="legend-dot" style={{ background: item.color }} />
                    <strong>{item.label}</strong>
                  </div>
                  <div className="card-subtitle" style={{ fontSize: '0.75rem', marginLeft: '0.9rem' }}>
                    {item.note}
                  </div>
                </div>
                <span className="tabular" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {item.grams}g ({item.pct}%)
                </span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
            <Info size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} aria-hidden="true" />
            Micronutrient note: Packaged food labels often omit trace micronutrients — totals marked
            incomplete should not be read as deficiencies.
          </div>
        </section>
      </div>

      {/* Where the user's muscle sits (and, on the Fat tab, where fat is stored), from their InBody / DEXA scan */}
      <BodyCompositionMap
        sex={state.profile.sex}
        muscle={muscleDistribution}
        fat={fatStorage}
        weeklySetsPerMuscle={state.trainingPlan.weeklySetsPerMuscle}
        hasUploadedScan={Boolean(latestScan)}
        onLoadSampleInBody={() => {
          addBodyCompReport(createSampleInBody770Report());
          notify('Loaded the sample InBody 770 scan into your Body Composition Map.');
        }}
      />

      {/* Cronometer-Style Grouped Meal Diary */}
      <div className="stack" style={{ gap: '0.85rem' }}>
        {MEAL_GROUPS.map(({ slot, title }) => {
          const items = todayLogs.filter((l) => l.meal === slot);
          const groupKcal = items.reduce((a, b) => a + b.kcal, 0);
          const groupProtein = Number(items.reduce((a, b) => a + b.proteinG, 0).toFixed(1));
          return (
            <section key={slot} className="meal-group">
              <div className="meal-group-header">
                <div>
                  <strong style={{ fontSize: '0.95rem' }}>{title}</strong>
                  <span className="card-subtitle tabular" style={{ marginLeft: '0.6rem' }}>
                    {items.length > 0
                      ? `${!safer ? `${groupKcal} kcal · ` : ''}${groupProtein}g protein`
                      : 'Nothing logged'}
                  </span>
                </div>
                <div className="row" style={{ gap: '0.35rem' }}>
                  {items.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => saveMealAsTemplate(`Saved ${title}`, slot)}
                      title="Save this meal as a 1-tap template"
                    >
                      <Bookmark size={13} aria-hidden="true" /> Save
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openAddForMeal(slot, 'SEARCH')}
                  >
                    <Plus size={14} aria-hidden="true" /> Add
                  </button>
                </div>
              </div>

              {items.map((entry) => (
                <div key={entry.id} className="diary-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{entry.foodName}</div>
                    <div className="card-subtitle tabular">
                      {entry.resolvedGrams}g · P {entry.proteinG}g · C {entry.carbG}g · F {entry.fatG}g
                    </div>
                  </div>
                  <div className="row" style={{ flexShrink: 0 }}>
                    {!safer && (
                      <strong className="tabular" style={{ fontSize: '0.92rem' }}>
                        {entry.kcal} kcal
                      </strong>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Delete ${entry.foodName}`}
                      onClick={() => deleteFoodLog(entry.id)}
                      style={{ minHeight: 34, padding: '0.25rem 0.45rem' }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>

      {/* Quick Smart Ideas for Remaining Protein */}
      <section className="card">
        <h2 className="card-title" style={{ marginBottom: '0.65rem' }}>
          Quick Ideas for Remaining Macros
        </h2>
        <div className="grid-2">
          {mealIdeas.slice(0, 2).map((idea) => (
            <div
              key={idea.id}
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: 12,
                background: 'var(--surface-subtle)',
              }}
            >
              <div className="row-between">
                <strong style={{ fontSize: '0.88rem' }}>{idea.title}</strong>
                <span className="badge">{idea.prepMinutes}m</span>
              </div>
              <div className="card-subtitle tabular" style={{ marginTop: '0.2rem' }}>
                {!safer && `${idea.kcal} kcal · `}
                <strong>{idea.proteinG}g protein</strong> · {idea.fiberG}g fiber
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sleek Tabbed Add Food Modal */}
      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`Add to ${mealSlot.charAt(0) + mealSlot.slice(1).toLowerCase()}`}
      >
        <div className="segmented" role="group" aria-label="Logging method">
          <button type="button" aria-pressed={mode === 'SEARCH'} onClick={() => setMode('SEARCH')}>
            <Search size={13} aria-hidden="true" /> Search
          </button>
          <button type="button" aria-pressed={mode === 'BARCODE'} onClick={() => setMode('BARCODE')}>
            <QrCode size={13} aria-hidden="true" /> Barcode
          </button>
          <button type="button" aria-pressed={mode === 'PHOTO'} onClick={() => setMode('PHOTO')}>
            <Camera size={13} aria-hidden="true" /> Photo
          </button>
          <button type="button" aria-pressed={mode === 'QUICK'} onClick={() => setMode('QUICK')}>
            <Zap size={13} aria-hidden="true" /> Quick
          </button>
          <button type="button" aria-pressed={mode === 'BATCH'} onClick={() => setMode('BATCH')}>
            <ChefHat size={13} aria-hidden="true" /> Recipe
          </button>
        </div>

        {mode === 'SEARCH' && (
          <div className="stack">
            <search>
              <input
                type="search"
                aria-label="Search foods"
                placeholder="Search verified foods (chicken, yogurt, oats...)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </search>
            <div className="stack" style={{ maxHeight: 200, overflowY: 'auto', gap: '0.4rem' }}>
              {results.slice(0, 10).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedFood(item);
                    setServingLabel(item.servingSizes[0]?.label ?? '');
                    if (portionKind === 'GRAMS') setPortionValue(item.servingSizes[0]?.grams ?? 100);
                  }}
                  style={{
                    textAlign: 'start',
                    padding: '0.6rem 0.8rem',
                    borderRadius: 10,
                    border: `1px solid ${selectedFood?.id === item.id ? 'var(--brand)' : 'var(--border)'}`,
                    background:
                      selectedFood?.id === item.id
                        ? 'color-mix(in srgb, var(--brand) 8%, var(--surface))'
                        : 'var(--surface)',
                    cursor: 'pointer',
                  }}
                >
                  <div className="row-between">
                    <strong style={{ fontSize: '0.88rem' }}>{item.name}</strong>
                    <span className="badge badge-success">
                      {item.verificationBadge === 'LAB_VERIFIED' ? 'Verified' : 'Label'}
                    </span>
                  </div>
                  <div className="card-subtitle tabular">
                    Per 100g: {!safer && `${item.per100g.kcal} kcal · `}
                    {item.per100g.proteinG}g P · {item.per100g.carbG}g C · {item.per100g.fatG}g F
                  </div>
                </button>
              ))}
            </div>

            {selectedFood && (
              <div className="card card-compact" style={{ background: 'var(--surface-subtle)' }}>
                <div className="segmented" style={{ marginBottom: '0.65rem' }}>
                  {(['GRAMS', 'SERVINGS', 'FRACTION', 'PERCENT'] as PortionKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={portionKind === k}
                      onClick={() => {
                        setPortionKind(k);
                        if (k === 'GRAMS') setPortionValue(selectedFood.servingSizes[0]?.grams ?? 100);
                        if (k === 'SERVINGS') setPortionValue(1);
                        if (k === 'FRACTION') setPortionValue(0.5);
                        if (k === 'PERCENT') setPortionValue(40);
                      }}
                    >
                      {k.charAt(0) + k.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>

                {portionKind === 'FRACTION' ? (
                  <div className="row-wrap" style={{ marginBottom: '0.65rem' }}>
                    {[
                      { label: '1/4', val: 0.25 },
                      { label: '1/3', val: 1 / 3 },
                      { label: '1/2', val: 0.5 },
                      { label: '2/3', val: 2 / 3 },
                    ].map((f) => (
                      <button
                        key={f.label}
                        type="button"
                        className={`btn btn-sm ${Math.abs(portionValue - f.val) < 0.02 ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setPortionValue(f.val)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="row" style={{ marginBottom: '0.65rem' }}>
                    {portionKind === 'SERVINGS' && (
                      <select
                        aria-label="Serving size"
                        value={servingLabel}
                        onChange={(e) => setServingLabel(e.target.value)}
                      >
                        {selectedFood.servingSizes.map((s) => (
                          <option key={s.label} value={s.label}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="number"
                      inputMode="decimal"
                      aria-label="Portion amount"
                      value={portionValue}
                      step={portionKind === 'SERVINGS' ? '0.25' : '5'}
                      onChange={(e) => setPortionValue(Number(e.target.value))}
                      style={{ maxWidth: 115 }}
                    />
                    <span className="card-subtitle">
                      {portionKind === 'GRAMS' ? 'g' : portionKind === 'PERCENT' ? '%' : 'serv'}
                    </span>
                  </div>
                )}

                {(() => {
                  const grams = NutritionPlanner.resolvePortion(selectedFood, buildPortion(selectedFood));
                  const m = NutritionPlanner.computeEntryMacros(selectedFood, grams);
                  return (
                    <div className="row-between">
                      <span className="tabular" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                        {grams}g · {!safer && `${m.kcal} kcal · `}
                        {m.proteinG}g P
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleLogFood(selectedFood, 'SEARCH')}
                      >
                        <Plus size={15} aria-hidden="true" /> Log Food
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {mode === 'BARCODE' && (
          <div className="stack">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
              <span className="card-subtitle" style={{ fontSize: '0.8rem' }}>
                Scan with live rear camera or type UPC/EAN barcode
              </span>
              {!cameraActive ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={startCameraBarcodeScanner}
                >
                  <Video size={14} aria-hidden="true" /> Start Camera Scanner
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={stopCameraScanner}
                >
                  <VideoOff size={14} aria-hidden="true" /> Stop Camera
                </button>
              )}
            </div>

            {cameraActive && (
              <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{ width: '100%', maxHeight: 210, objectFit: 'cover', display: 'block' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: '25% 12%',
                    border: '2px solid var(--brand)',
                    borderRadius: 10,
                    pointerEvents: 'none',
                  }}
                />
              </div>
            )}

            {cameraStatus && (
              <div className="notice-box" style={{ fontSize: '0.8rem' }}>
                {cameraStatus}
              </div>
            )}

            <div className="row">
              <input
                type="text"
                inputMode="numeric"
                placeholder="Scan or type barcode (e.g. 0894700010045)"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={barcodeBusy}
                onClick={() => handleBarcodeLookup(barcodeInput)}
              >
                {barcodeBusy ? '...' : 'Find'}
              </button>
            </div>
            <div className="row-wrap">
              {[
                { label: 'Greek Yogurt', code: '0894700010045' },
                { label: 'Whey Isolate', code: '748927065848' },
                { label: 'Rolled Oats', code: '0030000010204' },
              ].map((b) => (
                <button
                  key={b.code}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setBarcodeInput(b.code);
                    handleBarcodeLookup(b.code);
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
            {barcodeResult && (
              <div className="row-between card card-compact">
                <div>
                  <strong>{barcodeResult.name}</strong>
                  <div className="card-subtitle">
                    {!safer && `${barcodeResult.per100g.kcal} kcal/100g · `}
                    {barcodeResult.per100g.proteinG}g P
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleLogFood(barcodeResult, 'BARCODE')}
                >
                  Log
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'PHOTO' && (
          <div className="stack">
            <div className="row-between">
              <span className="card-subtitle" style={{ fontSize: '0.8rem' }}>
                AI Photo Estimation (editable before logging)
              </span>
              <span className="badge badge-brand tabular">
                Quota: {state.aiQuota.photoCallsUsed}/{state.aiQuota.photoCallsLimit} today
              </span>
            </div>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePhotoAnalyze(f.name);
              }}
            />
            <input
              type="text"
              placeholder="Optional note (e.g. grilled salmon & potatoes)"
              value={photoNote}
              onChange={(e) => setPhotoNote(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handlePhotoAnalyze(photoNote || 'chicken_rice.jpg')}
            >
              <Sparkles size={14} aria-hidden="true" /> Estimate Meal Photo
            </button>
            {photoEstimate && (
              <div className="card card-compact stack" style={{ background: 'var(--surface-subtle)' }}>
                <div className="row-between">
                  <strong>{photoEstimate.mealTitle}</strong>
                  <span className="badge badge-warm">
                    {!safer
                      ? `${photoEstimate.kcalRange[0]}-${photoEstimate.kcalRange[1]} kcal`
                      : 'Verify portions'}
                  </span>
                </div>
                {photoEstimate.ingredients.map((ing) => (
                  <div key={ing.id} className="row-between">
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={ing.included}
                        onChange={(e) =>
                          setPhotoEstimate({
                            ...photoEstimate,
                            ingredients: photoEstimate.ingredients.map((x) =>
                              x.id === ing.id ? { ...x, included: e.target.checked } : x
                            ),
                          })
                        }
                      />
                      <span>{ing.name}</span>
                    </label>
                    <input
                      type="number"
                      value={ing.estimatedGrams}
                      style={{ width: 84, minHeight: 38 }}
                      onChange={(e) =>
                        setPhotoEstimate({
                          ...photoEstimate,
                          ingredients: photoEstimate.ingredients.map((x) =>
                            x.id === ing.id ? { ...x, estimatedGrams: Number(e.target.value) } : x
                          ),
                        })
                      }
                    />
                  </div>
                ))}
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={photoEstimate.oilSauceAdded}
                    onChange={(e) =>
                      setPhotoEstimate({ ...photoEstimate, oilSauceAdded: e.target.checked })
                    }
                  />
                  <span>+ Cooking oil / butter / sauce (~1 tbsp)</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={confirmPhotoEstimate}>
                  <Check size={14} aria-hidden="true" /> Confirm &amp; Log
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'QUICK' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              quickAddFood(quickKcal, quickProtein, quickLabel, mealSlot);
              setAddOpen(false);
            }}
          >
            <div className="field">
              <label htmlFor="m-q-label">Label</label>
              <input id="m-q-label" type="text" value={quickLabel} onChange={(e) => setQuickLabel(e.target.value)} />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="m-q-kcal">Calories</label>
                <input id="m-q-kcal" type="number" value={quickKcal} onChange={(e) => setQuickKcal(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="m-q-prot">Protein (g)</label>
                <input id="m-q-prot" type="number" value={quickProtein} onChange={(e) => setQuickProtein(Number(e.target.value))} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary">
              Quick Add
            </button>
          </form>
        )}

        {mode === 'BATCH' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const resolved = batchItems
                .map((b) => {
                  const food = allFoods.find((f) => f.id === b.foodId);
                  return food ? { food, grams: b.grams } : null;
                })
                .filter((x): x is { food: FoodItem; grams: number } => Boolean(x));
              if (resolved.length === 0) return;
              const batchFood = NutritionPlanner.createBatchRecipe(recipeName, resolved, cookedWeightG);
              addCustomFood(batchFood);
              setSelectedFood(batchFood);
              setMode('SEARCH');
            }}
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="m-b-name">Recipe Name</label>
                <input id="m-b-name" type="text" value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="m-b-wt">Total Cooked Weight (g)</label>
                <input id="m-b-wt" type="number" value={cookedWeightG} onChange={(e) => setCookedWeightG(Number(e.target.value))} />
              </div>
            </div>
            {batchItems.map((row, idx) => (
              <div key={idx} className="row">
                <select
                  value={row.foodId}
                  onChange={(e) =>
                    setBatchItems((p) => p.map((x, i) => (i === idx ? { ...x, foodId: e.target.value } : x)))
                  }
                >
                  {allFoods.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={row.grams}
                  style={{ width: 96 }}
                  onChange={(e) =>
                    setBatchItems((p) =>
                      p.map((x, i) => (i === idx ? { ...x, grams: Number(e.target.value) } : x))
                    )
                  }
                />
              </div>
            ))}
            <button type="submit" className="btn btn-primary btn-sm">
              Save Cooked Batch Recipe
            </button>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
