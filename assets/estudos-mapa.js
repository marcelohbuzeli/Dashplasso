/* =====================================================================
   Estudos — o "cérebro": mapa de conexões (temas, cursos, anotações) e
   perguntas respondidas pela IA com base nas próprias anotações.
   ===================================================================== */
(function () {
  'use strict';
  const { esc } = UI;
  const E = () => window.Estudos;
  const curto = (s, n = 26) => s.length > n ? s.slice(0, n - 1) + '…' : s;

  // ---------- grafo ----------
  function montarGrafo() {
    const { itens, notas, TIPOS, tituloNota } = E();
    const nos = new Map(), arestas = new Map();
    const no = (id, tipo, rotulo, destino) => { if (!nos.has(id)) nos.set(id, { id, tipo, rotulo, destino, x: 0, y: 0, vx: 0, vy: 0, grau: 0 }); return nos.get(id); };
    const liga = (a, b, manual) => {
      if (a === b) return;
      const k = a < b ? a + '|' + b : b + '|' + a;
      if (!arestas.has(k)) arestas.set(k, { a: nos.get(a), b: nos.get(b), manual });
      else if (manual) arestas.get(k).manual = true;
    };
    const tema = t => no('t:' + t, 'tema', t, null).id;
    const noDaNota = new Map();
    itens().forEach(it => {
      no('i:' + it.id, 'item', it.titulo, '/i/' + it.id).concluido = !!it.concluidoEm;
      (it.temas || []).forEach(t => liga('i:' + it.id, tema(t)));
    });
    notas().forEach(n => {
      const it = itens().find(i => i.id === n.itemId);
      // artigo e vídeo: a anotação é o próprio item
      const id = it && !TIPOS[it.tipo].partes ? 'i:' + it.id : 'n:' + n.id;
      if (id.startsWith('n:')) no(id, 'nota', tituloNota(n), '/n/' + n.id);
      noDaNota.set(n.id, id);
      if (it && id.startsWith('n:')) liga(id, 'i:' + it.id);
      (n.temas || []).forEach(t => liga(id, tema(t)));
    });
    notas().forEach(n => (n.ligadas || []).forEach(o => { if (noDaNota.has(o)) liga(noDaNota.get(n.id), noDaNota.get(o), true); }));
    const lista = [...nos.values()], ligs = [...arestas.values()];
    ligs.forEach(l => { l.a.grau++; l.b.grau++; });
    return { nos: lista, arestas: ligs };
  }

  // molas puxam quem está ligado, todo mundo se empurra um pouco
  function organizar(nos, arestas) {
    nos.forEach((n, i) => { const a = i * 2.39996, r = 26 * Math.sqrt(i + 1) * (n.tipo === 'tema' ? .7 : 1.6); n.x = Math.cos(a) * r; n.y = Math.sin(a) * r; });
    const passos = nos.length > 250 ? 180 : 320;
    for (let p = 0; p < passos; p++) {
      const calor = 1 - p / passos;
      for (let i = 0; i < nos.length; i++) {
        const a = nos[i];
        for (let j = i + 1; j < nos.length; j++) {
          const b = nos[j];
          const dx = a.x - b.x, dy = a.y - b.y, d2 = Math.max(60, dx * dx + dy * dy);
          const f = (a.tipo === 'tema' && b.tipo === 'tema' ? 9000 : 2600) / d2;
          a.vx += dx * f / 20; a.vy += dy * f / 20; b.vx -= dx * f / 20; b.vy -= dy * f / 20;
        }
        a.vx -= a.x * .004; a.vy -= a.y * .004;
      }
      arestas.forEach(({ a, b }) => {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 85) / d * .03;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      });
      nos.forEach(n => {
        const v = Math.hypot(n.vx, n.vy), max = 30 * calor + 1;
        if (v > max) { n.vx *= max / v; n.vy *= max / v; }
        n.x += n.vx; n.y += n.vy; n.vx *= .6; n.vy *= .6;
      });
    }
  }

  function mapa(root) {
    const { nos, arestas } = montarGrafo();
    root.innerHTML = `<div class="hero"><h1 class="display">Seu mapa<br><span class="soft">de conexões</span></h1><p>Temas, cursos e anotações ligados entre si. Toque numa bolinha para destacar as ligações e de novo para abrir.</p></div>
      ${nos.length ? `<div class="est-mapa card">
        <svg role="img" aria-label="Mapa de conexões entre temas, cursos e anotações"></svg>
        <div class="est-zoom"><button class="chip-btn" data-z="0.8" aria-label="Aproximar"><i class="fa-solid fa-plus"></i></button><button class="chip-btn" data-z="1.25" aria-label="Afastar"><i class="fa-solid fa-minus"></i></button><button class="chip-btn" data-z="0" aria-label="Ver tudo"><i class="fa-solid fa-expand"></i></button></div>
        <div class="est-legenda"><span><i class="l t-tema"></i>Tema</span><span><i class="l t-item"></i>Curso, artigo…</span><span><i class="l t-nota"></i>Anotação</span></div>
      </div><div id="m-foco"></div>` : '<div class="empty"><i class="fa-solid fa-circle-nodes"></i>O mapa nasce das suas anotações.<br>Adicione um curso, marque os temas e ele começa a aparecer.</div>'}`;
    if (!nos.length) return;
    organizar(nos, arestas);
    const svg = root.querySelector('svg');
    const NS = 'http://www.w3.org/2000/svg';
    const cria = (tag, attrs, pai) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); pai.appendChild(e); return e; };
    const gl = cria('g', {}, svg), gn = cria('g', {}, svg);
    arestas.forEach(l => { l.el = cria('line', { class: 'lig' + (l.manual ? ' manual' : '') }, gl); });
    const raio = n => n.tipo === 'tema' ? 15 + Math.min(10, n.grau) : n.tipo === 'item' ? 12 : 7;
    nos.forEach(n => {
      n.el = cria('g', { class: 'no t-' + n.tipo + (n.concluido ? ' concluido' : ''), tabindex: 0, role: 'button', 'aria-label': n.rotulo }, gn);
      cria('circle', { r: raio(n) }, n.el);
      cria('text', { y: raio(n) + 13, 'text-anchor': 'middle' }, n.el).textContent = curto(n.rotulo);
    });
    const posicionar = () => {
      arestas.forEach(l => { l.el.setAttribute('x1', l.a.x); l.el.setAttribute('y1', l.a.y); l.el.setAttribute('x2', l.b.x); l.el.setAttribute('y2', l.b.y); });
      nos.forEach(n => n.el.setAttribute('transform', `translate(${n.x},${n.y})`));
    };
    posicionar();

    // enquadramento, arrastar e zoom
    let vista;
    const aplicar = () => {
      const k = vista.w / (svg.clientWidth || 1);
      svg.setAttribute('viewBox', `${vista.x} ${vista.y} ${vista.w} ${vista.h}`);
      svg.style.setProperty('--k', Math.min(1.7, Math.max(1, k))); // o texto não encolhe no celular
      svg.classList.toggle('longe', k > 1.7);
    };
    const verTudo = () => {
      const xs = nos.map(n => n.x), ys = nos.map(n => n.y);
      let w = Math.max(...xs) - Math.min(...xs) + 160, h = Math.max(...ys) - Math.min(...ys) + 120;
      const prop = (svg.clientWidth || 1) / (svg.clientHeight || 1);
      if (w / h > prop) h = w / prop; else w = h * prop;
      const min = svg.clientWidth || 360; if (w < min) { h *= min / w; w = min; }
      vista = { x: (Math.max(...xs) + Math.min(...xs)) / 2 - w / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 - h / 2, w, h };
      aplicar();
    };
    const zoom = k => { const nw = vista.w * k, nh = vista.h * k; vista = { x: vista.x + (vista.w - nw) / 2, y: vista.y + (vista.h - nh) / 2, w: nw, h: nh }; aplicar(); };
    verTudo();
    root.querySelectorAll('[data-z]').forEach(b => b.onclick = () => +b.dataset.z ? zoom(+b.dataset.z) : verTudo());
    svg.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1); }, { passive: false });

    let foco = null;
    function destacar(n) {
      foco = n;
      const viz = new Set(n ? [n] : []);
      arestas.forEach(l => { const on = n && (l.a === n || l.b === n); l.el.classList.toggle('on', !!on); if (on) { viz.add(l.a); viz.add(l.b); } });
      nos.forEach(x => x.el.classList.toggle('on', viz.has(x)));
      svg.classList.toggle('focando', !!n);
      const caixa = document.getElementById('m-foco');
      if (!n) { caixa.innerHTML = ''; return; }
      const lista = [...viz].filter(x => x !== n);
      caixa.innerHTML = `<div class="card mt-4"><div class="row-between"><h2 class="h3">${esc(n.rotulo)}</h2>${n.destino ? `<a class="btn btn-accent btn-sm" href="#${esc(n.destino)}">Abrir</a>` : ''}</div>
        <div class="list mt-2">${lista.map(x => x.destino ? `<a class="item" href="#${esc(x.destino)}"><span class="grow truncate">${esc(x.rotulo)}</span><i class="fa-solid fa-chevron-right muted"></i></a>` : `<div class="item"><span class="grow truncate">${esc(x.rotulo)}</span><span class="pill">tema</span></div>`).join('') || '<div class="empty">Sem ligações ainda.</div>'}</div></div>`;
    }
    const acionar = n => { if (foco === n && n.destino) E().ir(n.destino); else destacar(foco === n ? null : n); };
    nos.forEach(n => n.el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acionar(n); } }));

    let gesto = null;
    const dedos = new Map();
    const distancia = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    svg.addEventListener('pointerdown', e => {
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      svg.setPointerCapture(e.pointerId);
      if (dedos.size === 2) { gesto = { pinca: distancia() }; return; }
      const alvo = e.target.closest('.no');
      gesto = { x: e.clientX, y: e.clientY, no: alvo ? nos.find(n => n.el === alvo) : null, andou: false };
    });
    svg.addEventListener('pointermove', e => {
      if (!gesto || !dedos.has(e.pointerId)) return;
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesto.pinca) { if (dedos.size === 2) { const d = distancia(); zoom(gesto.pinca / d); gesto.pinca = d; } return; }
      const k = vista.w / svg.clientWidth, dx = (e.clientX - gesto.x) * k, dy = (e.clientY - gesto.y) * k;
      if (!gesto.andou && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < 6) return;
      gesto.andou = true; gesto.x = e.clientX; gesto.y = e.clientY;
      if (gesto.no) { gesto.no.x += dx; gesto.no.y += dy; posicionar(); }
      else { vista.x -= dx; vista.y -= dy; aplicar(); }
    });
    const solta = e => {
      dedos.delete(e.pointerId);
      if (gesto && !gesto.pinca && !gesto.andou && e.type === 'pointerup') { if (gesto.no) acionar(gesto.no); else destacar(null); }
      if (!dedos.size) gesto = null;
    };
    svg.addEventListener('pointerup', solta);
    svg.addEventListener('pointercancel', solta);
  }

  // ---------- perguntar às anotações ----------
  const conversa = [];
  const formatar = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,4} (.+)$/gm, '<b>$1</b>').replace(/^[-*] /gm, '• ');

  function perguntar(root) {
    const exemplos = ['O que eu já aprendi sobre vendas?', 'Me faça 3 perguntas difíceis sobre o que estudei', 'Que ações dá para tirar para a minha agência esta semana?', 'Onde dois cursos meus se conectam?'];
    root.innerHTML = `<div class="hero"><h1 class="display">Pergunte<br><span class="soft">às suas anotações</span></h1><p>A resposta vem do que você anotou, com o link de onde saiu.</p></div>
      <form class="card card-lg card-accent" id="p-form">
        <textarea class="textarea" name="p" placeholder="O que você quer relembrar ou conectar?" aria-label="Sua pergunta"></textarea>
        <div class="wrap-row mt-3">${exemplos.map(x => `<button type="button" class="pill est-ex">${esc(x)}</button>`).join('')}</div>
        <button class="btn btn-accent btn-block mt-3" id="p-ok"><i class="fa-solid fa-wand-magic-sparkles"></i> Perguntar</button>
      </form>
      <div id="p-conversa"></div>`;
    const form = root.querySelector('#p-form'), campo = form.p;
    const desenhar = () => {
      const caixa = root.querySelector('#p-conversa');
      if (!caixa) return;
      caixa.innerHTML = conversa.slice().reverse().map(c => `<div class="card card-lg mt-4"><div class="eyebrow">Você perguntou</div><p class="soft" style="margin:6px 0 14px">${esc(c.pergunta)}</p>
        ${c.erro ? `<p class="est-erro">${esc(c.erro)}</p>` : c.resposta ? `<div class="est-resposta">${formatar(c.resposta)}</div>` : '<p class="muted live">Lendo as suas anotações…</p>'}
        ${(c.fontes || []).length ? `<div class="wrap-row mt-3">${c.fontes.map(id => E().nota(id)).filter(Boolean).map(n => `<a class="pill pill-accent" href="#/n/${esc(n.id)}"><i class="fa-solid fa-note-sticky"></i> ${esc(curto(E().tituloNota(n), 40))}</a>`).join('')}</div>` : ''}${c.aviso ? `<p class="small muted mt-3">${esc(c.aviso)}</p>` : ''}</div>`).join('');
    };
    root.querySelectorAll('.est-ex').forEach(b => b.onclick = () => { campo.value = b.textContent; form.requestSubmit(); });
    form.onsubmit = async e => {
      e.preventDefault();
      const pergunta = campo.value.trim();
      if (!pergunta) return campo.focus();
      if (!E().notas().some(n => n.texto || n.resumo)) { App.toast('Escreva alguma anotação primeiro.', 'warn'); return; }
      const botao = root.querySelector('#p-ok');
      botao.disabled = true;
      const historico = conversa.filter(c => c.resposta).slice(-3).map(c => ({ pergunta: c.pergunta, resposta: c.resposta }));
      const c = { pergunta };
      conversa.push(c); desenhar(); campo.value = '';
      try {
        await DB.flush();
        const r = await UI.chamarFuncao('perguntar-estudos', { pergunta, historico });
        c.resposta = r.resposta; c.fontes = r.fontes || []; c.aviso = r.aviso || '';
      } catch (err) {
        c.erro = err.message === 'LOCAL' ? 'A IA só responde no site publicado, com o banco ligado.' : err.message;
      }
      botao.disabled = false;
      desenhar();
    };
    desenhar();
  }

  window.EstMapa = { mapa, perguntar };
})();
