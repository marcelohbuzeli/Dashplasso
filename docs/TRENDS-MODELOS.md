# Trends → Meu Editor: modelos de trend e venda (proposta)

Status: **proposta para decidir**. Já funciona hoje: o botão "Usar no Meu Editor" abre o Editor com o áudio na trilha
e pede os takes; o pedido espera o login sem se perder.

## 1. Modelo de trend (sem Jarvis e sem IA na hora de usar)

Um **modelo** é uma edição pronta com "buracos" no lugar dos takes. A pessoa só preenche os buracos.

```
modelo = {
  audio:   { chave: "instagram:547886715714969", inicio: 0, duracao: 9.4 },
  slots:   [ { t: 0.0, dur: 1.2, dica: "Você com cara de dúvida", tipo: "video" },
             { t: 1.2, dur: 0.6, dica: "Close no produto",        tipo: "video|foto" }, … ],
  textos:  [ { texto: "POV: você achou que ia ficar artificial", de: 0, ate: 1.2,
               estilo: { fonte: "Poppins", cor: "#fff", tamanho: 60, posicao: "topo", animacao: "pop" } } ],
  efeitos: [ { slot: 1, zoom: "in" }, { slot: 2, transicao: "flash" } ]
}
```

No Editor, o modelo abre assim:
1. o áudio na trilha, os textos no lugar e **cartões cinza** na linha do tempo ("Take 1: você com cara de dúvida · 1,2 s");
2. toca num cartão → escolhe o vídeo/foto → ele entra com a duração certa; arrasta para escolher **qual trecho** do take usar;
3. pode trocar fonte, cor, tamanho e posição do texto (ferramentas que o Editor já tem) ou deixar como está;
4. exportar. Tudo acontece no navegador e é igual toda vez (nada de IA nem do Jarvis).

O formato reaproveita a **receita** que o Editor já aplica (`aplicarReceita`: cortes, textos, sons, zoom). O que é novo
é o cartão vazio (slot) e o "trocar take mantendo a duração".

### De onde vêm os modelos (3 jeitos, do mais simples ao mais automático)
| Jeito | Como | Custo |
|---|---|---|
| **Salvar como modelo** | Você edita uma trend uma vez no Editor e toca em "Salvar como modelo": os cortes viram cartões, os textos e efeitos ficam | zero |
| **Cortes na batida** | O Editor acha as batidas do áudio (detecção de picos, no navegador) e monta N cartões nelas, com um texto padrão | zero |
| **Modelo do dia** | A busca diária do radar já entrega, para as 3 trends mais fortes, os tempos, textos e dicas de cada take (o Jarvis trabalha só na criação, de madrugada) | o plano do Claude que já existe |

Recomendo começar por **Salvar como modelo + Cortes na batida** (resolvem 80% sem custo) e depois o Modelo do dia.

## 2. Venda pela Kiwify sem perder o caminho

O Editor já vende pela Kiwify (webhook `kiwify-webhook` cria a conta e manda o convite). Caminho proposto:

```
Radar: "Usar no Meu Editor"
  └─► Editor guarda o pedido (já feito) ──► tem acesso? ──sim──► edição
                                              │
                                              não
                                              ▼
        tela "Para editar essa trend, ative o Meu Editor" + checkout Kiwify (e-mail preenchido, ?sck=<id do pedido>)
                                              ▼
        Kiwify aprova ──► webhook cria a conta e liga o pedido <id> a ela ──► "página de obrigado" volta ao Editor
                                              ▼
        criar senha ──► entrar ──► o Editor busca o pedido pendente da conta ──► abre a trend com o áudio e os cartões
```

- **No mesmo aparelho** isso já funciona com o que foi feito hoje (o pedido fica no navegador).
- **Em outro aparelho** (comprou no celular, abriu o e-mail no computador) precisa do pedido guardado no servidor:
  tabela `pedidos_pendentes` no Supabase do Editor, ligada pelo `sck` que a Kiwify devolve no webhook.

## 3. O radar como produto (para quem não é a Plassô)

- Hoje o radar mora no banco privado do Dashplasso e adapta para os **seus clientes**.
- Para vender: a busca diária publica uma versão **sem dados de clientes** no Supabase do Editor (leitura para assinantes),
  com adaptação para uns 15 nichos fixos (estética, moda, alimentação, saúde, imóveis…). Uma busca por dia serve todos os
  assinantes, sem IA por pessoa.

## 4. Ponto de atenção: direitos das músicas

- Para **uso interno** (agência editando para clientes), baixar o áudio como guia é o que se faz no dia a dia.
- **Vender** um produto que entrega arquivos de músicas comerciais é **distribuir música** de terceiros: risco jurídico real.
- E tem um detalhe técnico que pesa a favor de não entregar o arquivo: **a trend só conta (e só dá alcance) quando o áudio
  é escolhido dentro do Instagram/TikTok**. Vídeo com a música "embutida" vira áudio original e pode ser silenciado.
- Proposta para o produto: o modelo guarda **os tempos** (batidas, cortes), não a música. A pessoa edita com o áudio que ela
  mesma escolher, ou com uma faixa-guia, e exporta **sem a música**; ao publicar, escolhe o áudio da trend no app,
  já sincronizado. Vale uma conversa com um advogado antes de lançar.
