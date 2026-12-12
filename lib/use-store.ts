"use client";
import { withoutAgent } from "./agent-removal";
import { useCallback, useEffect, useState } from "react";
import type { Threat } from "./threats";
import {
  reconcileMasterEncounters,
  type MasterCombat,
  type CombatAgentPatch,
} from "./shared-combat";
import { demoState } from "./demo";
import {
  emptyState,
  type State,
  type Campaign,
  type Encounter,
  type Brew,
  type Roll,
} from "./model";
import {rollDamageDice} from "./combat-dice";
import { check, maximums, type Agent, type Resource } from "./rules";
import { getShareCredentials, rollSharedAgent, saveSharedAgent } from "./share";
const KEY = "fenix.workspace.v1";
export function useStore() {
  const [state, setState] = useState<State>(emptyState),
    [ready, setReady] = useState(false),
    [storageBlocked, setStorageBlocked] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      setState(
        raw?.version === 1 ? { ...emptyState, ...raw.state } : demoState(),
      );
    } catch {
      setStorageBlocked(true);
      setNotice(
        "Não foi possível ler os dados locais. Importe um backup antes de continuar.",
      );
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || storageBlocked) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, state }));
    } catch {
      setNotice(
        "O navegador não conseguiu salvar. Exporte suas fichas para manter um backup.",
      );
    }
  }, [state, ready, storageBlocked]);
  const mergeCombatAgents = useCallback((patches: CombatAgentPatch[]) => {
    setState((state) => ({
      ...state,
      agents: state.agents.map((agent) => {
        const patch = patches.find((p) => p.id === agent.id);
        if (!patch || (patch.face === "alternate" && !agent.alternate))
          return agent;
        return patch.face === "alternate" && agent.alternate
          ? {
              ...agent,
              alternate: {
                ...agent.alternate,
                face: { ...agent.alternate.face, ...patch.data },
              },
            }
          : { ...agent, ...patch.data };
      }),
    }));
  }, []);
  async function save(
    kind: "agents" | "campaigns" | "encounters" | "brews" | "threats",
    value: Agent | Campaign | Encounter | Brew | Threat,
  ) {
    setState((s) => ({
      ...s,
      [kind]: [value, ...s[kind].filter((x) => x.id !== value.id)],
    }));
  }
  async function remove(
    kind: "agents" | "campaigns" | "encounters" | "brews" | "threats",
    id: string,
  ) {
    setState((s) => ({ ...s, [kind]: s[kind].filter((x) => x.id !== id) }));
  }
  function removeAgent(id: string) {
    setState((current) => withoutAgent(current, id));
  }
  async function roll(
    a: Agent | null,
    label: string,
    attribute: number,
    bonus: number,
    expression = "",
    secret = false,
    campaignId: string | null = null,
    explicitShareToken?: string,
  ) {
    const storedToken = a ? getShareCredentials(a.id)?.masterToken : null;
    const shareToken = explicitShareToken || storedToken;
    const value: Roll =
      a && shareToken
        ? await rollSharedAgent(
            a,
            shareToken,
            label,
            attribute,
            bonus,
            expression,
          )
        : {
            ...(expression ? rollDamageDice(expression) : check(attribute, bonus)),
            id: crypto.randomUUID(),
            campaign_id: a?.campaign_id || campaignId,
            agentName: a?.name || "Dados livres",
            label,
            secret,
            created_at: new Date().toISOString(),
          };
    setState((s) => ({ ...s, rolls: [value, ...s.rolls].slice(0, 100) }));
    return value;
  }
  async function syncSharedAgent(
    a: Agent,
    original: Agent,
    explicitShareToken?: string,
  ) {
    const token = explicitShareToken || getShareCredentials(a.id)?.masterToken;
    return token ? await saveSharedAgent(a, token, original) : a;
  }
  const mergeSharedAgent = useCallback((a: Agent | null, rolls: Roll[]) => {
    setState((current) => {
      const rollMap = new Map(
        [...rolls, ...current.rolls].map((roll) => [roll.id, roll]),
      );
      return {
        ...current,
        agents: a
          ? [a, ...current.agents.filter((value) => value.id !== a.id)]
          : current.agents,
        rolls: [...rollMap.values()]
          .sort((left, right) =>
            right.created_at.localeCompare(left.created_at),
          )
          .slice(0, 100),
      };
    });
  }, []);
  const mergeMasterCombat = useCallback(
    (campaignId: string, payload: MasterCombat) => {
      setState((s) => ({
        ...s,
        encounters: reconcileMasterEncounters(
          s.encounters,
          campaignId,
          payload,
        ),
      }));
    },
    [],
  );
  async function adjustResource(
    a: Agent,
    key: Resource,
    delta: number,
    explicitShareToken?: string,
  ) {
    if (!Number.isInteger(delta) || Math.abs(delta) > 10000)
      throw Error("Informe uma alteração inteira entre -10000 e 10000.");
    const updated: Agent = {
      ...a,
      resources: {
        ...a.resources,
        [key]: Math.max(
          0,
          Math.min(maximums(a)[key], a.resources[key] + delta),
        ),
      },
    };
    const saved = await syncSharedAgent(updated, a, explicitShareToken);
    setState((s) => ({
      ...s,
      agents: s.agents.map((current) =>
        current.id === a.id ? saved : current,
      ),
    }));
  }
  return {
    mergeCombatAgents,
    state,
    ready,
    notice,
    setNotice,
    save,
    remove,
    removeAgent,
    roll,
    syncSharedAgent,
    mergeSharedAgent,
    mergeMasterCombat,
    adjustResource,
  };
}
