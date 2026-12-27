// A relação de frotas (em Gestão): a planilha "Relação de Frotas" do Excel,
// lida aqui no navegador — a relação geral dos bens, os cavalos, os
// implementos e quem dirige cada frota (homem × frota).
//
// A planilha não vai para o GitHub (lá o site é público, e ela tem placas e
// nomes): fica guardada só neste navegador, como o resto, e vai junto no
// backup e no link para outro aparelho. Cada carga troca a relação inteira
// (é a foto da planilha), mas dá para corrigir e completar aqui: mudar as
// células, acrescentar e tirar linhas e colunas. O que muda aqui fica
// marcado (editadaEm) e vale no backup como a versão mais nova.
//
// As abas são reconhecidas pelo nome e pelo cabeçalho, e as colunas pelo
// título (sem acento, maiúscula ou espaço sobrando): mudar a ordem das
// colunas ou acrescentar uma nova na planilha não atrapalha.

import { banco, gravar } from "./armazem.js";
import { texto, semAcento } from "./util.js";
import { chave } from "./bens.js";

const LIMITE_CELULA = 400, LIMITE_LINHAS = 5000, LIMITE_COLUNAS = 60, LIMITE_ABAS = 20;

export const relacao = () => banco.frotas;

/** "CONTRATO DE ARREDAMENTO " → "contrato de arredamento" */
export const norm = v => semAcento(texto(v, LIMITE_CELULA)).replace(/[^a-z0-9]+/g, " ").trim();

export const TIPOS = {
  geral: { rotulo: "Relação geral", um: "bem", varios: "bens" },
  cavalos: { rotulo: "Cavalos", um: "cavalo", varios: "cavalos" },
  implementos: { rotulo: "Implementos", um: "implemento", varios: "implementos" },
  motoristas: { rotulo: "Homem × frota", um: "frota", varios: "frotas" },
  outra: { rotulo: "", um: "linha", varios: "linhas" },
};
const ORDEM = ["geral", "cavalos", "implementos", "motoristas", "outra"];

// ── ler a planilha ───────────────────────────────────────────────────────────

/** A linha do cabeçalho: a primeira (das 10 primeiras) que fala de bem, frota,
 *  placa ou nome; se nenhuma, a primeira com duas células preenchidas. */
function linhaDoCabecalho(linhas) {
  const topo = linhas.slice(0, 10);
  const fala = topo.findIndex(l => (l || []).some(c => ["bem", "frota", "placa", "nome"].includes(norm(c))));
  return fala >= 0 ? fala : topo.findIndex(l => (l || []).filter(c => texto(c)).length >= 2);
}

/** De que é a aba: pelo nome, e se o nome não diz, pelo cabeçalho. */
function tipoDaAba(nome, ids) {
  const n = norm(nome), tem = id => ids.includes(id);
  const carretas = ids.some(id => /^carreta\b/.test(id));
  if ((/homem|motorista/.test(n) && (tem("nome") || tem("frota"))) || (tem("nome") && tem("frota") && carretas)) return "motoristas";
  if (!tem("bem") && !tem("frota")) return "outra";
  if (/cavalo/.test(n)) return "cavalos";
  if (/implemento|carreta/.test(n)) return "implementos";
  if (/geral/.test(n)) return "geral";
  if (tem("modelo") && !tem("metragem")) return "cavalos";
  if (tem("locker") || (tem("metragem") && !tem("acao"))) return "implementos";
  return tem("placa") ? "geral" : "outra";
}

/** O título como fica na tela: "PLACA " → "Placa"; "CMT" e "Nome do Bem"
 *  ficam como estão. */
export function rotulo(titulo) {
  const t = texto(titulo, 80);
  return t.length > 3 && t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t;
}

const soZeros = v => /^0+$/.test(v);

/** Uma aba da planilha (lerArquivo) → { nome, tipo, colunas, linhas }, ou
 *  null se não tem tabela. Saem as linhas e as colunas vazias, as colunas só
 *  de zeros (conta contábil zerada) e, no homem × frota, as listas de
 *  cavalos e implementos que ficam ao lado (servem de lista de escolha). */
export function lerAba({ nome, linhas }) {
  const i = linhaDoCabecalho(linhas || []);
  if (i < 0) return null;
  const cab = (linhas[i] || []).slice(0, LIMITE_COLUNAS).map(c => texto(c, 80));
  const corpo = linhas.slice(i + 1).map(l => cab.map((_, j) => texto((l || [])[j], LIMITE_CELULA)));
  const ids = cab.map(norm);
  const tipo = tipoDaAba(nome, ids);
  const ficam = cab.map((_, j) => j).filter(j => {
    const valores = corpo.map(l => l[j]).filter(Boolean);
    if (!valores.length) return false;
    if (valores.every(soZeros)) return false;
    if (tipo === "motoristas" && ["cavalos", "implementos"].includes(ids[j])) return false;
    return true;
  });
  if (!ficam.length) return null;
  const vistos = new Set();
  const colunas = ficam.map(j => {
    let id = ids[j] || `coluna ${j + 1}`;
    while (vistos.has(id)) id += " 2";
    vistos.add(id);
    return { titulo: rotulo(cab[j]) || `Coluna ${j + 1}`, id };
  });
  const dados = corpo.map(l => ficam.map(j => l[j])).filter(l => l.some(Boolean)).slice(0, LIMITE_LINHAS);
  if (!dados.length) return null;
  return { nome: texto(nome, 60) || TIPOS[tipo].rotulo || "Aba", tipo, colunas, linhas: dados };
}

/** As abas do arquivo → a relação: { arquivo, em, abas }; e as abas que
 *  ficaram de fora (sem tabela). */
export function daPlanilha(abasDoArquivo, arquivo, em = new Date().toISOString()) {
  const abas = [], deFora = [];
  for (const a of abasDoArquivo.slice(0, LIMITE_ABAS)) {
    const lida = lerAba(a);
    if (lida) abas.push(lida); else deFora.push(a.nome);
  }
  abas.sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
  return { relacao: { arquivo: texto(arquivo, 120), em, abas }, deFora };
}

/** Tem o que mostrar: pelo menos uma aba com bens ou com o homem × frota. */
export const temBens = rel => !!rel?.abas.some(a => a.tipo !== "outra");

// ── as colunas que o site entende ────────────────────────────────────────────

/** A posição da coluna, por id (o primeiro que existir). */
export const coluna = (aba, ...ids) => {
  for (const id of ids) {
    const j = aba.colunas.findIndex(c => c.id === id);
    if (j >= 0) return j;
  }
  return -1;
};
const comeca = (aba, prefixo) => aba.colunas.findIndex(c => c.id.startsWith(prefixo));
const carretas = aba => aba.colunas.map((c, j) => /^carreta\b/.test(c.id) ? j : -1).filter(j => j >= 0);

/** A coluna do número do bem: Bem, ou Frota no homem × frota. */
export const colunaDoBem = aba => aba.tipo === "motoristas" ? coluna(aba, "frota", "bem") : coluna(aba, "bem", "frota");

/** O que cada coluna é, para a tela pintar: bem, placa, categoria, contrato,
 *  status, posse, carreta, acao, motorista — ou "" (texto comum). */
export function papel(aba, j) {
  const id = aba.colunas[j].id;
  if (j === colunaDoBem(aba)) return "bem";
  if (aba.tipo === "motoristas" && id === "nome") return "motorista";
  if (/^carreta\b/.test(id) && aba.tipo === "motoristas") return "carreta";
  if (id === "placa") return "placa";
  if (id === "categoria") return "categoria";
  if (id.startsWith("contrato")) return "contrato";
  if (id === "status") return "status";
  if (id === "em posse") return "posse";
  if (id === "acao") return "acao";
  return "";
}

/** "NÃO está cadastrado" → pendente; "OK" → ok; "N/A" → na. */
export function contrato(v) {
  const n = norm(v);
  if (!n) return "";
  if (/\bnao\b/.test(n)) return "pendente";
  if (n === "ok" || n === "sim") return "ok";
  if (n === "n a" || n === "na") return "na";
  return "";
}
export const inoperante = v => norm(v).startsWith("inoperante");

/** O valor mais comum da coluna (a casa: "MAKRO TRANSPORTE" em "Em posse"). */
function maisComum(aba, j) {
  const conta = new Map();
  for (const l of aba.linhas) if (l[j]) conta.set(norm(l[j]), (conta.get(norm(l[j])) || 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

/** Em posse de outro (a unidade diferente da mais comum na coluna). Sim/não
 *  não conta: aí a coluna só diz se está em posse. */
export function foraDeCasa(aba) {
  const j = coluna(aba, "em posse");
  if (j < 0) return () => false;
  const casa = maisComum(aba, j);
  if (["sim", "nao"].includes(casa)) return () => false;
  return linha => !!linha[j] && norm(linha[j]) !== casa;
}

/** O bem é cavalo? Pelo nome do bem ("CAVALO TRATOR…"), ou pela aba. */
function ehCavalo(aba, linha) {
  if (aba.tipo === "cavalos") return true;
  if (aba.tipo === "implementos") return false;
  const j = coluna(aba, "nome do bem");
  return j >= 0 && /^cavalo/.test(norm(linha[j]));
}

// ── os números do alto ───────────────────────────────────────────────────────

const contar = (lista, f) => lista.reduce((n, x) => n + (f(x) ? 1 : 0), 0);

/** As abas de bens que contam: a relação geral, se tem; senão cavalos e
 *  implementos juntos. */
function abasDeBens(rel) {
  const geral = rel.abas.filter(a => a.tipo === "geral");
  return geral.length ? geral : rel.abas.filter(a => a.tipo === "cavalos" || a.tipo === "implementos");
}

export function numeros(rel) {
  const r = { bens: 0, cavalos: 0, implementos: 0, categorias: [], pendentes: 0, fora: 0, onde: [], inoperantes: 0,
    comAcao: 0, frotas: 0, motoristas: 0, semMotorista: 0 };
  const categorias = new Map(), onde = new Map();
  for (const aba of abasDeBens(rel)) {
    const jc = coluna(aba, "categoria"), jt = comeca(aba, "contrato"), js = coluna(aba, "status"), ja = coluna(aba, "acao");
    const jp = coluna(aba, "em posse"), fora = foraDeCasa(aba);
    for (const l of aba.linhas) {
      r.bens++;
      if (ehCavalo(aba, l)) r.cavalos++; else r.implementos++;
      if (jc >= 0 && l[jc]) categorias.set(l[jc], (categorias.get(l[jc]) || 0) + 1);
      if (jt >= 0 && contrato(l[jt]) === "pendente") r.pendentes++;
      if (js >= 0 && inoperante(l[js])) r.inoperantes++;
      if (ja >= 0 && l[ja]) r.comAcao++;
      if (fora(l)) { r.fora++; onde.set(l[jp], (onde.get(l[jp]) || 0) + 1); }
    }
  }
  r.categorias = [...categorias].sort((a, b) => b[1] - a[1]);
  r.onde = [...onde].sort((a, b) => b[1] - a[1]);
  for (const aba of rel.abas.filter(a => a.tipo === "motoristas")) {
    const jf = colunaDoBem(aba), jn = coluna(aba, "nome");
    for (const l of aba.linhas) {
      if (jf >= 0 && l[jf]) r.frotas++;
      if (jn >= 0 && l[jn]) r.motoristas++;
      if (jf >= 0 && l[jf] && (jn < 0 || !l[jn])) r.semMotorista++;
    }
  }
  return r;
}

// ── filtros e busca ──────────────────────────────────────────────────────────

/** Os filtros que fazem sentido na aba (só os que acham alguma linha):
 *  [{ id, rotulo, passa(linha) }]. */
export function filtros(aba) {
  const lista = [{ id: "todos", rotulo: aba.tipo === "motoristas" ? "Todas as frotas" : "Todos os bens", passa: () => true }];
  const jt = comeca(aba, "contrato"), js = coluna(aba, "status"), ja = coluna(aba, "acao"), jc = coluna(aba, "categoria");
  if (jt >= 0) lista.push({ id: "pendente", rotulo: "Contrato não cadastrado", passa: l => contrato(l[jt]) === "pendente" });
  const fora = foraDeCasa(aba);
  lista.push({ id: "fora", rotulo: "Em posse de outra unidade", passa: fora });
  if (js >= 0) lista.push({ id: "inoperante", rotulo: "Inoperantes", passa: l => inoperante(l[js]) });
  if (ja >= 0) lista.push({ id: "acao", rotulo: "Com ação definida", passa: l => !!l[ja] });
  if (jc >= 0) {
    for (const v of [...new Set(aba.linhas.map(l => l[jc]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"))) {
      lista.push({ id: "cat:" + norm(v), rotulo: v, passa: l => norm(l[jc]) === norm(v) });
    }
  }
  if (aba.tipo === "motoristas") {
    const jf = colunaDoBem(aba), jn = coluna(aba, "nome");
    if (jn >= 0) lista.push({ id: "semMotorista", rotulo: "Sem motorista", passa: l => !!l[jf] && !l[jn] });
  }
  return lista.filter((f, i) => i === 0 || aba.linhas.some(f.passa));
}

/** A busca acha em qualquer célula; "F-93" (o jeito da frota no site) acha
 *  os bens que começam com 93 — e não a placa que tem 93 no meio. */
export function casaBusca(linha, termo, bem = "") {
  if (!termo) return true;
  const alvo = semAcento(linha.join(" "));
  const junto = alvo.replace(/[\s.\-/]/g, "");
  const numero = bem ? chave(bem).replace(/^F/, "") : "";
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => {
    if (/^f-?\d+$/.test(p)) {
      const d = p.replace(/^f-?0*/, "");
      return bem ? numero.startsWith(d) : junto.includes(d);
    }
    return alvo.includes(p) || junto.includes(p.replace(/[.\-/]/g, ""));
  });
}

/** Do menor bem para o maior (o 1019 depois do 938; o 0150 é o 150). */
export function ordenar(aba, linhas) {
  const j = colunaDoBem(aba);
  if (j < 0) return linhas;
  const num = v => chave(v).replace(/^F/, "");
  return [...linhas].sort((a, b) => num(a[j]).localeCompare(num(b[j]), "pt-BR", { numeric: true }));
}

// ── a ficha do bem ───────────────────────────────────────────────────────────

/** As linhas de um bem em todas as abas de bens: [{ aba, linha }]. */
function linhasDoBem(rel, k) {
  const achou = [];
  for (const aba of rel.abas) {
    if (aba.tipo === "motoristas") continue;
    const j = colunaDoBem(aba);
    if (j < 0) continue;
    for (const linha of aba.linhas) if (linha[j] && chave(linha[j]) === k) achou.push({ aba, linha });
  }
  return achou;
}

/** O resumo de um bem para a ficha do conjunto: placa e o que ele é. */
export function resumoDoBem(rel, bem) {
  const achou = linhasDoBem(rel, chave(bem));
  const pega = acha => {
    for (const { aba, linha } of achou) {
      const j = acha(aba);
      if (j >= 0 && linha[j]) return linha[j];
    }
    return "";
  };
  const por = id => aba => coluna(aba, id);
  return { bem, achou: achou.length > 0, placa: pega(por("placa")), nome: pega(por("nome do bem")), metragem: pega(por("metragem")),
    modelo: pega(por("modelo")), categoria: pega(por("categoria")), contrato: pega(aba => comeca(aba, "contrato")) };
}

/** Tudo do bem: os campos de todas as abas (sem repetir; o que discorda vem
 *  com o nome da aba), quem dirige e com que carretas, e quem puxa (se é
 *  carreta). */
export function ficha(rel, bem) {
  const k = chave(bem);
  const achou = linhasDoBem(rel, k);
  const campos = [];
  for (const { aba, linha } of achou) {
    const jb = colunaDoBem(aba);
    aba.colunas.forEach((c, j) => {
      if (j === jb || !linha[j]) return;
      // o mesmo campo em outra aba: pelo título, ou pelo papel (o "Contrato
      // de arrendamento" de uma aba é o "Contrato de arredamento" da outra)
      const p = papel(aba, j), id = p === "contrato" ? "contrato" : c.id;
      const igual = campos.find(x => x.id === id);
      if (igual && norm(igual.valor) === norm(linha[j])) return;
      campos.push({ id, titulo: igual ? `${c.titulo} (${aba.nome})` : c.titulo, valor: linha[j], papel: p });
    });
  }
  const dirige = [], puxa = [];
  for (const aba of rel.abas.filter(a => a.tipo === "motoristas")) {
    const jf = colunaDoBem(aba), jn = coluna(aba, "nome"), jfun = coluna(aba, "funcao"), jcs = carretas(aba);
    for (const l of aba.linhas) {
      const conj = {
        frota: jf >= 0 ? l[jf] : "", motorista: jn >= 0 ? l[jn] : "", funcao: jfun >= 0 ? l[jfun] : "",
        carretas: jcs.map(j => l[j]).filter(Boolean),
      };
      if (conj.frota && chave(conj.frota) === k) dirige.push(conj);
      else if (conj.carretas.some(c => chave(c) === k)) puxa.push(conj);
    }
  }
  const primeira = achou[0];
  const bemComoNaPlanilha = primeira ? primeira.linha[colunaDoBem(primeira.aba)] : (dirige[0]?.frota || String(bem));
  return { bem: bemComoNaPlanilha, chave: k, abas: [...new Set(achou.map(a => a.aba.nome))], campos, dirige, puxa };
}

// ── quem está livre (pelo homem × frota) ─────────────────────────────────────

/** Os cavalos sem motorista, os implementos que nenhum conjunto puxa e os
 *  motoristas sem frota (ou com a frota inoperante). O bem inoperante não
 *  está livre: vem à parte (todos, com conjunto ou não). null sem a aba
 *  homem × frota. Cada bem: { bem, placa, nome, posse (a outra unidade, se
 *  está lá), carretas }; cada motorista: { nome, funcao, frota, motivo, i, r }
 *  (i e r: a aba e a linha dele). */
export function disponiveis(rel) {
  const mot = rel.abas.map((aba, i) => ({ aba, i })).filter(x => x.aba.tipo === "motoristas");
  if (!mot.length) return null;
  const dirigidos = new Set(), atrelados = new Set(), semMotorista = new Map(), linhas = [];
  for (const { aba, i } of mot) {
    const jf = colunaDoBem(aba), jn = coluna(aba, "nome"), jfun = coluna(aba, "funcao"), jcs = carretas(aba);
    aba.linhas.forEach((l, r) => {
      const frota = jf >= 0 ? l[jf] : "", nome = jn >= 0 ? l[jn] : "", funcao = jfun >= 0 ? l[jfun] : "";
      const cs = jcs.map(j => l[j]).filter(Boolean);
      for (const c of cs) atrelados.add(chave(c));
      if (frota && nome) dirigidos.add(chave(frota));
      else if (frota) semMotorista.set(chave(frota), { frota, carretas: cs });
      linhas.push({ frota, nome, funcao, i, r });
    });
  }
  const cavalos = [], implementos = [], inoperantes = [], parados = new Set(), vistos = new Set();
  for (const aba of abasDeBens(rel)) {
    const jb = colunaDoBem(aba), js = coluna(aba, "status"), jp = coluna(aba, "em posse");
    const jpl = coluna(aba, "placa"), jnb = coluna(aba, "nome do bem"), fora = foraDeCasa(aba);
    if (jb < 0) continue;
    for (const l of aba.linhas) {
      const k = l[jb] ? chave(l[jb]) : "";
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      const cavalo = ehCavalo(aba, l), parado = js >= 0 && inoperante(l[js]);
      const item = { bem: l[jb], placa: jpl >= 0 ? l[jpl] : "", nome: jnb >= 0 ? l[jnb] : "", posse: fora(l) ? l[jp] : "",
        carretas: cavalo ? semMotorista.get(k)?.carretas || [] : [] };
      if (parado) { parados.add(k); inoperantes.push({ ...item, cavalo }); continue; }
      if (!(cavalo ? dirigidos.has(k) : atrelados.has(k))) (cavalo ? cavalos : implementos).push(item);
    }
  }
  // sem as abas de bens, os cavalos livres são as frotas sem motorista
  if (!vistos.size) for (const { frota, carretas: cs } of semMotorista.values()) cavalos.push({ bem: frota, placa: "", nome: "", posse: "", carretas: cs });
  const motoristas = linhas.filter(x => x.nome && (!x.frota || parados.has(chave(x.frota))))
    .map(x => ({ nome: x.nome, funcao: x.funcao, frota: x.frota, motivo: x.frota ? "frota inoperante" : "sem frota", i: x.i, r: x.r }));
  const porBem = (a, b) => chave(a.bem).localeCompare(chave(b.bem), "pt-BR", { numeric: true });
  return { cavalos: cavalos.sort(porBem), implementos: implementos.sort(porBem), motoristas, inoperantes: inoperantes.sort(porBem) };
}

// ── editar aqui ──────────────────────────────────────────────────────────────

const abaDe = i => banco.frotas?.abas[i] || null;
function mexeu() {
  banco.frotas.editadaEm = new Date().toISOString();
  return gravar();
}

/** Onde o bem está: [{ i (a aba), r (a linha) }] — nas abas de bens, pela
 *  coluna do bem, e no homem × frota, pela frota. */
export function ondeEsta(rel, bem) {
  const k = chave(bem), achou = [];
  if (!k) return achou;
  rel.abas.forEach((aba, i) => {
    const j = colunaDoBem(aba);
    if (j >= 0) aba.linhas.forEach((l, r) => { if (l[j] && chave(l[j]) === k) achou.push({ i, r }); });
  });
  return achou;
}

/** A linha serve? No homem × frota, o nome ou a frota; nas outras, o bem. */
export function conferirLinha(aba, valores) {
  const erros = {};
  const tem = j => j >= 0 && texto(valores[j]);
  if (aba.tipo === "motoristas") {
    if (!tem(colunaDoBem(aba)) && !tem(coluna(aba, "nome"))) erros.linha = "Escreva o nome do motorista ou a frota.";
  } else if (colunaDoBem(aba) >= 0 && !tem(colunaDoBem(aba))) erros.linha = `Escreva o ${aba.colunas[colunaDoBem(aba)].titulo.toLowerCase()}.`;
  return erros;
}

export function editarCelula(i, r, j, valor) {
  const aba = abaDe(i);
  if (!aba?.linhas[r] || j < 0 || j >= aba.colunas.length) return false;
  aba.linhas[r][j] = texto(valor, LIMITE_CELULA);
  return mexeu();
}

export function editarLinha(i, r, valores) {
  const aba = abaDe(i);
  if (!aba?.linhas[r]) return false;
  aba.linhas[r] = aba.colunas.map((_, j) => texto(valores[j], LIMITE_CELULA));
  return mexeu();
}

/** Uma linha no fim da aba; devolve a posição (-1 se a aba está cheia). */
export function novaLinha(i, valores = []) {
  const aba = abaDe(i);
  if (!aba || aba.linhas.length >= LIMITE_LINHAS) return -1;
  aba.linhas.push(aba.colunas.map((_, j) => texto(valores[j], LIMITE_CELULA)));
  mexeu();
  return aba.linhas.length - 1;
}

export function excluirLinha(i, r) {
  const aba = abaDe(i);
  if (!aba?.linhas[r]) return null;
  const [linha] = aba.linhas.splice(r, 1);
  mexeu();
  return { i, r, linha };
}
export function devolverLinha({ i, r, linha }) {
  const aba = abaDe(i);
  if (!aba) return;
  aba.linhas.splice(Math.min(r, aba.linhas.length), 0, linha);
  mexeu();
}

const idNovo = (aba, titulo, fora = -1) => {
  const base = norm(titulo) || "coluna";
  let id = base, n = 2;
  while (aba.colunas.some((c, j) => j !== fora && c.id === id)) id = `${base} ${n++}`;
  return id;
};

/** Uma coluna nova no fim da aba (vazia em todas as linhas). Devolve { j } ou { erro }. */
export function novaColuna(i, titulo) {
  const aba = abaDe(i), t = texto(titulo, 80);
  if (!aba) return { erro: "A aba não existe mais." };
  if (!t) return { erro: "Escreva o nome da coluna." };
  if (aba.colunas.length >= LIMITE_COLUNAS) return { erro: `A aba já tem ${LIMITE_COLUNAS} colunas.` };
  aba.colunas.push({ titulo: t, id: idNovo(aba, t) });
  for (const l of aba.linhas) l.push("");
  mexeu();
  return { j: aba.colunas.length - 1 };
}

/** Novo nome para a coluna. A do bem (ou da frota) só muda o título: o site
 *  continua sabendo que é ela. */
export function renomearColuna(i, j, titulo) {
  const aba = abaDe(i), t = texto(titulo, 80);
  if (!aba?.colunas[j]) return { erro: "A coluna não existe mais." };
  if (!t) return { erro: "Escreva o nome da coluna." };
  const doBem = j === colunaDoBem(aba);
  aba.colunas[j] = { titulo: t, id: doBem ? aba.colunas[j].id : idNovo(aba, t, j) };
  mexeu();
  return { j };
}

/** Tira a coluna (menos a do bem, que o site precisa). Devolve o que saiu, para o desfazer, ou { erro }. */
export function excluirColuna(i, j) {
  const aba = abaDe(i);
  if (!aba?.colunas[j]) return { erro: "A coluna não existe mais." };
  if (j === colunaDoBem(aba)) return { erro: `A coluna ${aba.colunas[j].titulo} não sai: é por ela que o site acha cada bem.` };
  if (aba.colunas.length === 1) return { erro: "A aba precisa de pelo menos uma coluna." };
  const [col] = aba.colunas.splice(j, 1);
  const valores = aba.linhas.map(l => l.splice(j, 1)[0]);
  mexeu();
  return { i, j, col, valores };
}
export function devolverColuna({ i, j, col, valores }) {
  const aba = abaDe(i);
  if (!aba) return;
  aba.colunas.splice(j, 0, col);
  aba.linhas.forEach((l, r) => l.splice(j, 0, valores[r] ?? ""));
  mexeu();
}

// ── guardar ──────────────────────────────────────────────────────────────────

export function guardar(rel) {
  banco.frotas = rel;
  return gravar();
}

export function remover() {
  banco.frotas = null;
  return gravar();
}

/** A relação de um backup ou do navegador, conferida; ou null. */
export function sanear(bruto) {
  if (!bruto || typeof bruto !== "object" || !Array.isArray(bruto.abas)) return null;
  const abas = [];
  for (const a of bruto.abas.slice(0, LIMITE_ABAS)) {
    if (!a || !Array.isArray(a.colunas) || !Array.isArray(a.linhas) || !a.colunas.length) continue;
    const colunas = a.colunas.slice(0, LIMITE_COLUNAS).map(c => ({ titulo: texto(c?.titulo, 80), id: texto(c?.id, 80) }));
    if (colunas.some(c => !c.id)) continue;
    const linhas = a.linhas.filter(Array.isArray).slice(0, LIMITE_LINHAS)
      .map(l => colunas.map((_, j) => texto(l[j], LIMITE_CELULA))).filter(l => l.some(Boolean));
    abas.push({ nome: texto(a.nome, 60) || "Aba", tipo: TIPOS[a.tipo] ? a.tipo : "outra", colunas, linhas });
  }
  if (!abas.length) return null;
  const data = v => typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : "";
  const em = data(bruto.em) || new Date(0).toISOString();
  const editadaEm = data(bruto.editadaEm);
  return { arquivo: texto(bruto.arquivo, 120), em, ...(editadaEm ? { editadaEm } : {}), abas };
}

/** A data da versão: a da última mudança aqui, ou a da carga da planilha. */
export const versao = rel => rel.editadaEm && rel.editadaEm > rel.em ? rel.editadaEm : rel.em;

/** Do backup: entra se aqui não tem, se é para substituir ou se a do backup
 *  é mais nova (carregada ou mexida depois). Devolve "nova", "atualizada" ou "". */
export function receber(bruto, substituir = false) {
  const r = sanear(bruto);
  if (!r) return "";
  if (!banco.frotas) { banco.frotas = r; return "nova"; }
  if (substituir || versao(r) > versao(banco.frotas)) { banco.frotas = r; return "atualizada"; }
  return "";
}

/** A aba na tela (com a busca e o filtro), para baixar em Excel. */
export const planilha = (aba, linhas) => ({ colunas: aba.colunas.map(c => c.titulo), linhas });
