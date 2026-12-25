export interface WeightObjectItem {
  id: string;
  name: string;
  pluralName: string;
  emoji: string;
  weightKg: number;
  funFact: string;
}

export interface WeightEquivalentMatch {
  objectId: string;
  emoji: string;
  objectName: string;
  count: number; // e.g., 1.2 or 14
  displayHeadline: string; // e.g., "1.2 Hippopotamuses" or "15 Giant Pandas"
  funFact: string;
  volumeKg: number;
}

export interface UnlockedAchievement {
  id: string;
  title: string;
  emoji: string;
  description: string;
  unlockedAt: string;
}

export const WEIGHT_OBJECTS_CATALOG: WeightObjectItem[] = [
  { id: 'corgi', name: 'Pembroke Corgi', pluralName: 'Pembroke Corgis', emoji: '🐕', weightKg: 12, funFact: 'Pure loaf-shaped power.' },
  { id: 'golden', name: 'Golden Retriever', pluralName: 'Golden Retrievers', emoji: '🦮', weightKg: 32, funFact: 'Very good boys, surprisingly heavy.' },
  { id: 'keg', name: 'Full Beer Keg', pluralName: 'Full Beer Kegs', emoji: '🛢️', weightKg: 72, funFact: 'Classic strongman carry weight.' },
  { id: 'panda', name: 'Giant Panda', pluralName: 'Giant Pandas', emoji: '🐼', weightKg: 105, funFact: 'Powered strictly by bamboo and naps.' },
  { id: 'baby-elephant', name: 'Newborn Elephant', pluralName: 'Newborn Elephants', emoji: '🐘', weightKg: 120, funFact: 'Adorable and already over 2 plates.' },
  { id: 'vending-machine', name: 'Snack Vending Machine', pluralName: 'Snack Vending Machines', emoji: '🍫', weightKg: 290, funFact: 'Zero shaking required.' },
  { id: 'grand-piano', name: 'Concert Grand Piano', pluralName: 'Concert Grand Pianos', emoji: '🎹', weightKg: 380, funFact: 'Lifted with pristine form.' },
  { id: 'polar-bear', name: 'Adult Polar Bear', pluralName: 'Adult Polar Bears', emoji: '🐻‍❄️', weightKg: 450, funFact: 'Arctic apex predator weight class.' },
  { id: 'cow', name: 'Dairy Cow', pluralName: 'Dairy Cows', emoji: '🐄', weightKg: 680, funFact: 'Respectable farm-strength tonnage.' },
  { id: 'giraffe', name: 'Adult Giraffe', pluralName: 'Adult Giraffes', emoji: '🦒', weightKg: 950, funFact: 'Tallest PR in the gym.' },
  { id: 'mini-cooper', name: 'Classic Mini Cooper', pluralName: 'Classic Mini Coopers', emoji: '🚗', weightKg: 1200, funFact: 'Could literally re-park a compact car.' },
  { id: 'hippo', name: 'Hippopotamus', pluralName: 'Hippopotamuses', emoji: '🦛', weightKg: 1500, funFact: 'Heavier than a small SUV.' },
  { id: 'tesla', name: 'Electric Sedan', pluralName: 'Electric Sedans', emoji: '⚡', weightKg: 1850, funFact: 'Battery pack included.' },
  { id: 'rhino', name: 'White Rhinoceros', pluralName: 'White Rhinoceroses', emoji: '🦏', weightKg: 2300, funFact: 'Built like an armored tank.' },
  { id: 'minibus', name: 'Shuttle Minibus', pluralName: 'Shuttle Minibuses', emoji: '🚐', weightKg: 3400, funFact: 'Enough room for the whole gym crew.' },
  { id: 'orca', name: 'Orca Whale', pluralName: 'Orca Whales', emoji: '🐋', weightKg: 4500, funFact: 'Ocean heavyweight division.' },
  { id: 'african-elephant', name: 'African Bush Elephant', pluralName: 'African Bush Elephants', emoji: '🐘', weightKg: 6000, funFact: 'The largest land animal on Earth!' },
  { id: 'trex', name: 'Adult T-Rex', pluralName: 'Adult T-Rexes', emoji: '🦖', weightKg: 8000, funFact: 'Prehistoric leg-day energy.' },
  { id: 'fire-truck', name: 'Fire Engine', pluralName: 'Fire Engines', emoji: '🚒', weightKg: 11500, funFact: 'Sirens blaring — absolute monster session.' },
  { id: 'london-bus', name: 'Double-Decker Bus', pluralName: 'Double-Decker Buses', emoji: '🚌', weightKg: 12600, funFact: 'Two full decks of iron moved.' },
  { id: 'grey-whale', name: 'Grey Whale', pluralName: 'Grey Whales', emoji: '🐳', weightKg: 16000, funFact: 'Deep-sea tonnage unlocked.' },
  { id: 'semi-truck', name: 'Semi-Trailer Truck', pluralName: 'Semi-Trailer Trucks', emoji: '🚛', weightKg: 20000, funFact: 'Highway freight-level volume.' },
  { id: 'humpback', name: 'Humpback Whale', pluralName: 'Humpback Whales', emoji: '🐋', weightKg: 30000, funFact: 'Legendary whale-scale volume!' },
  { id: 'space-shuttle', name: 'Space Shuttle Orbiter', pluralName: 'Space Shuttle Orbiters', emoji: '🚀', weightKg: 78000, funFact: 'Cleared for orbital liftoff.' },
];

/**
 * Picks a cute, random real-world object whose weight matches the total volume lifted
 * (either ~1 single object or a fun clean count like "3.2 Polar Bears" or "12 Giant Pandas").
 */
export function pickRandomWeightEquivalent(
  volumeKg: number,
  excludeObjectId?: string,
  rng: () => number = Math.random
): WeightEquivalentMatch {
  const safeVol = Math.max(20, Math.round(volumeKg));

  // Prefer objects where count is between 0.8 and 18 so the comparison feels vivid & funny
  let candidates = WEIGHT_OBJECTS_CATALOG.filter((obj) => {
    const ratio = safeVol / obj.weightKg;
    return ratio >= 0.75 && ratio <= 16;
  });

  if (candidates.length === 0) {
    // Fallback to closest 4 items
    candidates = [...WEIGHT_OBJECTS_CATALOG]
      .sort((a, b) => Math.abs(a.weightKg - safeVol) - Math.abs(b.weightKg - safeVol))
      .slice(0, 4);
  }

  if (excludeObjectId && candidates.length > 1) {
    candidates = candidates.filter((c) => c.id !== excludeObjectId);
  }

  const chosen = candidates[Math.floor(rng() * candidates.length)] ?? WEIGHT_OBJECTS_CATALOG[0];
  const rawCount = safeVol / chosen.weightKg;
  const roundedCount =
    rawCount >= 10 ? Math.round(rawCount) : Number(rawCount.toFixed(1));
  const isSingle = roundedCount >= 0.9 && roundedCount <= 1.1;

  const displayHeadline = isSingle
    ? `1 ${chosen.name}`
    : `${roundedCount} ${chosen.pluralName}`;

  return {
    objectId: chosen.id,
    emoji: chosen.emoji,
    objectName: chosen.name,
    count: isSingle ? 1 : roundedCount,
    displayHeadline,
    funFact: chosen.funFact,
    volumeKg: safeVol,
  };
}

interface BadgeRule {
  id: string;
  title: string;
  emoji: string;
  description: string;
  check: (stats: { sessionVolKg: number; lifetimeVolKg: number; totalWorkouts: number }) => boolean;
}

const BADGE_RULES: BadgeRule[] = [
  {
    id: 'ach-first-workout',
    title: 'First Session Logged',
    emoji: '🎉',
    description: 'Completed your first tracked workout session.',
    check: ({ totalWorkouts }) => totalWorkouts >= 1,
  },
  {
    id: 'ach-grand-piano',
    title: 'Piano Mover',
    emoji: '🎹',
    description: 'Lifted at least 1,000 kg in a single workout.',
    check: ({ sessionVolKg }) => sessionVolKg >= 1000,
  },
  {
    id: 'ach-hippo-club',
    title: 'Hippo Club',
    emoji: '🦛',
    description: 'Moved 3,000+ kg in a single session.',
    check: ({ sessionVolKg }) => sessionVolKg >= 3000,
  },
  {
    id: 'ach-elephant-lifter',
    title: 'Elephant Lifter',
    emoji: '🐘',
    description: 'Lifted 6,000+ kg in one workout — African Elephant tier!',
    check: ({ sessionVolKg }) => sessionVolKg >= 6000,
  },
  {
    id: 'ach-trex-power',
    title: 'T-Rex Strength',
    emoji: '🦖',
    description: 'Crushed 10,000+ kg in a single session.',
    check: ({ sessionVolKg }) => sessionVolKg >= 10000,
  },
  {
    id: 'ach-consistency-5',
    title: 'Consistency Streak',
    emoji: '🔥',
    description: 'Completed 5 tracked workout sessions.',
    check: ({ totalWorkouts }) => totalWorkouts >= 5,
  },
  {
    id: 'ach-whale-lifetime',
    title: 'Whale Tonnage',
    emoji: '🐋',
    description: 'Surpassed 30,000 kg total lifetime volume.',
    check: ({ lifetimeVolKg }) => lifetimeVolKg >= 30000,
  },
];

export function evaluateNewAchievements(
  stats: { sessionVolKg: number; lifetimeVolKg: number; totalWorkouts: number },
  alreadyUnlockedIds: Set<string>,
  nowIso = new Date().toISOString()
): UnlockedAchievement[] {
  const newlyUnlocked: UnlockedAchievement[] = [];
  for (const rule of BADGE_RULES) {
    if (!alreadyUnlockedIds.has(rule.id) && rule.check(stats)) {
      newlyUnlocked.push({
        id: rule.id,
        title: rule.title,
        emoji: rule.emoji,
        description: rule.description,
        unlockedAt: nowIso,
      });
    }
  }
  return newlyUnlocked;
}
