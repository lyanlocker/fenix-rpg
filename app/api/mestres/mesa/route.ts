import { randomBytes } from "node:crypto";
import {
  requireMaster,
  masterDb,
  entry,
  reject,
} from "@/lib/server/master-access";
import {
  readBoundedJson,
  assertSameOrigin,
  SyncError,
} from "@/lib/server/github-session";
import { validateAgentImport } from "@/lib/validation";
import { parseThreatImport } from "@/lib/threats";
const headers = { "Cache-Control": "private, no-store" };
const collections = [
  "agents",
  "campaigns",
  "encounters",
  "threats",
  "brews",
  "rolls",
];
function failure(error: unknown) {
  const status = error instanceof SyncError ? error.status : 400;
  return Response.json(
    {
      error:
        error instanceof SyncError
          ? error.message
          : "A operação não foi concluída. Confira os dados e atualize a mesa.",
    },
    { status, headers },
  );
}
export async function GET(req: Request) {
  try {
    const role = requireMaster(req);
    const db = masterDb();
    if (role === "owner") {
      const before = new URL(req.url).searchParams.get("before");
      if (before && !/^\d{1,18}$/.test(before)) reject();
      const [events, entries, settings] = await Promise.all([
        db`select id::text,at,action,kind,object_id,label from fenix_masters.activity where (${before}::bigint is null or id<${before}::bigint) order by fenix_masters.activity.id desc limit 100`,
        db`select kind,id,data from fenix_masters.workspace_entries where kind in ('agents','threats') order by updated_at desc`,
        db`select sharing from fenix_masters.settings where id`,
      ]);
      return Response.json(
        { events, entries, sharing: settings[0]?.sharing },
        { headers },
      );
    }
    const [rows, rooms, links] = await Promise.all([
      db`select kind,data from fenix_masters.workspace_entries order by updated_at desc`,
      db`select campaign_id, token from fenix_masters.room_keys`,
      db`select agent_id, keys->>'master_token' as token from fenix_masters.link_keys`,
    ]);
    return Response.json({ rows, rooms, links }, { headers });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const role = requireMaster(req),
      db = masterDb();
    const input = (await readBoundedJson(req, 3_500_000)) as Record<
      string,
      unknown
    >;
    const { action, kind, id } = input;
    if (role === "owner" && action === "catalog") {
      const data = parseThreatImport({ version: 1, threats: input.threats });
      await db`insert into fenix_masters.entries(kind,id,data)
 select 'catalog',v->>'id',v from jsonb_array_elements(${JSON.stringify(data)}::jsonb) v
 on conflict(kind,id) do update set data=excluded.data where fenix_masters.entries.data is distinct from excluded.data`;
      return Response.json({ ok: true }, { headers });
    }
    if (
      role === "owner" &&
      action === "sharing" &&
      typeof input.enabled === "boolean"
    ) {
      await db`update fenix_masters.settings set sharing=${input.enabled} where id`;
      return Response.json({ ok: true }, { headers });
    }
    if (typeof id !== "string" || !id.length || id.length > 180) reject();
    if (role === "owner" && action === "revoke") {
      await db.transaction([
        db`select fenix_masters.revoke_player_link(${id}::uuid)`,
        db`update fenix_masters.link_keys set revoked=true where agent_id=${id}::uuid`,
      ]);
      return Response.json({ ok: true }, { headers });
    }
    if (role !== "guest") reject();
    if (action === "share") {
      const [r] =
        await db`select fenix_masters.guest_link(${id}::uuid,true) token`;
      return Response.json({ token: r.token }, { headers });
    }
    if (typeof kind !== "string" || !collections.includes(kind)) reject();
    if (action === "remove") {
      const rows =
        await db`with changed as (update fenix_masters.entries set removed=true,updated_at=now() where kind=${kind} and id=${id} and not removed returning data)
 insert into fenix_masters.activity(action,kind,object_id,label) select 'Removeu',${kind},${id},left(coalesce(data->>'name',''),150) from changed returning id`;
      if (!rows.length) reject();
      return Response.json({ ok: true }, { headers });
    }
    if (
      action !== "save" ||
      !input.data ||
      typeof input.data !== "object" ||
      Array.isArray(input.data)
    )
      reject();
    let data = input.data as Record<string, unknown>;
    if (data.id !== id) reject();
    if (kind === "agents")
      data = validateAgentImport({
        version: 1,
        agent: data,
      }) as unknown as typeof data;
    if (kind === "threats")
      data = parseThreatImport({
        version: 1,
        threats: [data],
      })[0] as unknown as typeof data;
    if (
      kind === "campaigns" &&
      (!/^[0-9a-f-]{36}$/i.test(id) || typeof data.name !== "string")
    )
      reject();
    if (kind === "campaigns")
      data = {
        ...data,
        relations: data.relations === true,
        reputation: data.reputation === true,
      };
    if (
      (kind === "agents" || kind === "encounters") &&
      data.campaign_id &&
      !(await entry("campaigns", data.campaign_id))
    )
      reject();
    const name = String(data.name || data.label || id).slice(0, 150);
    const ops = [
      db`with changed as (insert into fenix_masters.entries as e(kind,id,data)
 select ${kind},${id},${JSON.stringify(data)}::jsonb where exists(select from fenix_masters.entries where kind=${kind} and id=${id} and not removed)
 or not fenix_masters.in_use(${kind},${id})
 on conflict(kind,id) do update set data=excluded.data,updated_at=now() where not e.removed returning (xmax=0) created)
 insert into fenix_masters.activity(action,kind,object_id,label) select case when created then 'Criou' else 'Atualizou' end,${kind},${id},${name} from changed returning id`,
    ];
    if (kind === "campaigns")
      ops.push(db`insert into fenix_masters.room_keys select ${id}::uuid,${randomBytes(32).toString("hex")}
 where exists(select from fenix_masters.entries where kind='campaigns' and id=${id} and not removed) on conflict do nothing`);
    const result = await db.transaction(ops);
    if (!result[0].length) reject();
    const room =
      kind === "campaigns"
        ? (
            await db`select token from fenix_masters.room_keys where campaign_id=${id}::uuid`
          )[0]?.token
        : undefined;
    return Response.json({ ok: true, room }, { headers });
  } catch (e) {
    return failure(e);
  }
}
