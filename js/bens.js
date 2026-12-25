// O cadastro dos bens da frota (os cavalos): o número do bem, a placa, o nome
// do bem, o modelo e o motorista. O número do bem é o da frota no resto do
// site: o bem 936 é a F-936 das programações, das mobilizações e dos planos.
// Como no resto, as telas só mudam pelas funções daqui.

import { banco, gravar } from "./armazem.js";
import { texto, normalizaFrota, novoId, semAcento } from "./util.js";

export const todos = () => banco.bens;
export const porId = id => banco.bens.find(b => b.id === id) || null;

const agora = () => new Date().toISOString();

/** "936" → "F-936": a frota do bem, como ela aparece no resto do site. */
export const frotaDoBem = b => normalizaFrota(b.bem);

/** A frota ou a placa sem o que muda de quem digita: "F-936", "f 936" e
 *  "936" viram "F936"; "ABC-1D23" vira "ABC1D23". */
export function chave(v) {
  const t = texto(v, 40).toUpperCase().replace(/[\s.\-_/]/g, "");
  return /^\d+$/.test(t) ? "F" + t.replace(/^0+(?=\d)/, "") : t;
}

/** As chaves de um bem: a frota e a placa. */
export const chavesDoBem = b => [chave(b.bem), b.placa ? chave(b.placa) : ""].filter(Boolean);

/** Chave → bem, para achar o bem de uma frota escrita em qualquer lugar. */
export function indice(lista = banco.bens) {
  const mapa = new Map();
  for (const b of lista) for (const k of chavesDoBem(b)) if (!mapa.has(k)) mapa.set(k, b);
  return mapa;
}

export const acharPorFrota = frota => frota ? indice().get(chave(frota)) || null : null;

/** Do menor número para o maior (o 1019 depois do 938). */
export const ordem = (a, b) => a.bem.localeCompare(b.bem, "pt-BR", { numeric: true });

export function casaBusca(b, termo) {
  if (!termo) return true;
  const alvo = semAcento([b.bem, frotaDoBem(b), b.placa, b.nome, b.modelo, b.motorista, b.obs].join(" "));
  const alvoJunto = alvo.replace(/[\s-]/g, "");
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => alvo.includes(p) || alvoJunto.includes(p.replace(/-/g, "")));
}

// ── conferir ─────────────────────────────────────────────────────────────────

/** O número do bem: "F-936" ou "F936" escrito no campo vira "936". */
const numeroDoBem = v => texto(v, 20).toUpperCase().replace(/^F\s*-?\s*(?=\d+$)/, "");
const placa = v => texto(v, 12).toUpperCase().replace(/[\s.\-]/g, "");

/** Confere e limpa. `id` é o do bem sendo editado (para não acusar ele
 *  mesmo de repetido). */
export function conferirBem(d, id = null, lista = banco.bens) {
  const limpo = {
    bem: numeroDoBem(d.bem),
    placa: placa(d.placa),
    nome: texto(d.nome, 60).toUpperCase(),
    modelo: texto(d.modelo, 60).toUpperCase(),
    motorista: texto(d.motorista, 80),
    obs: String(d.obs ?? "").trim().slice(0, 500),
  };
  const erros = {};
  if (!limpo.bem) erros.bem = "Qual o número do bem?";
  else {
    const outro = lista.find(b => b.id !== id && chave(b.bem) === chave(limpo.bem));
    if (outro) erros.bem = `O bem ${outro.bem} já está cadastrado.`;
  }
  if (limpo.placa) {
    const outro = lista.find(b => b.id !== id && b.placa && b.placa === limpo.placa);
    if (outro) erros.placa = `A placa ${limpo.placa} já é do bem ${outro.bem}.`;
  }
  return { limpo, erros };
}

// ── mudar ────────────────────────────────────────────────────────────────────

export function criarBem(limpo) {
  const b = { id: novoId(), ...limpo, criadoEm: agora(), atualizadoEm: agora() };
  banco.bens.push(b);
  banco.bens.sort(ordem);
  gravar();
  return b;
}

export function editarBem(id, limpo) {
  const b = porId(id);
  if (!b) return null;
  Object.assign(b, limpo, { atualizadoEm: agora() });
  banco.bens.sort(ordem);
  gravar();
  return b;
}

/** Apaga. Devolve o bem e a posição, para o "Desfazer". */
export function excluirBem(id) {
  const pos = banco.bens.findIndex(b => b.id === id);
  if (pos < 0) return null;
  const [b] = banco.bens.splice(pos, 1);
  gravar();
  return { b, pos };
}
export function devolverBem({ b, pos }) {
  banco.bens.splice(Math.min(pos, banco.bens.length), 0, b);
  gravar();
}

/** Põe uma lista de bens (da planilha, do colar ou de um backup) no
 *  cadastro. O mesmo número de bem atualiza o que já está: a placa, o nome e
 *  o modelo vêm da lista; o motorista e as observações só se vierem
 *  preenchidos (a planilha da frota não traz o motorista, e ele não se perde). */
export function juntar(lista) {
  let novos = 0, atualizados = 0;
  const idx = new Map(banco.bens.map(b => [chave(b.bem), b]));
  for (const n of lista) {
    const ja = idx.get(chave(n.bem));
    if (ja) {
      const antes = JSON.stringify(ja);
      Object.assign(ja, {
        placa: n.placa || ja.placa, nome: n.nome || ja.nome, modelo: n.modelo || ja.modelo,
        motorista: n.motorista || ja.motorista, obs: n.obs || ja.obs,
      });
      if (JSON.stringify(ja) !== antes) { ja.atualizadoEm = agora(); atualizados++; }
    } else {
      const b = { id: typeof n.id === "string" && n.id && !porId(n.id) ? n.id : novoId(), ...semId(n),
        criadoEm: n.criadoEm || agora(), atualizadoEm: n.atualizadoEm || agora() };
      banco.bens.push(b);
      idx.set(chave(b.bem), b);
      novos++;
    }
  }
  banco.bens.sort(ordem);
  if (novos || atualizados) gravar();
  return { novos, atualizados };
}
const semId = ({ id, criadoEm, atualizadoEm, ...resto }) => resto;

// ── a lista que vem do Excel ─────────────────────────────────────────────────

/** O nome de cada coluna conhecida, sem acento e em minúsculas. */
const COLUNAS = [
  ["bem", /^(bem|n[o°º.]*\s*(do\s+)?bem|numero(\s+do\s+bem)?|frota|n[o°º.]*\s*frota|cod(igo)?(\s+do\s+bem)?)$/],
  ["placa", /^placa/],
  ["nome", /^(nome(\s+do\s+bem)?|descricao(\s+do\s+bem)?|tipo(\s+do\s+bem)?|bem\s+tipo)$/],
  ["modelo", /^(modelo|marca\s*\/?\s*modelo|marca)$/],
  ["motorista", /^(motorista|condutor)/],
  ["obs", /^obs/],
];
const ORDEM_SEM_CABECALHO = ["bem", "placa", "nome", "modelo", "motorista"];

function colunasDoCabecalho(linha) {
  const mapa = {};
  linha.forEach((c, i) => {
    const t = semAcento(c).trim().replace(/\s+/g, " ");
    const achou = COLUNAS.find(([nome, re]) => !(nome in mapa) && re.test(t));
    if (achou) mapa[achou[0]] = i;
  });
  return "bem" in mapa && ("placa" in mapa || "modelo" in mapa || "nome" in mapa) ? mapa : null;
}

/** As linhas de uma planilha (ou do que foi colado) viram bens. O
 *  cabeçalho (Bem, Placa, Nome do Bem, Modelo, Motorista) diz a coluna de
 *  cada coisa, em qualquer ordem; sem cabeçalho, vale a ordem da planilha da
 *  frota: bem, placa, nome do bem, modelo e motorista. Linha sem o número do
 *  bem fica de fora. { bens, ignoradas, cabecalho } */
export function daTabela(linhas) {
  const cheias = linhas.map(l => (l || []).map(c => String(c ?? "").trim())).filter(l => l.some(Boolean));
  let mapa = null, ini = 0;
  for (let i = 0; i < Math.min(cheias.length, 10) && !mapa; i++) {
    mapa = colunasDoCabecalho(cheias[i]);
    if (mapa) ini = i + 1;
  }
  const cabecalho = !!mapa;
  if (!mapa) mapa = Object.fromEntries(ORDEM_SEM_CABECALHO.map((k, i) => [k, i]));
  const bens = [];
  let ignoradas = 0;
  const vistos = new Map();
  for (const l of cheias.slice(ini)) {
    const d = Object.fromEntries(Object.entries(mapa).map(([k, i]) => [k, l[i] ?? ""]));
    // um cabeçalho repetido no meio, ou uma linha de título
    if (colunasDoCabecalho(l)) continue;
    const { limpo } = conferirBem(d, null, []);
    // o número do bem é curto e tem algarismo: "936", "1019", "CAV-12"
    if (!limpo.bem || !/\d/.test(limpo.bem) || limpo.bem.length > 12) { ignoradas++; continue; }
    const k = chave(limpo.bem);
    if (vistos.has(k)) bens[vistos.get(k)] = limpo; else { vistos.set(k, bens.length); bens.push(limpo); }
  }
  return { bens, ignoradas, cabecalho };
}

/** Quantos da lista são novos e quantos já estão no cadastro. */
export function previa(lista) {
  const ja = new Set(banco.bens.map(b => chave(b.bem)));
  const atualizar = lista.filter(b => ja.has(chave(b.bem))).length;
  return { novos: lista.length - atualizar, atualizar };
}

// ── backup ───────────────────────────────────────────────────────────────────

/** Os bens de um backup (ou do navegador), só o que faz sentido. */
export function sanear(lista) {
  const bons = [];
  let ignorados = 0;
  for (const bruto of Array.isArray(lista) ? lista : []) {
    if (!bruto || typeof bruto !== "object") { ignorados++; continue; }
    const { limpo, erros } = conferirBem(bruto, null, bons);
    if (erros.bem) { ignorados++; continue; }
    if (erros.placa) limpo.placa = "";
    bons.push({
      id: typeof bruto.id === "string" && bruto.id && !bons.some(b => b.id === bruto.id) ? bruto.id : novoId(),
      ...limpo,
      criadoEm: typeof bruto.criadoEm === "string" ? bruto.criadoEm : agora(),
      atualizadoEm: typeof bruto.atualizadoEm === "string" ? bruto.atualizadoEm : agora(),
    });
  }
  return { bons: bons.sort(ordem), ignorados };
}

/** Os bens de um backup: `substituir` troca o cadastro todo; senão junta
 *  (o mesmo número de bem atualiza). */
export function receber(lista, substituir) {
  const { bons, ignorados } = sanear(lista);
  if (substituir) {
    banco.bens.length = 0;
    banco.bens.push(...bons);
    return { novos: bons.length, atualizados: 0, ignorados };
  }
  // o backup é a cópia inteira do bem: o motorista que veio vale, mesmo em branco
  let novos = 0, atualizados = 0;
  const idx = new Map(banco.bens.map(b => [chave(b.bem), b]));
  for (const b of bons) {
    const ja = idx.get(chave(b.bem)) || banco.bens.find(x => x.id === b.id);
    if (ja) { Object.assign(ja, { ...b, id: ja.id }); atualizados++; }
    else { banco.bens.push(b); idx.set(chave(b.bem), b); novos++; }
  }
  banco.bens.sort(ordem);
  return { novos, atualizados, ignorados };
}

/** Os motoristas já escritos no cadastro, para sugerir. */
export const motoristas = () => [...new Set(banco.bens.map(b => b.motorista).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
export const modelos = () => [...new Set(banco.bens.map(b => b.modelo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
export const nomes = () => [...new Set(["CAVALO TRATOR", ...banco.bens.map(b => b.nome).filter(Boolean)])];
