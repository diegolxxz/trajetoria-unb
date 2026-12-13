import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import grade from '../public/js/grade-calculos.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../public/data/turmas/${nome}.json`, import.meta.url), 'utf8'));
const { componentes } = ler('componentes');
const seis = 'CIC0004 CIC0090 CIC0099 MAT0025 MAT0031 IFD0171';
const cenarios = [
  ['2026-2', 'Regular', seis],
  ['2027-1', 'Regular', seis],
  ['2027-1', 'Com teto', seis, 330],
  ['2026-4', 'Verão', 'CEM0142 CEM0153 CIC0004 CIC0090 CIC0099 EST0090'],
  ['2026-2', 'Estresse', 'FAR0018 ENF0007 MUS0499 FCE0886 ENM0129 ENF0010 LIP0174 ADM0297 PAD0028 MUS0745'],
  ['2027-1', 'Estresse', 'CCA0172 IFD0177 MAT0025 MAT0026 FGA0071 DAN0022 ENF0005 FCE0886 ECO0019 ENF0010'],
];

function medir([semestre, caso, codigos, maxHoras]) {
  const { disciplinas } = ler(semestre);
  const pedidos = codigos.split(' ').map((codigo) => {
    const disciplina = disciplinas.find((d) => d.codigo === codigo);
    assert.ok(disciplina, `${codigo} ausente em ${semestre}`);
    return { ...disciplina, cargaHoraria: componentes[codigo]?.cargaHoraria };
  });
  const gerar = () => grade.gerarGrades(pedidos, { ordenar: 'menos-janelas', maxHoras });
  gerar();
  const tempos = [];
  const nos = [];
  let porTempo = 0;
  let porNos = 0;
  let confirmadas = 0;
  for (let i = 0; i < 5; i++) {
    const inicio = performance.now();
    const resultado = gerar();
    tempos.push(performance.now() - inicio);
    nos.push(resultado.explorados);
    if (resultado.cortadoPorTempo) porTempo++;
    if (resultado.cortadoPorNos) porNos++;
    if (resultado.confirmado) confirmadas++;
    for (const grupo of resultado.grupos) {
      for (const [j, item] of grupo.entries()) {
        for (const anterior of grupo.slice(0, j)) {
          assert.ok(!grade.turmasConflitam(item.turmas[0], anterior.turmas[0]), `Conflito em ${caso} ${semestre}`);
        }
      }
      if (maxHoras) assert.ok(grupo.reduce((soma, d) => soma + componentes[d.codigo].cargaHoraria, 0) <= maxHoras);
    }
    assert.ok(resultado.grupos.length || resultado.cortadoPorTempo || resultado.cortadoPorNos, resultado.diagnostico);
  }
  const mediana = (valores) => valores.sort((a, b) => a - b)[2];
  return {
    semestre,
    caso,
    'mediana (ms)': mediana(tempos).toLocaleString('pt-BR', { maximumFractionDigits: 4 }),
    'nós (mediana)': mediana(nos).toLocaleString('pt-BR'),
    confirmadas,
    porTempo,
    porNos,
  };
}

console.log(`Node ${process.version} · Menos janelas · 5 buscas por cenário após aquecimento`);
console.table(cenarios.map(medir));
