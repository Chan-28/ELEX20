"""Busca da melhor CNN embarcada dentro da folga da placa, em rodadas sucessivas.

Cada rodada parte da melhor configuração confirmada e testa vizinhas (mais largas, mais profundas,
outro kernel, outra cabeça, DS-CNN 2D, receitas de treino). Toda candidata precisa caber no
orçamento da placa (MACs, pesos int8 e arena de ativações int8) antes de ser treinada.

Protocolo (o mesmo de docs/model-refinement e de distill.py, fixado antes dos resultados):
  - triagem: dobra 0, semente 7; as 2 melhores pela sensibilidade a ~2 falsos alertas/h seguem;
  - confirmação: validação cruzada de 5 dobras por autor, sementes 7 e 11;
  - uma candidata só substitui a atual se o IC95 pareado (bootstrap por autor) da diferença de
    sensibilidade ficar acima de zero nas duas sementes;
  - a busca para quando uma rodada não promove ninguém (ótimo local) ou acaba o --rodadas;
  - o teste é aberto uma vez (--test), com os limiares congelados na validação cruzada.

Uso:
  python training/distill/search.py --v3 <dados/v3> [--rodadas 6] [--max-mmacs 4]
  python training/distill/search.py --v3 <dados/v3> --test   # mede a melhor e exporta ONNX
Resultados e cache em <v3>/busca/ (o loop retoma de onde parou).
"""

import argparse
import hashlib
import json
import time
from pathlib import Path

import distill as base
import numpy as np
import torch
from sklearn.model_selection import GroupKFold
from torch import nn

N_QUADROS, N_FILTROS = 96, 40
LOTE = 256
DEV = base.DEV  # GPU (CUDA) se houver; senão CPU
# Sementes e critério de promoção; main() pode trocar (etapa 2: --sementes 7 11 13 17 19 --criterio media)
SEMENTES = list(base.SEMENTES)
CRITERIO = "todas"

# ── Orçamento da placa ────────────────────────────────────────────────────────
# A CNN atual tem ~1,3 M MACs. Sem o nn_ms medido, o padrão admite até ~3x isso, mantendo a rede
# bem abaixo do passo de 500 ms (DSP, GCC-PHAT e rede dividem o mesmo loop). Pesos e arena em int8.
ORCAMENTO = {"mmacs": 4.0, "pesos_kb": 256.0, "arena_kb": 128.0}


# ── Modelos ───────────────────────────────────────────────────────────────────


class Conv1D(nn.Module):
    """Família da CNN do Edge Impulse: Conv1D sobre os 40 filtros, pooling 2 por bloco."""

    def __init__(self, cfg: dict, n: int):
        super().__init__()
        camadas, ent = [], N_FILTROS
        for c in cfg["canais"]:
            camadas += [nn.Conv1d(ent, c, cfg["k"], padding=cfg["k"] // 2)]
            if cfg.get("bn"):
                camadas += [nn.BatchNorm1d(c)]
            camadas += [nn.ReLU(), nn.MaxPool1d(2)]
            ent = c
        self.conv = nn.Sequential(*camadas)
        resto = N_QUADROS // 2 ** len(cfg["canais"])
        if cfg["cabeca"] == "gap":
            self.sai = nn.Sequential(nn.AdaptiveAvgPool1d(1), nn.Flatten(), nn.Dropout(0.25), nn.Linear(ent, n))
        else:
            self.sai = nn.Sequential(nn.Flatten(), nn.Dropout(0.25), nn.Linear(ent * resto, n))

    def forward(self, x):
        return self.sai(self.conv(x.view(-1, N_QUADROS, N_FILTROS).transpose(1, 2)))


class DSCNN(nn.Module):
    """DS-CNN 2D (estilo keyword spotting): conv de entrada com passo 2 e blocos depthwise + pointwise."""

    def __init__(self, cfg: dict, n: int):
        super().__init__()
        c = cfg["c"]
        camadas = [nn.Conv2d(1, c, 3, stride=2, padding=1), nn.BatchNorm2d(c), nn.ReLU()]
        for i in range(cfg["blocos"]):
            passo = 2 if i == 0 else 1
            camadas += [
                nn.Conv2d(c, c, 3, stride=passo, padding=1, groups=c),
                nn.BatchNorm2d(c),
                nn.ReLU(),
                nn.Conv2d(c, c, 1),
                nn.BatchNorm2d(c),
                nn.ReLU(),
            ]
        self.conv = nn.Sequential(*camadas)
        self.sai = nn.Sequential(nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.25), nn.Linear(c, n))

    def forward(self, x):
        return self.sai(self.conv(x.view(-1, 1, N_QUADROS, N_FILTROS)))


def cria(cfg: dict, n: int) -> nn.Module:
    return (Conv1D if cfg["tipo"] == "conv1d" else DSCNN)(cfg, n)


def custo(cfg: dict, n: int = 15) -> dict:
    """MACs, pesos e pico de ativações (int8, entrada + saída da camada mais cara) no formato da placa."""
    m = cria(cfg, n).eval()
    macs, pico = 0, N_QUADROS * N_FILTROS
    ganchos = []

    def mede(mod, ent, sai):
        nonlocal macs, pico
        e, s = ent[0], sai
        pico = max(pico, e[0].numel() + s[0].numel())
        if isinstance(mod, nn.Conv1d | nn.Conv2d):
            macs += s[0].numel() * (mod.in_channels // mod.groups) * int(np.prod(mod.kernel_size))
        elif isinstance(mod, nn.Linear):
            macs += mod.in_features * mod.out_features

    for mod in m.modules():
        if isinstance(
            mod, nn.Conv1d | nn.Conv2d | nn.Linear | nn.MaxPool1d | nn.AdaptiveAvgPool1d | nn.AdaptiveAvgPool2d
        ):
            ganchos.append(mod.register_forward_hook(mede))
    with torch.no_grad():
        m(torch.zeros(1, N_QUADROS * N_FILTROS))
    for g in ganchos:
        g.remove()
    # BatchNorm é fundido na conv ao exportar: não conta como peso
    bn = (nn.BatchNorm1d, nn.BatchNorm2d)
    pesos = sum(p.numel() for p in m.parameters())
    pesos -= sum(p.numel() for mod in m.modules() if isinstance(mod, bn) for p in mod.parameters())
    return {"mmacs": macs / 1e6, "pesos_kb": pesos / 1024, "arena_kb": pico / 1024}


def cabe(cfg: dict, orc: dict) -> bool:
    c = custo(cfg)
    return all(c[k] <= orc[k] for k in orc)


# ── Espaço de busca ───────────────────────────────────────────────────────────

INICIAL = {"tipo": "conv1d", "canais": [32, 64, 128], "k": 3, "bn": False, "cabeca": "flat", "receita": "dura"}
RECEITAS = ("dura", "destilada", "destilada+specaug", "dura+specaug")


def chave(cfg: dict) -> str:
    return hashlib.sha256(json.dumps(cfg, sort_keys=True).encode()).hexdigest()[:10]


def vizinhas(cfg: dict) -> list[dict]:
    """Uma mudança por vez a partir de `cfg`."""
    out = []

    def com(**kw):
        out.append({**cfg, **kw})

    for r in RECEITAS:
        if r != cfg["receita"]:
            com(receita=r)
    if cfg["tipo"] == "conv1d":
        ch = cfg["canais"]
        com(canais=[int(c * 1.5) // 8 * 8 for c in ch])
        com(canais=[c * 2 for c in ch])
        if len(ch) < 5:
            com(canais=[*ch, ch[-1]])
        if len(ch) > 2:
            com(canais=ch[:-1])
        com(k=5 if cfg["k"] == 3 else 3)
        com(bn=not cfg["bn"])
        com(cabeca="gap" if cfg["cabeca"] == "flat" else "flat")
        out.append({"tipo": "dscnn", "c": 48, "blocos": 3, "receita": cfg["receita"]})
    else:
        for c in (48, 64, 96, 128):
            if c != cfg["c"]:
                com(c=c)
        for b in (cfg["blocos"] - 1, cfg["blocos"] + 1):
            if 2 <= b <= 6:
                com(blocos=b)
    return out


# ── Treino ────────────────────────────────────────────────────────────────────


def specaug(x: torch.Tensor, gen: torch.Generator) -> torch.Tensor:
    """Duas máscaras: até 12 quadros e até 6 filtros, sorteadas por exemplo."""
    x = x.view(-1, N_QUADROS, N_FILTROS).clone()
    b = x.shape[0]
    for eixo, tam, larg in ((1, N_QUADROS, 12), (2, N_FILTROS, 6)):
        w = torch.randint(0, larg + 1, (b, 1), generator=gen, device=x.device)
        ini = (torch.rand(b, 1, generator=gen, device=x.device) * (tam - w)).long()
        pos = torch.arange(tam, device=x.device)[None]
        m = (pos >= ini) & (pos < ini + w)
        x = x.masked_fill(m[:, :, None] if eixo == 1 else m[:, None, :], 0.0)
    return x.view(b, -1)


def treina(cfg, mfe, idx_tr, y, n, epocas, sem, alvo=None, ckpt: Path | None = None):
    """Treina uma candidata; com `ckpt`, salva a cada época e retoma de lá se o processo cair."""
    torch.manual_seed(sem)
    gen = torch.Generator(device=DEV).manual_seed(sem)
    modelo = cria(cfg, n).to(DEV)
    tr = torch.from_numpy(idx_tr).to(DEV)
    cont = torch.bincount(y[tr], minlength=n).float()
    peso = len(tr) / (n * cont.clamp(min=1))
    opt = torch.optim.AdamW(modelo.parameters(), lr=1e-3, weight_decay=1e-2)
    passos = len(tr) // LOTE
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=epocas * passos)
    aug = "specaug" in cfg["receita"]
    inicio = 0
    if ckpt is not None and ckpt.exists():
        c = torch.load(ckpt, weights_only=False, map_location=DEV)
        modelo.load_state_dict(c["modelo"])
        opt.load_state_dict(c["opt"])
        sch.load_state_dict(c["sch"])
        gen.set_state(c["gen"].cpu())
        torch.set_rng_state(c["rng"].cpu())
        if c.get("rng_cuda") is not None:
            torch.cuda.set_rng_state(c["rng_cuda"].cpu())
        inicio = c["epoca"]
    for ep in range(inicio, epocas):
        modelo.train()
        ordem = tr[torch.randperm(len(tr), generator=gen, device=DEV)]
        for k in range(passos):
            b = ordem[k * LOTE : (k + 1) * LOTE]
            x = mfe[b].float() / 256
            if aug:
                x = specaug(x, gen)
            logit = modelo(x)
            perda = nn.functional.cross_entropy(logit, y[b], weight=peso)
            if alvo is not None:
                kl = nn.functional.kl_div(nn.functional.log_softmax(logit / base.TEMP, -1), alvo[b], reduction="none")
                perda = base.ALFA * perda + (1 - base.ALFA) * base.TEMP**2 * (kl.sum(-1) * peso[y[b]]).mean()
            opt.zero_grad()
            perda.backward()
            opt.step()
            sch.step()
        if ckpt is not None:
            estado_ = {
                "modelo": modelo.state_dict(),
                "opt": opt.state_dict(),
                "sch": sch.state_dict(),
                "gen": gen.get_state(),
                "rng": torch.get_rng_state(),
                "rng_cuda": torch.cuda.get_rng_state() if DEV.type == "cuda" else None,
                "epoca": ep + 1,
            }
            torch.save(estado_, ckpt.with_suffix(".tmp"))
            ckpt.with_suffix(".tmp").replace(ckpt)
    return modelo.eval()


@torch.no_grad()
def preve(modelo, mfe, idx):
    out = []
    for k in range(0, len(idx), 8192):
        b = torch.from_numpy(idx[k : k + 8192]).to(DEV)
        out.append(torch.softmax(modelo(mfe[b].float() / 256).double(), -1))
    return torch.cat(out).cpu().numpy()


class Busca:
    def __init__(self, v3: Path, epocas: int):
        self.v3, self.epocas = v3, epocas
        self.dir = v3 / f"busca_e{epocas}"
        (self.dir / "pred").mkdir(parents=True, exist_ok=True)
        d = base.carrega(v3, "train")
        self.d = d
        self.classes = sorted(set(d["rotulo_clipe"]))
        self.n = len(self.classes)
        # tudo na GPU de uma vez: ~1,2 GB de MFE uint8 e ~0,3 GB de embeddings int8
        self.y = torch.from_numpy(np.searchsorted(self.classes, d["rotulo_clipe"])[d["clipe"]]).to(DEV)
        self.mfe = torch.cat([torch.from_numpy(np.array(m)) for m in d["mfe"]]).to(DEV)
        self.emb = torch.cat([torch.from_numpy(np.array(m)) for m in d["emb"]]).to(DEV)
        jan = np.arange(len(d["clipe"]))
        self.dobras = list(GroupKFold(5).split(jan, groups=d["grupo_clipe"][d["clipe"]]))
        self.log = self.dir / "log.jsonl"

    def registra(self, **kw):
        kw["hora"] = time.strftime("%Y-%m-%d %H:%M:%S")
        with self.log.open("a") as f:
            f.write(json.dumps(kw, ensure_ascii=False) + "\n")
        print(json.dumps(kw, ensure_ascii=False), flush=True)

    def alvo(self, k: int, sem: int) -> torch.Tensor:
        """Probabilidades do professor (YAMNet + MLP) no treino da dobra, com cache."""
        arq = self.dir / f"professor_{k}_{sem}.pt"
        if arq.exists():
            return torch.load(arq, map_location=DEV)
        tr = self.dobras[k][0]
        amostra = torch.from_numpy(np.random.default_rng(0).choice(tr, min(len(tr), 200_000), replace=False)).to(DEV)
        e = (self.emb[amostra].float() - base.ZERO) * base.ESCALA
        media, desvio = e.mean(0), e.std(0) + 1e-6

        def ep(b):
            return base.x_prof(self.emb, b, media, desvio)

        prof = base.treina(base.Professor(self.n).to(DEV), ep, tr, self.y, self.n, base.EPOCAS_PROF, sem)
        a = torch.zeros(len(self.y), self.n, device=DEV)
        a[torch.from_numpy(tr).to(DEV)] = base.preve(prof, ep, tr, base.TEMP).float()
        torch.save(a, arq)
        return a

    def dobra(self, cfg: dict, k: int, sem: int) -> np.ndarray:
        """Probabilidades na validação da dobra `k`, com cache em disco."""
        arq = self.dir / "pred" / f"{chave(cfg)}_{k}_{sem}.npy"
        if arq.exists():
            return np.load(arq)
        tr, va = self.dobras[k]
        alvo = self.alvo(k, sem) if "destilada" in cfg["receita"] else None
        t0 = time.time()
        ckpt = arq.with_name(arq.stem + "_ckpt.pt")
        m = treina(cfg, self.mfe, tr, self.y, self.n, self.epocas, sem, alvo, ckpt)
        p = preve(m, self.mfe, va)
        np.save(arq, p)
        ckpt.unlink(missing_ok=True)
        print(f"  {chave(cfg)} dobra {k} semente {sem}: {time.time() - t0:.0f} s", flush=True)
        return p

    def sub(self, va: np.ndarray) -> dict:
        """Partição `d` restrita às janelas `va`, com os clipes renumerados (as dobras são por autor)."""
        uniq, clipe = np.unique(self.d["clipe"][va], return_inverse=True)
        return {
            "clipe": clipe,
            "rotulo_clipe": self.d["rotulo_clipe"][uniq],
            "grupo_clipe": self.d["grupo_clipe"][uniq],
        }

    def triagem(self, cfg: dict) -> dict:
        va = self.dobras[0][1]
        r = base.resumo(self.dobra(cfg, 0, 7), self.sub(va), self.classes)
        return base.limpa(r)

    def oof(self, cfg: dict, sem: int) -> np.ndarray:
        p = np.zeros((len(self.y), self.n))
        for k, (_, va) in enumerate(self.dobras):
            p[va] = self.dobra(cfg, k, sem)
        return p

    def confirma(self, cand: dict, atual: dict) -> tuple[bool, dict]:
        """Critério "todas": IC95 acima de zero em cada semente. "media": IC95 da diferença média acima de zero."""
        res, todas, pares = {}, True, []
        for sem in SEMENTES:
            a = base.resumo(self.oof(cand, sem), self.d, self.classes)
            b = base.resumo(self.oof(atual, sem), self.d, self.classes)
            ic = base.bootstrap(a, b, self.d)
            res[sem] = {"cand": base.limpa(a), "atual": base.limpa(b), "dif_ic95": ic}
            todas &= ic[1] > 0
            pares.append((a, b))
        res["media_ic95"] = bootstrap_medio(pares, self.d)
        res["criterio"] = CRITERIO
        passou = todas if CRITERIO == "todas" else res["media_ic95"][1] > 0
        return passou, res


def bootstrap_medio(pares: list[tuple[dict, dict]], d: dict) -> list[float]:
    """IC95 da diferença de sensibilidade média entre sementes, reamostrando autores (os mesmos em todas)."""
    u3 = np.isin(d["rotulo_clipe"], base.U3)
    _, gid = np.unique(d["grupo_clipe"], return_inverse=True)
    ng = gid.max() + 1
    n_g = np.bincount(gid[u3], minlength=ng).astype(float)
    pesos = np.random.default_rng(7).multinomial(ng, np.full(ng, 1 / ng), size=5000).astype(float)
    ta = sum(np.bincount(gid[u3 & a["disparou"]], minlength=ng) for a, _ in pares)
    tb = sum(np.bincount(gid[u3 & b["disparou"]], minlength=ng) for _, b in pares)
    dif = (pesos @ ta - pesos @ tb) / (len(pares) * (pesos @ n_g))
    return [round(float(x), 3) for x in (dif.mean(), *np.percentile(dif, [2.5, 97.5]))]


def estado(busca: Busca) -> tuple[dict, set]:
    """Retoma pelo log: a melhor confirmada e as que já foram a atual (essas não voltam como candidatas).

    A triagem e a confirmação ficam em cache, então refazer a rodada interrompida não treina de novo.
    """
    atual, antigas = dict(INICIAL), {chave(INICIAL)}
    if busca.log.exists():
        for linha in busca.log.read_text().splitlines():
            r = json.loads(linha)
            if r["evento"] == "promovida":
                atual = r["cfg"]
                antigas.add(chave(atual))
    return atual, antigas


def busca(v3: Path, rodadas: int, orc: dict, epocas: int) -> None:
    b = Busca(v3, epocas)
    atual, antigas = estado(b)
    for rodada in range(rodadas):
        cands = [c for c in vizinhas(atual) if chave(c) not in antigas and cabe(c, orc)]
        if not cands:
            b.registra(evento="fim", motivo="sem vizinhas dentro do orçamento", cfg=atual)
            return
        base_tri = b.triagem(atual)
        tri = []
        for c in cands:
            r = b.triagem(c)
            tri.append((r["sens"], r["acerto_janela"], c))
            b.registra(
                evento="triagem",
                rodada=rodada,
                cfg=c,
                custo=custo(c),
                sens=r["sens"],
                acerto=r["acerto_janela"],
                sens_atual=base_tri["sens"],
            )
        tri.sort(key=lambda t: t[:2], reverse=True)
        # confirma as 2 melhores da triagem e promove, entre as que passam, a de maior diferença média
        aprovadas = []
        for sens, acerto, c in tri[:2]:
            if sens <= base_tri["sens"] and acerto <= base_tri["acerto_janela"]:
                continue
            passou, res = b.confirma(c, atual)
            b.registra(evento="confirmacao", rodada=rodada, cfg=c, passou=passou, res=res)
            if passou:
                aprovadas.append((res["media_ic95"][0], c))
        promovida = bool(aprovadas)
        if promovida:
            c = max(aprovadas, key=lambda t: t[0])[1]
            atual = c
            antigas.add(chave(c))
            b.registra(evento="promovida", rodada=rodada, cfg=c, custo=custo(c), criterio=CRITERIO)
        if not promovida:
            b.registra(evento="fim", motivo="ótimo local: nenhuma vizinha passou no critério", cfg=atual)
            return
    b.registra(evento="fim", motivo="limite de rodadas", cfg=atual)


def teste(v3: Path, epocas: int) -> None:
    """Medição única da melhor configuração contra a CNN da placa, com limiares congelados na validação cruzada.

    Critério principal (o mesmo da busca): IC95 da diferença média de sensibilidade nas sementes.
    Exporta os pesos (.pt) e o ONNX com softmax na saída, para o Edge Impulse; a semente 7 é a de deploy.
    """
    b = Busca(v3, epocas)
    atual, _ = estado(b)
    t = base.carrega(v3, "test")
    mfe_t = torch.cat([torch.from_numpy(np.array(m)) for m in t["mfe"]]).to(DEV)
    tr = np.arange(len(b.y))
    saida = {"cfg": atual, "custo": custo(atual), "classes": [str(c) for c in b.classes], "sementes": SEMENTES}
    pares = []
    arq = b.dir / "teste.json"
    for sem in SEMENTES:
        r = {}
        for nome, c in (("melhor", atual), ("inicial", INICIAL)):
            lim = base.resumo(b.oof(c, sem), b.d, b.classes)["limiar"]
            alvo = None
            if "destilada" in c["receita"]:
                b.dobras.append((tr, tr))  # professor no treino inteiro
                alvo = b.alvo(len(b.dobras) - 1, sem)
                b.dobras.pop()
            m = treina(c, b.mfe, tr, b.y, b.n, epocas, sem, alvo)
            p = preve(m, mfe_t, np.arange(len(t["clipe"])))
            r[nome] = base.resumo(p, t, b.classes, lim)
            if nome == "melhor":
                m = m.cpu()
                torch.save(m.state_dict(), b.dir / f"melhor_{sem}.pt")
                try:
                    torch.onnx.export(
                        nn.Sequential(m, nn.Softmax(-1)).eval(),
                        torch.zeros(1, N_QUADROS * N_FILTROS),
                        b.dir / f"melhor_{sem}.onnx",
                        input_names=["features"],
                        output_names=["probabilidades"],
                        dynamo=False,
                    )
                except Exception as erro:  # noqa: BLE001 - o ONNX pode ser refeito a partir do .pt
                    print(f"ONNX não exportado (semente {sem}): {erro}", flush=True)
        pares.append((r["melhor"], r["inicial"]))
        saida[sem] = {n: base.limpa(v) for n, v in r.items()}
        saida[sem]["melhor - inicial"] = base.bootstrap(r["melhor"], r["inicial"], t)
        saida["media_ic95"] = bootstrap_medio(pares, t)
        arq.write_text(json.dumps(saida, ensure_ascii=False, indent=1))  # grava a cada semente
        print(json.dumps(saida[sem], ensure_ascii=False, indent=1), flush=True)
    print(json.dumps({"media_ic95": saida["media_ic95"]}, ensure_ascii=False), flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--v3", type=Path, required=True, help="pasta dados/v3")
    ap.add_argument("--rodadas", type=int, default=6)
    ap.add_argument("--epocas", type=int, default=base.EPOCAS_ALUNA)
    ap.add_argument("--max-mmacs", type=float, default=ORCAMENTO["mmacs"])
    ap.add_argument("--max-pesos-kb", type=float, default=ORCAMENTO["pesos_kb"])
    ap.add_argument("--max-arena-kb", type=float, default=ORCAMENTO["arena_kb"])
    ap.add_argument("--test", action="store_true", help="medição única no teste da melhor configuração")
    ap.add_argument("--sementes", type=int, nargs="+", default=list(base.SEMENTES))
    ap.add_argument("--criterio", choices=("todas", "media"), default="todas")
    a = ap.parse_args()
    global SEMENTES, CRITERIO
    SEMENTES, CRITERIO = a.sementes, a.criterio
    orc = {"mmacs": a.max_mmacs, "pesos_kb": a.max_pesos_kb, "arena_kb": a.max_arena_kb}
    if a.test:
        teste(a.v3, a.epocas)
    else:
        busca(a.v3, a.rodadas, orc, a.epocas)


if __name__ == "__main__":
    main()
