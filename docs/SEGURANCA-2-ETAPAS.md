# Verificação em 2 etapas (30/11/2026)

Depois de ativada, entrar no Dashplasso pede **senha + código do app autenticador**. A regra vale no **banco** (RLS), nas **Edge Functions** e no **Jarvis**. Quem descobrir só a senha consegue fazer login, mas não vê nem grava nenhum dado.

Enquanto a conta não ativar a 2ª etapa, nada muda. Os passos 1 a 3 podem ser feitos antes, sem risco.

## Como ligar (nesta ordem)

1. **Banco:** Supabase › SQL Editor › rode `supabase/seguranca-2-etapas-2026-11-30.sql`.
2. **Funções:** publique as que mudaram:
   ```bash
   supabase functions deploy agenda-ics drive-midia escrever-legenda extrair-briefing gerar-conteudos instagram-metricas instagram-publicar notificar --project-ref icarqnbtxrntogfsyavv
   ```
   O `atalho` e o `portfolio` não mudam. Mantenha "Enforce JWT Verification" como já está em cada função.
3. **Site:** suba os arquivos para o GitHub Pages (`login.html`, `assets/core.js`, `assets/ui.js` e os `.html`, que carregam a versão nova dos scripts).
4. **Ativar:** Menu › **Verificação em 2 etapas** › escaneie o QR code no app autenticador.
5. **Jarvis (antes de fechar a tela do passo 4):** copie a chave mostrada e coloque no `config.json` do Jarvis como `"dash_totp": "<chave>"`. Na próxima vez que o Jarvis abrir, ela vai para o Porta-chaves do Mac e é apagada do arquivo. Reinicie o Jarvis.
6. Digite o código do app e toque em **Ativar**.

## Por que não tem CAPTCHA

O CAPTCHA do Supabase vale para qualquer login por senha, inclusive o do Jarvis, que não tem como resolver um desafio. Com a 2ª etapa exigida no banco, adivinhar a senha não dá acesso a nada. O limite de tentativas continua sendo o do Supabase, e o código do autenticador tem seu próprio limite de tentativas.

## Se perder o celular

Sem o app autenticador não dá para entrar. Para recuperar: Supabase › Authentication › Users › sua conta › remova o fator MFA. Depois entre só com a senha e ative de novo. Guarde a chave do passo 4 num lugar seguro (o 1Password, por exemplo) para poder restaurar o app.

## Onde está no código

- Banco: `public.mfa_ok()` e as políticas restritivas "exige 2 etapas" (`supabase/seguranca-2-etapas-2026-11-30.sql`).
- Funções: `supabase/functions/_shared/mfa.ts`.
- Site: tela do código em `login.html`, desvio para o login em `assets/core.js` e ativação em `assets/ui.js` (`doisFatores`).
- Jarvis: `_segunda_etapa` e `codigo_totp` em `jarvis/jarvis/dashplasso.py`.
