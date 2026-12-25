import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  ChefHat,
  Copy,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { MealPhotoEstimatorAdapter, VerifiedFoodAdapter } from '../adapters/foodDataAdapter';
import { NativeBridge } from '../adapters/nativeBridge';
import { NutritionPlanner } from '../domain/nutrition';
import type { FoodItem, MealSlot, PhotoEstimate, Portion, PortionKind } from '../domain/types';
import { useApp } from '../services/appStore';

const MEAL_SLOTS: MealSlot[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

export const NutritionView: React.FC = () => {
  const {
    state,
    todayLogs,
    todayTotals,
    allFoods,
    logFood,
    quickAddFood,
    deleteFoodLog,
    copyYesterdayLogs,
    addCustomFood,
    startDietBreak,
    endDietToMaintenance,
    notify,
  } = useApp();

  const safer = state.profile.saferModeEnabled;
  const [mode, setMode] = useState<'SEARCH' | 'BARCODE' | 'PHOTO' | 'BATCH' | 'QUICK'>('SEARCH');
  const [mealSlot, setMealSlot] = useState<MealSlot>('DINNER');

  // Search & Portion state
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodItem[]>(allFoods);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(allFoods[0] ?? null);
  const [portionKind, setPortionKind] = useState<PortionKind>('GRAMS');
  const [portionValue, setPortionValue] = useState<number>(150);
  const [servingLabel, setServingLabel] = useState<string>('');

  // Barcode state
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeResult, setBarcodeResult] = useState<FoodItem | null>(null);
  const [barcodeBusy, setBarcodeBusy] = useState(false);

  // Photo estimator state (MH-2)
  const [photoNote, setPhotoNote] = useState('');
  const [photoEstimate, setPhotoEstimate] = useState<PhotoEstimate | null>(null);

  // Batch recipe state
  const [recipeName, setRecipeName] = useState('High-Protein Turkey Chili');
  const [cookedWeightG, setCookedWeightG] = useState(1200);
  const [batchItems, setBatchItems] = useState<Array<{ foodId: string; grams: number }>>([
    { foodId: 'fdc-lean-beef', grams: 500 },
    { foodId: 'fdc-lentils-cooked', grams: 400 },
    { foodId: 'fdc-broccoli', grams: 250 },
  ]);

  // Quick Add state
  const [quickLabel, setQuickLabel] = useState('Post-workout shake');
  const [quickKcal, setQuickKcal] = useState(260);
  const [quickProtein, setQuickProtein] = useState(32);

  useEffect(() => {
    VerifiedFoodAdapter.searchFood(query, state.customFoods).then(setResults);
  }, [query, state.customFoods]);

  const handleSelectFood = (item: FoodItem) => {
    setSelectedFood(item);
    setServingLabel(item.servingSizes[0]?.label ?? '');
    if (portionKind === 'GRAMS') {
      setPortionValue(item.servingSizes[0]?.grams ?? 100);
    }
  };

  const buildPortion = (food: FoodItem): Portion => {
    const pkgGrams = food.servingSizes[food.servingSizes.length - 1]?.grams ?? 100;
    return {
      kind: portionKind,
      value: portionValue,
      servingLabel: servingLabel || food.servingSizes[0]?.label,
      packageGrams: pkgGrams,
    };
  };

  const handleLogSelected = async (food: FoodItem, method: 'SEARCH' | 'BARCODE') => {
    await NativeBridge.hapticTap('LIGHT');
    logFood(food, buildPortion(food), mealSlot, method);
  };

  const handleBarcodeLookup = async (code: string) => {
    setBarcodeBusy(true);
    const hit = await VerifiedFoodAdapter.lookupBarcode(code, state.customFoods);
    setBarcodeBusy(false);
    setBarcodeResult(hit);
    if (!hit) {
      notify('Barcode not found in local DB or Open Food Facts — try Search or Quick Add.');
    }
  };

  const handlePhotoAnalyze = async (fileName: string) => {
    const est = await MealPhotoEstimatorAdapter.estimateMealFromPhoto(fileName, photoNote);
    setPhotoEstimate(est);
  };

  const confirmPhotoEstimate = async () => {
    if (!photoEstimate) return;
    await NativeBridge.hapticTap('MEDIUM');
    for (const ing of photoEstimate.ingredients.filter((i) => i.included)) {
      const synthetic: FoodItem = {
        id: `photo-item-${ing.id}`,
        name: `${ing.name} (Photo)`,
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
      const oilFood = allFoods.find((f) => f.id === 'fdc-olive-oil');
      if (oilFood) {
        logFood(
          oilFood,
          { kind: 'GRAMS', value: Math.round(photoEstimate.oilTablespoons * 14) },
          mealSlot,
          'PHOTO'
        );
      }
    }
    setPhotoEstimate(null);
    setPhotoNote('');
  };

  const handleCreateBatchRecipe = (e: React.FormEvent) => {
    e.preventDefault();
    const resolved = batchItems
      .map((b) => {
        const food = allFoods.find((f) => f.id === b.foodId);
        return food ? { food, grams: b.grams } : null;
      })
      .filter((x): x is { food: FoodItem; grams: number } => Boolean(x));
    if (resolved.length === 0) return;
    const batchFood = NutritionPlanner.createBatchRecipe(recipeName.trim() || 'Homemade Batch', resolved, cookedWeightG);
    addCustomFood(batchFood);
    setSelectedFood(batchFood);
    setMode('SEARCH');
  };

  const remKcal = Math.max(0, state.targets.kcal - todayTotals.kcal);
  const remProtein = Math.max(0, state.targets.proteinG - todayTotals.proteinG);
  const mealIdeas = NutritionPlanner.suggestMeals(remKcal, remProtein, state.dietaryProfile, safer);

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {/* Top Nutrition Summary & Phase Actions */}
      <section className="card">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h1 className="card-title" style={{ fontSize: '1.25rem' }}>
              Adaptive Nutrition &amp; Food Log
            </h1>
            <p className="card-subtitle">
              Free barcode scanning forever · Verified-first badges · Flexible 80/20 tracking (JD-11)
            </p>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyYesterdayLogs}>
              <Copy size={14} aria-hidden="true" /> Copy Prev Meals
            </button>
            {state.dietPhase.type === 'CUT' && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={startDietBreak}>
                  2w Diet Break (JD-9)
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={endDietToMaintenance}>
                  End Diet (JD-10)
                </button>
              </>
            )}
          </div>
        </div>

        <div className="row-wrap" style={{ marginTop: '0.85rem' }}>
          <span className="badge badge-brand">
            Protein: {todayTotals.proteinG} / {state.targets.proteinG} g
          </span>
          {!safer && (
            <span className="badge badge-accent">
              Calories: {todayTotals.kcal} / {state.targets.kcal} kcal
            </span>
          )}
          <span className="badge">Fiber: {todayTotals.fiberG} / {state.targets.fiberG} g</span>
          <span className="badge">
            Fat: {todayTotals.fatG} / {state.targets.fatG} g · Carbs: {todayTotals.carbG} / {state.targets.carbG} g
          </span>
        </div>
      </section>

      {/* Logging Method Switcher */}
      <section className="card">
        <div className="row-between" style={{ flexWrap: 'wrap', marginBottom: '0.85rem' }}>
          <div className="segmented" role="group" aria-label="Logging method">
            <button type="button" aria-pressed={mode === 'SEARCH'} onClick={() => setMode('SEARCH')}>
              <Search size={14} aria-hidden="true" /> Search
            </button>
            <button type="button" aria-pressed={mode === 'BARCODE'} onClick={() => setMode('BARCODE')}>
              <QrCode size={14} aria-hidden="true" /> Free Barcode
            </button>
            <button type="button" aria-pressed={mode === 'PHOTO'} onClick={() => setMode('PHOTO')}>
              <Camera size={14} aria-hidden="true" /> AI Photo
            </button>
            <button type="button" aria-pressed={mode === 'BATCH'} onClick={() => setMode('BATCH')}>
              <ChefHat size={14} aria-hidden="true" /> Batch Recipe
            </button>
            <button type="button" aria-pressed={mode === 'QUICK'} onClick={() => setMode('QUICK')}>
              <Zap size={14} aria-hidden="true" /> Quick Add
            </button>
          </div>

          <div className="row">
            <label htmlFor="meal-slot-select" className="metric-label">
              Meal:
            </label>
            <select
              id="meal-slot-select"
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value as MealSlot)}
              style={{ width: 'auto', minHeight: 40, padding: '0.3rem 0.65rem' }}
            >
              {MEAL_SLOTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1. VERIFIED-FIRST SEARCH + FRACTION/PERCENT/GRAMS PORTION PICKER */}
        {mode === 'SEARCH' && (
          <div className="grid-2">
            <div>
              <search>
                <div className="field">
                  <label htmlFor="food-search-input">Search Verified Foods</label>
                  <input
                    id="food-search-input"
                    type="search"
                    placeholder="Chicken, Greek yogurt, oats, tofu..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="none"
                  />
                </div>
              </search>
              <div className="stack" style={{ maxHeight: 310, overflowY: 'auto' }}>
                {results.slice(0, 12).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="card"
                    style={{
                      textAlign: 'start',
                      padding: '0.65rem 0.85rem',
                      cursor: 'pointer',
                      borderColor: selectedFood?.id === item.id ? 'var(--brand)' : 'var(--border)',
                    }}
                    onClick={() => handleSelectFood(item)}
                  >
                    <div className="row-between">
                      <strong>{item.name}</strong>
                      <span
                        className={`badge ${
                          item.verificationBadge === 'LAB_VERIFIED'
                            ? 'badge-success'
                            : item.verificationBadge === 'LABEL_SCANNED'
                              ? 'badge-brand'
                              : ''
                        }`}
                      >
                        {item.verificationBadge.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="card-subtitle">
                      Per 100g: {safer ? '' : `${item.per100g.kcal} kcal · `}
                      {item.per100g.proteinG}g P · {item.per100g.carbG}g C · {item.per100g.fatG}g F
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {selectedFood && (
              <div className="card" style={{ background: 'var(--surface-subtle)' }}>
                <h3 className="card-title">{selectedFood.name}</h3>
                <p className="card-subtitle" style={{ marginBottom: '0.75rem' }}>
                  Flexible portion selector: Grams, Servings, Fractions (1/3 pack), or Percentage (40% tub)
                </p>

                <div className="segmented" style={{ marginBottom: '0.75rem' }}>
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
                      {k}
                    </button>
                  ))}
                </div>

                {portionKind === 'SERVINGS' && (
                  <div className="field">
                    <label htmlFor="serving-size-sel">Serving Size</label>
                    <select
                      id="serving-size-sel"
                      value={servingLabel}
                      onChange={(e) => setServingLabel(e.target.value)}
                    >
                      {selectedFood.servingSizes.map((s) => (
                        <option key={s.label} value={s.label}>
                          {s.label} ({s.grams}g)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {portionKind === 'FRACTION' ? (
                  <div className="row-wrap" style={{ marginBottom: '0.75rem' }}>
                    {[
                      { label: '1/4', val: 0.25 },
                      { label: '1/3', val: 1 / 3 },
                      { label: '1/2', val: 0.5 },
                      { label: '2/3', val: 2 / 3 },
                      { label: '3/4', val: 0.75 },
                    ].map((f) => (
                      <button
                        key={f.label}
                        type="button"
                        className={`btn btn-sm ${Math.abs(portionValue - f.val) < 0.02 ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setPortionValue(f.val)}
                      >
                        {f.label} of pack
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="field">
                    <label htmlFor="portion-val-input">
                      {portionKind === 'GRAMS'
                        ? 'Weight (grams)'
                        : portionKind === 'SERVINGS'
                          ? 'Number of servings'
                          : 'Percentage of pack (%)'}
                    </label>
                    <input
                      id="portion-val-input"
                      type="number"
                      inputMode="decimal"
                      step={portionKind === 'SERVINGS' ? '0.25' : '5'}
                      min={1}
                      value={portionValue}
                      onChange={(e) => setPortionValue(Number(e.target.value))}
                    />
                  </div>
                )}

                {(() => {
                  const grams = NutritionPlanner.resolvePortion(selectedFood, buildPortion(selectedFood));
                  const macros = NutritionPlanner.computeEntryMacros(selectedFood, grams);
                  return (
                    <div className="notice-box" style={{ marginBottom: '0.85rem' }}>
                      Resolved: <strong>{grams} g</strong> &rarr;{' '}
                      {!safer && <strong>{macros.kcal} kcal · </strong>}
                      <strong>{macros.proteinG} g protein</strong> · {macros.carbG}g C · {macros.fatG}g F · {macros.fiberG}g fiber
                    </div>
                  );
                })()}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => handleLogSelected(selectedFood, 'SEARCH')}
                >
                  <Plus size={16} aria-hidden="true" /> Add to {mealSlot}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. FREE BARCODE SCANNER */}
        {mode === 'BARCODE' && (
          <div className="stack">
            <div className="notice-box">
              <strong>Free Barcode Scanning Forever:</strong> Checks verified local USDA/Label DB
              first, then isolated Open Food Facts fallback. No subscription paywall.
            </div>
            <div className="row-wrap">
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="barcode-input">Enter or Scan Barcode (EAN/UPC)</label>
                <input
                  id="barcode-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g., 0894700010045"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ alignSelf: 'flex-end' }}
                disabled={barcodeBusy}
                onClick={() => handleBarcodeLookup(barcodeInput)}
              >
                {barcodeBusy ? 'Looking up...' : 'Lookup Barcode'}
              </button>
            </div>
            <div className="row-wrap">
              <span className="card-subtitle">Quick test barcodes:</span>
              {[
                { label: 'Greek Yogurt (0894700010045)', code: '0894700010045' },
                { label: 'Whey Isolate (748927065848)', code: '748927065848' },
                { label: 'Rolled Oats (0030000010204)', code: '0030000010204' },
              ].map((sample) => (
                <button
                  key={sample.code}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setBarcodeInput(sample.code);
                    handleBarcodeLookup(sample.code);
                  }}
                >
                  {sample.label}
                </button>
              ))}
            </div>
            {barcodeResult && (
              <div className="card row-between" style={{ flexWrap: 'wrap' }}>
                <div>
                  <strong>{barcodeResult.name}</strong>{' '}
                  <span className="badge badge-success">{barcodeResult.verificationBadge}</span>
                  <div className="card-subtitle">
                    Per 100g: {!safer && `${barcodeResult.per100g.kcal} kcal · `}
                    {barcodeResult.per100g.proteinG}g protein
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleLogSelected(barcodeResult, 'BARCODE')}
                >
                  Log 1 Serving to {mealSlot}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. AI MEAL PHOTO ESTIMATOR (MH-2 COMPLIANT) */}
        {mode === 'PHOTO' && (
          <div className="stack">
            <div className="caution-box">
              <strong>Measurement Honesty (MH-2):</strong> NIH 2026 testing found photo-only calorie
              apps underestimate meals by ~250-345 kcal, especially oils/sauces. We decompose every
              photo into editable ingredients with a kcal range and explicit cooking-oil toggle.
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="photo-upload">Take or Upload Meal Photo</label>
                <input
                  id="photo-upload"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handlePhotoAnalyze(file.name);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="photo-note">Optional Context Note (improves decomposition)</label>
                <input
                  id="photo-note"
                  type="text"
                  placeholder="e.g., grilled salmon & potatoes, restaurant stir-fry"
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                />
              </div>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handlePhotoAnalyze(photoNote || 'chicken_rice_plate.jpg')}
              >
                <Sparkles size={14} aria-hidden="true" /> Analyze Photo / Run Demo Estimate
              </button>
            </div>

            {photoEstimate && (
              <div className="card" style={{ background: 'var(--surface-subtle)' }}>
                <div className="row-between" style={{ flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                  <strong>{photoEstimate.mealTitle}</strong>
                  <span className="badge badge-warm">Confidence: {photoEstimate.confidence.level} (MH-2)</span>
                </div>
                {!safer && (
                  <p className="card-subtitle" style={{ marginBottom: '0.6rem' }}>
                    Estimated Range:{' '}
                    <strong>
                      {photoEstimate.kcalRange[0]} - {photoEstimate.kcalRange[1]} kcal
                    </strong>{' '}
                    (edit grams below before confirming)
                  </p>
                )}

                <div className="stack">
                  {photoEstimate.ingredients.map((ing) => (
                    <div key={ing.id} className="row-between" style={{ gap: '0.5rem' }}>
                      <label className="checkbox-row" style={{ flex: 1 }}>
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
                        aria-label={`${ing.name} grams`}
                        value={ing.estimatedGrams}
                        style={{ width: 96, minHeight: 40 }}
                        onChange={(e) =>
                          setPhotoEstimate({
                            ...photoEstimate,
                            ingredients: photoEstimate.ingredients.map((x) =>
                              x.id === ing.id ? { ...x, estimatedGrams: Number(e.target.value) } : x
                            ),
                          })
                        }
                      />
                      <span className="card-subtitle">g</span>
                    </div>
                  ))}
                </div>

                <hr className="divider" />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={photoEstimate.oilSauceAdded}
                    onChange={(e) =>
                      setPhotoEstimate({ ...photoEstimate, oilSauceAdded: e.target.checked })
                    }
                  />
                  <span>
                    <strong>+ Cooking Oil / Butter / Sauce</strong> (adds {photoEstimate.oilTablespoons} tbsp olive oil ~124 kcal — strongly recommended for pan/restaurant meals)
                  </span>
                </label>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%', marginTop: '0.75rem' }}
                  onClick={confirmPhotoEstimate}
                >
                  <Check size={16} aria-hidden="true" /> Confirm &amp; Log Decomposed Ingredients
                </button>
              </div>
            )}
          </div>
        )}

        {/* 4. BATCH COOKED RECIPE BUILDER */}
        {mode === 'BATCH' && (
          <form onSubmit={handleCreateBatchRecipe} className="stack">
            <p className="card-subtitle">
              Weigh the finished pot once so every future bowl logs accurately by exact cooked gram
              weight.
            </p>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="batch-name">Recipe Name</label>
                <input id="batch-name" type="text" value={recipeName} onChange={(e) => setRecipeName(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="batch-total">Total Finished Cooked Weight (g)</label>
                <input id="batch-total" type="number" min={50} value={cookedWeightG} onChange={(e) => setCookedWeightG(Number(e.target.value))} required />
              </div>
            </div>
            {batchItems.map((row, idx) => (
              <div key={idx} className="row">
                <select
                  aria-label={`Ingredient ${idx + 1}`}
                  value={row.foodId}
                  onChange={(e) =>
                    setBatchItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, foodId: e.target.value } : x))
                    )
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
                  aria-label={`Ingredient ${idx + 1} grams`}
                  value={row.grams}
                  style={{ width: 110 }}
                  onChange={(e) =>
                    setBatchItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, grams: Number(e.target.value) } : x))
                    )
                  }
                />
                <span className="card-subtitle">g</span>
              </div>
            ))}
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setBatchItems((p) => [...p, { foodId: allFoods[0].id, grams: 150 }])}
              >
                + Add Ingredient
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Save Batch Recipe to Library
              </button>
            </div>
          </form>
        )}

        {/* 5. QUICK ADD (LOOSE TRACKING, JD-11) */}
        {mode === 'QUICK' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              quickAddFood(quickKcal, quickProtein, quickLabel, mealSlot);
            }}
            className="grid-3"
          >
            <div className="field">
              <label htmlFor="qa-label">Description</label>
              <input id="qa-label" type="text" value={quickLabel} onChange={(e) => setQuickLabel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="qa-kcal">Calories (kcal)</label>
              <input id="qa-kcal" type="number" inputMode="numeric" min={0} value={quickKcal} onChange={(e) => setQuickKcal(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="qa-prot">Protein (g)</label>
              <input id="qa-prot" type="number" inputMode="decimal" min={0} value={quickProtein} onChange={(e) => setQuickProtein(Number(e.target.value))} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <button type="submit" className="btn btn-primary">
                <Zap size={15} aria-hidden="true" /> Quick Add to {mealSlot}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Today's Food Log + Meal Ideas for Remaining Macros */}
      <div className="grid-2">
        <section className="card">
          <h2 className="card-title" style={{ marginBottom: '0.75rem' }}>
            Today’s Logged Entries ({todayLogs.length})
          </h2>
          {todayLogs.length === 0 ? (
            <p className="card-subtitle">Nothing logged today yet — search, scan a barcode, or quick-add above.</p>
          ) : (
            <div className="stack">
              {todayLogs.map((entry) => (
                <div key={entry.id} className="row-between" style={{ padding: '0.55rem 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div className="row-wrap">
                      <strong>{entry.foodName}</strong>
                      <span className="badge">{entry.meal}</span>
                      <span className="badge">{entry.method}</span>
                    </div>
                    <div className="card-subtitle">
                      {entry.resolvedGrams}g · {!safer && `${entry.kcal} kcal · `}
                      <strong>{entry.proteinG}g P</strong> · {entry.carbG}g C · {entry.fatG}g F
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Remove ${entry.foodName}`}
                    onClick={() => deleteFoodLog(entry.id)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Smart Meal Ideas ({state.dietaryProfile.pattern})</h2>
          <p className="card-subtitle" style={{ marginBottom: '0.75rem' }}>
            Tailored to your remaining protein ({Math.round(remProtein)}g) and dietary profile — zero
            food shaming (JD-7, JD-11).
          </p>
          <div className="stack">
            {mealIdeas.map((idea) => (
              <div key={idea.id} className="notice-box" style={{ padding: '0.7rem 0.85rem' }}>
                <div className="row-between">
                  <strong>{idea.title}</strong>
                  <span className="badge">{idea.prepMinutes} min</span>
                </div>
                <div className="card-subtitle" style={{ marginTop: '0.25rem' }}>
                  {!safer && `${idea.kcal} kcal · `}
                  <strong>{idea.proteinG}g protein</strong> · {idea.fiberG}g fiber
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
