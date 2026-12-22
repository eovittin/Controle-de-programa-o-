// A programação mensal de cada bem: junta, para o mês, o que o bem tem no
// site todo — as programações (Agenda), as mobilizações em que a frota dele
// está e os planos de mobilização em que ele leva carreta. Só lê; quem muda
// são as telas de cada coisa.

import { ehData, somaDias, diasNoMes, brCurto, brData, hoje } from "./util.js";
import * as D from "./dados.js";
import * as M from "./mobilizacoes.js";
import * as PL from "./planos.js";
import * as B from "./bens.js";

/** O primeiro e o último dia do mês "2026-12". */
export const limites = mes => [mes + "-01", `${mes}-${String(diasNoMes(mes)).padStart(2, "0")}`];

/** Os dias do mês, "2026-12-01" … "2026-12-31". */
export const diasDoMes = mes => Array.from({ length: diasNoMes(mes) }, (_, i) => somaDias(mes + "-01", i));

/** A ordem das cores num dia com mais de uma coisa: a que pede atenção vence,
 *  e a mobilização (que dura semanas) fica por baixo do que é daquele dia. */
const PESO_COR = { "s-atrasada": 0, "m-atrasada": 0, "s-hoje": 1, "s-andamento": 1,
  "s-programada": 2, "e-plano": 3, "e-mob": 4, "s-concluida-atraso": 5, "s-concluida": 5 };

/** Um evento: { tipo ("prog", "mob" ou "plano"), id, frota, de, ate (null =
 *  sem data de saída), titulo, detalhe, classe (a cor), rotulo (a situação),
 *  aberto, motorista?, e o que abre: itemId, mobId ou planoId }. */
function daProgramacao(it, ref) {
  const s = D.situacao(it, ref);
  return {
    tipo: "prog", id: "p:" + it.id, itemId: it.id, frota: it.frota, de: it.data, ate: D.prazo(it),
    titulo: it.atividade,
    detalhe: [D.horario(it), D.nomeCategoria(it.categoria), it.tipoMob, it.projeto ? "Projeto " + it.projeto : "", it.operacao,
      it.onde, it.responsavel].filter(Boolean).join(" · "),
    classe: "s-" + s, rotulo: D.SITUACOES[s], aberto: D.ABERTAS.includes(s),
    corNoDia: dia => "s-" + D.situacaoDia(it, dia, ref),
  };
}

/** De quando a quando a frota está por conta da mobilização: do começo do
 *  deslocamento (ou da mobilização) até a desmobilização; sem ela, até o fim
 *  previsto da mobilização, ou sem data de saída (null). */
export function periodoNaMob(m, f) {
  const de = [f.deslocInicio, f.dataMobilizacao, m.inicio].find(ehData);
  if (!de) return null;
  let ate = ehData(f.dataDesmobilizacao) ? f.dataDesmobilizacao : null;
  if (!ate) ate = f.situacao === "desmobilizada" ? de : ehData(m.fimPrevisto) && m.fimPrevisto >= de ? m.fimPrevisto : null;
  return { de, ate: ate && ate < de ? de : ate };
}

function daMobilizacao(m, f, p, ref) {
  const atrasada = M.atrasada(f, ref);
  const r = M.rotaDaFrota(m, f);
  const classe = atrasada ? "m-atrasada" : "m-" + f.situacao;
  return {
    tipo: "mob", id: "m:" + m.id + ":" + f.id, mobId: m.id, frota: f.frota, de: p.de, ate: p.ate,
    titulo: "Mobilização: " + m.nome,
    detalhe: [f.carga, f.tipo, r.origem || r.destino ? `${r.origem || "?"} → ${r.destino || "?"}` : "",
      f.motorista ? "Motorista: " + f.motorista : "", p.ate ? "" : "sem data de saída"].filter(Boolean).join(" · "),
    classe, rotulo: atrasada ? "Atrasada" : M.SITUACOES_FROTA[f.situacao], aberto: f.situacao !== "desmobilizada",
    motorista: f.motorista || "",
    // no quadro do mês, a mobilização tem a cor dela (a não ser atrasada)
    corNoDia: () => atrasada ? "m-atrasada" : "e-mob",
  };
}

function doPlano(p, c) {
  return {
    tipo: "plano", id: "c:" + p.id + ":" + c.id, planoId: p.id, frota: c.frota, de: p.data || "", ate: p.data || "",
    titulo: "Plano de mobilização: " + p.nome,
    detalhe: [`Carreta ${PL.numeroDaCarreta(c.numero)}`, `${c.origem} → ${c.destino}`, c.conjunto,
      c.peso != null ? `${PL.peso(c.peso)} t` : "", c.sai ? "sai na otimização de carga" : ""].filter(Boolean).join(" · "),
    classe: "e-plano", rotulo: "Plano", aberto: true,
    corNoDia: () => "e-plano",
  };
}

/** Tudo o que cai entre `de` e `ate`, de todas as frotas: Map chave da
 *  frota → eventos. Com `semData`, os planos sem data entram também (com
 *  `de` vazio). Programação cancelada fica de fora. */
export function eventos(de, ate, ref = hoje(), { semData = false } = {}) {
  const mapa = new Map();
  const por = (frota, ev) => {
    const k = B.chave(frota);
    if (!k) return;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(ev);
  };
  for (const it of D.todos()) {
    if (!it.frota || it.status === "cancelada" || !D.noPeriodo(it, de, ate)) continue;
    por(it.frota, daProgramacao(it, ref));
  }
  for (const m of M.todas()) {
    for (const f of m.frotas) {
      const p = f.frota ? periodoNaMob(m, f) : null;
      if (!p || p.de > ate || (p.ate && p.ate < de)) continue;
      por(f.frota, daMobilizacao(m, f, p, ref));
    }
  }
  for (const p of PL.todos()) {
    const noMes = ehData(p.data) && p.data >= de && p.data <= ate;
    if (!noMes && !(semData && !p.data)) continue;
    for (const c of p.carretas) if (c.frota) por(c.frota, doPlano(p, c));
  }
  for (const l of mapa.values()) l.sort(ordemEventos);
  return mapa;
}

/** Pela data de começo; sem data no fim. */
export const ordemEventos = (a, b) => (a.de || "9999").localeCompare(b.de || "9999") ||
  (a.tipo === "prog" ? 0 : 1) - (b.tipo === "prog" ? 0 : 1) || a.titulo.localeCompare(b.titulo, "pt-BR");

/** Os eventos de um bem (pela frota e pela placa), sem repetir. */
export function doBem(b, mapa) {
  const vistos = new Set();
  const lista = [];
  for (const k of B.chavesDoBem(b)) for (const ev of mapa.get(k) || []) {
    if (!vistos.has(ev.id)) { vistos.add(ev.id); lista.push(ev); }
  }
  return lista.sort(ordemEventos);
}

/** O evento cobre o dia? (o sem data de saída cobre todos depois do começo) */
export const noDia = (ev, dia) => !!ev.de && ev.de <= dia && (ev.ate == null || ev.ate >= dia);

/** A cor de cada dia do mês para a linha do bem: [{ dia, classe, eventos }]. */
export function dias(lista, mes) {
  return diasDoMes(mes).map(dia => {
    const doDia = lista.filter(ev => noDia(ev, dia));
    const cores = doDia.map(ev => ev.corNoDia(dia)).sort((a, b) => (PESO_COR[a] ?? 9) - (PESO_COR[b] ?? 9));
    return { dia, classe: cores[0] || "", eventos: doDia };
  });
}

/** "23/12", "23/12 a 26/12", "desde 05/12" — quando o evento acontece. */
export function quando(ev) {
  if (!ev.de) return "sem data";
  if (ev.ate == null) return `desde ${brCurto(ev.de)}`;
  return ev.ate === ev.de ? brCurto(ev.de) : `${brCurto(ev.de)} a ${brCurto(ev.ate)}`;
}

/** Os eventos do bem no mês, separados para a ficha: os que ainda vão
 *  acontecer (ou estão acontecendo, ou atrasaram e não foram feitos), os que
 *  já passaram e os planos sem data. */
export function separar(lista, ref = hoje()) {
  const semData = lista.filter(ev => !ev.de);
  const comData = lista.filter(ev => ev.de);
  const passou = ev => ev.ate != null && ev.ate < ref && !(ev.tipo === "prog" && ev.aberto);
  return { proximas: comData.filter(ev => !passou(ev)), passadas: comData.filter(passou), semData };
}

/** O motorista do bem: o do cadastro, ou o da mobilização em que ele está
 *  no mês (com de onde veio). */
export function motoristaDo(b, lista) {
  if (b.motorista) return { nome: b.motorista, de: "" };
  const ev = lista.find(e => e.tipo === "mob" && e.motorista && e.aberto) || lista.find(e => e.tipo === "mob" && e.motorista);
  return ev ? { nome: ev.motorista, de: ev.titulo } : { nome: "", de: "" };
}

/** As frotas que têm alguma coisa no mês e não estão no cadastro dos bens. */
export function foraDoCadastro(mapa) {
  const idx = B.indice();
  const fora = new Map();
  for (const [k, l] of mapa) if (!idx.has(k) && l.some(ev => ev.de)) fora.set(k, l.find(ev => ev.de).frota);
  return [...fora.values()].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

const nomeTipo = { prog: "Programação", mob: "Mobilização", plano: "Plano de mobilização" };

/** O mês em planilha: uma linha por programação de cada bem; o bem livre no
 *  mês aparece numa linha só, com "Livre no mês". */
export function planilha(bens, mes, ref = hoje()) {
  const [de, ate] = limites(mes);
  const mapa = eventos(de, ate, ref);
  const colunas = ["Bem", "Placa", "Nome do bem", "Modelo", "Motorista", "Começa", "Termina", "O quê", "Descrição", "Detalhe", "Situação"];
  const linhas = [];
  for (const b of bens) {
    const lista = doBem(b, mapa);
    const mot = motoristaDo(b, lista).nome;
    const base = [b.bem, b.placa, b.nome, b.modelo, mot];
    if (!lista.length) { linhas.push([...base, "", "", "", "", "", "Livre no mês"]); continue; }
    for (const ev of lista) {
      linhas.push([...base, brData(ev.de), ev.ate == null ? "sem data de saída" : brData(ev.ate), nomeTipo[ev.tipo],
        ev.tipo === "prog" ? ev.titulo : ev.titulo.replace(/^[^:]+: /, ""), ev.detalhe, ev.rotulo]);
    }
  }
  return { colunas, linhas };
}
