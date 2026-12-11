"use client";
import { UserRound, EyeOff } from "lucide-react";
import Image from "next/image";
import type { Agent } from "@/lib/rules";
import type { Encounter } from "@/lib/model";
import type { Threat } from "@/lib/threats";
import { participantPortrait } from "@/lib/participant-portrait";
import type { ThreatArtwork } from "@/lib/threat-art";

export default function InitiativeStrip({
  encounter,
  agents,
  threats = [],
  artOverrides,
  onSelect,
}: {
  onSelect: (id: string) => void;
  encounter: Encounter;
  agents: Agent[];
  threats?: Threat[];
  artOverrides?: Record<string, ThreatArtwork>;
}) {
  if (!encounter.participants.length) return null;
  return (
    <ol className="initiative-strip" aria-label="Ordem de iniciativa">
      {encounter.participants.map((p, index) => {
        const picture = participantPortrait(p, agents, threats, artOverrides);
        const portrait = picture.thumbnail || picture.portrait;
        return (
          <li
            key={p.id}
            aria-current={encounter.active && encounter.turn === index}
          >
            <button
              type="button"
              onClick={() => onSelect(p.id)}
              aria-label={`Ver controles de ${p.name}`}
            >
              <div className="initiative-avatar">
                {portrait ? (
                  <Image
                    unoptimized
                    width={38}
                    height={38}
                    src={portrait}
                    alt=""
                  />
                ) : (
                  <UserRound size={24} />
                )}
                <span>
                  {encounter.active && encounter.turn === index
                    ? "TURNO ATUAL"
                    : p.initiativeRolled
                      ? `INI ${p.initiative}`
                      : "A ROLAR"}
                </span>
                {p.hidden && (
                  <EyeOff size={14} aria-label="Oculto para jogadores" />
                )}
              </div>
              <strong>{p.name}</strong>
              <small>{p.conditions || "Sem condições"}</small>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
