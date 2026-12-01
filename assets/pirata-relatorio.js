/* =====================================================================
   Relatório do Pirata (moodboard de anúncios escalados)
   Mesmo desenho em pirata.html (agência) e anuncios.html (link da cliente).
   PirataRel.html(p, urls, { cliente })  -> HTML do relatório
     p     : item da coleção "pirata"
     urls  : { caminho no Storage -> link } (prints e vídeos)
     cliente: true esconde o que é só da agência (Copiar, Kanban, Pesquisar de novo)
   PirataRel.ligar(raiz) -> ativa o play dos vídeos dentro do app
   ===================================================================== */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lista = a => (a || []).map(x => `<li>${esc(x)}</li>`).join('');
  const dias = d => d >= 60 ? `${Math.round(d / 30)} meses no ar` : `${d} dias no ar`;
  const fmtData = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const ordenar = refs => (refs || []).slice().sort((a, b) => (b.pontuacao || 0) - (a.pontuacao || 0));

  function midia(r, urls) {
    const img = r.print && urls[r.print];
    const vid = r.video && urls[r.video];
    const poster = img ? `<img src="${esc(img)}" alt="Anúncio de ${esc(r.pagina)}" loading="lazy">` : `<i class="fa-solid ${r.formato === 'video' ? 'fa-film' : 'fa-image'} fa-2x"></i>`;
    if (vid) return `<div class="midia" data-video="${esc(vid)}">${poster}<button class="play" type="button" aria-label="Assistir ao anúncio de ${esc(r.pagina)}"><span><i class="fa-solid fa-play"></i></span></button></div>`;
    return `<a class="midia" href="${esc(r.link)}" target="_blank" rel="noopener">${poster}</a>`;
  }

  function cardRef(r, urls) {
    return `<article class="ref">
      ${midia(r, urls)}
      <div class="corpo">
        <div class="pg">${esc(r.pagina)}</div>
        <div class="pills">
          ${r.dias ? `<span class="pill">${dias(r.dias)}</span>` : ''}
          ${r.copias > 1 ? `<span class="pill pill-ok">${r.copias} cópias</span>` : ''}
          ${r.versoes ? '<span class="pill">várias versões</span>' : ''}
          ${r.duracao ? `<span class="pill">${esc(r.duracao)}</span>` : ''}
        </div>
        ${r.gancho ? `<div class="small"><b>Gancho:</b> “${esc(r.gancho)}”</div>` : ''}
        <div class="pills">${r.gancho_tipo ? `<span class="pill pill-accent">${esc(r.gancho_tipo)}</span>` : ''}${r.estrutura ? `<span class="pill">${esc(r.estrutura)}</span>` : ''}</div>
        ${r.por_que ? `<div class="pq">${esc(r.por_que)}</div>` : ''}
        ${r.texto ? `<div class="txt">${esc(r.texto)}</div>` : ''}
        <a class="tiny accent-text" href="${esc(r.link)}" target="_blank" rel="noopener" style="margin-top:auto">Ver na Biblioteca <i class="fa-solid fa-arrow-up-right-from-square"></i></a>
      </div>
    </article>`;
  }

  function blocoRoteiro(rt, i, refs, cliente) {
    const ref = refs.find(r => String(r.id) === String(rt.referencia));
    const f = rt.ficha || {};
    const fichaItens = [['Quem aparece', f.quem_aparece], ['Produto', f.produto], ['Cenário', f.cenario], ['Duração', f.duracao], ['Formato', f.formato], ['Legenda', f.legenda], ['Música', f.musica], ['CTA', rt.cta]].filter(x => x[1]);
    return `<div class="rot">
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <h3>${i + 1}. ${esc(rt.titulo || 'Roteiro')}</h3>
        ${cliente ? '' : `<div class="row" style="gap:6px">
          <button class="btn btn-ghost btn-sm" data-copiar="${i}"><i class="fa-regular fa-copy"></i> Copiar</button>
          <button class="btn btn-white btn-sm" data-kanban="${i}"><i class="fa-solid fa-list-check"></i> Criar no Kanban</button>
        </div>`}
      </div>
      <div class="pills">${rt.estrutura ? `<span class="pill pill-accent">${esc(rt.estrutura)}</span>` : ''}${ref ? `<a class="pill" href="${esc(ref.link)}" target="_blank" rel="noopener">referência: ${esc(ref.pagina)}</a>` : ''}${rt.oferta ? `<span class="pill pill-ok">${esc(rt.oferta)}</span>` : ''}</div>
      ${rt.por_que ? `<p class="small mt-2" style="margin-bottom:0">${esc(rt.por_que)}</p>` : ''}
      <div class="eyebrow mt-3">5 ganchos para testar</div>
      <ol class="ganchos">${lista(rt.ganchos)}</ol>
      ${(rt.cenas || []).length ? `<div class="eyebrow mt-3">Roteiro</div>
      <table class="cenas"><thead><tr><th>Tempo</th><th>O que aparece</th><th>Fala</th><th>Texto na tela</th></tr></thead><tbody>
        ${rt.cenas.map(c => `<tr><td>${esc(c.tempo)}</td><td>${esc(c.imagem)}</td><td>${esc(c.fala)}</td><td>${esc(c.texto_tela)}</td></tr>`).join('')}
      </tbody></table>` : ''}
      ${fichaItens.length ? `<div class="eyebrow mt-3">Ficha de gravação</div><div class="ficha">${fichaItens.map(([k, v]) => `<div><b>${k}</b>${esc(v)}</div>`).join('')}</div>` : ''}
      ${rt.adaptacao ? `<p class="tiny muted mt-2" style="margin-bottom:0"><b>Adaptação:</b> ${esc(rt.adaptacao)}</p>` : ''}
      ${rt.anti_burro ? `<p class="tiny muted mt-1" style="margin-bottom:0"><b>Teste anti-burro:</b> ${esc(rt.anti_burro)}</p>` : ''}
    </div>`;
  }

  function html(p, urls, { cliente = false, acoesResumo = '' } = {}) {
    urls = urls || {};
    const refs = ordenar(p.referencias);
    const pt = p.plano_teste || {};
    return `
      <div class="card mb-4">
        <div class="card-head row-between" style="flex-wrap:wrap;gap:8px"><span class="eyebrow">Resumo</span><span class="tiny muted">${p.analisados ? p.analisados + ' anúncios analisados · ' : ''}${fmtData(p.em)}</span></div>
        <p style="margin:0">${esc(p.resumo || '')}</p>
        ${(p.termos || []).length ? `<div class="pills mt-3">${p.termos.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>` : ''}
        ${acoesResumo}
      </div>

      ${refs.length ? `<div class="section-title mb-2"><span class="eyebrow">Referências escaladas</span></div><div class="mural mb-4">${refs.map(r => cardRef(r, urls)).join('')}</div>` : ''}

      ${(p.padroes || []).length ? `<div class="card mb-4"><div class="card-head"><span class="eyebrow">Padrões que se repetem</span></div>
        ${p.padroes.map(x => `<div class="padrao"><div class="row-between" style="gap:8px"><b class="small">${esc(x.padrao)}</b>${x.quantos ? `<span class="pill">${esc(x.quantos)}</span>` : ''}</div>${x.explicacao ? `<div class="small muted mt-1">${esc(x.explicacao)}</div>` : ''}</div>`).join('')}</div>` : ''}

      ${(p.roteiros || []).length ? `<div class="card mb-4"><div class="card-head"><span class="eyebrow">Roteiros para ${esc(p.cliente)}</span></div>${p.roteiros.map((rt, i) => blocoRoteiro(rt, i, refs, cliente)).join('')}</div>` : ''}

      ${(p.estaticos || []).length ? `<div class="card mb-4"><div class="card-head"><span class="eyebrow">Ideias de estático</span></div>
        ${p.estaticos.map(e => `<div class="padrao"><b class="small">${esc(e.titulo || e.ideia)}</b><div class="small muted mt-1">${esc(e.ideia && e.titulo ? e.ideia : '')}${e.texto ? ' · “' + esc(e.texto) + '”' : ''}</div></div>`).join('')}</div>` : ''}

      ${Object.keys(pt).length ? `<div class="card mb-4"><div class="card-head"><span class="eyebrow">Plano de teste</span></div>
        <div class="ficha">${[['Subir primeiro', (pt.primeiros || []).join(' · ')], ['Verba', pt.verba], ['Objetivo', pt.objetivo], ['Quando desligar', pt.desligar], ['Se vencer', pt.escalar]].filter(x => x[1]).map(([k, v]) => `<div><b>${k}</b>${esc(v)}</div>`).join('')}</div></div>` : ''}

      ${p.limitacoes && !cliente ? `<p class="tiny muted">Limitações: ${esc(p.limitacoes)}</p>` : ''}`;
  }

  // troca a capa pelo player só no clique (não baixa 10 vídeos de uma vez)
  function ligar(raiz) {
    raiz.querySelectorAll('.midia[data-video]').forEach(m => {
      const btn = m.querySelector('.play');
      if (!btn) return;
      btn.onclick = () => {
        raiz.querySelectorAll('.ref video').forEach(v => v.pause());
        const v = document.createElement('video');
        v.src = m.dataset.video; v.controls = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', '');
        const img = m.querySelector('img'); if (img) v.poster = img.src;
        v.onerror = () => { m.innerHTML = '<span class="tiny muted" style="padding:12px;text-align:center">Não deu para tocar aqui. Use “Ver na Biblioteca”.</span>'; };
        m.innerHTML = ''; m.appendChild(v);
      };
    });
    // tocar um pausa os outros
    if (raiz._pirataPlay) return;
    raiz._pirataPlay = true;
    raiz.addEventListener('play', e => { raiz.querySelectorAll('.ref video').forEach(v => { if (v !== e.target) v.pause(); }); }, true);
  }

  // caminhos no Storage que o relatório precisa (prints e vídeos)
  const caminhos = p => (p.referencias || []).flatMap(r => [r.print, r.video]).filter(Boolean);

  window.PirataRel = { html, ligar, caminhos, ordenar, fmtData };
})();
