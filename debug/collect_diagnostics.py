"""Junta num arquivo o que ajuda a achar um problema de longe: versão, sistema, Docker,
estado e logs recentes dos containers e a saúde dos sensores.

    uv run python debug/collect_diagnostics.py                # logs: últimas 200 linhas
    uv run python debug/collect_diagnostics.py --tail 500 --hours 72 --output diag.txt

Anexe o arquivo a uma issue. Senhas, tokens e e-mails do .env e do firmware/.env são
trocados por [REDACTED], assim como senhas em URLs e em "password=...". Mesmo assim,
leia o arquivo antes de publicar: um log pode trazer algo que o filtro não conhece.

Fala com o Docker da stack (DOCKER_HOST do .envrc), como os outros scripts de debug.
"""

from __future__ import annotations

import argparse
import platform
import re
import subprocess  # noqa: S404 (o diagnóstico existe para chamar git e docker)
import sys
import time
from collections.abc import Callable
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
OCULTO = "[REDACTED]"
TAMANHO_MINIMO_SEGREDO = 4  # valores curtos (portas, "1") não são escondidos: casariam com tudo

# Variáveis do .env cujo valor nunca vai para o arquivo
CHAVE_SECRETA = re.compile(r"PASS|PASSWORD|TOKEN|SECRET|KEY|USER|IDENTITY|EMAIL", re.IGNORECASE)
# Valores secretos que aparecem nos logs sem vir do .env
PADROES = [
    (
        re.compile(r"(?i)\b(password|passwd|pass|token|secret|api[_-]?key)(\s*[=:]\s*)(\"[^\"]*\"|'[^']*'|\S+)"),
        rf"\1\2{OCULTO}",
    ),
    (re.compile(r"(?i)\b(authorization:\s*(?:bearer|basic)\s+)\S+"), rf"\1{OCULTO}"),
    (re.compile(r"://[^\s:/@]+:[^\s@/]+@"), f"://{OCULTO}@"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), OCULTO),
]

Executor = Callable[[list[str], int], str]


def _ler_linhas(arquivo: Path) -> list[str]:
    """Linhas do arquivo, ou nenhuma se ele não existir ou não puder ser lido."""
    try:
        return arquivo.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []


def _atribuicao(linha: str) -> tuple[str, str] | None:
    """Chave e valor de uma linha CHAVE=valor do .env; None para comentário ou linha vazia."""
    linha = linha.strip()
    if linha.startswith("#") or "=" not in linha:
        return None
    chave, valor = linha.removeprefix("export ").split("=", 1)
    return chave, valor.strip().strip("'\"")


def _eh_segredo(chave: str, valor: str) -> bool:
    return bool(CHAVE_SECRETA.search(chave)) and len(valor) >= TAMANHO_MINIMO_SEGREDO


def segredos_do_env(*arquivos: Path) -> set[str]:
    """Valores das variáveis secretas nos arquivos .env que existirem."""
    pares = (_atribuicao(linha) for arquivo in arquivos for linha in _ler_linhas(arquivo))
    return {par[1] for par in pares if par and _eh_segredo(*par)}


def ocultar(texto: str, segredos: set[str]) -> str:
    """Troca os segredos conhecidos e os padrões de senha por [REDACTED]."""
    for segredo in sorted(segredos, key=len, reverse=True):  # o mais longo antes: um pode conter outro
        texto = texto.replace(segredo, OCULTO)
    for padrao, troca in PADROES:
        texto = padrao.sub(troca, texto)
    return texto


def rodar(comando: list[str], timeout: int = 60) -> str:
    """Saída do comando (stdout e stderr); a falha vira texto, para o relatório seguir."""
    try:
        r = subprocess.run(  # noqa: S603
            comando, cwd=RAIZ, capture_output=True, text=True, timeout=timeout, check=False
        )  # fmt: skip
    except (OSError, subprocess.SubprocessError) as erro:
        return f"(falhou: {erro})"
    saida = (r.stdout + r.stderr).strip()
    return saida if r.returncode == 0 else f"(código {r.returncode})\n{saida}"


def servicos(executar: Executor) -> list[str]:
    saida = executar(["docker", "compose", "ps", "-a", "--services"], 60)
    if saida.startswith("("):
        return []
    return [s for s in saida.split() if re.fullmatch(r"[a-z0-9][a-z0-9_.-]*", s)]


def montar_relatorio(executar: Executor, tail: int, horas: int, agora: str) -> str:
    secoes: list[tuple[str, str]] = [
        ("Gerado em", agora),
        ("Versão do ELEX20", executar(["git", "describe", "--tags", "--always", "--dirty"], 30)),
        ("Sistema", f"{platform.platform()} ({platform.machine()}), Python {platform.python_version()}"),
        (
            "Docker",
            executar(["docker", "version", "--format", "{{.Server.Version}} ({{.Server.Os}}/{{.Server.Arch}})"], 30),
        ),
        ("Docker Compose", executar(["docker", "compose", "version", "--short"], 30)),
        ("Containers", executar(["docker", "compose", "ps", "-a"], 60)),
        (
            f"Saúde dos sensores (últimas {horas} h)",
            executar([sys.executable, str(RAIZ / "debug" / "sensor_health.py"), "--hours", str(horas)], 120),
        ),
    ]
    for servico in servicos(executar):
        logs = executar(["docker", "compose", "logs", "--no-color", "--timestamps", "--tail", str(tail), servico], 120)
        secoes.append((f"Logs: {servico} (últimas {tail} linhas)", logs))
    partes = ["# Diagnóstico do ELEX20", ""]
    for titulo, conteudo in secoes:
        partes += [f"## {titulo}", "", conteudo or "(vazio)", ""]
    return "\n".join(partes)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Relatório de diagnóstico do ELEX20 para anexar a uma issue.")
    parser.add_argument("--tail", type=int, default=200, help="linhas de log por container (10 a 5000)")
    parser.add_argument("--hours", type=int, default=24, help="janela da saúde dos sensores, em horas (1 a 720)")
    parser.add_argument("--output", type=Path, help="arquivo de saída (padrão: elex20-diagnostics-<data>.txt)")
    args = parser.parse_args(argv)
    if not 10 <= args.tail <= 5000:
        parser.error("--tail vai de 10 a 5000")
    if not 1 <= args.hours <= 720:
        parser.error("--hours vai de 1 a 720")

    agora = time.strftime("%Y-%m-%d %H:%M:%S %z")
    saida = args.output or Path(f"elex20-diagnostics-{time.strftime('%Y%m%d-%H%M%S')}.txt")
    segredos = segredos_do_env(RAIZ / ".env", RAIZ / "firmware" / ".env")
    relatorio = ocultar(montar_relatorio(rodar, args.tail, args.hours, agora), segredos)
    saida.write_text(relatorio, encoding="utf-8")
    print(f"Diagnóstico salvo em {saida}.")
    print("Leia o arquivo antes de anexar a uma issue: um log pode trazer algo que o filtro não conhece.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
