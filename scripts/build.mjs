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
  const ehJs = (relativo.startsWith('js/') && relativo.endsWith('.js')) || relativo === 'sw.js';

  if (ehCss || (relativo.startsWith('js/') && relativo.endsWith('.js'))) {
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
    const minificado = await minificarComBun(arquivo, ['--minify']);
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
  const novoCalculos = await versionarArquivo('js/grade-calculos.js', mapaVersionados);
  arquivosVersionaveis.delete('js/grade-calculos.js');
  await substituirReferencia(
    path.join(destination, 'js/grade-worker.js'),
    /grade-calculos\.js(?:\?v=[^'"\s)]+)?/g,
    path.posix.basename(novoCalculos),
  );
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

const economiaKb = ((bytesAntes - bytesDepois) / 1024).toFixed(1);
console.log(
  `Site estático gerado em dist/ (${(await readdir(destination)).length} entradas; ${economiaKb} KB reduzidos em JSON/CSS/JS; ${mapaVersionados.size} assets com hash no nome).`,
);
