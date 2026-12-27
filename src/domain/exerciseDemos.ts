import { InjuryScreeningService } from './training';
import type { BodyRegion, EquipmentType, Exercise, InjuryRecord } from './types';

export type LicensedClipProvider = 'MUSCLEWIKI' | 'EXERCISEDB';

export type DemoMotionPattern =
  | 'PRESS'
  | 'INCLINE_PRESS'
  | 'FLY'
  | 'PULLDOWN'
  | 'ROW'
  | 'LATERAL_RAISE'
  | 'OVERHEAD_PRESS'
  | 'CURL'
  | 'TRICEP_EXT'
  | 'SQUAT'
  | 'HINGE'
  | 'LEG_EXT'
  | 'LEG_CURL'
  | 'HIP_THRUST'
  | 'CALF_RAISE'
  | 'CRUNCH';

export interface ExerciseDemoGuide {
  exerciseId: string;
  provider: LicensedClipProvider;
  providerSlug: string;
  /**
   * Optional commercial CDN/local MP4 or GIF clip URL from licensed MuscleWiki or ExerciseDB catalog.
   * Never populated with YouTube URLs. Cached on-device for zero-signal gym floors.
   */
  licensedClipUrl?: string;
  licenseCheckRequired: boolean;
  motionPattern: DemoMotionPattern;
  tempoLabel: string;
  formCues: [string, string, string];
  commonMistakes: [string, string];
  nippardVideoTitle: string;
  nippardVideoUrl: string;
}

const DEMO_CATALOG: Record<string, Omit<ExerciseDemoGuide, 'exerciseId' | 'licenseCheckRequired'>> = {
  'ex-machine-chest-press': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'machine-chest-press',
    motionPattern: 'PRESS',
    tempoLabel: '2-3s lower · pause in stretch · smooth press',
    formCues: [
      'Lower the handles for 2–3 seconds until you feel a deep pec stretch.',
      'Keep your shoulder blades pinned back and chest lifted throughout every rep.',
      'Drive through the mid-palm without slamming the weight stack at the bottom.',
    ],
    commonMistakes: [
      'Letting shoulders roll forward at lockout, shifting tension off the pecs.',
      'Cutting the bottom stretched range short to lift heavier weight.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Best Chest Exercises & Machine Press Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+machine+chest+press+technique',
  },
  'ex-incline-db-press': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'incline-dumbbell-bench-press',
    motionPattern: 'INCLINE_PRESS',
    tempoLabel: '3s eccentric · 1s bottom pause · controlled press',
    formCues: [
      'Set the bench to 15–30° and tuck elbows ~45° from your torso.',
      'Lower dumbbells for 2–4 seconds into a full, comfortable stretch at the bottom.',
      'Press up and slightly inward without clanking the dumbbells together.',
    ],
    commonMistakes: [
      'Setting the bench too steep (45°+), turning the lift into a front-delt press.',
      'Bouncing dumbbells out of the bottom instead of controlling the stretched position.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Incline Dumbbell Press Full Technique Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+incline+dumbbell+press+technique',
  },
  'ex-seated-cable-fly': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'seated-cable-chest-fly',
    motionPattern: 'FLY',
    tempoLabel: '3s stretch · pause wide · hug together',
    formCues: [
      'Keep a soft, fixed bend in your elbows as if hugging a wide tree.',
      'Let the cables pull your arms back smoothly for a deep pec stretch.',
      'Sweep hands together in front of your sternum and squeeze for 1 second.',
    ],
    commonMistakes: [
      'Bending and extending the elbows so the fly turns into a press.',
      'Leaning forward with momentum instead of keeping the torso anchored.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Seated Cable Flye Technique & Stretch Tension',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+seated+cable+fly+technique',
  },
  'ex-barbell-bench': {
    provider: 'EXERCISEDB',
    providerSlug: 'barbell-bench-press',
    motionPattern: 'PRESS',
    tempoLabel: '2-3s lower · light chest touch · drive up & back',
    formCues: [
      'Plant your feet, create a light upper-back arch, and pull shoulder blades down.',
      'Lower the bar for 2–3 seconds to your lower sternum with wrists stacked over elbows.',
      'Touch the chest under control without bouncing, then press slightly back toward the rack.',
    ],
    commonMistakes: [
      'Flaring elbows out to 90° and touching too high near the collarbones.',
      'Bouncing the bar off the ribcage or lifting hips off the bench.',
    ],
    nippardVideoTitle: 'Jeff Nippard — How To Bench Press (Complete Technique)',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+how+to+bench+press+technique',
  },
  'ex-pushup-deficit': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'deficit-push-up',
    motionPattern: 'PRESS',
    tempoLabel: '3s descent · deep chest stretch · crisp push',
    formCues: [
      'Brace your glutes and core so your body stays in one straight line.',
      'Lower slowly for 2–3 seconds until your chest drops slightly below hand height.',
      'Push evenly through the floor while keeping elbows angled ~45° back.',
    ],
    commonMistakes: [
      'Letting the lower back sag before the chest reaches full depth.',
      'Doing rushed half-reps that skip the stretched bottom position.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Push-Up Technique & Deficit Progression',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+push+up+technique+deficit',
  },
  'ex-chest-supported-row': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'chest-supported-machine-row',
    motionPattern: 'ROW',
    tempoLabel: '2-3s reach · full protraction · pull elbows back',
    formCues: [
      'Keep your chest glued to the pad so your lower back stays completely relaxed.',
      'Allow your shoulder blades to glide forward for a full upper-back stretch on every rep.',
      'Drive elbows straight back and squeeze your shoulder blades together for 1 second.',
    ],
    commonMistakes: [
      'Peeling your chest off the pad to heave the weight with body English.',
      'Shrugging the shoulders up toward your ears instead of pulling back.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Chest-Supported Row Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+chest+supported+row+technique',
  },
  'ex-lat-pulldown': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'neutral-grip-lat-pulldown',
    motionPattern: 'PULLDOWN',
    tempoLabel: '2-3s full stretch overhead · drive elbows to ribs',
    formCues: [
      'Let your shoulders rise slightly at the top to fully lengthen the lats.',
      'Initiate by pulling your elbows down toward your front pockets, not by curling your wrists.',
      'Keep a slight, steady 10–15° lean back without swinging your torso.',
    ],
    commonMistakes: [
      'Leaning all the way back to turn the pulldown into a momentum row.',
      'Stopping halfway up and missing the high-tension overhead lat stretch.',
    ],
    nippardVideoTitle: 'Jeff Nippard — How To Lat Pulldown Properly',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+lat+pulldown+technique',
  },
  'ex-cable-row': {
    provider: 'EXERCISEDB',
    providerSlug: 'seated-cable-row',
    motionPattern: 'ROW',
    tempoLabel: '3s protract forward · upright pull to lower ribs',
    formCues: [
      'Let your upper back gently round forward at the end of each rep to stretch the mid-back.',
      'Pull the handle to your lower ribs while returning to a tall, neutral torso.',
      'Control the return for 2–3 seconds instead of letting the stack yank you forward.',
    ],
    commonMistakes: [
      'Rocking far backward using lower-back momentum on every rep.',
      'Pulling only with the biceps while keeping the shoulder blades frozen.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Seated Cable Row Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+seated+cable+row+technique',
  },
  'ex-db-row-bench': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'chest-supported-dumbbell-row',
    motionPattern: 'ROW',
    tempoLabel: '2-3s lower · sweep dumbbells toward hips',
    formCues: [
      'Lie chest-down on a 30° incline bench with feet planted firmly.',
      'Sweep the dumbbells in a slight arc toward your hips rather than straight up to shoulders.',
      'Lower all the way down into a relaxed stretch between every rep.',
    ],
    commonMistakes: [
      'Using momentum by lifting the chest off the bench.',
      'Pulling straight toward the armpits with flared elbows when targeting lats.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Dumbbell Row Technique Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+chest+supported+dumbbell+row',
  },
  'ex-pullup': {
    provider: 'EXERCISEDB',
    providerSlug: 'pull-up',
    motionPattern: 'PULLDOWN',
    tempoLabel: '2-3s lower to full hang · chest to bar',
    formCues: [
      'Start from a controlled dead hang with arms straight and lats stretched.',
      'Drive your elbows down and lift your chest toward the bar.',
      'Lower smoothly for 2–3 seconds all the way back to full elbow extension.',
    ],
    commonMistakes: [
      'Kipping or swinging the legs to clear the chin over the bar.',
      'Stopping with bent elbows at the bottom (cutting off the best stretch).',
    ],
    nippardVideoTitle: 'Jeff Nippard — Pull-Up Technique Checklist',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+pull+up+technique',
  },
  'ex-cable-lateral-raise': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'behind-the-back-cable-lateral-raise',
    motionPattern: 'LATERAL_RAISE',
    tempoLabel: '2-3s lower across hip · sweep out to shoulder height',
    formCues: [
      'Set the pulley at wrist/hip height so tension is highest right in the stretched bottom.',
      'Sweep the handle out and away from your body — think "push the wall away".',
      'Control the descent for 2–3 seconds across the back of your thigh.',
    ],
    commonMistakes: [
      'Shrugging the upper traps instead of leading with the side delt.',
      'Swinging the torso sideways to get the cable moving.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Cable Lateral Raise Technique (Best Side Delt Lift)',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+cable+lateral+raise+technique',
  },
  'ex-db-lateral-raise': {
    provider: 'EXERCISEDB',
    providerSlug: 'dumbbell-lateral-raise',
    motionPattern: 'LATERAL_RAISE',
    tempoLabel: '2-3s controlled lower · raise in scapular plane',
    formCues: [
      'Raise dumbbells slightly forward (~20–30° in front of your torso) in the scapular plane.',
      'Keep pinkies neutral or slightly below thumbs to protect the shoulder joint.',
      'Lower slowly for 2–3 seconds without letting the dumbbells bounce off your thighs.',
    ],
    commonMistakes: [
      'Using heavy weights and heaving with the lower back.',
      'Internally rotating ("pouring the pitcher"), which can pinch the shoulder.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Dumbbell Lateral Raise Form Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+dumbbell+lateral+raise+technique',
  },
  'ex-reverse-cable-fly': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'reverse-cable-crossover',
    motionPattern: 'FLY',
    tempoLabel: '2-3s cross in front · sweep arms out & back',
    formCues: [
      'Cross the cables at shoulder height and sweep your arms out at ~45° from your torso.',
      'Think of sweeping wide rather than pinching your shoulder blades hard together.',
      'Pause briefly in the crossed stretch before each rep.',
    ],
    commonMistakes: [
      'Rowing with bent elbows so the mid-traps take over from the rear delts.',
      'Leaning back with momentum on the last few reps.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Reverse Cable Flye Rear Delt Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+reverse+cable+fly+rear+delt',
  },
  'ex-seated-db-ohp': {
    provider: 'EXERCISEDB',
    providerSlug: 'seated-dumbbell-shoulder-press',
    motionPattern: 'OVERHEAD_PRESS',
    tempoLabel: '2-3s lower to ear/jaw level · press smoothly overhead',
    formCues: [
      'Set the bench one notch below vertical (75–80°) and keep elbows slightly in front of your torso.',
      'Lower dumbbells slowly until they reach ear/shoulder height with forearms vertical.',
      'Brace your ribs down as you press overhead without excessively arching your low back.',
    ],
    commonMistakes: [
      'Flaring elbows completely flat to the sides, stressing the front shoulder.',
      'Hyperextending the lower back off the pad to lock out heavy reps.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Overhead Press Technique Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+seated+dumbbell+overhead+press',
  },
  'ex-bayesian-curl': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'behind-the-back-cable-curl',
    motionPattern: 'CURL',
    tempoLabel: '3s lower behind torso · squeeze biceps smoothly',
    formCues: [
      'Step forward so your upper arm sits slightly behind your torso for peak long-head stretch.',
      'Keep your elbow locked in place and curl smoothly without swinging your shoulder forward.',
      'Lower for 2–3 seconds all the way to a straight arm on every rep.',
    ],
    commonMistakes: [
      'Letting the elbow drift far forward as you curl, losing the stretched-position tension.',
      'Shortening the bottom range so the elbow never fully extends.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Bayesian Cable Curl Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+bayesian+cable+curl+technique',
  },
  'ex-preacher-curl': {
    provider: 'EXERCISEDB',
    providerSlug: 'preacher-curl',
    motionPattern: 'CURL',
    tempoLabel: '3s slow eccentric · control full bottom stretch',
    formCues: [
      'Rest the backs of your arms flat on the pad with armpits snug over the top edge.',
      'Lower for 3 seconds almost to full extension — this bottom stretch is the money zone.',
      'Curl smoothly up to ~85% range where tension stays on the biceps (no resting at top).',
    ],
    commonMistakes: [
      'Dropping the weight fast into the bottom stretch (biceps tendon risk).',
      'Lifting elbows off the pad or leaning back to heave the load.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Preacher Curl Form & Hypertrophy',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+preacher+curl+technique',
  },
  'ex-incline-db-curl': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'incline-dumbbell-curl',
    motionPattern: 'CURL',
    tempoLabel: '3s hang back · smooth supinated curl',
    formCues: [
      'Set bench to 45–60° and let arms hang straight down behind your torso.',
      'Curl up while keeping elbows pointed at the floor rather than swinging forward.',
      'Lower for 2–3 seconds until the biceps reach a full stretch.',
    ],
    commonMistakes: [
      'Swinging elbows forward at the start of every rep.',
      'Using momentum from the upper back peeling off the pad.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Incline Dumbbell Curl Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+incline+dumbbell+curl',
  },
  'ex-overhead-cable-ext': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'overhead-cable-triceps-extension',
    motionPattern: 'TRICEP_EXT',
    tempoLabel: '3s full elbow flexion stretch · extend smoothly',
    formCues: [
      'Step forward with arms overhead so the long head of the triceps gets fully stretched.',
      'Allow your forearms to fold all the way behind your head under a 2–3 second descent.',
      'Keep upper arms steady and extend cleanly to lockout without jerking your ribs.',
    ],
    commonMistakes: [
      'Cutting the bent-elbow stretch short at 90° instead of folding deeply.',
      'Pumping the shoulders up and down like a lat pullover.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Overhead Cable Triceps Extension Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+overhead+cable+triceps+extension',
  },
  'ex-cable-pushdown': {
    provider: 'EXERCISEDB',
    providerSlug: 'cable-triceps-pushdown',
    motionPattern: 'TRICEP_EXT',
    tempoLabel: '2-3s high stretch · lock elbows cleanly down',
    formCues: [
      'Pin elbows softly at your sides and let your forearms rise past 90° at the top.',
      'Press smoothly down to full elbow extension and squeeze for a beat.',
      'Keep shoulders depressed and torso still — only the elbow joint should move.',
    ],
    commonMistakes: [
      'Leaning over the bar and pushing down with chest/body weight.',
      'Letting elbows flare wide and drift forward on the way up.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Cable Triceps Pushdown Form Tips',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+triceps+pushdown+technique',
  },
  'ex-db-skullcrusher': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'incline-dumbbell-overhead-triceps-extension',
    motionPattern: 'TRICEP_EXT',
    tempoLabel: '3s lower behind head · smooth extension',
    formCues: [
      'Angle your upper arms slightly behind vertical to keep tension on at the top.',
      'Lower dumbbells slowly for 2–3 seconds behind your head for a full triceps stretch.',
      'Keep elbows tracking comfortably without flaring outward.',
    ],
    commonMistakes: [
      'Lowering straight onto the forehead with vertical arms (zero top tension).',
      'Rushing the bottom eccentric when elbows feel tight.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Best Triceps Extensions Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+skullcrusher+overhead+triceps+extension',
  },
  'ex-hack-squat': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'hack-squat',
    motionPattern: 'SQUAT',
    tempoLabel: '3s slow descent · deep knee flexion · drive smoothly',
    formCues: [
      'Keep your lower back and glutes pressed flat against the backrest the entire rep.',
      'Lower for 2–4 seconds as deeply as ankle mobility allows without heels lifting.',
      'Drive through the whole foot without bouncing harshly off the rubber stops.',
    ],
    commonMistakes: [
      'Letting heels peel off the footplate at the bottom.',
      'Doing shallow quarter-reps that skip peak quad stretch.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Hack Squat Technique for Maximum Quads',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+hack+squat+technique',
  },
  'ex-leg-press': {
    provider: 'EXERCISEDB',
    providerSlug: 'leg-press',
    motionPattern: 'SQUAT',
    tempoLabel: '3s lower · deep knee bend · keep pelvis planted',
    formCues: [
      'Place feet low-to-mid on the sled for greater knee flexion and quad stimulus.',
      'Lower for 2–3 seconds right up to the point before your lower back curls off the pad.',
      'Press smoothly without locking and snapping the knees backward.',
    ],
    commonMistakes: [
      'Letting the lower back round off the seat at the bottom under heavy load.',
      'Pushing knees with your hands instead of letting the quads do the work.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Leg Press Technique Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+leg+press+technique',
  },
  'ex-barbell-back-squat': {
    provider: 'EXERCISEDB',
    providerSlug: 'barbell-high-bar-squat',
    motionPattern: 'SQUAT',
    tempoLabel: '2-3s controlled descent · braced core · drive up',
    formCues: [
      'Take a 360° diaphragmatic breath and brace your core before unlocking knees and hips.',
      'Descend for 2–3 seconds to at least parallel with knees tracking cleanly over toes.',
      'Drive up evenly through mid-foot so chest and hips rise together.',
    ],
    commonMistakes: [
      'Diving into the hole without control and letting the knees collapse inward.',
      'Hips shooting up fast while the chest pitches forward ("good morning" squat).',
    ],
    nippardVideoTitle: 'Jeff Nippard — How To Squat Properly (Complete Checklist)',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+how+to+squat+technique',
  },
  'ex-leg-extension': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'seated-leg-extension',
    motionPattern: 'LEG_EXT',
    tempoLabel: '2-3s deep stretch under seat · full lockout squeeze',
    formCues: [
      'Align your knee joint with the machine pivot and recline the seat pad slightly for more rectus femoris stretch.',
      'Hold the handles tightly to glue your hips into the seat.',
      'Kick up smoothly, squeeze 1 second at the top, and lower for 2–3 seconds into deep knee bend.',
    ],
    commonMistakes: [
      'Letting hips lift off the seat to heave the pad upward.',
      'Stopping the descent halfway down and losing the stretched-quad stimulus.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Leg Extension Technique & Seat Angle',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+leg+extension+technique',
  },
  'ex-bulgarian-split-squat': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'bulgarian-split-squat',
    motionPattern: 'SQUAT',
    tempoLabel: '3s slow drop · full hip/knee stretch · drive front foot',
    formCues: [
      'Keep ~80% of your weight on the front foot and lean torso slightly forward over the thigh.',
      'Lower smoothly for 2–3 seconds until the back knee nearly kisses the floor.',
      'Drive up through the full front foot without pushing off the rear toes.',
    ],
    commonMistakes: [
      'Standing too close or too far from the bench, causing balance loss or hip-flexor pinch.',
      'Bouncing the back knee off the floor instead of controlling the bottom.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Bulgarian Split Squat Setup & Form',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+bulgarian+split+squat+technique',
  },
  'ex-seated-leg-curl': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'seated-leg-curl',
    motionPattern: 'LEG_CURL',
    tempoLabel: '3s extend to full stretch · curl heels under seat',
    formCues: [
      'Lock the lap pad down tightly across your thighs so your hips never rise.',
      'Start each rep with legs fully extended and lean slightly forward for peak hamstring stretch.',
      'Curl smoothly all the way under the seat and control the 2–3 second eccentric back out.',
    ],
    commonMistakes: [
      'Leaving the lap pad loose so hips pop upward as you curl.',
      'Rushing the straightening phase where hamstrings build the most tension.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Seated Leg Curl vs Lying Leg Curl Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+seated+leg+curl+technique',
  },
  'ex-rdl': {
    provider: 'EXERCISEDB',
    providerSlug: 'romanian-deadlift',
    motionPattern: 'HINGE',
    tempoLabel: '3s hip hinge back · stop when hips stop moving · drive through',
    formCues: [
      'Keep a soft, fixed 15–20° bend in your knees and push your hips straight back toward the wall.',
      'Keep the bar or dumbbells grazing your thighs/shins with lats engaged and spine neutral.',
      'Stop lowering the moment your hips stop moving backward, then squeeze glutes to stand tall.',
    ],
    commonMistakes: [
      'Lowering past your hamstring flexibility by rounding the lower back.',
      'Letting the weight drift forward away from the shins.',
    ],
    nippardVideoTitle: 'Jeff Nippard — How To Romanian Deadlift (RDL) Properly',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+romanian+deadlift+technique',
  },
  'ex-hip-thrust': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'barbell-hip-thrust',
    motionPattern: 'HIP_THRUST',
    tempoLabel: '2s controlled lower · 1s glute lockout · ribs tucked',
    formCues: [
      'Position your mid-shoulder blades on the bench with shins vertical at top lockout.',
      'Keep your chin tucked and ribs down — pivot at the hips rather than arching your low back.',
      'Pause for 1 full second at peak glute squeeze before lowering under control.',
    ],
    commonMistakes: [
      'Hyperextending the lower back at the top instead of rotating the pelvis.',
      'Setting feet too far forward (hamstrings take over) or too close (quads take over).',
    ],
    nippardVideoTitle: 'Jeff Nippard — Hip Thrust Technique Guide',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+hip+thrust+technique',
  },
  'ex-standing-calf-raise': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'standing-calf-raise',
    motionPattern: 'CALF_RAISE',
    tempoLabel: '3s slow lower · 1-2s deep bottom pause · high rise',
    formCues: [
      'Keep knees straight (not hyperextended) and drop heels all the way into a deep stretch.',
      'Pause for 1–2 full seconds at the very bottom to remove Achilles tendon bounce.',
      'Press smoothly up through the balls of your feet and control the descent.',
    ],
    commonMistakes: [
      'Bouncing rapidly up and down using elastic tendon recoil.',
      'Cutting the bottom stretched position short.',
    ],
    nippardVideoTitle: 'Jeff Nippard — How To Grow Calves (Stretch & Pause Technique)',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+calf+raise+stretch+technique',
  },
  'ex-cable-crunch': {
    provider: 'MUSCLEWIKI',
    providerSlug: 'kneeling-cable-crunch',
    motionPattern: 'CRUNCH',
    tempoLabel: '2-3s extend ribs up · curl spine down (hips fixed)',
    formCues: [
      'Lock your hips in place — think of curling your ribcage down toward your pelvis.',
      'Hold the rope snugly beside your head/ears without pulling with your arms.',
      'Extend smoothly back up until your abs gently stretch before starting the next rep.',
    ],
    commonMistakes: [
      'Sitting back onto your heels and hinging at the hips with a flat back.',
      'Pulling the rope downward using triceps and lats.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Cable Crunch Technique for Abs',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+kneeling+cable+crunch+technique',
  },
  'ex-hanging-leg-raise': {
    provider: 'EXERCISEDB',
    providerSlug: 'hanging-leg-raise',
    motionPattern: 'CRUNCH',
    tempoLabel: '2-3s slow lower · curl pelvis up toward ribs',
    formCues: [
      'Curl your pelvis upward at the top so the lower spine actually flexes (not just hip flexors).',
      'Lower your legs smoothly for 2–3 seconds without swinging backward.',
      'Keep knees slightly bent if straight legs cause lower-back arching.',
    ],
    commonMistakes: [
      'Swinging legs upward with momentum and keeping the lower back completely rigid.',
      'Dropping legs rapidly between reps.',
    ],
    nippardVideoTitle: 'Jeff Nippard — Hanging Leg Raise Technique',
    nippardVideoUrl: 'https://www.youtube.com/results?search_query=Jeff+Nippard+hanging+leg+raise+technique',
  },
};

export function getExerciseDemoGuide(exercise: Exercise): ExerciseDemoGuide {
  const entry = DEMO_CATALOG[exercise.id];
  if (entry) {
    return {
      exerciseId: exercise.id,
      licenseCheckRequired: true,
      ...entry,
    };
  }
  return {
    exerciseId: exercise.id,
    provider: 'MUSCLEWIKI',
    providerSlug: exercise.id.replace(/^ex-/, ''),
    licenseCheckRequired: true,
    motionPattern: 'PRESS',
    tempoLabel: '2-3s controlled eccentric · full stretch · smooth drive',
    formCues: [
      'Lower the weight for 2–4 seconds under complete muscular control.',
      'Pause briefly in the deep stretched position without bouncing.',
      'Keep non-target joints stable and stop 1–2 reps shy of form breakdown.',
    ],
    commonMistakes: [
      'Using momentum or cutting the stretched bottom range short.',
      'Rushing the eccentric phase instead of controlling the load.',
    ],
    nippardVideoTitle: `Jeff Nippard — ${exercise.name} Technique`,
    nippardVideoUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(`Jeff Nippard ${exercise.name} technique`)}`,
  };
}

export function getInjuryWarningForExercise(
  exercise: Exercise,
  injuries: InjuryRecord[],
  availableEquipment: EquipmentType[]
): {
  flagged: boolean;
  flaggedRegions: BodyRegion[];
  safeAlternatives: Exercise[];
} {
  const activeRegions = new Set(
    injuries.filter((i) => i.status !== 'HISTORY').map((i) => i.bodyRegion)
  );
  const flaggedRegions = exercise.jointStress.filter((r) => activeRegions.has(r));
  const flagged = flaggedRegions.length > 0;
  const safeAlternatives = flagged
    ? InjuryScreeningService.suggestSubstitutions(exercise.id, injuries, availableEquipment)
    : [];
  return { flagged, flaggedRegions, safeAlternatives };
}
