import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';
import calculos from '../public/js/calculos.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(project, 'public');
const root = process.argv[2] === 'dist' ? path.join(project, 'dist') : source;
const origin = 'https://trajetoriaunb.vercel.app';
const files = new Set();
const pages = new Map();
const nonIndexablePages = new Set([
  '404.html',
  'offline/index.html',
  'gerador-grade/index.html',
  'privacidade/index.html',
  'termos/index.html',
]);
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};
const json = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'));
async function collect(directory) {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const file = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) await collect(file);
    else files.add(file);
  }
}
for (const directory of [
  'ira',
  'intercambio',
  'turmas',
  'grade',
  'gerador-grade',
  'glossario',
  'offline',
  'privacidade',
  'termos',
  'css',
  'js',
  'data/editais',
  'data/turmas',
  'data/glossario',
])
  await collect(directory);
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isFile()) files.add(entry.name);
}
const urlFor = (file) => new URL(file === 'index.html' ? '/' : `/${file.replace(/index\.html$/, '')}`, origin);
const fileFor = (url) => {
  const pathname = decodeURIComponent(url.pathname).slice(1);
  return !pathname || pathname.endsWith('/') ? `${pathname}index.html` : pathname;
};
for (const file of files) {
  if (file.endsWith('.json') || file.endsWith('.webmanifest')) {
    if (file === 'dados.json' || (!file.startsWith('data/') && file !== 'site.webmanifest')) continue;
    await json(file);
  }
  if (!file.endsWith('.html')) continue;
  const document = parseHTML(await readFile(path.join(root, file), 'utf8')).document;
  pages.set(file, document);
  check(Boolean(document.querySelector('title')?.textContent.trim()), `${file}: título ausente.`);
  check(document.querySelectorAll('h1').length === 1, `${file}: deve ter um h1.`);
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
  const noindex = document
    .querySelector('meta[name="robots"]')
    ?.getAttribute('content')
    ?.split(/[\s,]+/)
    .includes('noindex');
  check(Boolean(noindex) === nonIndexablePages.has(file), `${file}: diretiva noindex incorreta.`);
  if (file === '404.html') {
    check(!canonical, '404 não deve declarar canonical.');
    continue;
  }
  check(canonical === urlFor(file).href, `${file}: canonical não corresponde à rota.`);
}
for (const [file, document] of pages) {
  for (const element of document.querySelectorAll('a[href], link[href], script[src], img[src]')) {
    const reference = element.getAttribute('href') ?? element.getAttribute('src');
    const url = new URL(reference, urlFor(file));
    if (url.origin !== origin) continue;
    const target = fileFor(url);
    check(files.has(target), `${file}: link ou recurso ausente: ${reference}`);
    if (
      root !== source &&
      ((target.startsWith('css/') && target.endsWith('.css') && !target.endsWith('.min.css')) ||
        (target.startsWith('js/') && target.endsWith('.js')))
    ) {
      check(/\.([0-9a-f]{8})\.(?:css|js)$/.test(target), `${file}: recurso sem hash no nome: ${reference}`);
    }
    if (url.hash && pages.has(target)) {
      check(
        Boolean(pages.get(target).getElementById(decodeURIComponent(url.hash.slice(1)))),
        `${file}: âncora ausente: ${reference}`,
      );
    }
  }
}
const manifest = await json('site.webmanifest');
check(manifest.id === '/', 'site.webmanifest: id deve ser "/".');
check(manifest.start_url === '/', 'site.webmanifest: start_url deve ser "/".');
check(manifest.scope === '/', 'site.webmanifest: scope deve ser "/".');
check(manifest.display === 'standalone', 'site.webmanifest: display deve ser "standalone".');
check(Array.isArray(manifest.icons) && manifest.icons.length >= 4, 'site.webmanifest: ícones insuficientes.');
if (Array.isArray(manifest.icons)) {
  for (const icon of manifest.icons) {
    const target = fileFor(new URL(icon.src, origin));
    check(files.has(target), `site.webmanifest: ícone ausente: ${icon.src}`);
  }
  for (const purpose of ['any', 'maskable']) {
    for (const size of ['192x192', '512x512']) {
      check(
        manifest.icons.some((icon) => icon.sizes === size && icon.purpose === purpose),
        `site.webmanifest: falta ícone ${size} com purpose "${purpose}".`,
      );
    }
  }
}
if (Array.isArray(manifest.shortcuts)) {
  for (const shortcut of manifest.shortcuts) {
    const target = fileFor(new URL(shortcut.url, origin));
    check(pages.has(target), `site.webmanifest: atalho aponta para página ausente: ${shortcut.url}`);
    for (const icon of shortcut.icons ?? []) {
      const iconTarget = fileFor(new URL(icon.src, origin));
      check(files.has(iconTarget), `site.webmanifest: ícone de atalho ausente: ${icon.src}`);
    }
  }
}
const sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
check(new Set(locations).size === locations.length, 'Sitemap contém URLs duplicadas.');
for (const location of locations) {
  const url = new URL(location);
  const file = fileFor(url);
  check(
    location === urlFor(file).href && pages.has(file) && !nonIndexablePages.has(file),
    `Sitemap: URL inválida ou não indexável ${location}`,
  );
}
for (const file of pages.keys()) {
  if (!nonIndexablePages.has(file)) check(locations.includes(urlFor(file).href), `Sitemap: falta ${urlFor(file)}`);
}
const catalog = await json('data/editais/index.json');
const resumos = JSON.parse(await readFile(path.join(project, 'scripts/scrapers/proficiencias.json'), 'utf8'));
const slugs = new Set();
let candidates = 0;
for (const edital of catalog) {
  check(typeof edital.slug === 'string' && /^[a-z0-9-]+$/.test(edital.slug), 'Catálogo: slug inválido.');
  check(!slugs.has(edital.slug), `Catálogo: slug duplicado ${edital.slug}`);
  slugs.add(edital.slug);
  const file = `data/editais/${edital.slug}.json`;
  const data = await json(file);
  check(data.slug === edital.slug && data.titulo === edital.titulo, `${file}: identificação difere do catálogo.`);
  check(pages.has(`intercambio/${edital.slug}/index.html`), `${file}: página ausente.`);
  check(Number.isFinite(data.formula?.pesoIra) && Number.isFinite(data.formula?.pesoIpf), `${file}: pesos inválidos.`);
  assert(Array.isArray(data.cursos) && Array.isArray(data.resultados), `${file}: estrutura inválida.`);
  if (data.vagas !== undefined) {
    check(
      Array.isArray(data.vagas) &&
        data.vagas.length > 0 &&
        data.vagas.every(
          (v) =>
            v &&
            typeof v.pais === 'string' &&
            v.pais.trim() &&
            typeof v.universidade === 'string' &&
            v.universidade.trim() &&
            (v.vagas === null || (Number.isInteger(v.vagas) && v.vagas >= 0)) &&
            typeof v.proficiencia === 'string' &&
            v.proficienciaResumo === resumos[v.proficiencia] &&
            typeof v.cursos === 'string' &&
            (v.cursosUrl === undefined ||
              v.cursosUrl === null ||
              (typeof v.cursosUrl === 'string' && /^https?:\/\/\S+$/.test(v.cursosUrl))),
        ),
      `${file}: quadro de vagas inválido.`,
    );
  }
  const courses = new Set(data.cursos.map((course) => course.nome));
  check(courses.size === data.cursos.length, `${file}: cursos duplicados.`);
  const registrations = new Set();
  for (const row of data.resultados) {
    check(typeof row.matricula === 'string' && /^\d+$/.test(row.matricula), `${file}: matrícula inválida.`);
    check(!registrations.has(row.matricula), `${file}: matrícula duplicada ${row.matricula}`);
    registrations.add(row.matricula);
    check(courses.has(calculos.cursoBase(row.curso)), `${file}: curso sem referência para ${row.matricula}`);
    check(Array.isArray(row.opcoes) && row.opcoes.length === 5, `${file}: opções inválidas para ${row.matricula}`);
    for (const field of ['ira', 'ipf', 'media', 'desvio', 'notaFinal']) {
      check(row[field] == null || Number.isFinite(row[field]), `${file}: ${field} inválido para ${row.matricula}`);
    }
  }
  candidates += data.resultados.length;
}
const complete = await json('data/turmas/classroom_code_units.json');
const completeIds = new Set(Object.keys(complete.units));
check(completeIds.size > 0, 'Cadastro completo vazio.');
check(
  complete.semesters.length === 1 && /^20\d{2}\.[1-4]$/.test(complete.semesters[0]),
  'Semestre do cadastro completo inválido.',
);
const emptyUnits = new Set(complete.units_without_classes.map(String));
check(
  [...emptyUnits].every((id) => completeIds.has(id)),
  'Unidade vazia ausente no cadastro completo.',
);
for (const ids of Object.values(complete.prefixes)) {
  check(
    ids.length > 0 && ids.every((id) => completeIds.has(String(id)) && !emptyUnits.has(String(id))),
    'Prefixo associado a unidade inválida ou sem turmas.',
  );
}
const unitsCatalog = await json('data/turmas/unidades.json');
const units = unitsCatalog.unidades;
check(Object.keys(units).length > 0, 'Cadastro de unidades vazio.');
for (const [id, name] of Object.entries(units)) {
  check(/^[1-9]\d*$/.test(id) && typeof name === 'string' && name.trim(), `Unidade inválida: ${id}`);
}
if (unitsCatalog.unidadesColeta !== undefined) {
  check(
    Array.isArray(unitsCatalog.unidadesColeta) &&
      unitsCatalog.unidadesColeta.length > 0 &&
      unitsCatalog.unidadesColeta.every((id) => Object.hasOwn(units, String(id))),
    'Seleção unidadesColeta inválida ou com ID ausente em unidades.',
  );
}
if (files.has('data/turmas/index.json')) {
  const catalog = await json('data/turmas/index.json');
  const semesters = new Set();
  for (const entry of catalog.semestres) {
    check(!semesters.has(entry.semestre), `Semestre duplicado: ${entry.semestre}`);
    semesters.add(entry.semestre);
    const expectedFile = `${entry.semestre.replace('.', '-')}.json`;
    assert(/^20\d{2}\.[1-4]$/.test(entry.semestre) && entry.arquivo === expectedFile, 'Arquivo de semestre inválido.');
    const data = await json(`data/turmas/${entry.arquivo}`);
    check(Array.isArray(data.disciplinas), `${entry.arquivo}: disciplinas ausentes.`);
    check(data.disciplinas.length === entry.disciplinas, `${entry.arquivo}: contagem de disciplinas incorreta.`);
    const codes = new Set();
    let total = 0;
    for (const subject of data.disciplinas) {
      check(
        Boolean(subject.codigo && subject.nome) && !codes.has(subject.codigo),
        `${entry.arquivo}: disciplina inválida ou duplicada.`,
      );
      codes.add(subject.codigo);
      for (const classroom of subject.turmas) {
        check(typeof classroom.numero === 'string' && classroom.numero, `${subject.codigo}: número de turma inválido.`);
        check(
          classroom.unidades.length > 0 && classroom.unidades.every((id) => /^[1-9]\d*$/.test(id)),
          `${subject.codigo}: unidade inválida.`,
        );
        check(
          classroom.unidades.every((id) => Object.hasOwn(units, String(id))),
          `${entry.arquivo} ${subject.codigo}: unidade ausente em unidades.json.`,
        );
        check(
          Array.isArray(classroom.professores) &&
            classroom.professores.every((name) => typeof name === 'string' && name.trim()),
          `${subject.codigo}: professores inválidos.`,
        );
        for (const key of ['vagas', 'matriculados']) {
          check(
            classroom[key] === null || (Number.isInteger(classroom[key]) && classroom[key] >= 0),
            `${subject.codigo}: ${key} inválido.`,
          );
        }
        if (classroom.horariosPeriodos !== undefined) {
          const dataIsoValida = (valor) => {
            if (valor === null) return true;
            if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
            const parsed = new Date(`${valor}T00:00:00Z`);
            return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === valor;
          };
          check(
            Array.isArray(classroom.horariosPeriodos) &&
              classroom.horariosPeriodos.length > 0 &&
              classroom.horariosPeriodos.every(
                (bloco) =>
                  bloco &&
                  typeof bloco === 'object' &&
                  Array.isArray(bloco.horarios) &&
                  bloco.horarios.length > 0 &&
                  bloco.horarios.every((h) => typeof h === 'string' && h.trim()) &&
                  dataIsoValida(bloco.inicio) &&
                  dataIsoValida(bloco.fim) &&
                  (bloco.inicio === null) === (bloco.fim === null) &&
                  (bloco.inicio === null || bloco.fim >= bloco.inicio),
              ),
            `${entry.arquivo} ${subject.codigo}: horariosPeriodos inválido.`,
          );
        }
        total++;
      }
    }
    check(total === entry.turmas, `${entry.arquivo}: contagem de turmas incorreta.`);
  }
  if (catalog.semestrePrincipal !== undefined) {
    check(semesters.has(catalog.semestrePrincipal), 'O semestre principal não tem oferta publicada.');
  }
}
if (files.has('data/turmas/componentes.json')) {
  const compData = await json('data/turmas/componentes.json');
  check(
    compData && typeof compData.componentes === 'object' && !Array.isArray(compData.componentes),
    'componentes.json: mapa de componentes inválido.',
  );
  for (const [code, item] of Object.entries(compData?.componentes || {})) {
    check(/^[A-Z]+\d+$/.test(code), `componentes.json: código inválido ${code}.`);
    check(
      item && typeof item === 'object' && Number.isSafeInteger(item.cargaHoraria) && item.cargaHoraria >= 0,
      `componentes.json: cargaHoraria inválida em ${code}.`,
    );
    if (item?.coRequisitos !== undefined) {
      check(
        Array.isArray(item.coRequisitos) &&
          item.coRequisitos.length > 0 &&
          item.coRequisitos.every(
            (clause) =>
              Array.isArray(clause) &&
              clause.length > 0 &&
              new Set(clause).size === clause.length &&
              clause.every((req) => typeof req === 'string' && /^[A-Z]+\d+$/.test(req) && req !== code),
          ),
        `componentes.json: coRequisitos inválido em ${code}.`,
      );
    }
  }
}
if (root !== source) {
  for (const privateFile of [
    'dados.json',
    'route.py',
    'pyproject.toml',
    'package.json',
    'local/dados.json',
    'server/route.py',
    'config/coleta.json',
  ]) {
    check(!files.has(privateFile), `Publicação contém arquivo privado ou de desenvolvimento: ${privateFile}`);
  }
  for (const file of files) {
    const ehVersionavel =
      (file.startsWith('css/') && file.endsWith('.css') && !file.endsWith('.min.css')) ||
      (file.startsWith('js/') && file.endsWith('.js'));
    if (!ehVersionavel) continue;
    const match = file.match(/\.([0-9a-f]{8})\.(?:css|js)$/);
    check(Boolean(match), `dist: arquivo sem hash no nome: ${file}`);
    if (match) {
      const hashReal = createHash('sha256')
        .update(await readFile(path.join(root, file)))
        .digest('hex')
        .slice(0, 8);
      check(match[1] === hashReal, `dist: hash divergente em ${file} (esperado ${hashReal}).`);
    }
  }
  const horariosDist = [...files].find((f) => /^js\/grade-horarios\.[0-9a-f]{8}\.js$/.test(f));
  const classificacaoDist = [...files].find((f) => /^js\/grade-classificacao\.[0-9a-f]{8}\.js$/.test(f));
  const calculosDist = [...files].find((f) => /^js\/grade-calculos\.[0-9a-f]{8}\.js$/.test(f));
  const workerDist = [...files].find((f) => /^js\/grade-worker\.[0-9a-f]{8}\.js$/.test(f));
  const gradeDist = [...files].find((f) => /^js\/grade\.[0-9a-f]{8}\.js$/.test(f));
  check(
    Boolean(horariosDist && classificacaoDist && calculosDist && workerDist && gradeDist),
    'dist: arquivos versionados da grade ou do Web Worker ausentes.',
  );
  if (horariosDist && classificacaoDist && calculosDist && workerDist && gradeDist) {
    const workerSrc = await readFile(path.join(root, workerDist), 'utf8');
    const gradeSrc = await readFile(path.join(root, gradeDist), 'utf8');
    for (const dep of [horariosDist, classificacaoDist, calculosDist]) {
      check(
        workerSrc.includes(path.posix.basename(dep)),
        `${workerDist}: importScripts não aponta para ${path.posix.basename(dep)}.`,
      );
    }
    check(gradeSrc.includes(workerDist), `${gradeDist}: Worker não aponta para ${workerDist}.`);
  }
  const swDist = await readFile(path.join(root, 'sw.js'), 'utf8');
  check(!swDist.includes('__SW_MANIFEST_INICIO__'), 'dist/sw.js: manifesto de precache não foi injetado.');
  check(!swDist.includes('skipWaiting'), 'dist/sw.js: não deve forçar skipWaiting() na atualização.');
  check(!swDist.includes('classroom_code_units.json'), 'dist/sw.js: não deve incluir classroom_code_units.json.');
  check(!swDist.includes('.csv'), 'dist/sw.js: não deve incluir arquivos CSV.');
  const blocoEssenciais = swDist.match(/essenciais:\[(.*?)\],opcionais:\[/s)?.[1] ?? '';
  for (const obrigatorio of ['/', '/offline/', '/site.webmanifest']) {
    check(blocoEssenciais.includes(`"${obrigatorio}"`), `dist/sw.js: item ausente em essenciais: ${obrigatorio}`);
  }
  for (const htmlEssencial of ['index.html', 'offline/index.html']) {
    const html = await readFile(path.join(root, htmlEssencial), 'utf8');
    for (const match of html.matchAll(/\b(?:href|src)=["'](\/(?:css|js)\/[^"'?#]+)["']/g)) {
      check(
        blocoEssenciais.includes(`"${match[1]}"`),
        `dist/sw.js: asset de ${htmlEssencial} ausente em essenciais: ${match[1]}`,
      );
    }
  }
  for (const pageFile of pages.keys()) {
    if (pageFile === '404.html') continue;
    const rota = pageFile === 'index.html' ? '/' : `/${pageFile.replace(/index\.html$/, '')}`;
    check(swDist.includes(`"${rota}"`), `dist/sw.js: página ausente no precache: ${rota}`);
  }
  for (const file of files) {
    if (
      (file.startsWith('css/') && file.endsWith('.css')) ||
      (file.startsWith('js/') && file.endsWith('.js')) ||
      (file.startsWith('data/') && file.endsWith('.json') && file !== 'data/turmas/classroom_code_units.json')
    ) {
      check(swDist.includes(`"/${file}"`), `dist/sw.js: recurso ausente no manifesto offline: /${file}`);
    }
  }
}
assert(errors.length === 0, errors.join('\n'));
console.log(
  `${pages.size} páginas, ${slugs.size} editais e ${candidates} candidatos verificados em ${root === source ? 'fontes' : 'dist'}.`,
);
