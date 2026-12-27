// Ler e gerar planilhas do Excel (.xlsx) e CSV, sem biblioteca de fora.
//
// Um .xlsx é um ZIP com arquivos XML dentro. O navegador já descompacta e
// compacta (DecompressionStream e CompressionStream); o resto — achar os
// arquivos no ZIP e ler o XML — está aqui. Só o que uma tabela precisa:
// textos, números, datas e fórmulas (pelo valor que o Excel já calculou).
// O .xls antigo (Excel 97-2003) é outro formato e não é lido: o aviso pede
// para salvar como .xlsx.

export class ErroPlanilha extends Error {}

const utf8 = new TextDecoder();
const codificar = t => new TextEncoder().encode(t);
const u16 = (b, i) => b[i] | b[i + 1] << 8;
const u32 = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;

async function passar(bytes, transformacao) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transformacao)).arrayBuffer());
}

// ── ZIP ──────────────────────────────────────────────────────────────────────

/** Os arquivos de um ZIP: devolve a função que lê um deles como texto (ou
 *  null, se não existe). */
function abrirZip(b) {
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new ErroPlanilha("O arquivo não é uma planilha .xlsx.");
  const itens = new Map();
  let p = u32(b, fim + 16);
  for (let n = u16(b, fim + 10); n > 0 && u32(b, p) === 0x02014b50; n--) {
    const tamNome = u16(b, p + 28);
    const nome = utf8.decode(b.subarray(p + 46, p + 46 + tamNome)).replace(/^\//, "");
    itens.set(nome, { metodo: u16(b, p + 10), tamanho: u32(b, p + 20), local: u32(b, p + 42) });
    p += 46 + tamNome + u16(b, p + 30) + u16(b, p + 32);
  }
  return async nome => {
    const it = itens.get(nome.replace(/^\//, ""));
    if (!it) return null;
    const ini = it.local + 30 + u16(b, it.local + 26) + u16(b, it.local + 28);
    const dados = b.subarray(ini, ini + it.tamanho);
    if (it.metodo === 0) return utf8.decode(dados);
    if (it.metodo === 8) return utf8.decode(await passar(dados, new DecompressionStream("deflate-raw")));
    throw new ErroPlanilha("A planilha usa uma compressão que o site não lê. Abra no Excel e salve de novo.");
  };
}

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Um ZIP com os arquivos [[nome, texto], …], compactados. */
export async function montarZip(arquivos) {
  const partes = [], central = [];
  let pos = 0;
  const DATA = ((2026 - 1980) << 9) | (1 << 5) | 1;   // 01/01/2026, 00:00
  for (const [nome, texto] of arquivos) {
    const dados = codificar(texto);
    const comp = await passar(dados, new CompressionStream("deflate-raw"));
    const n = codificar(nome);
    const crc = crc32(dados);
    const cab = (assinatura, tamanho) => {
      const b = new Uint8Array(tamanho + n.length);
      const v = new DataView(b.buffer);
      v.setUint32(0, assinatura, true);
      return [b, v];
    };
    const [local, l] = cab(0x04034b50, 30);
    l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(8, 8, true); l.setUint16(12, DATA, true);
    l.setUint32(14, crc, true); l.setUint32(18, comp.length, true); l.setUint32(22, dados.length, true);
    l.setUint16(26, n.length, true); local.set(n, 30);
    const [dir, d] = cab(0x02014b50, 46);
    d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x0800, true); d.setUint16(10, 8, true);
    d.setUint16(14, DATA, true); d.setUint32(16, crc, true); d.setUint32(20, comp.length, true);
    d.setUint32(24, dados.length, true); d.setUint16(28, n.length, true); d.setUint32(42, pos, true); dir.set(n, 46);
    partes.push(local, comp);
    central.push(dir);
    pos += local.length + comp.length;
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0);
  const fim = new Uint8Array(22);
  const f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, arquivos.length, true); f.setUint16(10, arquivos.length, true);
  f.setUint32(12, tamCentral, true); f.setUint32(16, pos, true);
  const tudo = new Uint8Array(pos + tamCentral + 22);
  let i = 0;
  for (const x of [...partes, ...central, fim]) { tudo.set(x, i); i += x.length; }
  return tudo;
}

// ── XML ──────────────────────────────────────────────────────────────────────

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const desescapar = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (todo, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : ENTIDADES[e.toLowerCase()]);
const escapar = s => String(s).replace(/[^\t\n\r -퟿-�\u{10000}-\u{10ffff}]/gu, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function atributo(tag, nome) {
  const m = tag.match(new RegExp(`\\s${nome}="([^"]*)"`));
  return m ? desescapar(m[1]) : null;
}
// "<x:c" e "<c": alguns programas põem prefixo nas etiquetas
const E = nome => `<(?:\\w+:)?${nome}`;
const FIM = nome => `</(?:\\w+:)?${nome}>`;
/** O texto dos <t> de um pedaço; o texto com partes em estilos diferentes
 *  vem em vários <t>, que se juntam. A pronúncia (<rPh>) fica de fora. */
function textos(xml) {
  const sem = xml.replace(new RegExp(`${E("rPh")}[\\s\\S]*?${FIM("rPh")}`, "g"), "");
  return [...sem.matchAll(new RegExp(`${E("t")}(?:\\s[^>]*)?>([\\s\\S]*?)${FIM("t")}`, "g"))].map(m => desescapar(m[1])).join("");
}

// ── ler ──────────────────────────────────────────────────────────────────────

const doisDigitos = n => String(n).padStart(2, "0");

/** O número de série do Excel (dias desde 30/12/1899) → "03/11/2026" ou
 *  "03/11/2026 14:30" (ou só "14:30", quando é só hora). */
export function dataDeSerial(serial, base1904 = false) {
  const ms = Math.round((serial + (base1904 ? 1462 : 0)) * 86400000);
  const d = new Date(Date.UTC(1899, 11, 30) + ms);
  const hora = d.getUTCHours() || d.getUTCMinutes() ? `${doisDigitos(d.getUTCHours())}:${doisDigitos(d.getUTCMinutes())}` : "";
  if (serial < 1 && !base1904) return hora || "00:00";
  const dia = `${doisDigitos(d.getUTCDate())}/${doisDigitos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return hora ? `${dia} ${hora}` : dia;
}

/** 278.5 → "278,5" (sem separador de milhar, sem o ruído das casas). */
export const numeroBr = n => Number.isFinite(n) ? String(Number(n.toFixed(6))).replace(".", ",") : "";

/** Os formatos de data embutidos no Excel, e os próprios que têm dia, mês,
 *  ano ou hora (o que está entre aspas e colchetes não conta). */
function ehFormatoData(id, proprios) {
  if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
  const f = proprios.get(id);
  if (!f) return false;
  const limpo = f.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
  return /[dmyhs]/i.test(limpo);
}

/** Para cada estilo de célula (o "s" da célula), se é data. */
function estilosDeData(xml) {
  if (!xml) return [];
  const proprios = new Map();
  for (const m of xml.matchAll(new RegExp(`${E("numFmt")}\\s[^>]*>`, "g"))) {
    proprios.set(Number(atributo(m[0], "numFmtId")), atributo(m[0], "formatCode") || "");
  }
  const xfs = (xml.match(new RegExp(`${E("cellXfs")}[^>]*>([\\s\\S]*?)${FIM("cellXfs")}`)) || [])[1] || "";
  return [...xfs.matchAll(new RegExp(`${E("xf")}\\s[^>]*?\\/?>`, "g"))]
    .map(m => ehFormatoData(Number(atributo(m[0], "numFmtId") || 0), proprios));
}

/** "AB12" → 27 (a coluna, a partir de 0). */
function colunaDe(ref) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/i)[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

/** Tem valor (<v> ou texto em linha)? A linha só com formatação não tem. */
const TEM_VALOR = new RegExp(`${E("v")}>|${E("is")}>`);

function lerFolha(xml, compartilhados, datas, base1904) {
  const linhas = [];
  // as linhas só aparecem dentro de <sheetData>: lê direto do XML, sem copiar
  // o pedaço (uma aba formatada até a linha 1.048.576 passa de 150 MB)
  let proxLinha = 0;
  for (const r of xml.matchAll(new RegExp(`${E("row")}(\\s[^>]*?)?(?:\\/>|>([\\s\\S]*?)${FIM("row")})`, "g"))) {
    const numero = r[1] && atributo(r[1], "r");
    const idx = numero ? Number(numero) - 1 : proxLinha;
    proxLinha = idx + 1;
    // linha sem valor (só a formatação, ou vazia) fica de fora: no meio da
    // aba ela vira [], e as do fim nem entram
    if (!r[2] || !TEM_VALOR.test(r[2])) continue;
    const linha = [];
    let proxCol = 0;
    for (const c of (r[2] || "").matchAll(new RegExp(`${E("c")}(\\s[^>]*?)?(?:\\/>|>([\\s\\S]*?)${FIM("c")})`, "g"))) {
      const attrs = c[1] || "";
      const ref = atributo(attrs, "r");
      const col = ref ? colunaDe(ref) : proxCol;
      proxCol = col + 1;
      const corpo = c[2] || "";
      const tipo = atributo(attrs, "t") || "n";
      const v = (corpo.match(new RegExp(`${E("v")}>([\\s\\S]*?)${FIM("v")}`)) || [])[1];
      let valor = "";
      if (tipo === "inlineStr") valor = textos((corpo.match(new RegExp(`${E("is")}>([\\s\\S]*?)${FIM("is")}`)) || [])[1] || "");
      else if (v == null) valor = "";
      else if (tipo === "s") valor = compartilhados[Number(v)] ?? "";
      else if (tipo === "str" || tipo === "e") valor = desescapar(v);
      else if (tipo === "b") valor = v === "1" ? "VERDADEIRO" : "FALSO";
      else if (tipo === "d") {
        const iso = desescapar(v);
        valor = /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
      } else {
        const n = Number(v);
        valor = datas[Number(atributo(attrs, "s") || 0)] ? dataDeSerial(n, base1904) : numeroBr(n);
      }
      linha[col] = valor;
    }
    linhas[idx] = Array.from(linha, x => x ?? "");
  }
  return Array.from(linhas, l => l || []);
}

/** De "xl/" e "worksheets/sheet1.xml" (ou "/xl/worksheets/sheet1.xml") → o
 *  caminho dentro do ZIP. */
function caminho(pasta, alvo) {
  if (alvo.startsWith("/")) return alvo.slice(1);
  const partes = (pasta + alvo).split("/");
  const fora = [];
  for (const p of partes) if (p === "..") fora.pop(); else if (p !== ".") fora.push(p);
  return fora.join("/");
}

const relacoes = xml => new Map([...(xml || "").matchAll(new RegExp(`${E("Relationship")}\\s[^>]*>`, "g"))]
  .map(m => [atributo(m[0], "Id"), { alvo: atributo(m[0], "Target") || "", tipo: atributo(m[0], "Type") || "" }]));

async function lerXlsx(bytes) {
  const ler = abrirZip(bytes);
  // onde está a pasta de trabalho: _rels/.rels diz (quase sempre xl/workbook.xml)
  const raiz = [...relacoes(await ler("_rels/.rels")).values()].find(r => r.tipo.endsWith("/officeDocument"));
  const arqPasta = raiz ? caminho("", raiz.alvo) : "xl/workbook.xml";
  const pasta = arqPasta.replace(/[^/]*$/, "");
  const wb = await ler(arqPasta);
  if (!wb) throw new ErroPlanilha("O arquivo não é uma planilha .xlsx.");
  const rels = relacoes(await ler(pasta + "_rels/" + arqPasta.slice(pasta.length) + ".rels"));
  const achar = tipo => [...rels.values()].find(r => r.tipo.endsWith("/" + tipo));
  const ss = achar("sharedStrings");
  const st = achar("styles");
  const compartilhados = ss
    ? [...((await ler(caminho(pasta, ss.alvo))) || "").matchAll(new RegExp(`${E("si")}>([\\s\\S]*?)${FIM("si")}`, "g"))].map(m => textos(m[1]))
    : [];
  const datas = st ? estilosDeData(await ler(caminho(pasta, st.alvo))) : [];
  const base1904 = /date1904="(1|true)"/.test(wb);
  const abas = [];
  for (const m of wb.matchAll(new RegExp(`${E("sheet")}\\s[^>]*>`, "g"))) {
    const id = (m[0].match(/\s(?:\w+:)?id="([^"]*)"/) || [])[1];
    const rel = rels.get(id);
    const xml = rel && await ler(caminho(pasta, rel.alvo));
    if (xml) abas.push({ nome: atributo(m[0], "name") || `Aba ${abas.length + 1}`, linhas: lerFolha(xml, compartilhados, datas, base1904) });
  }
  return abas;
}

/** O CSV como lista de linhas. Separador: o que aparece mais na primeira linha
 *  (";" do Excel em português, "," ou tabulação), ou o da linha "sep=;". */
export function lerCsv(texto) {
  let t = texto.replace(/^﻿/, "");
  let sep = null;
  const dica = t.match(/^sep=(.)\r?\n/);
  if (dica) { sep = dica[1]; t = t.slice(dica[0].length); }
  if (!sep) {
    const primeira = t.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, "");
    sep = [";", ",", "\t"].map(s => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  }
  const linhas = [];
  let linha = [], campo = "", aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch !== '"') campo += ch;
      else if (t[i + 1] === '"') { campo += '"'; i++; }
      else aspas = false;
    } else if (ch === '"' && campo === "") aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = "";
    } else campo += ch;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** O texto do arquivo: UTF-8 ou, se não for, o Windows-1252 que o Excel em
 *  português usa ao salvar CSV. */
function decodificar(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** As abas de um arquivo .xlsx ou .csv: [{ nome, linhas: [[célula, …], …] }].
 *  As células vêm como texto: datas em "03/11/2026", números em "278,5". */
export async function lerArquivo(bytes, nomeArquivo = "") {
  const ext = (nomeArquivo.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
  const semExt = nomeArquivo.replace(/\.[^.]+$/, "") || "Planilha";
  if (ext === "xls" || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) {
    throw new ErroPlanilha("Esse é o formato antigo do Excel (.xls). No Excel, use Arquivo → Salvar como → " +
      "Pasta de Trabalho do Excel (.xlsx) e carregue o arquivo novo.");
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return lerXlsx(bytes);
  if (ext && !["csv", "txt"].includes(ext)) throw new ErroPlanilha("O site lê planilhas .xlsx e .csv.");
  return [{ nome: semExt, linhas: lerCsv(decodificar(bytes)) }];
}

// ── gerar ────────────────────────────────────────────────────────────────────

const DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?$/;
const NUMERO_BR = /^-?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/;

/** "03/11/2026" → número de série do Excel; o que não é data → null. */
export function serialDeData(t) {
  const m = DATA_BR.exec(t);
  if (!m) return null;
  const [, d, mes, a, h = "0", min = "0"] = m;
  const ms = Date.UTC(+a, +mes - 1, +d, +h, +min);
  const dt = new Date(ms);
  if (dt.getUTCDate() !== +d || dt.getUTCMonth() !== +mes - 1) return null;
  return (ms - Date.UTC(1899, 11, 30)) / 86400000;
}

/** A célula vira número no Excel se for número escrito em português ("1.234,5")
 *  ou simples ("278.5"); zero à esquerda ("0123") continua texto. */
export function numeroDe(t) {
  const s = String(t).trim();
  if (/^-?0\d/.test(s)) return null;
  if (NUMERO_BR.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  return null;
}

const letraDe = i => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** O nome da aba como o Excel aceita: sem [ ] : * ? / \, até 31 letras, sem repetir. */
function nomesDasAbas(nomes) {
  const vistos = new Set();
  return nomes.map(n => {
    const base = (String(n).replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || "Planilha").slice(0, 31);
    let nome = base, k = 2;
    while (vistos.has(nome.toLowerCase())) nome = `${base.slice(0, 27)} (${k++})`;
    vistos.add(nome.toLowerCase());
    return nome;
  });
}

/** Uma aba: as linhas com o cabeçalho em negrito e congelado. A célula
 *  { minutos } vira duração ([h]:mm, que soma no Excel) e { hora }, a hora
 *  do dia (hh:mm); número fica número; texto de data ou número em português
 *  vira data ou número. Opcionais: `cabecalho: "cinza"` (fundo cinza, letra
 *  branca, centrado), `mesclar` (["C1:D1"]) e `larguras`. */
function folha({ colunas, linhas, cabecalho: estilo = "", mesclar = [], larguras: fixas = null }) {
  const sCab = estilo === "cinza" ? 5 : 2;
  const celula = (ref, t, cabecalho = false) => {
    if (cabecalho && String(t ?? "") === "" && sCab === 5) return `<c r="${ref}" s="5"/>`;
    if (t && typeof t === "object" && Number.isFinite(t.minutos)) return `<c r="${ref}" s="4"><v>${t.minutos / 1440}</v></c>`;
    if (t && typeof t === "object" && Number.isFinite(t.hora)) return `<c r="${ref}" s="6"><v>${t.hora / 1440}</v></c>`;
    if (typeof t === "number" && Number.isFinite(t) && !cabecalho) return `<c r="${ref}"><v>${t}</v></c>`;
    const s = String(t ?? "");
    if (s === "") return "";
    if (!cabecalho) {
      const serial = serialDeData(s);
      if (serial != null) return `<c r="${ref}" s="${s.length > 10 ? 3 : 1}"><v>${serial}</v></c>`;
      const n = numeroDe(s);
      if (n != null) return `<c r="${ref}"><v>${n}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr"${cabecalho ? ` s="${sCab}"` : ""}><is><t xml:space="preserve">${escapar(s)}</t></is></c>`;
  };
  const largo = v => v && typeof v === "object" ? 8 : String(v ?? "").length + 2;
  const todas = [colunas, ...linhas];
  const larguras = colunas.map((c, i) => Number.isFinite(fixas?.[i]) ? fixas[i] : Math.min(50, Math.max(8, ...todas.slice(0, 500).map(l => largo(l[i])))));
  const dados = todas.map((l, r) => `<row r="${r + 1}">${l.map((v, i) => celula(letraDe(i) + (r + 1), v, r === 0)).join("")}</row>`).join("");
  return `<worksheet ${NS_PLANILHA}>` +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${dados}</sheetData>` +
    (mesclar.length ? `<mergeCells count="${mesclar.length}">${mesclar.map(r => `<mergeCell ref="${escapar(r)}"/>`).join("")}</mergeCells>` : "") +
    "</worksheet>";
}
const NS_PLANILHA = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';

/** A planilha .xlsx: uma aba ({ aba, colunas, linhas }) ou várias
 *  ({ abas: [{ aba, colunas, linhas }] }). */
export async function gerarXlsx({ aba = "Planilha", colunas, linhas, abas = null }) {
  const lista = abas?.length ? abas : [{ aba, colunas, linhas }];
  const nomes = nomesDasAbas(lista.map(a => a.aba ?? "Planilha"));
  const NS = NS_PLANILHA;
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const n = lista.length;
  return montarZip([
    ["[Content_Types].xml", XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      `<Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/>` +
      lista.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="${TIPO}.worksheet+xml"/>`).join("") +
      `<Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/></Types>`],
    ["_rels/.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", XML + `<workbook ${NS} xmlns:r="${REL}"><sheets>` +
      nomes.map((nome, k) => `<sheet name="${escapar(nome)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("") + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      lista.map((_, k) => `<Relationship Id="rId${k + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", XML + `<styleSheet ${NS}>` +
      '<numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="[h]:mm"/>' +
      '<numFmt numFmtId="166" formatCode="hh:mm"/></numFmts>' +
      '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF666666"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...lista.map((a, k) => [`xl/worksheets/sheet${k + 1}.xml`, XML + folha(a)]),
  ]);
}
