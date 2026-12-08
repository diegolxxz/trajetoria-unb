import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'dist');
if (path.dirname(path.resolve(destination)) !== path.resolve(root) || path.basename(destination) !== 'dist') {
  throw new Error('Diretório de publicação fora do projeto.');
}

function hashConteudo(conteudo) {
  return createHash('sha256').update(conteudo).digest('hex').slice(0, 8);
}

async function hashArquivo(arquivo) {
  return hashConteudo(await readFile(arquivo));
}

async function substituirReferencia(arquivo, padrao, substituto) {
  const conteudo = await readFile(arquivo, 'utf8');
  const atualizado = conteudo.replace(padrao, substituto);
  if (atualizado !== conteudo) await writeFile(arquivo, atualizado, 'utf8');
}

async function versionarArquivo(relativo, mapa) {
  const origem = path.join(destination, relativo);
  const ext = path.extname(relativo);
  const hash = await hashArquivo(origem);
  const novoRelativo = `${relativo.slice(0, -ext.length)}.${hash}${ext}`;
  await rename(origem, path.join(destination, novoRelativo));
  mapa.set(`/${relativo}`, `/${novoRelativo}`);
  return novoRelativo;
}

async function listarArquivos(dir) {
  const resultado = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) resultado.push(...(await listarArquivos(full)));
    else resultado.push(full);
  }
  return resultado;
}

async function bunDisponivel() {
  try {
    await execFileAsync('bun', ['--version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function minificarComBun(arquivo, args) {
  const { stdout } = await execFileAsync('bun', ['build', arquivo, ...args], {
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

// Only the generated public directory is replaced; personal data stays outside it.
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(path.join(root, 'public'), destination, { recursive: true });

const arquivos = await listarArquivos(destination);
const temBun = await bunDisponivel();
let bytesAntes = 0;
let bytesDepois = 0;

const arquivosVersionaveis = new Set();
for (const arquivo of arquivos) {
  const relativo = path.relative(destination, arquivo).split(path.sep).join('/');
  const ehJson = (relativo.startsWith('data/') && relativo.endsWith('.json')) || relativo === 'site.webmanifest';
  const ehCss = relativo.startsWith('css/') && relativo.endsWith('.css') && !relativo.endsWith('.min.css');
  const ehJs = relativo.startsWith('js/') && relativo.endsWith('.js');

  if (ehCss || ehJs) {
    arquivosVersionaveis.add(relativo);
  }

  if (ehJson) {
    const bruto = await readFile(arquivo, 'utf8');
    const minificado = JSON.stringify(JSON.parse(bruto));
    bytesAntes += Buffer.byteLength(bruto);
    bytesDepois += Buffer.byteLength(minificado);
    await writeFile(arquivo, minificado, 'utf8');
  } else if (temBun && ehCss) {
    const bruto = await readFile(arquivo, 'utf8');
    const minificado = await minificarComBun(arquivo, ['--minify', '--external', '/fonts/*']);
    bytesAntes += Buffer.byteLength(bruto);
    bytesDepois += Buffer.byteLength(minificado);
    await writeFile(arquivo, minificado, 'utf8');
  } else if (temBun && ehJs) {
    const bruto = await readFile(arquivo, 'utf8');
    const minificado = await minificarComBun(arquivo, [
      '--no-bundle',
      '--minify-whitespace',
      '--minify-syntax',
      '--target=browser',
    ]);
    bytesAntes += Buffer.byteLength(bruto);
    bytesDepois += Buffer.byteLength(minificado);
    await writeFile(arquivo, minificado, 'utf8');
  }
}

// Renomeia CSS/JS em dist/ com hash do conteúdo final (em ordem de dependência para o Web Worker).
const mapaVersionados = new Map();
if (arquivosVersionaveis.has('js/grade-calculos.js') && arquivosVersionaveis.has('js/grade-worker.js')) {
  for (const moduloWorker of ['js/grade-horarios.js', 'js/grade-classificacao.js', 'js/grade-calculos.js']) {
    if (!arquivosVersionaveis.has(moduloWorker)) continue;
    const novoModulo = await versionarArquivo(moduloWorker, mapaVersionados);
    arquivosVersionaveis.delete(moduloWorker);
    const nomeBase = path.posix.basename(moduloWorker).replace('.', '\\.');
    await substituirReferencia(
      path.join(destination, 'js/grade-worker.js'),
      new RegExp(`${nomeBase}(?:\\?v=[^'"\\s)]+)?`, 'g'),
      path.posix.basename(novoModulo),
    );
  }
  const novoWorker = await versionarArquivo('js/grade-worker.js', mapaVersionados);
  arquivosVersionaveis.delete('js/grade-worker.js');
  if (arquivosVersionaveis.has('js/grade.js')) {
    await substituirReferencia(
      path.join(destination, 'js/grade.js'),
      /js\/grade-worker\.js(?:\?v=[^'"\s)]+)?/g,
      novoWorker,
    );
  }
}

for (const relativo of arquivosVersionaveis) {
  await versionarArquivo(relativo, mapaVersionados);
}

for (const arquivo of arquivos) {
  if (!arquivo.endsWith('.html')) continue;
  const html = await readFile(arquivo, 'utf8');
  const atualizado = html.replace(
    /\b(href|src)=(["'])(\/(?:css|js)\/[^"'?#]+)(?:\?[^"'#]*)?(#[^"']*)?\2/g,
    (match, atributo, aspas, caminho, ancora = '') => {
      const versionado = mapaVersionados.get(caminho);
      return versionado ? `${atributo}=${aspas}${versionado}${ancora}${aspas}` : match;
    },
  );
  if (atualizado !== html) await writeFile(arquivo, atualizado, 'utf8');
}

// Injeta no Service Worker o manifesto completo do build (essenciais obrigatórios + opcionais) com revisão por recurso.
const arquivosFinais = (await listarArquivos(destination))
  .map((arquivo) => path.relative(destination, arquivo).split(path.sep).join('/'))
  .sort();
const recursosPorUrl = new Map();

for (const relativo of arquivosFinais) {
  const completo = path.join(destination, relativo);
  if (relativo.endsWith('.html') && relativo !== '404.html') {
    const rota = relativo === 'index.html' ? '/' : `/${relativo.replace(/index\.html$/, '')}`;
    recursosPorUrl.set(rota, { url: rota, rev: await hashArquivo(completo) });
  } else if (
    (relativo.startsWith('css/') && relativo.endsWith('.css')) ||
    (relativo.startsWith('js/') && relativo.endsWith('.js'))
  ) {
    const url = `/${relativo}`;
    recursosPorUrl.set(url, { url });
  } else if (
    relativo === 'site.webmanifest' ||
    /^[^/]+\.(?:ico|svg|png)$/.test(relativo) ||
    /^fonts\/[^/]+\.woff2$/.test(relativo)
  ) {
    const url = `/${relativo}`;
    recursosPorUrl.set(url, { url, rev: await hashArquivo(completo) });
  } else if (
    relativo.startsWith('data/') &&
    relativo.endsWith('.json') &&
    relativo !== 'data/turmas/classroom_code_units.json'
  ) {
    const url = `/${relativo}`;
    recursosPorUrl.set(url, { url, rev: await hashArquivo(completo) });
  }
}

const essenciaisUrls = new Set(['/', '/offline/', '/site.webmanifest']);
for (const htmlRelativo of ['index.html', 'offline/index.html']) {
  const htmlConteudo = await readFile(path.join(destination, htmlRelativo), 'utf8');
  for (const match of htmlConteudo.matchAll(/\b(?:href|src)=["'](\/(?:css|js)\/[^"'?#]+)["']/g)) {
    if (recursosPorUrl.has(match[1])) essenciaisUrls.add(match[1]);
  }
}
for (const icone of ['/favicon.svg', '/icon-192.png', '/icon-maskable-192.png']) {
  if (recursosPorUrl.has(icone)) essenciaisUrls.add(icone);
}

const essenciais = [];
const opcionais = [];
for (const url of [...recursosPorUrl.keys()].sort()) {
  const entrada = recursosPorUrl.get(url);
  if (essenciaisUrls.has(url)) essenciais.push(entrada);
  else opcionais.push(entrada);
}

const versaoSw = hashConteudo(JSON.stringify({ essenciais, opcionais }));
const manifestSw = {
  versao: versaoSw,
  essenciais,
  opcionais,
};

const swPath = path.join(destination, 'sw.js');
const swBruto = await readFile(swPath, 'utf8');
const marcadorSw = /\/\* __SW_MANIFEST_INICIO__ \*\/[\s\S]*?\/\* __SW_MANIFEST_FIM__ \*\//;
if (!marcadorSw.test(swBruto)) {
  throw new Error('Marcador SW_MANIFEST ausente em public/sw.js.');
}
const swInjetado = swBruto.replace(marcadorSw, `const SW_MANIFEST = ${JSON.stringify(manifestSw)};`);
await writeFile(swPath, swInjetado, 'utf8');
if (temBun) {
  const swMinificado = await minificarComBun(swPath, [
    '--no-bundle',
    '--minify-whitespace',
    '--minify-syntax',
    '--target=browser',
  ]);
  bytesAntes += Buffer.byteLength(swInjetado);
  bytesDepois += Buffer.byteLength(swMinificado);
  await writeFile(swPath, swMinificado, 'utf8');
}

const economiaKb = ((bytesAntes - bytesDepois) / 1024).toFixed(1);
console.log(
  `Site estático gerado em dist/ (${(await readdir(destination)).length} entradas; ${economiaKb} KB reduzidos em JSON/CSS/JS; ${mapaVersionados.size} assets com hash; SW ${versaoSw} com ${essenciais.length} recursos essenciais e ${opcionais.length} opcionais).`,
);
