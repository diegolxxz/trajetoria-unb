# Apresentação da página inicial

A abertura mantém o nó de partículas e os acessos diretos às ferramentas.
As seções seguem a rolagem vertical da página. Na abertura, o nó vira um
portal no fundo enquanto o conteúdo se desloca. Os textos e as prévias começam
a se animar quando chegam perto do centro da tela. A altura de cada seção
acompanha o conteúdo.

## Sequência

| Trecho | O que o scroll mostra |
| --- | --- |
| Abertura e portal | A assinatura original se aproxima e abre a passagem. |
| Turmas e grade | Um recorte circular revela a prévia, e os blocos dispersos se organizam em uma semana ilustrativa. |
| IRA e MP | A troca de MM por MS em uma disciplina altera a média do exemplo de 4,2 para 4,4. |
| Intercâmbio | IRA e IPF encontram a referência do curso e revelam a nota simulada. |
| Glossário | Os verbetes entram na prévia, seguidos pelas dúvidas e pelos acessos finais. |

As composições variam: grade à direita, exemplo de médias à esquerda e
simulação de intercâmbio centralizada em uma faixa mais ampla. No celular, texto,
benefícios e demonstração ficam empilhados. Cada prévia leva cerca de um segundo
para mostrar o resultado, mesmo quando a rolagem para. O efeito pode se repetir
quando a prévia sai da tela e volta ao centro.

Os exemplos são ilustrativos e estão identificados no HTML. Não representam
oferta de disciplinas, histórico do visitante ou candidatos publicados.
Os valores de médias e nota usam `CalculosUnB` e `AppUnB.numero`; não leem nem
gravam o perfil ou histórico. O exemplo independente de intercâmbio usa IRA
4,2, IPF 65%, média 4,0 e desvio 0,8 na fórmula padronizada, resultando em 1,55.
Os editais reais continuam com suas próprias regras.

## Implementação

- `landing-timeline.js`: calcula o estado do fundo pela posição na tela e o
  estado das cenas pelo tempo decorrido desde o início da animação.
- `landing.js`: verifica quando cada elemento chega ao centro, atualiza as
  cenas em animação e desenha as partículas enquanto o fundo está visível.
  A resolução do canvas e o número de partículas são limitados.
- `landing.css`: mantém as composições responsivas e aplica efeitos de
  opacidade, transformação e recorte.

As seções seguem a ordem do documento para rolagem e navegação por teclado e
podem ser abertas diretamente pelas âncoras. Com movimento reduzido, a abertura
fica estática e os exemplos aparecem concluídos. As âncoras e os exemplos
concluídos também funcionam sem JavaScript. Sem WebGL, uma órbita CSS
acompanha a abertura.

## Referência observada

Referência: https://emotion-agency.com/, observada em 29/10/2026 com REA 6.7.0.
A captura selecionou “Enter without audio” e avançou dez vezes com PageDown.
Evidência: `ev_c9065017a6b103b5f26411d56ce653630e90e0423943e871c420c10b63d2b00d`.
Capturas locais ficam em `.playwright-mcp/`, fora da publicação.

Observado: cenário contínuo, câmera e partículas mudando com o avanço,
títulos trocados na cena e navegação estável. A evidência não identifica
bibliotecas ou shaders. A implementação do Trajetória usa conteúdo e código
próprios; nenhum modelo, imagem ou código foi copiado da referência.
