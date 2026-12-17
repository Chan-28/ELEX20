import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, useSp } from "../ui";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const MONO = "'Ubuntu Mono', monospace";
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Ponto em ângulo (graus, horário a partir de cima). */
export const polar = (cx: number, cy: number, r: number, graus: number) => {
  const a = (graus * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
};

export const Svg: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, ...style }}>
    {children}
  </svg>
);

/** Grão de filme e vinheta por cima de tudo: tira o aspecto "chapado" do vetor. */
export const Filme: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: 0.07, mixBlendMode: "overlay" }}>
        <filter id="grao">
          <feTurbulence type="fractalNoise" baseFrequency={0.9} numOctaves={2} seed={f % 30} />
        </filter>
        <rect width={1920} height={1080} filter="url(#grao)" />
      </svg>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Câmera lenta: aproxima e desliza o conteúdo ao longo da cena. */
export const Camera: React.FC<{ de?: number; ate?: number; dx?: number; dy?: number; children: React.ReactNode }> = ({
  de = 1, ate = 1.06, dx = 0, dy = 0, children,
}) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = f / durationInFrames;
  return (
    <AbsoluteFill style={{ transform: `translate(${dx * t}px, ${dy * t}px) scale(${de + (ate - de) * t})` }}>
      {children}
    </AbsoluteFill>
  );
};

/** Fundo escuro com brilho e grade em perspectiva. */
export const Palco: React.FC<{ brilho?: string; children: React.ReactNode }> = ({ brilho = "#1b2950", children }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, fontFamily: FONT, color: C.text, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${brilho} 0%, ${C.bg} 65%)` }} />
      <div
        style={{
          position: "absolute", left: -960, right: -960, top: 640, height: 900,
          backgroundImage: `linear-gradient(${C.line}55 2px, transparent 2px), linear-gradient(90deg, ${C.line}55 2px, transparent 2px)`,
          backgroundSize: "90px 90px",
          backgroundPosition: `0 ${f * 1.5}px`,
          transform: "perspective(600px) rotateX(62deg)",
          transformOrigin: "50% 0",
          maskImage: "linear-gradient(transparent, black 30%, transparent)",
          opacity: 0.6,
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

/** Título da cena: rótulo, título revelado por máscara e sublinhado que cresce. */
export const Titulo: React.FC<{ passo: string; children: React.ReactNode; cor?: string }> = ({ passo, children, cor = C.green }) => {
  const p = useSp(0, 200);
  const q = useSp(8, 200);
  return (
    <div style={{ position: "absolute", top: 64, left: 110 }}>
      <div style={{ color: cor, fontSize: 24, letterSpacing: 6, fontWeight: 700, opacity: p }}>{passo}</div>
      <div style={{ overflow: "hidden" }}>
        <div style={{ fontSize: 60, fontWeight: 800, transform: `translateY(${(1 - q) * 80}px)` }}>{children}</div>
      </div>
      <div style={{ height: 5, width: 160 * q, background: cor, borderRadius: 3, marginTop: 8, boxShadow: `0 0 18px ${cor}` }} />
    </div>
  );
};

/** Faixa de legenda inferior, estilo documentário. */
export const Fala: React.FC<{ de: number; ate?: number; children: React.ReactNode }> = ({ de, ate = 1e9, children }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [de, de + 12, ate - 12, ate], [0, 1, 1, 0], clamp);
  return (
    <div style={{ position: "absolute", bottom: 64, left: 0, right: 0, textAlign: "center", opacity: o, transform: `translateY(${(1 - o) * 20}px)` }}>
      <span style={{ background: "rgba(8,12,24,0.82)", border: `2px solid ${C.line}`, padding: "16px 36px", borderRadius: 16, fontSize: 38, backdropFilter: "blur(6px)" }}>
        {children}
      </span>
    </div>
  );
};

/** Ondas que saem de um ponto, repetindo a cada `periodo` quadros. */
export const Ondas: React.FC<{ x: number; y: number; cor: string; max: number; inicio?: number; periodo?: number; n?: number; largura?: number; op?: number }> = ({
  x, y, cor, max, inicio = 0, periodo = 40, n = 4, largura = 4, op = 0.8,
}) => {
  const f = useCurrentFrame() - inicio;
  if (f < 0) return null;
  return (
    <>
      {Array.from({ length: n }).map((_, k) => {
        const t = (f - k * periodo) / (periodo * n);
        if (t < 0) return null;
        const p = t % 1;
        return <circle key={k} cx={x} cy={y} r={p * max} fill="none" stroke={cor} strokeWidth={largura} opacity={(1 - p) * op} />;
      })}
    </>
  );
};

/** Número que conta até `valor`. */
export const Contador: React.FC<{ de: number; dur?: number; valor: number; casas?: number; prefixo?: string; sufixo?: string }> = ({
  de, dur = 40, valor, casas = 0, prefixo = "", sufixo = "",
}) => {
  const f = useCurrentFrame();
  const v = interpolate(f, [de, de + dur], [0, valor], { ...clamp, easing: easeOut });
  return <>{prefixo}{v.toFixed(casas).replace(".", ",")}{sufixo}</>;
};

/** Cartão de vidro que entra com mola. */
export const Cartao: React.FC<{ de: number; cor?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({
  de, cor = C.line, style, children,
}) => {
  const p = useSp(de, 16);
  return (
    <div
      style={{
        background: "linear-gradient(160deg, rgba(30,42,72,0.85), rgba(14,20,38,0.85))",
        border: `2px solid ${cor}`, borderRadius: 22, padding: "22px 28px",
        boxShadow: `0 20px 60px rgba(0,0,0,0.45), 0 0 30px ${cor}33`,
        opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * 40}px) scale(${0.9 + p * 0.1})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
