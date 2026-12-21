/**
 * Google Apps Script — Integração do Site com Google Sheets e Google Calendário
 *
 * COMO USAR (na conta Google da empresa):
 * 1. Crie uma Planilha no Google Sheets (ex.: "Agendamentos - Nome da Empresa").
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
  // Nome da aba criada automaticamente na planilha
  SHEET_NAME: 'Agendamentos',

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
  TITULO_EVENTO_PREFIXO: 'Agendamento - '
};

const CABECALHO_PLANILHA = [
  'Data/Hora do Registro',
  'Resposta Inicial',
  'Primeira Vez',
  'Nome',
  'Idade',
  'Data Agendada',
  'Horário Agendado',
  'ID do Evento'
];

/**
 * Endpoint GET: devolve APENAS a lista de horários livres de uma data.
 * Nunca expõe nomes de clientes, títulos de eventos ou linhas da planilha.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || '';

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

    const respostaInicial = limparTexto(payload.respostaInicial || '', 20);
    const primeiraVez = limparTexto(payload.primeiraVez || '', 10);
    const nome = limparTexto(payload.nome || '', 120);
    const idade = Number(payload.idade);
    const dataStr = String(payload.data || '').trim();
    const horarioStr = String(payload.horario || '').trim();

    if (primeiraVez !== 'Sim' && primeiraVez !== 'Não') {
      return responderJSON({ ok: false, mensagem: 'Informe se é a primeira vez (Sim ou Não).' });
    }

    if (nome.length < 2) {
      return responderJSON({ ok: false, mensagem: 'Nome inválido.' });
    }

    if (!Number.isInteger(idade) || idade < 1 || idade > 120) {
      return responderJSON({ ok: false, mensagem: 'Idade inválida.' });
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
      'Primeira vez: ' + primeiraVez,
      'Resposta inicial: ' + (respostaInicial || '-')
    ].join('\n');

    const evento = calendario.createEvent(tituloEvento, slotInicio, slotFim, {
      description: descricaoEvento
    });

    const aba = obterOuCriarAba();
    const agoraFormatado = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss');

    aba.appendRow([
      agoraFormatado,
      sanitizarCelula(respostaInicial),
      sanitizarCelula(primeiraVez),
      sanitizarCelula(nome),
      idade,
      formatarDataBR(dataStr),
      horarioStr,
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
  const calendario = obterCalendario();
  Logger.log('Planilha OK: ' + aba.getName());
  Logger.log('Calendário OK: ' + calendario.getName());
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
