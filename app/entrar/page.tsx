"use client";
import { useState } from "react";
import { masterApi } from "@/lib/master-client";
export default function Login() {
  const [email, setEmail] = useState(""),
    [mode, setMode] = useState<"email" | "password" | "code">("email"),
    [value, setValue] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="login-wrap">
      <section className="panel">
        <h1>Acesso de mestre</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              const address = email.trim().toLowerCase();
              if (mode === "email" && address === "jhtan342@gmail.com") {
                setMode("password");
                return;
              }
              const result = await masterApi<{ sent?: boolean; role?: string }>(
                {
                  email: address,
                  action:
                    mode === "email"
                      ? "send"
                      : mode === "password"
                        ? "password"
                        : "verify",
                  ...(mode === "password"
                    ? { password: value }
                    : mode === "code"
                      ? { code: value }
                      : {}),
                },
                "/api/mestres/acesso",
              );
              if (result.sent) {
                setMode("code");
                setValue("");
              } else
                window.location.assign(
                  result.role === "owner" ? "/mestres" : "/campanhas",
                );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            E-mail
            <input
              type="email"
              autoComplete="username"
              required
              readOnly={mode !== "email"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {mode !== "email" && (
            <label>
              {mode === "password" ? "Senha" : "Código enviado ao seu e-mail"}
              <input
                autoFocus
                autoComplete={
                  mode === "password" ? "current-password" : "one-time-code"
                }
                type={mode === "password" ? "password" : "text"}
                value={value}
                required
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Aguarde…" : mode === "email" ? "Continuar" : "Entrar"}
          </button>
          {mode !== "email" && (
            <button
              type="button"
              onClick={() => {
                setMode("email");
                setValue("");
                setError("");
              }}
            >
              Voltar
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
