# Bloco do Edge Impulse com a CNN pré-treinada

Leva a CNN escolhida pela busca de arquitetura ([training/distill](../distill/README.md)) para a biblioteca
Arduino do Edge Impulse, com o bloco MFE do impulso na frente. O firmware continua chamando `run_classifier`
com áudio bruto, como hoje.

O Studio não oferece destilação do YAMNet, então a rede não é treinada lá: este bloco de aprendizado
customizado lê o ONNX da busca, reconstrói a rede em Keras e entrega o TFLite float e o int8 ao Studio.

| Arquivo           | Papel                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `train.py`        | O bloco. Confere a rede, as features e as classes, compara Keras com ONNX e gera os dois TFLite. |
| `pick_upload.py`  | Separa uma amostra do treino do v3 (15 rótulos, negativos como `resto`) para enviar ao projeto.  |
| `parameters.json` | Parâmetros do bloco no Studio (só a acurácia mínima).                                            |
| `Dockerfile`      | Imagem do bloco (TensorFlow 2.18, ONNX, ONNX Runtime).                                           |
| `model/`          | Onde vai o `model.onnx` antes do push (fora do git).                                             |

O bloco falha se a rede não for da família Conv1D da busca, se a janela não tiver 3.840 features (MFE de
96 × 40), se o projeto tiver mais classes que o modelo, se Keras e ONNX divergirem ou se a acurácia nos dados
do projeto ficar abaixo de `min-accuracy` (25%). Esse último caso indica classes em outra ordem ou um MFE com
parâmetros diferentes dos do treino.

## Passo a passo

Os comandos usam as variáveis do projeto local: `CY` é a pasta `comparacao-yamnet`, e `PY` é o Python do venv
dela.

1. **Projeto.** No Studio, copie o projeto atual para um projeto novo: em Versioning, guarde uma versão (Store
   your current project version) e, no menu ⋮ dela, use Restore no projeto novo ou, se a versão for pública,
   Open published version → Clone. A cópia mantém o impulso:
   janela de 975 ms a 16 kHz e o bloco MFE com os mesmos parâmetros usados para gerar `train_mfe.npy`. Não
   mude nada no bloco MFE. Na cópia, apague todos os dados (Data acquisition): os rótulos antigos (14, com
   `silencio`) somariam uma 16ª classe.

2. **Dados.** Envie uma amostra do treino do v3 com os 15 rótulos:

   ```bash
   "$PY" training/ei_block/pick_upload.py --dataset <categorias-v3> --v3 "$CY/dados/v3" --out /tmp/elex-ei
   npx -p edge-impulse-cli edge-impulse-uploader --clean --category split /tmp/elex-ei/*.wav
   ```

   O `--clean` pergunta o projeto: escolha a cópia. São cerca de 1.700 clipes (100 por categoria e 300
   negativos), o bastante para calibrar o int8 e conferir a acurácia. O teste do v3 não vai para o Studio.
   Depois, gere as features no bloco MFE (Generate features).

3. **Bloco.** Copie o modelo de deploy e envie o bloco à organização (a mesma do bloco YAMNet atual):

   ```bash
   cp "$CY/dados/v3/busca_e30/melhor_7.onnx" training/ei_block/model/model.onnx
   cd training/ei_block
   npx -p edge-impulse-cli edge-impulse-blocks init   # tipo: learning block; cria .ei-block-config (fora do git)
   npx -p edge-impulse-cli edge-impulse-blocks push
   ```

4. **Impulso.** Em Create impulse, troque o bloco de classificação pelo "ELEX20 CNN (pré-treinada)" e clique
   em Start training. O log mostra a rede, a diferença Keras × ONNX, a acurácia por classe em float e em int8 e
   o tamanho dos arquivos (cerca de 160 KB no int8). Espere uns 45% de acerto por janela, como no teste.

5. **Conferência do int8 (opcional, recomendada).** Baixe `model_quantized_int8_io.tflite` no Dashboard
   (Download block output) e compare com o float no teste do v3, no limiar congelado:

   ```bash
   uv pip install --python "$PY" tensorflow-cpu onnx
   "$PY" training/distill/check_int8.py --v3 "$CY/dados/v3" --tflite ~/Downloads/model_quantized_int8_io.tflite
   ```

   A sensibilidade do int8 deve ficar perto dos 12,4% do float (semente 7: ver `teste.json`). A saída softmax
   int8 só tem passos de 1/256 (máximo 0,996). Simulando isso nas previsões da validação cruzada, a sensibilidade
   praticamente não mudou, mas o `u3_threshold` de 0,994 fica perto desse teto.

6. **Deploy.** Em Deployment, escolha Arduino library, Quantized (int8) e EON Compiler. Extraia o zip em
   `firmware/lib/ei-model/`. Se o nome do projeto mudou, ajuste o header e a pasta em `firmware/platformio.ini`
   (`EI_MODEL_HEADER`, o `symlink://` e o `-I` do esp-dsp em `esp32s3_model`). Depois, a partir de `firmware/`:

   ```bash
   pio run -e esp32s3_model -t upload && pio device monitor
   ```

   O firmware já traduz os rótulos legados e ignora `resto`. No heartbeat, confira `nn_ms` (com 1,7 vez os
   MACs, deve subir na mesma proporção) e se a soma de `dsp_ms` e `nn_ms` cabe nos 975 ms da janela.
