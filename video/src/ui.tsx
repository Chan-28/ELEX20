import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const C = {
  bg: "#0a0f1c",
  panel: "#131b30",
  line: "#25304d",
  text: "#eef2fa",
  muted: "#8a96b0",
  green: "#3ddc97",
  orange: "#ff8a3d",
  blue: "#5aa9ff",
  red: "#ff4d5e",
  yellow: "#ffc93d",
};

export const FONT = "Ubuntu, Inter, 'Segoe UI', system-ui, sans-serif";

/** Mola suave a partir de `delay` quadros (0 → 1). */
export const useSp = (delay = 0, damping = 200) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
};

/** Entra subindo e aparecendo. */
export const FadeUp: React.FC<{
  delay?: number;
  dist?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ delay = 0, dist = 30, style, children }) => {
  const p = useSp(delay);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * dist}px)`, ...style }}>
      {children}
    </div>
  );
};

/** Fundo com grade discreta e título da cena. */
export const Cena: React.FC<{ titulo?: string; passo?: string; children: React.ReactNode }> = ({
  titulo,
  passo,
  children,
}) => (
  <AbsoluteFill
    style={{
      backgroundColor: C.bg,
      backgroundImage: `radial-gradient(circle at 50% 40%, #16213d 0%, ${C.bg} 70%), linear-gradient(${C.line}33 1px, transparent 1px), linear-gradient(90deg, ${C.line}33 1px, transparent 1px)`,
      backgroundSize: "100% 100%, 60px 60px, 60px 60px",
      fontFamily: FONT,
      color: C.text,
    }}
  >
    {titulo && (
      <FadeUp style={{ position: "absolute", top: 70, left: 110 }}>
        {passo && (
          <div style={{ color: C.green, fontSize: 26, letterSpacing: 4, fontWeight: 700 }}>
            {passo}
          </div>
        )}
        <div style={{ fontSize: 60, fontWeight: 700, marginTop: 6 }}>{titulo}</div>
      </FadeUp>
    )}
    {children}
  </AbsoluteFill>
);

export const Legenda: React.FC<{ delay: number; children: React.ReactNode }> = ({
  delay,
  children,
}) => (
  <FadeUp
    delay={delay}
    style={{
      position: "absolute",
      bottom: 70,
      left: 0,
      right: 0,
      textAlign: "center",
      fontSize: 38,
      color: C.text,
    }}
  >
    <span
      style={{
        background: `${C.panel}ee`,
        border: `2px solid ${C.line}`,
        padding: "16px 34px",
        borderRadius: 18,
      }}
    >
      {children}
    </span>
  </FadeUp>
);
