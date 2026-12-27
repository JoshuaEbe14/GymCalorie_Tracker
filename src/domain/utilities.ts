import type { FoodLogEntry, MealSlot } from './types';

/**
 * Barbell Plate Calculator (Standard 20 kg Olympic bar + metric plates).
 * Computes exact plates to load on EACH side of the bar.
 */
export function calculateBarbellPlates(
  targetWeightKg: number,
  barWeightKg = 20
): {
  barWeightKg: number;
  achievableWeightKg: number;
  perSidePlatesKg: number[];
  summary: string;
} {
  const safeTarget = Math.max(barWeightKg, targetWeightKg);
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
  let remainingPerSide = (safeTarget - barWeightKg) / 2;
  const perSidePlatesKg: number[] = [];

  for (const plate of plates) {
    while (remainingPerSide + 0.001 >= plate) {
      perSidePlatesKg.push(plate);
      remainingPerSide -= plate;
    }
  }

  const sideSum = perSidePlatesKg.reduce((a, b) => a + b, 0);
  const achievableWeightKg = Number((barWeightKg + sideSum * 2).toFixed(2));
  const summary =
    perSidePlatesKg.length === 0
      ? `Empty ${barWeightKg} kg barbell`
      : `${barWeightKg} kg bar + [${perSidePlatesKg.join(' + ')}] kg per side`;

  return { barWeightKg, achievableWeightKg, perSidePlatesKg, summary };
}

/**
 * Parses exported CSV files from Hevy, Strong, or MyFitnessPal so users switching apps
 * never start from zero.
 */
export function parseExternalImportCsv(
  csvText: string,
  todayIso: string
): {
  format: 'HEVY_STRONG' | 'MYFITNESSPAL' | 'UNKNOWN';
  importedFoodLogs: FoodLogEntry[];
  importedMaxByExercise: Record<string, number>;
  rowsImported: number;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { format: 'UNKNOWN', importedFoodLogs: [], importedMaxByExercise: {}, rowsImported: 0 };
  }

  const header = lines[0].toLowerCase();

  // Detect Hevy / Strong workout CSV (e.g., exercise_title, weight_kg, reps)
  if (header.includes('exercise') && (header.includes('weight') || header.includes('reps'))) {
    const cols = lines[0].split(',').map((c) => c.trim().toLowerCase().replace(/^"|"$/g, ''));
    const exIdx = cols.findIndex((c) => c.includes('exercise'));
    const wIdx = cols.findIndex((c) => c.includes('weight'));
    const rIdx = cols.findIndex((c) => c === 'reps' || c.includes('rep'));
    const importedMaxByExercise: Record<string, number> = {};
    let rowsImported = 0;

    for (let i = 1; i < lines.length; i += 1) {
      const parts = lines[i].split(',').map((p) => p.trim().replace(/^"|"$/g, ''));
      const exName = (parts[exIdx] ?? '').toLowerCase();
      const weight = Number(parts[wIdx] ?? 0);
      const reps = Number(parts[rIdx] ?? 1);
      if (!exName || weight <= 0 || reps <= 0) continue;

      const e1rm = Number((weight * (1 + reps / 30)).toFixed(1));
      let mappedId: string | null = null;
      if (exName.includes('bench')) mappedId = 'ex-barbell-bench';
      else if (exName.includes('chest press')) mappedId = 'ex-machine-chest-press';
      else if (exName.includes('hack squat')) mappedId = 'ex-hack-squat';
      else if (exName.includes('squat')) mappedId = 'ex-barbell-back-squat';
      else if (exName.includes('deadlift') || exName.includes('rdl')) mappedId = 'ex-rdl';
      else if (exName.includes('pulldown')) mappedId = 'ex-lat-pulldown';
      else if (exName.includes('row')) mappedId = 'ex-chest-supported-row';
      else if (exName.includes('overhead') || exName.includes('shoulder press')) mappedId = 'ex-seated-db-ohp';

      if (mappedId) {
        importedMaxByExercise[mappedId] = Math.max(importedMaxByExercise[mappedId] ?? 0, e1rm);
      }
      rowsImported += 1;
    }

    return {
      format: 'HEVY_STRONG',
      importedFoodLogs: [],
      importedMaxByExercise,
      rowsImported,
    };
  }

  // Detect MyFitnessPal / Nutrition CSV (Date, Meal, Food/Name, Calories, Protein, Fat, Carbs)
  if (header.includes('calor') || header.includes('kcal') || header.includes('protein')) {
    const cols = lines[0].split(',').map((c) => c.trim().toLowerCase().replace(/^"|"$/g, ''));
    const dateIdx = cols.findIndex((c) => c.includes('date'));
    const mealIdx = cols.findIndex((c) => c.includes('meal'));
    const nameIdx = cols.findIndex((c) => c.includes('food') || c.includes('name'));
    const kcalIdx = cols.findIndex((c) => c.includes('calor') || c.includes('kcal'));
    const protIdx = cols.findIndex((c) => c.includes('protein'));
    const fatIdx = cols.findIndex((c) => c.includes('fat'));
    const carbIdx = cols.findIndex((c) => c.includes('carb'));
    const fiberIdx = cols.findIndex((c) => c.includes('fiber'));

    const importedFoodLogs: FoodLogEntry[] = [];
    for (let i = 1; i < lines.length; i += 1) {
      const parts = lines[i].split(',').map((p) => p.trim().replace(/^"|"$/g, ''));
      const kcal = Number(parts[kcalIdx] ?? 0);
      const proteinG = Number(parts[protIdx] ?? 0);
      if (kcal <= 0 && proteinG <= 0) continue;

      const rawMeal = (parts[mealIdx] ?? 'LUNCH').toUpperCase();
      const meal: MealSlot =
        rawMeal.includes('BREAK')
          ? 'BREAKFAST'
          : rawMeal.includes('DINNER')
            ? 'DINNER'
            : rawMeal.includes('SNACK')
              ? 'SNACK'
              : 'LUNCH';

      importedFoodLogs.push({
        id: `imp-${Date.now()}-${i}`,
        date: parts[dateIdx] && /^\d{4}-\d{2}-\d{2}/.test(parts[dateIdx]) ? parts[dateIdx].slice(0, 10) : todayIso,
        meal,
        foodItemId: 'imported-csv',
        foodName: parts[nameIdx] || `Imported ${meal} Entry`,
        portion: { kind: 'SERVINGS', value: 1 },
        resolvedGrams: 100,
        kcal: Math.round(kcal),
        proteinG: Number(proteinG.toFixed(1)),
        fatG: Number((Number(parts[fatIdx] ?? 0) || 0).toFixed(1)),
        carbG: Number((Number(parts[carbIdx] ?? 0) || 0).toFixed(1)),
        fiberG: Number((Number(parts[fiberIdx] ?? 0) || 0).toFixed(1)),
        method: 'MANUAL',
        confidence: { level: 'MEDIUM', reason: 'Imported from CSV export.' },
      });
    }

    return {
      format: 'MYFITNESSPAL',
      importedFoodLogs,
      importedMaxByExercise: {},
      rowsImported: importedFoodLogs.length,
    };
  }

  return { format: 'UNKNOWN', importedFoodLogs: [], importedMaxByExercise: {}, rowsImported: 0 };
}
