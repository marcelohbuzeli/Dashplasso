/* =====================================================================
   Estudos — biblioteca, aulas, anotações, revisão espaçada, ações e
   cronômetro. Navegação por #/… dentro de estudos.html.
   Coleções: estudos_itens, estudos_notas, estudos_sessoes
   ===================================================================== */
(function () {
  'use strict';
  const { esc } = UI;
  const Ed = window.EstEditor;
  const $ = id => document.getElementById(id);
  const hoje = () => UI.hoje();
  const agoraISO = () => new Date().toISOString();
  const COLS = ['estudos_itens', 'estudos_notas', 'estudos_sessoes'];

  const TIPOS = {
    curso: { nome: 'Curso', icone: 'fa-graduation-cap', partes: true, parte: 'aula', plural: 'aulas', link: 'Link do curso', abrir: 'Abrir curso' },
    masterclass: { nome: 'Masterclass', icone: 'fa-chalkboard-user', partes: false, fem: true, oque: 'a masterclass', link: 'Link da masterclass (opcional)', abrir: 'Abrir masterclass' },
    livro: { nome: 'Livro', icone: 'fa-book', partes: true, parte: 'capítulo', plural: 'capítulos', link: 'Link (opcional)', abrir: 'Abrir link' },
    artigo: { nome: 'Artigo', icone: 'fa-newspaper', partes: false, oque: 'o artigo', link: 'Link do artigo', abrir: 'Abrir artigo' },
    video: { nome: 'Vídeo', icone: 'fa-circle-play', partes: false, oque: 'o vídeo', link: 'Link do vídeo', abrir: 'Abrir vídeo' }
  };
  const STATUS = ['fila', 'andamento', 'anotada', 'revisada'];
  const nomeStatus = (s, tipo) => {
    const ver = tipo === 'curso' || tipo === 'video' || tipo === 'masterclass';
    return { fila: ver ? 'Para assistir' : tipo ? 'Para ler' : 'Começando', andamento: ver ? 'Assistindo' : tipo ? 'Lendo' : 'Escrevendo', anotada: 'Anotada', revisada: 'Revisada' }[s] || s;
  };
  const TEMAS_PADRAO = ['Marketing', 'Vendas', 'Inteligência artificial', 'Neurociência', 'Design', 'Gestão'];
  const INTERVALOS = [1, 7, 30, 90, 180];

  // ---------- dados ----------
  const itens = () => DB.list('estudos_itens');
  const notas = () => DB.list('estudos_notas');
  const item = id => (id ? DB.get('estudos_itens', id) : null);
  const nota = id => DB.get('estudos_notas', id);
  const notasDe = id => notas().filter(n => n.itemId === id).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const uniq = a => [...new Set(a.filter(Boolean))];
  const temasDe = n => uniq([...(n.temas || []), ...((item(n.itemId) || {}).temas || [])]);
  const todosTemas = () => uniq([...itens().flatMap(i => i.temas || []), ...notas().flatMap(n => n.temas || [])]).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const tituloNota = n => n.titulo || 'Sem título';
  const devidas = () => notas().filter(n => n.revisao && n.revisao.proxima <= hoje()).sort((a, b) => a.revisao.proxima.localeCompare(b.revisao.proxima));
  const linkSeguro = l => UI.linkOk(l) ? String(l).trim() : '';

  // concluído: o curso (ou masterclass, artigo…) terminou e fica verde; dá para reabrir
  const concluido = it => !!(it && it.concluidoEm);
  const feitoTxt = it => TIPOS[it.tipo].fem ? 'Concluída' : 'Concluído';
  function concluir(it, sim) {
    it.concluidoEm = sim ? hoje() : '';
    DB.put('estudos_itens', it);
    if (sim) App.toast(`${TIPOS[it.tipo].nome} ${feitoTxt(it).toLowerCase()}.`, 'ok');
    rota();
  }
  const pintar = it => $('est-tela').classList.toggle('est-verde', concluido(it));

  function salvarNota(n) { n.atualizadoEm = agoraISO(); DB.put('estudos_notas', n); }
  function novaNota(campos) {
    const n = {
      id: App.uid('en_'), itemId: null, titulo: '', modulo: '', ordem: Date.now(), status: 'fila', link: '', temas: [],
      conteudo: { ops: [] }, texto: '', resumo: '', perguntas: [], acoes: [], ligadas: [], revisao: null,
      criadoEm: agoraISO(), atualizadoEm: agoraISO(), ...campos
    };
    DB.put('estudos_notas', n);
    return n;
  }
  // artigo e vídeo têm uma anotação só: ela nasce junto
  function notaUnica(it) {
    return notasDe(it.id)[0] || novaNota({ itemId: it.id, titulo: it.titulo, principal: true });
  }
  async function apagarNotas(lista) {
    const ids = new Set(lista.map(n => n.id));
    const caminhos = lista.flatMap(n => Ed.fotos(n.conteudo));
    lista.forEach(n => localStorage.removeItem('est_rascunho_' + n.id));
    DB.removeWhere('estudos_notas', n => ids.has(n.id));
    notas().forEach(n => { if ((n.ligadas || []).some(i => ids.has(i))) { n.ligadas = n.ligadas.filter(i => !ids.has(i)); DB.put('estudos_notas', n); } });
    try { await Ed.apagarImagens(caminhos); } catch (e) { console.warn(e); }
  }

  // ---------- rascunho no aparelho (se a internet cair, nada se perde) ----------
  const chaveRascunho = id => 'est_rascunho_' + id;
  function guardarRascunho(n) {
    try { localStorage.setItem(chaveRascunho(n.id), JSON.stringify(n)); } catch (e) { /* sem espaço: segue só com o banco */ }
  }
  function recuperarRascunhos() {
    let voltou = 0;
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('est_rascunho_')) continue;
      let r; try { r = JSON.parse(localStorage.getItem(k)); } catch (e) { r = null; }
      const n = r && nota(r.id);
      if (n && String(r.atualizadoEm) > String(n.atualizadoEm)) { DB.put('estudos_notas', Object.assign(n, r)); voltou++; }
      else localStorage.removeItem(k);
    }
    if (voltou) App.toast('Recuperei uma anotação que não tinha chegado ao banco.', 'ok');
  }

  // salvamento com pausa curta enquanto digita
  let pendente = null, pendenteTimer = null;
  function salvarDepois(n) {
    n.atualizadoEm = agoraISO();
    if (pendente && pendente !== n) gravarJa();
    pendente = n;
    guardarRascunho(n);
    clearTimeout(pendenteTimer);
    pendenteTimer = setTimeout(gravarJa, 900);
  }
  function gravarJa() {
    clearTimeout(pendenteTimer);
    if (!pendente) return;
    const n = pendente; pendente = null;
    if (nota(n.id)) DB.put('estudos_notas', n);
  }

  // ---------- peças ----------
  const pill = (s, tipo) => `<span class="pill est-st est-st-${s}">${nomeStatus(s, tipo)}</span>`;
  const vazio = (icone, html) => `<div class="empty"><i class="fa-solid ${icone}"></i>${html}</div>`;
  const tom = s => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4;

  function capaHTML(it, cls = '') {
    const src = it.capaPath ? Ed.urlDe(it.capaPath) : (it.capaData || linkSeguro(it.capaUrl));
    const img = (src || it.capaPath) ? `<img alt="" referrerpolicy="no-referrer" ${src ? `src="${esc(src)}"` : ''} ${it.capaPath ? `data-capa="${esc(it.capaPath)}"` : ''} onerror="this.remove()">` : '';
    const fim = concluido(it);
    return `<div class="est-capa ${cls} ${fim ? 'concluido' : ''} ${img ? 'com-img' : ''}"><div class="auto c${tom(it.id)}"><i class="fa-solid ${TIPOS[it.tipo].icone}"></i><span>${esc(it.titulo)}</span></div>${img}${fim ? `<span class="est-selo"><i class="fa-solid fa-check"></i> ${feitoTxt(it)}</span>` : ''}</div>`;
  }
  async function hidratarCapas() {
    const imgs = [...document.querySelectorAll('img[data-capa]')];
    await Ed.assinar(imgs.map(i => i.dataset.capa));
    imgs.forEach(i => { const u = Ed.urlDe(i.dataset.capa); if (u && !i.getAttribute('src')) i.src = u; });
  }

  // escolher temas: toque para marcar, ou escreva um novo
  function campoTemas(el, escolhidos, aoMudar) {
    let sel = [...escolhidos];
    const desenhar = () => {
      const opcoes = uniq([...sel, ...todosTemas(), ...TEMAS_PADRAO]);
      el.innerHTML = `<div class="est-temas">${opcoes.map(t => `<button type="button" class="est-tema ${sel.includes(t) ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}<input class="est-tema-novo" placeholder="+ novo tema" aria-label="Novo tema" maxlength="40"></div>`;
      el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const t = b.dataset.t; sel = sel.includes(t) ? sel.filter(x => x !== t) : [...sel, t]; desenhar(); aoMudar(sel); });
      const novo = el.querySelector('.est-tema-novo');
      const add = () => { const t = novo.value.trim(); if (!t || sel.includes(t)) return; sel = [...sel, t]; desenhar(); aoMudar(sel); };
      novo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); el.querySelector('.est-tema-novo').focus(); } };
      novo.onblur = () => setTimeout(() => { if (novo.isConnected) add(); }, 150);
    };
    desenhar();
  }

  // ---------- título e capa a partir do link ----------
  async function previaDoLink(url) {
    const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/);
    const r = yt ? { imagem: `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` } : {};
    try {
      const p = await UI.chamarFuncao('link-previa', { url });
      return { titulo: p.titulo || '', imagem: p.imagem || r.imagem || '' };
    } catch (e) { return { ...r, erro: e.message }; }
  }

  // ---------- criar / editar item ----------
  function formItem(tipo, it = null) {
    const T = TIPOS[tipo];
    const d = it ? { ...it, temas: [...(it.temas || [])] } : { id: App.uid('ei_'), tipo, titulo: '', link: '', capaPath: '', capaData: '', capaUrl: '', temas: [], criadoEm: agoraISO() };
    const s = UI.sheet({
      title: (it ? 'Editar ' : T.fem ? 'Nova ' : 'Novo ') + T.nome.toLowerCase(),
      html: `<div class="stack">
        <label class="field"><span>${T.link}</span><input class="input" id="f-link" type="url" inputmode="url" placeholder="https://…" value="${esc(d.link)}"></label>
        <div class="small muted" id="f-aviso" hidden></div>
        <label class="field"><span>Título</span><input class="input" id="f-titulo" value="${esc(d.titulo)}" placeholder="Nome d${T.fem ? 'a' : 'o'} ${T.nome.toLowerCase()}"></label>
        <div class="field"><span>Temas</span><div id="f-temas"></div></div>
        <div class="field"><span>Capa</span>
          <div class="est-capa-form"><div id="f-capa"></div>
            <div class="stack" style="gap:8px">
              <label class="btn btn-ghost btn-sm"><i class="fa-solid fa-image"></i> Enviar imagem<input type="file" accept="image/*" id="f-arq" hidden></label>
              <button type="button" class="btn btn-ghost btn-sm" id="f-sem">Capa amarela</button>
            </div>
          </div>
        </div>
      </div>`,
      foot: `${it ? '<button class="btn btn-danger" id="f-apagar">Apagar</button>' : '<button class="btn btn-ghost" data-close>Cancelar</button>'}<button class="btn btn-accent" id="f-ok">Salvar</button>`
    });
    let enviando = false;
    const desenharCapa = () => {
      s.$('#f-capa').innerHTML = capaHTML({ ...d, titulo: s.$('#f-titulo').value || T.nome }, 'mini');
      hidratarCapas();
    };
    campoTemas(s.$('#f-temas'), d.temas, v => { d.temas = v; });
    desenharCapa();
    s.$('#f-titulo').oninput = desenharCapa;
    s.$('#f-sem').onclick = () => { d.capaPath = d.capaData = d.capaUrl = ''; desenharCapa(); };
    s.$('#f-arq').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      enviando = true; s.$('#f-ok').disabled = true;
      try {
        const v = await Ed.enviarImagem(f, d.id, 1200);
        d.capaPath = v.path || ''; d.capaData = v.data || ''; d.capaUrl = '';
        desenharCapa();
      } catch (err) { App.toast('Não consegui enviar a capa: ' + err.message, 'err'); }
      enviando = false; s.$('#f-ok').disabled = false;
    };
    let ultimoLink = d.link;
    const lerLink = async () => {
      let v = s.$('#f-link').value.trim();
      if (v && !/^https?:\/\//i.test(v)) { v = 'https://' + v; s.$('#f-link').value = v; }
      if (!v || v === ultimoLink || !linkSeguro(v)) return;
      ultimoLink = v;
      const aviso = s.$('#f-aviso');
      aviso.hidden = false; aviso.textContent = 'Buscando título e capa…';
      const p = await previaDoLink(v);
      if (!s.el.isConnected || v !== ultimoLink) return;
      if (p.titulo && !s.$('#f-titulo').value.trim()) s.$('#f-titulo').value = p.titulo;
      if (p.imagem && !d.capaPath && !d.capaData) d.capaUrl = p.imagem;
      aviso.textContent = p.titulo || p.imagem ? '' : 'Não consegui ler o título e a capa deste link. Preencha à mão.';
      aviso.hidden = !aviso.textContent;
      desenharCapa();
    };
    s.$('#f-link').onchange = lerLink;
    s.$('#f-link').onpaste = () => setTimeout(lerLink, 50);
    s.$('#f-ok').onclick = () => {
      if (enviando) return;
      d.titulo = s.$('#f-titulo').value.trim();
      d.link = s.$('#f-link').value.trim();
      if (d.link && !/^https?:\/\//i.test(d.link)) d.link = 'https://' + d.link;
      if (!d.titulo) { App.toast('Dê um título.', 'warn'); s.$('#f-titulo').focus(); return; }
      DB.put('estudos_itens', d);
      if (!T.partes) { const n = notasDe(d.id)[0]; if (n) { n.titulo = d.titulo; salvarNota(n); } }
      s.close();
      if (it) rota(); else ir(T.partes ? '/i/' + d.id : '/n/' + notaUnica(d).id);
    };
    const ap = s.$('#f-apagar');
    if (ap) ap.onclick = async () => {
      const dele = notasDe(d.id);
      if (!confirm(`Apagar "${d.titulo}"${dele.length ? ` e ${dele.length} anotação(ões)` : ''}? Não dá para desfazer.`)) return;
      s.close();
      await apagarNotas(dele);
      if (d.capaPath) Ed.apagarImagens([d.capaPath]).catch(() => {});
      DB.remove('estudos_itens', d.id);
      ir('/');
    };
  }

  function menuNovo() {
    const op = (k, icone, titulo, sub) => `<button class="item item-btn" data-novo="${k}"><div class="icon accent"><i class="fa-solid ${icone}"></i></div><div class="grow"><div class="title">${titulo}</div><div class="sub">${sub}</div></div></button>`;
    const s = UI.sheet({
      title: 'Adicionar',
      html: `<div class="list">
        ${op('curso', 'fa-graduation-cap', 'Curso', 'Com capa e uma anotação para cada aula')}
        ${op('masterclass', 'fa-chalkboard-user', 'Masterclass', 'Uma aula grande, com a sua anotação')}
        ${op('artigo', 'fa-newspaper', 'Artigo', 'Cole o link: capa e título vêm sozinhos')}
        ${op('video', 'fa-circle-play', 'Vídeo', 'Uma anotação para um vídeo solto')}
        ${op('livro', 'fa-book', 'Livro', 'Com uma anotação para cada capítulo')}
        ${op('solta', 'fa-note-sticky', 'Anotação solta', 'Uma ideia que não é de nenhum curso')}
        ${op('tempo', 'fa-clock', 'Tempo de estudo', 'Esqueceu o cronômetro? Lance as horas aqui')}
      </div>`
    });
    s.$$('[data-novo]').forEach(b => b.onclick = () => {
      s.close();
      const k = b.dataset.novo;
      setTimeout(() => k === 'solta' ? ir('/n/' + novaNota({ status: 'andamento' }).id) : k === 'tempo' ? lancarTempo() : formItem(k), 220);
    });
  }

  // ---------- tempo estudado ----------
  const fmtMin = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
  const sessoes = () => DB.list('estudos_sessoes');
  const itemDaSessao = s => s.itemId || (nota(s.notaId) || {}).itemId || null;
  const tempoDe = itemId => sessoes().filter(s => itemDaSessao(s) === itemId).reduce((a, s) => a + s.min, 0);
  const tempoDaNota = id => sessoes().filter(s => s.notaId === id).reduce((a, s) => a + s.min, 0);

  // soma (ou tira, se negativo) no hábito "Estudos" daquele dia
  async function somarNoHabito(data, min) {
    await DB.reload(['life_habitos', 'life_registros']);
    const h = habito();
    if (!h) return;
    const id = data + '_' + h.id, atual = Number((DB.get('life_registros', id) || {}).valor) || 0;
    if (h.tipo === 'check') { if (min > 0) DB.put('life_registros', { id, data, habitoId: h.id, valor: 1 }); return; }
    const soma = /^h|hora/i.test(h.unidade || '') ? Math.round(min / 6) / 10 : min;
    DB.put('life_registros', { id, data, habitoId: h.id, valor: Math.max(0, Math.round((atual + soma) * 10) / 10) });
  }

  // lançar à mão o que foi estudado sem o cronômetro (e apagar um lançamento errado)
  function lancarTempo(de = {}) {
    const lista = [...itens()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    const nomeDe = x => { const it = item(itemDaSessao(x)); if (it) return it.titulo; const n = nota(x.notaId); return n ? tituloNota(n) : 'Estudo geral'; };
    const s = UI.sheet({
      title: 'Lançar tempo de estudo',
      html: `<div class="stack">
        <div class="est-duracao">
          <label class="field"><span>Horas</span><input class="input" id="t-h" type="number" inputmode="numeric" min="0" placeholder="0"></label>
          <label class="field"><span>Minutos</span><input class="input" id="t-m" type="number" inputmode="numeric" min="0" placeholder="0"></label>
        </div>
        <label class="field"><span>Dia em que estudou</span><input class="input" id="t-data" type="date" value="${hoje()}" max="${hoje()}"></label>
        <label class="field"><span>O que você estudou</span><select class="select" id="t-item"><option value="">Estudo geral</option>${lista.map(i => `<option value="${esc(i.id)}" ${i.id === de.itemId ? 'selected' : ''}>${esc(i.titulo)}</option>`).join('')}</select></label>
        <div id="t-hist"></div>
      </div>`,
      foot: '<button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-accent" id="t-ok">Lançar</button>'
    });
    const historico = () => {
      const quando = x => x.data + String(x.fim || x.criadoEm || '');
      const ultimos = [...sessoes()].sort((a, b) => quando(b).localeCompare(quando(a))).slice(0, 6);
      s.$('#t-hist').innerHTML = ultimos.length ? `<div class="eyebrow">Últimos lançamentos</div>${ultimos.map(x => `<div class="row est-acao"><span class="grow truncate">${UI.diaMes(x.data)} · <b>${fmtMin(x.min)}</b> · ${esc(nomeDe(x))}</span><button type="button" class="chip-btn" data-x="${esc(x.id)}" aria-label="Apagar lançamento"><i class="fa-solid fa-xmark"></i></button></div>`).join('')}` : '';
      s.$$('[data-x]').forEach(b => b.onclick = async () => {
        const x = DB.get('estudos_sessoes', b.dataset.x);
        if (!x || !confirm(`Apagar o lançamento de ${fmtMin(x.min)} (${UI.diaMes(x.data)})? Ele sai também do total do dia.`)) return;
        DB.remove('estudos_sessoes', x.id);
        await somarNoHabito(x.data, -x.min);
        historico(); rota();
      });
    };
    historico();
    s.$('#t-ok').onclick = async () => {
      const min = Math.round((Number(s.$('#t-h').value) || 0) * 60 + (Number(s.$('#t-m').value) || 0));
      const data = s.$('#t-data').value;
      if (min < 1) { App.toast('Diga quanto tempo: horas, minutos ou os dois.', 'warn'); return; }
      if (!data || data > hoje()) { App.toast('Escolha um dia até hoje.', 'warn'); return; }
      if (min > 960) { App.toast('Mais de 16 horas num dia? Confira os números.', 'warn'); return; }
      if (min > 360 && !confirm(`Lançar ${fmtMin(min)} de estudo?`)) return;
      const itemId = s.$('#t-item').value || null;
      const notaId = itemId === (de.itemId || null) ? de.notaId || null : null;
      s.close();
      DB.put('estudos_sessoes', { id: App.uid('es_'), data, min, itemId, notaId, manual: true, criadoEm: agoraISO() });
      await somarNoHabito(data, min);
      App.toast(`+${fmtMin(min)} de estudo`, 'ok');
      rota();
    };
  }

  // ---------- cronômetro (soma no hábito "Estudos" da Home) ----------
  const lerTimer = () => { try { return JSON.parse(localStorage.getItem('est_timer')); } catch (e) { return null; } };
  const habito = () => DB.get('life_habitos', 'h_estudo') || DB.list('life_habitos').find(h => /estud/i.test(h.nome)) || null;
  function minutosHoje() {
    const h = habito();
    if (h && /min/i.test(h.unidade || '')) return Number((DB.get('life_registros', hoje() + '_' + h.id) || {}).valor) || 0;
    return DB.list('estudos_sessoes').filter(s => s.data === hoje()).reduce((a, s) => a + s.min, 0);
  }
  const metaHoje = () => { const h = habito(); return h && /min/i.test(h.unidade || '') ? h.meta : 60; };

  function comecar(notaId = null) {
    if (!lerTimer()) localStorage.setItem('est_timer', JSON.stringify({ inicio: Date.now(), notaId }));
    tique(); rota();
  }
  async function parar() {
    const t = lerTimer(); if (!t) return;
    localStorage.removeItem('est_timer'); tique();
    let min = Math.round((Date.now() - t.inicio) / 60000);
    if (min < 1) { App.toast('Menos de 1 minuto: não contei.'); rota(); return; }
    if (min > 180 && !confirm(`O cronômetro ficou ligado por ${min} minutos. Contar tudo isso como estudo?`)) { rota(); return; }
    DB.put('estudos_sessoes', { id: App.uid('es_'), data: hoje(), inicio: new Date(t.inicio).toISOString(), fim: agoraISO(), min, notaId: t.notaId, itemId: (nota(t.notaId) || {}).itemId || null });
    await somarNoHabito(hoje(), min);
    App.toast(`+${min} min de estudo`, 'ok');
    rota();
  }
  function tique() {
    const t = lerTimer(), el = $('est-flutuante');
    el.hidden = !t;
    if (!t) return;
    const s = Math.floor((Date.now() - t.inicio) / 1000);
    el.querySelector('b').textContent = [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
  }

  // ---------- biblioteca ----------
  let filtroTema = '', busca = '';
  function progresso(it) {
    const ns = notasDe(it.id), feitas = ns.filter(n => n.status === 'anotada' || n.status === 'revisada').length;
    return { total: ns.length, feitas, pct: ns.length ? Math.round(feitas * 100 / ns.length) : 0 };
  }
  function cartaoItem(it) {
    const T = TIPOS[it.tipo], fim = concluido(it);
    let rodape;
    if (fim) {
      rodape = `<div class="est-feito-linha"><i class="fa-solid fa-circle-check"></i> ${feitoTxt(it)} em ${UI.diaMes(it.concluidoEm)}</div>`;
    } else if (T.partes) {
      const p = progresso(it);
      rodape = `<div class="small muted">${p.total ? `${p.feitas} de ${p.total} ${p.total === 1 ? T.parte : T.plural}` : `Sem ${T.plural} ainda`}</div><div class="bar mt-2"><span style="width:${p.pct}%"></span></div>`;
    } else {
      const n = notasDe(it.id)[0];
      rodape = `<div class="wrap-row">${pill(n ? n.status : 'fila', it.tipo)}</div>`;
    }
    const tempo = tempoDe(it.id);
    if (tempo) rodape += `<div class="small muted mt-2"><i class="fa-solid fa-clock"></i> ${fmtMin(tempo)} de estudo</div>`;
    return `<a class="est-card ${fim ? 'concluido' : ''}" href="#/i/${esc(it.id)}">${capaHTML(it)}<div class="corpo"><div class="eyebrow">${T.nome}</div><div class="titulo">${esc(it.titulo)}</div><div class="rodape">${rodape}</div></div></a>`;
  }
  function linhaNota(n, extra = '') {
    const it = item(n.itemId);
    return `<a class="item" href="#/n/${esc(n.id)}"><div class="icon accent"><i class="fa-solid ${it ? TIPOS[it.tipo].icone : 'fa-note-sticky'}"></i></div><div class="grow"><div class="title truncate">${esc(tituloNota(n))}</div><div class="sub truncate">${esc([it && !n.principal ? it.titulo : '', (n.texto || '').replace(/\s+/g, ' ').slice(0, 90)].filter(Boolean).join(' · ') || 'Em branco')}</div></div>${extra}</a>`;
  }

  function telaBiblioteca() {
    const min = minutosHoje(), meta = metaHoje(), dv = devidas().length, t = lerTimer();
    const ultima = [...notas()].sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)))[0];
    $('est-tela').innerHTML = `
      <div class="hero"><div class="eyebrow">${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h1 class="display mt-2">O que entra<br><span class="soft">na cabeça hoje</span></h1></div>
      <div class="grid md-g-3">
        <div class="card stat"><span class="label"><i class="fa-solid fa-clock accent-text"></i>Estudo de hoje</span><span class="value">${min}<span class="muted">/${meta} min</span></span>
          <div class="bar"><span style="width:${Math.min(100, meta ? min * 100 / meta : 0)}%"></span></div>
          <button class="btn ${t ? 'btn-ghost' : 'btn-accent'} btn-sm mt-2" id="b-timer"><i class="fa-solid ${t ? 'fa-stop' : 'fa-play'}"></i> ${t ? 'Parar e contar' : 'Começar a estudar'}</button>
          <button class="btn btn-ghost btn-sm" id="b-lancar"><i class="fa-solid fa-plus"></i> Lançar tempo</button></div>
        <a class="card card-link stat ${dv ? 'card-accent' : ''}" href="#/revisar"><span class="label"><i class="fa-solid fa-rotate accent-text"></i>Revisar hoje</span><span class="value">${dv}</span><span class="hint">${dv ? 'Responda de cabeça antes de abrir a anotação' : 'Nada na fila de hoje'}</span></a>
        ${ultima ? `<a class="card card-link stat" href="#/n/${esc(ultima.id)}"><span class="label"><i class="fa-solid fa-pen accent-text"></i>Continuar de onde parou</span><span class="value est-continuar">${esc(tituloNota(ultima))}</span><span class="hint truncate">${esc((item(ultima.itemId) || {}).titulo || 'Anotação solta')}</span></a>`
          : `<div class="card stat"><span class="label"><i class="fa-solid fa-lightbulb accent-text"></i>Como funciona</span><span class="hint">Adicione um curso ou artigo, anote, escreva uma pergunta no fim e o sistema te cobra a resposta em 1, 7 e 30 dias.</span></div>`}
      </div>
      <div class="est-busca"><i class="fa-solid fa-magnifying-glass"></i><input class="input" id="b-busca" type="search" placeholder="Buscar nas anotações" value="${esc(busca)}" aria-label="Buscar nas anotações"></div>
      <div class="seg" id="b-temas"></div>
      <div id="b-lista"></div>`;
    $('b-timer').onclick = () => lerTimer() ? parar() : comecar();
    $('b-lancar').onclick = () => lancarTempo();
    $('b-busca').oninput = e => { busca = e.target.value; listaBiblioteca(); };
    listaBiblioteca();
  }
  function listaBiblioteca() {
    const temas = todosTemas();
    if (filtroTema && !temas.includes(filtroTema)) filtroTema = '';
    $('b-temas').innerHTML = temas.length ? [''].concat(temas).map(t => `<button class="${t === filtroTema ? 'on' : ''}" data-t="${esc(t)}">${t ? esc(t) : 'Tudo'}</button>`).join('') : '';
    $('b-temas').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { filtroTema = b.dataset.t; listaBiblioteca(); });

    const q = busca.trim().toLocaleLowerCase('pt-BR');
    const tem = s => String(s || '').toLocaleLowerCase('pt-BR').includes(q);
    const comTema = arr => !filtroTema || arr.includes(filtroTema);
    let html = '';
    if (q) {
      const achadas = notas().filter(n => comTema(temasDe(n)) && (tem(n.titulo) || tem(n.texto) || tem(n.resumo) || (n.perguntas || []).some(p => tem(p.texto)) || tem((item(n.itemId) || {}).titulo)));
      html = `<div class="section-title"><h2 class="h2">${achadas.length} resultado${achadas.length === 1 ? '' : 's'}</h2></div>` +
        (achadas.length ? `<div class="card list">${achadas.map(n => linhaNota(n)).join('')}</div>` : vazio('fa-magnifying-glass', 'Nada com essas palavras.'));
    } else {
      const lista = itens().filter(i => comTema(uniq([...(i.temas || []), ...notasDe(i.id).flatMap(n => n.temas || [])])))
        .sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
      const soltas = notas().filter(n => !n.itemId && comTema(n.temas || [])).sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
      html = `<div class="section-title"><h2 class="h2">Biblioteca</h2><button class="btn btn-accent btn-sm" id="b-novo"><i class="fa-solid fa-plus"></i> Adicionar</button></div>
        <div class="est-galeria">${lista.map(cartaoItem).join('')}<button class="est-card est-card-novo" id="b-novo2"><i class="fa-solid fa-plus"></i><span>${itens().length ? 'Novo' : 'Adicione seu primeiro curso'}</span></button></div>` +
        (soltas.length ? `<div class="section-title"><h2 class="h2">Anotações soltas</h2></div><div class="card list">${soltas.map(n => linhaNota(n)).join('')}</div>` : '');
    }
    $('b-lista').innerHTML = html;
    ['b-novo', 'b-novo2'].forEach(id => { if ($(id)) $(id).onclick = menuNovo; });
    hidratarCapas();
  }

  // ---------- curso / livro ----------
  let ultimoModulo = '';
  function telaItem(id) {
    const it = item(id);
    if (!it) return ir('/');
    const T = TIPOS[it.tipo];
    if (!T.partes) return location.replace('#/n/' + notaUnica(it).id);
    const ns = notasDe(it.id), p = progresso(it), fim = concluido(it);
    pintar(it);
    const modulos = uniq(ns.map(n => n.modulo || ''));
    if (ns.some(n => !n.modulo) && !modulos.includes('')) modulos.unshift('');
    const cartao = n => {
      const abertas = (n.acoes || []).filter(a => !a.feito).length + Ed.caixas(n.conteudo).filter(c => !c.feito && c.texto).length;
      return `<a class="card card-link est-aula" href="#/n/${esc(n.id)}">
        <div class="row-between"><span class="num muted">${ns.indexOf(n) + 1}</span>${fim && (n.status === 'fila' || n.status === 'andamento') ? '<span class="pill est-st est-st-concluido">Concluída</span>' : pill(n.status, it.tipo)}</div>
        <div class="titulo">${esc(tituloNota(n))}</div>
        <div class="trecho">${esc((n.texto || '').replace(/\s+/g, ' ').slice(0, 130))}</div>
        <div class="pe small muted">${n.revisao ? `<span><i class="fa-solid fa-rotate"></i> ${n.revisao.proxima <= hoje() ? 'hoje' : UI.diaMes(n.revisao.proxima)}</span>` : ''}${abertas ? `<span><i class="fa-solid fa-list-check"></i> ${abertas}</span>` : ''}</div>
      </a>`;
    };
    $('est-tela').innerHTML = `
      <a class="est-voltar" href="#/"><i class="fa-solid fa-arrow-left"></i> Biblioteca</a>
      <div class="est-topo-item card card-lg ${fim ? 'card-accent' : ''}">${capaHTML(it, 'grande')}
        <div class="info"><div class="eyebrow">${T.nome}</div><h1 class="h1">${esc(it.titulo)}</h1>
          <div class="wrap-row mt-2">${(it.temas || []).map(t => `<span class="pill pill-accent">${esc(t)}</span>`).join('')}</div>
          ${fim ? `<div class="est-feito-linha mt-3"><i class="fa-solid fa-circle-check"></i> ${feitoTxt(it)} em ${UI.dataBR(it.concluidoEm)}. Volte quando quiser revisar.</div>` : `<div class="small muted mt-3">${p.feitas} de ${p.total} ${p.total === 1 ? T.parte : T.plural}</div>`}<div class="bar mt-2"><span style="width:${fim ? 100 : p.pct}%"></span></div>
          <div class="wrap-row mt-4">${linkSeguro(it.link) ? `<a class="btn btn-white btn-sm" href="${esc(it.link)}" target="_blank" rel="noopener">${T.abrir} <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}<button class="btn btn-sm ${fim ? 'btn-ghost' : 'btn-verde'}" id="i-concluir">${fim ? '<i class="fa-solid fa-rotate-left"></i> Reabrir' : '<i class="fa-solid fa-check"></i> Concluir ' + T.nome.toLowerCase()}</button><button class="btn btn-ghost btn-sm" id="i-tempo"><i class="fa-solid fa-clock"></i> Lançar tempo</button><button class="btn btn-ghost btn-sm" id="i-editar"><i class="fa-solid fa-pen"></i> Editar</button></div>
          ${tempoDe(it.id) ? `<div class="small muted mt-3"><i class="fa-solid fa-clock"></i> ${fmtMin(tempoDe(it.id))} de estudo neste ${T.nome.toLowerCase()}</div>` : ''}
        </div>
      </div>
      <form class="est-nova-aula" id="i-form">
        <input class="input" name="titulo" placeholder="Nome d${T.parte === 'aula' ? 'a aula' : 'o capítulo'}" aria-label="Título" autocomplete="off">
        <input class="input modulo" name="modulo" placeholder="Módulo (opcional)" aria-label="Módulo" value="${esc(ultimoModulo)}" autocomplete="off">
        <button class="btn btn-accent" type="submit"><i class="fa-solid fa-plus"></i> Adicionar</button>
      </form>
      <button class="btn btn-ghost btn-sm" id="i-varias"><i class="fa-solid fa-list"></i> Colar várias de uma vez</button>
      ${ns.length ? modulos.map(m => {
        const grupo = ns.filter(n => (n.modulo || '') === m);
        return grupo.length ? `${m ? `<div class="section-title"><h2 class="h3">${esc(m)}</h2></div>` : '<div class="mt-4"></div>'}<div class="est-aulas">${grupo.map(cartao).join('')}</div>` : '';
      }).join('') : vazio(T.icone, `Escreva o nome d${T.parte === 'aula' ? 'a primeira aula' : 'o primeiro capítulo'} acima.`)}`;
    $('i-editar').onclick = () => formItem(it.tipo, it);
    $('i-concluir').onclick = () => concluir(it, !fim);
    $('i-tempo').onclick = () => lancarTempo({ itemId: it.id });
    $('i-form').onsubmit = e => {
      e.preventDefault();
      const f = e.target, titulo = f.titulo.value.trim();
      if (!titulo) return f.titulo.focus();
      ultimoModulo = f.modulo.value.trim();
      novaNota({ itemId: it.id, titulo, modulo: ultimoModulo, ordem: (ns.at(-1)?.ordem || 0) + 1 });
      telaItem(id);
      $('i-form').titulo.focus();
    };
    $('i-varias').onclick = () => {
      const s = UI.sheet({
        title: 'Colar várias de uma vez',
        html: `<div class="stack"><label class="field"><span>Um título por linha</span><textarea class="textarea" id="v-txt" rows="10" placeholder="Aula 1 — Boas-vindas&#10;Aula 2 — …"></textarea></label><label class="field"><span>Módulo (opcional)</span><input class="input" id="v-mod"></label></div>`,
        foot: '<button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-accent" id="v-ok">Adicionar</button>'
      });
      s.$('#v-ok').onclick = () => {
        const linhas = s.$('#v-txt').value.split('\n').map(l => l.trim()).filter(Boolean);
        if (!linhas.length) return;
        let ordem = ns.at(-1)?.ordem || 0;
        const modulo = s.$('#v-mod').value.trim();
        const novas = linhas.map(titulo => ({ id: App.uid('en_'), itemId: it.id, titulo, modulo, ordem: ++ordem, status: 'fila', link: '', temas: [], conteudo: { ops: [] }, texto: '', resumo: '', perguntas: [], acoes: [], ligadas: [], revisao: null, criadoEm: agoraISO(), atualizadoEm: agoraISO() }));
        DB.putMany('estudos_notas', novas);
        s.close(); telaItem(id);
      };
    };
    hidratarCapas();
  }

  // ---------- anotação ----------
  function telaNota(id) {
    const n = nota(id);
    if (!n) return ir('/');
    const it = item(n.itemId), T = it && TIPOS[it.tipo];
    const irmas = it && T.partes ? notasDe(it.id) : [];
    const pos = irmas.findIndex(x => x.id === n.id);
    const link = linkSeguro(n.link || (it && !T.partes ? it.link : ''));
    const t = lerTimer(), fim = concluido(it);
    const gasto = it && !T.partes ? tempoDe(it.id) : tempoDaNota(n.id);
    pintar(it);
    // no que já foi concluído, "para assistir" e "assistindo" viram "Concluída"
    const situacoes = !fim ? STATUS.map(s => [s, nomeStatus(s, it && it.tipo)])
      : [[n.status === 'fila' ? 'fila' : 'andamento', 'Concluída'], ['anotada', 'Anotada'], ['revisada', 'Revisada']];
    $('est-tela').innerHTML = `
      <article class="est-nota">
        <div class="row-between">
          <a class="est-voltar" href="${it && T.partes ? '#/i/' + esc(it.id) : '#/'}"><i class="fa-solid fa-arrow-left"></i> <span class="truncate">${esc(it && T.partes ? it.titulo : 'Biblioteca')}</span></a>
          <div class="row">
            ${t ? '' : '<button class="btn btn-ghost btn-sm" id="n-estudar"><i class="fa-solid fa-play"></i> Cronômetro</button>'}
            <button class="chip-btn" id="n-apagar" aria-label="Apagar anotação"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
        ${it && !T.partes ? `<div class="est-faixa">${capaHTML(it, 'faixa')}</div>` : ''}
        <textarea class="est-titulo" id="n-titulo" rows="1" placeholder="Título" aria-label="Título">${esc(n.titulo)}</textarea>
        <div class="est-props">
          <span>Status</span><div class="wrap-row"><select class="select est-select" id="n-status" aria-label="Status">${situacoes.map(([s, nome]) => `<option value="${s}" ${n.status === s ? 'selected' : ''}>${nome}</option>`).join('')}</select>${it && !T.partes ? `<button class="btn btn-sm ${fim ? 'btn-ghost' : 'btn-verde'}" id="n-concluir">${fim ? '<i class="fa-solid fa-rotate-left"></i> Reabrir' : '<i class="fa-solid fa-check"></i> Concluir ' + T.nome.toLowerCase()}</button>` : ''}</div>
          ${it && T.partes ? `<span>Módulo</span><div><input class="est-linha" id="n-modulo" value="${esc(n.modulo || '')}" placeholder="Vazio" aria-label="Módulo"></div>` : ''}
          <span>Link</span><div class="row"><input class="est-linha grow" id="n-link" value="${esc(n.link || '')}" placeholder="${it && !T.partes && it.link ? esc(it.link) : 'Vazio'}" aria-label="Link">${link ? `<a class="btn btn-white btn-sm" href="${esc(link)}" target="_blank" rel="noopener" id="n-abrir">Abrir <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}</div>
          <span>Tempo</span><div class="wrap-row"><button class="btn btn-ghost btn-sm" id="n-tempo"><i class="fa-solid fa-clock"></i> Lançar tempo</button>${gasto ? `<span class="small muted">${fmtMin(gasto)} de estudo</span>` : ''}</div>
          <span>Temas</span><div id="n-temas"></div>
          ${it && !T.partes ? `<span>${T.nome}</span><div><button class="btn btn-ghost btn-sm" id="n-item"><i class="fa-solid fa-pen"></i> Editar capa e título</button></div>` : ''}
        </div>
        <div>
          <div class="est-editor-barra" id="n-barra"></div>
          <div class="est-editor" id="n-editor"></div>
        </div>
        <p class="tiny muted est-dica">Atalhos: "- " lista · "[] " caixinha · "# " título · ⌘B negrito · ⌘⇧H grifar · cole prints direto no texto.</p>

        <section class="card card-lg card-accent mt-6" id="n-fechar"></section>
        <section class="card card-lg mt-4">
          <div class="card-head"><h2 class="h2">O que vou aplicar</h2></div>
          <div id="n-acoes"></div>
          <form class="row mt-2" id="n-acao-form"><input class="input" name="t" placeholder="Uma ação concreta: o quê e quando" aria-label="Nova ação" autocomplete="off"><button class="btn btn-ghost btn-icon" aria-label="Adicionar ação"><i class="fa-solid fa-plus"></i></button></form>
        </section>
        <section class="card card-lg mt-4" id="n-conexoes"></section>
        ${pos >= 0 ? `<div class="row-between mt-4">${irmas[pos - 1] ? `<a class="btn btn-ghost btn-sm" href="#/n/${esc(irmas[pos - 1].id)}"><i class="fa-solid fa-arrow-left"></i> Anterior</a>` : '<span></span>'}${irmas[pos + 1] ? `<a class="btn btn-white btn-sm" href="#/n/${esc(irmas[pos + 1].id)}">Próxima <i class="fa-solid fa-arrow-right"></i></a>` : ''}</div>` : ''}
      </article>`;

    const tit = $('n-titulo');
    const ajustarTitulo = () => { tit.style.height = 'auto'; tit.style.height = tit.scrollHeight + 'px'; };
    ajustarTitulo();
    tit.oninput = () => {
      n.titulo = tit.value.replace(/\n/g, ' '); ajustarTitulo(); salvarDepois(n);
      if (it && !T.partes) { it.titulo = n.titulo.trim() || it.titulo; DB.put('estudos_itens', it); }
    };
    tit.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); quill.focus(); } };
    const comecou = () => { if (n.status === 'fila') { n.status = 'andamento'; $('n-status').value = 'andamento'; } };
    $('n-status').onchange = e => { n.status = e.target.value; salvarNota(n); };
    if ($('n-modulo')) $('n-modulo').onchange = e => { n.modulo = e.target.value.trim(); salvarNota(n); };
    $('n-link').onchange = e => { let v = e.target.value.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; n.link = v; salvarNota(n); telaNota(id); };
    campoTemas($('n-temas'), n.temas || [], v => { n.temas = v; salvarNota(n); conexoes(); });
    if ($('n-item')) $('n-item').onclick = () => formItem(it.tipo, it);
    if ($('n-concluir')) $('n-concluir').onclick = () => concluir(it, !fim);
    $('n-tempo').onclick = () => lancarTempo({ itemId: n.itemId || null, notaId: n.id });
    if ($('n-estudar')) $('n-estudar').onclick = () => { gravarJa(); comecar(n.id); };
    $('n-apagar').onclick = async () => {
      const inteiro = it && !T.partes;
      if (!confirm(inteiro ? `Apagar "${it.titulo}" e a anotação? Não dá para desfazer.` : `Apagar a anotação "${tituloNota(n)}"? Não dá para desfazer.`)) return;
      pendente = null; clearTimeout(pendenteTimer);
      await apagarNotas([n]);
      if (inteiro) { if (it.capaPath) Ed.apagarImagens([it.capaPath]).catch(() => {}); DB.remove('estudos_itens', it.id); }
      ir(it && T.partes ? '/i/' + it.id : '/');
    };

    const quill = Ed.criar($('n-editor'), $('n-barra'), {
      delta: n.conteudo, pasta: n.id,
      onChange: (conteudo, texto) => { n.conteudo = conteudo; n.texto = texto; comecou(); salvarDepois(n); }
    });

    // ----- fechar a aula: resumo de memória + perguntas -----
    const oQue = !T ? 'a anotação' : T.parte ? (T.parte === 'aula' ? 'a aula' : 'o capítulo') : T.oque;
    function fechamento() {
      const rv = n.revisao;
      $('n-fechar').innerHTML = `
        <div class="card-head"><h2 class="h2">Fechar ${oQue}</h2>${rv ? `<span class="pill pill-accent">Revisão: ${rv.proxima <= hoje() ? 'hoje' : UI.dataBR(rv.proxima)}</span>` : ''}</div>
        <div class="field"><span class="row-between"><span>Com as minhas palavras, sem olhar (3 linhas bastam)</span><button type="button" class="btn btn-ghost btn-sm" id="n-esconder"><i class="fa-solid fa-eye-slash"></i> Esconder anotação</button></span>
          <textarea class="textarea" id="n-resumo" aria-label="Resumo com as minhas palavras" placeholder="O que eu entendi…">${esc(n.resumo || '')}</textarea></div>
        <div class="field mt-3"><span>Perguntas para o eu do futuro</span>
          ${(n.perguntas || []).map(p => `<div class="row est-perg"><i class="fa-solid fa-circle-question accent-text"></i><span class="grow">${esc(p.texto)}</span><button type="button" class="chip-btn" data-tirar="${esc(p.id)}" aria-label="Tirar pergunta"><i class="fa-solid fa-xmark"></i></button></div>`).join('')}
          <form class="row" id="n-perg-form"><input class="input" name="t" placeholder="Ex.: por que o preço âncora funciona?" aria-label="Nova pergunta" autocomplete="off"><button class="btn btn-ghost btn-icon" aria-label="Adicionar pergunta"><i class="fa-solid fa-plus"></i></button></form>
        </div>
        <div class="wrap-row mt-4">${rv
          ? '<a class="btn btn-white btn-sm" href="#/revisar/' + esc(n.id) + '"><i class="fa-solid fa-rotate"></i> Revisar agora</a><button type="button" class="btn btn-ghost btn-sm" id="n-sair-rev">Tirar da revisão</button>'
          : '<button type="button" class="btn btn-accent" id="n-rev"><i class="fa-solid fa-rotate"></i> Colocar na revisão</button>'}</div>`;
      $('n-resumo').oninput = e => { n.resumo = e.target.value; comecou(); salvarDepois(n); };
      $('n-esconder').onclick = () => {
        const escondido = $('n-editor').classList.toggle('escondido');
        $('n-esconder').innerHTML = escondido ? '<i class="fa-solid fa-eye"></i> Mostrar anotação' : '<i class="fa-solid fa-eye-slash"></i> Esconder anotação';
        quill.enable(!escondido);
        if (escondido) quill.blur();
      };
      $('n-perg-form').onsubmit = e => {
        e.preventDefault();
        const v = e.target.t.value.trim(); if (!v) return;
        n.perguntas = [...(n.perguntas || []), { id: App.uid('p_'), texto: v }];
        salvarNota(n); fechamento(); $('n-perg-form').t.focus();
      };
      $('n-fechar').querySelectorAll('[data-tirar]').forEach(b => b.onclick = () => { n.perguntas = n.perguntas.filter(p => p.id !== b.dataset.tirar); salvarNota(n); fechamento(); });
      if ($('n-rev')) $('n-rev').onclick = () => {
        if (!(n.resumo || '').trim() && !(n.perguntas || []).length) { App.toast('Escreva o resumo ou uma pergunta antes.', 'warn'); return; }
        n.revisao = { etapa: 0, proxima: UI.addDias(hoje(), INTERVALOS[0]), historico: [] };
        if (n.status !== 'revisada') { n.status = 'anotada'; $('n-status').value = 'anotada'; }
        salvarNota(n); fechamento();
        App.toast('Pronto. Volta para você amanhã.', 'ok');
      };
      if ($('n-sair-rev')) $('n-sair-rev').onclick = () => { n.revisao = null; salvarNota(n); fechamento(); };
    }

    // ----- ações -----
    function acoes() {
      $('n-acoes').innerHTML = (n.acoes || []).map(a => `<div class="row est-acao"><label class="check grow"><input type="checkbox" data-a="${esc(a.id)}" ${a.feito ? 'checked' : ''}><span class="${a.feito ? 'feito' : ''}">${esc(a.texto)}</span></label><button type="button" class="chip-btn" data-x="${esc(a.id)}" aria-label="Apagar ação"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
      $('n-acoes').querySelectorAll('[data-a]').forEach(c => c.onchange = () => { n.acoes.find(a => a.id === c.dataset.a).feito = c.checked; salvarNota(n); acoes(); });
      $('n-acoes').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { n.acoes = n.acoes.filter(a => a.id !== b.dataset.x); salvarNota(n); acoes(); });
    }
    $('n-acao-form').onsubmit = e => {
      e.preventDefault();
      const v = e.target.t.value.trim(); if (!v) return;
      n.acoes = [...(n.acoes || []), { id: App.uid('a_'), texto: v, feito: false }];
      salvarNota(n); acoes(); e.target.reset();
    };

    // ----- conexões -----
    function conexoes() {
      const meus = temasDe(n);
      const manuais = uniq([...(n.ligadas || []), ...notas().filter(x => (x.ligadas || []).includes(n.id)).map(x => x.id)]).map(nota).filter(Boolean);
      const porTema = notas().filter(x => x.id !== n.id && !manuais.includes(x) && (!n.itemId || x.itemId !== n.itemId))
        .map(x => ({ x, comum: temasDe(x).filter(t => meus.includes(t)) })).filter(o => o.comum.length && (o.x.texto || o.x.resumo))
        .sort((a, b) => b.comum.length - a.comum.length).slice(0, 6);
      const outras = notas().filter(x => x.id !== n.id && !manuais.includes(x)).sort((a, b) => tituloNota(a).localeCompare(tituloNota(b), 'pt-BR'));
      $('n-conexoes').innerHTML = `
        <div class="card-head"><h2 class="h2">Conexões</h2></div>
        <p class="small muted" style="margin:-6px 0 10px">Com o que isso se liga? Pensar nisso é o que fixa.</p>
        ${manuais.length ? `<div class="list">${manuais.map(x => linhaNota(x, `<button type="button" class="chip-btn" data-desligar="${esc(x.id)}" aria-label="Desfazer ligação"><i class="fa-solid fa-link-slash"></i></button>`)).join('')}</div>` : ''}
        ${porTema.length ? `<div class="eyebrow mt-3">Mesmo tema</div><div class="list">${porTema.map(o => linhaNota(o.x, `<span class="pill">${esc(o.comum[0])}</span>`)).join('')}</div>` : ''}
        ${outras.length ? `<select class="select mt-3" id="n-ligar" aria-label="Ligar a outra anotação"><option value="">+ Ligar a outra anotação…</option>${outras.map(x => `<option value="${esc(x.id)}">${esc(tituloNota(x))}${item(x.itemId) && !x.principal ? ' — ' + esc(item(x.itemId).titulo) : ''}</option>`).join('')}</select>` : '<p class="small muted">Quando houver mais anotações, dá para ligar umas às outras.</p>'}`;
      if ($('n-ligar')) $('n-ligar').onchange = e => { if (!e.target.value) return; n.ligadas = uniq([...(n.ligadas || []), e.target.value]); salvarNota(n); conexoes(); };
      $('n-conexoes').querySelectorAll('[data-desligar]').forEach(b => b.onclick = e => {
        e.preventDefault();
        const outra = nota(b.dataset.desligar);
        n.ligadas = (n.ligadas || []).filter(i => i !== outra.id); salvarNota(n);
        if ((outra.ligadas || []).includes(n.id)) { outra.ligadas = outra.ligadas.filter(i => i !== n.id); DB.put('estudos_notas', outra); }
        conexoes();
      });
    }
    fechamento(); acoes(); conexoes(); hidratarCapas();
  }

  // ---------- revisão ----------
  function responder(n, r) {
    const rv = n.revisao;
    rv.historico = [...(rv.historico || []), { em: agoraISO(), r }];
    let d;
    if (r === 'sim') { rv.etapa = Math.min(rv.etapa + 1, INTERVALOS.length - 1); d = INTERVALOS[rv.etapa]; }
    else if (r === 'mais') d = Math.max(1, Math.round(INTERVALOS[rv.etapa] / 2));
    else { rv.etapa = 0; d = 1; }
    rv.proxima = UI.addDias(hoje(), d);
    if (r !== 'nao') n.status = 'revisada';
    salvarNota(n);
    return d;
  }
  function telaRevisar(soEsta) {
    const fila = soEsta ? [nota(soEsta)].filter(n => n && n.revisao) : devidas();
    const n = fila[0];
    if (!n) {
      const futuras = notas().filter(x => x.revisao).sort((a, b) => a.revisao.proxima.localeCompare(b.revisao.proxima)).slice(0, 8);
      $('est-tela').innerHTML = `<div class="hero"><h1 class="display">Revisão<br><span class="soft">em dia</span></h1><p>Para uma anotação entrar aqui, abra ela e toque em "Colocar na revisão".</p></div>
        ${futuras.length ? `<div class="section-title"><h2 class="h2">As próximas</h2></div><div class="card list">${futuras.map(x => linhaNota(x, `<span class="pill">${UI.diaMes(x.revisao.proxima)}</span>`)).join('')}</div>` : ''}`;
      return;
    }
    const it = item(n.itemId);
    $('est-tela').innerHTML = `
      <div class="est-nota">
        <div class="row-between"><a class="est-voltar" href="#/"><i class="fa-solid fa-arrow-left"></i> Biblioteca</a><span class="pill">${soEsta ? 'Revisão avulsa' : `${fila.length} na fila`}</span></div>
        <div class="card card-lg card-accent mt-3">
          <div class="eyebrow">${esc(it && !n.principal ? it.titulo : it ? TIPOS[it.tipo].nome : 'Anotação')}</div>
          <h1 class="h1 mt-2">${esc(tituloNota(n))}</h1>
          <p class="soft mt-3">Responda de cabeça, sem olhar. O esforço de lembrar é o que grava.</p>
          <ol class="est-questoes">${((n.perguntas || []).length ? n.perguntas.map(p => p.texto) : ['O que você lembra de mais importante?']).map(q => `<li>${esc(q)}</li>`).join('')}</ol>
          <textarea class="textarea" id="r-txt" placeholder="Se quiser, escreva a resposta aqui" aria-label="Minha resposta"></textarea>
          <button class="btn btn-white btn-block mt-3" id="r-ver"><i class="fa-solid fa-eye"></i> Conferir na anotação</button>
        </div>
        <div id="r-resposta" hidden>
          <div class="card card-lg mt-4">
            ${(n.resumo || '').trim() ? `<div class="eyebrow">O que você escreveu no dia</div><p class="est-resumo">${esc(n.resumo)}</p><hr class="divider">` : ''}
            <div class="est-editor leitura" id="r-nota"></div>
            <a class="btn btn-ghost btn-sm mt-3" href="#/n/${esc(n.id)}"><i class="fa-solid fa-pen"></i> Abrir a anotação</a>
          </div>
          <div class="est-notas-rev">
            <button class="btn btn-danger" data-r="nao">Não lembrei<small>volta amanhã</small></button>
            <button class="btn btn-ghost" data-r="mais">Mais ou menos<small id="d-mais"></small></button>
            <button class="btn btn-accent" data-r="sim">Lembrei<small id="d-sim"></small></button>
          </div>
        </div>
      </div>`;
    const em = d => d === 1 ? 'volta amanhã' : `volta em ${d} dias`;
    $('d-sim').textContent = em(INTERVALOS[Math.min(n.revisao.etapa + 1, INTERVALOS.length - 1)]);
    $('d-mais').textContent = em(Math.max(1, Math.round(INTERVALOS[n.revisao.etapa] / 2)));
    $('r-ver').onclick = () => {
      $('r-resposta').hidden = false; $('r-ver').hidden = true;
      if (Ed.texto(n.conteudo)) Ed.leitura($('r-nota'), n.conteudo); else $('r-nota').innerHTML = '<p class="muted small">Sem texto na anotação.</p>';
    };
    $('est-tela').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      const d = responder(n, b.dataset.r);
      App.toast(d === 1 ? 'Volta amanhã.' : `Volta em ${d} dias.`, 'ok');
      if (soEsta) ir('/n/' + n.id); else { window.scrollTo(0, 0); telaRevisar(); abas('revisar'); }
    });
  }

  // ---------- ações ----------
  function todasAcoes() {
    const out = [];
    notas().forEach(n => {
      (n.acoes || []).forEach(a => out.push({ n, tipo: 'a', id: a.id, texto: a.texto, feito: a.feito }));
      Ed.caixas(n.conteudo).forEach((c, i) => c.texto && out.push({ n, tipo: 'c', id: i, texto: c.texto, feito: c.feito }));
    });
    return out;
  }
  function telaAcoes() {
    const todas = todasAcoes(), abertas = todas.filter(a => !a.feito), feitas = todas.filter(a => a.feito);
    const linha = a => `<label class="item check"><input type="checkbox" data-n="${esc(a.n.id)}" data-tipo="${a.tipo}" data-id="${esc(a.id)}" ${a.feito ? 'checked' : ''}><span class="grow"><span class="title ${a.feito ? 'feito' : ''}">${esc(a.texto)}</span><a class="sub est-origem" href="#/n/${esc(a.n.id)}">${esc(tituloNota(a.n))}</a></span></label>`;
    $('est-tela').innerHTML = `<div class="hero"><h1 class="display">Para aplicar<br><span class="soft">${abertas.length} em aberto</span></h1><p>Tudo o que você marcou para fazer, de todas as anotações. Estudo vira resultado quando sai daqui.</p></div>
      ${abertas.length ? `<div class="card list">${abertas.map(linha).join('')}</div>` : vazio('fa-list-check', 'Nada em aberto.')}
      ${feitas.length ? `<details class="mt-4"><summary class="muted small">Feitas (${feitas.length})</summary><div class="card list mt-2">${feitas.map(linha).join('')}</div></details>` : ''}`;
    $('est-tela').querySelectorAll('input[data-n]').forEach(c => c.onchange = () => {
      const n = nota(c.dataset.n);
      if (c.dataset.tipo === 'a') n.acoes.find(a => a.id === c.dataset.id).feito = c.checked;
      else n.conteudo = Ed.alternarCaixa(n.conteudo, +c.dataset.id);
      salvarNota(n); telaAcoes(); abas('acoes');
    });
  }

  // ---------- navegação ----------
  function ir(caminho) { if (location.hash === '#' + caminho) rota(); else location.hash = caminho; }
  function abas(tela) {
    const atual = { '': '', i: '', n: '', revisar: 'revisar', acoes: 'acoes', mapa: 'mapa', perguntar: 'perguntar' }[tela] || '';
    const dv = devidas().length, ab = todasAcoes().filter(a => !a.feito).length;
    const aba = (k, icone, nome, num) => `<a href="#/${k}" class="${atual === k ? 'on' : ''}"><i class="fa-solid ${icone}"></i>${nome}${num ? ` <span class="count">${num}</span>` : ''}</a>`;
    $('est-abas').innerHTML = aba('', 'fa-book-open', 'Biblioteca') + aba('revisar', 'fa-rotate', 'Revisar', dv) + aba('acoes', 'fa-list-check', 'Aplicar', ab) + aba('mapa', 'fa-circle-nodes', 'Mapa') + aba('perguntar', 'fa-wand-magic-sparkles', 'Perguntar');
    const on = $('est-abas').querySelector('.on');
    if (on) $('est-abas').scrollLeft = on.offsetLeft - ($('est-abas').clientWidth - on.offsetWidth) / 2;
  }
  function rota() {
    gravarJa();
    const [, tela = '', arg] = (location.hash.slice(1) || '/').split('/');
    document.body.classList.toggle('est-na-nota', tela === 'n');
    $('est-tela').classList.remove('est-verde');
    abas(tela);
    if (tela === 'i') telaItem(arg);
    else if (tela === 'n') telaNota(arg);
    else if (tela === 'revisar') telaRevisar(arg);
    else if (tela === 'acoes') telaAcoes();
    else if (tela === 'mapa') window.EstMapa.mapa($('est-tela'));
    else if (tela === 'perguntar') window.EstMapa.perguntar($('est-tela'));
    else telaBiblioteca();
  }

  // outro aparelho mudou alguma coisa enquanto esta aba estava parada
  async function atualizar() {
    if (document.visibilityState !== 'visible') { gravarJa(); return; }
    tique();
    const mudou = await DB.reload(COLS);
    const escrevendo = document.activeElement && document.activeElement.closest('input, textarea, .ql-editor, select');
    if (mudou && !escrevendo && !document.querySelector('.sheet-back')) rota();
  }

  function iniciar() {
    recuperarRascunhos();
    window.addEventListener('hashchange', () => { window.scrollTo(0, 0); rota(); });
    document.addEventListener('visibilitychange', atualizar);
    window.addEventListener('pagehide', gravarJa);
    window.addEventListener('beforeunload', gravarJa);
    $('b-mais').onclick = menuNovo;
    $('est-flutuante').querySelector('button').onclick = parar;
    setInterval(tique, 1000);
    tique();
    rota();
  }

  window.Estudos = { iniciar, ir, itens, notas, item, nota, temasDe, todosTemas, tituloNota, TIPOS };
})();
