const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const D = require('../public/js/explorador-dados.js');

const mapa = D.decodificarMapa(JSON.parse(fs.readFileSync('public/data/globo/mapa.json', 'utf8')));
const destinos = JSON.parse(fs.readFileSync('public/data/editais/destinos.json', 'utf8'));
const idEm = (lon, lat) => mapa.paises[D.paisEm(mapa, lon, lat) - 1]?.id ?? null;

test('mapa do globo localiza países por coordenada e deixa o oceano vazio', () => {
    assert.equal(idEm(-47.8828, -15.7939), 'BRA');
    assert.equal(idEm(-8, 39.5), 'PRT');
    assert.equal(idEm(138.5, 36.2), 'JPN');
    assert.equal(idEm(-30, 0), null);
    for (const pais of destinos.paises) assert.ok(mapa.indicePorId.has(pais.id), pais.id);
});

test('região principal ignora territórios ultramarinos no enquadramento', () => {
    const franca = D.regiaoPais(mapa, 'FRA');
    const [lon, lat] = franca.centro;
    assert.ok(lon > -5 && lon < 9 && lat > 41 && lat < 52, `${lon}, ${lat}`);
    assert.ok(franca.raio < 10);
});

test('busca prioriza países e aceita prefixos de várias palavras', () => {
    const itens = D.indiceBusca(destinos.paises);
    assert.deepEqual(D.buscar(itens, ''), []);
    const [primeiro] = D.buscar(itens, 'port');
    assert.equal(primeiro.tipo, 'pais');
    assert.equal(primeiro.nome, 'Portugal');
    assert.ok(D.buscar(itens, 'uni sev').some((item) => item.nome === 'Universidad de Sevilla'));
    assert.ok(D.buscar(itens, 'COIMBRA').some((item) => item.nome === 'Universidade de Coimbra'));
});

test('filtros restringem continente e procura, e o resumo soma o que sobrou', () => {
    const asia = D.filtrar(destinos, { continente: 'Ásia' });
    assert.ok(asia.length > 0);
    assert.ok(asia.every((pais) => pais.continente === 'Ásia'));
    const alta = D.filtrar(destinos, { procura: 'alta' });
    assert.ok(alta.every((pais) => pais.universidades.every((u) => u.opcoes >= 100)));
    const todos = D.filtrar(destinos, {});
    const resumo = D.resumo(todos);
    assert.equal(resumo.paises, todos.length);
    assert.equal(
        resumo.universidades,
        todos.reduce((soma, pais) => soma + pais.universidades.length, 0),
    );
    assert.equal(
        resumo.alocados,
        todos.reduce((soma, pais) => soma + pais.alocados, 0),
    );
});

test('gerador de destinos separa país, aplica apelidos e liga alocações às opções', async () => {
    const { separarDestino, gerarDestinos } = await import('../scripts/gerar-destinos.mjs');
    assert.deepEqual(separarDestino('Portugal / Universidade de Coimbra'), {
        pais: 'Portugal',
        universidade: 'Universidade de Coimbra',
    });
    assert.equal(separarDestino('Atlântida / Universidade Perdida'), null);
    assert.equal(
        separarDestino('França / Université Franche-Comté').universidade,
        'Université Marie & Louis Pasteur (antiga Université Franche-Comté)',
    );

    const vazio = ['', '', ''];
    const gerado = gerarDestinos(
        [{ slug: 'teste', titulo: 'Edital Teste', mobilidade: '1º semestre' }],
        [
            {
                resultados: [
                    {
                        curso: 'DIREITO',
                        opcoes: ['Espanha / Universidad de Sevilla', 'Portugal / Universidade de Coimbra', ...vazio],
                        alocacao: 'Universidad de Sevilla - Direito',
                        notaFinal: 3.5,
                    },
                    {
                        curso: 'DIREITO',
                        opcoes: ['Portugal / Universidade de Coimbra', '', ...vazio],
                        alocacao: 'Não alocado',
                        notaFinal: 2,
                    },
                    {
                        curso: 'LETRAS',
                        opcoes: ['Portugal / Universidade de Coimbra', '', ...vazio],
                        alocacao: 'Universidade Desconhecida',
                        notaFinal: 4,
                    },
                ],
            },
        ],
    );
    assert.deepEqual(gerado.editais[0], {
        slug: 'teste',
        titulo: 'Edital Teste',
        mobilidade: '1º semestre',
        temOpcoes: true,
        candidatos: 3,
        alocados: 2,
        alocadosSemDestino: 1,
    });
    assert.deepEqual(gerado.cursos, ['DIREITO', 'LETRAS']);
    const espanha = gerado.paises.find((pais) => pais.nome === 'Espanha');
    assert.equal(espanha.id, 'ESP');
    assert.deepEqual(espanha.universidades[0].editais[0], {
        slug: 'teste',
        opcoes: 1,
        primeira: 1,
        alocados: 1,
        menorNota: 3.5,
        cursos: [[0, 1, 1]],
    });
    const coimbra = gerado.paises.find((pais) => pais.nome === 'Portugal').universidades[0];
    assert.equal(coimbra.editais[0].opcoes, 3);
    assert.equal(coimbra.editais[0].primeira, 2);
    assert.equal(coimbra.editais[0].alocados, 0);
    assert.equal(coimbra.editais[0].menorNota, null);
});
