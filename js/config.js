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
  APPS_SCRIPT_URL: '',

  // Dias da semana com atendimento: 0 = domingo, 1 = segunda ... 6 = sábado
  DIAS_ATENDIMENTO: [1, 2, 3, 4, 5],

  // Horário de atendimento (formato 24h)
  HORA_INICIO: 9,
  HORA_FIM: 18,

  // Pausa de almoço (use null se não houver intervalo)
  INTERVALO_ALMOCO: { inicio: 12, fim: 13 },

  // Duração de cada agendamento, em minutos
  DURACAO_MINUTOS: 30,

  // Quantos dias à frente o cliente pode agendar
  DIAS_MAXIMO_ANTECEDENCIA: 60
};
