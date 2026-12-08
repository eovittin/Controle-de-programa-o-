// A tabela de preços e a calculadora, sem navegador: node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../js/dados.js";
import * as P from "../js/precos.js";
import * as K from "../js/kmvazio.js";

test("a tabela da imagem: o KM vazio é 85% do valor do KM, em todas as linhas", () => {
  D.apagarTudo();
  const esperado = { "LE 12 EIXOS": 132.6, "LE 10 EIXOS": 110.5, P6: 42.5, P5: 27.2, P4: 20.4, RODOTREM: 16.15, P3: 12.75,
    BITREM: 16.15, CS: 10.2, "P4+DOLLY": 22.1 };
  for (const t of P.tabela().tipos) assert.equal(P.porKmVazio(t), esperado[t.codigo], t.codigo);
  assert.equal(P.editada(), false, "sem editar, nada é guardado");
});

test("o tipo se acha pelo código ou pelo nome, do jeito que for escrito", () => {
  D.apagarTudo();
  assert.equal(P.acharTipo("p4").codigo, "P4");
  assert.equal(P.acharTipo(" P4 + Dolly ").codigo, "P4+DOLLY");
  assert.equal(P.acharTipo("Prancha 04 eixos").codigo, "P4", "o nome da mobilização");
  assert.equal(P.acharTipo("Prancha 04 eixos com dolly").codigo, "P4+DOLLY");
  assert.equal(P.acharTipo("Carga Seca 5 Eixos").codigo, "CS");
  assert.equal(P.acharTipo("le 12 eixos").codigo, "LE 12 EIXOS");
  assert.equal(P.acharTipo("Foguete"), null);
  assert.equal(P.acharTipo(""), null);
});

test("a tabela é a do print: o valor do KM de cada tipo", () => {
  D.apagarTudo();
  const valores = Object.fromEntries(P.tabela().tipos.map(t => [t.descricao, t.valorKm]));
  assert.deepEqual(valores, { "Locomotiva Esteira 12 Eixos": 156, "Locomotiva Esteira 10 Eixos": 130, "Prancha 6 Eixos": 50,
    "Prancha 5 Eixos": 32, "Prancha 4 Eixos": 24, Rodotrem: 19, "Prancha 3 Eixos": 15, Bitrem: 19, "Carga Seca": 12,
    "Prancha 4 Eixos com Dolly": 26 });
});

test("o conjunto escrito de qualquer jeito segue o padrão da tabela", () => {
  D.apagarTudo();
  const porKm = t => P.acharTipo(t)?.valorKm ?? null;
  // carga seca = R$ 12,00/km, de quantos eixos for
  for (const t of ["Cavalo mecânico + carga seca 03 eixos", "CAVALO MECÂNICO + CARGA SECA 12m 3 EIXOS", "Carga seca 5 eixos",
    "carga seca 18m 3e", "Carga seca", "CS"]) assert.equal(porKm(t), 12, t);
  assert.equal(porKm("Cavalo mecânico + prancha reta 14m 4 eixos"), 24, "prancha 04 eixos = R$ 24,00/km");
  assert.equal(porKm("Prancha 04 eixos"), 24);
  assert.equal(porKm("Cavalo mecânico + prancha reta 12m 4 eixos + dolly"), 26);
  assert.equal(porKm("Prancha reta 12m 4 + dolly"), 26);
  assert.equal(porKm("Prancha reta 12m 3 eixos"), 15);
  assert.equal(porKm("Cavalo + prancha 5 eixos"), 32);
  assert.equal(porKm("Prancha 06 eixos"), 50);
  assert.equal(porKm("Prancha 06 eixos com dolly"), 50, "sem tipo com dolly de 6 eixos: o de 6 eixos");
  assert.equal(porKm("Cavalo mecânico + bitrem"), 19);
  assert.equal(porKm("Rodotrem 9 eixos"), 19);
  assert.equal(porKm("Locomotiva esteira 12 eixos"), 156);
  assert.equal(porKm("Locomotiva esteira 10 eixos"), 130);
  // o que não tem na tabela fica sem tipo (não chuta um preço)
  assert.equal(porKm("Prancha 2 eixos"), null);
  assert.equal(porKm("Locomotiva esteira"), null);
  assert.equal(porKm("Linha de eixo"), null);
  assert.equal(porKm("Cavalo mecânico"), null);
});

test("um tipo novo mais exato ganha do geral: Carga Seca 3 Eixos com outro preço", () => {
  D.apagarTudo();
  const i = P.novoTipo();
  P.editarTipo(i, "codigo", "CS3");
  P.editarTipo(i, "descricao", "Carga Seca 3 Eixos");
  P.editarTipo(i, "valorKm", "11");
  assert.equal(P.acharTipo("Cavalo mecânico + carga seca 03 eixos").codigo, "CS3");
  assert.equal(P.acharTipo("Carga seca 5 eixos").codigo, "CS", "os outros continuam na Carga Seca");
  P.voltarAoOriginal();
});

test("a tabela guardada com o nome antigo (Carga Seca 5 Eixos) passa a dizer Carga Seca", () => {
  const t = P.sanear({ percentualVazio: 85, tipos: [{ codigo: "CS", descricao: "Carga Seca 5 Eixos", valorKm: 12 }] });
  assert.equal(t.tipos[0].descricao, "Carga Seca");
});

test("o valor do KM vazio de uma linha: KM × R$/km vazio", () => {
  D.apagarTudo();
  assert.deepEqual(P.valorKmVazio("P4", 433).valor, 8833.2);
  assert.deepEqual(P.valorKmVazio("P6", 433).valor, 18402.5);
  assert.equal(P.valorKmVazio("P4", null), null);
  assert.equal(P.valorKmVazio("Foguete", 10), null);
  assert.equal(P.reais(8833.2), "R$ 8.833,20");
  assert.equal(P.comoCelula(8833.2), "8.833,20");
  assert.equal(K.numeroDaCelula(P.comoCelula(8833.2)), 8833.2, "a célula volta a ser o mesmo número");
});

test("a calculadora: carregado, KM vazio, diárias e o total de cada tipo", () => {
  D.apagarTudo();
  const p4 = P.calcular(433, 2).find(r => r.tipo.codigo === "P4");
  assert.deepEqual({ carregado: p4.carregado, kmVazio: p4.kmVazio, diarias: p4.diarias, total: p4.total },
    { carregado: 10392, kmVazio: 8833.2, diarias: 5000, total: 24225.2 });
  assert.equal(P.calcular(100).length, 10);
});

test("editar a tabela de preços: valores, porcentagem, tipos novos, voltar ao original", () => {
  D.apagarTudo();
  assert.ok(P.editarTipo(4, "valorKm", "25,00"));
  assert.equal(P.tabela().tipos[4].valorKm, 25);
  assert.equal(P.porKmVazio(P.tabela().tipos[4]), 21.25);
  assert.ok(P.editada());
  assert.ok(!P.editarTipo(4, "valorKm", "caro"), "número inválido");
  assert.ok(!P.editarTipo(4, "codigo", "p6"), "código repetido");
  assert.ok(P.editarPercentual("80"));
  assert.equal(P.porKmVazio(P.tabela().tipos[4]), 20);
  assert.ok(!P.editarPercentual("150"));
  const i = P.novoTipo();
  assert.ok(P.editarTipo(i, "codigo", "p6 dolly"));
  assert.equal(P.tabela().tipos[i].codigo, "P6 DOLLY");
  const guardado = P.excluirTipo(i);
  assert.equal(P.tabela().tipos.length, 10);
  P.devolverTipo(guardado);
  assert.equal(P.tabela().tipos.length, 11);
  P.voltarAoOriginal();
  assert.equal(P.tabela(), P.ORIGINAL);
  assert.equal(P.tabela().tipos[4].valorKm, 24, "a original não foi mexida");
});

test("a tabela de preços vai no backup", () => {
  D.apagarTudo();
  P.editarTipo(4, "valorKm", 30);
  const copia = D.backup();
  D.apagarTudo();
  assert.equal(P.tabela().tipos[4].valorKm, 24);
  assert.equal(D.restaurarBackup(copia).precos, true);
  assert.equal(P.tabela().tipos[4].valorKm, 30);
});

test("as colunas do valor numa planilha carregada: Tipo depois de Frota, os valores depois do KM", () => {
  D.apagarTudo();
  K.criar({ arquivo: "km.xlsx", colunas: ["Data", "Frota", "KM Vazio", "Obs"], linhas: [["01/12/2026", "617", "433", ""]] });
  assert.ok(K.acrescentarColunasDeValor());
  assert.deepEqual(K.tabela().colunas, ["Data", "Frota", "Tipo de conjunto", "KM Vazio", "R$/km vazio", "Valor KM vazio (R$)", "Obs"]);
  assert.deepEqual(K.tabela().linhas[0].c, ["01/12/2026", "617", "", "433", "", "", ""]);
  assert.ok(!K.acrescentarColunasDeValor(), "já tem todas");
  K.criar({ arquivo: "x.xlsx", colunas: ["Data", "Obs"], linhas: [] });
  assert.ok(!K.acrescentarColunasDeValor(), "sem coluna de KM, não acrescenta");
});
