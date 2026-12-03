"use client";
import { useState, useRef, useMemo } from "react";
import { Plus, Upload, Download } from "lucide-react";
import { useGame } from "./game-shell";
import { parseCatalog, normalize } from "@/lib/catalog";
import { bookCatalog, bookNames } from "@/lib/books";
import { protectionType } from "@/lib/sheet-passives";
import ElementFilter from "./element-filter";
import { catalogElement, matchesElement } from "@/lib/catalog-elements";
import type { Item } from "@/lib/rules";
import { Modal, download } from "./ui";
import ItemForm from "./item-form";
import ItemArtwork from "./item-artwork";
import RuleDetails from "./rule-details";
export function LibraryContent({
  kind,
  protectionsOnly = false,
  onChoose,
}: {
  kind?: Item["kind"];
  protectionsOnly?: boolean;
  onChoose?: (i: Item) => Promise<void>;
}) {
  const game = useGame(),
    [q, setQ] = useState(""),
    [filter, setFilter] = useState(kind || "Todos"),
    [source, setSource] = useState(""),
    [subtype, setSubtype] = useState(""),
    [element, setElement] = useState(""),
    [page, setPage] = useState(0),
    [editing, setEditing] = useState<Item | null>(null),
    input = useRef<HTMLInputElement>(null);
  const entries = useMemo(
    () => [...game.state.brews, ...bookCatalog],
    [game.state.brews],
  );
  const filtered = useMemo(
    () =>
      entries.filter(
        (i) =>
          (filter === "Todos" || i.kind === filter) &&
          (!onChoose || i.subtype !== "Maldição") &&
          (!protectionsOnly || !!protectionType(i)) &&
          (!source || i.bookId === source) &&
          (!subtype || i.subtype === subtype) &&
          matchesElement(i, element) &&
          normalize(
            [i.name, i.source, i.track, i.className, i.origin, protectionType(i) === "light" ? "armadura leve colete leve" : protectionType(i) === "heavy" ? "armadura pesada colete pesado" : ""].join(" "),
          ).includes(normalize(q)),
      ),
    [entries, filter, source, subtype, element, q, onChoose, protectionsOnly],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 24)),
    current = Math.min(page, pages - 1),
    subtypes = [
      ...new Set(
        entries
          .filter((i) => filter === "Todos" || i.kind === filter)
          .map((i) => i.subtype)
          .filter(Boolean),
      ),
    ].sort();
  async function upload(file?: File) {
    if (!file) return;
    try {
      if (file.size > 20000000) throw Error("A biblioteca deve ter até 20 MB.");
      const items = parseCatalog(JSON.parse(await file.text()));
      for (const i of items)
        await game.save("brews", {
          ...i,
          id: crypto.randomUUID(),
          version: 1,
          source: i.source || "Importado",
        });
      game.setNotice(items.length + " registros importados.");
    } catch (e) {
      game.setNotice((e as Error).message);
    } finally {
      if (input.current) input.current.value = "";
    }
  }
  return (
    <section className="library-workspace" aria-label="Consulta ao catálogo">
      <div className="library-search">
        <div className="list-tools">
          <input
            aria-label="Buscar na biblioteca"
            placeholder="Buscar por nome, classe ou trilha…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
          {!kind && (
            <select
              aria-label="Tipo de conteúdo"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setSubtype("");
                setPage(0);
              }}
            >
              {["Todos", "Arma", "Item", "Poder", "Ritual"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
        </div>
        <div className="catalog-filters">
          <label>
            Fonte
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todos os livros</option>
              {Object.entries(bookNames).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Categoria
            <select
              value={subtype}
              onChange={(e) => {
                setSubtype(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todas as categorias</option>
              {subtypes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <ElementFilter value={element} onChange={value => {setElement(value); setPage(0);}} />
        </div>
      </div>
      <div className="library-results-heading">
        <h2 aria-live="polite">{filtered.length.toLocaleString("pt-BR")} {filtered.length === 1 ? "resultado" : "resultados"}</h2>
        {(q || source || subtype || element || (!kind && filter !== "Todos")) && (
          <button onClick={() => {
            setQ(""); setSource(""); setSubtype(""); setElement(""); setFilter(kind || "Todos"); setPage(0);
          }}>Limpar filtros</button>
        )}
      </div>
      <details className="library-management">
        <summary>Criar, importar ou exportar conteúdo</summary>
        <div className="actions">
          <button
            onClick={() =>
              setEditing({
                id: crypto.randomUUID(),
                name: "",
                kind:
                  kind ||
                  (filter === "Todos" ? "Item" : (filter as Item["kind"])),
                quantity: 1,
                spaces: 0,
                damage: "",
                notes: "",
                source: "Conteúdo próprio",
              })
            }
          >
            <Plus size={16} />
            {onChoose ? "Criar e adicionar à ficha" : "Criar conteúdo"}
          </button>
          <button onClick={() => input.current?.click()}>
            <Upload size={16} />
            Importar biblioteca
          </button>
          <button
            onClick={() =>
              download("Fenix-biblioteca.json", { version: 1, items: entries })
            }
          >
            <Download size={16} />
            Exportar biblioteca
          </button>
          <input
            ref={input}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => void upload(e.target.files?.[0])}
          />
        </div>
      </details>
      <p className="help">
        Versões de livros
        diferentes permanecem identificadas pela fonte. Maldições são aplicadas
        pela própria arma, e não adicionadas como itens separados.
      </p>
      <div className="catalog-results">
        {filtered.slice(current * 24, (current + 1) * 24).map((i) => (
          <article className="sheet-item" data-element={catalogElement(i)} key={i.id}>
            <div className="section-title">
              <div className="entry-identity">
                <ItemArtwork item={i} thumbnail />
                <div>
                  <small className="entry-kind">{[i.kind, catalogElement(i)].filter(Boolean).join(" · ")}</small>
                  <h3>{i.name}</h3>
                  <p>
                    {i.subtype || i.kind} · {i.source || "Conteúdo próprio"}
                    {i.page ? " · PDF p. " + i.page : ""}
                  </p>
                </div>
              </div>
              {onChoose ? (
                <button
                  className="primary"
                  onClick={() =>
                    void onChoose({
                      ...i,
                      catalogId: i.catalogId || i.id,
                      id: crypto.randomUUID(),
                    }).catch(() => {
                      /* The picker displays the save error. */
                    })
                  }
                >
                  Adicionar à ficha
                </button>
              ) : (
                <button
                  onClick={() =>
                    setEditing({
                      ...i,
                      id: crypto.randomUUID(),
                      name: i.name + " (cópia)",
                      catalogId: i.catalogId || i.id,
                    })
                  }
                >
                  Criar cópia
                </button>
              )}
            </div>
            {i.kind === "Arma" && (
              <p>
                {i.damage || "Dano conforme descrição"} · Crítico{" "}
                {i.critical || "—"} · Alcance {i.range || "—"} · Categoria{" "}
                {i.category || "—"}
              </p>
            )}
            <RuleDetails item={i} showArtwork={false} />
          </article>
        ))}
      </div>
      {!filtered.length && (
        <p className="empty">
          Nenhum conteúdo encontrado. Experimente outro nome ou filtro.
        </p>
      )}
      <nav className="catalog-pagination" aria-label="Paginação da biblioteca">
        <button disabled={current === 0} onClick={() => setPage(current - 1)}>
          Anterior
        </button>
        <span>
          Página {current + 1} de {pages}
        </span>
        <button
          disabled={current >= pages - 1}
          onClick={() => setPage(current + 1)}
        >
          Próxima
        </button>
      </nav>
      {editing && (
        <ItemForm
          item={editing}
          onClose={() => setEditing(null)}
          onSave={async (i) => {
            const brew = {
              ...i,
              source: i.source || "Conteúdo próprio",
              version: 1,
            };
            if (onChoose)
              await onChoose({
                ...brew,
                id: crypto.randomUUID(),
                catalogId: brew.id,
              });
            await game.save("brews", brew);
          }}
        />
      )}
    </section>
  );
}
export function CatalogPicker({
  kind,
  protectionsOnly = false,
  onChoose,
  onClose,
}: {
  kind: Item["kind"];
  protectionsOnly?: boolean;
  onChoose: (i: Item) => Promise<void>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function choose(i: Item) {
    if (pending.current) throw Error("Aguarde o salvamento em andamento.");
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onChoose(i);
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível salvar na ficha.",
      );
      throw reason;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return (
    <Modal
      wide
      title={protectionsOnly ? "Proteções" : "Biblioteca"}
      onClose={() => {
        if (!pending.current) onClose();
      }}
    >
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {saving && <p role="status">Salvando na ficha…</p>}
      <fieldset disabled={saving}>
        <LibraryContent kind={kind} protectionsOnly={protectionsOnly} onChoose={choose} />
      </fieldset>
    </Modal>
  );
}
export default function Library() {
  return (
    <div className="page">
      <div className="page-heading archive-heading">
        <div>
          <h1>Biblioteca</h1>
          <p>Consulte armas, equipamentos, poderes e rituais pelos livros da sua mesa.</p>
        </div>
      </div>
      <LibraryContent />
    </div>
  );
}
