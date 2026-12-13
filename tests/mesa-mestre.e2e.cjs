// Rode contra um build Neon com node --import tsx tests/mesa-mestre.e2e.cjs. As chamadas de campanha usam dados de teste.
const assert = require("node:assert/strict");
const root = require("node:path").resolve(__dirname, "..");
const base = process.env.FENIX_TEST_URL || "http://127.0.0.1:3000";
const { chromium } = require(root + "/node_modules/@playwright/test");
const { newAgent } = require(root + "/lib/rules");
const { participantFromThreat, participantFromAgent } = require(
  root + "/lib/combat",
);
const { emptyLedger } = require(root + "/lib/combat-actions");
const { publishedThreatLibrary } = require(root + "/lib/threat-library");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.FENIX_TEST_BROWSER || undefined,
    args: ["--no-sandbox"],
  });
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
      });
      const {sessionName,issueSession}=require(root+"/lib/server/master-access");
      await ctx.setExtraHTTPHeaders({Cookie:sessionName+"="+issueSession("owner",new URL(base).origin)});
      const cid = crypto.randomUUID(),
        aid = newAgent("Agente de ensaio");
      aid.campaign_id = cid;
      const monsters = ["Taotie", "Nian"].map((n) =>
        participantFromThreat(
          publishedThreatLibrary.threats.find((t) => t.name.startsWith(n)),
        ),
      );
      let encounter = {
        id: crypto.randomUUID(),
        campaign_id: cid,
        name: "Ensaio da mesa",
        started: true,
        active: true,
        turn: 0,
        round: 1,
        sharedRevision: 1,
        participants: [...monsters, participantFromAgent(aid)],
        combat: emptyLedger(),
      };
      const state = {
        campaigns: [
          {
            id: cid,
            name: "Ensaio",
            description: "",
            element: "Medo",
            notes: "",
            rules: "Básico",
          },
        ],
        agents: [aid],
        encounters: [encounter],
        rolls: [],
        brews: [],
      };
      const board = {
        title: "Ensaio",
        version: "1",
        average: 0,
        revision: 1,
        pressure: 40,
        targets: {},
        history: [],
        automatic: false,
        individual: false,
        members: [{ id: aid.id, name: aid.name, value: 0, portrait: null }],
      };
      await ctx.addInitScript(
        ({ state, cid, id }) => {
          localStorage.setItem(
            "fenix.workspace.v1",
            JSON.stringify({ version: 1, state }),
          );
          localStorage.setItem(
            "fenix.combat-keys.v1",
            JSON.stringify({ [cid]: "a".repeat(64) }),
          );
          localStorage.setItem(
            "fenix.share-links.v1",
            JSON.stringify({
              [id]: {
                playerToken: "b".repeat(64),
                masterToken: "c".repeat(64),
              },
            }),
          );
        },
        { state, cid, id: aid.id },
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/api/**", async (route) => {
        let name, body;
        try {
          ({ name, body } = route.request().postDataJSON() || {});
        } catch {}
        let payload = route.request().url().endsWith("/api/mestres/acesso") ? {role:"owner"} : null;
        if (name === "fenix_act_master") {
          if (body.operation === "reputação") {
            assert.deepEqual(body.command.agents, [aid.id]);
            board.members[0].value += body.command.delta;
            board.average = board.members[0].value;
            board.version = String(++board.revision);
          }
          payload = board;
        }
        if (name === "fenix_sync_master_combat")
          payload = {
            version: String(encounter.sharedRevision),
            unchanged: false,
            payload: { encounter, revision: encounter.sharedRevision },
          };
        if (name === "fenix_save_combat") {
          encounter = {
            ...body.encounter_data,
            sharedRevision: encounter.sharedRevision + 1,
          };
          payload = { encounter, revision: encounter.sharedRevision };
        }
        if (name === "fenix_sync_shared_agent")
          payload = { unchanged: true, versions: {} };
        await route.fulfill({
          body: JSON.stringify(payload),
          contentType: "application/json",
        });
      });
      try {
        await page.goto(new URL("/campanhas", base).href);
        const nav = page.getByRole("navigation", {
          name: "Ferramentas do mestre",
        });
        const combatNav = page.getByRole("navigation", {
          name: "Ferramentas do combate",
        });
        await nav.waitFor();
        await combatNav.waitFor();
        const btn = (n, t) => n.getByRole("button", { name: t, exact: true });
        const checkWidth = async (label) => {
          const v = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            window.innerWidth,
          ]);
          assert.ok(v[0] <= v[1] + 1, label + " horizontal " + v);
        };
        await checkWidth("combate");
        await btn(nav, "Reputação").click();
        const add = btn(page, "Agente de ensaio +5");
        await add.waitFor();
        const box = await add.boundingBox();
        assert.ok(
          box && box.y + box.height <= page.viewportSize().height,
          "ajuste visível na primeira tela",
        );
        await add.click();
        await page.waitForFunction(
          () =>
            document.querySelector(".gm-score strong")?.textContent === "+5",
        );
        await checkWidth("reputação");
        await btn(nav, "Melancolia").click();
        await page
          .getByRole("button", { name: "Manifestação", exact: true })
          .waitFor();
        await btn(nav, "Elenco").click();
        await page
          .getByRole("heading", { name: "Elenco", exact: true })
          .waitFor();
        await btn(nav, "Combate").click();
        await page
          .getByRole("button", { name: /Ver controles de Nian/ })
          .click();
        assert.equal(
          await page.getByLabel("Controles do participante").inputValue(),
          monsters[1].id,
        );
        await btn(combatNav, "Dano e cura").click();
        await page.getByLabel("Alvo do dano ou cura").waitFor();
        await btn(combatNav, "Histórico").click();
        await btn(combatNav, "Apresentação").click();
        await btn(combatNav, "Turno").click();
        await page.getByLabel("Criatura em foco").selectOption(monsters[0].id);
        await btn(
          page.getByRole("group", { name: "Comandos da criatura" }),
          "Poderes",
        ).click();
        const choices = page.getByLabel("Habilidade da criatura");
        const power = choices
          .locator("option")
          .filter({ hasText: "BANQUETE PROFANO" });
        await choices.selectOption(await power.getAttribute("value"));
        await page
          .getByLabel("Alvo da ação")
          .selectOption(encounter.participants[2].id);
        await page
          .getByRole("button", { name: /Usar e testar Vontade/ })
          .waitFor();
        await btn(page, "Próximo turno").click();
        await page.waitForFunction(
          (id) =>
            document.querySelector(".creature-console-title select")?.value ===
            id,
          monsters[1].id,
        );
        await checkWidth("turno");
        assert.deepEqual(errors, []);
        console.log(width, "OK");
      } catch (err) {
        console.error("Falha na mesa de teste a " + width + " px");
        throw err;
      }
      await ctx.close();
    }
  } finally {
    await browser.close().catch(() => {});
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
