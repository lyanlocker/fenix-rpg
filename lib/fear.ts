import type { CombatEffect } from "./combat-actions";
import { effectiveAttributes, type Agent } from "./rules";

export type FearExposure = {
  dc: number;
  loss?: number;
  result?: number;
  at?: string;
};

export function fearLoss(
  effects: CombatEffect[] | undefined,
  participantId?: string,
) {
  return (effects || []).reduce(
    (loss, effect) =>
      effect.targetId === participantId
        ? Math.max(loss, effect.fear?.loss || 0)
        : loss,
    0,
  );
}

export function fearAttributes(agent: Agent, loss: number) {
  const values = effectiveAttributes(agent);
  for (const key of Object.keys(values) as (keyof typeof values)[])
    values[key] = Math.max(0, values[key] - loss);
  return values;
}
