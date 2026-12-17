"""CHANGELOG.md e o script que o workflow de release usa para conferir e montar as notas."""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SCRIPT = RAIZ / "scripts" / "changelog-section.sh"
CHANGELOG = (RAIZ / "CHANGELOG.md").read_text(encoding="utf-8")

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="sem bash")


def secao(tag: str, arquivo: Path | None = None) -> subprocess.CompletedProcess:
    argumentos = ["bash", str(SCRIPT), tag] + ([str(arquivo)] if arquivo else [])
    return subprocess.run(argumentos, cwd=RAIZ, capture_output=True, text=True, check=False)  # noqa: S603


def test_toda_versao_do_changelog_tem_texto_e_link():
    versoes = re.findall(r"^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$", CHANGELOG, re.M)
    assert versoes, "nenhuma versão no CHANGELOG.md"
    for versao in versoes:
        resultado = secao(f"v{versao}")
        assert resultado.returncode == 0, resultado.stderr
        assert resultado.stdout.strip()
        assert re.search(rf"^\[{re.escape(versao)}\]: https://", CHANGELOG, re.M), f"falta o link de {versao}"


def test_versoes_em_ordem_decrescente():
    versoes = [tuple(map(int, v.split("."))) for v in re.findall(r"^## \[(\d+\.\d+\.\d+)\]", CHANGELOG, re.M)]
    assert versoes == sorted(versoes, reverse=True)


def test_secao_para_na_proxima_versao(tmp_path):
    arquivo = tmp_path / "CHANGELOG.md"
    arquivo.write_text(
        "# Changelog\n\n## [2.0.0] - 2026-01-02\n\n### Adicionado\n\n- novo\n\n"
        "## [1.0.0] - 2026-01-01\n\n- velho\n\n[2.0.0]: https://x\n",
        encoding="utf-8",
    )
    resultado = secao("v2.0.0", arquivo)
    assert resultado.returncode == 0
    assert resultado.stdout == "### Adicionado\n\n- novo\n"
    assert secao("v1.0.0", arquivo).stdout.strip() == "- velho"


def test_release_sem_secao_ou_tag_invalida_falha(tmp_path):
    arquivo = tmp_path / "CHANGELOG.md"
    arquivo.write_text("# Changelog\n\n## [1.0.0] - 2026-01-01\n\n\n## [0.9.0] - 2025-12-01\n\n- x\n", encoding="utf-8")
    assert secao("v3.0.0", arquivo).returncode == 1
    assert secao("v1.0.0", arquivo).returncode == 1  # seção vazia
    assert secao("release-final", arquivo).returncode == 1


def test_workflow_de_release_exige_o_changelog():
    workflow = (RAIZ / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert "scripts/changelog-section.sh" in workflow
    assert re.search(r"installers:\n(?:.*\n)*?\s+needs: changelog", workflow)


def test_versao_do_projeto_e_a_da_ultima_release():
    """pyproject.toml e package.json acompanham a última versão do CHANGELOG."""
    ultima = re.search(r"^## \[(\d+\.\d+\.\d+)\]", CHANGELOG, re.M).group(1)
    pyproject = (RAIZ / "pyproject.toml").read_text(encoding="utf-8")
    assert re.search(r'^version = "([^"]+)"', pyproject, re.M).group(1) == ultima
    pacote = json.loads((RAIZ / "package.json").read_text(encoding="utf-8"))
    assert pacote["version"] == ultima


# ── scripts/bump-version.sh ──────────────────────────────────────────────────

BUMP = RAIZ / "scripts" / "bump-version.sh"


def bump(pasta: Path, *argumentos: str) -> subprocess.CompletedProcess:
    ambiente = os.environ | {"BUMP_ROOT": str(pasta), "BUMP_SKIP_LOCK": "1"}
    return subprocess.run(  # noqa: S603
        [shutil.which("bash"), str(BUMP), *argumentos],
        cwd=pasta,
        capture_output=True,
        text=True,
        check=False,
        env=ambiente,
    )


@pytest.fixture
def projeto(tmp_path):
    for nome in ("CHANGELOG.md", "pyproject.toml", "package.json"):
        shutil.copy(RAIZ / nome, tmp_path / nome)
    return tmp_path


def test_bump_move_nao_lancado_e_atualiza_as_versoes(projeto):
    antes = (projeto / "CHANGELOG.md").read_text(encoding="utf-8")
    pendente = antes.split("## [Não lançado]\n", 1)[1].split("\n## [", 1)[0].strip()
    atual = re.search(r'^version = "([^"]+)"', (projeto / "pyproject.toml").read_text(encoding="utf-8"), re.M).group(1)
    maior, menor, _ = map(int, atual.split("."))
    nova = f"{maior}.{menor + 1}.0"

    resultado = bump(projeto, nova, "2030-01-02")
    assert resultado.returncode == 0, resultado.stderr

    changelog = (projeto / "CHANGELOG.md").read_text(encoding="utf-8")
    assert f"## [Não lançado]\n\n## [{nova}] - 2030-01-02\n" in changelog
    assert secao(f"v{nova}", projeto / "CHANGELOG.md").stdout.strip() == pendente
    assert f"[Não lançado]: https://github.com/Chan-28/ELEX20/compare/v{nova}...HEAD" in changelog
    assert f"[{nova}]: https://github.com/Chan-28/ELEX20/compare/v{atual}...v{nova}" in changelog
    assert f'version = "{nova}"' in (projeto / "pyproject.toml").read_text(encoding="utf-8")
    assert json.loads((projeto / "package.json").read_text(encoding="utf-8"))["version"] == nova


def test_bump_recusa_versao_menor_ou_repetida(projeto):
    atual = re.search(r'^version = "([^"]+)"', (projeto / "pyproject.toml").read_text(encoding="utf-8"), re.M).group(1)
    for versao in (atual, "0.0.1", "v9.0.0", "9.0"):
        assert bump(projeto, versao).returncode == 1, versao
    assert (projeto / "CHANGELOG.md").read_text(encoding="utf-8") == CHANGELOG


def test_bump_recusa_nao_lancado_vazio(projeto):
    arquivo = projeto / "CHANGELOG.md"
    arquivo.write_text(
        "# Changelog\n\n## [Não lançado]\n\n### Adicionado\n\n## [1.0.0] - 2026-01-01\n\n- x\n\n"
        "[Não lançado]: https://github.com/Chan-28/ELEX20/compare/v1.0.0...HEAD\n",
        encoding="utf-8",
    )
    resultado = bump(projeto, "99.0.0")
    assert resultado.returncode == 1
    assert "vazia" in resultado.stderr
