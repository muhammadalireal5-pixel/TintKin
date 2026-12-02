export const clampDay = (plan, day) => Math.min(Math.max(day, 1), plan.durationDays);

export const isActiveOn = (step, day) => step.startDay <= day && (step.endDay == null || day <= step.endDay);
