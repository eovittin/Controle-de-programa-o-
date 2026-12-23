// O KM só por rodovia federal (conjunto com AET): node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { rede, calcularKm, jaCalculado, tipoDaVia, trechosDaRota, sequenciaBR, resumoBR, resumoMaisCurta, foraDaBR, soBR, linkMapa } from "../js/rota.js";
import { caminhoPorBR, carregarMalha } from "../js/malha-br.js";

const FORTALEZA = { lat: -3.7319, lon: -38.5267 };
const JOAO_CAMARA = { lat: -5.5379, lon: -35.8199 };
const MOSSORO = { lat: -5.1880, lon: -37.3440 };
const NATAL = { lat: -5.7950, lon: -35.2090 };

// um passo e uma rota no formato do OSRM (steps=true)
const passo = (ref, km, name = "", onde = [-37, -5]) => ({ ref, name, distance: km * 1000, maneuver: { location: onde } });
const rota = (...passos) => ({ distance: passos.reduce((s, p) => s + p.distance, 0), legs: [{ steps: passos }] });

test("o tipo da via: BR, estadual ou sem rodovia", () => {
  assert.equal(tipoDaVia("BR-304"), "br");
  assert.equal(tipoDaVia("BR-110; BR-304"), "br");
  assert.equal(tipoDaVia("RN-118"), "estadual");
  assert.equal(tipoDaVia("CE-040; CE-025"), "estadual");
  assert.equal(tipoDaVia(""), "local");
  assert.equal(tipoDaVia(undefined), "local");
});

test("os trechos da rota: o que é BR, o acesso, a travessia de cidade e o que sai da BR", () => {
  const r = trechosDaRota(rota(
    passo("", 3, "Rua A"),                // acesso: não conta
    passo("BR-304", 100),
    passo("", 5, "Avenida da Cidade"),    // travessia curta: não conta
    passo("BR-304", 20),
    passo("RN-118", 20),                  // estadual no meio: conta
    passo("", 15, "Estrada do Óleo"),     // estrada sem rodovia longa no meio: conta
    passo("BR-110; BR-304", 10),
    passo("BR-110", 30),
    passo("", 2, "Rua B")));
  assert.equal(r.km, 205);
  assert.equal(r.naoBR, 35);
  assert.equal(r.brKm, 160);
  assert.equal(r.semBR, false);
  assert.deepEqual(r.foraVias, [{ via: "RN-118", km: 20 }, { via: "Estrada do Óleo", km: 15 }]);
  assert.deepEqual(r.vias, ["BR-304", "BR-110"]);
  assert.deepEqual(r.trechos.map(t => t.onde), ["inicio", "meio", "meio", "meio", "meio", "meio", "meio", "meio", "fim"]);

  // estadual no acesso também sai da BR; sem nenhuma BR, tudo é acesso
  assert.equal(trechosDaRota(rota(passo("RN-012", 8), passo("BR-101", 50))).naoBR, 8);
  const sem = trechosDaRota(rota(passo("RN-404", 55), passo("RN-118", 21)));
  assert.equal(sem.semBR, true);
  assert.equal(sem.naoBR, 76);
});

test("a sequência de BRs junta as que andam juntas e esquece o desvio curto", () => {
  const br = (via, km) => ({ tipo: "br", via, km });
  assert.deepEqual(sequenciaBR([br("BR-110", 3), br("BR-110/BR-304", 10), br("BR-226/BR-304", 40), br("BR-304", 200), br("BR-101", 5)]),
    ["BR-110", "BR-304", "BR-101"]);
  assert.deepEqual(sequenciaBR([br("BR-304", 50), br("BR-110", 2), br("BR-304", 40)]), ["BR-304"]);
  assert.deepEqual(sequenciaBR([br("BR-304", 0.4), br("BR-116", 80)]), ["BR-116"]);
});

test("a malha das BRs: Fortaleza → João Câmara fica na BR (116, 304, 406), não pela CE-040", () => {
  const { nos } = carregarMalha();
  assert.ok(nos.length > 1000, `nós: ${nos.length}`);
  const c = caminhoPorBR(FORTALEZA, JOAO_CAMARA);
  assert.ok(c, "achou caminho");
  assert.ok(c.km > 560 && c.km < 680, `km: ${c.km}`);
  const vias = new Set(c.nos.map(n => n.via).join("/").split("/"));
  for (const v of ["BR-116", "BR-304", "BR-406"]) assert.ok(vias.has(v), `passa pela ${v}`);
  assert.ok(c.pontos.length >= 3, `pontos: ${c.pontos.length}`);
  for (const p of c.pontos) assert.ok(p.rumo >= 0 && p.rumo < 360 && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  // os pontos em ordem pelo caminho
  assert.deepEqual(c.pontos.map(p => p.km), [...c.pontos.map(p => p.km)].sort((a, b) => a - b));

  const mn = caminhoPorBR(MOSSORO, NATAL);
  assert.ok(mn.km > 250 && mn.km < 310, `Mossoró → Natal: ${mn.km}`);
  // longe da malha (no mar): sem caminho
  assert.equal(caminhoPorBR({ lat: -5, lon: -30 }, NATAL), null);
});

test("calcularKm só por BR: quando a rota mais curta sai da BR, refaz pela malha", async () => {
  const pedidos = [];
  rede.intervalo = 0;
  rede.intervaloRota = 0;
  rede.fetch = async url => {
    pedidos.push(url);
    if (url.includes("nominatim")) {
      const q = decodeURIComponent(new URL(url).searchParams.get("q")).toLowerCase();
      const p = { "fortaleza, ce": FORTALEZA, "joão câmara, rn": JOAO_CAMARA }[q];
      return { ok: true, json: async () => (p ? [{ lat: String(p.lat), lon: String(p.lon), name: q.split(",")[0], address: {} }] : []) };
    }
    // com pontos de passagem: a rota toda por BR; sem: a mais curta, pela CE-040
    const pelaBR = url.includes("bearings=");
    return { ok: true, json: async () => ({ code: "Ok", routes: [pelaBR
      ? rota(passo("", 4, "Av. A"), passo("BR-116", 160), passo("BR-304", 340), passo("BR-101", 40), passo("BR-406", 75))
      : rota(passo("", 5, "Av. A"), passo("BR-116", 20), passo("CE-040", 128), passo("BR-304", 140), passo("RN-016", 28),
        passo("", 38, "Estrada do Óleo"), passo("BR-406", 82))] }) };
  };

  assert.equal(soBR(), true, "só por BR é o normal");
  const r = await calcularKm("Fortaleza, CE", "João Câmara, RN", { soBR: true });
  assert.equal(r.km, 619);
  assert.equal(r.soBR, true);
  assert.equal(r.naoBR, 0);
  assert.equal(foraDaBR(r), false);
  assert.deepEqual(r.vias, ["BR-116", "BR-304", "BR-101", "BR-406"]);
  assert.ok(r.pontos.length >= 3);
  assert.deepEqual(r.maisCurta, { km: 441, naoBR: 194, foraVias: [{ via: "CE-040", km: 128 }, { via: "Estrada do Óleo", km: 38 }, { via: "RN-016", km: 28 }] });
  assert.equal(resumoBR(r), "Por BR-116 → BR-304 → BR-101 → BR-406.");
  assert.equal(resumoMaisCurta(r), "O caminho mais curto tem 441 km, mas 194 km fora da BR (CE-040, Estrada do Óleo).");

  // a primeira rota pede as alternativas; a segunda passa pelos pontos, com o rumo de cada um
  const rotas = pedidos.filter(u => u.includes("osrm"));
  assert.equal(rotas.length, 2);
  assert.ok(rotas[0].includes("alternatives=3") && rotas[0].includes("steps=true"));
  const coords = new URL(rotas[1]).pathname.split("/").at(-1).split(";");
  assert.equal(coords.length, r.pontos.length + 2);
  assert.equal(new URL(rotas[1]).searchParams.get("bearings").split(";").length, coords.length);

  // o mapa leva os pontos de passagem; e o que foi calculado fica à mão
  assert.ok(new URL(linkMapa("Fortaleza, CE", "João Câmara, RN", r.pontos)).searchParams.get("waypoints").split("|").length >= 3);
  assert.equal(jaCalculado("fortaleza,  CE", "João Câmara, RN", { soBR: true }).km, 619);
  assert.equal(jaCalculado("Fortaleza, CE", "João Câmara, RN"), null, "o mais curto não foi calculado");

  // sem só BR: um pedido, a mais curta
  pedidos.length = 0;
  assert.deepEqual(await calcularKm("Fortaleza, CE", "João Câmara, RN"), { km: 441, origem: "fortaleza", destino: "joão câmara" });
  assert.equal(pedidos.length, 1);
});

test("só por BR, sem caminho que fique na BR: diz por onde sai", () => {
  const r = { soBR: true, km: 108, naoBR: 93.1, semBR: false, vias: ["BR-110"], foraVias: [{ via: "RN-404", km: 55.8 }, { via: "RN-118", km: 21.3 }, { via: "Rua Laura", km: 16 }] };
  assert.equal(foraDaBR(r), true);
  assert.equal(resumoBR(r), "Por BR-110. 93 km fora da BR: RN-404 (56 km), RN-118 (21 km), Rua Laura (16 km).");
  assert.equal(foraDaBR({ ...r, naoBR: 2 }), false, "até 2 km se tolera");
  assert.equal(resumoBR({ soBR: true, semBR: true }), "Não passa por rodovia federal.");
  assert.equal(foraDaBR({ km: 108 }), false, "calculado sem só BR: não marca");
});
