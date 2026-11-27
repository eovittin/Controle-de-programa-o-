// A distância por estrada entre dois lugares escritos ("Mossoró, RN").
//
// O lugar vira coordenada no Nominatim (o buscador do OpenStreetMap) e a rota
// sai do OSRM. Os dois são gratuitos e sem chave, e pedem uso leve: no máximo
// uma busca de lugar por segundo, e nada de buscar a cada letra — por isso a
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

/** A rede e o intervalo entre buscas — os testes trocam. */
export const rede = { fetch: (...a) => fetch(...a), intervalo: 1100 };

/** Erro que já vem com a frase para mostrar a quem usa. */
export class ErroRota extends Error {}

const lugares = new Map();
const rotas = new Map();
let fila = Promise.resolve();
let ultima = 0;

/** Uma busca de lugar por vez, com o intervalo entre elas. */
function naVez(tarefa) {
  const vez = fila.then(async () => {
    const falta = ultima + rede.intervalo - Date.now();
    if (falta > 0) await new Promise(r => setTimeout(r, falta));
    try { return await tarefa(); } finally { ultima = Date.now(); }
  });
  fila = vez.catch(() => {});
  return vez;
}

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

/** A distância por estrada, em km inteiros, e os nomes do que foi achado:
 *  { km, origem, destino }. Lugar não achado ou sem caminho: ErroRota. */
export async function calcularKm(origemTexto, destinoTexto) {
  const origem = await acharLugar(origemTexto);
  if (!origem) throw new ErroRota(`Não achei a origem "${origemTexto.trim()}". Escreva a cidade e o estado, ex.: Mossoró, RN.`);
  const destino = await acharLugar(destinoTexto);
  if (!destino) throw new ErroRota(`Não achei o destino "${destinoTexto.trim()}". Escreva a cidade e o estado, ex.: Natal, RN.`);
  const chave = `${origem.lon},${origem.lat};${destino.lon},${destino.lat}`;
  if (!rotas.has(chave)) {
    const r = await rede.fetch(`${OSRM}${chave}?overview=false`);
    const d = await r.json().catch(() => ({}));
    if (d.code !== "Ok" || !d.routes?.length) throw new ErroRota("Não achei um caminho por estrada entre os dois lugares.");
    rotas.set(chave, Math.round(d.routes[0].distance / 1000));
  }
  return { km: rotas.get(chave), origem: origem.nome, destino: destino.nome };
}

/** A rota no Google Maps, para conferir. */
export const linkMapa = (origem, destino) => "https://www.google.com/maps/dir/?api=1&travelmode=driving" +
  `&origin=${encodeURIComponent(origem)}&destination=${encodeURIComponent(destino)}`;
