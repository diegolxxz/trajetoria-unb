const PREFIXO_CACHE = 'trajetoria-';
/* __SW_MANIFEST_INICIO__ */
const SW_MANIFEST = {
    versao: 'dev',
    essenciais: [],
    opcionais: [],
};
/* __SW_MANIFEST_FIM__ */

const CACHE_PRECACHE = `${PREFIXO_CACHE}precache-v3`;
const CACHE_RUNTIME = `${PREFIXO_CACHE}runtime-${SW_MANIFEST.versao}`;
const CACHES_ATIVOS = new Set([CACHE_PRECACHE, CACHE_RUNTIME]);
const PAGINA_OFFLINE = '/offline/';
const ASSET_IMUTAVEL = /(?:^|\/)(?:css\/bootstrap-[^/]+\.min\.css|(?:css|js)\/[^/]+\.[0-9a-f]{8}\.(?:css|js))$/;
const LOTE_PRECACHE = 6;
const LIMITE_RUNTIME = 120;

function urlAbsoluta(caminho) {
    return new URL(caminho, self.location.origin).href;
}

function urlDaChave(chave) {
    return typeof chave === 'string' ? chave : chave.url;
}

function chavePrecache(entrada) {
    const url = new URL(entrada.url, self.location.origin);
    if (entrada.rev) url.searchParams.set('__sw_rev', entrada.rev);
    return url.href;
}

const CHAVE_PRECACHE_POR_CAMINHO = new Map();
const CHAVES_PRECACHE_ATIVAS = new Set();
for (const entrada of [...SW_MANIFEST.essenciais, ...SW_MANIFEST.opcionais]) {
    const chave = chavePrecache(entrada);
    CHAVE_PRECACHE_POR_CAMINHO.set(entrada.url, chave);
    CHAVES_PRECACHE_ATIVAS.add(chave);
}

function respostaValida(resposta) {
    return Boolean(resposta && resposta.ok && resposta.type === 'basic' && !resposta.redirected);
}

async function limitarRuntime() {
    const cache = await caches.open(CACHE_RUNTIME);
    const chaves = await cache.keys();
    if (chaves.length <= LIMITE_RUNTIME) return;
    await Promise.all(chaves.slice(0, chaves.length - LIMITE_RUNTIME).map((chave) => cache.delete(chave)));
}

async function lerDe(nomeCache, chave) {
    try {
        const cache = await caches.open(nomeCache);
        return (await cache.match(chave)) || null;
    } catch {
        return null;
    }
}

async function lerDoCache(pathname) {
    const emRuntime = await lerDe(CACHE_RUNTIME, urlAbsoluta(pathname));
    if (emRuntime) return emRuntime;
    const chave = CHAVE_PRECACHE_POR_CAMINHO.get(pathname) || urlAbsoluta(pathname);
    return lerDe(CACHE_PRECACHE, chave);
}

async function lerPaginaDoCache(request) {
    const { pathname } = new URL(request.url);
    const candidatos = /\/$/.test(pathname) ? [pathname] : [pathname, `${pathname}/`];
    for (const rota of candidatos) {
        const doPrecache = await lerDe(CACHE_PRECACHE, CHAVE_PRECACHE_POR_CAMINHO.get(rota) || urlAbsoluta(rota));
        if (doPrecache) return doPrecache;
    }
    for (const rota of candidatos) {
        const doRuntime = await lerDe(CACHE_RUNTIME, urlAbsoluta(rota));
        if (doRuntime) return doRuntime;
    }
    return null;
}

async function salvarNoRuntime(pathname, resposta) {
    if (!respostaValida(resposta)) return;
    const cache = await caches.open(CACHE_RUNTIME);
    await cache.put(urlAbsoluta(pathname), resposta);
    await limitarRuntime();
}

async function salvarAssetImutavel(pathname, resposta) {
    if (!respostaValida(resposta)) return;
    const chave = urlAbsoluta(pathname);
    if (CHAVES_PRECACHE_ATIVAS.has(chave)) {
        const cache = await caches.open(CACHE_PRECACHE);
        await cache.put(chave, resposta);
        return;
    }
    await salvarNoRuntime(pathname, resposta);
}

function guardarEmSegundoPlano(event, pathname, resposta, salvar = salvarNoRuntime) {
    if (!respostaValida(resposta)) return;
    event.waitUntil(salvar(pathname, resposta.clone()).catch(() => {}));
}

async function precacheEntrada(cache, entrada, obrigatorio) {
    const chave = chavePrecache(entrada);
    if (await cache.match(chave)) return;
    const opcoes = entrada.rev ? { cache: 'no-cache' } : undefined;
    const resposta = await fetch(urlAbsoluta(entrada.url), opcoes);
    if (!respostaValida(resposta)) {
        if (obrigatorio) throw new Error(`Recurso essencial indisponível: ${entrada.url}`);
        return;
    }
    await cache.put(chave, resposta);
}

async function precacheLote(cache, entradas, obrigatorio) {
    for (let i = 0; i < entradas.length; i += LOTE_PRECACHE) {
        const fatia = entradas.slice(i, i + LOTE_PRECACHE);
        const tarefas = fatia.map((entrada) => precacheEntrada(cache, entrada, obrigatorio));
        if (obrigatorio) await Promise.all(tarefas);
        else await Promise.allSettled(tarefas);
    }
}

async function precacheSite() {
    const cache = await caches.open(CACHE_PRECACHE);
    await precacheLote(cache, SW_MANIFEST.essenciais, true);
    if (!self.navigator?.connection?.saveData && SW_MANIFEST.opcionais.length) {
        await precacheLote(cache, SW_MANIFEST.opcionais, false);
    }
}

async function podarPrecache() {
    if (!CHAVES_PRECACHE_ATIVAS.size) return;
    const cache = await caches.open(CACHE_PRECACHE);
    const chaves = await cache.keys();
    await Promise.all(
        chaves.filter((chave) => !CHAVES_PRECACHE_ATIVAS.has(urlDaChave(chave))).map((chave) => cache.delete(chave)),
    );
}

async function cacheFirstNavegacao(request, event) {
    // A atualização do service worker troca o HTML e os assets versionados juntos.
    const emCache = await lerPaginaDoCache(request);
    if (emCache) return emCache;

    const { pathname } = new URL(request.url);
    const resposta = await fetch(request).catch(() => null);
    if (resposta && resposta.status < 500) {
        guardarEmSegundoPlano(event, pathname, resposta);
        return resposta;
    }

    const offline = await lerDoCache(PAGINA_OFFLINE);
    if (offline || resposta) return offline || resposta;
    throw new Error('Recurso indisponível offline.');
}

async function networkFirst(request, event) {
    const { pathname } = new URL(request.url);
    try {
        const resposta = await fetch(request);
        if (resposta.status >= 500) {
            const emCache = await lerDoCache(pathname);
            if (emCache) return emCache;
            return resposta;
        }
        guardarEmSegundoPlano(event, pathname, resposta);
        return resposta;
    } catch {
        const emCache = await lerDoCache(pathname);
        if (emCache) return emCache;
        throw new Error('Recurso indisponível offline.');
    }
}

async function cacheFirst(request, event) {
    const { pathname } = new URL(request.url);
    const emCache = await lerDoCache(pathname);
    if (emCache) return emCache;
    const resposta = await fetch(request);
    guardarEmSegundoPlano(event, pathname, resposta, salvarAssetImutavel);
    return resposta;
}

async function staleWhileRevalidate(request, event) {
    const { pathname } = new URL(request.url);
    const emCache = await lerDoCache(pathname);
    if (emCache) {
        const etag = emCache.headers.get('ETag');
        const revalidarTurmas = pathname.startsWith('/data/turmas/') && request.mode !== 'no-cors';
        const opcoes =
            etag && revalidarTurmas ? { cache: 'no-store', headers: new Headers(request.headers) } : undefined;
        opcoes?.headers.set('If-None-Match', etag);
        event.waitUntil(
            fetch(request, opcoes)
                .then((resposta) => {
                    if (etag && resposta.headers.get('ETag') === etag) return;
                    return salvarNoRuntime(pathname, resposta);
                })
                .catch(() => {}),
        );
        return emCache;
    }
    const resposta = await fetch(request);
    guardarEmSegundoPlano(event, pathname, resposta);
    return resposta;
}

self.addEventListener('install', (event) => {
    if (!SW_MANIFEST.essenciais.length && !SW_MANIFEST.opcionais.length) return;
    event.waitUntil(precacheSite());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((chaves) =>
                Promise.all(
                    chaves
                        .filter((chave) => chave.startsWith(PREFIXO_CACHE) && !CACHES_ATIVOS.has(chave))
                        .map((chave) => caches.delete(chave)),
                ),
            )
            .then(() => podarPrecache())
            .catch(() => {})
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname === '/load' || url.pathname === '/save' || url.pathname === '/sw.js') return;

    if (request.mode === 'navigate') {
        event.respondWith(cacheFirstNavegacao(request, event));
        return;
    }

    if (url.pathname.startsWith('/data/') || url.pathname === '/site.webmanifest') {
        event.respondWith(staleWhileRevalidate(request, event));
        return;
    }

    if (ASSET_IMUTAVEL.test(url.pathname)) {
        event.respondWith(cacheFirst(request, event));
        return;
    }

    if (url.pathname.startsWith('/css/') || url.pathname.startsWith('/js/')) {
        event.respondWith(networkFirst(request, event));
        return;
    }

    if (/\.(?:ico|svg|png)$/.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(request, event));
    }
});
