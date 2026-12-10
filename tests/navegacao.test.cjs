const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const root = path.join(__dirname, '../public');

function criarAmbienteSw({ manifest = null, cachesIniciais = {}, fetchImpl, saveData = false } = {}) {
    const removidos = [];
    const abertos = new Map();
    const listeners = {};
    let skipWaitingChamado = 0;
    const urlChave = (req) => (typeof req === 'string' ? req : req.url);
    const store = (nome) => {
        if (!abertos.has(nome)) {
            const itens = new Map(Object.entries(cachesIniciais[nome] || {}));
            abertos.set(nome, {
                itens,
                keys: async () => [...itens.keys()].map((url) => ({ url })),
                match: async (req) => itens.get(urlChave(req)),
                put: async (req, res) => itens.set(urlChave(req), res),
                delete: async (req) => itens.delete(urlChave(req)),
            });
        }
        return abertos.get(nome);
    };
    for (const nome of Object.keys(cachesIniciais)) store(nome);
    const self = {
        location: { origin: 'https://exemplo.test' },
        navigator: { connection: { saveData } },
        skipWaiting() {
            skipWaitingChamado++;
        },
        clients: { claim: async () => {} },
        addEventListener: (tipo, fn) => {
            listeners[tipo] = fn;
        },
    };
    let codigo = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    if (manifest) {
        codigo = codigo.replace(
            /\/\* __SW_MANIFEST_INICIO__ \*\/[\s\S]*?\/\* __SW_MANIFEST_FIM__ \*\//,
            `const SW_MANIFEST = ${JSON.stringify(manifest)};`,
        );
    }
    vm.runInNewContext(codigo, {
        self,
        URL,
        Headers,
        caches: {
            keys: async () => [...abertos.keys()],
            delete: async (nome) => {
                removidos.push(nome);
                return abertos.delete(nome);
            },
            open: async (nome) => store(nome),
        },
        fetch: fetchImpl,
    });
    const dispararCiclo = async (tipo) => {
        const pendencias = [];
        listeners[tipo]({ waitUntil: (p) => pendencias.push(p) });
        await Promise.all(pendencias);
    };
    const iniciarFetch = (pathname, { mode = 'cors' } = {}) => {
        let resposta;
        const tarefas = [];
        listeners.fetch({
            request: { method: 'GET', mode, url: `https://exemplo.test${pathname}` },
            respondWith: (p) => {
                resposta = p;
            },
            waitUntil: (p) => tarefas.push(p),
        });
        return { resposta, tarefas };
    };
    const dispararFetch = async (...args) => {
        const { resposta, tarefas } = iniciarFetch(...args);
        const r = await resposta;
        await Promise.all(tarefas);
        return r;
    };
    return {
        abertos,
        removidos,
        dispararCiclo,
        iniciarFetch,
        dispararFetch,
        skipWaitingChamado: () => skipWaitingChamado,
    };
}

function respostaOk(url, extras = {}) {
    return {
        ok: true,
        status: 200,
        type: 'basic',
        redirected: false,
        headers: new Headers(),
        url,
        clone() {
            return this;
        },
        ...extras,
    };
}

test('links e recursos locais não dependem da profundidade da rota', () => {
    function verificar(pasta) {
        for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
            const arquivo = path.join(pasta, item.name);
            if (item.isDirectory()) verificar(arquivo);
            else if (item.name.endsWith('.html')) {
                const { document } = parseHTML(fs.readFileSync(arquivo, 'utf8'));
                for (const el of document.querySelectorAll('[href],script[src],img[src]')) {
                    const link = el.getAttribute('href') ?? el.getAttribute('src');
                    assert.match(link, /^(?:\/|#|[a-z][a-z\d+.-]*:)/i, `${arquivo}: ${link}`);
                }
            }
        }
    }
    verificar(root);
});

test('base dos links permanece na raiz mesmo em um endereço quebrado repetido', () => {
    const source = fs.readFileSync(path.join(root, 'js/common.js'), 'utf8');
    for (const pathname of ['/grade/', '/grade/grade/', '/ira/ira/', '/intercambio/qualquer/rota/']) {
        const app = vm.runInNewContext(source + '\nAppUnB;', {
            URL,
            location: { href: 'https://exemplo.test' + pathname },
            document: { addEventListener() {}, querySelector: () => ({ content: '../' }) },
        });
        assert.equal(new URL('grade/', app.raiz).href, 'https://exemplo.test/grade/');
        assert.equal(new URL('gerador-grade/', app.raiz).href, 'https://exemplo.test/gerador-grade/');
    }
});

test('service worker limpa só caches próprios e usa cacheFirst para scripts com hash', async () => {
    let chamadasRede = 0;
    const { removidos, dispararCiclo, dispararFetch } = criarAmbienteSw({
        cachesIniciais: {
            'outro-app': {},
            'trajetoria-estaticos-v1': {},
            'trajetoria-estaticos-v2': {},
            'trajetoria-precache-v3': {},
        },
        fetchImpl: async (req) => {
            chamadasRede++;
            return respostaOk(typeof req === 'string' ? req : req.url);
        },
    });
    await dispararCiclo('activate');
    assert.deepEqual(removidos, ['trajetoria-estaticos-v1', 'trajetoria-estaticos-v2']);

    await dispararFetch('/js/grade.16a5bc52.js');
    await dispararFetch('/js/grade.16a5bc52.js');
    assert.equal(chamadasRede, 1);
    await dispararFetch('/js/grade.js?v=00000000');
    await dispararFetch('/js/grade.js?v=00000000');
    assert.equal(chamadasRede, 3);
});

test('service worker rejeita instalação quando recurso essencial falha e tolera falha em opcionais', async () => {
    const manifest = {
        versao: 'build999',
        essenciais: [
            { url: '/', rev: 'h2' },
            { url: '/offline/', rev: 'o2' },
        ],
        opcionais: [{ url: '/data/turmas/2026-2.json', rev: 'd2' }],
    };

    // 503 em /offline/ deve rejeitar o install sem tocar na versão anterior salva no precache
    const falhaEssencial = criarAmbienteSw({
        manifest,
        cachesIniciais: {
            'trajetoria-precache-v3': {
                'https://exemplo.test/offline/?__sw_rev=o1': respostaOk('https://exemplo.test/offline/'),
            },
        },
        fetchImpl: async (req) => {
            const url = typeof req === 'string' ? req : req.url;
            if (url.endsWith('/offline/')) return respostaOk(url, { ok: false, status: 503 });
            return respostaOk(url);
        },
    });
    await assert.rejects(() => falhaEssencial.dispararCiclo('install'));
    assert.equal(falhaEssencial.skipWaitingChamado(), 0);
    assert.equal(
        falhaEssencial.abertos.get('trajetoria-precache-v3').itens.has('https://exemplo.test/offline/?__sw_rev=o1'),
        true,
    );

    // Falha apenas em recurso opcional não bloqueia a instalação
    const falhaOpcional = criarAmbienteSw({
        manifest,
        fetchImpl: async (req) => {
            const url = typeof req === 'string' ? req : req.url;
            if (url.includes('/data/')) throw new Error('rede instável');
            return respostaOk(url);
        },
    });
    await falhaOpcional.dispararCiclo('install');
    assert.equal(falhaOpcional.skipWaitingChamado(), 0);
    assert.equal(
        falhaOpcional.abertos.get('trajetoria-precache-v3').itens.has('https://exemplo.test/?__sw_rev=h2'),
        true,
    );
    assert.equal(
        falhaOpcional.abertos.get('trajetoria-precache-v3').itens.has('https://exemplo.test/offline/?__sw_rev=o2'),
        true,
    );
});

test('service worker preserva recursos de abas abertas até activate e poda versões antigas depois', async () => {
    const baixados = [];
    const manifest = {
        versao: 'build2',
        essenciais: [
            { url: '/', rev: 'home2' },
            { url: '/offline/', rev: 'off1' },
            { url: '/css/bootstrap-5.3.3.min.css' },
            { url: '/site.webmanifest', rev: 'm2' },
        ],
        opcionais: [
            { url: '/grade/', rev: 'g2' },
            { url: '/js/grade-worker.22222222.js' },
            { url: '/data/turmas/index.json', rev: 'd1' },
            { url: '/data/turmas/2026-2.json', rev: 'd2novo' },
        ],
    };
    const { abertos, removidos, dispararCiclo, skipWaitingChamado } = criarAmbienteSw({
        manifest,
        cachesIniciais: {
            'trajetoria-runtime-build1': { 'https://exemplo.test/': respostaOk('https://exemplo.test/') },
            'trajetoria-precache-v3': {
                'https://exemplo.test/offline/?__sw_rev=off1': respostaOk('https://exemplo.test/offline/'),
                'https://exemplo.test/css/bootstrap-5.3.3.min.css': respostaOk(
                    'https://exemplo.test/css/bootstrap-5.3.3.min.css',
                ),
                'https://exemplo.test/js/grade-worker.11111111.js': respostaOk(
                    'https://exemplo.test/js/grade-worker.11111111.js',
                ),
                'https://exemplo.test/data/turmas/index.json?__sw_rev=d1': respostaOk(
                    'https://exemplo.test/data/turmas/index.json',
                ),
                'https://exemplo.test/data/turmas/2026-2.json?__sw_rev=d2antigo': respostaOk(
                    'https://exemplo.test/data/turmas/2026-2.json',
                ),
                'https://exemplo.test/data/turmas/2025-1.json?__sw_rev=d0': respostaOk(
                    'https://exemplo.test/data/turmas/2025-1.json',
                ),
            },
        },
        fetchImpl: async (req) => {
            const url = typeof req === 'string' ? req : req.url;
            assert.equal(new URL(url).search, '', 'URL pública enviada à rede não deve conter __sw_rev');
            baixados.push(new URL(url).pathname);
            return respostaOk(url);
        },
    });

    await dispararCiclo('install');
    assert.equal(skipWaitingChamado(), 0, 'não deve ativar sobre abas abertas da versão anterior');
    assert.ok(!baixados.includes('/offline/'), 'não deve rebaixar revisão já presente no precache');
    assert.ok(!baixados.includes('/css/bootstrap-5.3.3.min.css'), 'não deve rebaixar asset imutável já em cache');
    assert.ok(!baixados.includes('/data/turmas/index.json'), 'não deve rebaixar JSON com revisão inalterada');
    assert.ok(baixados.includes('/js/grade-worker.22222222.js'));
    assert.ok(baixados.includes('/data/turmas/2026-2.json'));

    // Antes do activate (enquanto abas antigas estão abertas), o worker antigo permanece intacto no cache
    const precache = abertos.get('trajetoria-precache-v3').itens;
    assert.equal(precache.has('https://exemplo.test/js/grade-worker.11111111.js'), true);
    assert.equal(precache.has('https://exemplo.test/js/grade-worker.22222222.js'), true);

    // Após fechar abas antigas e ativar o novo SW, caches e revisões antigas são removidos
    await dispararCiclo('activate');
    assert.deepEqual(removidos, ['trajetoria-runtime-build1']);
    assert.equal(precache.has('https://exemplo.test/js/grade-worker.11111111.js'), false);
    assert.equal(precache.has('https://exemplo.test/js/grade-worker.22222222.js'), true);
    assert.equal(precache.has('https://exemplo.test/data/turmas/2025-1.json?__sw_rev=d0'), false);
    assert.equal(precache.has('https://exemplo.test/data/turmas/2026-2.json?__sw_rev=d2antigo'), false);
    assert.equal(precache.has('https://exemplo.test/data/turmas/2026-2.json?__sw_rev=d2novo'), true);
});

test('service worker em economia de dados pré-cacheia a home e /offline/ sem baixar opcionais', async () => {
    const baixados = [];
    let offline = false;
    const { dispararCiclo, dispararFetch } = criarAmbienteSw({
        saveData: true,
        manifest: {
            versao: 'save1',
            essenciais: [
                { url: '/', rev: 'home1' },
                { url: '/offline/', rev: 'off1' },
                { url: '/css/bootstrap-5.3.3.min.css' },
                { url: '/site.webmanifest', rev: 'm1' },
            ],
            opcionais: [
                { url: '/grade/', rev: 'g1' },
                { url: '/js/grade.22222222.js' },
                { url: '/data/turmas/2026-2.json', rev: 'd1' },
            ],
        },
        fetchImpl: async (req) => {
            if (offline) throw new Error('sem rede');
            const url = typeof req === 'string' ? req : req.url;
            baixados.push(new URL(url).pathname);
            return respostaOk(url);
        },
    });
    await dispararCiclo('install');
    assert.deepEqual(baixados.sort(), ['/', '/css/bootstrap-5.3.3.min.css', '/offline/', '/site.webmanifest']);

    offline = true;
    const homeOffline = await dispararFetch('/', { mode: 'navigate' });
    assert.equal(homeOffline.url, 'https://exemplo.test/');
    const outraOffline = await dispararFetch('/grade/', { mode: 'navigate' });
    assert.equal(outraOffline.url, 'https://exemplo.test/offline/');
});

test('service worker trata fallback offline, barra final, erro 503 e não cacheia redirecionamento', async () => {
    let modoRede = 'offline';
    const { abertos, dispararFetch } = criarAmbienteSw({
        manifest: {
            versao: 'nav1',
            essenciais: [{ url: '/offline/', rev: 'o1' }],
            opcionais: [{ url: '/grade/', rev: 'g1' }],
        },
        cachesIniciais: {
            'trajetoria-precache-v3': {
                'https://exemplo.test/grade/?__sw_rev=g1': respostaOk('https://exemplo.test/grade/'),
                'https://exemplo.test/offline/?__sw_rev=o1': respostaOk('https://exemplo.test/offline/'),
            },
        },
        fetchImpl: async (req) => {
            const url = typeof req === 'string' ? req : req.url;
            if (modoRede === 'offline') throw new Error('sem rede');
            if (modoRede === '503') return respostaOk(url, { ok: false, status: 503 });
            if (modoRede === '404') return respostaOk(url, { ok: false, status: 404 });
            if (modoRede === 'redirect') return respostaOk(url, { redirected: true });
            return respostaOk(url);
        },
    });

    const comQuery = await dispararFetch('/grade/?origem=teste', { mode: 'navigate' });
    assert.equal(comQuery.url, 'https://exemplo.test/grade/');
    const semBarra = await dispararFetch('/grade', { mode: 'navigate' });
    assert.equal(semBarra.url, 'https://exemplo.test/grade/');
    const naoCacheada = await dispararFetch('/rota-desconhecida/', { mode: 'navigate' });
    assert.equal(naoCacheada.url, 'https://exemplo.test/offline/');

    modoRede = '503';
    const fallback503 = await dispararFetch('/rota-indisponivel/', { mode: 'navigate' });
    assert.equal(fallback503.url, 'https://exemplo.test/offline/');

    modoRede = '404';
    const resposta404 = await dispararFetch('/rota-desconhecida/', { mode: 'navigate' });
    assert.equal(resposta404.status, 404);
    assert.equal(abertos.get('trajetoria-runtime-nav1').itens.has(resposta404.url), false);

    modoRede = 'redirect';
    await dispararFetch('/turmas', { mode: 'navigate' });
    assert.equal(abertos.get('trajetoria-runtime-nav1')?.itens.has('https://exemplo.test/turmas') ?? false, false);

    modoRede = 'online';
    await dispararFetch('/turmas/', { mode: 'navigate' });
    modoRede = '503';
    const paginaSalvaAposVisita = await dispararFetch('/turmas/', { mode: 'navigate' });
    assert.equal(paginaSalvaAposVisita.url, 'https://exemplo.test/turmas/');
    assert.equal(paginaSalvaAposVisita.status, 200);

    abertos.get('trajetoria-precache-v3').itens.delete('https://exemplo.test/offline/?__sw_rev=o1');
    assert.equal((await dispararFetch('/rota-indisponivel/', { mode: 'navigate' })).status, 503);
});

test('navegação usa o HTML da versão instalada mesmo com uma versão mais nova na rede', async () => {
    let online = true;
    const homeA = respostaOk('https://exemplo.test/', { versao: 'A' });
    const homeB = respostaOk('https://exemplo.test/', { versao: 'B' });
    const { abertos, dispararFetch } = criarAmbienteSw({
        manifest: {
            versao: 'A',
            essenciais: [
                { url: '/', rev: 'homeA' },
                { url: '/offline/', rev: 'offA' },
            ],
            opcionais: [],
        },
        cachesIniciais: {
            'trajetoria-precache-v3': {
                'https://exemplo.test/?__sw_rev=homeA': homeA,
                'https://exemplo.test/offline/?__sw_rev=offA': respostaOk('https://exemplo.test/offline/'),
            },
        },
        fetchImpl: async () => {
            if (!online) throw new Error('sem rede');
            return homeB;
        },
    });

    const respostaOnline = await dispararFetch('/', { mode: 'navigate' });
    assert.equal(respostaOnline.versao, 'A');
    assert.equal(abertos.get('trajetoria-runtime-A')?.itens.has('https://exemplo.test/') ?? false, false);

    online = false;
    const respostaOffline = await dispararFetch('/', { mode: 'navigate' });
    assert.equal(respostaOffline.versao, 'A');
});

test('turmas abrem do cache e o ETag evita baixar novamente o mesmo JSON', async () => {
    const pathname = '/data/turmas/index.json';
    const url = 'https://exemplo.test' + pathname;
    const antiga = respostaOk(url, { versao: 'A', headers: new Headers({ ETag: '"A"' }) });
    const nova = respostaOk(url, { versao: 'B', headers: new Headers({ ETag: '"B"' }) });
    const redePendente = Promise.withResolvers();
    const validadores = [];
    let rede = redePendente.promise;
    const { iniciarFetch, dispararFetch } = criarAmbienteSw({
        manifest: { versao: 'A', essenciais: [], opcionais: [{ url: pathname, rev: 'd1' }] },
        cachesIniciais: { 'trajetoria-precache-v3': { [url + '?__sw_rev=d1']: antiga } },
        fetchImpl: (_request, opcoes) => {
            if (opcoes) assert.equal(opcoes.cache, 'no-store');
            validadores.push(opcoes?.headers.get('If-None-Match'));
            return rede;
        },
    });

    const { resposta, tarefas } = iniciarFetch(pathname);
    assert.equal(await Promise.race([resposta, new Promise((resolve) => setImmediate(resolve))]), antiga);
    redePendente.resolve(nova);
    await Promise.all(tarefas);

    rede = Promise.resolve(respostaOk(url, { ok: false, status: 304 }));
    assert.equal(await dispararFetch(pathname), nova);
    rede = Promise.resolve(respostaOk(url, { ok: false, status: 503 }));
    assert.equal(await dispararFetch(pathname), nova);
    rede = Promise.resolve().then(() => {
        throw new Error('sem rede');
    });
    assert.equal(await dispararFetch(pathname), nova);
    rede = Promise.resolve(nova);
    assert.equal(await dispararFetch(pathname, { mode: 'no-cors' }), nova);
    assert.deepEqual(validadores, ['"A"', '"B"', '"B"', '"B"', undefined]);
});

test('edital com ETag igual fica no precache e só uma versão nova é gravada no runtime', async () => {
    const pathname = '/data/editais/index.json';
    const url = 'https://exemplo.test' + pathname;
    const antiga = respostaOk(url, { headers: new Headers({ ETag: '"A"' }) });
    let daRede = respostaOk(url, { headers: new Headers({ ETag: '"A"' }) });
    const { abertos, dispararFetch } = criarAmbienteSw({
        manifest: { versao: 'A', essenciais: [], opcionais: [{ url: pathname, rev: 'd1' }] },
        cachesIniciais: { 'trajetoria-precache-v3': { [url + '?__sw_rev=d1']: antiga } },
        fetchImpl: async (_request, opcoes) => {
            assert.equal(opcoes, undefined);
            return daRede;
        },
    });

    assert.equal(await dispararFetch(pathname), antiga);
    const runtime = abertos.get('trajetoria-runtime-A').itens;
    assert.equal(runtime.has(url), false);
    daRede = respostaOk(url, { headers: new Headers({ ETag: '"B"' }) });
    assert.equal(await dispararFetch(pathname), antiga);
    assert.equal(await dispararFetch(pathname), daRede);
    assert.equal(runtime.get(url), daRede);
});

test('service worker ainda entrega resposta da rede quando Cache Storage falha', async () => {
    for (const modoFalha of ['open', 'put']) {
        const listeners = {};
        const self = {
            location: { origin: 'https://exemplo.test' },
            skipWaiting() {},
            clients: { claim: async () => {} },
            addEventListener: (tipo, fn) => {
                listeners[tipo] = fn;
            },
        };
        vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), {
            self,
            URL,
            Headers,
            caches: {
                open: async () => {
                    if (modoFalha === 'open') throw new Error('storage indisponível');
                    return {
                        keys: async () => [],
                        match: async () => undefined,
                        put: async () => {
                            throw new Error('QuotaExceededError');
                        },
                        delete: async () => true,
                    };
                },
            },
            fetch: async (req) => respostaOk(typeof req === 'string' ? req : req.url),
        });
        for (const pathname of ['/js/grade.16a5bc52.js', '/site.webmanifest', '/data/turmas/index.json', '/grade/']) {
            let resposta;
            const tarefas = [];
            listeners.fetch({
                request: {
                    method: 'GET',
                    mode: pathname === '/grade/' ? 'navigate' : 'cors',
                    url: `https://exemplo.test${pathname}`,
                },
                respondWith: (p) => {
                    resposta = p;
                },
                waitUntil: (p) => tarefas.push(p),
            });
            const r = await resposta;
            await Promise.all(tarefas);
            assert.equal(r.ok, true);
            assert.equal(r.url, `https://exemplo.test${pathname}`);
        }
    }
});

test('alternarTema atualiza meta theme-color imediatamente', () => {
    const { window, document } = parseHTML(
        '<!doctype html><html data-tema="escuro"><head><meta name="theme-color" content="#1b1d21" /></head><body><button id="btnTema"></button></body></html>',
    );
    const storage = new Map();
    const localStorage = {
        getItem: (k) => storage.get(k) ?? null,
        setItem: (k, v) => storage.set(k, String(v)),
    };
    const handlers = {};
    const docProxy = new Proxy(document, {
        get(target, prop) {
            if (prop === 'addEventListener') return (ev, fn) => (handlers[ev] = fn);
            const val = target[prop];
            return typeof val === 'function' ? val.bind(target) : val;
        },
    });
    vm.runInNewContext(fs.readFileSync(path.join(root, 'js/common.js'), 'utf8'), {
        URL,
        window,
        document: docProxy,
        localStorage,
        location: { href: 'https://exemplo.test/ira/', protocol: 'http:' },
    });
    handlers.DOMContentLoaded();
    assert.equal(document.querySelector('meta[name="theme-color"]').content, '#1b1d21');
    document.getElementById('btnTema').click();
    assert.equal(document.documentElement.dataset.tema, 'claro');
    assert.equal(document.querySelector('meta[name="theme-color"]').content, '#ffffff');
    document.getElementById('btnTema').click();
    assert.equal(document.documentElement.dataset.tema, 'escuro');
    assert.equal(document.querySelector('meta[name="theme-color"]').content, '#1b1d21');
});

test('botão Instalar app na home permanece oculto sem suporte e usa beforeinstallprompt ou navigator.install', async () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const source = fs.readFileSync(path.join(root, 'js/instalar.js'), 'utf8');

    function montarHome({ standalone = false, webInstall = null } = {}) {
        const { document } = parseHTML(html);
        const listeners = {};
        function FakeNavigator() {}
        if (webInstall) FakeNavigator.prototype.install = webInstall;
        const navigator = new FakeNavigator();
        vm.runInNewContext(source, {
            document,
            Navigator: FakeNavigator,
            navigator,
            matchMedia: (q) => ({
                matches: standalone && q === '(display-mode: standalone)',
                addEventListener() {},
            }),
            addEventListener: (tipo, fn) => {
                listeners[tipo] = fn;
            },
            cancelAnimationFrame() {},
            requestAnimationFrame() {
                return 0;
            },
            location: { hash: '' },
            innerWidth: 1280,
            innerHeight: 720,
            scrollY: 0,
            LandingTimeline: { destinos: [0, 0.25, 0.5, 0.75, 1] },
            CalculosUnB: require('../public/js/calculos.js'),
            AppUnB: { numero: (v) => String(v) },
            getComputedStyle: () => ({ paddingTop: '0', paddingBottom: '0' }),
            scrollTo() {},
        });
        return { document, listeners };
    }

    const semSuporte = montarHome();
    assert.equal(semSuporte.document.getElementById('btnInstalarApp').hidden, true);

    const emStandalone = montarHome({ standalone: true, webInstall: async () => {} });
    assert.equal(emStandalone.document.getElementById('btnInstalarApp').hidden, true);

    const comPrompt = montarHome();
    let promptChamado = 0;
    comPrompt.listeners.beforeinstallprompt({
        preventDefault() {},
        async prompt() {
            promptChamado++;
        },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    const botaoPrompt = comPrompt.document.getElementById('btnInstalarApp');
    assert.equal(botaoPrompt.hidden, false);
    botaoPrompt.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(promptChamado, 1);
    assert.equal(botaoPrompt.hidden, true);
    assert.equal(comPrompt.document.getElementById('statusInstalacao').textContent, 'Aplicativo instalado.');

    let webInstallChamado = 0;
    const comWebInstall = montarHome({
        webInstall: async () => {
            webInstallChamado++;
        },
    });
    const botaoWeb = comWebInstall.document.getElementById('btnInstalarApp');
    assert.equal(botaoWeb.hidden, false);
    botaoWeb.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(webInstallChamado, 1);
    assert.equal(botaoWeb.hidden, true);
});
