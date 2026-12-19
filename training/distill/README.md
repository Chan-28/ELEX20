# Destilação YAMNet → CNN embarcada

A CNN que roda no ESP32-S3 (MFE de 96 × 40, Conv1D 32-64-128, cerca de 1,3 M MACs) aprende a imitar o
YAMNet + MLP, que é melhor, mas custa 69,2 M MACs e não roda em tempo real na placa. O custo na placa
não muda: a aluna tem a mesma arquitetura da CNN atual.

## Arquivos

| Arquivo                | Papel                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `ei_features.cpp`      | Usa o SDK exportado do Edge Impulse para calcular, no computador, o mesmo MFE da placa e a saída do modelo atual. |
| `build_ei_features.sh` | Compila `ei_features` para Linux a partir de `firmware/lib/ei-model/` (não versionado).                           |
| `search.py`            | Busca, em rodadas, a melhor CNN dentro do orçamento da placa; `--test` faz a medição única e exporta o ONNX.      |
| `extract_mfe.py`       | Calcula o MFE de cada janela do dataset v3, na mesma ordem dos embeddings do YAMNet.                              |
| `distill.py`           | Treina o professor e as duas alunas (rótulos duros e destilada), com validação cruzada e teste.                   |

## Como rodar

Os dados vêm do projeto local `comparacao-yamnet` (embeddings em `dados/v3`, dataset `categorias-v3`).
O ambiente dele tem `torch` com GPU; o deste repositório não precisa ter.

```bash
bash training/distill/build_ei_features.sh <firmware/lib/ei-model/.../src>
python training/distill/extract_mfe.py --v3 <dados/v3> --dataset <categorias-v3> --tool training/distill/build/ei_features
python training/distill/distill.py --v3 <dados/v3>          # validação cruzada: grava distill_cv.json
python training/distill/distill.py --v3 <dados/v3> --test   # medição única no teste: distill_test.json
```

Rode com o teto de memória dos treinos locais (`systemd-run ... MemoryMax=<disponível - 1 GB> choom -n 1000`).

## Protocolo

Fixado antes dos resultados, como em [docs/model-refinement](../../docs/model-refinement/README.md):

- Professor: MLP 256 sobre os embeddings int8 do YAMNet, 15 saídas (14 categorias e `resto`).
- Alunas: a mesma CNN, 15 saídas. A destilada usa perda `0,5 · CE + 0,5 · T² · KL`, com temperatura 2.
- Validação cruzada de 5 dobras por autor, sementes 7 e 11; o professor de cada dobra só vê o treino dela.
- Alerta: máximo da urgência 3 na média causal de 3 janelas; uma rajada conta um falso alerta.
- A destilada avança só se o IC95 pareado (bootstrap por autor) da diferença para a dura ficar acima de
  zero nas duas sementes, a cerca de 2 falsos alertas/h.
- O teste é aberto uma vez, com os limiares congelados na validação cruzada.

## Resultados (validação cruzada, 2026-12-17)

Sensibilidade da urgência 3 a cerca de 2 falsos alertas/h, e acerto por janela nas 14 categorias:

| Modelo                  | Semente 7         | Semente 11        | Acerto por janela |
| ----------------------- | ----------------- | ----------------- | ----------------- |
| Professor (YAMNet+MLP)  | 32,4%             | 34,9%             | 64,6%             |
| Aluna, rótulos duros    | 11,4%             | 9,1%              | 41,2% a 41,9%     |
| Aluna destilada         | 11,1%             | 11,1%             | 44,8% a 45,9%     |
| Destilada − dura (IC95) | −0,2 [−2,1; +1,6] | +2,0 [−0,2; +4,4] |                   |

O professor reproduz o resultado do artigo, o que confirma o alinhamento entre janelas de MFE e embeddings.
A destilação subiu o acerto por janela em 3 a 4 pontos, mas **não passou no critério**: o IC95 da diferença
de sensibilidade inclui zero nas duas sementes. Por isso o teste não foi aberto.

A distância entre a aluna (cerca de 10%) e o professor (cerca de 33%) é grande demais para a destilação
fechar: o limite parece ser a CNN sobre MFE, não a forma de treiná-la. A busca abaixo mostrou que o limite era a
capacidade da CNN: com 5 blocos, a destilação passou a ajudar.

## Busca de arquitetura (`search.py`, 2026-12-17 e 18)

Partindo da CNN da placa, cada rodada treina vizinhas que mudam uma coisa por vez (largura, profundidade,
kernel, BatchNorm, pooling global, DS-CNN 2D, destilação, SpecAugment). Só entra quem cabe no orçamento:
até 4 M MACs (cerca de 3 vezes a CNN atual, sem o `nn_ms` medido na placa), 256 KB de pesos int8 e 128 KB
de arena. A triagem usa uma dobra e uma semente; as 2 melhores seguem para a validação cruzada de 5 dobras.

```bash
python training/distill/search.py --v3 <dados/v3> --sementes 7 11 13 17 19 --criterio media
python training/distill/search.py --v3 <dados/v3> --sementes 7 11 13 17 19 --test
```

Na GPU (RTX 5060 Laptop), cada treino leva de 1 a 5 min; na CPU de 4 núcleos da nuvem, de 10 a 80 min.
O cache e o checkpoint por época ficam em `<dados/v3>/busca_e30/`, e a busca retoma de onde parou.

### Critério

Na rodada 0, com o critério de distill.py (IC95 acima de zero nas sementes 7 e 11), a CNN de 4 blocos e a
DS-CNN passaram em uma semente e ficaram no limite na outra. A CNN da placa oscila muito entre sementes
(8,2% a 10,7%), e esse critério reprova quase qualquer candidata. **Depois de ver a rodada 0**, o critério
passou a ser o IC95 da diferença média nas sementes 7, 11, 13, 17 e 19 (bootstrap pareado por autor). Como
essa troca veio depois dos resultados, a garantia está no teste, aberto uma única vez no fim.

### Rodadas (validação cruzada, sensibilidade da urgência 3 a cerca de 2 falsos alertas/h)

| Rodada | Promovida                | Diferença média para a anterior (IC95) | Não passaram                                                           |
| ------ | ------------------------ | -------------------------------------- | ---------------------------------------------------------------------- |
| 0      | Conv1D 32-64-128-128     | +3,1 [+2,2; +4,2]                      | DS-CNN 48×3: +1,6 [−0,0; +3,3]                                         |
| 1      | Conv1D 32-64-128-128-128 | +2,2 [+1,0; +3,3]                      | pooling global: −1,9 [−2,8; −1,0]                                      |
| 2      | a mesma, destilada       | +2,1 [+0,1; +4,4]                      | a outra finalista (ver o log)                                          |
| 3      | nenhuma (ótimo local)    |                                        | DS-CNN destilada: −2,1 [−4,0; −0,2]; pooling global: −0,4 [−1,4; +0,5] |

Na triagem, destilação e SpecAugment pioraram a CNN de 3 e de 4 blocos; BatchNorm, kernel 5 e mais largura
não ajudaram. A DS-CNN acerta mais a categoria por janela (47% a 49%), mas quase não detecta `grito`.

### Resultado

| Modelo                                     | MACs   | Pesos int8 | Arena int8 | Sensibilidade (validação) | Acerto por janela |
| ------------------------------------------ | ------ | ---------- | ---------- | ------------------------- | ----------------- |
| CNN da placa (32-64-128)                   | 1,28 M | 56 KB      | 6,75 KB    | 9,8%                      | 41,5%             |
| **5 blocos destilada** (32-64-128-128-128) | 2,14 M | 136 KB     | 6,75 KB    | **17,2%**                 | **46,5%**         |

Teste, aberto uma vez, com os limiares congelados na validação e as duas redes treinadas no treino inteiro:

| Semente | 5 blocos destilada | CNN da placa | Diferença (IC95)      | Falsos alertas/h | Acerto por janela |
| ------- | ------------------ | ------------ | --------------------- | ---------------- | ----------------- |
| 7       | 14,4%              | 9,9%         | +4,5 [+1,6; +7,5]     | 1,44 e 2,09      | 45,7% e 40,9%     |
| 11      | 11,5%              | 10,0%        | +1,5 [−1,2; +4,4]     | 1,95 e 1,23      | 45,9% e 41,3%     |
| 13      | 11,7%              | 10,6%        | +1,1 [−1,6; +3,7]     | 0,94 e 2,31      | 45,8% e 39,7%     |
| 17      | 11,1%              | 11,5%        | −0,4 [−2,9; +2,2]     | 1,16 e 1,23      | 45,5% e 40,8%     |
| 19      | 13,5%              | 6,7%         | +6,7 [+4,0; +9,8]     | 1,23 e 1,08      | 45,5% e 40,6%     |
| Média   | **12,4%**          | 9,8%         | **+2,7 [+0,9; +4,5]** | 1,34 e 1,59      | **45,7% e 40,7%** |

**A nova CNN passou no teste**, com menos falsos alertas por hora e cerca de 5 pontos a mais de acerto por
janela. A sensibilidade cai da validação (17,2%) para o teste (12,4%), como nos experimentos anteriores
(ver `sirene` em [docs/model-refinement](../../docs/model-refinement/README.md)): continua longe da meta de 85%.

O modelo de deploy é a semente 7 (`busca_e30/melhor_7.onnx`, entrada de 3.840 features MFE e saída com
softmax nas 15 classes, em ordem alfabética dos rótulos legados, com `resto`).

O firmware já aplica a mesma regra de alerta (`firmware/lib/elex_core/alert_rule.h`): média de até 3 janelas,
urgência 3 pelo `u3_threshold` (padrão 0,994, o limiar da semente 7 na validação) e `resto` nunca publicada.
Uma diferença continua: a placa classifica janelas de 975 ms sem sobreposição, e a medição usou passo de
500 ms. Com isso, a média de 3 janelas cobre cerca de 2,9 s em vez de 1,5 s, e há metade das janelas por
hora, o que tende a reduzir os falsos alertas por hora. Ajuste o `u3_threshold` pelo comando, se preciso.

Antes de gravar, falta:

- **Latência:** com 1,7 vez os MACs, o `nn_ms` deve subir na mesma proporção. Medir no heartbeat.
- **Edge Impulse:** o bloco customizado em [training/ei_block](../ei_block/README.md) leva o ONNX para a
  biblioteca exportada, atrás do bloco MFE atual, com quantização int8 calibrada no treino.
  `check_int8.py` compara o int8 com o float no teste, no limiar congelado.
