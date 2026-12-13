"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { GithubThreatPanel } from "@/components/github-threat-panel";
import { useGame } from "@/components/game-shell";
import { SaveSheetBackup } from "@/components/sheet-backup-panel";
import { masterApi } from "@/lib/master-client";
import type { Agent } from "@/lib/rules";
import type { Threat } from "@/lib/threats";
type Log = {
  id: string;
  at: string;
  action: string;
  kind: string;
  label: string;
  object_id: string;
};
type GuestEntry =
  | { kind: "agents"; id: string; data: Agent }
  | { kind: "threats"; id: string; data: Threat };
type Panel = { sharing: boolean; events: Log[]; entries: GuestEntry[] };
export default function Masters() {
  const game = useGame(),
    [panel, setPanel] = useState<Panel | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [agent, setAgent] = useState<Agent | null>(null),
    [older, setOlder] = useState<Log[]>([]);
  const reload = useCallback(async () => {
    const p = await masterApi<Panel>();
    setPanel(p);
    setError("");
    setOlder([]);
  }, []);
  useEffect(() => {
    void reload().catch((e) => setError(e.message));
  }, [reload]);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-head">
        <h1>Área do mestre resoluto</h1>
        <Link className="button" href="/campanhas">
          Minhas mesas
        </Link>
      </header>
      {error && <p role="alert">{error}</p>}
      {panel && (
        <>
          <section className="panel">
            <h2>Acesso do convidado</h2>
            <p>jhtan342@gmail.com · Mestre convidado</p>
            <label className="check">
              <input
                type="checkbox"
                disabled={busy}
                checked={panel.sharing}
                onChange={(e) =>
                  void run(() =>
                    masterApi({ action: "sharing", enabled: e.target.checked }),
                  )
                }
              />
              Permitir ao convidado obter links de jogador
            </label>
            <p className="hint">
              Para encerrar um link já entregue, revogue-o na ficha abaixo.
            </p>
          </section>
          <section className="panel">
            <h2>Personagens e criaturas do convidado</h2>
            {panel.entries.length > 0 && <GithubThreatPanel />}
            {!panel.entries.length && (
              <p>O convidado ainda não criou personagens ou criaturas.</p>
            )}
            {panel.entries.map((row) => (
              <article key={row.kind + row.id} className="section-title">
                <div>
                  <strong>{row.data.name}</strong>
                  <p>{row.kind === "agents" ? "Personagem" : "Criatura"}</p>
                </div>
                <div className="actions">
                  {row.kind === "agents" ? (
                    <>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(() =>
                            masterApi({ action: "revoke", id: row.id }),
                          )
                        }
                      >
                        Revogar link do jogador
                      </button>
                      <button onClick={() => setAgent(row.data)}>
                        Autorizar backup no GitHub
                      </button>
                    </>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const t = row.data;
                          const media = t.artId?.match(/^mesa-([a-f0-9]{64})$/);
                          let image: string | undefined;
                          if (media) {
                            const response = await fetch(
                              "/api/mestres/arte?id=" + media[1],
                            );
                            if (!response.ok)
                              throw Error("Imagem indisponível.");
                            const blob = await response.blob();
                            image = await new Promise<string>(
                              (resolve, reject) => {
                                const reader = new FileReader();
                                reader.onload = () =>
                                  resolve(String(reader.result));
                                reader.onerror = reject;
                                reader.readAsDataURL(blob);
                              },
                            );
                          }
                          await game.threatLibrary.publish({
                            action: "save",
                            threats: [media ? { ...t, artId: undefined } : t],
                            image,
                          });
                          game.setNotice(
                            "Criatura publicada no GitHub por Lyan.",
                          );
                        })
                      }
                    >
                      Autorizar e publicar no GitHub
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
          <section className="panel">
            <div className="section-title">
              <h2>Atividade do convidado</h2>
              <button disabled={busy} onClick={() => void run(reload)}>
                Atualizar
              </button>
            </div>
            {!panel.events.length && <p>Nenhuma atividade registrada.</p>}
            {[...panel.events, ...older].map((e) => (
              <p key={e.id}>
                <time dateTime={e.at}>
                  {new Date(e.at).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </time>{" "}
                · {e.action} · {e.label}
              </p>
            ))}
            {panel.events.length === 100 && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const last = older.at(-1) || panel.events.at(-1);
                    const r = await masterApi<{ events: Log[] }>(
                      undefined,
                      "/api/mestres/mesa?before=" + last?.id,
                    );
                    setOlder([...older, ...r.events]);
                    if (!r.events.length) game.setNotice("Fim do histórico.");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Ver atividades anteriores
              </button>
            )}
          </section>
        </>
      )}
      {agent && (
        <SaveSheetBackup agent={agent} onClose={() => setAgent(null)} />
      )}
    </>
  );
}
