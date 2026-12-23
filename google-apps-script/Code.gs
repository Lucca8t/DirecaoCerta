/**
 * Google Apps Script — Integração do Site com Google Sheets e Google Calendário
 *
 * COMO USAR (na conta Google da empresa):
 * 1. Crie uma Planilha no Google Sheets (ex.: "Agendamentos - Clinica Direção Certa").
 * 2. No menu da planilha, clique em: Extensões > Apps Script.
 * 3. Apague o código que vier lá e cole TODO este arquivo.
 * 4. Ajuste o objeto CONFIG abaixo (se quiser mudar dias, horários ou duração).
 * 5. Salve e rode a função testarPermissoes() uma vez para autorizar Planilha e Calendário.
 * 6. Clique em Implantar > Nova implantação > App da Web:
 *    - Executar como: Eu
 *    - Quem pode acessar: Qualquer pessoa
 * 7. Copie a URL gerada (termina com /exec) e cole em js/config.js no site.
 */

const CONFIG = {
  // Nome da aba criada automaticamente na planilha para os agendamentos
  SHEET_NAME: 'Agendamentos',

  // Nome da aba criada automaticamente para definir o ÚNICO dia disponível por vez
  SHEET_CONFIG_DIA: 'ConfigDia',

  // Use 'primary' para o Google Calendário principal da conta da empresa,
  // ou cole o ID de uma agenda secundária específica.
  CALENDAR_ID: 'primary',

  // Fuso horário usado para gerar os horários e criar os eventos
  TIMEZONE: 'America/Sao_Paulo',

  // Dias da semana atendidos: 0 = domingo, 1 = segunda ... 6 = sábado
  DIAS_ATENDIMENTO: [1, 2, 3, 4, 5],

  // Horários de atendimento (formato 24h)
  HORA_INICIO: 9,
  HORA_FIM: 18,

  // Pausa de almoço (use null se não houver pausa)
  INTERVALO_ALMOCO: { inicio: 12, fim: 13 },

  // Duração de cada agendamento, em minutos
  DURACAO_MINUTOS: 30,

  // Prefixo do título do evento criado no Google Calendário
  TITULO_EVENTO_PREFIXO: 'Agendamento - ',

  // Nome da empresa usado no e-mail automático de confirmação
  NOME_EMPRESA: 'Clinica Direção Certa',

  // Se true, envia automaticamente um e-mail de confirmação para o cliente (grátis pelo Gmail)
  ENVIAR_EMAIL_CONFIRMACAO: true,

  // Limites diários padrão (usados se as colunas F e G da aba ConfigDia estiverem vazias)
  LIMITES_PADRAO: {
    // Regra inicial:
    //   primeira + profissional < limitePrimeiraEProfissional
    //   primeira + profissional + pessoal < limiteTotal
    limitePrimeiraEProfissional: 10,
    limiteTotal: 20
  }
};

const CABECALHO_PLANILHA = [
  'Data/Hora do Registro',
  'Resposta Inicial',
  'Categoria',
  'Primeira Vez',
  'Nome',
  'Idade',
  'CPF',
  'E-mail',
  'WhatsApp',
  'Município de Nascimento',
  'Endereço para Entrega da CNH',
  'Data Agendada',
  'Horário Agendado',
  'Confirmar no WhatsApp (1 clique)',
  'ID do Evento'
];

const CABECALHO_CONFIG_DIA = [
  'Data disponível (DD/MM/AAAA)',
  'Mensagem principal',
  'Mensagem extra',
  'WhatsApp da empresa (55DDDNUMERO)',
  'Ativo (Sim ou Não)',
  'Limite Primeira + Profissional',
  'Limite Total (Todas)'
];

const NOMES_DIAS_SEMANA = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado'
];

/**
 * Endpoint GET:
 * - ?action=dia      -> devolve o ÚNICO dia disponível configurado na aba ConfigDia.
 * - ?action=horarios -> devolve APENAS a lista de horários livres de uma data.
 * Nunca expõe nomes de clientes, títulos de eventos ou linhas da aba Agendamentos.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || '';

    if (action === 'dia') {
      const configDia = lerConfigDia();
      if (!configDia.ativo || !configDia.dataFormatada) {
        return responderJSON(configDia);
      }

      const categoriaParam = normalizarCategoria(params.categoria || '', '');
      const contagem = contarAgendamentosDoDia(configDia.dataFormatada);
      const avaliacao = avaliarRegrasDeVagas(contagem, configDia.limites, categoriaParam);

      configDia.podeAgendar = avaliacao.podeAgendar;
      configDia.classesPermitidas = avaliacao.classesPermitidas;
      configDia.vagasRestantes = avaliacao.vagasRestantes;
      configDia.motivoIndisponivel = avaliacao.motivoIndisponivel;
      return responderJSON(configDia);
    }

    if (action !== 'horarios') {
      return responderJSON({ ok: true, mensagem: 'API de agendamento ativa.' });
    }

    const dataStr = String(params.data || '').trim();
    if (!validarDataStr(dataStr)) {
      return responderJSON({ ok: false, mensagem: 'Data inválida. Use o formato AAAA-MM-DD.' });
    }

    const hojeStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
    if (dataStr < hojeStr) {
      return responderJSON({ ok: true, data: dataStr, horariosDisponiveis: [] });
    }

    const diaSemana = obterDiaSemana(dataStr);
    if (CONFIG.DIAS_ATENDIMENTO.indexOf(diaSemana) === -1) {
      return responderJSON({ ok: true, data: dataStr, horariosDisponiveis: [] });
    }

    const horariosDisponiveis = buscarHorariosLivres(dataStr);
    return responderJSON({
      ok: true,
      data: dataStr,
      horariosDisponiveis: horariosDisponiveis
    });
  } catch (err) {
    return responderJSON({ ok: false, mensagem: 'Erro ao consultar horários.' });
  }
}

/**
 * Endpoint POST: valida os dados, evita agendamento duplo com LockService,
 * cria o evento no Google Calendário e registra o cliente na Planilha.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  let lockAdquirido = false;

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return responderJSON({ ok: false, mensagem: 'Requisição vazia.' });
    }

    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return responderJSON({ ok: false, mensagem: 'Dados enviados em formato inválido.' });
    }

    const respostaInicial = limparTexto(payload.respostaInicial || '', 300);
    const categoria = normalizarCategoria(payload.categoria || '', respostaInicial);
    const categoriaRotulo = obterRotuloCategoria(categoria);
    const primeiraVez = limparTexto(payload.primeiraVez || '', 10);
    const nome = limparTexto(payload.nome || '', 120);
    const temIdade = payload.idade !== '' && payload.idade !== null && payload.idade !== undefined;
    const idade = temIdade ? Number(payload.idade) : '';
    const cpf = limparTexto(payload.cpf || '', 14);
    const email = limparTexto(payload.email || '', 160).toLowerCase();
    const whatsapp = limparTexto(payload.whatsapp || '', 20);
    const whatsappDigitos = whatsapp.replace(/\D/g, '');
    const municipioNascimento = limparTexto(payload.municipioNascimento || '', 120);
    const enderecoCnh = limparTexto(payload.enderecoCnh || '', 240);
    const dataStr = String(payload.data || '').trim();
    const horarioStr = String(payload.horario || '').trim();

    if (primeiraVez && primeiraVez !== 'Sim' && primeiraVez !== 'Não') {
      return responderJSON({ ok: false, mensagem: 'Valor inválido para primeira vez (Sim ou Não).' });
    }

    if (nome.length < 2) {
      return responderJSON({ ok: false, mensagem: 'Nome inválido.' });
    }

    if (temIdade && (!Number.isInteger(idade) || idade < 1 || idade > 120)) {
      return responderJSON({ ok: false, mensagem: 'Idade inválida.' });
    }

    if (cpf && cpf.replace(/\D/g, '').length !== 11) {
      return responderJSON({ ok: false, mensagem: 'CPF inválido.' });
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return responderJSON({ ok: false, mensagem: 'E-mail inválido.' });
    }

    if (whatsapp && whatsappDigitos.length !== 10 && whatsappDigitos.length !== 11) {
      return responderJSON({ ok: false, mensagem: 'WhatsApp inválido.' });
    }

    const modoDiaUnico = Boolean(payload.modoDiaUnico) || !horarioStr;

    if (modoDiaUnico) {
      const configDia = lerConfigDia();
      const dataFinalISO = validarDataStr(dataStr) ? dataStr : configDia.dataISO || '';
      if (!dataFinalISO) {
        return responderJSON({ ok: false, mensagem: 'Não há data disponível configurada no momento.' });
      }

      const dataBR = formatarDataBR(dataFinalISO);
      const dataDiaObj = criarDataHoraNoFuso(dataFinalISO, '12:00');
      const tituloDiaUnico =
        'Agendamento' + (categoriaRotulo ? ' [' + categoriaRotulo + ']' : '') + ' - ' + nome;
      const descricaoDiaUnico = [
        'Agendamento feito pelo site (Dia único).',
        categoriaRotulo ? 'Categoria: ' + categoriaRotulo : '',
        'Nome: ' + nome,
        'CPF: ' + (cpf || '-'),
        'E-mail: ' + (email || '-'),
        'WhatsApp: ' + (whatsapp || '-'),
        'Município de nascimento: ' + (municipioNascimento || '-'),
        'Endereço para entrega da CNH: ' + (enderecoCnh || '-'),
        'Trilha / Respostas: ' + (respostaInicial || '-')
      ]
        .filter(function (linha) {
          return linha !== '';
        })
        .join('\n');

      lock.waitLock(10000);
      lockAdquirido = true;

      // Recheca as regras de vagas DENTRO do lock para evitar ultrapassar o limite
      const contagemAtual = contarAgendamentosDoDia(dataBR);
      const avaliacaoVagas = avaliarRegrasDeVagas(contagemAtual, configDia.limites, categoria);
      if (!avaliacaoVagas.podeAgendar) {
        return responderJSON({
          ok: false,
          codigo: 'SEM_VAGAS',
          mensagem: avaliacaoVagas.motivoIndisponivel || 'Não há mais vagas disponíveis para esta data.'
        });
      }

      const calendarioDia = obterCalendario();
      const eventoDia = calendarioDia.createAllDayEvent(tituloDiaUnico, dataDiaObj, {
        description: descricaoDiaUnico
      });

      const abaDia = obterOuCriarAba();
      const agoraFmt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
      const infoHorario = configDia.mensagemPrincipal || 'Dia único';
      const linkConfirmacaoWA = gerarLinkWhatsAppCliente(
        whatsappDigitos,
        nome,
        dataBR,
        infoHorario
      );

      abaDia.appendRow([
        agoraFmt,
        sanitizarCelula(respostaInicial),
        sanitizarCelula(categoriaRotulo || categoria),
        sanitizarCelula(primeiraVez),
        sanitizarCelula(nome),
        idade,
        sanitizarCelula(cpf),
        sanitizarCelula(email),
        sanitizarCelula(whatsapp),
        sanitizarCelula(municipioNascimento),
        sanitizarCelula(enderecoCnh),
        dataBR,
        sanitizarCelula(infoHorario),
        linkConfirmacaoWA,
        eventoDia.getId()
      ]);

      enviarEmailConfirmacaoSeAtivo(email, nome, dataBR, infoHorario);

      return responderJSON({
        ok: true,
        mensagem: 'Agendamento confirmado com sucesso!',
        data: dataFinalISO,
        dataFormatada: dataBR
      });
    }

    if (!validarDataStr(dataStr) || !validarHorarioStr(horarioStr)) {
      return responderJSON({ ok: false, mensagem: 'Data ou horário em formato inválido.' });
    }

    const slotsDoDia = gerarTodosOsHorariosDoDia(dataStr);
    if (slotsDoDia.indexOf(horarioStr) === -1) {
      return responderJSON({ ok: false, mensagem: 'Horário fora do período de atendimento.' });
    }

    const slotInicio = criarDataHoraNoFuso(dataStr, horarioStr);
    const slotFim = new Date(slotInicio.getTime() + CONFIG.DURACAO_MINUTOS * 60 * 1000);

    if (slotInicio.getTime() <= Date.now()) {
      return responderJSON({
        ok: false,
        codigo: 'HORARIO_OCUPADO',
        mensagem: 'Esse horário já passou. Por favor, escolha outro.'
      });
    }

    // Trava para evitar que duas pessoas reservem o mesmo horário ao mesmo tempo
    lock.waitLock(10000);
    lockAdquirido = true;

    const calendario = obterCalendario();
    const conflitos = calendario.getEvents(slotInicio, slotFim);
    if (conflitos.length > 0) {
      return responderJSON({
        ok: false,
        codigo: 'HORARIO_OCUPADO',
        mensagem: 'Esse horário acabou de ser ocupado. Por favor, escolha outro.'
      });
    }

    const tituloEvento = CONFIG.TITULO_EVENTO_PREFIXO + nome;
    const descricaoEvento = [
      'Agendamento feito pelo site.',
      'Nome: ' + nome,
      'Idade: ' + idade,
      'CPF: ' + (cpf || '-'),
      'E-mail: ' + (email || '-'),
      'WhatsApp: ' + (whatsapp || '-'),
      'Município de nascimento: ' + (municipioNascimento || '-'),
      'Endereço para entrega da CNH: ' + (enderecoCnh || '-'),
      'Primeira vez: ' + primeiraVez,
      'Trilha / Respostas: ' + (respostaInicial || '-')
    ].join('\n');

    const evento = calendario.createEvent(tituloEvento, slotInicio, slotFim, {
      description: descricaoEvento
    });

    const aba = obterOuCriarAba();
    const agoraFormatado = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
    const linkConfirmacaoWA = gerarLinkWhatsAppCliente(
      whatsappDigitos,
      nome,
      formatarDataBR(dataStr),
      horarioStr
    );

    aba.appendRow([
      agoraFormatado,
      sanitizarCelula(respostaInicial),
      sanitizarCelula(categoriaRotulo || categoria),
      sanitizarCelula(primeiraVez),
      sanitizarCelula(nome),
      idade,
      sanitizarCelula(cpf),
      sanitizarCelula(email),
      sanitizarCelula(whatsapp),
      sanitizarCelula(municipioNascimento),
      sanitizarCelula(enderecoCnh),
      formatarDataBR(dataStr),
      horarioStr,
      linkConfirmacaoWA,
      evento.getId()
    ]);

    return responderJSON({
      ok: true,
      mensagem: 'Agendamento confirmado com sucesso!',
      data: dataStr,
      horario: horarioStr
    });
  } catch (err) {
    return responderJSON({
      ok: false,
      mensagem: 'Não foi possível concluir o agendamento agora. Tente novamente.'
    });
  } finally {
    if (lockAdquirido) {
      lock.releaseLock();
    }
  }
}

/**
 * Rode esta função uma vez pelo editor do Apps Script para conceder
 * as permissões de acesso à Planilha e ao Google Calendário.
 */
function testarPermissoes() {
  const aba = obterOuCriarAba();
  const abaConfig = obterOuCriarAbaConfigDia();
  const calendario = obterCalendario();
  Logger.log('Planilha OK: ' + aba.getName());
  Logger.log('ConfigDia OK: ' + abaConfig.getName());
  Logger.log('Calendário OK: ' + calendario.getName());
}

function gerarLinkWhatsAppCliente(digitos, nome, dataBR, infoHorario) {
  if (!digitos || (digitos.length !== 10 && digitos.length !== 11)) {
    return '';
  }
  const numeroCompleto = digitos.indexOf('55') === 0 ? digitos : '55' + digitos;
  const empresa = CONFIG.NOME_EMPRESA || 'nossa clínica';
  const partes = [
    'Olá, ' + nome + '!',
    'Seu agendamento na ' + empresa + ' foi confirmado para o dia ' + dataBR + '.'
  ];
  if (infoHorario) {
    partes.push(infoHorario + '.');
  }
  partes.push('Qualquer dúvida, estamos à disposição por aqui!');
  const mensagem = partes.join(' ');
  return 'https://wa.me/' + numeroCompleto + '?text=' + encodeURIComponent(mensagem);
}

function enviarEmailConfirmacaoSeAtivo(email, nome, dataBR, infoHorario) {
  if (!CONFIG.ENVIAR_EMAIL_CONFIRMACAO || !email) return;
  try {
    const assunto = 'Agendamento confirmado — ' + (CONFIG.NOME_EMPRESA || 'Empresa');
    const corpo = [
      'Olá, ' + nome + '!',
      '',
      'Seu agendamento foi concluído com sucesso.',
      'Data: ' + dataBR,
      infoHorario ? 'Informações: ' + infoHorario : '',
      '',
      'Qualquer dúvida, entre em contato conosco pelo WhatsApp.',
      '',
      'Atenciosamente,',
      CONFIG.NOME_EMPRESA || 'Equipe'
    ]
      .filter(function (linha) {
        return linha !== null;
      })
      .join('\n');

    MailApp.sendEmail(email, assunto, corpo);
  } catch (err) {
    // Não interrompe o agendamento se o envio de e-mail falhar
  }
}

function obterOuCriarAbaConfigDia() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(CONFIG.SHEET_CONFIG_DIA);
  if (!aba) {
    aba = planilha.insertSheet(CONFIG.SHEET_CONFIG_DIA);
    aba.appendRow(CABECALHO_CONFIG_DIA);
    aba.getRange(1, 1, 1, CABECALHO_CONFIG_DIA.length).setFontWeight('bold');
    aba.setFrozenRows(1);

    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    const dataExemplo = Utilities.formatDate(amanha, CONFIG.TIMEZONE, 'dd/MM/yyyy');
    aba.appendRow([
      dataExemplo,
      'Atendimento das 09h às 12h',
      'Vagas limitadas — chegue 10 min antes',
      '',
      'Sim',
      CONFIG.LIMITES_PADRAO.limitePrimeiraEProfissional,
      CONFIG.LIMITES_PADRAO.limiteTotal
    ]);
  }
  return aba;
}

function lerNumeroPositivoOuPadrao(valor, padrao) {
  if (valor === '' || valor === null || valor === undefined) return padrao;
  const num = Number(valor);
  if (!isFinite(num) || num < 0) return padrao;
  return Math.floor(num);
}

function lerConfigDia() {
  const aba = obterOuCriarAbaConfigDia();
  if (aba.getLastRow() < 2) {
    return { ok: true, ativo: false };
  }

  const linha = aba.getRange(2, 1, 1, 7).getValues()[0];
  const rawData = linha[0];
  const mensagemPrincipal = limparTexto(linha[1], 160);
  const mensagemExtra = limparTexto(linha[2], 160);
  const whatsappNumero = String(linha[3] || '').replace(/\D/g, '');
  const ativoTexto = String(linha[4] || '').trim().toLowerCase();
  const ativo = ativoTexto === 'sim' || ativoTexto === 's' || ativoTexto === 'true' || ativoTexto === '1';

  const limites = {
    limitePrimeiraEProfissional: lerNumeroPositivoOuPadrao(
      linha[5],
      CONFIG.LIMITES_PADRAO.limitePrimeiraEProfissional
    ),
    limiteTotal: lerNumeroPositivoOuPadrao(linha[6], CONFIG.LIMITES_PADRAO.limiteTotal)
  };

  let dataISO = '';
  let dataFormatada = '';

  if (rawData instanceof Date && !isNaN(rawData.getTime())) {
    dataISO = Utilities.formatDate(rawData, CONFIG.TIMEZONE, 'yyyy-MM-dd');
    dataFormatada = Utilities.formatDate(rawData, CONFIG.TIMEZONE, 'dd/MM/yyyy');
  } else {
    const str = String(rawData || '').trim();
    const matchBR = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (matchBR) {
      dataISO = matchBR[3] + '-' + matchBR[2] + '-' + matchBR[1];
      dataFormatada = str;
    } else if (validarDataStr(str)) {
      dataISO = str;
      dataFormatada = formatarDataBR(str);
    }
  }

  if (!ativo || !dataISO) {
    return {
      ok: true,
      ativo: false,
      whatsappNumero: whatsappNumero,
      limites: limites
    };
  }

  const idxSemana = obterDiaSemana(dataISO);
  return {
    ok: true,
    ativo: true,
    dataISO: dataISO,
    dataFormatada: dataFormatada,
    diaSemana: NOMES_DIAS_SEMANA[idxSemana] || '',
    mensagemPrincipal: mensagemPrincipal,
    mensagemExtra: mensagemExtra,
    whatsappNumero: whatsappNumero,
    limites: limites
  };
}

function normalizarCategoria(categoria, respostaInicial) {
  const cat = String(categoria || '').trim().toLowerCase();
  if (cat === 'primeira' || cat === 'primeira habilitação' || cat === 'primeira habilitacao') {
    return 'primeira';
  }
  if (cat === 'profissional' || cat === 'renovação - profissional' || cat === 'renovacao - profissional') {
    return 'profissional';
  }
  if (cat === 'pessoal' || cat === 'renovação - pessoal' || cat === 'renovacao - pessoal') {
    return 'pessoal';
  }

  const trilha = String(respostaInicial || '').toLowerCase();
  if (trilha.indexOf('primeira habilitação') !== -1 || trilha.indexOf('primeira habilitacao') !== -1) {
    return 'primeira';
  }
  if (trilha.indexOf('profissional') !== -1 || trilha.indexOf('atividade remunerada') !== -1) {
    return 'profissional';
  }
  if (trilha.indexOf('pessoal') !== -1) {
    return 'pessoal';
  }
  return '';
}

function obterRotuloCategoria(categoria) {
  if (categoria === 'primeira') return 'Primeira Habilitação';
  if (categoria === 'profissional') return 'Renovação - Profissional';
  if (categoria === 'pessoal') return 'Renovação - Pessoal';
  return '';
}

function contarAgendamentosDoDia(dataBR) {
  const contagem = {
    primeira: 0,
    profissional: 0,
    pessoal: 0,
    outros: 0,
    total: 0
  };

  const aba = obterOuCriarAba();
  const ultimaLinha = aba.getLastRow();
  if (ultimaLinha < 2) {
    return contagem;
  }

  const ultimaColuna = aba.getLastColumn();
  const dados = aba.getRange(1, 1, ultimaLinha, ultimaColuna).getValues();
  const cabecalho = dados[0].map(function (h) {
    return String(h || '').trim().toLowerCase();
  });

  const idxData = cabecalho.indexOf('data agendada');
  const idxCategoria = cabecalho.indexOf('categoria');
  const idxResposta = cabecalho.indexOf('resposta inicial');

  if (idxData === -1) {
    return contagem;
  }

  for (let i = 1; i < dados.length; i++) {
    const linha = dados[i];
    const valorData = linha[idxData];
    let linhaDataBR = '';

    if (valorData instanceof Date && !isNaN(valorData.getTime())) {
      linhaDataBR = Utilities.formatDate(valorData, CONFIG.TIMEZONE, 'dd/MM/yyyy');
    } else {
      linhaDataBR = String(valorData || '').trim();
    }

    if (linhaDataBR !== dataBR) {
      continue;
    }

    const rawCat = idxCategoria !== -1 ? linha[idxCategoria] : '';
    const rawResp = idxResposta !== -1 ? linha[idxResposta] : '';
    const cat = normalizarCategoria(rawCat, rawResp);

    if (cat === 'primeira') contagem.primeira++;
    else if (cat === 'profissional') contagem.profissional++;
    else if (cat === 'pessoal') contagem.pessoal++;
    else contagem.outros++;

    contagem.total++;
  }

  return contagem;
}

/**
 * =========================================================================
 * MOTOR DE REGRAS DE VAGAS — EDITE AQUI PARA NOVOS ALGORITMOS
 * =========================================================================
 * Esta função é o ÚNICO lugar onde ficam as regras que decidem quais
 * classes (primeira, profissional, pessoal) podem se inscrever no dia.
 *
 * Parâmetros:
 *   - contagem: { primeira, profissional, pessoal, outros, total }
 *   - limites:  { limitePrimeiraEProfissional, limiteTotal }
 *   - categoriaSolicitada: 'primeira' | 'profissional' | 'pessoal' | ''
 *
 * Regra padrão atual:
 *   - primeira + profissional < limitePrimeiraEProfissional (padrão: 10)
 *   - primeira + profissional + pessoal (+ outros) < limiteTotal (padrão: 20)
 */
function avaliarRegrasDeVagas(contagem, limites, categoriaSolicitada) {
  const lim = limites || CONFIG.LIMITES_PADRAO;
  const limGrupoEspecial = lerNumeroPositivoOuPadrao(
    lim.limitePrimeiraEProfissional,
    CONFIG.LIMITES_PADRAO.limitePrimeiraEProfissional
  );
  const limTotal = lerNumeroPositivoOuPadrao(lim.limiteTotal, CONFIG.LIMITES_PADRAO.limiteTotal);

  const grupoEspecial = (contagem.primeira || 0) + (contagem.profissional || 0);
  const total = contagem.total || 0;

  const temVagaTotal = total < limTotal;
  const temVagaGrupoEspecial = grupoEspecial < limGrupoEspecial;

  const classesPermitidas = {
    primeira: temVagaTotal && temVagaGrupoEspecial,
    profissional: temVagaTotal && temVagaGrupoEspecial,
    pessoal: temVagaTotal
  };

  const restantesTotal = Math.max(0, limTotal - total);
  const restantesGrupoEspecial = Math.max(0, limGrupoEspecial - grupoEspecial);
  const restantesEspecialLimitado = Math.min(restantesTotal, restantesGrupoEspecial);

  const vagasRestantes = {
    primeira: restantesEspecialLimitado,
    profissional: restantesEspecialLimitado,
    pessoal: restantesTotal,
    grupoEspecial: restantesEspecialLimitado,
    total: restantesTotal
  };

  const cat = String(categoriaSolicitada || '').trim().toLowerCase();
  let podeAgendar = temVagaTotal;
  if (cat === 'primeira' || cat === 'profissional' || cat === 'pessoal') {
    podeAgendar = classesPermitidas[cat];
  }

  let motivoIndisponivel = '';
  if (!podeAgendar) {
    if (!temVagaTotal) {
      motivoIndisponivel =
        'Todas as vagas deste dia já foram preenchidas. Chame no WhatsApp abaixo para saber a próxima data.';
    } else if (cat === 'primeira' || cat === 'profissional') {
      motivoIndisponivel =
        'As vagas para Primeira Habilitação e Profissional já esgotaram neste dia. Chame no WhatsApp abaixo para saber a próxima data.';
    } else {
      motivoIndisponivel =
        'Não há mais vagas disponíveis para esta modalidade neste dia. Chame no WhatsApp abaixo para saber a próxima data.';
    }
  }

  return {
    podeAgendar: podeAgendar,
    classesPermitidas: classesPermitidas,
    vagasRestantes: vagasRestantes,
    motivoIndisponivel: motivoIndisponivel
  };
}

function obterCalendario() {
  if (!CONFIG.CALENDAR_ID || CONFIG.CALENDAR_ID === 'primary') {
    return CalendarApp.getDefaultCalendar();
  }
  const cal = CalendarApp.getCalendarById(CONFIG.CALENDAR_ID);
  if (!cal) {
    throw new Error('Calendário não encontrado para o ID configurado.');
  }
  return cal;
}

function obterOuCriarAba() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(CONFIG.SHEET_NAME);
  if (!aba) {
    aba = planilha.insertSheet(CONFIG.SHEET_NAME);
    aba.appendRow(CABECALHO_PLANILHA);
    aba.getRange(1, 1, 1, CABECALHO_PLANILHA.length).setFontWeight('bold');
    aba.setFrozenRows(1);
  } else if (aba.getLastRow() === 0) {
    aba.appendRow(CABECALHO_PLANILHA);
    aba.getRange(1, 1, 1, CABECALHO_PLANILHA.length).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

function buscarHorariosLivres(dataStr) {
  const todosHorarios = gerarTodosOsHorariosDoDia(dataStr);
  if (todosHorarios.length === 0) return [];

  const inicioDia = criarDataHoraNoFuso(dataStr, '00:00');
  const fimDia = criarDataHoraNoFuso(dataStr, '23:59');
  const calendario = obterCalendario();
  const eventos = calendario.getEvents(inicioDia, fimDia);

  const agoraMs = Date.now();
  const duracaoMs = CONFIG.DURACAO_MINUTOS * 60 * 1000;

  return todosHorarios.filter(function (horarioStr) {
    const slotInicio = criarDataHoraNoFuso(dataStr, horarioStr);
    const slotFim = new Date(slotInicio.getTime() + duracaoMs);

    if (slotInicio.getTime() <= agoraMs) {
      return false;
    }

    for (let i = 0; i < eventos.length; i++) {
      const evInicio = eventos[i].getStartTime().getTime();
      const evFim = eventos[i].getEndTime().getTime();
      if (slotInicio.getTime() < evFim && slotFim.getTime() > evInicio) {
        return false;
      }
    }

    return true;
  });
}

function gerarTodosOsHorariosDoDia(dataStr) {
  if (CONFIG.DIAS_ATENDIMENTO.indexOf(obterDiaSemana(dataStr)) === -1) {
    return [];
  }

  const horarios = [];
  const inicioMin = CONFIG.HORA_INICIO * 60;
  const fimMin = CONFIG.HORA_FIM * 60;
  const duracao = CONFIG.DURACAO_MINUTOS;
  const pausa = CONFIG.INTERVALO_ALMOCO;

  for (let min = inicioMin; min + duracao <= fimMin; min += duracao) {
    const fimSlot = min + duracao;

    if (pausa) {
      const pausaInicio = pausa.inicio * 60;
      const pausaFim = pausa.fim * 60;
      if (min < pausaFim && fimSlot > pausaInicio) {
        continue;
      }
    }

    const h = Math.floor(min / 60);
    const m = min % 60;
    horarios.push(pad2(h) + ':' + pad2(m));
  }

  return horarios;
}

function criarDataHoraNoFuso(dataStr, horarioStr) {
  return Utilities.parseDate(dataStr + ' ' + horarioStr, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
}

function obterDiaSemana(dataStr) {
  const d = criarDataHoraNoFuso(dataStr, '12:00');
  const isoDay = Number(Utilities.formatDate(d, CONFIG.TIMEZONE, 'u')); // 1=seg ... 7=dom
  return isoDay === 7 ? 0 : isoDay;
}

function validarDataStr(dataStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dataStr);
}

function validarHorarioStr(horarioStr) {
  return /^\d{2}:\d{2}$/.test(horarioStr);
}

function formatarDataBR(dataStr) {
  const partes = dataStr.split('-');
  return partes[2] + '/' + partes[1] + '/' + partes[0];
}

function limparTexto(valor, maxLen) {
  return String(valor || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizarCelula(valor) {
  const texto = String(valor || '');
  if (/^[=+\-@\t\r]/.test(texto)) {
    return "'" + texto;
  }
  return texto;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function responderJSON(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/* ==========================================================================
 * MENU INTERNO DA PLANILHA — EXPORTAR E IMPORTAR CSV (BACKUP / ATUALIZAÇÃO)
 * Fica disponível direto dentro do Google Sheets (menu "Direção Certa"),
 * sem expor nenhum dado pessoal na internet.
 * ========================================================================== */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Direção Certa')
    .addItem('Exportar Agendamentos (CSV)', 'exportarAgendamentosCSV')
    .addItem('Exportar ConfigDia (CSV)', 'exportarConfigDiaCSV')
    .addSeparator()
    .addItem('Importar Agendamentos (CSV)', 'abrirModalImportarAgendamentos')
    .addItem('Importar ConfigDia (CSV)', 'abrirModalImportarConfigDia')
    .addToUi();
}

function exportarAgendamentosCSV() {
  const aba = obterOuCriarAba();
  const dataHoje = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  abrirModalExportacaoCSV(aba, 'agendamentos-' + dataHoje + '.csv', 'Exportar Agendamentos');
}

function exportarConfigDiaCSV() {
  const aba = obterOuCriarAbaConfigDia();
  const dataHoje = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  abrirModalExportacaoCSV(aba, 'config-dia-' + dataHoje + '.csv', 'Exportar ConfigDia');
}

function abrirModalImportarAgendamentos() {
  const html = HtmlService.createHtmlOutput(criarHtmlModalImportacao('agendamentos'))
    .setWidth(460)
    .setHeight(320);
  SpreadsheetApp.getUi().showModalDialog(html, 'Importar Agendamentos (CSV)');
}

function abrirModalImportarConfigDia() {
  const html = HtmlService.createHtmlOutput(criarHtmlModalImportacao('configdia'))
    .setWidth(460)
    .setHeight(260);
  SpreadsheetApp.getUi().showModalDialog(html, 'Importar ConfigDia (CSV)');
}

function abrirModalExportacaoCSV(aba, nomeArquivo, titulo) {
  const ultimaLinha = aba.getLastRow();
  const ultimaColuna = aba.getLastColumn();
  const linhas =
    ultimaLinha > 0 && ultimaColuna > 0
      ? aba.getRange(1, 1, ultimaLinha, ultimaColuna).getDisplayValues()
      : [];

  const csvConteudo = '\uFEFF' + converterLinhasParaCSV(linhas);
  const csvBase64 = Utilities.base64Encode(csvConteudo, Utilities.Charset.UTF_8);
  const nomeSeguro = nomeArquivo.replace(/[^a-zA-Z0-9._-]/g, '_');

  const htmlString =
    '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<style>' +
    'body{font-family:Arial,sans-serif;padding:12px;color:#1f2937;font-size:14px;}' +
    'p{margin:0 0 12px;}' +
    '.btn{display:inline-block;padding:10px 16px;background:#1d4ed8;color:#fff;border:0;border-radius:6px;cursor:pointer;text-decoration:none;font-weight:bold;}' +
    '.btn:hover{background:#1e40af;}' +
    '.info{color:#4b5563;font-size:12px;margin-top:10px;}' +
    '</style></head><body>' +
    '<p>Arquivo pronto com <strong>' + Math.max(0, linhas.length - 1) + '</strong> registro(s).</p>' +
    '<a id="dl" class="btn" href="data:text/csv;charset=utf-8;base64,' + csvBase64 + '" download="' + nomeSeguro + '">Baixar ' + nomeSeguro + '</a>' +
    '<p class="info">Compatível com Excel, LibreOffice e com a importação deste próprio sistema.</p>' +
    '<script>setTimeout(function(){document.getElementById("dl").click();},200);</script>' +
    '</body></html>';

  const html = HtmlService.createHtmlOutput(htmlString).setWidth(420).setHeight(180);
  SpreadsheetApp.getUi().showModalDialog(html, titulo);
}

function criarHtmlModalImportacao(tipo) {
  const isAgendamentos = tipo === 'agendamentos';
  const funcaoServidor = isAgendamentos ? 'importarAgendamentosCSV' : 'importarConfigDiaCSV';

  const blocoModo = isAgendamentos
    ? '<div style="margin:12px 0;">' +
      '<label style="display:block;margin-bottom:6px;"><input type="radio" name="modo" value="mesclar" checked> <strong>Adicionar sem duplicar</strong> (recomendado)</label>' +
      '<label style="display:block;"><input type="radio" name="modo" value="substituir"> Substituir todos os agendamentos atuais</label>' +
      '</div>'
    : '<p style="font-size:13px;color:#4b5563;">A linha 2 da aba <strong>ConfigDia</strong> será atualizada com os valores do CSV.</p>';

  return (
    '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<style>' +
    'body{font-family:Arial,sans-serif;padding:12px;color:#1f2937;font-size:14px;}' +
    'input[type=file]{width:100%;margin:8px 0 12px;}' +
    '.btn{padding:10px 16px;background:#1d4ed8;color:#fff;border:0;border-radius:6px;cursor:pointer;font-weight:bold;}' +
    '.btn:disabled{opacity:0.6;cursor:not-allowed;}' +
    '#status{margin-top:12px;font-size:13px;line-height:1.4;}' +
    '.ok{color:#065f46;font-weight:bold;}.erro{color:#991b1b;font-weight:bold;}' +
    '</style></head><body>' +
    '<label><strong>Escolha o arquivo CSV:</strong></label>' +
    '<input type="file" id="arquivo" accept=".csv,text/csv">' +
    blocoModo +
    '<button id="btn" class="btn">Importar agora</button>' +
    '<div id="status"></div>' +
    '<script>' +
    'document.getElementById("btn").addEventListener("click", function(){' +
    '  var inp = document.getElementById("arquivo");' +
    '  var st = document.getElementById("status");' +
    '  var btn = document.getElementById("btn");' +
    '  if(!inp.files || !inp.files[0]){ st.innerHTML = "<span class=erro>Selecione um arquivo .csv primeiro.</span>"; return; }' +
    '  var modoEl = document.querySelector("input[name=modo]:checked");' +
    '  var modo = modoEl ? modoEl.value : "mesclar";' +
    '  var reader = new FileReader();' +
    '  btn.disabled = true; st.textContent = "Importando...";' +
    '  reader.onload = function(e){' +
    '    var texto = e.target.result || "";' +
    '    google.script.run' +
    '      .withSuccessHandler(function(res){' +
    '        btn.disabled = false;' +
    '        if(res && res.ok){ st.innerHTML = "<span class=ok>" + res.mensagem + "</span>"; }' +
    '        else { st.innerHTML = "<span class=erro>" + ((res && res.mensagem) || "Erro ao importar.") + "</span>"; }' +
    '      })' +
    '      .withFailureHandler(function(err){' +
    '        btn.disabled = false;' +
    '        st.innerHTML = "<span class=erro>Falha: " + (err && err.message ? err.message : err) + "</span>";' +
    '      })' +
    '      .' + funcaoServidor + '(texto, modo);' +
    '  };' +
    '  reader.readAsText(inp.files[0], "UTF-8");' +
    '});' +
    '</script></body></html>'
  );
}

function importarAgendamentosCSV(conteudoCSV, modo) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const tabela = parsearCSV(conteudoCSV);
    if (tabela.length < 2) {
      return { ok: false, mensagem: 'O CSV não possui linhas de dados para importar.' };
    }

    const cabecalhoCSV = tabela[0].map(function (c) {
      return normalizarChaveCabecalho(c);
    });
    const cabecalhoDestino = CABECALHO_PLANILHA.map(normalizarChaveCabecalho);
    const mapaIndices = cabecalhoDestino.map(function (nomeCol) {
      return cabecalhoCSV.indexOf(nomeCol);
    });

    if (mapaIndices.every(function (idx) { return idx === -1; })) {
      return {
        ok: false,
        mensagem: 'Nenhuma coluna conhecida foi encontrada no CSV. Use um arquivo exportado deste sistema.'
      };
    }

    const aba = obterOuCriarAba();
    const modoFinal = modo === 'substituir' ? 'substituir' : 'mesclar';

    const chavesExistentes = {};
    if (modoFinal === 'mesclar' && aba.getLastRow() >= 2) {
      const atuais = aba.getRange(2, 1, aba.getLastRow() - 1, CABECALHO_PLANILHA.length).getDisplayValues();
      atuais.forEach(function (linha) {
        chavesExistentes[gerarChaveDuplicidade(linha)] = true;
      });
    }

    const novasLinhas = [];
    let ignorados = 0;

    for (let i = 1; i < tabela.length; i++) {
      const rowCSV = tabela[i];
      const temConteudo = rowCSV.some(function (v) { return String(v || '').trim() !== ''; });
      if (!temConteudo) continue;

      const linhaConvertida = mapaIndices.map(function (idxOrigem) {
        const valor = idxOrigem !== -1 && idxOrigem < rowCSV.length ? rowCSV[idxOrigem] : '';
        return sanitizarCelula(valor);
      });

      const chave = gerarChaveDuplicidade(linhaConvertida);
      if (modoFinal === 'mesclar' && chavesExistentes[chave]) {
        ignorados++;
        continue;
      }
      chavesExistentes[chave] = true;
      novasLinhas.push(linhaConvertida);
    }

    if (modoFinal === 'substituir') {
      if (aba.getLastRow() >= 2) {
        aba.deleteRows(2, aba.getLastRow() - 1);
      }
      aba.getRange(1, 1, 1, CABECALHO_PLANILHA.length).setValues([CABECALHO_PLANILHA]).setFontWeight('bold');
    }

    if (novasLinhas.length > 0) {
      const linhaInicio = aba.getLastRow() + 1;
      const intervalo = aba.getRange(linhaInicio, 1, novasLinhas.length, CABECALHO_PLANILHA.length);
      // Mantém CPF, WhatsApp e datas exatamente como no CSV (evita perda de zeros à esquerda)
      intervalo.setNumberFormat('@');
      intervalo.setValues(novasLinhas);
    }

    return {
      ok: true,
      importados: novasLinhas.length,
      ignorados: ignorados,
      mensagem:
        'Concluído! ' +
        novasLinhas.length +
        ' registro(s) importado(s)' +
        (ignorados > 0 ? ', ' + ignorados + ' duplicado(s) ignorado(s).' : '.')
    };
  } catch (err) {
    return { ok: false, mensagem: 'Erro ao processar CSV: ' + (err && err.message ? err.message : err) };
  } finally {
    lock.releaseLock();
  }
}

function importarConfigDiaCSV(conteudoCSV) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const tabela = parsearCSV(conteudoCSV);
    if (tabela.length < 2) {
      return { ok: false, mensagem: 'O CSV de ConfigDia precisa ter cabeçalho e pelo menos 1 linha de dados.' };
    }

    const cabecalhoCSV = tabela[0].map(normalizarChaveCabecalho);
    const cabecalhoDestino = CABECALHO_CONFIG_DIA.map(normalizarChaveCabecalho);
    const rowCSV = tabela[1];

    const linhaConvertida = cabecalhoDestino.map(function (nomeCol) {
      const idx = cabecalhoCSV.indexOf(nomeCol);
      return idx !== -1 && idx < rowCSV.length ? sanitizarCelula(rowCSV[idx]) : '';
    });

    const aba = obterOuCriarAbaConfigDia();
    aba.getRange(1, 1, 1, CABECALHO_CONFIG_DIA.length).setValues([CABECALHO_CONFIG_DIA]).setFontWeight('bold');
    const intervalo = aba.getRange(2, 1, 1, CABECALHO_CONFIG_DIA.length);
    intervalo.setNumberFormat('@');
    intervalo.setValues([linhaConvertida]);

    return {
      ok: true,
      mensagem: 'ConfigDia atualizada com sucesso!'
    };
  } catch (err) {
    return { ok: false, mensagem: 'Erro ao importar ConfigDia: ' + (err && err.message ? err.message : err) };
  } finally {
    lock.releaseLock();
  }
}

function normalizarChaveCabecalho(texto) {
  return String(texto || '').replace(/^\uFEFF/, '').trim().toLowerCase();
}

function gerarChaveDuplicidade(linha) {
  // Índice 14 = ID do Evento; 0 = Data/Hora; 4 = Nome; 6 = CPF; 11 = Data Agendada
  const idEvento = String(linha[14] || '').trim();
  if (idEvento) {
    return 'EVT|' + idEvento;
  }
  return [
    String(linha[0] || '').trim(),
    String(linha[6] || '').replace(/\D/g, ''),
    String(linha[11] || '').trim(),
    String(linha[4] || '').trim().toLowerCase()
  ].join('|');
}

function converterLinhasParaCSV(linhas) {
  return linhas
    .map(function (linha) {
      return linha
        .map(function (celula) {
          const texto = String(celula === null || celula === undefined ? '' : celula);
          if (/[",\r\n;]/.test(texto)) {
            return '"' + texto.replace(/"/g, '""') + '"';
          }
          return texto;
        })
        .join(',');
    })
    .join('\r\n');
}

function parsearCSV(texto) {
  const limpo = String(texto || '').replace(/^\uFEFF/, '');
  if (!limpo.trim()) return [];

  // Detecta automaticamente vírgula ou ponto-e-vírgula (comum no Excel em português)
  const primeiraLinha = limpo.split(/\r?\n/, 1)[0] || '';
  const qtdPontoVirgula = (primeiraLinha.match(/;/g) || []).length;
  const qtdVirgula = (primeiraLinha.match(/,/g) || []).length;
  const delimitador = qtdPontoVirgula > qtdVirgula ? ';' : ',';

  const linhas = [];
  let linhaAtual = [];
  let campoAtual = '';
  let dentroDeAspas = false;

  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo.charAt(i);
    const prox = i + 1 < limpo.length ? limpo.charAt(i + 1) : '';

    if (dentroDeAspas) {
      if (ch === '"' && prox === '"') {
        campoAtual += '"';
        i++;
      } else if (ch === '"') {
        dentroDeAspas = false;
      } else {
        campoAtual += ch;
      }
    } else if (ch === '"') {
      dentroDeAspas = true;
    } else if (ch === delimitador) {
      linhaAtual.push(campoAtual);
      campoAtual = '';
    } else if (ch === '\r' && prox === '\n') {
      linhaAtual.push(campoAtual);
      linhas.push(linhaAtual);
      linhaAtual = [];
      campoAtual = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      linhaAtual.push(campoAtual);
      linhas.push(linhaAtual);
      linhaAtual = [];
      campoAtual = '';
    } else {
      campoAtual += ch;
    }
  }

  if (campoAtual !== '' || linhaAtual.length > 0) {
    linhaAtual.push(campoAtual);
    linhas.push(linhaAtual);
  }

  return linhas.filter(function (row) {
    return row.some(function (v) { return String(v || '').trim() !== ''; });
  });
}
