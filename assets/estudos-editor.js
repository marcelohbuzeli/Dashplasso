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
  const texto = d => ops(d).map(o => typeof o.insert === 'string' ? o.insert : ' ').join('').trim();
  const fotos = d => ops(d).map(o => o.insert && o.insert.foto && o.insert.foto.path).filter(Boolean);

  const ehCaixa = o => o.attributes && (o.attributes.list === 'checked' || o.attributes.list === 'unchecked') && typeof o.insert === 'string';

  // caixinhas ([ ]) escritas dentro da anotação
  function caixas(delta) {
    const out = []; let linha = '';
    ops(delta).forEach(o => {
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
  // marca/desmarca a n-ésima caixinha e devolve um Delta novo
  function alternarCaixa(delta, n) {
    let k = 0;
    const novo = [];
    ops(delta).forEach(o => {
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

  // só leitura (usado na revisão)
  function leitura(el, delta) {
    const q = base(el, { readOnly: true });
    q.setContents(delta && delta.ops ? delta : { ops: [] }, 'silent');
    hidratar(el);
    return q;
  }

  function criar(el, barra, { delta, pasta, onChange }) {
    let q;
    const inserirImagens = async (indice, arquivos) => {
      for (const f of arquivos) {
        if (!/^image\//.test(f.type)) continue;
        try {
          App.toast('Enviando imagem…');
          const v = await enviarImagem(f, pasta);
          if (!el.isConnected) return;
          q.insertEmbed(indice, 'foto', v, 'user');
          indice += 1;
          q.setSelection(indice, 0, 'silent');
        } catch (e) { App.toast('Não consegui enviar a imagem: ' + e.message, 'err'); }
      }
    };
    q = base(el, {
      placeholder: 'Escreva suas anotações aqui…',
      modules: {
        history: { userOnly: true },
        uploader: { mimetypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic'], handler(range, files) { inserirImagens(range.index, files); } },
        keyboard: {
          bindings: {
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
          }
        }
      }
    });
    // texto colado de outros lugares não traz as cores deles (ficariam ilegíveis no fundo escuro)
    q.clipboard.addMatcher(Node.ELEMENT_NODE, (node, d) => {
      d.ops.forEach(o => ['color', 'background'].forEach(k => {
        const v = o.attributes && o.attributes[k];
        if (v && !permitidas.has(String(v).replace(/\s/g, ''))) delete o.attributes[k];
      }));
      return d;
    });
    q.setContents(delta && delta.ops ? delta : { ops: [] }, 'silent');
    q.history.clear();
    hidratar(el);
    q.on('text-change', (d, o, origem) => { if (origem === 'user') onChange(q.getContents(), q.getText().trim()); });
    montarBarra(barra, q, inserirImagens);
    return q;
  }

  // ---------- barra de formatação ----------
  function montarBarra(barra, q, inserirImagens) {
    const B = (acao, titulo, conteudo) => `<button type="button" data-f="${acao}" title="${titulo}" aria-label="${titulo}">${conteudo}</button>`;
    const I = c => `<i class="fa-solid ${c}"></i>`;
    barra.innerHTML = `
      <div class="est-barra">
        ${B('h1', 'Título', '<b>T1</b>')}${B('h2', 'Subtítulo', '<b>T2</b>')}${B('h3', 'Título pequeno', '<b>T3</b>')}<span class="sep"></span>
        ${B('bold', 'Negrito', I('fa-bold'))}${B('italic', 'Itálico', I('fa-italic'))}${B('underline', 'Sublinhado', I('fa-underline'))}${B('strike', 'Riscado', I('fa-strikethrough'))}<span class="sep"></span>
        ${B('grifo', 'Marca-texto', I('fa-highlighter'))}${B('cor', 'Cor do texto', I('fa-palette'))}<span class="sep"></span>
        ${B('bullet', 'Lista', I('fa-list-ul'))}${B('ordered', 'Lista numerada', I('fa-list-ol'))}${B('check', 'Caixinhas', I('fa-square-check'))}${B('quote', 'Citação', I('fa-quote-left'))}<span class="sep"></span>
        ${B('link', 'Link', I('fa-link'))}${B('imagem', 'Imagem', I('fa-image'))}<span class="sep"></span>
        ${B('undo', 'Desfazer', I('fa-rotate-left'))}${B('redo', 'Refazer', I('fa-rotate-right'))}
      </div>
      <div class="est-pop" hidden></div>
      <input type="file" accept="image/*" multiple hidden>`;
    const pop = barra.querySelector('.est-pop'), arq = barra.querySelector('input[type=file]');
    let sel = null;
    const fechar = () => { pop.hidden = true; pop.dataset.de = ''; };
    const aplicar = (fmt, v) => { q.focus(); if (sel) q.setSelection(sel, 'silent'); q.format(fmt, v, 'user'); estado(); };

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
        const a = b.dataset.f;
        sel = q.getSelection() || sel || { index: q.getLength() - 1, length: 0 };
        if (a === 'grifo' || a === 'cor') return paleta(a);
        if (a === 'link') return link();
        fechar();
        if (a === 'undo') return q.history.undo();
        if (a === 'redo') return q.history.redo();
        if (a === 'imagem') return arq.click();
        q.focus(); q.setSelection(sel, 'silent');
        const f = q.getFormat(sel);
        if (a[0] === 'h') { const n = +a[1]; return aplicar('header', f.header === n ? false : n); }
        if (a === 'quote') return aplicar('blockquote', !f.blockquote);
        if (a === 'check') return aplicar('list', f.list === 'checked' || f.list === 'unchecked' ? false : 'unchecked');
        if (a === 'bullet' || a === 'ordered') return aplicar('list', f.list === a ? false : a);
        aplicar(a, !f[a]);
      };
    });
    arq.onchange = () => { const i = (sel || { index: q.getLength() - 1 }).index; inserirImagens(i, [...arq.files]); arq.value = ''; };

    function estado() {
      const r = q.getSelection(); if (!r) return;
      sel = r;
      const f = q.getFormat(r);
      const ligado = { h1: f.header === 1, h2: f.header === 2, h3: f.header === 3, bold: f.bold, italic: f.italic, underline: f.underline, strike: f.strike, grifo: f.background, cor: f.color, bullet: f.list === 'bullet', ordered: f.list === 'ordered', check: f.list === 'checked' || f.list === 'unchecked', quote: f.blockquote, link: f.link };
      barra.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', !!ligado[b.dataset.f]));
    }
    q.on('editor-change', estado);
    q.root.addEventListener('focus', fechar);
  }

  window.EstEditor = { criar, leitura, enviarImagem, apagarImagens, assinar, urlDe, hidratar, texto, fotos, caixas, alternarCaixa };
})();
