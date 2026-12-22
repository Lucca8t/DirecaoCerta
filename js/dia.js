(function () {
  const CHAVE_TRILHA = 'direcaoCerta_trilha';
  const CHAVE_RESPOSTA_INICIAL = 'direcaoCerta_respostaInicial';
  const CHAVE_DIA_ESCOLHIDO = 'direcaoCerta_diaEscolhido';

  const DIAS_SEMANA = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado'
  ];

  const config = window.SITE_CONFIG || {};
  const scriptUrl = (config.APPS_SCRIPT_URL || '').trim();
  const modoDemo = scriptUrl === '';

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  const avisoDemo = document.getElementById('aviso-demo');
  const avisoErro = document.getElementById('aviso-erro-dia');
  const avisoIndisponivel = document.getElementById('aviso-indisponivel');
  const btnConfirmarDia = document.getElementById('btn-confirmar-dia');
  const tituloDia = document.getElementById('titulo-dia');
  const subtituloDia = document.getElementById('subtitulo-dia');
  const btnNaoPosso = document.getElementById('btn-nao-posso');
  const subtituloNaoPosso = document.getElementById('subtitulo-nao-posso');

  let diaAtual = null;

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatarDataISO(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatarDataBR(d) {
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function proximoDiaUtilDemo() {
    const permitidos = Array.isArray(config.DIAS_ATENDIMENTO)
      ? config.DIAS_ATENDIMENTO
      : [1, 2, 3, 4, 5];

    const d = new Date();
    d.setHours(0, 0, 0, 0);
    // Avança pelo menos 1 dia para a demonstração
    d.setDate(d.getDate() + 1);

    for (let i = 0; i < 14; i++) {
      if (permitidos.includes(d.getDay())) {
        break;
      }
      d.setDate(d.getDate() + 1);
    }

    return {
      ok: true,
      ativo: true,
      dataISO: formatarDataISO(d),
      dataFormatada: formatarDataBR(d),
      diaSemana: DIAS_SEMANA[d.getDay()],
      mensagemPrincipal: config.DIA_UNICO_MENSAGEM_DEMO || 'Atendimento das 09h às 12h • Vagas limitadas',
      mensagemExtra: 'Toque para confirmar e preencher seus dados',
      whatsappNumero: config.WHATSAPP_NUMERO || ''
    };
  }

  function montarLinkWhatsApp(numero, texto) {
    const somenteDigitos = String(numero || '').replace(/\D/g, '');
    const msgCodificada = encodeURIComponent(texto);
    if (!somenteDigitos) {
      return 'https://wa.me/?text=' + msgCodificada;
    }
    return 'https://wa.me/' + somenteDigitos + '?text=' + msgCodificada;
  }

  function atualizarBotaoWhatsApp(labelDia, numeroPlanilha) {
    const numero = numeroPlanilha || config.WHATSAPP_NUMERO || '';
    const modelo =
      config.MENSAGEM_WHATSAPP_OUTRO_DIA ||
      'Olá! Não consigo comparecer no dia {DIA}. Podemos combinar outra data?';

    const textoMsg = labelDia
      ? modelo.replace('{DIA}', labelDia)
      : 'Olá! Gostaria de verificar a próxima data disponível para atendimento.';

    btnNaoPosso.setAttribute('href', montarLinkWhatsApp(numero, textoMsg));
    if (subtituloNaoPosso) {
      subtituloNaoPosso.textContent = labelDia
        ? 'Avisar no WhatsApp e combinar outra data'
        : 'Falar no WhatsApp para ver a próxima data';
    }
  }

  function registrarEscolhaDia(textoEscolha) {
    try {
      if (diaAtual && diaAtual.dataISO) {
        sessionStorage.setItem(CHAVE_DIA_ESCOLHIDO, JSON.stringify(diaAtual));
      }

      const bruto = sessionStorage.getItem(CHAVE_TRILHA);
      let trilha = bruto ? JSON.parse(bruto) : [];
      if (!Array.isArray(trilha)) trilha = [];

      trilha.push('Dia: ' + textoEscolha);
      sessionStorage.setItem(CHAVE_TRILHA, JSON.stringify(trilha));
      sessionStorage.setItem(CHAVE_RESPOSTA_INICIAL, trilha.join(' > '));
    } catch (err) {
      // Caso o navegador bloqueie sessionStorage, o link continua funcionando.
    }
  }

  function exibirDia(dados) {
    diaAtual = dados;

    if (!dados || !dados.ativo || !dados.dataFormatada) {
      btnConfirmarDia.hidden = true;
      if (avisoIndisponivel) {
        avisoIndisponivel.hidden = false;
      }
      atualizarBotaoWhatsApp('', dados && dados.whatsappNumero);
      return;
    }

    const labelDia = dados.diaSemana
      ? dados.dataFormatada + ' (' + dados.diaSemana + ')'
      : dados.dataFormatada;

    tituloDia.textContent = 'Confirmar ' + labelDia;

    const partesSubtitulo = [];
    if (dados.mensagemPrincipal) partesSubtitulo.push(dados.mensagemPrincipal);
    if (dados.mensagemExtra) partesSubtitulo.push(dados.mensagemExtra);
    subtituloDia.textContent =
      partesSubtitulo.length > 0
        ? partesSubtitulo.join(' • ')
        : 'Toque para confirmar e preencher seus dados';

    btnConfirmarDia.hidden = false;
    atualizarBotaoWhatsApp(labelDia, dados.whatsappNumero);
  }

  btnConfirmarDia.addEventListener('click', function () {
    if (!diaAtual) return;
    const label = diaAtual.diaSemana
      ? diaAtual.dataFormatada + ' (' + diaAtual.diaSemana + ')'
      : diaAtual.dataFormatada;
    registrarEscolhaDia(label);
  });

  async function carregarDiaUnico() {
    if (modoDemo) {
      if (avisoDemo) avisoDemo.hidden = false;
      exibirDia(proximoDiaUtilDemo());
      return;
    }

    tituloDia.textContent = 'Carregando data disponível...';
    subtituloDia.textContent = 'Aguarde um instante';
    atualizarBotaoWhatsApp('', config.WHATSAPP_NUMERO);

    try {
      const separador = scriptUrl.includes('?') ? '&' : '?';
      const url = scriptUrl + separador + 'action=dia';
      const resposta = await fetch(url, { method: 'GET' });
      if (!resposta.ok) {
        throw new Error('Erro HTTP ' + resposta.status);
      }
      const json = await resposta.json();
      if (!json.ok) {
        throw new Error(json.mensagem || 'Resposta inválida.');
      }
      exibirDia(json);
    } catch (err) {
      btnConfirmarDia.hidden = true;
      if (avisoErro) {
        avisoErro.textContent =
          'Não foi possível consultar a data disponível agora. Tente novamente ou chame no WhatsApp abaixo.';
        avisoErro.hidden = false;
      }
      atualizarBotaoWhatsApp('', config.WHATSAPP_NUMERO);
    }
  }

  carregarDiaUnico();
})();
