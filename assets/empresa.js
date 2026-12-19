/* =====================================================================
   Empresa — editores compartilhados (Tasks, Calendário, Clientes, Visão geral)
   Coleção "tasks": conteúdos (kind post) e compromissos (reunião, follow-up, evento).
   Mantém compatibilidade com os campos antigos (headline, client, type, date,
   status, drive, roteiro, legenda, observacoes, notes, isRejected...).
   ===================================================================== */
(function () {
  'use strict';
  const { esc, T, STATUS, FORMATOS } = UI;

  const nomesClientes = () => [...new Set([...DB.list('clients').map(c => c.name), ...DB.list('crm').map(l => l.name)].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const datalist = () => `<datalist id="dl-clientes">${nomesClientes().map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;

  // ---------- objetivo (mesmos nomes do Notion) ----------
  const OBJETIVOS = ['Vendas', 'Conexão', 'Desejo', 'Autoridade', 'Educativo', 'Humor', 'Trend', 'Influenciador'];
  // etiqueta colorida do objetivo, para bater o olho no card fechado
  const OBJ_COR = { 'Vendas': '#3ee6a0', 'Conexão': '#ff8fb1', 'Desejo': '#ff7a59', 'Autoridade': '#7aa8ff', 'Educativo': '#5ad1e6', 'Humor': '#ffd23f', 'Trend': '#b58cff', 'Influenciador': '#ff5fd2', 'Influenciadora': '#ff5fd2' };
  const objetivoPill = t => {
    if (!t.objetivo) return '';
    const c = OBJ_COR[t.objetivo] || '#c9c9d6';
    return `<span class="pill pill-obj" style="--obj:${c}"><i class="fa-solid fa-bullseye"></i>${esc(t.objetivo)}</span>`;
  };
  const FORMATOS_ED = [...FORMATOS, 'Reels Teste', 'A definir'];
  // avisos que acompanham o status: urgente (ajuste ou prazo em 48h) e falha ao publicar no Instagram
  const avisos = t => `${T.urgente(t) ? `<span class="pill pill-danger">${t.isRejected ? 'Ajuste' : 'Urgente'}</span>` : ''}${t.fase === 'Falhou' ? '<span class="pill pill-danger"><i class="fa-brands fa-instagram"></i>Falhou</span>' : ''}`;

  // ---------- agentes (Editor de vídeo e Design) ----------
  // O botão só coloca o conteúdo na fila. Quem executa é o agente no Mac (tarefa agendada do Claude),
  // que lê a fila por window.AGENTES_API. Nada roda sem a confirmação.
  const AGENTES = {
    editor: { nome: 'Editor de vídeo', icon: 'fa-film', serve: t => /reel|v[ií]deo/i.test(t.type || '') },
    design: { nome: 'Design', icon: 'fa-pen-ruler', serve: t => /carrossel|est[aá]tico|foto/i.test(t.type || '') }
  };
  const AG_STATUS = { na_fila: 'Na fila', trabalhando: 'Trabalhando', pronto: 'Entregue', erro: 'Com erro' };
  const agenteDe = t => Object.keys(AGENTES).find(k => AGENTES[k].serve(t));
  // conteúdo pronto (ou além): observações, entrega e erro do agente não interessam mais
  const FASES_PRONTO = ['pronto', 'aprovadas', 'agendado', 'postado'];
  const agenteEncerrado = (t, a) => !!a && (a.status === 'erro' || a.status === 'pronto') && FASES_PRONTO.includes(T.status(t));
  function agenteInfo(t) {
    const k = agenteDe(t); if (!k) return '';
    const a = (t.agentes || {})[k]; if (!a || !a.status || agenteEncerrado(t, a)) return '';
    const cor = a.status === 'erro' ? 'pill-danger' : a.status === 'pronto' ? 'pill-ok' : 'pill-warn';
    return `<span class="pill ${cor}" title="${esc([a.observacao ? 'Obs.: ' + a.observacao : '', a.erro || a.resumo || '', a.onde || ''].filter(Boolean).join(' | '))}"><i class="fa-solid ${AGENTES[k].icon}"></i>${AGENTES[k].nome}: ${AG_STATUS[a.status] || a.status}</span>`;
  }
  function botaoAgente(t) {
    const k = agenteDe(t); if (!k) return '';
    const a = (t.agentes || {})[k];
    const ocupado = a && (a.status === 'na_fila' || a.status === 'trabalhando');
    return `<button class="btn btn-ghost" data-agente="${k}" ${ocupado ? 'disabled' : ''}><i class="fa-solid ${AGENTES[k].icon}"></i> ${ocupado ? AG_STATUS[a.status] : 'Chamar ' + AGENTES[k].nome}</button>`;
  }
  function chamarAgente(id, k, onDone) {
    const t = DB.get('tasks', id); const ag = AGENTES[k]; if (!t || !ag) return;
    const aviso = k === 'editor'
      ? (t.drive ? 'O Editor vai usar o material do link do Drive deste conteúdo.' : 'Este conteúdo não tem link do Drive: o Editor vai procurar a pasta BRUTE do cliente.')
      : (t.roteiro || t.legenda ? 'O Design vai usar o roteiro/texto deste conteúdo, sem alterar o texto.' : 'Este conteúdo ainda não tem roteiro ou texto. O Design vai precisar de um texto para montar as lâminas.');
    const s = UI.sheet({
      title: `Chamar o ${ag.nome}?`,
      html: `<div class="card card-tight"><div class="title">${esc(T.titulo(t))}</div><div class="small muted mt-2">${esc([t.client, t.type, t.date ? UI.dataBR(t.date) : ''].filter(Boolean).join(' · '))}</div></div>
        <p class="small soft mt-3">${esc(aviso)}</p>
        <p class="small soft mt-2"><i class="fa-solid fa-images"></i> ${(t.referencias || []).length + Refs.links(t).length ? `Vai junto: ${(t.referencias || []).length} imagem(ns) e ${Refs.links(t).length} link(s) de referência.` : 'Sem referências visuais. Se quiser, adicione no conteúdo antes de chamar.'}</p>
        <label class="field mt-3"><span>Observações para o ${esc(ag.nome)} (opcional)</span>
          <textarea class="textarea" name="obs-agente" rows="4" placeholder="${k === 'editor' ? 'Ex.: sem motion; corte mais seco; usar a trilha da pasta' : 'Ex.: tudo com a fonte Montserrat; usar a foto 3 na capa'}">${esc(((t.agentes || {})[k] || {}).observacao || '')}</textarea></label>
        <p class="small muted mt-2"><i class="fa-solid fa-circle-info"></i> O ${esc(ag.nome)} só começa depois que você confirmar. Ele recebe o formato, o link do Drive, o roteiro, as referências e estas observações.</p>`,
      foot: `<button class="btn btn-ghost" data-nao>Cancelar</button><button class="btn btn-white" data-sim><i class="fa-solid ${ag.icon}"></i> Sim, chamar</button>`
    });
    s.$('[data-nao]').onclick = () => s.close();
    s.$('[data-sim]').onclick = () => {
      const atual = DB.get('tasks', id);
      atual.agentes = { ...(atual.agentes || {}), [k]: { status: 'na_fila', pedidoEm: new Date().toISOString(), observacao: s.$('[name="obs-agente"]').value.trim() } };
      DB.put('tasks', atual); s.close();
      App.toast(`${ag.nome} chamado. O conteúdo entrou na fila.`, 'ok'); onDone && onDone(atual);
    };
  }

  // ---------- Instagram: agendar pela API oficial (Supabase: tabela ig_agendamentos + função instagram-publicar) ----------
  const IG_LIMITE = 50 * 1024 * 1024; // plano gratuito do Supabase: 50 MB por arquivo
  // TRAVA: só publica para cliente com conta do Instagram ligada (tabela ig_contas, tela Empresa > Instagram).
  // A função instagram-publicar confere de novo no servidor, na conta do próprio cliente.
  const IG_CONTAS = {};   // cliente normalizado -> { username, ig_id }
  const igNorm = c => String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const igCliente = t => !!IG_CONTAS[igNorm(t.client)];
  async function carregarContasIG() {
    for (let i = 0; i < 40 && !(window.App && App.supabase && App.user); i++) await new Promise(r => setTimeout(r, 250));   // espera o login
    if (!(window.App && App.supabase && App.user)) return;
    try {
      const { data } = await App.supabase.from('ig_contas').select('cliente,username,ig_id');
      if (data) { Object.keys(IG_CONTAS).forEach(k => delete IG_CONTAS[k]); data.forEach(c => { IG_CONTAS[c.cliente] = c; }); }
    } catch (e) { /* sem a tabela ainda: ninguém publica */ }
  }
  carregarContasIG();
  // a lista é lida ao abrir a página: relê ao voltar para a aba, para um cliente recém-ligado não ficar de fora
  document.addEventListener('visibilitychange', () => { if (!document.hidden) carregarContasIG(); });
  const temMidia = t => (t.midias || []).some(m => m && m.id && (m.tipo === 'video' || m.tipo === 'imagem'));
  const igServe = t => igCliente(t) && (/reel|v[ií]deo|carrossel|est[aá]tico|foto/i.test(t.type || '') || temMidia(t));
  function botaoInstagram(t) {
    if (!igServe(t)) return '';
    const ig = t.instagram || {};
    if (t.linkPost) return `<a class="btn btn-ghost" href="${esc(t.linkPost)}" target="_blank" rel="noopener"><i class="fa-brands fa-instagram"></i> Ver no Instagram</a>`;
    if (ig.status === 'agendado') return `<button class="btn btn-ghost" data-ig><i class="fa-brands fa-instagram"></i> Agendado ${esc(UI.dataBR((ig.publicarEm || '').slice(0, 10)))} ${esc((ig.hora || ''))}</button>`;
    return `<button class="btn btn-ghost" data-ig><i class="fa-brands fa-instagram"></i> Agendar no Instagram</button>`;
  }
  async function paraJpeg(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui ler ' + file.name)); i.src = url; });
      const k = Math.min(1, 1440 / img.naturalWidth);
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
    } finally { URL.revokeObjectURL(url); }
  }
  // Pede ao Jarvis (Mac) para baixar o vídeo do Drive, comprimir se passar de 50 MB e subir para o Storage.
  // Devolve o caminho do arquivo em "postagens".
  // a função instagram-publicar já sabe ler vídeo direto do Drive? (versões antigas respondem erro)
  async function servidorLeDrive() {
    try { const r = await App.supabase.functions.invoke('instagram-publicar', { body: { modo: 'versao' } }); return !!(r.data && r.data.drive); } catch (e) { return false; }
  }
  // o servidor sabe baixar imagens do Drive e converter para JPEG? (versões antigas não)
  async function servidorLeImagens() {
    try { const r = await App.supabase.functions.invoke('instagram-publicar', { body: { modo: 'versao' } }); return !!(r.data && r.data.imagens); } catch (e) { return false; }
  }
  async function videoDoDrive(taskId, m, st) {
    const jobId = 'v_' + String(taskId).replace(/[^\w-]/g, '_') + '_' + Date.now();
    DB.put('ig_videos', { id: jobId, taskId, driveId: m.id, nome: m.nome || '', status: 'na_fila', pedidoEm: new Date().toISOString() });
    await DB.flush();
    const ini = Date.now();
    try {
      for (;;) {
        await new Promise(r => setTimeout(r, 3000));
        const { data } = await App.supabase.from('records').select('data').eq('collection', 'ig_videos').eq('id', jobId).maybeSingle();
        const a = data && data.data;
        if (a && a.status === 'pronto' && a.caminho) return a.caminho;
        if (a && a.status === 'erro') throw new Error(a.erro || 'O Jarvis não conseguiu preparar o vídeo.');
        const espera = Math.round((Date.now() - ini) / 1000);
        if (espera > 25 * 60) throw new Error('Demorou demais. Tente de novo ou escolha o arquivo manualmente.');
        const fase = !a || a.status === 'na_fila'
          ? (espera > 60 ? 'Esperando o Jarvis (confira se ele está ligado no Mac)…' : 'Pedido enviado ao Jarvis…')
          : (a.msg || 'Preparando o vídeo…');
        st(`<span class="live">●</span> ${esc(fase)} <span class="muted">(${espera}s)</span>`);
      }
    } finally { try { DB.remove('ig_videos', jobId); } catch (e) { /* o Jarvis já terminou */ } }
  }

  function agendarInstagram(id, onDone, _buscou) {
    const t = DB.get('tasks', id); if (!t) return;
    if (!(window.App && App.supabase && App.user)) { App.toast('Agendar no Instagram só funciona com o banco ligado.', 'warn'); return; }
    if (!igCliente(t)) {
      // pode ser só a lista antiga (cliente ligado depois que a página abriu): relê antes de recusar
      carregarContasIG().then(() => {
        if (igCliente(t)) agendarInstagram(id, onDone);
        else App.toast(`O Instagram de ${t.client || 'este cliente'} não está conectado. Ligue a conta em Empresa > Instagram.`, 'warn');
      });
      return;
    }
    const ig = t.instagram || {};
    if (!_buscou && !temMidia(t) && t.drive && !UI.linkProblema(t.drive)) {
      App.toast('Buscando os arquivos no Drive…', 'ok');
      UI.driveBuscar(t.drive).then(m => {
        const a = DB.get('tasks', id);
        if (a && Array.isArray(m) && m.length) { a.midias = m; a.midiasEm = new Date().toISOString(); DB.put('tasks', a); DB.flush(); }
        agendarInstagram(id, onDone, true);
      }).catch(() => agendarInstagram(id, onDone, true));
      return;
    }
    const _vid = (t.midias || []).some(m => m && m.tipo === 'video' && m.id && m.id !== 'demo-video');
    const _img = (t.midias || []).some(m => m && m.tipo === 'imagem' && m.id);
    // decide pelo que há no card: só vídeo(s) => Reels, mesmo que o tipo esteja como Carrossel/A definir
    const ehReel = /reel|v[ií]deo/i.test(t.type || '') || (_vid && !_img);
    // vídeo já carregado do Drive: não precisa escolher o arquivo de novo
    // o card pode ter brutos da câmera misturados com o vídeo final: sugere o que NÃO parece bruto (o último, se houver mais de um) e deixa trocar
    const bruto = m => /^[A-Z]\d{3}_\d{4,}_|^(IMG|MVI|DSC|PXL|MOV|VID|GX|GH|DJI)[_-]?\d/i.test(m.nome || '');
    const videosDrive = ehReel ? (t.midias || []).filter(m => m && m.tipo === 'video' && m.id && m.id !== 'demo-video') : [];
    const videoDrive = videosDrive.length ? ([...videosDrive].reverse().find(m => !bruto(m)) || videosDrive[videosDrive.length - 1]) : null;
    // post de imagem: as imagens já carregadas no card (vêm do Drive) são baixadas e convertidas pelo servidor
    const imagensDrive = !ehReel ? (t.midias || []).filter(m => m && m.tipo === 'imagem' && m.id) : [];
    const s = UI.sheet({
      title: 'Agendar no Instagram',
      html: `<div class="card card-tight"><div class="title">${esc(T.titulo(t))}</div><div class="small muted mt-2">${esc([t.client, t.type].filter(Boolean).join(' · '))}</div></div>
        ${ig.status === 'agendado' ? `<p class="small mt-3" style="color:#9fe0b0"><i class="fa-solid fa-clock"></i> Já agendado para ${esc(UI.dataBR((ig.publicarEm || '').slice(0, 10)))} às ${esc(ig.hora || '')}. Para trocar, cancele e agende de novo.</p>` : ''}
        <div class="grid mt-3" style="grid-template-columns:1fr 1fr;gap:12px">
          <label class="field"><span>Dia</span><input class="input" type="date" name="ig-dia" value="${esc((ig.publicarEm || t.date || '').slice(0, 10))}"></label>
          <label class="field"><span>Hora</span><input class="input" type="time" name="ig-hora" value="${esc(ig.hora || T.hora(t) || '18:30')}"></label>
        </div>
        <label class="field mt-3"><span>Legenda</span><textarea class="textarea" name="ig-legenda" rows="5">${esc(t.legenda || t.caption || '')}</textarea></label>
        ${videoDrive ? `<div class="card card-tight mt-3 small"><i class="fa-brands fa-google-drive"></i> <b>Vídeo do Drive:</b> ${videosDrive.length > 1 ? `<select class="select mt-2" name="ig-drive">${videosDrive.map(m => `<option value="${esc(m.id)}" ${m.id === videoDrive.id ? 'selected' : ''}>${esc(m.nome || 'vídeo')}</option>`).join('')}</select><div class="tiny muted mt-1">Este card tem ${videosDrive.length} vídeos. Confira se está marcado o vídeo FINAL, não um bruto.</div>` : esc(videoDrive.nome || 'vídeo')}<div class="muted mt-1">Vai direto do Drive para o Instagram, sem compressão e sem limite de 50 MB (vale o limite do Instagram). Se o servidor ainda não tiver essa função, o Jarvis prepara o vídeo no Mac e comprime só se passar de 50 MB. Para usar outro arquivo, escolha abaixo.</div></div>` : ''}
        ${imagensDrive.length ? `<div class="card card-tight mt-3 small"><i class="fa-brands fa-google-drive"></i> <b>${imagensDrive.length} imagem(ns) do Drive, nesta ordem:</b><div class="muted mt-1">${imagensDrive.slice(0, 10).map((m, i) => `${i + 1}. ${esc(m.nome || 'imagem')}`).join('<br>')}</div><div class="muted mt-1">O Dashplasso baixa e converte para JPEG sozinho na hora de agendar. Para usar outros arquivos, escolha abaixo.</div></div>` : ''}
        <label class="field mt-3"><span>${ehReel ? (videoDrive ? 'Outro vídeo (opcional, MP4 até 50 MB)' : 'Vídeo final (MP4, até 50 MB)') : (imagensDrive.length ? 'Outras imagens (opcional, na ordem, até 10)' : 'Imagens do post, na ordem (até 10)')}</span>
          <input class="input" type="file" name="ig-arquivos" accept="${ehReel ? 'video/mp4,video/quicktime' : 'image/*'}" ${ehReel ? '' : 'multiple'}></label>
        <p class="tiny muted mt-2">Publica no Instagram @${esc(IG_CONTAS[igNorm(t.client)].username || '')}. O post sai sozinho no horário (o Dashplasso confere a cada 5 minutos) e o card vira "Postado" com o link.</p>
        <div class="mt-3" data-ig-conf></div>
        <p class="small mt-2" data-ig-status></p>`,
      foot: `${ig.status === 'agendado' ? '<button class="btn btn-danger" data-ig-cancelar>Cancelar agendamento</button>' : ''}<button class="btn btn-ghost" data-nao>Fechar</button>${ig.status === 'agendado' ? '' : '<button class="btn btn-white" data-ig-ok><i class="fa-brands fa-instagram"></i> Agendar</button>'}`
    });
    const st = msg => { s.$('[data-ig-status]').innerHTML = msg; };
    // conferência ao vivo: situação do agendamento + token, conta, cliente e arquivo (sem publicar)
    const conferir = async () => {
      const box = s.$('[data-ig-conf]'); if (!box || !ig.agendamentoId) return;
      box.innerHTML = '<div class="card card-tight small soft"><span class="live">●</span> Conferindo o agendamento…</div>';
      try {
        const r = await App.supabase.functions.invoke('instagram-publicar', { body: { modo: 'conferir', id: ig.agendamentoId } });
        let d = r.data; if (r.error) { try { d = await r.error.context.json(); } catch (e) { d = { ok: false, itens: [{ ok: false, texto: r.error.message }] }; } }
        const linhas = (d.itens || []).map(i => `<div>${i.ok ? '<span style="color:#7fe0a0">✓</span>' : '<span style="color:#ff9aa7">✗</span>'} ${esc(i.texto)}</div>`).join('');
        const topo = d.status === 'publicado'
          ? `<b style="color:#7fe0a0">Publicado.</b> ${d.permalink ? `<a href="${esc(d.permalink)}" target="_blank" rel="noopener">Ver no Instagram</a>` : ''}`
          : d.ok ? '<b style="color:#7fe0a0">Tudo certo: vai sair no horário.</b>' : '<b style="color:#ff9aa7">Atenção: tem algo que impede a publicação.</b>';
        box.innerHTML = `<div class="card card-tight small">${topo}<div class="mt-2 soft">${linhas}</div><button class="btn btn-ghost btn-sm mt-2" data-ig-reconf><i class="fa-solid fa-rotate"></i> Conferir de novo</button></div>`;
        s.$('[data-ig-reconf]').onclick = conferir;
      } catch (e) { box.innerHTML = `<div class="card card-tight small" style="color:#ff9aa7">Não consegui conferir: ${esc(e.message)}</div>`; }
    };
    conferir();
    s.$('[data-nao]').onclick = () => s.close();
    const canc = s.$('[data-ig-cancelar]');
    if (canc) canc.onclick = async () => {
      const { error } = await App.supabase.from('ig_agendamentos').update({ status: 'cancelado' }).eq('id', ig.agendamentoId).eq('status', 'agendado');
      if (error) { st(`<span style="color:#ff9aa7">${esc(error.message)}</span>`); return; }
      const a = DB.get('tasks', id); a.instagram = { ...ig, status: 'cancelado' }; if (a.status === 'agendado') a.status = 'aprovadas'; a.fase = ''; DB.put('tasks', a); await DB.flush();
      s.close(); App.toast('Agendamento cancelado.', 'ok'); onDone && onDone(a);
    };
    const ok = s.$('[data-ig-ok]');
    if (ok) ok.onclick = async () => {
      const dia = s.$('[name=ig-dia]').value, hora = s.$('[name=ig-hora]').value || '18:30';
      const files = [...s.$('[name=ig-arquivos]').files];
      if (!dia) { st('<span style="color:#ffd28a">Escolha o dia.</span>'); return; }
      if (!files.length && !videoDrive && !imagensDrive.length) { st('<span style="color:#ffd28a">Escolha o arquivo final.</span>'); return; }
      const quando = new Date(`${dia}T${hora}:00`);
      if (quando.getTime() < Date.now() - 60000) { st('<span style="color:#ffd28a">Esse horário já passou.</span>'); return; }
      if (files.length > 10) { st('<span style="color:#ffd28a">No máximo 10 imagens.</span>'); return; }
      ok.disabled = true;
      try {
        const caminhos = [];
        if (!files.length && videoDrive) {
          // preferência: direto do Drive para o Instagram (sem guardar no Supabase, sem limite de 50 MB)
          const sel = s.$('[name=ig-drive]');
          const escolhido = (sel && videosDrive.find(m => m.id === sel.value)) || videoDrive;
          caminhos.push(await servidorLeDrive() ? 'drive:' + escolhido.id : await videoDoDrive(id, escolhido, st));
        }
        if (!files.length && imagensDrive.length) {
          if (!(await servidorLeImagens())) throw new Error('O servidor ainda não sabe baixar imagens do Drive (falta publicar a função instagram-publicar). Escolha os arquivos manualmente.');
          st(`<span class="live">●</span> Baixando e convertendo ${Math.min(imagensDrive.length, 10)} imagem(ns) do Drive…`);
          const { data, error } = await App.supabase.functions.invoke('instagram-publicar', { body: { modo: 'importar', ids: imagensDrive.slice(0, 10).map(m => m.id) } });
          let msg = error && error.message; if (error) { try { msg = (await error.context.json()).erro || msg; } catch (e) { /* mantém a mensagem */ } }
          if (error || !data || !data.caminhos) throw new Error(msg || 'Não consegui importar as imagens do Drive.');
          caminhos.push(...data.caminhos);
        }
        for (const [i, f] of files.entries()) {
          const video = /^video\//.test(f.type) || /\.(mp4|mov)$/i.test(f.name);
          const blob = video ? f : await paraJpeg(f);
          if (blob.size > IG_LIMITE) throw new Error(`${f.name} tem ${(blob.size / 1048576).toFixed(0)} MB. O limite é 50 MB: exporte uma versão 1080p mais leve.`);
          st(`<span class="live">●</span> Enviando ${i + 1} de ${files.length}…`);
          const nome = (video ? f.name : f.name.replace(/\.\w+$/, '') + '.jpg').normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80);
          const caminho = `${App.user.id}/${Date.now()}-${i + 1}-${nome}`;
          const { error } = await App.supabase.storage.from('postagens').upload(caminho, blob, { contentType: video ? 'video/mp4' : 'image/jpeg', upsert: false });
          if (error) throw new Error(error.message);
          caminhos.push(caminho);
        }
        const tipo = ehReel ? 'REELS' : (caminhos.length > 1 ? 'CAROUSEL' : 'IMAGE');
        const legenda = s.$('[name=ig-legenda]').value;
        // trava contra post duplicado: se este card já tem um agendamento ativo, não cria outro
        const { data: jaTem } = await App.supabase.from('ig_agendamentos').select('id,publicar_em').eq('task_id', id).in('status', ['agendado', 'processando']).limit(1);
        if (jaTem && jaTem.length) throw new Error('Este conteúdo já está agendado no Instagram (' + new Date(jaTem[0].publicar_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '). Cancele o agendamento antes de criar outro.');
        const { data, error } = await App.supabase.from('ig_agendamentos').insert({ task_id: id, tipo, legenda, midias: caminhos, publicar_em: quando.toISOString() }).select('id').single();
        if (error) throw new Error(error.message);
        const a = DB.get('tasks', id);
        a.instagram = { agendamentoId: data.id, status: 'agendado', publicarEm: dia, hora };
        a.status = 'agendado'; a.fase = ''; // status automático: agendado no Instagram
        if (!a.legenda) a.legenda = legenda;
        DB.put('tasks', a); await DB.flush();
        s.close(); App.toast(`Agendado no Instagram: ${UI.dataBR(dia)} às ${hora}. Conferindo…`, 'ok'); onDone && onDone(a);
        setTimeout(() => agendarInstagram(id, onDone), 300);
      } catch (e) { st(`<span style="color:#ff9aa7">${esc(e.message)}</span>`); ok.disabled = false; }
    };
  }
  // ---------- referências visuais (imagens no Storage "referencias" + links) ----------
  const REF_BUCKET = 'referencias';
  const Refs = {
    ok() { return !!(window.App && App.configured && App.supabase && App.user); },
    // reduz para no máx. 1600 px e salva em JPEG (fotos do iPhone, PNG, HEIC, WebP)
    async reduzir(file) {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui ler ' + file.name)); i.src = url; });
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
        return { blob, w: c.width, h: c.height };
      } finally { URL.revokeObjectURL(url); }
    },
    async enviar(file, taskId) {
      if (!Refs.ok()) throw new Error('Envio de imagens só funciona com o banco ligado.');
      const { blob, w, h } = await Refs.reduzir(file);
      const path = `${App.user.id}/${String(taskId).replace(/[^\w-]/g, '_')}/${App.uid('r_')}.jpg`;
      const { error } = await App.supabase.storage.from(REF_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw new Error(/bucket|not found/i.test(error.message) ? 'Falta criar o espaço "referencias" no Supabase (rode de novo o supabase/schema.sql).' : error.message);
      return { path, nome: file.name, w, h, em: new Date().toISOString() };
    },
    async urls(paths, segundos = 3600) {
      if (!Refs.ok() || !paths.length) return {};
      const { data, error } = await App.supabase.storage.from(REF_BUCKET).createSignedUrls(paths, segundos);
      if (error) return {};
      return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    },
    async apagar(paths) { if (Refs.ok() && paths.length) await App.supabase.storage.from(REF_BUCKET).remove(paths); },
    links: t => String(t.referenciasLinks || '').split(/\s+/).filter(x => /^https?:\/\//.test(x))
  };

  // fila para os agentes (usada pelas tarefas agendadas do Claude no navegador do app)
  window.AGENTES_API = {
    fila(k) {
      return DB.list('tasks').filter(t => t.agentes && t.agentes[k] && t.agentes[k].status === 'na_fila')
        .map(t => ({ id: t.id, cliente: t.client, titulo: T.titulo(t), headline: t.headline, formato: t.type, objetivo: t.objetivo || '', data: t.date, drive: t.drive || '', roteiro: t.roteiro || '', legenda: t.legenda || t.caption || '', observacoes: t.observacoes || '', observacaoAgente: t.agentes[k].observacao || '', pedidoEm: t.agentes[k].pedidoEm, referencias: (t.referencias || []).length, referenciasLinks: Refs.links(t) }));
    },
    // links temporários (válidos por 1 h) para baixar as imagens de referência de um conteúdo
    async referencias(id) {
      const t = DB.get('tasks', id); if (!t) return { imagens: [], links: [] };
      const lista = t.referencias || [];
      const u = await Refs.urls(lista.map(r => r.path));
      return { imagens: lista.map(r => ({ nome: r.nome, url: u[r.path] || null, largura: r.w, altura: r.h })), links: Refs.links(t) };
    },
    async atualizar(id, k, dados) {
      const t = DB.get('tasks', id); if (!t) return 'não encontrado';
      t.agentes = { ...(t.agentes || {}), [k]: { ...((t.agentes || {})[k] || {}), ...dados, atualizadoEm: new Date().toISOString() } };
      if (dados.drive) t.drive = dados.drive;
      if (dados.fase) t.fase = dados.fase;
      DB.put('tasks', t); await DB.flush(); return 'ok';
    }
  };

  function card(t, { showClient = true } = {}) {
    const st = T.statusInfo(T.status(t));
    const capa = UI.capaUrl(t);
    return `
      <button class="card card-tight card-link tcard st-${T.status(t)} ${t.isRejected ? 'rejected' : ''}" data-task="${esc(t.id)}" style="text-align:left;width:100%">
        <div class="row-between" style="align-items:flex-start">
          <div class="row" style="align-items:flex-start;min-width:0">${capa ? `<img src="${capa}" alt="" loading="lazy" onerror="this.remove()" style="width:48px;height:60px;object-fit:cover;border-radius:10px;flex-shrink:0;background:#111">` : ''}<div class="title">${esc(T.titulo(t))}${(t.midias || []).length > 1 ? `<span class="muted small"> · ${t.midias.length} arquivos</span>` : ''}</div></div>
          <span class="pill ${st.pill}" style="flex-shrink:0">${st.label}</span>
        </div>
        <div class="row mt-2 small muted" style="flex-wrap:wrap;gap:6px 10px">
          ${avisos(t)}
          ${showClient && t.client ? `<span><i class="fa-solid fa-user tiny"></i> ${esc(t.client)}</span>` : ''}
          ${t.type ? `<span><i class="fa-solid fa-clapperboard tiny"></i> ${esc(t.type)}</span>` : ''}
          ${t.date ? `<span><i class="fa-regular fa-calendar tiny"></i> ${UI.quando(t.date)}</span>` : ''}
          ${objetivoPill(t)}
          ${UI.linkOk(t.drive) ? '<span><i class="fa-brands fa-google-drive tiny"></i> Drive</span>' : t.drive ? '<span style="color:#ff9aa7"><i class="fa-solid fa-link-slash tiny"></i> Link do Drive inválido</span>' : ''}
          ${(t.referencias || []).length + Refs.links(t).length ? `<span><i class="fa-solid fa-images tiny"></i> ${(t.referencias || []).length + Refs.links(t).length} ref.</span>` : ''}
        </div>
        ${agenteInfo(t) ? `<div class="mt-2">${agenteInfo(t)}</div>` : ''}
        ${t.isRejected && t.notes ? `<div class="small mt-2" style="color:#ff9aa7">${esc(String(t.notes).replace(/^Reprovado pelo cliente:\s*/, 'Cliente pediu: '))}</div>` : ''}
      </button>`;
  }

  // ---------- editor de conteúdo ----------
  function editarConteudo(id, defaults = {}, onDone) {
    const novo = !id;
    const t = novo ? { id: T.novoId(), kind: 'post', status: 'planejamento', isRejected: false, type: 'Reels', headline: '', client: '', date: UI.hoje(), ...defaults } : { ...DB.get('tasks', id) };
    if (!t || !t.id) return App.toast('Conteúdo não encontrado.', 'err');
    const st = T.status(t);
    const s = UI.sheet({
      title: novo ? 'Novo conteúdo' : 'Conteúdo',
      wide: true,
      onClose: () => aoFechar(),
      html: `${datalist()}
        <div class="form-grid">
          <label class="field full"><span>Título / headline</span><input class="input" name="headline" value="${esc(t.headline || '')}" placeholder="Ex.: 3 sinais de que sua pele precisa de cuidado"></label>
          <label class="field"><span>Cliente</span><input class="input" name="client" list="dl-clientes" value="${esc(t.client || '')}" autocomplete="off"></label>
          <label class="field"><span>Formato</span><select class="select" name="type">${[...new Set([...FORMATOS_ED, t.type].filter(Boolean))].map(f => `<option ${f === t.type ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
          <label class="field"><span>Data da postagem</span><input class="input" type="date" name="date" value="${esc(t.date || '')}"></label>
          <label class="field"><span>Status</span><select class="select" name="status">${STATUS.map(x => `<option value="${x.id}" ${x.id === st ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label>
          <label class="field"><span>Objetivo</span><select class="select" name="objetivo"><option value="">—</option>${[...new Set([...OBJETIVOS, t.objetivo].filter(Boolean))].map(o => `<option ${o === t.objetivo ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
          <div class="full midia-box">
            <label class="field"><span><i class="fa-brands fa-google-drive"></i> Link do Drive com o material (pasta ou arquivo)</span>
              <div class="row"><input class="input grow" type="url" name="drive" value="${esc(t.drive || '')}" placeholder="Cole o link da pasta do Drive"><button type="button" class="btn btn-ghost" data-buscar>Buscar</button></div></label>
            <p class="tiny muted mt-2" data-midia-status>${(t.midias || []).length ? `${t.midias.length} arquivo(s) carregado(s) do Drive.` : 'Cole o link e as fotos/vídeos aparecem aqui, na ordem do Drive. A pasta precisa estar como "Qualquer pessoa com o link".'}</p>
            <div class="mt-3" data-midia>${UI.carrossel(t.midias)}</div>
          </div>
          <label class="field full"><span>Roteiro / descrição</span><textarea class="textarea" name="roteiro" rows="6">${esc(t.roteiro || '')}</textarea></label>
          <div class="full">
            <label class="field"><span>Legenda</span><textarea class="textarea" name="legenda" rows="4">${esc(t.legenda || t.caption || '')}</textarea></label>
            <div class="row mt-2" style="flex-wrap:wrap;gap:8px">
              <button type="button" class="btn btn-ghost btn-sm" data-legenda-ia><i class="fa-solid fa-wand-magic-sparkles"></i> Escrever legenda</button>
              <input class="input grow" style="height:36px;min-width:180px;font-size:13px" data-legenda-pedido placeholder="Pedido opcional (ex.: mais leve, termina com pergunta)">
            </div>
            <p class="tiny muted mt-2" data-legenda-status>A IA lê o roteiro, as fotos do Drive e o tom de voz do cliente. Clique de novo para outra versão.</p>
          </div>
          <label class="field full"><span>Observações</span><textarea class="textarea" name="observacoes" rows="2">${esc(t.observacoes || '')}</textarea></label>
          <div class="full midia-box">
            <div class="field"><span><i class="fa-solid fa-images"></i> Referências para o Design / Editor</span></div>
            <p class="tiny muted mt-1">Prefira enviar a imagem (.jpg ou .png, print serve). Links do Instagram e do Pinterest muitas vezes pedem login e o agente não consegue abrir.</p>
            <div data-refs style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"></div>
            <div class="row mt-2" style="flex-wrap:wrap;gap:8px">
              <label class="btn btn-ghost btn-sm" style="cursor:pointer"><i class="fa-solid fa-upload"></i> Enviar imagens<input type="file" accept="image/*" multiple hidden data-ref-file></label>
              <span class="tiny muted" data-ref-status></span>
            </div>
            <label class="field mt-3"><span>Links de referência (um por linha)</span><textarea class="textarea" name="referenciasLinks" rows="2" placeholder="https://pin.it/…&#10;https://www.instagram.com/p/…">${esc(t.referenciasLinks || '')}</textarea></label>
          </div>
          ${t.isRejected ? `<div class="full card card-tight" style="border-color:rgba(255,90,110,.4)"><div class="small" style="color:#ff9aa7"><i class="fa-solid fa-rotate-left"></i> ${esc(t.notes || 'Ajuste pedido pelo cliente')}</div><label class="check mt-2 small"><input type="checkbox" name="resolvido"> Ajuste feito (tirar o aviso)</label></div>` : ''}
        </div>
        ${t.tempoGasto ? `<p class="muted small mt-3"><i class="fa-solid fa-stopwatch"></i> Tempo gasto no Modo Trabalho: ${Math.round(t.tempoGasto / 60)} min</p>` : ''}`,
      foot: `${novo ? '' : '<button class="btn btn-danger" data-del><i class="fa-solid fa-trash"></i></button>'}${novo ? '' : botaoAgente(t)}${novo ? '' : botaoInstagram(t)}${UI.linkOk(t.drive) ? `<a class="btn btn-ghost" href="${esc(t.drive)}" target="_blank" rel="noopener"><i class="fa-brands fa-google-drive"></i> Drive</a>` : ''}${novo ? '' : UI.botoesBaixar(t)}${UI.linkOk(t.projetoEditor) ? `<a class="btn btn-ghost" href="${esc(t.projetoEditor)}" target="_blank" rel="noopener"><i class="fa-solid fa-film"></i> Ajustar no Editor</a>` : ''}<button class="btn btn-white" data-save>Salvar</button>`
    });
    let midias = (t.midias || []).slice();
    let linkBuscado = (t.midias || []).length ? (t.drive || '') : '';
    UI.ativarCarrosseis(s.el);
    const buscar = async () => {
      const url = s.$('[name=drive]').value.trim();
      if (!url) { midias = []; s.$('[data-midia]').innerHTML = ''; return; }
      if (url === linkBuscado && midias.length) return;
      s.$('[data-midia-status]').innerHTML = '<span class="live">●</span> Buscando arquivos no Drive…';
      try {
        midias = await UI.driveBuscar(url);
        linkBuscado = url;
        s.$('[data-midia-status]').textContent = midias.length ? `${midias.length} arquivo(s) encontrado(s): ${midias.filter(m => m.tipo === 'imagem').length} foto(s), ${midias.filter(m => m.tipo === 'video').length} vídeo(s).` : 'Nenhuma foto ou vídeo nessa pasta.';
        s.$('[data-midia]').innerHTML = UI.carrossel(midias);
        UI.ativarCarrosseis(s.el);
      } catch (e) { s.$('[data-midia-status]').innerHTML = `<span style="color:#ff9aa7">${esc(e.message)}</span>`; }
    };
    s.$('[data-buscar]').onclick = () => { linkBuscado = ''; buscar(); };

    // escritor de legenda (IA): cada clique gera uma versão nova, na voz do cliente
    const versoesLegenda = [];
    s.$('[data-legenda-ia]').onclick = async () => {
      const b = s.$('[data-legenda-ia]'), stL = s.$('[data-legenda-status]'), ta = s.$('[name=legenda]');
      const f = UI.formData(s.el);
      if (f.drive.trim() && f.drive.trim() !== linkBuscado) await buscar();
      if (!f.roteiro.trim() && !midias.length && !f.headline.trim()) { stL.innerHTML = '<span style="color:#ff9aa7">Preencha o roteiro ou busque as mídias do Drive primeiro.</span>'; return; }
      if (ta.value.trim() && !versoesLegenda.includes(ta.value.trim())) versoesLegenda.push(ta.value.trim());
      const cli = f.client.trim().toLowerCase();
      const exemplos = DB.list('tasks')
        .filter(x => x.id !== t.id && (x.client || '').trim().toLowerCase() === cli && (x.legenda || x.caption))
        .sort((a, z) => Number(z.status === 'postado') - Number(a.status === 'postado') || String(z.date || '').localeCompare(String(a.date || '')))
        .slice(0, 8).map(x => x.legenda || x.caption);
      if (!(window.App && App.supabase && App.user)) { stL.innerHTML = '<span style="color:#ff9aa7">O escritor de legenda precisa do banco ligado (Supabase).</span>'; return; }
      // o pedido vai para a fila "legendas"; quem escreve é o Jarvis no Mac (Claude Code, sem chave de API)
      const pedidoEm = new Date().toISOString();
      DB.put('legendas', {
        id: t.id, taskId: t.id, status: 'na_fila', pedidoEm,
        cliente: f.client.trim(), formato: f.type, titulo: f.headline.trim(), objetivo: f.objetivo, roteiro: f.roteiro, observacoes: f.observacoes,
        midias: midias.map(m => ({ id: m.id, nome: m.nome, tipo: m.tipo })), exemplos, anteriores: versoesLegenda.slice(), pedido: s.$('[data-legenda-pedido]').value.trim()
      });
      b.disabled = true; stL.innerHTML = '<span class="live">●</span> Pedido enviado ao Jarvis. Ele está lendo o roteiro, as imagens e o tom do cliente…';
      const ini = Date.now();
      try {
        for (;;) {
          await new Promise(r => setTimeout(r, 3000));
          if (!document.body.contains(ta)) return;   // fechou o conteúdo
          const { data } = await App.supabase.from('records').select('data').eq('collection', 'legendas').eq('id', String(t.id)).maybeSingle();
          const a = data && data.data;
          if (a && a.pedidoEm === pedidoEm && a.status === 'pronta' && a.legenda) {
            ta.value = a.legenda; versoesLegenda.push(a.legenda);
            stL.textContent = `Versão ${versoesLegenda.length}. Clique de novo para outra, ou ajuste e Salve.`;
            return;
          }
          if (a && a.pedidoEm === pedidoEm && a.status === 'erro') throw new Error(a.erro || 'O Jarvis não conseguiu escrever.');
          const seg = Math.round((Date.now() - ini) / 1000);
          if (a && a.status === 'escrevendo') stL.innerHTML = `<span class="live">●</span> O Jarvis está escrevendo… (${seg}s)`;
          else if (seg > 45) stL.innerHTML = `<span class="live">●</span> Esperando o Jarvis pegar o pedido (${seg}s). O Mac precisa estar ligado.`;
          if (seg > 300) throw new Error('O Jarvis não respondeu em 5 minutos. Confira se o Mac está ligado e clique de novo.');
        }
      } catch (e) {
        stL.innerHTML = `<span style="color:#ff9aa7">${esc(e.message)}</span>`;
      } finally { b.disabled = false; }
    };
    const bAg = s.$('[data-agente]');
    if (bAg) bAg.onclick = () => { s.close(); setTimeout(() => chamarAgente(id, bAg.dataset.agente, onDone), 220); };
    const bIg = s.$('[data-ig]');
    if (bIg) bIg.onclick = () => { s.close(); setTimeout(() => agendarInstagram(id, onDone), 220); };
    s.$('[name=drive]').addEventListener('change', buscar);
    s.$('[name=drive]').addEventListener('paste', () => setTimeout(buscar, 50));

    // referências
    let refs = (t.referencias || []).slice();
    const removidas = [];
    let refUrls = {};
    const desenharRefs = () => {
      s.$('[data-refs]').innerHTML = refs.map((r, i) => `
        <div style="position:relative;width:76px;height:96px;border-radius:12px;overflow:hidden;background:#111;border:1px solid var(--line)">
          ${refUrls[r.path] ? `<a href="${esc(refUrls[r.path])}" target="_blank" rel="noopener"><img src="${esc(refUrls[r.path])}" alt="${esc(r.nome || 'referência')}" style="width:100%;height:100%;object-fit:cover"></a>` : '<div class="tiny muted center" style="padding-top:38px"><i class="fa-regular fa-image"></i></div>'}
          <button type="button" data-ref-del="${i}" aria-label="Remover referência" style="position:absolute;top:4px;right:4px;width:24px;height:24px;border-radius:50%;background:rgba(0,0,0,.7);color:#fff;border:0;font-size:12px"><i class="fa-solid fa-xmark"></i></button>
        </div>`).join('');
      s.$('[data-refs]').querySelectorAll('[data-ref-del]').forEach(b => b.onclick = () => { removidas.push(refs[+b.dataset.refDel].path); refs.splice(+b.dataset.refDel, 1); desenharRefs(); });
    };
    if (refs.length) Refs.urls(refs.map(r => r.path)).then(u => { refUrls = { ...refUrls, ...u }; desenharRefs(); });
    desenharRefs();
    s.$('[data-ref-file]').onchange = async e => {
      const files = [...e.target.files]; e.target.value = '';
      if (!files.length) return;
      const st = s.$('[data-ref-status]');
      for (const [i, f] of files.entries()) {
        st.innerHTML = `<span class="live">●</span> Enviando ${i + 1} de ${files.length}…`;
        try { const r = await Refs.enviar(f, t.id); refs.push(r); Object.assign(refUrls, await Refs.urls([r.path])); desenharRefs(); }
        catch (err) { st.innerHTML = `<span style="color:#ff9aa7">${esc(err.message)}</span>`; return; }
      }
      st.textContent = `${refs.length} imagem(ns) de referência. Clique em Salvar.`;
    };

    // ---------- salvar (botão) e salvamento automático ao fechar ----------
    // Fechar o card de qualquer jeito (clique fora, X, Esc, abrir o agente ou o Instagram) salva o que mudou.
    const retrato = () => JSON.stringify([UI.formData(s.el), refs.map(r => r.path)]);
    let inicial = retrato();
    let descartar = false;
    const montar = (f, { auto }) => {
      const orig = novo ? {} : (DB.get('tasks', id) || {});
      const out = { ...t, ...orig, headline: f.headline.trim() || (auto ? 'Sem título' : ''), client: f.client.trim(), type: f.type, date: f.date, drive: f.drive.trim(), roteiro: f.roteiro, legenda: f.legenda, caption: f.legenda, observacoes: f.observacoes, objetivo: f.objetivo };
      out.kind = 'post';
      out.referencias = refs;
      out.referenciasLinks = (f.referenciasLinks || '').trim();
      if (!out.drive) out.midias = [];
      else if (out.drive === linkBuscado) out.midias = midias;
      else out.midias = orig.midias || [];
      out.midiasEm = new Date().toISOString();
      // status: só grava quando foi trocado (assim não apaga um "aprovado" que chegou do cliente com o card aberto)
      out.status = (novo || f.status !== st) ? f.status : (orig.status || f.status);
      if (out.status === 'postado') out.postadoEm = out.postadoEm || new Date().toISOString();
      if (novo || f.status !== st) out.fase = '';
      if (out.isRejected && (f.resolvido || ['pronto', 'aprovadas', 'agendado', 'postado'].includes(out.status))) {
        out.historicoAjustes = [...(out.historicoAjustes || []), { pedido: String(out.notes || '').replace(/^Reprovado pelo cliente:\s*/, ''), resolvidoEm: new Date().toISOString() }];
        out.isRejected = false; out.notes = '';
      }
      return out;
    };
    s.$('[data-save]').onclick = async () => {
      const f = UI.formData(s.el);
      if (!f.headline.trim()) { App.toast('Dê um título ao conteúdo.', 'warn'); return; }
      if (UI.linkProblema(f.drive)) { s.$('[data-midia-status]').innerHTML = `<span style="color:#ff9aa7">${esc(UI.linkProblema(f.drive))}</span>`; s.$('[name=drive]').focus(); App.toast('O link do Drive não é um link do navegador.', 'warn'); return; }
      if (f.drive.trim() && f.drive.trim() !== linkBuscado) await buscar();
      if (removidas.length) Refs.apagar(removidas).catch(() => {});
      const out = montar(f, { auto: false });
      DB.put('tasks', out);
      inicial = retrato(); // já salvo: fechar não salva de novo
      s.close(); App.toast(novo ? 'Conteúdo criado.' : 'Conteúdo salvo.', 'ok'); onDone && onDone(out);
    };
    function aoFechar() {
      window.removeEventListener('pagehide', aoFechar);
      if (descartar || retrato() === inicial) return;
      const f = UI.formData(s.el);
      // conteúdo novo sem nada escrito: não cria card vazio
      if (novo && !['headline', 'roteiro', 'legenda', 'observacoes', 'drive', 'referenciasLinks'].some(k => String(f[k] || '').trim()) && !refs.length) return;
      if (removidas.length) Refs.apagar(removidas).catch(() => {});
      const out = montar(f, { auto: true });
      DB.put('tasks', out);
      inicial = retrato();
      App.toast(novo ? 'Conteúdo criado e salvo automaticamente.' : 'Alterações salvas automaticamente.', 'ok');
      onDone && onDone(out);
      // link do Drive novo que ainda não foi buscado: busca as mídias depois de salvar
      if (out.drive && out.drive !== linkBuscado && !UI.linkProblema(out.drive)) {
        UI.driveBuscar(out.drive).then(m => { const a = DB.get('tasks', out.id); if (a && a.drive === out.drive) { a.midias = m; a.midiasEm = new Date().toISOString(); DB.put('tasks', a); onDone && onDone(a); } }).catch(() => {});
      }
    }
    window.addEventListener('pagehide', aoFechar); // recarregou/fechou a aba com o card aberto
    const del = s.$('[data-del]');
    if (del) del.onclick = () => { if (!confirm(`Excluir "${T.titulo(t)}"?`)) return; descartar = true; DB.remove('tasks', id); s.close(); App.toast('Excluído.', 'ok'); onDone && onDone(null); };
    return s;
  }

  // ---------- editor de compromisso (reunião, follow-up, evento) ----------
  function editarCompromisso(id, defaults = {}, onDone, src = 'tasks') {
    const novo = !id;
    let t;
    if (novo) t = { id: T.novoId(), kind: 'reuniao', date: UI.hoje(), time: '', client: '', headline: '', ...defaults };
    else if (src === 'events') { const e = DB.get('events', id); t = { id: e.id, kind: 'evento', date: e.date, time: e.time || '', headline: e.title || '', client: '', descricao: e.descricao || '', _src: 'events' }; }
    else { const o = DB.get('tasks', id); t = { ...o, kind: T.kind(o), time: T.hora(o), headline: T.titulo(o) }; }
    const s = UI.sheet({
      title: novo ? 'Novo compromisso' : 'Compromisso',
      html: `${datalist()}
        <div class="seg mb-3" data-kinds>${['reuniao', 'follow', 'evento'].map(k => `<button type="button" data-k="${k}" class="${t.kind === k ? 'on' : ''}"><i class="fa-solid ${T.kindInfo(k).icon}"></i>${T.kindInfo(k).label}</button>`).join('')}</div>
        <div class="form-grid">
          <label class="field full"><span>Título</span><input class="input" name="headline" value="${esc(t.headline || '')}" placeholder="Ex.: Reunião de apresentação"></label>
          <label class="field full"><span>Cliente / contato</span><input class="input" name="client" list="dl-clientes" value="${esc(t.client || '')}" autocomplete="off"></label>
          <label class="field"><span>Data</span><input class="input" type="date" name="date" value="${esc(t.date || '')}"></label>
          <label class="field"><span>Hora</span><input class="input" type="time" name="time" value="${esc(t.time || '')}"></label>
          <label class="field full"><span>Anotações</span><textarea class="textarea" name="descricao" rows="3">${esc(t.descricao || t.observacoes || '')}</textarea></label>
        </div>`,
      foot: `${novo ? '' : '<button class="btn btn-danger" data-del><i class="fa-solid fa-trash"></i></button>'}<button class="btn btn-white" data-save>Salvar</button>`
    });
    let kind = t.kind;
    s.$$('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; s.$$('[data-k]').forEach(x => x.classList.toggle('on', x === b)); });
    s.$('[data-save]').onclick = () => {
      const f = UI.formData(s.el);
      if (!f.date) { App.toast('Escolha a data.', 'warn'); return; }
      const titulo = f.headline.trim() || (kind === 'reuniao' ? 'Reunião' : kind === 'follow' ? 'Follow-up' : 'Evento') + (f.client ? ' ' + f.client.trim() : '');
      if (t._src === 'events') DB.remove('events', t.id); // migra evento antigo para a coleção tasks
      const orig = (!novo && t._src !== 'events') ? DB.get('tasks', id) : {};
      const out = {
        ...orig, id: t._src === 'events' ? T.novoId() : t.id, kind, headline: titulo, client: f.client.trim(), date: f.date, time: f.time,
        caption: f.time ? `Agendado às ${f.time}` : '', descricao: f.descricao, observacoes: f.descricao,
        notes: kind === 'reuniao' ? 'crm_meeting' : kind === 'follow' ? 'crm_follow' : 'crm_evento',
        type: orig.type || 'Evento', status: orig.status || 'afazer', isRejected: false
      };
      DB.put('tasks', out);
      s.close(); App.toast('Compromisso salvo.', 'ok'); onDone && onDone(out);
    };
    const del = s.$('[data-del]');
    if (del) del.onclick = () => { if (!confirm('Excluir este compromisso?')) return; DB.remove(t._src === 'events' ? 'events' : 'tasks', id); s.close(); App.toast('Excluído.', 'ok'); onDone && onDone(null); };
    return s;
  }

  function abrir(id, onDone, src) {
    if (src === 'google') {
      const e = (UI.agenda.eventos || []).find(x => 'g:' + x.id === id); if (!e) return;
      UI.sheet({ title: esc(e.titulo), html: `<div class="list">
        <div class="item"><div class="icon accent"><i class="fa-regular fa-calendar"></i></div><div class="grow"><div class="title">${UI.dataBR(e.data)}</div><div class="sub">${e.diaTodo ? 'Dia todo' : esc(e.hora + (e.horaFim ? ' – ' + e.horaFim : ''))}</div></div></div>
        ${e.local ? `<div class="item"><div class="icon"><i class="fa-solid fa-location-dot"></i></div><div class="grow"><div class="title">${esc(e.local)}</div></div></div>` : ''}
      </div><p class="tiny muted mt-3"><i class="fa-brands fa-google"></i> Evento da sua agenda do Google / Notion Calendar. Para editar, use o Google Agenda ou o Notion Calendar.</p>` });
      return;
    }
    if (src === 'events') return editarCompromisso(id, {}, onDone, 'events');
    const t = DB.get('tasks', id); if (!t) return;
    return T.isConteudo(t) ? editarConteudo(id, {}, onDone) : editarCompromisso(id, {}, onDone);
  }

  // escolher o que criar num dia
  function novoNoDia(date, onDone, defaults = {}) {
    const s = UI.sheet({
      title: 'Adicionar em ' + UI.dataBR(date),
      html: `<div class="list">
        ${[['post', 'Conteúdo / postagem', 'Reels, carrossel, story…'], ['reuniao', 'Reunião', 'Com cliente ou lead'], ['follow', 'Follow-up', 'Lembrete de contato'], ['evento', 'Evento', 'Gravação, compromisso, prazo…']].map(([k, l, d]) => `
          <button class="item item-btn" data-k="${k}"><div class="icon accent"><i class="fa-solid ${T.kindInfo(k).icon}"></i></div><div class="grow"><div class="title">${l}</div><div class="sub">${d}</div></div><i class="fa-solid fa-chevron-right muted"></i></button>`).join('')}
      </div>`
    });
    s.$$('[data-k]').forEach(b => b.onclick = () => {
      s.close();
      setTimeout(() => b.dataset.k === 'post' ? editarConteudo(null, { date, ...defaults }, onDone) : editarCompromisso(null, { date, kind: b.dataset.k, ...defaults }, onDone), 220);
    });
  }

  function mover(id, status) {
    const t = DB.get('tasks', id); if (!t) return;
    if (status === 'postado') t.postadoEm = t.postadoEm || new Date().toISOString();
    t.fase = ''; // o antigo "momento" saiu: o status manda
    t.status = status;
    if (FASES_PRONTO.includes(status)) { // pronto: apaga as observações e o erro do Editor/Design (se não estiver trabalhando)
      const k = agenteDe(t), a = k && (t.agentes || {})[k];
      if (a && a.status !== 'na_fila' && a.status !== 'trabalhando') { const { [k]: _fora, ...resto } = t.agentes; t.agentes = resto; }
    }
    if ((status === 'aprovadas' || status === 'pronto') && t.isRejected) { t.historicoAjustes = [...(t.historicoAjustes || []), { pedido: String(t.notes || '').replace(/^Reprovado pelo cliente:\s*/, ''), resolvidoEm: new Date().toISOString() }]; t.isRejected = false; t.notes = ''; }
    DB.put('tasks', t);
  }

  // visualização grande (central de aprovação / galeria do cliente)
  function preview(id, onDone) {
    const t = DB.get('tasks', id); if (!t) return;
    const st = T.status(t);
    const s = UI.sheet({
      title: esc(T.titulo(t)), wide: true,
      html: `<div class="row mb-3" style="flex-wrap:wrap"><span class="pill ${T.statusInfo(st).pill}">${T.statusInfo(st).label}</span>${avisos(t)}${t.client ? `<span class="pill">${esc(t.client)}</span>` : ''}${t.type ? `<span class="pill">${esc(t.type)}</span>` : ''}${objetivoPill(t)}${t.date ? `<span class="pill"><i class="fa-regular fa-calendar"></i>${UI.dataBR(t.date)}</span>` : ''}${agenteInfo(t)}</div>
        ${(() => { const k = agenteDe(t); const a = k && (t.agentes || {})[k]; if (!a || !a.status || agenteEncerrado(t, a)) return ''; const linhas = [a.observacao ? `<b>Suas observações:</b> ${esc(a.observacao)}` : '', a.resumo ? `<b>Entrega:</b> ${esc(a.resumo)}` : '', a.onde ? `<b>Onde:</b> ${/^https?:/.test(a.onde) ? `<a href="${esc(a.onde)}" target="_blank" rel="noopener">${esc(a.onde)}</a>` : esc(a.onde)}` : '', a.erro ? `<span style="color:#ff9aa7"><b>Erro:</b> ${esc(a.erro)}</span>` : ''].filter(Boolean); return linhas.length ? `<div class="card card-tight mb-3 small soft">${linhas.join('<br>')}</div>` : ''; })()}
        ${st === 'pronto' && !T.completo(t) ? `<div class="card card-tight mb-3 small" style="border-color:rgba(255,190,80,.45);color:#ffd28a"><i class="fa-solid fa-triangle-exclamation"></i> Sem link do Drive: o cliente ainda não vê este conteúdo. Cole o link da versão final para ele aprovar.</div>` : ''}
        ${t.isRejected ? `<div class="card card-tight mb-3" style="border-color:rgba(255,90,110,.45)"><div class="small" style="color:#ff9aa7"><i class="fa-solid fa-rotate-left"></i> <b>Cliente pediu ajuste:</b> ${esc(String(t.notes || '').replace(/^Reprovado pelo cliente:\s*/, ''))}</div></div>` : ''}
        ${UI.carrossel(t.midias) || `<div class="card empty"><i class="fa-brands fa-google-drive"></i>Sem mídia ainda. Edite o conteúdo e cole o link do Drive.</div>`}
        ${t.legenda || t.caption ? `<div class="eyebrow mt-4 mb-2">Legenda</div><div class="small soft" style="white-space:pre-line">${esc(t.legenda || t.caption)}</div>` : ''}
        ${t.roteiro ? `<details class="mt-3" ${t.legenda || t.caption ? '' : 'open'}><summary class="small muted" style="cursor:pointer">Roteiro / descrição</summary><div class="small soft mt-2" style="white-space:pre-line">${esc(t.roteiro)}</div></details>` : ''}
        ${(t.historicoAjustes || []).length ? `<details class="mt-3"><summary class="small muted" style="cursor:pointer">Ajustes anteriores (${t.historicoAjustes.length})</summary>${t.historicoAjustes.map(h => `<div class="small soft mt-2">• ${esc(h.pedido)} <span class="muted">— resolvido em ${UI.dataBR((h.resolvidoEm || '').slice(0, 10))}</span></div>`).join('')}</details>` : ''}`,
      foot: `<button class="btn btn-ghost" data-edit><i class="fa-solid fa-pen"></i> Editar</button>${UI.botoesBaixar(t)}${botaoAgente(t)}${botaoInstagram(t)}
        ${UI.linkOk(t.projetoEditor) ? `<a class="btn btn-ghost" href="${esc(t.projetoEditor)}" target="_blank" rel="noopener"><i class="fa-solid fa-film"></i> Ajustar no Editor</a>` : ''}
        ${!['pronto', 'aprovadas', 'agendado', 'postado'].includes(st) ? '<button class="btn btn-white" data-pronto><i class="fa-solid fa-paper-plane"></i> Pronto p/ cliente</button>' : ''}
        ${!['aprovadas', 'agendado', 'postado'].includes(st) ? '<button class="btn btn-ghost" data-aprovar><i class="fa-solid fa-check"></i> Marcar aprovado</button>' : ''}
        ${st === 'aprovadas' || st === 'agendado' ? '<button class="btn btn-white" data-postado><i class="fa-solid fa-paper-plane"></i> Marcar postado</button>' : ''}`
    });
    UI.ativarCarrosseis(s.el);
    s.$('[data-edit]').onclick = () => { s.close(); setTimeout(() => editarConteudo(id, {}, onDone), 220); };
    const bAg = s.$('[data-agente]');
    if (bAg) bAg.onclick = () => { s.close(); setTimeout(() => chamarAgente(id, bAg.dataset.agente, onDone), 220); };
    const bIg = s.$('[data-ig]');
    if (bIg) bIg.onclick = () => { s.close(); setTimeout(() => agendarInstagram(id, onDone), 220); };
    const po = s.$('[data-postado]'); if (po) po.onclick = () => { mover(id, 'postado'); s.close(); App.toast('Marcado como postado.', 'ok'); onDone && onDone(); };
    const pr = s.$('[data-pronto]'); if (pr) pr.onclick = () => { if (!T.completo(DB.get('tasks', id))) { App.toast('Cole o link do Drive com a versão final antes de enviar ao cliente.', 'warn'); s.close(); setTimeout(() => editarConteudo(id, {}, onDone), 220); return; } marcar(id, 'pronto'); s.close(); App.toast('Pronto: aparece para o cliente aprovar.', 'ok'); onDone && onDone(); };
    const ap = s.$('[data-aprovar]'); if (ap) ap.onclick = () => { marcar(id, 'aprovadas'); s.close(); App.toast('Marcado como aprovado.', 'ok'); onDone && onDone(); };
  }
  function marcar(id, status) {
    const t = DB.get('tasks', id); if (!t) return;
    if (t.isRejected) { t.historicoAjustes = [...(t.historicoAjustes || []), { pedido: String(t.notes || '').replace(/^Reprovado pelo cliente:\s*/, ''), resolvidoEm: new Date().toISOString() }]; t.notes = ''; }
    t.status = status; t.isRejected = false; t.fase = '';
    if (status === 'pronto') t.enviadoClienteEm = new Date().toISOString();
    DB.put('tasks', t);
  }

  window.Empresa = { preview, marcar, card, editarConteudo, editarCompromisso, abrir, novoNoDia, mover, nomesClientes, chamarAgente, agenteDe, OBJETIVOS, objetivoPill };
})();
