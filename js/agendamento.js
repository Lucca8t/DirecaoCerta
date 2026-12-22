(function () {
  const CHAVE_DADOS = 'direcaoCerta_dadosCliente';
  const CHAVE_RESPOSTA_INICIAL = 'direcaoCerta_respostaInicial';
  const CHAVE_TRILHA = 'direcaoCerta_trilha';
  const CHAVE_ORIGEM_DADOS = 'direcaoCerta_origemDados';
  const CHAVE_DIA_ESCOLHIDO = 'direcaoCerta_diaEscolhido';

  const config = window.SITE_CONFIG || {
    APPS_SCRIPT_URL: '',
    DIAS_ATENDIMENTO: [1, 2, 3, 4, 5],
    HORA_INICIO: 9,
    HORA_FIM: 18,
    INTERVALO_ALMOCO: { inicio: 12, fim: 13 },
    DURACAO_MINUTOS: 30,
    DIAS_MAXIMO_ANTECEDENCIA: 60
  };

  const scriptUrl = (config.APPS_SCRIPT_URL || '').trim();
  const modoDemo = scriptUrl === '';

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  const avisoSemDados = document.getElementById('aviso-sem-dados');
  const avisoDemo = document.getElementById('aviso-demo');
  const resumoCliente = document.getElementById('resumo-cliente');
  const resumoTexto = document.getElementById('resumo-texto');
  const erroEl = document.getElementById('mensagem-erro');
  const form = document.getElementById('form-agendamento');
  const atalhosDatas = document.getElementById('atalhos-datas');
  const inputData = document.getElementById('data-agendamento');
  const statusHorarios = document.getElementById('status-horarios');
  const listaHorarios = document.getElementById('lista-horarios');
  const selecaoAtual = document.getElementById('selecao-atual');
  const btnConfirmar = document.getElementById('btn-confirmar');
  const telaConfirmacao = document.getElementById('tela-confirmacao');
  const tituloConfirmacao = document.getElementById('titulo-confirmacao');
  const textoConfirmacao = document.getElementById('texto-confirmacao');
  const resumoConfirmacao = document.getElementById('resumo-confirmacao');

  let dadosCliente = null;
  let respostaInicial = 'Sim';
  let horarioSelecionado = '';

  function mostrarErro(mensagem) {
    erroEl.textContent = mensagem;
    erroEl.hidden = false;
  }

  function limparErro() {
    erroEl.textContent = '';
    erroEl.hidden = true;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatarDataISO(dataObj) {
    return dataObj.getFullYear() + '-' + pad2(dataObj.getMonth() + 1) + '-' + pad2(dataObj.getDate());
  }

  function criarDataLocal(dataStr) {
    const partes = dataStr.split('-').map(Number);
    if (partes.length !== 3 || partes.some(isNaN)) return null;
    return new Date(partes[0], partes[1] - 1, partes[2]);
  }

  function formatarDataBR(dataStr) {
    const partes = dataStr.split('-');
    if (partes.length !== 3) return dataStr;
    return partes[2] + '/' + partes[1] + '/' + partes[0];
  }

  function lerDadosSessao() {
    try {
      const resp = sessionStorage.getItem(CHAVE_RESPOSTA_INICIAL);
      if (resp) respostaInicial = resp;

      const bruto = sessionStorage.getItem(CHAVE_DADOS);
      if (!bruto) return null;

      const parsed = JSON.parse(bruto);
      if (!parsed || !parsed.nome) {
        return null;
      }
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function limparDadosSessao() {
    try {
      sessionStorage.removeItem(CHAVE_DADOS);
      sessionStorage.removeItem(CHAVE_RESPOSTA_INICIAL);
      sessionStorage.removeItem(CHAVE_TRILHA);
      sessionStorage.removeItem(CHAVE_ORIGEM_DADOS);
      sessionStorage.removeItem(CHAVE_DIA_ESCOLHIDO);
    } catch (err) {
      // Ignora erro caso storage esteja bloqueado
    }
  }

  function configurarLimitesData() {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const dataMax = new Date(hoje.getTime());
    dataMax.setDate(dataMax.getDate() + (config.DIAS_MAXIMO_ANTECEDENCIA || 60));

    inputData.min = formatarDataISO(hoje);
    inputData.max = formatarDataISO(dataMax);
  }

  function gerarHorariosDemo(dataStr) {
    const horarios = [];
    const inicioMin = config.HORA_INICIO * 60;
    const fimMin = config.HORA_FIM * 60;
    const duracao = config.DURACAO_MINUTOS;
    const pausa = config.INTERVALO_ALMOCO;

    const agora = new Date();
    const hojeStr = formatarDataISO(agora);
    const minutosAgora = agora.getHours() * 60 + agora.getMinutes();

    for (let min = inicioMin; min + duracao <= fimMin; min += duracao) {
      const fimSlot = min + duracao;

      if (pausa) {
        const pausaInicio = pausa.inicio * 60;
        const pausaFim = pausa.fim * 60;
        if (min < pausaFim && fimSlot > pausaInicio) {
          continue;
        }
      }

      if (dataStr === hojeStr && min <= minutosAgora) {
        continue;
      }

      const h = Math.floor(min / 60);
      const m = min % 60;
      horarios.push(pad2(h) + ':' + pad2(m));
    }

    return horarios;
  }

  const DIAS_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  function gerarProximasDatasUteis(quantidade) {
    const datas = [];
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const limite = config.DIAS_MAXIMO_ANTECEDENCIA || 60;
    const hojeISO = formatarDataISO(hoje);

    const amanha = new Date(hoje.getTime());
    amanha.setDate(amanha.getDate() + 1);
    const amanhaISO = formatarDataISO(amanha);

    for (let offset = 0; offset <= limite && datas.length < quantidade; offset++) {
      const d = new Date(hoje.getTime());
      d.setDate(d.getDate() + offset);

      if (!config.DIAS_ATENDIMENTO.includes(d.getDay())) {
        continue;
      }

      const iso = formatarDataISO(d);
      let rotuloSemana = DIAS_SEMANA_CURTO[d.getDay()];
      if (iso === hojeISO) rotuloSemana = 'Hoje';
      else if (iso === amanhaISO) rotuloSemana = 'Amanhã';

      datas.push({
        iso: iso,
        semana: rotuloSemana,
        diaMes: pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1)
      });
    }

    return datas;
  }

  function sincronizarAtalhosData(dataStr) {
    if (!atalhosDatas) return;
    const botoes = atalhosDatas.querySelectorAll('.btn-data-rapida');
    botoes.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.iso === dataStr ? 'true' : 'false');
    });
  }

  function renderizarAtalhosDatas(proximasDatas) {
    if (!atalhosDatas) return;
    atalhosDatas.innerHTML = '';

    proximasDatas.forEach(function (item) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-data-rapida';
      btn.dataset.iso = item.iso;
      btn.setAttribute('aria-pressed', 'false');

      const spanSemana = document.createElement('span');
      spanSemana.className = 'data-semana';
      spanSemana.textContent = item.semana;

      const spanDia = document.createElement('span');
      spanDia.className = 'data-dia';
      spanDia.textContent = item.diaMes;

      btn.appendChild(spanSemana);
      btn.appendChild(spanDia);

      btn.addEventListener('click', function () {
        inputData.value = item.iso;
        sincronizarAtalhosData(item.iso);
        carregarHorariosParaData(item.iso);
      });

      atalhosDatas.appendChild(btn);
    });
  }

  function atualizarResumoSelecao() {
    if (!selecaoAtual) return;
    if (inputData.value && horarioSelecionado) {
      selecaoAtual.textContent =
        'Selecionado: ' + formatarDataBR(inputData.value) + ' às ' + horarioSelecionado;
      selecaoAtual.hidden = false;
    } else {
      selecaoAtual.textContent = '';
      selecaoAtual.hidden = true;
    }
  }

  function atualizarBotaoConfirmar() {
    btnConfirmar.disabled = !(inputData.value && horarioSelecionado);
    atualizarResumoSelecao();
  }

  function limparHorarios() {
    horarioSelecionado = '';
    listaHorarios.innerHTML = '';
    atualizarBotaoConfirmar();
  }

  function renderizarHorarios(horarios) {
    limparHorarios();

    if (!horarios || horarios.length === 0) {
      statusHorarios.textContent = 'Não há horários disponíveis para esta data. Escolha outro dia.';
      return;
    }

    statusHorarios.textContent = 'Selecione um dos horários disponíveis abaixo:';

    horarios.forEach(function (hora) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-horario';
      btn.textContent = hora;
      btn.setAttribute('aria-pressed', 'false');

      btn.addEventListener('click', function () {
        const todos = listaHorarios.querySelectorAll('.btn-horario');
        todos.forEach(function (outro) {
          outro.setAttribute('aria-pressed', 'false');
        });
        btn.setAttribute('aria-pressed', 'true');
        horarioSelecionado = hora;
        limparErro();
        atualizarBotaoConfirmar();
      });

      listaHorarios.appendChild(btn);
    });
  }

  async function carregarHorariosParaData(dataStr) {
    limparErro();
    limparHorarios();

    if (!dataStr) {
      statusHorarios.textContent = 'Selecione uma data acima para ver os horários disponíveis.';
      return;
    }

    const dataObj = criarDataLocal(dataStr);
    if (!dataObj) {
      statusHorarios.textContent = 'Data inválida. Escolha outra data.';
      return;
    }

    const diaSemana = dataObj.getDay();
    if (!config.DIAS_ATENDIMENTO.includes(diaSemana)) {
      statusHorarios.textContent = 'Não atendemos neste dia da semana. Escolha outra data.';
      return;
    }

    if (modoDemo) {
      renderizarHorarios(gerarHorariosDemo(dataStr));
      return;
    }

    statusHorarios.textContent = 'Consultando horários disponíveis...';

    try {
      const separador = scriptUrl.includes('?') ? '&' : '?';
      const urlConsulta = scriptUrl + separador + 'action=horarios&data=' + encodeURIComponent(dataStr);
      const resposta = await fetch(urlConsulta, { method: 'GET' });

      if (!resposta.ok) {
        throw new Error('Falha ao consultar horários.');
      }

      const json = await resposta.json();
      if (!json.ok) {
        statusHorarios.textContent = json.mensagem || 'Não foi possível carregar os horários.';
        return;
      }

      renderizarHorarios(json.horariosDisponiveis || []);
    } catch (err) {
      statusHorarios.textContent = 'Erro ao consultar horários disponíveis.';
      mostrarErro('Não foi possível conectar à agenda agora. Tente novamente em instantes.');
    }
  }

  function mostrarTelaConfirmacao(dataStr, horario, simulado) {
    form.hidden = true;
    resumoCliente.hidden = true;
    limparErro();

    tituloConfirmacao.textContent = simulado
      ? 'Simulação de agendamento concluída!'
      : 'Agendamento confirmado!';

    textoConfirmacao.textContent = simulado
      ? 'Como o site está em modo demonstração, este agendamento NÃO foi salvo na planilha nem no Google Calendário.'
      : 'Seu horário foi reservado com sucesso na agenda da empresa.';

    resumoConfirmacao.innerHTML = '';

    const linhas = [['Nome', dadosCliente.nome]];

    if (dadosCliente.cpf) linhas.push(['CPF', dadosCliente.cpf]);
    if (dadosCliente.email) linhas.push(['E-mail', dadosCliente.email]);
    if (dadosCliente.primeiraVez) linhas.push(['Primeira vez', dadosCliente.primeiraVez]);
    if (dadosCliente.idade) linhas.push(['Idade', dadosCliente.idade + ' anos']);
    linhas.push(['Data', formatarDataBR(dataStr)]);
    linhas.push(['Horário', horario]);

    linhas.forEach(function (par) {
      const p = document.createElement('p');
      p.style.margin = '0.15rem 0';
      const strong = document.createElement('strong');
      strong.textContent = par[0] + ': ';
      p.appendChild(strong);
      p.appendChild(document.createTextNode(String(par[1])));
      resumoConfirmacao.appendChild(p);
    });

    telaConfirmacao.hidden = false;
    limparDadosSessao();
  }

  // Inicialização
  dadosCliente = lerDadosSessao();

  if (!dadosCliente) {
    avisoSemDados.hidden = false;
    return;
  }

  if (modoDemo) {
    avisoDemo.hidden = false;
  }

  try {
    const origem = sessionStorage.getItem(CHAVE_ORIGEM_DADOS);
    if (origem === 'Dados.html' || origem === 'Renovacao.html' || origem === 'Primeira.html') {
      const linkEtapa = document.getElementById('link-etapa-dados');
      const linkAlterar = document.getElementById('link-alterar-dados');
      const linkVoltar = document.getElementById('link-voltar-dados');
      if (linkEtapa) linkEtapa.setAttribute('href', origem);
      if (linkAlterar) linkAlterar.setAttribute('href', origem);
      if (linkVoltar) linkVoltar.setAttribute('href', origem);
    }
  } catch (err) {
    // Ignora erro caso storage esteja bloqueado
  }

  const partesResumo = [dadosCliente.nome];
  if (dadosCliente.cpf) partesResumo.push('CPF: ' + dadosCliente.cpf);
  if (dadosCliente.email) partesResumo.push(dadosCliente.email);
  if (dadosCliente.idade) partesResumo.push(dadosCliente.idade + ' anos');
  if (dadosCliente.primeiraVez) partesResumo.push('Primeira vez: ' + dadosCliente.primeiraVez);
  resumoTexto.textContent = partesResumo.join(' • ');
  resumoCliente.hidden = false;

  configurarLimitesData();
  const proximasDatas = gerarProximasDatasUteis(6);
  renderizarAtalhosDatas(proximasDatas);
  form.hidden = false;

  inputData.addEventListener('change', function () {
    sincronizarAtalhosData(inputData.value);
    carregarHorariosParaData(inputData.value);
  });

  // Se o cliente confirmou um dia único em Dia.html, já pré-seleciona esse dia automaticamente
  let dataInicial = proximasDatas.length > 0 ? proximasDatas[0].iso : '';
  try {
    const brutoDia = sessionStorage.getItem(CHAVE_DIA_ESCOLHIDO);
    if (brutoDia) {
      const diaSalvo = JSON.parse(brutoDia);
      if (diaSalvo && typeof diaSalvo.dataISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(diaSalvo.dataISO)) {
        dataInicial = diaSalvo.dataISO;
      }
    }
  } catch (err) {
    // Ignora erro caso storage esteja bloqueado
  }

  if (dataInicial) {
    inputData.value = dataInicial;
    sincronizarAtalhosData(dataInicial);
    carregarHorariosParaData(dataInicial);
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    limparErro();

    const dataStr = inputData.value;
    if (!dataStr) {
      mostrarErro('Selecione uma data para o agendamento.');
      inputData.focus();
      return;
    }

    if (!horarioSelecionado) {
      mostrarErro('Escolha um horário disponível antes de confirmar.');
      return;
    }

    if (modoDemo) {
      mostrarTelaConfirmacao(dataStr, horarioSelecionado, true);
      return;
    }

    const textoOriginal = btnConfirmar.textContent;
    btnConfirmar.disabled = true;
    btnConfirmar.textContent = 'Confirmando...';

    const payload = {
      respostaInicial: respostaInicial,
      primeiraVez: dadosCliente.primeiraVez,
      nome: dadosCliente.nome,
      idade: dadosCliente.idade,
      cpf: dadosCliente.cpf || '',
      email: dadosCliente.email || '',
      data: dataStr,
      horario: horarioSelecionado
    };

    try {
      // Usa text/plain para evitar preflight CORS no Google Apps Script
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
      if (json.ok) {
        mostrarTelaConfirmacao(dataStr, horarioSelecionado, false);
        return;
      }

      mostrarErro(json.mensagem || 'Não foi possível concluir o agendamento. Tente novamente.');
      if (json.codigo === 'HORARIO_OCUPADO') {
        await carregarHorariosParaData(dataStr);
      }
    } catch (err) {
      mostrarErro('Erro de conexão ao enviar o agendamento. Tente novamente em instantes.');
    } finally {
      btnConfirmar.textContent = textoOriginal;
      atualizarBotaoConfirmar();
    }
  });
})();
