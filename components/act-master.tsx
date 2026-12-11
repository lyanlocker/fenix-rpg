"use client";
import CombatManifestation from "./combat-manifestation";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { rpc } from "@/lib/share";
import { combatMasterKey } from "@/lib/shared-combat";
import { startVisiblePolling } from "@/lib/polling";
import {
  signed,
  projectedAverage,
  effectNames,
  type Preset,
  type Board,
  type Settings,
  type Delivery,
} from "@/lib/act-two";
import CampaignReputationBoard from "./act-board";
const Overlay = dynamic(() => import("./anomaly-overlay"), { ssr: false });
type Change = { id: string; before: number; after: number };
type RecordEntry = {
  id: string;
  kind: string;
  at: string;
  actor: string;
  detail: {
    reason?: string;
    target?: string;
    original?: string;
    changes?: Change[];
    before?: number;
    after?: number;
    npc?: string;
    practical?: string;
    support?: boolean;
    score?: number;
    scene?: string;
    gift?: string;
    preset?: Preset;
    effects?: Preset[];
  };
};
type Target = {
  dossier: {
    text: string;
    preset: Settings["preset"];
    visual?: string;
    motif?: string;
  }[];
  marked: boolean;
  theme: boolean;
  status: string;
  received: string | null;
};
type PrivateBoard = Board & {
  revision: number;
  pressure: number;
  trigger: string;
  first: string | null;
  automatic: boolean;
  individual: boolean;
  targets: Record<string, Target>;
  history: RecordEntry[];
};
type Reply = Omit<PrivateBoard, "members"> & {
  members: Board["members"] | null;
};
export default function ActMaster({
  id,
  area,
}: {
  id: string;
  area: "Reputação" | "Melancolia" | null;
}) {
  const token = combatMasterKey(id),
    [board, setBoard] = useState<PrivateBoard | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sync, setSync] = useState(""),
    [reputationTab, setReputationTab] = useState("Reputação"),
    [cityTab, setCityTab] = useState("Cidade"),
    [memberId, setMemberId] = useState("");
  const tab = area === "Reputação" ? reputationTab : cityTab;
  const [ids, setIds] = useState<string[]>([]),
    [absolute, setAbsolute] = useState(false),
    [amount, setAmount] = useState("0"),
    [reason, setReason] = useState(""),
    [pressure, setPressure] = useState("60"),
    [npc, setNpc] = useState(""),
    [scene, setScene] = useState(""),
    [practical, setPractical] = useState(""),
    [support, setSupport] = useState(false),
    [score, setScore] = useState("");
  const [target, setTarget] = useState(""),
    [automatic, setAutomatic] = useState(true),
    [individual, setIndividual] = useState(false),
    [moment, setMoment] = useState(0),
    [effects, setEffects] = useState<Preset[]>(["indicio"]),
    [combine, setCombine] = useState(false),
    [position, setPosition] = useState<Settings["position"]>("cantos"),
    [intensity, setIntensity] = useState(1),
    [duration, setDuration] = useState(10),
    [phrase, setPhrase] = useState<string | null>(null),
    [preview, setPreview] = useState<Delivery | null>(null);
  const current = useRef<PrivateBoard | null>(null),
    seq = useRef(0),
    lock = useRef(false),
    live = useRef(false),
    refresh = useRef(() => {}),
    retry = useRef<{ key: string; id: string; revision: number } | null>(null);
  function apply(value: Reply | null) {
    const old = current.current;
    const next = value
      ? { ...value, members: value.members || old?.members || [] }
      : null;
    current.current = next;
    setBoard(next);
    setError("");
    setSync(new Date().toLocaleTimeString("pt-BR"));
    if (next && !old) {
      setTarget(next.first || next.members[0]?.id || "");
      setPressure(String(next.pressure));
      setAutomatic(next.automatic);
      setIndividual(next.individual);
    }
  }
  useEffect(() => {
    if (!token || process.env.NEXT_PUBLIC_FENIX_BACKEND !== "neon") return;
    live.current = true;
    async function read() {
      if (lock.current) return false;
      const n = ++seq.current;
      try {
        const v = await rpc<Reply | null>("fenix_act_master", {
          requested_campaign_id: id,
          master_token: token,
          command: { known: current.current?.version },
        });
        if (live.current && n === seq.current) apply(v);
        return !!v;
      } catch (e) {
        if (live.current && n === seq.current) setError((e as Error).message);
        throw e;
      }
    }
    refresh.current = () => {
      void read().catch(() => {});
    };
    const stop = startVisiblePolling(read, 3000);
    return () => {
      live.current = false;
      seq.current++;
      stop();
    };
  }, [id, token]);
  async function run(operation: string, values: Record<string, unknown> = {}) {
    if (lock.current || !current.current) return;
    const key = JSON.stringify([operation, values]);
    const r =
      retry.current?.key === key
        ? retry.current
        : { id: crypto.randomUUID(), revision: current.current.revision, key };
    retry.current = r;
    lock.current = true;
    seq.current++;
    setBusy(true);
    try {
      const v = await rpc<Reply>("fenix_act_master", {
        requested_campaign_id: id,
        master_token: token,
        operation,
        command: {
          ...values,
          id: r.id,
          revision: r.revision,
          known: current.current.version,
        },
      });
      if (live.current) apply(v);
      retry.current = null;
    } catch (e) {
      if (live.current) setError((e as Error).message);
      if ([400, 403, 409].includes((e as { status: number }).status))
        retry.current = null;
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  if (!board)
    return (
      area && (
        <section className="panel gm-pane">
          <h2>{area}</h2>
          <p role="status">
            {error ||
              (!token
                ? "Esta ferramenta usa a chave de mestre da campanha com Ato II publicado. Abra a campanha no navegador que possui a chave."
                : sync
                  ? "Esta campanha ainda não tem um Ato II disponível."
                  : "Consultando o Ato II da campanha…")}
          </p>
          {token && (
            <button onClick={() => refresh.current()}>Atualizar</button>
          )}
        </section>
      )
    );
  const member =
    board.members.find((m) => m.id === memberId) || board.members[0];
  const name = (id?: string | null) =>
      board.members.find((m) => m.id === id)?.name || "",
    sel = board.targets[target],
    dossier = sel?.dossier || [],
    settings: Settings = {
      preset: effects[0],
      effects,
      position,
      intensity,
      text: effects.includes("pergunta")
        ? (phrase ?? dossier[moment]?.text ?? "").trim()
        : undefined,
      motif: dossier[moment]?.motif,
    };
  const readyToSend =
    effects.length > 0 && (!effects.includes("pergunta") || !!settings.text);
  function chooseEffect(value: Preset) {
    if (!combine) {
      setEffects([value]);
      return;
    }
    setEffects((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }
  const average = projectedAverage(board.members, ids, +amount, absolute),
    valid =
      amount.trim() !== "" &&
      Number.isInteger(+amount) &&
      Math.abs(+amount) <= (absolute ? 100 : 200);
  const p = board.pressure,
    stage =
      p <= 20
        ? "Esperança predominante"
        : p <= 40
          ? "Vínculos preservados"
          : p <= 60
            ? "Culpa e isolamento"
            : p <= 80
              ? "Sofrimento crescente"
              : p < 100
                ? "Vulnerabilidade grave"
                : "Ponto de crise";
  return (
    <>
      <CombatManifestation events={board.sceneCasts || []} />
      {area && (
        <section className="act-master panel gm-pane">
          <h2>{area}</h2>
          <nav aria-label="Abas do ato">
            {(area === "Reputação"
              ? ["Reputação", "Histórico"]
              : ["Cidade", "Manifestação", "Histórico"]
            ).map((v) => (
              <button
                key={v}
                aria-pressed={v === tab}
                onClick={() => {
                  (area === "Reputação" ? setReputationTab : setCityTab)(v);
                  setPreview(null);
                }}
              >
                {v}
              </button>
            ))}
          </nav>
          {error && <p role="alert">{error}</p>}
          <fieldset disabled={busy}>
            <legend>{tab}</legend>
            {tab === "Reputação" && (
              <>
                <div className="gm-reputation">
                  <label>
                    Personagem
                    <select
                      value={member?.id || ""}
                      onChange={(e) => setMemberId(e.target.value)}
                    >
                      {board.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {member ? (
                    <p className="gm-score" aria-live="polite">
                      {member.name} <strong>{signed(member.value)}</strong>
                    </p>
                  ) : (
                    <p>Nenhum personagem no Ato II.</p>
                  )}
                  <div
                    className="gm-steps"
                    role="group"
                    aria-label="Ajustar reputação"
                  >
                    {[-10, -5, -3, -1, 1, 3, 5, 10].map((delta) => (
                      <button
                        key={delta}
                        disabled={!member}
                        aria-label={member?.name + " " + signed(delta)}
                        onClick={() =>
                          member &&
                          void run("reputação", {
                            agents: [member.id],
                            delta,
                            reason,
                          })
                        }
                      >
                        {signed(delta)}
                      </button>
                    ))}
                  </div>
                  <label>
                    Motivo do ajuste
                    <input
                      value={reason}
                      maxLength={300}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                </div>
                <details className="act-controls">
                  <summary>Ajuste em grupo ou valor exato</summary>
                  {board.members.map((m) => (
                    <label key={m.id} className="act-member">
                      <input
                        type="checkbox"
                        checked={ids.includes(m.id)}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...ids, m.id]
                              : ids.filter((id) => id !== m.id),
                          )
                        }
                      />
                      {m.name}
                    </label>
                  ))}
                  <label>
                    Tipo de ajuste{" "}
                    <select
                      value={absolute ? "valor" : "ajuste"}
                      onChange={(e) => setAbsolute(e.target.value === "valor")}
                    >
                      <option value="ajuste">Somar ou subtrair</option>
                      <option value="valor">Definir valor</option>
                    </select>
                  </label>
                  <label>
                    Valor{" "}
                    <input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <p>
                    Média após o ajuste{" "}
                    {valid && average !== null ? signed(average, 1) : "—"}
                  </p>
                  <button
                    disabled={!ids.length || !valid}
                    onClick={() =>
                      void run("reputação", {
                        agents: ids,
                        [absolute ? "value" : "delta"]: +amount,
                        reason,
                      })
                    }
                  >
                    Aplicar aos selecionados ({ids.length})
                  </button>
                </details>
                <details className="gm-disclosure">
                  <summary>
                    Reputação da equipe ·{" "}
                    {board.average === null ? "—" : signed(board.average, 1)}
                  </summary>
                  <CampaignReputationBoard board={board} />
                </details>
              </>
            )}
            {tab === "Cidade" && (
              <>
                <h3>Melancolia da cidade</h3>
                <p>
                  <strong>{p} / 100</strong> · {stage}
                </p>
                <progress
                  aria-label="Melancolia da cidade"
                  max={100}
                  value={p}
                />
                <div>
                  {[-5, -3, -1, 1, 3, 5].map((d) => (
                    <button
                      key={d}
                      onClick={() =>
                        void run("melancolia", { delta: d, reason })
                      }
                    >
                      {signed(d)}
                    </button>
                  ))}
                </div>
                <label>
                  Motivo{" "}
                  <input
                    value={reason}
                    maxLength={300}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <label>
                  Valor manual{" "}
                  <input
                    type="number"
                    value={pressure}
                    onChange={(e) => setPressure(e.target.value)}
                  />
                </label>
                <button
                  disabled={
                    !pressure.trim() ||
                    !Number.isInteger(+pressure) ||
                    +pressure < 0 ||
                    +pressure > 100
                  }
                  onClick={() =>
                    void run("melancolia", { value: +pressure, reason })
                  }
                >
                  Definir Melancolia
                </button>
                <details className="act-controls">
                  <summary>Registrar ajuda a NPC</summary>
                  <label>
                    NPC{" "}
                    <input
                      value={npc}
                      maxLength={120}
                      onChange={(e) => setNpc(e.target.value)}
                    />
                  </label>
                  <label>
                    Cena ou missão{" "}
                    <input
                      value={scene}
                      maxLength={120}
                      onChange={(e) => setScene(e.target.value)}
                    />
                  </label>
                  <label>
                    Ajuda prática{" "}
                    <input
                      value={practical}
                      maxLength={300}
                      onChange={(e) => setPractical(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={support}
                      onChange={(e) => setSupport(e.target.checked)}
                    />
                    Houve conversa de acolhimento
                  </label>
                  <label>
                    Diplomacia{" "}
                    <input
                      type="number"
                      value={score}
                      onChange={(e) => setScore(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={
                      !npc.trim() ||
                      !scene.trim() ||
                      (support && (!score.trim() || !Number.isInteger(+score)))
                    }
                    onClick={() =>
                      void run("npc", {
                        npc,
                        scene,
                        practical,
                        support,
                        score: score ? +score : null,
                      })
                    }
                  >
                    Confirmar ajuda (
                    {support && +score >= 15
                      ? +score >= 25
                        ? "−5"
                        : +score >= 20
                          ? "−3"
                          : "−1"
                      : "0"}{" "}
                    Melancolia)
                  </button>
                </details>
              </>
            )}
            {tab === "Manifestação" && (
              <>
                <details className="act-controls">
                  <summary>Gatilho de primeiro uso · {board.trigger}</summary>
                  <p role="status">
                    Gatilho {board.trigger}
                    {board.first ? " · " + name(board.first) : ""}
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      checked={automatic}
                      onChange={(e) => setAutomatic(e.target.checked)}
                    />
                    Indício automático de 4 segundos
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={individual}
                      onChange={(e) => setIndividual(e.target.checked)}
                    />
                    Primeiro uso por personagem
                  </label>
                  <button
                    onClick={() => void run("armar", { automatic, individual })}
                  >
                    {board.trigger === "desarmado"
                      ? "Armar gatilho"
                      : "Rearmar gatilho"}
                  </button>
                  <button onClick={() => void run("desarmar")}>Desarmar</button>
                </details>
                <div className="act-director">
                  <div className="act-target">
                    <label>
                      Agente{" "}
                      <select
                        aria-label="Agente"
                        value={target}
                        onChange={(e) => {
                          setTarget(e.target.value);
                          setPhrase(null);
                          setMoment(0);
                          setIntensity(1);
                          setEffects(["indicio"]);
                          setCombine(false);
                          setDuration(10);
                          setPreview(null);
                        }}
                      >
                        {board.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {sel && (
                      <p>
                        {sel.marked ? "Marcado" : "Sem marca"} · {sel.status}
                        {sel.received
                          ? " · Recebido às " +
                            new Date(sel.received).toLocaleTimeString("pt-BR")
                          : ""}
                        {sel.theme ? " · Sombra ativa" : ""}
                      </p>
                    )}
                  </div>
                  <div className="act-script">
                    <div className="act-layer-title">
                      <h3>Efeitos da cena</h3>
                      <label>
                        <input
                          type="checkbox"
                          checked={combine}
                          onChange={(e) => {
                            setCombine(e.target.checked);
                            if (!e.target.checked)
                              setEffects([effects[0] || "indicio"]);
                          }}
                        />
                        Combinar efeitos
                      </label>
                    </div>
                    <div
                      className="act-layer-picker"
                      role="group"
                      aria-label="Efeitos da cena"
                    >
                      {(Object.keys(effectNames) as Preset[]).map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={effects.includes(value)}
                          onClick={() => chooseEffect(value)}
                        >
                          {effectNames[value]}
                        </button>
                      ))}
                    </div>
                    {effects.includes("pergunta") && (
                      <div className="act-speech-editor">
                        {dossier.length > 0 && (
                          <label>
                            Fala do dossiê
                            <select
                              value={moment}
                              onChange={(e) => {
                                const i = Number(e.target.value);
                                setMoment(i);
                                setPhrase(dossier[i]?.text || "");
                              }}
                            >
                              {dossier.map((_, i) => (
                                <option value={i} key={i}>
                                  {[
                                    "I · Indício",
                                    "II · Intrusão",
                                    "III · Confronto",
                                  ][i] || String(i + 1)}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label>
                          Pergunta ou frase
                          <textarea
                            rows={3}
                            maxLength={400}
                            value={phrase ?? dossier[moment]?.text ?? ""}
                            onChange={(e) => setPhrase(e.target.value)}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
                <details className="act-controls">
                  <summary>
                    Direção de cena ·{" "}
                    {["Indício", "Intrusão", "Confronto"][intensity - 1]}
                  </summary>
                  {effects.some(
                    (v) => v === "maos" || v === "olhos" || v === "pergunta",
                  ) && (
                    <label>
                      Posição{" "}
                      <select
                        aria-label="Posição"
                        value={position}
                        onChange={(e) =>
                          setPosition(e.target.value as Settings["position"])
                        }
                      >
                        {["cantos", "lateral", "topo"].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Intensidade{" "}
                    <select
                      aria-label="Intensidade"
                      value={intensity}
                      onChange={(e) => setIntensity(+e.target.value)}
                    >
                      {[1, 2, 3].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Duração{" "}
                    <select
                      aria-label="Duração"
                      value={duration}
                      onChange={(e) => setDuration(+e.target.value)}
                    >
                      {Array.from({ length: 11 }, (_, i) => i + 2).map((v) => (
                        <option key={v} value={v}>
                          {v} segundos
                        </option>
                      ))}
                      <option value={0}>Até o mestre encerrar</option>
                    </select>
                  </label>
                </details>
                <div className="act-command">
                  <button
                    disabled={!readyToSend}
                    onClick={() =>
                      setPreview({
                        id: crypto.randomUUID(),
                        settings,
                        deadline: duration
                          ? Date.now() + duration * 1000
                          : null,
                      })
                    }
                  >
                    Prévia local
                  </button>
                  <button
                    disabled={!sel || !readyToSend}
                    className="primary"
                    onClick={() =>
                      void run("enviar", { target, ...settings, duration })
                    }
                  >
                    Enviar ao agente
                  </button>
                </div>
                <details className="act-controls">
                  <summary>Controlar a ficha de {name(target)}</summary>
                  <button
                    disabled={!sel}
                    onClick={() => void run("tema", { target, intensity })}
                  >
                    Ativar sombra persistente
                  </button>
                  <button
                    disabled={!sel}
                    onClick={() => void run("encerrar", { target })}
                  >
                    Encerrar efeito
                  </button>
                  <button
                    disabled={!sel}
                    onClick={() => void run("restaurar", { target })}
                  >
                    Restaurar ficha
                  </button>
                </details>
                {preview && (
                  <>
                    <button
                      className="act-stop-preview"
                      onClick={() => setPreview(null)}
                    >
                      Encerrar prévia
                    </button>
                    <Overlay
                      preview
                      effect={preview}
                      theme={0}
                      onExpire={() => setPreview(null)}
                    />
                  </>
                )}
              </>
            )}
            {tab === "Histórico" && (
              <ol className="act-history">
                {board.history.map((h) => (
                  <li key={h.id}>
                    <strong>{h.kind}</strong> ·{" "}
                    {new Date(h.at).toLocaleString("pt-BR")} ·{" "}
                    {name(h.actor) || h.actor} {name(h.detail.target)}{" "}
                    {h.detail.reason}{" "}
                    {(
                      h.detail.effects ??
                      (h.detail.preset ? [h.detail.preset] : [])
                    )
                      .map((v) => effectNames[v] ?? v)
                      .join(" + ")}{" "}
                    {h.detail.gift}
                    {h.detail.changes?.map((c) => (
                      <span key={c.id}>
                        {name(c.id)} · {signed(c.before)} → {signed(c.after)}
                      </span>
                    ))}
                    {h.detail.before !== undefined && (
                      <span>
                        {h.detail.before} → {h.detail.after}
                      </span>
                    )}
                    {h.detail.npc && (
                      <span>
                        {h.detail.npc} · {h.detail.scene} · {h.detail.practical}{" "}
                        ·{" "}
                        {h.detail.support
                          ? "Com acolhimento"
                          : "Sem acolhimento"}{" "}
                        · Diplomacia {h.detail.score ?? "—"}
                      </span>
                    )}
                    {h.kind === "reputação" &&
                      !board.history.some(
                        (x) => x.detail.original === h.id,
                      ) && (
                        <button
                          onClick={() =>
                            void run("desfazer", { original: h.id })
                          }
                        >
                          Desfazer ajuste
                        </button>
                      )}
                  </li>
                ))}
              </ol>
            )}
          </fieldset>
          <p className="act-sync">
            {sync && "Sincronizado às " + sync}{" "}
            <button onClick={() => refresh.current()}>Atualizar</button>
          </p>
        </section>
      )}
    </>
  );
}
