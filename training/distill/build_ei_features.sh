#!/usr/bin/env bash
# Compila ei_features para Linux a partir da biblioteca exportada pelo Edge Impulse.
# Uso: bash training/distill/build_ei_features.sh [pasta src da biblioteca] [saída]
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$AQUI/../../firmware/lib/ei-model/ELEX20_Categorias_inferencing/src}"
OUT="${2:-$AQUI/build/ei_features}"
OBJ="$(dirname "$OUT")/obj"
mkdir -p "$OBJ"
DEFS=(-DEI_PORTING_ARDUINO=0 -DEI_PORTING_ESPRESSIF=0 -DEI_PORTING_POSIX=1 -DEIDSP_USE_CMSIS_DSP=0
      -DEI_CLASSIFIER_TFLITE_ENABLE_CMSIS_NN=0 -DEI_CLASSIFIER_TFLITE_ENABLE_ESP_NN=0 -DTF_LITE_DISABLE_X86_NEON
      -DEIDSP_QUANTIZE_FILTERBANK=0 -DNDEBUG)
INC=(-I"$SRC" -I"$SRC/edge-impulse-sdk" -I"$SRC/edge-impulse-sdk/third_party/flatbuffers/include"
     -I"$SRC/edge-impulse-sdk/third_party/gemmlowp" -I"$SRC/edge-impulse-sdk/third_party/ruy")
mapfile -t FONTES < <(cd "$SRC" && find edge-impulse-sdk/tensorflow edge-impulse-sdk/dsp tflite-model \
    \( -name '*.cpp' -o -name '*.cc' -o -name '*.c' \) -not -path '*/porting/*' | sort)
objs=()
for f in "${FONTES[@]}"; do
  o="$OBJ/$(echo "$f" | tr '/' '_').o"
  objs+=("$o")
  [ "$o" -nt "$SRC/$f" ] && continue
  case "$f" in
    *.c) gcc -O2 "${DEFS[@]}" "${INC[@]}" -c "$SRC/$f" -o "$o" & ;;
    *) g++ -O2 -std=c++17 "${DEFS[@]}" "${INC[@]}" -c "$SRC/$f" -o "$o" & ;;
  esac
  # no máximo 3 compilações ao mesmo tempo
  while [ "$(jobs -rp | wc -l)" -ge 3 ]; do wait -n; done
done
wait
g++ -O2 -std=c++17 "${DEFS[@]}" "${INC[@]}" "$AQUI/ei_features.cpp" "${objs[@]}" -o "$OUT" -lm
echo "$OUT"
