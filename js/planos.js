// O Plano de mobilização (em Gestão): o plano que vem da engenharia, com as
// carretas — cada uma com o conjunto transportador, a carga, a origem e o
// destino — e a otimização de carga: tirar carretas do plano, juntando a
// carga delas em outra carreta da mesma rota.
//
// O valor de uma carreta é o R$/km do tipo do conjunto (na tabela de preços
// do Controle de KM vazio) × o KM da origem ao destino. O KM é um só para
// cada rota do plano (as carretas que saem do mesmo lugar para o mesmo
// lugar) e fica guardado no plano. A carreta que sai do plano vale zero no
// plano otimizado: o valor dela é a economia.

import { banco, gravar } from "./armazem.js";
import { novoId, semAcento, texto, ehData, normalizaFrota } from "./util.js";
import * as P from "./precos.js";

/** Sugestões para o campo "Conjunto transportador". */
export const CONJUNTOS = [
  "Cavalo mecânico + carga seca 12m 3 eixos",
  "Cavalo mecânico + carga seca 14m 3 eixos",
  "Cavalo mecânico + carga seca 18m 3 eixos",
  "Cavalo mecânico + prancha reta 12m 3 eixos",
  "Cavalo mecânico + prancha reta 12m 4 eixos",
  "Cavalo mecânico + prancha reta 14m 4 eixos",
  "Cavalo mecânico + prancha reta 12m 4 eixos + dolly",
  "Cavalo mecânico + prancha 5 eixos",
  "Cavalo mecânico + prancha 6 eixos",
  "Bitrem",
  "Rodotrem",
];

const agora = () => new Date().toISOString();
const centavos = n => Math.round(n * 100) / 100;

export const todos = () => banco.planos;
export const achar = id => banco.planos.find(p => p.id === id) || null;
const daCarreta = (plano, id) => plano.carretas.find(c => c.id === id) || null;

/** "29,75", "29.75", "29,75 t" → 29.75; vazio → null; o que não é número → NaN. */
export function lerNumero(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : NaN;
  let s = String(v ?? "").trim().replace(/\s*(t|ton|km)$/i, "");
  if (!s) return null;
  if (!/^[\d.,]+$/.test(s)) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** O texto de várias linhas (a carga): cada linha limpa, sem linhas vazias demais. */
const textoLongo = (v, max = 2000) => String(v ?? "").replace(/\r\n?/g, "\n").split("\n")
  .map(l => l.trim().replace(/\s+/g, " ")).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

/** 1 → "01" */
export const numeroDaCarreta = n => String(n).padStart(2, "0");

/** 29.75 → "29,75" */
export const peso = n => n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── o tipo de cada conjunto (para o R$/km) ───────────────────────────────────

/** O tipo da tabela de preços pelo conjunto escrito, ou null, seguindo o
 *  padrão da tabela: "Cavalo mecânico + carga seca 03 eixos" → Carga Seca
 *  (R$ 12,00/km); "Prancha reta 14m 4 eixos" → Prancha 4 Eixos (R$ 24,00/km);
 *  "Prancha reta 12m 4 + dolly" → Prancha 4 Eixos com Dolly (R$ 26,00/km). */
export const tipoDoConjunto = conjunto => P.acharTipo(conjunto);

/** "Carga Seca", "Prancha 4 Eixos" (a descrição da tabela), ou o código. */
export const nomeDoTipo = tipo => tipo ? tipo.descricao || tipo.codigo : "";

/** O tipo da carreta: o escolhido, ou o do conjunto. */
export const tipoDaCarreta = c => c.tipo ? P.acharTipo(c.tipo) : tipoDoConjunto(c.conjunto);
/** O tipo no plano otimizado: o trocado, ou o mesmo. */
export const tipoOtimizado = c => c.tipoOtim ? P.acharTipo(c.tipoOtim) : tipoDaCarreta(c);

// ── as rotas e o KM ──────────────────────────────────────────────────────────

const lugar = s => semAcento(s).replace(/[^a-z0-9]+/g, " ").trim();
/** "São Bento do Norte, RN" e "SAO BENTO DO NORTE-RN" são a mesma rota. */
export const chaveRota = (origem, destino) => `${lugar(origem)}|${lugar(destino)}`;
const rotaDe = c => chaveRota(c.origem, c.destino);

/** As rotas do plano, na ordem em que aparecem: { chave, origem, destino,
 *  km ({ km, auto, achado } ou null), carretas (pelo número) }. */
export function rotas(plano) {
  const mapa = new Map();
  for (const c of [...plano.carretas].sort((a, b) => a.numero - b.numero)) {
    const chave = rotaDe(c);
    if (!mapa.has(chave)) mapa.set(chave, { chave, origem: c.origem, destino: c.destino, km: plano.kms[chave] || null, carretas: [] });
    mapa.get(chave).carretas.push(c);
  }
  return [...mapa.values()];
}

export const kmDe = (plano, c) => plano.kms[rotaDe(c)]?.km ?? null;

/** O KM de uma rota: `km` null apaga (e o site calcula de novo). */
export function definirKm(planoId, chave, km, { auto = false, achado = "" } = {}) {
  const plano = achar(planoId);
  if (!plano) return false;
  if (km == null) delete plano.kms[chave];
  else plano.kms[chave] = { km: Math.round(km * 10) / 10, auto, ...(achado ? { achado: texto(achado, 200) } : {}) };
  return salvar(plano);
}

/** Troca a origem e o destino de todas as carretas de uma rota. O KM é do
 *  lugar: se só mudou a escrita ("SAO BENTO-RN" → "São Bento do Norte, RN"),
 *  fica o mesmo; com outro lugar, vale o que o plano já tem para a rota nova
 *  (ela já existia) ou o site calcula de novo pela estrada. Devolve
 *  { erros } ou { n, nova, juntou } (juntou: a rota nova já tinha carretas). */
export function mudarRota(planoId, chave, dados) {
  const plano = achar(planoId);
  const carretas = plano ? plano.carretas.filter(c => rotaDe(c) === chave) : [];
  const origem = texto(dados?.origem, 120), destino = texto(dados?.destino, 120);
  const erros = {};
  if (!origem) erros.origem = "Escreva a origem.";
  if (!destino) erros.destino = "Escreva o destino.";
  if (origem && destino && lugar(origem) === lugar(destino)) erros.destino = "O destino é o mesmo lugar da origem.";
  if (!carretas.length) erros.origem = "Essa rota não está mais no plano.";
  if (Object.keys(erros).length) return { erros };
  const nova = chaveRota(origem, destino);
  const juntou = nova !== chave && plano.carretas.some(c => rotaDe(c) === nova);
  for (const c of carretas) { c.origem = origem; c.destino = destino; }
  if (nova !== chave) delete plano.kms[chave];
  arrumarOtimizacao(plano);
  salvar(plano);
  return { n: carretas.length, nova, juntou };
}

// ── filtrar as carretas ──────────────────────────────────────────────────────

/** Os filtros da tela: [id, nome, passa(linha de `contas`)]. */
export const FILTROS = [
  ["todas", "Todas as carretas", () => true],
  ["ficam", "Ficam no plano otimizado", l => !l.c.sai],
  ["saem", "Saem do plano otimizado", l => l.c.sai],
  ["recebem", "Recebem carga de outra", l => l.recebe.length > 0],
  ["trocas", "Trocam de conjunto", l => l.trocou],
  ["semValor", "Sem valor (falta KM ou tipo)", l => l.valor == null],
  ["semFrota", "Sem frota", l => !l.c.frota],
];

/** A carreta casa com a busca? Número ("5" ou "05"), frota ("617" acha a
 *  F-617), conjunto, tipo, carga, origem e destino — sem acento. */
export function casaBusca(c, termo) {
  if (!termo) return true;
  const tipo = tipoDaCarreta(c);
  const alvo = semAcento([numeroDaCarreta(c.numero), c.numero, c.frota, c.frota.replace(/^F-?/, ""), c.conjunto,
    tipo ? `${tipo.codigo} ${tipo.descricao}` : "", c.carga, c.origem, c.destino].join(" "));
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => alvo.includes(p.replace(/^f-(?=\d)/, "")));
}

/** As carretas que passam: a busca, a rota (a chave; vazio, todas) e o
 *  filtro. `k` é o de `contas(plano)`. Devolve os ids. */
export function filtrar(plano, k, { busca = "", rota = "", filtro = "todas" } = {}) {
  const passa = (FILTROS.find(f => f[0] === filtro) || FILTROS[0])[2];
  return new Set(plano.carretas.filter(c => (!rota || rotaDe(c) === rota) && passa(k.linhas.get(c.id)) && casaBusca(c, busca))
    .map(c => c.id));
}

// ── a otimização ─────────────────────────────────────────────────────────────

/** Para onde a carga da carreta que sai acaba indo (seguindo a corrente:
 *  a 07 vai para a 06, que vai para a 05 → a 05), ou null. */
export function destinoFinal(plano, c) {
  const vistos = new Set([c.id]);
  let atual = c;
  while (atual.sai) {
    const prox = atual.vaiPara && daCarreta(plano, atual.vaiPara);
    if (!prox || vistos.has(prox.id)) return null;
    vistos.add(prox.id);
    atual = prox;
  }
  return atual === c ? null : atual;
}

/** A carga de `c` pode ir para `alvo`? Mesma rota, outra carreta, e sem
 *  voltar para `c` pela corrente. */
export function podeIrPara(plano, c, alvo) {
  if (!alvo || alvo.id === c.id || rotaDe(alvo) !== rotaDe(c)) return false;
  const vistos = new Set();
  for (let x = alvo; x && x.sai && x.vaiPara && !vistos.has(x.id); x = daCarreta(plano, x.vaiPara)) {
    if (x.vaiPara === c.id) return false;
    vistos.add(x.id);
  }
  return true;
}

/** Desfaz o "vai para" que não faz mais sentido (a carreta foi excluída,
 *  mudou de rota, ou virou um círculo). */
function arrumarOtimizacao(plano) {
  for (const c of plano.carretas) {
    if (!c.sai) { c.vaiPara = ""; continue; }
    if (c.vaiPara && !podeIrPara(plano, c, daCarreta(plano, c.vaiPara))) c.vaiPara = "";
  }
}

/** Tira a carreta do plano (com a carga indo para `vaiPara`, se dito) ou a
 *  devolve. Devolve false se o destino da carga não serve. */
export function otimizar(planoId, id, { sai, vaiPara = "" }) {
  const plano = achar(planoId);
  const c = plano && daCarreta(plano, id);
  if (!c) return false;
  if (sai && vaiPara && !podeIrPara(plano, c, daCarreta(plano, vaiPara))) return false;
  c.sai = !!sai;
  c.vaiPara = sai ? vaiPara : "";
  arrumarOtimizacao(plano);
  return salvar(plano);
}

// ── as contas ────────────────────────────────────────────────────────────────

/** O valor de cada carreta no plano e no plano otimizado, o peso de quem
 *  recebe carga, e as somas por rota e do plano. */
export function contas(plano) {
  const linhas = new Map();
  for (const c of plano.carretas) {
    const km = kmDe(plano, c);
    const tipo = tipoDaCarreta(c);
    const tipoOt = c.sai ? null : tipoOtimizado(c);
    const valor = tipo && km != null ? centavos(tipo.valorKm * km) : null;
    const valorOtim = c.sai ? 0 : tipoOt && km != null ? centavos(tipoOt.valorKm * km) : null;
    linhas.set(c.id, { c, km, tipo, tipoOt, valor, valorOtim,
      economia: valor != null && valorOtim != null ? centavos(valor - valorOtim) : null,
      trocou: !c.sai && !!c.tipoOtim && tipoOt?.codigo !== tipo?.codigo,
      recebe: [], pesoFinal: c.sai ? 0 : c.peso });
  }
  // a carga das que saem soma no peso de quem recebe
  for (const l of linhas.values()) {
    if (!l.c.sai) continue;
    const alvo = destinoFinal(plano, l.c);
    if (!alvo) continue;
    const a = linhas.get(alvo.id);
    a.recebe.push(l.c);
    if (l.c.peso != null) a.pesoFinal = (a.pesoFinal ?? 0) + l.c.peso;
  }
  const somar = lista => {
    const s = { n: lista.length, ficam: 0, saem: 0, peso: 0, valor: 0, valorOtim: 0, economia: 0, semValor: 0, trocas: 0 };
    for (const l of lista) {
      if (l.c.sai) s.saem++; else s.ficam++;
      if (l.trocou) s.trocas++;
      s.peso += l.c.peso ?? 0;
      if (l.valor == null) { s.semValor++; continue; }
      s.valor += l.valor;
      if (l.economia != null) s.economia += l.economia;
    }
    s.peso = centavos(s.peso);
    s.valor = centavos(s.valor);
    s.economia = centavos(s.economia);
    s.valorOtim = centavos(s.valor - s.economia);
    s.pct = s.valor ? s.economia / s.valor * 100 : 0;
    return s;
  };
  const todas = [...linhas.values()];
  const porRota = new Map(rotas(plano).map(r => [r.chave, somar(r.carretas.map(c => linhas.get(c.id)))]));
  return { linhas, porRota, total: somar(todas) };
}

// ── o plano ──────────────────────────────────────────────────────────────────

function salvar(plano) {
  plano.atualizadoEm = agora();
  return gravar();
}

export function conferirPlano(dados) {
  const limpo = {
    nome: texto(dados.nome, 120),
    equipamento: texto(dados.equipamento, 120),
    cliente: texto(dados.cliente, 120),
    obra: texto(dados.obra, 160),
    data: ehData(dados.data) ? dados.data : "",
    obs: textoLongo(dados.obs, 1000),
  };
  const erros = {};
  if (!limpo.nome) erros.nome = "Escreva o nome ou o número do plano.";
  if (dados.data && !limpo.data) erros.data = "Data inválida.";
  return { limpo, erros };
}

export function criarPlano(dados) {
  const { limpo } = conferirPlano(dados);
  const plano = { id: novoId(), ...limpo, carretas: [], kms: {}, criadoEm: agora(), atualizadoEm: agora() };
  banco.planos.push(plano);
  gravar();
  return plano;
}

export function editarPlano(id, dados) {
  const plano = achar(id);
  if (!plano) return false;
  Object.assign(plano, conferirPlano(dados).limpo);
  return salvar(plano);
}

export function excluirPlano(id) {
  const pos = banco.planos.findIndex(p => p.id === id);
  if (pos < 0) return null;
  const [plano] = banco.planos.splice(pos, 1);
  gravar();
  return { plano, pos };
}
export function devolverPlano({ plano, pos }) {
  banco.planos.splice(Math.min(pos, banco.planos.length), 0, plano);
  gravar();
}

/** Uma cópia do plano, para testar outra otimização sem perder a de agora. */
export function duplicarPlano(id) {
  const plano = achar(id);
  if (!plano) return null;
  const copia = JSON.parse(JSON.stringify(plano));
  const ids = new Map(copia.carretas.map(c => [c.id, novoId()]));
  for (const c of copia.carretas) { c.id = ids.get(c.id); c.vaiPara = ids.get(c.vaiPara) || ""; }
  Object.assign(copia, { id: novoId(), nome: texto(`${plano.nome} (cópia)`, 120), criadoEm: agora(), atualizadoEm: agora() });
  banco.planos.push(copia);
  gravar();
  return copia;
}

// ── as carretas ──────────────────────────────────────────────────────────────

export const proximoNumero = plano => plano.carretas.reduce((m, c) => Math.max(m, c.numero), 0) + 1;

/** Confere o que veio do formulário. `id` é o da carreta sendo editada. */
export function conferirCarreta(plano, dados, id = null) {
  const numero = lerNumero(dados.numero);
  const pesoLido = lerNumero(dados.peso);
  const codigo = c => { const t = texto(c, 30); return t && P.acharTipo(t) ? P.acharTipo(t).codigo : ""; };
  const limpo = {
    numero: Number.isInteger(numero) && numero >= 1 && numero <= 999 ? numero : null,
    frota: normalizaFrota(dados.frota),
    conjunto: texto(dados.conjunto, 120),
    tipo: codigo(dados.tipo),
    origem: texto(dados.origem, 120),
    destino: texto(dados.destino, 120),
    carga: textoLongo(dados.carga),
    peso: pesoLido == null || Number.isNaN(pesoLido) ? null : Math.round(pesoLido * 1000) / 1000,
    sai: !!dados.sai,
    vaiPara: dados.sai && typeof dados.vaiPara === "string" ? dados.vaiPara : "",
    tipoOtim: dados.sai ? "" : codigo(dados.tipoOtim),
  };
  const erros = {};
  if (limpo.numero == null) erros.numero = "Use um número inteiro, ex.: 5.";
  else if (plano.carretas.some(c => c.id !== id && c.numero === limpo.numero)) erros.numero = `Já existe a carreta ${numeroDaCarreta(limpo.numero)} neste plano.`;
  if (!limpo.conjunto && !limpo.tipo) erros.conjunto = "Escreva o conjunto transportador.";
  if (!limpo.origem) erros.origem = "Escreva a origem.";
  if (!limpo.destino) erros.destino = "Escreva o destino.";
  if (Number.isNaN(pesoLido)) erros.peso = "Use só o número, ex.: 29,75.";
  if (limpo.vaiPara) {
    const alvo = daCarreta(plano, limpo.vaiPara);
    const eu = { id: id || "", ...limpo };
    if (!alvo || alvo.id === id || rotaDe(alvo) !== rotaDe(eu)) erros.otim = "A carga só pode ir para outra carreta da mesma rota.";
    else if (id && !podeIrPara(plano, eu, alvo)) erros.otim = `A carreta ${numeroDaCarreta(alvo.numero)} já manda a carga para esta.`;
  }
  return { limpo, erros };
}

function ordenar(plano) { plano.carretas.sort((a, b) => a.numero - b.numero); }

export function novaCarreta(planoId, dados) {
  const plano = achar(planoId);
  if (!plano) return null;
  const c = { id: novoId(), ...conferirCarreta(plano, dados).limpo };
  plano.carretas.push(c);
  ordenar(plano);
  arrumarOtimizacao(plano);
  salvar(plano);
  return c;
}

export function editarCarreta(planoId, id, dados) {
  const plano = achar(planoId);
  const c = plano && daCarreta(plano, id);
  if (!c) return false;
  Object.assign(c, conferirCarreta(plano, dados, id).limpo);
  ordenar(plano);
  arrumarOtimizacao(plano);
  return salvar(plano);
}

export function excluirCarreta(planoId, id) {
  const plano = achar(planoId);
  const pos = plano ? plano.carretas.findIndex(c => c.id === id) : -1;
  if (pos < 0) return null;
  // quem mandava a carga para ela guarda para onde, para o desfazer
  const apontavam = plano.carretas.filter(c => c.vaiPara === id).map(c => c.id);
  const [carreta] = plano.carretas.splice(pos, 1);
  arrumarOtimizacao(plano);
  salvar(plano);
  return { planoId, carreta, pos, apontavam };
}
export function devolverCarreta({ planoId, carreta, pos, apontavam }) {
  const plano = achar(planoId);
  if (!plano) return;
  plano.carretas.splice(Math.min(pos, plano.carretas.length), 0, carreta);
  for (const c of plano.carretas) if (apontavam.includes(c.id) && c.sai && !c.vaiPara) c.vaiPara = carreta.id;
  ordenar(plano);
  arrumarOtimizacao(plano);
  salvar(plano);
}

/** Os lugares já escritos nos planos, para sugerir. */
/** As frotas já digitadas no site (planos, mobilizações e programação), as
 *  mais usadas primeiro. */
export function frotas() {
  const conta = new Map();
  const somar = f => { if (f) conta.set(f, (conta.get(f) || 0) + 1); };
  for (const p of banco.planos) for (const c of p.carretas) somar(c.frota);
  for (const m of banco.mobilizacoes) for (const f of m.frotas || []) somar(f.frota);
  for (const it of banco.itens) somar(it.frota);
  return [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR", { numeric: true })).map(([v]) => v).slice(0, 60);
}

export const lugares = () => [...new Set(banco.planos.flatMap(p => p.carretas.flatMap(c => [c.origem, c.destino])).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, "pt-BR"));

// ── guardar, backup e planilha ───────────────────────────────────────────────

/** Os planos de um backup (ou do navegador), só o que faz sentido. */
export function sanear(lista) {
  const bons = [];
  let ignorados = 0;
  for (const bruto of Array.isArray(lista) ? lista : []) {
    const { limpo, erros } = conferirPlano(bruto || {});
    if (erros.nome) { ignorados++; continue; }
    const plano = {
      id: typeof bruto.id === "string" && bruto.id ? bruto.id : novoId(),
      ...limpo,
      carretas: [],
      kms: {},
      criadoEm: typeof bruto.criadoEm === "string" ? bruto.criadoEm : agora(),
      atualizadoEm: typeof bruto.atualizadoEm === "string" ? bruto.atualizadoEm : agora(),
    };
    const ids = new Set();
    for (const c of Array.isArray(bruto.carretas) ? bruto.carretas : []) {
      if (!c || typeof c !== "object") continue;
      const { limpo: lc, erros: ec } = conferirCarreta(plano, { ...c, vaiPara: "" });
      if (ec.numero || ec.conjunto || ec.origem || ec.destino) continue;
      const id = typeof c.id === "string" && c.id && !ids.has(c.id) ? c.id : novoId();
      ids.add(id);
      plano.carretas.push({ id, ...lc, vaiPara: c.sai && typeof c.vaiPara === "string" ? c.vaiPara : "" });
    }
    for (const [chave, v] of Object.entries(bruto.kms && typeof bruto.kms === "object" ? bruto.kms : {})) {
      const km = lerNumero(v?.km);
      if (typeof chave === "string" && chave.includes("|") && km != null && !Number.isNaN(km)) {
        plano.kms[chave] = { km: Math.round(km * 10) / 10, auto: !!v.auto, ...(v.achado ? { achado: texto(v.achado, 200) } : {}) };
      }
    }
    ordenar(plano);
    arrumarOtimizacao(plano);
    bons.push(plano);
  }
  return { bons, ignorados };
}

/** Os planos de um backup: o mesmo id é atualizado, o resto entra. */
export function receber(lista, substituir) {
  const { bons, ignorados } = sanear(lista);
  if (substituir) {
    banco.planos.length = 0;
    banco.planos.push(...bons);
    return { novos: bons.length, atualizados: 0, ignorados };
  }
  let novos = 0, atualizados = 0;
  for (const p of bons) {
    const pos = banco.planos.findIndex(x => x.id === p.id);
    if (pos >= 0) { banco.planos[pos] = p; atualizados++; } else { banco.planos.push(p); novos++; }
  }
  return { novos, atualizados, ignorados };
}

/** O plano em linhas de planilha: cada carreta, com o original e o
 *  otimizado lado a lado, e o total no fim. */
export function planilha(plano) {
  const k = contas(plano);
  const dinheiro = n => n == null ? "" : P.comoCelula(n);
  const colunas = ["Nº", "Frota", "Origem", "Destino", "KM", "Conjunto transportador", "Tipo", "R$/km", "Carga", "Peso (t)",
    "Valor (R$)", "No plano otimizado", "Tipo otimizado", "Valor otimizado (R$)", "Economia (R$)"];
  const linhas = rotas(plano).flatMap(r => r.carretas).map(c => {
    const l = k.linhas.get(c.id);
    const alvo = c.sai ? destinoFinal(plano, c) : null;
    const otim = c.sai ? (alvo ? `Sai: carga vai para a ${numeroDaCarreta(alvo.numero)}` : "Sai do plano")
      : l.recebe.length ? `Fica e recebe a carga da ${l.recebe.map(x => numeroDaCarreta(x.numero)).join(", ")}` : "Fica";
    return [String(c.numero), c.frota, c.origem, c.destino, l.km == null ? "" : P.comoCelula(l.km).replace(/,00$/, ""), c.conjunto,
      nomeDoTipo(l.tipo), dinheiro(l.tipo?.valorKm), c.carga, c.peso == null ? "" : peso(c.peso),
      dinheiro(l.valor), otim, c.sai ? "" : nomeDoTipo(l.tipoOt), dinheiro(l.valorOtim), dinheiro(l.economia)];
  });
  const t = k.total;
  linhas.push(["Total", "", "", "", "", `${t.n} carretas`, "", "", "", peso(t.peso), dinheiro(t.valor),
    `${t.ficam} carretas`, "", dinheiro(t.valorOtim), dinheiro(t.economia)]);
  return { colunas, linhas };
}
