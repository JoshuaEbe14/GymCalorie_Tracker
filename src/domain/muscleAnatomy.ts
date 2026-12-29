import type { MuscleGroup } from './types';

export interface MuscleGroupAnatomy {
  /** Short gym-floor name, e.g. "Chest" */
  label: string;
  /** The individual anatomical muscles that make up this training group */
  muscles: string[];
  /** What the group does, in plain language */
  action: string;
  /** Typical lifts that target it */
  trainedBy: string;
}

/**
 * The anatomical muscles behind each training group. Shown when a muscle is tapped on the 3D model
 * (or picked from the stimulus rings) so "Back" or "Core" is never a black box.
 * Kept in step with `mapAnatomyNameToMuscleGroup`, which assigns the model's meshes to these groups.
 */
export const MUSCLE_GROUP_ANATOMY: Record<MuscleGroup, MuscleGroupAnatomy> = {
  CHEST: {
    label: 'Chest',
    muscles: [
      'Pectoralis major · clavicular head (upper chest)',
      'Pectoralis major · sternocostal head (mid chest)',
      'Pectoralis major · abdominal part (lower chest)',
      'Pectoralis minor',
    ],
    action: 'Pushes the arms forward and draws them across the body.',
    trainedBy: 'Bench press, incline press, push-ups, flyes',
  },
  BACK: {
    label: 'Lats / Back',
    muscles: [
      'Latissimus dorsi',
      'Trapezius · upper, middle & lower fibres',
      'Rhomboid major & minor',
      'Teres major',
      'Erector spinae · iliocostalis, longissimus, spinalis',
      'Levator scapulae',
    ],
    action: 'Pulls the arms down and back, squeezes the shoulder blades and holds the spine upright.',
    trainedBy: 'Pull-ups, rows, lat pulldowns, deadlifts',
  },
  FRONT_DELTS: {
    label: 'Front Delts',
    muscles: ['Deltoid · anterior (clavicular) fibres'],
    action: 'Raises the arm forward and assists every pressing movement.',
    trainedBy: 'Overhead press, incline press, front raises',
  },
  SIDE_DELTS: {
    label: 'Side Delts',
    muscles: ['Deltoid · lateral (acromial) fibres'],
    action: 'Lifts the arm out to the side and builds shoulder width.',
    trainedBy: 'Lateral raises, overhead press, upright rows',
  },
  REAR_DELTS: {
    label: 'Rear Delts',
    muscles: ['Deltoid · posterior (spinal) fibres', 'Infraspinatus', 'Teres minor'],
    action: 'Pulls the arm backward and rotates the shoulder outward.',
    trainedBy: 'Face pulls, reverse flyes, wide rows',
  },
  BICEPS: {
    label: 'Biceps',
    muscles: ['Biceps brachii · long & short head', 'Brachialis', 'Brachioradialis', 'Coracobrachialis'],
    action: 'Bends the elbow and turns the palm upward.',
    trainedBy: 'Curls, chin-ups, rows',
  },
  TRICEPS: {
    label: 'Triceps',
    muscles: ['Triceps brachii · long head', 'Triceps brachii · lateral head', 'Triceps brachii · medial head', 'Anconeus'],
    action: 'Straightens the elbow and locks out every press.',
    trainedBy: 'Dips, pushdowns, close-grip press, overhead extensions',
  },
  ABS: {
    label: 'Core',
    muscles: ['Rectus abdominis', 'External oblique', 'Internal oblique', 'Transversus abdominis', 'Pyramidalis'],
    action: 'Flexes and rotates the trunk and braces the spine under load.',
    trainedBy: 'Crunches, leg raises, planks, cable rotations',
  },
  QUADS: {
    label: 'Quads',
    muscles: [
      'Rectus femoris',
      'Vastus lateralis',
      'Vastus medialis',
      'Vastus intermedius',
      'Sartorius',
      'Adductor longus, brevis & magnus',
    ],
    action: 'Straightens the knee and drives you out of the bottom of a squat.',
    trainedBy: 'Squats, leg press, lunges, leg extensions',
  },
  HAMSTRINGS: {
    label: 'Hamstrings',
    muscles: ['Biceps femoris · long & short head', 'Semitendinosus', 'Semimembranosus'],
    action: 'Bends the knee and extends the hip.',
    trainedBy: 'Romanian deadlifts, leg curls, good mornings',
  },
  GLUTES: {
    label: 'Glutes',
    muscles: ['Gluteus maximus', 'Gluteus medius', 'Gluteus minimus', 'Tensor fasciae latae', 'Piriformis'],
    action: 'Extends and rotates the hip and keeps the pelvis level.',
    trainedBy: 'Hip thrusts, squats, deadlifts, split squats',
  },
  CALVES: {
    label: 'Calves',
    muscles: ['Gastrocnemius · medial & lateral head', 'Soleus', 'Tibialis anterior & posterior', 'Plantaris'],
    action: 'Points and flexes the foot and stabilises the ankle.',
    trainedBy: 'Standing & seated calf raises',
  },
};

export function muscleGroupLabel(group: MuscleGroup): string {
  return MUSCLE_GROUP_ANATOMY[group].label;
}
