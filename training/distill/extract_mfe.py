"""Calcula, para cada janela do dataset v3, as características MFE da placa e a saída do modelo atual.

As janelas seguem a mesma ordem dos embeddings do YAMNet (`v3_extrair.py` do projeto
comparacao-yamnet): mesmo corte de 30 s, mesmo preenchimento e passo de 0,5 s. Assim a janela i
do MFE corresponde à janela i do embedding, que dá o rótulo suave do professor.

Uso (máximo de 3 processos, como nos outros treinos locais):
  python training/distill/extract_mfe.py --v3 <dados/v3> --dataset <categorias-v3> --tool <ei_features>

Grava em <dados/v3>: {train,test,neg_train,neg_test}_mfe.npy (uint8, valor x 256) e _ei.npy
(float16, 14 probabilidades do modelo embarcado atual).
"""

import argparse
import csv
import subprocess
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

TAXA, JANELA, PASSO, MAX_S = 16000, 15600, 8000, 30
N_MFE, N_EI = 3840, 14
PROC = 3
FERRAMENTA = ""


def le(caminho: str) -> np.ndarray:
    """Igual ao v3_extrair: mono, 16 kHz, no máximo 30 s."""
    x, sr = sf.read(caminho, dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    if sr != TAXA:
        x = resample_poly(x, TAXA, sr).astype(np.float32)
    return x[: MAX_S * TAXA]


def janelas_int16(x: np.ndarray) -> np.ndarray:
    if len(x) < JANELA:
        x = np.pad(x, (0, JANELA - len(x)))
    ini = range(0, len(x) - JANELA + 1, PASSO)
    j = np.stack([x[i : i + JANELA] for i in ini])
    return np.clip(np.round(j * 32768), -32768, 32767).astype(np.int16)


def processa(tarefa: tuple[int, str]) -> tuple[int, np.ndarray]:
    i, caminho = tarefa
    j = janelas_int16(le(caminho))
    saida = subprocess.run([FERRAMENTA], input=j.tobytes(), capture_output=True, check=True).stdout  # noqa: S603
    return i, np.frombuffer(saida, np.float32).reshape(len(j), N_MFE + N_EI)


def inicia(ferramenta: str) -> None:
    global FERRAMENTA
    FERRAMENTA = ferramenta


def extrai(nome: str, caminhos: list[str], clipe: np.ndarray, v3: Path, ferramenta: str) -> None:
    n_jan = np.bincount(clipe, minlength=len(caminhos))
    if len(n_jan) != len(caminhos):
        raise SystemExit(f"{nome}: {len(caminhos)} clipes na lista e {len(n_jan)} nos embeddings")
    ini = np.r_[0, np.cumsum(n_jan)]
    mfe = np.lib.format.open_memmap(v3 / f"{nome}_mfe.npy", "w+", np.uint8, (int(ini[-1]), N_MFE))
    ei = np.lib.format.open_memmap(v3 / f"{nome}_ei.npy", "w+", np.float16, (int(ini[-1]), N_EI))
    with Pool(PROC, initializer=inicia, initargs=(ferramenta,)) as p:
        for n, (i, o) in enumerate(p.imap_unordered(processa, enumerate(caminhos), chunksize=8), 1):
            if len(o) != n_jan[i]:
                raise SystemExit(f"{nome}: clipe {i} com {len(o)} janelas, embeddings têm {n_jan[i]}")
            # Valores do SDK são k/256 com k de 0 a 256; 256 vira 255 para caber em uint8.
            mfe[ini[i] : ini[i + 1]] = np.minimum(np.round(o[:, :N_MFE] * 256), 255).astype(np.uint8)
            ei[ini[i] : ini[i + 1]] = o[:, N_MFE:]
            if n % 2000 == 0:
                print(nome, n, len(caminhos), flush=True)
    mfe.flush()
    ei.flush()
    print(nome, "janelas", ini[-1], flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--v3", type=Path, required=True, help="pasta dados/v3 do comparacao-yamnet")
    ap.add_argument("--dataset", type=Path, required=True, help="pasta categorias-v3 (manifest.csv)")
    ap.add_argument("--tool", type=Path, required=True, help="binário de build_ei_features.sh")
    a = ap.parse_args()
    with open(a.dataset / "manifest.csv", encoding="utf-8") as f:
        man = list(csv.DictReader(f))
    with open(a.v3 / "negativos.csv", encoding="utf-8") as f:
        neg = list(csv.DictReader(f))
    for part in ("test", "train"):
        sel = [str(a.dataset / part / m["arquivo"]) for m in man if m["particao"] == part]
        extrai(part, sel, np.load(a.v3 / f"{part}.npz")["clipe"], a.v3, str(a.tool.resolve()))
        sel = [m["arquivo"] for m in neg if m["particao"] == part]
        extrai(f"neg_{part}", sel, np.load(a.v3 / f"neg_{part}.npz")["clipe"], a.v3, str(a.tool.resolve()))


if __name__ == "__main__":
    main()
