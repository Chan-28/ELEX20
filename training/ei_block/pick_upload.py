"""Separa os clipes do dataset v3 que vão para o projeto do Edge Impulse.

O bloco não treina, então o projeto precisa só de dados para três coisas: definir os 15 rótulos (a ordem
alfabética fixa os índices das classes), calibrar a quantização int8 e conferir a acurácia. Uma amostra da
partição de treino basta, e o teste do v3 continua fora do Studio.

Os arquivos saem como <rótulo>.<nome>.wav, o formato em que o edge-impulse-uploader lê o rótulo do nome.
Negativos viram "resto".

Uso:
  python training/ei_block/pick_upload.py --dataset <categorias-v3> --v3 <dados/v3> --out <pasta>
  npx -p edge-impulse-cli edge-impulse-uploader --category split <pasta>/*.wav
"""

import argparse
import csv
import random
import shutil
from collections import defaultdict
from pathlib import Path

RESTO = "resto"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dataset", type=Path, required=True, help="pasta categorias-v3 (manifest.csv)")
    ap.add_argument("--v3", type=Path, required=True, help="pasta dados/v3 (negativos.csv)")
    ap.add_argument("--out", type=Path, required=True, help="pasta nova para os WAV")
    ap.add_argument("--per-class", type=int, default=100, help="clipes por categoria")
    ap.add_argument("--negatives", type=int, default=300, help="clipes de negativos (rótulo resto)")
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    rng = random.Random(a.seed)  # noqa: S311 - amostragem reproduzível, sem uso criptográfico

    with open(a.dataset / "manifest.csv", encoding="utf-8") as f:
        man = [m for m in csv.DictReader(f) if m["particao"] == "train"]
    with open(a.v3 / "negativos.csv", encoding="utf-8") as f:
        neg = [m["arquivo"] for m in csv.DictReader(f) if m["particao"] == "train"]

    por_rotulo = defaultdict(list)
    for m in man:
        por_rotulo[m["arquivo"].split(".", 1)[0]].append(a.dataset / "train" / m["arquivo"])
    if RESTO in por_rotulo:
        raise SystemExit(f"o manifest já tem o rótulo {RESTO}; os negativos ficariam misturados")

    a.out.mkdir(parents=True, exist_ok=False)
    total = 0
    for rotulo in sorted(por_rotulo):
        sel = rng.sample(por_rotulo[rotulo], min(a.per_class, len(por_rotulo[rotulo])))
        for src in sel:
            shutil.copy2(src, a.out / src.name)
        total += len(sel)
        print(f"{rotulo:14s} {len(sel)}")
    sel = rng.sample(neg, min(a.negatives, len(neg)))
    for i, src in enumerate(sel):
        shutil.copy2(src, a.out / f"{RESTO}.{i:05d}_{Path(src).name}")
    total += len(sel)
    print(f"{RESTO:14s} {len(sel)}")
    print(f"{total} arquivos em {a.out} ({len(por_rotulo) + 1} rótulos)")


if __name__ == "__main__":
    main()
