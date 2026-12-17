#!/bin/sh
# Atalho para quem clonou o repositório (Linux e macOS). Instala a biblioteca da interface em um
# ambiente isolado; se não conseguir, o instalador segue com perguntas em texto simples.
# --update: antes de instalar, passa o clone para a última release (tag vX.Y.Z) do GitHub.
cd "$(dirname "$0")" || exit 1
TEXTUAL="textual==8.2.8"
VENV=.installer-venv

# Tira o --update da lista; o resto vai para o instalador
UPDATE=0
for arg do
  shift
  if [ "$arg" = "--update" ]; then UPDATE=1; else set -- "$@" "$arg"; fi
done

if [ "$UPDATE" = 1 ]; then
  if ! command -v git >/dev/null 2>&1 || ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "--update only works in a git clone. Download the new version from the Releases page." >&2
    exit 1
  fi
  # .env e firmware/.env ficam fora do Git e não contam; arquivos do projeto alterados, sim
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "You changed project files (see git status). Commit or stash them before --update." >&2
    exit 1
  fi
  if ! git fetch --tags --quiet origin; then
    echo "Could not reach GitHub to look for a new release." >&2
    exit 1
  fi
  LATEST=$(git tag --list 'v[0-9]*' --sort=-v:refname | head -n 1)
  if [ -z "$LATEST" ]; then
    echo "No release tag found." >&2
    exit 1
  fi
  if [ "$(git describe --tags --exact-match 2>/dev/null)" = "$LATEST" ]; then
    echo "Already on the latest release, $LATEST."
  else
    git -c advice.detachedHead=false checkout --quiet "$LATEST" || exit 1
    echo "Updated to $LATEST. Your .env and firmware/.env were kept."
    # Roda o install.sh da versão nova, que pode ter mudado
    exec sh ./install.sh "$@"
  fi
fi

for py in python3 python; do
  command -v "$py" >/dev/null 2>&1 || continue
  if [ -x "$VENV/bin/python" ] || "$py" -m venv "$VENV" >/dev/null 2>&1; then
    if "$VENV/bin/python" -m pip install --quiet --disable-pip-version-check "$TEXTUAL" >/dev/null 2>&1; then
      exec "$VENV/bin/python" installer/elex_installer.py "$@"
    fi
  fi
  echo "Could not set up the full-screen interface; using plain text prompts." >&2
  exec "$py" installer/elex_installer.py "$@"
done
echo "Python 3 not found. Install it from https://www.python.org/downloads/ or use the executable from the Releases page." >&2
exit 1
