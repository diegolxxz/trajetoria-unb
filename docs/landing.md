# Página inicial: explorador de destinos

A home é um explorador dos destinos de intercâmbio. Um globo de pontos ocupa a
tela, os países com universidades nos editais ficam em destaque e cada um tem
um pin que acompanha a rotação. A busca encontra países e universidades e leva
o globo até o país escolhido.

## Modos

| Modo | O que aparece |
| --- | --- |
| Início | Título, busca central, filtros, visão geral e avisos. O globo gira devagar e reage ao ponteiro. |
| Mapa | A busca sobe para o topo; arrastar, roda do mouse, pinça e os botões +/− movem o globo. |
| País | Trilha “Início > Mapa > País”, país em destaque com pontos extras ao redor e painel com as universidades. |

`?pais=<slug>` abre um país diretamente e entra no histórico do navegador.
Escape volta um nível. O cursor mostra o nome do país sob o ponteiro e, até o
primeiro arraste, um aviso de como navegar.

## Dados

- `data/globo/mapa.json`: raster 2048×1024 dos países (RLE em base64), gerado
  por `scripts/gerar_globo.py` a partir do Natural Earth 1:50m v5.1.2 (domínio
  público). O SHA-256 da fonte é conferido antes de gerar.
- `data/editais/destinos.json`: países, universidades, opções, primeira opção,
  alocados e menor nota alocada por edital e curso, gerado por
  `scripts/gerar-destinos.mjs`. A verificação do site falha se estiver
  desatualizado.

O mapa é uma visão abstrata para localizar universidades e não representa
fronteiras internacionais. As alocações são ligadas às universidades pelo nome;
as que não casam ficam em `alocadosSemDestino` e não entram nos totais do globo.

## Implementação

- `globo.js`: WebGL1 sem dependências, com alternativa em canvas 2D. Desenha
  pontos, contorno, halo, arcos a partir de Brasília e a câmera com voo e inércia.
- `explorador-dados.js`: decodifica o mapa, amostra pontos, recorta a região
  principal de cada país (sem territórios ultramarinos), filtra e indexa a busca.
- `explorador.js`: modos, busca em combobox, filtros, pins, painel, cursor e
  carregamento.
- `som.js`: som sintetizado com Web Audio, desligado por padrão
  (`trajetoria-explorador:som`).
- `instalar.js`: botão de instalação do app.
- `explorador.css`: tema escuro da home e das páginas de intercâmbio. As fontes
  Google Sans Flex e Google Sans Code (OFL) ficam em `public/fonts/`.

Com movimento reduzido, o globo não gira sozinho, o voo é curto e sem salto, e as
entradas aparecem prontas. A lista de editais continua acessível sem
JavaScript pelo link em `<noscript>`.
