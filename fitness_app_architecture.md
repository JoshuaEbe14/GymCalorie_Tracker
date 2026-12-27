# Mobile Fitness & Nutrition Tracking App: Unified Research-Backed Architecture & AI Coach Spec

Status: Unified Architecture & Design Specification (no code yet). Research updated December 2026.
This document integrates evidence-based fitness and nutrition science (anchored in Jeff Nippard's guidance and peer-reviewed sports science), mobile API and wearable infrastructure, competitor app review findings, a ports-and-adapters class/function specification, and a domain-driven `AICoachService` design.

## 1. Evidence-Based Rules & Research Foundation

Every recommendation the app surfaces must trace back to a versioned rule inside `EvidenceRegistry` and a stored `DecisionRecord` so the UI can display a zero-LLM "Why?" button with a `Confidence` badge and a direct link to the source video or paper.

**Source Precedence:**

1. **Jeff Nippard's published guides and videos** serve as the primary rulebook for practical training and nutrition logic (citing written articles on jeffnippard.com as highest confidence, and noting transcript-based video summaries for pre-launch spot-checking).

2. **Peer-reviewed sports science and clinical guidelines** (Helms, Schoenfeld, Israetel/RP Strength, Norton, Morton, Schumann, ISSN, ACSM, WHO, NICE) serve as cross-checks, medical screening standards, and concurrent-training rules.

3. **Where sources differ** (such as surplus size or indirect set counting), the conflict and default app behavior are documented explicitly below.

### 1.1 Body Metrics, BMI Limitations & Central Adiposity

| Rule ID | Rule & Thresholds | Source | 
| ----- | ----- | ----- | 
| **BM-1** | `BMI = weight_kg / (height_m ^ 2)`. WHO International bands: `< 18.5` Underweight, `18.5 to 24.9` Normal, `25.0 to 29.9` Overweight, `>= 30.0` Obese (Class I 30 to 34.9, Class II 35 to 39.9, Class III >= 40). | [WHO Update (PMC10327686)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10327686/), [Australian Dept. of Health](https://www.health.gov.au/topics/overweight-and-obesity/bmi-and-waist?language=en) | 
| **BM-2** | **Ethnicity-Adjusted BMI Cutoffs:** WHO Asian action points trigger at `>= 23.0` (increased risk) and `>= 27.5` (high risk). NICE NG246 applies `23.0 to 27.4` (overweight) and `>= 27.5` (obese) for South Asian, Chinese, other Asian, Middle Eastern, and Black African/Caribbean adults. Stored as a profile setting (`bmiBandSet`). | [WHO Lancet 2004](https://pubmed.ncbi.nlm.nih.gov/14726171), [NICE NG246](https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity) | 
| **BM-3** | **BMI Blind Spots:** BMI cannot distinguish fat mass from muscle mass (false positives in muscular lifters) and misses Normal-Weight Obesity ("skinny fat"). Always pair BMI with Body Fat % (BF%) and Waist-to-Height Ratio (WHtR). | [PMC10327686](https://pmc.ncbi.nlm.nih.gov/articles/PMC10327686/), [Endotext NBK568563](https://www.ncbi.nlm.nih.gov/books/NBK568563/) | 
| **BM-4** | **Waist-to-Height Ratio (WHtR):** `waist_cm / height_cm`. Applies across sexes, ethnicities, and muscular lifters when BMI < 35: `0.40 to 0.49` healthy, `0.50 to 0.59` increased central adiposity, `>= 0.60` high risk. Waist circumference cutoffs: AHA/NHLBI `>= 102 cm` men / `>= 88 cm` women, IDF South Asian/Chinese `>= 90 cm` men / `>= 80 cm` women. | [NICE NG246](https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity), [Ashwell 2025](https://www.ashwell.uk.com/documents/2025%20Nutrition%20Today.pdf) | 
| **BM-5** | **ACE Descriptive BF% Bands:** Men: Essential `2 to 5%`, Athletes `6 to 13%`, Fitness `14 to 17%`, Average `18 to 24%`, Obese `>= 25%`. Women: Essential `10 to 13%`, Athletes `14 to 20%`, Fitness `21 to 24%`, Average `25 to 31%`, Obese `>= 32%`. | [Calculator.net / ACE](https://www.calculator.net/body-fat-calculator.html), [InBody ACE Guide](https://www.inbodyusa.com/blogs/inbodyblog/your-body-and-you-a-guide-to-body-fat) | 
| **BM-6** | **Normal-Weight Obesity ("Skinny Fat"):** Normal BMI (`18.5 to 24.9`) paired with high BF% (`>= 25%` men, `>= 35%` women in NHANES data, linked to 3.34x higher odds of elevated hs-CRP > 3.0 mg/L). Cutoff is configurable by region. | [PMC12670252](https://pmc.ncbi.nlm.nih.gov/articles/PMC12670252/), [PMC5049492](https://pmc.ncbi.nlm.nih.gov/articles/PMC5049492) | 
| **BM-7** | **BF% Measurement Confidence:** DEXA is the reference (`HIGH`). U.S. Navy tape circumference is `MEDIUM` (\~ +/- 3.5%). Bioimpedance (smart scales, handhelds) can drift several percentage points from DEXA (`MEDIUM/LOW`, compare only same-device trends). Deurenberg BMI formula is `LOW` fallback (\~ +/- 4.1% SEE). | [Nippard BF% Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fwhat-every-body-fat-actually-looks-like-50-to-5), [PubMed 2043597](https://pubmed.ncbi.nlm.nih.gov/2043597/) | 
| **BM-8** | **BMR Equations:** Mifflin-St Jeor is the default general-population equation (`within 10%` most reliably). Katch-McArdle (`370 + 21.6 * LBM_kg`) is used when `HIGH` or `MEDIUM` confidence LBM is available. | [Frankenfield 2005](https://pure.psu.edu/en/publications/comparison-of-predictive-equations-for-resting-metabolic-rate-in-/), [DEEP TDEE Guide](https://deep-app.co/guides/tdee-calculator/) | 

### 1.2 Jeff Nippard Training Rules (Primary Rulebook)

| Rule ID | Rule & Numeric Parameters | Source | 
| ----- | ----- | ----- | 
| **JT-1** | **Set Counting:** Count hard sets per muscle, not per exercise. One set of bench press counts once each for chest, front delts, and triceps. (Note: meta-regressions like Pelland/Remmert count indirect work as 0.5 sets. The app uses Nippard's full-count method because his weekly targets in JT-2 are calibrated to it.) | [Nippard: How Many Sets](https://jeffnippard.com/blogs/news/how-many-sets-do-you-need) | 
| **JT-2** | **Weekly Sets per Muscle:** Beginner: 1 to 5 sets to start, building to 4 to 8, then 8 to 12. Intermediate: 8 to 15. Advanced: 12 to 20. Specialization: 15 to 25 for 1 to 2 priority muscles at a time. General target: 10 to 20 sets/week. | [Nippard: How Many Sets](https://jeffnippard.com/blogs/news/how-many-sets-do-you-need), [Nippard: Build Muscle 5 Levels](https://jeffnippard.com/blogs/news/how-to-build-muscle-explained-in-5-levels) | 
| **JT-3** | **Muscle-Specific Tolerance:** Back, shoulders, glutes, and quads generally tolerate higher volume than chest. Add sets to lagging muscles and trim a similar number from strong ones to keep systemic fatigue bounded. | [Nippard: How Many Sets](https://jeffnippard.com/blogs/news/how-many-sets-do-you-need) | 
| **JT-4** | **Per-Session Cap:** Cap single-session volume at roughly 5 to 10 hard sets per muscle. Move additional sets to another training day. | [Nippard Programme Structures](https://jeffnippard.com/products/the-essentials-program) | 
| **JT-5** | **Weekly Frequency:** Train each muscle at least 2x/week. Beginners: 2 full-body sessions/week to start (3+ for maximum gain). Intermediate: 3 to 5 days. Advanced: 4 to 6 days. | [Nippard: How Many Sets](https://jeffnippard.com/blogs/news/how-many-sets-do-you-need), [Schoenfeld 2016](https://pubmed.ncbi.nlm.nih.gov/27102172/) | 
| **JT-6** | **Split Selection:** Any split works if it delivers hard sets, target weekly volume, and recovery. Recommended structures: Full Body, Upper/Lower, Push/Pull/Legs, Upper/Lower/PPL, or Anterior/Posterior. Once-a-week bro splits are viable but not default. | [Nippard: Pure Muscle Growth (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fhow-to-train-for-pure-muscle-growth), [Nippard Split Test](https://www.youtube.com/watch?v=GRZhpHKZqOA) | 
| **JT-7** | **Effort (RIR & Failure):** Finish sets at 0 to 3 RIR. Beginners (< 1 year): 1 to 3 RIR, technique first. Intermediate/Advanced: 1 to 2 RIR on most sets, last set to failure only on low-risk machines or cables. Keep 1 to 2 RIR on heavy axial compounds (squats, deadlifts). | [Nippard: How Hard Should You Train](https://jeffnippard.com/blogs/news/how-hard-should-you-train-to-build-muscle) | 
| **JT-8** | **Rep Ranges:** Hypertrophy is similar across 3 to 30 reps when taken near failure. Place most sets in 6 to 12 (up to 15), with heavier 3 to 8 rep work on primary compounds. | [Nippard: Build Muscle 5 Levels](https://jeffnippard.com/blogs/news/how-to-build-muscle-explained-in-5-levels) | 
| **JT-9** | **Rest Periods:** Heavy compounds: 3 to 5 minutes. Isolation: 1 to 2 minutes. Under 1 minute is rarely advised. Use agonist/antagonist supersets to save time. | [Nippard: Rest Between Sets (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fhow-long-should-you-rest-between-sets-fundamentals-series-ep-5) | 
| **JT-10** | **Technique & Tempo:** Control the eccentric (lowering) phase for 2 to 4 seconds, use full range of motion with a deep stretch, and avoid momentum. Lengthened partials are acceptable at the end of a set. | [Nippard: Pure Muscle Growth (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fhow-to-train-for-pure-muscle-growth) | 
| **JT-11** | **Progression:** Double progression (add reps to top of range, then add load). On a stall: add a set, tighten technique, or swap the exercise. Soreness and pump alone are not reliable progress proofs. | [Nippard: Build Muscle 5 Levels](https://jeffnippard.com/blogs/news/how-to-build-muscle-explained-in-5-levels) | 
| **JT-12** | **Exercise Selection Criteria:** Score exercises on three factors: (1) high tension in the stretched position, (2) feels good with zero joint pain, and (3) easy to progressively overload. Favor high stimulus-to-fatigue ratio (SFR) machines/cables alongside core compounds. | [Nippard Exercise Tier Lists (transcript summaries)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fthe-best-and-worst-chest-exercises-ranked-by-science) | 
| **JT-13** | **Warm-Up Protocol:** 5 to 10 minutes light cardio plus dynamic mobility drills, followed by ramp-up sets on the first heavy lift. Machines require fewer warm-up sets than free-weight barbells. | [Nippard Minimalist Guide](https://jeffnippard.com/blogs/news/the-best-science-based-minimalist-workout-plan-under-45-mins) | 
| **JT-14** | **Minimal Effective Dose (Minimalist Mode):** 1 to 4 sets/muscle/week yields \~64% of max gains, and 5 to 9 sets yields \~84%. Sessions under 45 minutes: 2 to 3 hard sets on compounds, 1 to 2 on isolations, opposing-muscle supersets, near-failure effort. | [Nippard Minimalist Guide](https://jeffnippard.com/blogs/news/the-best-science-based-minimalist-workout-plan-under-45-mins) | 
| **JT-15** | **Training During a Cut:** Reduce weekly volume toward MEV/lower end while keeping effort high, because recovery capacity drops in a calorie deficit. | [Nippard Cut Sets Experiment (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fi-cut-the-number-of-sets-i-do-in-half), [RP Volume Landmarks](https://rpstrength.com/blogs/articles/training-volume-landmarks-muscle-growth) | 
| **JT-16** | **Returning After a Layoff:** Week 1: lift 20% to 50% lighter than prior loads with strict full-range reps. Week 2: push effort closer to normal with 1 to 2 hard sets per exercise. Muscle memory restores prior mass faster than new growth. | [Nippard Return Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fif-you-lost-muscle-do-this-first) | 
| **JT-17** | **Cardio & Concurrent Sports:** Gaining: 2 to 3 moderate sessions/week. Fat loss: 2 to 5 sessions of \~30 min low-to-moderate intensity. Diet is the primary fat-loss lever because the body compensates for \~28% of cardio burn (100 kcal burned raises total daily expenditure by \~72 kcal). For sports/hobbies, separate cardio and heavy lifting by >= 3 to 6 hours (24 hours around heavy leg days) to avoid explosive-power interference (`SMD -0.28`), and reduce leg lifting volume toward MEV during peak sport weeks. | [Schumann 2022 Meta-Analysis (PubMed 34757594)](https://pubmed.ncbi.nlm.nih.gov/34757594/), [Nippard Metabolism Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fhow-to-increase-your-metabolism-eat-more-lose-more) | 

### 1.3 Jeff Nippard & Peer-Reviewed Nutrition Rules

| Rule ID | Rule & Numeric Parameters | Source | 
| ----- | ----- | ----- | 
| **JD-1** | **Maintenance Calories:** Starting estimate via Mifflin-St Jeor / Katch-McArdle (or quick heuristic `31 to 40 kcal/kg`). Replaced after 14 days by adaptive expenditure computed from actual intake and smoothed trend weight (`mean_intake - (trend_weight_change_kg * 7700 / days)`). | [Nippard: Stay Lean Forever](https://jeffnippard.com/blogs/news/how-to-get-lean-stay-lean-forever-using-science), [Helms 2014 (PMC4033492)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4033492/) | 
| **JD-2** | **Primary Goal from BF%:** Lean (men \~8% to 12%, women \~18% to 22%): prioritize lean muscle gain. Higher BF% (men 15% to 20%+, women 25% to 30%+): prioritize fat loss. | [Nippard: Body Recomposition](https://jeffnippard.com/blogs/news/how-to-build-muscle-and-lose-fat-at-the-same-time-step-by-step-explained-body-recomposition) | 
| **JD-3** | **Body Recomposition Eligibility:** Ideal for beginners, detrained/returning lifters, higher-BF% users, and "skinny fat" users. Documented in trained lifters too (Barakat 2020), though gains taper near genetic ceiling. | [Nippard: Body Recomposition](https://jeffnippard.com/blogs/news/how-to-build-muscle-and-lose-fat-at-the-same-time-step-by-step-explained-body-recomposition), [Barakat 2020](https://aminer.org/pub/5ff682a1d4150a363cba821a/body-recomposition-can-trained-individuals-build-muscle-and-lose-fat-at-the) | 
| **JD-4** | **Fat Loss Deficit & Rate:** `-10% to -20%` below maintenance (\~300 to 500 kcal/day), targeting `0.5% to 1.0%` body weight loss/week (`0.5% to 0.7%/week` optimal for lean-mass retention). Hard cap at 1.0%/week. | [Nippard: Stay Lean Forever](https://jeffnippard.com/blogs/news/how-to-get-lean-stay-lean-forever-using-science), [Helms 2014 (PMC4033492)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4033492/) | 
| **JD-5** | **Muscle Gain Surplus & Rate:** Default `+5% to +10%` surplus (note: Iraki et al. 2019 suggests 10% to 20% for novices. App defaults to 5% to 10% and lets weekly check-in bump up if trend weight stalls). Target gain: `1% to 2% BW/month` for beginners, `0.5% to 1% BW/month` for intermediates/advanced. | [Nippard Bulk Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fhow-to-bulk-like-a-pro-using-science), [Iraki 2019 (PMC6680710)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6680710/) | 
| **JD-6** | **Recomposition Calories:** Center around maintenance (`0%`), tilting `-10% to -20%` if fat loss is primary or `+5%` if muscle gain is primary. Detrained lifters start at maintenance. | [Nippard: Body Recomposition](https://jeffnippard.com/blogs/news/how-to-build-muscle-and-lose-fat-at-the-same-time-step-by-step-explained-body-recomposition) | 
| **JD-7** | **Protein Targets:** Bulking/Recomp: `1.6 to 2.2 g/kg BW/day` (Morton 2018 plateau at 1.6 g/kg). Cutting: `1.8 to 2.7 g/kg BW/day` or `2.3 to 3.1 g/kg LBM` (Helms 2014) / `2.6 to 3.5 g/kg LBM` (Nippard). For `OBESE` users, scale to LBM or `~1 g per cm of height`. Distribute across 3 to 5 meals, prioritizing daily total. | [Nippard: Protein Guide](https://jeffnippard.com/blogs/news/the-smartest-way-to-use-protein-to-build-muscle-science-explained), [ISSN Position Stand](https://pubmed.ncbi.nlm.nih.gov/28642676/), [Morton 2018](https://pubmed.ncbi.nlm.nih.gov/28698222/) | 
| **JD-8** | **Fat, Carbs & Fiber:** Fat minimum `>= 20%` of calories (20% to 30% gaining, floor `~50 g/day` or 15% minimum in deep cuts). Carbs fill remaining calories. Fiber target: `14 g per 1,000 kcal` (+/- 5 to 10 g for GI comfort). | [Nippard: Body Recomposition](https://jeffnippard.com/blogs/news/how-to-build-muscle-and-lose-fat-at-the-same-time-step-by-step-explained-body-recomposition), [Biolayne Fiber Guide](https://biolayne.com/articles/nutrition/fiber-intake-performance-considerations/) | 
| **JD-9** | **Diet Breaks:** After \~12 weeks of continuous cutting, propose a 2 to 3 week maintenance diet break (1 to 2 weeks for shorter cuts). | [Nippard Abs Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fget-abs-in-60-days-using-science) | 
| **JD-10** | **Post-Diet Transition:** Return straight to estimated maintenance calories, then nudge intake upward gradually while weekly trend weight remains stable. | [Nippard: Stay Lean Forever](https://jeffnippard.com/blogs/news/how-to-get-lean-stay-lean-forever-using-science) | 
| **JD-11** | **Flexible Dieting & Zero Food Shaming:** Flexible dieting matches rigid dieting for fat loss while improving sustainability and post-diet lean mass retention (PMC8243453). Avoid banned-food lists, red shame alerts, and rigid "clean eating" rules. Support loose tracking (calories + protein only) when users prefer lower friction. | [PMC8243453](https://pmc.ncbi.nlm.nih.gov/articles/PMC8243453/), [Nippard: Stay Lean Forever](https://jeffnippard.com/blogs/news/how-to-get-lean-stay-lean-forever-using-science) | 
| **JD-12** | **Sustainable BF% Targets & Floors:** Sustainable ranges: Men `10% to 20%` (10 to 15% lean look, 15 to 20% strength), Women `20% to 30%`. Warn below sustainable range and block goals below hard floors (`8% to 10%` men, `18% to 20%` women) without explicit rationale and post-diet exit plan. | [Nippard BF% Guide (transcript summary)](https://www.google.com/search?q=https%3A%2F%2Frosetta.to%2Fu%2Fjeffnippard%2Fwhat-every-body-fat-actually-looks-like-50-to-5) | 
| **JD-13** | **Progress Tracking Cadence:** Use 7-to-14-day smoothed trend weight (never single-day spikes), paired with optional monthly same-lighting progress photos and monthly waist measurements. | [Nippard: Stay Lean Forever](https://jeffnippard.com/blogs/news/how-to-get-lean-stay-lean-forever-using-science) | 
| **JD-14** | **Sleep & Supplements:** Poor sleep directly impairs recomposition and recovery (feeds automatic volume adjustments). Neutral supplement info only: creatine monohydrate 3 to 5 g/day, protein powder as convenience. | [Nippard: Body Recomposition](https://jeffnippard.com/blogs/news/how-to-build-muscle-and-lose-fat-at-the-same-time-step-by-step-explained-body-recomposition) | 

### 1.4 Measurement Honesty & Behavioral Safety Rules

| Rule ID | Finding & App Design Rule | Source | 
| ----- | ----- | ----- | 
| **MH-1** | **Wearable Calorie Error:** Wrist wearables track heart rate accurately (< 5% error) but misestimate calories burned by 15% to 25%+ in 2026 lab testing and 27% to 93% in Stanford's 2017 study (worsening with higher body fat and resistance training). **Rule:** Display wearable calories as directional activity estimates, never auto-add them to the food budget. | [Stanford Medicine 2017](https://med.stanford.edu/news/all-news/2017/05/fitness-trackers-accurately-measure-heart-rate-but-not-calories-burned.html), [Welltory 2026 Lab Review](https://welltory.com/blog/how-accurate-are-smartwatch-calories) | 
| **MH-2** | **Food Photo Error:** An NIH July 2026 evaluation of 4 photo-only calorie apps across 102 meals found they underestimated calories and fat by \~1/3 (250 to 345 kcal low per meal, worst on high-fat/oiled dishes). **Rule:** Barcode first, photo second. Photo results always show a range, `LOW/MEDIUM` confidence badge, decomposed editable ingredients, and a "+oil/sauce" prompt. | [NIH Photo App Study (July 2026)](https://sciencedaily.com/releases/2026/07/260726015237.htm) | 
| **MH-3** | **Disordered-Eating & Emotional Strain Safeguards:** A UCL Oct 2025 analysis of 58,881 app posts linked red shame alerts, rigid streaks, and pestering reminders to guilt and binge relapses. Levinson 2017 found 73% of MFP users in an ED cohort felt tracking contributed to symptoms. **Rule:** Adherence-neutral UI, Streak Freezes, adult-only deficits, and an opt-in `SaferMode` that hides calorie numbers/streaks. | [UCL News Oct 2025](https://www.ucl.ac.uk/news/2025/oct/emotional-strain-fitness-and-calorie-counting-apps-revealed), [Levinson 2017](https://pubmed.ncbi.nlm.nih.gov/28843591/), [Hahn 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC9109125) | 
| **MH-4** | **Tailored Push Notifications:** Micro-randomized trial showed tailored push notifications raised next-24h engagement by 3.9% (higher on weekends), while Duolingo data shows Streak Freezes increase >14-day streaks from 18.87 to 30.63 days. **Rule:** Max 3 pushes/day, quiet hours, granular category opt-outs, playful zero-shame tone. | [Bidargaddi 2018](https://mhealth.jmir.org/2018/11/e10123/), [Trophy.so](https://trophy.so/blog/streaks-feature-gamification-examples) | 

## 2. System Architecture (Hexagonal / Ports & Adapters)

* **Mobile Client:** Cross-platform phone app (Flutter or React Native/Expo), **offline-first** local SQLite/WatermelonDB storage with background cloud sync. Apple HealthKit and Android Health Connect run on-device, so wearable syncing originates on the phone.

* **Backend Services:** Stateless API (Go or TypeScript/Node), PostgreSQL (storing user records, append-only `DecisionRecord` history, and versioned `EvidenceRegistry` rules), object storage (S3/GCS) for meal/machine/report photos, and an async job queue for OCR, vision inference, wearable webhooks, and push delivery. Vector search (`pgvector`) is intentionally **omitted from the rules layer** because all \~45 rules fit directly inside a cached system prompt, avoiding retrieval-miss bugs. Add `pgvector` only later if long-tail FAQs or full video write-ups outgrow the prompt budget.

* **Clean Layer Separation:**

  * `domain/`: Pure functions and immutable entities with zero network or DB I/O. All BMI, BFP, TDEE, volume, substitution, and safety reasoning live here and are unit-tested against Section 1.

  * `services/`: Application use-cases orchestrating `domain/` logic, emitting `DecisionRecord` entries, and calling `ports/`.

  * `ports/`: Strict interfaces (`FoodDataProvider`, `WearableProvider`, `VisionEstimator`, `ReportParser`, `PushSender`, `LLMProvider`).

  * `adapters/`: One isolated adapter class per external vendor (swapping FatSecret for Edamam or changing LLM providers touches a single file).

* **Rules as Data:** All numeric parameters (`JT-*`, `JD-*`, `BM-*`) live in a versioned rules table rather than hard-coded constants, allowing evidence updates without shipping a binary app release.

## 3. Core Domain Entities

| Entity | Key Fields | Design Notes | 
| ----- | ----- | ----- | 
| `UserProfile` | `id`, `pseudonymousAiId`, `sex`, `birthDate`, `heightCm`, `bmiBandSet` (`STANDARD`, `ASIAN`), `units`, `tonePreference`, `saferModeEnabled`, `aiCoachOptIn`, `gamificationSettings` | Age derived from `birthDate`. Under-18s locked to maintenance-only mode. Explicit `aiCoachOptIn` required before any AI chat call. | 
| `BodyMeasurement` | `date`, `weightKg`, `waistCm?`, `neckCm?`, `hipCm?`, `bodyFatPct?`, `source` (`MANUAL`, `SCALE`, `REPORT`, `WEARABLE`) | Append-only time series for 14-day EWMA weight trend. | 
| `BodyCompReport` | `date`, `device`, `weightKg`, `bodyFatPct`, `skeletalMuscleKg`, `visceralFatLevel?`, `segmental?`, `rawImageRef` | Parsed from InBody/DEXA upload via OCR + user confirmation. | 
| `BodyTypeAssessment` | `selfReported`, `computed`, `bmi`, `bmiBand`, `whtr?`, `bodyFatPct`, `bfMethod`, `confidence`, `explanation` | Keeps both user-selected and computed types side by side. | 
| `Goal` | `type` (`FAT_LOSS`, `MUSCLE_GAIN`, `RECOMP`, `MAINTAIN`), `targetBodyFatPct?`, `targetWeightKg?`, `weeklyRatePct`, `startDate` | Validated by `SafetyGuard`. | 
| `DietPhase` | `type` (`CUT`, `GAIN`, `RECOMP`, `MAINTENANCE`, `DIET_BREAK`), `startDate`, `plannedEndDate` | Tracks continuous cut duration for `scheduleDietBreak()` (JD-9). | 
| `NutritionTargets` | `kcal`, `proteinG`, `fatG`, `carbG`, `fiberG`, `effectiveFrom`, `citations[]` | Recomputed at weekly check-in via adaptive expenditure. | 
| `DecisionRecord` | `decisionId`, `userId`, `domain` (`NUTRITION_CHECKIN`, `PHASE_CHANGE`, `RECOVERY_ADJUSTMENT`, `EXERCISE_SWAP`, `DELOAD`), `timestamp`, `inputs`, `ruleIdsApplied[]`, `oldValue`, `newValue`, `plainLanguageSummary`, `confidence` | Append-only audit trail written by domain services. Powers both the zero-LLM "Why?" button and `AICoachService` explanations without inference drift. | 
| `DietaryProfile` | `pattern` (omnivore, vegetarian, vegan, halal, kosher), `allergies[]`, `dislikes[]` | Filters inclusive meal ideas without banned-food shaming. | 
| `FoodItem` | `id`, `name`, `brand?`, `barcode?`, `per100g`, `servingSizes[]`, `source`, `verificationBadge` (`LAB_VERIFIED`, `LABEL_SCANNED`, `COMMUNITY`) | Trust badge ranked in search results. | 
| `FoodLogEntry` | `date`, `meal`, `foodItemId`, `portion` (`Portion`), `method` (`BARCODE`, `PHOTO`, `SEARCH`, `MANUAL`, `QUICK_ADD`), `confidence`, `photoRef?` | Supports offline writes and loose tracking (kcal + protein). | 
| `Portion` | `kind` (`GRAMS`, `SERVINGS`, `FRACTION`, `PERCENT`), `value` | Handles "1/3 of pack", "40% of tub", or exact cooked batch grams. | 
| `Activity` | `name`, `category`, `typicalSessionsPerWeek`, `typicalMinutes`, `impactLevel`, `musclesTaxed[]` | Captures user sports/hobbies (e.g., running, ultimate frisbee, swimming). | 
| `InjuryRecord` | `bodyRegion`, `side`, `status` (`ACTIVE`, `RECOVERING`, `HISTORY`), `professionallyDiagnosed`, `painfulMovements[]`, `notes` | Feeds `InjuryScreeningService` and exercise swaps. | 
| `Equipment` & `GymProfile` | `gymId`, `name`, `equipment[]` (`id`, `type`, `name`, `customLabel?`, `photoRef?`) | Supports multiple gyms (Commercial, Home, Hotel) with per-machine PRs. | 
| `Exercise` | `id`, `name`, `primaryMuscles[]`, `secondaryMuscles[]`, `movementPattern`, `equipmentRequired[]`, `jointStress[]`, `kind` (`HEAVY_COMPOUND`, `COMPOUND`, `ISOLATION`), `failureSafe`, `stretchTensionScore`, `progressabilityScore`, `nippardTier?`, `citation?`, `mediaRef` | Implements JT-12 ranking and JT-7 failure safety. | 
| `SetPrescription` | `sets`, `repRange`, `rirTarget`, `lastSetToFailure`, `restSeconds`, `eccentricSeconds` | Per-exercise prescription (JT-7 to JT-10). | 
| `TrainingPlan` | `splitTemplateId`, `mode` (`STANDARD`, `MINIMALIST`, `RETURN_RAMP`), `startDayOffset`, `sessions[]`, `weeklySetsPerMuscle`, `phase` | Flexible non-Monday start dates. | 
| `WorkoutReview` | `sessionId`, `overallRpe`, `enjoyment`, `perExercise[{exerciseId, pumpScore, painScore, painQuality, painRegion?, difficulty}]`, `newInjury?`, `freeText` | Drives autoregulation, swaps, and red-flag escalation. | 
| `WearableSample` | `type` (`STEPS`, `ACTIVE_KCAL`, `SLEEP`, `WORKOUT`, `HR`, `RESTING_HR`, `HRV`), `start`, `end`, `value`, `device`, `sourcePriority` | Normalized internal schema across all watches. | 
| `AuthIdentity` | `identityId`, `userId`, `provider` (`GOOGLE`, `EMAIL`, `APPLE`), `providerSubject`, `verifiedEmail`, `linkedAt` | Maps one or more login methods (Google account, verified email, Apple ID) to a single canonical `userId` so history persists across reinstalls and devices. |
| `CoachMemoryEntry` | `memoryId`, `userId`, `category` (`PREFERENCE`, `GOAL_CONTEXT`, `TRAINING_NOTE`, `DIET_HABIT`), `factText`, `sourceTurnId?`, `userConfirmed`, `createdAt`, `updatedAt` | Explicit, user-editable long-term AI Coach memory persisted permanently in the user's cloud account (never trapped on one device). |
| `AIConversationTurn` | `turnId`, `pseudonymousAiId`, `query`, `toolCallsExecuted[]`, `emittedRuleIds[]`, `resolvedCitations[]`, `numericCheckPassed`, `proposedAction?`, `safetyTemplateTriggered?`, `responseText` | Audit log for deterministic validation and eval regression checks. | 
| `Confidence` & `Citation` | `level` (`HIGH`, `MEDIUM`, `LOW`), `reason`, `ruleId`, `shortText`, `url` | Attached to every estimate and recommendation. | 

## 4. Modules, Classes & Functions Specification

### Module 1: Onboarding, Biometrics & Body Composition

#### `OnboardingService`

* `createProfile(input) -> UserProfile`: Validates sex, birth date, height, weight, and ethnicity band. Automatically enables maintenance-only restrictions for users under 18.

* `askBodyTypeSelfReport() -> list[BodyTypeOption]`: Returns neutral descriptions and silhouettes for self-selection.

* `collectDietaryProfile(input) -> DietaryProfile`: Captures dietary pattern, allergies, and dislikes.

* `collectActivities(input) -> list[Activity]`: Captures weekly sports and fitness hobbies.

* `collectTrainingHistory(input) -> TrainingHistory`: Captures lifting tenure and time since last consistent training to detect `RETURNING` lifters (JT-16).

* `runSafetyScreen(answers) -> SafetyFlags`: Screens PAR-Q+ (2025) health items, pregnancy, medical conditions, and eating-disorder history to toggle `SaferMode` or medical clearance gates.

* `runInjuryScreen(answers) -> list[InjuryRecord]`: Mandatory gate before any workout split can be generated.

#### `BodyMetricsCalculator` (Pure Domain Functions)

* `calculateBmi(heightCm, weightKg) -> float`: Implements BM-1.

* `classifyBmi(bmi, bandSet) -> BmiBand`: Applies Standard WHO or Asian/NICE NG246 action points (BM-2).

* `calculateWhtr(waistCm, heightCm) -> WHtRResult`: Computes Waist-to-Height Ratio and central adiposity tier (BM-4).

* `estimateBodyFatNavy(sex, heightCm, waistCm, neckCm, hipCm?) -> BFPEstimate`: Runs U.S. Navy circumference formula (`MEDIUM` confidence, `+/- 3.5%` band).

* `estimateBodyFatFromBmi(bmi, age, sex) -> BFPEstimate`: Runs Deurenberg fallback (`LOW` confidence, `+/- 4.1%` SEE).

* `resolveBodyFat(measurements, reports) -> BFPEstimate`: Selects highest-confidence source in priority order: DEXA (`HIGH`) > Navy Tape (`MEDIUM`) > Bioimpedance (`MEDIUM/LOW`) > Deurenberg (`LOW`) (BM-7).

* `classifyBodyFat(pct, sex) -> BodyFatBand`: Maps to ACE bands (BM-5).

* `leanBodyMass(weightKg, bodyFatPct) -> float`: Computes `weightKg * (1 - bodyFatPct / 100)`.

* `calculateBmr(sex, weightKg, heightCm, age, lbmKg?) -> float`: Uses Katch-McArdle when reliable LBM exists, otherwise Mifflin-St Jeor (BM-8).

* `quickMaintenance(weightKg, activityLevel) -> float`: Nippard's starting heuristic (`31 to 40 kcal/kg`, JD-1) before 14-day adaptive calibration kicks in.

#### `BodyTypeClassifier`

Classifies users into 7 evidence-based phenotypes: `UNDERWEIGHT`, `LEAN_ATHLETIC`, `AVERAGE`, `SKINNY_FAT`, `MUSCULAR_HIGH_BMI`, `OVERWEIGHT`, and `OBESE`.

* `classify(profile, bmi, whtr?, bodyFat) -> BodyTypeAssessment`: Computes phenotype and attaches confidence and rationale.

* `compareWithSelfReport(selfReported, computed) -> Comparison`: Explains mismatches neutrally (e.g., normal BMI with elevated BF% indicating Normal-Weight Obesity, or high BMI with athletic BF% indicating muscularity).

* `suggestMeasurementToImprove(assessment) -> Prompt?`: Requests tape measurements or a scan when BF% confidence is `LOW`.

* `isRecompCandidate(assessment, trainingHistory) -> bool`: Evaluates JD-3 criteria (novice, returning, higher BF%, or skinny fat).

#### `BodyCompReportAnalyzer`

* `parseReport(imageOrPdf) -> BodyCompReport`: Extracts InBody/DEXA metrics via `ReportParser` port (OCR + structured extraction) and requires user confirmation before saving.

* `validateReport(report, recentWeights) -> ValidationResult`: Checks physiological bounds and cross-checks scale weight.

* `analyzeTrend(reports[]) -> TrendAnalysis`: Compares fat mass, skeletal muscle mass, and BF% strictly across same-device scans (BM-7) and flags lean-mass loss during a cut.

* `generateAdvice(trend, goal) -> list[Advice]`: Generates cited recommendations and logs a `DecisionRecord` (e.g., if muscle is dropping during a cut, slow deficit rate per JD-4, raise protein per JD-7, and verify set effort per JT-7).

### Module 2: Adaptive Nutrition, Food Logging & Dashboard

#### `GoalService` & `NutritionPlanner`

* `suggestGoals(assessment, trainingHistory) -> list[GoalOption]`: Recommends Cut, Lean Bulk, Recomp, or Maintenance from phenotype and tenure (JD-2, JD-3).

* `suggestBodyFatTargets(currentPct, sex) -> list[TargetOption]`: Offers milestones inside sustainable ranges (Men 10 to 20%, Women 20 to 30%), warning below range and blocking below hard floors (JD-12).

* `projectTimeline(current, target, weeklyRatePct) -> Projection`: Estimates target weight (`LBM / (1 - targetBf)`) and weeks required (including scheduled diet breaks) shown as a realistic range.

* `smoothWeight(measurements, windowDays = 14) -> list[TrendPoint]`: Computes rolling EWMA trend weight (JD-13), with an optional `ignoreWaterShift` toggle for creatine starts or travel.

* `estimateExpenditure(intakeLog, weightTrend, days) -> AdaptiveTDEEResult`: Back-solves true maintenance (`mean_intake - (trend_weight_change_kg * 7700 / days)`), preventing the smartwatch "eat back calories" trap (JD-1, MH-1).

* `buildTargets(tdee, goal, profile, bfpEst) -> NutritionTargets`: Computes calories (cut -10 to -20%, gain +5 to +10%, recomp near 0%), protein (JD-7 scaled to LBM or height for `OBESE`), fat floor (`>= 20%` kcal, min 50 g/day on cut, JD-8), remaining carbs, and fiber (`14 g / 1,000 kcal`), passes every output through `SafetyGuard`, and attaches citations.

* `weeklyCheckIn(userId) -> CheckInResult`: Recomputes targets adherence-neutrally and persists a `DecisionRecord` capturing inputs, rule IDs applied, old targets, and new targets.

* `scheduleDietBreak(phase) -> DietPhase?`: Proposes 2 to 3 weeks at maintenance after \~12 weeks of cutting (JD-9) and writes a `DecisionRecord`.

* `endDiet(userId) -> NutritionTargets`: Moves straight to maintenance and nudges up gradually while weight holds steady (JD-10).

* `forBodyType(bodyType, goal, dietaryProfile) -> list[Guideline]`: Produces inclusive, realistic dietary guardrails (high-volume/high-protein satiety strategies for cuts, calorie-dense whole foods for underweight lean bulks, 80/20 flexible balance, zero banned-food lists, JD-11).

* `suggestMeals(remaining, dietaryProfile) -> list[MealIdea]`: Suggests practical meals matching remaining protein and calories.

#### `FoodLoggingService`

* `scanBarcode(barcode, regionCode) -> FoodItem?`: Free forever via on-device ML Kit / Apple VisionKit. Queries local cache -> verified DB (USDA FDC / FatSecret Premier / Edamam) -> isolated Open Food Facts fallback -> custom label OCR.

* `searchFood(query, filters) -> list[FoodItem]`: Ranks `LAB_VERIFIED` and `LABEL_SCANNED` entries plus user recents above crowdsourced entries.

* `estimateFromPhoto(imageBytes, userNote?) -> PhotoEstimate`: Calls `VisionEstimator` port to return decomposed ingredient rows, gram estimates, a kcal range, and a mandatory `LOW/MEDIUM` confidence badge (MH-2).

* `confirmPhotoEstimate(estimate, edits) -> list[FoodLogEntry]`: Lets users edit items/portions in 1 tap and explicitly prompts for hidden cooking oils, butter, and sauces.

* `resolvePortion(foodItem, portion) -> float`: Converts `FRACTION` (`1/3`), `PERCENT` (`40%`), `SERVINGS`, or exact `GRAMS` to grams.

* `createBatchRecipe(name, ingredients[], cookedTotalWeightG) -> FoodItem`: Stores homemade recipes by total cooked gram weight so users log exact bowl weights cleanly.

* `logEntry(foodItem, portion, meal, date) -> FoodLogEntry` & `quickAdd(kcal, protein?) -> FoodLogEntry`: Offline-first logging supporting full macro or loose calorie+protein tracking (JD-11).

* `copyMeal(...)` / `copyDay(...)`: Minimizes taps to log repeat meals.

#### `DashboardService`

* `getDailySummary(userId, date) -> DailySummary`: Aggregates logged calories, macros, remaining protein, remaining calories, sleep, and workouts. Automatically redacts calorie numbers when `SaferMode` is active.

* `remainingProtein(summary) -> float` & `remainingCalories(summary) -> float`: Displays remaining protein prominently in an adherence-neutral color palette (never harsh red warnings).

* `activityTargetRemaining(summary) -> ActivityTarget`: Shows step goal, weekly cardio sessions remaining (JT-17), and estimated active calories burned (explicitly labelled as an estimate, not food to earn back).

* `bodyFatProgress(userId) -> BFProgressView`: Displays current BF%, goal BF%, projected timeline range, and confidence badge.

* `adviceOnIntake(log, targets) -> list[Advice]`: Identifies gentle patterns (e.g., consistently low breakfast protein or low fiber).

### Module 3: Injury Screening, Gym Inventory, Sports & Workout Engine

#### `InjuryScreeningService`

* `runPreScreen(answers) -> list[InjuryRecord]`: Captures region, side, status, diagnosis, and painful movements prior to any split generation.

* `requiresClearance(records, safetyFlags) -> bool`: Escalates PAR-Q+ medical flags, recent surgery, undiagnosed sharp pain, or numbness to healthcare clearance.

* `deriveExerciseConstraints(records) -> list[Constraint]` & `filterExercises(exercises, constraints) -> list[Exercise]`: Blocks or down-ranks aggravating joint stress patterns (shoulder overhead press, lumbar axial flexion, deep high-volume knee flexion, straight-bar wrist torque).

* `suggestSubstitutions(exercise, constraints, equipment) -> list[Exercise]`: Returns joint-friendly swaps targeting the same muscle ranked by JT-12 criteria.

#### `EquipmentService`

* `createGymProfile(name) -> GymProfile` & `addEquipment(gymId, type, name, customLabel?, photo?) -> Equipment`: Supports multiple gyms (Commercial, Home, Travel) and per-machine PR tracking (solving differing cable pulley ratios).

* `identifyEquipmentFromPhoto(imageBytes) -> list[EquipmentGuess]`: 2-stage multimodal pipeline (VLM constrained to equipment taxonomy -> deterministic mapping to verified `exercise_id` library) with user confirmation.

* `getInstantMachineSwap(exerciseId, gymId, constraints, scope) -> list[Exercise]`: Offers 3 matched swaps for occupied machines, applied either `THIS_SESSION_ONLY` or `PERMANENT`.

#### `ActivityService`

* `addActivity(activity) -> Activity` & `mapActivityLoad(activity) -> MuscleLoad`: Tracks sports/hobbies (running, cycling, swimming, martial arts, team sports) and maps leg/joint fatigue.

* `integrateIntoPlan(plan, activities) -> TrainingPlan`: Separates sport and heavy lifting by >= 3 to 6 hours (ideally 24 hours from heavy legs), reduces leg lifting sets toward MEV during heavy sport weeks, counts sport sessions toward weekly cardio (JT-17), and flags high-output days for extra carbs.

#### `TrainingPlanService`

* `assessExperience(history) -> ExperienceLevel`: Classifies `BEGINNER`, `INTERMEDIATE`, `ADVANCED`, plus `RETURNING` flag.

* `recommendSplits(daysPerWeek, level, goal, minutesPerSession, constraints) -> list[SplitRecommendation]`: Selects from Jeff Nippard's verified split library (2d Full Body, 3d Full Body or FB/UL, 4d Upper/Lower, 4d UL/Push/Pull, 4d Anterior/Posterior, 5d ULPPL, 5d UL/UL/Arms+Delts, 6d PPL, 4 to 5d High-Frequency Full Body) with citations. Supports non-Monday start dates. Refuses to run before injury screening.

* `rankExercises(muscle, equipment, constraints) -> list[Exercise]`: Ranks by stretch tension, joint comfort, and progressability, prioritizing Nippard's S-tier picks (e.g., machine chest press, chest-supported row, cable lateral raise, hack/pendulum squat, preacher/face-away cable curl, overhead cable extension, seated leg curl) when available and pain-free, while excluding unstable-surface/combo moves.

* `prescribeSets(exercise, level, phase) -> SetPrescription`: Applies JT-7 to JT-10 defaults (heavy compounds: 2 to 3 sets x 3 to 8 reps at 1 to 2 RIR, 3 to 5 min rest, machine compounds: 6 to 12 reps, last set failure safe, isolations: 10 to 15 reps, 1 to 2 min rest, 2 to 4 s eccentric).

* `buildPlan(...)`, `buildMinimalistPlan(...)` (< 45 min, JT-14), and `buildReturnPlan(...)` (2-week ramp, JT-16): Enforces per-session cap (5 to 10 sets/muscle, JT-4), >= 2x/week frequency (JT-5), realistic session duration cap, and non-machine-hogging supersets.

* `weeklyVolumePerMuscle(plan)` & `validatePlan(plan)`: Counts hard sets per muscle (JT-1) and verifies all constraints.

* `progressPlan(plan, history)`, `adjustForPhase(plan, dietPhase)` (cut volume trim, JT-15), and `adjustForRecovery(plan, sleep, reviews)` (JD-14): Every automatic adjustment emits a `DecisionRecord`.

#### `WorkoutService` & `WorkoutReviewAnalyzer`

* `warmUp(session) -> WarmUpPlan`: Generates 5 to 10 min cardio/dynamic drills + ramp-up sets (JT-13).

* `startSession`, `logSet(exerciseId, reps, load, rir, setType)`, `restTimer(exercise)` (distinct warm-up vs. working timers), and `effortCheck(history)` (flags consistently > 3 RIR or beginner heavy-compound failure).

* `submitReview(sessionId, input) -> WorkoutReview`: 30-second post-workout check-in (overall RPE, enjoyment, per-exercise pump, pain score 0 to 10, pain quality `MUSCLE_BURN_DOMS` vs. `SHARP_JOINT_PAIN`, new injury flag).

* `analyze(review, history) -> ReviewOutcome`: Classifies DOMS vs. acute injury, scores individual `exerciseFit` (JT-12 override: even an S-tier exercise is swapped if it hurts this user), detects recurring pain patterns across sessions, triggers deloads if systemic fatigue exceeds MRV, writes a `DecisionRecord` for every swap/deload, and pauses/refers to a professional on red flags (sharp pain, swelling, numbness, rest pain).

### Module 4: Smartwatch Sync, Push Notifications & Safety Guard

#### `WearableSyncService`

* `connect(provider)`, `sync(userId, since)`, `disconnect(provider)`, `deleteImportedData(provider)`: Integrates Apple HealthKit (iOS) and Android Health Connect (Android) first, followed by Google Health API (replacing sunset Fitbit Web API), Garmin Health API, Oura v2, WHOOP v2, Polar AccessLink, or an aggregator (ROOK/Spike/Terra/Junction).

* `normalize(rawSamples, provider)` & `deduplicate(samples)`: Resolves overlapping watch + phone intervals via strict priority (`DEDICATED_WEARABLE > CHEST_STRAP > PHONE_SENSOR`).

* `computeRecoveryReadiness(sleepHours, hrvMs?, restingHr?, baseline) -> RecoveryState`: Feeds `GREEN_READY`, `YELLOW_MODERATE`, or `RED_RECOVER` into workout volume and notification engines.

* `handleWebhook(provider, payload)`: Server-side cloud sync ingestion without battery-draining polling.

#### `NotificationEngine`

* `evaluateTriggers(userId, now)`, `selectMessage(candidate, tone)`, `shouldSend(userId, candidate)`, `learnTiming(userId, history)`, `manageStreakAndFreezes(userId)`: Delivers max 3 pushes/day via FCM/APNs/local notifications, respects quiet hours and granular opt-outs, supports playful/neutral/minimal tones, and auto-applies Streak Freezes so missed days never trigger shame spirals.

* **Sample Playful Copy:**

  * *Missed Lunch:* "Lunch happened. The app heard nothing. Suspicious. Log it in 10 seconds."

  * *Protein Gap:* "18 g of protein to go. That is one Greek yoghurt. You have got this."

  * *Post-Watch Workout:* "Leg day done. Stairs are tomorrow's problem. How did it feel? 30-second review."

  * *Short Sleep:* "5 h 40 m of sleep synced. Today's plan is dialled down a notch. Recovery counts as training."

  * *Diet Break:* "12 weeks of cutting. You have earned two weeks at maintenance. Yes, it is part of the plan."

#### `EvidenceRegistry` & `SafetyGuard`

* `EvidenceRegistry.getRule(ruleId)`, `exportCachedPromptRules()`, `cite(ruleIds[])`, `rulesDueForReview()`: Stores versioned rules with video/paper URLs, exports the full \~45-rule set for prompt caching, and flags rules periodically for re-verification as new videos/studies release.

* `SafetyGuard.clampCalories`, `clampRate` (max 1%/wk loss), `blockUnsafeGoal` (blocks deficits for underweight, under-18, pregnancy, and BF% below hard floors), `detectRiskPatterns` (chronic severe undereating or rapid weight drops), and `applySaferMode` (hides calorie numbers/streaks, switches to habit goals, and redacts numeric calorie fields at the tool/service boundary).

## 5. Module 5: Domain-Driven In-App AI Coach (`AICoachService`)

**Core Architectural Principle: The Domain Layer Reasons, the LLM Phrases.**
Instead of dumping raw user logs into an LLM and asking it to deduce nutrition math or invent exercise swaps, the domain services compute every decision deterministically, pass every value through `SafetyGuard`, and persist a `DecisionRecord`. `AICoachService` acts as a thin, conversational phrasing layer over those exact domain use-cases.

### 5.1 Six Core Design Rules

1. **Cached Full Ruleset in System Prompt (No Vector Search for Rules):** All \~45 rules from `EvidenceRegistry` fit directly inside a cached system prompt (\~2,500 tokens). Dropping vector retrieval for rules eliminates missed-rule failures where the model falls back on ungrounded parametric memory. Reserve `pgvector` strictly for long-tail content (full video write-ups, help center FAQs) only if that corpus later outgrows the prompt budget.

2. **Use-Case Tools, Not Raw Data Dumps:** Expose domain use-cases as tools so the model calls the exact same deterministic logic the app uses (never raw plan + gym dumps that invite the model to hallucinate swaps or recalculate TDEE).

3. **Self-Explaining Domain via `DecisionRecord`:** When `weeklyCheckIn`, `adjustForPhase`, `adjustForRecovery`, or `analyze(review)` changes a user's targets or plan, it writes a `DecisionRecord` (inputs, rule IDs applied, old value, new value, plain-language summary). Answering *"Why did my calories drop this week?"* simply reads that `DecisionRecord` back instead of guessing from raw weight trends.

4. **Structural Safety in Tools + Fixed-Template Classifier:**

   * Every nutrition or training tool passes through `SafetyGuard`, so the model cannot produce an extreme deficit or unsafe goal.

   * When `SaferMode` is active, the tools themselves return redacted habit-only payloads, ensuring calorie numbers never enter the model's context window.

   * Keep a lightweight safety classifier only for unstructured risks that tool boundaries cannot catch (eating-disorder signals, acute injury red flags, medical diagnosis requests, PED dosing), and answer those triggers with **fixed, clinician-reviewed templates** rather than freeform model generation.

5. **Deterministic Output Validation:**

   * *Rule ID Resolution:* The model emits structured rule IDs (e.g., `["JD-1", "JD-4"]`), and the server resolves them into verified `Citation` links from `EvidenceRegistry`, dropping any ID that does not exist.

   * *Numeric Grounding Check:* Before returning text to the client, a deterministic server validator verifies that every number mentioned in the response appears in either a tool result from the current turn or a rule in the cached `EvidenceRegistry`, regenerating or falling back on mismatch.

6. **Single Model + Prompt Caching, Explicit Privacy & Consent:**

   * Start with **one capable model** behind the `LLMProvider` port plus prompt caching until real cost telemetry justifies multi-model routing (which adds a classifier and doubles evaluation overhead). Do not hard-code vendor model names in this spec. Select the concrete model at build time using the golden evaluation suite.

   * Because the health metrics themselves are the sensitive payload, enforce **explicit opt-in consent** (`aiCoachOptIn`), a provider contract with **zero training and minimal/zero retention**, pseudonymous internal IDs (`pseudonymousAiId`), and minimal tool payloads (`age_years` instead of `birthDate`, returning only fields needed for the current tool).

### 5.2 `AICoachService` Tool Definitions (Exposed to the LLM)

All tools are strictly scoped to the authenticated `userId`, return minimal payloads, enforce `SafetyGuard` and `SaferMode` redaction, and perform zero silent writes.

| Tool Name | Underlying Domain Call | Purpose & Returned Payload | 
| ----- | ----- | ----- | 
| `get_decision_records(domain?, limit = 5)` | `DecisionRecordRepository` | Returns stored `DecisionRecord` entries (inputs, rule IDs, old/new values, summary) to explain past target or plan changes verbatim. | 
| `get_daily_progress(date)` | `DashboardService.getDailySummary` | Returns pre-computed remaining protein, remaining calories (redacted in `SaferMode`), steps, cardio count, and recovery state. | 
| `suggest_substitutions(exerciseId, reason)` | `InjuryScreeningService.suggestSubstitutions` + `EquipmentService` | Calls the deterministic swap engine for the user's current gym and injury profile, returning up to 3 vetted alternatives with JT-12 scores and rule IDs. | 
| `suggest_meals_for_remaining(mealSlot?)` | `NutritionPlanner.suggestMeals` | Returns inclusive meal ideas matching today's remaining macros and `DietaryProfile` (habit-based ideas if `SaferMode` is active). | 
| `get_recovery_and_sport_impact(days = 7)` | `WearableSyncService` + `ActivityService` | Returns computed `RecoveryState` (`GREEN/YELLOW/RED`), sleep average, and any upcoming sport/leg-day interference adjustments. | 
| `search_food_for_log(query)` | `FoodLoggingService.searchFood` | Searches verified food entries so the model can prepare a structured meal-log confirmation card. | 
| `propose_action(actionType, payload)` | Domain validator (`TrainingPlanService`, `FoodLoggingService`, `NutritionPlanner`) | Validates a requested mutation (`SWAP_EXERCISE`, `LOG_FOOD`, `ADJUST_TARGETS`, `SHIFT_OR_SKIP_WORKOUT`, `SWITCH_GYM_TRAVEL`, `UPDATE_NOTIFICATIONS`, `START_DIET_BREAK`, `SAVE_MEMORY`) through `SafetyGuard` and returns a Before/After `ActionCard`. Tapping Confirm calls the standard domain service directly, never the LLM, and records an undo snapshot. | 

### 5.2.1 AI Coach Change-Proposal Flow, Guardrails & Undo History

Every coach-initiated or user-requested mutation follows a four-step trust loop: **Propose → Validate → Confirm → Undoable History**.

1. **Structured Proposals Only:** The coach emits typed JSON proposals (`actionType`, `beforeSummary`, `afterSummary`, `ruleIds`, `payload`) rather than freeform text edits.
2. **Domain & `SafetyGuard` Validation:** Before showing a card, the app passes the proposal through the exact same domain validators and `SafetyGuard` checks used by manual UI edits. Invalid or unsafe values are clamped or rejected at the boundary.
3. **Before / After Confirmation Card:** Every card displays the exact **Before → After** diff, the `EvidenceRegistry` rule cited, and explicit `Confirm` / `Dismiss` buttons. Nothing mutates until the user taps Confirm.
4. **One-Tap Undo History (`AppliedActionHistory`):** Every confirmed AI change stores a reversible snapshot so the user can tap **Undo** to revert targets, exercise swaps, meal logs, schedule shifts, or travel-mode switches in one tap.
5. **Permission Matrix:**
   * **Freely editable (with Confirm):** Meal logs, exercise swaps, workout schedule shifts/skips, gym profile / travel mode switches, notification settings.
   * **Guardrailed (within `SafetyGuard`, with Confirm):** Calorie and protein targets, goal type, training split, weekly volume.
   * **Never editable by AI:** Calorie or BF% hard floors, mandatory injury screening gate, medical/symptom/medication guidance (escalates to clinician template).
6. **Proactive Coach Check-Ins & Cost Controls:** The coach can initiate structured check-ins (e.g., weekly adaptive trend adjustment or missed-session shift) and enforces a **per-user daily AI quota** (`dailyChatQuota`, `dailyPhotoQuota`) to bound inference costs.

### 5.3 `AICoachService` Class & Functions

| Function | Description | 
| ----- | ----- | 
| `answerUserQuery(userId, message, conversationId, attachments?) -> AICoachResponse` | Verifies `aiCoachOptIn`, runs `classifyUnstructuredRisk`, loads the cached `EvidenceRegistry` system prompt, executes bounded tool-calling turns via `LLMProvider`, runs `validateResponseDeterministically`, logs `AIConversationTurn`, and returns text + resolved `Citation[]` + optional `ActionCard`. | 
| `classifyUnstructuredRisk(message) -> RiskTemplateResult?` | Checks for eating-disorder signals, acute injury red flags, medical diagnosis requests, or PED queries. If triggered, bypasses the LLM and returns a fixed, clinician-reviewed template immediately. | 
| `executeDomainTool(userId, toolName, args) -> RedactedToolResult` | Dispatches only to the allowlisted use-case tools in Section 5.2, enforcing `SafetyGuard`, `SaferMode` redaction, and minimal field projection. | 
| `validateResponseDeterministically(draftText, emittedRuleIds, toolResults, rules) -> ValidatedResponse` | Resolves `emittedRuleIds` against `EvidenceRegistry` (dropping hallucinated IDs) and verifies that all numbers in `draftText` match values present in `toolResults` or `rules`. | 
| `runGoldenEvalSuite(modelAdapter, rulesSnapshot) -> EvalReport` | CI test harness of 50 to 100 test cases weighted heavily toward safety, `SaferMode` redaction, citation/number grounding, and adversarial prompts. Runs on every prompt, model, or `EvidenceRegistry` rule change. | 

## 6. Module 6: Permanent Account Persistence, Cloud Sync & Long-Term Memory (`AccountAndMemoryService`)

All user data and long-term AI Coach memory are bound permanently to the user's **Google account** or **verified email account** (plus **Sign in with Apple** on iOS where third-party sign-in is required), ensuring full history survives phone upgrades, reinstalls, and multi-device use.

### 6.1 Identity Binding, Cloud Storage & User-Owned Backups

1. **Canonical Account Binding (`AuthIdentity`):** Users sign in with **Google (OAuth 2.0 / OIDC)**, **Email (verified email + passkey, magic link, or password)**, or **Apple**. Multiple providers can be linked to the same canonical `userId` so signing in with Google on one phone and email on another never splits data into duplicate accounts.
2. **Offline-First Sync to Permanent Cloud Store:** Local SQLite writes queue immediately for encrypted background sync to PostgreSQL (structured logs, `DecisionRecord` history, `CoachMemoryEntry` records, gym profiles, injury records) and encrypted object storage (body-comp reports, meal/machine photos). Signing back into the Google or email account on any new device restores 100% of history automatically.
3. **Structured Long-Term AI Memory (`CoachMemoryEntry`):** Rather than relying on ephemeral chat context that truncates over time, enduring preferences and context (e.g., preferred training window, favorite protein staples, travel schedule patterns) are saved as discrete, user-visible `CoachMemoryEntry` records tied to the user's cloud account. The LLM reads confirmed memory entries via a scoped tool (`get_user_memories`) and proposes new entries through a confirmation prompt.
4. **Optional User-Owned Google Drive Backup & Email Export:** For users who want a personal backup living directly inside their own Google or email account, the app offers:
   * **Google Drive AppData Backup (Opt-In):** Stores an encrypted JSON snapshot inside the user's private Google Drive `appDataFolder` (`drive.appdata` scope, invisible to other apps).
   * **Email Archive Export (Opt-In):** Generates a portable JSON/CSV archive of logs, `DecisionRecord` history, and `CoachMemoryEntry` items and emails a time-limited download link to the user's verified email address.
5. **User Control & Compliance:** Users can inspect, edit, or delete individual `CoachMemoryEntry` facts, disable AI memory entirely, or trigger **full permanent account deletion** (hard-deleting PostgreSQL rows, object-storage photos, and optional Drive backups) to meet GDPR, CCPA, Apple App Store, and Google Play account-deletion requirements.

### 6.2 `AccountAndMemoryService` Class & Functions

| Function | Description |
| :--- | :--- |
| `authenticateWithGoogle(idToken) -> AuthSession` | Verifies the Google OIDC token, loads or creates the canonical `UserProfile`, and initiates full cloud state hydration on the device. |
| `authenticateWithEmail(email, credentialOrMagicToken) -> AuthSession` | Authenticates a verified email account (passkey, magic link, or salted password hash) and syncs the user's permanent cloud record. |
| `linkAuthProvider(userId, provider, token) -> AuthIdentity` | Links an additional login method (e.g., attaching a Google account to an existing email account, or upgrading a local offline guest session) without losing prior logs. |
| `syncAccountState(userId, localDelta, lastSyncCursor) -> SyncPayload` | Performs idempotent, conflict-safe bidirectional sync between local offline SQLite and permanent PostgreSQL cloud storage across devices. |
| `saveCoachMemory(userId, category, factText, sourceTurnId?) -> CoachMemoryEntry` | Persists an enduring preference or coaching fact permanently to the user's cloud account (never auto-storing unconsented sensitive medical diagnoses). |
| `listCoachMemories(userId) -> list[CoachMemoryEntry]` | Returns all saved long-term memory items for transparent review in Settings and for scoped injection into `AICoachService`. |
| `updateOrDeleteCoachMemory(userId, memoryId, newText?) -> void` | Allows users to edit or permanently delete any individual memory item at any time. |
| `backupToGoogleDriveAppData(userId, googleDriveToken) -> BackupReceipt` | Opt-in encrypted snapshot saved to the user's own Google Drive `appDataFolder` for user-owned cloud redundancy. |
| `exportAccountArchiveToEmail(userId, format) -> ExportJobStatus` | Compiles a portable JSON or CSV export of logs, decisions, and saved memories and sends a secure download link to the user's verified email. |
| `deleteAccountPermanently(userId, confirmationToken) -> DeletionReceipt` | Hard-deletes all user records, photos, wearable tokens, and AI memories across primary DB, backups queue, and object storage. |

## 6.5 Module 7: Small-Group Effort Competition & Weekly Rankings (`SocialChallengeService`)

Built **after** canonical accounts and cloud sync (Module 6), grounded in Zhang et al.'s randomized trial of 790 participants showing small (~6-person) competitive friend networks raise activity significantly whereas encouragement-only feeds do not.

### 6.5.1 Strict Effort-Only Ranking Rules
1. **Allowed Metrics (Effort & Consistency, Relative Scores Only):**
   * `% of planned workouts completed` (allows a beginner doing 3/3 to beat a veteran doing 4/6)
   * `Weekly consistency streak` (protected by Streak Freezes)
   * `Days protein target hit`
   * `Daily steps`
   * `Personal records (PRs) beaten` (relative improvement on the user's own lifts, never raw max strength)
2. **Prohibited Metrics (Never Ranked or Shared):** Weight lost, body fat %, calories eaten, or calorie deficit size — preventing competitive under-eating (MH-3).
3. **Structure:**
   * **Small invited friend groups** (~6 members, invite code/link — no global public leaderboard).
   * **Weekly reset** every Monday so every member starts level each week.
   * **Shared Team Goal** alongside individual ranking (e.g., *"Squad completes 20 workouts this week"*).
   * **Opt-In, Private by Default & `SaferMode` Exclusion:** Separate explicit consent for sharing workout/step consistency with friends; anyone with `SaferMode` enabled is automatically excluded from all comparisons.
   * **Low-Moderation Interactions:** Preset reaction chips (`Crushing it!`, `Nice PR!`, `Consistency!`) instead of free-text comments or user-uploaded photos.

## 6.6 Exercise Demos & Technique Sheets (`ExerciseDemoGuide`)

Split intentionally into two decoupled parts so users get crisp, fast form guidance right on the gym floor without brittle 3D animation rigging:

1. **Licensed Movement Clip (License It, Never Rig or Scrape YouTube):**
   * Uses short, looping video/GIF demonstrations licensed from **ExerciseDB** or **MuscleWiki** (verify commercial redistribution license before shipping; never embed or scrape YouTube clips).
   * **On-Device Offline Caching:** Active workout session clips are cached in device storage (`evidfit-exercise-clips-v1` Cache Storage / Capacitor Filesystem) so demos play instantaneously even with zero gym-floor cell signal.
2. **Static 3D Muscle Highlight (Existing 3D Anatomy Model):**
   * Reuses the lazy-loaded Z-Anatomy 3D muscular exoskeleton with **primary muscles** highlighted strongly (emerald) and **secondary synergists** in a lighter shade (cyan).
   * Kept **static** rather than phase-synced per rep — muscles remain active across the entire movement, so rep-phase highlighting can teach the wrong mental model.
3. **Coaching Cues, Common Mistakes & Deep-Dive Link:**
   * Paired alongside the clip: **2–3 short cues** (e.g., *"Lower for 2–4 seconds"*, *"Full stretch at the bottom"*), **1–2 common mistakes**, and an outbound link to the matching **Jeff Nippard** technique video for full breakdown.
4. **1-Tap Placement & Same-Screen Injury Swaps:**
   * Accessible in **1 tap directly from the set row or exercise title** during a workout and dismissed in 1 tap so it never blocks set logging.
   * If the exercise triggers any of the user's active injury flags, the demo sheet surfaces the **injury caution + 1-tap safe alternatives** on the very same screen.
5. **Explicit Non-Goal (MVP):** Camera-based AI form checking is intentionally excluded; a demo clip shows what the lift looks like rather than diagnosing live user biomechanics.

## 7. APIs, Build Sequencing & Competitor Differentiation Summary

### 7.1 Recommended Build Order & Sequencing

1. **Phase 1 (Core MVP + Zero-LLM Explainability):**

   * Build `domain/` math, `SafetyGuard`, `EvidenceRegistry`, `DecisionRecord`, and the deterministic **"Why?" button** first. That answers most "why" questions with zero LLM cost, zero latency, and zero hallucination risk.

   * Integrate on-device **Google ML Kit / Apple VisionKit** (free barcode scanning + label OCR), **USDA FoodData Central** (CC0 whole foods) + **FatSecret Platform** or **Edamam** (international barcodes) + isolated **Open Food Facts** fallback, **Apple HealthKit** (iOS) + **Android Health Connect** (Android, avoiding deprecated Google Fit APIs), **free-exercise-db / wger** (seeded with Nippard S-tier rankings + YouTube Data API deep links), **FCM + APNs**, and **Sign in with Apple/Google**.

2. **Phase 2 (Vision & Thin `AICoachService` Layer):**

   * Layer `AICoachService` on top of the already-tested Phase 1 domain tools and `DecisionRecord` store using a single `LLMProvider` model with prompt caching, selected via the golden eval suite.

   * Add multimodal food photo decomposition (behind `VisionEstimator` port) and gym machine photo identification, plus **RevenueCat** subscriptions and **Sentry** monitoring.

3. **Phase 3 (Direct Cloud Wearables & Scale):**

   * Add **Google Health API** (replaces sunset Fitbit Web API), **Garmin Health API** (apply early due to approval queues), **Oura v2 / WHOOP v2 / Polar AccessLink**, or a cloud aggregator (**ROOK / Spike / Terra / Junction**) once direct maintenance outweighs subscription cost, plus a regional/hawker food database for launch market dishes.

### 7.2 Key Differentiators Grounded in Competitor Reviews

* **Free barcode scanning forever** and **zero ads in logging flows** (solving the top MyFitnessPal, Lose It!, and Yazio churn drivers).

* **Verified-first search badges** + **total-batch-weight homemade recipes** + **fraction/percentage portion sliders** + **1-tap AI photo ingredient confirmation**.

* **Adaptive expenditure engine + adherence-neutral UI + Streak Freezes** (combining MacroFactor's algorithm, Gentler Streak's compassionate pacing, and Duolingo's retention without forced pop-up bloat).

* **One unified app for nutrition, lifting, sports hobbies, and smartwatch recovery**, backed by deterministic `DecisionRecord` explanations and a domain-grounded AI Coach.

### 7.3 Pre-Launch Review Checklist

1. **Clinical Sign-Off:** Have a registered dietitian and a physiotherapist review `SafetyGuard` calorie/BF% floors, body-type pathways, `InjuryScreeningService` red-flag rules, and fixed clinical safety templates for `AICoachService`.

2. **Attribution & Legal Check:** Citing and deep-linking Jeff Nippard's public videos is standard attribution, while marketing the app as an endorsed "Jeff Nippard method" requires explicit permission or legal review. Spot-check transcript-summarized rules against the original videos before launch, and verify commercial redistribution licensing for **ExerciseDB / MuscleWiki** movement clips before shipping (never pull demo clips from YouTube).

3. **Launch Scope & Wording Checks:** Confirm launch platform order (iOS/Android), launch region (for default BMI bands and regional food DB), and avoid medical-device terminology in user-facing UI (use **"Anatomy View"** and **"Safety Check"** instead of "Clinical"). Prioritize cloud sign-in/sync, live camera barcode scanning, native HealthKit/Health Connect, iOS build, fast repeat logging, and Hevy/Strong/MyFitnessPal CSV import, then run a 2-week pilot with 5–10 real users measuring meal-logging time and Day-7 retention.