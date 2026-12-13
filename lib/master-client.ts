export type WorkspaceRole = "owner" | "guest" | "player";
let current: WorkspaceRole = "owner";
export function workspaceRole() {
  return current;
}
export function useAccountStorage(role: WorkspaceRole) {
  current = role;
}
export function accountKey(key: string) {
  return current === "owner" ? key : key + "." + current;
}
export async function masterApi<T>(
  body?: unknown,
  path = "/api/mestres/mesa",
): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || "Não foi possível acessar a mesa.");
  return data;
}
