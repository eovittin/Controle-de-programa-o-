// As mobilizações: cada uma é um contrato, cliente ou obra para onde a
// operação manda frotas. Dentro dela ficam as frotas, cada uma com carga,
// tipo, motorista, as datas e a situação. Como nas programações, as telas só
// mudam pelas funções daqui, e cada mudança entra no histórico da mobilização.

import { banco, gravar } from "./armazem.js";
import { hoje, ehData, texto, normalizaFrota, semAcento, novoId, brCurto, dataPlanilha, csv, somaMes } from "./util.js";

export const TIPOS = ["Cavalo mecânico", "Bitrem", "Prancha 04 eixos", "Prancha 04 eixos com dolly", "Prancha 05 eixos",
  "Prancha 06 eixos", "Prancha 06 eixos com dolly", "Linha de eixo", "Carga seca", "Veículo leve", "Outro"];

/** A situação da frota é escolhida por quem usa, um passo de cada vez. */
export const SITUACOES_FROTA = {
  aguardando: "Aguardando",
  mobilizando: "Em mobilização",
  mobilizada: "Mobilizada",
  desmobilizada: "Desmobilizada",
};
/** O próximo passo de cada situação e o nome do botão que leva a ele. */
export const PROXIMO = {
  aguardando: ["mobilizando", "Iniciar mobilização"],
  mobilizando: ["mobilizada", "Chegou"],
  mobilizada: ["desmobilizada", "Desmobilizar"],
};

/** A da mobilização é calculada pelas frotas. */
export const SITUACOES_MOB = {
  vazia: "Sem frotas",
  planejada: "Planejada",
  mobilizando: "Mobilizando",
  ativa: "Ativa",
  encerrada: "Encerrada",
};

export const todas = () => banco.mobilizacoes;
export const porId = id => banco.mobilizacoes.find(m => m.id === id);

/** Passou do dia de mobilizar e a frota ainda não chegou. */
export const atrasada = (f, ref = hoje()) =>
  (f.situacao === "aguardando" || f.situacao === "mobilizando") && !!f.dataMobilizacao && f.dataMobilizacao < ref;

export function situacaoMob(m) {
  const fs = m.frotas;
  if (!fs.length) return "vazia";
  if (fs.every(f => f.situacao === "desmobilizada")) return "encerrada";
  if (fs.some(f => f.situacao === "mobilizando")) return "mobilizando";
  if (fs.some(f => f.situacao === "mobilizada")) return "ativa";
  return "planejada";
}

/** Quantas frotas em cada situação: { aguardando: 2, mobilizada: 1, … }. */
export function contas(m) {
  const c = {};
  for (const f of m.frotas) c[f.situacao] = (c[f.situacao] || 0) + 1;
  return c;
}

export function casaBusca(m, termo) {
  if (!termo) return true;
  const alvo = semAcento([m.nome, m.tipoMob, m.projeto, m.local, m.origem, m.destino, m.obs, ...m.frotas.flatMap(f => [f.frota, f.carga, f.tipo, f.motorista, f.origem, f.destino])].join(" "));
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => alvo.includes(p));
}

/** A rota do deslocamento da frota: a dela, ou — com origem e destino em
 *  branco — a da mobilização, com o KM dela. O KM que a frota tem vale sempre.
 *  { origem, destino, km (ou null), propria }. */
export function rotaDaFrota(m, f) {
  const temKm = v => v !== "" && v != null;
  const propria = !!(f.origem || f.destino);
  return {
    origem: f.origem || m.origem || "",
    destino: f.destino || m.destino || "",
    km: temKm(f.km) ? Number(f.km) : !propria && temKm(m.km) ? Number(m.km) : null,
    propria,
  };
}

/** O KM dos deslocamentos da mobilização: a soma das frotas; sem frotas, o
 *  KM da própria mobilização. */
export function kmTotal(m) {
  if (!m.frotas.length) return m.km !== "" && m.km != null ? Number(m.km) : 0;
  return m.frotas.reduce((s, f) => s + (rotaDaFrota(m, f).km || 0), 0);
}

/** A primeira e a última data da mobilização — as dela e as das frotas
 *  (deslocamento, mobilização e desmobilização) —, ou o dia em que foi
 *  criada, se não tem nenhuma. */
export function periodoTotal(m) {
  const datas = [m.inicio, m.fimPrevisto,
    ...m.frotas.flatMap(f => [f.deslocInicio, f.deslocFim, f.dataMobilizacao, f.dataDesmobilizacao])].filter(ehData).sort();
  if (datas.length) return [datas[0], datas.at(-1)];
  const criada = String(m.criadaEm || "").slice(0, 10);
  return ehData(criada) ? [criada, criada] : null;
}

/** A mobilização aconteceu no mês "2026-11"? Vale qualquer data dela no mês;
 *  a que atravessa meses conta em todos. */
export function noMes(m, mes) {
  const p = periodoTotal(m);
  return !!p && p[0].slice(0, 7) <= mes && p[1].slice(0, 7) >= mes;
}

/** Os meses que têm mobilização, do mais novo ao mais velho: [["2026-11", 3], …]. */
export function meses(lista) {
  const conta = new Map();
  for (const m of lista) {
    const p = periodoTotal(m);
    if (!p) continue;
    // até 36 meses, para uma data digitada errada não encher a lista
    for (let mes = p[0].slice(0, 7), n = 0; mes <= p[1].slice(0, 7) && n < 36; mes = somaMes(mes, 1), n++) {
      conta.set(mes, (conta.get(mes) || 0) + 1);
    }
  }
  return [...conta].sort((a, b) => b[0].localeCompare(a[0]));
}

/** As frotas e os motoristas já digitados, os mais usados primeiro. */
export const sugestoes = (campo, extras = []) =>
  maisUsados([...banco.mobilizacoes.flatMap(m => m.frotas.map(f => f[campo])), ...extras]);

/** Os projetos e os tipos de mobilização já digitados, os mais usados primeiro. */
export const projetos = () => maisUsados(banco.mobilizacoes.map(m => m.projeto));
export const tiposMob = () => maisUsados(banco.mobilizacoes.map(m => m.tipoMob));

function maisUsados(valores) {
  const conta = new Map();
  for (const v of valores) if (v) conta.set(v, (conta.get(v) || 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR", { numeric: true })).map(([v]) => v).slice(0, 60);
}

/** O tipo da última vez que a frota foi mobilizada — para não escolher de
 *  novo. A carga muda a cada mobilização, por isso não vem junto. */
export function conhecida(frota) {
  let achada = null;
  for (const m of banco.mobilizacoes) for (const f of m.frotas) if (f.frota === frota && f.tipo) achada = f;
  return achada ? { tipo: achada.tipo } : null;
}

/** A mesma frota em outra mobilização que ainda não a desmobilizou. */
export function emOutra(frota, mobId) {
  for (const m of banco.mobilizacoes) {
    if (m.id === mobId) continue;
    const f = m.frotas.find(x => x.frota === frota && x.situacao !== "desmobilizada");
    if (f) return { m, f };
  }
  return null;
}

// ── conferir o que veio do formulário ───────────────────────────────────────

function conferirDatas(limpo, erros, de, ate, rotuloAte) {
  if (limpo[de] && !ehData(limpo[de])) erros[de] = "Data inválida.";
  if (limpo[ate] && !ehData(limpo[ate])) erros[ate] = "Data inválida.";
  else if (limpo[ate] && limpo[de] && limpo[ate] < limpo[de]) erros[ate] = `${rotuloAte} não pode ser antes do início.`;
}

/** O KM como foi digitado: "278", "278,5", "1.234 km". Vazio → "", o que não
 *  é número → NaN. */
export function lerKm(v) {
  if (v === "" || v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 10) / 10 : NaN;
  let s = String(v).trim().replace(/\s|km/gi, "");
  if (!s) return "";
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
}

export function conferirMob(d) {
  const km = lerKm(d.km);
  const limpo = {
    nome: texto(d.nome, 120),
    tipoMob: texto(d.tipoMob, 80),
    projeto: texto(d.projeto, 120),
    local: texto(d.local),
    origem: texto(d.origem),
    destino: texto(d.destino),
    km: Number.isNaN(km) ? "" : km,
    // calculado pela rota (true) ou digitado
    kmAuto: d.kmAuto === true && km !== "" && !Number.isNaN(km),
    inicio: String(d.inicio || ""),
    fimPrevisto: String(d.fimPrevisto || ""),
    obs: String(d.obs ?? "").trim().slice(0, 1000),
  };
  const erros = {};
  if (!limpo.nome) erros.nome = "Dê um nome: o contrato, o cliente ou a obra.";
  if (Number.isNaN(km) || km < 0 || km > 20000) erros.km = "KM inválido: use só o número, ex.: 278.";
  conferirDatas(limpo, erros, "inicio", "fimPrevisto", "O fim");
  return { limpo, erros };
}

/** Confere uma frota. Com `m`, recusa a mesma frota duas vezes na mesma
 *  mobilização (`id` é a que está sendo editada). */
export function conferirFrota(d, m = null, id = null) {
  const km = lerKm(d.km);
  const limpo = {
    frota: normalizaFrota(d.frota),
    // o que a frota leva, escrito do jeito que for (até 30/10/2026 o campo
    // era a placa: backup antigo traz "placa")
    carga: texto(d.carga ?? d.placa, 120),
    // aceita também um tipo que saiu de TIPOS: a frota que já o tinha não perde
    tipo: texto(d.tipo, 40),
    motorista: texto(d.motorista, 80),
    situacao: d.situacao in SITUACOES_FROTA ? d.situacao : "aguardando",
    dataMobilizacao: String(d.dataMobilizacao || ""),
    dataDesmobilizacao: String(d.dataDesmobilizacao || ""),
    // a viagem da frota: as datas e a rota; origem e destino em branco são
    // os da mobilização (ver rotaDaFrota)
    deslocInicio: String(d.deslocInicio || ""),
    deslocFim: String(d.deslocFim || ""),
    origem: texto(d.origem),
    destino: texto(d.destino),
    km: Number.isNaN(km) ? "" : km,
    kmAuto: d.kmAuto === true && km !== "" && !Number.isNaN(km),
  };
  const erros = {};
  if (!limpo.frota) erros.frota = "Qual frota?";
  else if (m && m.frotas.some(f => f.frota === limpo.frota && f.id !== id)) erros.frota = `${limpo.frota} já está nesta mobilização — edite a que já existe.`;
  conferirDatas(limpo, erros, "dataMobilizacao", "dataDesmobilizacao", "A desmobilização");
  conferirDatas(limpo, erros, "deslocInicio", "deslocFim", "O fim do deslocamento");
  if (Number.isNaN(km) || km < 0 || km > 20000) erros.km = "KM inválido: use só o número, ex.: 75.";
  if (!erros.dataMobilizacao && !limpo.dataMobilizacao && (limpo.situacao === "mobilizada" || limpo.situacao === "desmobilizada")) {
    erros.dataMobilizacao = "Em que dia a frota chegou?";
  }
  if (!erros.dataDesmobilizacao && !limpo.dataDesmobilizacao && limpo.situacao === "desmobilizada") {
    erros.dataDesmobilizacao = "Em que dia saiu?";
  }
  return { limpo, erros };
}

// ── mudar ────────────────────────────────────────────────────────────────────

const agora = () => new Date().toISOString();
const anota = (m, txt) => { (m.historico ||= []).push({ quando: agora(), texto: txt }); };

const ROTULOS_MOB = { nome: "nome", tipoMob: "tipo de mobilização", projeto: "projeto", local: "local", origem: "origem", destino: "destino", km: "KM",
  inicio: "início",
  fimPrevisto: "fim previsto", obs: "observações" };
const ROTULOS_FROTA = { frota: "frota", carga: "carga", tipo: "tipo", motorista: "motorista",
  dataMobilizacao: "data de mobilização", dataDesmobilizacao: "data de desmobilização",
  deslocInicio: "início do deslocamento", deslocFim: "fim previsto do deslocamento",
  origem: "origem do deslocamento", destino: "destino do deslocamento", km: "KM do deslocamento" };
const mudou = (antes, depois, rotulos, fora = []) => Object.keys(rotulos)
  .filter(k => !fora.includes(k) && (antes[k] || "") !== (depois[k] || "")).map(k => rotulos[k]);

export function criarMob(limpo) {
  const m = { id: novoId(), ...limpo, frotas: [], criadaEm: agora(), historico: [] };
  anota(m, "Mobilização criada");
  banco.mobilizacoes.push(m);
  gravar();
  return m;
}

export function editarMob(id, limpo) {
  const m = porId(id);
  const lista = mudou(m, limpo, ROTULOS_MOB);
  if (lista.length) anota(m, "Editada: " + lista.join(", "));
  Object.assign(m, limpo);
  gravar();
  return m;
}

/** Apaga a mobilização com as frotas dela. Devolve o necessário para o
 *  "Desfazer". */
export function excluirMob(id) {
  const pos = banco.mobilizacoes.findIndex(m => m.id === id);
  if (pos < 0) return null;
  const [m] = banco.mobilizacoes.splice(pos, 1);
  gravar();
  return { m, pos };
}
export function devolverMob({ m, pos }) {
  banco.mobilizacoes.splice(Math.min(pos, banco.mobilizacoes.length), 0, m);
  gravar();
}

const nomeSit = s => SITUACOES_FROTA[s].toLowerCase();
const dataDaSit = f => f.situacao === "desmobilizada" ? f.dataDesmobilizacao
  : f.situacao === "mobilizada" ? f.dataMobilizacao : "";

export function adicionarFrota(mobId, limpo) {
  const m = porId(mobId);
  const f = { id: novoId(), ...limpo };
  m.frotas.push(f);
  anota(m, `${f.frota} adicionada — ${nomeSit(f.situacao)}` + (dataDaSit(f) ? ` em ${brCurto(dataDaSit(f))}` : ""));
  gravar();
  return f;
}

export function editarFrota(mobId, frotaId, limpo) {
  const m = porId(mobId);
  const f = m.frotas.find(x => x.id === frotaId);
  if (f.situacao !== limpo.situacao) {
    const depois = { ...f, ...limpo };
    anota(m, `${limpo.frota}: ${nomeSit(f.situacao)} → ${nomeSit(limpo.situacao)}` + (dataDaSit(depois) ? ` em ${brCurto(dataDaSit(depois))}` : ""));
  }
  // a data que veio com a troca de situação já está na linha de cima
  const fora = f.situacao === limpo.situacao ? [] : [limpo.situacao === "desmobilizada" ? "dataDesmobilizacao" : "dataMobilizacao"];
  const lista = mudou(f, limpo, ROTULOS_FROTA, fora);
  if (lista.length) anota(m, `${limpo.frota} editada: ${lista.join(", ")}`);
  Object.assign(f, limpo);
  gravar();
  return f;
}

export function removerFrota(mobId, frotaId) {
  const m = porId(mobId);
  const pos = m.frotas.findIndex(x => x.id === frotaId);
  if (pos < 0) return null;
  const [f] = m.frotas.splice(pos, 1);
  anota(m, `${f.frota} removida`);
  gravar();
  return { mobId, f, pos };
}
export function devolverFrota({ mobId, f, pos }) {
  const m = porId(mobId);
  if (!m) return;
  m.frotas.splice(Math.min(pos, m.frotas.length), 0, f);
  anota(m, `${f.frota} voltou (remoção desfeita)`);
  gravar();
}

// ── guardar e backup ─────────────────────────────────────────────────────────

/** O que veio do navegador tem o mínimo para a tela não quebrar? */
export const legivel = m => !!m && typeof m.id === "string" && typeof m.nome === "string" && Array.isArray(m.frotas);

/** A frota guardada até 30/10/2026 tinha "placa" onde hoje é "carga". */
export function atualizar(m) {
  for (const f of m.frotas) if (f.carga === undefined && "placa" in f) { f.carga = f.placa; delete f.placa; }
  levarDeslocamento(m, m);
  return m;
}

/** Até 27/11/2026 as datas do deslocamento eram da mobilização; agora são de
 *  cada frota. As que estavam na mobilização (`de`) passam para as frotas
 *  dela que ainda não têm as suas. */
function levarDeslocamento(m, de) {
  const inicio = ehData(de.deslocInicio) ? de.deslocInicio : "";
  const fim = ehData(de.deslocFim) && !(inicio && de.deslocFim < inicio) ? de.deslocFim : "";
  if (inicio || fim) {
    for (const f of m.frotas) if (!f.deslocInicio && !f.deslocFim) { f.deslocInicio = inicio; f.deslocFim = fim; }
  }
  delete m.deslocInicio;
  delete m.deslocFim;
}

const historico = h => Array.isArray(h)
  ? h.filter(x => x && typeof x.texto === "string").map(x => ({ quando: String(x.quando || ""), texto: x.texto }))
  : [];

/** Limpa as mobilizações de um backup. A sem nome é ignorada; a frota que não
 *  passa na conferência também. */
export function sanear(lista) {
  const boas = [];
  let ignoradas = 0;
  for (const bruto of lista) {
    const { limpo, erros } = conferirMob(bruto || {});
    if (Object.keys(erros).length) { ignoradas++; continue; }
    const m = {
      ...limpo,
      id: typeof bruto.id === "string" && bruto.id ? bruto.id : novoId(),
      frotas: [],
      criadaEm: typeof bruto.criadaEm === "string" ? bruto.criadaEm : agora(),
      historico: historico(bruto.historico),
    };
    for (const bf of Array.isArray(bruto.frotas) ? bruto.frotas : []) {
      const r = conferirFrota(bf || {}, m);
      if (Object.keys(r.erros).length) continue;
      m.frotas.push({ id: typeof bf.id === "string" && bf.id ? bf.id : novoId(), ...r.limpo });
    }
    levarDeslocamento(m, bruto);
    boas.push(m);
  }
  return { boas, ignoradas };
}

function rotaNaPlanilha(m, f) {
  const r = rotaDaFrota(m, f);
  return [r.origem, r.destino, r.km == null ? "" : String(r.km).replace(".", ",")];
}

/** As mobilizações em CSV: uma linha por frota (a mobilização sem frota
 *  também sai, numa linha só). */
export function planilha(lista, ref = hoje()) {
  const cab = ["Mobilização", "Tipo de mobilização", "Projeto", "Local", "Origem", "Destino", "KM",
    "Início da mobilização", "Fim previsto da mobilização", "Situação da mobilização", "Frota", "Carga", "Tipo",
    "Motorista", "Situação da frota", "Início do deslocamento", "Fim previsto do deslocamento",
    "Origem do deslocamento", "Destino do deslocamento", "KM do deslocamento",
    "Mobilização da frota", "Desmobilização da frota", "Atrasada"];
  const linhas = [];
  for (const m of lista) {
    const km = m.km === "" || m.km == null ? "" : String(m.km).replace(".", ",");
    const base = [m.nome, m.tipoMob, m.projeto, m.local, m.origem, m.destino, km, dataPlanilha(m.inicio), dataPlanilha(m.fimPrevisto), SITUACOES_MOB[situacaoMob(m)]];
    if (!m.frotas.length) linhas.push([...base, "", "", "", "", "", "", "", "", "", "", "", "", ""]);
    for (const f of m.frotas) {
      linhas.push([...base, f.frota, f.carga, f.tipo, f.motorista, SITUACOES_FROTA[f.situacao],
        dataPlanilha(f.deslocInicio), dataPlanilha(f.deslocFim), ...rotaNaPlanilha(m, f), dataPlanilha(f.dataMobilizacao), dataPlanilha(f.dataDesmobilizacao), atrasada(f, ref) ? "Sim" : ""]);
    }
  }
  return csv([cab, ...linhas]);
}
