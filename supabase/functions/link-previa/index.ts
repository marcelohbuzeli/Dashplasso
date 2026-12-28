// Supabase Edge Function: link-previa
// Lê o título e a imagem de capa de um link (artigo ou vídeo) para a aba Estudos.
// O navegador não consegue ler outros sites por causa do CORS, então a leitura é feita aqui.
// Só aceita endereços públicos (http/https): nada de rede interna.
//
// Deploy:  supabase functions deploy link-previa --no-verify-jwt
// (o login é conferido aqui dentro, pelo cabeçalho x-user-token)
import { createClient } from "npm:@supabase/supabase-js@2.50.0";
import { faltaSegundaEtapa, ERRO_2_ETAPAS } from "../_shared/mfa.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-user-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_BYTES = 700_000;
const MAX_SALTOS = 4;
const NAVEGADOR = "Mozilla/5.0 (compatible; LinkPreview/1.0)";

// ---------- só endereços públicos ----------
function ipv4Privado(ip: string): boolean {
  const [a, b, c] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19));
}
const ipv6Privado = (ip: string) => /^(::|f[cd]|fe[89ab]|64:ff9b)/i.test(ip);

async function enderecoSeguro(texto: string): Promise<URL | null> {
  let u: URL;
  try { u = new URL(texto); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(host)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return ipv4Privado(host) ? null : u;
  // o nome também não pode apontar para um IP interno
  for (const tipo of ["A", "AAAA"] as const) {
    try {
      const ips = await Deno.resolveDns(host, tipo);
      if (ips.some((ip) => (tipo === "A" ? ipv4Privado(ip) : ipv6Privado(ip)))) return null;
    } catch { /* sem registro desse tipo */ }
  }
  return u;
}

// segue os redirecionamentos um a um, conferindo cada destino
async function buscar(inicio: string, sinal: AbortSignal): Promise<{ res: Response; url: URL } | null> {
  let alvo = inicio;
  for (let i = 0; i <= MAX_SALTOS; i++) {
    const url = await enderecoSeguro(alvo);
    if (!url) return null;
    const res = await fetch(url, {
      redirect: "manual",
      signal: sinal,
      headers: { "User-Agent": NAVEGADOR, "Accept": "text/html,application/xhtml+xml,image/*;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" },
    });
    const destino = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!destino) return { res, url };
    await res.body?.cancel();
    alvo = new URL(destino, url).href;
  }
  return null;
}

// lê só o começo da página (o título e a capa ficam no <head>)
async function comeco(res: Response): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = res.body?.getReader();
  if (!leitor) return new Uint8Array();
  while (total < MAX_BYTES) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    total += value.length;
  }
  await leitor.cancel().catch(() => {});
  const tudo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) { tudo.set(p, pos); pos += p.length; }
  return tudo;
}

function decodificar(bytes: Uint8Array, contentType: string): string {
  const doCabecalho = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
  const daPagina = new TextDecoder("latin1").decode(bytes.subarray(0, 4000)).match(/<meta[^>]+charset=["']?\s*([\w-]+)/i)?.[1];
  try { return new TextDecoder(doCabecalho || daPagina || "utf-8").decode(bytes); }
  catch { return new TextDecoder().decode(bytes); }
}

// ---------- entidades do HTML (&amp;, &ccedil;, &#8217;…) ----------
const LATIN1 = ("nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest " +
  "Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig " +
  "agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml").split(" ");
const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", euro: "€", trade: "™",
  ...Object.fromEntries(LATIN1.map((nome, i) => [nome, String.fromCharCode(160 + i)])),
};
const desescapar = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (tudo, e: string) => {
  if (e[0] !== "#") return ENTIDADES[e] ?? tudo;
  const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});

const limpar = (s: string) => desescapar(s).replace(/\s+/g, " ").trim();

function atributos(tag: string): Record<string, string> {
  const a: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return a;
}

export function lerPagina(html: string, base: URL): { titulo: string; imagem: string } {
  const meta = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = atributos(tag);
    const chave = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (chave && a.content && !meta.has(chave)) meta.set(chave, a.content);
  }
  const primeiro = (...chaves: string[]) => chaves.map((c) => meta.get(c)).find(Boolean) || "";
  const titulo = limpar(primeiro("og:title", "twitter:title") || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").slice(0, 200);
  let imagem = primeiro("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image");
  if (!imagem) {
    for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
      const a = atributos(tag);
      if (a.rel?.toLowerCase() === "image_src" && a.href) { imagem = a.href; break; }
    }
  }
  if (imagem) {
    try {
      const u = new URL(desescapar(imagem).trim(), base);
      imagem = u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
    } catch { imagem = ""; }
  }
  return { titulo, imagem };
}

// YouTube e Vimeo têm um endereço próprio que devolve título e capa
function oembed(u: URL): string {
  const host = u.hostname.replace(/^(www|m)\./, "");
  if (host === "youtube.com" || host === "youtu.be") return "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(u.href);
  if (host === "vimeo.com") return "https://vimeo.com/api/oembed.json?url=" + encodeURIComponent(u.href);
  return "";
}

export async function previa(link: string): Promise<{ titulo: string; imagem: string } | null> {
  const u = await enderecoSeguro(link);
  if (!u) return null;
  const vazio = { titulo: "", imagem: "" };
  const sinal = AbortSignal.timeout(8000);
  try {
    const atalho = oembed(u);
    if (atalho) {
      const r = await fetch(atalho, { signal: sinal });
      if (r.ok) {
        const d = await r.json();
        return { titulo: String(d.title ?? "").slice(0, 200), imagem: String(d.thumbnail_url ?? "") };
      }
      await r.body?.cancel();
    }
    const achado = await buscar(u.href, sinal);
    if (!achado) return vazio;
    const { res, url } = achado;
    const tipo = (res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && tipo.startsWith("image/")) { await res.body?.cancel(); return { titulo: "", imagem: url.href }; }
    if (!res.ok || !/text\/html|application\/xhtml/.test(tipo)) { await res.body?.cancel(); return vazio; }
    return lerPagina(decodificar(await comeco(res), tipo), url);
  } catch {
    return vazio; // site fora do ar, lento ou bloqueando: a pessoa preenche à mão
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const tok = req.headers.get("x-user-token") || (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: "Bearer " + tok } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(tok);
  if (authError || !user) return json({ error: "Não autorizado" }, 401);
  if (faltaSegundaEtapa(user, tok)) return json({ error: ERRO_2_ETAPAS }, 401);

  let body: { url?: string };
  try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }
  const resultado = await previa(String(body.url ?? "").slice(0, 2000));
  if (!resultado) return json({ error: "Este link não é um endereço público da internet." }, 400);
  return json(resultado);
});
