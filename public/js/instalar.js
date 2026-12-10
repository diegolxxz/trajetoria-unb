(() => {
    const botaoInstalar = document.getElementById('btnInstalarApp');
    if (!botaoInstalar) return;
    const statusInstalacao = document.getElementById('statusInstalacao');
    const emModoApp = () =>
        (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
        navigator.standalone === true;
    if (emModoApp()) return;
    const suportaWebInstall = typeof Navigator !== 'undefined' && typeof Navigator.prototype?.install === 'function';
    let eventoInstalacao = null;
    if (suportaWebInstall) {
        botaoInstalar.hidden = false;
    }
    addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        eventoInstalacao = event;
        if (!suportaWebInstall && !emModoApp()) {
            botaoInstalar.hidden = false;
        }
    });
    addEventListener('appinstalled', () => {
        eventoInstalacao = null;
        botaoInstalar.hidden = true;
        if (statusInstalacao) statusInstalacao.textContent = 'Aplicativo instalado.';
    });
    botaoInstalar.addEventListener('click', async () => {
        if (botaoInstalar.getAttribute('aria-disabled') === 'true') return;
        botaoInstalar.setAttribute('aria-disabled', 'true');
        try {
            if (suportaWebInstall) {
                await navigator.install();
                if (statusInstalacao) statusInstalacao.textContent = 'Aplicativo instalado ou aberto.';
                botaoInstalar.hidden = true;
            } else if (eventoInstalacao) {
                const promptEvent = eventoInstalacao;
                eventoInstalacao = null;
                await promptEvent.prompt();
                const { outcome } = await promptEvent.userChoice;
                if (statusInstalacao) {
                    statusInstalacao.textContent =
                        outcome === 'accepted' ? 'Aplicativo instalado.' : 'Instalação cancelada.';
                }
                if (!eventoInstalacao) botaoInstalar.hidden = true;
            }
        } catch (erro) {
            if (erro?.name === 'AbortError') {
                if (statusInstalacao) statusInstalacao.textContent = 'Instalação cancelada.';
            } else if (statusInstalacao) {
                statusInstalacao.textContent = 'Não foi possível iniciar a instalação.';
            }
        } finally {
            botaoInstalar.removeAttribute('aria-disabled');
        }
    });
})();
