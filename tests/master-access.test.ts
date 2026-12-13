import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import {
  issueSession,
  masterRole,
  sessionName,
  requireMaster,
} from "../lib/server/master-access";
import { authorizeRpc } from "../lib/server/master-permissions";
import { proxy } from "../proxy";

test("somente o resoluto controla integrações e Melancolia", async () => {
  const old = process.env.FENIX_GITHUB_SESSION_SECRET;
  process.env.FENIX_GITHUB_SESSION_SECRET = randomBytes(32).toString("hex");
  try {
    const origin = "https://mesa.example";
    const request = (path: string, session = "") =>
      new NextRequest(origin + path, {
        headers: { cookie: sessionName + "=" + session },
      });
    const guest = issueSession("guest", origin),
      owner = issueSession("owner", origin);
    assert.equal(masterRole(request("/", guest)), "guest");
    assert.equal(
      masterRole(request("/", issueSession("guest", "https://outro.example"))),
      null,
    );
    assert.equal(masterRole(request("/", guest + ".modified")), null);
    assert.throws(() => requireMaster(request("/", "lyanlocker@gmail.com")));
    for (const token of ["", guest]) {
      assert.equal(
        (await proxy(request("/api/github/backups", token))).status,
        403,
      );
      await assert.rejects(
        authorizeRpc(request("/", token), "fenix_act_master", {}),
      );
      assert.equal((await proxy(request("/mestres", token))).status, 307);
    }
    assert.equal(
      (await proxy(request("/api/github/backups", owner))).status,
      200,
    );
    assert.equal((await proxy(request("/mestres", owner))).status, 200);
    assert.equal((await proxy(request("/campanhas", guest))).status, 200);
  } finally {
    if (old === undefined) delete process.env.FENIX_GITHUB_SESSION_SECRET;
    else process.env.FENIX_GITHUB_SESSION_SECRET = old;
  }
});
