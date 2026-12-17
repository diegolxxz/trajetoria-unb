![Trajetória UnB — Sua graduação em um só lugar](docs/assets/banner.png)

O Trajetória UnB é open-source e reúne ferramentas para acompanhar a graduação na Universidade de Brasília: montador e
gerador de grade, consulta de turmas, calculadora de IRA e média ponderada (MP), simuladores de editais de intercâmbio e
glossário da UnB. Funciona em computador e celular, sem precisar criar conta — pode ser instalado como PWA para uso
offline, com histórico e grades salvos apenas no seu navegador.

> O Trajetória UnB é independente e não possui vínculo oficial com a UnB ou com o SIGAA.

[Acessar o Trajetória UnB](https://trajetoriaunb.vercel.app/) ·
[Grade](https://trajetoriaunb.vercel.app/grade/) ·
[Turmas](https://trajetoriaunb.vercel.app/turmas/) ·
[IRA e MP](https://trajetoriaunb.vercel.app/ira/) ·
[Intercâmbio](https://trajetoriaunb.vercel.app/intercambio/) ·
[Glossário](https://trajetoriaunb.vercel.app/glossario/)

## Funcionalidades

- **Grade:** montar a semana escolhendo turmas uma a uma ou gerar combinações sem conflitos a partir da oferta do
  semestre. Permite marcar disciplinas obrigatórias e extras, aplicar co-requisitos oficiais do SIGAA (com desbloqueio
  por matéria) ou vínculos manuais (**Fazer juntas**), priorizar uma unidade de oferta, filtrar turnos e docentes e ver
  grades parciais com aviso quando nem tudo couber. Também guarda planos por semestre, aceita desfazer e refazer,
  importa e exporta planos em JSON e baixa a grade em imagem PNG.
- **Turmas:** procurar disciplinas por nome, código, docente ou unidade e conferir horários, locais, vagas e carga
  curricular (horas e créditos publicados no SIGAA).
- **IRA e MP:** calcular o IRA e a média ponderada a partir das disciplinas cursadas e acompanhar todos os períodos em
  uma mesma página.
- **Intercâmbio:** consultar editais publicados, filtrar cursos e resultados, comparar seleções e simular sua nota com
  base no IRA, no IPF e nas regras de cada edital.
- **Glossário:** consultar siglas, termos acadêmicos e siglas de locais usados no dia a dia da UnB.

## Privacidade e dados

O site não exige cadastro nem envia seus dados acadêmicos para um servidor externo. [Saiba mais](docs/privacidade.md)

| O quê | Onde fica |
| --- | --- |
| Histórico do IRA e MP | Apenas no seu navegador (`localStorage`); ao rodar o servidor local, uma cópia também é guardada em `local/dados.json`. |
| Planos de grade | Apenas no seu navegador, com exportação e importação manual em JSON e imagem PNG. |
| Perfil e filtros de intercâmbio | Apenas no seu navegador (IRA, IPF, curso e filtros salvos por edital). |
| Preferências de interface | Apenas no seu navegador (tema, semestre da consulta de turmas, visualização e modo da calculadora). |
| Turmas, carga curricular e editais | Arquivos estáticos públicos gerados a partir do SIGAA e de documentos oficiais da UnB. |

## Estrutura do projeto

```text
public/       site estático publicado (páginas, estilos, scripts e dados)
server/       servidor local em Python (Bottle)
scripts/      build, verificações e scrapers do SIGAA e de editais
config/       configuração do semestre de coleta
docs/         documentação das ferramentas, dados e privacidade
tests/        testes automatizados em Node e pytest
```

## Executar localmente

Instale [Python 3.14+](https://www.python.org/) e [uv](https://docs.astral.sh/uv/) (e [Bun](https://bun.sh/) com
[Node.js 24+](https://nodejs.org/) para testes e build). Execute os comandos na raiz do repositório:

```sh
uv sync --frozen
uv run python server/route.py
```

Abra o endereço exibido no terminal (`Ctrl+C` para encerrar).

### Testes

```sh
bun install --frozen-lockfile
bun run format:check
bun run build:verified
```

```sh
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

### Atualizar dados

Ajuste o semestre em `config/coleta.json` quando necessário e rode os scrapers conforme o tipo de dado (detalhes em
[docs/dados.md](docs/dados.md)):

```sh
# Turmas do SIGAA (na rotina do mesmo semestre, basta o último comando)
uv run python scripts/scrapers/coletar_classroom_code_units.py
uv run python scripts/scrapers/coletar_unidades.py
uv run python scripts/scrapers/coletar_turmas.py turmas

# Carga curricular (opcional: adicione --nivel L para especialização)
uv run python scripts/scrapers/coletar_componentes.py
# Co-requisitos do SIGAA em todos os semestres publicados (menos frequente)
uv run python scripts/scrapers/coletar_componentes.py --corequisitos --todos

# Edital de intercâmbio (exemplo)
uv run python scripts/scrapers/extrair_edital_7_2026.py
```

## Documentação

- [docs/grade.md](docs/grade.md) — regras do montador, gerador de combinações, planos e exportações.
- [docs/ira.md](docs/ira.md) — fórmulas de IRA, MP, horas aprovadas e sincronização local.
- [docs/dados.md](docs/dados.md) — fontes, fórmulas por edital e coleta de turmas do SIGAA.
- [docs/privacidade.md](docs/privacidade.md) — chaves salvas no navegador, recursos externos e exclusão de dados.
- [docs/glossario.md](docs/glossario.md) — formato dos dados e campos de localização do glossário.
- [docs/landing.md](docs/landing.md) — estrutura da página inicial.

## Contribuir e licença

Veja [CONTRIBUTING.md](CONTRIBUTING.md) para convenções e checklist de validação, ou envie relatos de erro e sugestões
pelas [issues](https://github.com/diegolxxz/trajetoria-unb/issues).

Distribuído sob a licença [MIT](LICENSE).
