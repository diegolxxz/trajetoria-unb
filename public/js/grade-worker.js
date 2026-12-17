/* global importScripts, GradeCalculos */
importScripts('grade-horarios.js', 'grade-classificacao.js', 'grade-calculos.js');
self.onmessage = (evento) => {
    try {
        const { pedidos, turnos, diasBloqueados, disponibilidade, ordenar, diversificar, maxHoras, gruposJuntas } =
            evento.data;
        self.postMessage({
            resultado: GradeCalculos.gerarGrades(pedidos, {
                maxResultados: 20,
                maxNos: 3000000,
                maxTempoMs: 2000,
                turnos,
                diasBloqueados,
                disponibilidade,
                ordenar,
                diversificar,
                maxHoras,
                gruposJuntas,
            }),
        });
    } catch (erro) {
        self.postMessage({ erro: erro.message });
    }
};
