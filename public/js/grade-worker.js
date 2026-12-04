/* global importScripts, GradeCalculos */
importScripts('grade-calculos.js');
self.onmessage = (evento) => {
    try {
        const { pedidos, turnos, diasBloqueados, ordenar, diversificar, maxHoras } = evento.data;
        self.postMessage({
            resultado: GradeCalculos.gerarGrades(pedidos, {
                maxResultados: 20,
                maxNos: 25000,
                turnos,
                diasBloqueados,
                ordenar,
                diversificar,
                maxHoras,
            }),
        });
    } catch (erro) {
        self.postMessage({ erro: erro.message });
    }
};
