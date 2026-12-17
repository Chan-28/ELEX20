# Destilação YAMNet → CNN embarcada

A CNN que roda no ESP32-S3 (MFE de 96 × 40, Conv1D 32-64-128, cerca de 1,3 M MACs) aprende a imitar o
YAMNet + MLP, que é melhor, mas custa 69,2 M MACs e não roda em tempo real na placa. O custo na placa
não muda: a aluna tem a mesma arquitetura da CNN atual.

## Arquivos

| Arquivo                | Papel                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `ei_features.cpp`      | Usa o SDK exportado do Edge Impulse para calcular, no computador, o mesmo MFE da placa e a saída do modelo atual. |
| `build_ei_features.sh` | Compila `ei_features` para Linux a partir de `firmware/lib/ei-model/` (não versionado).                           |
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
fechar: o limite parece ser a CNN sobre MFE, não a forma de treiná-la.
