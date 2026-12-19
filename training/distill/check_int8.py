"""Confere se o modelo int8 gerado pelo Edge Impulse mantém o resultado do teste.

Roda no conjunto de teste do v3 o ONNX float e o TFLite int8 (saída do bloco training/ei_block, baixada do
Studio), com o limiar congelado de teste.json, e compara sensibilidade, falsos alertas por hora e acerto por
janela. Não escolhe nada com o teste: só mede quanto a quantização muda o que já foi medido.

Uso:
  python training/distill/check_int8.py --v3 <dados/v3> --tflite model_quantized_int8_io.tflite
"""

import argparse
import importlib.util
import json
from pathlib import Path

import distill as base
import numpy as np

AQUI = Path(__file__).resolve().parent


def bloco():
    """Funções do bloco do Edge Impulse (leitura do ONNX, rede em Keras, inferência int8)."""
    spec = importlib.util.spec_from_file_location("ei_block_train", AQUI.parent / "ei_block" / "train.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--v3", type=Path, required=True, help="pasta dados/v3")
    ap.add_argument("--tflite", type=Path, required=True, help="model_quantized_int8_io.tflite do Edge Impulse")
    ap.add_argument("--semente", type=int, default=7, help="semente do modelo de deploy")
    ap.add_argument("--onnx", type=Path, help="padrão: <v3>/busca_e30/melhor_<semente>.onnx")
    a = ap.parse_args()
    pasta = a.v3 / "busca_e30"
    onnx = a.onnx or pasta / f"melhor_{a.semente}.onnx"
    teste = json.loads((pasta / "teste.json").read_text())
    classes = teste["classes"]
    lim = teste[str(a.semente)]["melhor"]["limiar"]

    b = bloco()
    convs, linear = b.le_onnx(str(onnx))
    modelo = b.monta_keras(convs, linear)
    t = base.carrega(a.v3, "test")
    x = np.concatenate([np.asarray(m, dtype=np.float32) / 256 for m in t["mfe"]])
    print(f"{len(x)} janelas de teste, limiar congelado {lim:.5f}")

    res = {}
    for nome, p in (
        ("float", modelo.predict(x, batch_size=1024, verbose=0)),
        ("int8", b.roda_int8(str(a.tflite), x)),
    ):
        res[nome] = base.resumo(p.astype(np.float64), t, classes, lim)
        r = res[nome]
        print(f"  {nome:5s} sens {r['sens']:.1%}  FA/h {r['fa_h']:.2f}  acerto por janela {r['acerto_janela']:.1%}")
    ic = base.bootstrap(res["int8"], res["float"], t)
    print(f"int8 - float: {ic[0]:+.1%} [{ic[1]:+.1%}; {ic[2]:+.1%}]")
    print(f"teste.json (PyTorch): sens {teste[str(a.semente)]['melhor']['sens']:.1%}")


if __name__ == "__main__":
    main()
