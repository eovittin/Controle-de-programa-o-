// O Controle de KM vazio: a planilha que vem do Excel vira uma tabela que se
// preenche aqui. As colunas são as da planilha, do jeito que vieram; cada
// linha guarda as células como texto ("03/11/2026", "278,5"). Os totais saem
// das colunas de número. Fica no navegador, junto com o resto, e vai no backup.

import { banco, gravar } from "./armazem.js";
import { hoje, brData, novoId, semAcento, texto } from "./util.js";
import { numeroDe, numeroBr } from "./excel.js";

const LIMITE_LINHAS = 20000;
const LIMITE_COLUNAS = 60;

export const COLUNAS_PADRAO = ["Data", "Frota", "Tipo de conjunto", "Motorista", "Operação", "Projeto", "Origem", "Destino",
  "KM vazio", "R$/km vazio", "Valor KM vazio (R$)", "Observação"];
/** As colunas do valor em R$: o tipo do conjunto (na tabela de preços) e o
 *  valor do KM vazio por KM e da linha. */
export const COLUNAS_VALOR = { tipo: "Tipo de conjunto", porKm: "R$/km vazio", valor: "Valor KM vazio (R$)" };

export const tabela = () => banco.kmvazio || null;
const agora = () => new Date().toISOString();
const celula = v => texto(v, 500);

/** Linha de total da planilha ("Total", "Soma", "Subtotal" numa célula):
 *  fica de fora, porque o site soma sozinho — senão o total entraria na soma. */
const ehLinhaDeTotal = l => l.some(c => /^(sub)?(total|totais|soma)\b/.test(semAcento(c).trim()));

/** De uma aba lida do arquivo: a primeira linha com pelo menos duas células
 *  preenchidas é o cabeçalho (um título solto em cima fica de fora); o que
 *  vem depois são as linhas. Linha toda vazia sai, e a de total também
 *  (`totais` diz quantas); coluna sem nome e sem nada sai; coluna sem nome
 *  com dados vira "Coluna N". Null se não há nada. */
export function daAba(brutas) {
  const preenchidas = l => l.filter(c => String(c ?? "").trim() !== "").length;
  let ini = brutas.findIndex(l => preenchidas(l) >= 2);
  if (ini < 0) ini = brutas.findIndex(l => preenchidas(l) >= 1);
  if (ini < 0) return null;
  const largura = Math.min(LIMITE_COLUNAS, Math.max(...brutas.slice(ini).map(l => l.length)));
  const cabecalho = Array.from({ length: largura }, (_, i) => texto(brutas[ini][i], 60));
  let linhas = brutas.slice(ini + 1)
    .map(l => Array.from({ length: largura }, (_, i) => celula(l[i])))
    .filter(l => l.some(c => c !== ""));
  const totais = linhas.filter(ehLinhaDeTotal).length;
  linhas = linhas.filter(l => !ehLinhaDeTotal(l));
  const manter = cabecalho.map((c, i) => c !== "" || linhas.some(l => l[i] !== ""));
  const colunas = cabecalho.map((c, i) => c || `Coluna ${i + 1}`).filter((_, i) => manter[i]);
  linhas = linhas.map(l => l.filter((_, i) => manter[i]));
  return { colunas, linhas: linhas.slice(0, LIMITE_LINHAS), cortadas: Math.max(0, linhas.length - LIMITE_LINHAS), totais };
}

export function criar({ arquivo = "", aba = "", colunas, linhas }) {
  banco.kmvazio = {
    id: novoId(), arquivo: texto(arquivo, 120), aba: texto(aba, 60), colunas: colunas.map(c => texto(c, 60)),
    linhas: linhas.map(c => ({ id: novoId(), c: colunas.map((_, i) => celula(c[i])) })),
    importadoEm: agora(), atualizadoEm: agora(),
  };
  gravar();
  return banco.kmvazio;
}

export function editar(linhaId, col, valor) {
  const t = tabela();
  const l = t?.linhas.find(x => x.id === linhaId);
  if (!l) return;
  l.c[col] = celula(valor);
  t.atualizadoEm = agora();
  gravar();
}

/** Uma linha no fim; a coluna de data já vem com o dia de hoje. */
export function novaLinha() {
  const t = tabela();
  const l = { id: novoId(), c: t.colunas.map(nome => /^(data|dia)\b/i.test(semAcento(nome).trim()) ? brData(hoje()) : "") };
  t.linhas.push(l);
  t.atualizadoEm = agora();
  gravar();
  return l;
}

export function excluirLinha(id) {
  const t = tabela();
  const pos = t.linhas.findIndex(l => l.id === id);
  if (pos < 0) return null;
  const [l] = t.linhas.splice(pos, 1);
  t.atualizadoEm = agora();
  gravar();
  return { l, pos };
}
export function devolverLinha({ l, pos }) {
  const t = tabela();
  t.linhas.splice(Math.min(pos, t.linhas.length), 0, l);
  gravar();
}

export function apagar() {
  banco.kmvazio = null;
  gravar();
}

// ── colunas ──────────────────────────────────────────────────────────────────

function inserirColuna(t, nome, pos) {
  t.colunas.splice(pos, 0, nome);
  for (const l of t.linhas) l.c.splice(pos, 0, "");
}

/** Uma coluna nova, vazia, depois da coluna `depois` (-1: no começo; sem
 *  ela, no fim). Devolve a posição, ou -1 se o nome está vazio ou repetido. */
export function adicionarColuna(nome, depois = null) {
  const t = tabela();
  const n = texto(nome, 60);
  if (!n || t.colunas.length >= LIMITE_COLUNAS || t.colunas.some(c => semAcento(c) === semAcento(n))) return -1;
  const pos = depois == null ? t.colunas.length : Math.max(0, Math.min(depois + 1, t.colunas.length));
  inserirColuna(t, n, pos);
  t.atualizadoEm = agora();
  gravar();
  return pos;
}

export function renomearColuna(i, nome) {
  const t = tabela();
  const n = texto(nome, 60);
  if (!n || t.colunas.some((c, j) => j !== i && semAcento(c) === semAcento(n))) return false;
  t.colunas[i] = n;
  t.atualizadoEm = agora();
  gravar();
  return true;
}

export function excluirColuna(i) {
  const t = tabela();
  if (t.colunas.length <= 1) return false;
  t.colunas.splice(i, 1);
  for (const l of t.linhas) l.c.splice(i, 1);
  t.atualizadoEm = agora();
  gravar();
  return true;
}

/** A tabela feita aqui (não a carregada de uma planilha) ganhou colunas
 *  depois de criada: em 01/12/2026, Operação e Projeto, antes de Origem, e as
 *  do valor em R$ (ver `colunasDeValor`). */
export function completar(t) {
  if (!t || t.arquivo) return t;
  for (const nome of ["Operação", "Projeto"]) {
    if (t.colunas.some(c => semAcento(c).trim() === semAcento(nome))) continue;
    const origem = t.colunas.findIndex(c => /^origem/.test(semAcento(c).trim()));
    inserirColuna(t, nome, origem >= 0 ? origem : t.colunas.length);
  }
  colunasDeValor(t);
  return t;
}

/** As posições das colunas do valor em R$ (-1 a que não tem). */
export function colunasDoValor(t) {
  const nomes = t.colunas.map(c => semAcento(c).trim());
  return {
    tipo: nomes.findIndex(n => n.startsWith("tipo")),
    porKm: nomes.findIndex(n => n.includes("/km")),
    valor: nomes.findIndex(n => n.includes("valor") && n.includes("vazio")),
  };
}

/** Acrescenta as colunas do valor em R$ que faltam: o tipo do conjunto depois
 *  de Frota (ou no começo), os valores depois da coluna de KM. Só com a
 *  coluna de KM. Devolve se acrescentou alguma. */
export function colunasDeValor(t) {
  let km = colunaKm(t);
  if (km < 0) return false;
  const tem = colunasDoValor(t);
  let mudou = false;
  if (tem.tipo < 0) {
    const frota = t.colunas.findIndex(c => /^frota/.test(semAcento(c).trim()));
    inserirColuna(t, COLUNAS_VALOR.tipo, frota + 1);
    if (frota + 1 <= km) km++;
    mudou = true;
  }
  if (tem.porKm < 0) { inserirColuna(t, COLUNAS_VALOR.porKm, km + 1); mudou = true; }
  if (colunasDoValor(t).valor < 0) { inserirColuna(t, COLUNAS_VALOR.valor, colunasDoValor(t).porKm + 1); mudou = true; }
  return mudou;
}

/** Para o botão: acrescenta as colunas do valor na tabela em uso. */
export function acrescentarColunasDeValor() {
  const t = tabela();
  if (!colunasDeValor(t)) return false;
  t.atualizadoEm = agora();
  gravar();
  return true;
}

// ── ler ──────────────────────────────────────────────────────────────────────

export function casaBusca(l, termo) {
  if (!termo) return true;
  const alvo = semAcento(l.c.join(" "));
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => alvo.includes(p));
}

// ── filtrar ──────────────────────────────────────────────────────────────────

/** "617", "F617", "F-0617" → "F-617" (a frota do jeito do site); o resto em
 *  maiúsculas. */
export function frotaDaCelula(v) {
  const t = String(v ?? "").trim().toUpperCase();
  const m = t.replace(/[\s.-]/g, "").match(/^F?0*(\d+)$/);
  return m ? "F-" + m[1] : t;
}

/** O mês da data da célula: "03/11/2026", "3/11/26", "03/11/2026 14:30" e
 *  "2026-11-03" → "2026-11"; o que não é data → "". */
export function mesDaCelula(v) {
  const t = String(v ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-\d{2}/);
  if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[1]}-${m[2]}` : "";
  m = t.match(/^\d{1,2}\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return "";
  return `${m[2].length === 2 ? "20" + m[2] : m[2]}-${m[1].padStart(2, "0")}`;
}

const tipoDaCelula = v => String(v ?? "").trim().toUpperCase();
const porNumero = (a, b) => a.localeCompare(b, "pt-BR", { numeric: true });

/** Os filtros que a tabela tem: a frota, o mês (da coluna Data) e o tipo do
 *  conjunto — cada um com a coluna (-1 sem ela) e as opções (os valores que
 *  aparecem; os meses do mais novo ao mais velho). */
export function filtrosDaTabela(t) {
  const col = re => t.colunas.findIndex(c => re.test(semAcento(c).trim()));
  const iFrota = col(/^frota\b/), iData = col(/^(data|dia)\b/), iTipo = colunasDoValor(t).tipo;
  const valores = (i, f) => i < 0 ? [] : [...new Set(t.linhas.map(l => f(l.c[i])).filter(Boolean))];
  return {
    frota: { col: iFrota, opcoes: valores(iFrota, frotaDaCelula).sort(porNumero) },
    mes: { col: iData, opcoes: valores(iData, mesDaCelula).sort().reverse() },
    tipo: { col: iTipo, opcoes: valores(iTipo, tipoDaCelula).sort(porNumero) },
  };
}

/** A linha passa pelo que foi escolhido ({ frota, mes, tipo }; vazio = todos)?
 *  `f` é o de `filtrosDaTabela`. */
export function passaFiltros(l, f, escolha = {}) {
  const casa = (filtro, valor, ler) => !valor || filtro.col < 0 || ler(l.c[filtro.col]) === valor;
  return casa(f.frota, escolha.frota, frotaDaCelula) && casa(f.mes, escolha.mes, mesDaCelula) && casa(f.tipo, escolha.tipo, tipoDaCelula);
}

/** O número de uma célula ("1.234,5", "278.5", "278 km"), ou null. */
export const numeroDaCelula = v => numeroDe(String(v ?? "").replace(/\s*km$/i, ""));

// colunas que têm número mas não se somam
const NAO_SOMA = new Set(["frota", "placa", "data", "dia", "hora", "no", "n", "numero", "cod", "codigo", "id",
  "telefone", "cpf", "cnpj", "cep", "ano", "mes", "semana", "os", "nf", "nota"]);

/** Para cada coluna, se ela se soma: a maior parte do que está preenchido é
 *  número, e o nome não é de frota, data, código… A de KM soma mesmo vazia. */
export function colunasDeNumero(t) {
  return t.colunas.map((nome, i) => {
    const palavras = semAcento(nome).split(/[^a-z0-9]+/);
    // o valor por KM (R$/km) não se soma
    if (palavras.some(p => NAO_SOMA.has(p)) || semAcento(nome).includes("/km")) return false;
    const deKm = palavras.includes("km") || palavras.some(p => p.startsWith("quilometr"));
    let cheias = 0, numeros = 0;
    for (const l of t.linhas) {
      const v = l.c[i];
      if (v === "" || v == null) continue;
      cheias++;
      if (numeroDaCelula(v) != null) numeros++;
    }
    return cheias > 0 ? numeros / cheias >= 0.8 : deKm;
  });
}

/** As colunas de origem e de destino (para calcular o KM), ou -1. */
export function colunasDaRota(t) {
  const achar = inicio => t.colunas.findIndex(c => semAcento(c).trim().startsWith(inicio));
  return { origem: achar("origem"), destino: achar("destino") };
}

/** O que já foi escrito numa coluna, o mais usado primeiro — as sugestões
 *  ao preencher. */
export function sugestoesDaColuna(t, i) {
  const conta = new Map();
  for (const l of t.linhas) { const v = l.c[i]; if (v) conta.set(v, (conta.get(v) || 0) + 1); }
  return [...conta].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 40);
}

/** A coluna do KM: a de número com "km" no nome (e não de valor em R$), de
 *  preferência "vazio". */
export function colunaKm(t, deNumero = colunasDeNumero(t)) {
  const candidatas = t.colunas.map((nome, i) => [semAcento(nome), i])
    .filter(([n, i]) => deNumero[i] && /\bkm\b|quilometr/.test(n) && !/r\$|valor|preco|custo/.test(n));
  return (candidatas.find(([n]) => n.includes("vazio")) || candidatas[0] || [])[1] ?? -1;
}

/** As somas das colunas de número, nas linhas dadas (null nas outras). */
export function totais(t, linhas, deNumero = colunasDeNumero(t)) {
  return t.colunas.map((_, i) => deNumero[i]
    ? linhas.reduce((s, l) => s + (numeroDaCelula(l.c[i]) ?? 0), 0)
    : null);
}

/** 1234.5 → "1.234,5". */
export const formatar = n => n == null ? "" : Number(numeroBr(n).replace(",", ".")).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

// ── guardar e backup ─────────────────────────────────────────────────────────

/** O que veio do navegador ou de um backup, conferido; null se não serve. */
export function sanear(bruto) {
  if (!bruto || !Array.isArray(bruto.colunas) || !Array.isArray(bruto.linhas)) return null;
  const colunas = bruto.colunas.slice(0, LIMITE_COLUNAS).map((c, i) => texto(c, 60) || `Coluna ${i + 1}`);
  if (!colunas.length) return null;
  return {
    id: typeof bruto.id === "string" && bruto.id ? bruto.id : novoId(),
    arquivo: texto(bruto.arquivo, 120),
    aba: texto(bruto.aba, 60),
    colunas,
    linhas: bruto.linhas.filter(l => l && Array.isArray(l.c)).slice(0, LIMITE_LINHAS)
      .map(l => ({ id: typeof l.id === "string" && l.id ? l.id : novoId(), c: colunas.map((_, i) => celula(l.c[i])) })),
    importadoEm: typeof bruto.importadoEm === "string" ? bruto.importadoEm : agora(),
    atualizadoEm: typeof bruto.atualizadoEm === "string" ? bruto.atualizadoEm : agora(),
  };
}

/** A tabela de um backup entra? Substituindo, sempre; juntando, se aqui não
 *  tem tabela, ou se é a mesma tabela e a do backup é mais nova. Devolve o
 *  que aconteceu: "nova", "atualizada", "mantida" ou "". */
export function receber(bruto, substituir) {
  const k = sanear(bruto);
  if (!k) return "";
  const aqui = tabela();
  if (substituir || !aqui) { banco.kmvazio = k; return "nova"; }
  if (aqui.id === k.id && k.atualizadoEm > aqui.atualizadoEm) { banco.kmvazio = k; return "atualizada"; }
  return "mantida";
}
