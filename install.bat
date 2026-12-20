@echo off
rem Atalho para quem clonou o repositorio (Windows). Instala a biblioteca da interface em um
rem ambiente isolado; se nao conseguir, o instalador segue com perguntas em texto simples.
rem --update: antes de instalar, passa o clone para a ultima release (tag vX.Y.Z) do GitHub.
cd /d "%~dp0"
set "TEXTUAL=textual==8.2.8"
set "VENV=.installer-venv\Scripts\python.exe"

rem Tira o --update da lista; o resto vai para o instalador
set "UPDATE="
set "ARGS="
:args
if "%~1"=="" goto argsfim
if /i "%~1"=="--update" goto argupdate
set ARGS=%ARGS% %1
shift
goto args
:argupdate
set "UPDATE=1"
shift
goto args
:argsfim

if not defined UPDATE goto instalar
where git >nul 2>nul || goto semclone
git rev-parse --is-inside-work-tree >nul 2>nul || goto semclone
rem .env e firmware\.env ficam fora do Git e nao contam; arquivos do projeto alterados, sim
for /f %%s in ('git status --porcelain --untracked-files^=no') do goto alterado
git fetch --tags --quiet origin || goto semrede
set "LATEST="
for /f %%t in ('git tag --list "v[0-9]*" --sort^=-v:refname') do if not defined LATEST set "LATEST=%%t"
if not defined LATEST goto semtag
set "CURRENT="
for /f %%c in ('git describe --tags --exact-match 2^>nul') do set "CURRENT=%%c"
if "%CURRENT%"=="%LATEST%" (
  echo Already on the latest release, %LATEST%.
  goto instalar
)
rem O checkout troca este arquivo: o bloco abaixo e lido inteiro antes de rodar, e o
rem install.bat da versao nova assume dali em diante (sem call, nao volta para este).
(
  git -c advice.detachedHead=false checkout --quiet %LATEST% || goto fim
  echo Updated to %LATEST%. Your .env and firmware\.env were kept.
  "%~f0" %ARGS%
)

:instalar
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo Python 3 not found. Install it from https://www.python.org/downloads/ or use the executable from the Releases page.
  goto fim
)
if not exist "%VENV%" %PY% -m venv .installer-venv >nul 2>nul
if exist "%VENV%" (
  "%VENV%" -m pip install --quiet --disable-pip-version-check "%TEXTUAL%" >nul 2>nul && (
    "%VENV%" installer\elex_installer.py %ARGS%
    goto fim
  )
)
echo Could not set up the full-screen interface; using plain text prompts.
%PY% installer\elex_installer.py %ARGS%
goto fim

:semclone
echo --update only works in a git clone. Download the new version from the Releases page.
goto fim
:alterado
echo You changed project files (see git status). Commit or stash them before --update.
goto fim
:semrede
echo Could not reach GitHub to look for a new release.
goto fim
:semtag
echo No release tag found.
goto fim

:fim
pause
