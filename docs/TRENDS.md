# Trends — radar diário de áudios e trends

Página: `trends.html` (fora do menu por enquanto; abra pelo link direto).
`https://marcelohbuzeli.github.io/Dashplasso/trends.html`

## Como funciona

```
7h (Jarvis ligado) ──► Claude Code + skill "trends" no Chrome (Instagram e TikTok logados)
      │                  Reels: áudios + "N reels"   ·   TikTok Para você: sons + "N vídeos"
      │                  Creative Center: hashtags do Brasil (7 dias)
      ▼
workspace/trends/<id>/resultado.json ──► Jarvis calcula o crescimento contra os dias anteriores ──► coleção "trends"
                                                                                                       │
trends.html ◄──────────────────────────────────────────────────────────────────────────────────────────┘
  Geral: áudios em alta (Instagram | TikTok), trends da semana, hashtags
  Cliente: melhor áudio + melhor trend adaptada ao nicho, roteiro de gravação, outras ideias
```

- **Um item por dia** na coleção `trends` (`tr_AAAA-MM-DD`). Cada item guarda `contagens` (usos de cada áudio):
  a partir do 2º dia o ranking mede **crescimento**, não só volume.
- **Atualizar agora** na página refaz a busca do dia (o Jarvis precisa estar ligado).
- Só lê a coleção `clients` (para a barra de seleção). Não grava em nenhuma outra coleção do Dashplasso.
- A coleção `trends` só carrega nesta página (`LAZY` em `assets/core.js`).

## Peças

| Arquivo | O que faz |
|---|---|
| `trends.html` | a página |
| `jarvis/jarvis/trends.py` | agenda diária (7h), fila, chama o Claude, grava o resultado |
| `~/.claude/skills/trends/SKILL.md` | o passo a passo da busca (no Mac, fora do repositório) |

Ajustes no `jarvis/config.json`: `"modelo_trends": "sonnet"` deixa a busca mais rápida, mas mais rasa (padrão: `opus`).

## Depois (quando as APIs estiverem conectadas)

Trocar a coleta no Chrome pela API do Instagram (Graph) e do TikTok (Research/Display) dentro de `trends.py`;
a página e o formato do resultado continuam iguais. Integrar ao Dashplasso = adicionar o item no `EMPRESA_SUB` de `assets/ui.js`.
