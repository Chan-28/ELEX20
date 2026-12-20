#!/usr/bin/env bash
# Roda um comando com novas tentativas e espera crescente entre elas.
# Usado no CI para baixar imagens: o Docker Hub às vezes recusa o pull anônimo
# por alguns minutos ("authentication required"), e uma falha passageira não
# deve derrubar a varredura inteira.
#   uso: scripts/retry.sh <comando> [args...]
#   RETRY_ATTEMPTS (padrão 5) e RETRY_DELAY (segundos, padrão 15) ajustam o laço.
set -uo pipefail

if [ "$#" -eq 0 ]; then
  echo "uso: $0 <comando> [args...]" >&2
  exit 2
fi

attempts="${RETRY_ATTEMPTS:-5}"
delay="${RETRY_DELAY:-15}"

for i in $(seq 1 "$attempts"); do
  "$@" && exit 0
  status=$?
  if [ "$i" -lt "$attempts" ]; then
    echo "::warning ::tentativa $i de $attempts falhou (código $status): $*; nova tentativa em ${delay}s" >&2
    sleep "$delay"
    delay=$((delay * 2))
  fi
done

echo "::error ::falhou depois de $attempts tentativas: $*" >&2
exit "$status"
