"use client";
import { markedRituals, ritualMark } from "@/lib/books";
import { rollDamageDice } from "@/lib/combat-dice";
import { monstrousElement } from "@/lib/catalog-elements";
import { useGame } from "./game-shell";
import ItemImagePicker from "./item-image-picker";
import { githubApi } from "@/lib/github-api";
import { useState } from "react";
import { Modal } from "./ui";
import { skillAttributes, accessoryType, type Item } from "@/lib/rules";
import { isAttributeIncrease, isDailyChoice, passiveChoices, matchesPower, protectionType } from "@/lib/sheet-passives";
import {baseChoices,customResourcePower,type ResourceBases} from "@/lib/resource-base";
import { effectiveCategory } from "@/lib/curses";
import { availableModifications, weaponType } from "@/lib/weapon-modifications";
export default function ItemForm({
  item,
  onSave,
  onClose,
  requireCircle = false,
  inventory,
}: {
  item: Item;
  onSave: (i: Item) => Promise<void>;
  onClose: () => void;
  requireCircle?: boolean;
  inventory?: Item[];
}) {
  const game = useGame();
  const [imageBusy, setImageBusy] = useState(false),
    [sendImage, setSendImage] = useState(true);
  const [i, setI] = useState(() => {
    const choice = monstrousElement(item);
    return !item.passiveChoice && choice ? {...item, passiveChoice: choice} : item;
  }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const accessory = accessoryType(i);
  const fixedAccessory = !!accessory && /^as\d{2}-/.test(i.catalogId || i.id);
  const marked = (i.catalogId || i.id) === ritualMark;
  const daily = isDailyChoice(i);
  const choices = passiveChoices(i);
  const text = (key: keyof Item, label: string, placeholder = "") => (
    <label key={key}>
      {label}
      <input
        maxLength={100}
        placeholder={placeholder}
        value={String(i[key] ?? "")}
        onChange={(e) => setI({ ...i, [key]: e.target.value })}
      />
    </label>
  );
  const area = (key: "notes" | "discente" | "verdadeiro", label: string) => (
    <label className="span-all">
      {label}
      <textarea
        rows={4}
        maxLength={10000}
        value={i[key] || ""}
        onChange={(e) => setI({ ...i, [key]: e.target.value })}
      />
    </label>
  );
  async function submit() {
    if (busy || imageBusy) return;
    setError("");
    if (!i.name.trim()) return setError("Informe o nome.");
    if (inventory && choices.length && !i.passiveChoice && (isDailyChoice(i) || matchesPower(i,"change") || matchesPower(i,"enhancement") || isAttributeIncrease(i)))
      return setError("Escolha a opção do poder para calcular seus efeitos.");
    if (requireCircle && i.kind === "Ritual" && !i.circle)
      return setError("Defina o círculo deste ritual antes de adicioná-lo.");
    if (accessory && !fixedAccessory && !i.accessorySkill)
      return setError("Selecione a perícia beneficiada pelo acessório.");
    if (accessory && i.extraSkill && i.accessorySkill === i.extraSkill)
      return setError("A função adicional deve beneficiar outra perícia.");
    if (i.kind === "Arma") {
      const compatible = new Set(
        availableModifications(i).map((entry) => entry.name),
      );
      const invalid = i.enhancements?.find(
        (entry) =>
          entry.subtype === "Modificação" && !compatible.has(entry.name),
      );
      if (invalid)
        return setError(
          `Remova ${invalid.name} antes de mudar o tipo da arma.`,
        );
    }
    try {
      if (i.damage) rollDamageDice(i.damage, () => 1);
      setBusy(true);
      let image = i.image;
      if (
        image?.startsWith("data:") &&
        sendImage &&
        game.threatLibrary.connected &&
        !game.access.isPlayer
      ) {
        image = (
          await githubApi<{ image: string }>("/api/github/item-image", "POST", {
            image,
          })
        ).image;
        setI((current) => ({ ...current, image }));
      }
      await onSave({ ...i, image, name: i.name.trim() });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title={item.name || `Adicionar ${item.kind.toLowerCase()}`}
      onClose={() => {
        if (!busy && !imageBusy) onClose();
      }}
    >
      <fieldset disabled={busy}>
        <div className="form-grid">
          <ItemImagePicker
            item={i}
            onChange={(image) => setI((current) => ({ ...current, image }))}
            onBusy={setImageBusy}
          />
          {i.image?.startsWith("data:") &&
            game.threatLibrary.connected &&
            !game.access.isPlayer && (
              <label className="check span-all">
                <input
                  type="checkbox"
                  checked={sendImage}
                  onChange={(e) => setSendImage(e.target.checked)}
                />
                Salvar a imagem no GitHub ao concluir (imagem pública).
              </label>
            )}
          {i.image?.startsWith("data:") && !game.threatLibrary.connected && (
            <p className="hint span-all">
              A imagem será guardada na ficha e no backup. O mestre pode
              conectar o GitHub em Agentes para enviar imagens ao repositório.
            </p>
          )}
          {text("name", "Nome")}
          {text("source", "Fonte / autoria")}
          {text("category", "Categoria")}
          {(i.kind === "Arma" || i.kind === "Item" || (i.kind === "Poder" && !choices.length)) && text("element","Elemento paranormal (quando aplicável)")}
          {customResourcePower(i) && <details className="span-all"><summary>Atributo-base de recursos deste poder</summary>
            <p className="hint">Configure os recursos que a descrição altera. A escolha para PE vale também para PD, salvo se o poder definir uma regra específica de Determinação.</p>
            {(["pv","pe","pd"] as const).map(key=><label key={key}>Atributo de {key.toUpperCase()}
              <select value={i.resourceBases?.[key] || ""} onChange={e=>setI({...i,resourceBases:{...i.resourceBases,[key]:e.target.value as ResourceBases[typeof key] || undefined}})}>
                <option value="">Usar a regra da ficha</option>
                {baseChoices.map(choice=><option key={choice}>{choice}</option>)}
              </select></label>)}
          </details>}
          {!!choices.length && <label>
            {marked ? "Ritual da mácula (1º círculo)" : daily ? "Elemento da etapa diária" : matchesPower(i,"rational") ? "Atributo dos PE / PD" : "Opção que altera o cálculo da ficha"}
            <select value={i.passiveChoice || ""} onChange={e=>setI({...i,passiveChoice:e.target.value || undefined,...(matchesPower(i,"enhancement") ? {element:e.target.value || undefined} : {}),dailyActive:i.dailyActive && !!e.target.value})}>
              <option value="">{matchesPower(i,"rational") ? "Maior entre PRE e INT" : "Selecione, se aplicável"}</option>
              {marked ? markedRituals.map(r => <option key={r.id} value={r.id}>{r.name} · {r.element}</option>) : choices.map(choice=><option key={choice}>{choice}</option>)}
            </select>
          </label>}
          {(matchesPower(i,"knowledge") || (matchesPower(i,"enhancement") && i.attuned)) && <label>Perícia com atributo substituído
            <select value={i.chosenSkill || ""} onChange={e=>setI({...i,chosenSkill:e.target.value || undefined})}>
              <option value="">Escolha uma perícia</option>{Object.keys(skillAttributes).map(s=><option key={s}>{s}</option>)}
            </select></label>}
          {matchesPower(i,"macabre") && <label className="check"><input type="checkbox" checked={!!i.usePresence} onChange={e=>setI({...i,usePresence:e.target.checked})}/>Manter o atributo habitual de esforço durante a etapa</label>}
          {daily && i.passiveChoice && <label className="check"><input type="checkbox" checked={!!i.dailyActive} onChange={e=>setI({...i,dailyActive:e.target.checked})}/>Etapa diária realizada (desmarque ao encerrar o efeito)</label>}
          {inventory && (matchesPower(i,"utility") || matchesPower(i,"favorite")) && <label>Item beneficiado
            <select value={i.targetItemId || ""} onChange={e=>setI({...i,targetItemId:e.target.value || undefined})}>
              <option value="">Escolha um item da ficha</option>
              {inventory.filter(entry=>entry.kind === "Item").map(entry=><option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>}
          {i.kind === "Item" && !fixedAccessory && !protectionType(i) && (
            <label>
              Tipo de acessório
              <select
                value={accessory || ""}
                onChange={(e) =>
                  setI({
                    ...i,
                    accessoryType: (e.target.value ||
                      undefined) as Item["accessoryType"],
                    equipped: !!e.target.value,
                  })
                }
              >
                <option value="">Item comum</option>
                <option value="Vestimenta">Vestimenta</option>
                <option value="Utensílio">Utensílio</option>
              </select>
            </label>
          )}
          {((i.kind === "Poder" && (i.subtype === "Poder paranormal" || /Afinidade\s*[:.]/i.test(i.notes) || i.name === "Surto Temporal")) ||
              (i.kind === "Ritual" && /requer[^.]*afinidade/i.test((i.discente || "") + " " + (i.verdadeiro || "")))) && (
              <label className="check span-all">
                <input
                  type="checkbox"
                  checked={!!i.attuned}
                  onChange={(e) => setI({ ...i, attuned: e.target.checked })}
                />{" "}
                Afinidade paranormal ativa (requer NEX 50%): aplicar a versão de
                afinidade descrita nesta regra.
              </label>
            )}
          {i.kind === "Item" &&
            text(
              "execution",
              "Execução / ação (opcional)",
              "padrão, movimento, livre ou completa",
            )}
          {accessory && (
            <>
              <label className="check span-all">
                <input
                  type="checkbox"
                  checked={i.equipped !== false}
                  onChange={(e) => setI({ ...i, equipped: e.target.checked })}
                />
                {accessory === "Vestimenta"
                  ? "Vestida (bônus ativo)"
                  : "Empunhado (bônus ativo)"}
              </label>
              {(i.enhancements || []).some(
                (entry) =>
                  entry.bookId === "01" &&
                  ["Vitalidade", "Esforço Adicional"].includes(entry.name),
              ) && (
                <label className="check span-all">
                  <input
                    type="checkbox"
                    checked={!!i.attuned}
                    onChange={(e) => setI({ ...i, attuned: e.target.checked })}
                  />
                  Efeito após um dia de uso ativado (Vitalidade/Esforço
                  Adicional)
                </label>
              )}
              {!fixedAccessory && <>
              <label>
                Perícia beneficiada
                <select
                  value={i.accessorySkill || ""}
                  onChange={(e) =>
                    setI({ ...i, accessorySkill: e.target.value })
                  }
                >
                  <option value="">Selecione uma perícia</option>
                  {Object.keys(skillAttributes)
                    .filter((s) => s !== "Luta" && s !== "Pontaria")
                    .map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                </select>
              </label>
              <label>
                Bônus do acessório
                <select
                  value={i.accessoryBonus || 2}
                  onChange={(e) =>
                    setI({ ...i, accessoryBonus: +e.target.value as 2 | 5 })
                  }
                >
                  <option value={2}>+2 básico</option>
                  <option value={5}>+5 aprimorado (categoria +I)</option>
                </select>
              </label>
              <label>
                Função adicional (opcional)
                <select
                  value={i.extraSkill || ""}
                  onChange={(e) =>
                    setI({ ...i, extraSkill: e.target.value || undefined })
                  }
                >
                  <option value="">Nenhuma</option>
                  {Object.keys(skillAttributes)
                    .filter(
                      (s) =>
                        s !== "Luta" &&
                        s !== "Pontaria" &&
                        s !== i.accessorySkill,
                    )
                    .map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                </select>
              </label>
              {i.extraSkill && (
                <label>
                  Bônus da função adicional
                  <select
                    value={i.extraBonus || 2}
                    onChange={(e) =>
                      setI({ ...i, extraBonus: +e.target.value as 2 | 5 })
                    }
                  >
                    <option value={2}>+2</option>
                    <option value={5}>+5 aprimorado (categoria +I)</option>
                  </select>
                </label>
              )}
              <p className="hint span-all">
                O bônus da perícia entra nos testes quando o acessório está em
                uso. Máximo de duas vestimentas ativas. Categoria efetiva:{" "}
                {effectiveCategory(i)}.
              </p>
              </>}
            </>
          )}
          {i.kind === "Arma" && (
            <>
              <label>
                Tipo de arma (modificações compatíveis)
                <select
                  value={weaponType(i)}
                  onChange={(e) =>
                    setI({
                      ...i,
                      weaponType: e.target.value as Item["weaponType"],
                    })
                  }
                >
                  <option>Corpo a corpo</option>
                  <option>Disparo</option>
                  <option>Arma de fogo</option>
                </select>
              </label>
              <label>
                Perícia de ataque
                <select
                  value={i.attackSkill || "Luta"}
                  onChange={(e) => setI({ ...i, attackSkill: e.target.value })}
                >
                  {Object.keys(skillAttributes).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Bônus adicional no ataque
                <input
                  type="number"
                  min={-100}
                  max={100}
                  value={i.attackBonus || 0}
                  onChange={(e) =>
                    setI({
                      ...i,
                      attackBonus: Math.max(
                        -100,
                        Math.min(100, Math.trunc(+e.target.value)),
                      ),
                    })
                  }
                />
              </label>
              {text("damage", "Dano", "Ex.: 1d6+2")}
              {text("critical", "Crítico", "Ex.: 19/x2")}
              {text("range", "Alcance", "Ex.: curto")}
              <p className="hint span-all">
                Ataque usa atributo e treinamento da perícia. Inclua Força e
                outros bônus aplicáveis na expressão de dano. Críticos são
                manuais.
              </p>
            </>
          )}
          {(i.kind === "Ritual" || i.kind === "Poder") && (
            <>
              <label>
                Custo em PE / PD
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={i.cost || 0}
                  onChange={(e) =>
                    setI({
                      ...i,
                      cost: Math.max(
                        0,
                        Math.min(999, Math.trunc(+e.target.value)),
                      ),
                    })
                  }
                />
              </label>
              {text(
                "execution",
                "Execução / ação",
                "padrão, movimento, livre ou completa",
              )}
              {text("range", "Alcance")}
              {text("target", "Alvo / área")}
              {text("duration", "Duração")}
              {text("damage", "Dano ou cura (opcional)", "Ex.: 2d6")}
              {i.kind === "Ritual" && (
                <>
                  {text("element", "Elemento")}
                  <label>
                    Círculo
                    <select
                      value={requireCircle ? i.circle || "" : i.circle || 1}
                      onChange={(e) => setI({ ...i, circle: +e.target.value })}
                    >
                      {requireCircle && (
                        <option value="">Selecione o círculo</option>
                      )}
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </>
          )}
          {(i.kind === "Item" || i.kind === "Arma") && (
            <>
              <label>
                Quantidade
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={i.quantity}
                  onChange={(e) =>
                    setI({
                      ...i,
                      quantity: Math.max(
                        1,
                        Math.min(999, Math.trunc(+e.target.value)),
                      ),
                    })
                  }
                />
              </label>
              <label>
                Espaços por unidade
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={i.spaces}
                  onChange={(e) =>
                    setI({
                      ...i,
                      spaces: Math.max(0, Math.min(100, +e.target.value)),
                    })
                  }
                />
              </label>
            </>
          )}
          {area("notes", "Descrição e efeito")}
          {i.kind === "Ritual" && (
            <>
              {area("discente", "Forma discente — efeito, custo e requisitos")}
              {area(
                "verdadeiro",
                "Forma verdadeira — efeito, custo e requisitos",
              )}
            </>
          )}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="wizard-actions">
        <button disabled={busy || imageBusy} onClick={onClose}>
          Cancelar
        </button>
        <button
          className="primary"
          disabled={busy || imageBusy}
          onClick={submit}
        >
          {busy ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </Modal>
  );
}
