import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import calculos from '../public/js/calculos.js';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const pastaEditais = path.join(raiz, 'public/data/editais');

// Nome publicado nos editais → país no Natural Earth (ADM0_A3) e continente.
export const PAISES = {
  Alemanha: ['DEU', 'Europa'],
  Argentina: ['ARG', 'América do Sul'],
  Bolívia: ['BOL', 'América do Sul'],
  Bélgica: ['BEL', 'Europa'],
  Canadá: ['CAN', 'América do Norte'],
  Chile: ['CHL', 'América do Sul'],
  China: ['CHN', 'Ásia'],
  Colômbia: ['COL', 'América do Sul'],
  'Coreia do Sul': ['KOR', 'Ásia'],
  Equador: ['ECU', 'América do Sul'],
  Espanha: ['ESP', 'Europa'],
  'Estados Unidos': ['USA', 'América do Norte'],
  Finlândia: ['FIN', 'Europa'],
  França: ['FRA', 'Europa'],
  Itália: ['ITA', 'Europa'],
  Japão: ['JPN', 'Ásia'],
  Letônia: ['LVA', 'Europa'],
  México: ['MEX', 'América do Norte'],
  Polônia: ['POL', 'Europa'],
  Portugal: ['PRT', 'Europa'],
  Rússia: ['RUS', 'Europa'],
  Uruguai: ['URY', 'América do Sul'],
  Áustria: ['AUT', 'Europa'],
  Índia: ['IND', 'Ásia'],
};

// Grafias diferentes da mesma universidade em editais distintos.
const APELIDOS = {
  'Universidad Jaume I': 'Universitat Jaume I',
  'Université Franche-Comté': 'Université Marie & Louis Pasteur (antiga Université Franche-Comté)',
  "Institut d'Administration d'Entreprises de l'Université de Montpellier": 'Université de Montpellier - IAE',
};

const IGNORADAS = new Set(
  'de da do das dos di del della degli des du la le les l d of the y e et and em en at an'.split(' '),
);
const UNIVERSIDADE = /^(?:universidade|universidad|universite|universita|universitat|university|univ)$/;

function chave(nome) {
  return calculos.normalizar(nome).replace(/\s+/g, ' ').trim();
}

function semNotas(nome) {
  return String(nome)
    .replace(/\([^)]*(?:verificar|obrigat)[^)]*\)/gi, '')
    .trim();
}

function canonico(nome) {
  const limpo = semNotas(nome);
  return APELIDOS[limpo] || limpo;
}

function tokens(nome) {
  return new Set(
    calculos
      .normalizar(nome)
      .replace(/\([^)]*\)/g, ' ')
      .split(/[^a-z0-9]+/)
      .filter((t) => t && !IGNORADAS.has(t))
      .map((t) => (UNIVERSIDADE.test(t) ? 'univ' : t)),
  );
}

function compacto(nome) {
  return calculos
    .normalizar(nome)
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function semelhanca(a, b) {
  if (compacto(a) === compacto(b)) return 1;
  const ta = tokens(a);
  const tb = tokens(b);
  let comuns = 0;
  for (const t of ta) if (tb.has(t)) comuns++;
  return comuns / (ta.size + tb.size - comuns || 1);
}

export function separarDestino(texto) {
  const valor = String(texto ?? '').trim();
  const partes = valor.match(/^(.+?)\s+[/–-]\s+(.+)$/);
  if (!partes || !Object.hasOwn(PAISES, partes[1].trim())) return null;
  return { pais: partes[1].trim(), universidade: canonico(partes[2]) };
}

function alocacaoSemPais(texto) {
  return separarDestino(texto)?.universidade ?? canonico(texto);
}

export function gerarDestinos(catalogo, editais) {
  const universidades = new Map();
  const cursos = new Set();
  const resumoEditais = [];

  function registrar(pais, nome) {
    const id = chave(nome);
    if (!universidades.has(id)) {
      universidades.set(id, { pais, nome, variantes: new Set([nome]), editais: new Map() });
    }
    return universidades.get(id);
  }
  function porEdital(universidade, slug) {
    if (!universidade.editais.has(slug)) {
      universidade.editais.set(slug, { opcoes: 0, primeira: 0, alocados: 0, notas: [], cursos: new Map() });
    }
    return universidade.editais.get(slug);
  }
  function curso(registro, nome) {
    if (!registro.cursos.has(nome)) registro.cursos.set(nome, [0, 0]);
    return registro.cursos.get(nome);
  }

  for (const [entrada, edital] of catalogo.map((e, i) => [e, editais[i]])) {
    for (const r of edital.resultados) {
      for (const opcao of r.opcoes) {
        if (!opcao) continue;
        const destino = separarDestino(opcao);
        if (!destino) throw new Error(`${entrada.slug}: destino sem país conhecido: ${opcao}`);
        registrar(destino.pais, destino.universidade);
      }
    }
  }
  for (const [antigo, novo] of Object.entries(APELIDOS)) universidades.get(chave(novo))?.variantes.add(antigo);

  function localizar(texto, candidatas, aceitaSufixo = false) {
    const nome = alocacaoSemPais(texto);
    let melhor = null;
    let nota = 0;
    for (const universidade of candidatas) {
      for (const variante of universidade.variantes) {
        // Algumas alocações acrescentam o curso: "Universidad de Sevilla - Direito".
        const s =
          aceitaSufixo && compacto(nome).startsWith(compacto(variante)) ? 0.9 : semelhanca(nome, variante);
        if (s > nota) {
          nota = s;
          melhor = universidade;
        }
      }
    }
    return nota >= 0.75 ? melhor : null;
  }

  for (const [entrada, edital] of catalogo.map((e, i) => [e, editais[i]])) {
    let alocados = 0;
    let semDestino = 0;
    let temOpcoes = false;
    for (const r of edital.resultados) {
      const nomeCurso = calculos.cursoBase(r.curso);
      cursos.add(nomeCurso);
      const escolhidas = [];
      r.opcoes.forEach((opcao, posicao) => {
        const destino = separarDestino(opcao);
        if (!destino) return;
        temOpcoes = true;
        const universidade = universidades.get(chave(destino.universidade));
        if (escolhidas.includes(universidade)) return;
        escolhidas.push(universidade);
        const registro = porEdital(universidade, entrada.slug);
        registro.opcoes++;
        if (posicao === 0) registro.primeira++;
        curso(registro, nomeCurso)[0]++;
      });
      if (!calculos.alocado(r.alocacao)) continue;
      alocados++;
      const universidade = localizar(r.alocacao, escolhidas, true) ?? localizar(r.alocacao, universidades.values());
      if (!universidade) {
        semDestino++;
        continue;
      }
      const registro = porEdital(universidade, entrada.slug);
      registro.alocados++;
      if (Number.isFinite(r.notaFinal)) registro.notas.push(r.notaFinal);
      curso(registro, nomeCurso)[1]++;
    }
    resumoEditais.push({
      slug: entrada.slug,
      titulo: entrada.titulo,
      mobilidade: entrada.mobilidade,
      temOpcoes,
      candidatos: edital.resultados.length,
      alocados,
      alocadosSemDestino: semDestino,
    });
  }

  const listaCursos = [...cursos].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const indiceCurso = new Map(listaCursos.map((c, i) => [c, i]));
  const ordemEditais = new Map(catalogo.map((e, i) => [e.slug, i]));
  const paises = new Map();
  for (const universidade of universidades.values()) {
    if (!paises.has(universidade.pais)) {
      const [id, continente] = PAISES[universidade.pais];
      paises.set(universidade.pais, { nome: universidade.pais, id, continente, universidades: [] });
    }
    paises.get(universidade.pais).universidades.push({
      nome: universidade.nome,
      editais: [...universidade.editais]
        .sort(([a], [b]) => ordemEditais.get(a) - ordemEditais.get(b))
        .map(([slug, r]) => ({
          slug,
          opcoes: r.opcoes,
          primeira: r.primeira,
          alocados: r.alocados,
          menorNota: r.notas.length ? Math.min(...r.notas) : null,
          cursos: [...r.cursos]
            .map(([nome, [opcoes, alocadosCurso]]) => [indiceCurso.get(nome), opcoes, alocadosCurso])
            .sort((a, b) => a[0] - b[0]),
        })),
    });
  }
  const ordenarNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  return {
    editais: resumoEditais,
    cursos: listaCursos,
    paises: [...paises.values()]
      .map((p) => ({ ...p, universidades: p.universidades.sort(ordenarNome) }))
      .sort(ordenarNome),
  };
}

export async function lerEditais(pasta = pastaEditais) {
  const catalogo = JSON.parse(await readFile(path.join(pasta, 'index.json'), 'utf8'));
  const editais = await Promise.all(
    catalogo.map(async (e) => JSON.parse(await readFile(path.join(pasta, `${e.slug}.json`), 'utf8'))),
  );
  return { catalogo, editais };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { catalogo, editais } = await lerEditais();
  const destinos = gerarDestinos(catalogo, editais);
  await writeFile(path.join(pastaEditais, 'destinos.json'), `${JSON.stringify(destinos, null, 2)}\n`, 'utf8');
  const total = destinos.paises.reduce((soma, p) => soma + p.universidades.length, 0);
  console.log(`destinos.json: ${destinos.paises.length} países e ${total} universidades.`);
  for (const e of destinos.editais) {
    if (e.alocadosSemDestino) console.log(`  ${e.slug}: ${e.alocadosSemDestino} alocações sem universidade conhecida.`);
  }
}
