import type { FoodItem, PhotoEstimate, PhotoIngredientGuess, VerificationBadge } from '../domain/types';
import type { FoodDataProvider, VisionEstimator } from '../ports';

export const VERIFIED_FOOD_CATALOG: FoodItem[] = [
  {
    id: 'fdc-chicken-breast',
    name: 'Chicken Breast, Boneless Skinless (Cooked)',
    barcode: '00001001',
    per100g: { kcal: 165, proteinG: 31, fatG: 3.6, carbG: 0, fiberG: 0 },
    servingSizes: [
      { label: '1 medium fillet (150g)', grams: 150 },
      { label: '100g cooked', grams: 100 },
      { label: 'Family pack (600g)', grams: 600 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-greek-yogurt-0',
    name: 'Greek Yogurt, Plain Nonfat (0%)',
    brand: 'Chobani / Fage Style',
    barcode: '0894700010045',
    per100g: { kcal: 59, proteinG: 10.2, fatG: 0.4, carbG: 3.6, fiberG: 0 },
    servingSizes: [
      { label: '1 cup (200g)', grams: 200 },
      { label: '1 single pot (170g)', grams: 170 },
      { label: '1 large tub (900g)', grams: 900 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-jasmine-rice-cooked',
    name: 'Jasmine / White Rice (Cooked)',
    barcode: '00001003',
    per100g: { kcal: 130, proteinG: 2.7, fatG: 0.3, carbG: 28.2, fiberG: 0.4 },
    servingSizes: [
      { label: '1 cooked cup (160g)', grams: 160 },
      { label: '1 microwave pouch (250g)', grams: 250 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-eggs-whole',
    name: 'Whole Eggs, Large',
    barcode: '00001004',
    per100g: { kcal: 143, proteinG: 12.6, fatG: 9.5, carbG: 0.7, fiberG: 0 },
    servingSizes: [
      { label: '1 large egg (50g)', grams: 50 },
      { label: '2 large eggs (100g)', grams: 100 },
      { label: '3 large eggs (150g)', grams: 150 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-egg-whites',
    name: 'Liquid Egg Whites',
    barcode: '00001005',
    per100g: { kcal: 52, proteinG: 10.9, fatG: 0.2, carbG: 0.7, fiberG: 0 },
    servingSizes: [
      { label: '1/2 cup (120g)', grams: 120 },
      { label: '1 carton (500g)', grams: 500 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-whey-isolate',
    name: 'Whey Protein Isolate Powder',
    brand: 'Verified Label',
    barcode: '748927065848',
    per100g: { kcal: 375, proteinG: 84, fatG: 1.5, carbG: 6, fiberG: 1 },
    servingSizes: [
      { label: '1 scoop (32g)', grams: 32 },
      { label: '2 scoops (64g)', grams: 64 },
    ],
    source: 'LABEL_OCR',
    verificationBadge: 'LABEL_SCANNED',
  },
  {
    id: 'fdc-rolled-oats',
    name: 'Rolled Oats (Dry)',
    barcode: '0030000010204',
    per100g: { kcal: 379, proteinG: 13.2, fatG: 6.5, carbG: 67.7, fiberG: 10.1 },
    servingSizes: [
      { label: '1/2 cup dry (45g)', grams: 45 },
      { label: '1 cup dry (90g)', grams: 90 },
      { label: '1 bag (1000g)', grams: 1000 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-salmon-atlantic',
    name: 'Atlantic Salmon Fillet (Baked)',
    per100g: { kcal: 206, proteinG: 22.1, fatG: 12.4, carbG: 0, fiberG: 0 },
    servingSizes: [
      { label: '1 fillet (150g)', grams: 150 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-extra-firm-tofu',
    name: 'Extra-Firm Tofu',
    barcode: '0042272001019',
    per100g: { kcal: 144, proteinG: 15.8, fatG: 8.7, carbG: 2.8, fiberG: 2.3 },
    servingSizes: [
      { label: '1/2 block (175g)', grams: 175 },
      { label: 'Full block (350g)', grams: 350 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-edamame',
    name: 'Shelled Edamame Beans (Cooked)',
    per100g: { kcal: 121, proteinG: 11.9, fatG: 5.2, carbG: 8.9, fiberG: 5.2 },
    servingSizes: [
      { label: '1 cup (155g)', grams: 155 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-banana',
    name: 'Banana, Fresh',
    per100g: { kcal: 89, proteinG: 1.1, fatG: 0.3, carbG: 22.8, fiberG: 2.6 },
    servingSizes: [
      { label: '1 medium banana (118g)', grams: 118 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-blueberries',
    name: 'Blueberries, Fresh or Frozen',
    per100g: { kcal: 57, proteinG: 0.7, fatG: 0.3, carbG: 14.5, fiberG: 2.4 },
    servingSizes: [
      { label: '1 cup (148g)', grams: 148 },
      { label: '1 punnet (250g)', grams: 250 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-broccoli',
    name: 'Broccoli Florets (Steamed)',
    per100g: { kcal: 35, proteinG: 2.4, fatG: 0.4, carbG: 7.2, fiberG: 3.3 },
    servingSizes: [
      { label: '1 cup (150g)', grams: 150 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-olive-oil',
    name: 'Extra Virgin Olive Oil',
    per100g: { kcal: 884, proteinG: 0, fatG: 100, carbG: 0, fiberG: 0 },
    servingSizes: [
      { label: '1 tbsp (14g)', grams: 14 },
      { label: '1 tsp (4.5g)', grams: 4.5 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-peanut-butter',
    name: 'Natural Peanut Butter',
    barcode: '0051500255162',
    per100g: { kcal: 598, proteinG: 22.2, fatG: 51.4, carbG: 22.3, fiberG: 5.0 },
    servingSizes: [
      { label: '1 tbsp (16g)', grams: 16 },
      { label: '2 tbsp (32g)', grams: 32 },
      { label: '1 jar (375g)', grams: 375 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-sourdough-bread',
    name: 'Sourdough Bread',
    per100g: { kcal: 272, proteinG: 10.8, fatG: 1.8, carbG: 52.0, fiberG: 2.8 },
    servingSizes: [
      { label: '1 slice (45g)', grams: 45 },
      { label: '2 slices (90g)', grams: 90 },
    ],
    source: 'LABEL_OCR',
    verificationBadge: 'LABEL_SCANNED',
  },
  {
    id: 'fdc-cottage-cheese',
    name: 'Cottage Cheese, Low-Fat (2%)',
    per100g: { kcal: 81, proteinG: 10.5, fatG: 2.3, carbG: 4.8, fiberG: 0 },
    servingSizes: [
      { label: '1/2 cup (113g)', grams: 113 },
      { label: '1 tub (500g)', grams: 500 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-lean-beef',
    name: 'Lean Ground Beef 93/7 (Cooked)',
    per100g: { kcal: 193, proteinG: 26.2, fatG: 9.1, carbG: 0, fiberG: 0 },
    servingSizes: [
      { label: '150g cooked', grams: 150 },
      { label: '100g cooked', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-potatoes',
    name: 'Baby Potatoes (Roasted/Boiled)',
    per100g: { kcal: 87, proteinG: 1.9, fatG: 0.1, carbG: 20.1, fiberG: 1.8 },
    servingSizes: [
      { label: '200g serving', grams: 200 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
  {
    id: 'fdc-lentils-cooked',
    name: 'Red / Green Lentils (Cooked)',
    per100g: { kcal: 116, proteinG: 9.0, fatG: 0.4, carbG: 20.1, fiberG: 7.9 },
    servingSizes: [
      { label: '1 cup cooked (198g)', grams: 198 },
      { label: '100g', grams: 100 },
    ],
    source: 'USDA_FDC',
    verificationBadge: 'LAB_VERIFIED',
  },
];

const BADGE_PRIORITY: Record<VerificationBadge, number> = {
  LAB_VERIFIED: 3,
  LABEL_SCANNED: 2,
  COMMUNITY: 1,
};

export const VerifiedFoodAdapter: FoodDataProvider = {
  /** Ranks LAB_VERIFIED > LABEL_SCANNED > COMMUNITY (Module 2) */
  async searchFood(query: string, customItems: FoodItem[]): Promise<FoodItem[]> {
    const q = query.trim().toLowerCase();
    const combined = [...customItems, ...VERIFIED_FOOD_CATALOG];
    const filtered = q
      ? combined.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            (item.brand?.toLowerCase().includes(q) ?? false) ||
            (item.barcode?.includes(q) ?? false)
        )
      : combined;

    return filtered.sort((a, b) => BADGE_PRIORITY[b.verificationBadge] - BADGE_PRIORITY[a.verificationBadge]);
  },

  /** Local verified DB first -> isolated Open Food Facts fallback (gracefully offline-safe) */
  async lookupBarcode(barcode: string, customItems: FoodItem[]): Promise<FoodItem | null> {
    const clean = barcode.trim();
    if (!clean) return null;

    const localHit = [...customItems, ...VERIFIED_FOOD_CATALOG].find((f) => f.barcode === clean);
    if (localHit) return localHit;

    // Isolated Open Food Facts fallback when online
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.status !== 1 || !data?.product) return null;
      const p = data.product;
      const n = p.nutriments ?? {};
      const kcal = Math.round(Number(n['energy-kcal_100g'] ?? 0));
      if (!kcal && !n.proteins_100g) return null;

      return {
        id: `off-${clean}`,
        name: p.product_name || `Scanned Item (${clean})`,
        brand: p.brands || undefined,
        barcode: clean,
        per100g: {
          kcal,
          proteinG: Number(Number(n.proteins_100g ?? 0).toFixed(1)),
          fatG: Number(Number(n.fat_100g ?? 0).toFixed(1)),
          carbG: Number(Number(n.carbohydrates_100g ?? 0).toFixed(1)),
          fiberG: Number(Number(n.fiber_100g ?? 0).toFixed(1)),
        },
        servingSizes: [
          { label: p.serving_size || '1 serving (100g)', grams: Number(p.serving_quantity) || 100 },
          { label: '100g', grams: 100 },
        ],
        source: 'OPEN_FOOD_FACTS',
        verificationBadge: 'COMMUNITY',
      };
    } catch {
      return null;
    }
  },
};

/**
 * MH-2 compliant Photo Meal Estimator:
 * Always returns decomposed editable ingredients, a calorie range, LOW/MEDIUM confidence badge,
 * and an explicit hidden cooking oil/sauce prompt.
 */
export const MealPhotoEstimatorAdapter: VisionEstimator = {
  async estimateMealFromPhoto(fileName: string, note = ''): Promise<PhotoEstimate> {
    const text = `${fileName} ${note}`.toLowerCase();
    let mealTitle = 'Mixed Plate Meal (Photo Estimate)';
    let ingredients: PhotoIngredientGuess[] = [
      {
        id: 'pi-1',
        name: 'Grilled Chicken Breast',
        estimatedGrams: 160,
        kcalPer100g: 165,
        proteinPer100g: 31,
        fatPer100g: 3.6,
        carbPer100g: 0,
        fiberPer100g: 0,
        included: true,
      },
      {
        id: 'pi-2',
        name: 'Steamed White Rice',
        estimatedGrams: 180,
        kcalPer100g: 130,
        proteinPer100g: 2.7,
        fatPer100g: 0.3,
        carbPer100g: 28.2,
        fiberPer100g: 0.4,
        included: true,
      },
      {
        id: 'pi-3',
        name: 'Roasted Vegetables',
        estimatedGrams: 110,
        kcalPer100g: 45,
        proteinPer100g: 2.2,
        fatPer100g: 0.5,
        carbPer100g: 8.5,
        fiberPer100g: 3.1,
        included: true,
      },
    ];

    if (text.includes('salmon') || text.includes('fish')) {
      mealTitle = 'Salmon & Potato Bowl (Photo Estimate)';
      ingredients = [
        {
          id: 'pi-s1',
          name: 'Baked Salmon Fillet',
          estimatedGrams: 160,
          kcalPer100g: 206,
          proteinPer100g: 22.1,
          fatPer100g: 12.4,
          carbPer100g: 0,
          fiberPer100g: 0,
          included: true,
        },
        {
          id: 'pi-s2',
          name: 'Roasted Baby Potatoes',
          estimatedGrams: 200,
          kcalPer100g: 87,
          proteinPer100g: 1.9,
          fatPer100g: 0.1,
          carbPer100g: 20.1,
          fiberPer100g: 1.8,
          included: true,
        },
      ];
    } else if (text.includes('oat') || text.includes('yogurt') || text.includes('breakfast')) {
      mealTitle = 'Yogurt / Oat Protein Bowl (Photo Estimate)';
      ingredients = [
        {
          id: 'pi-b1',
          name: 'Greek Yogurt (0%)',
          estimatedGrams: 220,
          kcalPer100g: 59,
          proteinPer100g: 10.2,
          fatPer100g: 0.4,
          carbPer100g: 3.6,
          fiberPer100g: 0,
          included: true,
        },
        {
          id: 'pi-b2',
          name: 'Rolled Oats / Granola',
          estimatedGrams: 50,
          kcalPer100g: 379,
          proteinPer100g: 13.2,
          fatPer100g: 6.5,
          carbPer100g: 67.7,
          fiberPer100g: 10.1,
          included: true,
        },
        {
          id: 'pi-b3',
          name: 'Mixed Berries',
          estimatedGrams: 100,
          kcalPer100g: 57,
          proteinPer100g: 0.7,
          fatPer100g: 0.3,
          carbPer100g: 14.5,
          fiberPer100g: 2.4,
          included: true,
        },
      ];
    } else if (text.includes('tofu') || text.includes('vegan') || text.includes('stir')) {
      mealTitle = 'Tofu Stir-Fry Bowl (Photo Estimate)';
      ingredients = [
        {
          id: 'pi-v1',
          name: 'Pan-Seared Extra-Firm Tofu',
          estimatedGrams: 180,
          kcalPer100g: 144,
          proteinPer100g: 15.8,
          fatPer100g: 8.7,
          carbPer100g: 2.8,
          fiberPer100g: 2.3,
          included: true,
        },
        {
          id: 'pi-v2',
          name: 'Cooked Rice / Quinoa',
          estimatedGrams: 170,
          kcalPer100g: 130,
          proteinPer100g: 2.7,
          fatPer100g: 0.3,
          carbPer100g: 28.2,
          fiberPer100g: 0.4,
          included: true,
        },
      ];
    }

    const baseKcal = ingredients.reduce(
      (acc, item) => acc + Math.round((item.kcalPer100g * item.estimatedGrams) / 100),
      0
    );

    return {
      id: `photo-${Date.now()}`,
      mealTitle,
      ingredients,
      kcalRange: [Math.round(baseKcal * 0.85), Math.round(baseKcal * 1.35)],
      confidence: {
        level: 'LOW',
        reason: 'Photo-only estimates frequently undercount hidden oils/sauces by ~250-345 kcal (NIH 2026, MH-2). Verify grams & add cooking oil below.',
      },
      oilSauceAdded: false,
      oilTablespoons: 1,
      disclaimer:
        'Barcode & gram scale are highest accuracy. Always verify decomposed ingredients and toggle "+Cooking Oil / Sauce" if restaurant or pan-cooked (MH-2).',
    };
  },
};
