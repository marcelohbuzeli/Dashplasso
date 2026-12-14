/* Roteiros para o influenciador: um documento limpo (claro, pronto para imprimir ou salvar em PDF)
   com os roteiros escolhidos e as referências clicáveis.
   Usado pela Central de aprovação (Exportar PDF) e pelo link público roteiros.html?k=<token>.
   Uso: RoteiroInflu.documento({ cliente, nome, roteiros: [conteúdo...], urls: { path: url } }) -> HTML completo */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ehInflu = t => /^influenciador/i.test(String((t && t.objetivo) || '').trim());
  const links = t => String((t && t.referenciasLinks) || '').split(/\s+/).filter(x => /^https?:\/\//i.test(x));
  const titulo = t => String(t.headline || t.title || 'Sem título').replace(/^\[[^\]]+\]\s*/, '');
  const dataBR = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

  // nome amigável do site do link
  function fonte(u) {
    let h = ''; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'Link'; }
    const M = [[/instagram\.com|instagr\.am/, 'Instagram'], [/tiktok\.com/, 'TikTok'], [/pinterest\.|pin\.it/, 'Pinterest'], [/youtube\.com|youtu\.be/, 'YouTube'],
      [/drive\.google|docs\.google/, 'Google Drive'], [/canva\.com/, 'Canva'], [/facebook\.com|fb\.watch/, 'Facebook'], [/spotify\.com/, 'Spotify']];
    const f = M.find(([re]) => re.test(h));
    return f ? f[1] : h;
  }
  // texto com quebras de linha e URLs clicáveis
  const textoComLinks = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

  function bloco(t, i, urls) {
    const ls = links(t);
    const imgs = (t.referencias || []).map(r => ({ url: urls[r.path] || r.url, nome: r.nome })).filter(r => r.url);
    const meta = [t.type, t.date ? dataBR(t.date) : ''].filter(Boolean).join(' · ');
    return `<article class="rot">
      <div class="num">Roteiro ${i + 1}</div>
      <h2>${esc(titulo(t))}</h2>
      ${meta ? `<div class="meta">${esc(meta)}</div>` : ''}
      ${ls.length || imgs.length ? `<div class="refs"><div class="rot-h">Referências</div>
        ${ls.length ? `<ul class="links">${ls.map((u, k) => `<li><a href="${esc(u)}" target="_blank" rel="noopener"><b>${k + 1}. ${esc(fonte(u))}</b><span>${esc(u)}</span></a></li>`).join('')}</ul>` : ''}
        ${imgs.length ? `<div class="imgs">${imgs.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener"><img src="${esc(r.url)}" alt="${esc(r.nome || 'Referência')}"></a>`).join('')}</div>` : ''}
      </div>` : ''}
      <div class="rot-h">Roteiro</div>
      <div class="texto">${String(t.roteiro || '').trim() ? textoComLinks(t.roteiro) : '<span class="vazio">Roteiro ainda não escrito.</span>'}</div>
      ${String(t.legenda || '').trim() ? `<div class="rot-h">Legenda sugerida</div><div class="texto leg">${textoComLinks(t.legenda)}</div>` : ''}
    </article>`;
  }

  const CSS = `
    *{box-sizing:border-box}
    @page{size:A4;margin:16mm 16mm 18mm}
    html,body{margin:0;background:#f3f1ec;color:#16161d;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .doc{max-width:820px;margin:0 auto;padding:28px 22px 60px}
    .capa{padding:8px 0 22px;border-bottom:2px solid #16161d;margin-bottom:26px}
    .marca{font-size:13px;font-weight:700;letter-spacing:.02em}
    .eyebrow{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#7a5cff;margin-top:22px}
    h1{font-size:38px;line-height:1.05;margin:8px 0 10px;font-weight:700}
    .sub{font-size:15px;color:#55556a}
    .dica{margin-top:14px;font-size:13px;color:#55556a;background:#fff;border:1px solid #e4e1d8;border-radius:10px;padding:10px 12px}
    .indice{margin:0 0 8px;padding-left:20px;font-size:14px;line-height:1.7}
    .rot{background:#fff;border:1px solid #e4e1d8;border-radius:16px;padding:22px 24px;margin-top:22px}
    .num{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#7a5cff;font-weight:700}
    .rot h2{font-size:24px;line-height:1.2;margin:6px 0 4px}
    .meta{font-size:13px;color:#77778a}
    .rot-h{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#77778a;font-weight:700;margin:20px 0 8px}
    .texto{white-space:pre-line;font-size:15px;line-height:1.6;overflow-wrap:anywhere}
    .texto.leg{color:#3a3a48;font-size:14px}
    .vazio{color:#99a}
    a{color:#4b2fd6}
    .links{list-style:none;margin:0;padding:0;display:grid;gap:8px}
    .links a{display:block;text-decoration:none;border:1px solid #e4e1d8;border-radius:10px;padding:9px 12px;background:#faf9f6}
    .links b{display:block;font-size:14px;color:#16161d}
    .links span{display:block;font-size:12px;color:#4b2fd6;text-decoration:underline;overflow-wrap:anywhere}
    .imgs{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-top:10px}
    .imgs img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:10px;display:block;background:#eee}
    .rodape{margin-top:30px;font-size:12px;color:#99a;text-align:center}
    .barra{position:sticky;top:0;z-index:2;display:flex;justify-content:center;gap:8px;padding:10px;background:#16161d}
    .barra button{font:600 14px -apple-system,system-ui,sans-serif;padding:9px 18px;border-radius:99px;border:0;background:#fff;color:#16161d;cursor:pointer}
    @media print{.barra{display:none}html,body{background:#fff}.doc{padding:0;max-width:none}.rot{border:0;padding:0;border-radius:0;margin-top:0;break-before:page}.capa+.rot,.indice+.rot{break-before:auto}.links a,.imgs a{break-inside:avoid}}
    @media (max-width:560px){h1{font-size:30px}.rot{padding:18px 16px}.rot h2{font-size:20px}}`;

  function documento({ cliente = '', nome = '', roteiros = [], urls = {}, barra = true } = {}) {
    const para = nome ? `Para ${nome}` : '';
    const tit = `Roteiros${cliente ? ' · ' + cliente : ''}`;
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
      <title>${esc(tit)}</title><style>${CSS}</style></head><body>
      ${barra ? '<div class="barra"><button onclick="window.print()">Salvar como PDF</button></div>' : ''}
      <main class="doc">
        <header class="capa">
          <div class="marca">Plassô Marketing</div>
          <div class="eyebrow">Roteiros para gravação</div>
          <h1>${esc(cliente || 'Roteiros')}</h1>
          <div class="sub">${esc([para, `${roteiros.length} roteiro${roteiros.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '))}</div>
          <div class="dica">Toque nas referências para abrir os vídeos e posts de inspiração. Qualquer dúvida sobre o roteiro, fale com a agência antes de gravar.</div>
        </header>
        ${roteiros.length > 1 ? `<ol class="indice">${roteiros.map(t => `<li>${esc(titulo(t))}</li>`).join('')}</ol>` : ''}
        ${roteiros.length ? roteiros.map((t, i) => bloco(t, i, urls)).join('') : '<p class="vazio">Nenhum roteiro neste link.</p>'}
        <p class="rodape">Plassô Marketing · material exclusivo para a gravação. Não compartilhe.</p>
      </main></body></html>`;
  }

  window.RoteiroInflu = { documento, ehInflu, links };
})();
