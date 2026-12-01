// Ler e gerar planilhas, sem navegador: node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerArquivo, lerCsv, gerarXlsx, montarZip, dataDeSerial, serialDeData, numeroDe, ErroPlanilha } from "../js/excel.js";

const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0));
const utf8 = s => new TextEncoder().encode(s);

test("planilha feita por outro programa (openpyxl): título, datas, números, acentos, fórmula e duas abas", async () => {
  const abas = await lerArquivo(new Uint8Array(readFileSync(new URL("./arquivos/km-vazio-exemplo.xlsx", import.meta.url))), "km-vazio-exemplo.xlsx");
  assert.deepEqual(abas.map(a => a.nome), ["Novembro", "Resumo"]);
  const l = abas[0].linhas;
  assert.equal(l[0][0], "CONTROLE DE KM VAZIO - NOVEMBRO/2026");
  assert.deepEqual(l[1], [], "a linha em branco continua no lugar");
  assert.deepEqual(l[2], ["Data", "Frota", "Motorista", "Origem", "Destino", "KM Vazio", "Observação"]);
  assert.deepEqual(l[3], ["03/11/2026", "617", "José Ávila", "Mossoró/RN", "Natal/RN", "278,5", "retorno sem carga"]);
  assert.deepEqual(l[4].slice(0, 6), ["04/11/2026", "620", "Pedro", "Fortaleza/CE", "Ipojuca/PE", "833"]);
  assert.equal(l[5][0], "05/11/2026 14:30");
  assert.equal(l[5][2], "Antônio & Filhos <ltda>");
  assert.equal(l[5][5], "140,25");
  assert.equal(l[7][4], "Total");
  assert.deepEqual(abas[1].linhas, [["Mês", "KM"], ["Novembro", "1251,75"]]);
});

test("planilha do jeito do Excel: textos compartilhados, texto com partes, datas pelo estilo, prefixo e 1904", async () => {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const bytes = await montarZip([
    ["_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<workbook ${NS} xmlns:r="${REL}"><workbookPr date1904="1"/><sheets><sheet name="KM &amp; Diesel" sheetId="1" r:id="rId3"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="${REL}/worksheet" Target="/xl/worksheets/folha.xml"/><Relationship Id="rId1" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/sharedStrings.xml", `<sst ${NS}><si><t>Data</t></si><si><t xml:space="preserve">KM vazio</t></si><si><r><rPr><b/></rPr><t>Ida </t></r><r><t>e volta</t></r><rPh><t>X</t></rPh></si><si><t>Situação</t></si></sst>`],
    ["xl/styles.xml", `<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="[$-416]dd/mm/yyyy;@"/><numFmt numFmtId="165" formatCode="#,##0.0&quot; km&quot;"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"><alignment/></xf><xf numFmtId="165"/></cellXfs></styleSheet>`],
    ["xl/worksheets/folha.xml", `<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>` +
      `<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="D1" t="s"><x:v>3</x:v></x:c></x:row>` +
      `<x:row r="2"><x:c r="A2" s="1"><x:v>45232</x:v></x:c><x:c r="B2" s="2"><x:v>278.5</x:v></x:c><x:c r="C2" t="s"><x:v>2</x:v></x:c><x:c r="D2" t="b"><x:v>1</x:v></x:c></x:row>` +
      `<x:row r="3"/><x:row r="4"><x:c r="AB4" t="str"><x:f>A2&amp;""</x:f><x:v>conta</x:v></x:c></x:row>` +
      `</x:sheetData></x:worksheet>`],
  ]);
  const [aba] = await lerArquivo(bytes, "excel.xlsx");
  assert.equal(aba.nome, "KM & Diesel");
  assert.deepEqual(aba.linhas[0], ["Data", "KM vazio", "", "Situação"]);
  // 45232 na base 1904 é 03/11/2027
  assert.deepEqual(aba.linhas[1], ["03/11/2027", "278,5", "Ida e volta", "VERDADEIRO"]);
  assert.deepEqual(aba.linhas[2], []);
  assert.equal(aba.linhas[3][27], "conta", "coluna AB, valor da fórmula");
});

test("gerar e ler de volta: o mesmo conteúdo, datas e números do jeito certo", async () => {
  const colunas = ["Data", "Frota", "KM vazio", "Observação", ...Array.from({ length: 26 }, (_, i) => `Extra ${i}`)];
  const linhas = [
    ["03/11/2026", "617", "278,5", "Ação & <teste> \"aspas\"", ...Array(26).fill("")],
    ["05/11/2026 14:30", "0123", "1.234,5", "", ...Array(25).fill(""), "última"],
    ["31/02/2026", "F-620", "", "data que não existe fica texto", ...Array(26).fill("")],
  ];
  const bytes = await gerarXlsx({ aba: "Nov/2026: [teste]", colunas, linhas });
  const [aba] = await lerArquivo(bytes, "x.xlsx");
  assert.equal(aba.nome, "Nov 2026 teste", "sem os caracteres que o Excel não aceita no nome da aba");
  assert.deepEqual(aba.linhas[0], colunas);
  assert.deepEqual(aba.linhas[1].slice(0, 4), ["03/11/2026", "617", "278,5", "Ação & <teste> \"aspas\""]);
  assert.deepEqual(aba.linhas[2].slice(0, 3), ["05/11/2026 14:30", "0123", "1234,5"]);
  assert.equal(aba.linhas[2][29], "última");
  assert.deepEqual(aba.linhas[3].slice(0, 2), ["31/02/2026", "F-620"]);
});

test("CSV: ponto e vírgula, aspas, quebra de linha dentro, sep= e o Windows-1252 do Excel", async () => {
  assert.deepEqual(lerCsv('Data;KM vazio;Obs\r\n03/11/2026;278,5;"tem; ponto e vírgula"\n04/11/2026;833;"linha\nquebrada e ""aspas"""'),
    [["Data", "KM vazio", "Obs"], ["03/11/2026", "278,5", "tem; ponto e vírgula"], ["04/11/2026", "833", 'linha\nquebrada e "aspas"']]);
  assert.deepEqual(lerCsv("Data,KM\n03/11/2026,278.5\n"), [["Data", "KM"], ["03/11/2026", "278.5"]]);
  assert.deepEqual(lerCsv("sep=,\na,b;c\n"), [["a", "b;c"]]);
  const [aba] = await lerArquivo(latin1("Observação;KM\nação;10\n"), "excel-br.csv");
  assert.deepEqual(aba.linhas, [["Observação", "KM"], ["ação", "10"]]);
  assert.equal(aba.nome, "excel-br");
  const [bom] = await lerArquivo(utf8("﻿Ação;1\n"), "a.csv");
  assert.deepEqual(bom.linhas, [["Ação", "1"]]);
});

test("o que não é planilha que o site lê dá a frase certa", async () => {
  await assert.rejects(lerArquivo(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]), "antiga.xls"), e => e instanceof ErroPlanilha && /\.xls\)/.test(e.message));
  await assert.rejects(lerArquivo(utf8("PK quebrado"), "quebrado.xlsx"), e => e instanceof ErroPlanilha);
  await assert.rejects(lerArquivo(utf8("%PDF"), "foto.pdf"), e => e instanceof ErroPlanilha && /\.xlsx e \.csv/.test(e.message));
});

test("datas e números no caminho de ida e volta", () => {
  assert.equal(dataDeSerial(46329), "03/11/2026");
  assert.equal(dataDeSerial(46331.604166666664), "05/11/2026 14:30");
  assert.equal(dataDeSerial(0.5), "12:00");
  assert.equal(serialDeData("03/11/2026"), 46329);
  assert.equal(serialDeData("29/02/2026"), null);
  assert.equal(numeroDe("1.234,5"), 1234.5);
  assert.equal(numeroDe("278.5"), 278.5);
  assert.equal(numeroDe("0123"), null);
  assert.equal(numeroDe("0,5"), 0.5);
  assert.equal(numeroDe("F-617"), null);
});
