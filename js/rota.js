// A distância por estrada entre dois lugares escritos ("Mossoró, RN") — e,
// para o conjunto com AET, só por rodovia federal.
//
// O lugar vira coordenada no Nominatim (o buscador do OpenStreetMap) e a rota
// sai do OSRM. Os dois são gratuitos e sem chave, e pedem uso leve: no máximo
// um pedido por segundo a cada um, e nada de buscar a cada letra — por isso a
// tela só calcula quando o campo é deixado. O que já foi achado fica guardado
// enquanto a página está aberta.

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const OSRM = "https://router.project-osrm.org/route/v1/driving/";

const UFS = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

/** A rede e o intervalo entre pedidos (de lugar; de rota) — os testes trocam. */
export const rede = { fetch: (...a) => fetch(...a), intervalo: 1100, intervaloRota: 1000 };

/** Erro que já vem com a frase para mostrar a quem usa. */
export class ErroRota extends Error {}

const lugares = new Map();
const rotas = new Map();

/** Um pedido por vez, com o intervalo entre eles (um para cada serviço). */
function umPorVez(intervalo) {
  let fila = Promise.resolve();
  let ultima = 0;
  return tarefa => {
    const vez = fila.then(async () => {
      const falta = ultima + intervalo() - Date.now();
      if (falta > 0) await new Promise(r => setTimeout(r, falta));
      try { return await tarefa(); } finally { ultima = Date.now(); }
    });
    fila = vez.catch(() => {});
    return vez;
  };
}
const naVez = umPorVez(() => rede.intervalo);
const naVezDaRota = umPorVez(() => rede.intervaloRota);

/** "Mossoró, RN" → "Mossoró, Rio Grande do Norte" (para a segunda tentativa). */
export const ufPorExtenso = t => t.replace(/(^|[\s,/-])([A-Za-z]{2})\s*$/,
  (todo, antes, uf) => UFS[uf.toUpperCase()] ? antes + UFS[uf.toUpperCase()] : todo);

async function buscar(q) {
  const r = await rede.fetch(`${NOMINATIM}?format=jsonv2&limit=1&countrycodes=br&addressdetails=1&accept-language=pt-BR&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(`busca de lugar: HTTP ${r.status}`);
  const lista = await r.json();
  return lista[0] || null;
}

/** "Mossoró, RN", "Rua Tal, Mossoró, RN": o nome curto do que foi achado. */
function nomeCurto(r) {
  const a = r.address || {};
  const cidade = a.city || a.town || a.village || a.municipality || "";
  const uf = (a["ISO3166-2-lvl4"] || "").replace(/^BR-/, "");
  const nome = r.name && r.name !== cidade ? r.name : "";
  return [nome, cidade, uf].filter(Boolean).join(", ") || String(r.display_name || "").split(",").slice(0, 2).join(",");
}

/** O lugar escrito: { lat, lon, nome }, ou null se não achou. */
export async function acharLugar(texto) {
  const q = String(texto ?? "").trim().replace(/\s+/g, " ");
  if (!q) return null;
  const chave = q.toLowerCase();
  if (lugares.has(chave)) return lugares.get(chave);
  let r = await naVez(() => buscar(q));
  const extenso = ufPorExtenso(q);
  if (!r && extenso !== q) r = await naVez(() => buscar(extenso));
  const lugar = r ? { lat: Number(r.lat), lon: Number(r.lon), nome: nomeCurto(r) } : null;
  lugares.set(chave, lugar);
  return lugar;
}

// ── os trechos da rota: BR, rodovia estadual, estrada sem rodovia ───────────
//
// Os conjuntos com AET só andam em rodovia federal. Cada passo da rota do
// OSRM diz a rodovia ("BR-304", "RN-118", "BR-110; BR-304") ou só o nome da
// rua. Fora da BR conta: rodovia estadual em qualquer lugar e estrada sem
// rodovia no meio do caminho com 10 km ou mais (a travessia de cidade, mais
// curta, não conta). Antes da primeira BR e depois da última é o acesso — a
// rodovia estadual no acesso também conta como fora da BR.

const BR = /\bBR-\d{3}\b/g;
const EH_BR = /\bBR-\d{3}\b/;
const ESTADUAL = /\b(?!BR-)[A-Z]{2}-\d{2,3}\b/;
/** A partir de quantos km a estrada sem rodovia no meio conta como fora da BR. */
export const TRAVESSIA_KM = 10;
/** Até quantos km fora da BR a rota serve sem procurar outra pela malha. */
const TOLERA_KM = 2;

/** "BR-110; BR-304" → "br"; "RN-118" → "estadual"; sem rodovia → "local". */
export function tipoDaVia(ref) {
  const r = String(ref || "").toUpperCase();
  return EH_BR.test(r) ? "br" : ESTADUAL.test(r) ? "estadual" : "local";
}

const arred = n => Math.round(n * 10) / 10;

/** Os trechos de uma rota do OSRM (pedida com steps=true) e as contas:
 *  { km, brKm, foraKm, acessoKm, naoBR, semBR, vias, foraVias, trechos }.
 *  `naoBR` = os km fora da BR (no meio) + os de rodovia estadual no acesso. */
export function trechosDaRota(rota) {
  const trechos = [];
  for (const s of (rota.legs || []).flatMap(l => l.steps || [])) {
    if (!s.distance) continue;
    const tipo = tipoDaVia(s.ref);
    const ref = String(s.ref || "").toUpperCase();
    const via = tipo === "br" ? [...new Set(ref.match(BR))].join("/") : tipo === "estadual" ? ref.match(ESTADUAL)[0] : (s.name || "");
    const ult = trechos.at(-1);
    // estrada sem rodovia: os passos seguidos viram um trecho só (é o
    // comprimento junto que diz se é travessia de cidade ou desvio)
    if (ult && ult.tipo === tipo && (tipo === "local" || ult.via === via)) {
      ult.km += s.distance / 1000;
      if (tipo === "local" && !ult.via && via) ult.via = via;
      ult.ate = s.maneuver?.location || ult.ate;
    } else {
      trechos.push({ via, tipo, km: s.distance / 1000, de: s.maneuver?.location || null, ate: s.maneuver?.location || null });
    }
  }
  const primeiro = trechos.findIndex(t => t.tipo === "br");
  const ultimo = trechos.findLastIndex(t => t.tipo === "br");
  let brKm = 0, foraKm = 0, acessoKm = 0, acessoEstadual = 0;
  const fora = new Map();
  for (const [i, t] of trechos.entries()) {
    t.onde = primeiro < 0 || i < primeiro ? "inicio" : i > ultimo ? "fim" : "meio";
    t.fora = t.tipo === "estadual" || (t.tipo === "local" && t.onde === "meio" && t.km >= TRAVESSIA_KM);
    if (t.tipo === "br") brKm += t.km;
    else if (t.onde === "meio" && t.fora) foraKm += t.km;
    else { acessoKm += t.km; if (t.tipo === "estadual") acessoEstadual += t.km; }
    if (t.fora) { const nome = t.via || "estrada sem nome"; fora.set(nome, (fora.get(nome) || 0) + t.km); }
  }
  const vias = sequenciaBR(trechos);
  return {
    km: Math.round((rota.distance || 0) / 1000),
    brKm: arred(brKm), foraKm: arred(foraKm), acessoKm: arred(acessoKm),
    naoBR: arred(foraKm + acessoEstadual), semBR: primeiro < 0, vias,
    foraVias: [...fora].map(([via, km]) => ({ via, km: arred(km) })).sort((a, b) => b.km - a.km),
    trechos,
  };
}

/** As BRs na ordem em que a rota passa: no trecho em que duas andam juntas
 *  ("BR-110/BR-304"), fica a que já vinha ou a que segue; o desvio de menos
 *  de 5 km entre dois pedaços da mesma BR não aparece. */
export function sequenciaBR(trechos) {
  const br = trechos.filter(t => t.tipo === "br");
  const pedacos = [];
  br.forEach((t, i) => {
    const s = t.via.split("/");
    const atual = pedacos.at(-1);
    if (atual && s.includes(atual.via)) { atual.km += t.km; return; }
    let escolha = s[0];
    for (const p of br.slice(i + 1)) {
      const comum = s.filter(v => p.via.split("/").includes(v));
      if (comum.length === 1) { escolha = comum[0]; break; }
      if (!comum.length) break;
    }
    pedacos.push({ via: escolha, km: t.km });
  });
  const vias = [];
  for (const p of pedacos) {
    if (p.km < 1) continue;
    if (vias.length >= 2 && vias.at(-2).via === p.via && vias.at(-1).km < 5) vias.pop();
    if (vias.at(-1)?.via === p.via) vias.at(-1).km += p.km;
    else vias.push({ ...p });
  }
  return vias.map(v => v.via);
}

/** A melhor para o conjunto com AET: a com menos km fora da BR (arredondado
 *  ao km); empatando, a mais curta. */
const melhorParaAet = (a, b) => Math.round(a.naoBR) - Math.round(b.naoBR) || a.km - b.km;

async function pedirRota(pontos, extra = "") {
  const r = await naVezDaRota(() => rede.fetch(`${OSRM}${pontos.map(p => `${p.lon},${p.lat}`).join(";")}?overview=false${extra}`));
  const d = await r.json().catch(() => ({}));
  if (d.code !== "Ok" || !d.routes?.length) throw new ErroRota("Não achei um caminho por estrada entre os dois lugares.");
  return d.routes;
}

/** Só por BR: das rotas do OSRM, a que menos sai da BR; se ainda sai, o
 *  caminho pela malha de BRs (malha-br.js) vira pontos de passagem, e a rota
 *  passa por eles (uma segunda vez, com pontos onde ela ainda saiu). */
export async function rotaSoBR(origem, destino) {
  const opcoes = (await pedirRota([origem, destino], "&steps=true&alternatives=3"))
    .map(rt => ({ ...trechosDaRota(rt), pontos: [] }));
  const maisCurta = opcoes[0];
  let melhor = [...opcoes].sort(melhorParaAet)[0];
  if (melhor.naoBR > TOLERA_KM) {
    const { caminhoPorBR, pontosOnde } = await import("./malha-br.js");
    const caminho = caminhoPorBR(origem, destino);
    let pontos = caminho?.pontos || [];
    for (let vez = 0; pontos.length && vez < 2; vez++) {
      const pedido = [origem, ...pontos, destino];
      const rumos = ["", ...pontos.map(p => `${p.rumo},80`), ""].join(";");
      let r;
      try { r = { ...trechosDaRota((await pedirRota(pedido, `&steps=true&continue_straight=true&bearings=${rumos}`))[0]), pontos }; }
      catch (e) { if (e instanceof ErroRota) break; throw e; }
      if (melhorParaAet(r, melhor) < 0) melhor = r;
      if (r.naoBR <= TOLERA_KM) break;
      // ainda saiu da BR: mais pontos do caminho onde ela saiu
      const mais = pontosOnde(caminho, r.trechos.filter(t => t.fora && t.onde === "meio").map(t => [t.de, t.ate]), pontos);
      if (!mais.length) break;
      pontos = mais;
    }
  }
  return { ...melhor, maisCurta: melhor === maisCurta ? null : { km: maisCurta.km, naoBR: maisCurta.naoBR, foraVias: maisCurta.foraVias } };
}

// só por BR é o normal (os conjuntos com AET); a escolha fica neste aparelho
const CHAVE_SO_BR = "programacao-operacao:so-br";
/** Calcular só por rodovia federal? (sim, se ninguém desligou) */
export function soBR() {
  try { return localStorage.getItem(CHAVE_SO_BR) !== "0"; } catch { return true; }
}
export function mudarSoBR(sim) {
  try { localStorage.setItem(CHAVE_SO_BR, sim ? "1" : "0"); } catch { /* sem onde guardar: vale só agora */ }
}

/** A distância por estrada, em km inteiros, e os nomes do que foi achado:
 *  { km, origem, destino }. Com `soBR` (conjunto com AET), pelo caminho que
 *  menos sai da rodovia federal, e mais: { naoBR, foraVias, vias, pontos,
 *  maisCurta } (ver trechosDaRota). Lugar não achado ou sem caminho: ErroRota. */
export async function calcularKm(origemTexto, destinoTexto, { soBR = false } = {}) {
  const origem = await acharLugar(origemTexto);
  if (!origem) throw new ErroRota(`Não achei a origem "${origemTexto.trim()}". Escreva a cidade e o estado, ex.: Mossoró, RN.`);
  const destino = await acharLugar(destinoTexto);
  if (!destino) throw new ErroRota(`Não achei o destino "${destinoTexto.trim()}". Escreva a cidade e o estado, ex.: Natal, RN.`);
  const chave = `${origem.lon},${origem.lat};${destino.lon},${destino.lat}${soBR ? ";br" : ""}`;
  if (!rotas.has(chave)) {
    if (soBR) {
      const { km, naoBR, foraVias, vias, semBR, pontos, maisCurta } = await rotaSoBR(origem, destino);
      rotas.set(chave, { km, soBR: true, naoBR, foraVias, vias, semBR, pontos: pontos.map(({ lat, lon }) => ({ lat, lon })), maisCurta });
    } else {
      rotas.set(chave, { km: Math.round((await pedirRota([origem, destino]))[0].distance / 1000) });
    }
  }
  return { ...rotas.get(chave), origem: origem.nome, destino: destino.nome };
}

/** O que calcularKm já achou para esses dois lugares (sem ir à rede), ou
 *  null. */
export function jaCalculado(origemTexto, destinoTexto, { soBR = false } = {}) {
  const lugar = t => lugares.get(String(t ?? "").trim().replace(/\s+/g, " ").toLowerCase());
  const origem = lugar(origemTexto), destino = lugar(destinoTexto);
  if (!origem || !destino) return null;
  const r = rotas.get(`${origem.lon},${origem.lat};${destino.lon},${destino.lat}${soBR ? ";br" : ""}`);
  return r ? { ...r, origem: origem.nome, destino: destino.nome } : null;
}

/** Sai da BR mais do que se tolera? */
export const foraDaBR = r => !!r?.soBR && (r.semBR || r.naoBR > TOLERA_KM);

/** Uma frase do caminho só por BR: "BR-116 → BR-304 → BR-406" e o que sai
 *  dela ("12 km fora da BR: RN-118"). */
export function resumoBR(r) {
  if (!r?.soBR) return "";
  if (r.semBR) return "Não passa por rodovia federal.";
  const vias = r.vias.length ? `Por ${r.vias.join(" → ")}` : "";
  const fora = r.naoBR > TOLERA_KM ? `${Math.round(r.naoBR)} km fora da BR: ${r.foraVias.slice(0, 3).map(f => `${f.via} (${Math.round(f.km)} km)`).join(", ")}` : "";
  return [vias, fora].filter(Boolean).join(". ") + ".";
}

/** A comparação com o caminho mais curto, quando ele sai da BR: "O mais
 *  curto tem 441 km, mas 235 km fora da BR (CE-040, Estrada do Óleo)." */
export function resumoMaisCurta(r) {
  const c = r?.maisCurta;
  if (!c || c.km >= r.km || c.naoBR <= TOLERA_KM) return "";
  return `O caminho mais curto tem ${c.km.toLocaleString("pt-BR")} km, mas ${Math.round(c.naoBR)} km fora da BR ` +
    `(${c.foraVias.slice(0, 2).map(f => f.via).join(", ")}).`;
}

/** A rota no Google Maps, para conferir (com os pontos de passagem do
 *  caminho só por BR, até 8). */
export function linkMapa(origem, destino, pontos = []) {
  const passo = Math.max(1, Math.ceil(pontos.length / 8));
  const meio = pontos.filter((_, i) => i % passo === 0).slice(0, 8).map(p => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join("|");
  return "https://www.google.com/maps/dir/?api=1&travelmode=driving" +
    `&origin=${encodeURIComponent(origem)}&destination=${encodeURIComponent(destino)}` +
    (meio ? `&waypoints=${encodeURIComponent(meio)}` : "");
}
