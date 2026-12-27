import type { MuscleGroup } from './types';

/**
 * Hides superficial enveloping sheets (fascia, bursae, septa, retinacula) so the
 * sculpted anatomical muscles underneath are crisp and clearly visible like a medical atlas.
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
    n.includes('arch')
  );
}

/**
 * Maps Z-Anatomy / BodyParts3D clinical node names to our app's MuscleGroup taxonomy.
 */
export function mapAnatomyNameToMuscleGroup(rawName: string): MuscleGroup | null {
  const n = rawName.toLowerCase();
  if (isObstructiveConnectiveMesh(n)) return null;

  if (n.includes('pectoralis')) return 'CHEST';

  if (n.includes('deltoid')) {
    if (n.includes('clavicular')) return 'FRONT_DELTS';
    if (n.includes('spinal')) return 'REAR_DELTS';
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
    n.includes('levator scapulae')
  ) {
    return 'BACK';
  }

  if (n.includes('biceps brachii') || n.includes('brachialis') || n.includes('brachioradialis')) {
    return 'BICEPS';
  }

  if (n.includes('triceps') || n.includes('anconeus')) {
    return 'TRICEPS';
  }

  if (
    n.includes('rectus abdominis') ||
    n.includes('abdominal oblique') ||
    n.includes('transversus abdominis') ||
    n.includes('pyramidalis')
  ) {
    return 'ABS';
  }

  if (
    n.includes('rectus femoris') ||
    n.includes('vastus lateralis') ||
    n.includes('vastus medialis') ||
    n.includes('vastus intermedius') ||
    n.includes('sartorius')
  ) {
    return 'QUADS';
  }

  if (
    n.includes('biceps femoris') ||
    n.includes('semitendinosus') ||
    n.includes('semimembranosus')
  ) {
    return 'HAMSTRINGS';
  }

  if (
    n.includes('gluteus') ||
    n.includes('tensor fasciae') ||
    n.includes('piriformis')
  ) {
    return 'GLUTES';
  }

  if (
    n.includes('gastrocnemius') ||
    n.includes('soleus') ||
    n.includes('tibialis') ||
    n.includes('plantaris')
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
