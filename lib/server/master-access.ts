import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { SyncError } from "./github-session";

export type MasterRole = "owner" | "guest";
export const ownerEmail = "lyanlocker@gmail.com";
export const guestEmail = "jhtan342@gmail.com";
export const sessionName = "__Host-fenix-mesa";
export const ttl = 8 * 60 * 60;
export const authBase =
  "https://ep-fancy-cherry-bediqhag.neonauth.c-9.us-east-2.aws.neon.tech/fenix/auth";
export const ownerId = "2d91f838-2f49-481f-be20-f2c8ccbf097b";
function sign(value: string) {
  const secret =
    process.env.FENIX_GITHUB_SESSION_SECRET ||
    process.env.FENIX_COMBAT_SERVER_SECRET;
  if (!secret || secret.length < 32)
    throw new SyncError("Acesso de mestre indisponível.", 503);
  return createHmac("sha256", secret)
    .update("fenix-master-account-v1:" + value)
    .digest("base64url");
}
export function issueSession(role: MasterRole, origin: string) {
  const data = Buffer.from(
    JSON.stringify([
      role,
      origin,
      Date.now() + ttl * 1000,
      randomBytes(16).toString("hex"),
    ]),
  ).toString("base64url");
  return data + "." + sign(data);
}
export function masterRole(request: Request): MasterRole | null {
  const token = (request.headers.get("cookie") || "")
    .split(/;\s*/)
    .find((x) => x.startsWith(sessionName + "="))
    ?.substring(sessionName.length + 1);
  if (!token || token.length > 1024) return null;
  const [data, mac, more] = token.split(".");
  if (!data || !mac || more !== undefined) return null;
  const expected = Buffer.from(sign(data));
  const supplied = Buffer.from(mac);
  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  )
    return null;
  try {
    const [role, origin, exp] = JSON.parse(
      Buffer.from(data, "base64url").toString(),
    );
    return (role === "owner" || role === "guest") &&
      origin === new URL(request.url).origin &&
      exp > Date.now()
      ? role
      : null;
  } catch {
    return null;
  }
}
export function requireMaster(req: Request, owner = false) {
  const role = masterRole(req);
  if (!role || (owner && role !== "owner"))
    throw new SyncError("Acesso restrito à conta autorizada.", 403);
  return role;
}
export function masterDb() {
  if (!process.env.FENIX_DATABASE_URL)
    throw new SyncError("Banco da mesa indisponível.", 503);
  return neon(process.env.FENIX_DATABASE_URL);
}
export async function limitLogin(bucket: string, max: number) {
  const sql = masterDb();
  const [r] =
    await sql`insert into fenix_masters.attempts as a values(${bucket},now(),1)
 on conflict(bucket) do update set tries=case when a.since < now()-interval '15 minutes' then 1 else a.tries+1 end,
 since=case when a.since < now()-interval '15 minutes' then now() else a.since end returning tries`;
  if (Number(r.tries) > max)
    throw new SyncError("Aguarde 15 minutos antes de tentar novamente.", 429);
}
export async function entry(kind: string, id: unknown) {
  if (typeof id !== "string") return null;
  const sql = masterDb();
  const [row] =
    await sql`select data from fenix_masters.entries where kind=${kind} and id=${id} and not removed`;
  return row?.data || null;
}
export async function audit(
  action: string,
  kind: string,
  id: unknown,
  label: unknown,
) {
  await masterDb()`insert into fenix_masters.activity(action,kind,object_id,label) values(${action},${kind},${String(id || "").slice(0, 120)},${String(label || "").slice(0, 150)})`;
}
export async function sheetAccess(id: unknown, token: unknown) {
  if (
    typeof id !== "string" ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id) ||
    typeof token !== "string" ||
    !/^[a-f\d]{64}$/i.test(token)
  )
    return null;
  const [row] =
    await masterDb()`select fenix_masters.sheet_access(${id}::uuid,${token}) as role where not exists(select from fenix_masters.entries where kind='agents' and id=${id} and removed)`;
  return row?.role as string | null;
}
export async function sharingAllowed() {
  const [row] =
    await masterDb()`select sharing from fenix_masters.settings where id`;
  if (!row?.sharing)
    throw new SyncError("Lyan desativou o compartilhamento de links.", 403);
}
export function reject(): never {
  throw new SyncError(
    "Esta operação não está disponível para esta conta.",
    403,
  );
}
