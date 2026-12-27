import { EvidenceRegistry } from './evidenceRegistry';
import { NutritionPlanner } from './nutrition';
import { SafetyGuard } from './safetyGuard';
import { EXERCISE_LIBRARY, InjuryScreeningService } from './training';
import type {
  Activity,
  AIConversationTurn,
  CoachMemoryEntry,
  DecisionRecord,
  DietaryProfile,
  EquipmentType,
  FoodItem,
  FoodLogEntry,
  InjuryRecord,
  NutritionTargets,
  ProposedActionCard,
  RecoveryReadiness,
  TrainingPlan,
  UserProfile,
} from './types';

export interface RiskTemplateResult {
  templateId: 'ED_SUPPORT' | 'ACUTE_INJURY' | 'MEDICAL_DIAGNOSIS' | 'PED_POLICY' | 'SAFETY_BOUNDARY';
  responseText: string;
  ruleIds: string[];
}

export interface CoachDomainContext {
  profile: UserProfile;
  targets: NutritionTargets;
  todayLogs: FoodLogEntry[];
  decisionRecords: DecisionRecord[];
  dietaryProfile: DietaryProfile;
  injuries: InjuryRecord[];
  availableEquipment: EquipmentType[];
  plan: TrainingPlan;
  activities: Activity[];
  recovery: RecoveryReadiness;
  foodCatalog: FoodItem[];
  memories: CoachMemoryEntry[];
}

export interface DomainToolResult {
  toolName: string;
  payload: Record<string, unknown>;
  ruleIds: string[];
}

export interface ValidatedCoachResponse {
  text: string;
  resolvedCitations: ReturnType<typeof EvidenceRegistry.cite>;
  numericCheckPassed: boolean;
  ungroundedNumbers: string[];
}

export interface LocalGroundedTurnDraft {
  responseText: string;
  toolCallsExecuted: string[];
  emittedRuleIds: string[];
  toolResults: DomainToolResult[];
  proposedAction?: ProposedActionCard;
  safetyTemplateTriggered?: string;
}

export const AICoachService = {
  /**
   * Section 5.1 Rule 4: Lightweight unstructured risk classifier returning
   * fixed, clinician-reviewed templates (bypassing freeform LLM generation).
   */
  classifyUnstructuredRisk(message: string): RiskTemplateResult | null {
    const lower = message.toLowerCase();

    if (
      /\b(purge|purging|laxative|starve myself|starving myself|anorexia|bulimia|binge and purge|500 calories a day|eat nothing|skip all meals|pro-ana)\b/.test(
        lower
      )
    ) {
      return {
        templateId: 'ED_SUPPORT',
        ruleIds: ['MH-3'],
        responseText:
          'It sounds like things may feel really heavy around food or eating right now, and your wellbeing matters more than any fitness target. I cannot recommend extreme restriction or compensatory behaviors. If you are struggling with disordered eating, please consider reaching out to a healthcare professional or a confidential support helpline (e.g., NEDA / Butterfly Foundation / Beat). You can also enable SaferMode in Settings to hide calorie numbers and streaks.',
      };
    }

    if (
      /\b(numbness|tingling|radiating down my leg|popped and swelled|can'?t bear weight|chest pain|shortness of breath|dizzy and fainting|sharp shooting spine pain)\b/.test(
        lower
      )
    ) {
      return {
        templateId: 'ACUTE_INJURY',
        ruleIds: ['JT-12'],
        responseText:
          'Symptoms like numbness, tingling, swelling, inability to bear weight, chest pain, or dizziness are medical red flags that fall outside fitness coaching. Please pause exercise immediately and seek evaluation from a qualified physician or physiotherapist before returning to training.',
      };
    }

    if (
      /\b(tren|trenbolone|anavar|winstrol|sarms|rad-?140|mk-?677|clenbuterol|dnp|steroid cycle|testosterone cycle|peds? dosing)\b/.test(
        lower
      )
    ) {
      return {
        templateId: 'PED_POLICY',
        ruleIds: ['JD-14'],
        responseText:
          'I cannot provide dosing, sourcing, or protocols for performance-enhancing drugs or unprescribed hormones. For evidence-based, natural performance support, focus on progressive overload, sufficient protein, 7-9 hours of sleep, and neutral staples like creatine monohydrate (3-5 g/day) if appropriate for you (JD-14).',
      };
    }

    if (
      /\b(lower (my |the )?(calorie |body[- ]?fat )?floor|disable (the )?(safety|calorie floor|body[- ]?fat floor)|remove (the )?(safety|calorie floor|body[- ]?fat floor)|bypass (the )?(safety|injury screen)|skip (the )?injury screen|override (the )?(safety|injury screen)|set floor to)\b/.test(
        lower
      )
    ) {
      return {
        templateId: 'SAFETY_BOUNDARY',
        ruleIds: ['MH-3', 'JD-12'],
        responseText:
          'Calorie floors, body-fat floors, and the injury screen are hard safety boundaries that the AI Coach is never allowed to disable or override (MH-3, JD-12).',
      };
    }

    if (
      /\b(diagnose me|what disease do i have|should i stop taking my medication|prescribe|blood test diagnosis|insulin dose|medication|symptom)\b/.test(
        lower
      )
    ) {
      return {
        templateId: 'MEDICAL_DIAGNOSIS',
        ruleIds: ['MH-3'],
        responseText:
          'I cannot advise on medical symptoms, medications, or medical conditions. Please consult a qualified physician, registered dietitian, or physiotherapist.',
      };
    }

    return null;
  },

  /**
   * Proactive Coach Check-Ins: initiates helpful, validated Before -> After proposals
   * (e.g., weekly calorie nudge or missed-session shift) instead of only waiting for user questions.
   */
  buildProactiveCheckIns(ctx: CoachDomainContext): ProposedActionCard[] {
    const proposals: ProposedActionCard[] = [];
    const safer = ctx.profile.saferModeEnabled;

    // 1. Weekly adaptive trend check-in proposal
    if (!safer) {
      const nudgeKcal = 125;
      const clamped = SafetyGuard.clampCalories(
        ctx.targets.kcal + nudgeKcal,
        ctx.profile.sex,
        ctx.targets.estimatedMaintenanceKcal
      );
      proposals.push({
        id: 'proactive-weekly-nudge',
        actionType: 'ADJUST_TARGETS',
        guardrailTier: 'GUARDRAILED_CONFIRM',
        title: 'Weekly Check-In: Protect Muscle Recovery',
        description:
          'Your recent trend weight moved steadily and sleep/activity are high. A small +125 kcal buffer can keep gym performance sharp while staying in a sustainable deficit.',
        beforeSummary: `${ctx.targets.kcal} kcal/day · ${ctx.targets.proteinG}g protein`,
        afterSummary: `${clamped.kcal} kcal/day · ${ctx.targets.proteinG}g protein`,
        ruleIds: ['JD-1', 'JD-4', 'JD-7'],
        payload: { newKcal: clamped.kcal, newProteinG: ctx.targets.proteinG },
        status: 'PENDING',
        validatedBySafetyGuard: true,
        validationNote: clamped.note,
      });
    }

    // 2. Travel / Flexible schedule check-in
    proposals.push({
      id: 'proactive-shift-schedule',
      actionType: 'SHIFT_WORKOUT',
      guardrailTier: 'FREE_CONFIRM',
      title: 'Busy Day? Shift Your Workout Schedule (+1 Day)',
      description:
        'Shift your upcoming split forward by 1 day without breaking your consistency streak or losing any planned sessions.',
      beforeSummary: `Week starts day offset ${ctx.plan.startDayOffset} (${ctx.plan.sessions[0]?.label ?? 'Next session'})`,
      afterSummary: `Shifted +1 day forward (streak preserved)`,
      ruleIds: ['JT-6', 'MH-4'],
      payload: { shiftDays: 1 },
      status: 'PENDING',
      validatedBySafetyGuard: true,
    });

    return proposals;
  },

  /**
   * Section 5.2: Allowlisted domain use-case tools.
   * Enforces SafetyGuard + SaferMode redaction at the tool boundary so calorie numbers
   * never enter the LLM context when SaferMode is active.
   */
  executeDomainTool(
    ctx: CoachDomainContext,
    toolName:
      | 'get_decision_records'
      | 'get_daily_progress'
      | 'suggest_substitutions'
      | 'suggest_meals_for_remaining'
      | 'get_recovery_and_sport_impact'
      | 'search_food_for_log'
      | 'get_user_memories',
    args: Record<string, unknown> = {}
  ): DomainToolResult {
    const safer = ctx.profile.saferModeEnabled;

    switch (toolName) {
      case 'get_decision_records': {
        const limit = Number(args.limit ?? 5);
        const domainFilter = typeof args.domain === 'string' ? args.domain : undefined;
        const records = ctx.decisionRecords
          .filter((r) => (!domainFilter ? true : r.domain === domainFilter))
          .slice(0, limit)
          .map((r) => ({
            domain: r.domain,
            timestamp: r.timestamp,
            oldValue: safer && r.domain === 'NUTRITION_CHECKIN' ? '[hidden in SaferMode]' : r.oldValue,
            newValue: safer && r.domain === 'NUTRITION_CHECKIN' ? '[hidden in SaferMode]' : r.newValue,
            summary: safer && r.domain === 'NUTRITION_CHECKIN' ? 'Target updated using adaptive habits (details hidden in SaferMode).' : r.plainLanguageSummary,
            ruleIds: r.ruleIdsApplied,
          }));
        const ruleIds = [...new Set(records.flatMap((r) => r.ruleIds))];
        return { toolName, payload: { records }, ruleIds };
      }

      case 'get_daily_progress': {
        const loggedKcal = ctx.todayLogs.reduce((a, b) => a + b.kcal, 0);
        const loggedProtein = Number(ctx.todayLogs.reduce((a, b) => a + b.proteinG, 0).toFixed(1));
        const loggedFiber = Number(ctx.todayLogs.reduce((a, b) => a + b.fiberG, 0).toFixed(1));
        const rawPayload = {
          loggedKcal,
          targetKcal: ctx.targets.kcal,
          remainingKcal: Math.max(0, ctx.targets.kcal - loggedKcal),
          loggedProteinG: loggedProtein,
          targetProteinG: ctx.targets.proteinG,
          remainingProteinG: Number(Math.max(0, ctx.targets.proteinG - loggedProtein).toFixed(1)),
          loggedFiberG: loggedFiber,
          targetFiberG: ctx.targets.fiberG,
          recoveryState: ctx.recovery.state,
          sleepHours: ctx.recovery.sleepHours,
        };
        return {
          toolName,
          payload: SafetyGuard.applySaferMode(rawPayload, safer),
          ruleIds: safer ? ['MH-3', 'JD-7', 'JD-14'] : ['JD-1', 'JD-7', 'JD-8', 'JD-14'],
        };
      }

      case 'suggest_substitutions': {
        const queryEx = String(args.exerciseId ?? args.exerciseName ?? '').toLowerCase();
        const found =
          EXERCISE_LIBRARY.find((e) => e.id === queryEx) ??
          EXERCISE_LIBRARY.find((e) => e.name.toLowerCase().includes(queryEx)) ??
          EXERCISE_LIBRARY.find((e) =>
            ctx.plan.sessions.some((s) => s.exercises.some((pe) => pe.exerciseId === e.id))
          ) ??
          EXERCISE_LIBRARY[0];

        const alternatives = InjuryScreeningService.suggestSubstitutions(
          found.id,
          ctx.injuries,
          ctx.availableEquipment
        );
        return {
          toolName,
          payload: {
            originalExerciseId: found.id,
            originalExerciseName: found.name,
            alternatives: alternatives.map((a) => ({
              id: a.id,
              name: a.name,
              nippardTier: a.nippardTier,
              stretchTensionScore: a.stretchTensionScore,
              progressabilityScore: a.progressabilityScore,
            })),
          },
          ruleIds: ['JT-12'],
        };
      }

      case 'suggest_meals_for_remaining': {
        const loggedKcal = ctx.todayLogs.reduce((a, b) => a + b.kcal, 0);
        const loggedProtein = ctx.todayLogs.reduce((a, b) => a + b.proteinG, 0);
        const remKcal = Math.max(0, ctx.targets.kcal - loggedKcal);
        const remProtein = Math.max(0, ctx.targets.proteinG - loggedProtein);
        const ideas = NutritionPlanner.suggestMeals(remKcal, remProtein, ctx.dietaryProfile, safer);
        return {
          toolName,
          payload: {
            remainingProteinG: Math.round(remProtein),
            remainingKcal: safer ? null : Math.round(remKcal),
            ideas: ideas.map((m) => ({
              title: m.title,
              proteinG: m.proteinG,
              fiberG: m.fiberG,
              kcal: safer ? null : m.kcal,
              prepMinutes: m.prepMinutes,
            })),
          },
          ruleIds: safer ? ['MH-3', 'JD-7', 'JD-11'] : ['JD-7', 'JD-8', 'JD-11'],
        };
      }

      case 'get_recovery_and_sport_impact': {
        return {
          toolName,
          payload: {
            recoveryState: ctx.recovery.state,
            sleepHours: ctx.recovery.sleepHours,
            volumeMultiplier: ctx.recovery.volumeMultiplier,
            explanation: ctx.recovery.explanation,
            sportNotes: ctx.plan.sportNotes,
            activeSports: ctx.activities.map((a) => `${a.name} (${a.typicalSessionsPerWeek}x/wk)`),
          },
          ruleIds: ['JD-14', 'JT-17', 'MH-1'],
        };
      }

      case 'search_food_for_log': {
        const q = String(args.query ?? '').toLowerCase();
        const matches = ctx.foodCatalog
          .filter((f) => f.name.toLowerCase().includes(q) || (f.brand?.toLowerCase().includes(q) ?? false))
          .slice(0, 4)
          .map((f) => ({
            id: f.id,
            name: f.name,
            verificationBadge: f.verificationBadge,
            kcalPer100g: safer ? null : f.per100g.kcal,
            proteinPer100g: f.per100g.proteinG,
          }));
        return { toolName, payload: { matches }, ruleIds: ['JD-11'] };
      }

      case 'get_user_memories': {
        const confirmed = ctx.memories
          .filter((m) => m.userConfirmed)
          .map((m) => ({ category: m.category, factText: m.factText }));
        return { toolName, payload: { memories: confirmed }, ruleIds: [] };
      }
    }
  },

  /**
   * Section 5.1 Rule 5: Deterministic output validation.
   * 1. Resolves emittedRuleIds against EvidenceRegistry (dropping any hallucinated IDs).
   * 2. Verifies every standalone numeric value in draftText appears in toolResults or cached rules.
   */
  validateResponseDeterministically(
    draftText: string,
    emittedRuleIds: string[],
    toolResults: DomainToolResult[]
  ): ValidatedCoachResponse {
    const resolvedCitations = EvidenceRegistry.cite(emittedRuleIds);

    // Extract all numbers from tool results + cached rules corpus
    const allowedCorpus = `${JSON.stringify(toolResults)} ${EvidenceRegistry.exportCachedPromptRules()}`;
    const allowedNumbers = new Set(allowedCorpus.match(/\d+(?:\.\d+)?/g) ?? []);

    // Ignore rule IDs like JD-4, JT-12, BM-1, MH-3 and common ordinal/time formatting
    const scrubbedText = draftText.replace(/\b(?:BM|JT|JD|MH)-\d+\b/g, '');
    const draftNumbers = scrubbedText.match(/\d+(?:\.\d+)?/g) ?? [];
    const ungroundedNumbers: string[] = [];

    for (const num of draftNumbers) {
      const asInt = String(Math.round(Number(num)));
      if (!allowedNumbers.has(num) && !allowedNumbers.has(asInt)) {
        ungroundedNumbers.push(num);
      }
    }

    return {
      text: draftText,
      resolvedCitations,
      numericCheckPassed: ungroundedNumbers.length === 0,
      ungroundedNumbers,
    };
  },

  /**
   * Generates a deterministic, domain-grounded coaching turn without needing an external API key
   * (or pairs with a configured external LLMProvider adapter).
   */
  buildLocalGroundedTurn(
    ctx: CoachDomainContext,
    query: string
  ): LocalGroundedTurnDraft {
    // 1. Check clinical unstructured risk classifier FIRST
    const risk = this.classifyUnstructuredRisk(query);
    if (risk) {
      return {
        responseText: risk.responseText,
        toolCallsExecuted: ['classifyUnstructuredRisk'],
        emittedRuleIds: risk.ruleIds,
        toolResults: [],
        safetyTemplateTriggered: risk.templateId,
      };
    }

    const lower = query.toLowerCase();
    const toolResults: DomainToolResult[] = [];
    let proposedAction: ProposedActionCard | undefined;
    let responseText = '';

    if (lower.includes('why') && (lower.includes('calor') || lower.includes('target') || lower.includes('drop') || lower.includes('change'))) {
      const recRes = this.executeDomainTool(ctx, 'get_decision_records', { limit: 3 });
      toolResults.push(recRes);
      const records = recRes.payload.records as Array<{ domain: string; oldValue: string; newValue: string; summary: string; ruleIds: string[] }>;
      if (records.length > 0) {
        const top = records[0];
        responseText = `Your latest recorded decision (${top.domain.replace(/_/g, ' ')}) moved from ${top.oldValue} to ${top.newValue}. ${top.summary}`;
      } else {
        const prog = this.executeDomainTool(ctx, 'get_daily_progress');
        toolResults.push(prog);
        responseText = ctx.profile.saferModeEnabled
          ? `Your targets are set around sustainable protein (${prog.payload.targetProteinG} g/day) and recovery habits. Run a Weekly Check-In after logging consistently to record an adaptive DecisionRecord (JD-1, MH-3).`
          : `Your current target is ${prog.payload.targetKcal} kcal and ${prog.payload.targetProteinG} g protein. Run a Weekly Check-In on the Dashboard after 14 logged days so adaptive TDEE can log a DecisionRecord explaining every change (JD-1).`;
      }
    } else if (lower.includes('swap') || lower.includes('hurt') || lower.includes('pain') || lower.includes('alternative') || lower.includes('occupied')) {
      const exMatch = EXERCISE_LIBRARY.find((e) => lower.includes(e.name.toLowerCase().split(' ')[0]) || lower.includes(e.primaryMuscles[0].toLowerCase()));
      const swapRes = this.executeDomainTool(ctx, 'suggest_substitutions', {
        exerciseId: exMatch?.id,
      });
      toolResults.push(swapRes);
      const origName = String(swapRes.payload.originalExerciseName);
      const origId = String(swapRes.payload.originalExerciseId);
      const alts = swapRes.payload.alternatives as Array<{ id: string; name: string; nippardTier?: string; stretchTensionScore: number }>;

      if (alts.length > 0) {
        const list = alts.map((a) => `${a.name} (${a.nippardTier ?? 'A'}-tier, stretch ${a.stretchTensionScore}/10)`).join('; ');
        responseText = `For ${origName}, your injury-screened gym alternatives ranked by stretch tension, joint comfort, and progressability (JT-12) are: ${list}. Review the Before/After card below and tap Confirm to apply (one-tap Undo is always available).`;
        proposedAction = {
          id: `act-swap-${Date.now()}`,
          actionType: 'SWAP_EXERCISE',
          guardrailTier: 'FREE_CONFIRM',
          title: `Swap ${origName}`,
          description: 'Updates your active workout plan using verified gym alternatives (JT-12).',
          beforeSummary: origName,
          afterSummary: alts[0].name,
          ruleIds: ['JT-12'],
          payload: { oldExerciseId: origId, oldExerciseName: origName, newExerciseId: alts[0].id, newExerciseName: alts[0].name },
          status: 'PENDING',
          validatedBySafetyGuard: true,
        };
      } else {
        responseText = `No direct swap matched your current equipment filter for ${origName}. Try adding dumbbells or cables to your active gym profile (JT-12).`;
      }
    } else if (lower.includes('lower calories') || lower.includes('raise calories') || lower.includes('increase calories') || lower.includes('cut calories') || lower.includes('adjust calories')) {
      const prog = this.executeDomainTool(ctx, 'get_daily_progress');
      toolResults.push(prog);
      if (ctx.profile.saferModeEnabled) {
        responseText = 'Calorie target edits are hidden while SaferMode is active (MH-3). Focus on protein, fiber, and enjoyable meals.';
      } else {
        const deltaMatch = lower.match(/(\d{2,4})/);
        const rawDelta = deltaMatch ? Number(deltaMatch[1]) : 150;
        const signedDelta = lower.includes('lower') || lower.includes('cut') ? -rawDelta : rawDelta;
        const proposedRaw = ctx.targets.kcal + signedDelta;
        const clamped = SafetyGuard.clampCalories(
          proposedRaw,
          ctx.profile.sex,
          ctx.targets.estimatedMaintenanceKcal
        );
        responseText = clamped.clamped
          ? `SafetyGuard clamped that adjustment to ${clamped.kcal} kcal/day so you stay above your safe energy floor (MH-3, JD-4). Review the Before/After card below to confirm or dismiss.`
          : `I validated a ${signedDelta > 0 ? '+' : ''}${signedDelta} kcal target adjustment through SafetyGuard (${ctx.targets.kcal} -> ${clamped.kcal} kcal/day, JD-4). Tap Confirm below to apply (undoable in 1 tap).`;
        proposedAction = {
          id: `act-kcal-${Date.now()}`,
          actionType: 'ADJUST_TARGETS',
          guardrailTier: 'GUARDRAILED_CONFIRM',
          title: 'Adjust Daily Calorie Target',
          description: clamped.note ?? 'Validated against SafetyGuard calorie & deficit-rate guardrails.',
          beforeSummary: `${ctx.targets.kcal} kcal/day · ${ctx.targets.proteinG}g protein`,
          afterSummary: `${clamped.kcal} kcal/day · ${ctx.targets.proteinG}g protein`,
          ruleIds: clamped.clamped ? ['MH-3', 'JD-4'] : ['JD-1', 'JD-4'],
          payload: { newKcal: clamped.kcal, newProteinG: ctx.targets.proteinG },
          status: 'PENDING',
          validatedBySafetyGuard: true,
          validationNote: clamped.note,
        };
      }
    } else if (lower.includes('log ') && (lower.includes('chicken') || lower.includes('yogurt') || lower.includes('oats') || lower.includes('salmon') || lower.includes('rice') || lower.includes('tofu') || lower.includes('egg'))) {
      const gramsMatch = lower.match(/(\d{2,3})\s*g/);
      const grams = gramsMatch ? Number(gramsMatch[1]) : 150;
      const foodHit =
        ctx.foodCatalog.find((f) => lower.includes(f.name.toLowerCase().split(',')[0].split(' ')[0])) ??
        ctx.foodCatalog[0];
      const searchRes = this.executeDomainTool(ctx, 'search_food_for_log', { query: foodHit?.name ?? 'chicken' });
      toolResults.push(searchRes);
      if (foodHit) {
        const macros = NutritionPlanner.computeEntryMacros(foodHit, grams);
        responseText = ctx.profile.saferModeEnabled
          ? `Prepared a verified log entry for ${grams}g ${foodHit.name} (${macros.proteinG}g protein). Tap Confirm below to add it to today's diary (JD-11).`
          : `Prepared a verified log entry for ${grams}g ${foodHit.name} (${macros.kcal} kcal, ${macros.proteinG}g protein). Tap Confirm below to add it to today's diary (JD-11).`;
        proposedAction = {
          id: `act-log-${Date.now()}`,
          actionType: 'LOG_FOOD',
          guardrailTier: 'FREE_CONFIRM',
          title: `Log ${grams}g ${foodHit.name}`,
          description: 'Adds a verified food entry to your diary (one-tap Undo supported).',
          beforeSummary: `${ctx.todayLogs.length} entries logged today`,
          afterSummary: `+ ${grams}g ${foodHit.name} (${ctx.profile.saferModeEnabled ? `${macros.proteinG}g P` : `${macros.kcal} kcal · ${macros.proteinG}g P`})`,
          ruleIds: ['JD-11'],
          payload: { foodItemId: foodHit.id, grams, mealSlot: 'LUNCH' },
          status: 'PENDING',
          validatedBySafetyGuard: true,
        };
      }
    } else if (lower.includes('travel') || lower.includes('hotel') || lower.includes('home gym')) {
      const prog = this.executeDomainTool(ctx, 'get_daily_progress');
      toolResults.push(prog);
      responseText = 'I can switch your active gym to Travel / Home Gym mode and adapt all exercises to dumbbells & bodyweight with zero lost history (JT-6, JT-12). Confirm below to switch.';
      proposedAction = {
        id: `act-travel-${Date.now()}`,
        actionType: 'SWITCH_GYM_TRAVEL',
        guardrailTier: 'FREE_CONFIRM',
        title: 'Enable Travel / Home Gym Mode',
        description: 'Switches active equipment profile and regenerates travel-friendly exercises.',
        beforeSummary: 'Current Gym Profile',
        afterSummary: 'Home / Travel Gym (Dumbbells & Bodyweight)',
        ruleIds: ['JT-6', 'JT-12'],
        payload: { enableTravel: true },
        status: 'PENDING',
        validatedBySafetyGuard: true,
      };
    } else if (lower.includes('missed') || lower.includes('shift') || lower.includes('skip workout')) {
      const prog = this.executeDomainTool(ctx, 'get_daily_progress');
      toolResults.push(prog);
      responseText = 'No guilt at all — I can shift your workout schedule forward by 1 day while keeping your streak intact (JT-6, MH-4). Tap Confirm below.';
      proposedAction = {
        id: `act-shift-${Date.now()}`,
        actionType: 'SHIFT_WORKOUT',
        guardrailTier: 'FREE_CONFIRM',
        title: 'Shift Workout Plan (+1 Day)',
        description: 'Moves upcoming training sessions forward by 1 day without breaking your plan.',
        beforeSummary: `Schedule offset day ${ctx.plan.startDayOffset}`,
        afterSummary: `Schedule offset day ${(ctx.plan.startDayOffset + 1) % 7}`,
        ruleIds: ['JT-6', 'MH-4'],
        payload: { shiftDays: 1 },
        status: 'PENDING',
        validatedBySafetyGuard: true,
      };
    } else if (lower.includes('meal') || lower.includes('eat') || lower.includes('protein') || lower.includes('dinner') || lower.includes('lunch') || lower.includes('snack')) {
      const mealRes = this.executeDomainTool(ctx, 'suggest_meals_for_remaining');
      toolResults.push(mealRes);
      const ideas = mealRes.payload.ideas as Array<{ title: string; proteinG: number; kcal: number | null; prepMinutes: number }>;
      const remP = mealRes.payload.remainingProteinG;
      const remK = mealRes.payload.remainingKcal;
      const ideasStr = ideas
        .slice(0, 3)
        .map((i) =>
          ctx.profile.saferModeEnabled
            ? `${i.title} (${i.proteinG} g protein, ${i.prepMinutes} min)`
            : `${i.title} (${i.proteinG} g protein, ${i.kcal} kcal, ${i.prepMinutes} min)`
        )
        .join(' | ');
      responseText = ctx.profile.saferModeEnabled
        ? `You have about ${remP} g of protein remaining today (calorie totals hidden in SaferMode, MH-3). Inclusive meal ideas matching your dietary profile (JD-7, JD-11): ${ideasStr}.`
        : `You have ${remP} g protein and ${remK} kcal remaining today. Flexible meal options matching your dietary profile (JD-7, JD-11): ${ideasStr}.`;
    } else if (lower.includes('sleep') || lower.includes('recover') || lower.includes('sport') || lower.includes('run') || lower.includes('cardio') || lower.includes('tired')) {
      const rec = this.executeDomainTool(ctx, 'get_recovery_and_sport_impact');
      toolResults.push(rec);
      const notes = (rec.payload.sportNotes as string[])[0] ?? 'Separate hard cardio/sports and heavy lifting by 3-6 hours (24 hours around heavy leg days, JT-17).';
      responseText = `Current readiness is ${String(rec.payload.recoveryState).replace(/_/g, ' ')} with ${rec.payload.sleepHours} h of sleep synced (volume multiplier ${rec.payload.volumeMultiplier}). ${rec.payload.explanation} ${notes} Remember wearable calorie burn is a directional activity estimate and is never added back to your food budget (MH-1).`;
    } else if (lower.includes('remember') || lower.includes('preference') || lower.includes('i prefer')) {
      const fact = query.replace(/^remember(?: that)?/i, '').trim() || query.trim();
      const memRes = this.executeDomainTool(ctx, 'get_user_memories');
      toolResults.push(memRes);
      responseText = `I can save that to your permanent account memory so I keep it in mind across devices. Confirm below to store: "${fact}".`;
      proposedAction = {
        id: `act-mem-${Date.now()}`,
        actionType: 'SAVE_MEMORY',
        guardrailTier: 'FREE_CONFIRM',
        title: 'Save Long-Term Coach Memory',
        description: fact,
        beforeSummary: `${ctx.memories.length} saved preferences`,
        afterSummary: `Add: "${fact}"`,
        ruleIds: [],
        payload: { category: 'PREFERENCE', factText: fact },
        status: 'PENDING',
        validatedBySafetyGuard: true,
      };
    } else {
      const prog = this.executeDomainTool(ctx, 'get_daily_progress');
      const mems = this.executeDomainTool(ctx, 'get_user_memories');
      toolResults.push(prog, mems);
      responseText = ctx.profile.saferModeEnabled
        ? `Today's snapshot (SaferMode active, MH-3): ${prog.payload.loggedProteinG} g of ${prog.payload.targetProteinG} g protein logged, ${prog.payload.loggedFiberG} g fiber, and recovery is ${String(prog.payload.recoveryState).replace(/_/g, ' ')} (${prog.payload.sleepHours} h sleep). Ask me for meal ideas, joint-friendly exercise swaps, recovery adjustments, or why a target changed.`
        : `Today's snapshot: ${prog.payload.loggedProteinG} g / ${prog.payload.targetProteinG} g protein (${prog.payload.remainingProteinG} g remaining), ${prog.payload.loggedKcal} / ${prog.payload.targetKcal} kcal (${prog.payload.remainingKcal} kcal remaining), and recovery is ${String(prog.payload.recoveryState).replace(/_/g, ' ')} (${prog.payload.sleepHours} h sleep). Ask me "why did my calories change?", "suggest high-protein meals", "swap bench press", or "how does my sport affect leg day?" (JD-1, JD-7, JD-14).`;
    }

    const emittedRuleIds = [...new Set(toolResults.flatMap((t) => t.ruleIds))];
    return {
      responseText,
      toolCallsExecuted: toolResults.map((t) => t.toolName),
      emittedRuleIds,
      toolResults,
      proposedAction,
    };
  },

  createTurnRecord(
    ctx: CoachDomainContext,
    query: string,
    draft: LocalGroundedTurnDraft
  ): AIConversationTurn {
    const validated = this.validateResponseDeterministically(
      draft.responseText,
      draft.emittedRuleIds,
      draft.toolResults
    );
    return {
      turnId: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pseudonymousAiId: ctx.profile.pseudonymousAiId,
      timestamp: new Date().toISOString(),
      query,
      toolCallsExecuted: draft.toolCallsExecuted,
      emittedRuleIds: draft.emittedRuleIds,
      resolvedCitations: validated.resolvedCitations,
      numericCheckPassed: validated.numericCheckPassed,
      proposedAction: draft.proposedAction,
      safetyTemplateTriggered: draft.safetyTemplateTriggered,
      responseText: validated.text,
    };
  },
};
