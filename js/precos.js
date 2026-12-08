// A tabela de preços de frete por tipo de conjunto: o valor do KM (carregado),
// a diária e a locação. O KM vazio é cobrado em uma porcentagem do valor do KM
// (85% na tabela de 01/12/2026). Vem preenchida com essa tabela e se edita no
// site; enquanto ninguém edita, nada é guardado e vale a original.
//
// O conjunto escrito de qualquer jeito acha o seu tipo pelo padrão da tabela:
// "Cavalo mecânico + carga seca 03 eixos" → Carga Seca (R$ 12,00/km);
// "Prancha reta 14m 4 eixos" → Prancha 4 Eixos (R$ 24,00/km); "Prancha 12m 4
// + dolly" → Prancha 4 Eixos com Dolly (R$ 26,00/km); e assim por diante.

import { banco, gravar } from "./armazem.js";
import { semAcento, texto } from "./util.js";

export const ORIGINAL = {
  percentualVazio: 85,
  tipos: [
    { codigo: "LE 12 EIXOS", descricao: "Locomotiva Esteira 12 Eixos", valorKm: 156, diaria: 13900, locacao: null },
    { codigo: "LE 10 EIXOS", descricao: "Locomotiva Esteira 10 Eixos", valorKm: 130, diaria: 13900, locacao: null },
    { codigo: "P6", descricao: "Prancha 6 Eixos", valorKm: 50, diaria: 3200, locacao: 60000 },
    { codigo: "P5", descricao: "Prancha 5 Eixos", valorKm: 32, diaria: 3200, locacao: 45000 },
    { codigo: "P4", descricao: "Prancha 4 Eixos", valorKm: 24, diaria: 2500, locacao: 45000 },
    { codigo: "RODOTREM", descricao: "Rodotrem", valorKm: 19, diaria: 1600, locacao: 40000 },
    { codigo: "P3", descricao: "Prancha 3 Eixos", valorKm: 15, diaria: 1800, locacao: 30000 },
    { codigo: "BITREM", descricao: "Bitrem", valorKm: 19, diaria: 1600, locacao: 40000 },
    { codigo: "CS", descricao: "Carga Seca", valorKm: 12, diaria: 800, locacao: 30000 },
    { codigo: "P4+DOLLY", descricao: "Prancha 4 Eixos com Dolly", valorKm: 26, diaria: 2500, locacao: 50000 },
  ],
};

const copia = t => JSON.parse(JSON.stringify(t));
const agora = () => new Date().toISOString();
const centavos = n => Math.round(n * 100) / 100;

/** A tabela em uso: a editada, ou a original. */
export const tabela = () => banco.precos || ORIGINAL;
export const editada = () => !!banco.precos;

/** Para editar: a partir daqui a tabela fica guardada. */
function paraEditar() {
  if (!banco.precos) banco.precos = { ...copia(ORIGINAL), atualizadoEm: agora() };
  return banco.precos;
}
function salvar() {
  banco.precos.atualizadoEm = agora();
  gravar();
}

const numero = v => {
  if (v === "" || v == null) return null;
  const n = typeof v === "number" ? v : Number(String(v).trim().replace(/^R\$\s*/i, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? centavos(n) : NaN;
};

/** Muda um campo de um tipo ("codigo", "descricao", "valorKm", "diaria",
 *  "locacao"). Devolve false se o valor não serve (número inválido, código
 *  vazio ou repetido). */
export function editarTipo(i, campo, valor) {
  const t = paraEditar();
  const tipo = t.tipos[i];
  if (!tipo) return false;
  if (campo === "codigo") {
    const c = texto(valor, 30).toUpperCase();
    if (!c || t.tipos.some((x, j) => j !== i && normaliza(x.codigo) === normaliza(c))) return false;
    tipo.codigo = c;
  } else if (campo === "descricao") {
    tipo.descricao = texto(valor, 80);
  } else {
    const n = numero(valor);
    if (Number.isNaN(n) || (campo === "valorKm" && n == null)) return false;
    tipo[campo] = n;
  }
  salvar();
  return true;
}

export function editarPercentual(valor) {
  const n = numero(valor);
  if (n == null || Number.isNaN(n) || n > 100) return false;
  paraEditar().percentualVazio = n;
  salvar();
  return true;
}

export function novoTipo() {
  const t = paraEditar();
  let n = t.tipos.length + 1;
  while (t.tipos.some(x => x.codigo === `NOVO ${n}`)) n++;
  t.tipos.push({ codigo: `NOVO ${n}`, descricao: "", valorKm: 0, diaria: null, locacao: null });
  salvar();
  return t.tipos.length - 1;
}

export function excluirTipo(i) {
  const t = paraEditar();
  const [tipo] = t.tipos.splice(i, 1);
  salvar();
  return { tipo, pos: i };
}
export function devolverTipo({ tipo, pos }) {
  const t = paraEditar();
  t.tipos.splice(Math.min(pos, t.tipos.length), 0, tipo);
  salvar();
}

/** Volta à tabela original (a da imagem de 01/12/2026). */
export function voltarAoOriginal() {
  banco.precos = null;
  gravar();
}

// ── contas ───────────────────────────────────────────────────────────────────

/** R$ por KM vazio de um tipo: a porcentagem do valor do KM. */
export const porKmVazio = (tipo, percentual = tabela().percentualVazio) => centavos(tipo.valorKm * percentual / 100);

/** "Prancha 04 eixos", "p4", "P4 + Dolly" → "prancha4eixos", "p4", "p4+dolly". */
const normaliza = s => semAcento(s).replace(/\b0+(\d)/g, "$1").replace(/com\s+dolly/g, "+dolly").replace(/[^a-z0-9+]/g, "");

// o padrão: a família do conjunto (carga seca, prancha, bitrem…), os eixos e o dolly
function familia(t) {
  if (/locomotiva|esteira|\ble\s*\d/.test(t)) return "le";
  if (/rodotrem/.test(t)) return "rodotrem";
  if (/bitrem/.test(t)) return "bitrem";
  if (/carga\s*seca|\bcs\b/.test(t)) return "cs";
  if (/prancha|\bp\s*\d/.test(t)) return "prancha";
  return "";
}
const eixosDe = t => Number((t.match(/(\d+)\s*eix/) || t.match(/(\d+)\s*e\b/) || t.match(/\ble\s*(\d+)/) ||
  t.match(/\bp\s*(\d+)\b/) || t.match(/(?:^|[\s(+])([2-9])(?![\d.,]|\s*(?:m|t|ton)\b)/) || [])[1]) || 0;
const padrao = escrito => {
  const t = semAcento(escrito);
  return { familia: familia(t), eixos: eixosDe(t), dolly: /dolly/.test(t) };
};

/** O tipo da tabela que segue o padrão do conjunto escrito: a mesma família;
 *  os mesmos eixos (ou um tipo da família sem eixos, como "Carga Seca", que
 *  vale para qualquer quantidade); com dolly só se o conjunto tem dolly. */
function pelaFamilia(escrito) {
  const c = padrao(escrito);
  if (!c.familia) return null;
  let melhor = null, nota = -1;
  for (const tipo of tabela().tipos) {
    const t = padrao(`${tipo.codigo} ${tipo.descricao}`);
    if (t.familia !== c.familia || (t.dolly && !c.dolly)) continue;
    if (t.eixos && t.eixos !== c.eixos) continue;
    const n = (t.eixos ? 4 : 2) + (t.dolly === c.dolly ? 1 : 0);
    if (n > nota) { melhor = tipo; nota = n; }
  }
  return melhor;
}

/** O tipo pelo código, pela descrição ou pelo conjunto escrito, do jeito que
 *  for ("p4", "Prancha 04 eixos", "Cavalo mecânico + carga seca 03 eixos");
 *  ou null. */
export function acharTipo(escrito) {
  const n = normaliza(String(escrito ?? ""));
  if (!n) return null;
  return tabela().tipos.find(t => normaliza(t.codigo) === n || normaliza(t.descricao) === n) || pelaFamilia(escrito);
}

/** O valor do KM vazio de uma linha: { tipo, porKm, valor } ou null (tipo
 *  que não está na tabela, ou sem KM). */
export function valorKmVazio(tipoEscrito, km) {
  const tipo = acharTipo(tipoEscrito);
  if (!tipo || km == null || !Number.isFinite(km)) return null;
  const porKm = porKmVazio(tipo);
  return { tipo, porKm, valor: centavos(km * porKm) };
}

/** A calculadora: para cada tipo, numa distância de `km`, o frete carregado,
 *  o KM vazio e as diárias de `dias`. */
export function calcular(km, dias = 0) {
  return tabela().tipos.map(tipo => {
    const vazio = porKmVazio(tipo);
    const carregado = centavos(km * tipo.valorKm);
    const kmVazio = centavos(km * vazio);
    const diarias = centavos(dias * (tipo.diaria || 0));
    return { tipo, porKmVazio: vazio, carregado, kmVazio, diarias, total: centavos(carregado + kmVazio + diarias) };
  });
}

/** R$ 8.833,20 */
export const reais = n => n == null || Number.isNaN(n) ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** 8.833,20 (o valor como fica numa célula) */
export const comoCelula = n => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── guardar e backup ─────────────────────────────────────────────────────────

export function sanear(bruto) {
  if (!bruto || !Array.isArray(bruto.tipos)) return null;
  const pct = numero(bruto.percentualVazio);
  const tipos = bruto.tipos.filter(t => t && texto(t.codigo, 30)).slice(0, 100).map(t => ({
    codigo: texto(t.codigo, 30).toUpperCase(),
    // a tabela de 01/12/2026 diz só "Carga Seca" (vale para qualquer eixo)
    descricao: texto(t.descricao, 80) === "Carga Seca 5 Eixos" ? "Carga Seca" : texto(t.descricao, 80),
    valorKm: numero(t.valorKm) || 0,
    diaria: Number.isNaN(numero(t.diaria)) ? null : numero(t.diaria),
    locacao: Number.isNaN(numero(t.locacao)) ? null : numero(t.locacao),
  }));
  return {
    percentualVazio: pct == null || Number.isNaN(pct) || pct > 100 ? 85 : pct,
    tipos,
    atualizadoEm: typeof bruto.atualizadoEm === "string" ? bruto.atualizadoEm : agora(),
  };
}

/** A tabela de preços de um backup: substituindo, entra; juntando, entra se
 *  for mais nova que a daqui. */
export function receber(bruto, substituir) {
  const p = sanear(bruto);
  if (!p) return false;
  if (substituir || !banco.precos || p.atualizadoEm > banco.precos.atualizadoEm) { banco.precos = p; return true; }
  return false;
}
