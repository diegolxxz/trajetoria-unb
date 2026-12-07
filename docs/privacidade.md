# Privacidade e dados locais

Este documento detalha tecnicamente como o Trajetória UnB armazena dados no navegador, o que acontece na execução local
e quais recursos externos são carregados pelo site. O texto voltado a visitantes também fica publicado em
[`/privacidade/`](https://trajetoriaunb.vercel.app/privacidade/) (`public/privacidade/index.html`).

## Princípio geral

A versão pública do Trajetória UnB é um site estático. Não há cadastro de usuários, login do SIGAA, banco de dados
remoto para notas ou planos, anúncios, cookies de publicidade ou ferramentas de analytics.

## O que fica no navegador (`localStorage`)

Todas as preferências e dados inseridos pelo estudante ficam restritos à origem do site no navegador utilizado, sem
sincronização automática entre dispositivos:

| Chave | Conteúdo |
| --- | --- |
| `calculadora-ira-unb` | Períodos, disciplinas, créditos, menções e marcações de módulo livre da calculadora de IRA e MP (além de campos legados preservados). |
| `calculadora-unb:visualizacao-ira` | Modo de exibição da calculadora (`compacto` ou `expandido`). |
| `calculadora-unb:modo-ira` | Índices exibidos na calculadora (`completo` para IRA e MP ou `ira` para Somente IRA). |
| `calculadora-unb:perfil-intercambio:v1` | IRA, IPF e curso reutilizados nas simulações de intercâmbio, sincronizados entre abas do mesmo navegador. |
| `calculadora-unb:filtros:<slug>` | Filtros salvos individualmente em cada página de edital de intercâmbio. |
| `trajetoria-unb:grade:v1` | Planos de grade por semestre, disciplinas, turmas escolhidas, filtros, preferências do gerador e snapshots. |
| `trajetoria-unb:grade:filtros-interface:v1` | Termo de busca, unidade priorizada e filtros rápidos de turmas abertos na interface da grade. |
| `trajetoria-unb:turmas:semestre` | Último semestre escolhido na consulta de turmas. |
| `calculadora-ira-tema` | Preferência de tema (`escuro` ou `claro`). |

Backups JSON importados na grade são lidos localmente no navegador; arquivos JSON e imagens PNG exportados são gravados
diretamente no aparelho do usuário, sem envio a servidor.

### Cache offline (`Cache Storage` / Service Worker)

Na versão pública em HTTPS, o site registra um Service Worker que armazena localmente no navegador as páginas,
estilos, scripts e arquivos JSON públicos (turmas, editais e glossário) para carregamento rápido e funcionamento
offline, inclusive quando instalado como aplicativo (PWA). O cache contém somente arquivos estáticos públicos do
próprio site — nenhum dado digitado pelo estudante é enviado para fora do navegador — e pode ser removido a qualquer
momento limpando os dados do site nas configurações do navegador.

## Servidor local (`local/dados.json`)

Ao rodar `uv run python server/route.py` no próprio computador, a página `/ira/` sincroniza o histórico da calculadora
com `local/dados.json` pelos endpoints locais `/load` e `/save`.

- O diretório `local/` está listado no `.gitignore` e não entra em builds ou commits.
- O servidor não expõe `local/dados.json` nem arquivos privados por rotas estáticas (verificado em
  `tests/test_estrutura.py`).
- Apagar os dados do navegador não apaga `local/dados.json`; o arquivo deve ser removido manualmente se desejado.

## Hospedagem, recursos externos e dados públicos

- **Hospedagem (Vercel):** entrega os arquivos estáticos de `dist/` e trata logs técnicos padrão de conexão HTTP, sem
  acesso aos dados salvos no `localStorage`.
- **Estilos e scripts locais:** todos os arquivos CSS e JS (incluindo o Bootstrap 5.3.3) são servidos diretamente pelo
  próprio site, sem CDNs externos.
- **Links externos:** links para GitHub, UnB, INT, SEI, SIGAA, Google Maps, Apple Maps e Waze levam a serviços de
  terceiros. No glossário, os links de mapas usam apenas coordenadas ou endereços cadastrados no catálogo, sem pedir a
  geolocalização do navegador.
- **Dados públicos da UnB:** editais de intercâmbio, turmas e carga curricular vêm de documentos públicos da INT, do SEI
  e do SIGAA, registrados em [docs/dados.md](dados.md).

## Backup, exclusão e pedidos sobre registros

- **Backup e exclusão:** na grade, use `Exportar JSON` antes de limpar os dados do navegador. Para apagar tudo do site,
  limpe os dados armazenados para `trajetoriaunb.vercel.app` nas configurações de privacidade do navegador (e remova
  `local/dados.json`, caso utilize o servidor local).
- **Pedidos sobre registros públicos:** correções, anonimização ou remoção de registros vindos de fontes públicas podem
  ser solicitados pelas [issues](https://github.com/diegolxxz/trajetoria-unb/issues) sem expor matrícula, notas ou
  documentos pessoais em público — abra um pedido genérico solicitando contato reservado.
