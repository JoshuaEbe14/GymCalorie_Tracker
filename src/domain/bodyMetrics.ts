import { EvidenceRegistry } from './evidenceRegistry';
import { computeAgeYears } from './safetyGuard';
import type {
  BFPEstimate,
  BmiBand,
  BmiBandSet,
  BodyCompReport,
  BodyFatBand,
  BodyMeasurement,
  BodyTypeAssessment,
  BodyTypePhenotype,
  DecisionRecord,
  Goal,
  Sex,
  TrainingHistory,
  UserProfile,
  WHtRResult,
} from './types';

export const BodyMetricsCalculator = {
  /** BM-1: BMI = weight_kg / (height_m ^ 2) */
  calculateBmi(heightCm: number, weightKg: number): number {
    const heightM = Math.max(0.5, heightCm / 100);
    return Number((weightKg / (heightM * heightM)).toFixed(1));
  },

  /** BM-1 & BM-2: Standard WHO vs Ethnicity-Adjusted Asian/NICE NG246 cutoffs */
  classifyBmi(bmi: number, bandSet: BmiBandSet): BmiBand {
    if (bmi < 18.5) return 'UNDERWEIGHT';
    if (bandSet === 'ASIAN') {
      if (bmi < 23.0) return 'NORMAL';
      if (bmi < 27.5) return 'OVERWEIGHT';
      if (bmi < 32.5) return 'OBESE_CLASS_1';
      if (bmi < 37.5) return 'OBESE_CLASS_2';
      return 'OBESE_CLASS_3';
    }
    if (bmi < 25.0) return 'NORMAL';
    if (bmi < 30.0) return 'OVERWEIGHT';
    if (bmi < 35.0) return 'OBESE_CLASS_1';
    if (bmi < 40.0) return 'OBESE_CLASS_2';
    return 'OBESE_CLASS_3';
  },

  /** BM-4: Waist-to-Height Ratio & AHA/IDF waist cutoffs */
  calculateWhtr(waistCm: number, heightCm: number, sex: Sex, bandSet: BmiBandSet): WHtRResult {
    const ratio = Number((waistCm / Math.max(100, heightCm)).toFixed(2));
    let tier: WHtRResult['tier'] = 'HEALTHY';
    if (ratio < 0.4) tier = 'UNDER';
    else if (ratio < 0.5) tier = 'HEALTHY';
    else if (ratio < 0.6) tier = 'INCREASED_CENTRAL_ADIPOSITY';
    else tier = 'HIGH_RISK';

    const cutoff =
      bandSet === 'ASIAN'
        ? sex === 'MALE'
          ? 90
          : 80
        : sex === 'MALE'
          ? 102
          : 88;

    return {
      ratio,
      tier,
      waistCutoffExceeded: waistCm >= cutoff,
      citationIds: ['BM-4'],
    };
  },

  /** BM-5: ACE Descriptive BF% Bands */
  classifyBodyFat(pct: number, sex: Sex): BodyFatBand {
    if (sex === 'MALE') {
      if (pct <= 5) return 'ESSENTIAL';
      if (pct <= 13) return 'ATHLETES';
      if (pct <= 17) return 'FITNESS';
      if (pct <= 24) return 'AVERAGE';
      return 'OBESE';
    }
    if (pct <= 13) return 'ESSENTIAL';
    if (pct <= 20) return 'ATHLETES';
    if (pct <= 24) return 'FITNESS';
    if (pct <= 31) return 'AVERAGE';
    return 'OBESE';
  },

  /** BM-7: U.S. Navy Circumference Formula (MEDIUM confidence, +/-3.5%) */
  estimateBodyFatNavy(
    sex: Sex,
    heightCm: number,
    waistCm: number,
    neckCm: number,
    hipCm?: number
  ): BFPEstimate | null {
    if (heightCm <= 0 || waistCm <= 0 || neckCm <= 0) return null;
    let pct: number;
    if (sex === 'MALE') {
      const diff = waistCm - neckCm;
      if (diff <= 1) return null;
      pct = 495 / (1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm)) - 450;
    } else {
      if (!hipCm || hipCm <= 0) return null;
      const sum = waistCm + hipCm - neckCm;
      if (sum <= 1) return null;
      pct = 495 / (1.29579 - 0.35004 * Math.log10(sum) + 0.221 * Math.log10(heightCm)) - 450;
    }
    const clamped = Number(Math.max(4, Math.min(55, pct)).toFixed(1));
    return {
      pct: clamped,
      marginPct: 3.5,
      method: 'NAVY_TAPE',
      confidence: {
        level: 'MEDIUM',
        reason: 'U.S. Navy tape circumference estimate (~ +/-3.5% vs DEXA, BM-7).',
      },
      band: this.classifyBodyFat(clamped, sex),
    };
  },

  /** BM-7: Deurenberg BMI fallback formula (LOW confidence, +/-4.1% SEE) */
  estimateBodyFatFromBmi(bmi: number, age: number, sex: Sex): BFPEstimate {
    const sexVal = sex === 'MALE' ? 1 : 0;
    const raw = 1.2 * bmi + 0.23 * age - 10.8 * sexVal - 5.4;
    const clamped = Number(Math.max(5, Math.min(55, raw)).toFixed(1));
    return {
      pct: clamped,
      marginPct: 4.1,
      method: 'DEURENBERG_BMI',
      confidence: {
        level: 'LOW',
        reason: 'Estimated from BMI + age + sex (Deurenberg formula, +/-4.1% SEE). Add tape measurements or a scan to improve accuracy (BM-7).',
      },
      band: this.classifyBodyFat(clamped, sex),
    };
  },

  /** BM-7: Priority DEXA > Navy Tape > Bioimpedance > Deurenberg */
  resolveBodyFat(
    profile: UserProfile,
    measurements: BodyMeasurement[],
    reports: BodyCompReport[]
  ): BFPEstimate {
    const sortedReports = [...reports]
      .filter((r) => r.confirmedByUser)
      .sort((a, b) => b.date.localeCompare(a.date));

    const dexa = sortedReports.find((r) => r.device === 'DEXA');
    if (dexa) {
      return {
        pct: Number(dexa.bodyFatPct.toFixed(1)),
        marginPct: 1.5,
        method: 'DEXA',
        confidence: {
          level: 'HIGH',
          reason: `From confirmed DEXA report on ${dexa.date} (BM-7).`,
        },
        band: this.classifyBodyFat(dexa.bodyFatPct, profile.sex),
      };
    }

    const sortedMeas = [...measurements].sort((a, b) => b.date.localeCompare(a.date));
    const latestWithTape = sortedMeas.find(
      (m) => m.waistCm && m.neckCm && (profile.sex === 'MALE' || m.hipCm)
    );
    if (latestWithTape?.waistCm && latestWithTape?.neckCm) {
      const navy = this.estimateBodyFatNavy(
        profile.sex,
        profile.heightCm,
        latestWithTape.waistCm,
        latestWithTape.neckCm,
        latestWithTape.hipCm
      );
      if (navy) return navy;
    }

    const bioReport = sortedReports[0];
    if (bioReport) {
      return {
        pct: Number(bioReport.bodyFatPct.toFixed(1)),
        marginPct: 3.5,
        method: 'BIOIMPEDANCE',
        confidence: {
          level: 'MEDIUM',
          reason: `From ${bioReport.device} scan on ${bioReport.date}. Compare strictly across same-device trends (BM-7).`,
        },
        band: this.classifyBodyFat(bioReport.bodyFatPct, profile.sex),
      };
    }

    const latestScaleBf = sortedMeas.find((m) => m.bodyFatPct !== undefined);
    if (latestScaleBf?.bodyFatPct !== undefined) {
      return {
        pct: Number(latestScaleBf.bodyFatPct.toFixed(1)),
        marginPct: 4.0,
        method: 'BIOIMPEDANCE',
        confidence: {
          level: 'LOW',
          reason: 'From smart scale / manual BF% entry; bioimpedance drifts several points from DEXA (BM-7).',
        },
        band: this.classifyBodyFat(latestScaleBf.bodyFatPct, profile.sex),
      };
    }

    const latestWeight = sortedMeas[0]?.weightKg ?? 75;
    const bmi = this.calculateBmi(profile.heightCm, latestWeight);
    const age = computeAgeYears(profile.birthDate);
    return this.estimateBodyFatFromBmi(bmi, age, profile.sex);
  },

  leanBodyMass(weightKg: number, bodyFatPct: number): number {
    return Number((weightKg * (1 - bodyFatPct / 100)).toFixed(1));
  },

  /** BM-8: Katch-McArdle when reliable LBM exists, otherwise Mifflin-St Jeor */
  calculateBmr(
    sex: Sex,
    weightKg: number,
    heightCm: number,
    age: number,
    lbmKg?: number,
    lbmReliable = false
  ): { bmr: number; equation: 'KATCH_MCARDLE' | 'MIFFLIN_ST_JEOR' } {
    if (lbmKg && lbmReliable && lbmKg > 25) {
      return {
        bmr: Math.round(370 + 21.6 * lbmKg),
        equation: 'KATCH_MCARDLE',
      };
    }
    const base = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'MALE' ? 5 : -161);
    return {
      bmr: Math.round(base),
      equation: 'MIFFLIN_ST_JEOR',
    };
  },

  /** JD-1: Quick starting maintenance heuristic (31 to 40 kcal/kg) */
  quickMaintenance(weightKg: number, activityLevel: TrainingHistory['activityLevel']): number {
    const multipliers: Record<TrainingHistory['activityLevel'], number> = {
      SEDENTARY: 31,
      LIGHT: 33,
      MODERATE: 35,
      ACTIVE: 38,
      VERY_ACTIVE: 40,
    };
    return Math.round(weightKg * multipliers[activityLevel]);
  },
};

export const BodyTypeClassifier = {
  /** Classifies into 7 evidence-based phenotypes (Module 1) */
  classify(
    profile: UserProfile,
    weightKg: number,
    bfp: BFPEstimate,
    waistCm?: number,
    selfReported?: BodyTypePhenotype
  ): BodyTypeAssessment {
    const bmi = BodyMetricsCalculator.calculateBmi(profile.heightCm, weightKg);
    const bmiBand = BodyMetricsCalculator.classifyBmi(bmi, profile.bmiBandSet);
    const whtr = waistCm
      ? BodyMetricsCalculator.calculateWhtr(waistCm, profile.heightCm, profile.sex, profile.bmiBandSet)
      : undefined;

    const obeseBfCutoff = profile.sex === 'MALE' ? 25 : 32;
    const nwoBfCutoff = profile.sex === 'MALE' ? 25 : 35;
    const athleticBfMax = profile.sex === 'MALE' ? 15 : 23;

    let computed: BodyTypePhenotype = 'AVERAGE';
    let explanation = '';
    const ruleIds = ['BM-1', 'BM-3', 'BM-5', 'BM-7'];
    if (profile.bmiBandSet === 'ASIAN') ruleIds.push('BM-2');
    if (whtr) ruleIds.push('BM-4');

    if (bmiBand === 'UNDERWEIGHT') {
      computed = 'UNDERWEIGHT';
      explanation = `BMI (${bmi}) is below 18.5. Prioritize gradual lean muscle gain and sufficient energy availability.`;
    } else if (
      (bmiBand === 'OVERWEIGHT' || bmiBand.startsWith('OBESE')) &&
      bfp.pct <= athleticBfMax &&
      (!whtr || whtr.ratio < 0.5)
    ) {
      computed = 'MUSCULAR_HIGH_BMI';
      explanation = `BMI (${bmi}) reads elevated, but BF% (~${bfp.pct}%) and central adiposity are athletic — classic muscular BMI false positive (BM-3).`;
    } else if (bmiBand === 'NORMAL' && (bfp.pct >= nwoBfCutoff || (whtr && whtr.ratio >= 0.5))) {
      computed = 'SKINNY_FAT';
      ruleIds.push('BM-6');
      explanation = `BMI (${bmi}) is in the normal band, yet BF% (~${bfp.pct}%) or WHtR suggests Normal-Weight Obesity ("skinny fat"). Body recomposition with progressive resistance training is ideal (BM-6, JD-3).`;
    } else if (bfp.pct <= athleticBfMax && bmiBand === 'NORMAL') {
      computed = 'LEAN_ATHLETIC';
      explanation = `Both BMI (${bmi}) and estimated BF% (~${bfp.pct}%) sit in lean, athletic ranges.`;
    } else if (bmiBand.startsWith('OBESE') || bfp.pct >= obeseBfCutoff + 5) {
      computed = 'OBESE';
      explanation = `BMI (${bmi}, ${bmiBand.replace(/_/g, ' ').toLowerCase()}) and BF% (~${bfp.pct}%) indicate substantial fat-loss headroom. Protein will scale to lean mass/height (JD-7).`;
    } else if (bmiBand === 'OVERWEIGHT' || bfp.pct >= obeseBfCutoff) {
      computed = 'OVERWEIGHT';
      explanation = `Elevated BMI (${bmi}) and BF% (~${bfp.pct}%). A sustainable 10-20% deficit or recomposition approach fits well.`;
    } else {
      computed = 'AVERAGE';
      explanation = `Balanced BMI (${bmi}) and moderate BF% (~${bfp.pct}%). Both recomposition and targeted cut/lean-bulk phases are viable.`;
    }

    return {
      selfReported,
      computed,
      bmi,
      bmiBand,
      whtr,
      bodyFatPct: bfp.pct,
      bfMethod: bfp.method,
      confidence: bfp.confidence,
      explanation,
      citations: EvidenceRegistry.cite(ruleIds),
    };
  },

  compareWithSelfReport(
    selfReported: BodyTypePhenotype | undefined,
    computed: BodyTypePhenotype
  ): { matches: boolean; message: string } {
    if (!selfReported) {
      return {
        matches: true,
        message: 'No self-reported body type provided; using computed biometric phenotype.',
      };
    }
    if (selfReported === computed) {
      return {
        matches: true,
        message: `Your self-assessment aligns with the biometric classification (${computed.replace(/_/g, ' ')}).`,
      };
    }
    return {
      matches: false,
      message: `You selected ${selfReported.replace(/_/g, ' ')}, while biometrics point to ${computed.replace(/_/g, ' ')}. Both are kept side-by-side; adding waist/neck tape or a scan refines accuracy.`,
    };
  },

  suggestMeasurementToImprove(assessment: BodyTypeAssessment): string | null {
    if (assessment.confidence.level === 'LOW') {
      return 'Add waist & neck (plus hip for women) tape measurements to upgrade BF% confidence from LOW to MEDIUM (+/-3.5%), or upload a DEXA/InBody scan (BM-7).';
    }
    if (!assessment.whtr) {
      return 'Add a waist circumference measurement to unlock Waist-to-Height Ratio (WHtR) central-adiposity tracking (BM-4).';
    }
    return null;
  },

  isRecompCandidate(assessment: BodyTypeAssessment, history: TrainingHistory): boolean {
    if (history.liftingYears < 1.5) return true;
    if (history.weeksSinceLastConsistentTraining >= 8) return true;
    if (
      assessment.computed === 'SKINNY_FAT' ||
      assessment.computed === 'OVERWEIGHT' ||
      assessment.computed === 'OBESE'
    ) {
      return true;
    }
    return false;
  },
};

export const BodyCompReportAnalyzer = {
  validateReport(
    report: BodyCompReport,
    recentWeights: BodyMeasurement[]
  ): { valid: boolean; warnings: string[] } {
    const warnings: string[] = [];
    if (report.bodyFatPct < 3 || report.bodyFatPct > 65) {
      return { valid: false, warnings: ['Body fat % is outside physiological bounds (3-65%).'] };
    }
    if (report.weightKg < 30 || report.weightKg > 300) {
      return { valid: false, warnings: ['Weight is outside physiological bounds (30-300 kg).'] };
    }
    if (report.skeletalMuscleKg > report.weightKg * 0.75) {
      warnings.push('Skeletal muscle mass appears unusually high relative to total weight — verify scan units.');
    }
    const latest = [...recentWeights].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest && Math.abs(latest.weightKg - report.weightKg) > 4) {
      warnings.push(
        `Report weight (${report.weightKg} kg) differs from recent scale weight (${latest.weightKg} kg) by >4 kg.`
      );
    }
    return { valid: true, warnings };
  },

  analyzeTrend(
    reports: BodyCompReport[],
    goal: Goal,
    userId: string
  ): {
    sameDeviceComparable: boolean;
    fatMassDeltaKg?: number;
    muscleMassDeltaKg?: number;
    bfDeltaPct?: number;
    advice: string[];
    decisionRecord?: DecisionRecord;
  } {
    const confirmed = [...reports]
      .filter((r) => r.confirmedByUser)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (confirmed.length < 2) {
      return {
        sameDeviceComparable: false,
        advice: ['Upload at least two scans from the same device type (e.g., two DEXA or two InBody scans) for reliable trend tracking (BM-7).'],
      };
    }
    const latest = confirmed[confirmed.length - 1];
    const priorSameDevice = [...confirmed]
      .slice(0, -1)
      .reverse()
      .find((r) => r.device === latest.device);

    if (!priorSameDevice) {
      return {
        sameDeviceComparable: false,
        advice: [
          `Latest scan is ${latest.device}, while prior scans used different devices. Compare only same-device trends to avoid cross-device drift (BM-7).`,
        ],
      };
    }

    const oldFatKg = priorSameDevice.weightKg * (priorSameDevice.bodyFatPct / 100);
    const newFatKg = latest.weightKg * (latest.bodyFatPct / 100);
    const fatMassDeltaKg = Number((newFatKg - oldFatKg).toFixed(2));
    const muscleMassDeltaKg = Number((latest.skeletalMuscleKg - priorSameDevice.skeletalMuscleKg).toFixed(2));
    const bfDeltaPct = Number((latest.bodyFatPct - priorSameDevice.bodyFatPct).toFixed(1));

    const advice: string[] = [];
    const ruleIds = ['BM-7'];

    if (goal.type === 'FAT_LOSS' && muscleMassDeltaKg <= -0.7) {
      ruleIds.push('JD-4', 'JD-7', 'JT-7');
      advice.push(
        `Skeletal muscle dipped by ${Math.abs(muscleMassDeltaKg)} kg between ${latest.device} scans. Consider slowing your deficit toward 0.5%/wk (JD-4), keeping protein at 2.3-3.1 g/kg LBM (JD-7), and maintaining 1-2 RIR set effort (JT-7).`
      );
    } else if (fatMassDeltaKg < -0.5 && muscleMassDeltaKg >= 0) {
      ruleIds.push('JD-3');
      advice.push(
        `Strong recomposition trend: fat mass dropped ${Math.abs(fatMassDeltaKg)} kg while skeletal muscle changed ${muscleMassDeltaKg >= 0 ? '+' : ''}${muscleMassDeltaKg} kg.`
      );
    } else {
      advice.push(
        `Same-device (${latest.device}) trend: BF% ${bfDeltaPct >= 0 ? '+' : ''}${bfDeltaPct}%, fat mass ${fatMassDeltaKg >= 0 ? '+' : ''}${fatMassDeltaKg} kg, skeletal muscle ${muscleMassDeltaKg >= 0 ? '+' : ''}${muscleMassDeltaKg} kg.`
      );
    }

    const decisionRecord: DecisionRecord = {
      decisionId: `dec-bc-${Date.now()}`,
      userId,
      domain: 'BODY_COMP_ANALYSIS',
      timestamp: new Date().toISOString(),
      inputs: {
        device: latest.device,
        fromDate: priorSameDevice.date,
        toDate: latest.date,
        fatMassDeltaKg,
        muscleMassDeltaKg,
      },
      ruleIdsApplied: ruleIds,
      oldValue: `${priorSameDevice.bodyFatPct}% BF / ${priorSameDevice.skeletalMuscleKg} kg SMM`,
      newValue: `${latest.bodyFatPct}% BF / ${latest.skeletalMuscleKg} kg SMM`,
      plainLanguageSummary: advice[0],
      confidence: {
        level: latest.device === 'DEXA' ? 'HIGH' : 'MEDIUM',
        reason: `Same-device comparison (${latest.device}) across ${priorSameDevice.date} -> ${latest.date}.`,
      },
    };

    return {
      sameDeviceComparable: true,
      fatMassDeltaKg,
      muscleMassDeltaKg,
      bfDeltaPct,
      advice,
      decisionRecord,
    };
  },
};
