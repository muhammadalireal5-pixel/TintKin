import { SKIN_METRICS } from "@/lib/constants/metrics";
import { isLowConfidence } from "@/lib/utils/image-quality";

const BASE_VELOCITY = {
  [SKIN_METRICS.WRINKLES]: -1.8,
  [SKIN_METRICS.FIRMNESS]: -1.5,
  [SKIN_METRICS.SPOTS]: -1.2,
  [SKIN_METRICS.RADIANCE]: -1.0,
};

const MULTIPLIERS = {
  spfDaily: 0.55,    // Daily SPF = -45% photoaging
  retinol: 0.6,      // 0.3% retinol 5x/week = -40% wrinkle/firmness loss
  lowSleep: 1.35,    // <6h sleep = +35% faster aging
  highUV: 1.5,       // >30min unprotected sun = +50%
  highSugar: 1.25,   // >5 added sugar servings = +25% glycation
  smoker: 1.4,       // 10+ cigs/day = +40%
  exercise: 0.85,    // 150min/week exercise = -15%
  // High stress = +10%. A judgement value, deliberately small and below low sleep (1.35):
  // the evidence is that stress slows skin-barrier recovery in healthy people
  // (Altemus et al., "Stress-induced changes in skin barrier function in healthy women", 2001)
  // and that acne severity tracks perceived stress (Chiu, Chon & Kimball, "The response of skin disease
  // to stress: changes in the severity of acne vulgaris as affected by examination stress", Arch Dermatol 2003, n=22).
  // Neither measured photoaging, so this carries it over to the decline rate as an estimate, not a finding.
  highStress: 1.1,
};

const DEFAULT_LIFESTYLE = {
  sleepHours: 7,
  spfUsed: false,
  uvMinutes: 20,
  sugarServings: 3,
  smokeCigarettes: 0,
  exerciseMinutes: 80,
  stressLevel: "medium",
};

function linearRegression(points){
    const n = points.length
    if (n<2) return null
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    
    for (const[x,y] of points){
        sumX += x; sumY += y; sumXY += x * y; sumXX += x * x;
    }
    const denom = n * sumXX - sumX * sumX

    if(Math.abs(denom) < 1e-9 ) return null
    return (n * sumXY - sumX * sumY) / denom;
}

function computeBlendedVelocity(selfieHistory = [], concern){
    const valid = selfieHistory.filter( s=> s?.takenAt && !isLowConfidence(s) && typeof s?.scores?.[concern] ==="number").sort((a,b)=> new Date(a.takenAt) - new Date(b.takenAt) )

    if (valid.length < 2) return { value: BASE_VELOCITY[concern] ?? -1, source: "baseline" };
    
    const t0 = new Date(valid[0].takenAt).getTime()
    const points = valid.map(
        s=>[
            (new Date(s.takenAt).getTime() - t0) / (365.25 * 24 * 60 * 60 * 1000), // years
            s.scores[concern],
        ]
    )

    const userSlope = linearRegression(points);
    const daysOfData = (new Date(valid.at(-1).takenAt) - new Date(valid[0].takenAt)) / 86400000;

    if (!userSlope || daysOfData < 14) return { value: BASE_VELOCITY[concern] ?? -1, source: "baseline" };

    const lambda = Math.min(0.7, 0.2 + (valid.length / 20) + (daysOfData / 180));
    const blended = lambda * userSlope + (1 - lambda) * (BASE_VELOCITY[concern] ?? -1);

    return {
        value: blended,
        source: valid.length >= 5 && daysOfData >= 30 ? "user" : "blended",
        userDataPoints: valid.length,
        daysOfData: Math.round(daysOfData),
    };
}

function normalizeLifestyle(lifestyleLogs = []) {
    if(!Array.isArray(lifestyleLogs) || lifestyleLogs.length ===0 ){
        return {...DEFAULT_LIFESTYLE, source:"default"}
    }

    const cutoff = Date.now() - 30 * 86400000
    const recent = lifestyleLogs.filter(
        l=> new Date(l.date ?? l.createdAt).getTime() > cutoff
    )
    const logs = recent.length > 0 ? recent : lifestyleLogs;

   const avg = (field) => {
    const vals = logs.map(l => l[field]).filter(v => typeof v === "number");
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : DEFAULT_LIFESTYLE[field];
    };

    const majority = (field) => {
    const vals = logs.map(l => l[field]).filter(v => typeof v === "boolean");
    return vals.length ? vals.filter(Boolean).length > vals.length / 2 : DEFAULT_LIFESTYLE[field];
    };

  return {
    sleepHours: avg("sleepHours"),
    spfUsed: majority("spfUsed"),
    uvMinutes: avg("uvMinutes"),
    sugarServings: avg("sugarServings"),
    smokeCigarettes: avg("smokeCigarettes"),
    exerciseMinutes: avg("exerciseMinutes"),
    source: recent.length >= 7 ? "user" : "partial",
    logCount: logs.length,
  };
}

function getMultiplier(lifestyle = {}, interventions = []) {
    const l = {...DEFAULT_LIFESTYLE, ...lifestyle};
    let m = 1;

    // Apply coefficients (only if value crosses the threshold)
    if (l.sleepHours < 6) m *= MULTIPLIERS.lowSleep;
    if (l.uvMinutes > 30 && !l.spfUsed) m *= MULTIPLIERS.highUV;
    if (l.sugarServings > 5) m *= MULTIPLIERS.highSugar;
    if (l.smokeCigarettes >= 10) m *= MULTIPLIERS.smoker;
    if (l.exerciseMinutes >= 150) m *= MULTIPLIERS.exercise;
    if (l.stressLevel === "high") m *= MULTIPLIERS.highStress;
    if (l.spfUsed) m *= MULTIPLIERS.spfDaily;

    // Override with what-if interventions (HIGHEST priority)
    const list = Array.isArray(interventions) ? interventions : [interventions].filter(Boolean);
    for (const item of list) {
      let typeStr = item;
      if (typeof item === "object" && item !== null) {
        if (Number.isFinite(item.customMultiplier)) {
          m *= item.customMultiplier;
          continue; // Custom multiplier takes full precedence for this item
        }
        typeStr = item.type; // Fallback to type matching
      }
      
      if (typeStr === "retinol" || typeStr === "Serum") m *= MULTIPLIERS.retinol;
      else if (typeStr === "daily_spf" || typeStr === "Sunscreen") m *= 0.60;
      else if (typeStr === "exfoliant" || typeStr === "Exfoliant") m *= 0.70;
      else if (typeStr === "moisturizer" || typeStr === "Moisturizer") m *= 0.80;
      else if (typeStr === "cleanser" || typeStr === "Cleanser") m *= 0.88;
      else if (typeStr === "no_sugar") m /= MULTIPLIERS.highSugar;
    }

    return Math.max(0.3, Math.min(2.2, m));
}

/**
 * Project skin scores X years into the future
 * @param {Object} baselineScores - Current scores from latest selfie {wrinkles, firmness, ...}
 * @param {Number} years - Years to project (5/10/20)
 * @param {Object|Array} [lifestyle] - Single lifestyle obj OR array of lifestyle logs
 * @param {Array} [interventions] - What-if overrides ["retinol", "daily_spf", ...]
 * @param {Array} [selfieHistory] - ALL user selfies (for dynamic velocity)
 * @returns {Object} Projected scores + metadata for UI
 */

export function projectTrajectory(
  baselineScores = {},
  years = 10,
  lifestyle = [],
  interventions = [],
  selfieHistory = []
){
    const normalizedLifestyle = Array.isArray(lifestyle) ? normalizeLifestyle(lifestyle) : {...DEFAULT_LIFESTYLE, ...lifestyle, source: lifestyle.source ?? "partial"}
    const mult = getMultiplier(normalizedLifestyle, interventions)

    const result = {scores:{}, meta:{}}
    let velocitySource = "baseline";
    let totalDataPoints = 0
    let totalDays = 0

    for (const [concern, baseline] of Object.entries(baselineScores)) {
        if(typeof baseline !== "number") continue;

        const velData = computeBlendedVelocity(selfieHistory, concern);
        const baseVel = velData.value;
        if (velData.source === "user") velocitySource = "user";
        else if (velData.source === "blended" && velocitySource !== "user") velocitySource = "blended";
        totalDataPoints = Math.max(totalDataPoints, velData.userDataPoints ?? 0);
        totalDays = Math.max(totalDays, velData.daysOfData ?? 0);

        // Apply lifestyle multiplier + compound forward
        let score = baseline;
        // The multiplier scales how fast skin ages. A decline (negative
        // velocity) shrinks when mult < 1; but a user whose own scan history
        // trends UP (noise, better lighting, a good month) must not have that
        // gain shrunk by a protective routine — that made products look like
        // they worsen skin. Gains are scaled the opposite way instead.
        let vel = baseVel < 0 ? baseVel * mult : baseVel * Math.min(1.7, Math.max(0.5, 2 - mult));
        for (let y = 0; y < years; y++) {
          score = Math.max(10, score + vel); // Floor at 10 (can't get worse than that)
          vel *= 1.02; // Aging accelerates ~2%/year biologically
        }

        result.scores[concern] = Math.round(score * 10) / 10;
    }

    result.skinAgeDelta = Math.round((mult - 1) * years * 10) / 10;
    result.lifestyleMultiplier = Math.round(mult * 100) / 100;

    result.meta = {
    velocitySource, // "user" | "blended" | "baseline"
    lifestyleSource: normalizedLifestyle.source, // "user" | "partial" | "default"
    dataPoints: totalDataPoints,
    daysOfHistory: totalDays,
    interventionsApplied: interventions,
    projectionYears: years,
    };

    return result;
}
