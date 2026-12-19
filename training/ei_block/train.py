"""
Bloco de aprendizado do Edge Impulse com a CNN pré-treinada do ELEX20
=====================================================================

A busca de arquitetura (training/distill/search.py) treina a CNN fora do Studio, com destilação do YAMNet, que
o Studio não oferece. Este bloco não treina: lê o ONNX exportado pela busca (`model/model.onnx`), reconstrói a
mesma rede em Keras, confere que ela classifica bem os dados do projeto e entrega ao Studio:

  model.tflite                    (float32)
  model_quantized_int8_io.tflite  (int8, calibrado com os dados de treino do projeto)

O Studio põe o bloco MFE do impulso na frente, e a biblioteca Arduino exportada segue recebendo áudio bruto.

Conferências (o bloco falha em qualquer uma):
  - a rede é da família Conv1D da busca (Conv + ReLU + MaxPool, Flatten, Linear, Softmax);
  - 3.840 features por janela (MFE de 96 quadros × 40 filtros) e o mesmo número de classes do modelo;
  - Keras e ONNX dão a mesma saída;
  - a acurácia nos dados do projeto passa de --min-accuracy. Abaixo disso, as classes estão em outra ordem ou o
    MFE do impulso tem parâmetros diferentes dos usados no treino.
"""

import argparse
import os
import sys

import numpy as np
import onnx
import onnxruntime as ort
import tensorflow as tf
from onnx import numpy_helper

N_QUADROS, N_FILTROS = 96, 40
OPS_ACEITAS = {"Conv", "Relu", "MaxPool", "Flatten", "Reshape", "Transpose", "Gemm", "Softmax", "Constant"}


# ── Leitura do ONNX ───────────────────────────────────────────────────────────


def le_onnx(caminho: str) -> tuple[list[tuple[np.ndarray, np.ndarray]], tuple[np.ndarray, np.ndarray]]:
    """Devolve os pesos das convoluções, em ordem, e os da camada linear final."""
    m = onnx.load(caminho)
    ini = {i.name: numpy_helper.to_array(i) for i in m.graph.initializer}
    convs, linear = [], None
    for no in m.graph.node:
        if no.op_type not in OPS_ACEITAS:
            sys.exit(f"ERRO: operação {no.op_type} fora da família Conv1D da busca; este bloco não a converte")
        attrs = {a.name: onnx.helper.get_attribute_value(a) for a in no.attribute}
        if no.op_type == "Conv":
            w, b = ini[no.input[1]], ini[no.input[2]]
            k = w.shape[2]
            if w.ndim != 3 or list(attrs.get("pads", [0, 0])) != [k // 2, k // 2] or attrs.get("group", 1) != 1:
                sys.exit("ERRO: convolução diferente de Conv1d(k ímpar, padding=k//2) da busca")
            if any(s != 1 for s in attrs.get("strides", [1])) or any(d != 1 for d in attrs.get("dilations", [1])):
                sys.exit("ERRO: convolução com passo ou dilatação")
            convs.append((w, b))
        elif no.op_type == "MaxPool":
            if list(attrs.get("kernel_shape", [])) != [2] or list(attrs.get("strides", [])) != [2]:
                sys.exit("ERRO: MaxPool diferente de MaxPool1d(2)")
        elif no.op_type == "Gemm":
            if linear is not None:
                sys.exit("ERRO: mais de uma camada linear")
            w, b = ini[no.input[1]], ini[no.input[2]]
            if not attrs.get("transB", 0):
                w = w.T
            linear = (w, b)  # forma (classes, entradas), como no PyTorch
    if not convs or linear is None:
        sys.exit("ERRO: ONNX sem convoluções ou sem camada linear")
    return convs, linear


# ── Reconstrução em Keras ─────────────────────────────────────────────────────


def monta_keras(convs, linear) -> tf.keras.Model:
    """Mesma rede do PyTorch: x.view(96, 40) com os 40 filtros como canais, um bloco Conv-ReLU-Pool por camada."""
    entrada = tf.keras.Input(shape=(N_QUADROS * N_FILTROS,), name="features")
    x = tf.keras.layers.Reshape((N_QUADROS, N_FILTROS))(entrada)
    for w, _ in convs:
        x = tf.keras.layers.Conv1D(w.shape[0], w.shape[2], padding="same", activation="relu")(x)
        x = tf.keras.layers.MaxPooling1D(2)(x)
    resto, canais = x.shape[1], x.shape[2]
    x = tf.keras.layers.Flatten()(x)
    w_lin, _ = linear
    if w_lin.shape[1] != resto * canais:
        sys.exit(f"ERRO: a camada linear espera {w_lin.shape[1]} entradas, a rede entrega {resto * canais}")
    saida = tf.keras.layers.Dense(w_lin.shape[0], activation="softmax", name="probabilidades")(x)
    modelo = tf.keras.Model(entrada, saida)

    camadas = [c for c in modelo.layers if isinstance(c, (tf.keras.layers.Conv1D, tf.keras.layers.Dense))]
    for camada, (w, b) in zip(camadas[:-1], convs, strict=True):
        camada.set_weights([w.transpose(2, 1, 0), b])  # (saída, entrada, k) → (k, entrada, saída)
    # O PyTorch achata (canais, tempo) e o Keras (tempo, canais): reordena as entradas da camada linear
    n = w_lin.shape[0]
    kernel = w_lin.reshape(n, canais, resto).transpose(2, 1, 0).reshape(resto * canais, n)
    camadas[-1].set_weights([kernel, linear[1]])
    return modelo


# ── Dados do projeto ──────────────────────────────────────────────────────────


def le_split(pasta: str, split: str) -> tuple[np.ndarray, np.ndarray]:
    x = np.load(os.path.join(pasta, f"X_split_{split}.npy"), mmap_mode="r")
    y = np.load(os.path.join(pasta, f"Y_split_{split}.npy"), allow_pickle=True)
    x = np.asarray(x, dtype=np.float32).reshape(len(x), -1)
    y = np.argmax(y, axis=1) if y.ndim == 2 and y.shape[1] > 1 else y.reshape(-1)
    return x, y.astype(np.int64)


def relatorio(nome: str, prob: np.ndarray, y: np.ndarray, n: int) -> float:
    pred = prob.argmax(1)
    acc = float((pred == y).mean())
    print(f"  {nome}: acurácia {acc:.1%} em {len(y)} janelas")
    for c in range(n):
        sel = y == c
        if sel.any():
            print(f"    classe {c:2d}: {int(sel.sum()):6d} janelas, acerto {float((pred[sel] == c).mean()):.1%}")
    return acc


# ── Exportação ────────────────────────────────────────────────────────────────


def converte(modelo: tf.keras.Model, calib: np.ndarray, pasta: str) -> tuple[str, str]:
    conv = tf.lite.TFLiteConverter.from_keras_model(modelo)
    caminho_f = os.path.join(pasta, "model.tflite")
    with open(caminho_f, "wb") as f:
        f.write(conv.convert())

    def representativo():
        for i in range(len(calib)):
            yield [calib[i : i + 1]]

    conv = tf.lite.TFLiteConverter.from_keras_model(modelo)
    conv.optimizations = [tf.lite.Optimize.DEFAULT]
    conv.representative_dataset = representativo
    conv.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
    conv.inference_input_type = tf.int8
    conv.inference_output_type = tf.int8
    caminho_q = os.path.join(pasta, "model_quantized_int8_io.tflite")
    with open(caminho_q, "wb") as f:
        f.write(conv.convert())
    return caminho_f, caminho_q


def roda_int8(caminho: str, x: np.ndarray) -> np.ndarray:
    it = tf.lite.Interpreter(model_path=caminho)
    it.allocate_tensors()
    ent, sai = it.get_input_details()[0], it.get_output_details()[0]
    se, ze = ent["quantization"]
    ss, zs = sai["quantization"]
    out = np.empty((len(x), sai["shape"][1]), np.float32)
    for i in range(len(x)):
        q = np.clip(np.round(x[i : i + 1] / se + ze), -128, 127).astype(np.int8)
        it.set_tensor(ent["index"], q)
        it.invoke()
        out[i] = (it.get_tensor(sai["index"]).astype(np.float32) - zs) * ss
    return out


def main() -> None:
    p = argparse.ArgumentParser(description="Entrega ao Edge Impulse a CNN pré-treinada pela busca de arquitetura")
    p.add_argument("--data-directory", required=True, help="Pasta com X_split_*.npy e Y_split_*.npy (MFE)")
    p.add_argument("--out-directory", required=True, help="Pasta de saída dos modelos")
    p.add_argument("--onnx", default=os.path.join(os.path.dirname(__file__), "model", "model.onnx"))
    p.add_argument("--min-accuracy", type=float, default=0.25)
    p.add_argument("--max-calib", type=int, default=2000, help="Janelas de treino usadas na calibração int8")
    args, ignorados = p.parse_known_args()
    if ignorados:
        print(f"Parâmetros ignorados (o bloco não treina): {' '.join(ignorados)}")
    os.makedirs(args.out_directory, exist_ok=True)

    if not os.path.exists(args.onnx):
        sys.exit(f"ERRO: {args.onnx} não existe. Copie busca_e30/melhor_7.onnx para model/model.onnx antes do push")
    convs, linear = le_onnx(args.onnx)
    n = linear[0].shape[0]
    print(f"Rede: Conv1D {[w.shape[0] for w, _ in convs]} k={convs[0][0].shape[2]}, {n} classes")
    modelo = monta_keras(convs, linear)

    x_tr, y_tr = le_split(args.data_directory, "train")
    x_te, y_te = le_split(args.data_directory, "test")
    if x_tr.shape[1] != N_QUADROS * N_FILTROS:
        sys.exit(f"ERRO: {x_tr.shape[1]} features por janela; o modelo espera MFE de {N_QUADROS} × {N_FILTROS}")
    n_proj = int(max(y_tr.max(), y_te.max() if len(y_te) else 0)) + 1
    if n_proj > n:
        sys.exit(f"ERRO: o projeto tem pelo menos {n_proj} classes e o modelo {n}")
    if n_proj < n:
        print(f"AVISO: só {n_proj} das {n} classes aparecem nos dados; confira que o projeto tem os {n} rótulos")

    # Keras e ONNX precisam concordar antes de qualquer outra coisa
    amostra = x_tr[:256]
    sessao = ort.InferenceSession(args.onnx)
    nome = sessao.get_inputs()[0].name
    ref = np.concatenate([sessao.run(None, {nome: amostra[i : i + 1]})[0] for i in range(len(amostra))])
    dif = float(np.abs(modelo.predict(amostra, verbose=0) - ref).max())
    print(f"Diferença máxima Keras × ONNX: {dif:.2e}")
    if dif > 1e-4:
        sys.exit("ERRO: a reconstrução em Keras não reproduz o ONNX")

    print("Float32:")
    x_av = np.concatenate([x_tr, x_te]) if len(x_te) else x_tr
    y_av = np.concatenate([y_tr, y_te]) if len(y_te) else y_tr
    acc = relatorio("treino + validação do projeto", modelo.predict(x_av, verbose=0), y_av, n)
    if acc < args.min_accuracy:
        sys.exit(
            f"ERRO: acurácia {acc:.1%} abaixo de {args.min_accuracy:.0%}. Confira se os rótulos do projeto são os "
            "15 do dataset v3 (a ordem alfabética define os índices) e se o bloco MFE tem os mesmos parâmetros "
            "do projeto antigo"
        )

    rng = np.random.default_rng(0)
    calib = x_tr[np.sort(rng.choice(len(x_tr), min(args.max_calib, len(x_tr)), replace=False))]
    print(f"Calibração int8 com {len(calib)} janelas de treino")
    caminho_f, caminho_q = converte(modelo, calib, args.out_directory)
    print("Int8:")
    relatorio("treino + validação do projeto", roda_int8(caminho_q, x_av), y_av, n)
    print(f"\nGerados: {caminho_f} ({os.path.getsize(caminho_f) / 1024:.0f} KB)")
    print(f"         {caminho_q} ({os.path.getsize(caminho_q) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
