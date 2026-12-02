const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const root = path.join(__dirname, '../public');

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

test('service worker limpa só caches próprios e só usa cacheFirst para assets com hash no nome', async () => {
    const removidos = [];
    const abertos = new Map();
    const listeners = {};
    const store = (nome) => {
        if (!abertos.has(nome)) {
            const itens = new Map();
            abertos.set(nome, {
                keys: async () => [...itens.keys()],
                match: async (req) => itens.get(req.url),
                put: async (req, res) => itens.set(req.url, res),
                delete: async (req) => itens.delete(req.url),
            });
        }
        return abertos.get(nome);
    };
    let chamadasRede = 0;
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
        caches: {
            keys: async () => ['outro-app', 'trajetoria-estaticos-v0', 'trajetoria-estaticos-v1'],
            delete: async (nome) => removidos.push(nome),
            open: async (nome) => store(nome),
        },
        fetch: async (req) => {
            chamadasRede++;
            return {
                ok: true,
                type: 'basic',
                url: req.url,
                clone() {
                    return this;
                },
            };
        },
    });
    const pendencias = [];
    listeners.activate({ waitUntil: (p) => pendencias.push(p) });
    await Promise.all(pendencias);
    assert.deepEqual(removidos, ['trajetoria-estaticos-v0']);

    const disparar = async (pathname) => {
        let resposta;
        const tarefas = [];
        listeners.fetch({
            request: { method: 'GET', mode: 'cors', url: `https://exemplo.test${pathname}` },
            respondWith: (p) => {
                resposta = p;
            },
            waitUntil: (p) => tarefas.push(p),
        });
        const r = await resposta;
        await Promise.all(tarefas);
        return r;
    };
    await disparar('/js/grade.16a5bc52.js');
    await disparar('/js/grade.16a5bc52.js');
    assert.equal(chamadasRede, 1);
    await disparar('/js/grade.js?v=00000000');
    await disparar('/js/grade.js?v=00000000');
    assert.equal(chamadasRede, 3);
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
            fetch: async (req) => ({
                ok: true,
                type: 'basic',
                url: req.url,
                clone() {
                    return this;
                },
            }),
        });
        for (const pathname of ['/js/grade.16a5bc52.js', '/site.webmanifest', '/data/turmas/index.json']) {
            let resposta;
            const tarefas = [];
            listeners.fetch({
                request: { method: 'GET', mode: 'cors', url: `https://exemplo.test${pathname}` },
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
