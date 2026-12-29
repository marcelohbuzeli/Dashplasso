/* =====================================================================
   Estudos — editor de anotações (Quill 2 com barra própria)
   O texto é guardado como Delta (JSON), nunca como HTML. As imagens vão
   para o Storage privado "referencias", em <usuário>/estudos/…, e o texto
   guarda só o caminho.
   ===================================================================== */
(function () {
  'use strict';
  const BUCKET = 'referencias';
  const comBanco = () => !!(window.App && App.configured && App.supabase && App.user);

  // ---------- imagens ----------
  const urls = new Map();
  async function assinar(paths) {
    const faltam = [...new Set(paths)].filter(p => p && !urls.has(p));
    if (!faltam.length || !comBanco()) return;
    const { data, error } = await App.supabase.storage.from(BUCKET).createSignedUrls(faltam, 6 * 3600);
    if (error) return;
    (data || []).forEach(d => d.signedUrl && urls.set(d.path, d.signedUrl));
  }
  const urlDe = p => urls.get(p) || '';

  async function reduzir(file, max) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui ler ' + (file.name || 'a imagem'))); i.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }

  // devolve {path} (no banco) ou {data} (modo de teste local, sem banco)
  async function enviarImagem(file, pasta, max = 1600) {
    const c = await reduzir(file, max);
    if (!comBanco()) return { data: c.toDataURL('image/jpeg', 0.7) };
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
    const path = `${App.user.id}/estudos/${String(pasta).replace(/[^\w-]/g, '_')}/${App.uid('f_')}.jpg`;
    const { error } = await App.supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(error.message);
    await assinar([path]);
    return { path };
  }
  async function apagarImagens(paths) {
    if (comBanco() && paths.length) await App.supabase.storage.from(BUCKET).remove(paths);
  }

  // ---------- leitura do Delta ----------
  const ops = d => (d && d.ops) || [];
  // Colunas e tabelas ficam guardadas como um item só do Delta, cada espaço com o seu Delta:
  // {colunas: {a, b}} e {tabela: {linhas: [[…], […]]}}.
  const colunasDe = o => o && o.insert && o.insert.colunas;
  const tabelaDe = o => o && o.insert && o.insert.tabela;
  // os Deltas guardados dentro de um item (null para texto e imagem)
  const dentroDe = o => { const c = colunasDe(o); if (c) return [c.a, c.b]; const t = tabelaDe(o); return t ? t.linhas.flat() : null; };
  const texto = d => ops(d).map(o => {
    if (typeof o.insert === 'string') return o.insert;
    const t = tabelaDe(o); // na busca e na IA, cada linha da tabela vira "célula | célula"
    if (t) return t.linhas.map(l => l.map(x => texto(x).replace(/\n+/g, ' '))).filter(l => l.some(Boolean)).map(l => l.join(' | ') + '\n').join('');
    const c = colunasDe(o);
    return c ? texto(c.a) + '\n' + texto(c.b) + '\n' : ' ';
  }).join('').trim();
  const fotos = d => ops(d).flatMap(o => {
    const dentro = dentroDe(o);
    if (dentro) return dentro.flatMap(fotos);
    const p = o.insert && o.insert.foto && o.insert.foto.path;
    return p ? [p] : [];
  });

  const ehCaixa = o => o.attributes && (o.attributes.list === 'checked' || o.attributes.list === 'unchecked') && typeof o.insert === 'string';

  // caixinhas ([ ]) escritas dentro da anotação (nas colunas e tabelas, na ordem de leitura)
  function caixas(delta) {
    const out = []; let linha = '';
    ops(delta).forEach(o => {
      const dentro = dentroDe(o);
      if (dentro) { dentro.forEach(x => out.push(...caixas(x))); linha = ''; return; }
      if (typeof o.insert !== 'string') return;
      const partes = o.insert.split('\n');
      partes.forEach((p, i) => {
        linha += p;
        if (i === partes.length - 1) return;
        if (ehCaixa(o)) out.push({ texto: linha.trim(), feito: o.attributes.list === 'checked' });
        linha = '';
      });
    });
    return out;
  }
  // marca/desmarca a n-ésima caixinha (na mesma ordem de caixas) e devolve um Delta novo
  function alternarCaixa(delta, n) {
    let k = 0;
    const andar = d => {
      const novo = [];
      ops(d).forEach(o => {
        const c = colunasDe(o), t = tabelaDe(o);
        if (c) { const a = andar(c.a), b = andar(c.b); novo.push({ insert: { colunas: { a, b } } }); return; }
        if (t) { novo.push({ insert: { tabela: { linhas: t.linhas.map(l => l.map(x => andar(x))) } } }); return; }
        if (!ehCaixa(o)) { novo.push(o); return; }
        const qtd = o.insert.split('\n').length - 1;
        if (n < k || n >= k + qtd) { novo.push(o); k += qtd; return; }
        const antes = n - k, depois = qtd - antes - 1;
        const virado = o.attributes.list === 'checked' ? 'unchecked' : 'checked';
        if (antes) novo.push({ insert: '\n'.repeat(antes), attributes: o.attributes });
        novo.push({ insert: '\n', attributes: { ...o.attributes, list: virado } });
        if (depois) novo.push({ insert: '\n'.repeat(depois), attributes: o.attributes });
        k += qtd;
      });
      return { ops: novo };
    };
    return andar(delta);
  }

  // ---------- cores (translúcidas no grifo, para o texto continuar legível no escuro) ----------
  const GRIFOS = [
    ['Amarelo', 'rgba(255, 212, 59, 0.38)'], ['Verde', 'rgba(81, 207, 102, 0.34)'], ['Azul', 'rgba(77, 171, 247, 0.36)'],
    ['Rosa', 'rgba(240, 101, 149, 0.36)'], ['Roxo', 'rgba(151, 117, 250, 0.40)'], ['Laranja', 'rgba(255, 146, 43, 0.38)']
  ];
  const CORES = [
    ['Amarelo', 'rgb(255, 212, 59)'], ['Laranja', 'rgb(255, 159, 67)'], ['Vermelho', 'rgb(255, 107, 129)'], ['Rosa', 'rgb(247, 131, 172)'],
    ['Roxo', 'rgb(177, 151, 252)'], ['Azul', 'rgb(116, 192, 252)'], ['Verde', 'rgb(105, 219, 124)'], ['Cinza', 'rgb(173, 181, 189)']
  ];
  const permitidas = new Set([...GRIFOS, ...CORES].map(c => c[1].replace(/\s/g, '')));

  // ---------- Quill ----------
  let registrado = false;
  function registrar() {
    if (registrado) return; registrado = true;
    const BlockEmbed = Quill.import('blots/block/embed');
    class Foto extends BlockEmbed {
      static create(v) {
        const node = super.create();
        node.setAttribute('contenteditable', 'false');
        const img = document.createElement('img');
        img.alt = 'Imagem da anotação';
        if (v && v.path) { node.dataset.path = v.path; const u = urlDe(v.path); if (u) img.src = u; }
        else if (v && /^data:image\//.test(v.data || '')) img.src = v.data;
        node.appendChild(img);
        return node;
      }
      static value(node) {
        if (node.dataset.path) return { path: node.dataset.path };
        const img = node.querySelector('img');
        return { data: (img && img.getAttribute('src')) || '' };
      }
    }
    Foto.blotName = 'foto'; Foto.tagName = 'div'; Foto.className = 'est-foto';
    Quill.register(Foto);
  }

  async function hidratar(root) {
    const nos = [...root.querySelectorAll('.est-foto[data-path]')];
    await assinar(nos.map(n => n.dataset.path));
    nos.forEach(n => { const i = n.querySelector('img'), u = urlDe(n.dataset.path); if (i && u && !i.getAttribute('src')) i.src = u; });
  }

  const FORMATOS = ['header', 'bold', 'italic', 'underline', 'strike', 'color', 'background', 'list', 'indent', 'blockquote', 'link', 'image', 'foto'];

  function base(el, opts) {
    registrar();
    return new Quill(el, { formats: FORMATOS, ...opts });
  }

  // Na tela a anotação é uma pilha de editores independentes: texto, [coluna | coluna], texto,
  // [tabela], texto… (um editor nunca fica dentro de outro). Sempre há texto antes e depois de um bloco.
  const VAZIO = () => [{ insert: '\n' }];
  const vazia = l => !l.length || (l.length === 1 && l[0].insert === '\n' && !l[0].attributes);
  const juntar = listas => { const r = listas.filter(l => !vazia(l)).flat(); return r.length ? r : VAZIO(); };
  function partes(delta) {
    const out = [{ texto: [] }];
    ops(delta).forEach(o => {
      const c = colunasDe(o), t = tabelaDe(o);
      if (c) out.push({ colunas: c }, { texto: [] });
      else if (t) out.push({ tabela: t.linhas }, { texto: [] });
      else out[out.length - 1].texto.push(o);
    });
    return out;
  }
  function div(classe, pai, antesDe = null) {
    const d = document.createElement('div');
    d.className = classe;
    pai.insertBefore(d, antesDe);
    return d;
  }
  const contarColunas = (tabela, n) => tabela.style.setProperty('--cols', n);
  // monta a <table> com um editor por célula; `fazer(elemento, ops)` cria cada editor
  function montarTabela(pai, linhas, fazer) {
    const tabela = document.createElement('table');
    tabela.className = 'est-tabela';
    div('est-tabela-rolagem', pai).appendChild(tabela);
    const corpo = tabela.createTBody();
    const editores = linhas.map(l => { const tr = corpo.insertRow(); return l.map(cel => fazer(div('est-cel', tr.insertCell()), ops(cel))); });
    contarColunas(tabela, linhas[0].length);
    return { tabela, corpo, editores };
  }

  // só leitura (usado na revisão)
  function leitura(el, delta) {
    el.innerHTML = '';
    const mostrar = (alvo, lista) => base(alvo, { readOnly: true }).setContents({ ops: lista.length ? lista : VAZIO() }, 'silent');
    partes(delta).forEach(p => {
      if (p.texto) { if (!vazia(p.texto)) mostrar(div('est-seg', el), p.texto); return; }
      if (p.tabela) { montarTabela(div('est-tabela-bloco', el), p.tabela, mostrar); return; }
      const d = div('est-colunas', el);
      mostrar(div('est-col', d), ops(p.colunas.a)); mostrar(div('est-col', d), ops(p.colunas.b));
    });
    hidratar(el);
  }

  const atalhos = () => ({
    titulo: {
      key: ' ', collapsed: true, prefix: /^#{1,3}$/, format: { header: false, list: false },
      handler(range, ctx) {
        const n = ctx.prefix.length;
        this.quill.deleteText(range.index - n, n, 'user');
        this.quill.formatLine(range.index - n, 1, 'header', n, 'user');
        return false;
      }
    },
    grifar: { key: 'h', shortKey: true, shiftKey: true, handler(range) { const f = this.quill.getFormat(range); this.quill.format('background', f.background ? false : GRIFOS[0][1], 'user'); return false; } }
  });
  // texto colado de outros lugares não traz as cores deles (ficariam ilegíveis no fundo escuro)
  function limparColagem(node, d) {
    d.ops.forEach(o => ['color', 'background'].forEach(k => {
      const v = o.attributes && o.attributes[k];
      if (v && !permitidas.has(String(v).replace(/\s/g, ''))) delete o.attributes[k];
    }));
    return d;
  }

  const BOTOES_TABELA = [['mais-linha', '+ Linha'], ['mais-coluna', '+ Coluna'], ['menos-linha', 'Apagar linha'], ['menos-coluna', 'Apagar coluna'], ['apagar', 'Apagar tabela']];

  function criar(el, barra, { delta, pasta, onChange }) {
    el.innerHTML = '';
    const blocos = []; // texto {el, q} · colunas {el, a, b} · tabela {el, tabela, corpo, linhas}
    let ativo = null, ligado = true, botoes = null;

    const editoresDe = x => x.q ? [x.q] : x.a ? [x.a, x.b] : x.linhas.flat();
    const conteudoDe = q => ({ ops: q.getContents().ops });
    const serializar = () => ({ ops: blocos.flatMap(x => {
      if (x.q) return x.q.getContents().ops;
      if (x.a) return [{ insert: { colunas: { a: conteudoDe(x.a), b: conteudoDe(x.b) } } }];
      return [{ insert: { tabela: { linhas: x.linhas.map(l => l.map(conteudoDe)) } } }];
    }) });
    const mudou = () => { const c = serializar(); onChange(c, texto(c)); };

    const inserirImagens = async (q, indice, arquivos) => {
      for (const f of arquivos) {
        if (!/^image\//.test(f.type)) continue;
        try {
          App.toast('Enviando imagem…');
          const v = await enviarImagem(f, pasta);
          if (!q.root.isConnected) return;
          q.insertEmbed(indice, 'foto', v, 'user');
          indice += 1;
          q.setSelection(indice, 0, 'silent');
        } catch (e) { App.toast('Não consegui enviar a imagem: ' + e.message, 'err'); }
      }
    };

    // o editor onde o cursor está agora (o que tem o foco vale mais que o último anotado)
    const atual = () => { const q = blocos.flatMap(editoresDe).find(x => x.root.contains(document.activeElement)); if (q) ativo = q; return ativo; };
    const marcarAtivo = () => blocos.forEach(x => {
      if (x.q) return;
      const aqui = editoresDe(x).includes(ativo);
      if (aqui) x.ultima = ativo;
      x.el.classList.toggle('ativa', aqui);
    });
    function novoEditor(alvo, lista) {
      const q = base(alvo, {
        modules: {
          history: { userOnly: true },
          uploader: { mimetypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic'], handler(range, files) { inserirImagens(this.quill || q, range.index, files); } },
          keyboard: { bindings: atalhos() }
        }
      });
      q.clipboard.addMatcher(Node.ELEMENT_NODE, limparColagem);
      q.setContents({ ops: lista.length ? lista : VAZIO() }, 'silent');
      q.history.clear();
      q.enable(ligado);
      q.on('text-change', (d, o, origem) => { if (origem === 'user') mudou(); });
      q.root.addEventListener('focus', () => { const trocou = ativo !== q; ativo = q; marcarAtivo(); if (botoes) botoes.focou(trocou); });
      q.on('editor-change', () => { if (q === ativo && botoes) botoes.estado(); });
      return q;
    }
    const blocoTexto = (lista, antesDe) => { const d = div('est-seg', el, antesDe); return { el: d, q: novoEditor(d, lista) }; };
    const blocoColunas = (a, b, antesDe) => { const d = div('est-colunas', el, antesDe); return { el: d, a: novoEditor(div('est-col', d), a), b: novoEditor(div('est-col', d), b) }; };
    function blocoTabela(linhas, antesDe) {
      const d = div('est-tabela-bloco', el, antesDe);
      const { tabela, corpo, editores } = montarTabela(d, linhas, novoEditor);
      const x = { el: d, tabela, corpo, linhas: editores };
      const acoes = div('est-tabela-acoes', d);
      acoes.innerHTML = BOTOES_TABELA.map(([k, nome]) => `<button type="button" class="btn btn-ghost btn-sm" data-t="${k}">${nome}</button>`).join('');
      acoes.querySelectorAll('button').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => mexerNaTabela(x, b.dataset.t); });
      // Tab anda pelas células (antes de o editor transformar em espaço)
      tabela.addEventListener('keydown', e => { if (e.key !== 'Tab' || e.isComposing) return; e.preventDefault(); e.stopPropagation(); andarNaTabela(x, e.shiftKey ? -1 : 1); }, true);
      return x;
    }

    function enfeitar() {
      el.classList.toggle('varios', blocos.length > 1);
      blocos.forEach(x => {
        if (x.q) x.q.root.dataset.placeholder = blocos.length === 1 ? 'Escreva suas anotações aqui…' : '';
        else if (x.a) { x.a.root.dataset.placeholder = 'Coluna 1'; x.b.root.dataset.placeholder = 'Coluna 2'; }
      });
      marcarAtivo();
    }
    const colunasDoAtivo = () => { const q = atual(); return blocos.findIndex(x => x.a === q || x.b === q); };
    const tabelaDoAtivo = () => { const q = atual(); return blocos.findIndex(x => x.linhas && editoresDe(x).includes(q)); };
    const focar = q => { q.focus(); q.setSelection(q.getLength() - 1, 0, 'silent'); };
    const refazer = () => { enfeitar(); hidratar(el); mudou(); };

    // põe um bloco depois da linha do cursor (ou no lugar dela, se estiver vazia)
    function abrirBloco(sel, fazer) {
      atual();
      const dentro = blocos.findIndex(x => !x.q && editoresDe(x).includes(ativo));
      if (dentro >= 0) { // o cursor está em colunas ou numa tabela: o bloco novo vai logo abaixo
        const antesDe = blocos[dentro + 1].el, linha = blocoTexto([], antesDe), novo = fazer(antesDe);
        blocos.splice(dentro + 1, 0, linha, novo);
        return novo;
      }
      const q = ativo, i = blocos.findIndex(x => x.q === q);
      const [linha] = q.getLine(sel ? sel.index : q.getLength() - 1);
      const inicio = q.getIndex(linha), fim = inicio + linha.length();
      const linhaVazia = linha.length() === 1 && !linha.domNode.classList.contains('est-foto');
      const antes = q.getContents(0, linhaVazia ? inicio : fim).ops;
      const depois = q.getContents(fim).ops;
      q.setContents({ ops: antes.length ? antes : VAZIO() }, 'api');
      q.history.clear();
      const proximo = blocos[i + 1] ? blocos[i + 1].el : null;
      const novo = fazer(proximo);
      blocos.splice(i + 1, 0, novo, blocoTexto(depois, proximo));
      return novo;
    }
    // tira um bloco; `voltam` são os trechos dele que continuam no texto corrido
    function tirarBloco(k, voltam) {
      const x = blocos[k], antes = blocos[k - 1], depois = blocos[k + 1];
      antes.q.setContents({ ops: juntar([antes.q.getContents().ops, ...voltam, depois.q.getContents().ops]) }, 'api');
      antes.q.history.clear();
      x.el.remove(); depois.el.remove();
      blocos.splice(k, 2);
      ativo = antes.q;
      refazer();
      antes.q.focus();
    }

    // ----- linhas e colunas da tabela -----
    const escrita = q => q.getLength() > 1; // tem texto ou imagem
    const celulaNova = td => novoEditor(div('est-cel', td), []);
    function novaLinha(x, r) {
      const tr = x.corpo.insertRow(r + 1);
      x.linhas.splice(r + 1, 0, x.linhas[0].map(() => celulaNova(tr.insertCell())));
    }
    function novaColuna(x, c) {
      x.linhas.forEach((l, r) => l.splice(c + 1, 0, celulaNova(x.corpo.rows[r].insertCell(c + 1))));
      contarColunas(x.tabela, x.linhas[0].length);
    }
    function mexerNaTabela(x, acao) {
      if (!ligado) return;
      // a célula em que se age: a do cursor ou, se ele saiu da tabela, a última usada nela
      const celula = editoresDe(x).includes(atual()) ? ativo : x.ultima;
      let r = x.linhas.findIndex(l => l.includes(celula));
      if (r < 0) r = x.linhas.length - 1;
      const c = Math.max(0, x.linhas[r].indexOf(celula));
      let destino;
      if (acao === 'mais-linha') { novaLinha(x, r); destino = x.linhas[r + 1][0]; }
      else if (acao === 'mais-coluna') { novaColuna(x, c); destino = x.linhas[r][c + 1]; }
      else if (acao === 'menos-linha' && x.linhas.length > 1) {
        if (x.linhas[r].some(escrita) && !confirm('Apagar esta linha e o que está escrito nela?')) return;
        x.corpo.deleteRow(r); x.linhas.splice(r, 1);
        destino = x.linhas[Math.min(r, x.linhas.length - 1)][c];
      } else if (acao === 'menos-coluna' && x.linhas[0].length > 1) {
        if (x.linhas.some(l => escrita(l[c])) && !confirm('Apagar esta coluna e o que está escrito nela?')) return;
        x.linhas.forEach((l, i) => { x.corpo.rows[i].deleteCell(c); l.splice(c, 1); });
        contarColunas(x.tabela, x.linhas[0].length);
        destino = x.linhas[r][Math.min(c, x.linhas[r].length - 1)];
      } else { // apagar a tabela (ou a última linha ou coluna dela)
        if (editoresDe(x).some(escrita) && !confirm('Apagar a tabela inteira e o que está escrito nela?')) return;
        return tirarBloco(blocos.indexOf(x), []);
      }
      enfeitar(); mudou(); focar(destino);
    }
    function andarNaTabela(x, passo) {
      const todas = x.linhas.flat(), i = todas.indexOf(atual()) + passo;
      if (i < 0) return;
      if (i < todas.length) return focar(todas[i]);
      if (!ligado) return;
      novaLinha(x, x.linhas.length - 1); // Tab na última célula abre mais uma linha
      enfeitar(); mudou(); focar(x.linhas[x.linhas.length - 1][0]);
    }

    partes(delta).forEach(p => blocos.push(p.texto ? blocoTexto(p.texto) : p.tabela ? blocoTabela(p.tabela) : blocoColunas(ops(p.colunas.a), ops(p.colunas.b))));
    ativo = blocos[blocos.length - 1].q;
    enfeitar();
    hidratar(el);
    botoes = montarBarra(barra, {
      editor: atual,
      naColuna: () => colunasDoAtivo() >= 0,
      naTabela: () => tabelaDoAtivo() >= 0,
      alternarColunas(sel) {
        if (!ligado) return;
        const k = colunasDoAtivo(); // tirando as colunas, o texto das duas volta para o corpo
        if (k >= 0) return tirarBloco(k, [blocos[k].a.getContents().ops, blocos[k].b.getContents().ops]);
        const novo = abrirBloco(sel, antesDe => blocoColunas([], [], antesDe));
        refazer(); novo.a.focus();
      },
      criarTabela(sel) {
        if (!ligado) return;
        if (tabelaDoAtivo() >= 0) return App.toast('Use os botões embaixo da tabela.', 'warn');
        const novo = abrirBloco(sel, antesDe => blocoTabela(Array.from({ length: 3 }, () => [{}, {}, {}]), antesDe));
        refazer(); novo.linhas[0][0].focus();
      },
      inserirImagens
    });

    return {
      getContents: serializar,
      enable(v) { ligado = v; blocos.forEach(x => editoresDe(x).forEach(q => q.enable(v))); },
      focus() { blocos[0].q.focus(); },
      blur() { if (el.contains(document.activeElement)) document.activeElement.blur(); }
    };
  }

  // ---------- barra de formatação ----------
  function montarBarra(barra, ed) {
    const B = (acao, titulo, conteudo) => `<button type="button" data-f="${acao}" title="${titulo}" aria-label="${titulo}">${conteudo}</button>`;
    const I = c => `<i class="fa-solid ${c}"></i>`;
    barra.innerHTML = `
      <div class="est-barra">
        ${B('h1', 'Título', '<b>T1</b>')}${B('h2', 'Subtítulo', '<b>T2</b>')}${B('h3', 'Título pequeno', '<b>T3</b>')}<span class="sep"></span>
        ${B('bold', 'Negrito', I('fa-bold'))}${B('italic', 'Itálico', I('fa-italic'))}${B('underline', 'Sublinhado', I('fa-underline'))}${B('strike', 'Riscado', I('fa-strikethrough'))}<span class="sep"></span>
        ${B('grifo', 'Marca-texto', I('fa-highlighter'))}${B('cor', 'Cor do texto', I('fa-palette'))}<span class="sep"></span>
        ${B('bullet', 'Lista', I('fa-list-ul'))}${B('ordered', 'Lista numerada', I('fa-list-ol'))}${B('check', 'Caixinhas', I('fa-square-check'))}${B('quote', 'Citação', I('fa-quote-left'))}<span class="sep"></span>
        ${B('link', 'Link', I('fa-link'))}${B('imagem', 'Imagem', I('fa-image'))}${B('colunas', 'Duas colunas (toque de novo para juntar)', I('fa-table-columns'))}${B('tabela', 'Tabela', I('fa-table'))}<span class="sep"></span>
        ${B('undo', 'Desfazer', I('fa-rotate-left'))}${B('redo', 'Refazer', I('fa-rotate-right'))}
      </div>
      <div class="est-pop" hidden></div>
      <input type="file" accept="image/*" multiple hidden>`;
    const pop = barra.querySelector('.est-pop'), arq = barra.querySelector('input[type=file]');
    let sel = null, alvoImagem = null;
    const fechar = () => { pop.hidden = true; pop.dataset.de = ''; };
    const aplicar = (fmt, v) => { const q = ed.editor(); q.focus(); if (sel) q.setSelection(sel, 'silent'); q.format(fmt, v, 'user'); estado(); };

    function paleta(tipo) {
      if (!pop.hidden && pop.dataset.de === tipo) return fechar();
      const lista = tipo === 'grifo' ? GRIFOS : CORES, fmt = tipo === 'grifo' ? 'background' : 'color';
      pop.innerHTML = lista.map(([n, v]) => `<button type="button" class="amostra ${tipo}" data-v="${v}" title="${n}" aria-label="${n}" style="--c:${v}"></button>`).join('') +
        `<button type="button" class="amostra limpar" data-v="" title="Tirar" aria-label="Tirar ${tipo === 'grifo' ? 'grifo' : 'cor'}"><i class="fa-solid fa-ban"></i></button>`;
      pop.dataset.de = tipo; pop.hidden = false;
      pop.querySelectorAll('button').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { aplicar(fmt, b.dataset.v || false); fechar(); }; });
    }
    function link() {
      if (!pop.hidden && pop.dataset.de === 'link') return fechar();
      pop.innerHTML = '<input class="input" placeholder="https://…" aria-label="Endereço do link"><button type="button" class="btn btn-accent btn-sm">Aplicar</button>';
      pop.dataset.de = 'link'; pop.hidden = false;
      const q = ed.editor();
      const inp = pop.querySelector('input');
      inp.value = (sel && q.getFormat(sel).link) || '';
      inp.focus();
      const ok = () => {
        let v = inp.value.trim();
        if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
        fechar(); q.focus();
        if (sel && !sel.length && v) { q.insertText(sel.index, v, 'link', v, 'user'); q.setSelection(sel.index + v.length, 0); }
        else aplicar('link', v || false);
      };
      pop.querySelector('button').onclick = ok;
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    }

    barra.querySelectorAll('[data-f]').forEach(b => {
      b.onmousedown = e => e.preventDefault(); // não perder a seleção
      b.onclick = () => {
        const a = b.dataset.f, q = ed.editor();
        sel = q.getSelection() || sel || { index: q.getLength() - 1, length: 0 };
        if (a === 'grifo' || a === 'cor') return paleta(a);
        if (a === 'link') return link();
        fechar();
        if (a === 'colunas') { ed.alternarColunas(sel); sel = null; return estado(); }
        if (a === 'tabela') { ed.criarTabela(sel); sel = null; return estado(); }
        if (a === 'undo') return q.history.undo();
        if (a === 'redo') return q.history.redo();
        if (a === 'imagem') { alvoImagem = q; return arq.click(); }
        q.focus(); q.setSelection(sel, 'silent');
        const f = q.getFormat(sel);
        if (a[0] === 'h') { const n = +a[1]; return aplicar('header', f.header === n ? false : n); }
        if (a === 'quote') return aplicar('blockquote', !f.blockquote);
        if (a === 'check') return aplicar('list', f.list === 'checked' || f.list === 'unchecked' ? false : 'unchecked');
        if (a === 'bullet' || a === 'ordered') return aplicar('list', f.list === a ? false : a);
        aplicar(a, !f[a]);
      };
    });
    arq.onchange = () => { const q = alvoImagem || ed.editor(); ed.inserirImagens(q, (sel || { index: q.getLength() - 1 }).index, [...arq.files]); arq.value = ''; };

    function estado() {
      const q = ed.editor(), coluna = ed.naColuna(), tabela = ed.naTabela();
      barra.querySelector('[data-f="colunas"]').classList.toggle('on', coluna);
      barra.querySelector('[data-f="tabela"]').classList.toggle('on', tabela);
      const r = q.getSelection(); if (!r) return;
      sel = r;
      const f = q.getFormat(r);
      const ligado = { h1: f.header === 1, h2: f.header === 2, h3: f.header === 3, bold: f.bold, italic: f.italic, underline: f.underline, strike: f.strike, grifo: f.background, cor: f.color, bullet: f.list === 'bullet', ordered: f.list === 'ordered', check: f.list === 'checked' || f.list === 'unchecked', quote: f.blockquote, link: f.link, colunas: coluna, tabela };
      barra.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', !!ligado[b.dataset.f]));
    }
    return { estado, focou(trocou) { fechar(); if (trocou) sel = null; estado(); } };
  }

  window.EstEditor = { criar, leitura, enviarImagem, apagarImagens, assinar, urlDe, hidratar, texto, fotos, caixas, alternarCaixa };
})();
