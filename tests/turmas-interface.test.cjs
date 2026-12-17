const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');

test('consulta mostra carga curricular por disciplina sem usar horas do professor ou do horário', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const dados = {
        'index.json': {
            semestres: [{ semestre: '2026.2', arquivo: '2026-2.json', atualizadoEm: '2026-10-20T00:00:00Z' }],
        },
        'unidades.json': { unidades: {} },
        'componentes.json': { componentes: { MAT0026: { nome: 'CÁLCULO 2', cargaHoraria: 90 } } },
        '2026-2.json': {
            disciplinas: ['MAT0026', 'FAV0013'].map((codigo) => ({
                codigo,
                nome: codigo,
                turmas: [
                    {
                        numero: '01',
                        professores: ['ANA'],
                        horarios: ['24M12'],
                        local: 'ICC',
                        vagas: 10,
                        matriculados: 5,
                        unidades: [],
                    },
                ],
            })),
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: { getItem: () => null },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));
    const cargas = document.querySelectorAll('.turma-materia-carga');
    assert.equal(cargas[0]?.textContent, '90 h · 6 créditos');
    assert.equal(cargas[1]?.textContent, 'Carga horária curricular não informada');
    assert.equal(document.querySelectorAll('.turma-oferta').length, 2);
    const busca = document.getElementById('buscaTurmas');
    busca.value = 'MAT0026';
    busca.dispatchEvent(new Event('input'));
    document.querySelector('.turma-materia').open = true;
    busca.dispatchEvent(new Event('change'));
    assert.equal(document.querySelector('.turma-materia').open, true);
});

async function seletorTurmas(semestres, storage = new Map(), semestrePrincipal) {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    // Linkedom exposes select.value without a setter; emulate browser selection.
    for (const select of document.querySelectorAll('select')) {
        let value;
        Object.defineProperty(select, 'value', {
            configurable: true,
            get: () => value ?? select.options[0]?.value ?? '',
            set: (next) => {
                value = next;
            },
        });
    }
    const requisicoes = [];
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
        },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => {
            requisicoes.push(url.pathname);
            return {
                ok: true,
                json: async () =>
                    url.pathname.endsWith('index.json')
                        ? { semestres, semestrePrincipal }
                        : { unidades: {}, componentes: {}, disciplinas: [] },
            };
        },
    });
    for (const file of ['common.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));
    return { document, Event, requisicoes, storage };
}

test('Turmas filters catalog and rejects invalid changes', async () => {
    const { document, Event, requisicoes } = await seletorTurmas([
        null,
        {},
        { semestre: null, arquivo: null },
        { semestre: '2026.5', arquivo: 'bad.json' },
        { semestre: '2026.1', arquivo: '../bad.json' },
        { semestre: '2026.1', arquivo: 'bad.json?x' },
        { semestre: '2026.4', arquivo: '2026-4.json' },
        { semestre: '2026.2', arquivo: '2026-2.json' },
        { semestre: '2027.1', arquivo: '2027-1.json' },
    ]);
    const select = document.getElementById('semestreTurmas');
    assert.deepEqual(
        [...select.options].map((o) => o.value),
        ['2026-4.json', '2026-2.json', '2027-1.json'],
    );
    assert.deepEqual(
        [...select.options].map((o) => o.textContent),
        ['2026.4', '2026.2', '2027.1'],
    );
    const total = requisicoes.length;
    for (const valor of ['', 'null', 'missing.json']) {
        select.value = valor;
        select.dispatchEvent(new Event('change'));
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(select.value, '2026-4.json');
        assert.equal(requisicoes.length, total);
    }
    select.value = '2026-2.json';
    select.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(select.value, '2026-2.json');
    assert.ok(requisicoes.at(-1).endsWith('/2026-2.json'));
});

test('Turmas disables selection without valid entries', async () => {
    const { document, requisicoes } = await seletorTurmas([null, { semestre: '2026.2', arquivo: null }]);
    assert.equal(document.getElementById('semestreTurmas').disabled, true);
    assert.equal(document.getElementById('semestreTurmas').options.length, 0);
    assert.equal(requisicoes.length, 3);
});

test('Turmas abre o semestre principal quando a preferência salva está ausente', async () => {
    const { document, requisicoes } = await seletorTurmas(
        [
            { semestre: '2027.1', arquivo: '2027-1.json' },
            { semestre: '2026.4', arquivo: '2026-4.json' },
        ],
        undefined,
        '2026.4',
    );
    assert.equal(document.getElementById('semestreTurmas').value, '2026-4.json');
    assert.ok(requisicoes.at(-1).endsWith('/2026-4.json'));
});

test('Turmas mantém o semestre escolhido após recarregar e cai para o primeiro quando indisponível', async () => {
    const semestres = [
        { semestre: '2026.4', arquivo: '2026-4.json' },
        { semestre: '2026.2', arquivo: '2026-2.json' },
    ];
    const storage = new Map();

    // Primeiro acesso sem preferência salva abre o primeiro semestre sem gravar no localStorage
    const primeira = await seletorTurmas(semestres, storage);
    const selectInicial = primeira.document.getElementById('semestreTurmas');
    assert.equal(selectInicial.value, '2026-4.json');
    assert.equal(storage.has('trajetoria-unb:turmas:semestre'), false);

    // Trocar para 2026.2 salva a preferência e recarregar mantém 2026.2 sem buscar 2026-4.json
    selectInicial.value = '2026-2.json';
    selectInicial.dispatchEvent(new primeira.Event('change'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(JSON.parse(storage.get('trajetoria-unb:turmas:semestre')), '2026.2');

    // Mudança inválida não sobrescreve a preferência salva
    selectInicial.value = 'invalido.json';
    selectInicial.dispatchEvent(new primeira.Event('change'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(JSON.parse(storage.get('trajetoria-unb:turmas:semestre')), '2026.2');

    const recarregada = await seletorTurmas(semestres, storage);
    assert.equal(recarregada.document.getElementById('semestreTurmas').value, '2026-2.json');
    assert.ok(recarregada.requisicoes.some((p) => p.endsWith('/2026-2.json')));
    assert.ok(!recarregada.requisicoes.some((p) => p.endsWith('/2026-4.json')));

    // Preferência de semestre ausente no catálogo ou inválida cai para o primeiro disponível
    storage.set('trajetoria-unb:turmas:semestre', JSON.stringify('2025.1'));
    const ausente = await seletorTurmas(semestres, storage);
    assert.equal(ausente.document.getElementById('semestreTurmas').value, '2026-4.json');

    storage.set('trajetoria-unb:turmas:semestre', '{invalido');
    const corrompida = await seletorTurmas(semestres, storage);
    assert.equal(corrompida.document.getElementById('semestreTurmas').value, '2026-4.json');
});

test('filtro de departamentos ignora acentos, aceita siglas/abreviações e permite selecionar sugestão', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const dados = {
        'index.json': {
            semestres: [{ semestre: '2026.2', arquivo: '2026-2.json', atualizadoEm: '2026-10-20T00:00:00Z' }],
        },
        'unidades.json': {
            unidades: {
                508: 'DEPTO CIÊNCIAS DA COMPUTAÇÃO - BRASÍLIA',
                518: 'DEPARTAMENTO DE MATEMÁTICA - BRASÍLIA',
                524: 'INSTITUTO DE FÍSICA - BRASÍLIA',
                393: 'FACULDADE DE EDUCAÇÃO FÍSICA - BRASÍLIA',
                424: 'DEPTO NUTRICAO - BRASÍLIA',
                760: 'DEPTO ENGENHARIA DE PRODUCAO - BRASÍLIA',
                672: 'CAMPUS UNB CEILÂNDIA: FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM SAÚDE - BRASÍLIA',
            },
        },
        'componentes.json': { componentes: {} },
        '2026-2.json': {
            disciplinas: [
                {
                    codigo: 'CIC0004',
                    nome: 'ALGORITMOS',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['A'],
                            horarios: ['24M12'],
                            local: 'CIC',
                            vagas: 40,
                            matriculados: 10,
                            unidades: ['508'],
                        },
                    ],
                },
                {
                    codigo: 'MAT0025',
                    nome: 'CÁLCULO 1',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['B'],
                            horarios: ['24M34'],
                            local: 'ICC',
                            vagas: 60,
                            matriculados: 20,
                            unidades: ['518'],
                        },
                    ],
                },
                {
                    codigo: 'IFD0171',
                    nome: 'FÍSICA 1',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['C'],
                            horarios: ['35M12'],
                            local: 'IF',
                            vagas: 50,
                            matriculados: 15,
                            unidades: ['524'],
                        },
                    ],
                },
                {
                    codigo: 'FEF0001',
                    nome: 'ATIVIDADE FÍSICA',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['D'],
                            horarios: ['35T12'],
                            local: 'FEF',
                            vagas: 30,
                            matriculados: 5,
                            unidades: ['393'],
                        },
                    ],
                },
                {
                    codigo: 'NUT0010',
                    nome: 'NUTRIÇÃO BÁSICA',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['E'],
                            horarios: ['24T12'],
                            local: 'FS',
                            vagas: 30,
                            matriculados: 5,
                            unidades: ['424'],
                        },
                    ],
                },
                {
                    codigo: 'EPR0001',
                    nome: 'INTRODUÇÃO À ENGENHARIA DE PRODUÇÃO',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['F'],
                            horarios: ['35T34'],
                            local: 'FT',
                            vagas: 40,
                            matriculados: 5,
                            unidades: ['760'],
                        },
                    ],
                },
                {
                    codigo: 'FCE0001',
                    nome: 'SAÚDE COLETIVA',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['G'],
                            horarios: ['24M12'],
                            local: 'UAC',
                            vagas: 40,
                            matriculados: 10,
                            unidades: ['672'],
                        },
                        {
                            numero: '02',
                            professores: ['G'],
                            horarios: ['24M34'],
                            local: 'UAC',
                            vagas: 40,
                            matriculados: 10,
                            unidades: ['672'],
                        },
                    ],
                },
                {
                    codigo: 'FCT0001',
                    nome: 'BIOESTATÍSTICA',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['H'],
                            horarios: ['35M12'],
                            local: 'UAC',
                            vagas: 40,
                            matriculados: 10,
                            unidades: ['672'],
                        },
                    ],
                },
                {
                    codigo: 'FCTS001',
                    nome: 'TERAPIA OCUPACIONAL',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['I'],
                            horarios: ['35T12'],
                            local: 'UAC',
                            vagas: 40,
                            matriculados: 10,
                            unidades: ['672'],
                        },
                    ],
                },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: { getItem: () => null },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));

    const input = document.getElementById('departamentoTurmas');
    const lista = document.getElementById('listaDepartamentosTurmas');
    const limpar = document.getElementById('limparDepartamentoTurmas');
    const codigosVisiveis = () => [...document.querySelectorAll('.turma-materia-codigo')].map((el) => el.textContent);

    // Sem acento encontra departamento com acento na lista de sugestões e nos resultados
    input.value = 'matematica';
    input.dispatchEvent(new Event('input'));
    assert.equal(lista.hidden, false);
    assert.equal(lista.querySelectorAll('.turmas-sugestao').length, 1);
    assert.match(lista.textContent, /MATEMÁTICA/);
    assert.deepEqual(codigosVisiveis(), ['MAT0025']);
    assert.equal(limpar.hidden, false);

    // Com acento encontra departamento sem acento no SIGAA
    input.value = 'nutrição';
    input.dispatchEvent(new Event('input'));
    assert.deepEqual(codigosVisiveis(), ['NUT0010']);

    // Sigla de prefixo (CIC) encontra Departamento de Computação
    input.value = 'cic';
    input.dispatchEvent(new Event('input'));
    assert.deepEqual(codigosVisiveis(), ['CIC0004']);

    // Múltiplas palavras sem preposição e sem acento + expansão de depto -> departamento
    input.value = 'departamento computacao';
    input.dispatchEvent(new Event('input'));
    assert.deepEqual(codigosVisiveis(), ['CIC0004']);

    input.value = 'engenharia producao';
    input.dispatchEvent(new Event('input'));
    assert.deepEqual(codigosVisiveis(), ['EPR0001']);

    // Selecionar uma sugestão específica restringe exatamente àquela unidade
    input.value = 'fisica';
    input.dispatchEvent(new Event('input'));
    assert.equal(codigosVisiveis().length, 2);
    const opcaoIf = [...lista.querySelectorAll('.turmas-sugestao')].find((el) =>
        el.textContent.includes('INSTITUTO DE FÍSICA'),
    );
    assert.ok(opcaoIf);
    opcaoIf.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(lista.hidden, true);
    assert.deepEqual(codigosVisiveis(), ['IFD0171']);

    // Ceilândia exibe FCTS no distintivo junto com FCE e FCT e responde à busca por fcts
    input.value = 'fcts';
    input.dispatchEvent(new Event('input'));
    assert.deepEqual(codigosVisiveis(), ['FCE0001', 'FCT0001', 'FCTS001']);
    assert.match(lista.querySelector('.turmas-sugestao-sigla').textContent, /FCE · FCT · FCTS/);

    // Botão limpar restaura todas as disciplinas
    limpar.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(input.value, '');
    assert.equal(limpar.hidden, true);
    assert.equal(codigosVisiveis().length, 9);
});

test('consulta exibe datas por bloco e sinaliza horarios que variam por semana', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const dados = {
        'index.json': {
            semestres: [{ semestre: '2026.4', arquivo: '2026-4.json', atualizadoEm: '2026-12-02T00:00:00Z' }],
        },
        'unidades.json': { unidades: { 650: 'CEAM' } },
        'componentes.json': { componentes: {} },
        '2026-4.json': {
            disciplinas: [
                {
                    codigo: 'CEM0142',
                    nome: 'FUTMANOBOL',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['PROF A'],
                            horarios: ['2T56', '7N12'],
                            horariosPeriodos: [
                                { horarios: ['2T56'], inicio: '2027-01-11', fim: '2027-02-12' },
                                { horarios: ['2T56', '7N12'], inicio: '2027-02-13', fim: '2027-02-17' },
                            ],
                            local: 'A definir',
                            vagas: 75,
                            matriculados: 0,
                            unidades: ['650'],
                        },
                    ],
                },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: { getItem: () => null },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));

    const textoHorario = document.querySelector('.turma-oferta-horario')?.textContent;
    assert.match(textoHorario, /^Varia por semana:/);
    assert.match(textoHorario, /11\/01\/2027–12\/02\/2027/);
    assert.match(textoHorario, /13\/02\/2027–17\/02\/2027/);
});

test('botão +/× adiciona e remove turma na grade do semestre selecionado em Turmas', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const storage = new Map();
    const planoOutroSemestre = {
        id: 'plano-verao',
        nome: 'Verão',
        semestre: '2026.4',
        disciplinas: [{ codigo: 'CIC0004', obrigatoria: true }],
        selecionadas: [],
        inicio: '',
        fim: '',
    };
    storage.set(
        'trajetoria-unb:grade:v1',
        JSON.stringify({ versao: 1, ativo: 'plano-verao', planos: [planoOutroSemestre] }),
    );
    const dados = {
        'index.json': {
            semestres: [
                { semestre: '2027.1', arquivo: '2027-1.json', atualizadoEm: '2026-12-08T00:00:00Z' },
                { semestre: '2026.4', arquivo: '2026-4.json', atualizadoEm: '2026-12-08T00:00:00Z' },
            ],
        },
        'unidades.json': { unidades: { 508: 'DEPTO ADMINISTRAÇÃO' } },
        'componentes.json': { componentes: { ADM0021: { nome: 'SOCIOLOGIA', cargaHoraria: 60 } } },
        '2027-1.json': {
            disciplinas: [
                {
                    codigo: 'ADM0021',
                    nome: 'SOCIOLOGIA APLICADA À ADMINISTRAÇÃO',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['PEDRO ROBSON PEREIRA NEIVA'],
                            horarios: ['35N34'],
                            local: 'A definir',
                            vagas: 50,
                            matriculados: 0,
                            unidades: ['508'],
                        },
                        {
                            numero: '02',
                            professores: ['PEDRO ROBSON PEREIRA NEIVA'],
                            horarios: ['35N12'],
                            local: 'PAT AT 100',
                            vagas: 50,
                            matriculados: 50,
                            unidades: ['508'],
                        },
                    ],
                },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
        },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-horarios.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(document.querySelector('.turmas-ofertas-cabecalho'), null);
    const horarios = [...document.querySelectorAll('.turma-oferta-horario')].map((el) => el.textContent);
    assert.deepEqual(horarios, ['35N34', '35N12']);
    const vagas = [...document.querySelectorAll('.turma-oferta-vagas')].map((el) => el.textContent);
    assert.deepEqual(vagas, ['0 / 50', '50 / 50']);

    const [btn1, btn2] = document.querySelectorAll('.turma-oferta-botao');
    assert.equal(btn1.classList.contains('turma-oferta-adicionada'), false);
    assert.equal(btn1.getAttribute('aria-label'), 'Adicionar turma 01 de ADM0021 à grade');

    // Adicionar turma 01 cria plano para 2027.1 sem alterar o plano ativo de 2026.4
    btn1.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(btn1.classList.contains('turma-oferta-adicionada'), true);
    assert.equal(btn1.getAttribute('aria-label'), 'Remover turma 01 de ADM0021 da grade');
    let salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(salvo.ativo, 'plano-verao');
    assert.equal(salvo.planos.length, 2);
    const plano2027 = salvo.planos.find((p) => p.semestre === '2027.1');
    assert.equal(plano2027.disciplinas.length, 1);
    assert.equal(plano2027.selecionadas[0].turma.numero, '01');
    assert.equal(salvo.planos.find((p) => p.id === 'plano-verao').selecionadas.length, 0);

    // Clicar em + na turma 02 substitui a turma selecionada da mesma disciplina
    btn2.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(btn1.classList.contains('turma-oferta-adicionada'), false);
    assert.equal(btn2.classList.contains('turma-oferta-adicionada'), true);
    salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(salvo.planos.find((p) => p.semestre === '2027.1').selecionadas[0].turma.numero, '02');

    // Clicar em × na turma 02 remove a seleção e a disciplina sem restrições customizadas
    btn2.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(btn2.classList.contains('turma-oferta-adicionada'), false);
    salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(salvo.planos.find((p) => p.semestre === '2027.1').selecionadas.length, 0);
    assert.equal(salvo.planos.find((p) => p.semestre === '2027.1').disciplinas.length, 0);
});

test('Turmas preserva dados corrompidos de grade sem sobrescrever localStorage', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const storage = new Map([['trajetoria-unb:grade:v1', '{corrompido']]);
    const dados = {
        'index.json': { semestres: [{ semestre: '2027.1', arquivo: '2027-1.json' }] },
        'unidades.json': { unidades: { 508: 'DEPTO ADMINISTRAÇÃO' } },
        'componentes.json': { componentes: {} },
        '2027-1.json': {
            disciplinas: [
                {
                    codigo: 'ADM0021',
                    nome: 'SOCIOLOGIA',
                    turmas: [
                        {
                            numero: '01',
                            professores: ['ANA'],
                            horarios: ['35N34'],
                            local: 'ICC',
                            vagas: 50,
                            matriculados: 10,
                            unidades: ['508'],
                        },
                    ],
                },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
        },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-horarios.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));

    const btn = document.querySelector('.turma-oferta-botao');
    btn.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(btn.classList.contains('turma-oferta-adicionada'), false);
    assert.equal(storage.get('trajetoria-unb:grade:v1'), '{corrompido');
});

test('Turmas preserva gruposJuntas e corequisitoLiberado ao remover turma da grade', async () => {
    const root = path.join(__dirname, '../public');
    const { document, Event } = parseHTML(fs.readFileSync(path.join(root, 'turmas/index.html'), 'utf8'));
    const turma = (numero, horario) => ({
        numero,
        professores: ['DOCENTE'],
        horarios: [horario],
        local: 'ICC',
        vagas: 40,
        matriculados: 10,
        unidades: ['508'],
    });
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: '2027.1',
                semestre: '2027.1',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'IFD0171', obrigatoria: true },
                    { codigo: 'IFD0173', obrigatoria: true },
                    { codigo: 'FGA0071', obrigatoria: true, corequisitoLiberado: true },
                ],
                selecionadas: [
                    { codigo: 'IFD0171', nome: 'FÍSICA 1', turma: turma('01', '24M12') },
                    { codigo: 'FGA0071', nome: 'ED1 PRÁTICA', turma: turma('01', '35M12') },
                ],
                gruposJuntas: [['IFD0171', 'IFD0173']],
            },
        ],
    };
    const storage = new Map([['trajetoria-unb:grade:v1', JSON.stringify(backup)]]);
    const dados = {
        'index.json': { semestres: [{ semestre: '2027.1', arquivo: '2027-1.json' }] },
        'unidades.json': { unidades: { 508: 'DEPTO' } },
        'componentes.json': { componentes: {} },
        '2027-1.json': {
            disciplinas: [
                { codigo: 'FGA0071', nome: 'ED1 PRÁTICA', turmas: [turma('01', '35M12')] },
                { codigo: 'IFD0171', nome: 'FÍSICA 1', turmas: [turma('01', '24M12')] },
                { codigo: 'IFD0173', nome: 'FÍSICA 1 EXP', turmas: [turma('01', '6M12')] },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        location: { href: 'https://exemplo.test/turmas/' },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
        },
        IntersectionObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch: async (url) => ({ ok: true, json: async () => dados[url.pathname.split('/').at(-1)] }),
    });
    for (const file of ['common.js', 'grade-horarios.js', 'grade-arquivos.js', 'turmas.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await new Promise((resolve) => setImmediate(resolve));

    const [btnFga, btnIfd] = document.querySelectorAll('.turma-oferta-botao');
    assert.equal(btnFga.classList.contains('turma-oferta-adicionada'), true);
    assert.equal(btnIfd.classList.contains('turma-oferta-adicionada'), true);

    btnIfd.dispatchEvent(new Event('click', { bubbles: true }));
    btnFga.dispatchEvent(new Event('click', { bubbles: true }));
    assert.equal(btnIfd.classList.contains('turma-oferta-adicionada'), false);
    assert.equal(btnFga.classList.contains('turma-oferta-adicionada'), false);

    const plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.deepEqual(plano.selecionadas, []);
    assert.deepEqual(
        plano.disciplinas.map((d) => d.codigo),
        ['IFD0171', 'IFD0173', 'FGA0071'],
    );
    assert.deepEqual(plano.gruposJuntas, [['IFD0171', 'IFD0173']]);
    assert.equal(plano.disciplinas.find((d) => d.codigo === 'FGA0071').corequisitoLiberado, true);
});
