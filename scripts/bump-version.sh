#!/usr/bin/env bash
# Prepara uma release: move o que está em "[Não lançado]" no CHANGELOG.md para a seção
# da nova versão, atualiza os links do fim do arquivo e a versão no pyproject.toml, no
# package.json e no uv.lock. Não cria commit nem tag: confira o diff e siga o AGENTS.md.
#
#   bash scripts/bump-version.sh 1.4.0              # data de hoje
#   bash scripts/bump-version.sh 1.4.0 2026-12-20
#
# BUMP_ROOT troca a pasta do projeto (usado nos testes) e BUMP_SKIP_LOCK=1 pula o uv lock.
set -euo pipefail

versao="${1:-}"
data="${2:-$(date +%Y-%m-%d)}"
raiz="${BUMP_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"

erro() {
  echo "erro: $*" >&2
  exit 1
}

[[ "$versao" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || erro "uso: $0 X.Y.Z [AAAA-MM-DD]"
[[ "$data" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || erro "data fora do formato AAAA-MM-DD: $data"

changelog="$raiz/CHANGELOG.md"
pyproject="$raiz/pyproject.toml"
package="$raiz/package.json"
for f in "$changelog" "$pyproject" "$package"; do
  [ -f "$f" ] || erro "arquivo não encontrado: $f"
done

atual=$(sed -n 's/^version = "\([^"]*\)"$/\1/p' "$pyproject" | head -n1)
[ -n "$atual" ] || erro "versão não encontrada no pyproject.toml"

# A nova versão precisa ser maior que a atual (sort -V compara X.Y.Z)
maior=$(printf '%s\n%s\n' "$atual" "$versao" | sort -V | tail -n1)
[ "$versao" != "$atual" ] && [ "$maior" = "$versao" ] || erro "$versao não é maior que a versão atual ($atual)"

grep -q "^## \[$versao\]" "$changelog" && erro "o CHANGELOG.md já tem a seção $versao"
grep -q '^## \[Não lançado\]$' "$changelog" || erro 'o CHANGELOG.md não tem a seção "## [Não lançado]"'

# Algo escrito em [Não lançado] além de títulos e linhas vazias
pendente=$(awk '
  /^## \[Não lançado\]$/ { dentro = 1; next }
  dentro && (/^## \[/ || /^\[[^]]+\]: /) { exit }
  dentro && NF && !/^### / { print }
' "$changelog")
[ -n "$pendente" ] || erro 'a seção "[Não lançado]" está vazia: escreva as mudanças antes da release'

repo=$(sed -n 's|^\[Não lançado\]: \(https://github.com/[^/]*/[^/]*\)/compare/.*$|\1|p' "$changelog")
[ -n "$repo" ] || erro 'link "[Não lançado]: .../compare/..." não encontrado no fim do CHANGELOG.md'

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
awk -v v="$versao" -v d="$data" -v atual="$atual" -v repo="$repo" '
  $0 == "## [Não lançado]" { print; print ""; print "## [" v "] - " d; next }
  index($0, "[Não lançado]: ") == 1 {
    print "[Não lançado]: " repo "/compare/v" v "...HEAD"
    print "[" v "]: " repo "/compare/v" atual "...v" v
    next
  }
  { print }
' "$changelog" > "$tmp"
cat "$tmp" > "$changelog"

# Só a primeira ocorrência de cada arquivo (awk em vez de sed -i: igual no Linux e no macOS)
troca_primeira() {
  local arquivo="$1" padrao="$2" novo="$3"
  awk -v p="$padrao" -v n="$novo" '!feito && $0 ~ p { sub(p, n); feito = 1 } { print }' "$arquivo" > "$tmp"
  cat "$tmp" > "$arquivo"
}
troca_primeira "$pyproject" '^version = "[^"]*"$' "version = \"$versao\""
troca_primeira "$package" '"version": "[^"]*"' "\"version\": \"$versao\""

if [ "${BUMP_SKIP_LOCK:-}" != "1" ]; then
  (cd "$raiz" && uv lock --quiet) || erro "uv lock falhou; rode-o à mão"
  echo "uv.lock atualizado."
fi

echo "Versão $atual -> $versao no CHANGELOG.md, no pyproject.toml e no package.json."
echo "Confira com git diff e siga os passos de release do AGENTS.md (commit, PR e a tag v$versao)."
