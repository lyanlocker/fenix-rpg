import type { Agent } from "./rules";
import type { Encounter, Roll } from "./model";
import type { Threat } from "./threats";
import { participantPortrait } from "./participant-portrait";
import type { ThreatArtwork } from "./threat-art";

/** Explicit projection: never pass a workspace, sheet, encounter or credential to the audience. */
export type PresentationFrame = {
  manifestations?: import("./act-two").ManifestationEvent[];
  campaign: string;
  active: boolean;
  round: number;
  currentId: string | null;
  participants: {
    id: string;
    name: string;
    portrait: string;
    thumbnail?: string;
  }[];
  spotlightId: string | null;
  roll: {
    id: string;
    name: string;
    label: string;
    expression: string;
    dice: number[];
    total: number;
  } | null;
};

export function presentationFrame(
  campaign: string,
  encounter: Encounter,
  agents: Agent[],
  rolls: Roll[],
  since: string,
  options: {
    threats?: Threat[];
    spotlightId?: string | null;
    artOverrides?: Record<string, ThreatArtwork>;
  } = {},
): PresentationFrame {
  const hiddenNames = new Set(
    encounter.participants.filter((p) => p.hidden).map((p) => p.name),
  );
  const current = encounter.active
    ? encounter.participants[encounter.turn]
    : undefined;
  const roll = rolls.find(
    (r) =>
      !r.secret &&
      r.campaign_id === encounter.campaign_id &&
      r.created_at >= since &&
      !hiddenNames.has(r.agentName),
  );
  const visibleIds = new Set(
    encounter.participants.filter((p) => !p.hidden).map((p) => p.id),
  );
  const cues = (encounter.combat?.events || [])
    .filter(
      (ev) =>
        ev.manifestation &&
        !ev.secret &&
        ev.createdAt >= since &&
        visibleIds.has(ev.actorId) &&
        ev.targetIds.every((id) => visibleIds.has(id)),
    )
    .map(({ id, createdAt, actor, label, manifestation }) => ({
      id,
      createdAt,
      actor,
      label,
      manifestation,
    }));
  return {
    ...(cues.length ? { manifestations: cues } : {}),
    campaign,
    active: encounter.active,
    round: encounter.round,
    currentId: current && !current.hidden ? current.id : null,
    spotlightId: encounter.participants.some(
      (p) => p.id === options.spotlightId && !p.hidden,
    )
      ? options.spotlightId || null
      : null,
    participants: encounter.participants
      .filter((p) => !p.hidden)
      .map((p) => {
        return {
          id: p.id,
          name: p.name,
          ...participantPortrait(
            p,
            agents,
            options.threats,
            options.artOverrides,
          ),
        };
      }),
    roll: roll
      ? {
          id: roll.id,
          name: roll.agentName,
          label: roll.label,
          expression: roll.expression,
          dice: [...roll.dice],
          total: roll.total,
        }
      : null,
  };
}
