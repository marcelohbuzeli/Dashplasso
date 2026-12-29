/* =====================================================================
   Metas — quadro e placar.
   Coleções próprias: metas, metas_revisoes · ajustes em metas_config.
   O placar não pede lançamento manual: ele lê o que o sistema já registra
   (CRM, Tasks, Financeiro e hábitos da Home).

   Por que a tela é assim:
   - a ação de hoje vem primeiro; o quadro fica ao lado, como o motivo
     (só fantasiar com o resultado reduz a energia para agir);
   - placar de PROCESSO (o que você controla), visível e conferido toda semana;
   - cada meta tem obstáculo e plano "se–então";
   - sábado é reserva: falhar um dia não derruba a semana.
   ===================================================================== */
(function () {
  'use strict';
  const { esc } = UI;
  const $ = id => document.getElementById(id);
  const hoje = () => UI.hoje();

  // ---------- ajustes ----------
  const PADRAO = {
    porque: '',
    plano: 'Se eu terminei o café, então mando as mensagens antes de abrir o Instagram.',
    abordagens: 0,          // 0 = usa a meta diária do CRM × 5
    conteudos: 5, reunioes: 3, treino: 4, leitura: 5, estudo: 450,
    clientesMes: 0, tetoAno: 0,
    clienteConteudo: 'Marcelo H Buzeli',
    parceiroNome: '', parceiroZap: ''
  };
  const config = () => ({ ...PADRAO, ...(DB.getValue('metas_config', {}) || {}) });
  const salvarConfig = novo => DB.setValue('metas_config', { ...(DB.getValue('metas_config', {}) || {}), ...novo });

  // as metas em si ficam só no banco (este código é público)
  const NIVEL = { piso: { nome: 'Piso', dica: 'inegociável' }, meta: { nome: 'Meta', dica: 'o alvo' }, teto: { nome: 'Teto', dica: 'o sonho' } };
  const HORIZONTE = { virada: { nome: 'A virada', quando: 'até março' }, destino: { nome: 'O destino', quando: 'até dezembro de 2027' } };
  const metas = () => DB.list('metas').slice().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

  // ---------- datas ----------
  const dataLocal = iso => iso ? (String(iso).length === 10 ? iso : new Date(iso).toLocaleDateString('sv-SE')) : '';
  const segundaDe = iso => UI.addDias(iso, -((new Date(iso + 'T12:00').getDay() + 6) % 7));
  const diasDaSemana = () => { const s = segundaDe(hoje()); return Array.from({ length: 7 }, (_, i) => UI.addDias(s, i)); };
  const LETRAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // ---------- o que o sistema já registrou ----------
  function leads() {
    const mapa = new Map();
    ['crm', 'crm_perdidos', 'crm_ganhos'].forEach(c => DB.list(c).forEach(l => mapa.set(String(l.id), l)));
    return [...mapa.values()];
  }
  const datas = {
    abordagens: () => leads().map(l => dataLocal(l.contatoEm)).filter(Boolean),
    respostas: () => leads().map(l => dataLocal(l.respondeuEm)).filter(Boolean),
    reunioes: () => DB.list('tasks').filter(t => UI.T.kind(t) === 'reuniao' && t.date).map(t => t.date),
    conteudos() {
      const quem = norm(config().clienteConteudo);
      return DB.list('tasks').filter(t => UI.T.isConteudo(t) && UI.T.status(t) === 'postado' && t.date && norm(t.client) === quem).map(t => t.date);
    },
    fechados: () => DB.list('crm_ganhos').map(g => dataLocal(g.ganhoEm)).filter(Boolean)
  };
  const porDia = (lista, dias) => dias.map(d => lista.filter(x => x === d).length);

  const habito = id => DB.get('life_habitos', id);
  const valorHabito = (id, d) => Number((DB.get('life_registros', d + '_' + id) || {}).valor) || 0;
  function minutosEstudo(d) {
    const h = habito('h_estudo'), v = valorHabito('h_estudo', d);
    if (!h) return 0;
    if (h.tipo === 'check') return v ? 90 : 0;
    return /^h|hora/i.test(h.unidade || '') ? Math.round(v * 60) : v;
  }

  const metaAbordagens = c => c.abordagens || (Number(DB.getValue('crm_meta_envios', 15)) || 15) * 5;

  function placar() {
    const c = config(), dias = diasDaSemana();
    const linha = (o) => ({ ...o, feito: o.valores.reduce((a, b) => a + b, 0) });
    const dinheiro = [
      linha({ id: 'abordagens', nome: 'Abordagens novas', icone: 'fa-paper-plane', fonte: 'CRM', href: 'crm.html', alvo: metaAbordagens(c), valores: porDia(datas.abordagens(), dias), uteis: true }),
      linha({ id: 'conteudos', nome: 'Conteúdos postados', icone: 'fa-clapperboard', fonte: 'Tasks', href: 'tasks.html', alvo: c.conteudos, valores: porDia(datas.conteudos(), dias), uteis: true }),
      linha({ id: 'reunioes', nome: 'Reuniões', icone: 'fa-handshake', fonte: 'CRM', href: 'crm.html', alvo: c.reunioes, valores: porDia(datas.reunioes().filter(d => d <= hoje()), dias), uteis: true })
    ];
    const base = [];
    if (habito('h_treino')) base.push(linha({ id: 'treino', nome: 'Treino', icone: 'fa-dumbbell', fonte: 'Home', href: 'index.html', alvo: c.treino, unidade: 'dias', valores: dias.map(d => valorHabito('h_treino', d) >= 1 ? 1 : 0) }));
    if (habito('h_leitura')) {
      const min = Number(habito('h_leitura').meta) || 1;
      base.push(linha({ id: 'leitura', nome: 'Leitura', icone: 'fa-book-open', fonte: 'Home', href: 'index.html', alvo: c.leitura, unidade: 'dias', valores: dias.map(d => valorHabito('h_leitura', d) >= min ? 1 : 0) }));
    }
    if (habito('h_estudo')) base.push(linha({ id: 'estudo', nome: 'Estudo', icone: 'fa-graduation-cap', fonte: 'Estudos', href: 'estudos.html', alvo: c.estudo, unidade: 'min', valores: dias.map(minutosEstudo) }));
    return { dias, dinheiro, base };
  }

  // quanto já deveria estar feito até o fim de ontem (sábado e domingo são reserva nas ações de dinheiro)
  function esperado(l, dias) {
    const idx = dias.indexOf(hoje());
    const total = l.uteis ? 5 : 7;
    return Math.floor(l.alvo * Math.min(idx, total) / total);
  }
  function ritmo(l, dias) {
    if (l.alvo <= 0) return { cls: '', txt: '' };
    if (l.feito >= l.alvo) return { cls: 'ok', txt: 'semana batida' };
    const falta = esperado(l, dias) - l.feito;
    if (falta > 0) return { cls: 'atras', txt: `atrás por ${fmt(l, falta)}` };
    return { cls: 'ok', txt: `no ritmo · faltam ${fmt(l, l.alvo - l.feito)}` };
  }
  const fmt = (l, n) => l.unidade === 'min' ? (n >= 60 ? `${Math.floor(n / 60)}h${n % 60 ? String(n % 60).padStart(2, '0') : ''}` : `${n} min`) : l.unidade === 'dias' ? `${n} dia${n === 1 ? '' : 's'}` : String(n);

  // ---------- agora ----------
  function renderAgora() {
    const { dias, dinheiro } = placar(), c = config();
    const idx = dias.indexOf(hoje());
    const restantes = Math.max(1, 5 - Math.min(idx, 4));       // dias úteis que sobram, contando hoje
    const pend = dinheiro.filter(l => l.alvo > 0 && l.feito < l.alvo);
    const abord = dinheiro[0];
    let titulo, sub, href = 'crm.html', rotulo = 'Abrir o CRM';
    if (!pend.length) {
      titulo = 'Semana batida.'; sub = 'O que vier agora é sobra. Descansar também faz parte do plano.';
    } else {
      // abordagem vem primeiro: é o começo de tudo. Se a de hoje já saiu, mostra a próxima pendência.
      const jaHoje = abord.valores[idx] || 0;
      // atraso não vira rajada: o teto do dia protege o número de bloqueio no WhatsApp
      const tetoDia = Math.max(Number(DB.getValue('crm_meta_envios', 15)) || 15, Math.ceil(abord.alvo / 5));
      const cota = Math.min(tetoDia, idx >= 5 ? abord.alvo - abord.feito : Math.ceil((abord.alvo - (abord.feito - jaHoje)) / restantes));
      const faltaHoje = Math.max(0, Math.min(cota - jaHoje, abord.alvo - abord.feito));
      if (faltaHoje > 0) {
        titulo = `Mande ${faltaHoje} abordage${faltaHoje === 1 ? 'm' : 'ns'} hoje`;
        sub = idx >= 5 ? 'Fim de semana é a sua reserva para repor o que faltou.' : `${jaHoje} enviada${jaHoje === 1 ? '' : 's'} hoje · ${abord.feito} de ${abord.alvo} na semana`;
      } else {
        const outra = pend.find(l => l.id !== 'abordagens');
        if (outra && outra.id === 'conteudos') { titulo = 'Agora, o conteúdo'; sub = `Faltam ${outra.alvo - outra.feito} posts nesta semana.`; href = 'tasks.html'; rotulo = 'Abrir as Tasks'; }
        else if (outra) { titulo = 'Agora, marcar reunião'; sub = `Faltam ${outra.alvo - outra.feito}. Responda quem voltou no CRM.`; }
        else { titulo = 'Abordagens de hoje feitas.'; sub = `${abord.feito} de ${abord.alvo} na semana.`; }
      }
    }
    $('mt-agora').innerHTML = `
      <div class="eyebrow">Agora</div>
      <h1 class="h1 mt-2">${esc(titulo)}</h1>
      <p class="small soft mt-2">${esc(sub)}</p>
      <button class="mt-plano" id="b-plano" aria-label="Editar o plano se–então"><i class="fa-solid fa-bolt"></i><span>${esc(c.plano)}</span></button>
      <a class="btn btn-white btn-lg mt-4" href="${UI.keepParams(href)}">${rotulo} <i class="fa-solid fa-arrow-right"></i></a>`;
    $('b-plano').onclick = editarAlvos;
  }

  // ---------- placar da semana ----------
  function linhaHTML(l, dias) {
    const r = ritmo(l, dias), pct = l.alvo > 0 ? Math.min(100, Math.round(l.feito * 100 / l.alvo)) : 0;
    const marca = l.alvo > 0 ? Math.round(esperado(l, dias) * 100 / l.alvo) : 0;
    const celula = (v, i) => {
      const d = dias[i], cls = [v ? 'com' : '', d === hoje() ? 'hoje' : '', d > hoje() ? 'futuro' : '', l.uteis && i >= 5 ? 'reserva' : ''].join(' ');
      const txt = !v ? '' : l.unidade === 'dias' ? '<i class="fa-solid fa-check"></i>' : v;
      return `<span class="mt-cel ${cls}" title="${UI.dataBR(d)}: ${v}"><small>${LETRAS[i]}</small><b>${txt}</b></span>`;
    };
    return `<a class="mt-linha" href="${UI.keepParams(l.href)}">
      <div class="mt-linha-topo"><span class="mt-nome"><i class="fa-solid ${l.icone}"></i>${esc(l.nome)}</span>
        <span class="num mt-qtd"><b>${fmt(l, l.feito)}</b> <span class="muted">/ ${fmt(l, l.alvo)}</span></span></div>
      <div class="mt-barra ${r.cls}"><span style="width:${pct}%"></span>${marca > 0 && marca < 100 ? `<em style="left:${marca}%" title="onde você deveria estar"></em>` : ''}</div>
      <div class="mt-cels">${l.valores.map(celula).join('')}</div>
      <div class="mt-status ${r.cls}">${r.txt}</div>
    </a>`;
  }
  function renderSemana() {
    const { dias, dinheiro, base } = placar();
    $('mt-semana').innerHTML = `
      <div class="card-head"><h2 class="h2">Esta semana</h2><span class="pill num">${UI.diaMes(dias[0])} a ${UI.diaMes(dias[6])}</span></div>
      <div class="eyebrow mb-2">O que move dinheiro</div>
      <div class="mt-linhas">${dinheiro.map(l => linhaHTML(l, dias)).join('')}</div>
      ${base.length ? `<div class="eyebrow mt-6 mb-2">O que sustenta você</div><div class="mt-linhas">${base.map(l => linhaHTML(l, dias)).join('')}</div>` : ''}
      <p class="tiny muted mt-4">Preenche sozinho: envios do CRM, posts marcados como Postado (cliente “${esc(config().clienteConteudo)}”), reuniões agendadas e os hábitos da Home.</p>`;
  }

  // ---------- faturamento e funil ----------
  function receitas(prefixo) {
    return Financas.ativos()
      .filter(l => l.tipo === 'entrada' && l.status === 'pago' && l.conta !== 'Pessoal' && l.categoria !== 'Reembolso' && String(l.data || '').startsWith(prefixo))
      .reduce((a, l) => a + (Number(l.valor) || 0), 0);
  }
  const metasDoMes = () => { try { return JSON.parse(Store.getItem('plasso_monthly_goals') || '{}'); } catch (e) { return {}; } };
  const curto = v => v >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : UI.brl(v).replace(',00', '');

  function funil() {
    const de = UI.addDias(hoje(), -89), janela = l => l.filter(d => d >= de && d <= hoje()).length;
    return { abordagens: janela(datas.abordagens()), respostas: janela(datas.respostas()), reunioes: janela(datas.reunioes()), fechados: janela(datas.fechados()) };
  }
  function renderMotor() {
    const c = config(), mes = hoje().slice(0, 7), noMes = receitas(mes), alvoMes = Number(metasDoMes()[mes] || Store.getItem('plasso_goal') || 0);
    const noAno = receitas('2027'), pctAno = c.tetoAno ? noAno * 100 / c.tetoAno : 0;
    const f = funil();
    const taxa = (a, b) => b ? Math.round(a * 100 / b) + '%' : '–';
    const passo = (n, nome, pct) => `<div class="mt-passo"><b class="num">${n}</b><span>${nome}</span>${pct ? `<em class="num">${pct}</em>` : ''}</div>`;
    let conta;
    if (f.abordagens < 50 || !f.fechados) conta = `Ainda medindo a sua taxa: preciso de 50 abordagens e 1 cliente fechado. Você tem ${f.abordagens} e ${f.fechados}.`;
    else if (!c.clientesMes) conta = `Sua taxa: 1 cliente a cada ${Math.round(f.abordagens / f.fechados)} abordagens. Defina quantos clientes quer por mês para ver o volume semanal.`;
    else conta = `Para fechar ${c.clientesMes} cliente${c.clientesMes > 1 ? 's' : ''} por mês, na sua taxa atual, são cerca de ${Math.ceil(c.clientesMes * (f.abordagens / f.fechados) / 4.3)} abordagens por semana.`;
    $('mt-motor').innerHTML = `
      <div class="card-head"><h2 class="h2">Faturamento</h2><a class="pill" href="${UI.keepParams('finance.html')}">Financeiro <i class="fa-solid fa-arrow-right"></i></a></div>
      <div class="grid g-2">
        <div class="stat"><span class="label">Este mês</span><span class="value">${curto(noMes)}</span>
          ${alvoMes ? `<div class="bar"><span style="width:${Math.min(100, noMes * 100 / alvoMes)}%"></span></div><button class="mt-link" id="b-mes">de ${curto(alvoMes)}</button>` : '<button class="mt-link" id="b-mes">Definir o degrau do mês</button>'}</div>
        <div class="stat"><span class="label">Em 2027 · teto</span><span class="value">${curto(noAno)}</span>
          ${c.tetoAno ? `<div class="bar"><span style="width:${Math.min(100, pctAno)}%"></span></div><span class="hint">de ${curto(c.tetoAno)} · ${pctAno.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>` : '<button class="mt-link" id="b-teto">Definir o teto do ano</button>'}</div>
      </div>
      <hr class="divider">
      <div class="eyebrow mb-2">Seu funil · últimos 90 dias</div>
      <div class="mt-funil">
        ${passo(f.abordagens, 'abordagens')}
        ${passo(f.respostas, 'respostas', taxa(f.respostas, f.abordagens))}
        ${passo(f.reunioes, 'reuniões', taxa(f.reunioes, f.abordagens))}
        ${passo(f.fechados, 'fechados', taxa(f.fechados, f.abordagens))}
      </div>
      <p class="small soft mt-3">${conta}</p>`;
    $('b-mes').onclick = editarAlvos;
    if ($('b-teto')) $('b-teto').onclick = editarAlvos;
  }

  // ---------- quadro ----------
  function progresso(m) {
    if (m.auto === 'faturamento') return { pct: Math.min(100, receitas('2027') * 100 / (m.valor || 1)), txt: `${curto(receitas('2027'))} de ${curto(m.valor)}` };
    const p = m.passos || [], ok = p.filter(x => x.ok).length;
    return { pct: p.length ? ok * 100 / p.length : 0, txt: p.length ? `${ok} de ${p.length} passos` : 'sem passos' };
  }
  function prazoTxt(m) {
    if (!m.prazo) return '';
    const d = UI.dias(hoje(), m.prazo);
    return d > 1 ? `faltam ${d} dias` : d === 1 ? 'vence amanhã' : d === 0 ? 'vence hoje' : `prazo em ${UI.dataBR(m.prazo)} passou`;
  }
  const fotoSegura = f => typeof f === 'string' && f.startsWith('data:image/') ? f : '';
  function cartao(m) {
    const p = progresso(m), feita = p.pct >= 100;
    const prox = (m.passos || []).find(x => !x.ok);
    return `<button class="mt-meta ${feita ? 'feita' : ''}" data-meta="${esc(m.id)}">
      <div class="mt-foto">${fotoSegura(m.foto) ? `<img src="${fotoSegura(m.foto)}" alt="">` : `<i class="fa-solid ${esc(m.icone || 'fa-star')}"></i>`}
        <span class="mt-nivel ${esc(m.nivel)}">${(NIVEL[m.nivel] || NIVEL.meta).nome}</span></div>
      <div class="mt-info">
        <div class="mt-titulo">${esc(m.titulo)}</div>
        <div class="bar"><span style="width:${p.pct}%"></span></div>
        <div class="tiny muted">${esc(p.txt)} · ${esc(prazoTxt(m))}</div>
        ${prox ? `<div class="mt-prox"><i class="fa-solid fa-arrow-right"></i>${esc(prox.t)}</div>` : ''}
      </div></button>`;
  }
  function renderQuadro() {
    const todas = metas();
    $('mt-quadro').innerHTML = Object.entries(HORIZONTE).map(([id, h]) => {
      const l = todas.filter(m => m.horizonte === id);
      if (!l.length) return '';
      return `<div class="mt-horizonte"><div class="row-between mb-2"><h2 class="h2">${h.nome}</h2><span class="small muted">${h.quando}</span></div>
        <div class="mt-metas">${l.map(cartao).join('')}</div></div>`;
    }).join('') || '<div class="card empty"><i class="fa-solid fa-flag-checkered"></i>Nenhuma meta ainda. Toque em + para criar.</div>';
    $('mt-quadro').querySelectorAll('[data-meta]').forEach(b => b.onclick = () => abrirMeta(b.dataset.meta));
  }

  function abrirMeta(id) {
    const m = DB.get('metas', id); if (!m) return;
    const bloco = (rotulo, texto, vazio) => `<div class="mt-bloco"><div class="eyebrow">${rotulo}</div><p class="${texto ? '' : 'muted'}">${esc(texto || vazio)}</p></div>`;
    const s = UI.sheet({
      title: esc(m.titulo),
      html: `
        ${fotoSegura(m.foto) ? `<img class="mt-foto-grande" src="${fotoSegura(m.foto)}" alt="">` : ''}
        <div class="wrap-row mb-3"><span class="pill">${(NIVEL[m.nivel] || NIVEL.meta).nome} · ${(NIVEL[m.nivel] || NIVEL.meta).dica}</span>
          <span class="pill num">${esc(prazoTxt(m))}</span>${m.valor ? `<span class="pill num">${curto(m.valor)}</span>` : ''}</div>
        ${bloco('Por que eu quero', m.porque, 'Escreva o motivo.')}
        ${bloco('O que pode me travar', m.obstaculo, 'Qual é o maior obstáculo, dentro de você?')}
        ${bloco('Meu plano', m.plano, 'Se [situação], então eu [ação].')}
        ${(m.passos || []).length ? `<div class="eyebrow mt-4 mb-2">Passos</div><div class="list">${m.passos.map((p, i) => `<label class="item check"><input type="checkbox" data-passo="${i}" ${p.ok ? 'checked' : ''}><span class="${p.ok ? 'muted' : ''}">${esc(p.t)}</span></label>`).join('')}</div>` : ''}`,
      foot: '<button class="btn btn-ghost" data-foto><i class="fa-solid fa-image"></i> Foto</button><button class="btn btn-white" data-editar>Editar</button><input type="file" accept="image/*" hidden data-arquivo>'
    });
    s.$$('[data-passo]').forEach(ch => ch.onchange = () => {
      const atual = DB.get('metas', id);
      atual.passos[+ch.dataset.passo].ok = ch.checked;
      DB.put('metas', atual);
      ch.nextElementSibling.classList.toggle('muted', ch.checked);
      renderQuadro();
      if (atual.passos.every(p => p.ok)) App.toast('Meta concluída. 🎯', 'ok');
    });
    s.$('[data-foto]').onclick = () => s.$('[data-arquivo]').click();
    s.$('[data-arquivo]').onchange = async e => {
      const arq = e.target.files[0]; if (!arq) return;
      try {
        const foto = await encolher(arq);
        const atual = DB.get('metas', id); atual.foto = foto; DB.put('metas', atual);
        s.close(); renderQuadro(); App.toast('Foto salva.', 'ok');
      } catch (err) { console.warn(err); App.toast('Não consegui ler essa imagem. Tente um JPG ou PNG.', 'err'); }
    };
    s.$('[data-editar]').onclick = () => { s.close(); editarMeta(id); };
  }

  // reduz a foto para caber no banco (lado maior com 900 px)
  async function encolher(arquivo) {
    const img = await createImageBitmap(arquivo);
    const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const tela = document.createElement('canvas');
    tela.width = Math.round(img.width * k); tela.height = Math.round(img.height * k);
    const g = tela.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, tela.width, tela.height);
    g.drawImage(img, 0, 0, tela.width, tela.height);
    return tela.toDataURL('image/jpeg', .8);
  }

  function editarMeta(id) {
    const m = id ? DB.get('metas', id) : { horizonte: 'destino', nivel: 'meta', prazo: '2027-12-31', passos: [] };
    if (!m) return;
    const opcoes = (obj, sel) => Object.entries(obj).map(([v, o]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${o.nome}</option>`).join('');
    const area = (nome, rotulo, valor, dica) => `<label class="field full"><span>${rotulo}</span><textarea class="textarea" name="${nome}" rows="2" style="min-height:64px" placeholder="${dica}">${esc(valor || '')}</textarea></label>`;
    const s = UI.sheet({
      title: id ? 'Editar meta' : 'Nova meta',
      html: `<div class="form-grid">
        <label class="field full"><span>Meta</span><input class="input" name="titulo" value="${esc(m.titulo || '')}" placeholder="Seja específico: o quê, qual modelo, onde"></label>
        <label class="field"><span>Quando</span><select class="select" name="horizonte">${opcoes(HORIZONTE, m.horizonte)}</select></label>
        <label class="field"><span>Nível</span><select class="select" name="nivel">${opcoes(NIVEL, m.nivel)}</select></label>
        <label class="field"><span>Prazo</span><input class="input" type="date" name="prazo" value="${esc(m.prazo || '')}"></label>
        <label class="field"><span>Valor (R$)</span><input class="input" type="number" inputmode="decimal" name="valor" value="${esc(m.valor || '')}"></label>
        ${area('porque', 'Por que eu quero', m.porque, 'O que muda na sua vida')}
        ${area('obstaculo', 'O que pode me travar', m.obstaculo, 'Ex.: deixo a prospecção para depois')}
        ${area('plano', 'Meu plano se–então', m.plano, 'Se [situação], então eu [ação]')}
        <label class="field full"><span>Passos (um por linha)</span><textarea class="textarea" name="passos" rows="5">${esc((m.passos || []).map(p => p.t).join('\n'))}</textarea></label>
      </div>`,
      foot: `${id ? '<button class="btn btn-danger" data-apagar>Apagar</button>' : ''}<button class="btn btn-white" data-salvar>Salvar</button>`
    });
    s.$('[data-salvar]').onclick = () => {
      const f = UI.formData(s.el);
      if (!f.titulo.trim()) { App.toast('Escreva a meta.', 'warn'); return; }
      const antigos = new Map((m.passos || []).map(p => [p.t, p.ok]));
      const lista = f.passos.split('\n').map(t => t.trim()).filter(Boolean).map(t => ({ t, ok: !!antigos.get(t) }));
      DB.put('metas', {
        ordem: Date.now(), foto: '', icone: 'fa-star', ...m, id: id || App.uid('m_'),
        titulo: f.titulo.trim(), horizonte: f.horizonte, nivel: f.nivel, prazo: f.prazo, valor: Number(f.valor) || 0,
        porque: f.porque.trim(), obstaculo: f.obstaculo.trim(), plano: f.plano.trim(), passos: lista
      });
      s.close(); renderQuadro();
    };
    if (id) s.$('[data-apagar]').onclick = () => {
      if (!confirm(`Apagar a meta "${m.titulo}"?`)) return;
      DB.remove('metas', id); s.close(); renderQuadro();
    };
  }

  // ---------- alvos ----------
  function editarAlvos() {
    const c = config(), mes = hoje().slice(0, 7), alvos = metasDoMes();
    const num = (nome, rotulo, valor, dica = '') => `<label class="field"><span>${rotulo}</span><input class="input" type="number" inputmode="numeric" min="0" name="${nome}" value="${esc(valor || '')}" placeholder="${dica}"></label>`;
    const s = UI.sheet({
      title: 'Alvos da semana',
      html: `<div class="form-grid">
        ${num('abordagens', 'Abordagens / semana', c.abordagens, `automático: ${metaAbordagens({ ...c, abordagens: 0 })}`)}
        ${num('conteudos', 'Posts / semana', c.conteudos)}
        ${num('reunioes', 'Reuniões / semana', c.reunioes)}
        ${num('treino', 'Treinos (dias)', c.treino)}
        ${num('leitura', 'Leitura (dias)', c.leitura)}
        ${num('estudo', 'Estudo (min / semana)', c.estudo)}
        ${num('clientesMes', 'Clientes novos / mês', c.clientesMes)}
        ${num('degrau', 'Faturar neste mês (R$)', alvos[mes])}
        ${num('tetoAno', 'Teto de 2027 (R$)', c.tetoAno)}
        <label class="field full"><span>Meu plano se–então</span><textarea class="textarea" name="plano" rows="2" style="min-height:64px">${esc(c.plano)}</textarea></label>
        <label class="field full"><span>Por que 2027</span><textarea class="textarea" name="porque" rows="2" style="min-height:64px">${esc(c.porque)}</textarea></label>
        <label class="field full"><span>Posts contados são os do cliente</span><input class="input" name="clienteConteudo" value="${esc(c.clienteConteudo)}"></label>
        <label class="field"><span>Quem recebe a revisão</span><input class="input" name="parceiroNome" value="${esc(c.parceiroNome)}" placeholder="Nome"></label>
        <label class="field"><span>WhatsApp dessa pessoa</span><input class="input" type="tel" name="parceiroZap" value="${esc(c.parceiroZap)}" placeholder="DDD + número"></label>
      </div>`,
      foot: '<button class="btn btn-white" data-salvar>Salvar</button>'
    });
    s.$('[data-salvar]').onclick = () => {
      const f = UI.formData(s.el);
      const n = k => Math.max(0, Number(f[k]) || 0);
      salvarConfig({
        abordagens: n('abordagens'), conteudos: n('conteudos'), reunioes: n('reunioes'), treino: Math.min(7, n('treino')), leitura: Math.min(7, n('leitura')),
        estudo: n('estudo'), clientesMes: n('clientesMes'), tetoAno: n('tetoAno'),
        plano: f.plano.trim() || PADRAO.plano, porque: f.porque.trim(), clienteConteudo: f.clienteConteudo.trim() || PADRAO.clienteConteudo,
        parceiroNome: f.parceiroNome.trim(), parceiroZap: f.parceiroZap.trim()
      });
      // o degrau do mês é o mesmo "meta do mês" da Home e do Financeiro
      if (f.degrau !== String(alvos[mes] || '')) { alvos[mes] = n('degrau'); Store.setItem('plasso_monthly_goals', JSON.stringify(alvos)); }
      s.close(); render();
    };
  }

  // ---------- revisão da semana ----------
  const revisoes = () => DB.list('metas_revisoes').slice().sort((a, b) => b.semana.localeCompare(a.semana));
  function resumoTexto(extra = {}) {
    const { dias, dinheiro, base } = placar();
    const linhas = [...dinheiro, ...base].map(l => `${l.feito >= l.alvo ? '✅' : '▫️'} ${l.nome}: ${fmt(l, l.feito)} de ${fmt(l, l.alvo)}`);
    return [`Minha semana (${UI.diaMes(dias[0])} a ${UI.diaMes(dias[6])})`, '', ...linhas,
      extra.funcionou ? `\nFuncionou: ${extra.funcionou}` : '', extra.travou ? `Travou: ${extra.travou}` : '', extra.ajuste ? `Na próxima: ${extra.ajuste}` : '']
      .filter((x, i) => x !== '' || i === 1).join('\n');
  }
  function renderRevisao() {
    const semana = segundaDe(hoje()), atual = DB.get('metas_revisoes', 'r_' + semana), c = config();
    const dia = (new Date(hoje() + 'T12:00').getDay() + 6) % 7;   // 0 = segunda
    const hora = !atual && dia >= 4;
    const anteriores = revisoes().filter(r => r.semana !== semana).slice(0, 4);
    $('mt-revisao').classList.toggle('mt-chamar', hora);
    $('mt-revisao').innerHTML = `
      <div class="card-head"><h2 class="h2">Revisão da semana</h2>${atual ? '<span class="pill pill-ok"><i class="fa-solid fa-check"></i> feita</span>' : hora ? '<span class="pill pill-warn">é hoje</span>' : '<span class="pill">sexta</span>'}</div>
      <p class="small soft">20 minutos: olhar o placar, escolher um ajuste e mandar os números para ${c.parceiroNome ? esc(c.parceiroNome) : 'alguém que vai te cobrar'}.</p>
      ${atual && atual.ajuste ? `<p class="small mt-2"><b>Ajuste combinado:</b> ${esc(atual.ajuste)}</p>` : anteriores[0] && anteriores[0].ajuste ? `<p class="small mt-2"><b>Ajuste para esta semana:</b> ${esc(anteriores[0].ajuste)}</p>` : ''}
      <button class="btn ${hora ? 'btn-white' : 'btn-ghost'} btn-block mt-3" id="b-revisar">${atual ? 'Editar revisão' : 'Fazer revisão'}</button>
      ${anteriores.length ? `<div class="list mt-3">${anteriores.map(r => `<div class="item" style="min-height:40px;padding:8px 0"><div class="grow"><div class="small">Semana de ${UI.diaMes(r.semana)}</div><div class="tiny muted">${esc(r.placar || '')}</div></div></div>`).join('')}</div>` : ''}`;
    $('b-revisar').onclick = revisar;
  }
  function revisar() {
    const semana = segundaDe(hoje()), atual = DB.get('metas_revisoes', 'r_' + semana) || {};
    const campo = (nome, rotulo, dica) => `<label class="field"><span>${rotulo}</span><textarea class="textarea" name="${nome}" rows="2" style="min-height:64px" placeholder="${dica}">${esc(atual[nome] || '')}</textarea></label>`;
    const s = UI.sheet({
      title: 'Revisão da semana',
      html: `<pre class="mt-resumo">${esc(resumoTexto())}</pre><div class="stack">
        ${campo('funcionou', 'O que funcionou', '')}
        ${campo('travou', 'O que me travou', 'Sem desculpa e sem culpa: o que aconteceu?')}
        ${campo('ajuste', 'Um ajuste para a próxima', 'Só um. Ex.: prospectar antes da academia')}
      </div>`,
      foot: '<button class="btn btn-ghost" data-salvar>Só salvar</button><button class="btn btn-white" data-enviar><i class="fa-brands fa-whatsapp"></i> Salvar e mandar</button>'
    });
    const guardar = () => {
      const f = UI.formData(s.el), { dinheiro, base } = placar(), todas = [...dinheiro, ...base];
      DB.put('metas_revisoes', { id: 'r_' + semana, semana, funcionou: f.funcionou.trim(), travou: f.travou.trim(), ajuste: f.ajuste.trim(), placar: `${todas.filter(l => l.feito >= l.alvo).length} de ${todas.length} alvos batidos`, feitaEm: new Date().toISOString() });
      return f;
    };
    s.$('[data-salvar]').onclick = () => { guardar(); s.close(); renderRevisao(); App.toast('Revisão salva.', 'ok'); };
    s.$('[data-enviar]').onclick = () => {
      const f = guardar();
      let fone = config().parceiroZap.replace(/\D/g, '');
      if (fone && fone.length <= 11) fone = '55' + fone;
      // abre o WhatsApp com o texto pronto; quem envia é você
      window.open(`https://wa.me/${fone}?text=${encodeURIComponent(resumoTexto(f))}`, '_blank', 'noopener');
      s.close(); renderRevisao();
    };
  }

  function render() {
    $('mt-porque').textContent = config().porque;
    $('mt-porque').hidden = !config().porque;
    renderAgora(); renderSemana(); renderMotor(); renderQuadro(); renderRevisao();
  }

  function iniciar() {
    $('b-nova').onclick = () => editarMeta(null);
    $('b-alvos').onclick = editarAlvos;
    render();
    // voltou para a aba (ou mandou mensagens no CRM em outra): atualiza o placar
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || document.querySelector('.sheet-back')) return;
      await DB.reload(['crm', 'crm_perdidos', 'crm_ganhos', 'tasks', 'life_registros', 'fin_lancamentos', 'metas', 'metas_revisoes']);
      render();
    });
  }

  window.Metas = { iniciar };
})();
