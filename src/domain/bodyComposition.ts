import type { BodyRegion } from './anatomyMapper';
import type { BodyCompReport, MuscleGroup, Sex } from './types';

/** The five segments an InBody / DEXA segmental lean analysis reports on. */
export type BodySegmentId = 'RIGHT_ARM' | 'LEFT_ARM' | 'TRUNK' | 'RIGHT_LEG' | 'LEFT_LEG';

/**
 * How a segment's lean mass compares with its typical band. Segments the scan did not measure are
 * ESTIMATED and never rated: an estimate gives every segment the same % of ideal, so rating it
 * against bands of different widths would invent differences between arms, trunk and legs.
 */
export type LeanStatus = 'BELOW' | 'IN_RANGE' | 'ABOVE' | 'ESTIMATED';

/** Display order: the model faces the viewer, so its right side comes first (left of the screen). */
export const BODY_SEGMENT_ORDER: BodySegmentId[] = ['RIGHT_ARM', 'LEFT_ARM', 'TRUNK', 'RIGHT_LEG', 'LEFT_LEG'];

export interface BodySegmentAnatomy {
  label: string;
  region: BodyRegion;
  /** The matching segment on the other side of the body, if there is one */
  mirror: BodySegmentId | null;
  /** The main muscles that make up the segment's lean mass */
  muscles: string[];
  /** Training groups that load this segment */
  trainedBy: MuscleGroup[];
}

const ARM_MUSCLES = [
  'Deltoid (shoulder cap)',
  'Biceps brachii & brachialis',
  'Triceps brachii',
  'Forearm flexors & extensors',
  'Hand muscles',
];
const LEG_MUSCLES = [
  'Gluteals & hip rotators',
  'Quadriceps',
  'Hamstrings',
  'Adductors',
  'Calf & shin muscles',
  'Foot muscles',
];
const ARM_GROUPS: MuscleGroup[] = ['BICEPS', 'TRICEPS', 'FRONT_DELTS', 'SIDE_DELTS', 'REAR_DELTS'];
const LEG_GROUPS: MuscleGroup[] = ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES'];

/**
 * What sits inside each segment. Kept in step with `mapAnatomyNameToBodyRegion`, which sorts the
 * 3D model's muscles into the same arm / trunk / leg segments.
 */
export const BODY_SEGMENT_ANATOMY: Record<BodySegmentId, BodySegmentAnatomy> = {
  RIGHT_ARM: { label: 'Right Arm', region: 'ARM', mirror: 'LEFT_ARM', muscles: ARM_MUSCLES, trainedBy: ARM_GROUPS },
  LEFT_ARM: { label: 'Left Arm', region: 'ARM', mirror: 'RIGHT_ARM', muscles: ARM_MUSCLES, trainedBy: ARM_GROUPS },
  TRUNK: {
    label: 'Trunk',
    region: 'TRUNK',
    mirror: null,
    muscles: [
      'Pectorals',
      'Latissimus dorsi & trapezius',
      'Rhomboids & rotator cuff',
      'Spinal erectors',
      'Abdominals & obliques',
      'Neck & rib-cage muscles',
    ],
    trainedBy: ['CHEST', 'BACK', 'ABS'],
  },
  RIGHT_LEG: { label: 'Right Leg', region: 'LEG', mirror: 'LEFT_LEG', muscles: LEG_MUSCLES, trainedBy: LEG_GROUPS },
  LEFT_LEG: { label: 'Left Leg', region: 'LEG', mirror: 'RIGHT_LEG', muscles: LEG_MUSCLES, trainedBy: LEG_GROUPS },
};

/**
 * Band of "% of ideal lean mass" a segment normally falls in. These follow the scales printed on
 * the InBody result sheet: arms 85-115 %, trunk and legs 90-110 %.
 */
export const LEAN_RANGE_PCT: Record<BodyRegion, { low: number; high: number }> = {
  ARM: { low: 85, high: 115 },
  TRUNK: { low: 90, high: 110 },
  LEG: { low: 90, high: 110 },
};

/** Left-right or upper-lower gaps of this many percentage points are worth acting on. */
export const LEAN_IMBALANCE_PTS = 5;

/**
 * Share of fat-free mass an ideally proportioned adult carries in each segment (one arm, the
 * trunk, one leg). The rest is head, neck and bone mineral. Approximate DEXA / BIA proportions;
 * the male values reproduce the bundled sample InBody 770 sheet. Used to estimate a segment when
 * the scan did not report it.
 */
const SEGMENT_SHARE_OF_FFM: Record<Sex, Record<BodyRegion, number>> = {
  MALE: { ARM: 0.0565, TRUNK: 0.4505, LEG: 0.1567 },
  FEMALE: { ARM: 0.049, TRUNK: 0.452, LEG: 0.158 },
};

/** InBody-style ideal: a reference BMI at a reference body-fat level for the person's height. */
const IDEAL_BODY: Record<Sex, { bmi: number; leanFraction: number }> = {
  MALE: { bmi: 22, leanFraction: 0.85 },
  FEMALE: { bmi: 21.5, leanFraction: 0.77 },
};

/** Typical skeletal-muscle share of fat-free mass, for when no scan has measured it. */
const SMM_SHARE_OF_FFM: Record<Sex, number> = { MALE: 0.57, FEMALE: 0.55 };

const SEGMENT_REPORT_KEYS: Record<
  BodySegmentId,
  { kg: keyof NonNullable<BodyCompReport['segmental']>; pct: keyof NonNullable<BodyCompReport['segmental']> }
> = {
  RIGHT_ARM: { kg: 'rightArmKg', pct: 'rightArmPct' },
  LEFT_ARM: { kg: 'leftArmKg', pct: 'leftArmPct' },
  TRUNK: { kg: 'trunkKg', pct: 'trunkPct' },
  RIGHT_LEG: { kg: 'rightLegKg', pct: 'rightLegPct' },
  LEFT_LEG: { kg: 'leftLegKg', pct: 'leftLegPct' },
};

export interface SegmentLeanRegion {
  id: BodySegmentId;
  label: string;
  /** Lean mass in the segment (muscle plus the water and, in the trunk, organs it contains) */
  leanKg: number;
  /** Lean mass as a percentage of the ideal for the person's height; 100 = ideal */
  pctOfIdeal: number;
  /** This segment's share of the lean mass across all five segments */
  shareOfLeanPct: number;
  status: LeanStatus;
  rangeLowPct: number;
  rangeHighPct: number;
  /** True when the scan reported this segment; false when it was estimated from body size */
  measured: boolean;
  /**
   * True when the kilograms came straight from the scan. A scan that gave only a "% of ideal"
   * still counts as measured, but its kilograms are worked out from that % and are approximate.
   */
  leanKgMeasured: boolean;
  description: string;
}

export type MuscleDistributionBasis =
  /** Every segment came from the scan's segmental lean analysis */
  | 'SCAN_SEGMENTAL'
  /** A scan exists but did not report (all of) the segments */
  | 'SCAN_ESTIMATED'
  /** No scan: estimated from height, weight, sex and body-fat % */
  | 'ESTIMATE';

export interface MuscleDistributionAnalysis {
  basis: MuscleDistributionBasis;
  sourceLabel: string;
  scanDate: string;
  /** Weight minus fat mass */
  leanBodyMassKg: number;
  skeletalMuscleKg: number;
  skeletalMuscleMeasured: boolean;
  regions: SegmentLeanRegion[];
  /** Highest and lowest segment by % of ideal; null when the segments are estimates (all equal) */
  strongestId: BodySegmentId | null;
  weakestId: BodySegmentId | null;
  /** Left arm minus right arm, in percentage points of ideal; 0 unless the scan measured both arms */
  armGapPts: number;
  /** Left leg minus right leg, in percentage points of ideal; 0 unless the scan measured both legs */
  legGapPts: number;
  /**
   * Upper body (arms and trunk) minus legs, in percentage points of ideal; 0 unless the scan
   * measured all five segments
   */
  upperLowerGapPts: number;
  insight: string;
}

/**
 * The most recent report by scan date. Reports are stored in the order they were added, which is
 * not always date order (an older scan can be entered later), so "the last one" is not "the
 * latest". When two share a date, the one added last wins.
 */
export function latestBodyCompReport<T extends Pick<BodyCompReport, 'date'>>(reports: readonly T[]): T | undefined {
  let latest: T | undefined;
  for (const report of reports) {
    if (!latest || report.date.localeCompare(latest.date) >= 0) latest = report;
  }
  return latest;
}

/** Name of the device behind a body-composition report, for source pills and captions. */
export function bodyCompSourceLabel(report: Pick<BodyCompReport, 'device'> | undefined): string {
  if (!report) return 'Biometric Estimate';
  switch (report.device) {
    case 'INBODY':
      return 'InBody Scan';
    case 'DEXA':
      return 'DEXA Scan';
    case 'BIOIMPEDANCE_SCALE':
      return 'Smart Scale Scan';
    default:
      return 'Body Scan';
  }
}

export function classifyLeanStatus(pctOfIdeal: number, region: BodyRegion): Exclude<LeanStatus, 'ESTIMATED'> {
  const { low, high } = LEAN_RANGE_PCT[region];
  if (pctOfIdeal < low) return 'BELOW';
  if (pctOfIdeal > high) return 'ABOVE';
  return 'IN_RANGE';
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const positive = (value: number | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;

function describeSegment(status: LeanStatus, region: BodyRegion): string {
  if (status === 'ESTIMATED') {
    return 'Estimated from your height, weight, sex and body-fat %, so it is not rated against a typical band. A scan with segmental values replaces this with a measurement.';
  }
  const { low, high } = LEAN_RANGE_PCT[region];
  const kind = region === 'ARM' ? 'an arm' : region === 'LEG' ? 'a leg' : 'the trunk';
  const band = `the typical ${low}–${high}% band for ${kind}`;
  if (status === 'BELOW') {
    return `Below ${band}. Progressive overload on the lifts that load it, with protein at target, builds it up fastest.`;
  }
  if (status === 'ABOVE') return `Above ${band} — one of your stronger areas.`;
  return `Inside ${band}.`;
}

/**
 * Works out where the user's lean (muscle) mass sits — right arm, left arm, trunk, right leg and
 * left leg — from the latest InBody / DEXA scan's segmental lean analysis. Segments the scan did
 * not report (or everything, when there is no scan) are estimated from height, weight, sex and
 * body-fat %, and flagged as estimates.
 */
export function analyzeMuscleDistribution(params: {
  latestReport?: BodyCompReport;
  fallbackWeightKg: number;
  fallbackBfPct: number;
  sex: Sex;
  heightCm: number;
  todayIso: string;
}): MuscleDistributionAnalysis {
  const { latestReport, fallbackWeightKg, fallbackBfPct, sex, heightCm, todayIso } = params;

  const weightKg = positive(latestReport?.weightKg) ?? Math.max(30, fallbackWeightKg);
  const bodyFatPct = Math.min(65, Math.max(3, positive(latestReport?.bodyFatPct) ?? fallbackBfPct));
  const fatMassKg = positive(latestReport?.bodyFatMassKg) ?? (weightKg * bodyFatPct) / 100;
  const leanBodyMassKg = Math.max(15, weightKg - fatMassKg);

  const heightM = Math.min(2.3, Math.max(1.2, heightCm / 100));
  const ideal = IDEAL_BODY[sex];
  const idealLeanKg = ideal.bmi * heightM * heightM * ideal.leanFraction;
  const shares = SEGMENT_SHARE_OF_FFM[sex];

  const seg = latestReport?.segmental;
  const raw = BODY_SEGMENT_ORDER.map((id) => {
    const region = BODY_SEGMENT_ANATOMY[id].region;
    const idealKg = idealLeanKg * shares[region];
    const scanKg = positive(seg?.[SEGMENT_REPORT_KEYS[id].kg]);
    const scanPct = positive(seg?.[SEGMENT_REPORT_KEYS[id].pct]);
    const measured = scanKg !== undefined || scanPct !== undefined;
    const leanKg = scanKg ?? (scanPct !== undefined ? (scanPct / 100) * idealKg : leanBodyMassKg * shares[region]);
    const pctOfIdeal = scanPct ?? (leanKg / idealKg) * 100;
    return { id, region, leanKg, pctOfIdeal, measured, leanKgMeasured: scanKg !== undefined };
  });

  const totalSegmentKg = raw.reduce((sum, r) => sum + r.leanKg, 0);
  const regions: SegmentLeanRegion[] = raw.map((r) => {
    // Rate the rounded figure the user sees, so "90% of ideal" never reads as below a 90% band
    const pctOfIdeal = round(r.pctOfIdeal, 1);
    const status: LeanStatus = r.measured ? classifyLeanStatus(pctOfIdeal, r.region) : 'ESTIMATED';
    return {
      id: r.id,
      label: BODY_SEGMENT_ANATOMY[r.id].label,
      leanKg: round(r.leanKg, 2),
      pctOfIdeal,
      shareOfLeanPct: round((r.leanKg / Math.max(0.1, totalSegmentKg)) * 100, 1),
      status,
      rangeLowPct: LEAN_RANGE_PCT[r.region].low,
      rangeHighPct: LEAN_RANGE_PCT[r.region].high,
      measured: r.measured,
      leanKgMeasured: r.leanKgMeasured,
      description: describeSegment(status, r.region),
    };
  });

  const measuredCount = regions.filter((r) => r.measured).length;
  const basis: MuscleDistributionBasis = !latestReport
    ? 'ESTIMATE'
    : measuredCount === regions.length
      ? 'SCAN_SEGMENTAL'
      : 'SCAN_ESTIMATED';

  // A gap only means something between two measurements: an estimated segment sits at the
  // whole-body average, so comparing it with a measured one would report a difference nobody measured.
  const byId = (id: BodySegmentId) => regions.find((r) => r.id === id)!;
  const pct = (id: BodySegmentId) => byId(id).pctOfIdeal;
  const bothMeasured = (a: BodySegmentId, b: BodySegmentId) => byId(a).measured && byId(b).measured;
  const armsCompared = bothMeasured('LEFT_ARM', 'RIGHT_ARM');
  const legsCompared = bothMeasured('LEFT_LEG', 'RIGHT_LEG');
  const upperLowerCompared = measuredCount === regions.length;
  const armGapPts = armsCompared ? round(pct('LEFT_ARM') - pct('RIGHT_ARM'), 1) : 0;
  const legGapPts = legsCompared ? round(pct('LEFT_LEG') - pct('RIGHT_LEG'), 1) : 0;
  const upperLowerGapPts = upperLowerCompared
    ? round((pct('LEFT_ARM') + pct('RIGHT_ARM') + pct('TRUNK')) / 3 - (pct('LEFT_LEG') + pct('RIGHT_LEG')) / 2, 1)
    : 0;

  // Ranking segments only means something when the scan actually measured them
  const ranked = measuredCount >= 2 ? [...regions].filter((r) => r.measured).sort((a, b) => b.pctOfIdeal - a.pctOfIdeal) : [];
  const strongest = ranked[0];
  const weakest = ranked[ranked.length - 1];
  const hasSpread = strongest !== undefined && weakest !== undefined && strongest.pctOfIdeal - weakest.pctOfIdeal > 0.05;

  const skeletalMuscleMeasured = positive(latestReport?.skeletalMuscleKg) !== undefined;
  const skeletalMuscleKg = round(
    positive(latestReport?.skeletalMuscleKg) ?? leanBodyMassKg * SMM_SHARE_OF_FFM[sex],
    1
  );

  let insight: string;
  if (basis !== 'SCAN_SEGMENTAL' && measuredCount === 0) {
    const overall = Math.round(regions[0].pctOfIdeal);
    insight =
      `Estimated from your height, weight, sex and body-fat %: lean mass is about ${overall}% of the ideal for your height. ` +
      'Without a segmental scan every segment gets the same share — add an InBody or DEXA scan with segmental values to see how your arms, trunk and legs really compare.';
  } else {
    const parts: string[] = [];
    if (hasSpread) {
      parts.push(
        `Most developed: ${strongest.label} (${strongest.pctOfIdeal}% of ideal). Least: ${weakest.label} (${weakest.pctOfIdeal}%).`
      );
    }
    if (!upperLowerCompared) {
      // Arms-and-trunk against legs needs all five segments; nothing to say with some missing
    } else if (upperLowerGapPts >= LEAN_IMBALANCE_PTS) {
      parts.push(
        `Your upper body leads your legs by ${upperLowerGapPts} points — extra quad, hamstring and glute volume would even it out.`
      );
    } else if (upperLowerGapPts <= -LEAN_IMBALANCE_PTS) {
      parts.push(
        `Your legs lead your upper body by ${Math.abs(upperLowerGapPts)} points — more chest, back and shoulder volume would even it out.`
      );
    } else {
      parts.push(`Upper and lower body are within ${Math.abs(upperLowerGapPts)} points of each other.`);
    }
    if (Math.abs(armGapPts) >= LEAN_IMBALANCE_PTS) {
      parts.push(
        `Arms differ by ${Math.abs(armGapPts)} points — start single-arm work with the ${armGapPts > 0 ? 'right' : 'left'} side.`
      );
    }
    if (Math.abs(legGapPts) >= LEAN_IMBALANCE_PTS) {
      parts.push(
        `Legs differ by ${Math.abs(legGapPts)} points — start single-leg work with the ${legGapPts > 0 ? 'right' : 'left'} side.`
      );
    }
    if (measuredCount < regions.length) {
      const estimated = regions.filter((r) => !r.measured).map((r) => r.label.toLowerCase());
      const list = estimated.length > 1 ? `${estimated.slice(0, -1).join(', ')} and ${estimated[estimated.length - 1]}` : estimated[0];
      parts.push(
        `The scan did not report the ${list}, so ${estimated.length > 1 ? 'those are estimates' : 'that is an estimate'} and ${estimated.length > 1 ? 'are' : 'is'} left out of these comparisons.`
      );
    }
    insight = parts.join(' ');
  }

  return {
    basis,
    sourceLabel: bodyCompSourceLabel(latestReport),
    scanDate: latestReport?.date ?? todayIso,
    leanBodyMassKg: round(leanBodyMassKg, 1),
    skeletalMuscleKg,
    skeletalMuscleMeasured,
    regions,
    strongestId: hasSpread ? strongest.id : null,
    weakestId: hasSpread ? weakest.id : null,
    armGapPts,
    legGapPts,
    upperLowerGapPts,
    insight,
  };
}
