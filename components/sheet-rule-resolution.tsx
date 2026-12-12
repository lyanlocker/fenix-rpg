"use client";
import type { Agent, Resource } from "@/lib/rules";
import { conditionDefinitions as conditionList } from "@/lib/conditions";
import { resolveSheetRule } from "@/lib/secret-scene";

export default function SheetRuleResolution({
  agent,
  busy,
  apply,
}: {
  agent: Agent;
  busy: boolean;
  apply: (resolve: () => Partial<Agent>) => void;
}) {
  const effort = agent.determination ? "pd" : "pe";
  return (
    <details>
      <summary>Aplicar efeito situacional na minha ficha</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          apply(() =>
            resolveSheetRule(
              agent,
              values.get("resource") as Resource,
              Number(values.get("amount")),
              String(values.get("condition") || ""),
            ),
          );
        }}
      >
        <label>
          Recurso
          <select name="resource">
            <option value="pv">PV</option>
            <option value={effort}>{effort.toUpperCase()}</option>
            <option value="san">SAN</option>
          </select>
        </label>
        <label>
          Valor previsto pela regra (negativo para perda)
          <input
            name="amount"
            type="number"
            min="-10000"
            max="10000"
            step="1"
            defaultValue="0"
            required
          />
        </label>
        <label>
          Condição recebida
          <select name="condition">
            <option value="">Nenhuma</option>
            {conditionList.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <button disabled={busy}>Aplicar na ficha</button>
      </form>
    </details>
  );
}
