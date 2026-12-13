import { scryptSync, timingSafeEqual } from "node:crypto";
import {
  assertSameOrigin,
  readBoundedJson,
  SyncError,
} from "@/lib/server/github-session";
import {
  authBase,
  audit,
  guestEmail,
  issueSession,
  limitLogin,
  masterDb,
  masterRole,
  ownerEmail,
  ownerId,
  sessionName,
  ttl,
} from "@/lib/server/master-access";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: Request) {
  return Response.json({ role: masterRole(req) }, { headers });
}
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { action, email, password, code } = (await readBoundedJson(
      req,
      2048,
    )) as Record<string, string>;
    const origin = new URL(req.url).origin;
    const cookie = (value: string, age: number) => ({
      ...headers,
      "Set-Cookie":
        sessionName +
        "=" +
        value +
        "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" +
        age,
    });
    if (action === "logout")
      return Response.json({ ok: true }, { headers: cookie("", 0) });
    if (
      typeof email !== "string" ||
      ![ownerEmail, guestEmail].includes(email.trim().toLowerCase())
    )
      throw new SyncError("Conta não autorizada.", 403);
    const role = email.trim().toLowerCase() === ownerEmail ? "owner" : "guest";
    if (role === "guest") {
      if (
        action !== "password" ||
        typeof password !== "string" ||
        password.length > 200
      )
        throw new SyncError("Informe a senha do convidado.", 400);
      await limitLogin("guest-password", 12);
      const [row] =
        await masterDb()`select guest_hash from fenix_masters.settings where id`;
      const [salt, hash] = (row?.guest_hash || "").split(":");
      if (
        !hash ||
        !timingSafeEqual(
          scryptSync(password, salt, 64),
          Buffer.from(hash, "hex"),
        )
      )
        throw new SyncError("Credenciais incorretas.", 403);
      await audit(
        "Entrou na área do convidado",
        "conta",
        "",
        "Mestre convidado",
      );
    } else {
      if (!["send", "verify"].includes(action))
        throw new SyncError("Confirme o código recebido por e-mail.", 400);
      await limitLogin(
        action === "send" ? "owner-mail" : "owner-verify",
        action === "send" ? 4 : 12,
      );
      if (action === "verify" && !/^\d{6}$/.test(code || ""))
        throw new SyncError("Informe o código de seis dígitos.", 400);
      const response = await fetch(
        authBase +
          (action === "send"
            ? "/email-otp/send-verification-otp"
            : "/sign-in/email-otp"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://fenix-rpg-pink.vercel.app",
          },
          body: JSON.stringify(
            action === "send"
              ? { email: ownerEmail, type: "sign-in" }
              : { email: ownerEmail, otp: code },
          ),
          cache: "no-store",
        },
      );
      if (!response.ok)
        throw new SyncError(
          action === "send"
            ? "Não foi possível enviar o código."
            : "Código incorreto ou expirado.",
          action === "send" ? 503 : 403,
        );
      if (action === "send") return Response.json({ sent: true }, { headers });
      const result = await response.json();
      if (
        result.user?.id !== ownerId ||
        result.user?.email !== ownerEmail ||
        !result.user?.emailVerified
      )
        throw new SyncError("Confirmação de identidade inválida.", 403);
    }
    return Response.json(
      { role },
      { headers: cookie(issueSession(role, origin), ttl) },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof SyncError
            ? e.message
            : "Acesso temporariamente indisponível.",
      },
      { status: e instanceof SyncError ? e.status : 503, headers },
    );
  }
}
