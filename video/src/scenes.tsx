import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame } from "remotion";
import { C, Cena, FadeUp, FONT, Legenda, useSp } from "./ui";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const Svg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
    {children}
  </svg>
);
/** Ponto em ângulo (graus, horário a partir da frente/cima). */
const polar = (cx: number, cy: number, r: number, graus: number) => {
  const a = (graus * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
};
/** Ondas que saem de um ponto, repetindo a cada `periodo` quadros. */
const Ondas: React.FC<{ x: number; y: number; cor: string; max: number; inicio?: number; periodo?: number; n?: number }> = ({
  x, y, cor, max, inicio = 0, periodo = 40, n = 4,
}) => {
  const f = useCurrentFrame() - inicio;
  if (f < 0) return null;
  return (
    <>
      {Array.from({ length: n }).map((_, k) => {
        const t = (f - k * periodo) / (periodo * n);
        if (t < 0) return null;
        const p = t % 1;
        return <circle key={k} cx={x} cy={y} r={p * max} fill="none" stroke={cor} strokeWidth={4} opacity={(1 - p) * 0.8} />;
      })}
    </>
  );
};

// ---------------------------------------------------------------- 1. Abertura
export const Abertura = () => {
  const f = useCurrentFrame();
  return (
    <Cena>
      <Svg>
        {Array.from({ length: 6 }).map((_, k) => {
          const p = ((f + k * 30) % 180) / 180;
          return <circle key={k} cx={960} cy={480} r={120 + p * 900} fill="none" stroke={k % 2 ? C.green : C.blue} strokeWidth={3} opacity={(1 - p) * 0.35} />;
        })}
      </Svg>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 210, fontWeight: 800, letterSpacing: 10 }}>
          {"ELEX20".split("").map((l, i) => (
            <Letra key={i} delay={i * 4} cor={i >= 4 ? C.green : C.text}>{l}</Letra>
          ))}
        </div>
        <FadeUp delay={30} style={{ fontSize: 54, color: C.text, marginTop: 10 }}>
          Percepção sonora por vibração
        </FadeUp>
        <FadeUp delay={55} style={{ fontSize: 30, color: C.muted, marginTop: 30, letterSpacing: 2 }}>
          ESP32-S3 + Edge Impulse + MQTT + n8n + TimescaleDB + Grafana
        </FadeUp>
      </AbsoluteFill>
    </Cena>
  );
};
const Letra: React.FC<{ delay: number; cor: string; children: React.ReactNode }> = ({ delay, cor, children }) => {
  const p = useSp(delay, 12);
  return <span style={{ color: cor, display: "inline-block", transform: `scale(${p}) translateY(${(1 - p) * 60}px)`, opacity: Math.min(1, p * 2) }}>{children}</span>;
};

// ---------------------------------------------------------------- 2. Problema
export const Problema = () => {
  const f = useCurrentFrame();
  const pisca = Math.floor(f / 8) % 2 === 0;
  const duvida = useSp(170, 12);
  return (
    <Cena titulo="O problema" passo="01">
      <div style={{ position: "absolute", top: 230, left: 110, fontSize: 40, lineHeight: 1.7 }}>
        <FadeUp delay={20}><b style={{ color: C.red }}>Sons de alerta</b> avisam de perigo: sirenes, buzinas e gritos</FadeUp>
        <FadeUp delay={80}>Quem não ouve <b style={{ color: C.orange }}>perde o aviso</b>.</FadeUp>
        <FadeUp delay={140}>E não basta saber que há som: é preciso saber <b style={{ color: C.green }}> o que e de onde ele vem</b>.</FadeUp>
      </div>
      <Svg>
        <Ondas x={420} y={760} cor={C.red} max={1150} inicio={10} periodo={30} n={4} />
        {/* sirene */}
        <rect x={360} y={760} width={120} height={50} rx={10} fill={C.panel} stroke={C.line} strokeWidth={3} />
        <path d="M375 760 Q420 690 465 760 Z" fill={pisca ? C.red : C.blue} />
        <circle cx={420} cy={735} r={60} fill={pisca ? C.red : C.blue} opacity={0.25} />
        {/* pessoa */}
        <circle cx={1500} cy={700} r={36} fill={C.text} />
        <path d="M1440 830 Q1500 740 1560 830 Z" fill={C.text} />
        <g transform={`translate(1580 620) scale(${duvida})`}>
          <rect x={0} y={-50} width={210} height={70} rx={20} fill={C.panel} stroke={C.green} strokeWidth={3} />
          <text x={105} y={-4} fill={C.green} fontSize={32} fontFamily={FONT} textAnchor="middle" fontWeight={700}>de onde?</text>
        </g>
      </Svg>
    </Cena>
  );
};

// ---------------------------------------------------------------- 3. Direção
const MICS = [
  { nome: "Front", ang: 0 },
  { nome: "Right", ang: 90 },
  { nome: "Back", ang: 180 },
  { nome: "Left", ang: 270 },
];
export const Direcao = () => {
  const f = useCurrentFrame();
  const cx = 1250, cy = 560, rMic = 190, rMot = 120;
  const [sx, sy] = polar(cx, cy, 560, 60);
  const vel = 6, emissao = 20;
  const hits = MICS.map((m) => {
    const [x, y] = polar(cx, cy, rMic, m.ang);
    return { ...m, x, y, t: emissao + Math.hypot(x - sx, y - sy) / vel };
  });
  const ordem = [...hits].sort((a, b) => a.t - b.t).map((h) => h.nome);
  const setores = useSp(170);
  const destaque = useSp(220);
  const vibra = f > 250 ? Math.sin(f * 2.6) * 5 : 0;
  return (
    <Cena titulo="Captar + Localizar" passo="02">
      <div style={{ position: "absolute", top: 260, left: 110, width: 640, fontSize: 34, lineHeight: 1.5 }}>
        {[
          [10, C.blue, "4 microfones", "ao redor do corpo captam o som"],
          [100, C.yellow, "GCC-PHAT", " - compara os atrasos entre eles"],
          [170, C.muted, "8 setores de 45°", "dividem o espaço em volta"],
          [250, C.orange, "Os motores", "do lado do som vibram (no setor diagonal, os 2 vizinhos)"],
        ].map(([d, cor, a, b]) => (
          <FadeUp key={a as string} delay={d as number} style={{ marginBottom: 30 }}>
            <b style={{ color: cor as string }}>{a}</b> <span style={{ color: C.text }}>{b}</span>
          </FadeUp>
        ))}
      </div>
      <Svg>
        {/* setores */}
        {Array.from({ length: 8 }).map((_, i) => {
          const a1 = i * 45 - 22.5, a2 = a1 + 45, r = 330;
          const [x1, y1] = polar(cx, cy, r, a1);
          const [x2, y2] = polar(cx, cy, r, a2);
          const ativo = i === 1;
          return (
            <path key={i} d={`M${cx} ${cy} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`}
              fill={ativo ? C.orange : C.panel} fillOpacity={ativo ? 0.35 * destaque : 0.5 * setores}
              stroke={C.line} strokeOpacity={setores} strokeWidth={2} />
          );
        })}
        {/* frente de onda vinda da fonte */}
        {[0, 1, 2].map((k) => {
          const r = (f - emissao - k * 14) * vel;
          return r > 0 && r < 1100 ? <circle key={k} cx={sx} cy={sy} r={r} fill="none" stroke={C.red} strokeWidth={4 - k} opacity={0.7 * (1 - r / 1100)} /> : null;
        })}
        <circle cx={sx} cy={sy} r={26} fill={C.red} />
        <text x={sx} y={sy - 44} fill={C.red} fontSize={30} fontFamily={FONT} textAnchor="middle" fontWeight={700}>sirene</text>
        {/* corpo visto de cima */}
        <circle cx={cx} cy={cy} r={70} fill={C.panel} stroke={C.text} strokeWidth={3} />
        <path d={`M${cx - 18} ${cy - 66} L${cx} ${cy - 96} L${cx + 18} ${cy - 66} Z`} fill={C.text} />
        {/* motores */}
        {MICS.map((m) => {
          const [x, y] = polar(cx, cy, rMot, m.ang);
          const on = (m.ang === 0 || m.ang === 90) && f > 250;
          const dx = on ? vibra : 0;
          return (
            <g key={m.nome}>
              {on && <Ondas x={x} y={y} cor={C.orange} max={70} inicio={250} periodo={12} n={3} />}
              <rect x={x - 20 + dx} y={y - 14} width={40} height={28} rx={8} fill={on ? C.orange : C.line} />
            </g>
          );
        })}
        {/* microfones */}
        {hits.map((h) => {
          const aceso = f >= h.t;
          const p = interpolate(f, [h.t, h.t + 10], [0, 1], clamp);
          const [lx, ly] = polar(cx, cy, rMic + 48, h.ang);
          const ancora = h.ang === 90 ? "start" : h.ang === 270 ? "end" : "middle";
          return (
            <g key={h.nome}>
              <circle cx={h.x} cy={h.y} r={24 + p * 6} fill={aceso ? C.blue : C.panel} stroke={C.blue} strokeWidth={3} />
              <text x={lx} y={ly + 10} fill={C.text} fontSize={26} fontFamily={FONT} textAnchor={ancora}>{h.nome}</text>
              {aceso && (
                <text x={h.x} y={h.y + 9} fill={C.bg} fontSize={24} fontFamily={FONT} textAnchor="middle" fontWeight={800} opacity={p}>
                  {ordem.indexOf(h.nome) + 1}º
                </text>
              )}
            </g>
          );
        })}
      </Svg>
    </Cena>
  );
};

// ---------------------------------------------------------------- 4. Classificação
const CLASSES: [string, number, number][] = [
  ["Sirene", 3, 0.91], ["Buzina", 3, 0.04], ["Alarme", 3, 0.02], ["Tiro ou explosão", 3, 0.01],
  ["Grito ou choro", 3, 0.01], ["Impacto", 2, 0.01], ["Trem", 2, 0.01], ["Ferramenta", 1, 0.01],
  ["Veículo", 1, 0.02], ["Aeronave", 0, 0.01], ["Animal", 0, 0.01], ["Chuva ou trovão", 0, 0.01],
  ["Fala ou multidão", 0, 0.01], ["Música", 0, 0.01], ["Silêncio ou fundo", 0, 0.01],
];
const COR_URG = [C.muted, C.yellow, C.orange, C.red];
export const Classificacao = () => {
  const f = useCurrentFrame();
  const cols = 30, rows = 14, cw = 17, ch = 17, x0 = 110, y0 = 330;
  const visiveis = interpolate(f, [10, 100], [0, cols], clamp);
  const fluxo = -f * 3;
  const vence = useSp(230, 14);
  return (
    <Cena titulo="Classificar no próprio aparelho" passo="03">
      <FadeUp delay={5} style={{ position: "absolute", top: 270, left: x0, fontSize: 28, color: C.muted }}>
        janela de áudio · 16 kHz
      </FadeUp>
      <Svg>
        {Array.from({ length: cols }).map((_, c) =>
          Array.from({ length: rows }).map((_, r) => {
            if (c > visiveis) return null;
            const sirene = Math.exp(-(((r - 4 - 2 * Math.sin(c / 3)) / 1.6) ** 2));
            const v = Math.min(1, sirene + random(`${c}-${r}`) * 0.25);
            return <rect key={`${c}-${r}`} x={x0 + c * cw} y={y0 + (rows - r) * ch} width={cw - 2} height={ch - 2} rx={2}
              fill={v > 0.6 ? C.yellow : v > 0.35 ? C.orange : C.blue} opacity={0.15 + v * 0.85} />;
          }),
        )}
        {[
          [80, 790, "YAMNet", "embeddings"],
          [130, 1000, "MLP", "15 categorias"],
        ].map(([d, x, a, b]) => (
          <Caixa key={a as string} delay={d as number} x={x as number} y={400} w={170} titulo={a as string} sub={b as string} />
        ))}
        {[[640, 780, 80], [960, 990, 130], [1170, 1230, 160]].map(([a, b, d]) => (
          <line key={a} x1={a} y1={475} x2={b} y2={475} stroke={C.green} strokeWidth={4} strokeDasharray="12 10"
            strokeDashoffset={fluxo} opacity={interpolate(f, [d, d + 15], [0, 1], clamp)} />
        ))}
      </Svg>
      <FadeUp delay={140} style={{ position: "absolute", left: 790, top: 600, width: 380, fontSize: 26, color: C.muted, textAlign: "center" }}>
        Edge Impulse no ESP32-S3,<br />sem internet
      </FadeUp>
      <div style={{ position: "absolute", left: 1250, top: 215, width: 560 }}>
        {CLASSES.map(([nome, urg, prob], i) => {
          const p = interpolate(f, [160 + i * 2, 210 + i * 2], [0, prob], clamp);
          const top = i === 0;
          return (
            <FadeUp key={nome} delay={150 + i * 3} dist={15}
              style={{ display: "flex", alignItems: "center", height: 46, fontSize: 25, gap: 14,
                transform: top ? `scale(${1 + vence * 0.06})` : undefined, transformOrigin: "left center" }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: COR_URG[urg] }} />
              <span style={{ width: 230, color: top && vence > 0.5 ? C.text : C.muted, fontWeight: top ? 700 : 400 }}>{nome}</span>
              <div style={{ flex: 1, height: 16, background: C.line, borderRadius: 8, overflow: "hidden" }}>
                <div style={{ width: `${p * 100}%`, height: "100%", background: top ? C.red : C.blue, boxShadow: top ? `0 0 ${20 * vence}px ${C.red}` : undefined }} />
              </div>
              <span style={{ width: 70, textAlign: "right", color: top ? C.text : C.muted }}>{Math.round(p * 100)}%</span>
            </FadeUp>
          );
        })}
      </div>
      <Legenda delay={240}>
        Resultado: <b style={{ color: C.red }}>sirene</b>, urgência 3
      </Legenda>
    </Cena>
  );
};
const Caixa: React.FC<{ delay: number; x: number; y: number; w: number; titulo: string; sub: string; cor?: string }> = ({
  delay, x, y, w, titulo, sub, cor = C.green,
}) => {
  const p = useSp(delay, 14);
  return (
    <g transform={`translate(${x + w / 2} ${y + 75}) scale(${p}) translate(${-x - w / 2} ${-y - 75})`} opacity={Math.min(1, p * 1.5)}>
      <rect x={x} y={y} width={w} height={150} rx={20} fill={C.panel} stroke={cor} strokeWidth={3} />
      <text x={x + w / 2} y={y + 68} fill={C.text} fontSize={34} fontWeight={700} fontFamily={FONT} textAnchor="middle">{titulo}</text>
      <text x={x + w / 2} y={y + 108} fill={C.muted} fontSize={22} fontFamily={FONT} textAnchor="middle">{sub}</text>
    </g>
  );
};

// ---------------------------------------------------------------- 5. Urgência
const NIVEIS = [
  { n: 3, pct: 100, pwm: 255, sons: "sirene · buzina · alarme · tiro/explosão · grito" },
  { n: 2, pct: 71, pwm: 180, sons: "impacto · trem" },
  { n: 1, pct: 39, pwm: 100, sons: "ferramenta · veículo" },
  { n: 0, pct: 0, pwm: 0, sons: "aeronave · animal · clima · fala · música · silêncio" },
];
export const Urgencia = () => {
  const f = useCurrentFrame();
  return (
    <Cena titulo="Mais urgente, vibra mais forte" passo="04">
      {NIVEIS.map((l, i) => {
        const d = 20 + i * 35;
        const p = interpolate(f, [d + 10, d + 50], [0, l.pct], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
        const cor = COR_URG[l.n];
        const tremor = f > d + 50 ? Math.sin(f * 2.4) * (l.pct / 100) * 6 : 0;
        return (
          <FadeUp key={l.n} delay={d} style={{ position: "absolute", top: 260 + i * 190, left: 110, right: 110, display: "flex", alignItems: "center", gap: 36 }}>
            <div style={{ width: 92, height: 92, borderRadius: 46, background: `${cor}22`, border: `4px solid ${cor}`, color: cor, fontSize: 48, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>
              {l.n}
            </div>
            <div style={{ width: 640 }}>
              <div style={{ height: 40, background: C.line, borderRadius: 20, overflow: "hidden" }}>
                <div style={{ width: `${p}%`, height: "100%", background: cor, borderRadius: 20 }} />
              </div>
              <div style={{ fontSize: 24, color: C.muted, marginTop: 10 }}>PWM {l.pct ? Math.round((p / l.pct) * l.pwm) : 0} de 255</div>
            </div>
            <div style={{ width: 130, fontSize: 46, fontWeight: 700, color: l.pct ? C.text : C.muted }}>
              {l.pct ? `${Math.round(p)}%` : "—"}
            </div>
            <div style={{ width: 60, height: 44, borderRadius: 10, background: l.pct ? cor : C.line, transform: `translateX(${tremor}px)` }} />
            <div style={{ flex: 1, fontSize: 30, color: C.text }}>{l.sons}</div>
          </FadeUp>
        );
      })}
    </Cena>
  );
};

// ---------------------------------------------------------------- 6. Firmware
export const Firmware = () => {
  const f = useCurrentFrame();
  const x0 = 640, x1 = 1810;
  const cabeca = interpolate(f, [30, 250], [x0, x1], clamp);
  const queda = [1060, 1360];
  const lanes = [
    { nome: "loop()", desc: "classifica e estima a direção", cor: C.green, y: 300 },
    { nome: "tarefa motor", desc: "a única que toca nos motores", cor: C.orange, y: 480 },
    { nome: "tarefa net", desc: "Wi-Fi, MQTT e publicação", cor: C.blue, y: 660 },
  ];
  const alerta = useSp(150);
  return (
    <Cena titulo="Firmware: a rede fica fora do caminho" passo="05">
      {lanes.map((l, i) => (
        <FadeUp key={l.nome} delay={5 + i * 10} style={{ position: "absolute", left: 110, top: l.y - 10, width: 500 }}>
          <div style={{ fontSize: 38, fontWeight: 700, color: l.cor, fontFamily: "Ubuntu Mono, monospace" }}>{l.nome}</div>
          <div style={{ fontSize: 26, color: C.muted, marginTop: 6 }}>{l.desc}</div>
        </FadeUp>
      ))}
      <Svg>
        <defs>
          <clipPath id="ate-cabeca"><rect x={0} y={0} width={cabeca} height={1080} /></clipPath>
        </defs>
        {lanes.map((l) => <line key={l.nome} x1={x0} y1={l.y + 30} x2={x1} y2={l.y + 30} stroke={C.line} strokeWidth={2} />)}
        <g clipPath="url(#ate-cabeca)">
          {Array.from({ length: 12 }).map((_, k) => (
            <rect key={k} x={x0 + k * 98} y={300} width={88} height={60} rx={10} fill={C.green} opacity={0.85} />
          ))}
          {[860, 1250, 1600].map((x) => (
            <g key={x}>
              <rect x={x} y={480} width={140} height={60} rx={10} fill={C.orange} />
              <text x={x + 70} y={520} fill={C.bg} fontSize={24} fontWeight={700} fontFamily={FONT} textAnchor="middle">vibra</text>
            </g>
          ))}
          <rect x={x0} y={660} width={queda[0] - x0} height={60} rx={10} fill={C.blue} opacity={0.85} />
          <rect x={queda[1]} y={660} width={x1 - queda[1]} height={60} rx={10} fill={C.blue} opacity={0.85} />
          <rect x={queda[0] + 10} y={660} width={queda[1] - queda[0] - 20} height={60} rx={10} fill="none" stroke={C.red} strokeWidth={3} strokeDasharray="10 8" />
          {[1100, 1160, 1260].map((x) => <circle key={x} cx={x} cy={690} r={9} fill={C.red} />)}
          <text x={(queda[0] + queda[1]) / 2} y={760} fill={C.red} fontSize={26} fontFamily={FONT} textAnchor="middle">Wi-Fi caiu · tenta de novo com recuo</text>
        </g>
        <rect x={queda[0]} y={270} width={queda[1] - queda[0]} height={300} rx={16} fill="none" stroke={C.green} strokeWidth={3} opacity={alerta} />
        <text x={(queda[0] + queda[1]) / 2} y={258} fill={C.green} fontSize={26} fontFamily={FONT} textAnchor="middle" opacity={alerta}>som e motor seguem</text>
        <line x1={cabeca} y1={260} x2={cabeca} y2={740} stroke={C.text} strokeWidth={3} opacity={0.7} />
      </Svg>
      <Legenda delay={200}>
        Sem rede, a detecção é descartada, e a placa <b>não reinicia</b>.
      </Legenda>
    </Cena>
  );
};

// ---------------------------------------------------------------- 7. Pipeline
const NOS = [
  { t: "ESP32-S3", s: "classifica e vibra", cor: C.green },
  { t: "Mosquitto", s: "MQTT", cor: C.blue },
  { t: "n8n", s: "workflows", cor: C.orange },
  { t: "TimescaleDB", s: "séries temporais", cor: C.yellow },
  { t: "Grafana", s: "painéis e alertas", cor: C.red },
];
export const Pipeline = () => {
  const f = useCurrentFrame();
  const y = 400, w = 270, h = 140;
  const xs = NOS.map((_, i) => 230 + i * 365);
  const ini = xs[0] + w / 2, fim = xs[4] - w / 2;
  const hermes = useSp(220, 14);
  const painel = useSp(170);
  return (
    <Cena titulo="Do aparelho ao painel" passo="06">
      <FadeUp delay={10} style={{ position: "absolute", top: 95, right: 110, fontSize: 26, color: C.muted, border: `2px solid ${C.line}`, borderRadius: 14, padding: "10px 22px" }}>
        tudo em Docker Compose
      </FadeUp>
      <Svg>
        {xs.slice(0, -1).map((x, i) => {
          const d = 30 + i * 15;
          const p = interpolate(f, [d, d + 20], [0, 1], clamp);
          const a = x + w / 2, b = xs[i + 1] - w / 2;
          return <line key={i} x1={a} y1={y + h / 2} x2={a + (b - a) * p} y2={y + h / 2} stroke={C.line} strokeWidth={5} />;
        })}
        <text x={(xs[0] + xs[1]) / 2} y={y - 24} fill={C.muted} fontSize={22} fontFamily="Ubuntu Mono, monospace" textAnchor="middle" opacity={interpolate(f, [60, 80], [0, 1], clamp)}>
          sound/inference
        </text>
        {/* pacotes de detecção */}
        {Array.from({ length: 6 }).map((_, k) => {
          const t = (f - 90 - k * 40) / 100;
          if (t < 0 || t > 1) return null;
          return <circle key={k} cx={ini + (fim - ini) * t} cy={y + h / 2} r={13} fill={C.green} opacity={Math.min(1, (1 - t) * 6)} />;
        })}
        {/* comando de volta ao aparelho */}
        {(() => {
          const t = (f - 300) / 70;
          const a = xs[2], b = xs[0];
          return (
            <g opacity={interpolate(f, [280, 300], [0, 1], clamp)}>
              <path d={`M${a} ${y + h} Q${(a + b) / 2} ${y + h + 120} ${b} ${y + h}`} fill="none" stroke={C.orange} strokeWidth={3} strokeDasharray="10 8" />
              <text x={(a + b) / 2} y={y + h + 110} fill={C.orange} fontSize={22} fontFamily="Ubuntu Mono, monospace" textAnchor="middle">sound/cmd</text>
              {t > 0 && t < 1 && (() => {
                const u = 1 - t, px = u * u * a + 2 * u * t * ((a + b) / 2) + t * t * b, py = u * u * (y + h) + 2 * u * t * (y + h + 120) + t * t * (y + h);
                return <circle cx={px} cy={py} r={11} fill={C.orange} />;
              })()}
            </g>
          );
        })()}
        {/* Hermes */}
        <g opacity={hermes}>
          <line x1={xs[2]} y1={y + h} x2={xs[2]} y2={760} stroke={C.blue} strokeWidth={3} strokeDasharray="8 8" strokeDashoffset={-f * 2} />
        </g>
        {NOS.map((n, i) => <No key={n.t} delay={10 + i * 15} x={xs[i] - w / 2} y={y} w={w} h={h} {...n} />)}
        {/* mini painel do Grafana */}
        <g opacity={painel}>
          <rect x={xs[4] - w / 2} y={600} width={w} height={170} rx={14} fill={C.panel} stroke={C.line} strokeWidth={2} />
          {Array.from({ length: 9 }).map((_, k) => {
            const alt = (0.3 + random(`g${k}`) * 0.7) * 120 * interpolate(f, [180 + k * 4, 220 + k * 4], [0, 1], clamp);
            return <rect key={k} x={xs[4] - w / 2 + 22 + k * 26} y={750 - alt} width={18} height={alt} rx={4} fill={k === 6 ? C.red : C.blue} />;
          })}
        </g>
      </Svg>
      <div style={{ position: "absolute", left: xs[2] - 210, top: 760, width: 420, opacity: hermes, transform: `scale(${0.8 + hermes * 0.2})` }}>
        <div style={{ background: C.panel, border: `3px solid ${C.blue}`, borderRadius: 20, padding: "18px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 34, fontWeight: 700 }}>Hermes</div>
          <div style={{ fontSize: 22, color: C.muted, marginTop: 4 }}>avisa e recebe instruções do usuário</div>
        </div>
      </div>
      <Legenda delay={330}>
        O núcleo funciona <b style={{ color: C.green }}>sem servidor</b>; o resto é monitoramento.
      </Legenda>
    </Cena>
  );
};
const No: React.FC<{ delay: number; x: number; y: number; w: number; h: number; t: string; s: string; cor: string }> = ({
  delay, x, y, w, h, t, s, cor,
}) => {
  const p = useSp(delay, 14);
  return (
    <g transform={`translate(${x + w / 2} ${y + h / 2}) scale(${p}) translate(${-x - w / 2} ${-y - h / 2})`} opacity={Math.min(1, p * 1.5)}>
      <rect x={x} y={y} width={w} height={h} rx={22} fill={C.panel} stroke={cor} strokeWidth={4} />
      <text x={x + w / 2} y={y + 64} fill={C.text} fontSize={34} fontWeight={700} fontFamily={FONT} textAnchor="middle">{t}</text>
      <text x={x + w / 2} y={y + 102} fill={C.muted} fontSize={22} fontFamily={FONT} textAnchor="middle">{s}</text>
    </g>
  );
};

// ---------------------------------------------------------------- 8. Encerramento
export const Encerramento = () => {
  const sobe = useSp(80);
  const logo = useSp(95, 14);
  const itens = [
    { t: "Captar", cor: C.blue, icone: <path d="M-18 -50 a18 18 0 0 1 36 0 v40 a18 18 0 0 1 -36 0 Z M-34 -14 a34 34 0 0 0 68 0 M0 20 v22" /> },
    { t: "Classificar", cor: C.green, icone: <path d="M-34 -34 h68 v68 h-68 Z M-14 -14 h28 v28 h-28 Z M-20 -34 v-14 M0 -34 v-14 M20 -34 v-14 M-20 34 v14 M0 34 v14 M20 34 v14" /> },
    { t: "Vibrar", cor: C.orange, icone: <path d="M-20 -36 h40 v72 h-40 Z M-42 -24 l-8 12 8 12 -8 12 M42 -24 l8 12 -8 12 8 12" /> },
  ];
  return (
    <Cena>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", gap: 160, transform: `translateY(${-sobe * 150}px) scale(${1 - sobe * 0.25})` }}>
          {itens.map((it, i) => (
            <FadeUp key={it.t} delay={10 + i * 18} style={{ textAlign: "center" }}>
              <svg width={160} height={160} viewBox="-80 -80 160 160">
                <circle r={74} fill={`${it.cor}22`} stroke={it.cor} strokeWidth={4} />
                <g fill="none" stroke={it.cor} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">{it.icone}</g>
              </svg>
              <div style={{ fontSize: 44, fontWeight: 700, marginTop: 18 }}>{it.t}</div>
            </FadeUp>
          ))}
        </div>
        <div style={{ position: "absolute", top: 600, textAlign: "center", opacity: logo, transform: `scale(${0.8 + logo * 0.2})` }}>
          <div style={{ fontSize: 150, fontWeight: 800, letterSpacing: 8 }}>
            ELEX<span style={{ color: C.green }}>20</span>
          </div>
          <div style={{ fontSize: 36, color: C.muted, marginTop: 4 }}>Percepção sonora por vibração</div>
        </div>
      </AbsoluteFill>
    </Cena>
  );
};
