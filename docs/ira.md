# Calculadora de IRA e MP

A página `/ira/` calcula o Índice de Rendimento Acadêmico (IRA), a Média Ponderada (MP) e as horas aprovadas a partir
das disciplinas informadas por semestre. O cálculo roda integralmente no navegador, sem necessidade de conta.

## Fórmulas e regras

Os cálculos puros ficam em `public/js/calculos.js` (`CalculosUnB.historico`).

| Menção | Valor numérico | Conta nas horas aprovadas |
| --- | --- | --- |
| `SS` | 5 | Sim |
| `MS` | 4 | Sim |
| `MM` | 3 | Sim |
| `MI` | 2 | Não |
| `II` | 1 | Não |
| `SR` | 0 | Não |

Os créditos selecionáveis são `1, 2, 3, 4, 5, 6, 8, 10` e `12`, além da opção **Outro** (que aceita um número inteiro de
créditos ou horas no formato `XXh` desde que múltiplas de 15), com equivalência de **15 horas/aula por crédito**.

- **IRA:** média ponderada de `créditos × menção × pesoPeriodo`, onde `pesoPeriodo = min(semestre, 6)` (peso 1 no 1º
  semestre, subindo até o teto de 6 a partir do 6º semestre). Disciplinas marcadas como **Módulo Livre** entram no IRA.
- **MP:** média ponderada de `créditos × menção`, sem peso crescente por semestre. Inclui `SR` e exclui disciplinas
  marcadas como **Módulo Livre**.
- **Horas aprovadas:** soma `créditos × 15` apenas para disciplinas completas com menção `MM`, `MS` ou `SS`.

Linhas incompletas (sem créditos ou sem menção selecionados) são ignoradas nos cálculos. Quando ainda não há disciplinas
válidas, a interface exibe `—` em vez de zero. Cada semestre também mostra o acumulado parcial de IRA e MP até aquele
período.

## Interface e precisão

- Os números exibidos usam formato pt-BR com até quatro casas decimais (`AppUnB.numero`), preservando a precisão
  original nos cálculos.
- O campo de nome da disciplina é opcional. A partir de 3 caracteres, `public/js/sugestoes-disciplinas.js` sugere
  disciplinas a partir do semestre regular mais recente publicado em `public/data/turmas/` (combinado com períodos
  especiais mais novos, como verão, quando publicados).
- A calculadora oferece alternância entre **IRA e MP** e **Somente IRA** (`calculadora-unb:modo-ira`, preservando as
  marcações de módulo livre ao alternar) e entre visualização **Resumido** (padrão) e **Expandido**
  (`calculadora-unb:visualizacao-ira`).
- Ao remover uma disciplina, um aviso permite desfazer a última exclusão (inclusive quando a última linha do histórico é
  removida).

## Armazenamento e sincronização local

O histórico fica salvo em `localStorage` na chave `calculadora-ira-unb`, estruturado por número do período (`"1"`,
`"2"`, ...) com entradas no formato `[nome, indiceCredito, indiceMencao, moduloLivre]`. A leitura mantém compatibilidade
com formatos antigos de 2 ou 3 elementos e preserva campos legados (`intercambio`, `horasCurso`) quando presentes.

Na versão publicada na Vercel, os dados permanecem exclusivamente no navegador. Quando o site é servido localmente por
`server/route.py`, o servidor injeta `<meta name="sincronizar-arquivo" content="true">` em `/ira/`: a página lê o
histórico inicial de `GET /load` e envia atualizações via `POST /save`, gravadas atomicamente em `local/dados.json`.

## Verificação

Os cálculos de IRA, MP, módulo livre e horas aprovadas são cobertos por `tests/calculos.test.cjs` e
`tests/ira-interface.test.cjs` (executados via `bun run test`). A persistência em `local/dados.json` e o isolamento da
rota são testados em `tests/test_estrutura.py` e `tests/test_rotas.py` (`uv run pytest`).

## Ideias futuras

- **Sincronização opcional entre IRA e Intercâmbio:** reaproveitamento sob demanda do IRA calculado para o perfil de
  simulação dos editais (mantido desativado por enquanto para manter as duas ferramentas independentes).
- **Salvamento/backup geral:** exportar e importar em um único arquivo (JSON ou formato equivalente) os dados salvos no
  navegador entre ferramentas (IRA, planos da Grade e perfil/filtros de Intercâmbio).
