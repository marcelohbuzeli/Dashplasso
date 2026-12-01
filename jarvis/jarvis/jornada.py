"""Ponte do Mentor da Jornada com o banco do Dashplasso (aba Jornada).

Uso (dentro de ~/Dashplasso/jarvis):
  .venv/bin/python -m jarvis.jornada ler [--dias 14]
      Imprime em JSON tudo o que o mentor precisa: config, últimos dias (com relatórios),
      sonhos, livros, fichas, decisões e conceitos (o Cérebro).
  .venv/bin/python -m jarvis.jornada gravar arquivo.json
      Grava as alterações. Formato: {"dias": [...], "fichas": [...], "conceitos": [...],
      "decisoes": [...], "livros": [...], "sonhos": [...], "config": {...}}.
      Cada item precisa de "id". Itens que já existem são MESCLADOS campo a campo
      (o que não vier continua igual), para não apagar o que o Marcelo marcou no site.

Só toca nas coleções life_jornada_*. Nada de financeiro, clientes ou contratos.
"""
from __future__ import annotations

import json
import sys

from .config import Config
from .dashplasso import Dashplasso

COLECOES = {
    "dias": "life_jornada_dias",
    "sonhos": "life_jornada_sonhos",
    "livros": "life_jornada_livros",
    "fichas": "life_jornada_fichas",
    "decisoes": "life_jornada_decisoes",
    "conceitos": "life_jornada_conceitos",
}
CONFIG = "life_jornada_config"


def _db() -> Dashplasso:
    return Dashplasso(Config.carregar())


def _config(db: Dashplasso) -> dict:
    v = db.valor(CONFIG, None)
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except json.JSONDecodeError:
            v = None
    return v if isinstance(v, dict) else {}


def ler(dias: int = 14) -> dict:
    db = _db()
    out = {"config": _config(db)}
    for nome, col in COLECOES.items():
        itens = db.lista(col)
        if nome == "dias":
            itens = sorted(itens, key=lambda d: str(d.get("id")))[-dias:]
        out[nome] = itens
    return out


def gravar(pacote: dict) -> dict:
    db = _db()
    feito: dict[str, int] = {}
    for nome, itens in pacote.items():
        if nome == "config":
            atual = _config(db)
            atual.update(itens or {})
            # o site guarda valores simples como texto JSON em data.v (DB.setValue)
            db.salvar(CONFIG, {"id": "__value", "v": json.dumps(atual, ensure_ascii=False)})
            feito["config"] = 1
            continue
        col = COLECOES.get(nome)
        if not col:
            raise SystemExit(f"Coleção desconhecida: {nome} (use {', '.join(COLECOES)} ou config)")
        for it in itens or []:
            if not isinstance(it, dict) or not it.get("id"):
                raise SystemExit(f"Item sem id em {nome}: {it!r}"[:300])
            atual = db.obter(col, str(it["id"])) or {}
            novo = {**atual, **it}
            for k in [k for k, v in novo.items() if v is None and k in it]:
                novo.pop(k)  # null apaga o campo
            db.salvar(col, novo)
            feito[nome] = feito.get(nome, 0) + 1
    return feito


def main(argv: list[str]) -> int:
    if not argv or argv[0] not in ("ler", "gravar"):
        print(__doc__)
        return 2
    if argv[0] == "ler":
        n = 14
        if "--dias" in argv:
            n = int(argv[argv.index("--dias") + 1])
        print(json.dumps(ler(n), ensure_ascii=False, indent=1, default=str))
        return 0
    if len(argv) < 2:
        print("Informe o arquivo JSON.")
        return 2
    with open(argv[1], encoding="utf-8") as f:
        pacote = json.load(f)
    print(json.dumps({"gravado": gravar(pacote)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
