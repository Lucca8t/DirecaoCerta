(function () {
  const CHAVE_DADOS = 'direcaoCerta_dadosCliente';

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  const form = document.getElementById('form-dados');
  const erroEl = document.getElementById('mensagem-erro');
  const inputNome = document.getElementById('nome');
  const inputIdade = document.getElementById('idade');
  const radioSim = document.getElementById('primeira-vez-sim');
  const radioNao = document.getElementById('primeira-vez-nao');

  function mostrarErro(mensagem, elementoFoco) {
    erroEl.textContent = mensagem;
    erroEl.hidden = false;
    if (elementoFoco && typeof elementoFoco.focus === 'function') {
      elementoFoco.focus();
    }
  }

  function limparErro() {
    erroEl.textContent = '';
    erroEl.hidden = true;
  }

  // Pré-preenche o formulário caso a pessoa volte da página de agendamento
  function carregarDadosSalvos() {
    try {
      const bruto = sessionStorage.getItem(CHAVE_DADOS);
      if (!bruto) return;

      const dados = JSON.parse(bruto);
      if (dados.primeiraVez === 'Sim') radioSim.checked = true;
      if (dados.primeiraVez === 'Não') radioNao.checked = true;
      if (typeof dados.nome === 'string') inputNome.value = dados.nome;
      if (dados.idade !== undefined && dados.idade !== null) {
        inputIdade.value = String(dados.idade);
      }
    } catch (err) {
      // Ignora erro de leitura se o storage estiver vazio ou bloqueado
    }
  }

  carregarDadosSalvos();

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    limparErro();

    const opcaoSelecionada = form.querySelector('input[name="primeiraVez"]:checked');
    const primeiraVez = opcaoSelecionada ? opcaoSelecionada.value : '';
    const nome = inputNome.value.trim();
    const idadeTexto = inputIdade.value.trim();
    const idadeNumero = Number(idadeTexto);

    if (primeiraVez !== 'Sim' && primeiraVez !== 'Não') {
      mostrarErro('Informe se é a sua primeira vez conosco.', radioSim);
      return;
    }

    if (nome.length < 2) {
      mostrarErro('Digite seu nome completo (pelo menos 2 caracteres).', inputNome);
      return;
    }

    if (!idadeTexto || !Number.isInteger(idadeNumero) || idadeNumero < 1 || idadeNumero > 120) {
      mostrarErro('Digite uma idade válida (número inteiro entre 1 e 120).', inputIdade);
      return;
    }

    const dadosCliente = {
      primeiraVez: primeiraVez,
      nome: nome,
      idade: idadeNumero
    };

    try {
      sessionStorage.setItem(CHAVE_DADOS, JSON.stringify(dadosCliente));
      const origem = document.body.getAttribute('data-origem') || 'Renovacao.html';
      sessionStorage.setItem('direcaoCerta_origemDados', origem);
    } catch (err) {
      mostrarErro(
        'Não foi possível salvar suas informações temporariamente no navegador. Verifique se o armazenamento está habilitado e tente novamente.',
        null
      );
      return;
    }

    window.location.href = 'agendamento.html';
  });
})();
