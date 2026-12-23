// O caminho só por rodovia federal (BR), para o conjunto com AET: na malha das
// BRs do Nordeste (malha-dados.js), o caminho mais curto da origem ao destino
// — e dele os pontos de passagem que fazem a rota do OSRM ficar na BR.
//
// A origem e o destino entram na malha pelo nó mais em conta: a distância em
// linha reta × 1,3, e cada km além de 5 km pesa mais 10 (melhor entrar na BR
// perto e andar mais por ela do que sair dela antes e seguir por estadual).

import { VIAS, NOS, LIGACOES } from "./malha-dados.js";

const R = Math.PI / 180;
/** Distância em linha reta, em km. Pontos com { lat, lon }. */
export function distancia(a, b) {
  const dl = (b.lat - a.lat) * R, dn = (b.lon - a.lon) * R;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
/** O rumo de a para b, em graus (0 = norte, 90 = leste). */
export function rumo(a, b) {
  const y = Math.sin((b.lon - a.lon) * R) * Math.cos(b.lat * R);
  const x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos((b.lon - a.lon) * R);
  return Math.round((Math.atan2(y, x) / R + 360) % 360);
}

const ENTRAR_PERTO_KM = 5;
const acesso = km => km * 1.3 + Math.max(0, km - ENTRAR_PERTO_KM) * 10;
/** Quantos nós da malha perto da origem (e do destino) entram na conta. */
const CANDIDATOS = 12;
/** Mais longe que isso da malha, o lugar está fora dela (outra região). */
const LONGE_KM = 60;
/** Ponto de passagem: um a cada tantos km, e logo depois de cada troca de BR. */
const PASSO_KM = 60;
const DEPOIS_DA_TROCA_KM = 2;
const FOLGA_DAS_PONTAS_KM = 8;

let malha = null;
/** Lê a malha (uma vez): nós { lat, lon } e, de cada um, as ligações. */
export function carregarMalha() {
  if (malha) return malha;
  const nos = [];
  let x = 0, y = 0;
  for (const par of NOS.split(" ")) {
    const [dx, dy] = par.split(",").map(v => parseInt(v, 36));
    x += dx; y += dy;
    nos.push({ lon: x / 1e4, lat: y / 1e4 });
  }
  const viz = nos.map(() => []);
  for (const l of LIGACOES.split(" ")) {
    const [a, b, km10, via] = l.split(",").map(v => parseInt(v, 36));
    viz[a].push([b, km10 / 10, via]);
    viz[b].push([a, km10 / 10, via]);
  }
  malha = { nos, viz, vias: VIAS };
  return malha;
}

/** Fila de prioridade (heap) para o caminho mais curto. */
class Fila {
  constructor() { this.h = []; }
  get size() { return this.h.length; }
  push(k, v) {
    const h = this.h; h.push([k, v]);
    for (let i = h.length - 1; i > 0;) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
  }
  pop() {
    const h = this.h, topo = h[0], fim = h.pop();
    if (h.length) {
      h[0] = fim;
      for (let i = 0; ;) {
        const a = 2 * i + 1, b = a + 1; let m = i;
        if (a < h.length && h[a][0] < h[m][0]) m = a;
        if (b < h.length && h[b][0] < h[m][0]) m = b;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]]; i = m;
      }
    }
    return topo;
  }
}

const maisPertos = (nos, p, n) => nos.map((q, i) => [distancia(p, q), i]).sort((a, b) => a[0] - b[0]).slice(0, n);

/** O caminho só por BR de `origem` a `destino` ({ lat, lon }): { km, nos,
 *  pontos } — `nos`, todos os nós do caminho ({ lat, lon, km, via }); `pontos`,
 *  os de passagem para a rota ({ lat, lon, rumo, km }). Lugar fora da malha,
 *  ou sem caminho por ela: null. */
export function caminhoPorBR(origem, destino) {
  const { nos, viz, vias } = carregarMalha();
  if (!nos.length) return null;
  const custo = new Float64Array(nos.length).fill(Infinity);
  const veio = new Int32Array(nos.length).fill(-1);
  const viaDe = new Int32Array(nos.length).fill(-1);
  const fila = new Fila();
  const daOrigem = maisPertos(nos, origem, CANDIDATOS), doDestino = maisPertos(nos, destino, CANDIDATOS);
  if (daOrigem[0][0] > LONGE_KM || doDestino[0][0] > LONGE_KM) return null;
  for (const [d, i] of daOrigem) {
    const c = acesso(d);
    if (c < custo[i]) { custo[i] = c; fila.push(c, i); }
  }
  const saida = new Map(doDestino.map(([d, i]) => [i, acesso(d)]));
  let melhor = Infinity, fim = -1;
  while (fila.size) {
    const [c, i] = fila.pop();
    if (c > custo[i]) continue;
    if (c >= melhor) break;
    if (saida.has(i) && c + saida.get(i) < melhor) { melhor = c + saida.get(i); fim = i; }
    for (const [j, km, via] of viz[i]) {
      const n = c + km;
      if (n < custo[j]) { custo[j] = n; veio[j] = i; viaDe[j] = via; fila.push(n, j); }
    }
  }
  if (fim < 0) return null;
  const ordem = [];
  for (let i = fim; i >= 0; i = veio[i]) ordem.push(i);
  ordem.reverse();
  let km = 0;
  const caminho = ordem.map((i, k) => {
    if (k) km += viz[ordem[k - 1]].find(([j]) => j === i)?.[1] || 0;
    return { lat: nos[i].lat, lon: nos[i].lon, km, via: viaDe[i] >= 0 ? vias[viaDe[i]] : "" };
  });
  return { km, nos: caminho, pontos: escolherPontos(caminho) };
}

/** O rumo da estrada no nó k do caminho (para o OSRM pegar a pista certa). */
function rumoNo(caminho, k) {
  const a = caminho[k], b = caminho[k + 1] || a, antes = caminho[k - 1] || a;
  return b !== a ? rumo(a, b) : rumo(antes, a);
}

/** Os pontos de passagem: logo depois de cada troca de BR e um a cada
 *  PASSO_KM, longe das pontas (a entrada e a saída a rota acha sozinha). */
function escolherPontos(caminho) {
  const total = caminho.at(-1)?.km || 0;
  const pontos = [];
  let ultimo = 0, troca = null, viaAtual = "";
  for (let k = 1; k < caminho.length; k++) {
    const n = caminho[k];
    if (n.via && viaAtual && n.via !== viaAtual) troca = caminho[k - 1].km;
    if (n.via) viaAtual = n.via;
    if (n.km < FOLGA_DAS_PONTAS_KM || n.km > total - FOLGA_DAS_PONTAS_KM) continue;
    const depoisDaTroca = troca != null && n.km >= troca + DEPOIS_DA_TROCA_KM;
    if (depoisDaTroca || n.km - ultimo >= PASSO_KM) {
      pontos.push({ lat: n.lat, lon: n.lon, rumo: rumoNo(caminho, k), km: n.km });
      ultimo = n.km;
      troca = null;
    }
  }
  return pontos;
}

/** Mais pontos de passagem onde a rota ainda saiu da BR: para cada trecho
 *  fora ([de, ate], em [lon, lat]), o nó do caminho mais perto do meio dele
 *  (se não está a menos de 3 km de um ponto que já existe). Devolve todos os
 *  pontos em ordem, ou [] se não há o que acrescentar. */
export function pontosOnde(caminho, trechosFora, atuais) {
  if (!caminho?.nos?.length) return [];
  const novos = [];
  for (const [de, ate] of trechosFora) {
    if (!de || !ate) continue;
    const meio = { lon: (de[0] + ate[0]) / 2, lat: (de[1] + ate[1]) / 2 };
    let k = 0, dk = Infinity;
    caminho.nos.forEach((n, i) => { const d = distancia(n, meio); if (d < dk) { dk = d; k = i; } });
    const n = caminho.nos[k];
    if ([...atuais, ...novos].some(p => distancia(p, n) < 3)) continue;
    novos.push({ lat: n.lat, lon: n.lon, rumo: rumoNo(caminho.nos, k), km: n.km });
  }
  return novos.length ? [...atuais, ...novos].sort((a, b) => a.km - b.km) : [];
}
