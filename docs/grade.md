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
`Tarde`, `Noite`), dias da semana e critério de ordenação (`Variedade`, `Menos dias`,
`Menos janelas`, `Mais cedo`). As sugestões respeitam os filtros escolhidos e
priorizam o maior número de obrigatórias, seguido das extras; quando nem todas as
disciplinas marcadas couberem, gera automaticamente as melhores grades parciais e
exibe em cada opção o aviso `Grade parcial` com os nomes das matérias que ficaram de
fora. As sugestões aparecem em um explorador paginado (`Opção 1 de N`) com prévia ao
vivo na grade semanal; aplicar uma opção não apaga as demais alternativas geradas.

O seletor de planos permite criar novas grades, e o menu `⋯` reúne `Renomear grade`,
`Importar JSON`, `Exportar JSON` e `Excluir grade`. `Ctrl/Cmd+Z` desfaz e
`Ctrl/Cmd+Shift+Z` ou `Ctrl/Cmd+Y` refaz. Limites de 20 disciplinas e 20 planos
continuam valendo.

As páginas `/grade/` e `/gerador-grade/` reutilizam o índice de semestres e a oferta em
`public/data/turmas/`. Não faz buscas ao SIGAA durante o uso. Uma alteração na
oferta só aparece após nova coleta e publicação do site.

O formato de backup continua na versão 1 e aceita campos opcionais nas matérias:
`ativa` (ausente equivale a true) e `permitidas` (ausente ou null equivale a todas;
uma lista não vazia guarda as identidades estáveis das turmas aceitas). Os filtros
podem ser guardados no plano em `filtros`. Backups antigos mantêm seus campos e
suas escolhas manuais.

- `grade-calculos.js`: interpreta os códigos SIGAA, identifica variantes de
  turma, detecta conflitos, avalia métricas (dias/janelas) e gera combinações.
- `grade-arquivos.js`: valida backups, mantém até 50 passos de histórico e
  exporta calendário com recorrência semanal.
- `grade.js`: busca disciplinas, controla os planos, gerencia os cartões
  recolhíveis, o explorador paginado e desenha a semana e o PNG.
- `grade-worker.js`: executa a busca fora da interface, limitada a 20 resultados
  e 25 mil tentativas. Cancelar encerra o Worker.

Os planos ficam na chave `trajetoria-unb:grade:v1` do localStorage. Cada plano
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
aparecem tracejados com o intervalo no próprio bloco (e limitados às suas datas na
exportação ICS). O filtro `Sem conflitos`
fica disponível apenas em **Escolher turmas** (o gerador já evita choques
automaticamente), preservando a preferência salva ao trocar de modo. Em **Gerar
combinações**, `Ocultar extras` também remove as disciplinas extras da geração sem
perder a marcação `Incluir` quando desativado. O filtro de vagas exclui turmas lotadas
e vagas desconhecidas quando marcado.

Backups JSON são validados antes de substituir os planos. Há limite de 1 MB,
20 planos e 20 disciplinas por plano. A importação também entra no histórico
para permitir desfazer. Não há sincronização entre dispositivos.

## Horas, créditos e calendário

A carga curricular vem da consulta pública de componentes do SIGAA e fica em
`public/data/turmas/componentes.json`, separada da oferta. O comando
`uv run python scripts/scrapers/coletar_componentes.py` atualiza o cadastro.
O mesmo cadastro aparece na consulta de Turmas, dentro de cada disciplina expandida.
Ausências não recebem carga inventada. Carga de professor e quantidade de
blocos semanais não são usadas para deduzir a carga da disciplina.

A conversão exibida é de 15 horas/aula por crédito, conforme a seção sobre
créditos nas [dúvidas frequentes do Portal SIG](https://portalsig.unb.br/duvidas-frequentes/).
Valores são mostrados com até quatro casas decimais e somados apenas quando
todas as disciplinas escolhidas têm carga informada.

Os horários dos blocos seguem as tabelas oficiais da UnB, incluindo os turnos
matutino, vespertino e noturno. Referências:
[tabela do PPG-CDC](https://cdc.unb.br/wp-content/uploads/2024/09/OFERTA_DE_DISCIPLINAS_PPG-CDC_2024_1_-_23_de_fev.pdf)
e [salas da Prefeitura](https://prefeitura.unb.br/images/phocadownload/Contempladas.pdf).

A função `GradeArquivos.calendario` (exportação ICS) permanece no módulo para
compatibilidade de formato e testes — usando o fuso `America/Sao_Paulo`, começando na
primeira ocorrência de cada dia a partir da data indicada e repetindo semanalmente até
o último dia inclusive — enquanto a interface atual prioriza a exportação em imagem PNG
e backup JSON. Blocos separados por intervalos geram eventos separados. Exige datas
reais, em ordem, a partir de 2020 e com intervalo máximo de 366 dias. Não conhece
feriados, recessos ou aulas canceladas.

## Verificação

`bun run test` inclui os testes puros da grade, arquivos e histórico. Os testes
Python verificam a rota e o scraper de componentes. `bun run build:verified`
verifica a página e seus recursos para a publicação estática. Testes no
navegador devem usar contexto isolado, sem tocar nos planos pessoais.
