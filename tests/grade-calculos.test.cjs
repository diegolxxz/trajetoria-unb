const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const path = require('node:path');
const arquivo = path.join(__dirname, '../public/js/grade-calculos.js');
const calc = existsSync(arquivo) ? require(arquivo) : {};
const turma = (numero, horarios, extras = {}) => ({
    numero,
    horarios,
    professores: ['Professora A'],
    local: 'ICC',
    vagas: 40,
    matriculados: 20,
    unidades: ['CIC'],
    ...extras,
});

test('conflito exige simultaneamente dia e período iguais', () => {
    assert.equal(calc.haConflito, undefined);
    assert.equal(calc.turmasConflitam(turma('1', ['246M12']), turma('2', ['4M2'])), true);
    for (const outro of ['3M12', '2M3', '2T12', '2M3 4N1', '2M2x']) {
        assert.equal(calc.turmasConflitam(turma('1', ['2M1']), turma('2', [outro])), false);
    }
    assert.equal(calc.turmasConflitam(turma('1', ['2M5']), turma('2', ['2T1'])), false);
});

test('identidade preserva turma após atualizações de vagas e ordenação de detalhes', () => {
    const a = turma('01', ['4M1', '2M1'], { professores: ['Maria', 'João'] });
    const b = turma(' 01 ', ['2M1', '4M1'], {
        professores: [' João ', 'Maria'],
        local: ' ICC ',
        vagas: 10,
        matriculados: 30,
        unidades: ['MAT'],
    });
    const id = calc.idTurma?.(' CIC0001 ', a);
    assert.equal(typeof id, 'string');
    assert.equal(id, calc.idTurma?.('CIC0001', b));
});

test('identidade distingue variantes de mesmo número sem colisão por separadores', () => {
    const a = turma('01', ['2M1']);
    const id = calc.idTurma?.('CIC0001', a);
    assert.equal(typeof id, 'string');
    for (const variante of [
        { ...a, horarios: ['4M1'] },
        { ...a, professores: ['Outra'] },
        { ...a, local: 'BSA' },
        { ...a, numero: '02' },
    ])
        assert.notEqual(id, calc.idTurma?.('CIC0001', variante));
    assert.notEqual(calc.idTurma?.('A|B', a), calc.idTurma?.('A', { ...a, numero: 'B|01' }));
});

test('identidade usa nome de professor objeto e ignora mudanças de carga horária', () => {
    const a = turma('01', ['2M1'], { professores: [{ nome: 'Maria', cargaHoraria: 30 }] });
    const id = calc.idTurma('CIC1', a);
    assert.notEqual(id, calc.idTurma('CIC1', { ...a, professores: [{ nome: 'João', cargaHoraria: 30 }] }));
    assert.equal(id, calc.idTurma('CIC1', { ...a, professores: [{ nome: ' Maria ', cargaHoraria: 60 }] }));
    assert.equal(id, calc.idTurma('CIC1', { ...a, professores: ['Maria'] }));
});

test('expande dias e períodos SIGAA em blocos únicos ordenados', () => {
    assert.deepEqual(calc.parseHorario?.(['4m21 · 2M1', '2M1']), {
        valido: true,
        blocos: [
            { dia: 2, periodo: 'M1', inicio: 480, fim: 535 },
            { dia: 4, periodo: 'M1', inicio: 480, fim: 535 },
            { dia: 4, periodo: 'M2', inicio: 535, fim: 590 },
        ],
        invalidos: [],
    });
});

test('rejeita tokens incompletos, dias e períodos inexistentes sem perder os válidos', () => {
    assert.deepEqual(calc.parseHorario?.('2M1 8M1 2M6 2N5 2T7 2M1x 2MT12'), {
        valido: false,
        blocos: [{ dia: 2, periodo: 'M1', inicio: 480, fim: 535 }],
        invalidos: ['8M1', '2M6', '2N5', '2T7', '2M1x', '2MT12'],
    });
});

test('horário ausente ou vazio nunca é considerado válido', () => {
    for (const entrada of [undefined, null, '', [], [''], ['2M1', null]]) {
        assert.equal(calc.parseHorario?.(entrada)?.valido, false);
    }
});

test('traduz os extremos de cada turno e os intervalos oficiais', () => {
    assert.deepEqual(calc.parseHorario?.('1M345 7T123456 2N1234')?.blocos, [
        { dia: 1, periodo: 'M3', inicio: 600, fim: 655 },
        { dia: 1, periodo: 'M4', inicio: 655, fim: 710 },
        { dia: 1, periodo: 'M5', inicio: 720, fim: 775 },
        { dia: 2, periodo: 'N1', inicio: 1140, fim: 1190 },
        { dia: 2, periodo: 'N2', inicio: 1190, fim: 1240 },
        { dia: 2, periodo: 'N3', inicio: 1250, fim: 1300 },
        { dia: 2, periodo: 'N4', inicio: 1300, fim: 1350 },
        { dia: 7, periodo: 'T1', inicio: 775, fim: 830 },
        { dia: 7, periodo: 'T2', inicio: 840, fim: 895 },
        { dia: 7, periodo: 'T3', inicio: 895, fim: 950 },
        { dia: 7, periodo: 'T4', inicio: 960, fim: 1015 },
        { dia: 7, periodo: 'T5', inicio: 1015, fim: 1070 },
        { dia: 7, periodo: 'T6', inicio: 1080, fim: 1135 },
    ]);
});

test('horários inválidos e entrada vazia nunca geram grade e maxResultados trunca deterministicamente', () => {
    for (const horarios of [[], ['2M1', 'a definir'], ['8T1']]) {
        assert.deepEqual(
            calc.gerarGrades([{ codigo: 'CIC1', obrigatoria: false, turmas: [turma('A', horarios)] }]).grupos,
            [],
        );
    }
    assert.deepEqual(calc.gerarGrades([]).grupos, []);
    const turmas = Array.from({ length: 10 }, (_, i) => turma(String(i), [`${2 + (i % 5)}M${1 + Math.floor(i / 5)}`]));
    const limitado = calc.gerarGrades([{ codigo: 'CIC1', obrigatoria: true, turmas }], { maxResultados: 2 });
    assert.deepEqual(
        limitado.grupos.map((g) => g[0].turmas[0].numero),
        ['0', '1'],
    );
    assert.equal(limitado.truncado, true);
});

test('valida códigos repetidos, quantidade de pedidos e limites antes da busca', () => {
    assert.equal(typeof calc.gerarGrades, 'function');
    const pedido = { codigo: 'CIC1', obrigatoria: true, turmas: [] };
    for (const pedidos of [
        null,
        [pedido, { ...pedido, codigo: ' CIC1 ' }],
        Array.from({ length: 21 }, (_, i) => ({ ...pedido, codigo: String(i) })),
        [{ codigo: '', turmas: [] }],
        [{ codigo: 'CIC1', turmas: null }],
    ]) {
        assert.throws(() => calc.gerarGrades(pedidos), /pedido|código|turmas/i);
    }
    for (const opcoes of [{ maxNos: 0 }, { maxResultados: -1 }, { maxNos: 1.5 }, { maxResultados: Infinity }]) {
        assert.throws(() => calc.gerarGrades([pedido], opcoes), /limite/i);
    }
});

test('agrupa variantes pelo horário canônico antes de limitar grades distintas', () => {
    const variantes = Array.from({ length: 40 }, (_, i) =>
        turma(String(i), i % 2 ? ['4M1', '2M1'] : ['24M1'], { professores: ['Prof ' + i] }),
    );
    const outra = turma('outra', ['3M1']);
    const resultado = calc.gerarGrades([{ codigo: 'A', obrigatoria: true, turmas: [...variantes, outra] }]);
    assert.deepEqual(resultado.grupos, [[{ codigo: 'A', turmas: variantes }], [{ codigo: 'A', turmas: [outra] }]]);
    assert.equal(resultado.truncado, false);
    assert.equal(resultado.diagnostico, '');
});

test('preserva atribuições de horário por disciplina mesmo com ocupação total igual', () => {
    const pedidos = ['A', 'B'].map((codigo) => ({
        codigo,
        obrigatoria: true,
        turmas: [turma('1', ['2M1']), turma('2', ['2M2'])],
    }));
    const resultado = calc.gerarGrades(pedidos);
    assert.equal(resultado.grupos.length, 2);
    assert.deepEqual(
        resultado.grupos.map((g) => g.map((p) => p.turmas[0].numero)),
        [
            ['1', '2'],
            ['2', '1'],
        ],
    );
});

test('não enumera o produto de professores e limita retenção com aviso de truncamento', () => {
    const pedidos = ['A', 'B', 'C'].map((codigo, i) => ({
        codigo,
        obrigatoria: true,
        turmas: Array.from({ length: 400 }, (_, n) => turma(String(n), [String(i + 2) + 'M1'])),
    }));
    const resultado = calc.gerarGrades(pedidos);
    assert.equal(resultado.grupos.length, 1);
    assert.deepEqual(
        resultado.grupos[0].map((p) => p.turmas.length),
        [400, 400, 400],
    );
    assert.ok(resultado.explorados < 1300);
    assert.equal(resultado.truncado, false);
    const enorme = calc.gerarGrades([
        { codigo: 'A', obrigatoria: true, turmas: Array(100000).fill(turma('1', ['2M1'])) },
    ]);
    assert.equal(enorme.truncado, true);
    assert.ok(enorme.grupos[0][0].turmas.length <= 500);
    assert.ok(enorme.explorados <= 501);
});

test('gera automaticamente grades parciais máximas quando três obrigatórias disputam dois horários', () => {
    const pedidos = ['A', 'B', 'C'].map((codigo) => ({
        codigo,
        obrigatoria: true,
        turmas: [turma('1', ['2M1']), turma('2', ['2M2'])],
    }));
    assert.equal(calc.gerarGrades(pedidos.slice(0, 2)).grupos.length, 2);
    const resultado = calc.gerarGrades(pedidos);
    assert.equal(resultado.grupos.length, 6);
    assert.equal(resultado.parcial, true);
    assert.equal(resultado.truncado, false);
    assert.equal(resultado.diagnostico, '');
    assert.ok(resultado.grupos.every((g) => g.length === 2));
    const conjuntos = new Set(resultado.grupos.map((g) => g.map((p) => p.codigo).join(',')));
    assert.deepEqual(conjuntos, new Set(['A,B', 'A,C', 'B,C']));
});

test('distingue disciplina sem turmas elegíveis de busca interrompida', () => {
    const pedidos = [{ codigo: 'SEM', obrigatoria: true, turmas: [] }];
    const vazio = calc.gerarGrades(pedidos);
    assert.match(vazio.diagnostico, /SEM/);
    assert.match(vazio.diagnostico, /elegíve/i);
    const limitado = calc.gerarGrades([{ codigo: 'A', obrigatoria: true, turmas: [turma('1', ['2M1'])] }], {
        maxNos: 1,
    });
    assert.equal(limitado.truncado, true);
    assert.deepEqual(limitado.grupos, []);
    assert.equal(limitado.explorados, 1);
    assert.match(limitado.diagnostico, /limite|inconclusiv/i);
    assert.doesNotMatch(limitado.diagnostico, /impossív/i);
});

test('maximiza inclusão de obrigatórias e extras automaticamente sem exigir modo parcial manual', () => {
    const pedidos = [
        { codigo: 'A', obrigatoria: true, turmas: [turma('1', ['2M1'])] },
        { codigo: 'B', obrigatoria: false, turmas: [turma('2', ['2M2'])] },
        { codigo: 'C', obrigatoria: false, turmas: [turma('3', ['2M3'])] },
    ];
    const resultado = calc.gerarGrades(pedidos);
    assert.deepEqual(
        resultado.grupos.map((g) => g.length),
        [3],
    );
    assert.equal(resultado.parcial, false);
    pedidos[1].turmas = [turma('choque', ['2M1'])];
    const extrasOmitidos = calc.gerarGrades(pedidos);
    assert.equal(extrasOmitidos.parcial, true);
    assert.deepEqual(
        extrasOmitidos.grupos.map((g) => g.map((p) => p.codigo)),
        [['A', 'C']],
    );
    pedidos[1].obrigatoria = true;
    pedidos[1].turmas = [turma('choque', ['2M1'])];
    const parcialAuto = calc.gerarGrades(pedidos);
    assert.equal(parcialAuto.parcial, true);
    assert.deepEqual(
        parcialAuto.grupos.map((g) => g.map((p) => p.codigo)),
        [
            ['A', 'C'],
            ['B', 'C'],
        ],
    );
    assert.equal(pedidos[0].obrigatoria, true);
    assert.deepEqual(calc.gerarGrades([]).grupos, []);
});

test('limita a vinte grades distintas e contabiliza pré-processamento no orçamento', () => {
    const turmas = Array.from({ length: 30 }, (_, i) =>
        turma(String(i), [String(1 + Math.floor(i / 5)) + 'M' + (1 + (i % 5))]),
    );
    const resultado = calc.gerarGrades([{ codigo: 'A', obrigatoria: true, turmas }]);
    assert.equal(resultado.grupos.length, 20);
    assert.equal(resultado.truncado, true);
    const curto = calc.gerarGrades(
        [{ codigo: 'A', obrigatoria: true, turmas: Array(100000).fill(turma('1', ['inválido'])) }],
        { maxNos: 7 },
    );
    assert.equal(curto.explorados, 7);
    assert.equal(curto.truncado, true);
    assert.deepEqual(curto.grupos, []);
});

test('tenta inclusão completa antes que subconjuntos de extras consumam o limite de resultados', () => {
    const pedidos = [
        { codigo: 'REQ', obrigatoria: true, turmas: [turma('1', ['2M1']), turma('2', ['2M2'])] },
        { codigo: 'EXTRA', obrigatoria: false, turmas: [turma('1', ['2M1'])] },
        ...Array.from({ length: 5 }, (_, i) => ({
            codigo: 'EXTRA' + i,
            obrigatoria: false,
            turmas: [turma('1', [String(i + 3) + 'M1'])],
        })),
    ];
    const resultado = calc.gerarGrades(pedidos);
    assert.ok(resultado.grupos.some((grupo) => grupo.length === 7));
    assert.equal(resultado.grupos[0][0].turmas[0].numero, '2');
    assert.equal(resultado.truncado, false);
    const limitado = calc.gerarGrades(pedidos, { maxNos: 10 });
    assert.equal(limitado.explorados, 10);
    assert.equal(limitado.truncado, true);
    assert.deepEqual(limitado.grupos, []);
});

test('gerarGrades filtra turnos e dias bloqueados e ordena por menos dias ou menos janelas', () => {
    const pedidos = [
        {
            codigo: 'A',
            obrigatoria: true,
            turmas: [turma('1', ['24M12']), turma('2', ['2N12']), turma('3', ['6M12'])],
        },
        {
            codigo: 'B',
            obrigatoria: true,
            turmas: [turma('1', ['24M34']), turma('2', ['24T56']), turma('3', ['35M12'])],
        },
    ];
    const semNoite = calc.gerarGrades(pedidos, { turnos: ['M', 'T'], diasBloqueados: [6] });
    assert.ok(semNoite.grupos.length > 0);
    for (const grupo of semNoite.grupos) {
        for (const item of grupo) {
            const blocos = calc.parseHorario(item.turmas[0].horarios).blocos;
            assert.ok(blocos.every((b) => b.periodo[0] !== 'N' && b.dia !== 6));
        }
    }
    const menosDias = calc.gerarGrades(pedidos, { turnos: ['M', 'T'], diasBloqueados: [6], ordenar: 'menos-dias' });
    assert.equal(calc.avaliarGrade(menosDias.grupos[0]).dias, 2);
    const menosJanelas = calc.gerarGrades(pedidos, {
        turnos: ['M', 'T'],
        diasBloqueados: [6],
        ordenar: 'menos-janelas',
    });
    assert.equal(calc.avaliarGrade(menosJanelas.grupos[0]).janelas, 0);
});

test('prioriza o maior número de obrigatórias antes de extras e respeita filtros em grades parciais', () => {
    // 2 obrigatórias vencem 1 obrigatória + 2 extras
    const prioridade = calc.gerarGrades([
        { codigo: 'O1', obrigatoria: true, turmas: [turma('1', ['2M12'])] },
        { codigo: 'O2', obrigatoria: true, turmas: [turma('1', ['3M12'])] },
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', ['2M1'])] },
        { codigo: 'E2', obrigatoria: false, turmas: [turma('1', ['2M2'])] },
    ]);
    assert.equal(prioridade.parcial, true);
    assert.deepEqual(
        prioridade.grupos.map((g) => g.map((p) => p.codigo)),
        [['O1', 'O2']],
    );

    // Matéria só à noite fica de fora ao filtrar Manhã, mantendo a outra dentro do filtro
    const filtroParcial = calc.gerarGrades(
        [
            { codigo: 'MANHA', obrigatoria: true, turmas: [turma('1', ['2M12'])] },
            { codigo: 'NOITE', obrigatoria: true, turmas: [turma('1', ['2N12'])] },
        ],
        { turnos: ['M'] },
    );
    assert.equal(filtroParcial.parcial, true);
    assert.deepEqual(
        filtroParcial.grupos.map((g) => g.map((p) => p.codigo)),
        [['MANHA']],
    );

    // Quando só sobra extra nos filtros, ainda monta grade parcial com ela
    const soExtraNoFiltro = calc.gerarGrades(
        [
            { codigo: 'NOITE', obrigatoria: true, turmas: [turma('1', ['2N12'])] },
            { codigo: 'EXTRA', obrigatoria: false, turmas: [turma('1', ['3M12'])] },
        ],
        { turnos: ['M'] },
    );
    assert.equal(soExtraNoFiltro.parcial, true);
    assert.deepEqual(
        soExtraNoFiltro.grupos.map((g) => g.map((p) => p.codigo)),
        [['EXTRA']],
    );

    // Se nenhuma disciplina cabe nos filtros, retorna vazio com diagnóstico dos turnos/dias
    const nadaNoFiltro = calc.gerarGrades(
        [
            { codigo: 'N1', obrigatoria: true, turmas: [turma('1', ['2N12'])] },
            { codigo: 'N2', obrigatoria: false, turmas: [turma('1', ['3N12'])] },
        ],
        { turnos: ['M'] },
    );
    assert.deepEqual(nadaNoFiltro.grupos, []);
    assert.match(nadaNoFiltro.diagnostico, /turnos\/dias/i);
    assert.match(nadaNoFiltro.diagnostico, /N1/);
    assert.match(nadaNoFiltro.diagnostico, /N2/);
});

test('diversifica obrigatórias em conflito mesmo quando outra disciplina tem muitas turmas', () => {
    const muitosHorarios = Array.from({ length: 25 }, (_, i) =>
        turma(String(i + 1), [String(2 + (i % 5)) + 'T' + (1 + Math.floor(i / 5))]),
    );
    const resultado = calc.gerarGrades(
        [
            { codigo: 'FLEX', obrigatoria: true, turmas: muitosHorarios },
            { codigo: 'OBRIG1', obrigatoria: true, turmas: [turma('1', ['2M12'])] },
            { codigo: 'OBRIG2', obrigatoria: true, turmas: [turma('1', ['2M12'])] },
        ],
        { ordenar: 'variedade', diversificar: true },
    );
    assert.equal(resultado.parcial, true);
    assert.equal(resultado.grupos.length, 20);
    const primeiras = resultado.grupos.slice(0, 2).map((g) => g.map((p) => p.codigo));
    assert.ok(primeiras.some((codigos) => codigos.includes('OBRIG1') && !codigos.includes('OBRIG2')));
    assert.ok(primeiras.some((codigos) => codigos.includes('OBRIG2') && !codigos.includes('OBRIG1')));
});

test('horariosPeriodos distingue blocos parciais e detecta conflitos considerando sobreposicao de datas', () => {
    const fixaComData = turma('01', ['24M12'], {
        horariosPeriodos: [{ horarios: ['24M12'], inicio: '2027-01-11', fim: '2027-02-17' }],
    });
    const variavel = turma('01', ['2T56', '7T123456', '2N1234', '7N12'], {
        horariosPeriodos: [
            { horarios: ['2T56', '7T123456', '2N1234'], inicio: '2027-01-11', fim: '2027-02-12' },
            { horarios: ['2T56', '7T123456', '2N1234', '7N12'], inicio: '2027-02-13', fim: '2027-02-17' },
        ],
    });
    assert.equal(calc.horarioVariavel(fixaComData), false);
    assert.equal(calc.horarioVariavel(variavel), true);
    assert.notEqual(calc.idTurma('CEM0142', variavel), calc.idTurma('CEM0142', { ...variavel, horariosPeriodos: [] }));

    // 7T1..7T6 ocorrem em todo o periodo (parcial=false); 7N1..7N2 so em 13/02-17/02 (parcial=true)
    const info = calc.horariosTurma(variavel);
    assert.equal(info.valido, true);
    const blocoT6 = info.blocos.find((b) => b.dia === 7 && b.periodo === 'T6');
    const blocoN1 = info.blocos.find((b) => b.dia === 7 && b.periodo === 'N1');
    assert.equal(blocoT6.parcial, false);
    assert.equal(blocoN1.parcial, true);
    assert.deepEqual(blocoN1.periodos, [{ inicio: '2027-02-13', fim: '2027-02-17' }]);

    // Conflito com turma sem data no mesmo 7N12 (sabado 13/02 cai no periodo)
    assert.equal(calc.turmasConflitam(variavel, turma('01', ['7N12'])), true);
    // Sem conflito com turma em 7N12 que encerra em 12/02 (antes de 13/02)
    const anterior = turma('01', ['7N12'], {
        horariosPeriodos: [{ horarios: ['7N12'], inicio: '2027-01-11', fim: '2027-02-12' }],
    });
    assert.equal(calc.turmasConflitam(variavel, anterior), false);
    // Sem conflito quando o dia da semana (quinta = 5) nao ocorre na janela 13/02 (sab) a 17/02 (qua)
    const quintaA = turma('01', ['5N12'], {
        horariosPeriodos: [{ horarios: ['5N12'], inicio: '2027-02-13', fim: '2027-02-17' }],
    });
    const quintaB = turma('01', ['5N12'], {
        horariosPeriodos: [{ horarios: ['5N12'], inicio: '2027-02-13', fim: '2027-02-17' }],
    });
    assert.equal(calc.turmasConflitam(quintaA, quintaB), false);

    // Gerador mantem a materia variavel e combina com turmas sem conflito de datas
    const gerado = calc.gerarGrades([
        { codigo: 'CEM0142', obrigatoria: true, turmas: [variavel] },
        { codigo: 'OUTRA', obrigatoria: true, turmas: [anterior] },
    ]);
    assert.equal(gerado.grupos.length, 1);
    assert.deepEqual(
        gerado.grupos[0].map((g) => g.codigo),
        ['CEM0142', 'OUTRA'],
    );
    assert.equal(gerado.parcial, false);
});

test('gerarGrades respeita maxHoras, combina extras maximais sem subconjuntos dominados e gera parciais', () => {
    // 1 obrigatória (240h) + 3 extras sem choque (90h, 60h, 60h) com limite 360h:
    // deve descobrir tanto {OBR, E2, E3} (360h, 1º lugar) quanto {OBR, E1} (330h), sem {OBR, E2} isolado.
    const pedidosExtras = [
        { codigo: 'OBR', obrigatoria: true, cargaHoraria: 240, turmas: [turma('01', ['2M12'])] },
        { codigo: 'E1', obrigatoria: false, cargaHoraria: 90, turmas: [turma('01', ['3M12'])] },
        { codigo: 'E2', obrigatoria: false, cargaHoraria: 60, turmas: [turma('01', ['4M12'])] },
        { codigo: 'E3', obrigatoria: false, cargaHoraria: 60, turmas: [turma('01', ['5M12'])] },
    ];
    const resExtras = calc.gerarGrades(pedidosExtras, { maxHoras: 360, diversificar: true });
    assert.equal(resExtras.parcial, true);
    assert.deepEqual(
        resExtras.grupos.map((g) => g.map((item) => item.codigo)),
        [
            ['OBR', 'E2', 'E3'],
            ['OBR', 'E1'],
        ],
    );

    // Obrigatórias acima do limite geram grades parciais máximas dentro do teto e preenchem o restante com extras
    const pedidosParciais = [
        { codigo: 'O1', obrigatoria: true, cargaHoraria: 90, turmas: [turma('01', ['2M12'])] },
        { codigo: 'O2', obrigatoria: true, cargaHoraria: 60, turmas: [turma('01', ['3M12'])] },
        { codigo: 'E1', obrigatoria: false, cargaHoraria: 30, turmas: [turma('01', ['4M12'])] },
    ];
    const resParcial = calc.gerarGrades(pedidosParciais, { maxHoras: 120 });
    assert.equal(resParcial.parcial, true);
    assert.deepEqual(
        resParcial.grupos.map((g) => g.map((item) => item.codigo)),
        [
            ['O1', 'E1'],
            ['O2', 'E1'],
        ],
    );

    // Disciplina sem carga horária (null) não bloqueia a geração
    const comSemCarga = calc.gerarGrades(
        [
            { codigo: 'A', obrigatoria: true, cargaHoraria: 60, turmas: [turma('01', ['2M12'])] },
            { codigo: 'B', obrigatoria: true, cargaHoraria: null, turmas: [turma('01', ['3M12'])] },
        ],
        { maxHoras: 60 },
    );
    assert.equal(comSemCarga.grupos.length, 1);
    assert.deepEqual(
        comSemCarga.grupos[0].map((item) => item.codigo),
        ['A', 'B'],
    );

    // Diagnóstico claro quando nenhuma disciplina cabe no limite de horas
    const nenhum = calc.gerarGrades(
        [{ codigo: 'A', obrigatoria: true, cargaHoraria: 60, turmas: [turma('01', ['2M12'])] }],
        { maxHoras: 30 },
    );
    assert.equal(nenhum.grupos.length, 0);
    assert.match(nenhum.diagnostico, /limite de 30 h/i);

    // Validação rejeita maxHoras e cargaHoraria inválidos
    assert.throws(() => calc.gerarGrades(pedidosExtras, { maxHoras: 0 }), /limite de horas/i);
    assert.throws(() => calc.gerarGrades(pedidosExtras, { maxHoras: -15 }), /limite de horas/i);
    assert.throws(
        () => calc.gerarGrades([{ codigo: 'A', obrigatoria: true, cargaHoraria: -30, turmas: [] }]),
        /carga horária/i,
    );
});

test('variações de turma de uma extra não escondem combinação com mais extras dentro de maxHoras', () => {
    const muitasTurmas = Array.from({ length: 25 }, (_, i) =>
        turma(String(i + 1), [String(2 + (i % 5)) + 'T' + (1 + Math.floor(i / 5))]),
    );
    const pedidos = [
        { codigo: 'O1', obrigatoria: true, cargaHoraria: 240, turmas: [turma('01', ['2M12'])] },
        { codigo: 'O2', obrigatoria: true, cargaHoraria: 240, turmas: [turma('01', ['3M12'])] },
        { codigo: 'E90', obrigatoria: false, cargaHoraria: 90, turmas: muitasTurmas },
        { codigo: 'E60A', obrigatoria: false, cargaHoraria: 60, turmas: [turma('01', ['4M12'])] },
        { codigo: 'E60B', obrigatoria: false, cargaHoraria: 60, turmas: [turma('01', ['5M12'])] },
    ];
    const resultado = calc.gerarGrades(pedidos, { maxHoras: 360, diversificar: true });
    const primeirasDuas = resultado.grupos.slice(0, 2).map((g) => g.map((item) => item.codigo));
    assert.deepEqual(primeirasDuas, [
        ['O1', 'E60A', 'E60B'],
        ['O2', 'E60A', 'E60B'],
    ]);
});

test('prioriza globalmente mais extras sem depender da ordem das turmas da obrigatória', () => {
    const t1 = turma('1', ['2M1']);
    const t2 = turma('2', ['2N4']);
    const slots = [];
    for (const d of [2, 3, 4, 5, 6]) {
        for (const p of ['M1', 'M2', 'M3', 'M4', 'M5', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'N1', 'N2', 'N3']) {
            if (!(d === 2 && p === 'M1') && !(d === 2 && p === 'N4')) slots.push(`${d}${p}`);
        }
    }
    // 10 extras flexíveis (4 turmas cada) antes de E0 (conflita com t1) e E1/E2 (conflitam entre si):
    // com t1 cabem no máximo 11 extras (12 disciplinas); com t2 cabem 12 extras (13 disciplinas).
    const extras = [
        ...Array.from({ length: 10 }, (_, i) => ({
            codigo: `E${i + 3}`,
            obrigatoria: false,
            turmas: [0, 1, 2, 3].map((k) => turma(String(k + 1), [slots[1 + i * 4 + k]])),
        })),
        { codigo: 'E0', obrigatoria: false, turmas: [turma('1', ['2M1'])] },
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', [slots[0]])] },
        { codigo: 'E2', obrigatoria: false, turmas: [turma('1', [slots[0]])] },
    ];
    for (const turmasO1 of [
        [t1, t2],
        [t2, t1],
    ]) {
        const res = calc.gerarGrades([{ codigo: 'O1', obrigatoria: true, turmas: turmasO1 }, ...extras], {
            diversificar: true,
        });
        assert.equal(res.grupos.length, 20);
        assert.equal(res.grupos[0].length, 13);
        assert.equal(res.grupos[0][0].turmas[0].numero, '2');
        assert.equal(res.cortadoPorNos, false);
        assert.ok(res.explorados < 15000);
    }
});

test('sem maxHoras mantém desempate original sem favorecer maior carga horária', () => {
    const pedidos = [
        { codigo: 'O1', obrigatoria: true, cargaHoraria: 60, turmas: [turma('1', ['2M12'])] },
        { codigo: 'O2', obrigatoria: true, cargaHoraria: 90, turmas: [turma('1', ['2M12'])] },
    ];
    for (const opcoes of [
        {},
        { ordenar: 'menos-dias', diversificar: true },
        { ordenar: 'menos-janelas', diversificar: true },
        { ordenar: 'mais-cedo', diversificar: true },
        { ordenar: 'variedade', diversificar: true },
    ]) {
        const semLimite = calc.gerarGrades(pedidos, opcoes);
        assert.deepEqual(
            semLimite.grupos.map((g) => g[0].codigo),
            ['O1', 'O2'],
        );
    }
    const comLimite = calc.gerarGrades(pedidos, { maxHoras: 360, ordenar: 'menos-dias', diversificar: true });
    assert.deepEqual(
        comLimite.grupos.map((g) => g[0].codigo),
        ['O2', 'O1'],
    );

    // Extras empatadas em dias, janelas e horário preservam a ordem original mesmo quando a 2ª tem menos turmas
    const extrasEmpatadas = [
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', ['2M12']), turma('2', ['2M34'])] },
        { codigo: 'E2', obrigatoria: false, turmas: [turma('1', ['2M1234'])] },
    ];
    for (const opcoes of [
        {},
        { ordenar: 'menos-dias', diversificar: true },
        { ordenar: 'menos-janelas', diversificar: true },
        { ordenar: 'mais-cedo', diversificar: true },
        { ordenar: 'variedade', diversificar: true },
    ]) {
        const res = calc.gerarGrades(extrasEmpatadas, opcoes);
        assert.equal(res.grupos[0][0].codigo, 'E1');
    }
});

test('não retorna vazio quando extras conflitam entre si após muitas extras flexíveis ou sob orçamento apertado', () => {
    const slots = [];
    for (const d of [2, 3, 4, 5, 6]) {
        for (const p of ['M1', 'M2', 'M3', 'M4', 'M5', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'N1', 'N2', 'N3', 'N4']) {
            slots.push(`${d}${p}`);
        }
    }
    const o1 = { codigo: 'O1', obrigatoria: true, turmas: [turma('1', ['2M2'])] };
    const flexiveis = Array.from({ length: 8 }, (_, i) => ({
        codigo: `F${i}`,
        obrigatoria: false,
        turmas: [0, 1, 2].map((k) => turma(String(k + 1), [slots[10 + i * 4 + k]])),
    }));
    // Duas extras que sempre conflitam entre si (em 2M1) com mais turmas que as flexíveis e no final da lista
    const c1 = {
        codigo: 'C1',
        obrigatoria: false,
        turmas: [0, 1, 2, 3, 4].map((k) => turma(String(k + 1), ['2M1', slots[50 + k]])),
    };
    const c2 = {
        codigo: 'C2',
        obrigatoria: false,
        turmas: [0, 1, 2, 3, 4].map((k) => turma(String(k + 1), ['2M1', slots[55 + k]])),
    };
    const res = calc.gerarGrades([o1, ...flexiveis, c1, c2], { diversificar: true });
    assert.equal(res.grupos.length, 20);
    assert.equal(res.grupos[0].length, 10);
    assert.equal(res.cortadoPorNos, false);
    assert.ok(res.explorados < 25000);

    // Mesmo em armadilha combinatória severa (14 extras disputando 4 horários) com maxNos apertado, retorna grade válida
    const disputa = Array.from({ length: 14 }, (_, i) => ({
        codigo: `T${i}`,
        obrigatoria: false,
        turmas: ['4M1', '4M2', '4M3', '4M4'].map((s, k) => turma(String(k + 1), [s])),
    }));
    const apertado = calc.gerarGrades([o1, ...disputa], { maxNos: 500, diversificar: true });
    assert.ok(apertado.grupos.length >= 1);
    assert.equal(apertado.grupos[0].length, 5);
    assert.ok(apertado.explorados <= 500);
    assert.equal(apertado.truncado, true);
    assert.equal(apertado.cortadoPorNos, true);
    assert.equal(apertado.confirmado, false);
});

test('compara gerarGrades com busca completa em casos pequenos para todos os critérios de otimização', () => {
    const chaveHorario = (t) => {
        const h = calc.horariosTurma(t);
        return h.temDatas
            ? h.faixas
                  .map((f) => `${f.chave}@${f.inicioData ?? ''}-${f.fimData ?? ''}`)
                  .sort()
                  .join(',')
            : h.blocos.map((b) => b.dia + b.periodo).join(',');
    };
    const assinaturaGrupo = (g) => g.map((item) => `${item.codigo}:${chaveHorario(item.turmas[0])}`).join('|');

    const enumerarBruto = (pedidos, { ordenar, maxHoras = null, maxResultados = 20 }) => {
        const eps = 1e-9;
        const prep = pedidos.map((p, ordem) => {
            const mapa = new Map();
            for (const t of p.turmas) {
                const k = chaveHorario(t);
                if (!mapa.has(k)) mapa.set(k, { idxOriginal: mapa.size, turmas: [] });
                mapa.get(k).turmas.push(t);
            }
            return { ...p, ordem, horarios: [...mapa.values()] };
        });
        const obrig = prep.filter((p) => p.obrigatoria);
        const extras = prep.filter((p) => !p.obrigatoria);
        const peso = (p) => (Number.isFinite(p.cargaHoraria) ? p.cargaHoraria : 0);
        const conflitaLista = (escolhas, h) =>
            escolhas.some((e) => calc.turmasConflitam(e.horario.turmas[0], h.turmas[0]));
        const validas = [];
        const escolhas = [];
        const horasAtuais = () => escolhas.reduce((s, e) => s + peso(e.pedido), 0);

        const recExtras = (idx) => {
            if (idx === extras.length) {
                if (!escolhas.length) return;
                const hAtual = horasAtuais();
                const ordenadas = [...escolhas].sort((a, b) => a.pedido.ordem - b.pedido.ordem);
                const grupo = ordenadas.map((e) => ({ codigo: e.pedido.codigo, turmas: e.horario.turmas }));
                const av = calc.avaliarGrade(grupo);
                const metrica = { 'menos-dias': 'dias', 'menos-janelas': 'janelas', 'mais-cedo': 'mediaInicio' }[
                    ordenar
                ];
                for (const ex of extras) {
                    if (escolhas.some((e) => e.pedido.codigo === ex.codigo)) continue;
                    if (maxHoras !== null && hAtual + peso(ex) > maxHoras + eps) continue;
                    for (const h of ex.horarios) {
                        if (conflitaLista(escolhas, h)) continue;
                        const ampliada = calc.avaliarGrade([...grupo, { codigo: ex.codigo, turmas: h.turmas }]);
                        if (ampliada[metrica] <= av[metrica] + eps) return;
                    }
                }
                validas.push({
                    obrig: ordenadas.filter((e) => e.pedido.obrigatoria).length,
                    total: ordenadas.length,
                    dias: av.dias,
                    janelas: av.janelas,
                    mediaInicio: av.mediaInicio,
                    horas: maxHoras !== null ? hAtual : 0,
                    obrigOrdem: ordenadas.filter((e) => e.pedido.obrigatoria).map((e) => e.pedido.ordem),
                    extrasOrdem: ordenadas.filter((e) => !e.pedido.obrigatoria).map((e) => e.pedido.ordem),
                    ordemTurmas: ordenadas.map((e) => e.horario.idxOriginal),
                    grupo,
                });
                return;
            }
            const item = extras[idx];
            if (maxHoras === null || horasAtuais() + peso(item) <= maxHoras + eps) {
                for (const h of item.horarios) {
                    if (conflitaLista(escolhas, h)) continue;
                    escolhas.push({ pedido: item, horario: h });
                    recExtras(idx + 1);
                    escolhas.pop();
                }
            }
            recExtras(idx + 1);
        };

        const recObrig = (idx) => {
            if (idx === obrig.length) {
                recExtras(0);
                return;
            }
            const item = obrig[idx];
            if (maxHoras === null || horasAtuais() + peso(item) <= maxHoras + eps) {
                for (const h of item.horarios) {
                    if (conflitaLista(escolhas, h)) continue;
                    escolhas.push({ pedido: item, horario: h });
                    recObrig(idx + 1);
                    escolhas.pop();
                }
            }
            recObrig(idx + 1);
        };
        recObrig(0);

        const maxObrig = validas.reduce((m, v) => Math.max(m, v.obrig), 0);
        const filtradas = validas.filter((v) => v.obrig === maxObrig);
        const cmpList = (a, b) => {
            for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
            return a.length - b.length;
        };
        filtradas.sort((a, b) => {
            const dQ = b.obrig - a.obrig;
            if (dQ) return dQ;
            if (ordenar === 'menos-dias') {
                const d = a.dias - b.dias || b.total - a.total || a.janelas - b.janelas;
                if (d) return d;
            } else if (ordenar === 'menos-janelas') {
                const d = a.janelas - b.janelas || b.total - a.total || a.dias - b.dias;
                if (d) return d;
            } else if (ordenar === 'mais-cedo') {
                const dM = a.mediaInicio - b.mediaInicio;
                if (Math.abs(dM) > eps) return dM;
            }
            return (
                b.total - a.total ||
                (maxHoras !== null ? b.horas - a.horas : 0) ||
                cmpList(a.obrigOrdem, b.obrigOrdem) ||
                cmpList(a.extrasOrdem, b.extrasOrdem) ||
                cmpList(a.ordemTurmas, b.ordemTurmas)
            );
        });
        return filtradas.slice(0, maxResultados).map((v) => v.grupo);
    };

    // Caso A: inclui turma que fecha janela (2M34 fecha 2M12 + 2M5), blocos de tamanhos variados e extras em conflito
    const casoA = [
        {
            codigo: 'O1',
            obrigatoria: true,
            turmas: [turma('1', ['2M12', '2M5']), turma('2', ['24M12']), turma('3', ['35T12']), turma('4', ['2N12'])],
        },
        {
            codigo: 'O2',
            obrigatoria: true,
            turmas: [turma('1', ['2M34']), turma('2', ['4M34', '6M34']), turma('3', ['3T34'])],
        },
        {
            codigo: 'O3',
            obrigatoria: true,
            turmas: [turma('1', ['2T12']), turma('2', ['4M12']), turma('3', ['24M34'])],
        },
        {
            codigo: 'E1',
            obrigatoria: false,
            turmas: [turma('1', ['2M12']), turma('2', ['5M12'])],
        },
        {
            codigo: 'E2',
            obrigatoria: false,
            turmas: [turma('1', ['5M12']), turma('2', ['6T12'])],
        },
    ];
    for (const ordenar of ['menos-dias', 'menos-janelas', 'mais-cedo']) {
        for (const maxResultados of [5, 20]) {
            const esperado = enumerarBruto(casoA, { ordenar, maxResultados });
            const obtido = calc.gerarGrades(casoA, { ordenar, maxResultados });
            assert.equal(obtido.confirmado, true, `Caso A ${ordenar} top-${maxResultados}`);
            assert.equal(obtido.cortadoPorTempo, false);
            assert.equal(obtido.cortadoPorNos, false);
            assert.deepEqual(
                obtido.grupos.map(assinaturaGrupo),
                esperado.map(assinaturaGrupo),
                `Caso A ${ordenar} top-${maxResultados}`,
            );
        }
    }

    // Caso B: com maxHoras e obrigatórias parciais + extras
    const casoB = [
        {
            codigo: 'O1',
            obrigatoria: true,
            cargaHoraria: 90,
            turmas: [turma('1', ['2M12', '4M12']), turma('2', ['2T12', '2T34'])],
        },
        {
            codigo: 'O2',
            obrigatoria: true,
            cargaHoraria: 90,
            turmas: [turma('1', ['3M12', '5M12']), turma('2', ['2T56', '3T12'])],
        },
        {
            codigo: 'O3',
            obrigatoria: true,
            cargaHoraria: 120,
            turmas: [turma('1', ['2M34', '4M34']), turma('2', ['6M12'])],
        },
        {
            codigo: 'E1',
            obrigatoria: false,
            cargaHoraria: 60,
            turmas: [turma('1', ['2M5', '4M5']), turma('2', ['3T34'])],
        },
        {
            codigo: 'E2',
            obrigatoria: false,
            cargaHoraria: 30,
            turmas: [turma('1', ['2M34']), turma('2', ['5T12'])],
        },
    ];
    for (const ordenar of ['menos-dias', 'menos-janelas', 'mais-cedo']) {
        const esperado = enumerarBruto(casoB, { ordenar, maxHoras: 240, maxResultados: 6 });
        const obtido = calc.gerarGrades(casoB, { ordenar, maxHoras: 240, maxResultados: 6 });
        assert.equal(obtido.confirmado, true, `Caso B ${ordenar}`);
        assert.deepEqual(obtido.grupos.map(assinaturaGrupo), esperado.map(assinaturaGrupo), `Caso B ${ordenar}`);
    }

    // Caso C: horários com faixas de datas (horariosPeriodos) compartilhando o mesmo slot em datas disjuntas
    const casoC = [
        {
            codigo: 'D1',
            obrigatoria: true,
            turmas: [
                turma('1', ['2M12'], {
                    horariosPeriodos: [{ horarios: ['2M12'], inicio: '2026-08-01', fim: '2026-09-15' }],
                }),
                turma('2', ['4T12']),
            ],
        },
        {
            codigo: 'D2',
            obrigatoria: true,
            turmas: [
                turma('1', ['2M12'], {
                    horariosPeriodos: [{ horarios: ['2M12'], inicio: '2026-10-01', fim: '2026-11-15' }],
                }),
                turma('2', ['2M5']),
            ],
        },
        {
            codigo: 'D3',
            obrigatoria: true,
            turmas: [turma('1', ['2M34']), turma('2', ['3N12'])],
        },
    ];
    for (const ordenar of ['menos-dias', 'menos-janelas', 'mais-cedo']) {
        const esperado = enumerarBruto(casoC, { ordenar, maxResultados: 4 });
        const obtido = calc.gerarGrades(casoC, { ordenar, maxResultados: 4 });
        assert.equal(obtido.confirmado, true, `Caso C ${ordenar}`);
        assert.deepEqual(obtido.grupos.map(assinaturaGrupo), esperado.map(assinaturaGrupo), `Caso C ${ordenar}`);
    }

    // Caso D: obrigatórias parciais empatadas em dias, janelas e carga preservam a ordem original das obrigatórias
    const casoD = [
        {
            codigo: 'E0',
            obrigatoria: false,
            cargaHoraria: null,
            turmas: [turma('1', ['6M3', '6N4']), turma('2', ['2T3', '6T6'])],
        },
        {
            codigo: 'E1',
            obrigatoria: false,
            cargaHoraria: 30,
            turmas: [turma('1', ['3M3', '3N4']), turma('2', ['3T1'])],
        },
        {
            codigo: 'O1',
            obrigatoria: true,
            cargaHoraria: 60,
            turmas: [turma('1', ['4T1']), turma('2', ['2T5', '6T5']), turma('3', ['5T2'])],
        },
        { codigo: 'O2', obrigatoria: true, cargaHoraria: 60, turmas: [turma('1', ['6M5']), turma('2', ['2N1'])] },
        {
            codigo: 'O3',
            obrigatoria: true,
            cargaHoraria: 60,
            turmas: [turma('1', ['3N1', '3N4']), turma('2', ['2M5', '2T4'])],
        },
    ];
    for (const ordenar of ['menos-dias', 'menos-janelas', 'mais-cedo']) {
        const esperado = enumerarBruto(casoD, { ordenar, maxHoras: 150, maxResultados: 3 });
        const obtido = calc.gerarGrades(casoD, { ordenar, maxHoras: 150, maxResultados: 3 });
        assert.equal(obtido.confirmado, true, `Caso D ${ordenar}`);
        assert.deepEqual(obtido.grupos.map(assinaturaGrupo), esperado.map(assinaturaGrupo), `Caso D ${ordenar}`);
    }
});

test('respeita maxTempoMs com relógio controlado e garante retorno válido no corte', () => {
    const slots = [];
    for (const d of [2, 3, 4, 5, 6]) {
        for (const p of ['M1', 'M2', 'M3', 'M4', 'M5', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'N1', 'N2', 'N3', 'N4']) {
            slots.push(`${d}${p}`);
        }
    }
    const pedidos = Array.from({ length: 6 }, (_, i) => ({
        codigo: `M${i + 1}`,
        obrigatoria: true,
        turmas: Array.from({ length: 10 }, (__, k) => turma(String(k + 1), [slots[i * 10 + k]])),
    }));

    for (const opcoes of [
        { ordenar: 'menos-dias', diversificar: false },
        { ordenar: 'menos-janelas', diversificar: false },
        { ordenar: 'mais-cedo', diversificar: false },
        { ordenar: 'variedade', diversificar: true },
    ]) {
        let tempo = 0;
        const agora = () => {
            const atual = tempo;
            tempo += 60;
            return atual;
        };
        const res = calc.gerarGrades(pedidos, { ...opcoes, maxTempoMs: 1000, agora });
        assert.equal(res.cortadoPorTempo, true, `corte por tempo em ${opcoes.ordenar}`);
        assert.equal(res.confirmado, false);
        assert.equal(res.truncado, true);
        assert.ok(res.grupos.length > 0);
        for (const g of res.grupos) {
            assert.equal(g.length, 6);
            for (let i = 0; i < g.length; i++) {
                for (let j = i + 1; j < g.length; j++) {
                    assert.equal(calc.turmasConflitam(g[i].turmas[0], g[j].turmas[0]), false);
                }
            }
        }
    }

    // Quando o tempo vence antes de concluir o nível superior, o passe guloso reservado ainda devolve grade válida
    const o1 = { codigo: 'O1', obrigatoria: true, turmas: [turma('1', ['2M1'])] };
    const disputa = Array.from({ length: 12 }, (_, i) => ({
        codigo: `D${i}`,
        obrigatoria: false,
        turmas: ['4M1', '4M2', '4M3'].map((s, k) => turma(String(k + 1), [s])),
    }));
    let relogio = 0;
    const agoraRapido = () => {
        const atual = relogio;
        relogio += 250;
        return atual;
    };
    const resGuloso = calc.gerarGrades([o1, ...disputa], {
        ordenar: 'menos-dias',
        maxTempoMs: 1000,
        agora: agoraRapido,
    });
    assert.equal(resGuloso.cortadoPorTempo, true);
    assert.equal(resGuloso.confirmado, false);
    assert.equal(resGuloso.truncado, true);
    assert.ok(resGuloso.grupos.length >= 1);
    assert.equal(resGuloso.grupos[0].length, 4);

    assert.throws(() => calc.gerarGrades(pedidos, { maxTempoMs: 0 }), /limites/i);
    assert.throws(() => calc.gerarGrades(pedidos, { maxTempoMs: -10 }), /limites/i);
});

test('modo Variedade mantém diversidade entre turnos e ramos sem limitar candidatas antes da seleção', () => {
    // 6 turmas em M/T/N na primeira disciplina e 4 turmas em cada uma das outras 4 (1.536 grades válidas):
    // o limite antigo de 120 candidatas ficava preso apenas na 1ª turma (Manhã).
    const pedidos = [
        {
            codigo: 'OBR1',
            obrigatoria: true,
            turmas: [
                turma('1', ['2M12']),
                turma('2', ['2M34']),
                turma('3', ['2T12']),
                turma('4', ['2T34']),
                turma('5', ['2N12']),
                turma('6', ['2N34']),
            ],
        },
        {
            codigo: 'OBR2',
            obrigatoria: true,
            turmas: [turma('1', ['3M12']), turma('2', ['3M34']), turma('3', ['3T12']), turma('4', ['3N12'])],
        },
        {
            codigo: 'OBR3',
            obrigatoria: true,
            turmas: [turma('1', ['4M12']), turma('2', ['4M34']), turma('3', ['4T12']), turma('4', ['4N12'])],
        },
        {
            codigo: 'OBR4',
            obrigatoria: true,
            turmas: [turma('1', ['5M12']), turma('2', ['5M34']), turma('3', ['5T12']), turma('4', ['5N12'])],
        },
        {
            codigo: 'OBR5',
            obrigatoria: true,
            turmas: [turma('1', ['6M12']), turma('2', ['6M34']), turma('3', ['6T12']), turma('4', ['6N12'])],
        },
    ];
    const res = calc.gerarGrades(pedidos, { ordenar: 'variedade', diversificar: true });
    assert.equal(res.grupos.length, 20);
    assert.equal(res.confirmado, false);
    assert.equal(res.truncado, true);
    const turnosObr1 = new Set(
        res.grupos.map(
            (g) => calc.horariosTurma(g.find((item) => item.codigo === 'OBR1').turmas[0]).blocos[0].periodo[0],
        ),
    );
    assert.deepEqual([...turnosObr1].sort(), ['M', 'N', 'T']);
});

test('preparo e análise de conflitos com faixas de datas obedecem ao mesmo prazo e retornam grade válida', () => {
    const pedidosDatas = Array.from({ length: 20 }, (_, i) => ({
        codigo: `DT${i + 1}`,
        obrigatoria: true,
        turmas: Array.from({ length: 30 }, (__, k) => {
            const base = new Date(Date.UTC(2026 + Math.floor(i / 6), (i % 6) * 2, 1 + k));
            const fim = new Date(base.getTime() + 86400000 * 3);
            const iso = (d) => d.toISOString().slice(0, 10);
            return turma(String(k + 1), ['23456M12345'], {
                horariosPeriodos: [{ horarios: ['23456M12345'], inicio: iso(base), fim: iso(fim) }],
            });
        }),
    }));

    // Mesmo quando a análise de conflitos atinge sua fatia do prazo, a busca prossegue e devolve grades válidas sem estourar o teto
    let relogioAnalise = 0;
    let chamadas = 0;
    const resAnaliseCortada = calc.gerarGrades(pedidosDatas, {
        ordenar: 'menos-dias',
        maxTempoMs: 1000,
        agora: () => {
            chamadas++;
            if (chamadas > 40) relogioAnalise += 15;
            return relogioAnalise;
        },
    });
    assert.ok(resAnaliseCortada.grupos.length > 0);
    assert.equal(resAnaliseCortada.grupos[0].length, 20);
    assert.equal(resAnaliseCortada.cortadoPorTempo, true);
    assert.equal(resAnaliseCortada.confirmado, false);

    // Se o prazo vencer já no preparo de turmas com datas, interrompe imediatamente sem iniciar busca pós-prazo
    let relogioPrep = 0;
    let chamadasAposPrazo = 0;
    const resPrepCortado = calc.gerarGrades(pedidosDatas, {
        ordenar: 'menos-dias',
        maxTempoMs: 1000,
        agora: () => {
            const atual = relogioPrep;
            if (atual >= 1000) chamadasAposPrazo++;
            relogioPrep += 120;
            return atual;
        },
    });
    assert.equal(resPrepCortado.cortadoPorTempo, true);
    assert.equal(resPrepCortado.confirmado, false);
    assert.equal(resPrepCortado.grupos.length, 0);
    assert.ok(resPrepCortado.explorados < 300);
    assert.equal(chamadasAposPrazo, 1);

    // Se o preparo termina dentro do prazo, a grade inicial viável é guardada cedo e devolvida caso a busca estoure 1 s
    let relogioBusca = 0;
    let chamadasBusca = 0;
    let aposPrazoBusca = 0;
    const resInicialSalva = calc.gerarGrades(pedidosDatas, {
        ordenar: 'menos-dias',
        maxTempoMs: 1000,
        agora: () => {
            chamadasBusca++;
            if (chamadasBusca > 100) relogioBusca += 250;
            if (relogioBusca >= 1000) aposPrazoBusca++;
            return relogioBusca;
        },
    });
    assert.equal(resInicialSalva.cortadoPorTempo, true);
    assert.equal(resInicialSalva.confirmado, false);
    assert.ok(resInicialSalva.grupos.length >= 1);
    assert.equal(resInicialSalva.grupos[0].length, 20);
    assert.ok(aposPrazoBusca <= 2);
});

test('preenche vagas restantes abaixo de 20 após completas sem explodir em extras sem conflito', () => {
    // 1 obrigatória com duas turmas + 1 extra que só encaixa na 2ª turma:
    // Apenas Menos dias favorece a alternativa de um dia. Nos empates, a extra vence.
    const pedidos = [
        { codigo: 'O1', obrigatoria: true, turmas: [turma('1', ['2M12']), turma('2', ['3M12'])] },
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', ['2M12'])] },
    ];
    for (const opcoes of [
        { ordenar: 'menos-dias', diversificar: false, esperaConfirmado: true },
        { ordenar: 'menos-janelas', diversificar: false, esperaConfirmado: true },
        { ordenar: 'mais-cedo', diversificar: false, esperaConfirmado: true },
        { ordenar: 'variedade', diversificar: true, esperaConfirmado: false },
    ]) {
        const res = calc.gerarGrades(pedidos, opcoes);
        assert.equal(res.confirmado, opcoes.esperaConfirmado, opcoes.ordenar);
        assert.deepEqual(
            res.grupos.map((g) => g.map((item) => `${item.codigo}:${item.turmas[0].numero}`)),
            opcoes.ordenar === 'menos-dias' ? [['O1:1'], ['O1:2'], ['O1:2', 'E1:1']] : [['O1:2', 'E1:1'], ['O1:1']],
            opcoes.ordenar,
        );
    }

    // 1 obrigatória + 19 extras sem conflito: descer níveis abaixo da completa não deve causar explosão combinatória
    const slots = [];
    for (const d of [2, 3, 4, 5, 6]) {
        for (const p of ['M1', 'M2', 'M3', 'M4', 'M5', 'T1', 'T2']) slots.push(`${d}${p}`);
    }
    const semConflito = [
        { codigo: 'O1', obrigatoria: true, turmas: [turma('1', [slots[0]])] },
        ...Array.from({ length: 19 }, (_, i) => ({
            codigo: `E${i + 1}`,
            obrigatoria: false,
            turmas: [turma('1', [slots[i + 1]])],
        })),
    ];
    const resSemConflito = calc.gerarGrades(semConflito, { ordenar: 'menos-dias' });
    assert.deepEqual(
        resSemConflito.grupos.map((g) => [calc.avaliarGrade(g).dias, g.length]),
        [
            [1, 7],
            [2, 14],
            [2, 13],
            [3, 20],
        ],
    );
    assert.equal(resSemConflito.confirmado, true);
    assert.equal(resSemConflito.cortadoPorNos, false);
    assert.ok(resSemConflito.explorados < 500);
});

test('disponibilidade bloqueia qualquer período da turma e desempata sem mudar a prioridade principal', () => {
    const pedidos = [
        {
            codigo: 'A',
            turmas: [turma('01', ['2M12']), turma('02', ['3M12']), turma('03', ['4M12']), turma('04', ['5M13'])],
        },
    ];
    const opcoes = {
        ordenar: 'menos-janelas',
        disponibilidade: {
            '2M1': 'evitar',
            '3M2': 'bloquear',
            '4M1': 'preferir',
            '5M1': 'preferir',
            '5M3': 'preferir',
        },
    };
    const { grupos } = calc.gerarGrades(pedidos, opcoes);
    assert.deepEqual(
        grupos.map((g) => g[0].turmas[0].numero),
        ['03', '01', '04'],
    );
    assert.equal(calc.gerarGrades(pedidos, { ...opcoes, maxResultados: 1 }).grupos[0][0].turmas[0].numero, '03');
});

test('turma fixada permanece em grades parciais mesmo como extra ou com orçamento curto', () => {
    const fixa = turma('02', ['2M12']);
    const pedidos = [
        { codigo: 'B', turmas: [turma('01', ['2M1'])] },
        { codigo: 'C', turmas: [turma('01', ['3M1']), turma('02', ['4M1'])] },
        { codigo: 'A', turmas: [turma('01', ['5M1']), fixa], obrigatoria: false, fixada: calc.idTurma('A', fixa) },
    ];
    for (const ordenar of ['menos-janelas', 'menos-dias', 'mais-cedo', 'variedade']) {
        for (const maxNos of [3, 3000000]) {
            const { grupos } = calc.gerarGrades(pedidos, { ordenar, maxNos });
            if (maxNos > 3) assert.ok(grupos.length);
            for (const grupo of grupos) {
                assert.deepEqual(grupo.find((d) => d.codigo === 'A')?.turmas, [fixa]);
                assert.ok(!grupo.some((d) => d.codigo === 'B'));
            }
        }
    }
});

test('fixações incompatíveis, indisponíveis ou acima do limite não geram grades sem o cadeado', () => {
    const fixar = (codigo, horarios = ['2M1']) => {
        const t = turma('01', horarios);
        return { codigo, turmas: [t], cargaHoraria: 60, fixada: calc.idTurma(codigo, t) };
    };
    assert.throws(() => calc.gerarGrades([fixar('A'), fixar('B')]), /Conflito.*A.*B|Conflito.*B.*A/);
    for (const opcoes of [{ diasBloqueados: [2] }, { turnos: ['T'] }, { diasBloqueados: [2], turnos: ['N'] }]) {
        const bloqueada = { codigo: 'B', turmas: [turma('01', ['2M2'])] };
        const permitida = { codigo: 'C', turmas: [turma('01', opcoes.turnos?.includes('N') ? ['3N1'] : ['3T1'])] };
        const { grupos } = calc.gerarGrades([fixar('A'), bloqueada, permitida], opcoes);
        assert.equal(grupos.length, 1);
        assert.deepEqual(grupos[0].map((d) => d.codigo).sort(), ['A', 'C']);
        assert.deepEqual(
            calc.gerarGrades([fixar('A')], opcoes).grupos[0].map((d) => d.codigo),
            ['A'],
        );
    }
    for (const disponibilidade of [{ M1: 'bloquear' }, { '2M1': 'bloquear', '3M1': 'bloquear' }]) {
        const outra = { codigo: 'B', turmas: [turma('01', ['3M1'])] };
        const livre = { codigo: 'C', turmas: [turma('01', ['2M2'])] };
        const { grupos } = calc.gerarGrades([fixar('A'), outra, livre], { disponibilidade });
        assert.deepEqual(grupos[0].map((d) => d.codigo).sort(), ['A', 'C']);
        assert.match(calc.gerarGrades([outra], { disponibilidade }).diagnostico, /Não quero/);
    }
    assert.throws(() => calc.gerarGrades([fixar('A')], { maxHoras: 30 }), /limite de horas/);
    assert.throws(() => calc.gerarGrades([{ ...fixar('A'), turmas: [] }]), /indisponível/);
    assert.throws(() => calc.gerarGrades([fixar('A', [])]), /indisponível/);
});

test('menos janelas vence mais extras mesmo com uma única vaga nos resultados', () => {
    const pedidos = [
        { codigo: 'FGA0313', turmas: [turma('02', ['35M34']), turma('01', ['35M12'])] },
        { codigo: 'FGA0170', turmas: [turma('02', ['46M5', '46T1'])] },
        { codigo: 'FGA0003', turmas: [turma('02', ['24T45'])] },
        { codigo: 'FGA0030', turmas: [turma('02', ['26M12']), turma('01', ['35M12'])] },
        { codigo: 'FGA0173', turmas: [turma('02', ['35T45'])] },
        { codigo: 'FGA0265', obrigatoria: false, turmas: [turma('01', ['35M12'])] },
        { codigo: 'FGA0060', turmas: [turma('03', ['24T23'])] },
    ];
    for (const maxResultados of [1, 2, 20]) {
        const { grupos, confirmado } = calc.gerarGrades(pedidos, { ordenar: 'menos-janelas', maxResultados });
        assert.equal(confirmado, true);
        assert.deepEqual(
            grupos.map((g) => [g.length, calc.avaliarGrade(g).janelas]),
            [
                [6, 8],
                [7, 14],
                [6, 18],
            ].slice(0, maxResultados),
        );
    }
});

test('mais cedo prefere a média menor antes das extras e preserva obrigatórias', () => {
    const pedidos = [
        { codigo: 'A', turmas: [turma('01', ['2M1']), turma('02', ['2T1'])] },
        { codigo: 'B', turmas: [turma('01', ['3N4'])] },
        { codigo: 'E', obrigatoria: false, turmas: [turma('01', ['2M1', '3N3'])] },
    ];
    const { grupos } = calc.gerarGrades(pedidos, { ordenar: 'mais-cedo', maxResultados: 1 });
    assert.deepEqual(
        grupos[0].map((d) => d.codigo),
        ['A', 'B'],
    );
    assert.equal(grupos[0][0].turmas[0].numero, '01');
});

test('uma extra viável só é dispensável se piorar o critério escolhido', () => {
    for (const [ordenar, horario] of [
        ['menos-janelas', '2M5'],
        ['menos-dias', '3M1'],
        ['mais-cedo', '2N4'],
    ]) {
        const pedidos = [
            { codigo: 'O', turmas: [turma('01', ['2M1'])] },
            { codigo: 'E', obrigatoria: false, turmas: [turma('01', [horario])] },
        ];
        for (const maxResultados of [1, 20]) {
            const { grupos } = calc.gerarGrades(pedidos, { ordenar, maxResultados });
            assert.deepEqual(
                grupos.map((g) => g.length),
                [1, 2].slice(0, maxResultados),
                ordenar,
            );
        }
        assert.deepEqual(
            calc.gerarGrades(pedidos, { ordenar: 'variedade' }).grupos.map((g) => g.length),
            [2],
        );
    }
});

test('co-requisitos mútuos e unidirecionais nunca geram metade inválida e permitem desbloqueio', () => {
    const codigosDe = (res) => res.grupos.map((g) => g.map((d) => d.codigo).sort());

    // Mútuo (FGA0071 <-> FGA0073): em grade parcial, entram as duas ou nenhuma (nunca {A, C} nem {B, C})
    const mutuo = [
        { codigo: 'A', turmas: [turma('1', ['2M1']), turma('2', ['4M1'])], coRequisitos: [['B']] },
        { codigo: 'B', turmas: [turma('1', ['2M1'])], coRequisitos: [['A']] },
        { codigo: 'C', turmas: [turma('1', ['4M1'])] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(mutuo, { ordenar: 'menos-janelas' })), [['A', 'B']]);

    // Unidirecional (LAB -> TEORIA): TEORIA pode entrar sozinha; LAB não entra sem TEORIA
    const unidirecional = [
        { codigo: 'TEORIA', turmas: [turma('1', ['2M1'])] },
        { codigo: 'LAB', turmas: [turma('1', ['4M1'])], coRequisitos: [['TEORIA']] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(unidirecional)), [['LAB', 'TEORIA']]);
    // Só TEORIA (LAB ausente): válido
    assert.deepEqual(codigosDe(calc.gerarGrades([unidirecional[0]])), [['TEORIA']]);
    // Só LAB (TEORIA ausente): bloqueado com diagnóstico claro
    const semTeoria = calc.gerarGrades([unidirecional[1]]);
    assert.deepEqual(semTeoria.grupos, []);
    assert.match(semTeoria.diagnostico, /LAB exige TEORIA/);
    // LAB desbloqueado (sem coRequisitos): entra sozinho
    assert.deepEqual(codigosDe(calc.gerarGrades([{ ...unidirecional[1], coRequisitos: undefined }])), [['LAB']]);
});

test('co-requisitos com OU, E, limite de horas, extras acopladas e obrigatória exigindo extra', () => {
    const codigosDe = (res) => res.grupos.map((g) => g.map((d) => d.codigo).sort());

    // OU: A exige (B OU C); B conflita com A, então {A, C} e {B, C} são válidas (nunca {A, B})
    const ou = [
        { codigo: 'A', turmas: [turma('1', ['2M1'])], coRequisitos: [['B'], ['C']] },
        { codigo: 'B', turmas: [turma('1', ['2M1'])] },
        { codigo: 'C', turmas: [turma('1', ['3M1'])] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(ou)), [
        ['A', 'C'],
        ['B', 'C'],
    ]);

    // maxHoras: A (60h) e B (60h) cabem sozinhas no limite de 90h, mas o par mútuo estoura
    const horas = [
        { codigo: 'O', cargaHoraria: 30, turmas: [turma('1', ['2M1'])] },
        { codigo: 'A', cargaHoraria: 60, turmas: [turma('1', ['3M1'])], coRequisitos: [['B']] },
        { codigo: 'B', cargaHoraria: 60, turmas: [turma('1', ['4M1'])], coRequisitos: [['A']] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(horas, { maxHoras: 90 })), [['O']]);

    // Extras mútuas: E2 conflita com O, então E1 não pode descartar {O} na poda de extras
    const extrasBloq = [
        { codigo: 'O', turmas: [turma('1', ['2M1'])] },
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', ['2M2'])], coRequisitos: [['E2']] },
        { codigo: 'E2', obrigatoria: false, turmas: [turma('1', ['2M1'])], coRequisitos: [['E1']] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(extrasBloq, { ordenar: 'menos-janelas' })), [['O']]);

    // Extras mútuas viáveis sem piorar janelas: devolve o trio sem emitir {O} dominada
    const extrasOk = [
        { codigo: 'O', turmas: [turma('1', ['2M1'])] },
        { codigo: 'E1', obrigatoria: false, turmas: [turma('1', ['2M2'])], coRequisitos: [['E2']] },
        { codigo: 'E2', obrigatoria: false, turmas: [turma('1', ['2M3'])], coRequisitos: [['E1']] },
    ];
    assert.deepEqual(codigosDe(calc.gerarGrades(extrasOk, { ordenar: 'menos-janelas' })), [['E1', 'E2', 'O']]);

    // Obrigatória A exige Extra B; B conflita com Obrigatória C -> {A, C} é inválido, {A, B} vence
    const cruzado = [
        { codigo: 'A', obrigatoria: true, turmas: [turma('1', ['2M1'])], coRequisitos: [['B']] },
        { codigo: 'B', obrigatoria: false, turmas: [turma('1', ['2M2'])] },
        { codigo: 'C', obrigatoria: true, turmas: [turma('1', ['2M2'])] },
    ];
    const resCruzado = calc.gerarGrades(cruzado, { ordenar: 'menos-janelas' });
    assert.equal(
        resCruzado.grupos.some((g) => g.some((d) => d.codigo === 'A') && !g.some((d) => d.codigo === 'B')),
        false,
    );
    assert.deepEqual(codigosDe(resCruzado)[0], ['A', 'B']);

    // gruposJuntas manual: se uma parceira estiver fora de pedidos, a outra também não entra
    const manual = [{ codigo: 'IFD0171', turmas: [turma('1', ['2M1'])] }];
    const resManual = calc.gerarGrades(manual, { gruposJuntas: [['IFD0171', 'IFD0173']] });
    assert.deepEqual(resManual.grupos, []);
    assert.match(resManual.diagnostico, /IFD0171 exige IFD0173/);
});

test('turma fixada propaga co-requisito obrigatório e falha com mensagem clara quando inviável', () => {
    const tA = turma('01', ['2M1']);
    const idA = calc.idTurma('A', tA);
    // Fixada A força Extra B a entrar junto
    const ok = calc.gerarGrades([
        { codigo: 'A', obrigatoria: true, fixada: idA, turmas: [tA], coRequisitos: [['B']] },
        { codigo: 'B', obrigatoria: false, turmas: [turma('01', ['5N4'])] },
    ]);
    assert.deepEqual(
        ok.grupos[0].map((d) => d.codigo),
        ['A', 'B'],
    );
    // Fixada A sem co-requisito B presente
    assert.throws(
        () => calc.gerarGrades([{ codigo: 'A', fixada: idA, turmas: [tA], coRequisitos: [['B']] }]),
        /Turma fixada de A exige B/,
    );
    // Fixada A + co-requisito B estouram maxHoras
    assert.throws(
        () =>
            calc.gerarGrades(
                [
                    { codigo: 'A', fixada: idA, cargaHoraria: 60, turmas: [tA], coRequisitos: [['B']] },
                    { codigo: 'B', cargaHoraria: 60, turmas: [turma('01', ['3M1'])] },
                ],
                { maxHoras: 90 },
            ),
        /ultrapassam o limite de horas/,
    );
});

test('busca com co-requisitos confere com enumeração completa em cenário misto', () => {
    const pedidos = [
        { codigo: 'A', obrigatoria: true, cargaHoraria: 30, turmas: [turma('1', ['2M1']), turma('2', ['3M1'])] },
        {
            codigo: 'B',
            obrigatoria: true,
            cargaHoraria: 30,
            turmas: [turma('1', ['2M2'])],
            coRequisitos: [['A']],
        },
        {
            codigo: 'C',
            obrigatoria: true,
            cargaHoraria: 60,
            turmas: [turma('1', ['2M1'])],
            coRequisitos: [['D']],
        },
        {
            codigo: 'D',
            obrigatoria: false,
            cargaHoraria: 30,
            turmas: [turma('1', ['2M3'])],
            coRequisitos: [['C']],
        },
        {
            codigo: 'E',
            obrigatoria: false,
            cargaHoraria: 30,
            turmas: [turma('1', ['3M2'])],
            coRequisitos: [['A'], ['C']],
        },
    ];
    const valida = (itens) => {
        const set = new Set(itens.map((x) => x.codigo));
        const horas = itens.reduce((s, x) => s + x.cargaHoraria, 0);
        if (horas > 120) return false;
        if (set.has('B') && !set.has('A')) return false;
        if (set.has('C') !== set.has('D')) return false;
        if (set.has('E') && !set.has('A') && !set.has('C')) return false;
        return true;
    };
    for (const ordenar of ['menos-janelas', 'menos-dias', 'mais-cedo', 'variedade']) {
        const res = calc.gerarGrades(pedidos, { ordenar, maxHoras: 120 });
        assert.ok(res.grupos.length > 0, ordenar);
        for (const g of res.grupos) {
            const itens = g.map((x) => pedidos.find((p) => p.codigo === x.codigo));
            assert.ok(valida(itens), `${ordenar}: ${g.map((x) => x.codigo).join(',')}`);
        }
    }
    // Verifica que formatarCorequisitos formata E e OU corretamente
    assert.equal(calc.formatarCorequisitos([['A', 'B'], ['C']]), '(A e B) ou C');
});

test('diagnóstico de co-requisito mútuo que estoura maxHoras menciona o limite de horas', () => {
    const res = calc.gerarGrades(
        [
            {
                codigo: 'A',
                obrigatoria: true,
                cargaHoraria: 60,
                turmas: [turma('1', ['2M1'])],
                coRequisitos: [['B']],
            },
            {
                codigo: 'B',
                obrigatoria: true,
                cargaHoraria: 60,
                turmas: [turma('1', ['3M1'])],
                coRequisitos: [['A']],
            },
        ],
        { maxHoras: 90 },
    );
    assert.equal(res.grupos.length, 0);
    assert.match(res.diagnostico, /limite de 90 h/i);
});
