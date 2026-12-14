/* =====================================================================
   Contrato de prestação de serviços (social media)
   - O texto do contrato fica SÓ aqui (uma fonte para o PDF e para o Word).
   - Os dados do cliente ficam na coleção "contratos" do banco privado e o
     documento é montado NESTE navegador: nada é enviado para IA ou terceiros.
     O Jarvis é bloqueado de ler essa coleção (jarvis/jarvis/dashplasso.py).
   - PDF com pdfmake (carregado só na hora, com verificação de integridade).
   Uso: Contrato.abrir(clientId)
   Depende de: core.js (App, DB), ui.js (UI), roteiro-docx.js (RoteiroDocx.zip)
   ===================================================================== */
(function () {
  'use strict';

  const VERSAO = '2026-11-30';
  const COLECAO = 'contratos';
  const PRESTADOR = {
    nome: 'Marcelo Henrique da Silva Buzeli',
    cnpj: '53.022.969/0001-20',
    endereco: 'Rua Arapongas, n.º 4140, Zona 2, Umuarama/PR, CEP 87502-180',
    cidade: 'Umuarama/PR',
  };
  const PDFMAKE = [
    ['https://cdn.jsdelivr.net/npm/pdfmake@0.2.10/build/pdfmake.min.js', 'sha384-vseuUuO/VRMn00lXYd5m/Pk4l/7RjMqhXGf6G0RALy+On0txYb39dQsUQDAd7q5L'],
    ['https://cdn.jsdelivr.net/npm/pdfmake@0.2.10/build/vfs_fonts.js', 'sha384-zmD5tDN2awbMigS/yVcxHObSsdXXKh/27Y/bSII38WfNl+D7O/aVCIteAXsLY3p3'],
  ];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const digitos = s => String(s || '').replace(/\D/g, '');

  // ---------- validação de CPF / CNPJ ----------
  function cpfValido(v) {
    const d = digitos(v); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === +d[9] && dv(10) === +d[10];
  }
  function cnpjValido(v) {
    const d = digitos(v); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const dv = n => { const p = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; let s = 0; for (let i = 0; i < n; i++) s += +d[i] * p[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +d[12] && dv(13) === +d[13];
  }
  const fmtCpf = v => { const d = digitos(v); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : v; };
  const fmtCnpj = v => { const d = digitos(v); return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : v; };

  // ---------- números e datas por extenso ----------
  const UN = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const DZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const CT = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  function ate999(n) {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100), r = n % 100, p = [];
    if (c) p.push(CT[c]);
    if (r) p.push(r < 20 ? UN[r] : DZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + UN[r % 10] : ''));
    return p.join(' e ');
  }
  function extenso(n) {
    n = Math.floor(Math.abs(n));
    if (n === 0) return 'zero';
    const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), resto = n % 1000;
    const grupos = [];
    if (mi) grupos.push(mi === 1 ? 'um milhão' : ate999(mi) + ' milhões');
    if (mil) grupos.push(mil === 1 ? 'mil' : ate999(mil) + ' mil');
    if (resto) grupos.push(ate999(resto));
    // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e quinhentos, mil e vinte)
    if (grupos.length > 1 && resto && (resto < 100 || resto % 100 === 0)) return grupos.slice(0, -1).join(', ') + ' e ' + grupos[grupos.length - 1];
    return grupos.join(', ').replace(/, (?=[^,]*$)/, ' ');
  }
  function reaisPorExtenso(v) {
    const centavos = Math.round(Number(v) * 100);
    const r = Math.floor(centavos / 100), c = centavos % 100;
    const parteR = r ? `${extenso(r)}${r % 1e6 === 0 ? ' de' : ''} ${r === 1 ? 'real' : 'reais'}` : '';
    const parteC = c ? `${extenso(c)} ${c === 1 ? 'centavo' : 'centavos'}` : '';
    return [parteR, parteC].filter(Boolean).join(' e ') || 'zero reais';
  }
  const brl = v => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataBR = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
  const dataExtenso = iso => { const [y, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}`; };

  // ---------- texto do contrato (fonte única) ----------
  // Blocos: titulo, h (título de cláusula), p (parágrafo, **negrito**), i (item recuado),
  // tabela {larguras, linhas, cabecalho}, centro, assinatura {papel, nome}, quebra
  function montar(d) {
    const pj = d.tipo === 'pj';
    const prop = d.propostaNumero ? `n.º ${d.propostaNumero}, aprovada em ${dataBR(d.propostaData)}` : `aprovada em ${dataBR(d.propostaData)}`;
    const valor = `R$ ${brl(d.valor)} (${reaisPorExtenso(d.valor)})`;
    const prazo = `${d.prazoMeses} (${extenso(d.prazoMeses)}) ${Number(d.prazoMeses) === 1 ? 'mês' : 'meses'}`;
    const alt = `${d.alteracoes} rodada${Number(d.alteracoes) === 1 ? '' : 's'}`;
    const B = [];
    const t = (tipo, x, o) => B.push(Object.assign({ t: tipo, x }, o));

    t('titulo', 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE SOCIAL MEDIA E PRODUÇÃO DE CONTEÚDO');
    t('p', 'Este contrato foi escrito em linguagem simples, para que as duas partes entendam exatamente o que foi combinado. Se alguma parte não estiver clara, pergunte antes de assinar.');

    t('h', 'RESUMO DO QUE FOI COMBINADO');
    B.push({ t: 'tabela', larguras: [32, 68], cabecalho: false, linhas: [
      ['Cliente', d.nome],
      ['Prestador', `${PRESTADOR.nome} (CNPJ ${PRESTADOR.cnpj})`],
      ['Serviço', 'Social media e produção de conteúdo, conforme o Anexo I'],
      ['Proposta', prop],
      ['Valor mensal', valor],
      ['Vencimento', `Todo dia ${d.diaVencimento} de cada mês. Primeiro pagamento em ${dataBR(d.primeiroPagamento)}`],
      ['Prazo', `${prazo}, com renovação automática`],
      ['Para cancelar', 'Aviso com 30 dias de antecedência'],
      ['Multa por cancelar antes do prazo', '10% das mensalidades que faltam até o fim do prazo'],
    ] });
    t('p', 'Em caso de diferença entre este resumo e as cláusulas abaixo, valem as cláusulas.');

    t('h', '1. QUEM SÃO AS PARTES');
    if (pj) t('p', `**CLIENTE:** ${d.nome}, empresa inscrita no CNPJ sob o n.º ${fmtCnpj(d.documento)}, com endereço em ${d.endereco}, representada por ${d.repNome}, CPF n.º ${fmtCpf(d.repCpf)}. E-mail: ${d.email}. WhatsApp: ${d.whatsapp}.`);
    else t('p', `**CLIENTE:** ${d.nome}, inscrito(a) no CPF sob o n.º ${fmtCpf(d.documento)}, com endereço em ${d.endereco}. E-mail: ${d.email}. WhatsApp: ${d.whatsapp}.`);
    t('p', `**PRESTADOR:** ${PRESTADOR.nome}, microempreendedor individual (MEI), CNPJ n.º ${PRESTADOR.cnpj}, com endereço na ${PRESTADOR.endereco}.`);
    t('p', 'O CLIENTE e o PRESTADOR fazem este contrato de prestação de serviços, que segue os artigos 593 a 609 do Código Civil e, quando o CLIENTE for consumidor, o Código de Defesa do Consumidor.');

    t('h', '2. O QUE SERÁ FEITO');
    t('p', '2.1. O PRESTADOR vai cuidar das redes sociais do CLIENTE: planejamento, criação de conteúdo, design das publicações, captação e edição de vídeos e relatório mensal.');
    t('p', `2.2. As redes atendidas, as quantidades de cada mês e o que está incluído estão no **Anexo I**, que faz parte deste contrato. O Anexo I segue a proposta ${prop}.`);
    t('p', '2.3. Qualquer serviço fora do Anexo I será orçado à parte e só será feito depois que o CLIENTE aprovar o orçamento por escrito (vale e-mail ou WhatsApp).');
    t('p', '2.4. **O PRESTADOR se compromete a fazer um bom trabalho, mas não pode garantir resultados**, como número de seguidores, curtidas, alcance, clientes ou vendas. Esses resultados dependem também de fatores que o PRESTADOR não controla, como as regras das plataformas, o mercado, o preço e o atendimento do CLIENTE.');

    t('h', '3. QUANTO CUSTA E COMO PAGAR');
    t('p', `3.1. O CLIENTE paga ao PRESTADOR **${valor} por mês**, até o dia ${d.diaVencimento} de cada mês. O primeiro pagamento vence em ${dataBR(d.primeiroPagamento)}.`);
    t('p', `3.2. O pagamento é feito por Pix, na chave CNPJ ${PRESTADOR.cnpj}, ou de outra forma combinada por escrito.`);
    t('p', '3.3. O PRESTADOR emite nota fiscal sempre que a lei exigir ou quando o CLIENTE pedir.');
    t('p', '3.4. Se o CLIENTE achar que vai atrasar, deve avisar o PRESTADOR com pelo menos 5 dias de antecedência. O aviso não cancela as regras de atraso abaixo.');
    t('p', '3.5. Se o pagamento atrasar, o valor em atraso terá: multa de 2%; juros pela taxa legal do Código Civil (art. 406); e correção pelo IPCA, contados do vencimento até o dia do pagamento.');
    t('p', '3.6. Se o atraso passar de 10 dias, o PRESTADOR pode pausar os serviços até o pagamento ser feito. Se passar de 30 dias, o PRESTADOR pode encerrar o contrato, como explica a cláusula 11.');
    t('p', '3.7. O valor mensal é reajustado uma vez por ano, na data de aniversário do contrato, pela inflação dos últimos 12 meses (IPCA).');
    t('p', '3.8. Se o CLIENTE atrasar o envio de materiais, acessos, informações ou aprovações, a mensalidade continua a mesma, e as entregas do mês que ficaram travadas por esse motivo contam como feitas.');
    if (d.condicoes) t('p', `3.9. Condições especiais combinadas na proposta: ${d.condicoes}`);

    t('h', '4. O QUE O CLIENTE PRECISA FAZER');
    ['a) Pagar em dia.',
     'b) Dar ao PRESTADOR acesso às redes sociais, de preferência pelo Gerenciador de Negócios da Meta ou ferramenta parecida, sem precisar passar senhas pessoais.',
     'c) Enviar no prazo combinado as informações, fotos, logotipos e materiais necessários, e só enviar materiais que tenha direito de usar.',
     'd) Garantir local, pessoas e horário para as gravações agendadas.',
     'e) Conferir as informações técnicas sobre seus produtos e serviços, como preços, promoções, resultados de procedimentos e regras do seu conselho profissional (por exemplo, CFM, CFO, CRBM ou ANVISA). O CLIENTE responde pelo que aprova.',
     'f) Ter autorização das pessoas que aparecem nos conteúdos (funcionários, clientes e outras pessoas) para usar a imagem e a voz delas.',
     'g) Avisar o PRESTADOR se mudar algum dado deste contrato.'].forEach(x => t('i', x));

    t('h', '5. O QUE O PRESTADOR PRECISA FAZER');
    ['a) Começar o trabalho em até 5 dias úteis depois da assinatura e do recebimento dos acessos.',
     'b) Fazer as entregas do Anexo I com cuidado, técnica e honestidade.',
     'c) Enviar os conteúdos para aprovação do CLIENTE antes de publicar.',
     'd) Enviar um relatório mensal com os números das redes sociais.',
     'e) Usar os acessos só para este trabalho e mantê-los em segurança.',
     'f) Cuidar apenas do que está neste contrato. Site, e-mail, sistemas e anúncios pagos não fazem parte do serviço, a não ser que estejam no Anexo I.'].forEach(x => t('i', x));

    t('h', '6. APROVAÇÃO DOS CONTEÚDOS');
    t('p', '6.1. O CLIENTE tem **48 horas úteis** para aprovar ou pedir ajustes em cada conteúdo enviado.');
    t('p', '6.2. **Se o CLIENTE não responder nesse prazo, o conteúdo será considerado aprovado** e poderá ser publicado.');
    t('p', `6.3. Cada peça tem direito a ${alt} de ajuste. Ajustes além disso, ou uma mudança completa do pedido inicial, podem ser cobrados à parte, com aviso antes.`);

    t('h', '7. DE QUEM SÃO OS CONTEÚDOS');
    t('p', '7.1. Depois de pagos, os conteúdos finais (artes, textos e vídeos editados) podem ser usados pelo CLIENTE à vontade e sem prazo (Lei de Direitos Autorais, Lei 9.610/1998).');
    t('p', '7.2. Os arquivos de trabalho (projetos editáveis, gravações brutas e materiais não aprovados) continuam sendo do PRESTADOR. Se o CLIENTE quiser recebê-los, as partes combinam por escrito, e pode haver cobrança.');
    t('p', '7.3. O PRESTADOR pode mostrar os trabalhos feitos no seu portfólio e nas suas redes sociais. Se o CLIENTE não quiser, basta avisar por escrito. Informações sigilosas nunca são mostradas.');
    t('p', '7.4. As contas, os perfis e os seguidores são sempre do CLIENTE.');

    t('h', '8. RESPONSABILIDADES');
    t('p', '8.1. O PRESTADOR não responde por problemas que não causou, como: mudanças de regras ou de algoritmo das plataformas; bloqueio, suspensão ou queda de contas por decisão da plataforma; conteúdos publicados pelo próprio CLIENTE ou por outras pessoas; informações e materiais enviados pelo CLIENTE; e perda de acesso causada pela falta de segurança das contas pessoais do CLIENTE.');
    t('p', '8.2. Cada parte responde pelos prejuízos que causar à outra por descumprir este contrato.');
    if (pj) t('p', '8.3. Como o CLIENTE é empresa, a responsabilidade do PRESTADOR por prejuízos fica limitada ao valor de 3 mensalidades, exceto em caso de má-fé ou erro grave.');

    t('h', '9. DADOS PESSOAIS E SIGILO');
    t('p', '9.1. Os dados pessoais do CLIENTE que estão neste contrato são usados só para este contrato, para cobrança e para obrigações fiscais, e são guardados com segurança (Lei Geral de Proteção de Dados, Lei 13.709/2018, art. 7º, incisos II e V).');
    t('p', '9.2. Quando o PRESTADOR tiver acesso a dados de clientes e seguidores do CLIENTE, vai usá-los só para fazer o serviço, seguindo as orientações do CLIENTE. Quando o contrato acabar, o PRESTADOR apaga esses dados, exceto o que a lei mandar guardar.');
    t('p', '9.3. As duas partes guardam segredo sobre as informações sigilosas da outra, como faturamento, estratégias, dados de clientes, senhas e acessos. Esse sigilo vale durante o contrato e por 2 anos depois do fim.');
    t('p', '9.4. Não são sigilosas as informações que: forem publicadas como parte do serviço; já eram públicas; a outra parte autorizar divulgar por escrito; ou forem exigidas por ordem da Justiça ou de autoridade. Neste último caso, quem recebeu a ordem avisa a outra parte assim que puder.');

    t('h', '10. PRAZO E RENOVAÇÃO');
    t('p', `10.1. Este contrato vale por **${prazo}**, a partir da data da assinatura.`);
    t('p', '10.2. No fim do prazo, o contrato é **renovado automaticamente** por outro período igual, quantas vezes for preciso, a não ser que uma das partes avise por escrito, com pelo menos 30 dias de antecedência, que não quer renovar. Não renovar não gera multa.');

    t('h', '11. COMO CANCELAR');
    t('p', '11.1. Qualquer parte pode cancelar a qualquer momento, avisando por escrito com **30 dias de antecedência**. Durante esses 30 dias, o serviço e os pagamentos continuam normalmente.');
    t('p', '11.2. Quem cancelar antes do fim do prazo, sem um motivo do item 11.3, paga à outra parte uma multa de **10% sobre as mensalidades que faltam** até o fim do prazo em andamento.');
    t('p', '11.3. O contrato pode ser encerrado na hora, sem aviso prévio, se: o pagamento atrasar mais de 30 dias; uma das partes descumprir o contrato e não corrigir em até 5 dias úteis depois de avisada por escrito; ou uma das partes fechar a empresa ou entrar em falência. Nesses casos, quem deu motivo ao encerramento paga a multa do item 11.2, e a outra parte não paga nada.');
    t('p', '11.4. Quando o contrato acabar, por qualquer motivo: o CLIENTE paga o que estiver em aberto e os serviços já feitos; o PRESTADOR para de usar os acessos; e o CLIENTE deve remover os acessos ou trocar as senhas.');
    if (!pj) t('p', '11.5. Se este contrato for assinado à distância (pela internet, por exemplo), o CLIENTE pode desistir em até 7 dias corridos depois da assinatura, sem multa, e recebe de volta tudo o que já pagou (Código de Defesa do Consumidor, art. 49).');

    t('h', '12. IMPREVISTOS');
    t('p', '12.1. Ninguém é culpado por não cumprir o contrato por causa de algo imprevisível e inevitável, como desastres naturais ou doença grave (Código Civil, art. 393). Quem for afetado deve avisar a outra parte logo, explicando o que aconteceu e quanto tempo deve durar.');
    t('p', '12.2. Se o problema durar mais de 30 dias, qualquer parte pode encerrar o contrato sem multa, e o CLIENTE paga só o que já foi feito.');

    t('h', '13. OUTRAS REGRAS');
    t('p', '13.1. Este contrato não cria vínculo de emprego entre as partes. O PRESTADOR trabalha com autonomia e paga os próprios impostos e encargos.');
    t('p', '13.2. Mudanças neste contrato só valem por escrito, num termo assinado pelas duas partes (aditivo). O que não estiver previsto aqui será resolvido em comum acordo.');
    t('p', '13.3. Se houver diferença entre este contrato e a proposta, vale este contrato.');
    t('p', '13.4. As comunicações podem ser feitas pelo e-mail ou pelo WhatsApp informados na cláusula 1 e valem como aviso por escrito.');
    t('p', '13.5. Se uma parte deixar passar um descumprimento da outra uma vez, isso não muda o contrato nem tira o seu direito de cobrar depois.');
    t('p', '13.6. Nenhuma parte pode passar este contrato para outra pessoa sem autorização por escrito da outra.');
    t('p', '13.7. As partes aceitam assinar este contrato eletronicamente (por exemplo, pelo gov.br), conforme a Lei 14.063/2020. Assinado assim, ele tem força de título executivo, sem precisar de testemunhas (Código de Processo Civil, art. 784, § 4º).');

    t('h', '14. ONDE RESOLVER DISPUTAS');
    t('p', `14.1. Se houver algum conflito, as partes vão primeiro tentar resolver conversando. Se não der certo, fica escolhida a Comarca de ${PRESTADOR.cidade}, onde o PRESTADOR tem sede. Se o CLIENTE for consumidor pessoa física, ele também pode entrar com ação na cidade onde mora (Código de Defesa do Consumidor, art. 101, inciso I).`);
    t('p', 'Por estarem de acordo, as partes assinam este contrato.');
    t('centro', `${PRESTADOR.cidade}, ${dataExtenso(d.dataAssinatura)}.`);
    B.push({ t: 'assinatura', papel: 'CLIENTE', nome: pj ? `${d.nome}\n${d.repNome}` : d.nome });
    B.push({ t: 'assinatura', papel: 'PRESTADOR', nome: PRESTADOR.nome });
    t('p', '**Testemunhas** (não são necessárias quando o contrato é assinado eletronicamente):');
    t('p', '1. Nome: ______________________________  CPF: ____________________');
    t('p', '2. Nome: ______________________________  CPF: ____________________');

    t('quebra');
    t('titulo', 'ANEXO I – O QUE ESTÁ INCLUÍDO');
    t('p', `Este anexo faz parte do contrato e segue a proposta ${prop}.`);
    t('p', `**Redes sociais atendidas:** ${d.redes}`);
    t('p', '**Entregas por mês:**');
    B.push({ t: 'tabela', larguras: [42, 18, 40], cabecalho: true, linhas: [['Entrega', 'Quantidade por mês', 'Detalhes'], ...d.entregas.map(e => [e.item, e.qtd, e.detalhes || '—'])] });
    t('p', `**Ajustes por peça:** ${alt}, como explica a cláusula 6.`);
    t('p', '**Prazo para o CLIENTE aprovar:** 48 horas úteis. Sem resposta, o conteúdo é considerado aprovado.');
    t('p', '**Não está incluído** (pode ser orçado à parte): gestão de tráfego pago e anúncios (Meta Ads, Google Ads ou outras plataformas), impulsionamentos, criação de site, identidade visual ou logotipo, fotos de produto em estúdio, contratação de modelos, figurino e locação, a não ser que estejam na tabela acima.');
    return B;
  }

  // ---------- PDF (pdfmake) ----------
  function carregarPdfmake() {
    if (window.pdfMake && window.pdfMake.vfs) return Promise.resolve();
    return PDFMAKE.reduce((p, [src, sri]) => p.then(() => new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous';
      s.onload = res; s.onerror = () => rej(new Error('Não consegui carregar o gerador de PDF. Confira a internet e tente de novo.'));
      document.head.appendChild(s);
    })), Promise.resolve());
  }
  const negrito = x => String(x).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(s => s.startsWith('**') ? { text: s.slice(2, -2), bold: true } : s);

  function pdfDef(blocos, titulo) {
    const content = blocos.map(b => {
      switch (b.t) {
        case 'titulo': return { text: b.x, style: 'titulo' };
        case 'h': return { text: b.x, style: 'h' };
        case 'p': return { text: negrito(b.x), style: 'p' };
        case 'i': return { text: negrito(b.x), style: 'p', margin: [16, 0, 0, 6] };
        case 'centro': return { text: b.x, alignment: 'center', margin: [0, 10, 0, 30] };
        case 'quebra': return { text: '', pageBreak: 'after' };
        case 'assinatura': return { stack: [
          { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 260, y2: 0, lineWidth: 0.7 }], alignment: 'center' },
          { text: b.papel, bold: true, alignment: 'center', margin: [0, 4, 0, 0] },
          { text: b.nome, alignment: 'center' }], margin: [0, 26, 0, 18], unbreakable: true, alignment: 'center' };
        case 'tabela': return {
          table: { widths: b.larguras.map(w => w + '%'), headerRows: b.cabecalho ? 1 : 0, dontBreakRows: true,
            body: b.linhas.map((l, ri) => l.map((c, ci) => ({ text: String(c), fontSize: 9.5,
              bold: (b.cabecalho && ri === 0) || (!b.cabecalho && ci === 0),
              fillColor: (b.cabecalho && ri === 0) || (!b.cabecalho && ci === 0) ? '#EDEDED' : null }))) },
          layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => '#999999', vLineColor: () => '#999999',
            paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 3, paddingBottom: () => 3 },
          margin: [0, 2, 0, 8] };
      }
      return '';
    });
    return {
      pageSize: 'A4', pageMargins: [56, 56, 56, 56], info: { title: titulo, author: PRESTADOR.nome },
      defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: 1.22 },
      styles: { titulo: { fontSize: 13, bold: true, alignment: 'center', margin: [0, 0, 0, 12] },
        h: { fontSize: 10.5, bold: true, margin: [0, 10, 0, 5] }, p: { margin: [0, 0, 0, 6] } },
      footer: (pg, total) => ({ text: `Página ${pg} de ${total}`, alignment: 'center', fontSize: 8, color: '#666666', margin: [0, 20, 0, 0] }),
      content,
    };
  }

  // ---------- Word (.docx editável) ----------
  const xesc = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const wr = (x, o = {}) => String(x).split('\n').map((s, i) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${o.sz || 22}"/><w:szCs w:val="${o.sz || 22}"/></w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xesc(s)}</w:t></w:r>`).join('');
  const wruns = (x, o = {}) => String(x).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(s => s.startsWith('**') ? wr(s.slice(2, -2), { ...o, b: true }) : wr(s, o)).join('');
  const wp = (runs, o = {}) => `<w:p><w:pPr>${o.quebra ? '<w:pageBreakBefore/>' : ''}${o.junto ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.antes || 0}" w:after="${o.depois == null ? 120 : o.depois}" w:line="276" w:lineRule="auto"/>${o.recuo ? `<w:ind w:left="${o.recuo}"/>` : ''}${o.centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>${runs}</w:p>`;
  function wtabela(b) {
    const total = 9000, w = b.larguras.map(p => Math.round(total * p / 100));
    const borda = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('') + '</w:tblBorders>';
    const linhas = b.linhas.map((l, ri) => `<w:tr><w:trPr><w:cantSplit/>${b.cabecalho && ri === 0 ? '<w:tblHeader/>' : ''}</w:trPr>` + l.map((c, ci) => {
      const dest = (b.cabecalho && ri === 0) || (!b.cabecalho && ci === 0);
      return `<w:tc><w:tcPr><w:tcW w:w="${w[ci]}" w:type="dxa"/>${dest ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr>${wp(wr(c, { b: dest, sz: 20 }), { depois: 0 })}</w:tc>`;
    }).join('') + '</w:tr>').join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${borda}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${linhas}</w:tbl>${wp('', { depois: 60 })}`;
  }
  function docx(blocos) {
    let quebra = false;
    const corpo = blocos.map(b => {
      const q = quebra; quebra = false;
      switch (b.t) {
        case 'titulo': return wp(wr(b.x, { b: true, sz: 28 }), { centro: true, depois: 240, quebra: q });
        case 'h': return wp(wr(b.x, { b: true }), { antes: 240, junto: true });
        case 'p': return wp(wruns(b.x));
        case 'i': return wp(wruns(b.x), { recuo: 360 });
        case 'centro': return wp(wr(b.x), { centro: true, antes: 200, depois: 600 });
        case 'quebra': quebra = true; return '';
        case 'assinatura': return wp(wr('______________________________________________'), { centro: true, depois: 0, antes: 360 }) +
          wp(wr(b.papel, { b: true }), { centro: true, depois: 0 }) + wp(wr(b.nome), { centro: true, depois: 240 });
        case 'tabela': return wtabela(b);
      }
      return '';
    }).join('');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1440" w:bottom="1418" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    return RoteiroDocx.zip({ ...RoteiroDocx.ARQS_FIXOS, 'word/document.xml': doc });
  }

  // ---------- dados, validação e download ----------
  const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function baixarBlob(blob, nome) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // devolve a lista de problemas (vazia = pode gerar)
  function validar(d) {
    const p = [];
    const req = (v, nome) => { if (!String(v ?? '').trim()) p.push(nome); };
    req(d.nome, d.tipo === 'pj' ? 'razão social' : 'nome completo');
    req(d.endereco, 'endereço'); req(d.email, 'e-mail'); req(d.whatsapp, 'WhatsApp');
    req(d.propostaData, 'data da proposta'); req(d.redes, 'redes sociais'); req(d.dataAssinatura, 'data do contrato');
    req(d.primeiroPagamento, '1º pagamento');
    if (d.tipo === 'pj') {
      if (!cnpjValido(d.documento)) p.push('CNPJ válido');
      req(d.repNome, 'nome do representante');
      if (!cpfValido(d.repCpf)) p.push('CPF válido do representante');
    } else if (!cpfValido(d.documento)) p.push('CPF válido');
    if (!(Number(d.valor) > 0)) p.push('valor mensal');
    const dia = Number(d.diaVencimento); if (!(dia >= 1 && dia <= 31)) p.push('dia de vencimento (1 a 31)');
    if (!(Number(d.prazoMeses) >= 1 && Number(d.prazoMeses) <= 48)) p.push('prazo (1 a 48 meses)');
    if (!(Number(d.alteracoes) >= 0)) p.push('rodadas de ajuste');
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) p.push('e-mail válido');
    if (!d.entregas.length) p.push('pelo menos uma entrega no Anexo I');
    d.entregas.forEach((e, i) => { if (!e.item.trim() || !String(e.qtd).trim()) p.push(`entrega ${i + 1} (nome e quantidade)`); });
    return p;
  }

  function padrao(c) {
    const doc = digitos(c.documento);
    const pv = c.primeiroVencimento || c.dueDate || '';
    return {
      id: 'ct_' + c.id, clienteId: c.id, tipo: doc.length === 14 ? 'pj' : 'pf',
      nome: c.name || '', documento: c.documento || '', endereco: '', email: c.email || '', whatsapp: c.whatsapp || '',
      repNome: '', repCpf: '', propostaNumero: '', propostaData: UI.hoje(),
      valor: c.fee || '', diaVencimento: pv ? String(Number(pv.slice(8, 10))) : '10', primeiroPagamento: pv,
      prazoMeses: c.contratoMeses || 6, redes: 'Instagram', alteracoes: 2, condicoes: '', dataAssinatura: UI.hoje(),
      entregas: [{ item: 'Conteúdos (posts, carrosséis e reels)', qtd: c.quantidadeMes ? String(c.quantidadeMes) : '', detalhes: '' }],
    };
  }

  // ---------- tela ----------
  function abrir(clientId) {
    const c = DB.get('clients', clientId); if (!c) return;
    const salvo = DB.get(COLECAO, 'ct_' + c.id);
    let d = salvo ? { ...padrao(c), ...salvo, entregas: (salvo.entregas || []).map(e => ({ ...e })) } : padrao(c);
    const campo = (nome, rot, v, o = {}) => `<label class="field${o.full ? ' full' : ''}"${o.pj ? ' data-pj' : ''}${o.pf ? ' data-pf' : ''}><span>${rot}</span><input class="input" name="${nome}" value="${esc(v)}"${o.tipo ? ` type="${o.tipo}"` : ''}${o.extra || ''}></label>`;
    const s = UI.sheet({
      title: 'Contrato · ' + esc(c.name), wide: true,
      html: `
        <p class="small soft" style="margin-top:-4px"><i class="fa-solid fa-lock"></i> Os dados ficam só no seu banco privado e o contrato é montado neste navegador. Nada é enviado para IA.</p>
        ${salvo && salvo.geradoEm ? `<p class="tiny muted">Último contrato gerado em ${esc(new Date(salvo.geradoEm).toLocaleString('pt-BR'))} (modelo ${esc(salvo.versaoModelo || '')}).</p>` : ''}
        <div class="seg mt-3 mb-3" data-tipo><button data-v="pf">Pessoa física</button><button data-v="pj">Empresa (CNPJ)</button></div>
        <div class="eyebrow mb-2">Cliente</div>
        <div class="form-grid">
          ${campo('nome', '<span data-pf>Nome completo</span><span data-pj>Razão social</span>', d.nome, { full: true })}
          ${campo('documento', '<span data-pf>CPF</span><span data-pj>CNPJ</span>', d.documento, { extra: ' inputmode="numeric" autocomplete="off"' })}
          ${campo('whatsapp', 'WhatsApp', d.whatsapp, { extra: ' inputmode="tel"' })}
          ${campo('endereco', 'Endereço completo (rua, n.º, bairro, cidade/UF, CEP)', d.endereco, { full: true, extra: ' autocomplete="off"' })}
          ${campo('email', 'E-mail', d.email, { tipo: 'email', full: true })}
          ${campo('repNome', 'Representante (quem assina pela empresa)', d.repNome, { pj: true })}
          ${campo('repCpf', 'CPF do representante', d.repCpf, { pj: true, extra: ' inputmode="numeric" autocomplete="off"' })}
        </div>
        <div class="divider"></div>
        <div class="eyebrow mb-2">Proposta aprovada</div>
        <div class="form-grid">
          ${campo('propostaNumero', 'Número da proposta (opcional)', d.propostaNumero)}
          ${campo('propostaData', 'Aprovada em', d.propostaData, { tipo: 'date' })}
          ${campo('valor', 'Valor mensal (R$)', d.valor, { tipo: 'number', extra: ' step="0.01" min="0" inputmode="decimal"' })}
          ${campo('diaVencimento', 'Dia do vencimento', d.diaVencimento, { tipo: 'number', extra: ' min="1" max="31"' })}
          ${campo('primeiroPagamento', '1º pagamento', d.primeiroPagamento, { tipo: 'date' })}
          ${campo('prazoMeses', 'Prazo (meses)', d.prazoMeses, { tipo: 'number', extra: ' min="1" max="48"' })}
          ${campo('redes', 'Redes atendidas', d.redes, { full: true, extra: ' placeholder="Ex.: Instagram e Facebook"' })}
          ${campo('alteracoes', 'Rodadas de ajuste por peça', d.alteracoes, { tipo: 'number', extra: ' min="0"' })}
          ${campo('dataAssinatura', 'Data do contrato', d.dataAssinatura, { tipo: 'date' })}
          <label class="field full"><span>Condições especiais da proposta (opcional)</span><textarea class="textarea" name="condicoes" rows="2" placeholder="Ex.: primeiro mês com 10% de desconto">${esc(d.condicoes)}</textarea></label>
        </div>
        <div class="divider"></div>
        <div class="row-between mb-2"><div class="eyebrow">Anexo I · entregas por mês</div><button class="btn btn-ghost btn-sm" data-add><i class="fa-solid fa-plus"></i> Entrega</button></div>
        <div data-entregas></div>
        <div class="card card-tight mt-3 small" data-aviso style="display:none"></div>`,
      foot: '<button class="btn btn-ghost" data-close>Fechar</button><button class="btn btn-ghost" data-docx><i class="fa-regular fa-file-word"></i> Word</button><button class="btn btn-white" data-pdf><i class="fa-regular fa-file-pdf"></i> Baixar PDF</button>'
    });

    const desenharEntregas = () => {
      s.$('[data-entregas]').innerHTML = d.entregas.map((e, i) => `
        <div class="form-grid mb-2" data-e="${i}" style="grid-template-columns:minmax(0,1fr) 84px auto;align-items:end">
          <label class="field"><span>Entrega</span><input class="input" data-k="item" value="${esc(e.item)}" placeholder="Ex.: Reels editados"></label>
          <label class="field"><span>Qtd./mês</span><input class="input" data-k="qtd" value="${esc(e.qtd)}" inputmode="numeric"></label>
          <label class="field" style="grid-column:1/-1;order:1"><span>Detalhes</span><input class="input" data-k="detalhes" value="${esc(e.detalhes)}" placeholder="Ex.: até 60 segundos"></label>
          <button class="chip-btn" data-del="${i}" aria-label="Remover entrega"><i class="fa-solid fa-trash"></i></button>
        </div>`).join('') || '<p class="small muted">Nenhuma entrega. Use “+ Entrega”.</p>';
      s.$('[data-entregas]').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { ler(); d.entregas.splice(+b.dataset.del, 1); desenharEntregas(); });
    };
    const mostrarTipo = () => {
      s.$('[data-tipo]').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === d.tipo));
      // style.display (e não hidden): o CSS de .field sobrepõe o atributo hidden
      s.el.querySelectorAll('[data-pj]').forEach(x => { x.style.display = d.tipo === 'pj' ? '' : 'none'; });
      s.el.querySelectorAll('[data-pf]').forEach(x => { x.style.display = d.tipo === 'pf' ? '' : 'none'; });
    };
    const ler = () => {
      const f = UI.formData(s.el);
      ['nome', 'documento', 'whatsapp', 'endereco', 'email', 'repNome', 'repCpf', 'propostaNumero', 'propostaData', 'valor', 'diaVencimento',
       'primeiroPagamento', 'prazoMeses', 'redes', 'alteracoes', 'dataAssinatura', 'condicoes'].forEach(k => { if (k in f) d[k] = String(f[k] ?? '').trim(); });
      d.entregas = [...s.el.querySelectorAll('[data-e]')].map(r => ({
        item: r.querySelector('[data-k=item]').value.trim(), qtd: r.querySelector('[data-k=qtd]').value.trim(), detalhes: r.querySelector('[data-k=detalhes]').value.trim() }));
      return d;
    };
    const salvar = () => { const reg = { ...d, versaoModelo: VERSAO, geradoEm: new Date().toISOString() }; DB.put(COLECAO, reg); };
    const preparar = () => {
      ler();
      const problemas = validar(d);
      const aviso = s.$('[data-aviso]');
      if (problemas.length) { aviso.style.display = ''; aviso.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Falta preencher ou corrigir: <b>' + esc(problemas.join(', ')) + '</b>.'; aviso.scrollIntoView({ block: 'nearest' }); return null; }
      aviso.style.display = 'none';
      salvar();
      return { blocos: montar(d), nome: 'contrato-' + slug(d.nome) + '-' + d.dataAssinatura };
    };

    s.$('[data-tipo]').querySelectorAll('button').forEach(b => b.onclick = () => { ler(); d.tipo = b.dataset.v; mostrarTipo(); });
    s.$('[data-add]').onclick = () => { ler(); d.entregas.push({ item: '', qtd: '', detalhes: '' }); desenharEntregas(); };
    s.$('[data-pdf]').onclick = async () => {
      const r = preparar(); if (!r) return;
      const btn = s.$('[data-pdf]'); btn.disabled = true;
      try {
        await carregarPdfmake();
        // getBlob + link de download (mesmo caminho do Word, funciona também no iPhone)
        const blob = await new Promise(res => window.pdfMake.createPdf(pdfDef(r.blocos, 'Contrato · ' + d.nome)).getBlob(res));
        baixarBlob(blob, r.nome + '.pdf');
        App.toast('Contrato em PDF baixado.', 'ok');
      } catch (e) { App.toast(e.message || 'Erro ao gerar o PDF.', 'err'); }
      finally { btn.disabled = false; }
    };
    s.$('[data-docx]').onclick = () => {
      const r = preparar(); if (!r) return;
      baixarBlob(docx(r.blocos), r.nome + '.docx');
      App.toast('Contrato em Word baixado.', 'ok');
    };
    desenharEntregas(); mostrarTipo();
  }

  window.Contrato = { abrir, montar, validar, extenso, reaisPorExtenso, cpfValido, cnpjValido, VERSAO };
})();
