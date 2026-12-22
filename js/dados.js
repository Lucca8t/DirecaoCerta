(function () {
  const CHAVE_DADOS = 'direcaoCerta_dadosCliente';
  const CHAVE_RESPOSTA_INICIAL = 'direcaoCerta_respostaInicial';
  const CHAVE_TRILHA = 'direcaoCerta_trilha';
  const CHAVE_ORIGEM_DADOS = 'direcaoCerta_origemDados';
  const CHAVE_DIA_ESCOLHIDO = 'direcaoCerta_diaEscolhido';
  const CHAVE_CONFIRMACAO = 'direcaoCerta_confirmacao';
  const CHAVE_CATEGORIA = 'direcaoCerta_categoria';

  const config = window.SITE_CONFIG || {};
  const scriptUrl = (config.APPS_SCRIPT_URL || '').trim();
  const modoDemo = scriptUrl === '';

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  const form = document.getElementById('form-dados');
  if (!form) return;

  const erroEl = document.getElementById('mensagem-erro');
  const inputNome = document.getElementById('nome');
  const inputIdade = document.getElementById('idade');
  const inputCpf = document.getElementById('cpf');
  const inputEmail = document.getElementById('email');
  const inputWhatsapp = document.getElementById('whatsapp');
  const inputMunicipio = document.getElementById('municipioNascimento');
  const inputEndereco = document.getElementById('enderecoCnh');
  const radioSim = document.getElementById('primeira-vez-sim');
  const radioNao = document.getElementById('primeira-vez-nao');
  const btnEnviar = document.getElementById('btn-enviar-dados') || form.querySelector('button[type="submit"]');
  const resumoDiaBox = document.getElementById('resumo-dia-escolhido');
  const textoDiaEl = document.getElementById('texto-dia-escolhido');

  let diaEscolhido = null;
  try {
    const brutoDia = sessionStorage.getItem(CHAVE_DIA_ESCOLHIDO);
    if (brutoDia) {
      diaEscolhido = JSON.parse(brutoDia);
    }
  } catch (err) {
    diaEscolhido = null;
  }

  if (resumoDiaBox && textoDiaEl && diaEscolhido && diaEscolhido.dataFormatada) {
    textoDiaEl.textContent = diaEscolhido.diaSemana
      ? diaEscolhido.dataFormatada + ' (' + diaEscolhido.diaSemana + ')'
      : diaEscolhido.dataFormatada;
    resumoDiaBox.hidden = false;
  }

  function formatarCPF(valor) {
    const digitos = String(valor || '').replace(/\D/g, '').slice(0, 11);
    if (digitos.length <= 3) return digitos;
    if (digitos.length <= 6) return digitos.slice(0, 3) + '.' + digitos.slice(3);
    if (digitos.length <= 9) {
      return digitos.slice(0, 3) + '.' + digitos.slice(3, 6) + '.' + digitos.slice(6);
    }
    return (
      digitos.slice(0, 3) +
      '.' +
      digitos.slice(3, 6) +
      '.' +
      digitos.slice(6, 9) +
      '-' +
      digitos.slice(9)
    );
  }

  function validarCPF(cpfStr) {
    const digitos = String(cpfStr || '').replace(/\D/g, '');
    if (digitos.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(digitos)) return false;

    let soma = 0;
    for (let i = 0; i < 9; i++) {
      soma += Number(digitos.charAt(i)) * (10 - i);
    }
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== Number(digitos.charAt(9))) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) {
      soma += Number(digitos.charAt(i)) * (11 - i);
    }
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === Number(digitos.charAt(10));
  }

  function validarEmail(emailStr) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailStr);
  }

  function formatarWhatsApp(valor) {
    const digitos = String(valor || '').replace(/\D/g, '').slice(0, 11);
    if (digitos.length === 0) return '';
    if (digitos.length <= 2) return '(' + digitos;
    if (digitos.length <= 6) return '(' + digitos.slice(0, 2) + ') ' + digitos.slice(2);
    if (digitos.length <= 10) {
      return (
        '(' +
        digitos.slice(0, 2) +
        ') ' +
        digitos.slice(2, 6) +
        '-' +
        digitos.slice(6)
      );
    }
    return (
      '(' +
      digitos.slice(0, 2) +
      ') ' +
      digitos.slice(2, 7) +
      '-' +
      digitos.slice(7)
    );
  }

  function validarWhatsApp(valor) {
    const digitos = String(valor || '').replace(/\D/g, '');
    return digitos.length === 10 || digitos.length === 11;
  }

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

  if (inputCpf) {
    inputCpf.addEventListener('input', function () {
      inputCpf.value = formatarCPF(inputCpf.value);
    });
  }

  if (inputWhatsapp) {
    inputWhatsapp.addEventListener('input', function () {
      inputWhatsapp.value = formatarWhatsApp(inputWhatsapp.value);
    });
  }

  function carregarDadosSalvos() {
    try {
      const bruto = sessionStorage.getItem(CHAVE_DADOS);
      if (!bruto) return;

      const dados = JSON.parse(bruto);
      if (radioSim && dados.primeiraVez === 'Sim') radioSim.checked = true;
      if (radioNao && dados.primeiraVez === 'Não') radioNao.checked = true;
      if (inputNome && typeof dados.nome === 'string') inputNome.value = dados.nome;
      if (inputIdade && dados.idade !== undefined && dados.idade !== null && dados.idade !== '') {
        inputIdade.value = String(dados.idade);
      }
      if (inputCpf && typeof dados.cpf === 'string') {
        inputCpf.value = formatarCPF(dados.cpf);
      }
      if (inputEmail && typeof dados.email === 'string') {
        inputEmail.value = dados.email;
      }
      if (inputWhatsapp && typeof dados.whatsapp === 'string') {
        inputWhatsapp.value = formatarWhatsApp(dados.whatsapp);
      }
      if (inputMunicipio && typeof dados.municipioNascimento === 'string') {
        inputMunicipio.value = dados.municipioNascimento;
      }
      if (inputEndereco && typeof dados.enderecoCnh === 'string') {
        inputEndereco.value = dados.enderecoCnh;
      }
    } catch (err) {
      // Ignora erro de leitura
    }
  }

  function limparFluxoTemporario() {
    try {
      sessionStorage.removeItem(CHAVE_DADOS);
      sessionStorage.removeItem(CHAVE_RESPOSTA_INICIAL);
      sessionStorage.removeItem(CHAVE_TRILHA);
      sessionStorage.removeItem(CHAVE_ORIGEM_DADOS);
      sessionStorage.removeItem(CHAVE_DIA_ESCOLHIDO);
      sessionStorage.removeItem(CHAVE_CATEGORIA);
    } catch (err) {
      // Ignora erro caso storage esteja bloqueado
    }
  }

  carregarDadosSalvos();

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    limparErro();

    const temPrimeiraVez = Boolean(radioSim || radioNao);
    const opcaoSelecionada = form.querySelector('input[name="primeiraVez"]:checked');
    const primeiraVez = opcaoSelecionada ? opcaoSelecionada.value : '';
    const nome = inputNome ? inputNome.value.trim() : '';
    const idadeTexto = inputIdade ? inputIdade.value.trim() : '';
    const idadeNumero = idadeTexto ? Number(idadeTexto) : '';
    const cpfFormatado = inputCpf ? formatarCPF(inputCpf.value) : '';
    const email = inputEmail ? inputEmail.value.trim().toLowerCase() : '';
    const whatsappFormatado = inputWhatsapp ? formatarWhatsApp(inputWhatsapp.value) : '';
    const municipioNascimento = inputMunicipio ? inputMunicipio.value.trim() : '';
    const enderecoCnh = inputEndereco ? inputEndereco.value.trim() : '';

    if (temPrimeiraVez && primeiraVez !== 'Sim' && primeiraVez !== 'Não') {
      mostrarErro('Informe se é a sua primeira vez conosco.', radioSim);
      return;
    }

    if (inputNome && nome.length < 2) {
      mostrarErro('Digite seu nome completo (pelo menos 2 caracteres).', inputNome);
      return;
    }

    if (
      inputIdade &&
      (!idadeTexto || !Number.isInteger(idadeNumero) || idadeNumero < 1 || idadeNumero > 120)
    ) {
      mostrarErro('Digite uma idade válida (número inteiro entre 1 e 120).', inputIdade);
      return;
    }

    if (inputCpf && !validarCPF(cpfFormatado)) {
      mostrarErro('Digite um CPF válido no formato 000.000.000-00.', inputCpf);
      return;
    }

    if (inputEmail && !validarEmail(email)) {
      mostrarErro('Digite um e-mail válido (ex.: nome@email.com).', inputEmail);
      return;
    }

    if (inputWhatsapp && whatsappFormatado && !validarWhatsApp(whatsappFormatado)) {
      mostrarErro('Digite um número de WhatsApp válido com DDD ou deixe em branco.', inputWhatsapp);
      return;
    }

    if (inputMunicipio && municipioNascimento.length < 2) {
      mostrarErro('Informe o município de nascimento.', inputMunicipio);
      return;
    }

    if (inputEndereco && enderecoCnh.length < 5) {
      mostrarErro('Informe o endereço completo para entrega da CNH.', inputEndereco);
      return;
    }

    let respostaInicial = '';
    let categoria = '';
    try {
      respostaInicial = sessionStorage.getItem(CHAVE_RESPOSTA_INICIAL) || '';
      categoria = (sessionStorage.getItem(CHAVE_CATEGORIA) || '').trim();
    } catch (err) {
      respostaInicial = '';
      categoria = '';
    }

    const diaLabel =
      diaEscolhido && diaEscolhido.dataFormatada
        ? diaEscolhido.diaSemana
          ? diaEscolhido.dataFormatada + ' (' + diaEscolhido.diaSemana + ')'
          : diaEscolhido.dataFormatada
        : '';

    const resumoConfirmacao = {
      nome: nome,
      cpf: cpfFormatado,
      email: email,
      whatsapp: whatsappFormatado,
      municipioNascimento: municipioNascimento,
      enderecoCnh: enderecoCnh,
      categoria: categoria,
      diaLabel: diaLabel,
      whatsappNumero: (diaEscolhido && diaEscolhido.whatsappNumero) || config.WHATSAPP_NUMERO || '',
      simulado: modoDemo
    };

    if (modoDemo) {
      try {
        sessionStorage.setItem(CHAVE_CONFIRMACAO, JSON.stringify(resumoConfirmacao));
      } catch (err) {
        // Continua mesmo se storage estiver bloqueado
      }
      limparFluxoTemporario();
      window.location.href = 'Confirmacao.html';
      return;
    }

    const textoOriginal = btnEnviar ? btnEnviar.textContent : 'Confirmar agendamento';
    if (btnEnviar) {
      btnEnviar.disabled = true;
      btnEnviar.textContent = 'Confirmando...';
    }

    const payload = {
      modoDiaUnico: true,
      categoria: categoria,
      respostaInicial: respostaInicial,
      primeiraVez: primeiraVez,
      nome: nome,
      idade: idadeNumero,
      cpf: cpfFormatado,
      email: email,
      whatsapp: whatsappFormatado,
      municipioNascimento: municipioNascimento,
      enderecoCnh: enderecoCnh,
      data: (diaEscolhido && diaEscolhido.dataISO) || '',
      horario: ''
    };

    try {
      const resposta = await fetch(scriptUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(payload)
      });

      if (!resposta.ok) {
        throw new Error('Erro HTTP ' + resposta.status);
      }

      const json = await resposta.json();
      if (!json.ok) {
        mostrarErro(json.mensagem || 'Não foi possível concluir o agendamento. Tente novamente.', null);
        return;
      }

      if (json.dataFormatada && !resumoConfirmacao.diaLabel) {
        resumoConfirmacao.diaLabel = json.dataFormatada;
      }

      try {
        sessionStorage.setItem(CHAVE_CONFIRMACAO, JSON.stringify(resumoConfirmacao));
      } catch (err) {
        // Continua para a tela final
      }

      limparFluxoTemporario();
      window.location.href = 'Confirmacao.html';
    } catch (err) {
      mostrarErro('Erro de conexão ao enviar seus dados. Tente novamente em instantes.', null);
    } finally {
      if (btnEnviar) {
        btnEnviar.disabled = false;
        btnEnviar.textContent = textoOriginal;
      }
    }
  });
})();
