const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const path = require('node:path');
const arquivo = path.join(__dirname, '../public/js/grade-arquivos.js');
const api = existsSync(arquivo) ? require(arquivo) : {};
const plano = () => ({
    id: 'p1',
    nome: 'Meu plano',
    semestre: '2026.2',
    disciplinas: [{ codigo: 'CIC1', obrigatoria: true }],
    selecionadas: [
        {
            codigo: 'CIC1',
            nome: 'Computação',
            turma: {
                numero: '01',
                horarios: ['24M123'],
                professores: ['Maria'],
                local: 'ICC',
                vagas: 40,
                matriculados: 20,
                unidades: ['CIC'],
            },
        },
    ],
    inicio: '2026-10-26',
    fim: '2026-11-08',
});
const backup = () => ({ versao: 1, ativo: 'p1', planos: [plano()] });

test('backup e JSON preservam escolhas, filtros e snapshots independentes', () => {
    const b = backup();
    Object.assign(b.planos[0].disciplinas[0], {
        ativa: false,
        permitidas: ['["CIC1","02","indisponivel"]', '["CIC1","03","outra"]'],
    });
    b.planos[0].filtros = { vagas: true, encaixe: false, extras: true };
    const copia = api.validarBackup(b);
    assert.deepEqual(copia, b);
    assert.deepEqual(api.validarBackup(JSON.parse(JSON.stringify(copia))), b);
    copia.planos[0].disciplinas[0].permitidas.push('outra alternativa');
    copia.planos[0].filtros.vagas = false;
    assert.equal(b.planos[0].disciplinas[0].permitidas.length, 2);
    assert.equal(b.planos[0].filtros.vagas, true);
});

test('backup aceita permitidas null e preserva vagas zero e matriculados null', () => {
    const b = backup();
    Object.assign(b.planos[0].disciplinas[0], { ativa: true, permitidas: null });
    Object.assign(b.planos[0].selecionadas[0].turma, { vagas: 0, matriculados: null });
    b.planos[0].filtros = { vagas: false, encaixe: true, extras: false };
    assert.deepEqual(api.validarBackup(b), b);
});

test('backup rejeita ativa invalida e permitidas vazias, duplicadas ou fora dos limites', () => {
    const invalidas = [
        { ativa: null },
        { ativa: 0 },
        { ativa: 'false' },
        { permitidas: [] },
        { permitidas: false },
        { permitidas: '01' },
        { permitidas: ['01', '01'] },
        { permitidas: [''] },
        { permitidas: ['  '] },
        { permitidas: ['01\0'] },
        { permitidas: [null] },
        { permitidas: [0] },
        { permitidas: ['a'.repeat(4001)] },
        { permitidas: Array.from({ length: 501 }, (_, i) => 'turma-' + i) },
    ];
    for (const campos of invalidas) {
        const b = backup();
        Object.assign(b.planos[0].disciplinas[0], campos);
        assert.throws(() => api.validarBackup(b), Error, JSON.stringify(campos));
    }
    const b = backup();
    b.planos[0].disciplinas[0].permitidas = Array.from({ length: 500 }, (_, i) => 'turma-' + i);
    b.planos[0].disciplinas[0].permitidas[0] = 'a'.repeat(4000);
    assert.deepEqual(api.validarBackup(b), b);
});

test('backup exige os tres filtros booleanos quando filtros estao presentes', () => {
    for (const filtros of [
        null,
        [],
        true,
        {},
        { vagas: true, encaixe: true },
        { vagas: 1, encaixe: false, extras: true },
        { vagas: true, encaixe: 'false', extras: true },
        { vagas: true, encaixe: false, extras: null },
    ]) {
        const b = backup();
        b.planos[0].filtros = filtros;
        assert.throws(() => api.validarBackup(b), Error, JSON.stringify(filtros));
    }
});

test('planos antigos mantem campos opcionais ausentes e snapshots independentes', () => {
    const b = backup();
    b.planos[0].disciplinas.push({ codigo: 'MAT1', obrigatoria: false });
    const copia = api.validarBackup(b);
    assert.deepEqual(copia, b);
    assert.equal(copia.versao, 1);
    assert.equal(Object.hasOwn(copia.planos[0], 'filtros'), false);
    for (const disciplina of copia.planos[0].disciplinas) {
        assert.equal(Object.hasOwn(disciplina, 'ativa'), false);
        assert.equal(Object.hasOwn(disciplina, 'permitidas'), false);
    }
});

test('historico restaura escolhas de geracao e filtros apos round-trip de backup', () => {
    const inicial = api.validarBackup(backup());
    const b = backup();
    Object.assign(b.planos[0].disciplinas[0], { ativa: false, permitidas: ['turma indisponivel'] });
    b.planos[0].filtros = { vagas: true, encaixe: true, extras: false };
    let h = api.registrar(api.criarHistorico(inicial), api.validarBackup(b));
    assert.deepEqual(h.atual.planos[0].disciplinas[0], {
        codigo: 'CIC1',
        obrigatoria: true,
        ativa: false,
        permitidas: ['turma indisponivel'],
    });
    h = api.desfazer(h);
    assert.deepEqual(h.atual, inicial);
    h = api.refazer(h);
    assert.deepEqual(api.validarBackup(JSON.parse(JSON.stringify(h.atual))), b);
    b.planos[0].disciplinas[0].permitidas.push('mutacao externa');
    assert.deepEqual(h.atual.planos[0].disciplinas[0].permitidas, ['turma indisponivel']);
});

test('expõe validação e histórico', () => {
    for (const nome of ['validarBackup', 'criarHistorico', 'registrar', 'desfazer', 'refazer'])
        assert.equal(typeof api[nome], 'function');
    assert.equal(api.calendario, undefined);
});
test('backup preserva snapshots e devolve cópia segura apenas com os campos conhecidos', () => {
    const origem = backup();
    origem.extra = true;
    const copia = api.validarBackup(origem);
    assert.equal(copia.extra, undefined);
    assert.deepEqual(copia, backup());
    copia.planos[0].selecionadas[0].turma.professores.push('Outro');
    assert.deepEqual(origem.planos[0].selecionadas[0].turma.professores, ['Maria']);
    assert.deepEqual(api.validarBackup({ versao: 1, ativo: '', planos: [] }).planos, []);
});
test('backup preserva professores com carga horária e campos desconhecidos na fonte como null', () => {
    const b = backup();
    Object.assign(b.planos[0].selecionadas[0].turma, {
        professores: [
            { nome: 'ANA', cargaHoraria: 30 },
            { nome: 'JOÃO', cargaHoraria: null },
        ],
        vagas: null,
        matriculados: null,
        local: null,
    });
    assert.deepEqual(api.validarBackup(b), b);
});
test('backup rejeita tipos, limites, duplicatas e seleção sem pedido', () => {
    const mutacoes = [
        (b) => (b.versao = 2),
        (b) => (b.ativo = 'ausente'),
        (b) => (b.planos = null),
        (b) => b.planos.push(b.planos[0]),
        (b) => (b.planos[0].id = ''),
        (b) => (b.planos[0].nome = 3),
        (b) => (b.planos[0].nome = 'a'.repeat(201)),
        (b) => (b.planos[0].semestre = '2026.5'),
        (b) => (b.planos[0].inicio = '2026-02-30'),
        (b) => (b.planos[0].disciplinas[0].obrigatoria = 'sim'),
        (b) => b.planos[0].disciplinas.push(b.planos[0].disciplinas[0]),
        (b) => b.planos[0].selecionadas.push(b.planos[0].selecionadas[0]),
        (b) => (b.planos[0].selecionadas[0].codigo = 'OUTRO'),
        (b) => (b.planos[0].selecionadas[0].turma.horarios = [1]),
        (b) => (b.planos[0].selecionadas[0].turma.vagas = -1),
        (b) =>
            (b.planos[0].disciplinas = Array.from({ length: 21 }, (_, i) => ({ codigo: `C${i}`, obrigatoria: true }))),
        (b) => (b.planos = Array.from({ length: 21 }, (_, i) => ({ ...plano(), id: `p${i}` }))),
    ];
    for (const alterar of mutacoes) {
        const b = backup();
        alterar(b);
        assert.throws(
            () => api.validarBackup(b),
            /inválid|limite|até|únic|formato|data|plano|disciplina|turma|backup/i,
        );
    }
    for (const b of [null, [], 'json']) assert.throws(() => api.validarBackup(b));
});
test('histórico copia dados, ignora no-op, permite desfazer/refazer e corta ramo futuro', () => {
    const inicial = { itens: [1] };
    let h = api.criarHistorico(inicial);
    inicial.itens.push(9);
    assert.deepEqual(h.atual, { itens: [1] });
    h = api.registrar(h, { itens: [2] });
    h = api.registrar(h, { itens: [2] });
    assert.equal(h.passado.length, 1);
    const antes = h;
    h = api.desfazer(h);
    assert.deepEqual(h.atual, { itens: [1] });
    assert.deepEqual(antes.atual, { itens: [2] });
    assert.deepEqual(api.refazer(h).atual, { itens: [2] });
    h = api.registrar(h, { itens: [3] });
    assert.equal(h.futuro.length, 0);
    assert.deepEqual(api.refazer(h).atual, h.atual);
    for (let i = 0; i < 60; i++) h = api.registrar(h, { itens: [i] });
    assert.equal(h.passado.length, 50);
    for (let i = 0; i < 55; i++) h = api.desfazer(h);
    assert.equal(h.futuro.length, 50);
    assert.equal(h.passado.length, 0);
});

test('backup aceita datas válidas (incluindo bissexto) e vazias de planos antigos', () => {
    const bissexto = backup();
    bissexto.planos[0].inicio = '2028-02-29';
    bissexto.planos[0].fim = '2028-03-01';
    assert.deepEqual(api.validarBackup(bissexto), bissexto);
    const semDatas = backup();
    semDatas.planos[0].inicio = '';
    semDatas.planos[0].fim = '';
    assert.deepEqual(api.validarBackup(semDatas), semDatas);
});

test('backup roundtrips a four-digit future semester without a century ceiling', () => {
    for (const semestre of ['2100.1', '2026.4', '2026.3']) {
        const origem = backup();
        origem.planos[0].semestre = semestre;
        const exportado = JSON.stringify(api.validarBackup(origem));
        assert.deepEqual(api.validarBackup(JSON.parse(exportado)), origem);
    }
});

test('backup preserva horariosPeriodos validos e rejeita datas invalidas', () => {
    const origem = backup();
    origem.planos[0].semestre = '2026.4';
    origem.planos[0].inicio = '2027-01-11';
    origem.planos[0].fim = '2027-02-17';
    origem.planos[0].selecionadas[0].turma.horarios = ['2T56', '7N12'];
    origem.planos[0].selecionadas[0].turma.horariosPeriodos = [
        { horarios: ['2T56'], inicio: '2027-01-11', fim: '2027-02-12' },
        { horarios: ['2T56', '7N12'], inicio: '2027-02-13', fim: '2027-02-17' },
    ];
    const validado = api.validarBackup(origem);
    assert.deepEqual(validado, origem);

    for (const periodosInvalidos of [
        [],
        [{ horarios: [], inicio: '2027-01-11', fim: '2027-02-12' }],
        [{ horarios: ['2T56'], inicio: '2027-02-12', fim: '2027-01-11' }],
        [{ horarios: ['2T56'], inicio: '2027-01-11', fim: null }],
        [{ horarios: ['2T56'], inicio: '2027-02-30', fim: '2027-03-01' }],
    ]) {
        const invalido = backup();
        invalido.planos[0].selecionadas[0].turma.horariosPeriodos = periodosInvalidos;
        assert.throws(() => api.validarBackup(invalido));
    }
});

test('backup aceita limiteHoras opcional valido e rejeita valores fora do intervalo', () => {
    const semLimite = api.validarBackup(backup());
    assert.equal(Object.hasOwn(semLimite.planos[0], 'limiteHoras'), false);

    for (const limite of [null, 330, 345, 360, 420, 960]) {
        const origem = backup();
        origem.planos[0].limiteHoras = limite;
        assert.deepEqual(api.validarBackup(origem), origem);
    }

    for (const invalido of [0, 1, 15, 100, 315, 331, 360.5, 975, 1000, -60, '420', NaN, Infinity, true, {}]) {
        const origem = backup();
        origem.planos[0].limiteHoras = invalido;
        assert.throws(() => api.validarBackup(origem), Error, String(invalido));
    }
});

test('backup valida preferenciasGerador, devolve cópia independente e rejeita valores inválidos', () => {
    const semPrefs = api.validarBackup(backup());
    assert.equal(Object.hasOwn(semPrefs.planos[0], 'preferenciasGerador'), false);

    const validas = [
        { ordenar: 'menos-janelas' },
        { ordenar: 'variedade', turnos: ['T', 'N'], diasBloqueados: [7] },
        { ordenar: 'menos-dias', turnos: [] },
        { ordenar: 'mais-cedo', turnos: ['M', 'T', 'N'], diasBloqueados: [2, 3, 4, 5, 6, 7] },
    ];
    for (const prefs of validas) {
        const origem = backup();
        origem.planos[0].preferenciasGerador = { ...prefs, extra: 'ignorar' };
        const copia = api.validarBackup(origem);
        assert.deepEqual(copia.planos[0].preferenciasGerador, prefs);
        assert.deepEqual(api.validarBackup(JSON.parse(JSON.stringify(copia))), copia);
    }

    const origemCopia = backup();
    origemCopia.planos[0].preferenciasGerador = {
        ordenar: 'variedade',
        turnos: ['M', 'T'],
        diasBloqueados: [6, 7],
    };
    const copia = api.validarBackup(origemCopia);
    copia.planos[0].preferenciasGerador.turnos.push('N');
    copia.planos[0].preferenciasGerador.diasBloqueados.push(2);
    assert.deepEqual(origemCopia.planos[0].preferenciasGerador.turnos, ['M', 'T']);
    assert.deepEqual(origemCopia.planos[0].preferenciasGerador.diasBloqueados, [6, 7]);

    const invalidas = [
        null,
        [],
        'menos-janelas',
        true,
        {},
        { ordenar: 'invalida' },
        { ordenar: 'variedade', turnos: null },
        { ordenar: 'variedade', turnos: 'M' },
        { ordenar: 'variedade', turnos: ['M', 'M'] },
        { ordenar: 'variedade', turnos: ['X'] },
        { ordenar: 'variedade', turnos: ['M', 'T', 'N', 'M'] },
        { ordenar: 'variedade', diasBloqueados: null },
        { ordenar: 'variedade', diasBloqueados: ['7'] },
        { ordenar: 'variedade', diasBloqueados: [1] },
        { ordenar: 'variedade', diasBloqueados: [8] },
        { ordenar: 'variedade', diasBloqueados: [7, 7] },
        { ordenar: 'variedade', diasBloqueados: [2, 3, 4, 5, 6, 7, 2] },
    ];
    for (const prefs of invalidas) {
        const origem = backup();
        origem.planos[0].preferenciasGerador = prefs;
        assert.throws(() => api.validarBackup(origem), Error, JSON.stringify(prefs));
    }
});

test('backup preserva fixação e disponibilidade e rejeita marcações inválidas', () => {
    const b = backup();
    const d = b.planos[0].disciplinas[0];
    d.fixada = 'turma-B';
    d.permitidas = ['turma-A'];
    const prefs = { ordenar: 'menos-dias', disponibilidade: { '2M1': 'bloquear', '7N4': 'preferir', '4T6': 'evitar' } };
    b.planos[0].preferenciasGerador = prefs;
    assert.deepEqual(api.validarBackup(b), b);
    prefs.disponibilidade = Object.fromEntries([2, 3, 4, 5, 6, 7].map((dia) => [dia + 'M1', 'bloquear']));
    assert.deepEqual(api.validarBackup(b).planos[0].preferenciasGerador.disponibilidade, { M1: 'bloquear' });
    for (const mapa of [
        { M1: 'bloquear', '2M1': 'preferir' },
        { N5: 'preferir' },
        { '2M6': 'evitar' },
        { '8T1': 'preferir' },
        { '2N4': 'qualquer' },
        null,
        [],
    ]) {
        prefs.disponibilidade = mapa;
        assert.throws(() => api.validarBackup(b));
    }
});

test('planos antigos mantêm cadeados, permitidas e escolhas sem as datas regulares', () => {
    const horarios = require('../public/js/grade-horarios.js');
    const b = backup();
    const p = b.planos[0];
    p.semestre = '2027.1';
    const t = p.selecionadas[0].turma;
    const base = horarios.idTurma('CIC1', t);
    t.horariosPeriodos = [{ inicio: '2027-03-15', fim: '2027-07-16', horarios: t.horarios }];
    const antigo = horarios.idTurma('CIC1', t);
    Object.assign(p.disciplinas[0], { fixada: antigo, permitidas: [antigo] });
    const salvo = api.validarBackup(b).planos[0];
    assert.equal(salvo.disciplinas[0].fixada, base);
    assert.deepEqual(salvo.disciplinas[0].permitidas, [base]);
    assert.equal(salvo.selecionadas[0].turma.horariosPeriodos, undefined);
    t.horariosPeriodos[0].fim = '2027-05-14';
    p.disciplinas[0].fixada = horarios.idTurma('CIC1', t);
    p.disciplinas[0].permitidas = [p.disciplinas[0].fixada];
    assert.deepEqual(api.validarBackup(b), b);
});

test('correção do local de FCE0272 mantém o cadeado de planos antigos de 2027.1', () => {
    const { idTurma } = require('../public/js/grade-horarios.js');
    const b = backup();
    const p = b.planos[0];
    p.semestre = '2027.1';
    const codigo = 'FCE0272';
    p.selecionadas[0].codigo = codigo;
    const t = p.selecionadas[0].turma;
    Object.assign(t, { numero: '04', local: 'Sala UAC 01 - Etapa 3 = 12/09/2026; 8hs' });
    Object.assign(p.disciplinas[0], { codigo, fixada: idTurma(codigo, t) });
    const salvo = api.validarBackup(b).planos[0];
    assert.equal(salvo.selecionadas[0].turma.local, 'Sala UAC 01');
    assert.equal(salvo.disciplinas[0].fixada, idTurma(codigo, { ...t, local: 'Sala UAC 01' }));
});

test('backup v1 preserva corequisitoLiberado e gruposJuntas independentes e rejeita valores inválidos', () => {
    const b = backup();
    b.planos[0].disciplinas.push({ codigo: 'IFD0171', obrigatoria: true, corequisitoLiberado: true });
    b.planos[0].disciplinas.push({ codigo: 'IFD0173', obrigatoria: false });
    b.planos[0].gruposJuntas = [['IFD0171', 'IFD0173']];
    const copia = api.validarBackup(b);
    assert.deepEqual(copia, b);
    copia.planos[0].gruposJuntas[0].push('CIC1');
    assert.deepEqual(b.planos[0].gruposJuntas, [['IFD0171', 'IFD0173']]);

    for (const invalido of [null, 'true', 1, []]) {
        const x = backup();
        x.planos[0].disciplinas[0].corequisitoLiberado = invalido;
        assert.throws(() => api.validarBackup(x), Error, JSON.stringify(invalido));
    }
    for (const grupos of [
        null,
        [],
        'IFD0171',
        [['IFD0171']],
        [['IFD0171', 'IFD0171']],
        [['IFD0171', 'NAO_EXISTE']],
        [
            ['IFD0171', 'IFD0173'],
            ['IFD0173', 'CIC1'],
        ],
        Array.from({ length: 21 }, () => ['IFD0171', 'IFD0173']),
    ]) {
        const x = backup();
        x.planos[0].disciplinas.push(
            { codigo: 'IFD0171', obrigatoria: true },
            { codigo: 'IFD0173', obrigatoria: true },
        );
        x.planos[0].gruposJuntas = grupos;
        assert.throws(() => api.validarBackup(x), Error, JSON.stringify(grupos));
    }
});
