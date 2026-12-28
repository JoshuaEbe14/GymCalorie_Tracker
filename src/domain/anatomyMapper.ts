import type { MuscleGroup, Sex } from './types';

export interface AnatomyModelSpec {
  sex: Sex;
  /** Commercial drop-in path (e.g., CGTrader / TurboSquid male & female GLB pack) */
  commercialUrl: string;
  /** Bundled open-source Z-Anatomy fallback GLB */
  fallbackUrl: string;
  /** Applies smooth anatomical female proportion morph when falling back to male-only open GLB */
  applyFemaleMorphOnFallback: boolean;
}

/**
 * Resolves the 3D anatomy GLB model for the user's sex.
 * Supports seamless drop-in of purchased Male & Female GLB packs at
 * `/models/male/muscular.glb` and `/models/female/muscular.glb` with zero code changes,
 * while automatically providing an anatomically proportioned female 3D mesh out of the box.
 */
export function resolveAnatomyModelSpec(sex: Sex): AnatomyModelSpec {
  if (sex === 'FEMALE') {
    return {
      sex: 'FEMALE',
      commercialUrl: '/models/female/muscular.glb',
      fallbackUrl: '/models/muscular.glb',
      applyFemaleMorphOnFallback: true,
    };
  }
  return {
    sex: 'MALE',
    commercialUrl: '/models/male/muscular.glb',
    fallbackUrl: '/models/muscular.glb',
    applyFemaleMorphOnFallback: false,
  };
}

/**
 * Hides superficial enveloping sheets (fascia, bursae, septa, retinacula, platysma) so the
 * sculpted anatomical muscles underneath are crisp and clearly visible.
 */
export function isObstructiveConnectiveMesh(rawName: string): boolean {
  const n = rawName.toLowerCase();
  return (
    n.includes('fascia') ||
    n.includes('bursa') ||
    n.includes('septum') ||
    n.includes('retinaculum') ||
    n.includes('sheath') ||
    n.includes('aponeurosis') ||
    n.includes('ligament') ||
    n.includes('membrane') ||
    n.includes('arch') ||
    n.includes('platysma')
  );
}

/**
 * Identifies exposed facial, cranial, jaw, eye, and throat muscles in anatomical scans
 * so they can be replaced with a clean, smooth holographic head & face silhouette
 * (avoiding an exposed skull/eye-socket look while keeping neck SCM & traps intact).
 */
export function isHeadOrFacialMesh(rawName: string): boolean {
  const n = rawName.toLowerCase();
  if (n.includes('sternocleidomastoid') || n.includes('trapezius') || n.includes('scalene')) {
    return false;
  }
  return /orbicul|zygomat|nasal|frontal|occipit|temporal|masseter|buccin|labii|mental|risor|procer|corrug|auricul|epicran|pteryg|digastr|mylohy|geniohy|stylohy|palpeb|anguli|scalp|galea|pharyn|laryn|thyro-?aryten|crico|thyrohy|sternohy|sternothyr|omohy|gloss|lingual|uvul|palat|rectus ocul|oblique.*eye|stapedius|tensor tympani|levator veli|salpingo|aryepiglott|vocalis|depressor septi|compressor naris|dilator naris|caninus|incisiv|modiolus/i.test(
    n
  );
}

/**
 * Maps BOTH Z-Anatomy / BodyParts3D Latin clinical node names AND commercial
 * 20-group fitness GLB pack names (e.g., CGTrader / TurboSquid male & female packs)
 * to our app's unified MuscleGroup taxonomy.
 */
export function mapAnatomyNameToMuscleGroup(rawName: string): MuscleGroup | null {
  const n = rawName.toLowerCase().replace(/[_-]/g, ' ');
  if (isObstructiveConnectiveMesh(n)) return null;

  if (n.includes('pectoralis') || n.includes('chest') || /\bpecs?\b/.test(n)) return 'CHEST';

  if (n.includes('deltoid') || n.includes('delt') || n.includes('shoulder')) {
    if (n.includes('clavicular') || n.includes('front') || n.includes('anterior')) return 'FRONT_DELTS';
    if (n.includes('spinal') || n.includes('rear') || n.includes('posterior')) return 'REAR_DELTS';
    return 'SIDE_DELTS';
  }
  if (n.includes('infraspinatus') || n.includes('teres minor')) return 'REAR_DELTS';

  if (
    n.includes('latissimus') ||
    n.includes('trapezius') ||
    n.includes('rhomboid') ||
    n.includes('teres major') ||
    n.includes('iliocostalis') ||
    n.includes('longissimus') ||
    n.includes('spinalis') ||
    n.includes('levator scapulae') ||
    /\blats?\b/.test(n) ||
    /\btraps?\b/.test(n) ||
    n.includes('upper_back') ||
    n.includes('lower_back') ||
    n.includes('middle_back') ||
    /\bback\b/.test(n)
  ) {
    return 'BACK';
  }

  if (
    n.includes('biceps brachii') ||
    n.includes('brachialis') ||
    n.includes('brachioradialis') ||
    n.includes('forearm') ||
    /\bbiceps?\b/.test(n)
  ) {
    return 'BICEPS';
  }

  if (n.includes('triceps') || n.includes('anconeus') || /\btricep\b/.test(n)) {
    return 'TRICEPS';
  }

  if (
    n.includes('rectus abdominis') ||
    n.includes('abdominal oblique') ||
    n.includes('transversus abdominis') ||
    n.includes('pyramidalis') ||
    n.includes('oblique') ||
    /\babs\b/.test(n) ||
    /\bcore\b/.test(n)
  ) {
    return 'ABS';
  }

  if (
    n.includes('rectus femoris') ||
    n.includes('vastus lateralis') ||
    n.includes('vastus medialis') ||
    n.includes('vastus intermedius') ||
    n.includes('sartorius') ||
    n.includes('quad') ||
    n.includes('adductor')
  ) {
    return 'QUADS';
  }

  if (
    n.includes('biceps femoris') ||
    n.includes('semitendinosus') ||
    n.includes('semimembranosus') ||
    n.includes('hamstring')
  ) {
    return 'HAMSTRINGS';
  }

  if (
    n.includes('gluteus') ||
    n.includes('tensor fasciae') ||
    n.includes('piriformis') ||
    n.includes('glute')
  ) {
    return 'GLUTES';
  }

  if (
    n.includes('gastrocnemius') ||
    n.includes('soleus') ||
    n.includes('tibialis') ||
    n.includes('plantaris') ||
    n.includes('calves') ||
    /\bcalf\b/.test(n)
  ) {
    return 'CALVES';
  }

  return null;
}

/**
 * Identifies visceral abdominal fat & organ structures inside visceral.glb
 * (Greater/Lesser omentum are the primary anatomical visceral adipose depots!).
 */
export function classifyVisceralMesh(rawName: string): 'OMENTUM_VISCERAL_FAT' | 'ABDOMINAL_ORGAN' | 'OTHER' {
  const n = rawName.toLowerCase();
  if (n.includes('omentum') || n.includes('mesocolon') || n.includes('mesentery') || n.includes('meso-')) {
    return 'OMENTUM_VISCERAL_FAT';
  }
  if (
    n.includes('liver') ||
    n.includes('stomach') ||
    n.includes('colon') ||
    n.includes('intestin') ||
    n.includes('jejunum') ||
    n.includes('ileum') ||
    n.includes('duodenum') ||
    n.includes('pancrea') ||
    n.includes('spleen') ||
    n.includes('kidney') ||
    n.includes('gallbladder')
  ) {
    return 'ABDOMINAL_ORGAN';
  }
  return 'OTHER';
}

/** Formats clinical Z-Anatomy names cleanly for display (e.g. "Rectus abdominis muscle.l" -> "Rectus Abdominis Muscle (Left)") */
export function formatClinicalAnatomyLabel(rawName: string): string {
  const trimmed = rawName.replace(/[()]/g, '').trim();
  let side = '';
  let base = trimmed;
  if (base.endsWith('.l')) {
    side = ' (Left)';
    base = base.slice(0, -2);
  } else if (base.endsWith('.r')) {
    side = ' (Right)';
    base = base.slice(0, -2);
  }
  base = base.replace(/_/g, ' ').replace(/\.\d+$/, '').trim();
  const titleCased = base
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return `${titleCased}${side}`;
}
