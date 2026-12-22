(function () {
  const CHAVE_CONFIRMACAO = 'direcaoCerta_confirmacao';
  const config = window.SITE_CONFIG || {};

  const anoEl = document.getElementById('ano-atual');
  if (anoEl) {
    anoEl.textContent = String(new Date().getFullYear());
  }

  const tituloEl = document.getElementById('titulo-confirmacao');
  const textoEl = document.getElementById('texto-confirmacao');
  const avisoDemo = document.getElementById('aviso-demo-confirmacao');
  const resumoBox = document.getElementById('resumo-confirmacao');
  const btnWhatsApp = document.getElementById('btn-whatsapp-duvida');

  function montarLinkWhatsApp(numero, texto) {
    const somenteDigitos = String(numero || '').replace(/\D/g, '');
    const msgCodificada = encodeURIComponent(texto);
    if (!somenteDigitos) {
      return 'https://wa.me/?text=' + msgCodificada;
    }
    return 'https://wa.me/' + somenteDigitos + '?text=' + msgCodificada;
  }

  let dados = null;
  try {
    const bruto = sessionStorage.getItem(CHAVE_CONFIRMACAO);
    if (bruto) {
      dados = JSON.parse(bruto);
    }
  } catch (err) {
    dados = null;
  }

  let mensagemWhatsApp = 'Olá! Acabei de fazer meu agendamento pelo site e gostaria de tirar uma dúvida.';

  if (dados) {
    if (dados.simulado && avisoDemo) {
      avisoDemo.hidden = false;
      if (tituloEl) {
        tituloEl.textContent = 'Simulação concluída!';
      }
      if (textoEl) {
        textoEl.textContent =
          'O fluxo funcionou corretamente. Quando você conectar a planilha em js/config.js, os dados reais serão salvos automaticamente.';
      }
    }

    const rotulosCategoria = {
      primeira: 'Primeira Habilitação',
      profissional: 'Renovação — Profissional',
      pessoal: 'Renovação — Pessoal'
    };

    const linhas = [];
    if (dados.nome) linhas.push(['Nome', dados.nome]);
    if (dados.categoria && rotulosCategoria[dados.categoria]) {
      linhas.push(['Tipo', rotulosCategoria[dados.categoria]]);
    }
    if (dados.cpf) linhas.push(['CPF', dados.cpf]);
    if (dados.email) linhas.push(['E-mail', dados.email]);
    if (dados.whatsapp) linhas.push(['WhatsApp', dados.whatsapp]);
    if (dados.municipioNascimento) linhas.push(['Município de nascimento', dados.municipioNascimento]);
    if (dados.enderecoCnh) linhas.push(['Endereço para CNH', dados.enderecoCnh]);
    if (dados.diaLabel) linhas.push(['Dia agendado', dados.diaLabel]);

    if (linhas.length > 0 && resumoBox) {
      resumoBox.innerHTML = '';
      linhas.forEach(function (par) {
        const p = document.createElement('p');
        p.style.margin = '0.15rem 0';
        const strong = document.createElement('strong');
        strong.textContent = par[0] + ': ';
        p.appendChild(strong);
        p.appendChild(document.createTextNode(String(par[1])));
        resumoBox.appendChild(p);
      });
      resumoBox.hidden = false;
    }

    const partesMsg = ['Olá! Acabei de concluir meu agendamento pelo site'];
    if (dados.diaLabel) partesMsg.push('para o dia ' + dados.diaLabel);
    if (dados.nome) partesMsg.push('(' + dados.nome + ')');
    mensagemWhatsApp = partesMsg.join(' ') + ' e gostaria de tirar uma dúvida.';
  }

  const numeroWhatsApp = (dados && dados.whatsappNumero) || config.WHATSAPP_NUMERO || '';
  if (btnWhatsApp) {
    btnWhatsApp.setAttribute('href', montarLinkWhatsApp(numeroWhatsApp, mensagemWhatsApp));
  }
})();
