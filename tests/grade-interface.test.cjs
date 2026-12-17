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
    unidades = {},
    storage = new Map(),
    semestrePrincipal,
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
                        ? { semestres, semestrePrincipal }
                        : url.pathname.endsWith('componentes.json')
                          ? { componentes }
                          : url.pathname.endsWith('unidades.json')
                            ? { unidades }
                            : { disciplinas: Array.isArray(oferta) ? oferta : oferta[url.pathname.split('/').at(-1)] },
            };
        },
    });
    for (const file of [
        'common.js',
        'grade-horarios.js',
        'grade-classificacao.js',
        'grade-calculos.js',
        'grade-arquivos.js',
        'grade-filtros.js',
        'grade-disponibilidade.js',
        'grade-png.js',
        'grade.js',
    ]) {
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

test('restaura a prioridade e os filtros do gerador após recarregar o plano', async () => {
    const oferta = [
        {
            ...disciplina,
            turmas: Array.from({ length: 9 }, (_, i) => ({
                ...disciplina.turmas[0],
                numero: String(i + 1),
                professores: [i === 0 ? 'ANA' : 'CARLOS'],
            })),
        },
    ];
    let dadosWorker;
    class Worker {
        postMessage(dados) {
            dadosWorker = dados;
        }
        terminate() {}
    }
    const abrir = (storage) =>
        interfaceGrade(undefined, Worker, oferta, undefined, 'gerador', {}, { 1: 'Matemática' }, storage);
    const primeira = await abrir();
    const { document, storage } = primeira;
    const campo = (id) => document.getElementById(id);
    const mudar = (input, prop, valor) => {
        input[prop] = valor;
        input.dispatchEvent(new document.defaultView.Event('change'));
    };
    const manha = 'input[name="turnoGrade"][value="M"]';
    const sabado = 'input[name="diaAceitoGrade"][value="7"]';
    assert.equal(campo('ordenarGrade').value, 'menos-janelas');
    mudar(campo('ordenarGrade'), 'value', 'variedade');
    mudar(document.querySelector(manha), 'checked', false);
    mudar(document.querySelector(sabado), 'checked', false);
    mudar(campo('unidadeGrade'), 'value', '1');
    primeira.buscar().onclick();
    campo('somenteVagasGrade').checked = true;
    campo('somenteVagasGrade').onchange();
    document.querySelector('.grade-seta').onclick();
    const filtro = document.querySelector('.grade-turmas-busca');
    filtro.value = 'ANA';
    filtro.oninput();

    const recarregada = (await abrir(storage)).document;
    assert.equal(recarregada.getElementById('ordenarGrade').value, 'variedade');
    assert.equal(recarregada.querySelector(manha).checked, false);
    assert.equal(recarregada.querySelector(sabado).checked, false);
    assert.equal(recarregada.getElementById('somenteVagasGrade').checked, true);
    assert.equal(recarregada.getElementById('unidadeGrade').value, '1');
    assert.equal(recarregada.getElementById('buscaGrade').value, 'MAT0026');
    recarregada.querySelector('.grade-seta').onclick();
    assert.equal(recarregada.querySelector('.grade-turmas-busca').value, 'ANA');
    assert.equal(recarregada.querySelectorAll('.grade-turmas-tabela tbody tr').length, 1);
    recarregada.getElementById('gerarGrade').onclick();
    assert.equal(dadosWorker.ordenar, 'variedade');
    assert.deepEqual(Array.from(dadosWorker.turnos), ['T', 'N']);
    assert.deepEqual(Array.from(dadosWorker.diasBloqueados), [7]);
    criarPlano(recarregada);
    assert.equal(recarregada.getElementById('ordenarGrade').value, 'menos-janelas');
    assert.equal(recarregada.querySelector(manha).checked, true);
    assert.equal(recarregada.querySelector(sabado).checked, true);
});

test('mantém o filtro de turmas visível quando as turmas caem para 8 ou menos e limpa entradas órfãs', async () => {
    const oferta = [
        {
            ...disciplina,
            turmas: Array.from({ length: 9 }, (_, i) => ({
                ...disciplina.turmas[0],
                numero: String(i + 1),
                professores: [i === 0 ? 'ANA' : 'CARLOS'],
                vagas: 30,
                matriculados: i === 0 ? 30 : 10,
            })),
        },
    ];
    const storage = new Map([['trajetoria-unb:grade:filtros-interface:v1', '"valor-invalido"']]);
    const { document, buscar } = await interfaceGrade(
        undefined,
        undefined,
        oferta,
        undefined,
        'manual',
        {},
        {},
        storage,
    );
    const criar = document.createElement.bind(document);
    document.createElement = (tag) => {
        const node = criar(tag);
        if (tag === 'dialog') {
            node.showModal = () => node.setAttribute('open', '');
            node.close = () => {
                node.removeAttribute('open');
                node.dispatchEvent(new document.defaultView.Event('close'));
            };
        }
        return node;
    };
    buscar().onclick();

    const filtro = document.querySelector('.grade-turmas-busca');
    filtro.value = 'ANA';
    filtro.oninput();
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 1);

    // Ativar Somente com vagas reduz turmasBase para 8 (todas de CARLOS), mas o input continua visível para limpar
    const vagas = document.getElementById('somenteVagasGrade');
    vagas.checked = true;
    vagas.onchange();
    const filtroAposVagas = document.querySelector('.grade-turmas-busca');
    assert.ok(filtroAposVagas);
    assert.equal(filtroAposVagas.value, 'ANA');
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 0);

    filtroAposVagas.value = '';
    filtroAposVagas.oninput();
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 8);
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas, undefined);

    // Remover disciplina limpa no storage, Desfazer recupera o filtro, Refazer limpa de novo e readicionar inicia vazio
    vagas.checked = false;
    vagas.onchange();
    const filtroNovo = document.querySelector('.grade-turmas-busca');
    filtroNovo.value = 'ANA';
    filtroNovo.oninput();
    assert.ok(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas);

    document.getElementById('removerGrade-MAT0026').onclick();
    document.querySelector('dialog.grade-confirmacao .grade-principal').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas, undefined);

    document.getElementById('desfazerGrade').onclick();
    document.querySelector('.grade-seta').onclick();
    assert.equal(document.querySelector('.grade-turmas-busca').value, 'ANA');
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 1);

    document.getElementById('refazerGrade').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas, undefined);

    buscar().onclick();
    assert.equal(document.querySelector('.grade-turmas-busca').value, '');
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 9);

    // Excluir plano remove entradas de turmas e Desfazer restaura o filtro do plano
    const filtroPlano = document.querySelector('.grade-turmas-busca');
    filtroPlano.value = 'CARLOS';
    filtroPlano.oninput();
    assert.ok(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas);
    document.getElementById('excluirPlanoGrade').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:filtros-interface:v1')).turmas, undefined);
    document.getElementById('desfazerGrade').onclick();
    document.querySelector('.grade-seta').onclick();
    assert.equal(document.querySelector('.grade-turmas-busca').value, 'CARLOS');
    assert.equal(document.querySelectorAll('.grade-turmas-tabela tbody tr').length, 8);
});

test('plano com id __proto__ preserva o filtro de turmas após recarregar', async () => {
    const oferta = [
        {
            ...disciplina,
            turmas: Array.from({ length: 9 }, (_, i) => ({
                ...disciplina.turmas[0],
                numero: String(i + 1),
                professores: [i === 0 ? 'ANA' : 'CARLOS'],
            })),
        },
    ];
    const backup = {
        versao: 1,
        ativo: '__proto__',
        planos: [
            {
                id: '__proto__',
                nome: 'Plano especial',
                semestre: '2026.2',
                disciplinas: [{ codigo: 'MAT0026', obrigatoria: true }],
                selecionadas: [],
                inicio: '',
                fim: '',
            },
        ],
    };
    const storage = new Map();
    const primeira = await interfaceGrade(backup, undefined, oferta, undefined, 'gerador', {}, {}, storage);
    primeira.document.querySelector('.grade-seta').onclick();
    const filtro = primeira.document.querySelector('.grade-turmas-busca');
    filtro.value = 'ANA';
    filtro.oninput();

    const recarregada = (await interfaceGrade(undefined, undefined, oferta, undefined, 'gerador', {}, {}, storage))
        .document;
    recarregada.querySelector('.grade-seta').onclick();
    assert.equal(recarregada.querySelector('.grade-turmas-busca').value, 'ANA');
    assert.equal(recarregada.querySelectorAll('.grade-turmas-tabela tbody tr').length, 1);
});

test('duas abas abertas salvam filtros da interface por campo sem sobrescrever a outra aba', async () => {
    const oferta = [
        {
            ...disciplina,
            turmas: Array.from({ length: 9 }, (_, i) => ({
                ...disciplina.turmas[0],
                numero: String(i + 1),
                professores: [i === 0 ? 'ANA' : 'CARLOS'],
            })),
        },
    ];
    const storage = new Map();
    const abrir = () =>
        interfaceGrade(undefined, undefined, oferta, undefined, 'gerador', {}, { 1: 'Matemática' }, storage);

    const aba1 = await abrir();
    const aba2 = await abrir();

    const unidade1 = aba1.document.getElementById('unidadeGrade');
    unidade1.value = '1';
    unidade1.dispatchEvent(new aba1.document.defaultView.Event('change'));

    const busca2 = aba2.document.getElementById('buscaGrade');
    busca2.value = 'MAT0026';
    busca2.dispatchEvent(new aba2.document.defaultView.Event('input'));

    aba1.buscar('MAT0026').onclick();
    aba1.document.querySelector('.grade-seta').onclick();
    const filtro1 = aba1.document.querySelector('.grade-turmas-busca');
    filtro1.value = 'ANA';
    filtro1.oninput();

    busca2.value = 'CALCULO';
    busca2.dispatchEvent(new aba2.document.defaultView.Event('input'));

    const recarregada = (await abrir()).document;
    assert.equal(recarregada.getElementById('unidadeGrade').value, '1');
    assert.equal(recarregada.getElementById('buscaGrade').value, 'CALCULO');
    recarregada.querySelector('.grade-seta').onclick();
    assert.equal(recarregada.querySelector('.grade-turmas-busca').value, 'ANA');
});

test('desmarcar todos os turnos ou dias e remarcar um volta a regenerar mesmo na primeira busca em andamento', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            this.terminated = false;
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {
            this.terminated = true;
        }
    }
    const { document, buscar } = await interfaceGrade(undefined, Worker, [disciplina], undefined, 'gerador');
    buscar().onclick();

    // Primeira busca ainda rodando (nenhum resultado recebido ainda)
    document.getElementById('gerarGrade').onclick();
    assert.equal(trabalhos.length, 1);
    const turnos = [...document.querySelectorAll('input[name="turnoGrade"]')];
    for (const input of turnos) input.checked = false;
    turnos[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos[0].terminated, true);
    assert.equal(trabalhos.length, 1);
    assert.match(document.getElementById('mensagemGrade').textContent, /pelo menos um turno/i);

    turnos[0].checked = true;
    turnos[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos.length, 2);
    assert.deepEqual(Array.from(trabalhos.at(-1).dados.turnos), ['M']);

    // Ainda sem resposta do Worker, zerar todos os dias e remarcar um também retoma a busca
    const diasInputs = [...document.querySelectorAll('input[name="diaAceitoGrade"]')];
    for (const input of diasInputs) input.checked = false;
    diasInputs[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos[1].terminated, true);
    assert.equal(trabalhos.length, 2);
    assert.match(document.getElementById('mensagemGrade').textContent, /pelo menos um dia/i);

    diasInputs[0].checked = true;
    diasInputs[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos.length, 3);
    assert.deepEqual(Array.from(trabalhos.at(-1).dados.diasBloqueados), [3, 4, 5, 6, 7]);

    // Cancelar explicitamente limpa o pedido de geração e não retoma ao alterar turnos depois
    document.getElementById('cancelarGrade').onclick();
    turnos[1].checked = true;
    turnos[1].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos.length, 3);

    // Após um resultado concluído, zerar turnos e remarcar também retoma automaticamente
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: [[{ codigo: disciplina.codigo, turmas: [disciplina.turmas[0]] }]],
                truncado: false,
                diagnostico: '',
            },
        },
    });
    for (const input of turnos) input.checked = false;
    turnos[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.match(document.getElementById('mensagemGrade').textContent, /pelo menos um turno/i);
    const antesRetomada = trabalhos.length;
    turnos[0].checked = true;
    turnos[0].dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos.length, antesRetomada + 1);
    assert.deepEqual(Array.from(trabalhos.at(-1).dados.turnos), ['M']);
});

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
    assert.equal(document.querySelector('.grade-materia-subtitulo').textContent, '2/2 turmas');
    document.querySelector('.grade-escolher').onclick();
    const checks = [...document.querySelectorAll('.grade-candidata input[type="checkbox"]')];
    assert.equal(checks.length, 2);
    assert.ok(checks.every((c) => c.checked));
    checks[1].checked = false;
    checks[1].onchange();
    assert.equal(document.querySelector('.grade-materia-subtitulo').textContent, '1/2 turmas');
    let plano = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.equal(plano.disciplinas[0].permitidas.length, 1);

    // Desmarcar a última turma deixa 0 marcadas e desativa a disciplina no gerador (card cinza)
    const restante = document.querySelectorAll('.grade-candidata input[type="checkbox"]')[0];
    restante.checked = false;
    restante.onchange();
    assert.equal(document.getElementById('mensagemGrade').textContent, '');
    assert.ok(document.querySelector('.grade-materia').classList.contains('grade-materia-inativa'));
    assert.equal(document.querySelector('.grade-materia-subtitulo').textContent, 'Fora');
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

    // Navegar para Opção 1 ativa prévia; voltar para Opção 2 (já salva) oculta o banner de prévia
    document.getElementById('anteriorCombinacaoGrade').onclick();
    assert.equal(document.getElementById('previaBannerGrade').hidden, false);
    document.getElementById('proximaCombinacaoGrade').onclick();
    assert.equal(document.getElementById('previaBannerGrade').hidden, true);
});

test('setas esquerda e direita alternam combinações geradas sem interferir em controles e sobreposições', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage() {}
        terminate() {}
    }
    const tres = {
        ...disciplina,
        turmas: [
            disciplina.turmas[0],
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M12'], professores: ['CARLOS'] },
            { ...disciplina.turmas[0], numero: '03', horarios: ['24T12'], professores: ['BIA'] },
        ],
    };
    const { document, buscar, tecla } = await interfaceGrade(undefined, Worker, [tres], undefined, 'gerador');
    const seta = (target, key, modificadores = {}) => tecla(target, key, { ctrlKey: false, ...modificadores });
    const contador = () => document.querySelector('.grade-explorador-contador')?.textContent;
    const gerarCom = (turmas) => {
        document.getElementById('gerarGrade').onclick();
        trabalhos.at(-1).onmessage({
            data: {
                resultado: {
                    grupos: turmas.map((t) => [{ codigo: tres.codigo, turmas: [t] }]),
                    truncado: false,
                    diagnostico: '',
                },
            },
        });
    };

    buscar().onclick();

    // Com apenas 1 opção gerada, setas não interceptam
    gerarCom([tres.turmas[0]]);
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 1 de 1/);

    // Com 3 opções, ArrowRight e ArrowLeft navegam em ciclo e atualizam prévia e anúncio acessível
    gerarCom(tres.turmas);
    assert.equal(document.getElementById('anteriorCombinacaoGrade').getAttribute('aria-keyshortcuts'), 'ArrowLeft');
    assert.equal(document.getElementById('proximaCombinacaoGrade').getAttribute('aria-keyshortcuts'), 'ArrowRight');
    assert.equal(document.getElementById('anuncioCombinacaoGrade').textContent, '');

    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, true);
    assert.match(contador(), /Opção 2 de 3/);
    assert.equal(document.getElementById('previaTextoGrade').textContent, 'Prévia: Opção 2 de 3');
    assert.equal(document.getElementById('anuncioCombinacaoGrade').textContent, 'Opção 2 de 3');
    assert.match(document.querySelector('.grade-evento').title, /Turma 02/);

    // Funciona com foco em checkbox de turno (após alternar filtro do gerador)
    const turno = document.querySelector('input[name="turnoGrade"]');
    assert.equal(seta(turno, 'ArrowRight').defaultPrevented, true);
    assert.match(contador(), /Opção 3 de 3/);

    // Dá a volta ao passar da última para a primeira e da primeira para a última
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, true);
    assert.match(contador(), /Opção 1 de 3/);
    assert.equal(seta(document.body, 'ArrowLeft').defaultPrevented, true);
    assert.match(contador(), /Opção 3 de 3/);

    // Não intercepta modificadores do navegador/seleção
    for (const modificadores of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
        assert.equal(seta(document.body, 'ArrowRight', modificadores).defaultPrevented, false);
        assert.match(contador(), /Opção 3 de 3/);
    }

    // Não intercepta campos de texto, número, selects ou lista de resultados da busca
    assert.equal(seta(document.getElementById('buscaGrade'), 'ArrowRight').defaultPrevented, false);
    assert.equal(seta(document.getElementById('limiteHorasGrade'), 'ArrowLeft').defaultPrevented, false);
    assert.equal(seta(document.getElementById('ordenarGrade'), 'ArrowRight').defaultPrevented, false);
    const botaoBusca = buscar();
    assert.equal(seta(botaoBusca, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 3 de 3/);

    // Respeita rolagem horizontal na grade semanal e na tabela de turmas quando há overflow, mas permite navegar sem overflow
    const rolagem = document.getElementById('rolagemGrade');
    Object.defineProperty(rolagem, 'scrollWidth', { configurable: true, value: 600 });
    Object.defineProperty(rolagem, 'clientWidth', { configurable: true, value: 400 });
    assert.equal(seta(rolagem, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 3 de 3/);
    Object.defineProperty(rolagem, 'scrollWidth', { configurable: true, value: 400 });
    assert.equal(seta(rolagem, 'ArrowLeft').defaultPrevented, true);
    assert.match(contador(), /Opção 2 de 3/);

    document.querySelector('.grade-seta').onclick();
    const rolagemTurmas = document.querySelector('.grade-turmas-scroll');
    const checkTurma = rolagemTurmas.querySelector('input[type="checkbox"]');
    Object.defineProperty(rolagemTurmas, 'scrollWidth', { configurable: true, value: 520 });
    Object.defineProperty(rolagemTurmas, 'clientWidth', { configurable: true, value: 360 });
    assert.equal(seta(checkTurma, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 2 de 3/);
    Object.defineProperty(rolagemTurmas, 'scrollWidth', { configurable: true, value: 360 });
    assert.equal(seta(checkTurma, 'ArrowRight').defaultPrevented, true);
    assert.match(contador(), /Opção 3 de 3/);
    assert.equal(seta(checkTurma, 'ArrowLeft').defaultPrevented, true);
    assert.match(contador(), /Opção 2 de 3/);
    document.querySelector('.grade-seta').onclick();

    // Não intercepta com modal aberto ou popover aberto
    const modal = document.createElement('dialog');
    modal.setAttribute('open', '');
    document.body.append(modal);
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 2 de 3/);
    modal.remove();

    const mudancas = document.getElementById('mudancasCombinacaoGrade');
    mudancas.hidePopover = () => {};
    mudancas.matches = (sel) => sel === ':popover-open';
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
    assert.match(contador(), /Opção 2 de 3/);
    mudancas.matches = () => false;

    // Preserva foco dentro do explorador e cai para a seta quando o botão Aplicar fica desabilitado
    document.getElementById('usarCombinacaoGrade').onclick();
    let focado = null;
    const origFocus = document.defaultView.HTMLElement.prototype.focus;
    document.defaultView.HTMLElement.prototype.focus = function () {
        focado = this;
    };
    try {
        assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, true);
        assert.match(contador(), /Opção 3 de 3/);
        const usarOp3 = document.getElementById('usarCombinacaoGrade');
        Object.defineProperty(document, 'activeElement', { configurable: true, get: () => usarOp3 });
        // Opção 3 -> Opção 1 (não aplicada): foco permanece em #usarCombinacaoGrade
        assert.equal(seta(usarOp3, 'ArrowRight').defaultPrevented, true);
        assert.match(contador(), /Opção 1 de 3/);
        assert.equal(focado?.id, 'usarCombinacaoGrade');
        // Opção 1 -> Opção 2 (já aplicada, #usarCombinacaoGrade desabilitado): foco vai para #proximaCombinacaoGrade
        const usarOp1 = document.getElementById('usarCombinacaoGrade');
        Object.defineProperty(document, 'activeElement', { configurable: true, get: () => usarOp1 });
        assert.equal(seta(usarOp1, 'ArrowRight').defaultPrevented, true);
        assert.match(contador(), /Opção 2 de 3/);
        assert.equal(focado?.id, 'proximaCombinacaoGrade');
    } finally {
        document.defaultView.HTMLElement.prototype.focus = origFocus;
        delete document.activeElement;
    }

    // No modo manual não navega; ao voltar para o gerador volta a navegar
    document.getElementById('modoManualGrade').onclick();
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
    document.getElementById('modoGeradorGrade').onclick();
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, true);
    assert.match(contador(), /Opção 3 de 3/);

    // Durante nova busca ou após cancelar sem explorador visível, não navega
    document.getElementById('gerarGrade').onclick();
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
    document.getElementById('cancelarGrade').onclick();
    assert.equal(seta(document.body, 'ArrowRight').defaultPrevented, false);
});

test('alternar opções distingue professor igual, turma diferente e matéria que entrou ou saiu', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage() {}
        terminate() {}
    }
    const turma = (numero, horario, professores) => ({
        ...disciplina.turmas[0],
        numero,
        horarios: [horario],
        professores,
    });
    const oferta = [
        { ...disciplina, turmas: [turma('01', '24M12', ['ANA']), turma('02', '35M12', [{ nome: 'Ana' }])] },
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS',
            turmas: [turma('01', '24T12', ['BIA']), { ...turma('03', '35T12', ['LEO', 'LIA']), local: 'Sala omitida' }],
        },
        { codigo: 'EST0023', nome: 'ESTATÍSTICA', turmas: [turma('01', '6M12', ['ANA'])] },
        { codigo: 'ECO0001', nome: 'ECONOMIA', turmas: [turma('01', '6M34', ['BIA'])] },
        { codigo: 'FIS0001', nome: 'FÍSICA', turmas: [turma('01', '6T12', ['LEO'])] },
        { codigo: 'FIL0001', nome: 'FILOSOFIA', turmas: [turma('01', '2N12', []), turma('02', '3N12', [])] },
    ];
    const plano = {
        id: 'comparacao',
        nome: 'Comparação',
        semestre: '2026.2',
        disciplinas: oferta.map(({ codigo }) => ({ codigo, obrigatoria: false })),
        selecionadas: [],
        inicio: '',
        fim: '',
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, Worker, oferta);
    const combinar = (indices) =>
        indices.flatMap((indice, i) =>
            indice === null ? [] : [{ codigo: oferta[i].codigo, turmas: [oferta[i].turmas[indice]] }],
        );
    const grupos = [combinar([0, 0, 0, null, 0, 0]), combinar([1, 1, null, 0, 0, 1])];
    const gerar = () => {
        document.getElementById('gerarGrade').onclick();
        trabalhos.at(-1).onmessage({ data: { resultado: { grupos, truncado: false, diagnostico: '' } } });
    };
    const cartao = (nome) =>
        [...document.querySelectorAll('.grade-explorador-item')].find(
            (item) => item.querySelector('strong').textContent === nome,
        );

    gerar();
    assert.equal(document.querySelector('.grade-comparacao'), null);
    const botaoMudancas = () => document.querySelector('[popovertarget="mudancasCombinacaoGrade"]');
    assert.equal(botaoMudancas()?.disabled, true);
    document.getElementById('proximaCombinacaoGrade').onclick();
    assert.equal(botaoMudancas().disabled, false);
    assert.ok(botaoMudancas().classList.contains('grade-mudanca-materia'));
    const painel = () => document.getElementById('mudancasCombinacaoGrade');
    assert.equal(painel().getAttribute('popover'), 'auto');
    assert.match(painel().textContent, /Opção 1 → Opção 2/);
    assert.match(painel().textContent, /Saiu · ESTATÍSTICA/);
    const colunas = painel().querySelectorAll('.grade-mudanca-professor .grade-comparacao-colunas > div');
    assert.match(colunas[0].textContent, /Antes.*Turma 01.*24M12/);
    assert.match(colunas[1].textContent, /Agora.*Turma 02.*35M12/);
    assert.match(painel().textContent, /Mesmo professor · Ana/);
    assert.doesNotMatch(painel().textContent, /Sala omitida|Mudou a turma/);
    assert.deepEqual(
        [...painel().querySelectorAll('.grade-mudanca-turma .grade-comparacao-docente')].map((n) => n.textContent),
        ['BIA', 'LEO', 'LIA', 'A definir', 'A definir'],
    );
    assert.match(painel().textContent, /Entrou · ECONOMIA/);
    assert.ok(cartao('CÁLCULO 2').classList.contains('grade-mudanca-professor'));
    assert.ok(cartao('ALGORITMOS').classList.contains('grade-mudanca-turma'));
    assert.ok(cartao('ECONOMIA').classList.contains('grade-mudanca-materia'));
    assert.ok(cartao('FILOSOFIA').classList.contains('grade-mudanca-turma'));
    assert.ok(!cartao('FÍSICA').className.includes('grade-mudanca'));
    assert.ok(!document.querySelector('.grade-explorador-lista').textContent.includes('→'));

    document.getElementById('anteriorCombinacaoGrade').onclick();
    assert.match(painel().textContent, /Opção 2 → Opção 1/);
    assert.match(painel().textContent, /Saiu · ECONOMIA/);
    assert.ok(cartao('ESTATÍSTICA').classList.contains('grade-mudanca-materia'));
    gerar();
    assert.equal(painel(), null);
    assert.equal(botaoMudancas().disabled, true);
});

test('Sem conflitos fica oculto no gerador sem criar Worker extra e volta no modo manual', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const outra = {
        codigo: 'FIS0001',
        nome: 'FÍSICA',
        turmas: [
            { ...disciplina.turmas[0], numero: '01', horarios: ['24M12'] },
            { ...disciplina.turmas[0], numero: '02', horarios: ['35M34'] },
        ],
    };
    const plano = {
        id: 'sem-conflitos-modo',
        nome: 'Modos',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [
            { codigo: disciplina.codigo, obrigatoria: true },
            { codigo: outra.codigo, obrigatoria: true },
        ],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
        filtros: { vagas: false, encaixe: true, extras: false },
    };
    const { document } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        Worker,
        [disciplina, outra],
        undefined,
        'gerador',
    );
    assert.equal(document.getElementById('filtroEncaixeGrade').hidden, true);
    assert.equal(trabalhos.length, 0);
    // No gerador, todas as turmas da disciplina seguem visíveis para seleção manual de permitidas
    document.querySelector('[data-codigo="FIS0001"] .grade-materia-toggle').onclick();
    assert.equal(document.querySelectorAll('[data-codigo="FIS0001"] .grade-candidata').length, 2);

    // Ao trocar para Escolher turmas, Sem conflitos reaparece marcado e oculta a turma conflitante
    document.getElementById('modoManualGrade').onclick();
    assert.equal(document.getElementById('filtroEncaixeGrade').hidden, false);
    assert.equal(document.getElementById('encaixeGrade').checked, true);
    document.querySelector('[data-codigo="FIS0001"] .grade-materia-toggle').onclick();
    assert.equal(document.querySelectorAll('[data-codigo="FIS0001"] .grade-selecionar-turma').length, 1);

    // A página /gerador-grade/ já nasce com Sem conflitos oculto no HTML inicial
    const htmlGerador = fs.readFileSync(path.join(publicRoot, 'gerador-grade/index.html'), 'utf8');
    assert.match(htmlGerador, /id="filtroEncaixeGrade"[^>]*hidden/);
});

test('ocultar extras remove extras da geração no gerador e mantém selecionadas no modo manual', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const extra = {
        codigo: 'CIC0004',
        nome: 'ALGORITMOS',
        turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['35M12'] }],
    };
    const base = {
        id: 'extras',
        nome: 'Extras',
        semestre: '2026.2',
        disciplinas: [{ codigo: extra.codigo, obrigatoria: false, ativa: true }],
        selecionadas: [],
        inicio: '',
        fim: '',
        filtros: { vagas: false, encaixe: false, extras: true },
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: base.id, planos: [base] }, Worker, [
        disciplina,
        extra,
    ]);
    // Só existe extra e Ocultar extras está marcado: card oculto e botão de gerar desabilitado
    assert.equal(document.querySelectorAll('.grade-materia').length, 0);
    assert.equal(document.getElementById('gerarGrade').disabled, true);

    // Com uma obrigatória + uma extra, Ocultar extras envia só a obrigatória e não exibe Grade parcial
    const planoMisto = {
        ...base,
        id: 'extras-misto',
        disciplinas: [
            { codigo: disciplina.codigo, obrigatoria: true, ativa: true },
            { codigo: extra.codigo, obrigatoria: false, ativa: true },
        ],
        selecionadas: [{ codigo: extra.codigo, nome: extra.nome, turma: extra.turmas[0] }],
    };
    const { document: docMisto } = await interfaceGrade(
        { versao: 1, ativo: planoMisto.id, planos: [planoMisto] },
        Worker,
        [disciplina, extra],
    );
    assert.equal(docMisto.querySelectorAll('.grade-materia').length, 1);
    assert.equal(docMisto.getElementById('gerarGrade').disabled, false);
    docMisto.getElementById('gerarGrade').onclick();
    assert.deepEqual(
        Array.from(trabalhos.at(-1).dados.pedidos, (p) => p.codigo),
        ['MAT0026'],
    );
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: [[{ codigo: 'MAT0026', turmas: [disciplina.turmas[0]] }]],
                truncado: false,
                diagnostico: '',
            },
        },
    });
    assert.equal(docMisto.querySelector('.grade-explorador-parcial'), null);

    // Desmarcar Ocultar extras traz a extra de volta mantendo ativa = true
    docMisto.getElementById('ocultarExtrasGrade').checked = false;
    docMisto.getElementById('ocultarExtrasGrade').onchange();
    assert.equal(docMisto.querySelectorAll('.grade-materia').length, 2);
    docMisto.getElementById('gerarGrade').onclick();
    assert.deepEqual(
        Array.from(trabalhos.at(-1).dados.pedidos, (p) => p.codigo),
        ['MAT0026', 'CIC0004'],
    );

    // No modo manual, Ocultar extras mantém visível a extra que já está selecionada na semana
    docMisto.getElementById('ocultarExtrasGrade').checked = true;
    docMisto.getElementById('ocultarExtrasGrade').onchange();
    docMisto.getElementById('modoManualGrade').onclick();
    assert.equal(docMisto.querySelectorAll('.grade-materia').length, 2);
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
        document.getElementById('buscaGrade').focus = () => assert.fail('A remoção não deve focar a busca');
        let semRolagem;
        document.getElementById('desfazerGrade').focus = (opcoes) => {
            semRolagem = opcoes?.preventScroll;
        };
        document.getElementById('removerGrade-MAT0026').onclick();
        document.querySelector('dialog .grade-principal').onclick();
        assert.equal(semRolagem, true);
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
        { semestre: '2026.5', arquivo: 'bad.json' },
        { semestre: '2026.1', arquivo: '../bad.json' },
        { semestre: '2026.1', arquivo: '/bad.json' },
        { semestre: '2026.1', arquivo: 'bad.json?x' },
        { semestre: '2026.2', arquivo: '2026-2.json' },
        { semestre: '2026.4', arquivo: '2026-4.json' },
        { semestre: '2027.1', arquivo: '2027-1.json' },
    ]);
    const select = document.getElementById('semestreGrade');
    assert.deepEqual(
        [...select.options].map((o) => o.value),
        ['2027.1', '2026.4', '2026.2'],
    );
    assert.deepEqual(
        [...select.options].map((o) => o.textContent),
        ['2027.1', '2026.4', '2026.2'],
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
    for (const valor of ['2026.4', '2026.2', '2027.1']) {
        select.value = valor;
        select.onchange();
        await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos.length, 3);
    assert.equal(buscar().disabled, true);
});

test('Grade abre o semestre principal em um perfil novo, mesmo com oferta mais recente', async () => {
    const semestres = [
        { semestre: '2027.1', arquivo: '2027-1.json' },
        { semestre: '2026.4', arquivo: '2026-4.json' },
    ];
    const { document, requisicoes } = await interfaceGrade(
        undefined,
        undefined,
        undefined,
        semestres,
        undefined,
        undefined,
        undefined,
        undefined,
        '2026.4',
    );
    assert.equal(document.getElementById('semestreGrade').value, '2026.4');
    assert.ok(requisicoes.includes('/data/turmas/2026-4.json'));
    assert.ok(!requisicoes.includes('/data/turmas/2027-1.json'));
});

test('copiar grade mantém o original, carrega só as ofertadas e informa as ausentes', async () => {
    const ausente = { ...disciplina, codigo: 'CIC0004', nome: 'ALGORITMOS' };
    const origem = {
        id: 'origem',
        nome: 'Minha grade',
        semestre: '2026.2',
        inicio: '2026-08-01',
        fim: '2026-12-01',
        disciplinas: [
            { codigo: disciplina.codigo, obrigatoria: true, ativa: false, permitidas: ['turma-antiga'] },
            { codigo: ausente.codigo, obrigatoria: false },
        ],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
    };
    const oferta = {
        '2026-2.json': [disciplina, ausente],
        '2026-4.json': [],
        '2027-1.json': [disciplina],
    };
    const semestres = [
        { semestre: '2026.2', arquivo: '2026-2.json' },
        { semestre: '2026.4', arquivo: '2026-4.json' },
        { semestre: '2027.1', arquivo: '2027-1.json' },
    ];
    const backup = { versao: 1, ativo: origem.id, planos: [origem] };
    const { document, storage, requisicoes } = await interfaceGrade(backup, undefined, oferta, semestres);
    const criar = document.createElement.bind(document);
    document.createElement = (tag) => {
        const node = criar(tag);
        if (tag === 'dialog') {
            node.showModal = () => node.setAttribute('open', '');
            node.close = () => {
                node.removeAttribute('open');
                node.dispatchEvent(new document.defaultView.Event('close'));
            };
        }
        return node;
    };
    document.getElementById('copiarPlanoGrade').onclick();
    const dialog = document.querySelector('dialog[open]');
    const [semestreNovo, verao] = dialog.querySelectorAll('option');
    assert.equal(semestreNovo.value, '2027.1');
    const formulario = dialog.querySelector('form');
    verao.setAttribute('selected', '');
    await formulario.onsubmit({ preventDefault() {} });
    assert.match(dialog.querySelector('[role="status"]').textContent, /Nenhuma disciplina pôde ser copiada/);
    assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')), backup);
    for (const turmas of ['texto', [null]]) {
        oferta['2026-4.json'] = [{ ...disciplina, turmas }];
        await formulario.onsubmit({ preventDefault() {} });
        assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')), backup);
        assert.equal(dialog.hasAttribute('open'), true);
        assert.match(dialog.querySelector('[role="status"]').textContent, /Não foi possível copiar/);
        assert.equal(document.getElementById('semestreGrade').value, origem.semestre);
    }
    verao.removeAttribute('selected');
    semestreNovo.setAttribute('selected', '');
    dialog.querySelector('select').dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(dialog.querySelector('[role="status"]').textContent, '');
    await formulario.onsubmit({ preventDefault() {} });
    const salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(salvo.planos.length, 2);
    assert.deepEqual(salvo.planos[0], origem);
    const copia = salvo.planos[1];
    assert.equal(salvo.ativo, copia.id);
    assert.equal(copia.semestre, '2027.1');
    assert.deepEqual(copia.disciplinas, [{ codigo: disciplina.codigo, obrigatoria: true, ativa: false }]);
    assert.deepEqual(copia.selecionadas, []);
    assert.equal(copia.inicio, '');
    assert.equal(copia.fim, '');
    assert.match(document.getElementById('mensagemGrade').textContent, /Sem oferta em 2027\.1.*ALGORITMOS/);
    assert.equal(requisicoes.filter((url) => url.endsWith('2027-1.json')).length, 1);
    document.getElementById('desfazerGrade').onclick();
    assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')), backup);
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

test('modal aberto bloqueia desfazer e refazer mesmo com foco fora dele', async () => {
    const { document, buscar, storage, tecla } = await interfaceGrade();
    buscar().onclick();
    const chave = 'trajetoria-unb:grade:v1';
    const comDisciplina = storage.get(chave);
    const modal = document.createElement('dialog');
    modal.setAttribute('open', '');
    document.body.append(modal);
    assert.equal(tecla(document.body, 'z').defaultPrevented, false);
    assert.equal(storage.get(chave), comDisciplina);

    modal.removeAttribute('open');
    assert.equal(tecla(document.body, 'z').defaultPrevented, true);
    const semDisciplina = storage.get(chave);
    modal.setAttribute('open', '');
    assert.equal(tecla(document.body, 'y', { ctrlKey: false, metaKey: true }).defaultPrevented, false);
    assert.equal(tecla(document.body, 'z', { shiftKey: true }).defaultPrevented, false);
    assert.equal(storage.get(chave), semDisciplina);

    modal.removeAttribute('open');
    assert.equal(tecla(document.body, 'y').defaultPrevented, true);
    assert.equal(storage.get(chave), comDisciplina);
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

test('explorador destaca extras incluídas e obrigatórias ausentes em linhas distintas', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const oferta = [
        {
            codigo: 'EST0023',
            nome: 'ESTATÍSTICA',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['24M12'] }],
        },
        {
            codigo: 'MAT0026',
            nome: 'CÁLCULO 2',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['24M12'] }],
        },
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['35M12'] }],
        },
    ];
    const plano = {
        id: 'parcial-ui',
        nome: 'Parcial UI',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [
            { codigo: 'EST0023', obrigatoria: true },
            { codigo: 'MAT0026', obrigatoria: true },
            { codigo: 'CIC0004', obrigatoria: false },
        ],
        selecionadas: [],
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, Worker, oferta);

    // Botão antigo "Ver alternativas parciais" não existe mais nas duas páginas
    assert.equal(document.getElementById('parciaisGrade'), null);
    const htmlGerador = fs.readFileSync(path.join(publicRoot, 'gerador-grade/index.html'), 'utf8');
    assert.equal(htmlGerador.includes('parciaisGrade'), false);

    // Gera com 3 opções: completa, 1 omitida e 2 omitidas
    document.getElementById('gerarGrade').onclick();
    const ultimaBusca = trabalhos.at(-1);
    assert.equal('tipo' in ultimaBusca.dados, false);
    assert.equal('parcial' in ultimaBusca.dados, false);
    ultimaBusca.onmessage({
        data: {
            resultado: {
                grupos: [
                    [
                        { codigo: 'EST0023', turmas: [oferta[0].turmas[0]] },
                        { codigo: 'CIC0004', turmas: [oferta[2].turmas[0]] },
                    ],
                    [{ codigo: 'CIC0004', turmas: [oferta[2].turmas[0]] }],
                    [
                        { codigo: 'EST0023', turmas: [oferta[0].turmas[0]] },
                        { codigo: 'MAT0026', turmas: [oferta[1].turmas[0]] },
                        { codigo: 'CIC0004', turmas: [oferta[2].turmas[0]] },
                    ],
                    [
                        { codigo: 'EST0023', turmas: [oferta[0].turmas[0]] },
                        { codigo: 'MAT0026', turmas: [oferta[1].turmas[0]] },
                    ],
                ],
                truncado: false,
                diagnostico: '',
            },
        },
    });

    // Opção 1: 1 matéria omitida logo abaixo do topo (antes das métricas)
    let card = document.querySelector('.grade-explorador');
    let filhos = [...card.children].map((n) => n.className);
    assert.equal(filhos.indexOf('grade-explorador-parcial'), filhos.indexOf('grade-explorador-topo') + 1);
    assert.ok(filhos.indexOf('grade-explorador-parcial') < filhos.indexOf('grade-explorador-metricas'));
    assert.equal(card.querySelector('.grade-explorador-parcial-titulo').textContent, 'Grade parcial');
    assert.equal(card.querySelector('.grade-explorador-extras').textContent, 'Extra incluída: ALGORITMOS.');
    assert.equal(
        card.querySelector('.grade-explorador-parcial .grade-conflito').textContent,
        'Obrigatória de fora: CÁLCULO 2.',
    );

    // Opção 2: 2 matérias omitidas com "e"
    document.getElementById('proximaCombinacaoGrade').onclick();
    card = document.querySelector('.grade-explorador');
    assert.equal(
        card.querySelector('.grade-explorador-parcial .grade-conflito').textContent,
        'Obrigatórias de fora: ESTATÍSTICA e CÁLCULO 2.',
    );

    // Opção 3: todas incluídas -> aviso some
    document.getElementById('proximaCombinacaoGrade').onclick();
    card = document.querySelector('.grade-explorador');
    assert.equal(card.querySelector('.grade-explorador-parcial'), null);

    document.getElementById('proximaCombinacaoGrade').onclick();
    card = document.querySelector('.grade-explorador');
    assert.equal(card.querySelector('.grade-explorador-parcial'), null);

    // Depois de uma busca com 0 resultados, alterar filtro de turno refaz a busca automaticamente
    ultimaBusca.onmessage({ data: { resultado: { grupos: [], truncado: false, diagnostico: '' } } });
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({ data: { resultado: { grupos: [], truncado: false, diagnostico: 'Sem turmas.' } } });
    const antes = trabalhos.length;
    const turnoNoite = document.querySelector('input[name="turnoGrade"][value="N"]');
    turnoNoite.checked = false;
    turnoNoite.dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(trabalhos.length, antes + 1);
});

test('busca ranqueia correspondência exata primeiro, suporta Mostrar mais e prioriza unidade sem esconder o geral', async () => {
    const distrações = Array.from({ length: 14 }, (_, i) => ({
        codigo: `FEF01${String(i).padStart(2, '0')}`,
        nome: `EDUCAÇÃO FÍSICA APLICADA ${i + 10}`,
        turmas: [{ ...disciplina.turmas[0], unidades: ['400'] }],
    }));
    const oferta = [
        ...distrações,
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES',
            turmas: [{ ...disciplina.turmas[0], unidades: ['508'] }],
        },
        {
            codigo: 'FGA0124',
            nome: 'PROJETO DE ALGORITMOS',
            turmas: [{ ...disciplina.turmas[0], unidades: ['673'] }],
        },
        {
            codigo: 'IFD0171',
            nome: 'FISICA 1',
            turmas: [{ ...disciplina.turmas[0], unidades: ['440'] }],
        },
    ];
    const unidades = {
        400: 'FACULDADE DE EDUCAÇÃO FÍSICA - BRASÍLIA',
        440: 'INSTITUTO DE FÍSICA - BRASÍLIA',
        508: 'DEPTO CIÊNCIAS DA COMPUTAÇÃO - BRASÍLIA',
        673: 'CAMPUS UNB GAMA: FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA - BRASÍLIA',
    };
    const { document, buscar } = await interfaceGrade(undefined, undefined, oferta, undefined, 'manual', {}, unidades);

    // Correspondência exata "fisica 1" fica em 1º lugar (antes das 14 distrações com "1" no código)
    buscar('fisica 1');
    const codigosFisica = [...document.querySelectorAll('.grade-busca-item strong')].map((n) => n.textContent);
    assert.equal(codigosFisica[0], 'IFD0171');
    assert.equal(codigosFisica.length, 12);
    assert.match(document.querySelector('.grade-busca-item small').textContent, /INSTITUTO DE FÍSICA/);

    // Botão Mostrar mais expande o limite de resultados
    document.querySelector('.grade-busca-mais').onclick();
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 15);

    // Filtro de prioridade por unidade: selecionar unidade não abre a lista até clicar na caixa de busca
    const selectUnidade = document.getElementById('unidadeGrade');
    const campoBusca = document.getElementById('buscaGrade');
    assert.equal(document.getElementById('unidadeBuscaWrapGrade').hidden, false);
    campoBusca.value = '';
    selectUnidade.value = '673';
    selectUnidade.dispatchEvent(new document.defaultView.Event('change'));
    assert.deepEqual([...document.querySelectorAll('.grade-busca-item strong')], []);

    campoBusca.dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
    assert.deepEqual(
        [...document.querySelectorAll('.grade-busca-item strong')].map((n) => n.textContent),
        ['FGA0124'],
    );

    buscar('algoritmos');
    const secoes = [...document.querySelectorAll('.grade-busca-secao')].map((n) => n.textContent);
    assert.deepEqual(secoes, ['Nesta unidade (1)', 'Em outras unidades (1)']);
    assert.deepEqual(
        [...document.querySelectorAll('.grade-busca-item strong')].map((n) => n.textContent),
        ['FGA0124', 'CIC0004'],
    );

    // Sem resultado na unidade escolhida, mostra automaticamente resultados gerais
    buscar('fisica 1');
    assert.match(document.querySelector('.grade-busca-secao').textContent, /Nada em .*Resultados gerais/i);
    assert.equal(document.querySelector('.grade-busca-item strong').textContent, 'IFD0171');

    // Busca direta por sigla/apelido da unidade também funciona sem filtro selecionado
    selectUnidade.value = '';
    selectUnidade.dispatchEvent(new document.defaultView.Event('change'));
    buscar('algoritmos fcte');
    assert.deepEqual(
        [...document.querySelectorAll('.grade-busca-item strong')].map((n) => n.textContent),
        ['FGA0124'],
    );
});

test('selecionar unidade só abre ao clicar na busca e a lista permanece aberta após adicionar matérias', async () => {
    const extrasFcte = Array.from({ length: 14 }, (_, i) => ({
        codigo: `FGA02${String(i).padStart(2, '0')}`,
        nome: `ENGENHARIA APLICADA ${i + 1}`,
        turmas: [{ ...disciplina.turmas[0], unidades: ['673'] }],
    }));
    const oferta = [
        ...extrasFcte,
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES',
            turmas: [{ ...disciplina.turmas[0], unidades: ['508'] }],
        },
        {
            codigo: 'CIC0090',
            nome: 'ESTRUTURAS DE DADOS',
            turmas: [{ ...disciplina.turmas[0], unidades: ['508'] }],
        },
    ];
    const unidades = {
        508: 'DEPTO CIÊNCIAS DA COMPUTAÇÃO - BRASÍLIA',
        673: 'CAMPUS UNB GAMA: FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA - BRASÍLIA',
    };
    const { document, buscar, storage } = await interfaceGrade(
        undefined,
        undefined,
        oferta,
        undefined,
        'manual',
        {},
        unidades,
    );
    const Event = document.defaultView.Event;
    const campoBusca = document.getElementById('buscaGrade');
    const selectUnidade = document.getElementById('unidadeGrade');
    const clicar = (alvo) => {
        alvo.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        alvo.dispatchEvent(new Event('click', { bubbles: true }));
    };

    // Selecionar unidade não abre as matérias automaticamente
    selectUnidade.value = '673';
    selectUnidade.dispatchEvent(new Event('change'));
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 0);

    // Clicar na caixa de busca abre as matérias da unidade selecionada
    clicar(campoBusca);
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 12);

    // Expandir com Mostrar mais e adicionar uma matéria mantém a lista aberta e preserva o limite expandido
    clicar(document.querySelector('.grade-busca-mais'));
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 14);

    clicar(document.querySelector('.grade-busca-item button'));

    const itensAposUnidade = [...document.querySelectorAll('.grade-busca-item button')];
    assert.equal(itensAposUnidade.length, 14);
    assert.equal(itensAposUnidade[0].disabled, true);
    assert.equal(itensAposUnidade[0].textContent, 'No plano');
    assert.equal(itensAposUnidade[1].disabled, false);
    assert.equal(itensAposUnidade[1].textContent, 'Adicionar');

    // Adicionar uma segunda matéria da mesma lista aberta funciona em seguida
    clicar(itensAposUnidade[1]);
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas.length, 2);
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 14);

    // Trocar de unidade com a busca vazia fecha a lista até clicar novamente na caixa de busca
    selectUnidade.value = '508';
    selectUnidade.dispatchEvent(new Event('change'));
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 0);

    // Seta para baixo na caixa de busca também abre para uso por teclado
    const setaBaixo = new Event('keydown', { bubbles: true, cancelable: true });
    setaBaixo.key = 'ArrowDown';
    campoBusca.dispatchEvent(setaBaixo);
    assert.deepEqual(
        [...document.querySelectorAll('.grade-busca-item strong')].map((n) => n.textContent),
        ['CIC0004', 'CIC0090'],
    );

    // Pressionar Escape fecha a lista aberta (e não intercepta quando já está fechada)
    const escAberto = new Event('keydown', { bubbles: true, cancelable: true });
    escAberto.key = 'Escape';
    campoBusca.dispatchEvent(escAberto);
    assert.equal(escAberto.defaultPrevented, true);
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 0);

    const escFechado = new Event('keydown', { bubbles: true, cancelable: true });
    escFechado.key = 'Escape';
    campoBusca.dispatchEvent(escFechado);
    assert.equal(escFechado.defaultPrevented, false);

    // Busca por texto (mesmo com "Todas as unidades") também permanece aberta após adicionar
    selectUnidade.value = '';
    selectUnidade.dispatchEvent(new Event('change'));
    const btnTexto = buscar('CIC00');
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 2);
    clicar(btnTexto);
    assert.equal(campoBusca.value, 'CIC00');
    const botoesTexto = [...document.querySelectorAll('.grade-busca-item button')];
    assert.equal(botoesTexto.length, 2);
    assert.equal(botoesTexto[0].textContent, 'No plano');
    assert.equal(botoesTexto[0].disabled, true);
    assert.equal(botoesTexto[1].textContent, 'Adicionar');
    assert.equal(botoesTexto[1].disabled, false);

    // Clicar fora fecha os resultados e clicar novamente na busca reabre com o termo preservado
    clicar(document.getElementById('disciplinasGrade'));
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 0);
    clicar(campoBusca);
    assert.equal(document.querySelectorAll('.grade-busca-item').length, 2);
});

test('corrige filtros no gerador, troca de modo, validação de dias, prioridade e conflitos lado a lado', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const lotada = {
        codigo: 'MAT0026',
        nome: 'CÁLCULO 2',
        turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['24M12'], vagas: 30, matriculados: 30 }],
    };
    const livre = {
        codigo: 'CIC0004',
        nome: 'ALGORITMOS',
        turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['24M12'], vagas: 30, matriculados: 10 }],
    };
    const plano = {
        id: 'fixes',
        nome: 'Correções',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [
            { codigo: 'MAT0026', obrigatoria: true },
            { codigo: 'CIC0004', obrigatoria: false },
        ],
        selecionadas: [],
        filtros: { vagas: true, encaixe: false, extras: false },
    };
    const { document } = await interfaceGrade({ versao: 1, ativo: plano.id, planos: [plano] }, Worker, [lotada, livre]);

    // No gerador, matéria ativa sem turmas com vaga continua visível com aviso (não vira fantasma)
    assert.equal(document.querySelectorAll('.grade-materia').length, 2);
    assert.match(document.querySelector('[data-codigo="MAT0026"] .grade-aviso-filtros').textContent, /filtros atuais/i);

    // Botão Obrigatória destaca obrigatória (sem aria-pressed invertido) e inclui texto visível no aria-label
    const btnObrig = document.getElementById('obrigatoriaGrade0');
    const btnExtra = document.getElementById('obrigatoriaGrade1');
    assert.equal(btnObrig.classList.contains('grade-prioridade-obrigatoria'), true);
    assert.equal(btnExtra.classList.contains('grade-prioridade-obrigatoria'), false);
    assert.equal(btnObrig.getAttribute('aria-pressed'), null);
    assert.match(btnObrig.getAttribute('aria-label'), /^Obrigatória/);

    // Desmarcar todos os 6 dias valida imediatamente sem criar Worker
    const antesDias = trabalhos.length;
    for (const input of document.querySelectorAll('input[name="diaAceitoGrade"]')) input.checked = false;
    document.getElementById('gerarGrade').onclick();
    assert.equal(trabalhos.length, antesDias);
    assert.match(document.getElementById('mensagemGrade').textContent, /pelo menos um dia/i);
    for (const input of document.querySelectorAll('input[name="diaAceitoGrade"]')) input.checked = true;

    // Gerar -> ir para Escolher turmas -> voltar para Gerar ressincroniza a prévia semanal
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: [[{ codigo: 'CIC0004', turmas: [livre.turmas[0]] }]],
                truncado: false,
                diagnostico: '',
            },
        },
    });
    assert.equal(document.getElementById('previaBannerGrade').hidden, false);
    document.getElementById('modoManualGrade').onclick();
    assert.equal(document.getElementById('previaBannerGrade').hidden, true);
    document.getElementById('modoGeradorGrade').onclick();
    assert.equal(document.getElementById('previaBannerGrade').hidden, false);

    // Zerar turnos após já ter resultados limpa as combinações antigas e a prévia
    for (const input of document.querySelectorAll('input[name="turnoGrade"]')) input.checked = false;
    document.querySelector('input[name="turnoGrade"]').dispatchEvent(new document.defaultView.Event('change'));
    assert.equal(document.querySelector('.grade-explorador'), null);
    assert.equal(document.getElementById('previaBannerGrade').hidden, true);
    assert.match(document.getElementById('mensagemGrade').textContent, /pelo menos um turno/i);
    for (const input of document.querySelectorAll('input[name="turnoGrade"]')) input.checked = true;

    // No modo manual, se todas as matérias forem ocultas pelos filtros, exibe aviso claro em vez de tela vazia
    document.getElementById('modoManualGrade').onclick();
    document.getElementById('ocultarExtrasGrade').checked = true;
    document.getElementById('ocultarExtrasGrade').onchange();
    assert.equal(document.querySelectorAll('.grade-materia').length, 0);
    assert.match(document.getElementById('disciplinasGrade').textContent, /Nenhuma das 2 disciplina/);

    // Backup com conflito renderiza blocos em faixas lado a lado no DOM semanal
    const planoConflito = {
        ...plano,
        id: 'conflito-dom',
        selecionadas: [
            { codigo: 'MAT0026', nome: lotada.nome, turma: lotada.turmas[0] },
            { codigo: 'CIC0004', nome: livre.nome, turma: livre.turmas[0] },
        ],
        filtros: { vagas: false, encaixe: false, extras: false },
    };
    const { document: docConf } = await interfaceGrade(
        { versao: 1, ativo: planoConflito.id, planos: [planoConflito] },
        undefined,
        [lotada, livre],
        undefined,
        'manual',
    );
    const blocos = [...docConf.querySelectorAll('#semanaGrade .grade-evento')];
    assert.equal(blocos.length, 4);
    assert.ok(blocos.every((b) => b.style.width.includes('50%')));
    assert.ok(blocos.some((b) => b.style.marginLeft.includes('50%')));
});

test('trocar de semestre enquanto unidades.json carrega mantém o filtro de unidades habilitado', async () => {
    let resolverUnidades;
    let resolverPrimeiraOferta;
    let chamadasUnidades = 0;
    const semestres = [
        { semestre: '2026.2', arquivo: '2026-2.json' },
        { semestre: '2026.1', arquivo: '2026-1.json' },
    ];
    const { document, HTMLElement } = parseHTML(fs.readFileSync(path.join(publicRoot, 'grade/index.html'), 'utf8'));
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
    const context = vm.createContext({
        document,
        URL,
        TextEncoder,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        window: {},
        location: { href: 'https://exemplo.test/grade/' },
        matchMedia: () => ({ matches: false }),
        CSS: { escape: (s) => s },
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        fetch: async (url) => {
            if (url.pathname.endsWith('index.json')) return { ok: true, json: async () => ({ semestres }) };
            if (url.pathname.endsWith('componentes.json')) return { ok: true, json: async () => ({ componentes: {} }) };
            if (url.pathname.endsWith('unidades.json')) {
                chamadasUnidades++;
                return new Promise((resolve) => {
                    resolverUnidades = () =>
                        resolve({ ok: true, json: async () => ({ unidades: { 1: 'DEPARTAMENTO DE MATEMÁTICA' } }) });
                });
            }
            if (url.pathname.endsWith('2026-2.json')) {
                return new Promise((resolve) => {
                    resolverPrimeiraOferta = () =>
                        resolve({ ok: true, json: async () => ({ disciplinas: [disciplina] }) });
                });
            }
            return { ok: true, json: async () => ({ disciplinas: [disciplina] }) };
        },
    });
    for (const file of [
        'common.js',
        'grade-horarios.js',
        'grade-classificacao.js',
        'grade-calculos.js',
        'grade-arquivos.js',
        'grade-filtros.js',
        'grade-disponibilidade.js',
        'grade-png.js',
        'grade.js',
    ]) {
        vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', file), 'utf8'), context, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    const semestreSelect = document.getElementById('semestreGrade');
    semestreSelect.value = '2026.1';
    semestreSelect.onchange();
    await new Promise((resolve) => setImmediate(resolve));
    resolverUnidades();
    resolverPrimeiraOferta();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    const unidadeSelect = document.getElementById('unidadeGrade');
    assert.equal(chamadasUnidades, 1);
    assert.equal(unidadeSelect.disabled, false);
    assert.ok([...unidadeSelect.options].some((op) => op.value === '1'));
});

test('plano histórico sem oferta no catálogo recebe a carga horária quando componentes.json chega depois', async () => {
    let resolverComponentes;
    const planoHistorico = {
        id: 'hist-2026-1',
        nome: 'Grade antiga',
        semestre: '2026.1',
        inicio: '',
        fim: '',
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true }],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
    };
    const { document, HTMLElement } = parseHTML(fs.readFileSync(path.join(publicRoot, 'grade/index.html'), 'utf8'));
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
    const storage = new Map([
        ['trajetoria-unb:grade:v1', JSON.stringify({ versao: 1, ativo: planoHistorico.id, planos: [planoHistorico] })],
    ]);
    const context = vm.createContext({
        document,
        URL,
        TextEncoder,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        window: {},
        location: { href: 'https://exemplo.test/grade/' },
        matchMedia: () => ({ matches: false }),
        CSS: { escape: (s) => s },
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        fetch: async (url) => {
            if (url.pathname.endsWith('index.json')) {
                return {
                    ok: true,
                    json: async () => ({ semestres: [{ semestre: '2026.2', arquivo: '2026-2.json' }] }),
                };
            }
            if (url.pathname.endsWith('componentes.json')) {
                return new Promise((resolve) => {
                    resolverComponentes = () =>
                        resolve({
                            ok: true,
                            json: async () => ({ componentes: { MAT0026: { nome: 'CÁLCULO 2', cargaHoraria: 90 } } }),
                        });
                });
            }
            return { ok: true, json: async () => ({ disciplinas: [disciplina] }) };
        },
    });
    for (const file of [
        'common.js',
        'grade-horarios.js',
        'grade-classificacao.js',
        'grade-calculos.js',
        'grade-arquivos.js',
        'grade-filtros.js',
        'grade-disponibilidade.js',
        'grade-png.js',
        'grade.js',
    ]) {
        vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', file), 'utf8'), context, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(document.querySelector('.grade-disciplina-linha .grade-horas'), null);
    resolverComponentes();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(document.querySelector('.grade-disciplina-linha .grade-horas')?.textContent, '– 90 h');
});

test('turma com horario variavel permanece visivel na grade e destaca blocos pontuais com datas', async () => {
    const variavel = {
        codigo: 'CEM0142',
        nome: 'PRÁTICA DESPORTIVA – FUTMANOBOL',
        turmas: [
            {
                numero: '01',
                horarios: ['2T56', '7T123456', '2N1234', '7N12'],
                horariosPeriodos: [
                    { horarios: ['2T56', '7T123456', '2N1234'], inicio: '2027-01-11', fim: '2027-02-12' },
                    { horarios: ['2T56', '7T123456', '2N1234', '7N12'], inicio: '2027-02-13', fim: '2027-02-17' },
                ],
                professores: ['PROF A'],
                local: 'A definir',
                vagas: 75,
                matriculados: 0,
                unidades: ['650'],
            },
        ],
    };
    const { document, buscar, storage } = await interfaceGrade(
        undefined,
        undefined,
        [variavel],
        [{ semestre: '2026.4', arquivo: '2026-4.json' }],
        'manual',
    );
    buscar('CEM0142').onclick();
    assert.match(document.getElementById('disciplinasGrade').textContent, /Varia por semana/);
    assert.match(document.getElementById('disciplinasGrade').textContent, /13\/02\/2027–17\/02\/2027/);

    document.getElementById('turmaManual-CEM0142-0').onclick();
    const eventos = [...document.querySelectorAll('#semanaGrade .grade-evento')];
    const parciais = [...document.querySelectorAll('#semanaGrade .grade-evento-parcial')];
    // 2T56+2N1234 (segunda continuo), 7T123456 (sabado regular), 7N12 (sabado pontual separado)
    assert.equal(eventos.length, 3);
    assert.equal(parciais.length, 1);
    assert.equal(parciais[0].querySelector('.grade-evento-datas')?.textContent, '13/02–17/02');
    assert.match(parciais[0].title, /Somente 13\/02\/2027–17\/02\/2027/);
    const continuos = eventos.filter((e) => !e.classList.contains('grade-evento-parcial'));
    assert.equal(continuos.length, 2);
    assert.ok(continuos.every((e) => e.querySelector('.grade-evento-datas')?.textContent === '11/01–17/02'));

    const aviso = document.querySelector('#conflitosGrade .grade-aviso-datas');
    assert.ok(aviso);
    assert.match(aviso.textContent, /13\/02\/2027–17\/02\/2027/);
    assert.equal(document.querySelector('#conflitosGrade .grade-conflito'), null);

    const salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(salvo.planos[0].selecionadas[0].turma.horariosPeriodos.length, 2);

    document.getElementById('modoGeradorGrade').onclick();
    document.getElementById('toggleMateriaGrade-CEM0142').onclick();
    const check = document.getElementById('candidataGrade-CEM0142-0');
    assert.equal(check.disabled, false);
    assert.equal(check.checked, true);
    assert.match(document.querySelector('.grade-materia-subtitulo').textContent, /1\/1 turma/);
});

test('IDs legados sem datas continuam casando com turma unica que ganhou horariosPeriodos sem casar variantes ambiguas', async () => {
    const calc = require('../public/js/grade-calculos.js');
    const turmaAntiga = {
        numero: '01',
        horarios: ['35T45'],
        professores: ['PROF MAT'],
        local: 'ICC',
        vagas: 36,
        matriculados: 29,
        unidades: ['518'],
    };
    const idLegadoMat = calc.idTurma('MAT0010', turmaAntiga);
    const idLegadoAmb = calc.idTurma('AMB0001', turmaAntiga);
    const ofertaAtual = [
        {
            codigo: 'MAT0010',
            nome: 'GEOMETRIA ANALÍTICA',
            turmas: [
                {
                    ...turmaAntiga,
                    horariosPeriodos: [{ horarios: ['35T45'], inicio: '2026-08-10', fim: '2026-12-14' }],
                },
                { ...turmaAntiga, numero: '02', horarios: ['24M12'] },
            ],
        },
        {
            codigo: 'AMB0001',
            nome: 'VARIANTES COM MESMO BASE ID',
            turmas: [
                {
                    ...turmaAntiga,
                    horariosPeriodos: [{ horarios: ['35T45'], inicio: '2027-01-11', fim: '2027-01-20' }],
                },
                {
                    ...turmaAntiga,
                    horariosPeriodos: [{ horarios: ['35T45'], inicio: '2027-01-21', fim: '2027-02-17' }],
                },
            ],
        },
    ];
    const backupLegado = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Plano salvo',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'MAT0010', obrigatoria: true, permitidas: [idLegadoMat] },
                    { codigo: 'AMB0001', obrigatoria: true, permitidas: [idLegadoAmb] },
                ],
                selecionadas: [{ codigo: 'MAT0010', nome: 'GEOMETRIA ANALÍTICA', turma: turmaAntiga }],
            },
        ],
    };

    const { document, storage } = await interfaceGrade(backupLegado, undefined, ofertaAtual);
    const subtitulos = [...document.querySelectorAll('.grade-materia-subtitulo')].map((el) => el.textContent);
    assert.deepEqual(subtitulos, ['1/2 turmas', '0/2 turmas']);

    document.getElementById('toggleMateriaGrade-MAT0010').onclick();
    assert.equal(document.getElementById('candidataGrade-MAT0010-0').checked, true);
    assert.equal(document.getElementById('candidataGrade-MAT0010-1').checked, false);
    assert.ok(document.getElementById('fixarEscolhidaGrade-MAT0010'));

    // Ao permitir tambem a turma 02, todas ficam marcadas e permitidas vira null (sem reter ID legado)
    const check2 = document.getElementById('candidataGrade-MAT0010-1');
    check2.checked = true;
    check2.onchange();
    const atualizado = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    assert.equal(atualizado.planos[0].disciplinas[0].permitidas, null);

    // No modo manual, a turma salva sem datas casa com a turma 01 da oferta sem duplicar linha
    document.getElementById('modoManualGrade').onclick();
    document.getElementById('toggleMateriaGrade-MAT0010').onclick();
    const linhas = document.querySelectorAll('#corpoMateriaGrade-MAT0010 tbody tr');
    assert.equal(linhas.length, 2);
    assert.equal(linhas[0].classList.contains('grade-turma-escolhida'), true);
});

test('turma curta de faixa unica exibe datas na grade semanal, visao por dia e PNG sem estilo tracejado', async () => {
    const curta = {
        codigo: 'FCE0046',
        nome: 'INTRODUÇÃO A SAÚDE DO TRABALHADOR',
        turmas: [
            {
                numero: '01',
                horarios: ['2M12345', '3456M1234'],
                horariosPeriodos: [{ horarios: ['2M12345', '3456M1234'], inicio: '2027-01-11', fim: '2027-01-20' }],
                professores: ['DEBORA MOURA PASSOS'],
                local: 'UAC 12',
                vagas: 40,
                matriculados: 0,
                unidades: ['672'],
            },
        ],
    };
    const plano = {
        id: 'verao-curta',
        nome: 'Verão',
        semestre: '2026.4',
        inicio: '',
        fim: '',
        disciplinas: [{ codigo: 'FCE0046', obrigatoria: true }],
        selecionadas: [{ codigo: 'FCE0046', nome: curta.nome, turma: curta.turmas[0] }],
    };
    const { document } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        undefined,
        [curta],
        [{ semestre: '2026.4', arquivo: '2026-4.json' }],
        'manual',
    );
    const blocos = [...document.querySelectorAll('#semanaGrade .grade-evento')];
    assert.equal(blocos.length, 5);
    assert.equal(document.querySelectorAll('#semanaGrade .grade-evento-parcial').length, 0);
    assert.ok(blocos.every((b) => b.querySelector('.grade-evento-datas')?.textContent === '11/01–20/01'));

    // Visao por dia exibe data completa
    const diaSelect = document.getElementById('diaGrade');
    diaSelect.value = '2';
    diaSelect.onchange();
    assert.equal(document.querySelector('#semanaGrade .grade-evento-datas')?.textContent, '11/01/2027–20/01/2027');

    // PNG inclui a data no card e na legenda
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
    assert.match(tudo, /11\/01–20\/01 · UAC 12/);
    assert.match(tudo, /INTRODUÇÃO A SAÚDE DO TRABALHADOR · T\.01 · 11\/01–20\/01/);
});

test('seletor de limite máximo de horas alerta no modo manual, persiste no plano e filtra no gerador', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const oferta = [
        {
            codigo: 'MAT0026',
            nome: 'CÁLCULO 2',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['24M12'] }],
        },
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['35M12'] }],
        },
        {
            codigo: 'SEM0001',
            nome: 'SEMINÁRIO',
            turmas: [{ ...disciplina.turmas[0], numero: '01', horarios: ['6M12'] }],
        },
    ];
    const componentes = {
        MAT0026: { nome: 'CÁLCULO 2', cargaHoraria: 240 },
        CIC0004: { nome: 'ALGORITMOS', cargaHoraria: 180 },
    };
    const plano = {
        id: 'lim-h',
        nome: 'Limite',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [
            { codigo: 'MAT0026', obrigatoria: true },
            { codigo: 'CIC0004', obrigatoria: true },
        ],
        selecionadas: [
            { codigo: 'MAT0026', nome: 'CÁLCULO 2', turma: oferta[0].turmas[0] },
            { codigo: 'CIC0004', nome: 'ALGORITMOS', turma: oferta[1].turmas[0] },
        ],
    };
    const { document, buscar, storage } = await interfaceGrade(
        { versao: 1, ativo: plano.id, planos: [plano] },
        Worker,
        oferta,
        undefined,
        'manual',
        componentes,
    );
    const Event = document.defaultView.Event;
    const campo = document.getElementById('limiteHorasGrade');
    const wrap = document.getElementById('limiteHorasWrapGrade');

    // Sem limite inicialmente (330 a 960 h, passo de 15 h; instrução via aria-describedby; sem créditos)
    assert.equal(campo.value, '');
    const htmlGerador = parseHTML(fs.readFileSync('public/gerador-grade/index.html', 'utf8')).document;
    for (const doc of [document, htmlGerador]) {
        const input = doc.getElementById('limiteHorasGrade');
        assert.equal(input.getAttribute('min'), '330');
        assert.equal(input.getAttribute('max'), '960');
        assert.equal(input.getAttribute('step'), '15');
        assert.equal(input.getAttribute('aria-describedby'), 'ajudaLimiteHorasGrade');
        assert.ok(doc.getElementById('ajudaLimiteHorasGrade'));
    }
    assert.equal(document.getElementById('limiteCreditosGrade'), null);
    assert.equal(wrap.classList.contains('grade-pill-limite-ativo'), false);
    assert.equal(document.getElementById('resumoGrade').textContent, '2 disciplina(s) · 420 h');
    assert.equal(document.querySelector('#conflitosGrade .grade-aviso-limite'), null);

    // Definir limite de 360 h salva no plano, destaca o seletor, exibe razão em horas no resumo e alerta estouro (+60 h)
    campo.value = '360';
    campo.dispatchEvent(new Event('input'));
    assert.equal(wrap.classList.contains('grade-pill-limite-ativo'), true);
    campo.dispatchEvent(new Event('change'));
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].limiteHoras, 360);
    assert.equal(document.getElementById('resumoGrade').textContent, '2 disciplina(s) · 420 / 360 h');
    const aviso = document.querySelector('#conflitosGrade .grade-aviso-limite');
    assert.ok(aviso);
    assert.match(aviso.textContent, /420 h de 360 h \(\+60 h\)/);

    // Valores inválidos (fora de 330..960, fora do passo de 15, decimal, badInput ou checkValidity=false) restauram o último válido
    for (const caso of [
        { value: '0', badInput: false, valid: false },
        { value: '1', badInput: false, valid: false },
        { value: '100', badInput: false, valid: false },
        { value: '315', badInput: false, valid: false },
        { value: '340', badInput: false, valid: false },
        { value: '360.5', badInput: false, valid: false },
        { value: '975', badInput: false, valid: false },
        { value: '1000', badInput: false, valid: false },
        { value: '', badInput: true, valid: false },
        { value: '360', badInput: false, valid: false },
    ]) {
        campo.value = caso.value;
        Object.defineProperty(campo, 'validity', {
            configurable: true,
            value: { badInput: caso.badInput },
        });
        campo.checkValidity = () => caso.valid;
        campo.dispatchEvent(new Event('change'));
        assert.equal(campo.value, '360');
        assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].limiteHoras, 360);
        assert.equal(campo.getAttribute('aria-describedby'), 'ajudaLimiteHorasGrade mensagemGrade');
        assert.match(document.getElementById('mensagemGrade').textContent, /330 a 960 horas, de 15 em 15/i);
    }
    Object.defineProperty(campo, 'validity', { configurable: true, value: { badInput: false } });
    campo.checkValidity = () => true;

    // No gerador, envia maxHoras e cargaHoraria de cada pedido ao Worker e regenera ao alterar o limite
    document.getElementById('modoGeradorGrade').onclick();
    buscar('SEM0001').onclick();
    document.getElementById('gerarGrade').onclick();
    const cargaEnviada = trabalhos.at(-1).dados;
    assert.equal(cargaEnviada.maxHoras, 360);
    assert.deepEqual(
        Array.from(cargaEnviada.pedidos, (p) => [p.codigo, p.cargaHoraria]),
        [
            ['MAT0026', 240],
            ['CIC0004', 180],
            ['SEM0001', null],
        ],
    );
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: [[{ codigo: 'MAT0026', turmas: [oferta[0].turmas[0]] }]],
                truncado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(document.getElementById('estadoGeradorGrade').textContent, /sem carga informada/i);
    assert.match(document.querySelector('.grade-explorador-metricas').textContent, /240 h/);

    // Alterar limite para 450 h após uma busca refaz a geração automaticamente com o novo teto e limpa associação de erro
    const antesRegerar = trabalhos.length;
    campo.value = '450';
    campo.dispatchEvent(new Event('change'));
    assert.equal(campo.getAttribute('aria-describedby'), 'ajudaLimiteHorasGrade');
    assert.equal(trabalhos.length, antesRegerar + 1);
    assert.equal(trabalhos.at(-1).dados.maxHoras, 450);

    // Limpar o campo remove limiteHoras do plano e permite desfazer
    campo.value = '';
    campo.dispatchEvent(new Event('change'));
    assert.equal(Object.hasOwn(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0], 'limiteHoras'), false);
    assert.equal(wrap.classList.contains('grade-pill-limite-ativo'), false);
    assert.equal(document.getElementById('resumoGrade').textContent, '2 disciplina(s) · 420 h');
    document.getElementById('desfazerGrade').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].limiteHoras, 450);
    assert.equal(campo.value, '450');
});

test('falha em componentes.json bloqueia geração com limite de horas e tenta novamente ao clicar de novo', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    let falharComponentes = true;
    let chamadasComponentes = 0;
    const plano = {
        id: 'err-comp',
        nome: 'Com limite',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        limiteHoras: 360,
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true }],
        selecionadas: [{ codigo: disciplina.codigo, nome: disciplina.nome, turma: disciplina.turmas[0] }],
    };
    const { document, HTMLElement } = parseHTML(fs.readFileSync(path.join(publicRoot, 'grade/index.html'), 'utf8'));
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
    const storage = new Map([
        ['trajetoria-unb:grade:v1', JSON.stringify({ versao: 1, ativo: plano.id, planos: [plano] })],
    ]);
    const context = vm.createContext({
        document,
        URL,
        TextEncoder,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        Worker,
        window: { Worker },
        location: { href: 'https://exemplo.test/grade/' },
        matchMedia: () => ({ matches: false }),
        CSS: { escape: (s) => s },
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        fetch: async (url) => {
            if (url.pathname.endsWith('index.json')) {
                return {
                    ok: true,
                    json: async () => ({ semestres: [{ semestre: '2026.2', arquivo: '2026-2.json' }] }),
                };
            }
            if (url.pathname.endsWith('componentes.json')) {
                chamadasComponentes++;
                if (falharComponentes) return { ok: false, status: 503 };
                return {
                    ok: true,
                    json: async () => ({ componentes: { MAT0026: { nome: 'CÁLCULO 2', cargaHoraria: 60 } } }),
                };
            }
            if (url.pathname.endsWith('unidades.json')) return { ok: true, json: async () => ({ unidades: {} }) };
            return { ok: true, json: async () => ({ disciplinas: [disciplina] }) };
        },
    });
    for (const file of [
        'common.js',
        'grade-horarios.js',
        'grade-classificacao.js',
        'grade-calculos.js',
        'grade-arquivos.js',
        'grade-filtros.js',
        'grade-disponibilidade.js',
        'grade-png.js',
        'grade.js',
    ]) {
        vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', file), 'utf8'), context, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    // Aviso na semana diferencia falha de carregamento de disciplina sem carga
    assert.match(
        document.querySelector('#conflitosGrade .grade-aviso-limite')?.textContent,
        /Não foi possível carregar/,
    );

    // No gerador, tenta recarregar componentes.json e não dispara Worker enquanto continuar falhando
    document.getElementById('modoGeradorGrade').onclick();
    document.getElementById('gerarGrade').onclick();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(chamadasComponentes, 2);
    assert.equal(trabalhos.length, 0);
    assert.match(document.getElementById('mensagemGrade').textContent, /Não foi possível carregar as cargas horárias/);

    // Quando o catálogo volta a responder, clicar novamente recarrega e envia a carga real (60 h) ao Worker
    falharComponentes = false;
    document.getElementById('gerarGrade').onclick();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(chamadasComponentes, 3);
    assert.equal(trabalhos.length, 1);
    assert.equal(trabalhos[0].dados.maxHoras, 360);
    assert.equal(trabalhos[0].dados.pedidos[0].cargaHoraria, 60);
});

test('exibe avisos de confirmação ou corte no gerador e descarta resposta atrasada após cancelar', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            this.terminated = false;
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {
            this.terminated = true;
        }
    }
    const plano = {
        id: 'status-worker',
        nome: 'Status',
        semestre: '2026.2',
        inicio: '',
        fim: '',
        disciplinas: [{ codigo: disciplina.codigo, obrigatoria: true }],
        selecionadas: [],
    };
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
    const storage = new Map([
        ['trajetoria-unb:grade:v1', JSON.stringify({ versao: 1, ativo: plano.id, planos: [plano] })],
    ]);
    const context = vm.createContext({
        document,
        URL,
        TextEncoder,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        Worker,
        window: { Worker },
        location: { href: 'https://exemplo.test/grade/' },
        matchMedia: () => ({ matches: false }),
        CSS: { escape: (s) => s },
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        fetch: async (url) => {
            if (url.pathname.endsWith('index.json')) {
                return {
                    ok: true,
                    json: async () => ({ semestres: [{ semestre: '2026.2', arquivo: '2026-2.json' }] }),
                };
            }
            if (url.pathname.endsWith('unidades.json')) return { ok: true, json: async () => ({ unidades: {} }) };
            if (url.pathname.endsWith('componentes.json')) return { ok: true, json: async () => ({ componentes: {} }) };
            return { ok: true, json: async () => ({ disciplinas: [disciplina] }) };
        },
    });
    for (const file of [
        'common.js',
        'grade-horarios.js',
        'grade-classificacao.js',
        'grade-calculos.js',
        'grade-arquivos.js',
        'grade-filtros.js',
        'grade-disponibilidade.js',
        'grade-png.js',
        'grade.js',
    ]) {
        vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', file), 'utf8'), context, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    document.getElementById('modoGeradorGrade').onclick();
    const grupoExemplo = [[{ codigo: disciplina.codigo, turmas: [disciplina.turmas[0]] }]];
    const vinteGrupos = Array.from({ length: 20 }, () => grupoExemplo[0]);
    const estado = () => document.getElementById('estadoGeradorGrade').textContent;

    // Critério de otimização confirmado ao concluir a busca
    document.getElementById('ordenarGrade').value = 'menos-dias';
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: vinteGrupos,
                truncado: true,
                cortadoPorTempo: false,
                cortadoPorNos: false,
                confirmado: true,
                diagnostico: '',
            },
        },
    });
    assert.match(estado(), /20 grade\(s\) encontrada\(s\)\. Mostrando as 20 melhores opções\./);

    // Corte por tempo em critério de otimização
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: vinteGrupos,
                truncado: true,
                cortadoPorTempo: true,
                cortadoPorNos: false,
                confirmado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(estado(), /Tempo limite atingido — mostrando as melhores opções encontradas\./);

    // Corte por tempo e resultado regular em Variedade
    document.getElementById('ordenarGrade').value = 'variedade';
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: vinteGrupos,
                truncado: true,
                cortadoPorTempo: true,
                cortadoPorNos: false,
                confirmado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(estado(), /Tempo limite atingido — mostrando opções variadas encontradas\./);

    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: vinteGrupos,
                truncado: true,
                cortadoPorTempo: false,
                cortadoPorNos: false,
                confirmado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(estado(), /Mostrando 20 opções variadas\./);

    // Corte por nós em otimização
    document.getElementById('ordenarGrade').value = 'mais-cedo';
    document.getElementById('gerarGrade').onclick();
    trabalhos.at(-1).onmessage({
        data: {
            resultado: {
                grupos: vinteGrupos,
                truncado: true,
                cortadoPorTempo: false,
                cortadoPorNos: true,
                confirmado: false,
                diagnostico: '',
            },
        },
    });
    assert.match(estado(), /Limite da busca atingido — mostrando as melhores opções encontradas\./);

    // Cancelar encerra o Worker e descarta completamente respostas ou erros atrasados
    document.getElementById('gerarGrade').onclick();
    const cancelado = trabalhos.at(-1);
    assert.equal(document.getElementById('cancelarGrade').hidden, false);
    document.getElementById('cancelarGrade').onclick();
    assert.equal(cancelado.terminated, true);
    assert.equal(document.getElementById('cancelarGrade').hidden, true);
    assert.equal(estado(), 'Busca cancelada.');
    assert.equal(document.getElementById('combinacoesGrade').children.length, 0);

    cancelado.onmessage({
        data: {
            resultado: {
                grupos: grupoExemplo,
                truncado: false,
                cortadoPorTempo: false,
                cortadoPorNos: false,
                confirmado: true,
                diagnostico: '',
            },
        },
    });
    cancelado.onerror();
    assert.equal(estado(), 'Busca cancelada.');
    assert.equal(document.getElementById('combinacoesGrade').children.length, 0);
    assert.equal(document.getElementById('mensagemGrade').textContent, '');

    // Alterar turno, dia ou ordenação enquanto um Worker ainda roda reinicia a busca e descarta a resposta antiga
    document.getElementById('gerarGrade').onclick();
    const antigo = trabalhos.at(-1);
    const manha = document.querySelector('input[name="turnoGrade"][value="M"]');
    manha.checked = false;
    manha.dispatchEvent(new Event('change'));
    const novo = trabalhos.at(-1);
    assert.notEqual(novo, antigo);
    assert.equal(antigo.terminated, true);
    assert.deepEqual(Array.from(novo.dados.turnos), ['T', 'N']);

    // Resposta atrasada do Worker anterior (com grade matutina) é descartada
    antigo.onmessage({
        data: {
            resultado: {
                grupos: grupoExemplo,
                truncado: false,
                cortadoPorTempo: false,
                cortadoPorNos: false,
                confirmado: true,
                diagnostico: '',
            },
        },
    });
    assert.equal(estado(), 'Procurando combinações…');
    assert.equal(document.getElementById('combinacoesGrade').children.length, 0);

    // Resposta do novo Worker (sem turmas compatíveis com T/N) é publicada normalmente
    novo.onmessage({
        data: {
            resultado: {
                grupos: [],
                truncado: false,
                cortadoPorTempo: false,
                cortadoPorNos: false,
                confirmado: false,
                diagnostico: 'Sem turmas compatíveis com os turnos/dias selecionados para: MAT0026.',
            },
        },
    });
    assert.match(estado(), /0 grade\(s\) encontrada\(s\)\./);
    assert.match(estado(), /Sem turmas compatíveis/);
});

test('grade-worker aplica orçamento híbrido de 3 milhões de nós e teto de 2 segundos', () => {
    const mensagens = [];
    let opcoesCapturadas = null;
    const selfObj = {
        postMessage(msg) {
            mensagens.push(msg);
        },
    };
    const ctx = vm.createContext({
        self: selfObj,
        performance,
        importScripts(...arquivos) {
            for (const arquivo of arquivos) {
                vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', arquivo), 'utf8'), ctx, {
                    filename: arquivo,
                });
            }
        },
    });
    vm.runInContext(fs.readFileSync(path.join(publicRoot, 'js', 'grade-worker.js'), 'utf8'), ctx, {
        filename: 'grade-worker.js',
    });
    const gradeCalculos = vm.runInContext('GradeCalculos', ctx);
    const originalGerar = gradeCalculos.gerarGrades;
    gradeCalculos.gerarGrades = (pedidos, opcoes) => {
        opcoesCapturadas = opcoes;
        return originalGerar(pedidos, opcoes);
    };
    selfObj.onmessage({
        data: {
            pedidos: [{ codigo: disciplina.codigo, obrigatoria: true, turmas: disciplina.turmas }],
            ordenar: 'menos-dias',
            diversificar: false,
        },
    });
    assert.equal(opcoesCapturadas.maxResultados, 20);
    assert.equal(opcoesCapturadas.maxNos, 3000000);
    assert.equal(opcoesCapturadas.maxTempoMs, 2000);
    assert.equal(mensagens.length, 1);
    assert.equal(mensagens[0].resultado.confirmado, true);
    assert.equal(mensagens[0].resultado.cortadoPorTempo, false);
    assert.equal(mensagens[0].resultado.cortadoPorNos, false);
});

test('fixar outra turma e desafixar restaura exatamente as permitidas', async () => {
    const oferta = [
        { ...disciplina, turmas: [disciplina.turmas[0], { ...disciplina.turmas[0], numero: '02', horarios: ['3T1'] }] },
    ];
    const { document, buscar, storage } = await interfaceGrade(undefined, undefined, oferta);
    const ler = () => JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas[0];
    buscar().onclick();
    document.querySelector('.grade-escolher').onclick();
    const segunda = document.getElementById('candidataGrade-MAT0026-1');
    segunda.checked = false;
    segunda.onchange();
    const incluir = document.getElementById('usarGrade0');
    incluir.checked = false;
    incluir.onchange();
    const antes = ler();
    document.querySelector('[aria-label="Fixar turma 02 de MAT0026"]').onclick();
    assert.ok(ler().fixada);
    assert.equal(document.getElementById('usarGrade0').checked, true);
    assert.deepEqual(ler().permitidas, antes.permitidas);
    assert.equal(document.getElementById('candidataGrade-MAT0026-1').checked, true);
    const trava = document.querySelector('.grade-turma-acao .grade-cadeado[aria-pressed="true"]');
    assert.ok(trava.querySelector('svg'));
    trava.onclick();
    assert.deepEqual(ler(), antes);
});

test('turma fixada continua gerando grades mesmo com seu turno ou dia desmarcado nos filtros', async () => {
    const calc = require('../public/js/grade-calculos.js');
    class Worker {
        postMessage(dados) {
            try {
                const { pedidos, turnos, diasBloqueados, disponibilidade, ordenar, diversificar, maxHoras } = dados;
                this.onmessage?.({
                    data: {
                        resultado: calc.gerarGrades(pedidos, {
                            turnos,
                            diasBloqueados,
                            disponibilidade,
                            ordenar,
                            diversificar,
                            maxHoras,
                        }),
                    },
                });
            } catch (erro) {
                this.onmessage?.({ data: { erro: erro.message } });
            }
        }
        terminate() {}
    }
    const oferta = [
        {
            ...disciplina,
            turmas: [
                disciplina.turmas[0],
                { ...disciplina.turmas[0], numero: '02', horarios: ['7N12'], professores: ['CARLOS'] },
            ],
        },
        {
            codigo: 'CIC0004',
            nome: 'ALGORITMOS',
            turmas: [
                { ...disciplina.turmas[0], numero: '01', horarios: ['35M12'], professores: ['BIA'] },
                { ...disciplina.turmas[0], numero: '02', horarios: ['7N12'], professores: ['LEO'] },
            ],
        },
    ];
    const { document, buscar } = await interfaceGrade(undefined, Worker, oferta, undefined, 'gerador');
    buscar('MAT0026').onclick();
    buscar('CIC0004').onclick();
    document.querySelector('[data-codigo="MAT0026"] .grade-escolher').onclick();
    document.querySelector('[aria-label="Fixar turma 02 de MAT0026"]').onclick();

    const noite = document.querySelector('input[name="turnoGrade"][value="N"]');
    noite.checked = false;
    noite.dispatchEvent(new document.defaultView.Event('change'));
    const sabado = document.querySelector('input[name="diaAceitoGrade"][value="7"]');
    sabado.checked = false;
    sabado.dispatchEvent(new document.defaultView.Event('change'));

    document.getElementById('gerarGrade').onclick();
    assert.equal(document.getElementById('mensagemGrade').textContent, '');
    assert.match(document.querySelector('.grade-explorador-contador').textContent, /Opção 1 de 1/);
    const itens = [...document.querySelectorAll('.grade-explorador-item')].map((item) => item.textContent);
    assert.equal(itens.length, 2);
    assert.ok(itens.some((t) => t.includes('MAT0026') && t.includes('Turma 02')));
    assert.ok(itens.some((t) => t.includes('CIC0004') && t.includes('Turma 01')));
    assert.ok(document.getElementById('semanaGrade').textContent.includes('Sábado'));
    assert.ok(document.getElementById('semanaGrade').textContent.includes('N1'));
});

test('disponibilidade só grava ao aplicar e sobrevive à troca de ordenação e à recarga', async (t) => {
    const oferta = [
        {
            ...disciplina,
            turmas: [...disciplina.turmas, { ...disciplina.turmas[0], numero: '02', horarios: ['3T6', '3N4'] }],
        },
    ];
    const { document, storage, buscar } = await interfaceGrade(undefined, undefined, oferta);
    const abrir = () => {
        document.getElementById('disponibilidadeGrade').onclick();
        const dialog = document.querySelector('dialog');
        assert.equal(dialog.querySelectorAll('tbody tr').length, 12);
        assert.equal(dialog.querySelector('[data-periodo="N1"]'), null);
        const bloquear = dialog.querySelector('[data-periodo="T6"] [data-modo="bloquear"]');
        const preferir = dialog.querySelector('[data-periodo="T6"] [data-modo="preferir"]');
        bloquear.onclick();
        bloquear.onclick();
        assert.equal(bloquear.getAttribute('aria-pressed'), 'false');
        preferir.onclick();
        bloquear.onclick();
        assert.equal(preferir.getAttribute('aria-pressed'), 'false');
        dialog.querySelector('[data-periodo="N4"] [data-modo="preferir"]').onclick();
        return dialog;
    };
    const criar = document.createElement.bind(document);
    t.mock.method(document, 'createElement', (tag, ...args) => {
        const elemento = criar(tag, ...args);
        if (tag === 'dialog') {
            elemento.showModal = () => elemento.setAttribute('open', '');
            elemento.close = () => elemento.remove();
        }
        return elemento;
    });
    document.getElementById('disponibilidadeGrade').onclick();
    assert.equal(document.querySelectorAll('dialog tbody tr').length, 10);
    assert.equal(document.querySelector('dialog [data-periodo="T6"]'), null);
    const dialog = document.querySelector('dialog');
    assert.equal(dialog.getAttribute('closedby'), 'any');
    let foco = dialog.querySelector('[data-modo]');
    assert.equal(foco.autofocus, true);
    for (const botao of dialog.querySelectorAll('[data-modo]')) {
        botao.focus = () => {
            foco = botao;
            botao.dispatchEvent(new document.defaultView.Event('focusin', { bubbles: true }));
        };
    }
    for (const key of ['ArrowUp', 'ArrowRight', 'ArrowDown']) {
        const evento = new document.defaultView.Event('keydown', { bubbles: true, cancelable: true });
        evento.key = key;
        foco.dispatchEvent(evento);
        assert.equal(evento.defaultPrevented, true);
    }
    assert.equal(foco, dialog.querySelector('[data-periodo="M2"] [data-modo="preferir"]'));
    assert.equal(foco.getAttribute('tabindex'), '0');
    assert.equal(dialog.querySelector('[data-modo]').getAttribute('tabindex'), '-1');
    document.querySelector('dialog .grade-botao').onclick();
    buscar().onclick();
    abrir().querySelector('.grade-botao').onclick();
    assert.equal(document.getElementById('disponibilidadeGrade').textContent, 'Disponibilidade');
    abrir().querySelector('.grade-principal').onclick();
    const ordem = document.getElementById('ordenarGrade');
    ordem.value = 'menos-dias';
    ordem.dispatchEvent(new document.defaultView.Event('change'));
    const backup = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    const prefs = backup.planos[0].preferenciasGerador;
    assert.deepEqual(prefs.disponibilidade, { T6: 'bloquear', N4: 'preferir' });
    assert.equal(prefs.ordenar, 'menos-dias');
    const recarga = await interfaceGrade(backup, undefined, oferta);
    assert.equal(recarga.document.getElementById('disponibilidadeGrade').textContent, 'Disponibilidade · 2');
    const noite = document.querySelector('[name="turnoGrade"][value="N"]');
    noite.checked = false;
    noite.dispatchEvent(new document.defaultView.Event('change'));
    const botao = document.getElementById('disponibilidadeGrade');
    assert.equal(botao.textContent, 'Disponibilidade');
    botao.onclick();
    assert.equal(document.querySelector('dialog [data-periodo="T6"]'), null);
    assert.equal(document.querySelector('dialog [data-periodo="N4"]'), null);
    document.querySelector('dialog .grade-principal').onclick();
    noite.checked = true;
    noite.dispatchEvent(new document.defaultView.Event('change'));
    botao.onclick();
    assert.equal(
        document.querySelector('dialog [data-periodo="T6"] [data-modo="bloquear"]').getAttribute('aria-pressed'),
        'true',
    );
    assert.equal(
        document.querySelector('dialog [data-periodo="N4"] [data-modo="preferir"]').getAttribute('aria-pressed'),
        'true',
    );
    document.querySelector('dialog .grade-botao').onclick();
    noite.checked = false;
    noite.dispatchEvent(new document.defaultView.Event('change'));
    botao.onclick();
    document.querySelector('dialog .grade-link-acao').onclick();
    document.querySelector('dialog .grade-principal').onclick();
    assert.equal(
        JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].preferenciasGerador.disponibilidade,
        undefined,
    );
});

test('desfazer não sobrescreve uma alteração de outra aba antes do evento storage', async () => {
    const { document, storage, buscar } = await interfaceGrade();
    buscar().onclick();
    const chave = 'trajetoria-unb:grade:v1';
    const externo = JSON.parse(storage.get(chave));
    externo.planos[0].nome = 'Outra aba';
    storage.set(chave, JSON.stringify(externo));
    document.getElementById('desfazerGrade').onclick();
    assert.deepEqual(JSON.parse(storage.get(chave)), externo);
    assert.equal(document.getElementById('desfazerGrade').disabled, true);
    assert.equal(document.getElementById('refazerGrade').disabled, true);
});

test('aplicar uma grade não confirma uma gravação interrompida ou recusada', async () => {
    let worker;
    class Worker {
        constructor() {
            worker = this;
        }
        postMessage() {}
        terminate() {}
    }
    for (const externo of [true, false]) {
        const { document, buscar, storage } = await interfaceGrade(
            undefined,
            Worker,
            [disciplina],
            undefined,
            'gerador',
        );
        buscar().onclick();
        document.getElementById('gerarGrade').onclick();
        worker.onmessage({
            data: { resultado: { grupos: [[{ codigo: disciplina.codigo, turmas: [disciplina.turmas[0]] }]] } },
        });
        const chave = 'trajetoria-unb:grade:v1';
        const dados = JSON.parse(storage.get(chave));
        if (externo) {
            dados.planos[0].nome = 'Outra aba';
            storage.set(chave, JSON.stringify(dados));
        } else {
            storage.set = () => {
                throw new Error('Sem espaço');
            };
        }
        document.getElementById('usarCombinacaoGrade').onclick();
        assert.deepEqual(JSON.parse(storage.get(chave)), dados);
        assert.match(
            document.getElementById(externo ? 'mensagemGrade' : 'avisoPersistencia').textContent,
            externo ? /outra aba/ : /apenas nesta aba/,
        );
        assert.equal(document.querySelector('.grade-aplicada-selo'), null);
    }
});

test('falha de gravação permite tentar novamente sem perder o rascunho nem sobrescrever outra aba', async () => {
    for (const conflito of [false, true]) {
        const { document, buscar, storage } = await interfaceGrade();
        const chave = 'trajetoria-unb:grade:v1';
        const salvar = storage.set;
        storage.set = () => {
            throw new Error('Sem espaço');
        };
        buscar().onclick();
        storage.set = salvar;
        const aviso = document.getElementById('avisoPersistencia');
        const acao = () => document.getElementById('acaoPlanosPendentes');
        assert.equal(acao().textContent, 'Tentar salvar');
        const externo = JSON.stringify({ versao: 1, ativo: '', planos: [] });
        if (conflito) storage.set(chave, externo);
        acao().onclick();
        assert.equal(document.querySelectorAll('.grade-materia').length, 1);
        assert.equal(document.getElementById('desfazerGrade').disabled, false);
        if (conflito) {
            assert.equal(acao().textContent, 'Exportar backup');
            assert.equal(storage.get(chave), externo);
        } else {
            assert.equal(aviso.hidden, true);
            assert.equal(JSON.parse(storage.get(chave)).planos[0].disciplinas.length, 1);
        }
    }
});

test('co-requisito do SIGAA exibe alerta, atalho de adicionar e desbloqueio por matéria no cartão', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const ed1Prat = {
        codigo: 'FGA0071',
        nome: 'PRÁTICA DE ELETRÔNICA DIGITAL 1',
        turmas: [
            {
                numero: '01',
                horarios: ['2M12'],
                professores: ['ANA'],
                local: 'S1',
                vagas: 30,
                matriculados: 10,
                unidades: ['1'],
            },
        ],
    };
    const ed1Teo = {
        codigo: 'FGA0073',
        nome: 'TEORIA DE ELETRÔNICA DIGITAL 1',
        turmas: [
            {
                numero: '01',
                horarios: ['4M12'],
                professores: ['BIA'],
                local: 'S2',
                vagas: 30,
                matriculados: 10,
                unidades: ['1'],
            },
        ],
    };
    const componentes = {
        FGA0071: { nome: ed1Prat.nome, cargaHoraria: 30, coRequisitos: [['FGA0073']] },
        FGA0073: { nome: ed1Teo.nome, cargaHoraria: 60, coRequisitos: [['FGA0071']] },
    };
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Semestre',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [{ codigo: 'FGA0071', obrigatoria: true }],
                selecionadas: [{ codigo: 'FGA0071', nome: ed1Prat.nome, turma: ed1Prat.turmas[0] }],
            },
        ],
    };
    const { document, storage } = await interfaceGrade(
        backup,
        Worker,
        [ed1Prat, ed1Teo],
        [{ semestre: '2026.2', arquivo: '2026-2.json' }],
        'manual',
        componentes,
    );
    // Modo manual: faixa pendente no cartão + alerta acima da semana
    assert.match(document.querySelector('.grade-coreq-pendente')?.textContent, /FGA0073/);
    assert.match(
        document.querySelector('#conflitosGrade .grade-aviso-corequisito')?.textContent,
        /Co-requisito pendente/,
    );
    assert.ok(document.getElementById('adicionarCoreqGrade-FGA0071-FGA0073'));

    // Desbloquear por matéria (ex.: reprovou só no lab) remove alerta e persiste corequisitoLiberado
    document.getElementById('liberarCoreqGrade-FGA0071').onclick();
    assert.equal(document.querySelector('#conflitosGrade .grade-aviso-corequisito'), null);
    assert.match(document.querySelector('.grade-coreq-liberado')?.textContent, /liberado/);
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas[0].corequisitoLiberado, true);

    // No gerador, matéria desbloqueada vai sem coRequisitos; ao reativar, envia coRequisitos
    document.getElementById('modoGeradorGrade').onclick();
    document.getElementById('gerarGrade').onclick();
    assert.equal(trabalhos.at(-1).dados.pedidos[0].coRequisitos, undefined);

    document.getElementById('liberarCoreqGrade-FGA0071').onclick();
    document.getElementById('gerarGrade').onclick();
    assert.deepEqual(trabalhos.at(-1).dados.pedidos[0].coRequisitos, [['FGA0073']]);

    // Atalho Adicionar FGA0073 inclui a parceira no plano
    document.getElementById('adicionarCoreqGrade-FGA0071-FGA0073').onclick();
    const salvo = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0];
    assert.deepEqual(
        salvo.disciplinas.map((d) => d.codigo),
        ['FGA0071', 'FGA0073'],
    );
    assert.equal(document.querySelector('.grade-coreq-pendente'), null);

    // Desativar FGA0073 no gerador oferece atalho Incluir FGA0073
    const checkUsar = document.getElementById('usarGrade1');
    checkUsar.checked = false;
    checkUsar.onchange();
    assert.match(document.querySelector('.grade-coreq-pendente')?.textContent, /fora do gerador/);
    document.getElementById('incluirCoreqGrade-FGA0071-FGA0073').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas[1].ativa, true);

    // Par mútuo: desbloquear FGA0073 libera também FGA0071 (e reativar ou desfazer sincroniza ambos)
    document.getElementById('liberarCoreqGrade-FGA0073').onclick();
    const liberadas = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas;
    assert.equal(liberadas[0].corequisitoLiberado, true);
    assert.equal(liberadas[1].corequisitoLiberado, true);
    assert.equal(document.querySelectorAll('.grade-coreq-liberado').length, 2);
    assert.equal(document.getElementById('liberarCoreqGrade-FGA0071').textContent, 'Reativar');

    document.getElementById('desfazerGrade').onclick();
    const desfeitas = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas;
    assert.equal(desfeitas[0].corequisitoLiberado, undefined);
    assert.equal(desfeitas[1].corequisitoLiberado, undefined);
    assert.equal(document.querySelectorAll('.grade-coreq-liberado').length, 0);

    document.getElementById('liberarCoreqGrade-FGA0073').onclick();
    document.getElementById('liberarCoreqGrade-FGA0071').onclick();
    const reativadas = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas;
    assert.equal(reativadas[0].corequisitoLiberado, undefined);
    assert.equal(reativadas[1].corequisitoLiberado, undefined);

    // Nenhum cartão exibe o botão de corrente no cabeçalho
    assert.equal(document.querySelector('.grade-vincular'), null);
});

test('vínculo manual Fazer juntas alerta na semana, envia gruposJuntas ao Worker e limpa ao remover', async () => {
    const trabalhos = [];
    class Worker {
        constructor() {
            trabalhos.push(this);
        }
        postMessage(dados) {
            this.dados = dados;
        }
        terminate() {}
    }
    const fis1 = {
        codigo: 'IFD0171',
        nome: 'FISICA 1',
        turmas: [
            {
                numero: '01',
                horarios: ['24M12'],
                professores: ['ANA'],
                local: 'ICC',
                vagas: 40,
                matriculados: 20,
                unidades: ['1'],
            },
        ],
    };
    const fis1Exp = {
        codigo: 'IFD0173',
        nome: 'FISICA 1 EXPERIMENTAL',
        turmas: [
            {
                numero: '01',
                horarios: ['6M12'],
                professores: ['BIA'],
                local: 'LAB',
                vagas: 20,
                matriculados: 10,
                unidades: ['1'],
            },
        ],
    };
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Física',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'IFD0171', obrigatoria: true },
                    { codigo: 'IFD0173', obrigatoria: true },
                ],
                selecionadas: [{ codigo: 'IFD0171', nome: fis1.nome, turma: fis1.turmas[0] }],
            },
        ],
    };
    const { document, storage } = await interfaceGrade(
        backup,
        Worker,
        [fis1, fis1Exp],
        [{ semestre: '2026.2', arquivo: '2026-2.json' }],
        'manual',
    );
    const appendOriginal = document.body.append.bind(document.body);
    document.body.append = (...nodes) => {
        for (const node of nodes) {
            if (node?.tagName === 'DIALOG') {
                node.showModal = () => node.setAttribute('open', '');
                node.close = () => {
                    node.removeAttribute('open');
                    node.dispatchEvent(new document.defaultView.Event('close'));
                };
            }
        }
        return appendOriginal(...nodes);
    };
    // No gerador, abre Fazer juntas nos filtros abaixo, marca as duas e salva
    document.getElementById('modoGeradorGrade').onclick();
    const btnFazerJuntas = document.getElementById('vincularGrade');
    assert.equal(btnFazerJuntas.textContent, 'Fazer juntas');
    assert.equal(btnFazerJuntas.disabled, false);
    btnFazerJuntas.onclick();
    const dialog = document.querySelector('dialog.grade-vinculo');
    assert.ok(dialog);
    assert.equal(dialog.getAttribute('closedby'), 'any');
    assert.equal(dialog.querySelector('#salvarVinculoGrade').disabled, true);
    const check1 = dialog.querySelector('#vincularOp-IFD0171');
    const check2 = dialog.querySelector('#vincularOp-IFD0173');
    check1.checked = true;
    check1.onchange();
    assert.equal(dialog.querySelector('#salvarVinculoGrade').disabled, true);
    check2.checked = true;
    check2.onchange();
    assert.equal(dialog.querySelector('#salvarVinculoGrade').disabled, false);
    dialog.querySelector('form').onsubmit({ preventDefault() {} });

    assert.deepEqual(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].gruposJuntas, [
        ['IFD0171', 'IFD0173'],
    ]);
    assert.equal(document.getElementById('vincularGrade').textContent, 'Fazer juntas · 1');
    assert.match(
        document.querySelector('#conflitosGrade .grade-aviso-corequisito')?.textContent,
        /Fazer juntas pendente/,
    );

    // No gerador, gruposJuntas é enviado ao Worker
    document.getElementById('gerarGrade').onclick();
    assert.deepEqual(JSON.parse(JSON.stringify(trabalhos.at(-1).dados.gruposJuntas)), [['IFD0171', 'IFD0173']]);

    // Reabrir pelo botão global lista o grupo existente; editar pelo cartão abre já marcado
    document.getElementById('vincularGrade').onclick();
    assert.match(document.querySelector('.grade-vinculo-grupo')?.textContent, /IFD0171 \+ IFD0173/);
    document.querySelector('dialog.grade-vinculo').close();
    document.getElementById('editarVinculoGrade-IFD0171').onclick();
    const dialogEdit = document.querySelector('dialog.grade-vinculo');
    assert.equal(dialogEdit.querySelector('#vincularOp-IFD0171').checked, true);
    assert.equal(dialogEdit.querySelector('#vincularOp-IFD0173').checked, true);
    dialogEdit.close();

    // Remover IFD0173 limpa gruposJuntas automaticamente e desabilita Fazer juntas (< 2 matérias)
    document.getElementById('removerGrade-IFD0173').onclick();
    document.querySelector('dialog.grade-confirmacao .grade-principal').onclick();
    assert.equal(JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].gruposJuntas, undefined);
    assert.equal(document.getElementById('vincularGrade').textContent, 'Fazer juntas');
    assert.equal(document.getElementById('vincularGrade').disabled, true);
});

test('copiar para outro semestre preserva corequisitoLiberado e filtra gruposJuntas às ofertadas', async () => {
    const a = {
        codigo: 'FGA0071',
        nome: 'ED1 PRÁTICA',
        turmas: [
            {
                numero: '01',
                horarios: ['2M1'],
                professores: ['A'],
                local: 'S1',
                vagas: 20,
                matriculados: 5,
                unidades: ['1'],
            },
        ],
    };
    const b = {
        codigo: 'IFD0171',
        nome: 'FISICA 1',
        turmas: [
            {
                numero: '01',
                horarios: ['3M1'],
                professores: ['B'],
                local: 'S2',
                vagas: 20,
                matriculados: 5,
                unidades: ['1'],
            },
        ],
    };
    const c = {
        codigo: 'IFD0173',
        nome: 'FISICA 1 EXP',
        turmas: [
            {
                numero: '01',
                horarios: ['4M1'],
                professores: ['C'],
                local: 'S3',
                vagas: 20,
                matriculados: 5,
                unidades: ['1'],
            },
        ],
    };
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Origem',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'FGA0071', obrigatoria: true, corequisitoLiberado: true },
                    { codigo: 'IFD0171', obrigatoria: true },
                    { codigo: 'IFD0173', obrigatoria: true },
                ],
                selecionadas: [],
                gruposJuntas: [['IFD0171', 'IFD0173']],
            },
        ],
    };
    const { document, storage } = await interfaceGrade(
        backup,
        undefined,
        { '2026-2.json': [a, b, c], '2027-1.json': [a, b] },
        [
            { semestre: '2027.1', arquivo: '2027-1.json' },
            { semestre: '2026.2', arquivo: '2026-2.json' },
        ],
        'manual',
    );
    const appendOriginal = document.body.append.bind(document.body);
    document.body.append = (...nodes) => {
        for (const node of nodes) {
            if (node?.tagName === 'DIALOG') {
                node.showModal = () => node.setAttribute('open', '');
                node.close = () => {
                    node.removeAttribute('open');
                    node.dispatchEvent(new document.defaultView.Event('close'));
                };
            }
        }
        return appendOriginal(...nodes);
    };
    document.getElementById('copiarPlanoGrade').onclick();
    const dialog = document.querySelector('dialog.grade-confirmacao');
    dialog.querySelector('option[value="2027.1"]').setAttribute('selected', '');
    await dialog.querySelector('form').onsubmit({ preventDefault() {} });
    const dados = JSON.parse(storage.get('trajetoria-unb:grade:v1'));
    const copia = dados.planos.find((p) => p.id === dados.ativo);
    assert.equal(copia.semestre, '2027.1');
    assert.equal(copia.disciplinas.find((d) => d.codigo === 'FGA0071')?.corequisitoLiberado, true);
    assert.equal(copia.gruposJuntas, undefined);
});

test('co-requisito mútuo com OU ausente sincroniza, sinaliza extra oculta e ordena faixa após fixada', async () => {
    class Worker {
        postMessage() {}
        terminate() {}
    }
    const oferta = (codigo, nome, horario) => ({
        codigo,
        nome,
        turmas: [
            {
                numero: '01',
                professores: ['DOC'],
                horarios: [horario],
                local: 'ICC',
                vagas: 30,
                matriculados: 10,
                unidades: ['1'],
            },
        ],
    });
    const componentes = {
        CIC0208: { nome: 'DISC A', cargaHoraria: 60, coRequisitos: [['CIC0209'], ['CIC0279']] },
        CIC0209: { nome: 'DISC B', cargaHoraria: 30, coRequisitos: [['CIC0208']] },
        IFD0171: { nome: 'FIS 1', cargaHoraria: 60 },
        IFD0173: { nome: 'FIS 1 EXP', cargaHoraria: 30 },
    };
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Semestre',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'CIC0208', obrigatoria: true, fixada: 'CIC0208|01|24M12' },
                    { codigo: 'CIC0209', obrigatoria: false },
                    { codigo: 'IFD0171', obrigatoria: true },
                    { codigo: 'IFD0173', obrigatoria: false },
                ],
                selecionadas: [],
                gruposJuntas: [['IFD0171', 'IFD0173']],
            },
        ],
    };
    const { document, storage } = await interfaceGrade(
        backup,
        Worker,
        [
            oferta('CIC0208', 'DISC A', '24M12'),
            oferta('CIC0209', 'DISC B', '35M12'),
            oferta('IFD0171', 'FIS 1', '24T23'),
            oferta('IFD0173', 'FIS 1 EXP', '6M12'),
        ],
        [{ semestre: '2026.2', arquivo: '2026-2.json' }],
        'gerador',
        componentes,
    );
    const appendOriginal = document.body.append.bind(document.body);
    document.body.append = (...nodes) => {
        for (const node of nodes) {
            if (node?.tagName === 'DIALOG') {
                node.showModal = () => node.setAttribute('open', '');
                node.close = () => {
                    node.removeAttribute('open');
                    node.dispatchEvent(new document.defaultView.Event('close'));
                };
            }
        }
        return appendOriginal(...nodes);
    };

    // Faixa de co-requisito fica abaixo do aviso de turma fixada
    const cardA = document.querySelector('article[data-codigo="CIC0208"]');
    const filhos = [...cardA.children];
    const idxFixada = filhos.findIndex((el) => el.classList.contains('grade-turmas-links'));
    const idxFaixa = filhos.findIndex((el) => el.classList.contains('grade-coreq-faixa'));
    assert.ok(idxFixada >= 0 && idxFaixa > idxFixada);

    // Ocultar extras exibe "(extra oculta)" para SIGAA e para Fazer juntas quando o parceiro é extra (ex.: backup misto)
    document.getElementById('ocultarExtrasGrade').checked = true;
    document.getElementById('ocultarExtrasGrade').onchange();
    assert.match(
        document.querySelector('article[data-codigo="CIC0208"] .grade-coreq-pendente')?.textContent,
        /\(extra oculta\)/,
    );
    assert.match(
        document.querySelector('article[data-codigo="IFD0171"] .grade-coreq-pendente')?.textContent,
        /\(extra oculta\)/,
    );
    document.getElementById('ocultarExtrasGrade').checked = false;
    document.getElementById('ocultarExtrasGrade').onchange();

    // Sem CIC0279 no plano, CIC0208 <-> CIC0209 sincronizam ao desbloquear e reativar (e igualam prioridade mista para obrigatória)
    document.getElementById('liberarCoreqGrade-CIC0208').onclick();
    let discs = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas;
    assert.equal(discs[0].corequisitoLiberado, true);
    assert.equal(discs[1].corequisitoLiberado, true);

    document.getElementById('liberarCoreqGrade-CIC0209').onclick();
    discs = JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas;
    assert.equal(discs[0].corequisitoLiberado, undefined);
    assert.equal(discs[1].corequisitoLiberado, undefined);
    assert.equal(discs[1].obrigatoria, true);

    // Diálogo Fazer juntas usa "Fechar" sem seleção e "Cancelar" ao marcar uma disciplina
    document.getElementById('vincularGrade').onclick();
    const dialog = document.querySelector('dialog.grade-vinculo');
    const btnSecundario = dialog.querySelector('.grade-acoes .grade-botao:not(.grade-principal)');
    assert.equal(btnSecundario.textContent, 'Fechar');
    const op = dialog.querySelector('#vincularOp-CIC0208');
    op.checked = true;
    op.onchange();
    assert.equal(btnSecundario.textContent, 'Cancelar');
    dialog.close();
});

test('alternar Obrigatória/Extra sincroniza em mútuos ativos e Fazer juntas, mas não em unidirecionais ou desbloqueados', async () => {
    class Worker {
        postMessage() {}
        terminate() {}
    }
    const oferta = (codigo, horario) => ({
        codigo,
        nome: codigo,
        turmas: [
            {
                numero: '01',
                professores: ['DOC'],
                horarios: [horario],
                local: 'ICC',
                vagas: 30,
                matriculados: 10,
                unidades: ['1'],
            },
        ],
    });
    const componentes = {
        FGA0071: { nome: 'FGA0071', cargaHoraria: 30, coRequisitos: [['FGA0073']] },
        FGA0073: { nome: 'FGA0073', cargaHoraria: 60, coRequisitos: [['FGA0071']] },
        ENE0040: { nome: 'ENE0040', cargaHoraria: 30, coRequisitos: [['ENE0039']] },
        ENE0039: { nome: 'ENE0039', cargaHoraria: 60 },
        IFD0171: { nome: 'IFD0171', cargaHoraria: 60 },
        IFD0173: { nome: 'IFD0173', cargaHoraria: 30 },
        IFD0175: { nome: 'IFD0175', cargaHoraria: 60 },
    };
    const backup = {
        versao: 1,
        ativo: 'p1',
        planos: [
            {
                id: 'p1',
                nome: 'Semestre',
                semestre: '2026.2',
                inicio: '',
                fim: '',
                disciplinas: [
                    { codigo: 'FGA0071', obrigatoria: true },
                    { codigo: 'FGA0073', obrigatoria: true },
                    { codigo: 'ENE0040', obrigatoria: true },
                    { codigo: 'ENE0039', obrigatoria: true },
                    { codigo: 'IFD0171', obrigatoria: true },
                    { codigo: 'IFD0173', obrigatoria: false },
                    { codigo: 'IFD0175', obrigatoria: false },
                ],
                selecionadas: [],
            },
        ],
    };
    const { document, storage } = await interfaceGrade(
        backup,
        Worker,
        [
            oferta('FGA0071', '2M1'),
            oferta('FGA0073', '3M1'),
            oferta('ENE0040', '4M1'),
            oferta('ENE0039', '5M1'),
            oferta('IFD0171', '2T1'),
            oferta('IFD0173', '3T1'),
            oferta('IFD0175', '4T1'),
        ],
        [{ semestre: '2026.2', arquivo: '2026-2.json' }],
        'gerador',
        componentes,
    );
    const appendOriginal = document.body.append.bind(document.body);
    document.body.append = (...nodes) => {
        for (const node of nodes) {
            if (node?.tagName === 'DIALOG') {
                node.showModal = () => node.setAttribute('open', '');
                node.close = () => {
                    node.removeAttribute('open');
                    node.dispatchEvent(new document.defaultView.Event('close'));
                };
            }
        }
        return appendOriginal(...nodes);
    };
    const obrig = (codigo) =>
        JSON.parse(storage.get('trajetoria-unb:grade:v1')).planos[0].disciplinas.find((d) => d.codigo === codigo)
            .obrigatoria;

    // Par mútuo bloqueado: tooltip indica parceira; alternar FGA0071 muda FGA0073 junto e Ctrl+Z desfaz ambos
    assert.match(document.getElementById('obrigatoriaGrade0').title, /FGA0073/);
    document.getElementById('obrigatoriaGrade0').onclick();
    assert.equal(obrig('FGA0071'), false);
    assert.equal(obrig('FGA0073'), false);
    document.getElementById('desfazerGrade').onclick();
    assert.equal(obrig('FGA0071'), true);
    assert.equal(obrig('FGA0073'), true);

    // Após desbloquear, alternar FGA0071 não afeta FGA0073; ao reativar, iguala para obrigatória
    document.getElementById('liberarCoreqGrade-FGA0071').onclick();
    assert.equal(document.getElementById('obrigatoriaGrade0').title, 'Alternar obrigatória/extra');
    document.getElementById('obrigatoriaGrade0').onclick();
    assert.equal(obrig('FGA0071'), false);
    assert.equal(obrig('FGA0073'), true);
    document.getElementById('liberarCoreqGrade-FGA0071').onclick();
    assert.equal(obrig('FGA0071'), true);
    assert.equal(obrig('FGA0073'), true);

    // Unidirecional (ENE0040 -> ENE0039): permanecem independentes
    document.getElementById('obrigatoriaGrade2').onclick();
    assert.equal(obrig('ENE0040'), false);
    assert.equal(obrig('ENE0039'), true);

    // Fazer juntas com 3 matérias (1 obrigatória + 2 extras): iguala para obrigatória e sincroniza ao alternar
    document.getElementById('vincularGrade').onclick();
    const dialog = document.querySelector('dialog.grade-vinculo');
    for (const codigo of ['IFD0171', 'IFD0173', 'IFD0175']) {
        const op = dialog.querySelector(`#vincularOp-${codigo}`);
        op.checked = true;
        op.onchange();
    }
    dialog.querySelector('form').onsubmit({ preventDefault() {} });
    assert.deepEqual([obrig('IFD0171'), obrig('IFD0173'), obrig('IFD0175')], [true, true, true]);

    document.getElementById('obrigatoriaGrade5').onclick();
    assert.deepEqual([obrig('IFD0171'), obrig('IFD0173'), obrig('IFD0175')], [false, false, false]);
    document.getElementById('desfazerGrade').onclick();
    assert.deepEqual([obrig('IFD0171'), obrig('IFD0173'), obrig('IFD0175')], [true, true, true]);
});
