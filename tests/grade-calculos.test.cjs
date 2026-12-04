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
        assert.ok(res.explorados < 1000);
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
    assert.ok(res.explorados < 1000);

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
});
