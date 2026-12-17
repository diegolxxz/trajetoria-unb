# Grade pessoal

A lista de disciplinas é comum às duas formas de montagem (`Escolher turmas` e
`Gerar combinações`), que alternam instantaneamente sem recarregar a página.
A busca funciona a partir de 2 caracteres (com múltiplas palavras, sem acento e
ranqueamento por relevância), aceita sigla/nome da unidade e adiciona a disciplina em
1 clique, mantendo a lista de resultados aberta após adicionar (fechando ao clicar
fora ou pressionar `Esc`). O seletor de unidade funciona como prioridade: escolher uma
unidade não abre automaticamente a lista — as disciplinas daquela unidade aparecem ao
clicar na caixa de busca — e, ao digitar, mostra primeiro as disciplinas da unidade
escolhida e lista as demais logo abaixo (`Em outras unidades`, ou resultados gerais
quando não houver correspondência naquela unidade).

Em **Escolher turmas**, cada disciplina fica em um cartão recolhível com rolagem
interna limitada (e filtro rápido de professor/horário quando há mais de 8 turmas).
Ao adicionar uma disciplina, ela abre pronta para escolha e permanece aberta ao
selecionar uma turma (`+`), permitindo comparar ou trocar facilmente e recolher
quando quiser (exibindo o resumo da turma escolhida no cabeçalho). No desktop, a
semana fica fixa ao lado direito em layout de duas colunas, oculta sábado quando
não há aulas nesse dia, mostra nome da disciplina, turma e professor no tooltip,
exibe a sigla simplificada da disciplina abaixo do nome dos professores nos blocos
com dois ou mais horários seguidos, exibe disciplina, turma, professor e local na
visualização específica por dia e exporta o PNG com esse mesmo detalhamento por
bloco.

Em **Gerar combinações**, cada cartão já exibe no cabeçalho o checkbox `Incluir`,
o botão `Obrigatória`/`Extra`, o botão para abrir a lista de turmas e `×` para
remover. Ao expandir, todas as turmas aparecem marcadas quando não há restrição;
marcar ou desmarcar salva direto no plano (com suporte a Desfazer/Refazer), sem
modo de rascunho travado. O gerador oferece filtros rápidos de turnos (`Manhã`,
`Tarde`, `Noite`), dias da semana e critério de ordenação (`Menos janelas` por
padrão, `Variedade`, `Menos dias`, `Mais cedo`), salvos por plano. As sugestões
priorizam o maior número de obrigatórias. Em seguida vale o critério escolhido
(janelas, dias ou horário médio de início). Em caso de empate, vence a grade com mais extras.
Uma extra que cabe no horário pode ficar de fora se piorar o critério escolhido.
Em Variedade, a busca mantém a preferência por mais extras e diversifica turmas e horários.
Quando nem todas as disciplinas marcadas cabem, o gerador mostra grades parciais e
exibe nas opções parciais as extras incluídas em verde e as obrigatórias de fora
em vermelho. A ausência de extras não gera um aviso. As sugestões aparecem em
um explorador paginado (`Opção 1 de N`) com prévia ao
vivo na grade semanal e navegação pelas setas `←` e `→` do teclado; aplicar uma opção não apaga as demais alternativas geradas.
Ao navegar pelas opções, as marcas ao lado das disciplinas destacam as mudanças.
Verde indica outra turma com o mesmo professor, amarelo indica outra turma da
mesma disciplina e vermelho indica uma disciplina que entrou. O botão
`Mudanças` mostra os detalhes da troca, incluindo as disciplinas que saíram.

Em **Disponibilidade**, cada horário vale de segunda a sábado. T6 e os horários noturnos só aparecem
quando usados por turmas elegíveis nos dias e turnos selecionados. As marcações ocultas ficam salvas.
**Limpar tudo** também apaga as marcações ocultas. **Não quero** bloqueia o horário para as turmas
sem cadeado. **Prioridade** favorece a faixa no desempate entre grades. Toque de novo para desmarcar e
confirme em **Aplicar**. As marcações antigas por dia são preservadas até editar ou limpar a faixa.

Toque no cadeado aberto para fixar uma turma em todas as sugestões, inclusive nas parciais,
mesmo quando o dia, o turno ou o horário dela estiver desmarcado nos filtros de dias, turnos ou **Disponibilidade**.
O cadeado fechado libera a turma e restaura **Incluir** e as permissões anteriores. Uma extra fixada permanece
visível e obrigatória na busca mesmo com **Ocultar extras**. Se a oferta mudar, as fixações conflitarem ou uma turma fixada violar o filtro de vagas ou o limite de carga horária, o gerador
avisa e aguarda a revisão da escolha.

O seletor de planos permite criar novas grades. No menu `⋯`, use
`Copiar para outro semestre` para criar um plano com as disciplinas ofertadas
no destino, mantendo suas prioridades. A Grade lista as disciplinas sem oferta
ao final. O plano original fica salvo e a escolha das turmas começa de novo na cópia.
`Ctrl/Cmd+Z` desfaz e
`Ctrl/Cmd+Shift+Z` ou `Ctrl/Cmd+Y` refaz. Limites de 20 disciplinas e 20 planos
continuam valendo.

As páginas `/grade/` e `/gerador-grade/` reutilizam o índice de semestres e a oferta em
`public/data/turmas/`. Não faz buscas ao SIGAA durante o uso. Uma alteração na
oferta só aparece após nova coleta e publicação do site.

O formato de backup continua na versão 1 e aceita campos opcionais nas matérias:
`ativa` (ausente equivale a true), `permitidas` (ausente ou null equivale a todas;
uma lista não vazia guarda as identidades estáveis das turmas aceitas) e
`corequisitoLiberado` (booleano opcional; quando `true`, ignora o co-requisito do
SIGAA daquela disciplina — útil quando você já cursou a parceira ou reprovou em apenas
uma das duas). O campo opcional `fixada` guarda a identidade da turma exigida. Os filtros
podem ser guardados no plano em `filtros`, os vínculos manuais de disciplinas que devem
entrar juntas ficam em `gruposJuntas` (lista de grupos disjuntos com 2 a 20 códigos
presentes no plano), as preferências do gerador ficam em
`preferenciasGerador` (`ordenar` obrigatório, com `turnos`, `diasBloqueados` e `disponibilidade` (por exemplo, `{"M1":"bloquear"}`)
opcionais), e o teto opcional de carga horária fica em `limiteHoras` (múltiplo de
`15` entre `330` e `960` horas; ausente ou `null` significa sem limite). Backups
antigos sem `preferenciasGerador`, `limiteHoras`, `corequisitoLiberado` ou `gruposJuntas`
mantêm todos os campos e escolhas manuais.

- `grade-horarios.js`: interpreta os códigos SIGAA, faixas de datas
  (`horariosPeriodos`), identidades estáveis de turma, conflitos e métricas
  (dias, janelas e horário médio).
- `grade-classificacao.js`: concentra as políticas de classificação (`Menos
  dias`, `Menos janelas` e `Mais cedo`), as cotas de poda e a seleção viva de
  `Variedade`.
- `grade-calculos.js`: valida pedidos e executa a busca sob controle único de
  prazo e orçamento, reexportando a API pública de horários e métricas.
- `grade-arquivos.js`: valida backups (preservando campos e datas de planos
  antigos) e mantém até 50 passos de histórico.
- `grade-filtros.js` guarda os filtros de busca e restaura os filtros das turmas no histórico.
- `grade-disponibilidade.js` controla a edição dos períodos da semana.
- `grade-png.js` desenha a imagem de exportação.
- `grade.js` coordena os planos, a busca, os cartões, o explorador e a semana.
- `grade-worker.js`: executa a busca fora da interface, exibindo até 20 opções
  com orçamento híbrido de até 3 milhões de nós e teto de 2 segundos (incluindo
  preparo, análise de conflitos, busca e classificação). Cancelar encerra o
  Worker e descarta respostas atrasadas.

Os planos ficam na chave `trajetoria-unb:grade:v1` do localStorage, enquanto
busca, unidade priorizada e filtros rápidos das turmas ficam em
`trajetoria-unb:grade:filtros-interface:v1`. Cada plano
tem semestre, disciplinas desejadas, prioridade de cada disciplina, snapshot
das turmas escolhidas e datas opcionais das aulas. Uma atualização de vagas
não muda a identidade da turma. Mudanças de professor, local ou horário podem
tornar uma escolha ausente da oferta atual: o snapshot é preservado e a
interface informa a diferença.

“Obrigatória” indica prioridade máxima ao gerar combinações daquele plano; não indica
sua classificação no currículo do curso. Turmas sem horário válido podem ser
escolhidas manualmente, com aviso, mas não entram no gerador. Turmas com faixas de
datas (`horariosPeriodos`) continuam visíveis na grade e elegíveis no gerador com
detecção de conflitos por intervalo de datas; horários restritos a datas específicas
aparecem tracejados com o intervalo no próprio bloco. O filtro `Sem conflitos`
fica disponível apenas em **Escolher turmas** (o gerador já evita choques
automaticamente), preservando a preferência salva ao trocar de modo. Em **Gerar
combinações**, `Ocultar extras` também remove as disciplinas extras da geração sem
perder a marcação `Incluir` quando desativado. O filtro de vagas exclui turmas lotadas
e vagas desconhecidas quando marcado.

Backups JSON são validados antes de substituir os planos. Há limite de 1 MB,
20 planos e 20 disciplinas por plano. A importação também entra no histórico
para permitir desfazer. Alterações salvas em outra aba do mesmo navegador atualizam os planos e reiniciam
o histórico de desfazer para evitar restaurar versões antigas. Não há sincronização entre dispositivos.

### Co-requisitos e Fazer juntas

A Grade combina os **co-requisitos oficiais do SIGAA** (lidos do campo opcional
`coRequisitos` em `componentes.json`, suportando regras mútuas, unidirecionais e
expressões com `E` e `OU`) com **vínculos manuais (`Fazer juntas`)** criados pelo botão
`Fazer juntas` nos filtros de **Gerar combinações**, ao lado de **Disponibilidade**
(úteis para pares sem cadastro de co-requisito no SIGAA, como Física 1 e Física 1
Experimental).

- **Gerar combinações:** nenhuma grade gerada inclui uma disciplina sem que seus
  co-requisitos ativos (e parceiras vinculadas em `Fazer juntas`) também entrem no mesmo
  semestre — valendo para obrigatórias em grades parciais, extras, `limiteHoras` e
  turmas fixadas com cadeado.
- **Escolher turmas:** não bloqueia a escolha da primeira turma; enquanto o co-requisito
  estiver pendente, exibe alerta acima da grade semanal e uma faixa no cartão com atalhos
  para adicionar a disciplina faltante (ou incluí-la no gerador).
- **Desbloquear por matéria:** cada cartão com co-requisito do SIGAA traz o botão
  `Desbloquear` (e `Reativar`), permitindo cursar uma disciplina isolada (por exemplo, ao
  reprovar em apenas uma das duas) sem destravar outros pares do mesmo semestre. Quando um
  par ou grupo mútuo (como `FGA0071` e `FGA0073`) estiver presente no plano, desbloquear ou
  reativar um dos cartões sincroniza o(s) parceiro(s) mútuo(s) automaticamente em um único
  passo de histórico. Em vínculos manuais, `Editar`, `Desvincular` ou a remoção da
  disciplina atualiza/desfaz o grupo.
- **Prioridade sincronizada:** alternar `Obrigatória`/`Extra` em uma disciplina ligada por
  `Fazer juntas` ou por co-requisito mútuo ativo (não desbloqueado) atualiza todas as
  parceiras do mesmo grupo em um único passo de histórico; ao criar/editar um grupo
  `Fazer juntas` ou clicar em `Reativar` em um par/grupo mútuo misturando `Obrigatória` e
  `Extra`, o grupo é igualado para `Obrigatória`.
  Co-requisitos unidirecionais, regras com `OU` com mais de uma opção no plano e
  disciplinas desbloqueadas permanecem independentes.

## Horas e horários

A carga curricular vem da consulta pública de componentes do SIGAA e fica em
`public/data/turmas/componentes.json`, separada da oferta. O comando
`uv run python scripts/scrapers/coletar_componentes.py` atualiza o cadastro.
O mesmo cadastro aparece na consulta de Turmas, dentro de cada disciplina expandida.
Ausências não recebem carga inventada. Carga de professor e quantidade de
blocos semanais não são usadas para deduzir a carga da disciplina.

Na Grade, o resumo exibe os totais em horas (`h`) — somados apenas quando
todas as disciplinas escolhidas têm carga informada — com até quatro casas
decimais. Quando um limite máximo de horas está definido no plano (de 330 a
960 h, em passos de 15 h), o resumo exibe a razão em horas (`total / limite h`),
o modo manual alerta ao ultrapassar o teto e o gerador filtra combinações para
respeitar o limite (sinalizando disciplinas sem carga publicada que não entram
na soma).

Os horários dos blocos seguem as tabelas oficiais da UnB, incluindo os turnos
matutino, vespertino e noturno. Referências:
[tabela do PPG-CDC](https://cdc.unb.br/wp-content/uploads/2024/09/OFERTA_DE_DISCIPLINAS_PPG-CDC_2024_1_-_23_de_fev.pdf)
e [salas da Prefeitura](https://prefeitura.unb.br/images/phocadownload/Contempladas.pdf).

A interface exporta a semana em imagem PNG e os planos em backup JSON.

## Ideia de longo prazo

Avaliar avisos de deslocamento entre campi quando houver dados confiáveis dos locais de aula. A unidade
de oferta sozinha não confirma o campus. Manter locais desconhecidos neutros e evitar bloqueios automáticos.

## Verificação

Execute `node scripts/benchmark-grade.mjs` para comparar o motor com ofertas reais e listas fixas de
disciplinas. Cada cenário tem um aquecimento e cinco buscas medidas, sem leitura de arquivos ou interface
no tempo medido. A tabela mostra medianas de tempo e nós, buscas com classificação confirmada e cortes
por tempo ou nós. Compare na mesma máquina, versão do Node e oferta. Os casos de estresse misturam
disciplinas de vários cursos para exercitar a busca.

`bun run test` inclui os testes puros da grade, arquivos e histórico. Os testes
Python verificam a rota e o scraper de componentes. `bun run build:verified`
verifica a página e seus recursos para a publicação estática. Testes no
navegador devem usar contexto isolado, sem tocar nos planos pessoais.
