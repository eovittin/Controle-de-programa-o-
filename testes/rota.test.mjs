// A distância por estrada, com a rede de mentira: node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { rede, calcularKm, acharLugar, ufPorExtenso, linkMapa, ErroRota } from "../js/rota.js";

// os lugares e a rota que a "rede" conhece, no formato dos serviços de verdade
const LUGARES = {
  "mossoró, rn": { lat: "-5.1904332", lon: "-37.3443872", name: "Mossoró", address: { city: "Mossoró", "ISO3166-2-lvl4": "BR-RN" } },
  "natal, rio grande do norte": { lat: "-5.8053980", lon: "-35.2080905", name: "Natal", address: { city: "Natal", "ISO3166-2-lvl4": "BR-RN" } },
  "rua x, alto do rodrigues": { lat: "-5.29", lon: "-36.76", name: "Rua X", address: { municipality: "Alto do Rodrigues", "ISO3166-2-lvl4": "BR-RN" } },
  "ilha distante": { lat: "-20.5", lon: "-29.3", name: "Ilha", address: {} },
};
const pedidos = [];
rede.intervalo = 0;
rede.intervaloRota = 0;
rede.fetch = async url => {
  pedidos.push(url);
  if (url.includes("nominatim")) {
    const q = decodeURIComponent(new URL(url).searchParams.get("q")).toLowerCase();
    return { ok: true, json: async () => (LUGARES[q] ? [LUGARES[q]] : []) };
  }
  if (url.includes("-29.3")) return { ok: true, json: async () => ({ code: "NoRoute", routes: [] }) };
  return { ok: true, json: async () => ({ code: "Ok", routes: [{ distance: 277700, duration: 12000 }] }) };
};

test("a UF vira o nome do estado para a segunda tentativa", () => {
  assert.equal(ufPorExtenso("Natal, RN"), "Natal, Rio Grande do Norte");
  assert.equal(ufPorExtenso("Natal RN"), "Natal Rio Grande do Norte");
  assert.equal(ufPorExtenso("Natal"), "Natal");
  assert.equal(ufPorExtenso("Rua XY"), "Rua XY", "XY não é UF");
});

test("calcula o KM pela estrada e diz o que achou", async () => {
  pedidos.length = 0;
  const r = await calcularKm("Mossoró, RN", " Natal,  RN ");
  assert.deepEqual(r, { km: 278, origem: "Mossoró, RN", destino: "Natal, RN" });
  // Natal, RN não achou de primeira: tentou com o estado por extenso
  assert.equal(pedidos.filter(u => u.includes("nominatim")).length, 3);
  assert.ok(pedidos.at(-1).includes("router.project-osrm.org/route/v1/driving/-37.3443872,-5.1904332;-35.208090"));
  assert.ok(pedidos[0].includes("countrycodes=br"));

  // a segunda vez não vai à rede
  pedidos.length = 0;
  await calcularKm("mossoró, rn", "Natal, RN");
  assert.equal(pedidos.length, 0);
});

test("endereço com rua fica com o nome curto", async () => {
  assert.equal((await acharLugar("Rua X, Alto do Rodrigues")).nome, "Rua X, Alto do Rodrigues, RN");
});

test("lugar que não existe e lugar sem estrada dão a frase certa", async () => {
  await assert.rejects(calcularKm("Lugar Nenhum", "Natal, RN"), e => e instanceof ErroRota && /Não achei a origem "Lugar Nenhum"/.test(e.message));
  await assert.rejects(calcularKm("Mossoró, RN", "Outro Nenhum"), e => e instanceof ErroRota && /Não achei o destino/.test(e.message));
  await assert.rejects(calcularKm("Mossoró, RN", "Ilha distante"), e => e instanceof ErroRota && /caminho por estrada/.test(e.message));
});

test("sem internet: o erro não é de lugar", async () => {
  const antes = rede.fetch;
  rede.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(calcularKm("Caicó, RN", "Natal, RN"), e => !(e instanceof ErroRota));
  rede.fetch = antes;
});

test("uma busca de lugar por vez, com intervalo", async () => {
  const antes = rede.fetch;
  const horas = [];
  rede.intervalo = 150;
  rede.fetch = async url => { horas.push(Date.now()); return antes(url); };
  await Promise.all([acharLugar("A1"), acharLugar("A2"), acharLugar("A3")]);
  rede.fetch = antes;
  rede.intervalo = 0;
  for (let i = 1; i < horas.length; i++) assert.ok(horas[i] - horas[i - 1] >= 140, `intervalo ${horas[i] - horas[i - 1]} ms`);
});

test("o link do mapa leva origem e destino", () => {
  const u = new URL(linkMapa("Mossoró, RN", "Natal, RN"));
  assert.equal(u.searchParams.get("origin"), "Mossoró, RN");
  assert.equal(u.searchParams.get("destination"), "Natal, RN");
});
