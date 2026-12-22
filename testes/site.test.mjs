// O que o site precisa para abrir e se atualizar: node --test testes/

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const ler = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("a versão do sw.js é a mesma do pé do menu (app.js)", () => {
  const sw = ler("sw.js").match(/const VERSAO = "(v\d+)"/)?.[1];
  const app = ler("js/app.js").match(/const VERSAO = "(v\d+)"/)?.[1];
  assert.ok(sw, "VERSAO no sw.js");
  assert.equal(app, sw);
});

test("o sw.js guarda todos os arquivos do site", () => {
  const sw = ler("sw.js");
  for (const f of readdirSync(new URL("../js/", import.meta.url)).filter(f => f.endsWith(".js"))) {
    assert.ok(sw.includes(`"js/${f}"`), `js/${f} na lista do sw.js`);
  }
});
