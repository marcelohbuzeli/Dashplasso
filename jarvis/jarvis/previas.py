"""Prévias da Galeria do portal do cliente (aba "Galeria" em portal.html).

O Drive não deixa um vídeo tocar direto dentro de outro site, então o Jarvis gera com o ffmpeg um
trecho curto e sem som de cada vídeo aprovado/postado e sobe para o bucket público "previas"
(nome = id do arquivo no Drive; supabase/galeria-previas-2026-12.sql). O ffmpeg lê só o começo do
vídeo direto do Drive, sem baixar o arquivo inteiro. Não usa IA.

Também preenche a lista de arquivos (midias) do conteúdo que só tem o link da pasta, senão o
cliente não teria o botão Baixar.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .videos_ig import _bin

BUCKET = "previas"
SEGUNDOS = 6
STATUS = {"pronto", "aprovadas", "approved", "agendado", "postado"}
BRUTO = re.compile(r"^[A-Z]\d{3}_\d{4,}_|^(IMG|MVI|DSC|PXL|MOV|VID|GX|GH|DJI)[_-]?\d", re.I)


def video_final(t: dict) -> str:
    """Id do Drive do vídeo que vai para o feed (mesma regra do portal). Vazio se não for vídeo."""
    ms = [m for m in t.get("midias") or [] if isinstance(m, dict) and m.get("id") and m.get("tipo") in ("video", "imagem")]
    if ms:
        videos = [m for m in ms if m["tipo"] == "video"]
        if not videos or len(videos) != len(ms):
            return ""
        limpos = [m for m in videos if not BRUTO.search(m.get("nome") or "")]
        fid = str((limpos or videos)[-1]["id"])
    else:
        solto = re.search(r"/file/d/([A-Za-z0-9_-]{10,})", str(t.get("drive") or ""))
        fid = solto.group(1) if solto and re.search(r"reel|v[ií]deo", t.get("type") or "", re.I) else ""
    return fid if re.fullmatch(r"[A-Za-z0-9_-]{10,}", fid) else ""


class Previas:
    def __init__(self, agentes):
        self.ag = agentes
        self.th: threading.Thread | None = None
        self.falhas: set[str] = set()   # não insiste no mesmo arquivo até o Jarvis reiniciar
        self.feitas: set[str] = set()

    def verificar(self, db):
        if self.th and self.th.is_alive():
            return
        self.th = threading.Thread(target=self._trabalhar, daemon=True)
        self.th.start()

    def _trabalhar(self):
        from .dashplasso import Dashplasso
        try:
            db = Dashplasso(self.ag.cfg)
            posts = [t for t in db.lista("tasks")
                     if t.get("client") and t.get("status") in STATUS and not re.search(r"stor(y|ies)", t.get("type") or "", re.I)]
            posts.sort(key=lambda t: str(t.get("date") or ""), reverse=True)
            for t in posts:
                if not t.get("midias") and "/folders/" in str(t.get("drive") or ""):
                    t = self._listar(db, t)
                fid = video_final(t)
                if not fid or fid in self.feitas or fid in self.falhas:
                    continue
                if self._existe(db, fid):
                    self.feitas.add(fid)
                    continue
                try:
                    self._gerar(db, fid)
                    self.feitas.add(fid)
                    self.ag.log(f"[prévias] pronta: {t.get('client')} {t.get('date') or ''}")
                except Exception as e:  # noqa: BLE001
                    self.falhas.add(fid)
                    if "Bucket not found" in str(e):
                        self.ag.log("[prévias] falta rodar supabase/galeria-previas-2026-12.sql no Supabase")
                        return
                    self.ag.log(f"[prévias] {t.get('client')} {t.get('date') or ''}: {str(e)[:200]}")
        except Exception as e:  # noqa: BLE001
            self.ag.log(f"[prévias] erro: {e}")

    def _listar(self, db, t: dict) -> dict:
        chave = str(t.get("drive"))
        if chave in self.falhas:
            return t
        try:
            req = urllib.request.Request(
                f"{db.url}/functions/v1/drive-midia", method="POST", data=json.dumps({"url": chave}).encode(),
                headers={"apikey": db.chave, "x-user-token": db.token(), "Authorization": f"Bearer {db.chave}",
                         "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                midias = json.loads(r.read().decode()).get("midias") or []
            # relê antes de gravar, para não passar por cima do que mudou no site nesse meio tempo
            atual = next((x for x in db.lista("tasks") if x.get("id") == t.get("id")), None)
            if not midias or not atual or atual.get("midias") or atual.get("drive") != t.get("drive"):
                self.falhas.add(chave)
                return atual or t
            novo = dict(atual, midias=midias, midiasEm=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"))
            db.salvar("tasks", novo)
            return novo
        except Exception as e:  # noqa: BLE001
            self.falhas.add(chave)
            self.ag.log(f"[prévias] não li a pasta de {t.get('client')}: {str(e)[:160]}")
            return t

    def _existe(self, db, fid: str) -> bool:
        req = urllib.request.Request(f"{db.url}/storage/v1/object/public/{BUCKET}/{fid}.mp4", method="HEAD")
        try:
            urllib.request.urlopen(req, timeout=20)
            return True
        except (urllib.error.URLError, TimeoutError):
            return False

    def _gerar(self, db, fid: str):
        url = f"https://drive.usercontent.google.com/download?id={urllib.parse.quote(fid)}&export=download&confirm=t"
        with tempfile.TemporaryDirectory(prefix="previa-") as pasta:
            saida = Path(pasta) / "previa.mp4"
            gerar(url, saida)
            req = urllib.request.Request(
                f"{db.url}/storage/v1/object/{BUCKET}/{fid}.mp4", method="POST", data=saida.read_bytes(),
                headers={"apikey": db.chave, "Authorization": f"Bearer {db.token()}", "Content-Type": "video/mp4",
                         "x-upsert": "true", "cache-control": "max-age=31536000"})
            try:
                urllib.request.urlopen(req, timeout=120).read()
            except urllib.error.HTTPError as e:
                raise RuntimeError(f"envio falhou ({e.code}): {e.read().decode()[:200]}") from None


def gerar(origem: str, saida: Path):
    """Primeiros segundos, 360 px de largura, sem som (fica na casa de 200 a 500 KB)."""
    r = subprocess.run([_bin("ffmpeg"), "-v", "error", "-y", "-t", str(SEGUNDOS), "-i", origem,
                        "-vf", "scale=360:-2,fps=24,format=yuv420p", "-an", "-c:v", "libx264", "-preset", "veryfast",
                        "-crf", "30", "-movflags", "+faststart", str(saida)],
                       capture_output=True, text=True, timeout=300)
    if r.returncode or not saida.exists() or saida.stat().st_size < 1000:
        raise RuntimeError("ffmpeg: " + (r.stderr.strip()[-200:] or "saída vazia"))
