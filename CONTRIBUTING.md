# Como contribuir

Contribuições são bem-vindas — seja com código, correção de dados, novos termos no glossário ou relatos de erro.

> **Privacidade nas issues:** nunca publique matrícula, notas, históricos pessoais ou arquivos de backup com dados
> pessoais em issues ou pull requests públicos.

## Formas rápidas de contribuir

- **Relatar erros ou sugerir melhorias:** abra uma [issue](https://github.com/diegolxxz/trajetoria-unb/issues/new/choose)
  usando o template correspondente.
- **Glossário da UnB:** novos verbetes ou correções ficam em `public/data/glossario/termos.json`. Siga o formato e as
  regras de coordenadas descritos em [docs/glossario.md](docs/glossario.md).
- **Editais e turmas:** consulte [docs/dados.md](docs/dados.md) antes de criar ou atualizar extratores em
  `scripts/scrapers/`. Cada edital possui fontes e fórmulas próprias.

## Ambiente de desenvolvimento

Instale [Python 3.14+](https://www.python.org/), [uv](https://docs.astral.sh/uv/), [Bun](https://bun.sh/) e
[Node.js 24+](https://nodejs.org/). Na raiz do repositório:

```sh
uv sync --frozen
bun install --frozen-lockfile
uv run python server/route.py
```

## Convenções do projeto

- `public/` é a raiz do site publicado e `dist/` é gerado pelo build. Preserve URLs existentes e mantenha código Python,
  testes e documentação fora de `public/`.
- Preserve `local/dados.json` e as chaves existentes do `localStorage` listadas em
  [docs/privacidade.md](docs/privacidade.md). Testes de escrita devem usar diretórios temporários; testes em navegador
  devem usar contexto isolado.
- Exiba números em pt-BR com até quatro casas decimais usando `AppUnB.numero`, mantendo a precisão original nos dados,
  cálculos, ordenação e cache.
- Mantenha estilos compartilhados em `public/css/interface.css` e a lógica comum de editais em
  `public/js/intercambio.js`.
- Para detalhes das ferramentas antes de editar, leia [docs/grade.md](docs/grade.md), [docs/ira.md](docs/ira.md),
  [docs/dados.md](docs/dados.md) e [docs/glossario.md](docs/glossario.md).

## Checklist antes de abrir um Pull Request

Execute todas as verificações na raiz do repositório e confirme que passam sem erro:

```sh
bun run format:check
bun run build:verified
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

Se alterar apenas formatação, `bun run format` e `uv run ruff format .` ajustam os arquivos automaticamente.
