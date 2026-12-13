import {accountKey} from "./master-client";
import { readLocalRecord, validShareToken } from "./local-record";
import { agentPatch } from "./agent-patch";
import type { Roll } from "./model";
import type { Agent } from "./rules";
import { validateAgentImport } from "./validation";

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://isxmkpyohauzpobrqeiw.supabase.co";
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_AZx2nJiHoBZ5NvLsC3V1zQ_9pbZ1mlu";
const SHARE_STORAGE_KEY = "fenix.share-links.v1";

export type ShareCredentials = {
  masterToken: string;
  playerToken: string;
};

export type AlternateEdit = {
  id: string;
  agent_id: string;
  actor: "master" | "player";
  summary: string;
  created_at: string;
};

export type InfectionStatus = { enabled: boolean; value: number };
export const inactiveInfection: InfectionStatus = { enabled: false, value: 0 };

type PublishedAgent = {
  agent_id: string;
  master_token: string;
  player_token: string;
};

type SharedPayload = {
  agent: unknown;
  rolls: Roll[];
  role: "master" | "player";
  updated_at: string;
  alternate_edits?: AlternateEdit[];
  infection?: InfectionStatus;
};

export async function supabaseRpc<T>(
  name: string,
  body: Record<string, unknown>,
) {
  return requestRpc<T>(`${SUPABASE_URL}/rest/v1/rpc/${name}`, body, {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
  });
}

export async function rpc<T>(name: string, body: Record<string, unknown>) {
  if (process.env.NEXT_PUBLIC_FENIX_BACKEND === "neon") {
    return requestRpc<T>("/api/neon/rpc", { name, body });
  }
  return supabaseRpc<T>(name, body);
}

async function requestRpc<T>(
  url: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      payload?.message ||
        `Não foi possível acessar a ficha compartilhada (HTTP ${response.status}).`,
    ) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return payload as T;
}

function readCredentialMap(strict = false) {
  if (typeof window === "undefined")
    return {} as Record<string, ShareCredentials>;
  try {
    return readLocalRecord(
      accountKey(SHARE_STORAGE_KEY),
      (value): value is ShareCredentials => {
        const entry = value as Partial<ShareCredentials> | null;
        return (
          !!entry &&
          validShareToken(entry.masterToken) &&
          validShareToken(entry.playerToken)
        );
      },
    );
  } catch (error) {
    if (strict)
      throw Error(
        "As chaves locais não puderam ser lidas. Os dados armazenados foram preservados.",
      );
    return {};
  }
}

export function getShareCredentials(agentId: string) {
  return readCredentialMap()[agentId] || null;
}

export function storeShareCredentials(
  agentId: string,
  credentials: ShareCredentials,
) {
  const values = readCredentialMap(true);
  values[agentId] = credentials;
  localStorage.setItem(accountKey(SHARE_STORAGE_KEY), JSON.stringify(values));
}

export async function publishSharedAgent(
  agent: Agent,
  credentials = getShareCredentials(agent.id),
) {
  if (credentials) {
    const shared = await loadSharedAgent(agent.id, credentials.masterToken);
    if (shared.role !== "master")
      throw Error("É necessária a chave de mestre desta ficha.");
    return credentials;
  }
  const value = await rpc<PublishedAgent>("fenix_publish_agent", {
    agent_data: agent,
    supplied_master_token: null,
    supplied_player_token: null,
  });
  const next = {
    masterToken: value.master_token,
    playerToken: value.player_token,
  };
  storeShareCredentials(agent.id, next);
  return next;
}

export async function loadSharedAgent(agentId: string, token: string) {
  const value = await rpc<SharedPayload>("fenix_load_shared_agent", {
    requested_agent_id: agentId,
    share_token: token,
  });
  return {
    ...value,
    agent: validateAgentImport({ version: 1, agent: value.agent }),
    rolls: Array.isArray(value.rolls) ? value.rolls : [],
    alternate_edits: Array.isArray(value.alternate_edits)
      ? value.alternate_edits
      : [],
    infection:
      value.infection &&
      typeof value.infection.enabled === "boolean" &&
      Number.isInteger(value.infection.value) &&
      value.infection.value >= 0 &&
      value.infection.value <= 100
        ? value.infection
        : inactiveInfection,
  };
}

type SyncPayload = {
  versions: Record<string, unknown>;
  unchanged: boolean;
  role: "master" | "player";
  agent?: unknown;
  rolls?: Roll[];
  alternate_edits?: AlternateEdit[];
  infection?: InfectionStatus;
  portraits?: { main?: string; alternate?: string };
};

// The cursor belongs to one mounted subscription and one credential only.
// Returning patches avoids overwriting newer local edits with a cached sheet
// when only a roll or infection value changed on the server.
export function createSharedAgentSync(
  agentId: string,
  token: string,
  statusOnly = false,
) {
  let versions: Record<string, unknown> | null = null;
  let portraits = { main: "", alternate: "" };
  return async () => {
    const value = await rpc<SyncPayload>("fenix_sync_shared_agent", {
      requested_agent_id: agentId,
      share_token: token,
      known_versions: versions,
      status_only: statusOnly,
    });
    const nextPortraits = { ...portraits, ...value.portraits };
    const raw = value.agent as Agent | undefined;
    const agent =
      raw === undefined
        ? undefined
        : validateAgentImport({
            version: 1,
            agent: {
              ...raw,
              portrait: nextPortraits.main,
              ...(raw.alternate
                ? {
                    alternate: {
                      ...raw.alternate,
                      face: {
                        ...raw.alternate.face,
                        portrait: nextPortraits.alternate,
                      },
                    },
                  }
                : {}),
            },
          });
    portraits = nextPortraits;
    versions = value.versions;
    return value.unchanged ? null : { ...value, agent };
  };
}

export async function updateSharedInfection(
  agentId: string,
  token: string,
  operation: "enable" | "disable" | "adjust",
  change = 0,
) {
  return rpc<InfectionStatus>("fenix_update_infection", {
    requested_agent_id: agentId,
    share_token: token,
    operation,
    change,
  });
}

export async function saveSharedAgent(
  agent: Agent,
  token: string,
  original: Agent,
) {
  validateAgentImport({ version: 1, agent });
  const patch = agentPatch(original, agent);
  const result = await rpc<{ agent: unknown }>("fenix_patch_shared_agent", {
    requested_agent_id: agent.id,
    share_token: token,
    expected_data: patch.expected,
    changed_data: patch.changes,
  });
  return validateAgentImport({ version: 1, agent: result.agent });
}

export async function rollSharedAgent(
  agent: Agent,
  token: string,
  label: string,
  attribute: number,
  bonus: number,
  expression: string,
) {
  return rpc<Roll>("fenix_roll_shared", {
    requested_agent_id: agent.id,
    share_token: token,
    agent_name: agent.name,
    roll_label: label,
    attribute_value: attribute,
    bonus,
    damage_expression: expression,
  });
}

export async function deleteSharedAgent(agentId: string, masterToken: string) {
  await rpc("fenix_delete_shared_agent", {
    requested_agent_id: agentId,
    master_token: masterToken,
  });
}
export function forgetShareCredentials(agentId: string) {
  const values = readCredentialMap(true);
  delete values[agentId];
  localStorage.setItem(accountKey(SHARE_STORAGE_KEY), JSON.stringify(values));
}
