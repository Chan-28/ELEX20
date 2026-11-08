"""Destilação: a CNN embarcada (MFE, 1,4 M MACs) aprende a imitar o YAMNet + MLP.

Professor: MLP 256 sobre os embeddings int8 do YAMNet, com 15 saídas (14 categorias e "resto").
Alunas: a mesma CNN do Edge Impulse (Conv1D 32-64-128 sobre 96 x 40 MFE), com 15 saídas.
  - dura: entropia cruzada com os rótulos;
  - destilada: metade rótulos, metade as probabilidades do professor (temperatura 2).

Protocolo fixado antes de ver resultados, igual ao de docs/model-refinement:
  - validação cruzada GroupKFold de 5 dobras por autor, sementes 7 e 11;
  - alerta = máximo da urgência 3 na média causal de 3 janelas, rajada conta 1 falso alerta;
  - comparação na sensibilidade a ~2 falsos alertas/h, bootstrap pareado por autor;
  - a destilada só avança se o IC95 da diferença ficar acima de zero nas duas sementes;
  - o teste é aberto uma vez (--test), com os limiares congelados na validação cruzada.

Uso: python training/distill/distill.py --v3 <dados/v3> [--test]
Precisa de torch com GPU, scikit-learn e numpy; os dados vêm de extract_mfe.py.
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from sklearn.model_selection import GroupKFold
from torch import nn

ESCALA, ZERO = 0.022328350692987442, -128  # quantização do embedding no yamnet.tflite
U3 = ["alarme", "buzina", "grito", "sirene", "tiro_explosao"]
RESTO = "resto"
JANELA_S, PASSO_S = 0.975, 0.5
SEMENTES = (7, 11)
ALFA, TEMP = 0.5, 2.0
EPOCAS_PROF, EPOCAS_ALUNA, LOTE = 12, 30, 256
DEV = torch.device("cuda" if torch.cuda.is_available() else "cpu")


# ── Dados ─────────────────────────────────────────────────────────────────────


def carrega(v3: Path, part: str) -> dict:
    """Janelas de categorias e negativos de uma partição, com clipes numerados em sequência."""
    a, b = np.load(v3 / f"{part}.npz"), np.load(v3 / f"neg_{part}.npz")
    n1 = len(a["rotulo"])
    rotulo = np.r_[a["rotulo"], np.full(len(b["grupo"]), RESTO)]
    clipe = np.r_[a["clipe"], b["clipe"] + n1]
    return {
        # listas de memmaps: cada pedaço vai direto para a GPU, sem cópia inteira na RAM
        "emb": [np.load(v3 / f"{n}_X.npy", mmap_mode="r") for n in (part, f"neg_{part}")],
        "mfe": [np.load(v3 / f"{n}_mfe.npy", mmap_mode="r") for n in (part, f"neg_{part}")],
        "ei": np.concatenate([np.load(v3 / f"{n}_ei.npy") for n in (part, f"neg_{part}")]).astype(np.float64),
        "clipe": clipe,
        "rotulo_clipe": rotulo,
        "grupo_clipe": np.r_[a["grupo"], b["grupo"]],
    }


# ── Métricas (iguais às de comparacao-yamnet/comum.py) ───────────────────────


def media3(p: np.ndarray, clipe: np.ndarray) -> np.ndarray:
    """Média causal de até 3 janelas, sem cruzar a fronteira do clipe."""
    ini = np.r_[0, np.flatnonzero(np.diff(clipe)) + 1]
    primeira = np.repeat(ini, np.diff(np.r_[ini, len(clipe)]))
    acum = np.vstack([np.zeros((1, p.shape[1])), np.cumsum(p, axis=0)])
    i = np.arange(len(clipe))
    de = np.maximum(primeira, i - 2)
    return (acum[i + 1] - acum[de]) / (i + 1 - de)[:, None]


def alertas(s: np.ndarray, clipe: np.ndarray, n_clipes: int, limiar: float):
    acima = s >= limiar
    disparou = np.zeros(n_clipes, bool)
    disparou[clipe[acima]] = True
    novo = acima.copy()
    novo[1:] &= ~(acima[:-1] & (clipe[1:] == clipe[:-1]))
    return disparou, novo


def horas_neg(clipe: np.ndarray, u3: np.ndarray) -> float:
    n = np.bincount(clipe, minlength=len(u3))
    return ((JANELA_S + (n - 1) * PASSO_S)[~u3 & (n > 0)]).sum() / 3600


def limiar_2h(s: np.ndarray, clipe: np.ndarray, u3: np.ndarray, meta: float = 2.0) -> tuple[float, float, float]:
    """Limiar de maior sensibilidade com até `meta` falsos alertas/h: (limiar, sens, fa/h)."""
    h = horas_neg(clipe, u3)
    neg = ~u3[clipe]
    grade = np.unique(np.quantile(s[neg], 1 - np.logspace(-4.5, -0.3, 160), method="higher"))
    melhor = (1.0, 0.0, 0.0)
    for lim in grade:
        d, novo = alertas(s, clipe, len(u3), lim)
        sens, fa = d[u3].mean(), (novo & neg).sum() / h
        if fa <= meta and sens > melhor[1]:
            melhor = (float(lim), float(sens), float(fa))
    return melhor


def escore(p: np.ndarray, clipe: np.ndarray, classes: list[str]) -> np.ndarray:
    return media3(p, clipe)[:, [classes.index(c) for c in U3]].max(1)


# ── Modelos ───────────────────────────────────────────────────────────────────


class Professor(nn.Module):
    def __init__(self, n: int):
        super().__init__()
        self.rede = nn.Sequential(nn.Dropout(0.3), nn.Linear(1024, 256), nn.ReLU(), nn.Dropout(0.3), nn.Linear(256, n))

    def forward(self, x):
        return self.rede(x)


class Aluna(nn.Module):
    """A mesma CNN do Edge Impulse embarcada hoje: 96 x 40 MFE, Conv1D 32-64-128, 1.536 -> saídas."""

    def __init__(self, n: int):
        super().__init__()
        camadas, ent = [], 40
        for c in (32, 64, 128):
            camadas += [nn.Conv1d(ent, c, 3, padding=1), nn.ReLU(), nn.MaxPool1d(2)]
            ent = c
        self.conv = nn.Sequential(*camadas)
        self.sai = nn.Sequential(nn.Flatten(), nn.Dropout(0.25), nn.Linear(128 * 12, n))

    def forward(self, x):  # x: lote x 3840, na ordem do Edge Impulse (96 quadros x 40 filtros)
        return self.sai(self.conv(x.view(-1, 96, 40).transpose(1, 2)))


def x_prof(emb_gpu: torch.Tensor, idx: torch.Tensor, media: torch.Tensor, desvio: torch.Tensor) -> torch.Tensor:
    return ((emb_gpu[idx].float() - ZERO) * ESCALA - media) / desvio


def x_aluna(mfe_gpu: torch.Tensor, idx: torch.Tensor) -> torch.Tensor:
    return mfe_gpu[idx].float() / 256


def treina(modelo, entrada, idx_tr: np.ndarray, y: torch.Tensor, n: int, epocas: int, sem: int, alvo=None):
    """Treino por janela com peso por classe; `alvo` (probabilidades do professor) ativa a destilação."""
    torch.manual_seed(sem)
    gen = torch.Generator(device=DEV).manual_seed(sem)
    tr = torch.from_numpy(idx_tr).to(DEV)
    cont = torch.bincount(y[tr], minlength=n).float()
    peso = len(tr) / (n * cont.clamp(min=1))
    opt = torch.optim.AdamW(modelo.parameters(), lr=1e-3, weight_decay=1e-2)
    passos = len(tr) // LOTE
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=epocas * passos)
    for _ in range(epocas):
        modelo.train()
        ordem = tr[torch.randperm(len(tr), device=DEV, generator=gen)]
        for k in range(passos):
            b = ordem[k * LOTE : (k + 1) * LOTE]
            logit = modelo(entrada(b))
            perda = nn.functional.cross_entropy(logit, y[b], weight=peso)
            if alvo is not None:
                kl = nn.functional.kl_div(nn.functional.log_softmax(logit / TEMP, -1), alvo[b], reduction="none").sum(
                    -1
                )
                perda = ALFA * perda + (1 - ALFA) * TEMP**2 * (kl * peso[y[b]]).mean()
            opt.zero_grad()
            perda.backward()
            opt.step()
            sch.step()
    return modelo.eval()


@torch.no_grad()
def preve(modelo, entrada, idx: np.ndarray, temp: float = 1.0) -> torch.Tensor:
    saida = []
    for k in range(0, len(idx), 8192):
        b = torch.from_numpy(idx[k : k + 8192]).to(DEV)
        saida.append(torch.softmax(modelo(entrada(b)).double() / temp, -1))
    return torch.cat(saida)


def rodada(gpu: dict, y: torch.Tensor, classes: list[str], tr: np.ndarray, aval: np.ndarray, sem: int):
    """Treina professor e as duas alunas em `tr` e devolve as probabilidades em `aval`."""
    n = len(classes)
    amostra = torch.from_numpy(np.random.default_rng(0).choice(tr, min(len(tr), 200_000), replace=False)).to(DEV)
    e = (gpu["emb"][amostra].float() - ZERO) * ESCALA
    media, desvio = e.mean(0), e.std(0) + 1e-6

    def ep(b):
        return x_prof(gpu["emb"], b, media, desvio)

    def ea(b):
        return x_aluna(gpu["mfe"], b)

    prof = treina(Professor(n).to(DEV), ep, tr, y, n, EPOCAS_PROF, sem)
    alvo = torch.zeros(len(y), n, device=DEV)
    alvo[torch.from_numpy(tr).to(DEV)] = preve(prof, ep, tr, TEMP).float()
    dura = treina(Aluna(n).to(DEV), ea, tr, y, n, EPOCAS_ALUNA, sem)
    dest = treina(Aluna(n).to(DEV), ea, tr, y, n, EPOCAS_ALUNA, sem, alvo)
    saida = {
        nome: preve(m, f, aval).cpu().numpy()
        for nome, m, f in (("professor", prof, ep), ("dura", dura, ea), ("destilada", dest, ea))
    }
    return saida, dest


# ── Principal ─────────────────────────────────────────────────────────────────


def prepara(d: dict, classes: list[str]):
    y_clipe = np.searchsorted(classes, d["rotulo_clipe"])
    y = torch.from_numpy(y_clipe[d["clipe"]]).to(DEV)
    gpu = {k: torch.cat([torch.from_numpy(np.asarray(m)).to(DEV) for m in d[k]]) for k in ("emb", "mfe")}
    return y, gpu


def resumo(p: np.ndarray, d: dict, classes: list[str], lim: float | None = None) -> dict:
    """Sensibilidade e falsos alertas; com `lim`, usa o limiar dado (congelado)."""
    u3 = np.isin(d["rotulo_clipe"], U3)
    s = escore(p, d["clipe"], classes)
    if lim is None:
        lim, _, _ = limiar_2h(s, d["clipe"], u3)
    disp, novo = alertas(s, d["clipe"], len(u3), lim)
    novo &= ~u3[d["clipe"]]
    pos = ~np.isin(d["rotulo_clipe"][d["clipe"]], [RESTO])
    cat = [c for c in classes if c != RESTO]
    pc = p[:, [classes.index(c) for c in cat]].argmax(1)
    acerto = (np.array(cat)[pc] == d["rotulo_clipe"][d["clipe"]])[pos].mean()
    return {
        "limiar": lim,
        "sens": float(disp[u3].mean()),
        "fa_h": float(novo.sum() / horas_neg(d["clipe"], u3)),
        "acerto_janela": float(acerto),
        "disparou": disp,
        "por_classe": {c: round(float(disp[d["rotulo_clipe"] == c].mean()), 3) for c in U3},
    }


def bootstrap(a: dict, b: dict, d: dict) -> list[float]:
    """IC95 da diferença de sensibilidade (a - b), reamostrando autores."""
    u3 = np.isin(d["rotulo_clipe"], U3)
    _, gid = np.unique(d["grupo_clipe"], return_inverse=True)
    ng = gid.max() + 1
    n_g = np.bincount(gid[u3], minlength=ng).astype(float)
    pesos = np.random.default_rng(7).multinomial(ng, np.full(ng, 1 / ng), size=5000).astype(float)
    ta = np.bincount(gid[u3 & a["disparou"]], minlength=ng)
    tb = np.bincount(gid[u3 & b["disparou"]], minlength=ng)
    dif = (pesos @ ta - pesos @ tb) / (pesos @ n_g)
    return [round(float(x), 3) for x in (dif.mean(), *np.percentile(dif, [2.5, 97.5]))]


def limpa(r: dict) -> dict:
    return {k: v for k, v in r.items() if k != "disparou"}


def validacao(v3: Path) -> None:
    d = carrega(v3, "train")
    classes = sorted(set(d["rotulo_clipe"]))
    y, gpu = prepara(d, classes)
    jan = np.arange(len(d["clipe"]))
    dobras = list(GroupKFold(5).split(jan, groups=d["grupo_clipe"][d["clipe"]]))
    saida = {}
    for sem in SEMENTES:
        p = {n: np.zeros((len(jan), len(classes))) for n in ("professor", "dura", "destilada")}
        for k, (tr, va) in enumerate(dobras):
            t0 = time.time()
            r, _ = rodada(gpu, y, classes, tr, va, sem)
            for n in p:
                p[n][va] = r[n]
            print(f"semente {sem} dobra {k}: {time.time() - t0:.0f} s", flush=True)
        res = {n: resumo(p[n], d, classes) for n in p}
        res["destilada - dura"] = bootstrap(res["destilada"], res["dura"], d)
        saida[sem] = {n: (limpa(v) if isinstance(v, dict) else v) for n, v in res.items()}
        print(json.dumps(saida[sem], ensure_ascii=False, indent=1), flush=True)
    (v3 / "distill_cv.json").write_text(json.dumps(saida, ensure_ascii=False, indent=1))


def teste(v3: Path) -> None:
    """Medição única: treina em todo o treino e aplica os limiares congelados da validação cruzada."""
    cv = json.loads((v3 / "distill_cv.json").read_text())
    d, t = carrega(v3, "train"), carrega(v3, "test")
    classes = sorted(set(d["rotulo_clipe"]))
    n_tr = len(d["clipe"])
    junto = {
        "emb": d["emb"] + t["emb"],
        "mfe": d["mfe"] + t["mfe"],
        "clipe": np.r_[d["clipe"], t["clipe"] + d["clipe"].max() + 1],
        "rotulo_clipe": np.r_[d["rotulo_clipe"], t["rotulo_clipe"]],
    }
    y, gpu = prepara(junto, classes)  # o rótulo do teste nunca entra no treino: só os índices de treino
    tr, te = np.arange(n_tr), np.arange(n_tr, len(junto["clipe"]))
    saida = {}
    for sem in SEMENTES:
        r, dest = rodada(gpu, y, classes, tr, te, sem)
        res = {n: resumo(r[n], t, classes, cv[str(sem)][n]["limiar"]) for n in r}
        res["destilada - dura"] = bootstrap(res["destilada"], res["dura"], t)
        saida[sem] = {n: (limpa(v) if isinstance(v, dict) else v) for n, v in res.items()}
        torch.save(dest.state_dict(), v3 / f"distill_student_{sem}.pt")
        print(json.dumps(saida[sem], ensure_ascii=False, indent=1), flush=True)
    # Modelo embarcado hoje (14 saídas, sem "resto"): limiar a ~2/h escolhido no treino, não no teste
    cat = [c for c in classes if c != RESTO]
    lim = resumo(d["ei"], d, cat)["limiar"]
    saida["embarcado_atual"] = limpa(resumo(t["ei"], t, cat, lim))
    print(json.dumps(saida["embarcado_atual"], ensure_ascii=False), flush=True)
    (v3 / "distill_test.json").write_text(json.dumps(saida, ensure_ascii=False, indent=1))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--v3", type=Path, required=True, help="pasta dados/v3 do comparacao-yamnet")
    ap.add_argument("--test", action="store_true", help="medição única no teste (depois da validação)")
    a = ap.parse_args()
    if a.test:
        teste(a.v3)
    else:
        validacao(a.v3)


if __name__ == "__main__":
    main()
