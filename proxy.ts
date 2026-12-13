import { NextRequest, NextResponse } from "next/server";
import { masterRole, sheetAccess } from "./lib/server/master-access";
export async function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname,
    role = masterRole(req);
  if (p.startsWith("/api/github/"))
    return role === "owner"
      ? NextResponse.next()
      : NextResponse.json(
          { error: "GitHub é exclusivo do mestre resoluto." },
          { status: 403 },
        );
  if (p.startsWith("/api/") || p === "/entrar" || p === "/apresentacao")
    return NextResponse.next();
  const query = req.nextUrl.searchParams;
  if (query.get("mode") === "player") {
    const id = query.get("agent"),
      token = query.get("share");
    const allowed =
      p === "/agentes/" + id ||
      ["/campanhas", "/agentes", "/biblioteca", "/"].includes(p);
    if (allowed && (await sheetAccess(id, token)) === "player")
      return NextResponse.next();
    return new NextResponse("Link de jogador inválido ou revogado.", {
      status: 403,
    });
  }
  if (role && (p !== "/mestres" || role === "owner"))
    return NextResponse.next();
  return NextResponse.redirect(
    new URL(role ? "/campanhas" : "/entrar", req.url),
  );
}
export const config = {
  matcher: ["/((?!_next/|art/|manifestacao/|favicon.ico|robots.txt).*)"],
};
