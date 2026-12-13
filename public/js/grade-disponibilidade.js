/* exported abrirDisponibilidade */
function abrirDisponibilidade(inicial, periodos, dias, hora, salvar) {
    const el = AppUnB.elemento;
    let mapa = { ...inicial };
    const dialog = el('dialog', 'grade-confirmacao grade-disponibilidade');
    dialog.setAttribute('aria-labelledby', 'tituloDisponibilidade');
    dialog.setAttribute('closedby', 'any');
    if (!('closedBy' in dialog)) {
        dialog.addEventListener('click', (evento) => {
            if (evento.target !== dialog) return;
            const { left, right, top, bottom } = dialog.getBoundingClientRect();
            const { clientX: x, clientY: y } = evento;
            if (x < left || x > right || y < top || y > bottom) dialog.close();
        });
    }
    const titulo = el('h2', '', 'Disponibilidade semanal');
    titulo.id = 'tituloDisponibilidade';
    const instrucao = el(
        'p',
        '',
        'Vale de segunda a sábado. “Não quero” bloqueia o horário, exceto para turmas fixadas com cadeado. Toque de novo para desmarcar.',
    );
    const quadro = el('div', 'disponibilidade-quadro');
    const tabela = el('table');
    const cabecalho = el('thead');
    const linha = el('tr');
    const opcoes = { bloquear: 'Não quero', preferir: 'Prioridade' };
    for (const nome of ['Horário', ...Object.values(opcoes)]) {
        const th = el('th', '', nome);
        th.scope = 'col';
        linha.append(th);
    }
    cabecalho.append(linha);
    const corpo = el('tbody');
    tabela.append(cabecalho, corpo);
    quadro.append(tabela);

    function marcar(linha, valor) {
        const periodo = linha.dataset.periodo;
        for (const dia of dias) delete mapa[dia + periodo];
        if (valor) mapa[periodo] = valor;
        else delete mapa[periodo];
        linha.querySelector('.grade-link-acao')?.remove();
        for (const botao of linha.querySelectorAll('[data-modo]')) {
            botao.setAttribute('aria-pressed', String(botao.dataset.modo === valor));
        }
    }

    for (const { periodo, inicio, fim } of periodos) {
        const tr = el('tr');
        tr.dataset.periodo = periodo;
        const faixa = `${hora(inicio)}–${hora(fim)}`;
        const rotulo = el('th');
        rotulo.scope = 'row';
        rotulo.append(el('small', '', periodo), faixa);
        tr.append(rotulo);
        const atual = mapa[periodo];
        if (atual === 'evitar' || dias.some((dia) => mapa[dia + periodo])) {
            const limpar = el('button', 'grade-link-acao', atual === 'evitar' ? 'Evitar · limpar' : 'Por dia · limpar');
            limpar.type = 'button';
            limpar.setAttribute('aria-label', `Limpar marcações antigas de ${periodo}`);
            limpar.onclick = () => marcar(tr);
            rotulo.append(limpar);
        }
        for (const [valor, nome] of Object.entries(opcoes)) {
            const td = el('td');
            const botao = el('button');
            botao.type = 'button';
            botao.dataset.modo = valor;
            botao.tabIndex = -1;
            botao.setAttribute('aria-label', `${nome}, ${periodo}, ${faixa}`);
            botao.setAttribute('aria-pressed', String(atual === valor));
            botao.onclick = () => marcar(tr, botao.getAttribute('aria-pressed') === 'true' ? undefined : valor);
            td.append(botao);
            tr.append(td);
        }
        corpo.append(tr);
    }

    let ativo = corpo.querySelector('[data-modo]');
    if (ativo) {
        ativo.tabIndex = 0;
        ativo.autofocus = true;
    }
    corpo.addEventListener('focusin', ({ target }) => {
        if (!target.dataset.modo || target === ativo) return;
        ativo.tabIndex = -1;
        ativo = target;
        ativo.tabIndex = 0;
    });
    corpo.addEventListener('keydown', (evento) => {
        const { target, key, altKey, ctrlKey, metaKey, shiftKey } = evento;
        if (!target.dataset.modo || altKey || ctrlKey || metaKey || shiftKey) return;
        let linha = target.closest('tr');
        let modo = target.dataset.modo;
        if (key === 'ArrowUp') linha = linha.previousElementSibling;
        else if (key === 'ArrowDown') linha = linha.nextElementSibling;
        else if (key === 'ArrowLeft') modo = 'bloquear';
        else if (key === 'ArrowRight') modo = 'preferir';
        else return;
        evento.preventDefault();
        linha?.querySelector(`[data-modo="${modo}"]`)?.focus();
    });

    const acoes = el('div', 'grade-acoes');
    const limpar = el('button', 'grade-link-acao', 'Limpar tudo');
    limpar.onclick = () => {
        mapa = {};
        for (const tr of corpo.children) marcar(tr);
    };
    const cancelar = el('button', 'grade-botao', 'Cancelar');
    cancelar.onclick = () => dialog.close();
    const aplicar = el('button', 'grade-botao grade-principal', 'Aplicar');
    aplicar.onclick = () => {
        dialog.close();
        salvar(Object.keys(mapa).length ? mapa : undefined);
    };
    limpar.type = cancelar.type = aplicar.type = 'button';
    acoes.append(limpar, cancelar, aplicar);
    dialog.append(titulo, instrucao, quadro, acoes);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}
