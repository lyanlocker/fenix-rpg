"use client";
import { useState, useRef, useMemo } from "react";
import { BookOpen, Dices, Shield, Swords, Flame } from "lucide-react";
import type { CombatCommand } from "@/lib/combat-actions";
import type { Participant } from "@/lib/model";
import { parseThreatTest, type Threat } from "@/lib/threats";
import {
  failsCreatureTest,
  creatureDice,
  creaturePowers,
  creatureTests,
  isPool,
  powerDice,
  powerResistances,
} from "@/lib/creature-actions";
import { useGame } from "./game-shell";

const tabs = [
  ["Ataques", Swords],
  ["Poderes", Flame],
  ["Testes e resistências", Shield],
  ["Dados livres", Dices],
] as const;
type Props = {
  threat?: Threat;
  busy?: boolean;
  onAction?: (command: CombatCommand) => Promise<void>;
  targets?: Participant[];
  campaignId?: string | null;
  hidden?: boolean;
  name: string;
};
export default function CreatureSheetActions({
  threat,
  busy = false,
  onAction,
  targets = [],
  name,
  campaignId = null,
  hidden = true,
}: Props) {
  const game = useGame(),
    [tab, setTab] = useState<(typeof tabs)[number][0]>("Ataques"),
    [powerIndex, setPowerIndex] = useState(0),
    [target, setTarget] = useState(""),
    [formula, setFormula] = useState("1d20"),
    [sum, setSum] = useState(false),
    [label, setLabel] = useState("Teste livre"),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false),
    lock = useRef(false);
  const powers = useMemo(
      () => (threat ? creaturePowers(threat) : []),
      [threat],
    ),
    tests = useMemo(() => (threat ? creatureTests(threat) : {}), [threat]);
  const selectedPower = powers[Math.min(powerIndex, powers.length - 1)];
  const disabled = busy || pending;
  async function send(cmd: CombatCommand) {
    if (lock.current || disabled) return;
    lock.current = true;
    setPending(true);
    setMessage("");
    try {
      if (onAction)
        await onAction({
          ...cmd,
          targetIds:
            target && targets.some((p) => p.id === target) ? [target] : [],
        });
      else if (cmd.attackDice || cmd.damageDice) {
        const pool = cmd.attackDice
          ? parseThreatTest(
              (cmd.attackMode === "lowest" ? "-" : "") + cmd.attackDice,
            )
          : { attribute: 1, bonus: 0 };
        const r = await game.roll(
          null,
          name + " · " + cmd.note,
          pool.attribute,
          pool.bonus,
          cmd.damageDice || "",
          hidden,
          campaignId,
        );
        setMessage(cmd.note + " · " + r.total + " (" + r.expression + ")");
      } else setMessage("Poder preparado: " + cmd.note + ".");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  function roll(
    name: string,
    expression: string,
    damage = false,
    applyDamage = false,
    testAttack?: "melee" | "ranged" | "other",
  ) {
    if (!expression || (!damage && !isPool(expression))) {
      setLabel(name);
      setSum(damage);
      setTab("Dados livres");
      setFormula("");
      return;
    }
    void send({
      kind: "creatureRoll",
      note: name.slice(0, 300),
      testAttack,
      ...creatureDice(expression, damage),
      ...(applyDamage ? { applyDamage: true } : {}),
    });
  }
  function renderPower(p: (typeof powers)[number]) {
    return (
      <article key={powerIndex}>
        <small>{p.timing}</small>
        <strong>{p.name}</strong>
        <details>
          <summary>
            <BookOpen size={15} /> Regra do poder
          </summary>
          <p>{p.text}</p>
        </details>
        <div>
          {onAction && p.timing === "Presença" ? (
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                const dc = Number(new FormData(ev.currentTarget).get("dc"));
                void send({
                  kind: "presence",
                  resistance: { save: "Vontade", dc },
                });
              }}
            >
              <label>
                DT de Vontade
                <input
                  type="number"
                  name="dc"
                  required
                  min={1}
                  max={999}
                  defaultValue={p.text.match(/\bDT\s*(\d+)/i)?.[1]}
                />
              </label>
              <button disabled={disabled}>Pedir Vontade a todos</button>
            </form>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                void send({
                  kind: "creaturePower",
                  note: p.name.slice(0, 300),
                })
              }
            >
              {onAction ? "Registrar uso" : "Preparar poder"}
            </button>
          )}
          {onAction &&
            p.timing !== "Presença" &&
            target &&
            powerResistances(p.text).map((resistance) => (
              <button
                key={resistance.save + resistance.dc}
                type="button"
                disabled={disabled}
                onClick={() =>
                  void send({
                    kind: "creaturePower",
                    note: p.name.slice(0, 300),
                    resistance,
                  })
                }
              >
                Usar e testar {resistance.save} · DT {resistance.dc}
              </button>
            ))}
          {onAction &&
            !target &&
            powerResistances(p.text).length > 0 &&
            p.timing !== "Presença" && (
              <p>Escolha um alvo para testar a resistência.</p>
            )}
          {onAction && target && p.timing !== "Presença" && (
            <details>
              <summary>Informar resistência e DT</summary>
              <form onSubmit={e => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                void send({kind:"creaturePower", note:p.name.slice(0,300), resistance:{
                  save: fields.get("save") as "Fortitude" | "Reflexos" | "Vontade", dc:Number(fields.get("dc"))}});
              }}>
                <label>Resistência<select name="save">{["Fortitude","Reflexos","Vontade"].map(skill => <option key={skill}>{skill}</option>)}</select></label>
                <label>DT da habilidade<input name="dc" type="number" min={1} max={999} required /></label>
                <button disabled={disabled}>Pedir teste ao alvo</button>
              </form>
            </details>
          )}
          {powerDice(p.text).map((d) => (
            <span className="gm-dice-pair" key={d}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => roll(p.name + " · " + d, d, !isPool(d))}
              >
                Rolar {d}
              </button>
              {onAction && target && !isPool(d) && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => roll(p.name + " · " + d, d, true, true)}
                >
                  Propor {d} de dano aos PV
                </button>
              )}
            </span>
          ))}
        </div>
      </article>
    );
  }
  return (
    <section className="creature-sheet-actions" aria-label={"Ações de " + name}>
      <div
        className="creature-tabs"
        role="group"
        aria-label="Comandos da criatura"
      >
        {tabs.map(([t, Icon]) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            <Icon size={17} />
            {t}
          </button>
        ))}
      </div>
      {onAction && targets.length > 0 && (
        <label className="creature-target">
          Alvo da ação
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Sem alvo específico</option>
            {targets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {tab === "Ataques" && (
        <div className="creature-command-list">
          {threat?.attacks.map((a, i) => (
            <article key={i}>
              <strong>{a.name}</strong>
              <div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    roll(
                      "Ataque · " + a.name,
                      a.test,
                      false,
                      false,
                      /distância/i.test(a.name)
                        ? "ranged"
                        : /corpo a corpo/i.test(a.name)
                          ? "melee"
                          : "other",
                    )
                  }
                >
                  Atacar · {a.test || "informar dados"}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => roll("Dano · " + a.name, a.damage, true, true)}
                >
                  Dano · {a.damage || "informar dados"}
                </button>
              </div>
            </article>
          ))}
          {!threat?.attacks.length && (
            <p>
              Sem ataques cadastrados. Use os dados livres para rolar o ataque.
            </p>
          )}
        </div>
      )}
      {tab === "Poderes" && (
        <div className="creature-command-list">
          {powers.length > 0 ? (
            <label>
              Habilidade da criatura
              <select
                value={Math.min(powerIndex, powers.length - 1)}
                onChange={(e) => setPowerIndex(Number(e.target.value))}
              >
                {powers.map((power, index) => (
                  <option key={index} value={index}>
                    {power.name} · {power.timing}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>
              A ficha não traz um poder identificado. Consulte o texto da
              criatura ou registre a ação por nome.
            </p>
          )}
          {selectedPower && renderPower(selectedPower)}
          <details className="gm-disclosure">
            <summary>Poder por nome</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const title = String(
                  new FormData(e.currentTarget).get("power") || "",
                ).trim();
                if (title) void send({ kind: "creaturePower", note: title });
              }}
            >
              <label>
                Outro poder da ficha
                <input
                  name="power"
                  maxLength={150}
                  required
                  placeholder="Nome do poder"
                />
              </label>
              <button disabled={disabled}>
                {onAction ? "Usar poder por nome" : "Preparar por nome"}
              </button>
            </form>
          </details>
        </div>
      )}
      {tab === "Testes e resistências" && (
        <div className="creature-checks">
          {(
            [
              [
                "Resistências",
                Object.entries(tests).filter(([k]) =>
                  /^(Fortitude|Reflexos|Vontade)$/i.test(k),
                ),
              ],
              [
                "Perícias",
                Object.entries(tests).filter(
                  ([k]) => !/^(Fortitude|Reflexos|Vontade)$/i.test(k),
                ),
              ],
              [
                "Atributos",
                Object.entries(threat?.attributes || {}).map(([k, n]) => [
                  k,
                  n ? n + "d20" : "-2d20",
                ]),
              ],
            ] as [string, [string, string][]][]
          ).map(
            ([group, items]) =>
              items.length > 0 && (
                <section key={group}>
                  <h5>{group}</h5>
                  <div>
                    {items.map(([k, v]) => (
                      <button
                        type="button"
                        disabled={disabled}
                        key={k}
                        onClick={() =>
                          failsCreatureTest(threat?.id, k)
                            ? onAction
                              ? void send({
                                  kind: "creaturePower",
                                  note: "Reflexos · falha automática por Corpo Tentacular",
                                })
                              : setMessage(
                                  "Corpo Tentacular: falha automática em Reflexos.",
                                )
                            : roll(k, v)
                        }
                      >
                        {k}{" "}
                        <b>
                          {failsCreatureTest(threat?.id, k)
                            ? "falha automática"
                            : isPool(v)
                              ? v
                              : "informar dados"}
                        </b>
                      </button>
                    ))}
                  </div>
                </section>
              ),
          )}
          {!threat && (
            <p>
              Participante avulso. Use os dados livres para informar o teste.
            </p>
          )}
        </div>
      )}
      {tab === "Dados livres" && (
        <form
          className="creature-free"
          onSubmit={(e) => {
            e.preventDefault();
            void send({
              kind: "creatureRoll",
              note: label.trim() || "Rolagem livre",
              ...creatureDice(formula, sum),
            });
          }}
        >
          <label>
            Nome do teste
            <input
              value={label}
              maxLength={150}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label>
            Tipo de rolagem
            <select
              value={sum ? "dano" : "teste"}
              onChange={(e) => setSum(e.target.value === "dano")}
            >
              <option value="teste">Teste (maior d20 ou −2d20)</option>
              <option value="dano">Somar dados</option>
            </select>
          </label>
          <label>
            Fórmula
            <input
              required
              value={formula}
              placeholder={sum ? "2d6+3" : "3d20+15"}
              maxLength={sum ? 80 : 40}
              onChange={(e) => setFormula(e.target.value)}
            />
          </label>
          <button disabled={disabled}>Rolar dados</button>
        </form>
      )}
      {message && (
        <p role="status" className="creature-feedback">
          {message}
        </p>
      )}
    </section>
  );
}
