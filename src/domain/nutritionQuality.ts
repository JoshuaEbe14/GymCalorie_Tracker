import type { BodyCompReport, FoodLogEntry, Sex } from './types';

export interface ProteinCategoryBreakdown {
  completeAnimalG: number;
  completePlantSoyG: number;
  complementaryPlantG: number;
  totalProteinG: number;
  items: Array<{
    key: 'ANIMAL' | 'PLANT_COMPLETE' | 'PLANT_COMPLEMENTARY';
    label: string;
    grams: number;
    pct: number;
    color: string;
    examples: string;
  }>;
}

export interface FatCategoryBreakdown {
  unsaturatedHealthyG: number; // MUFA + PUFA / Omega-3
  saturatedG: number;
  omega3RichG: number;
  totalFatG: number;
  saturatedPctOfTotalKcal: number;
  items: Array<{
    key: 'UNSATURATED' | 'OMEGA3' | 'SATURATED';
    label: string;
    grams: number;
    pct: number;
    color: string;
    note: string;
  }>;
}

export interface BodyFatDistributionRegion {
  id: 'VISCERAL' | 'TRUNK_SUBQ' | 'LOWER_SUBQ' | 'UPPER_SUBQ';
  label: string;
  kg: number;
  pctOfTotalFat: number;
  intensity: number; // 0..1 for visual heatmap glow
  status: 'LOW_HEALTHY' | 'MODERATE' | 'ELEVATED';
  description: string;
}

export interface BodyFatStorageAnalysis {
  sourceLabel: string;
  scanDate: string;
  totalFatMassKg: number;
  bodyFatPct: number;
  visceralFatAreaCm2: number;
  visceralStatus: 'HEALTHY' | 'WATCH' | 'HIGH';
  waistHipRatio: number;
  regions: BodyFatDistributionRegion[];
  insight: string;
}

/**
 * Classifies logged food entries into Protein Quality categories & Fat Quality categories
 * (Unsaturated/Healthy, Omega-3 rich, Saturated) for Cronometer-grade nutrition depth.
 */
export function categorizeDailyProteinsAndFats(
  logs: FoodLogEntry[]
): { proteins: ProteinCategoryBreakdown; fats: FatCategoryBreakdown } {
  let completeAnimalG = 0;
  let completePlantSoyG = 0;
  let complementaryPlantG = 0;

  let unsaturatedHealthyG = 0;
  let saturatedG = 0;
  let omega3RichG = 0;
  let totalKcal = 0;

  for (const entry of logs) {
    const name = entry.foodName.toLowerCase();
    totalKcal += entry.kcal;

    // Protein source categorization
    if (
      /\b(chicken|beef|turkey|salmon|fish|tuna|egg|yogurt|yoghurt|whey|cottage|milk|cheese|pork|shrimp|steak)\b/.test(
        name
      )
    ) {
      completeAnimalG += entry.proteinG;
    } else if (/\b(tofu|edamame|soy|tempeh|quinoa|pea protein|hemp)\b/.test(name)) {
      completePlantSoyG += entry.proteinG;
    } else {
      complementaryPlantG += entry.proteinG;
    }

    // Fat quality breakdown (grounded in USDA fatty-acid ratios per food type)
    let satRatio = 0.28;
    let omega3Ratio = 0.04;

    if (/\b(salmon|sardine|mackerel|chia|flax|walnut|fish)\b/.test(name)) {
      satRatio = 0.2;
      omega3Ratio = 0.28;
    } else if (/\b(olive oil|avocado|almond|peanut|nut|tofu|edamame|oats|seed)\b/.test(name)) {
      satRatio = 0.16;
      omega3Ratio = 0.08;
    } else if (/\b(beef|butter|cheese|milk|cream|pork|coconut|yogurt|cottage)\b/.test(name)) {
      satRatio = 0.45;
      omega3Ratio = 0.03;
    } else if (/\b(egg|chicken|turkey)\b/.test(name)) {
      satRatio = 0.3;
      omega3Ratio = 0.05;
    }

    const sat = entry.fatG * satRatio;
    const om3 = entry.fatG * omega3Ratio;
    const unsat = Math.max(0, entry.fatG - sat - om3);

    saturatedG += sat;
    omega3RichG += om3;
    unsaturatedHealthyG += unsat;
  }

  const totalProteinG = Number((completeAnimalG + completePlantSoyG + complementaryPlantG).toFixed(1));
  const safeProt = Math.max(0.1, totalProteinG);

  const totalFatG = Number((unsaturatedHealthyG + omega3RichG + saturatedG).toFixed(1));
  const safeFat = Math.max(0.1, totalFatG);

  return {
    proteins: {
      completeAnimalG: Number(completeAnimalG.toFixed(1)),
      completePlantSoyG: Number(completePlantSoyG.toFixed(1)),
      complementaryPlantG: Number(complementaryPlantG.toFixed(1)),
      totalProteinG,
      items: [
        {
          key: 'ANIMAL',
          label: 'Complete Animal & Dairy',
          grams: Number(completeAnimalG.toFixed(1)),
          pct: Math.round((completeAnimalG / safeProt) * 100),
          color: '#22f39b',
          examples: 'Chicken, Salmon, Eggs, Greek Yogurt, Whey (high leucine)',
        },
        {
          key: 'PLANT_COMPLETE',
          label: 'Complete Plant & Soy',
          grams: Number(completePlantSoyG.toFixed(1)),
          pct: Math.round((completePlantSoyG / safeProt) * 100),
          color: '#38bdf8',
          examples: 'Tofu, Edamame, Quinoa, Tempeh (all 9 EAAs)',
        },
        {
          key: 'PLANT_COMPLEMENTARY',
          label: 'Grains, Legumes & Nuts',
          grams: Number(complementaryPlantG.toFixed(1)),
          pct: Math.round((complementaryPlantG / safeProt) * 100),
          color: '#818cf8',
          examples: 'Oats, Lentils, Sourdough, Peanut Butter, Rice',
        },
      ],
    },
    fats: {
      unsaturatedHealthyG: Number(unsaturatedHealthyG.toFixed(1)),
      omega3RichG: Number(omega3RichG.toFixed(1)),
      saturatedG: Number(saturatedG.toFixed(1)),
      totalFatG,
      saturatedPctOfTotalKcal:
        totalKcal > 0 ? Number((((saturatedG * 9) / totalKcal) * 100).toFixed(1)) : 0,
      items: [
        {
          key: 'UNSATURATED',
          label: 'Unsaturated (MUFA / PUFA)',
          grams: Number(unsaturatedHealthyG.toFixed(1)),
          pct: Math.round((unsaturatedHealthyG / safeFat) * 100),
          color: '#22f39b',
          note: 'Heart-healthy primary fats (olive oil, nuts, avocado, lean meats)',
        },
        {
          key: 'OMEGA3',
          label: 'Omega-3 Anti-Inflammatory',
          grams: Number(omega3RichG.toFixed(1)),
          pct: Math.round((omega3RichG / safeFat) * 100),
          color: '#38bdf8',
          note: 'Supports recovery & joint health (salmon, chia, walnuts)',
        },
        {
          key: 'SATURATED',
          label: 'Saturated Fat',
          grams: Number(saturatedG.toFixed(1)),
          pct: Math.round((saturatedG / safeFat) * 100),
          color: '#f59e0b',
          note: 'Keep <10% of daily calories for cardiovascular longevity',
        },
      ],
    },
  };
}

/**
 * Estimates anatomical body-fat storage distribution (Visceral Deep Core, Subcutaneous Trunk,
 * Lower Body / Hips & Thighs, Upper Body / Arms) from the user's InBody 770 / DEXA scan
 * (or falls back cleanly to their latest biometric BF% + sex physiology).
 */
export function analyzeBodyFatStorage(params: {
  latestReport?: BodyCompReport;
  fallbackWeightKg: number;
  fallbackBfPct: number;
  sex: Sex;
  todayIso: string;
}): BodyFatStorageAnalysis {
  const { latestReport, fallbackWeightKg, fallbackBfPct, sex, todayIso } = params;

  const weightKg = latestReport?.weightKg ?? fallbackWeightKg;
  const bodyFatPct = latestReport?.bodyFatPct ?? fallbackBfPct;
  const totalFatMassKg = Number(
    (latestReport?.bodyFatMassKg ?? (weightKg * bodyFatPct) / 100).toFixed(1)
  );
  const vfa = latestReport?.visceralFatAreaCm2 ?? (sex === 'MALE' ? 58 : 46);
  const whr = latestReport?.waistHipRatio ?? (sex === 'MALE' ? 0.87 : 0.79);

  // Convert Visceral Fat Area (cm^2) into estimated visceral adipose mass (kg)
  // Typical physiological mapping: VFA 35 cm^2 -> ~0.7 kg visceral fat; VFA 100 cm^2 -> ~2.4 kg
  const visceralKg = Number(
    Math.min(totalFatMassKg * 0.35, Math.max(0.4, (vfa / 44) * 0.95)).toFixed(1)
  );
  const remainingSubq = Math.max(1, totalFatMassKg - visceralKg);

  // Use InBody segmental lean ratios & sex-specific depot tendencies to partition subcutaneous fat
  const seg = latestReport?.segmental;
  const lowerLeanBias =
    seg?.leftLegPct && seg?.trunkPct ? (seg.trunkPct - seg.leftLegPct) / 100 : 0;

  // Men tend to store slightly more subcutaneous trunk fat; women slightly more gluteofemoral (lower body)
  const baseTrunkShare = sex === 'MALE' ? 0.48 : 0.38;
  const baseLowerShare = sex === 'MALE' ? 0.34 : 0.45;
  const trunkShare = Math.min(0.58, Math.max(0.32, baseTrunkShare + (whr - 0.85) * 0.4));
  const lowerShare = Math.min(0.52, Math.max(0.26, baseLowerShare + lowerLeanBias * 0.15));
  const upperShare = Math.max(0.12, 1 - trunkShare - lowerShare);

  const trunkKg = Number((remainingSubq * trunkShare).toFixed(1));
  const lowerKg = Number((remainingSubq * lowerShare).toFixed(1));
  const upperKg = Number(Math.max(0.4, remainingSubq - trunkKg - lowerKg).toFixed(1));

  const safeTotal = Math.max(1, totalFatMassKg);
  const visceralStatus: BodyFatStorageAnalysis['visceralStatus'] =
    vfa < 80 ? 'HEALTHY' : vfa < 100 ? 'WATCH' : 'HIGH';

  const regions: BodyFatDistributionRegion[] = [
    {
      id: 'VISCERAL',
      label: 'Visceral Fat (Deep Core)',
      kg: visceralKg,
      pctOfTotalFat: Math.round((visceralKg / safeTotal) * 100),
      intensity: Math.min(1, vfa / 120),
      status: vfa < 80 ? 'LOW_HEALTHY' : vfa < 100 ? 'MODERATE' : 'ELEVATED',
      description: `VFA ${vfa} cm² (healthy <100 cm²). Stored around internal organs — responds fastest to calorie deficit & Zone 2 cardio.`,
    },
    {
      id: 'TRUNK_SUBQ',
      label: 'Subcutaneous Trunk & Waist',
      kg: trunkKg,
      pctOfTotalFat: Math.round((trunkKg / safeTotal) * 100),
      intensity: Math.min(1, trunkKg / (sex === 'MALE' ? 11 : 13)),
      status: trunkKg < (sex === 'MALE' ? 6 : 8) ? 'LOW_HEALTHY' : trunkKg < 10 ? 'MODERATE' : 'ELEVATED',
      description: `Waist-Hip Ratio ${whr.toFixed(2)}. Primary energy depot around abdomen & lower back.`,
    },
    {
      id: 'LOWER_SUBQ',
      label: 'Hips, Glutes & Thighs',
      kg: lowerKg,
      pctOfTotalFat: Math.round((lowerKg / safeTotal) * 100),
      intensity: Math.min(1, lowerKg / (sex === 'MALE' ? 9 : 13)),
      status: lowerKg < (sex === 'MALE' ? 5 : 9) ? 'LOW_HEALTHY' : 'MODERATE',
      description: 'Metabolically protective subcutaneous storage supporting hormone balance.',
    },
    {
      id: 'UPPER_SUBQ',
      label: 'Arms, Shoulders & Upper Back',
      kg: upperKg,
      pctOfTotalFat: Math.round((upperKg / safeTotal) * 100),
      intensity: Math.min(1, upperKg / 4.5),
      status: upperKg < 2.8 ? 'LOW_HEALTHY' : 'MODERATE',
      description: 'Thin subcutaneous layer over arms & shoulders — clears early during fat loss.',
    },
  ];

  const insight =
    visceralStatus === 'HEALTHY'
      ? `Your visceral fat area (${vfa} cm²) is in the healthy low-risk zone (<100 cm²), with ${totalFatMassKg} kg total fat distributed mainly as subcutaneous energy reserves.`
      : `Visceral fat (${vfa} cm²) is worth prioritizing — a steady 10–15% calorie deficit, high fiber (14g/1,000 kcal), and 2–3 weekly cardio sessions reduce visceral fat first.`;

  return {
    sourceLabel: latestReport ? `${latestReport.device} 770 Scan` : 'Estimated from Biometrics (Upload InBody 770 for exact map)',
    scanDate: latestReport?.date ?? todayIso,
    totalFatMassKg,
    bodyFatPct,
    visceralFatAreaCm2: vfa,
    visceralStatus,
    waistHipRatio: whr,
    regions,
    insight,
  };
}
