import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame } from "remotion";
import { C, FONT, useSp } from "../ui";
import { Camera, Cartao, clamp, Contador, easeOut, Fala, MONO, Ondas, Palco, polar, Svg, Titulo } from "./kit";

// ============================================================ 1. Abertura
export const Abertura = () => {
  const f = useCurrentFrame();
  const sobe = useSp(70, 200);
  return (
    <Palco brilho="#1d2c5c">
      <Camera de={1.08} ate={1}>
        <Svg>
          <defs>
            <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.green} />
              <stop offset="1" stopColor={C.blue} />
            </linearGradient>
          </defs>
          {/* equalizador circular: o som que vira vibração */}
          {Array.from({ length: 96 }).map((_, i) => {
            const ang = (i / 96) * 360;
            const amp = 40 + 120 * Math.abs(Math.sin(i * 0.37 + f * 0.12) * Math.cos(i * 0.11 - f * 0.05)) * interpolate(f, [0, 40], [0, 1], clamp);
            const [x1, y1] = polar(960, 470, 250, ang);
            const [x2, y2] = polar(960, 470, 250 + amp * (1 - sobe * 0.6), ang);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="url(#eq)" strokeWidth={7} strokeLinecap="round" opacity={0.75} />;
          })}
          {Array.from({ length: 5 }).map((_, k) => {
            const p = ((f + k * 36) % 180) / 180;
            return <circle key={k} cx={960} cy={470} r={250 + p * 800} fill="none" stroke={k % 2 ? C.orange : C.green} strokeWidth={2} opacity={(1 - p) * 0.3} />;
          })}
        </Svg>
      </Camera>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", paddingBottom: 140 }}>
        <div style={{ display: "flex", fontSize: 200, fontWeight: 800, letterSpacing: 12, textShadow: `0 0 40px ${C.green}55` }}>
          {"ELEX20".split("").map((l, i) => (
            <Letra key={i} delay={10 + i * 5} cor={i >= 4 ? C.green : C.text}>{l}</Letra>
          ))}
        </div>
      </AbsoluteFill>
      <div style={{ position: "absolute", top: 790, left: 0, right: 0, textAlign: "center", opacity: sobe, transform: `translateY(${(1 - sobe) * 30}px)` }}>
        <div style={{ fontSize: 56, fontWeight: 700 }}>Sistema de Percepção Sonora Háptica</div>
        <div style={{ fontSize: 28, color: C.muted, marginTop: 14, letterSpacing: 3 }}>
          UTFPR · Engenharia de Computação · Oficina de Integração 1 · 2026/2
        </div>
      </div>
    </Palco>
  );
};
const Letra: React.FC<{ delay: number; cor: string; children: React.ReactNode }> = ({ delay, cor, children }) => {
  const p = useSp(delay, 11);
  return (
    <span style={{ color: cor, display: "inline-block", transform: `scale(${p}) translateY(${(1 - p) * 80}px) rotate(${(1 - p) * -20}deg)`, opacity: Math.min(1, p * 2) }}>
      {children}
    </span>
  );
};

// ============================================================ 2. A rua
const PREDIOS = Array.from({ length: 34 }).map((_, i) => ({
  x: i * 92 + random(`px${i}`) * 30,
  w: 70 + random(`pw${i}`) * 60,
  h: 140 + random(`ph${i}`) * 300,
}));
const Pessoa: React.FC<{ f: number; vibra: number }> = ({ f, vibra }) => {
  const ph = f * 0.22;
  const pe = (k: number) => Math.sin(ph + k * Math.PI) * 42;
  const jit = vibra ? Math.sin(f * 3.1) * 3 * vibra : 0;
  const sil = "#070a12";
  const borda = "#4c5f93";
  return (
    <g>
      {[0, 1].map((k) => (
        <path key={k} d={`M0 -190 L${pe(k) * 0.5} -95 L${pe(k)} 0`} fill="none" stroke={k ? "#0d1220" : sil} strokeWidth={30} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <rect x={-38} y={-335} width={76} height={160} rx={30} fill={sil} stroke={borda} strokeWidth={2} />
      {[0, 1].map((k) => (
        <path key={k} d={`M0 -310 L${-pe(k) * 0.35} -250 L${-pe(k) * 0.7} -190`} fill="none" stroke={k ? "#0d1220" : sil} strokeWidth={22} strokeLinecap="round" />
      ))}
      <g transform={`translate(${jit} 0)`}>
        <rect x={-12} y={-360} width={24} height={30} fill={sil} />
        <circle cx={0} cy={-392} r={40} fill={sil} stroke={borda} strokeWidth={2} />
        <path d="M38 -398 L52 -386 L38 -380 Z" fill={sil} />
        {/* a faixa ELEX20 */}
        <rect x={-43} y={-404} width={86} height={16} rx={8} fill="#26314f" stroke="#6b7db0" strokeWidth={2} />
        <circle cx={40} cy={-396} r={6} fill={C.blue} />
        <circle cx={-40} cy={-396} r={6} fill={C.blue} />
        <rect x={-50} y={-404} width={14} height={16} rx={4} fill={vibra ? C.orange : "#3a4566"} style={{ filter: vibra ? `drop-shadow(0 0 12px ${C.orange})` : undefined }} />
      </g>
    </g>
  );
};
const Ambulancia: React.FC<{ f: number }> = ({ f }) => {
  const pisca = Math.floor(f / 6) % 2 === 0;
  const roda = f * 22;
  return (
    <g>
      <polygon points="380,-60 820,-130 820,20" fill="url(#farol)" />
      <rect x={0} y={-175} width={275} height={150} rx={14} fill="#dfe5ef" />
      <path d="M275 -125 L340 -125 L385 -70 L385 -25 L275 -25 Z" fill="#cfd7e5" />
      <path d="M285 -115 L333 -115 L365 -75 L285 -75 Z" fill="#1d2a48" />
      <rect x={0} y={-95} width={385} height={16} fill={C.red} />
      <rect x={110} y={-150} width={18} height={50} fill={C.red} />
      <rect x={94} y={-134} width={50} height={18} fill={C.red} />
      <rect x={110} y={-195} width={90} height={20} rx={6} fill="#30384d" />
      <rect x={112} y={-193} width={42} height={16} rx={5} fill={pisca ? C.red : "#521820"} />
      <rect x={156} y={-193} width={42} height={16} rx={5} fill={pisca ? "#16305a" : C.blue} />
      <rect x={372} y={-58} width={14} height={14} rx={3} fill={C.yellow} />
      {[75, 310].map((x) => (
        <g key={x} transform={`translate(${x} -22) rotate(${roda})`}>
          <circle r={32} fill="#11151f" />
          <circle r={14} fill="#7b8499" />
          <line x1={-14} y1={0} x2={14} y2={0} stroke="#11151f" strokeWidth={4} />
        </g>
      ))}
    </g>
  );
};
export const Rua = () => {
  const f = useCurrentFrame();
  const ax = interpolate(f, [20, 250], [-700, 380], { ...clamp, easing: easeOut });
  const mudo = interpolate(f, [140, 170], [0, 1], clamp);
  const vibra = f > 220 ? 1 : 0;
  const pisca = Math.floor(f / 6) % 2 === 0;
  const lx = ax + 155, ly = 645;
  const bolha = useSp(235, 12);
  const px = 1250;
  return (
    <AbsoluteFill style={{ backgroundColor: "#05070d", fontFamily: FONT, color: C.text, overflow: "hidden" }}>
      <Camera de={1} ate={1.08} dx={-60}>
        <AbsoluteFill style={{ filter: `grayscale(${mudo * 0.9}) brightness(${1 - mudo * 0.25})` }}>
          <AbsoluteFill style={{ background: "linear-gradient(#0a1230 0%, #23214a 45%, #6b3552 70%, #1a1020 72%)" }} />
          <Svg>
            <defs>
              <linearGradient id="farol" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ffe9a8" stopOpacity={0.55} />
                <stop offset="1" stopColor="#ffe9a8" stopOpacity={0} />
              </linearGradient>
              <radialGradient id="poste">
                <stop offset="0" stopColor="#ffcf8a" stopOpacity={0.5} />
                <stop offset="1" stopColor="#ffcf8a" stopOpacity={0} />
              </radialGradient>
            </defs>
            <circle cx={1500} cy={250} r={46} fill="#f3e6c8" opacity={0.85} />
            {/* prédios ao fundo, com janelas acesas */}
            <g transform={`translate(${-f * 0.8} 0)`}>
              {PREDIOS.map((p, i) => (
                <g key={i}>
                  <rect x={p.x} y={780 - p.h} width={p.w} height={p.h} fill="#0e1326" />
                  {Array.from({ length: Math.floor(p.h / 34) }).map((_, r) =>
                    [0, 1, 2].map((c) => {
                      const on = random(`j${i}-${r}-${c}`) > 0.55 && random(`k${i}-${r}-${c}-${Math.floor(f / 50)}`) > 0.06;
                      return on ? <rect key={`${r}-${c}`} x={p.x + 10 + c * ((p.w - 20) / 3)} y={790 - p.h + r * 34} width={12} height={16} fill="#ffcf7a" opacity={0.55} /> : null;
                    }),
                  )}
                </g>
              ))}
            </g>
            {/* rua e calçada */}
            <rect x={0} y={760} width={1920} height={100} fill="#141823" />
            {Array.from({ length: 14 }).map((_, i) => (
              <rect key={i} x={((i * 220 - f * 4) % 3080 + 3080) % 3080 - 200} y={806} width={110} height={8} fill="#c9c08a" opacity={0.5} />
            ))}
            <rect x={0} y={860} width={1920} height={14} fill="#3a4152" />
            <rect x={0} y={874} width={1920} height={206} fill="#1c202b" />
            {/* postes */}
            <g transform={`translate(${-((f * 4) % 640)} 0)`}>
              {Array.from({ length: 5 }).map((_, i) => (
                <g key={i}>
                  <circle cx={i * 640 + 300} cy={500} r={220} fill="url(#poste)" />
                  <rect x={i * 640 + 296} y={490} width={8} height={384} fill="#0a0d16" />
                  <rect x={i * 640 + 270} y={484} width={60} height={12} rx={6} fill="#0a0d16" />
                </g>
              ))}
            </g>
            <g transform={`translate(${ax} 850)`}>
              <Ambulancia f={f} />
            </g>
            <g opacity={1 - mudo * 0.85}>
              <Ondas x={lx} y={ly} cor={C.red} max={1700} inicio={30} periodo={22} n={5} largura={5} />
            </g>
            <g transform={`translate(${px} 965) scale(1.35)`}>
              <Pessoa f={f} vibra={0} />
            </g>
          </Svg>
          {/* luz da sirene pintando a cena */}
          <AbsoluteFill
            style={{
              background: `radial-gradient(circle at ${lx}px ${ly}px, ${pisca ? "rgba(255,60,80,0.38)" : "rgba(70,140,255,0.38)"} 0%, transparent 38%)`,
              mixBlendMode: "screen",
              opacity: interpolate(f, [30, 60], [0, 1], clamp),
            }}
          />
        </AbsoluteFill>
        {/* fora do filtro cinza: só a vibração tem cor */}
        <Svg>
          {vibra > 0 && (
            <>
              <Ondas x={px - 63} y={965 - 534} cor={C.orange} max={150} inicio={220} periodo={10} n={3} largura={5} />
              <g transform={`translate(${px} 965) scale(1.35)`}>
                <g transform={`translate(${Math.sin(f * 3.1) * 3} 0)`}>
                  <rect x={-50} y={-404} width={14} height={16} rx={4} fill={C.orange} style={{ filter: `drop-shadow(0 0 14px ${C.orange})` }} />
                </g>
              </g>
              <g transform={`translate(${px + 70} 330) scale(${bolha})`}>
                <rect x={-150} y={-60} width={300} height={84} rx={22} fill="rgba(8,12,24,0.9)" stroke={C.orange} strokeWidth={3} />
                <text x={0} y={-6} fill={C.orange} fontSize={34} fontWeight={700} fontFamily={FONT} textAnchor="middle">vibrou atrás!</text>
              </g>
              <g opacity={bolha}>
                <path d={`M${px - 120} 431 l-90 0 m0 0 l26 -18 m-26 18 l26 18`} stroke={C.orange} strokeWidth={6} fill="none" strokeLinecap="round" />
              </g>
            </>
          )}
        </Svg>
      </Camera>
      {mudo > 0 && (
        <div style={{ position: "absolute", top: 70, right: 110, opacity: mudo, display: "flex", alignItems: "center", gap: 18, fontSize: 30, color: C.muted }}>
          <svg width={70} height={60} viewBox="0 0 70 60">
            <path d="M5 20 h14 l18 -14 v48 l-18 -14 h-14 Z" fill={C.muted} />
            <path d="M46 18 l20 24 M66 18 l-20 24" stroke={C.red} strokeWidth={6} strokeLinecap="round" />
          </svg>
          sem som
        </div>
      )}
      <Fala de={15} ate={140}>Uma ambulância se aproxima <b style={{ color: C.red }}>por trás</b>.</Fala>
      <Fala de={150} ate={225}>Quem não ouve <b style={{ color: C.orange }}>não percebe o aviso</b>.</Fala>
      <Fala de={232}>O sistema transforma o som em <b style={{ color: C.orange }}>vibração</b>, do lado de onde ele vem.</Fala>
    </AbsoluteFill>
  );
};

// ============================================================ 3. A faixa (hardware)
type Peca = { nome: string; sub: string; ang: number; cor: string; tipo: "mic" | "motor" | "esp" | "bat" };
const PECAS: Peca[] = [
  ...["Frente", "Direita", "Trás", "Esquerda"].map((n, i) => ({ nome: "INMP441", sub: n, ang: i * 90, cor: C.blue, tipo: "mic" as const })),
  ...[0, 1, 2, 3].map((i) => ({ nome: "ERM", sub: "motor", ang: i * 90 + 22, cor: C.orange, tipo: "motor" as const })),
  { nome: "ESP32-S3", sub: "N16R8", ang: 150, cor: C.green, tipo: "esp" },
  { nome: "Li-ion", sub: "14500", ang: 210, cor: C.yellow, tipo: "bat" },
];
const CUSTOS: [string, number][] = [
  ["ESP32-S3 (N16R8)", 78.0],
  ["6× microfone INMP441", 157.6],
  ["4× MOSFET IRLZ44", 36.92],
  ["Bateria Li-ion 14500", 26.0],
  ["4× motor ERM 1027", 16.72],
  ["Resistores, diodos, placa", 31.0],
];
const PecaDesenho: React.FC<{ p: Peca }> = ({ p }) => {
  if (p.tipo === "mic") return (<><circle r={22} fill="#0f1a33" stroke={p.cor} strokeWidth={4} /><circle r={7} fill={p.cor} /></>);
  if (p.tipo === "motor") return (<><circle r={18} fill={p.cor} /><circle r={7} fill="#5a2a0c" /></>);
  if (p.tipo === "esp") return (
    <>
      <rect x={-62} y={-30} width={124} height={60} rx={6} fill="#0f3b2a" stroke={p.cor} strokeWidth={3} />
      <rect x={-22} y={-18} width={44} height={36} rx={4} fill="#1c222e" />
      {Array.from({ length: 9 }).map((_, i) => <rect key={i} x={-56 + i * 14} y={-36} width={6} height={8} fill="#c9b36a" />)}
    </>
  );
  return (<><rect x={-46} y={-16} width={92} height={32} rx={14} fill={p.cor} /><rect x={46} y={-7} width={8} height={14} fill="#7c6a2a" /></>);
};
export const Faixa = () => {
  const f = useCurrentFrame();
  const cx = 1230, cy = 600, rx = 430, ry = 150;
  const rot = interpolate(f, [0, 330], [-25, 70]);
  const pos = PECAS.map((p, i) => {
    const a = ((p.ang + rot) * Math.PI) / 180;
    const chega = spring({ frame: f - 15 - i * 7, fps: 30, config: { damping: 14 } });
    const k = 1 + (1 - chega) * 1.8;
    return { p, i, chega, x: cx + rx * k * Math.sin(a), y: cy + ry * k * Math.cos(a) - (1 - chega) * 200, d: Math.cos(a) };
  });
  const atras = pos.filter((q) => q.d < 0);
  const frente = pos.filter((q) => q.d >= 0).sort((a, b) => a.d - b.d);
  const Item = (q: (typeof pos)[number]) => (
    <g key={q.i} transform={`translate(${q.x} ${q.y}) scale(${1.05 + 0.35 * q.d})`} opacity={Math.min(1, q.chega * 1.5) * (0.45 + 0.55 * (q.d + 1) / 2)}>
      <PecaDesenho p={q.p} />
      {q.p.tipo !== "motor" && (
        <text y={q.p.tipo === "esp" ? 64 : 54} fill={C.text} fontSize={24} fontWeight={700} fontFamily={FONT} textAnchor="middle">
          {q.p.tipo === "mic" ? q.p.sub : q.p.nome}
        </text>
      )}
    </g>
  );
  let soma = 0;
  return (
    <Palco brilho="#182748">
      <Titulo passo="O DISPOSITIVO">Uma faixa na cabeça</Titulo>
      <Svg>
        <path d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} fill="none" stroke="#1f2a46" strokeWidth={34} />
        {atras.map(Item)}
        {/* cabeça */}
        <ellipse cx={cx} cy={cy - 40} rx={250} ry={300} fill="#0c1222" stroke="#2b3a63" strokeWidth={3} />
        <ellipse cx={cx} cy={cy - 40} rx={250} ry={300} fill="url(#luzcab)" />
        <defs>
          <radialGradient id="luzcab" cx="0.35" cy="0.3">
            <stop offset="0" stopColor="#3a4f88" stopOpacity={0.5} />
            <stop offset="1" stopColor="#3a4f88" stopOpacity={0} />
          </radialGradient>
        </defs>
        <path d={`M${cx + rx} ${cy} A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}`} fill="none" stroke="#2e3c64" strokeWidth={34} />
        <path d={`M${cx + rx} ${cy} A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}`} fill="none" stroke="#56689c" strokeWidth={3} transform="translate(0 -15)" />
        {frente.map(Item)}
        <text x={cx} y={cy + 270} fill={C.muted} fontSize={26} fontFamily={FONT} textAnchor="middle" opacity={interpolate(f, [100, 120], [0, 1], clamp)}>
          4 microfones a 9 cm do centro · 2 portas I²S com clock compartilhado · 4 motores
        </text>
      </Svg>
      <div style={{ position: "absolute", left: 110, top: 270, width: 520 }}>
        <div style={{ fontSize: 26, color: C.muted, marginBottom: 14, letterSpacing: 2 }}>LISTA DE MATERIAIS</div>
        {CUSTOS.map(([n, v], i) => {
          soma += v;
          const d = 40 + i * 22;
          const o = interpolate(f, [d, d + 12], [0, 1], clamp);
          return (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", fontSize: 28, padding: "10px 0", borderBottom: `1px solid ${C.line}`, opacity: o, transform: `translateX(${(1 - o) * -30}px)` }}>
              <span>{n}</span>
              <span style={{ fontFamily: MONO, color: C.muted }}>R$ {v.toFixed(2).replace(".", ",")}</span>
            </div>
          );
        })}
        <Cartao de={190} cor={C.green} style={{ marginTop: 26 }}>
          <div style={{ fontSize: 24, color: C.muted }}>Custo total do protótipo</div>
          <div style={{ fontSize: 72, fontWeight: 800, color: C.green, fontFamily: MONO }}>
            <Contador de={195} dur={50} valor={soma} casas={2} prefixo="R$ " />
          </div>
        </Cartao>
      </div>
    </Palco>
  );
};

// ============================================================ 4. Direção
const MICS = [
  { nome: "Frente", ang: 0 },
  { nome: "Direita", ang: 90 },
  { nome: "Trás", ang: 180 },
  { nome: "Esquerda", ang: 270 },
];
export const Direcao = () => {
  const f = useCurrentFrame();
  const cx = 1380, cy = 600, rMic = 150, rMot = 108;
  const [sx, sy] = polar(cx, cy, 520, 50);
  const vel = 6, emissao = 25;
  const hits = MICS.map((m) => {
    const [x, y] = polar(cx, cy, rMic, m.ang);
    return { ...m, x, y, t: emissao + Math.hypot(x - sx, y - sy) / vel };
  });
  const tmin = Math.min(...hits.map((h) => h.t));
  const ordem = [...hits].sort((a, b) => a.t - b.t).map((h) => h.nome);
  const setores = useSp(200);
  const destaque = useSp(250);
  const vibra = f > 280 ? Math.sin(f * 2.6) * 5 : 0;
  const play = interpolate(f, [20, 170], [0, 560], clamp);
  const corr = interpolate(f, [175, 235], [0, 560], clamp);
  const x0 = 140, w = 560;
  return (
    <Palco brilho="#1a2347">
      <Titulo passo="ONDE ESTÁ O SOM?">GCC-PHAT: o atraso entre os microfones</Titulo>
      <Svg>
        <defs>
          <clipPath id="ate-play"><rect x={x0} y={0} width={play} height={1080} /></clipPath>
          <clipPath id="ate-corr"><rect x={x0} y={0} width={corr} height={1080} /></clipPath>
        </defs>
        {/* sinais de cada microfone, chegando em tempos diferentes */}
        {hits.map((h, i) => {
          const y = 300 + i * 88;
          const ini = 120 + (h.t - tmin) * 3.2;
          const pts = Array.from({ length: 140 }).map((_, k) => {
            const x = (k / 139) * w;
            const u = (x - ini) / 70;
            const env = u > 0 ? Math.exp(-u) * Math.min(1, u * 4) : 0;
            const ruido = (random(`n${i}-${k}`) - 0.5) * 6;
            return `${x0 + x},${y + Math.sin(x * 0.55) * 30 * env + ruido}`;
          });
          const aceso = f >= h.t;
          return (
            <g key={h.nome}>
              <text x={x0 - 20} y={y + 8} fill={aceso ? C.blue : C.muted} fontSize={22} fontFamily={FONT} textAnchor="end">{h.nome}</text>
              <line x1={x0} y1={y} x2={x0 + w} y2={y} stroke={C.line} strokeWidth={1} />
              <polyline points={pts.join(" ")} fill="none" stroke={C.blue} strokeWidth={3} clipPath="url(#ate-play)" />
              <line x1={x0 + ini} y1={y - 38} x2={x0 + ini} y2={y + 38} stroke={C.yellow} strokeWidth={2} strokeDasharray="4 4" opacity={interpolate(f, [150, 170], [0, 1], clamp)} />
            </g>
          );
        })}
        <line x1={x0 + play} y1={260} x2={x0 + play} y2={600} stroke={C.text} strokeWidth={2} opacity={play < w ? 0.6 : 0} />
        {/* correlação de um par */}
        <g opacity={interpolate(f, [170, 185], [0, 1], clamp)}>
          <rect x={x0 - 20} y={650} width={w + 40} height={230} rx={18} fill="rgba(19,27,48,0.8)" stroke={C.line} strokeWidth={2} />
          <text x={x0} y={690} fill={C.yellow} fontSize={24} fontWeight={700} fontFamily={FONT}>R(τ) · par Frente–Direita</text>
          <text x={x0 + w} y={690} fill={C.muted} fontSize={20} fontFamily={MONO} textAnchor="end">FFT 1024 · 300 Hz–6 kHz</text>
          <polyline
            clipPath="url(#ate-corr)"
            points={Array.from({ length: 200 }).map((_, k) => {
              const x = (k / 199) * w;
              const v = Math.exp(-(((x - 360) / 16) ** 2)) + 0.12 * Math.sin(x / 6) * Math.exp(-(((x - 360) / 120) ** 2)) + (random(`c${k}`) - 0.5) * 0.06;
              return `${x0 + x},${850 - v * 130}`;
            }).join(" ")}
            fill="none" stroke={C.yellow} strokeWidth={3}
          />
          <g opacity={interpolate(f, [235, 250], [0, 1], clamp)}>
            <circle cx={x0 + 360} cy={720} r={10} fill={C.yellow} />
            <text x={x0 + 380} y={726} fill={C.text} fontSize={22} fontFamily={FONT}>pico = atraso τ</text>
          </g>
        </g>
        {/* 8 setores de 45° */}
        {Array.from({ length: 8 }).map((_, i) => {
          const a1 = i * 45 - 22.5, a2 = a1 + 45, r = 300;
          const [x1, y1] = polar(cx, cy, r, a1);
          const [x2, y2] = polar(cx, cy, r, a2);
          const ativo = i === 1;
          return (
            <path key={i} d={`M${cx} ${cy} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`}
              fill={ativo ? C.orange : C.panel} fillOpacity={ativo ? 0.4 * destaque : 0.45 * setores}
              stroke={C.line} strokeOpacity={setores} strokeWidth={2} />
          );
        })}
        <g opacity={destaque}>
          <line x1={cx} y1={cy} x2={polar(cx, cy, 300, 45)[0]} y2={polar(cx, cy, 300, 45)[1]} stroke={C.orange} strokeWidth={5} strokeLinecap="round" />
          <text x={polar(cx, cy, 340, 45)[0]} y={polar(cx, cy, 340, 45)[1]} fill={C.orange} fontSize={28} fontWeight={700} fontFamily={FONT}>45°</text>
        </g>
        {[0, 1, 2].map((k) => {
          const r = (f - emissao - k * 14) * vel;
          return r > 0 && r < 1100 ? <circle key={k} cx={sx} cy={sy} r={r} fill="none" stroke={C.red} strokeWidth={4 - k} opacity={0.7 * (1 - r / 1100)} /> : null;
        })}
        <circle cx={sx} cy={sy} r={24} fill={C.red} style={{ filter: `drop-shadow(0 0 16px ${C.red})` }} />
        <text x={sx} y={sy - 40} fill={C.red} fontSize={28} fontFamily={FONT} textAnchor="middle" fontWeight={700}>sirene</text>
        {/* cabeça vista de cima */}
        <ellipse cx={cx} cy={cy} rx={78} ry={88} fill="#141c33" stroke={C.text} strokeWidth={3} />
        <path d={`M${cx - 14} ${cy - 86} L${cx} ${cy - 108} L${cx + 14} ${cy - 86} Z`} fill={C.text} />
        <ellipse cx={cx - 80} cy={cy} rx={10} ry={20} fill="#141c33" stroke={C.text} strokeWidth={2} />
        <ellipse cx={cx + 80} cy={cy} rx={10} ry={20} fill="#141c33" stroke={C.text} strokeWidth={2} />
        {MICS.map((m) => {
          const [x, y] = polar(cx, cy, rMot, m.ang);
          const on = (m.ang === 0 || m.ang === 90) && f > 280;
          return (
            <g key={m.nome}>
              {on && <Ondas x={x} y={y} cor={C.orange} max={70} inicio={280} periodo={12} n={3} />}
              <rect x={x - 16 + (on ? vibra : 0)} y={y - 12} width={32} height={24} rx={7} fill={on ? C.orange : C.line} />
            </g>
          );
        })}
        {hits.map((h) => {
          const aceso = f >= h.t;
          const p = interpolate(f, [h.t, h.t + 10], [0, 1], clamp);
          const [lx, ly] = polar(cx, cy, rMic + 44, h.ang);
          const ancora = h.ang === 90 ? "start" : h.ang === 270 ? "end" : "middle";
          return (
            <g key={h.nome}>
              <circle cx={h.x} cy={h.y} r={20 + p * 6} fill={aceso ? C.blue : C.panel} stroke={C.blue} strokeWidth={3} />
              <text x={lx} y={ly + 9} fill={C.text} fontSize={24} fontFamily={FONT} textAnchor={ancora}>{h.nome}</text>
              {aceso && <text x={h.x} y={h.y + 8} fill={C.bg} fontSize={20} fontFamily={FONT} textAnchor="middle" fontWeight={800} opacity={p}>{ordem.indexOf(h.nome) + 1}º</text>}
            </g>
          );
        })}
      </Svg>
      <Fala de={290}>Setor diagonal: vibram os <b style={{ color: C.orange }}>dois motores vizinhos</b>.</Fala>
    </Palco>
  );
};
