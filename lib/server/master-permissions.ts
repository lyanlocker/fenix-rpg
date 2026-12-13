import {
  audit,
  entry,
  masterDb,
  masterRole,
  reject,
  requireMaster,
  sheetAccess,
} from "./master-access";
const roomOps = new Set([
  "fenix_act_master",
  "fenix_load_master_combat",
  "fenix_sync_master_combat",
  "fenix_save_combat",
  "fenix_adjust_combat_hp",
  "fenix_clear_combat",
  "fenix_register_bond_roster",
]);
const readOps = new Set([
  "fenix_load_master_combat",
  "fenix_sync_master_combat",
  "fenix_sync_shared_agent",
  "fenix_load_shared_agent",
  "fenix_load_player_combat",
  "fenix_sync_player_combat",
  "fenix_combat_portrait",
  "fenix_act_member",
]);
const reputationOps = new Set(["reputation", "reveal", "hide"]);
export async function authorizeRpc(
  req: Request,
  name: string,
  b: Record<string, unknown>,
) {
  const role = masterRole(req);
  if (role === "owner") return;
  if (name === "fenix_act_master") reject();
  if (roomOps.has(name)) {
    if (role !== "guest") reject();
    const c = await entry("campaigns", b.requested_campaign_id);
    if (!c) reject();
    if (name === "fenix_register_bond_roster" && !c.relations && !c.reputation)
      reject();
    if (Array.isArray(b.agent_keys))
      for (const key of b.agent_keys) {
        const a = await entry("agents", key?.agentId);
        if (!a || a.campaign_id !== c.id) reject();
      }
    if (!readOps.has(name))
      await audit(
        "Operação de mesa · " + name.replace("fenix_", ""),
        "campaigns",
        c.id,
        c.name,
      );
    return;
  }
  if (name === "fenix_publish_agent") {
    requireMaster(req);
    if (
      role !== "guest" ||
      !(await entry("agents", (b.agent_data as { id?: string })?.id))
    )
      reject();
    return;
  }
  const id = b.requested_agent_id;
  const access = await sheetAccess(id, b.share_token || b.master_token);
  if (!access) reject();
  const agent = await entry("agents", id);
  if (access === "master" && (role !== "guest" || !agent)) reject();
  const features = agent?.campaign_id
    ? await entry("campaigns", agent.campaign_id)
    : null;
  if (agent && (name === "fenix_act_member" || name === "fenix_scene_cast")) {
    const [row] =
      await masterDb()`select fenix_masters.guest_board(${String(id)}::uuid,${typeof b.known === "string" ? b.known : null}) as result`;
    if (name === "fenix_act_member") return { result: row.result };
  }
  if (agent && name === "fenix_campaign_bonds") {
    const op = b.operation || "read";
    if (op === "read" && !features?.reputation && !features?.relations)
      return {
        result: {
          allies: [],
          used: false,
          registered: false,
          relationsEnabled: false,
          reputation: null,
        },
      };
    if (
      op !== "read" &&
      (reputationOps.has(String(op))
        ? !features?.reputation
        : !features?.relations)
    )
      reject();
  }
  if (name === "fenix_patch_shared_agent" && agent) {
    const changed = b.changed_data as Record<string, unknown> | undefined,
      expected = b.expected_data as Record<string, unknown> | undefined;
    if (
      (Object.hasOwn(changed || {}, "campaign_id") ||
        Object.hasOwn(expected || {}, "campaign_id")) &&
      changed?.campaign_id !== agent.campaign_id
    ) {
      if (
        access !== "master" ||
        (changed?.campaign_id != null &&
          !(await entry("campaigns", changed.campaign_id)))
      )
        reject();
    }
  }
  if (access === "master" && !readOps.has(name) && b.operation !== "read")
    await audit(
      "Operação na ficha · " + (b.operation || name.replace("fenix_", "")),
      "agents",
      id,
      agent.name,
    );
}
