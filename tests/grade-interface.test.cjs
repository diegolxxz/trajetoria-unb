const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { parseHTML } = require('linkedom');

const publicRoot = path.join(__dirname, '../public');
const disciplina = {
    codigo: 'MAT0026',
    nome: 'CÁLCULO 2',
    turmas: [
        {
            numero: '01',
            horarios: ['24M12'],
            professores: ['ANA'],
            local: 'ICC',
            vagas: 30,
            matriculados: 10,
            unidades: ['1'],
        },
    ],
};

async function interfaceGrade(
    backup,
    Worker,
    oferta = [disciplina],
    semestres = [{ semestre: '2026.2', arquivo: '2026-2.json' }],
    modo = 'gerador',
    componentes = {},
) {
    const requisicoes = [];
    const { document, HTMLElement, Event } = parseHTML(
        fs.readFileSync(path.join(publicRoot, 'grade/index.html'), 'utf8'),
    );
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
    HTMLElement.prototype.focus = function () {};
    const storage = new Map();
    if (backup) storage.set('trajetoria-unb:grade:v1', JSON.stringify(backup));
    const context = vm.createContext({
        document,
        URL,
        TextEncoder,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        Worker,
        window: Worker ? { Worker } : {},
        location: { href: 'https://exemplo.test/grade/' },
        matchMedia: () => ({ matches: false }),
        CSS: { escape: (s) => s },
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        fetch: async (url) => {
            requisicoes.push(url.pathname);
            return {
                ok: true,
                json: async () =>
                    url.pathname.endsWith('index.json')
                        ? { semestres }
                        : url.pathname.endsWith('componentes.json')
                          ? { componentes }
                          : { disciplinas: oferta },
            };
        },
    });
    for (const file of ['common.js', 'grade-calculos.js', 'grade-arquivos.js', 'grade.js']) {
        vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', file), 'utf8'), context, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    if (modo === 'gerador') document.getElementById('modoGeradorGrade')?.onclick();
    const buscar = (termo = 'MAT0026') => {
        const input = document.getElementById('buscaGrade');
        input.value = termo;
        input.dispatchEvent(new Event('input'));
        return document.querySelector('.grade-busca-item button');
    };
    const tecla = (target, key, modificadores = {}) => {
        const event = new Event('keydown', { bubbles: true, cancelable: true });
        Object.assign(event, { key, ctrlKey: true, ...modificadores });
        target.dispatchEvent(event);
        return event;
    };
    return { document, buscar, storage, requisicoes, tecla };
}

function criarPlano(document) {
    const select = document.getElementById('planoGrade');
    select.value = [...select.options].find((o) => o.dataset.acao === 'novo')?.value;
    select.onchange();
}

test('a busca reflete o plano atual ao criar, desfazer e refazer um plano', async () => {
    const { document, buscar, storage } = await interfaceGrade();
    buscar().onclick();
    assert.equal(buscar().disabled, true);
    criarPlano(document);
    assert.equal(document.querySelector('.grade-busca-item button').disabled, false);
    assert.equal(document.querySelector('.grade-busca-item button').textContent, 'Adicionar');
    document.getElementById('desfazerGrade').onclick();
    assert.equal(document.querySelector('.grade-busca-item button').disabled, true);
    document.getElementById('refazerGrade').onclick();
    document.querySelector('.grade-busca-item button').onclick();
    const backup = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(backup.planos.length, 2);
    assert.ok(backup.planos.every((p) => p.disciplinas.length === 1));
});

test('a montagem manual mostra a semana ao carregar escolhas salvas e oculta sábado vazio', async () => {
    const plano = {
        id: 'p1',
        nome: 'Meu plano',
        semestre: '2026.2',
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true }],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
        inicio: '',
        fim: '',
    };
    const { document, storage } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        undefined,
        [disciplina],
        undefined,
        'manual',
    );
    const semana = document.querySelector('.grade-semana');
    const quadro = document.getElementById('semanaGrade');
    assert.equal(semana.hidden, false);
    assert.equal(document.querySelectorAll('.grade-dia-titulo').length, 5);
    assert.ok(!quadro.textContent.includes('Domingo'));
    assert.ok(!quadro.textContent.includes('Sábado'));
    assert.equal(document.querySelector('#diaGrade option[value="7"]').hidden, true);
    const eventos = document.querySelectorAll('.grade-evento');
    assert.equal(eventos.length, 2);
    assert.ok(!eventos[0].textContent.includes('ICC'));
    assert.equal(eventos[0].title, 'CÁLCULO 2 · Turma 01\nANA');
    assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0], plano);

    // Visão específica do dia exibe nome da matéria, turma, professor e local
    const diaSelect = document.getElementById('diaGrade');
    diaSelect.value = '2';
    diaSelect.onchange();
    const eventoDia = document.querySelector('.grade-evento');
    assert.match(eventoDia.textContent, /MAT0026 — CÁLCULO 2/);
    assert.match(eventoDia.textContent, /Turma 01 · ANA/);
    assert.match(eventoDia.textContent, /ICC/);

    criarPlano(document);
    assert.equal(semana.hidden, true);
});

test('sábado aparece na grade quando existe aula nesse dia', async () => {
    const sabado = {
        ...disciplina,
        turmas: [{ ...disciplina.turmas[0], horarios: ['7M12'] }],
    };
    const plano = {
        id: 'sab',
        nome: 'Com sábado',
        semestre: '2026.2',
        disciplinas: [{ codigo: sabado.codigo, obrigatoria: true }],
        selecionadas: [{ codigo: sabado.codigo, nome: sabado.nome, turma: sabado.turmas[0] }],
        inicio: '',
        fim: '',
    };
    const { document } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        undefined,
        [sabado],
        undefined,
        'manual',
    );
    assert.equal(document.querySelectorAll('.grade-dia-titulo').length, 6);
    assert.ok(document.getElementById('semanaGrade').textContent.includes('Sábado'));
    assert.equal(document.querySelector('#diaGrade option[value="7"]').hidden, false);
});

test('escolher uma turma mantém a disciplina aberta e permite retirar direto', async () => {
    const { document, buscar } = await interfaceGrade(undefined, undefined, [disciplina], undefined, 'manual');
    assert.equal(document.querySelector('.grade-semana').hidden, true);
    buscar().onclick();
    assert.equal(document.querySelector('.grade-materia-corpo').hidden, false);
    document.querySelector('.grade-selecionar-turma').onclick();
    assert.equal(document.querySelector('.grade-semana').hidden, false);
    assert.equal(document.querySelector('.grade-materia-corpo').hidden, false);
    assert.match(document.querySelector('.grade-materia-subtitulo').textContent, /Turma 01/);
    assert.equal(document.querySelector('.grade-selecionar-turma').textContent, '−');
    document.querySelector('.grade-retirar-turma').onclick();
    assert.equal(document.querySelector('.grade-semana').hidden, true);
});

test('no gerador todas as turmas iniciam marcadas e desmarcar salva direto sem rascunho travado', async () => {
    const duas = {
        ...disciplina,
        turmas: [
            disciplina.turmas[0],
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M12'], professores: ['CARLOS'] },
        ],
    };
    const { document, buscar, storage } = await interfaceGrade(undefined, undefined, [duas], undefined, 'gerador');
    buscar().onclick();
    document.querySelector('.grade-escolher').onclick();
    const checks = [...document.querySelectorAll('.grade-candidata input[type="checkbox"]')];
    assert.equal(checks.length, 2);
    assert.ok(checks.every((c) => c.checked));
    checks[1].checked = false;
    checks[1].onchange();
    let plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].permitidas.length, 1);

    // Desmarcar a última turma deixa 0 marcadas e desativa a disciplina no gerador (card cinza)
    const restante = document.querySelectorAll('.grade-candidata input[type="checkbox"]')[0];
    restante.checked = false;
    restante.onchange();
    assert.equal(document.getElementById('mensagemGrade').textContent, '');
    assert.ok(document.querySelector('.grade-materia').classList.contains('grade-materia-inativa'));
    assert.equal(document.getElementById('usarGrade0').checked, false);
    assert.ok([...document.querySelectorAll('.grade-candidata input[type="checkbox"]')].every((c) => !c.checked));
    plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].ativa, false);

    // Permitir todas reativa a disciplina e remove a restrição
    document.querySelector('.grade-todas').onclick();
    plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].permitidas, null);
    assert.equal(plano.disciplinas[0].ativa, true);
    assert.equal(document.querySelector('.grade-materia').classList.contains('grade-materia-inativa'), false);
});

test('desmarcar todas no gerador desativa a disciplina até marcar novas turmas', async () => {
    const duas = {
        ...disciplina,
        turmas: [
            disciplina.turmas[0],
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M12'], professores: ['CARLOS'] },
        ],
    };
    const { document, buscar, storage } = await interfaceGrade(undefined, undefined, [duas], undefined, 'gerador');
    buscar().onclick();
    document.querySelector('.grade-escolher').onclick();
    document.getElementById('limparTurmasGrade-MAT0026').onclick();
    assert.ok(document.querySelector('.grade-materia').classList.contains('grade-materia-inativa'));
    assert.equal(document.getElementById('usarGrade0').checked, false);
    let plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].ativa, false);
    const checks = [...document.querySelectorAll('.grade-candidata input[type="checkbox"]')];
    assert.ok(checks.every((c) => !c.checked));
    checks[1].checked = true;
    checks[1].onchange();
    plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].permitidas.length, 1);
    assert.equal(plano.disciplinas[0].ativa, true);
    assert.equal(document.querySelector('.grade-materia').classList.contains('grade-materia-inativa'), false);
});

test('explorador paginado pré-visualiza na semana e preserva opções ao aplicar uma grade', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage() {}
        terminate() {}
    }
    const duas = {
        ...disciplina,
        turmas: [
            disciplina.turmas[0],
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M12'], professores: ['CARLOS'] },
        ],
    };
    const { document, buscar, storage } = await interfaceGrade(undefined, Worker, [duas], undefined, 'gerador');
    buscar().onclick();
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: [
                    [{ codigo: duas.codigo, turmas: [duas.turmas[0]] }],
                    [{ codigo: duas.codigo, turmas: [duas.turmas[1]] }],
                ],
                truncado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(document.querySelector('.grade-explorador-contador').textContent, /Opção 1 de 2/);
    assert.equal(document.getElementById('previaBannerGrade').hidden, false);
    assert.equal(document.querySelectorAll('.grade-evento').length, 2);
    assert.equal(document.querySelector('.grade-explorador select'), null);

    // Avança para Opção 2 e aplica sem apagar o explorador
    document.getElementById('proximaCombinacaoGrade').onclick();
    assert.match(document.querySelector('.grade-explorador-contador').textContent, /Opção 2 de 2/);
    document.getElementById('usarCombinacaoGrade').onclick();
    assert.equal(document.getElementById('previaBannerGrade').hidden, true);
    assert.match(document.querySelector('.grade-explorador-contador').textContent, /Opção 2 de 2/);
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].selecionadas[0].turma.numero, '02');
});

test('gerar não cancela a verificação de encaixes que está em andamento', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
            this.encerrado = false;
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {
            this.encerrado = true;
        }
    }
    const { document, buscar } = await interfaceGrade(undefined, Worker);
    buscar().onclick();
    const filtro = document.getElementById('encaixeGrade');
    filtro.checked = true;
    filtro.onchange();
    const encaixe = trabalhos.at(-1);
    assert.equal(encaixe.dados.tipo, 'compatibilidade');
    document.getElementById('gerarGrade').onclick();
    assert.equal(encaixe.encerrado, false);
    trabalhos.at(-1).onmessage({ data: { resultado: { grupos: [], truncado: false, diagnostico: 'Sem solução' } } });
    assert.equal(encaixe.encerrado, false);
});

test('ocultar extras preserva as ativadas no gerador e as selecionadas no modo manual', async () => {
    const base = {
        id: 'extras',
        nome: 'Extras',
        semestre: '2026.2',
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: false, ativa: true }],
        selecionadas: [],
        inicio: '',
        fim: '',
        filtros: { vagas: false, encaixe: false, extras: true },
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: base.id, planos: [base] });
    assert.equal(document.querySelectorAll('.grade-materia').length, 1);
    const usar = document.querySelector('.grade-usar input');
    usar.checked = false;
    usar.onchange();
    assert.equal(document.querySelectorAll('.grade-materia').length, 0);

    document.getElementById('modoManualGrade').onclick();
    assert.equal(document.querySelectorAll('.grade-materia').length, 0);
});

test('remover disciplina exige confirmação e cancelar preserva escolhas e histórico', async () => {
    for (const modo of ['manual', 'gerador']) {
        const { document, buscar, storage } = await interfaceGrade(undefined, undefined, [disciplina], undefined, modo);
        const criar = document.createElement.bind(document);
        let botaoFocado;
        document.createElement = (tag) => {
            const node = criar(tag);
            if (tag === 'dialog') {
                node.showModal = () => {
                    node.setAttribute('open', '');
                    for (const botao of node.querySelectorAll('button')) {
                        botao.focus = () => {
                            botaoFocado = botao;
                        };
                    }
                };
                node.close = () => {
                    node.removeAttribute('open');
                    node.dispatchEvent(new document.defaultView.Event('close'));
                };
            }
            return node;
        };
        buscar().onclick();
        const antes = storage.get('trajetoria-unb:grade:v1');
        document.getElementById('removerGrade-MAT0026').onclick();
        assert.ok(document.querySelector('dialog[open]'));
        assert.ok(botaoFocado === document.querySelector('dialog .grade-principal'));
        assert.equal(storage.get('trajetoria-unb:grade:v1'), antes);
        document.querySelector('dialog button').onclick();
        assert.equal(document.querySelector('dialog'), null);
        assert.equal(storage.get('trajetoria-unb:grade:v1'), antes);
        document.getElementById('removerGrade-MAT0026').onclick();
        document.querySelector('dialog .grade-principal').onclick();
        assert.equal(document.querySelector('dialog'), null);
        assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas.length, 0);
        document.getElementById('desfazerGrade').onclick();
        assert.equal(document.querySelectorAll('.grade-materia').length, 1);
    }
});

test('Grade validates catalog and changes without losing plans', async () => {
    const { document, buscar, storage, requisicoes } = await interfaceGrade(undefined, undefined, undefined, [
        null,
        {},
        { semestre: null, arquivo: null },
        { semestre: '2026.3', arquivo: 'bad.json' },
        { semestre: '2026.1', arquivo: '../bad.json' },
        { semestre: '2026.1', arquivo: '/bad.json' },
        { semestre: '2026.1', arquivo: 'bad.json?x' },
        { semestre: '2026.2', arquivo: '2026-2.json' },
        { semestre: '2027.1', arquivo: '2027-1.json' },
    ]);
    const select = document.getElementById('semestreGrade');
    assert.deepEqual(
        [...select.options].map((o) => o.value),
        ['2027.1', '2026.2'],
    );
    buscar().onclick();
    const antes = storage.get('trajetoria-unb:grade:v1');
    const total = requisicoes.length;
    for (const valor of ['', 'null', '2099.1']) {
        select.value = valor;
        select.onchange();
        assert.equal(select.value, '2027.1');
        assert.equal(storage.get('trajetoria-unb:grade:v1'), antes);
        assert.equal(requisicoes.length, total);
    }
    for (const valor of ['2026.2', '2027.1']) {
        select.value = valor;
        select.onchange();
        await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos.length, 2);
    assert.equal(buscar().disabled, true);
});

test('Grade preserves unavailable historical backup with empty catalog', async () => {
    const plano = {
        id: 'p1',
        nome: 'History',
        semestre: '2020.1',
        disciplinas: [],
        selecionadas: [],
        inicio: '',
        fim: '',
    };
    const backup = { versao: 1, ativo: plano.id, planos: [plano] };
    const { document, storage, requisicoes } = await interfaceGrade(backup, undefined, undefined, []);
    const select = document.getElementById('semestreGrade');
    assert.equal(select.disabled, true);
    assert.equal(select.value, '2020.1');
    assert.match(document.getElementById('ofertaGrade').textContent, /sem oferta/);
    select.value = 'null';
    select.onchange();
    assert.equal(select.value, '2020.1');
    assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')), backup);
    assert.equal(requisicoes.length, 2);
});

test('o seletor cria grades com nome automático e atalhos desfazem/refazem', async () => {
    const { document, buscar, storage, tecla } = await interfaceGrade();
    assert.ok(document.querySelector('#planoGrade option[data-acao="novo"]'));
    criarPlano(document);
    const backup = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(backup.planos.length, 2);
    assert.ok(backup.planos.every((p) => /^Grade · \d{2}\/\d{2} \d{2}:\d{2}/.test(p.nome)));
    buscar().onclick();
    assert.equal(tecla(document, 'z').defaultPrevented, true);
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[1].disciplinas.length, 0);
    tecla(document, 'z', { shiftKey: true });
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[1].disciplinas.length, 1);
    assert.equal(tecla(document.getElementById('buscaGrade'), 'z').defaultPrevented, false);
});

test('encaixes manuais filtram conflitos e troca de modo preserva o plano sem recarregar', async () => {
    const outra = {
        codigo: 'FIS0001',
        nome: 'FÍSICA',
        turmas: [
            { ...disciplina.turmas[0], numero: '01', horarios: ['24M12'] },
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M34'] },
        ],
    };
    const plano = {
        id: 'manual',
        nome: 'Meu nome antigo',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [
            { codigo: disciplina.codigo, obrigatoria: false, ativa: false },
            { codigo: outra.codigo, obrigatoria: true },
        ],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
        filtros: { vagas: false, encaixe: true, extras: false },
    };
    const { document, storage } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        undefined,
        [disciplina, outra],
        undefined,
        'manual',
    );
    document.querySelector('[data-codigo="FIS0001"] .grade-materia-toggle').onclick();
    assert.equal(document.querySelectorAll('[data-codigo="FIS0001"] .grade-selecionar-turma').length, 1);
    document.querySelector('[data-codigo="FIS0001"] .grade-selecionar-turma').onclick();
    const salvo = storage.get('trajetoria-unb:grade:v1');
    assert.equal(JSON.parse(salvo).planos[0].selecionadas[1].turma.numero, '02');
    document.getElementById('modoGeradorGrade').onclick();
    document.getElementById('modoManualGrade').onclick();
    assert.equal(storage.get('trajetoria-unb:grade:v1'), salvo);
    assert.equal(document.querySelector('.grade-semana').hidden, false);
});

test('uma escolha lotada permanece acessível ao abrir o card com o filtro Com vagas ativo', async () => {
    const turma = { ...disciplina.turmas[0], matriculados: 30 };
    const plano = {
        id: 'cheia',
        nome: 'Grade antiga',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true, permitidas: ['fora-da-oferta'] }],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma }],
        filtros: { vagas: true, encaixe: false, extras: false },
    };
    const { document, storage } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        undefined,
        [{ ...disciplina, turmas: [turma] }],
        undefined,
        'manual',
    );
    assert.equal(document.querySelectorAll('.grade-materia').length, 1);
    document.querySelector('.grade-materia-toggle').onclick();
    assert.equal(document.querySelectorAll('.grade-selecionar-turma').length, 1);
    document.querySelector('.grade-retirar-turma').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].selecionadas.length, 0);
});

test('cada turma oferece professor, horário, local e ocupação juntos na apresentação móvel', async () => {
    for (const modo of ['manual', 'gerador']) {
        const { document, buscar } = await interfaceGrade(undefined, undefined, [disciplina], undefined, modo);
        buscar().onclick();
        if (modo === 'gerador') document.querySelector('.grade-escolher').onclick();
        const docente = document.querySelector('.grade-turma-docente');
        assert.ok(docente);
        assert.match(docente.textContent, /ANA/);
        const contexto = docente.querySelector('.grade-turma-contexto');
        assert.match(contexto.textContent, /24M12/);
        assert.match(contexto.textContent, /ICC/);
        assert.match(contexto.textContent, /10\/30 matriculados/);
    }
});

test('vagas aparecem por disciplina e somem quando todos os matriculados publicados são zero', async () => {
    for (const matriculados of [0, 10, null]) {
        const oferta = [{ ...disciplina, turmas: [{ ...disciplina.turmas[0], matriculados }] }];
        const { document, buscar } = await interfaceGrade(undefined, undefined, oferta, undefined, 'manual');
        buscar().onclick();
        const tabela = document.querySelector('.grade-turmas-tabela');
        assert.equal(tabela.textContent.includes('Vagas'), matriculados !== 0);
        if (matriculados === 10) assert.match(tabela.textContent, /10\/30/);
        if (matriculados === null) assert.match(tabela.textContent, /—\/30/);
    }
});

test('PNG omite a noite vazia e inclui somente os períodos noturnos escolhidos', async () => {
    for (const horarios of [['2T23'], ['2N3']]) {
        const plano = {
            id: 'png',
            nome: 'Teste',
            semestre: '2026.2',
            inicio: '',
            fim: '',
            disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true }],
            selecionadas: [
                { codigo: disciplina.codigo, nome: disciplina.nome, turma: { ...disciplina.turmas[0], horarios } },
            ],
        };
        const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] });
        const textos = [];
        const criar = document.createElement.bind(document);
        document.createElement = (tag) => {
            const node = criar(tag);
            if (tag === 'canvas') {
                node.getContext = () => ({
                    fillText: (t) => textos.push(t),
                    fillRect() {},
                    beginPath() {},
                    moveTo() {},
                    lineTo() {},
                    stroke() {},
                });
                node.toBlob = () => {};
            }
            return node;
        };
        document.getElementById('exportarGradePng').onclick();
        assert.equal(textos.includes('20:50'), horarios[0] === '2N3');
        assert.equal(textos.includes('19:00'), false);
        assert.equal(textos.includes('18:00'), false);
    }
});

test('grade semanal exibe primeiro nome dos professores com limite para múltiplos docentes e ignora A DEFINIR', async () => {
    const base = disciplina.turmas[0];
    const oferta = [
        {
            codigo: 'MAT0001',
            nome: 'Cálculo 1',
            turmas: [{ ...base, numero: '01', professores: ['BRUNO EDUARDO FREITAS'], horarios: ['2M12'] }],
        },
        {
            codigo: 'MAT0002',
            nome: 'Álgebra',
            turmas: [
                {
                    ...base,
                    numero: '02',
                    professores: ['OLINDA MARIA GOMES', 'ANTONIO NASCIMENTO'],
                    horarios: ['3M12'],
                },
            ],
        },
        {
            codigo: 'MAT0003',
            nome: 'Botânica',
            turmas: [
                {
                    ...base,
                    numero: '03',
                    professores: ['THOMAS WILLIAMS', 'FABIAN BORGHETTI', 'AUGUSTO FRANCO'],
                    horarios: ['4M12'],
                },
            ],
        },
        {
            codigo: 'MAT0004',
            nome: 'Seminário',
            turmas: [{ ...base, numero: '04', professores: ['A DEFINIR DOCENTE'], horarios: ['5M12'] }],
        },
        {
            codigo: 'MAT0005',
            nome: 'Lab Curto',
            turmas: [{ ...base, numero: '05', professores: ['ÉRICA LIMA'], horarios: ['6M1'] }],
        },
    ];
    const plano = {
        id: 'profs',
        nome: 'Professores',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: oferta.map((d) => ({ codigo: d.codigo, obrigatoria: true })),
        selecionadas: oferta.map((d) => ({ codigo: d.codigo, nome: d.nome, turma: d.turmas[0] })),
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, undefined, oferta);
    const blocos = [...document.querySelectorAll('#semanaGrade .grade-evento')];
    const porCodigo = new Map(blocos.map((b) => [b.querySelector('strong').textContent, b]));
    assert.equal(porCodigo.get('MAT0001').querySelector('.grade-evento-prof').textContent, 'Bruno');
    assert.equal(porCodigo.get('MAT0002').querySelector('.grade-evento-prof').textContent, 'Olinda, Antonio');
    assert.equal(porCodigo.get('MAT0003').querySelector('.grade-evento-prof').textContent, 'Thomas, Fabian +1');
    assert.equal(porCodigo.get('MAT0004').querySelector('.grade-evento-prof'), null);
    assert.equal(porCodigo.get('MAT0005').querySelector('.grade-evento-prof'), null);
    assert.equal(porCodigo.get('MAT0005').querySelector('.grade-evento-turma').textContent, 'T.05 · Érica');
});

test('lista de disciplinas e busca exibem a carga horária após o nome da matéria', async () => {
    const { document, buscar } = await interfaceGrade(undefined, undefined, [disciplina], undefined, 'manual', {
        MAT0026: { nome: 'CÁLCULO 2', cargaHoraria: 90 },
    });
    const botaoAdicionar = buscar('MAT0026');
    assert.match(document.querySelector('.grade-busca-item .grade-horas').textContent, /– 90 h/);
    botaoAdicionar.onclick();
    assert.equal(document.querySelector('.grade-disciplina-linha h3').textContent, 'CÁLCULO 2');
    assert.equal(document.querySelector('.grade-disciplina-linha .grade-horas').textContent, '– 90 h');
});

test('grade semanal exibe sigla simplificada abaixo do professor apenas em blocos expandidos', async () => {
    const base = disciplina.turmas[0];
    const oferta = [
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES',
            turmas: [{ ...base, numero: '01', professores: ['JACIR LUIZ BORDIM'], horarios: ['2M12'] }],
        },
        {
            codigo: 'FGA0030',
            nome: 'ESTRUTURAS DE DADOS 2',
            turmas: [{ ...base, numero: '01', professores: ['A DEFINIR DOCENTE'], horarios: ['3M12'] }],
        },
        {
            codigo: 'DAN0105',
            nome: 'LEITURAS ETNOGRÁFICAS II',
            turmas: [{ ...base, numero: '01', professores: ['MARIA SILVA'], horarios: ['4M12'] }],
        },
        {
            codigo: 'CCA0029',
            nome: 'TRABALHO DE CONCLUSÃO DE CURSO - ATIVIDADE',
            turmas: [{ ...base, numero: '01', professores: ['CARLOS SOUZA'], horarios: ['5M12'] }],
        },
        {
            codigo: 'MAT0002',
            nome: 'Álgebra',
            turmas: [{ ...base, numero: '01', professores: ['ANA PAULA'], horarios: ['6M12'] }],
        },
        {
            codigo: 'CIC0247',
            nome: 'INTRODUÇÃO AO AMBIENTE UNIVERSITÁRIO NA COMPUTAÇÃO',
            turmas: [{ ...base, numero: '01', professores: ['MARCELO MANDELLI'], horarios: ['2T4'] }],
        },
        {
            codigo: 'SEM0001',
            nome: 'SEM0001',
            turmas: [{ ...base, numero: '01', professores: ['JOÃO PEREIRA'], horarios: ['3T23'] }],
        },
    ];
    const plano = {
        id: 'abrevs',
        nome: 'Siglas',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: oferta.map((d) => ({ codigo: d.codigo, obrigatoria: true })),
        selecionadas: oferta.map((d) => ({ codigo: d.codigo, nome: d.nome, turma: d.turmas[0] })),
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, undefined, oferta);
    const blocos = [...document.querySelectorAll('#semanaGrade .grade-evento')];
    const porCodigo = new Map(blocos.map((b) => [b.querySelector('strong').textContent, b]));

    const apc = porCodigo.get('CIC0004');
    assert.equal(apc.querySelector('.grade-evento-abrev').textContent, 'APC');
    assert.equal(apc.querySelector('.grade-evento-abrev').getAttribute('aria-hidden'), 'true');
    assert.equal(apc.querySelector('.visually-hidden').textContent, 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES');
    const filhosApc = [...apc.children].map((n) => n.className || n.tagName.toLowerCase());
    assert.ok(filhosApc.indexOf('grade-evento-abrev') > filhosApc.indexOf('grade-evento-prof'));

    assert.equal(porCodigo.get('FGA0030').querySelector('.grade-evento-abrev').textContent, 'ED2');
    assert.equal(porCodigo.get('DAN0105').querySelector('.grade-evento-abrev').textContent, 'LEII');
    assert.equal(porCodigo.get('CCA0029').querySelector('.grade-evento-abrev').textContent, 'TCCA');
    assert.equal(porCodigo.get('MAT0002').querySelector('.grade-evento-abrev').textContent, 'ALGEBRA');
    assert.equal(porCodigo.get('CIC0247').querySelector('.grade-evento-abrev'), null);
    assert.equal(porCodigo.get('SEM0001').querySelector('.grade-evento-abrev'), null);

    // Visão de dia detalhado já mostra o nome completo e não duplica a sigla
    const diaSelect = document.getElementById('diaGrade');
    diaSelect.value = '2';
    diaSelect.onchange();
    assert.equal(document.querySelector('#semanaGrade .grade-evento-abrev'), null);
});

test('PNG detalhado exibe nome da disciplina, turma com professor e local como na visão por dia', async () => {
    const oferta = [
        {
            codigo: 'FGA0142',
            nome: 'FUNDAMENTOS DE ARQUITETURA DE COMPUTADORES',
            turmas: [
                {
                    ...disciplina.turmas[0],
                    numero: '01',
                    horarios: ['2M12'],
                    professores: ['TIAGO ALVES DA FONSECA'],
                    local: 'FCTE - S9',
                },
            ],
        },
        {
            codigo: 'CIC0247',
            nome: 'AMBIENTE UNIVERSITÁRIO',
            turmas: [
                {
                    ...disciplina.turmas[0],
                    numero: '02',
                    horarios: ['4T4'],
                    professores: ['MARCELO MANDELLI'],
                    local: 'BSA N A1',
                },
            ],
        },
    ];
    const plano = {
        id: 'png-detalhado',
        nome: 'Minha Grade',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: oferta.map((d) => ({ codigo: d.codigo, obrigatoria: true })),
        selecionadas: oferta.map((d) => ({ codigo: d.codigo, nome: d.nome, turma: d.turmas[0] })),
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, undefined, oferta);
    const textos = [];
    const criar = document.createElement.bind(document);
    document.createElement = (tag) => {
        const node = criar(tag);
        if (tag === 'canvas') {
            node.getContext = () => ({
                measureText: (t) => ({ width: String(t).length * 7 }),
                fillText: (t) => textos.push(t),
                fillRect() {},
                beginPath() {},
                moveTo() {},
                lineTo() {},
                stroke() {},
                roundRect() {},
                save() {},
                restore() {},
                clip() {},
            });
            node.toBlob = () => {};
        }
        return node;
    };
    document.getElementById('exportarGradePng').onclick();
    const tudo = textos.join('\n');
    assert.match(tudo, /FGA0142 — FUNDAMENTOS/);
    assert.match(tudo, /ARQUITETURA DE COMPUTADORES/);
    assert.match(tudo, /Turma 01 · TIAGO ALVES DA FONSECA/);
    assert.match(tudo, /FCTE - S9/);
    assert.match(tudo, /CIC0247 — AMBIENTE UNIVERSITÁRIO/);
    assert.match(tudo, /Turma 02 · MARCELO MANDELLI/);
    assert.match(tudo, /BSA N A1/);
    assert.equal(textos.includes('M1'), true);
});
