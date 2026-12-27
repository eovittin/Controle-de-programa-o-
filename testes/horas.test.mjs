// O controle de horas extras, sem navegador: node --test testes/
// Os motoristas e as frotas daqui são inventados.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../js/horas.js";
import * as D from "../js/dados.js";
import * as F from "../js/frotas.js";
import { banco } from "../js/armazem.js";
import { gerarXlsx, lerArquivo, serialDeData } from "../js/excel.js";

// 21/12/2026 é segunda; 26, sábado; 27, domingo; 25, Natal (sexta)
const dia = (data, entrada, saida, extra = {}) => ({ data, motorista: "MOTORISTA UM", frota: "900", entrada, saida, intervalo: "01:00", ...extra });

test("horas: ler e escrever", () => {
  assert.equal(H.minutos("07:30"), 450);
  assert.equal(H.minutos("7h30"), 450);
  assert.equal(H.minutos("7"), 420);
  assert.equal(H.minutos("24:00"), null);
  assert.equal(H.minutos("7:5"), null);
  assert.equal(H.minutos(""), null);
  assert.equal(H.hhmm(150), "2:30");
  assert.equal(H.hhmm(0), "0:00");
  assert.equal(H.hhmm(-75), "-1:15");
  assert.equal(H.campoHora(450), "07:30");
  assert.equal(H.decimal(150), 2.5);
  assert.equal(H.decimal(20), 0.33);
});

test("feriados nacionais, com a Sexta-feira Santa", () => {
  const f26 = H.nacionais(2026);
  assert.equal(f26["2026-12-25"], "Natal");
  assert.equal(f26["2026-04-03"], "Sexta-feira Santa", "Páscoa de 2026: 5 de abril");
  assert.equal(H.nacionais(2025)["2025-04-18"], "Sexta-feira Santa", "Páscoa de 2025: 20 de abril");
  assert.equal(f26["2026-11-20"], "Dia da Consciência Negra");
});

test("a conta: trabalhado, carga normal, extras e percentual", () => {
  H.apagar();
  assert.deepEqual(H.config().jornada, [528, 528, 528, 528, 528, 0, 0], "seg a sex 8:48 (07:50 às 17:38 com 1h), sábado e domingo zero");
  assert.deepEqual(H.config().horario, { entrada: "07:50", saida: "17:38", intervalo: "01:00" });
  const normal = H.calcular(dia("2026-12-21", "07:50", "17:38"));
  assert.deepEqual([normal.trabalhado, normal.extras, normal.abaixo], [528, 0, 0], "o dia normal não tem extra");
  const seg = H.calcular(dia("2026-12-21", "07:00", "18:00"));
  assert.deepEqual([seg.trabalhado, seg.jornada, seg.extras, seg.percentual], [600, 528, 72, 50]);
  const sab = H.calcular(dia("2026-12-26", "07:50", "17:38"));
  assert.deepEqual([sab.trabalhado, sab.jornada, sab.extras, sab.percentual], [528, 0, 528, 50], "sábado: o dia todo é extra, a 50%");
  assert.equal(H.calcular(dia("2026-12-26", "07:50", "12:00", { intervalo: "" })).extras, 250, "meio período: 4:10");
  assert.equal(H.nomeDoDia("2026-12-26"), "SÁBADO");
  assert.equal(H.nomeDoDia("2026-12-21"), "SEGUNDA-FEIRA");
  const dom = H.calcular(dia("2026-12-27", "08:00", "12:00", { intervalo: "" }));
  assert.deepEqual([dom.jornada, dom.extras, dom.percentual, dom.domingo], [0, 240, 100, true], "domingo: tudo extra, a 100%");
  const natal = H.calcular(dia("2026-12-25", "08:00", "14:00"));
  assert.deepEqual([natal.jornada, natal.extras, natal.percentual, natal.feriado], [0, 300, 100, "Natal"]);
  const noite = H.calcular(dia("2026-12-21", "22:00", "06:00"));
  assert.deepEqual([noite.trabalhado, noite.extras, noite.abaixo], [420, 0, 108], "passa da meia-noite; faltou 1:48");
  assert.equal(H.calcular(dia("2026-12-21", "07:00", "18:00", { tipo: "100" })).percentual, 100, "o lançamento pode dizer 100%");
  assert.equal(H.calcular(dia("2026-12-27", "07:00", "18:00", { tipo: "50" })).percentual, 50);
  assert.equal(H.calcular(dia("2026-12-21", "07:00", "18:00", { jornada: "06:00" })).extras, 240, "carga do dia diferente");

  // a configuração: sábado com 4h, outro horário e um feriado da cidade
  H.mudarConfig({ jornada: [480, 480, 480, 480, 480, 240, 0], horario: { entrada: "7:00", saida: "17h", intervalo: "" },
    feriados: [{ data: "2026-12-22", nome: "Feriado municipal" }, { data: "x" }] });
  assert.equal(H.calcular(dia("2026-12-26", "07:00", "13:00", { intervalo: "" })).extras, 120);
  assert.deepEqual(H.config().horario, { entrada: "07:00", saida: "17:00", intervalo: "" });
  assert.equal(H.feriado("2026-12-22"), "Feriado municipal");
  assert.deepEqual(H.config().feriados, [{ data: "2026-12-22", nome: "Feriado municipal" }], "data inválida não entra");
  assert.equal(H.calcular(dia("2026-12-22", "07:00", "12:00", { intervalo: "" })).percentual, 100);
  H.apagar();
});

test("conferir o lançamento", () => {
  assert.deepEqual(Object.keys(H.conferir({}).erros).sort(), ["data", "entrada", "motorista", "saida"]);
  assert.match(H.conferir(dia("2026-12-21", "25:00", "18:00")).erros.entrada, /inválida/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "07:00")).erros.saida, /mesma hora/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "07:30")).erros.intervalo, /maior/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "18:00", { intervalo: "uma hora" })).erros.intervalo, /intervalo/);
  const { limpo, erros } = H.conferir(dia("2026-12-21", "7:00", "18h", { motorista: "  MOTORISTA   UM ", tipo: "70" }));
  assert.deepEqual(erros, {});
  assert.equal(limpo.entrada, "07:00");
  assert.equal(limpo.saida, "18:00");
  assert.equal(limpo.motorista, "MOTORISTA UM");
  assert.equal(limpo.tipo, "auto", "tipo desconhecido vira automático");
});

test("lançar, filtrar, somar e o resumo por motorista", () => {
  H.apagar();
  const lanca = b => H.lancar(H.conferir(b).limpo);
  lanca(dia("2026-12-21", "07:00", "18:00"));
  lanca(dia("2026-12-27", "08:00", "12:00", { intervalo: "" }));
  lanca(dia("2026-12-22", "07:00", "17:00", { motorista: "MOTORISTA DOIS", frota: "901" }));
  const outro = lanca(dia("2026-11-30", "07:00", "20:00"));
  assert.equal(H.lancamentos()[0].data, "2026-11-30", "em ordem de data");
  assert.equal(H.filtrar({ mes: "2026-12" }).length, 3);
  assert.equal(H.filtrar({ mes: "2026-12", motorista: "MOTORISTA DOIS" }).length, 1);
  assert.equal(H.filtrar({ de: "2026-11-01", ate: "2026-12-21" }).length, 2);
  const t = H.totais(H.filtrar({ mes: "2026-12" }));
  assert.deepEqual([t.extras50, t.extras100, t.extras, t.motoristas], [72 + 12, 240, 324, 2]);
  const r = H.resumo(H.filtrar({ mes: "2026-12" }));
  assert.deepEqual(r.map(x => [x.motorista, x.dias, x.extras, x.frotas.join()]), [["MOTORISTA UM", 2, 312, "900"], ["MOTORISTA DOIS", 1, 12, "901"]]);

  H.editar(outro.id, { ...H.conferir(dia("2026-12-28", "07:00", "16:00")).limpo });
  assert.equal(H.lancamentos().at(-1).id, outro.id, "editar reordena");
  const saiu = H.excluir(outro.id);
  assert.equal(H.lancamentos().length, 3);
  H.devolver(saiu);
  assert.equal(H.lancamentos().length, 4);
  H.apagar();
});

test("Excel: a aba PROGRAMAÇÃO H.E como a planilha, e o resumo", async () => {
  H.apagar();
  const prog = { programacao: "FORTALEZA/CE X MOSSORÓ/RN", operacao: "OPERAÇÃO F100" };
  H.lancar(H.conferir(dia("2026-12-26", "07:50", "17:38", { ...prog, obs: "sem leito" })).limpo);
  H.lancar(H.conferir(dia("2026-12-25", "08:00", "14:00", prog)).limpo);
  const lista = H.filtrar({ mes: "2026-12" });
  const pr = H.abaProgramacao(lista), res = H.abaResumo(lista);
  assert.equal(pr.aba, "PROGRAMAÇÃO H.E");
  assert.deepEqual(pr.colunas.slice(0, 7), ["Motorista", "Programação", "Jornada", "", "DATA", "DIA", "Operação"], "as colunas da planilha, na mesma ordem");
  assert.deepEqual(pr.mesclar, ["C1:D1"], "Jornada em cima do início e do fim");
  assert.equal(pr.cabecalho, "cinza");
  assert.equal(pr.linhas.length, 3, "dois dias e o total");
  const natal = pr.linhas[0], sab = pr.linhas[1];
  assert.deepEqual(natal.slice(0, 7), ["MOTORISTA UM", "FORTALEZA/CE X MOSSORÓ/RN", { hora: 480 }, { hora: 840 }, "25/12/2026", "SEXTA-FEIRA (NATAL)", "OPERAÇÃO F100"]);
  assert.deepEqual([sab[4], sab[5], sab[10], sab[11], sab[14], sab[16]], ["26/12/2026", "SÁBADO", { minutos: 528 }, "50%", 8.8, "sem leito"]);
  assert.deepEqual(pr.linhas.at(-1)[0], "Total — 2 lançamentos");
  assert.deepEqual(pr.linhas.at(-1)[10], { minutos: 528 + 300 });
  assert.deepEqual(res.linhas[0].slice(0, 3), ["MOTORISTA UM", "900", 2]);

  const bytes = await gerarXlsx({ abas: [pr, res] });
  const abas = await lerArquivo(bytes, "horas.xlsx");
  assert.deepEqual(abas.map(a => a.nome), ["PROGRAMAÇÃO H.E", "Resumo por motorista"]);
  assert.equal(abas[0].linhas.length, 4, "o cabeçalho, dois dias e o total");
  assert.deepEqual(abas[0].linhas[2].slice(0, 7), ["MOTORISTA UM", "FORTALEZA/CE X MOSSORÓ/RN", "07:50", "17:38", "26/12/2026", "SÁBADO", "OPERAÇÃO F100"]);
  assert.equal(abas[1].linhas[1][0], "MOTORISTA UM");
  H.apagar();
});

test("programação por dia, busca, sugestões e repetir o dia em outro", () => {
  H.apagar();
  const lanca = b => H.lancar(H.conferir(b).limpo);
  lanca(dia("2026-12-26", "07:50", "17:38", { programacao: "FORTALEZA/CE X MOSSORÓ/RN", operacao: "OPERAÇÃO F100" }));
  lanca(dia("2026-12-26", "07:50", "17:38", { motorista: "MOTORISTA DOIS", programacao: "FORTALEZA/CE X MOSSORÓ/RN", operacao: "OPERAÇÃO F100" }));
  lanca(dia("2026-12-27", "07:50", "12:00", { intervalo: "", motorista: "MOTORISTA TRES", programacao: "JOÃO CÂMARA/RN", operacao: "APOIO PÁTIO" }));
  assert.deepEqual(H.porDia(H.lancamentos()).map(d => [d.data, d.lista.length]), [["2026-12-26", 2], ["2026-12-27", 1]]);
  assert.equal(H.filtrar({ busca: "joao camara" }).length, 1, "sem acento");
  assert.equal(H.filtrar({ busca: "f100 dois" }).length, 1, "todas as palavras");
  assert.deepEqual(H.sugestoes("operacao"), ["OPERAÇÃO F100", "APOIO PÁTIO"], "a mais usada primeiro");
  assert.deepEqual(H.horariosUsados().slice(0, 2), [{ entrada: "07:50", saida: "17:38", intervalo: "01:00" }, { entrada: "07:50", saida: "12:00", intervalo: "" }]);
  const ids = H.repetirDia("2026-12-26", "2026-12-27");
  assert.equal(ids.length, 2);
  assert.equal(H.filtrar({ mes: "2026-12" }).filter(l => l.data === "2026-12-27").length, 3);
  assert.equal(H.lancamentos().find(l => l.id === ids[0]).operacao, "OPERAÇÃO F100", "vai com a programação e a operação");
  assert.equal(H.repetirDia("2026-12-26", "2026-12-27").length, 0, "quem já está no dia não repete");
  H.tirarImportados(ids);
  assert.equal(H.lancamentos().length, 3);
  H.apagar();
});

test("a jornada do padrão antigo, nunca mudada, passa para o novo", () => {
  const antigo = { lancamentos: [], config: { jornada: [480, 480, 480, 480, 480, 240, 0], feriados: [] } };
  assert.deepEqual(H.sanear(antigo).horas.config.jornada, [528, 528, 528, 528, 528, 0, 0]);
  assert.deepEqual(H.sanear(antigo).horas.config.horario, { entrada: "07:50", saida: "17:38", intervalo: "01:00" });
  const meu = { config: { jornada: [480, 480, 480, 480, 480, 0, 0] } };
  assert.deepEqual(H.sanear(meu).horas.config.jornada, [480, 480, 480, 480, 480, 0, 0], "a mudada fica");
});

test("motoristas do homem × frota e backup das horas", () => {
  D.apagarTudo();
  F.guardar(F.daPlanilha([{ nome: "HOMEM x FROTA", linhas: [["NOME", "FUNÇÃO", "FROTA", "CARRETA 1"], ["MOTORISTA TRES", "MOTORISTA", "903", "150"]] }], "r.xlsx").relacao);
  H.lancar(H.conferir(dia("2026-12-21", "07:00", "18:00")).limpo);
  assert.deepEqual(H.motoristas(), ["MOTORISTA TRES", "MOTORISTA UM"]);
  assert.equal(H.frotaDe("motorista tres"), "903", "pelo homem × frota");
  assert.equal(H.frotaDe("MOTORISTA UM"), "900", "pelo último lançamento");

  H.mudarConfig({ feriados: [{ data: "2026-12-22", nome: "Feriado municipal" }] });
  const backup = D.backup();
  assert.equal(JSON.parse(backup).horas.lancamentos.length, 1);
  D.apagarTudo();
  assert.equal(H.lancamentos().length, 0, "apagar tudo leva as horas");
  const r = D.restaurarBackup(backup);
  assert.equal(r.horasNovas, 1);
  assert.equal(H.config().feriados[0].nome, "Feriado municipal");

  // juntar: o mesmo lançamento, mais novo no backup, atualiza
  const b = JSON.parse(backup);
  b.horas.lancamentos[0].saida = "19:00";
  b.horas.lancamentos[0].atualizadoEm = "2999-01-01T00:00:00.000Z";
  b.horas.lancamentos.push({ data: "2026-12-21", motorista: "", entrada: "07:00", saida: "18:00" });
  const r2 = D.restaurarBackup(JSON.stringify(b));
  assert.deepEqual([r2.horasNovas, r2.horasAtualizadas, r2.horasIgnoradas], [0, 1, 1]);
  assert.equal(H.lancamentos()[0].saida, "19:00");
  assert.equal(D.restaurarBackup(JSON.stringify({ itens: [], horas: { lancamentos: [] } }), true).horasNovas, 0);
  assert.equal(H.lancamentos().length, 0, "substituir troca tudo");
  assert.equal(banco.horas.config.jornada.length, 7);
  D.apagarTudo();
});

test("anexar do Excel: ler hora e data de cada jeito", () => {
  assert.equal(H.horaDaCelula("07:00"), 420);
  assert.equal(H.horaDaCelula("7:00:00"), 420);
  assert.equal(H.horaDaCelula("0,291667"), 420, "a fração do dia do Excel");
  assert.equal(H.horaDaCelula("21/12/2026 07:30"), 450);
  assert.equal(H.horaDaCelula("7h30"), 450);
  assert.equal(H.horaDaCelula("FOLGA"), null);
  assert.equal(H.horaDaCelula("60", { duracao: true }), 60, "intervalo em minutos");
  assert.equal(H.horaDaCelula("1,5", { duracao: true }), 90, "intervalo em horas");
  assert.equal(H.horaDaCelula("1", { duracao: true }), 60);
  assert.equal(H.dataDaCelula("21/12/2026"), "2026-12-21");
  assert.equal(H.dataDaCelula("1/2/26"), "2026-02-01");
  assert.equal(H.dataDaCelula("2026-12-21"), "2026-12-21");
  assert.equal(H.dataDaCelula("21/12/2026 00:00"), "2026-12-21");
  assert.equal(H.dataDaCelula(String(serialDeData("21/12/2026"))), "2026-12-21", "o número de série do Excel");
  assert.equal(H.dataDaCelula("31/02/2026"), "");
  assert.equal(H.dataDaCelula("TOTAL"), "");
});

test("anexar do Excel: a planilha que o site exporta volta igual (sem repetir)", async () => {
  D.apagarTudo();
  H.lancar(H.conferir(dia("2026-12-21", "07:00", "18:00", { obs: "viagem" })).limpo);
  H.lancar(H.conferir(dia("2026-12-27", "08:00", "12:00", { intervalo: "", motorista: "MOTORISTA DOIS", frota: "901" })).limpo);
  const lista = H.filtrar({ mes: "2026-12" });
  const abas = await lerArquivo(await gerarXlsx({ abas: [H.abaProgramacao(lista), H.abaResumo(lista)] }), "horas.xlsx");
  const tabelas = H.tabelasDoArquivo(abas);
  assert.deepEqual(tabelas.map(t => t.nome), ["PROGRAMAÇÃO H.E"], "o resumo não tem a jornada: fica de fora");
  const t = tabelas[0];
  let r = H.linhasDoExcel(t);
  assert.deepEqual(r.linhas.map(x => [x.n, x.repetido]), [[2, true], [3, true]], "já lançados: ficam de fora; a linha do total some");
  H.apagar();
  r = H.linhasDoExcel(t);
  assert.ok(r.linhas.every(x => !x.repetido && !Object.keys(x.erros).length));
  assert.deepEqual(r.linhas.map(x => [x.limpo.data, x.limpo.motorista, x.limpo.frota, x.limpo.entrada, x.limpo.saida, x.limpo.intervalo, x.limpo.obs]),
    [["2026-12-21", "MOTORISTA UM", "900", "07:00", "18:00", "01:00", "viagem"], ["2026-12-27", "MOTORISTA DOIS", "901", "08:00", "12:00", "", ""]]);
  const ids = H.importar(r.linhas.map(x => x.limpo));
  assert.equal(ids.length, 2);
  assert.equal(H.totais(H.lancamentos()).extras, 72 + 240);
  assert.equal(H.tirarImportados(ids), 2, "desfazer tira o que entrou");
  assert.equal(H.lancamentos().length, 0);
  D.apagarTudo();
});

test("anexar do Excel: o ponto com entrada e saída duas vezes e o nome no título", () => {
  H.apagar();
  const aba = { nome: "Plan1", linhas: [
    ["CONTROLE DE PONTO — DEZEMBRO"],
    ["Funcionário: MOTORISTA TRES", "", "Frota: 903"],
    [],
    ["Data", "Entrada", "Saída", "Entrada", "Saída", "Obs"],
    ["21/12/2026", "07:00", "11:00", "12:00", "18:00", ""],
    ["22/12/2026", "FOLGA", "", "", "", ""],
    ["23/12/2026", "0,291667", "11:00", "12:30", "17:00", "chuva"],
    ["24/12/2026", "25:00", "18:00", "", "", ""],
    ["27/12/2026", "08:00", "12:00", "", "", "domingo"],
    ["", "", "", "", "", ""],
    ["TOTAL", "", "", "", "", ""],
  ] };
  const t = H.acharTabela(aba);
  assert.equal(t.motorista, "MOTORISTA TRES", "o nome do título");
  assert.deepEqual([t.mapa.entrada, t.mapa.saidaAlmoco, t.mapa.voltaAlmoco, t.mapa.saida], [1, 2, 3, 4]);
  const r = H.linhasDoExcel(t, t.mapa, { frota: "903" });
  assert.equal(r.semHorario, 1, "a folga fica de fora, sem ser erro");
  const [seg, qua, ruim] = r.linhas;
  assert.deepEqual([seg.n, seg.limpo.intervalo, H.calcular(seg.limpo).extras, seg.limpo.frota], [5, "01:00", 72, "903"]);
  assert.deepEqual([qua.limpo.entrada, qua.limpo.intervalo, H.calcular(qua.limpo).abaixo, qua.limpo.obs], ["07:00", "01:30", 18, "chuva"]);
  assert.equal(ruim.n, 8);
  assert.match(ruim.erros.entrada, /inválida/);
  const dom = r.linhas[3];
  assert.deepEqual([dom.limpo.entrada, dom.limpo.saida, dom.limpo.intervalo, H.calcular(dom.limpo).extras], ["08:00", "12:00", "", 240],
    "um período só: a saída é a saída 1, sem intervalo");
  assert.equal(r.linhas.length, 4, "a linha vazia e o total somem");
  // sem nome no título, o nome da aba (se não é "Plan1"); sem os dois, o padrão da tela
  const outra = H.acharTabela({ nome: "MOTORISTA QUATRO", linhas: aba.linhas.slice(3) });
  assert.equal(outra.motorista, "MOTORISTA QUATRO");
  const semNome = H.acharTabela({ nome: "Planilha1", linhas: aba.linhas.slice(3) });
  assert.equal(semNome.motorista, "");
  assert.match(H.linhasDoExcel(semNome).linhas[0].erros.motorista, /motorista/);
  assert.equal(H.linhasDoExcel(semNome, semNome.mapa, { motorista: "MOTORISTA CINCO" }).linhas[0].limpo.motorista, "MOTORISTA CINCO");
});

test("anexar do Excel: colunas com outros nomes, intervalo em minutos e linha repetida", () => {
  H.apagar();
  const t = H.acharTabela({ nome: "Horas", linhas: [
    ["Data", "Motorista", "Placa", "Hora entrada", "Hora saída", "Almoço", "Observação"],
    ["21/12/2026", "MOTORISTA UM", "AAA1A11", "06:00", "16:00", "60", ""],
    ["21/12/2026", "MOTORISTA UM", "AAA1A11", "06:00", "16:00", "60", ""],
  ] });
  assert.deepEqual([t.mapa.data, t.mapa.motorista, t.mapa.frota, t.mapa.entrada, t.mapa.saida, t.mapa.intervalo, t.mapa.obs], [0, 1, 2, 3, 4, 5, 6]);
  const r = H.linhasDoExcel(t);
  assert.equal(H.calcular(r.linhas[0].limpo).extras, 12);
  assert.deepEqual(r.linhas.map(x => x.repetido), [false, true], "a mesma linha duas vezes entra uma só");
  // a coluna escolhida na tela vale mais que a reconhecida
  const r2 = H.linhasDoExcel(t, { ...t.mapa, intervalo: -1 });
  assert.equal(r2.linhas[0].limpo.intervalo, "");
  assert.equal(H.acharTabela({ nome: "x", linhas: [["Motorista", "Total"], ["A", "1"]] }), null, "sem data, entrada e saída não é tabela de horas");
});

test("anexar do Excel: a PROGRAMAÇÃO H.E (Jornada em duas colunas, DATA e DIA)", async () => {
  H.apagar();
  // como a planilha: o título "Jornada" mesclado em cima do início e do fim,
  // horas ora como texto, ora como hora do Excel
  const bytes = await gerarXlsx({ aba: "PROGRAMAÇÃO H.E", mesclar: ["C1:D1"], cabecalho: "cinza",
    colunas: ["Motorista", "Programação", "Jornada", "", "DATA", "DIA", "Operação"],
    linhas: [
      ["MOTORISTA UM", "FORTALEZA/CE X MOSSORÓ/RN", "07:50", "17:38", "26/12/2026", "SÁBADO", "OPERAÇÃO F100"],
      ["MOTORISTA DOIS", "FORTALEZA/CE", { hora: 470 }, { hora: 720 }, "26/12/2026", "SÁBADO", "APOIO PÁTIO"],
      ["MOTORISTA TRES", "JOÃO CÂMARA/RN X FORTALEZA/CE", "07:50", "17:38", "27/12/2026", "DOMINGO", "VINDA PARA MATRIZ"],
    ] });
  const [t] = H.tabelasDoArquivo(await lerArquivo(bytes, "Programacao_Operacional.xlsx"));
  assert.equal(t.nome, "PROGRAMAÇÃO H.E");
  assert.deepEqual([t.mapa.motorista, t.mapa.programacao, t.mapa.entrada, t.mapa.saida, t.mapa.data, t.mapa.operacao], [0, 1, 2, 3, 4, 6],
    "a coluna sem título depois de Jornada é o fim; DATA vale mais que DIA");
  const r = H.linhasDoExcel(t, t.mapa, { intervalo: "01:00" });
  assert.ok(r.linhas.every(x => !Object.keys(x.erros).length));
  const [um, dois, tres] = r.linhas.map(x => x.limpo);
  assert.deepEqual([um.programacao, um.operacao, um.entrada, um.saida, um.intervalo], ["FORTALEZA/CE X MOSSORÓ/RN", "OPERAÇÃO F100", "07:50", "17:38", "01:00"],
    "dia de mais de 6h sem intervalo na planilha: o intervalo padrão");
  assert.deepEqual([H.calcular(um).extras, H.calcular(um).percentual], [528, 50]);
  assert.deepEqual([dois.entrada, dois.saida, dois.intervalo, H.calcular(dois).extras], ["07:50", "12:00", "", 250], "meio período: sem intervalo");
  assert.deepEqual([H.calcular(tres).extras, H.calcular(tres).percentual], [528, 100], "domingo a 100%");
  assert.equal(H.linhasDoExcel(t, t.mapa, {}).linhas[0].limpo.intervalo, "", "sem o intervalo padrão, nada");

  // a Jornada numa coluna só: "07:50 às 17:38"
  const uma = H.acharTabela({ nome: "H.E", linhas: [["Motorista", "Jornada", "Data"], ["MOTORISTA UM", "07:50 às 17:38", "26/12/2026"]] });
  assert.equal(uma.mapa.entrada, uma.mapa.saida);
  assert.deepEqual(["entrada", "saida"].map(k => H.linhasDoExcel(uma).linhas[0].limpo[k]), ["07:50", "17:38"]);
});
