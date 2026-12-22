(function () {
  const CHAVE_TRILHA = 'direcaoCerta_trilha';
  const CHAVE_RESPOSTA_INICIAL = 'direcaoCerta_respostaInicial';
  const CHAVE_CATEGORIA = 'direcaoCerta_categoria';

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  function salvarPasso(pagina, escolha, reiniciar, categoria, limparCategoria) {
    try {
      if (reiniciar || limparCategoria) {
        sessionStorage.removeItem(CHAVE_CATEGORIA);
      }

      if (categoria) {
        sessionStorage.setItem(CHAVE_CATEGORIA, categoria);
      }

      let trilha = [];
      if (!reiniciar) {
        const bruto = sessionStorage.getItem(CHAVE_TRILHA);
        if (bruto) {
          trilha = JSON.parse(bruto);
          if (!Array.isArray(trilha)) trilha = [];
        }
      }

      // Se a pessoa voltou e mudou a resposta do mesmo passo, substitui em vez de duplicar
      const prefixo = pagina + ': ';
      const idxExistente = trilha.findIndex(function (item) {
        return typeof item === 'string' && item.indexOf(prefixo) === 0;
      });
      if (idxExistente !== -1) {
        trilha = trilha.slice(0, idxExistente);
      }

      trilha.push(prefixo + escolha);
      sessionStorage.setItem(CHAVE_TRILHA, JSON.stringify(trilha));
      sessionStorage.setItem(CHAVE_RESPOSTA_INICIAL, trilha.join(' > '));
    } catch (err) {
      // Se o navegador bloquear sessionStorage, a navegação continua normalmente.
    }
  }

  const botoes = document.querySelectorAll('[data-passo][data-escolha]');
  botoes.forEach(function (el) {
    el.addEventListener('click', function () {
      const pagina = el.getAttribute('data-passo') || '';
      const escolha = el.getAttribute('data-escolha') || '';
      const reiniciar = el.getAttribute('data-reiniciar') === 'true';
      const categoria = (el.getAttribute('data-categoria') || '').trim();
      const limparCategoria = el.getAttribute('data-limpar-categoria') === 'true';
      salvarPasso(pagina, escolha, reiniciar, categoria, limparCategoria);
    });
  });
})();
