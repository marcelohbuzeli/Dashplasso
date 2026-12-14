"""Prepara o vídeo do Drive para agendar no Instagram (botão "Agendar no Instagram" do conteúdo).

Como chega: o site grava um pedido na coleção "ig_videos" (status "na_fila", com o id do arquivo no Drive).
O Jarvis baixa o vídeo, e se passar do limite do Storage (50 MB) comprime no Mac com ffmpeg em DUAS PASSADAS
(x264, preset lento, resolução original, bitrate calculado para ficar logo abaixo do limite: é a forma de
manter a maior qualidade possível naquele tamanho). Vídeo que já cabe sobe sem recomprimir.
Depois sobe para o bucket "postagens" e grava o caminho no pedido; o site continua o agendamento.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

COL = "ig_videos"
LIMITE = 50 * 1024 * 1024
ALVO = int(47.5 * 1024 * 1024)    # sobra para o contêiner e para o erro do bitrate
AUDIO_BPS = 128_000
MAX_MIN = 40
VELHO_H = 2


def _agora() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def _quando(iso) -> float:
    try:
        return dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


def _bin(nome: str) -> str:
    for c in (shutil.which(nome), os.path.expanduser(f"~/.local/bin/{nome}"), f"/opt/homebrew/bin/{nome}", f"/usr/local/bin/{nome}"):
        if c and os.path.exists(c):
            return c
    raise RuntimeError(f"{nome} não encontrado no Mac (instale o ffmpeg).")


class VideosIG:
    def __init__(self, agentes):
        self.ag = agentes
        self.th: threading.Thread | None = None
        self._primeira = True

    def ocupado(self) -> bool:
        return bool(self.th and self.th.is_alive())

    def verificar(self, db):
        if self.ocupado():
            return
        itens = db.lista(COL)
        primeira, self._primeira = self._primeira, False
        agora = time.time()
        for a in itens:
            if a.get("status") in ("baixando", "comprimindo", "enviando") and agora - _quando(a.get("inicioEm")) > MAX_MIN * 60:
                db.salvar(COL, dict(a, status="erro", erro="Travou. Agende de novo."))
        fila = sorted([a for a in itens if a.get("status") == "na_fila"], key=lambda a: str(a.get("pedidoEm") or ""))
        if primeira:
            fila = [a for a in fila if agora - _quando(a.get("pedidoEm")) < VELHO_H * 3600]
        if fila:
            self.th = threading.Thread(target=self._trabalhar, args=(fila[0],), daemon=True)
            self.th.start()

    # ---------- trabalho ----------
    def _trabalhar(self, a: dict):
        from .dashplasso import Dashplasso
        db = Dashplasso(self.ag.cfg)
        pasta = Path(tempfile.mkdtemp(prefix="igvideo-"))
        estado = dict(a, inicioEm=_agora(), por="jarvis")

        def passo(status: str, msg: str):
            estado.update(status=status, msg=msg)
            try:
                db.salvar(COL, dict(estado))
            except Exception:  # noqa: BLE001
                pass

        try:
            fid = str(a.get("driveId") or "")
            if not re.fullmatch(r"[A-Za-z0-9_-]{10,}", fid):
                raise RuntimeError("Link do vídeo no Drive inválido.")
            passo("baixando", "Baixando o vídeo do Drive…")
            origem = pasta / "origem.mp4"
            self._baixar(fid, origem)
            tam = origem.stat().st_size
            final = origem
            comprimido = False
            if tam > LIMITE:
                passo("comprimindo", f"Vídeo de {tam / 1048576:.0f} MB: comprimindo sem perder qualidade (2 passadas)…")
                final = self._comprimir(origem, pasta, lambda m: passo("comprimindo", m))
                comprimido = True
            passo("enviando", "Enviando para o Instagram…")
            caminho = self._subir(db, final, str(a.get("nome") or "video"))
            estado.update(status="pronto", msg="Pronto.", caminho=caminho, comprimido=comprimido,
                          tamanhoMB=round(final.stat().st_size / 1048576, 1), fimEm=_agora())
            db.salvar(COL, dict(estado))
            self.ag.log(f"[ig-video] {a.get('id')}: pronto ({estado['tamanhoMB']} MB{', comprimido' if comprimido else ''})")
        except Exception as e:  # noqa: BLE001
            self.ag.log(f"[ig-video] erro: {e}")
            try:
                db.salvar(COL, dict(estado, status="erro", erro=str(e)[:300]))
            except Exception:  # noqa: BLE001
                pass
        finally:
            shutil.rmtree(pasta, ignore_errors=True)

    def _baixar(self, fid: str, destino: Path):
        url = f"https://drive.usercontent.google.com/download?id={urllib.parse.quote(fid)}&export=download&confirm=t"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(destino, "wb") as f:
            if "text/html" in (r.headers.get("Content-Type") or ""):
                raise RuntimeError("O Drive não deixou baixar: confira se o vídeo está como 'Qualquer pessoa com o link'.")
            shutil.copyfileobj(r, f, 1024 * 1024)
        if destino.stat().st_size < 10_000:
            raise RuntimeError("Download do Drive veio vazio.")

    def _duracao(self, arq: Path) -> float:
        out = subprocess.run([_bin("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(arq)],
                             capture_output=True, text=True, timeout=60).stdout.strip()
        d = float(out or 0)
        if d <= 0:
            raise RuntimeError("Não consegui ler a duração do vídeo.")
        return d

    def _comprimir(self, origem: Path, pasta: Path, aviso) -> Path:
        ff = _bin("ffmpeg")
        dur = self._duracao(origem)
        saida = pasta / "final.mp4"
        alvo = ALVO
        for tentativa in range(3):
            vbps = int(alvo * 8 / dur * 0.97) - AUDIO_BPS
            if vbps < 400_000:
                raise RuntimeError(f"Vídeo longo demais ({dur / 60:.1f} min) para caber em 50 MB com qualidade.")
            log = str(pasta / "passada")
            base = [ff, "-y", "-i", str(origem), "-vf", "scale='min(1080,iw)':-2,format=yuv420p",
                    "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-b:v", str(vbps),
                    "-maxrate", str(int(vbps * 1.6)), "-bufsize", str(vbps * 2), "-passlogfile", log]
            aviso(f"Comprimindo (passada 1 de 2) a {vbps / 1e6:.1f} Mbps…")
            subprocess.run(base + ["-pass", "1", "-an", "-f", "mp4", os.devnull], capture_output=True, check=True, timeout=MAX_MIN * 60)
            aviso(f"Comprimindo (passada 2 de 2) a {vbps / 1e6:.1f} Mbps…")
            subprocess.run(base + ["-pass", "2", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(saida)],
                           capture_output=True, check=True, timeout=MAX_MIN * 60)
            if saida.stat().st_size <= LIMITE - 1_000_000:
                return saida
            alvo = int(alvo * 0.9)   # passou: tenta de novo com um pouco menos
        raise RuntimeError("Não consegui deixar o vídeo abaixo de 50 MB.")

    def _subir(self, db, arq: Path, nome: str) -> str:
        db.token()
        seguro = re.sub(r"[^\w.-]+", "_", Path(nome).stem)[-60:] or "video"
        caminho = f"{db.sessao['user_id']}/{int(time.time() * 1000)}-{seguro}.mp4"
        req = urllib.request.Request(
            f"{db.url}/storage/v1/object/postagens/{urllib.parse.quote(caminho)}", method="POST", data=arq.read_bytes(),
            headers={"apikey": db.chave, "Authorization": f"Bearer {db.token()}", "Content-Type": "video/mp4"})
        try:
            urllib.request.urlopen(req, timeout=300).read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Envio falhou ({e.code}): {e.read().decode()[:200]}") from None
        return caminho
