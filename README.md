# Programação da Operação

**Abrir o site: https://eovittin.github.io/Controle-de-programa-o-/**

Agenda de programação da operação: o que cada frota faz, em que dia e hora,
quem faz, e o que atrasou. É um site estático, que roda inteiro no navegador
e é publicado pelo GitHub Pages. Não precisa de servidor nem de conta em nada.

O visual usa as **cores e a marca da Makro Engenharia**: o azul e o
azul-marinho da Makro, o "X" vermelho da marca no alto do menu (e no ícone),
a foto do caminhão da Makro por baixo do menu e os guindastes de marca
d'água no canto da tela. Cartões brancos e cada item como uma etiqueta
colorida no seu dia. A marca do menu e do ícone (`logo.svg`) é um redesenho
a partir das fotos — para usar o arquivo oficial, é só trocar o `logo.svg` e
o desenho `marca-x` do `index.html`. As fotos ficam em `img/` e, como o resto
do site, são públicas no GitHub Pages.

## As telas

| tela | o que mostra |
|---|---|
| **Agenda** | O mês em calendário, cada programação no seu dia, na cor da situação. Ao lado: o dia tocado (Hoje, de início), as **atrasadas** com Concluir e Remarcar, e o **resumo do mês** num anel (feitas no prazo, com atraso, atrasadas, a fazer). No celular, cada etiqueta vira um ponto e o dia tocado aparece embaixo. |
| **Semana** | Segunda a domingo em colunas, cada dia na ordem da hora. O **+** de cada coluna programa naquele dia. Dá para imprimir. |
| **Lista** | Tudo em lista, separado por dia, com filtro de período e de situação. **Excel** baixa o que está na tela em `.csv`. |
| **Mobilizações** (Gestão) | Cada contrato, cliente ou obra para onde vão frotas, com as frotas dentro. Ver [Mobilizações](#mobilizações). |
| **Controle de KM vazio** (Gestão) | A sua planilha do Excel vira uma tabela que se preenche aqui, com os totais na hora. Ver [Controle de KM vazio](#controle-de-km-vazio). |
| **Dados e backup** | Baixar e restaurar o backup, exportar para o Excel e apagar tudo. |
| **Plano de mobilização** | O plano da engenharia, carreta por carreta, com o valor de cada uma (R$/km do conjunto × KM) e a **otimização de carga**: tirar carretas e ver a economia em R$. Ver [Plano de mobilização](#plano-de-mobilização). |
| **Programação mensal** | O cadastro dos bens da frota (bem, placa, nome do bem, modelo e motorista) e o mês de cada um num quadro, dia a dia. Tocar no bem mostra o modelo, o motorista e as próximas programações do mês. Ver [Programação mensal](#programação-mensal). |
| **Relação de frotas** | A planilha da relação de frotas (.xlsx) aberta no site: os números do alto (aluguel e particular, contrato não cadastrado, em posse de outra unidade, **disponíveis**, motoristas, inoperantes), uma tabela por aba com busca e filtros, a **ficha do bem** com o conjunto — o motorista e as carretas — e **editar** aqui (o bem, a tabela, linhas e colunas). No homem × frota, quem está **disponível**. Ver [Relação de frotas](#relação-de-frotas). |
| **Controle de horas extras** | No formato da planilha **PROGRAMAÇÃO H.E** (motorista, programação, jornada, data, dia, operação), agrupado por dia: o site conta as **H.E. a 50% e a 100%** (domingo e feriado). **Anexar Excel** (a própria planilha, o ponto…), repetir o dia, resumo por motorista e **Exportar Excel** no mesmo formato. Ver [Controle de horas extras](#controle-de-horas-extras). |

Nas três: a **busca** (frota, o que fazer, onde, responsável — sem precisar de
acento) e os filtros de **categoria** e de **situação** (em aberto, atrasadas,
concluídas, canceladas). Os outros painéis também têm busca e filtros: as
Mobilizações (mês e situação), o Controle de KM vazio (frota, mês e tipo do
conjunto), o Plano de mobilização (rota e situação da carreta), a Programação
mensal, a Relação de frotas e o Controle de horas extras (mês e motorista).
Só *Dados e backup* não tem, porque não tem lista. O **+ Nova** fica no alto; a tecla **N**
também abre.

## Uma programação

- **Frota** — "617" vira "F-617" sozinho.
- **Categoria** — Viagem, Carregamento, Entrega / descarga, Levar à oficina,
  Lavagem, TOP / inspeção, Abastecimento, Documentação, Outros.
- **Tipo de mobilização** (opcional) — Mobilização, Mobilização interna,
  Desmobilização ou Locação; tocar de novo tira.
- **Projeto** e **Operação** — sugerem os já escritos nas programações, nas
  mobilizações, nos planos e no Controle de KM vazio.
- **O que fazer** — em branco, a programação leva o nome do tipo de
  mobilização (ou da categoria) e do onde, ex.: *Viagem — Mossoró → Natal*;
  o campo mostra qual vai ser. Assim, um toque em **Programar** basta.
- **Onde**, **Responsável**, **Prioridade** (Alta, Média, Baixa) e
  **Observações**.
- **Dia** (obrigatório) e, se durar mais de um dia, **Até o dia** — a viagem de
  três dias aparece nos três, e **cada dia se conclui separado** (ver abaixo).
- O horário (das / às) saiu do formulário; a programação antiga que tinha
  horário continua com ele.
- **Repetir** (só na nova) — todo dia, dias úteis ou toda semana, até uma
  data. Cada repetição vira uma programação própria (no máximo 120 de uma vez).

Os campos de texto sugerem o que já foi digitado antes. Tocar fora da caixa
fecha só a que ainda não foi mexida (para fechar, o X ou o Cancelar). E a
programação nova que fechou sem programar — Esc, trocou de tela, recarregou
a página — **volta preenchida** quando é aberta de novo (da mesma frota, ou
pelo **+ Nova**), com o aviso *Voltou o que você tinha preenchido* e o botão
*Começar do zero*. Só o **Cancelar** joga fora de propósito; o X e o Voltar
guardam. O rascunho fica só nesta aba, por 3 horas.

Faltou algo (ex.: o "até o dia" antes do dia)? O erro aparece no campo **e**
num aviso embaixo da tela (*Ainda não programou: …*). Programou: o aviso diz a
frota e o dia (*Programação criada: F-623, 23/12.*).

**Clique duplo conta como um.** Na tela estreita a caixa fica presa embaixo, e
o **+ Programar** da ficha do bem e o **Programar** do formulário ficam no
mesmo lugar: o 2º clique de um clique duplo caía no outro botão (programava
uma vazia, ou abria um formulário vazio depois de programar). Agora o clique
que chega logo depois de a caixa abrir, trocar ou fechar é ignorado — o 2º de
um clique duplo até meio segundo, e qualquer um até 0,25 s.

### As situações

A situação é calculada pela data — ninguém precisa marcar "atrasada".

| situação | quando |
|---|---|
| Programada | o dia ainda não chegou |
| Para hoje | é hoje (ou está dentro do "até") |
| Em andamento | alguém tocou em **Iniciar** |
| Atrasada | passou do último dia e não foi concluída |
| Concluída | concluída até o último dia |
| Concluída com atraso | concluída depois do último dia |
| Cancelada | cancelada, com o motivo; não conta como feita nem como atrasada |

### Programação de vários dias: um dia de cada vez

Com **Até o dia**, cada dia tem o seu **Concluir o dia** (no cartão do dia
na Agenda, e na ficha, que lista os dias). No calendário, cada dia mostra a
situação dele: feito em verde, hoje em âmbar, programado em azul, e **o dia
que passou sem ser feito fica vermelho** — a programação entra nas atrasadas
("falta 30/10, 31/10") até ele ser feito. Concluir um dia depois da data dele
pede o porquê, como sempre. Quando o último dia é feito, a programação se
conclui sozinha. Um dia concluído por engano se **reabre** pela ficha.

**Concluir todos os dias**, na caixa de concluir, ainda fecha o período inteiro
de uma vez (o jeito de antes, para a viagem que só se conclui no fim).

### O que fica registrado

- **Concluir depois do prazo pede o porquê** (outra prioridade, frota em
  viagem, sem motorista, esperando carga ou cliente, problema mecânico, clima
  ou estrada, fornecedor ou terceiro, ou outro motivo escrito).
- **Mudar o dia é remarcação e pede o motivo.** A ficha mostra quantas vezes
  foi remarcada e qual era a data original.
- **Cancelar pede o motivo**, e dá para desfazer.
- Cada programação tem o seu **histórico**: quando foi criada, iniciada,
  concluída, remarcada, editada (e o que mudou), cancelada.
- **Excluir** apaga de vez, mas o aviso no pé da tela tem **Desfazer** por
  alguns segundos.

## Mobilizações

Em **Gestão → Mobilizações**. Uma mobilização é um contrato, cliente ou obra
para onde a operação manda frotas: tem **nome** (obrigatório), **tipo de
mobilização** (texto livre, com os já usados como sugestão), **local**, o
quadro **Projeto** (nome ou código do projeto, em texto livre, com os já
digitados como sugestão; aparece no cartão, entra na busca e na planilha), o
quadro **Deslocamento** (a viagem: **origem**, **destino** e **KM total**), o
quadro **Período da mobilização** (o **início** e o **fim previsto** da
mobilização inteira) e observações. O **início e o fim previsto do
deslocamento** ficam em **cada frota** (as que estavam na mobilização, de
antes de 27/11/2026, passaram para as frotas dela).

**O KM se calcula sozinho**: ao sair do campo Origem ou Destino, com os dois
preenchidos, o site acha os dois lugares no OpenStreetMap (Nominatim) e a
distância pela estrada no OSRM — gratuitos, sem chave. Embaixo aparece o que
foi achado ("Mossoró, RN → Natal, RN: 278 km pela estrada, ida e volta: 556
km"), para conferir que é o lugar certo, e o **Ver a rota no mapa** abre a
rota no Google Maps. Escreva a cidade e o estado ("Mossoró, RN"); nome de
base ou de empresa às vezes não é achado, e aí o site diz qual. O KM pode ser
digitado à mão a qualquer momento (sem internet, ou para corrigir); **Calcular
de novo** volta à conta da estrada. O cartão da mobilização mostra a rota e o
KM, e a busca e a planilha também. Os serviços pedem uso leve: o site busca
um lugar por vez, só quando o campo é deixado, e guarda o que já achou. O **+ Nova mobilização** fica no
alto da tela; ao criar, a caixa de adicionar frota já abre.

Dentro de cada mobilização, **+ Adicionar frota**:

- **Frota** (obrigatória — "617" vira "F-617") e **carga** (o que ela leva,
  escrito livre; sugere as cargas já digitadas). A frota que já foi mobilizada
  antes traz o tipo sozinha.
- **Tipo de veículo** — Cavalo mecânico, Bitrem, Prancha 04 eixos, Prancha 04
  eixos com dolly, Prancha 05 eixos, Prancha 06 eixos, Prancha 06 eixos com
  dolly, Linha de eixo, Carga seca, Veículo leve, Outro. A frota cadastrada
  com um tipo que saiu da lista continua com ele (aparece como *tipo antigo*)
  até alguém escolher outro.
- **Motorista**.
- **Deslocamento** — a viagem da frota: **origem**, **destino**, o **KM**
  pela estrada (o mesmo cálculo da mobilização), o **início** e o **fim
  previsto**. Origem e destino em branco valem os da mobilização, com o KM
  dela; a frota que sai de outra base escreve a sua origem e o KM se calcula
  para ela. "Adicionar e outra" traz as mesmas datas e a mesma rota.
- O cartão da mobilização soma o **KM dos deslocamentos** de todas as frotas
  (5 frotas de 75 km: 375 km), e a linha de cada frota mostra o dela; no
  filtro por mês, o número do alto é essa soma.
- **Situação** — Aguardando, Em mobilização, Mobilizada, Desmobilizada.
- **Datas** — a de mobilização e a de desmobilização. Enquanto não aconteceu,
  é previsão; **Mobilizada** pede o dia em que chegou, e **Desmobilizada**, o
  dia em que saiu.

**Adicionar e outra** grava e abre a caixa de novo, já com a situação e as
datas da anterior — para cadastrar várias frotas seguidas.

Cada frota tem **um botão com o próximo passo**: *Iniciar mobilização* (vale
na hora), *Chegou* e *Desmobilizar* (abrem a caixa com a data de hoje, para
conferir). Tocar na frota abre para editar ou **remover da mobilização** (com
*Desfazer*).

- A mesma frota **não entra duas vezes** na mesma mobilização. Se ela está
  ativa em **outra** mobilização, o site avisa onde; tocar de novo grava
  mesmo assim (pode ser troca de contrato).
- Frota **atrasada**: passou o dia previsto de mobilização e ela ainda não
  chegou. Aparece em vermelho, entra no número do alto e no contador ao lado
  de *Mobilizações* no menu.
- A **situação da mobilização** sai das frotas: Sem frotas, Planejada,
  Mobilizando, Ativa ou Encerrada (todas desmobilizadas).
- No alto, os números: mobilizações em andamento, frotas mobilizadas, em
  mobilização, aguardando e atrasadas.
- **Filtro por mês**: o seletor de mês lista os meses que têm mobilização
  (com quantas). Uma mobilização conta no mês de qualquer data dela — o
  período e as datas das frotas, deslocamento incluído —, e a que atravessa meses
  aparece em todos. Escolher um mês mostra também as encerradas, e os números
  do alto passam a ser os do mês: quantas mobilizações, o **KM total**, as
  frotas, as mobilizadas e as atrasadas. O Excel baixa o que está na tela. A busca acha mobilização, frota, carga
  e motorista; o filtro mostra as em andamento, as encerradas ou todas;
  **Excel** baixa a lista com uma linha por frota.
- Tudo o que muda fica no **histórico** da mobilização (em *Editar*):
  frota adicionada, troca de situação com a data, edição, remoção.

## Controle de KM vazio

Em **Gestão → Controle de KM vazio**, em três abas: **Controle** (a tabela),
**Calculadora de KM** e **Tabela de preços**.

**O valor do KM vazio em R$.** A tabela de preços (a de 01/12/2026, por tipo
de conjunto: LE 12 e 10 eixos, P6, P5, P4, Rodotrem, P3, Bitrem, CS e
P4+Dolly) tem o valor do KM carregado, a diária e a locação; o KM vazio é
cobrado em **85% do valor do KM** (P4: 24,00 × 85% = 20,40 por km). No
Controle, a coluna **Tipo de conjunto** (P4, P6, CS… — também vale o nome,
"Prancha 4 Eixos") e o KM dão sozinhos **R$/km vazio** e **Valor KM vazio
(R$)** = KM × R$/km vazio; o total em R$ fica no alto. Numa planilha
carregada sem essas colunas, o botão **Calcular em R$** as acrescenta. O valor
fica gravado na linha: mudar a tabela de preços não muda as linhas já
calculadas — **Recalcular R$** refaz todas com os preços de agora. **Calcular o
que falta** faz o KM e o valor das linhas que ainda não têm.

**Só por BR (AET).** O conjunto com AET só anda em rodovia federal, então o
KM sai, de saída, **só por BR**: o caminho que fica na BR, mesmo mais longo
(Fortaleza → João Câmara: 619 km por BR-116 → BR-304 → BR-101 → BR-406, e
não os 441 km pela CE-040 e pela Estrada do Óleo). A escolha **Só por BR
(AET) / O mais curto** fica na Calculadora e no alto do Controle, e vale para
os dois (fica guardada neste aparelho). Como funciona: o OSRM dá a rota mais
curta e as alternativas, e o site lê por qual rodovia passa cada trecho; se
todas saem da BR, ele procura o caminho numa **malha das BRs** guardada no
próprio site (sobretudo do Nordeste, tirada do OpenStreetMap) e pede a rota de
novo passando por pontos desse caminho. Conta como fora da BR a rodovia
estadual (RN-118, CE-040…) e a estrada sem rodovia de 10 km ou mais no meio do
caminho; a travessia de cidade e o acesso da origem e do destino, não. Até 2
km fora se tolera.
- O resultado diz por onde vai (*Por BR-110 → BR-304 → BR-101*) e, quando o
  mais curto sai da BR, quanto ele teria (*O caminho mais curto tem 441 km,
  mas 235 km fora da BR*). O **Ver a rota no mapa** leva os pontos de passagem,
  para o Google Maps mostrar o mesmo caminho.
- Quando nem assim dá para ficar na BR (não há BR até lá, como Areia Branca →
  Macau, ou falta um pedaço federal, como a RN-288 entre Mossoró e Caicó), o
  KM vem com **Atenção: 23 km fora da BR (RN-288)** em laranja; no Controle, o
  KM da linha fica laranja e tocar nele mostra por onde sai. É para conferir
  a rota antes de programar.
- **Refazer KM só por BR** (no Controle) calcula de novo o KM de todas as
  linhas com origem e destino (pergunta antes; o KM digitado à mão também
  muda e o valor em R$ acompanha) — para a planilha que foi feita pelo caminho
  mais curto.
- As Mobilizações e o Plano de mobilização continuam pelo caminho mais curto.

**Calculadora de KM.** Origem e destino → o KM (só por BR ou o mais curto, ou digitado) e,
para cada tipo de conjunto, o frete carregado, o KM vazio, as diárias (dias
parados depois das 24h de free time, se houver) e o total da ida carregada
com a volta vazia. Tocar num tipo e **Lançar como KM vazio no Controle** põe a
viagem numa linha nova da tabela.

**Tabela de preços.** Edita-se no próprio site: os valores, a porcentagem do
KM vazio, tipos novos (**+ Tipo**) e excluir. **Voltar à tabela original**
desfaz tudo. Ela vai no backup e no link para outro aparelho.

- **Carregar planilha** (.xlsx ou .csv): a planilha vira uma tabela aqui, com
  as mesmas colunas. O título solto em cima fica de fora — o cabeçalho é a
  primeira linha com duas ou mais células preenchidas —, e a **linha de total**
  da planilha também (o site soma sozinho; senão o total entraria na soma). Se
  o arquivo tem várias abas com dados, o site pergunta qual.
- O **.xls** antigo (Excel 97-2003) não é lido: no Excel, *Salvar como →
  Pasta de Trabalho do Excel (.xlsx)*. O CSV pode ser o do Excel em português
  (ponto e vírgula, acentos do Windows).
- **O KM se calcula sozinho**: com as colunas Origem, Destino e a de KM (a
  tabela feita aqui tem as três), ao preencher a origem e o destino de uma
  linha o KM vem pela estrada — só por BR ou o mais curto, como estiver
  escolhido no alto. O **Calcular o que falta** faz de uma vez as linhas que
  têm origem e destino e estão sem KM. O KM pode ser corrigido à mão.
- **Colunas**: **+ Coluna** acrescenta uma (no fim, no começo ou depois de
  outra); tocar no nome de uma coluna renomeia ou exclui. A tabela feita
  aqui tem Data, Frota, Tipo de conjunto, Motorista, Operação, Projeto,
  Origem, Destino, KM vazio, R$/km vazio, Valor KM vazio (R$) e Observação
  (as feitas antes ganharam as colunas novas sozinhas). Ao preencher, cada coluna sugere o que já foi escrito
  nela.
- **Preencher**: toque na célula e escreva; **Enter** desce para a mesma coluna
  da linha de baixo e, na última, cria uma linha nova (a coluna de data já
  vem com o dia de hoje). **+ Nova linha** no alto ou embaixo da tabela. O
  **×** exclui a linha, com *Desfazer*. Tudo é salvo sozinho, a cada célula.
- **Totais**: as colunas de número que se somam (não as de frota, data,
  código…) têm o total no rodapé, e no alto ficam o total da coluna de **KM**
  (a que tem "km" no nome, de preferência "vazio"), quantas linhas e quantas
  frotas. A **busca** e os filtros de **frota**, **mês** (pela coluna Data) e
  **tipo do conjunto** separam as linhas, e os totais passam a ser os delas
  (ex.: o KM vazio e o valor em R$ da F-617 em novembro).
- **Baixar Excel**: um .xlsx com as mesmas colunas, as datas como data, os
  números como número, o cabeçalho em negrito e preso no alto.
- **Trocar planilha** troca a tabela inteira (pergunta antes). Sem planilha,
  dá para **começar uma tabela em branco**.
- A tabela fica no navegador como o resto, vai no backup e no **Enviar para
  outro aparelho**.

A leitura e a escrita do Excel são do próprio site (`js/excel.js`), sem
biblioteca de fora: um .xlsx é um ZIP com XML dentro, e o navegador já sabe
descompactar.

## Plano de mobilização

O plano de mobilização que vem da engenharia (as carretas com os acessórios
do guindaste) e a **otimização de carga**: diminuir a quantidade de
carretas e transformar isso em valor.

- **Anexar PDF do plano** (no *Novo plano*): o site lê o PDF que sai do
  AutoCAD e monta o plano sozinho — cada carreta com o número, o conjunto
  transportador (*CONJ. TRANSP.*), os itens da carga com o peso, o **peso
  total da carga**, e a origem e o destino do carimbo da folha; e, do
  carimbo, o número do projeto, o equipamento, o cliente, a obra e a data.
  Antes de criar, mostra tudo separado por rota para conferir, com avisos
  (ex.: a soma dos itens não bate com o peso total do PDF — fica o total).
  O PDF é lido **no próprio navegador**: não é enviado para lugar nenhum.
  No AutoCAD o texto sai desenhado em riscos (fonte *romans*), então o site
  reconhece as letras pelo desenho (`js/letras.js`); um PDF de outro jeito
  é cadastrado à mão.
- **Novo plano**: o nome ou número do plano, o equipamento, o cliente, a
  obra e a data. Depois, as **carretas**: o número, a **frota** (o mesmo
  jeito das outras telas: *617* vira *F-617*; o site sugere as frotas já
  digitadas e avisa se a mesma frota já está em outra carreta do plano), o
  **conjunto transportador** (ex.: *Cavalo mecânico + carga seca 12m 3 eixos*), a
  **origem** e o **destino**, a **carga** (um item por linha) e o **peso**.
  A carreta nova já vem com o conjunto e a rota da anterior, e **Salvar e
  adicionar outra** emenda uma na outra.
- **O valor de cada carreta** = o **R$/km do conjunto** × o **KM da origem
  ao destino** (só a ida carregada). Ex.: carga seca, R$ 12,00/km, numa rota
  de 424 km = R$ 5.088,00. O R$/km vem da **Tabela de preços** (no Controle
  de KM vazio, a mesma tabela de preços de 01/12/2026): o tipo sai do
  conjunto escrito, seguindo o padrão da tabela — **carga seca = R$ 12,00/km**
  (de quantos eixos for), **prancha 4 eixos = R$ 24,00/km**, prancha 4 eixos
  com dolly = R$ 26,00, prancha 3 eixos = R$ 15,00, prancha 5 eixos = R$ 32,00,
  prancha 6 eixos = R$ 50,00, bitrem e rodotrem = R$ 19,00, locomotiva esteira
  10 e 12 eixos = R$ 130,00 e R$ 156,00 — ou se escolhe na carreta. Cada
  carreta mostra o tipo e o R$/km usados, e o alto do plano lista os de todas.
  Um tipo mais exato acrescentado na tabela (ex.: *Carga Seca 3 Eixos* com
  outro preço) passa a valer para os conjuntos que batem com ele. O mesmo
  padrão vale para a coluna *Tipo de conjunto* do Controle de KM vazio.
- **As rotas**: as carretas ficam separadas por rota (origem → destino; o
  plano pode ter várias origens). O KM de cada rota sai **sozinho pela
  estrada**, como nas Mobilizações, e pode ser digitado à mão.
- **Alterar origem/destino**, no alto de cada rota, troca a origem e o
  destino de **todas as carretas dela** de uma vez (**⇄ Inverter** faz a
  volta). Se só mudou a escrita (*SAO BENTO-RN* → *São Bento do Norte, RN*),
  o KM continua; com outro lugar, o KM é calculado de novo pela estrada; se a
  rota nova já está no plano, as carretas se juntam a ela, com o KM dela. A
  otimização entre as carretas da rota continua. Para mudar uma carreta só,
  **Editar** na linha dela.
- **Busca e filtros**: no alto, a busca nas carretas (nº, frota, conjunto,
  carga, lugar) e os filtros de **rota** e de **situação** (ficam ou saem do
  plano otimizado, recebem carga, trocam de conjunto, sem valor, sem frota).
  Os números do alto e a otimização continuam sendo os do plano todo.
- **Otimização de carga**: em cada carreta, **Sai → junta na 05** tira a
  carreta do plano e põe a carga dela na 05 (só aparecem as da mesma rota,
  com o peso que já levam; a 05 passa a mostrar o peso somado). **Sai (carga
  dividida)** tira sem dizer para onde. A carreta que sai vale zero no plano
  otimizado: o valor dela é a **economia**. Em **Editar → Conjunto no plano
  otimizado** dá para trocar o conjunto (ex.: uma prancha por uma carga
  seca), e a diferença também conta como economia.
- No alto: quantas carretas, o peso, o **valor do plano**, o **plano
  otimizado** e a **economia** (em R$ e %). Embaixo, o resumo do que mudou,
  carreta por carreta.
- **Duplicar** copia o plano para testar outra otimização sem perder a de
  agora. **Baixar Excel** dá um .xlsx com cada carreta (com a frota), o valor
  original e o otimizado lado a lado, e o total.
- Os planos ficam no navegador como o resto, vão no backup e no **Enviar
  para outro aparelho**. Um link que só traz um plano abre direto nele.

## Programação mensal

O cadastro dos **bens** da frota (os cavalos) e o que cada um tem no mês.

- **O cadastro**: o número do **bem**, a **placa**, o **nome do bem** (ex.:
  *CAVALO TRATOR*), o **modelo** e o **motorista**. O número do bem é o da
  frota no resto do site: o bem **936** é a **F-936** das programações, das
  mobilizações e dos planos (e a placa também serve: uma programação com a
  frota *ABC1D23* cai no bem da placa).
- **Colar do Excel**: selecione na planilha as linhas da lista, com o
  cabeçalho (*Bem, Placa, Nome do Bem, Modelo* — e *Motorista*, se tiver),
  copie e cole. Ou **Abrir planilha** (.xlsx ou .csv). As colunas podem estar
  em qualquer ordem; sem cabeçalho, vale a ordem *bem, placa, nome, modelo,
  motorista*. O bem que já está no cadastro é atualizado (a placa, o nome e o
  modelo); o motorista que já estava não se perde.
- **O quadro do mês**: um bem por linha, um quadradinho por dia, pintado
  quando o bem tem alguma coisa — as **programações** da Agenda (na cor da
  situação), as **mobilizações** em que a frota está (do começo do
  deslocamento, ou da chegada, até a desmobilização; sem ela, até o fim
  previsto, ou sem data de saída) e os **planos de mobilização** em que ela
  leva carreta (no dia do plano). Programação cancelada fica de fora. Setas
  para os outros meses, busca (bem, placa, modelo, motorista) e os filtros
  *com programação*, *livres no mês* e *sem motorista*. No celular o quadro
  rola para os lados e já abre perto de hoje.
- **Tocar no bem** abre a ficha: a placa, o modelo, o nome do bem, o
  **motorista** (o do cadastro; sem ele, o da mobilização em que a frota
  está) e as **próximas programações** do mês — e as que já passaram, e os
  planos sem data. Tocar numa programação abre a ficha dela; numa
  mobilização ou num plano, a tela deles. **+ Programar** abre uma
  programação nova já com a frota — **fixa, a do bem**: digitar nela fazia
  "F-623623", e a programação ia para outra frota — e o motorista; ao
  programar, a ficha do bem volta, já com a programação nova na lista.
- Embaixo aparecem as frotas que têm programação no mês e não estão no
  cadastro, para cadastrar com um toque.
- **Excel** baixa o mês em .xlsx: uma linha por programação de cada bem (o
  bem livre aparece numa linha, com *Livre no mês*).
- O cadastro fica no navegador como o resto, vai no backup e no **Enviar
  para outro aparelho**.

## Relação de frotas

A planilha da **relação de frotas** do Excel, aberta no site — sem copiar
nada à mão. **Carregar planilha (.xlsx)** e pronto: para atualizar, carregue
a planilha nova (ela troca a de antes).

- **As abas que o site reconhece**, pelo nome ou pelo cabeçalho: a
  **relação geral** (*Bem, Placa, Nome do Bem, Categoria, Contrato de
  Arrendamento, Em posse, Ação…*), a de **cavalos** (com o *Modelo*), a de
  **implementos** (com a *Metragem*) e o **homem × frota** (*Nome, Função,
  Frota, Modelo, Carreta 1, Carreta 2…*). Outra aba com tabela aparece também,
  do jeito que está. A linha do cabeçalho pode estar mais abaixo (com um
  título em cima); as linhas e colunas vazias, as contas zeradas
  (*CtaCont*) e as listas de escolha ao lado do homem × frota ficam de fora.
- **Os números do alto** (da relação geral; sem ela, das abas de cavalos e
  implementos): bens (cavalos e implementos), **aluguel × particular**,
  **contrato não cadastrado**, **em posse de outra unidade** (a coluna *Em
  posse* diferente da maioria) e onde, **motoristas** e **frotas sem
  motorista**, **inoperantes**. Tocar no número mostra os bens dele.
- **A tabela**: uma aba por vez, o bem na frente (fica à vista quando a
  tabela rola para o lado), na ordem do número do bem. **Busca** em qualquer
  coluna, sem acento — a placa com ou sem traço, e *F-936* acha o bem 936 —, e
  **filtros**: contrato não cadastrado, em posse de outra unidade,
  inoperantes, com ação, por categoria, sem motorista. As cores: aluguel em
  azul, particular em roxo, contrato OK em verde, *não cadastrado* em
  laranja, inoperante em vermelho. **Excel** baixa o que está na tela (.xlsx).
- **Tocar no bem** abre a ficha: tudo o que as abas dizem dele (o que uma aba
  diz diferente da outra aparece com o nome da aba) e o **conjunto** — o
  motorista e as carretas do homem × frota, cada uma com a placa e o nome;
  na carreta, **quem puxa**. **+ Programar** abre uma programação já com a
  frota e o motorista.
- **Editar**: na ficha, **Editar** abre as linhas do bem em cada aba (relação
  geral, cavalos, implementos, homem × frota), com todos os campos, e salva
  de uma vez; o bem que não está na relação ganha **Pôr na relação**. Linha
  sem bem (o motorista sem frota) abre direto para editar. **Editar tabela**
  (na barra) faz de cada célula um campo: muda e sai, salva sozinho; **Enter**
  desce para a linha de baixo, como no Excel; **×** tira a linha (com
  *Desfazer*). **+ Linha** e **+ Coluna** ficam no pé da tabela: a coluna
  nova entra no fim, vazia, e a tabela já abre em edição para preencher; o
  **✎** no título renomeia ou tira a coluna (a do bem só muda o nome — é por
  ela que o site acha cada bem). As listas de escolha sugerem o que já está
  na coluna (categoria, status, função) e, nas carretas, os implementos. O
  pé da tela diz quando a relação foi editada; carregar a planilha de novo
  troca tudo pela planilha (o site avisa antes).
- **Disponíveis** (no homem × frota, e no número *Frotas disponíveis* do
  alto): os **cavalos sem motorista**, os **implementos que nenhum conjunto
  puxa** (não estão em nenhuma coluna *Carreta*) e os **motoristas sem
  frota** (ou com a frota inoperante). O inoperante não conta como
  disponível: aparece à parte, no pé do cartão. O que está em posse de outra
  unidade vem marcado. Tocar no bem abre a ficha; tocar no motorista abre a
  linha dele para dar uma frota.
- **Fica só no navegador**: a planilha é lida no próprio navegador (nada vai
  para a internet nem para o GitHub) e guardada como o resto — vai no
  backup e no **Enviar para outro aparelho**. Ao restaurar *juntando*, a
  relação do backup só entra se aqui não tem nenhuma ou se a dele é mais
  nova (carregada ou editada depois). **Tirar a relação deste navegador**,
  no pé da tela, apaga só ela.

## Controle de horas extras

No formato da planilha **PROGRAMAÇÃO H.E**: cada linha é um motorista num
dia — **Motorista, Programação** (origem x destino), **Jornada** (início e
fim), **Data, Dia** e **Operação** —, e o site conta as horas extras.

- **Programação H.E** (a primeira aba): o mês, agrupado por dia (*sábado,
  05/12 — 11 motoristas · 87:32 H.E.*), com as colunas da planilha e, no fim,
  a H.E. e o percentual. Em cada dia, **+ Programar** (mais um motorista
  naquele dia) e **Repetir em outro dia** (a mesma programação no domingo,
  no próximo sábado…; quem já está lá não repete; com *Desfazer*). Busca
  (motorista, programação, operação, frota) e filtro por motorista. Tocar
  na linha edita ou apaga (com *Desfazer*).
- **Programar H.E** (no alto): o formulário na ordem da planilha. A jornada
  já vem com o horário padrão (07:50 – 17:38, 1h de intervalo) e os
  horários mais usados viram botões (07:50 – 12:00, …); a programação e a
  operação sugerem o que já foi escrito. **Salvar e programar outro** abre o
  próximo no mesmo dia, com a mesma programação, operação e jornada.
- **A conta**: trabalhado = fim − início − intervalo (fim antes do início
  passa da meia-noite); o que passa da **carga normal do dia** é H.E. — **a
  50%** no sábado e nos dias úteis, **a 100%** no domingo e no feriado. A
  carga de início: segunda a sexta **8:48** (07:50 às 17:38 com 1h de
  intervalo, 44h na semana), sábado e domingo **zero** — o dia todo é H.E.
  (sábado 07:50 – 17:38 = 8:48 de H.E.; 07:50 – 12:00 = 4:10). Em *Carga
  normal do dia e percentual* dá para mudar só aquele dia.
- **Carga e feriados**: o horário padrão, a carga normal de cada dia da
  semana e os **feriados do estado e da cidade** (os nacionais já contam,
  com a Sexta-feira Santa). Mudou? As horas são recontadas.
- **Resumo por motorista**: dias, horas trabalhadas, H.E. a 50% e a 100%, o
  total (também em decimal) e as horas abaixo da carga.
- **Anexar Excel** (na barra): traz as linhas de uma planilha .xlsx ou .csv
  — a própria **PROGRAMAÇÃO H.E** (a aba é achada sozinha, mesmo junto da
  aba *Programação*; a *Jornada* em duas colunas, a do fim sem título), o
  ponto, o controle de cada motorista ou a que o site exportou. As colunas
  são reconhecidas pelo título (*Data*, *Motorista*, *Frota*/*Placa*,
  *Programação*, *Operação*, *Jornada* ou *Entrada* e *Saída*,
  *Intervalo*/*Almoço*, *Observação*); no ponto com **Entrada | Saída |
  Entrada | Saída**, o intervalo é o tempo entre a primeira saída e a
  segunda entrada. A planilha sem intervalo ganha o do horário padrão nos
  dias de mais de 6 h (dá para mudar na janela). Sem a coluna do motorista,
  o nome vem do título acima da tabela, do nome da aba ou do campo da
  janela. Antes de lançar, a janela mostra qual coluna é qual (dá para
  trocar), quantas linhas entram e as H.E., as que **já estavam lançadas**
  (não entram duas vezes), as folgas sem horário e as **linhas com
  problema**, com o número da linha no Excel. *Desfazer* no aviso tira
  tudo o que entrou.
- **Exportar Excel**: o período (um mês, ou de um dia a outro), o motorista
  (ou todos) e as abas — **PROGRAMAÇÃO H.E**, no mesmo formato da planilha
  (cabeçalho cinza, *Jornada* em cima do início e do fim, *DATA*, *DIA* em
  maiúsculas) e, depois, intervalo, horas trabalhadas, carga normal, H.E.,
  percentual, H.E. a 50% e a 100%, em decimal, frota e observação, com a
  linha de total; e o **Resumo por motorista**. As horas vão como duração
  (`[h]:mm`, soma no Excel) e também em decimal.
- Os motoristas do **homem × frota** (Relação de frotas) aparecem como
  sugestão, e a frota vem sozinha. Tudo fica neste navegador e vai no backup
  e no link para outro aparelho — a planilha anexada não vai para o GitHub.

## Onde ficam os dados

Tudo fica **no navegador de quem usa** (`localStorage`). Ninguém mais vê, e
nada vai para a internet. Por isso:

- **cada aparelho tem a sua programação** — para passar de um para outro, use
  *Dados e backup → Enviar para outro aparelho*: o site gera um link com tudo
  (comprimido, depois do `#`, que não vai para o GitHub), você manda para
  você mesmo (WhatsApp, e-mail) e abre no outro aparelho, que pergunta se
  junta. O backup em arquivo continua servindo para o mesmo;
- **limpar os dados do navegador apaga a programação e as mobilizações** —
  baixe o backup de vez em quando;
- em janela anônima o navegador não guarda (o site avisa).

O backup é um arquivo `.json`, com tudo: as programações, as mobilizações, o
controle de KM vazio, a tabela de preços, os planos de mobilização, o
cadastro dos bens, a relação de frotas e as horas extras.
*Restaurar (juntar)* acrescenta o que não existe e atualiza o que já existe;
*Restaurar (substituir tudo)* troca tudo pelo que está no arquivo (um backup
de antes das mobilizações, dos planos ou do cadastro dos bens não mexe neles).

Depois da primeira visita o site abre **sem internet** (`sw.js`), e no celular
dá para instalá-lo na tela inicial ("Adicionar à tela de início"). Com
internet, cada abertura já pega a versão mais nova do site; a cópia guardada
só vale sem internet. A versão aparece no pé do menu (ex.: *Versão v30*).

## Publicação (GitHub Pages)

O site é publicado pelo GitHub Pages a partir da branch **`main`**, pasta
**`/ (root)`** (em **Settings → Pages**), no endereço
https://eovittin.github.io/Controle-de-programa-o-/.

Cada mudança enviada para a `main` publica de novo sozinha, em um ou dois
minutos.

## Mudar as listas

As categorias, as prioridades e os motivos prontos ficam no começo de
[`js/dados.js`](js/dados.js) (`CATEGORIAS`, `PRIORIDADES`, `MOTIVOS_ATRASO`,
`MOTIVOS_REMARCAR`). Para trocar uma categoria de nome, mude só o `nome` — o
`id` é o que fica guardado nas programações que já existem. Os tipos de
veículo das mobilizações ficam em `TIPOS`, no começo de
[`js/mobilizacoes.js`](js/mobilizacoes.js).

## Os arquivos

| arquivo | o que é |
|---|---|
| `index.html` | a página: menu, topo e a barra de baixo do celular |
| `css/estilo.css` | o visual nas cores da Makro, claro e escuro, computador, celular e impressão |
| `logo.svg`, `img/` | o ícone (a marca da Makro) e as fotos de fundo: o caminhão (menu) e os guindastes (marca d'água) |
| `js/app.js` | o começo: escolhe a tela pelo endereço (`#/agenda`, `#/semana`, `#/lista`, `#/mobilizacoes`, `#/kmvazio`, `#/dados`, `#/planos`, `#/mensal`, `#/frotas`, `#/horas`), tema e atalhos |
| `js/armazem.js` | onde tudo fica guardado no navegador |
| `js/dados.js` | as programações: situações, conferir o formulário, remarcar, concluir; e o backup e o CSV |
| `js/mobilizacoes.js` | as mobilizações e as frotas delas: situações, conferir, histórico, backup e CSV |
| `js/telas.js` | Agenda, Semana, Lista e Dados |
| `js/transferir.js` | passar os dados para outro aparelho por um link |
| `js/rota.js` | a distância por estrada entre origem e destino (Nominatim e OSRM) e o caminho só por BR: por qual rodovia passa cada trecho |
| `js/malha-br.js` | o caminho só por BR na malha das rodovias federais: os pontos de passagem para a rota |
| `js/malha-dados.js` | a malha das BRs (sobretudo do Nordeste), tirada de rotas do OSRM — dados © colaboradores do OpenStreetMap (ODbL); não se edita à mão |
| `js/excel.js` | ler e gerar planilhas .xlsx e .csv |
| `js/kmvazio.js` | a tabela do Controle de KM vazio: edição, totais, backup |
| `js/precos.js` | a tabela de preços por tipo de conjunto e as contas da calculadora |
| `js/tela-kmvazio.js` | a tela do Controle de KM vazio |
| `js/tela-mobilizacoes.js` | a tela Mobilizações e as caixas de mobilização e de frota |
| `js/planos.js` | os planos de mobilização: carretas, rotas, o valor de cada carreta, a otimização, backup e planilha |
| `js/tela-planos.js` | a tela Plano de mobilização e as caixas de plano e de carreta (e anexar o PDF) |
| `js/leitor-plano.js` | lê o plano em PDF: as carretas, as rotas e o carimbo, a partir do texto das folhas |
| `js/pdf.js` | abre o PDF no navegador (sem biblioteca) e tira o desenho de cada folha em linhas |
| `js/letras.js` | junta os riscos em letras e linhas de texto e reconhece cada letra |
| `js/fonte-cad.js` | o desenho das letras da fonte *romans* do AutoCAD (com a Hershey Simplex) |
| `js/bens.js` | o cadastro dos bens: conferir, juntar a lista do Excel, backup |
| `js/mensal.js` | o mês de cada bem: junta programações, mobilizações e planos da frota; a planilha do mês |
| `js/tela-mensal.js` | a tela Programação mensal, a ficha do bem e as caixas de bem e de colar a lista |
| `js/frotas.js` | a relação de frotas: reconhece as abas da planilha, os números, os filtros, a ficha e o conjunto do bem, os disponíveis e editar (células, linhas, colunas) |
| `js/tela-frotas.js` | a tela Relação de frotas, a ficha do bem, editar, os disponíveis e carregar a planilha |
| `js/horas.js` | as horas extras: a conta (jornada, feriados, 50% e 100%), lançamentos, resumo, ler a planilha anexada, as abas do Excel e o backup |
| `js/tela-horas.js` | a tela Controle de horas extras: a programação H.E por dia, programar, repetir o dia, resumo, carga e feriados, anexar e exportar Excel |
| `js/caixas.js` | as caixas: nova/editar, ficha, concluir, cancelar, confirmar |
| `js/comum.js` | o que as telas dividem: filtros e a linha de um item |
| `js/estado.js` | o que a tela está mostrando (mês, dia, filtros) |
| `js/ui.js`, `js/util.js` | ícones, avisos, datas |
| `sw.js` | deixa o site abrir sem internet |
| `testes/*.test.mjs` | os testes das contas (programações, mobilizações, planilhas, KM vazio, preços, KM só por BR, planos de mobilização, programação mensal, relação de frotas e horas extras) e do site (versão e arquivos do `sw.js`) |
| `testes/arquivos/` | uma planilha de exemplo para os testes |

Mudou algum arquivo do site? Suba a `VERSAO` em `sw.js` **e** em `js/app.js`
(o teste confere que são iguais) e, se criou arquivo em `js/` ou em `img/`,
acrescente-o na lista do `sw.js` (o teste também confere). Até a v21 o site abria primeiro a
cópia guardada; quem vem de lá recarrega sozinho uma vez ao receber a v22.

## Testes

```bash
node --test testes/*.test.mjs
```

Para ver o site no computador antes de publicar:

```bash
python3 -m http.server 8000   # e abrir http://localhost:8000
```
