/* ==========================================================================
   CONFIGURAÇÃO DO SITE
   Edite os valores abaixo conforme as regras de atendimento da empresa.
   IMPORTANTE: Ao alterar horários/dias/duração aqui, atualize também o bloco
   CONFIG no arquivo google-apps-script/Code.gs para manter os dois iguais.
   ========================================================================== */
window.SITE_CONFIG = {
  // Cole aqui a URL pública gerada ao implantar o Google Apps Script como App da Web
  // (exemplo: "https://script.google.com/macros/s/SEU_ID/exec").
  // Enquanto estiver vazio "", a página de agendamento funciona em MODO DEMONSTRAÇÃO.
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbw5vNDPwzd7uZ3Vzjbgv8NFkjmtAE55HxMx0QaHHyyOW73diVbk1GIiCjdb24V0QfraBg/exec',

  // Dias da semana com atendimento: 0 = domingo, 1 = segunda ... 6 = sábado
  DIAS_ATENDIMENTO: [1, 2, 3, 4, 5],

  // Horário de atendimento (formato 24h)
  HORA_INICIO: 13,
  HORA_FIM: 18,

  // Pausa de almoço (use null se não houver intervalo)
  INTERVALO_ALMOCO: null,

  // Duração de cada agendamento, em minutos
  DURACAO_MINUTOS: 30,

  // Quantos dias à frente o cliente pode agendar
  DIAS_MAXIMO_ANTECEDENCIA: 60,

  // Número do WhatsApp da empresa para o botão "Não posso neste dia"
  // Formato: 55 + DDD + número (apenas dígitos, sem espaços, traços ou parênteses)
  WHATSAPP_NUMERO: '5511999999999',

  // Mensagem pronta enviada no WhatsApp ({DIA} será trocado automaticamente pela data)
  MENSAGEM_WHATSAPP_OUTRO_DIA: 'Olá! Não consigo comparecer no dia {DIA}. Podemos combinar outra data?',

  // Mensagem exibida em Dia.html apenas enquanto o site estiver em Modo Demonstração
  DIA_UNICO_MENSAGEM_DEMO: 'Atendimento das 09h às 12h • Vagas limitadas'
};
