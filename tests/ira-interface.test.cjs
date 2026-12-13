const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const calc = require('../public/js/calculos.js');

async function interfaceIra(dados = {}, preferencias = {}) {
    const { document, HTMLElement, HTMLSelectElement, HTMLInputElement, Event } = parseHTML(
        fs.readFileSync('public/ira/index.html', 'utf8'),
    );
    HTMLElement.prototype.focus = function () {};
    // Linkedom não implementa selectedIndex; reproduzimos o contrato nativo usado pelo app.
    Object.defineProperty(HTMLSelectElement.prototype, 'selectedIndex', {
        configurable: true,
        get() {
            return [...this.querySelectorAll('option')].findIndex((o) => o.hasAttribute('selected'));
        },
        set(index) {
            this.querySelectorAll('option').forEach((o, i) => o.toggleAttribute('selected', i === index));
        },
    });
    Object.defineProperty(HTMLInputElement.prototype, 'checked', {
        configurable: true,
        get() {
            return this.hasAttribute('checked');
        },
        set(value) {
            this.toggleAttribute('checked', Boolean(value));
        },
    });
    const storage = new Map(Object.entries({ 'calculadora-ira-unb': dados, ...preferencias }));
    const context = vm.createContext({
        document,
        CalculosUnB: calc,
        AppUnB: {
            ler: (key, fallback) => storage.get(key) ?? fallback,
            salvar: (key, value) => storage.set(key, value),
            numero: (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 4 }),
            elemento: (tag, classe, texto) => {
                const el = document.createElement(tag);
                el.className = classe;
                el.textContent = texto;
                return el;
            },
        },
    });
    vm.runInContext(fs.readFileSync('public/js/functionality.js', 'utf8'), context);
    await vm.runInContext('inicializar()', context);
    return { document, storage, Event, run: (code) => vm.runInContext(code, context) };
}

test('cria três semestres com acumulados e carrega formatos legados', async () => {
    const app = await interfaceIra({ 1: { 1: [4, 1] }, 2: { 1: ['B', 2, 6] } });
    app.run('criarPeriodo()');
    assert.deepEqual(
        [...app.document.querySelectorAll('.periodo h2')].map((el) => el.textContent),
        ['1º Semestre', '2º Semestre', '3º Semestre'],
    );
    assert.equal(app.document.querySelectorAll('.ira-parcial').length, 3);
    assert.equal(app.document.querySelector('.ira-parcial').getAttribute('aria-label'), 'Acumulado até o 1º semestre');
    assert.equal(app.storage.get('calculadora-ira-unb')[1][1][1], 4);
});

test('Somente IRA persiste em ambas as visualizações e preserva módulo livre ao retornar', async () => {
    for (const visualizacao of ['compacto', 'expandido']) {
        const app = await interfaceIra(
            { 1: { 1: ['ML', 2, 1, true] } },
            { 'calculadora-unb:visualizacao-ira': visualizacao, 'calculadora-unb:modo-ira': 'ira' },
        );
        const { document } = app;
        assert.ok(document.body.classList.contains('ira-somente'));
        assert.ok(!document.getElementById('ira-mp').textContent.includes('MP'));
        assert.ok(!document.querySelector('.ira-parcial').textContent.includes('MP'));
        assert.equal(document.querySelector('h1').textContent, 'Calculadora IRA');
        assert.equal(document.querySelector('.chk-modulo-livre').checked, true);
        const completo = document.querySelector('[name="modoIra"][value="completo"]');
        completo.checked = true;
        completo.dispatchEvent(new app.Event('change'));
        assert.equal(app.storage.get('calculadora-unb:modo-ira'), 'completo');
        assert.equal(app.storage.get('calculadora-ira-unb')[1][1][3], true);
        assert.ok(document.getElementById('ira-mp').textContent.includes('MP: —'));
        assert.ok(!document.body.classList.contains('ira-somente'));
        const ira = document.querySelector('[name="modoIra"][value="ira"]');
        ira.checked = true;
        ira.dispatchEvent(new app.Event('change'));
        assert.equal(app.storage.get('calculadora-unb:modo-ira'), 'ira');
        assert.equal(document.querySelector('.chk-modulo-livre').checked, true);
        assert.ok(document.body.classList.contains('ira-compacto') === (visualizacao === 'compacto'));
        assert.ok(!document.getElementById('ira-mp').textContent.includes('MP'));
        const css = fs.readFileSync('public/css/interface.css', 'utf8');
        assert.match(css, /\.pagina-ira\.ira-somente \.ira-modulo-livre,[\s\S]*?display: none !important/);
        assert.match(css, /\.pagina-ira\.ira-somente \.ira-ajuda-mp[\s\S]*?display: none !important/);
    }
});

test('horas aprovadas atualizam ao editar, remover e desfazer', async () => {
    const app = await interfaceIra({ 1: { 1: ['A', 2, 1, false], 2: ['B', 2, 3, true] } });
    const horas = () => app.document.getElementById('horasAprovadas').textContent;
    assert.equal(horas(), 'Horas aprovadas: 60h');
    const mencao = app.document.querySelector('.sel-mencao');
    mencao.selectedIndex = 4;
    mencao.dispatchEvent(new app.Event('change', { bubbles: true }));
    assert.equal(horas(), 'Horas aprovadas: 30h');
    app.run("removerDisciplina(document.querySelectorAll('.btn-remover-disc')[1])");
    assert.equal(horas(), 'Horas aprovadas: 0h');
    app.run('desfazerExclusao()');
    assert.equal(horas(), 'Horas aprovadas: 30h');
});

test('IRA e MP acumulados exibem até quatro casas sem alterar histórico', async () => {
    const dados = { 1: { 1: ['A', 4, 1, false] }, 2: { 1: ['B', 2, 3, false] } };
    const a = await interfaceIra(dados);
    assert.match(a.document.getElementById('ira-mp').textContent, /MP: 4,3333/);
    for (const el of a.document.querySelectorAll('#ira-mp, .ira-parcial'))
        assert.doesNotMatch(el.textContent, /\d,\d{5}/);
    assert.equal(a.storage.get('calculadora-ira-unb')[2][1][2], 3);
});

test('inicia no modo resumido por padrão e sinaliza nome da disciplina como opcional', async () => {
    const app = await interfaceIra();
    assert.equal(app.document.body.classList.contains('ira-compacto'), true);
    assert.equal(app.document.querySelector('[name="visualizacaoIra"][value="compacto"]').checked, true);
    const inputNome = app.document.querySelector('.input-nome');
    assert.match(inputNome.getAttribute('placeholder'), /\(opcional\)/i);
    assert.match(inputNome.getAttribute('aria-label'), /\(opcional\)/i);
});

test('página da calculadora de IRA é indexável e expõe metadados, dados estruturados e guia explicativo', () => {
    const html = fs.readFileSync('public/ira/index.html', 'utf8');
    const { document } = parseHTML(html);
    assert.equal(
        document.querySelector('link[rel="canonical"]').getAttribute('href'),
        'https://trajetoriaunb.vercel.app/ira/',
    );
    const robots = document.querySelector('meta[name="robots"]').getAttribute('content');
    assert.match(robots, /\bindex\b/);
    assert.doesNotMatch(robots, /\bnoindex\b/);
    assert.equal(document.querySelector('title').textContent, 'Calculadora de IRA e MP UnB | Trajetória UnB');
    assert.match(document.querySelector('meta[name="description"]').getAttribute('content'), /IRA.*UnB/i);
    const ldJson = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    const tipos = ldJson['@graph'].map((item) => item['@type']);
    assert.deepEqual(tipos, ['WebApplication', 'BreadcrumbList', 'FAQPage']);
    assert.equal(ldJson['@graph'][0].name, 'Calculadora de IRA e MP UnB');
    assert.equal(document.querySelectorAll('.ira-duvidas details').length, 3);
    assert.equal(ldJson['@graph'][2].mainEntity.length, 3);
    assert.equal(document.querySelector('.ira-mencoes'), null);
    assert.equal(document.querySelector('.ira-proximos-passos'), null);
});

test('sugestoes-disciplinas mantém o semestre regular mais recente quando há período de verão mais novo', async () => {
    const { document, HTMLElement, Event } = parseHTML(fs.readFileSync('public/ira/index.html', 'utf8'));
    HTMLElement.prototype.scrollIntoView = function () {};
    const periodos = document.getElementById('periodos');
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    input.className = 'input-nome';
    wrap.append(input);
    periodos.append(wrap);
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => input });
    Object.defineProperty(input, 'isConnected', { configurable: true, get: () => true });

    const requisicoes = [];
    const arquivos = {
        'index.json': {
            semestres: [
                { semestre: '2026.4', arquivo: '2026-4.json' },
                { semestre: '2026.2', arquivo: '2026-2.json' },
            ],
        },
        '2026-4.json': {
            disciplinas: [{ codigo: 'CIC0004', nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES' }],
        },
        '2026-2.json': {
            disciplinas: [
                { codigo: 'CIC0004', nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES' },
                { codigo: 'MAT0025', nome: 'CÁLCULO 1' },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        Event,
        setTimeout: (fn) => {
            fn();
            return 1;
        },
        clearTimeout() {},
        CalculosUnB: calc,
        AppUnB: {
            raiz: new URL('https://exemplo.test/'),
            elemento: (tag, classe, texto) => {
                const el = document.createElement(tag);
                if (classe) el.className = classe;
                if (texto !== undefined) el.textContent = texto;
                return el;
            },
        },
        fetch: async (url) => {
            const nome = url.pathname.split('/').at(-1);
            requisicoes.push(nome);
            return { ok: true, json: async () => arquivos[nome] };
        },
    });
    vm.runInContext(fs.readFileSync('public/js/sugestoes-disciplinas.js', 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));

    input.value = 'MAT0025';
    input.dispatchEvent(new Event('focusin', { bubbles: true }));
    await new Promise((resolve) => setImmediate(resolve));

    assert.deepEqual(requisicoes, ['index.json', '2026-4.json', '2026-2.json']);
    const lista = document.getElementById('sugestoesDisciplinas');
    assert.equal(lista.hidden, false);
    assert.match(lista.textContent, /MAT0025/);
    assert.match(lista.textContent, /CÁLCULO 1/);
});

test('sugestoes-disciplinas exibe resultado parcial e tenta novamente apos falha temporaria em um catalogo', async () => {
    const { document, HTMLElement, Event } = parseHTML(fs.readFileSync('public/ira/index.html', 'utf8'));
    HTMLElement.prototype.scrollIntoView = function () {};
    const periodos = document.getElementById('periodos');
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    input.className = 'input-nome';
    wrap.append(input);
    periodos.append(wrap);
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => input });
    Object.defineProperty(input, 'isConnected', { configurable: true, get: () => true });

    let falharRegular = true;
    const requisicoes = [];
    const arquivos = {
        'index.json': {
            semestres: [
                { semestre: '2026.4', arquivo: '2026-4.json' },
                { semestre: '2026.2', arquivo: '2026-2.json' },
            ],
        },
        '2026-4.json': {
            disciplinas: [{ codigo: 'CIC0004', nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES' }],
        },
        '2026-2.json': {
            disciplinas: [
                { codigo: 'CIC0004', nome: 'ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES' },
                { codigo: 'MAT0025', nome: 'CÁLCULO 1' },
            ],
        },
    };
    const context = vm.createContext({
        document,
        URL,
        Event,
        setTimeout: (fn) => {
            fn();
            return 1;
        },
        clearTimeout() {},
        CalculosUnB: calc,
        AppUnB: {
            raiz: new URL('https://exemplo.test/'),
            elemento: (tag, classe, texto) => {
                const el = document.createElement(tag);
                if (classe) el.className = classe;
                if (texto !== undefined) el.textContent = texto;
                return el;
            },
        },
        fetch: async (url) => {
            const nome = url.pathname.split('/').at(-1);
            requisicoes.push(nome);
            if (nome === '2026-2.json' && falharRegular) return { ok: false, status: 503 };
            return { ok: true, json: async () => arquivos[nome] };
        },
    });
    vm.runInContext(fs.readFileSync('public/js/sugestoes-disciplinas.js', 'utf8'), context);
    document.dispatchEvent(new Event('DOMContentLoaded'));

    // 1a busca com 2026-2.json fora do ar: mostra o parcial de 2026.4 e limpa cache
    input.value = 'CIC0004';
    input.dispatchEvent(new Event('focusin', { bubbles: true }));
    await new Promise((resolve) => setImmediate(resolve));
    const lista = document.getElementById('sugestoesDisciplinas');
    assert.equal(lista.hidden, false);
    assert.match(lista.textContent, /CIC0004/);

    // 2a busca apos 2026-2.json voltar: refaz o carregamento e encontra MAT0025
    falharRegular = false;
    input.value = 'MAT0025';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(lista.hidden, false);
    assert.match(lista.textContent, /MAT0025/);
    const totalAposRecuperacao = requisicoes.length;

    // 3a busca com ambos carregados: reaproveita o cache sem novas requisicoes
    input.value = 'CIC0004';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requisicoes.length, totalAposRecuperacao);
});

test('seletor de créditos inclui 5 (75h) e opção Outro com validação de créditos ou múltiplo de 15h', async () => {
    const app = await interfaceIra({ 1: { 1: ['A', 9, 1, false] } });
    const { document, Event } = app;
    const sel = document.querySelector('.sel-creditos');
    const opcoes = [...sel.querySelectorAll('option')].map((o) => o.textContent);
    assert.ok(opcoes.includes('5 (75h)'));
    assert.equal(opcoes.at(-1), 'Outro');
    assert.equal(document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 75h');

    // Selecionar Outro exibe campo personalizado e valida múltiplos de 15h
    sel.selectedIndex = opcoes.length - 1;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const outro = document.querySelector('.input-creditos-outro');
    const erro = document.querySelector('.ira-creditos-erro');
    assert.equal(outro.hidden, false);

    outro.value = '50h';
    outro.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(outro.getAttribute('aria-invalid'), 'true');
    assert.equal(erro.hidden, false);
    assert.equal(document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 0h');

    outro.value = '105h';
    outro.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(outro.getAttribute('aria-invalid'), 'false');
    assert.equal(erro.hidden, true);
    assert.equal(document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 105h');
    assert.equal(app.storage.get('calculadora-ira-unb')[1][1][1]?.outro, '105h');

    // Recarregar preserva o valor salvo de Outro e aceita créditos inteiros diretos
    const recarregado = await interfaceIra(app.storage.get('calculadora-ira-unb'));
    assert.equal(recarregado.document.querySelector('.input-creditos-outro').hidden, false);
    assert.equal(recarregado.document.querySelector('.input-creditos-outro').value, '105h');
    assert.equal(recarregado.document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 105h');
});

test('Outro numérico preserva os créditos ao editar o nome e permite voltar à lista', async () => {
    const { document, storage, Event } = await interfaceIra({ 1: { 1: ['A', { outro: 7 }, 1, false] } });
    const campo = document.querySelector('.input-creditos-outro');
    const sel = document.querySelector('.sel-creditos');
    const dados = () => storage.get('calculadora-ira-unb')[1][1];
    assert.equal(campo.value, '7');
    const nome = document.querySelector('.input-nome');
    nome.value = 'B';
    nome.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(dados()[1].outro, '7');
    assert.equal(document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 105h');
    sel.selectedIndex = 4;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(campo.hidden, true);
    assert.equal(dados()[1], 4);
    assert.equal(document.getElementById('horasAprovadas').textContent, 'Horas aprovadas: 60h');
});
