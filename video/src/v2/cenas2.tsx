import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame } from "remotion";
import { C, FONT, useSp } from "../ui";
import { Camera, Cartao, clamp, Contador, easeOut, Fala, MONO, Ondas, Palco, polar, Svg, Titulo } from "./kit";

const COR_URG = [C.muted, C.yellow, C.orange, C.red];

// ============================================================ 5. Classificação
const CLASSES: [string, number, number][] = [
  ["Sirene", 3, 0.83], ["Buzina", 3, 0.04], ["Alarme", 3, 0.05], ["Tiro ou explosão", 3, 0.01],
  ["Grito ou choro", 3, 0.01], ["Impacto", 2, 0.0], ["Trem", 2, 0.01], ["Ferramenta", 1, 0.01],
  ["Veículo", 1, 0.01], ["Aeronave", 0, 0.02], ["Animal", 0, 0.01], ["Chuva ou trovão", 0, 0.0],
  ["Fala ou multidão", 0, 0.0], ["Música", 0, 0.03],
];
export const Classificacao = () => {
  const f = useCurrentFrame();
  const fluxo = -f * 4;
  const vence = useSp(300, 14);
  // espectrograma MFE: 40 filtros × colunas
  const cols = 36, rows = 20, cw = 12, ch = 12, sx = 110, sy = 430;
  const visiveis = interpolate(f, [60, 150], [0, cols], clamp);
  const camadas = [
    { n: 32, x: 650, h: 300 },
    { n: 64, x: 810, h: 230 },
    { n: 128, x: 970, h: 160 },
  ];
  const limiar = 0.6, bx = 1270, bw = 360;
  return (
    <Palco brilho="#15284a">
      <Titulo passo="O QUE É O SOM?">Uma rede neural dentro do ESP32-S3</Titulo>
      <Svg>
        {/* onda contínua com a janela de 975 ms */}
        {(() => {
          const pts = Array.from({ length: 190 }).map((_, k) => {
            const x = 110 + k * 5.7;
            const sir = Math.sin((k + f * 2) * 0.5) * (18 + 14 * Math.sin((k + f * 2) * 0.03));
            return `${x},${290 + sir + (random(`w${k}`) - 0.5) * 10}`;
          });
          const jx = interpolate(f, [10, 50], [110, 520], { ...clamp, easing: easeOut });
          return (
            <>
              <polyline points={pts.join(" ")} fill="none" stroke={C.blue} strokeWidth={2.5} opacity={0.8} />
              <rect x={jx} y={240} width={330} height={100} rx={10} fill={`${C.green}22`} stroke={C.green} strokeWidth={3} />
              <text x={jx + 165} y={232} fill={C.green} fontSize={22} fontFamily={MONO} textAnchor="middle">janela 975 ms · 16 kHz · mono</text>
            </>
          );
        })()}
        {Array.from({ length: cols }).map((_, c) =>
          Array.from({ length: rows }).map((_, r) => {
            if (c > visiveis) return null;
            const s = Math.exp(-(((r - 9 - 4 * Math.sin(c / 4)) / 2.2) ** 2));
            const v = Math.min(1, s + random(`${c}-${r}`) * 0.3);
            return <rect key={`${c}-${r}`} x={sx + c * cw} y={sy + (rows - r) * ch} width={cw - 1} height={ch - 1}
              fill={v > 0.65 ? C.yellow : v > 0.4 ? C.orange : "#3a2a8a"} opacity={0.2 + v * 0.8} />;
          }),
        )}
        <text x={sx} y={sy + rows * ch + 50} fill={C.muted} fontSize={22} fontFamily={FONT}>MFE - 40 filtros - 3.840 características</text>
        {/* camadas convolucionais em perspectiva */}
        {camadas.map((L, i) => {
          const p = interpolate(f, [130 + i * 25, 160 + i * 25], [0, 1], { ...clamp, easing: easeOut });
          const cy = 560;
          return (
            <g key={L.n} opacity={p}>
              {Array.from({ length: 6 }).map((_, k) => {
                const pulso = (Math.sin(f * 0.25 - k * 0.6 - i) + 1) / 2;
                return (
                  <rect key={k} x={L.x + k * 9} y={cy - L.h / 2 - k * 9} width={90} height={L.h} rx={6}
                    fill={`rgba(61,220,151,${0.06 + pulso * 0.12})`} stroke={C.green} strokeOpacity={0.4 + pulso * 0.5} strokeWidth={2}
                    transform={`skewY(-8)`} style={{ transformOrigin: `${L.x}px ${cy}px` }} />
                );
              })}
              <text x={L.x + 70} y={cy + L.h / 2 + 50} fill={C.text} fontSize={24} fontFamily={MONO} textAnchor="middle">{L.n}</text>
            </g>
          );
        })}
        <text x={880} y={810} fill={C.muted} fontSize={22} fontFamily={FONT} textAnchor="middle" opacity={interpolate(f, [200, 220], [0, 1], clamp)}>
          CNN quantizada (int8) · Edge Impulse
        </text>
        {[[560, 640, 120], [1110, 1240, 210]].map(([a, b, d]) => (
          <line key={a} x1={a} y1={560} x2={b} y2={560} stroke={C.green} strokeWidth={4} strokeDasharray="12 10"
            strokeDashoffset={fluxo} opacity={interpolate(f, [d, d + 15], [0, 1], clamp)} />
        ))}
        {/* limiar de confiança */}
        <g opacity={interpolate(f, [270, 290], [0, 1], clamp)}>
          <line x1={bx + 200 + bw * limiar} y1={255} x2={bx + 200 + bw * limiar} y2={850} stroke={C.text} strokeWidth={2} strokeDasharray="6 6" />
          <text x={bx + 200 + bw * limiar} y={245} fill={C.text} fontSize={20} fontFamily={MONO} textAnchor="middle">limiar 0,60 (0,30–0,99)</text>
        </g>
      </Svg>
      <div style={{ position: "absolute", left: bx, top: 270, width: 560 }}>
        {CLASSES.map(([nome, urg, prob], i) => {
          const p = interpolate(f, [230 + i, 280 + i], [0, prob], { ...clamp, easing: easeOut });
          const top = i === 0;
          return (
            <div key={nome} style={{ display: "flex", alignItems: "center", height: 41, fontSize: 23, gap: 12, opacity: interpolate(f, [215 + i * 2, 230 + i * 2], [0, 1], clamp),
              transform: top ? `scale(${1 + vence * 0.06})` : undefined, transformOrigin: "left center" }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: COR_URG[urg] }} />
              <span style={{ width: 176, color: top && vence > 0.5 ? C.text : C.muted, fontWeight: top ? 700 : 400 }}>{nome}</span>
              <div style={{ width: bw, height: 14, background: C.line, borderRadius: 7, overflow: "hidden" }}>
                <div style={{ width: `${p * 100}%`, height: "100%", background: top ? C.red : C.blue, boxShadow: top ? `0 0 ${20 * vence}px ${C.red}` : undefined }} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 110, top: 900, display: "flex", gap: 18 }}>
        {["≈ 47 ms por janela", "13 kB de RAM", "88 kB de flash", "sem internet"].map((t, i) => (
          <Cartao key={t} de={320 + i * 8} cor={i === 3 ? C.green : C.line} style={{ padding: "12px 24px", fontSize: 26 }}>{t}</Cartao>
        ))}
      </div>
      <div style={{ position: "absolute", right: 110, top: 900, opacity: vence, fontSize: 34 }}>
        <b style={{ color: C.red }}>Sirene</b> - urgência 3 - acima do limiar
      </div>
    </Palco>
  );
};

// ============================================================ 6. Urgência
const NIVEIS = [
  { n: 3, pwm: 255, sons: "sirene - buzina - alarme - tiro/explosão - grito" },
  { n: 2, pwm: 180, sons: "impacto - trem" },
  { n: 1, pwm: 100, sons: "ferramenta - veículo" },
  { n: 0, pwm: 0, sons: "aeronave - animal - chuva - fala - música" },
];
export const Urgencia = () => {
  const f = useCurrentFrame();
  return (
    <Palco brilho="#2a1f3c">
      <Titulo passo="QUÃO URGENTE?" cor={C.orange}>Mais urgente, vibra mais forte</Titulo>
      {NIVEIS.map((l, i) => {
        const d = 20 + i * 30;
        const o = interpolate(f, [d, d + 15], [0, 1], clamp);
        const duty = l.pwm / 255;
        const cor = COR_URG[l.n];
        const amp = duty * interpolate(f, [d + 20, d + 40], [0, 1], clamp);
        const tremor = Math.sin(f * 2.4) * amp * 7;
        const y = 270 + i * 175;
        const ox = 870, ow = 460, per = 46;
        const pwm = Array.from({ length: 11 }).map((_, k) => {
          const x0 = ox + k * per - ((f * 2) % per);
          return `L${x0} 60 L${x0} ${60 - 50 * (duty > 0 ? 1 : 0)} L${x0 + per * duty} ${60 - 50 * (duty > 0 ? 1 : 0)} L${x0 + per * duty} 60`;
        }).join(" ");
        return (
          <div key={l.n} style={{ position: "absolute", top: y, left: 110, right: 110, height: 140, opacity: o, transform: `translateX(${(1 - o) * -60}px)` }}>
            <div style={{ position: "absolute", left: 0, top: 22, width: 92, height: 92, borderRadius: 46, background: `${cor}22`, border: `4px solid ${cor}`, color: cor, fontSize: 48, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{l.n}</div>
            <div style={{ position: "absolute", left: 130, top: 30, width: 600, fontSize: 30 }}>{l.sons}</div>
            <div style={{ position: "absolute", left: 130, top: 76, fontSize: 24, color: C.muted, fontFamily: MONO }}>PWM {l.pwm}/255</div>
            <svg width={1700} height={140} style={{ position: "absolute", left: -110, top: 0 }}>
              <defs><clipPath id={`osc${i}`}><rect x={ox} y={0} width={ow} height={140} /></clipPath></defs>
              <rect x={ox - 10} y={0} width={ow + 20} height={80} rx={10} fill="rgba(10,15,28,0.8)" stroke={C.line} />
              <path d={`M${ox} 60 ${pwm}`} fill="none" stroke={duty ? cor : C.muted} strokeWidth={3} clipPath={`url(#osc${i})`} transform="translate(0 6)" />
              <g transform={`translate(${1480 + tremor} 40)`}>
                {amp > 0.05 && <Ondas x={0} y={0} cor={cor} max={40 + 50 * duty} inicio={d + 20} periodo={10} n={3} op={0.6} />}
                <circle r={30} fill={duty ? cor : C.line} />
                <circle r={11} fill={C.bg} opacity={0.5} />
              </g>
              <text x={1600} y={52} fill={duty ? C.text : C.muted} fontSize={40} fontWeight={700} fontFamily={FONT}>{duty ? `${Math.round(duty * 100)}%` : "—"}</text>
            </svg>
          </div>
        );
      })}
      <Fala de={170}>PWM de 8 bits a 20 kHz · vibra <b>600 ms</b> (ajustável de 100 a 2000) · 300 ms entre vibrações</Fala>
    </Palco>
  );
};

// ============================================================ 7. Firmware
export const Firmware = () => {
  const f = useCurrentFrame();
  const x0 = 720, x1 = 1810;
  const cabeca = interpolate(f, [30, 260], [x0, x1], clamp);
  const queda = [1120, 1500];
  const lanes = [
    { nome: "capture", nucleo: 0, prio: 5, desc: "lê os 4 microfones · buffers na PSRAM", cor: C.blue, y: 300 },
    { nome: "net", nucleo: 0, prio: 1, desc: "Wi-Fi (também WPA2-Enterprise) e MQTT", cor: C.blue, y: 420 },
    { nome: "motor", nucleo: 1, prio: 4, desc: "único que mexe nos motores", cor: C.orange, y: 590 },
    { nome: "loop", nucleo: 1, prio: 1, desc: "classifica e acha a direção", cor: C.green, y: 710 },
  ];
  const alerta = useSp(170);
  return (
    <Palco brilho="#162a3d">
      <Titulo passo="FIRMWARE">A rede nunca trava o áudio</Titulo>
      {[0, 1].map((n) => (
        <div key={n} style={{ position: "absolute", left: 90, top: n ? 565 : 275, width: 1740, height: n ? 220 : 220, border: `2px dashed ${C.line}`, borderRadius: 20 }}>
          <div style={{ position: "absolute", top: -18, left: 24, background: C.bg, padding: "0 12px", color: C.muted, fontSize: 22, letterSpacing: 3 }}>NÚCLEO {n}</div>
        </div>
      ))}
      {lanes.map((l, i) => (
        <div key={l.nome} style={{ position: "absolute", left: 120, top: l.y - 6, width: 560, opacity: interpolate(f, [5 + i * 8, 20 + i * 8], [0, 1], clamp) }}>
          <span style={{ fontSize: 36, fontWeight: 700, color: l.cor, fontFamily: MONO }}>{l.nome}</span>
          <span style={{ fontSize: 20, color: C.muted, marginLeft: 14, fontFamily: MONO }}>prioridade {l.prio}</span>
          <div style={{ fontSize: 24, color: C.text, marginTop: 4 }}>{l.desc}</div>
        </div>
      ))}
      <Svg>
        <defs><clipPath id="cab"><rect x={0} y={0} width={cabeca} height={1080} /></clipPath></defs>
        {lanes.map((l) => <line key={l.nome} x1={x0} y1={l.y + 30} x2={x1} y2={l.y + 30} stroke={C.line} strokeWidth={2} />)}
        <g clipPath="url(#cab)">
          {Array.from({ length: 36 }).map((_, k) => <rect key={k} x={x0 + k * 30} y={305} width={22} height={50} rx={5} fill={C.blue} opacity={0.85} />)}
          <rect x={x0} y={425} width={queda[0] - x0} height={50} rx={10} fill={C.blue} opacity={0.6} />
          <rect x={queda[1]} y={425} width={x1 - queda[1]} height={50} rx={10} fill={C.blue} opacity={0.6} />
          <rect x={queda[0] + 6} y={425} width={queda[1] - queda[0] - 12} height={50} rx={10} fill="none" stroke={C.red} strokeWidth={3} strokeDasharray="10 8" />
          {[1160, 1230, 1370].map((x, k) => (
            <g key={x}>
              <circle cx={x} cy={450} r={9} fill={C.red} />
              <text x={x} y={505} fill={C.red} fontSize={18} fontFamily={MONO} textAnchor="middle">{["1 s", "2 s", "4 s"][k]}</text>
            </g>
          ))}
          {Array.from({ length: 7 }).map((_, k) => <rect key={k} x={x0 + 10 + k * 155} y={715} width={140} height={50} rx={10} fill={C.green} opacity={0.85} />)}
          {[1, 3, 5].map((k) => (
            <g key={k}>
              <rect x={x0 + 160 + k * 155} y={595} width={100} height={50} rx={10} fill={C.orange} />
              <text x={x0 + 210 + k * 155} y={628} fill={C.bg} fontSize={22} fontWeight={700} fontFamily={FONT} textAnchor="middle">vibra</text>
            </g>
          ))}
        </g>
        <text x={(queda[0] + queda[1]) / 2} y={410} fill={C.red} fontSize={22} fontFamily={FONT} textAnchor="middle" opacity={cabeca > queda[0] ? 1 : 0}>
          Wi-Fi caiu · tenta de novo com intervalos crescentes
        </text>
        <rect x={queda[0]} y={570} width={queda[1] - queda[0]} height={210} rx={16} fill="none" stroke={C.green} strokeWidth={3} opacity={alerta} />
        <line x1={cabeca} y1={280} x2={cabeca} y2={790} stroke={C.text} strokeWidth={3} opacity={0.7} />
      </Svg>
      <Fala de={210}>Sem rede: <b style={{ color: C.green }}>continua vibrando</b>, não reinicia e descarta essas detecções.</Fala>
    </Palco>
  );
};

// ============================================================ 8. Servidor + assistente
const NOS = [
  { t: "ESP32-S3", s: "sensor", cor: C.green, x: 110, y: 330 },
  { t: "Mosquitto", s: "MQTT", cor: C.blue, x: 410, y: 330 },
  { t: "n8n", s: "valida e grava", cor: C.orange, x: 710, y: 330 },
  { t: "TimescaleDB", s: "histórico", cor: C.yellow, x: 1010, y: 330 },
  { t: "Grafana", s: "painéis e alertas", cor: C.red, x: 1010, y: 620 },
  { t: "Hermes", s: "assistente", cor: "#b18cff", x: 710, y: 620 },
];
const NW = 240, NH = 120;
const centro = (i: number) => [NOS[i].x + NW / 2, NOS[i].y + NH / 2] as const;
const Pacote: React.FC<{ de: [number, number]; ate: [number, number]; ini: number; dur: number; cor: string }> = ({ de, ate, ini, dur, cor }) => {
  const f = useCurrentFrame();
  const t = (f - ini) / dur;
  if (t < 0 || t > 1) return null;
  const e = easeOut(t);
  return <circle cx={de[0] + (ate[0] - de[0]) * e} cy={de[1] + (ate[1] - de[1]) * e} r={12} fill={cor} style={{ filter: `drop-shadow(0 0 10px ${cor})` }} />;
};
const Bolha: React.FC<{ de: number; eu?: boolean; children: React.ReactNode }> = ({ de, eu, children }) => {
  const p = useSp(de, 14);
  return (
    <div style={{ alignSelf: eu ? "flex-end" : "flex-start", maxWidth: 300, background: eu ? "#2b5278" : "#1e2633", borderRadius: 18, padding: "12px 16px", fontSize: 21, lineHeight: 1.35,
      opacity: Math.min(1, p * 2), transform: `scale(${0.7 + p * 0.3})`, transformOrigin: eu ? "right bottom" : "left bottom", marginBottom: 12 }}>
      {children}
    </div>
  );
};
export const Servidor = () => {
  const f = useCurrentFrame();
  const arestas: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]];
  const painel = useSp(140);
  const fone = useSp(60, 16);
  return (
    <Palco brilho="#1b2347">
      <Titulo passo="OPCIONAL · SERVIDOR LOCAL" cor={C.blue}>Histórico, painéis e um assistente</Titulo>
      <Svg>
        {arestas.map(([a, b], k) => {
          const [ax, ay] = centro(a), [bx, by] = centro(b);
          const o = interpolate(f, [20 + k * 10, 35 + k * 10], [0, 1], clamp);
          return <line key={k} x1={ax} y1={ay} x2={bx} y2={by} stroke={C.line} strokeWidth={5} opacity={o} />;
        })}
        <text x={(centro(0)[0] + centro(1)[0]) / 2} y={490} fill={C.muted} fontSize={20} fontFamily={MONO} textAnchor="middle" opacity={interpolate(f, [50, 70], [0, 1], clamp)}>sound/inference</text>
        {[0, 1, 2].map((k) => (
          <g key={k}>
            <Pacote de={centro(0) as [number, number]} ate={centro(1) as [number, number]} ini={70 + k * 50} dur={20} cor={C.green} />
            <Pacote de={centro(1) as [number, number]} ate={centro(2) as [number, number]} ini={90 + k * 50} dur={20} cor={C.green} />
            <Pacote de={centro(2) as [number, number]} ate={centro(3) as [number, number]} ini={110 + k * 50} dur={20} cor={C.green} />
          </g>
        ))}
        <Pacote de={centro(2) as [number, number]} ate={centro(5) as [number, number]} ini={150} dur={20} cor={C.red} />
        {/* comando de volta: n8n → Mosquitto → ESP32 */}
        <g opacity={interpolate(f, [300, 315], [0, 1], clamp)}>
          <path d={`M${centro(2)[0]} ${NOS[2].y} Q${centro(1)[0]} 200 ${centro(0)[0]} ${NOS[0].y}`} fill="none" stroke={C.orange} strokeWidth={3} strokeDasharray="10 8" strokeDashoffset={-f * 2} />
          <text x={centro(1)[0]} y={232} fill={C.orange} fontSize={20} fontFamily={MONO} textAnchor="middle">sound/cmd · confere chave e faixa</text>
        </g>
        {(() => {
          const t = (f - 320) / 50;
          if (t < 0 || t > 1) return null;
          const a = [centro(2)[0], NOS[2].y], m = [centro(1)[0], 200], b = [centro(0)[0], NOS[0].y], u = 1 - t;
          return <circle cx={u * u * a[0] + 2 * u * t * m[0] + t * t * b[0]} cy={u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]} r={12} fill={C.orange} />;
        })()}
        {NOS.map((n, i) => {
          const p = interpolate(f, [5 + i * 8, 25 + i * 8], [0, 1], { ...clamp, easing: easeOut });
          const brilha = i === 0 && f > 370 && f < 400;
          return (
            <g key={n.t} opacity={p} transform={`translate(0 ${(1 - p) * 30})`}>
              <rect x={n.x} y={n.y} width={NW} height={NH} rx={20} fill={C.panel} stroke={n.cor} strokeWidth={brilha ? 7 : 4} style={brilha ? { filter: `drop-shadow(0 0 16px ${C.orange})` } : undefined} />
              <text x={n.x + NW / 2} y={n.y + 55} fill={C.text} fontSize={32} fontWeight={700} fontFamily={FONT} textAnchor="middle">{n.t}</text>
              <text x={n.x + NW / 2} y={n.y + 90} fill={C.muted} fontSize={21} fontFamily={FONT} textAnchor="middle">{n.s}</text>
            </g>
          );
        })}
        {/* mini painel do Grafana */}
        <g opacity={painel}>
          <rect x={1010} y={770} width={NW} height={150} rx={14} fill={C.panel} stroke={C.line} strokeWidth={2} />
          <polyline fill="none" stroke={C.blue} strokeWidth={3}
            points={Array.from({ length: 22 }).map((_, k) => `${1025 + k * 10},${900 - (0.2 + random(`gr${k}`) * 0.7) * 100 * interpolate(f, [150 + k * 2, 180 + k * 2], [0, 1], clamp)}`).join(" ")} />
        </g>
      </Svg>
      <div style={{ position: "absolute", left: 110, top: 520, width: 520, fontSize: 25, color: C.muted, lineHeight: 1.6, opacity: interpolate(f, [60, 80], [0, 1], clamp) }}>
        Tudo em Docker, só no computador local.<br />
        Estado a cada 5 s · eventos guardados 90 dias.<br />
        Alerta assinado (HMAC) para os sons de urgência 3.<br />
        O Hermes só <b style={{ color: C.text }}>lê</b> o banco e nunca fala direto com o sensor.<br />
        Instalador para Windows, macOS e Linux.
      </div>
      {/* celular com o chat */}
      <div style={{ position: "absolute", left: 1440, top: 190, width: 380, height: 780, borderRadius: 50, background: "#0b0e14", border: "6px solid #2a3142", boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
        opacity: fone, transform: `translateY(${(1 - fone) * 200}px) rotate(${(1 - fone) * 8}deg)` }}>
        <div style={{ height: 70, borderBottom: "1px solid #232a38", display: "flex", alignItems: "center", gap: 14, padding: "20px 22px 0" }}>
          <div style={{ width: 40, height: 40, borderRadius: 20, background: "#b18cff", color: C.bg, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>H</div>
          <div><div style={{ fontSize: 22, fontWeight: 700 }}>Hermes</div><div style={{ fontSize: 16, color: C.muted }}>Telegram · Discord</div></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: 18 }}>
          <Bolha de={175}>
            <b style={{ color: C.red }}>ALERTA · urgência 3</b><br />Sirene detectada<br />direção: frente-direita<br /><span style={{ color: C.muted, fontSize: 17 }}>sensor elex-01 · confiança 0,83</span>
          </Bolha>
          <Bolha de={240} eu>Aumenta a vibração para 800 ms</Bolha>
          <Bolha de={285}>Feito: duração de <b>800 ms</b> enviada ao sensor.</Bolha>
          <Bolha de={350} eu>Quais sons hoje?</Bolha>
          <Bolha de={385}>12 buzinas, 3 sirenes e 1 alarme. Pico às 18h.</Bolha>
        </div>
      </div>
    </Palco>
  );
};

// ============================================================ 9. Resultados
const ABREV = ["Sir", "Buz", "Ala", "Tir", "Gri", "Imp", "Tre", "Fer", "Veí", "Aer", "Ani", "Chu", "Fal", "Mús"];
const NOMES = ["Sirene", "Buzina", "Alarme", "Tiro/expl.", "Grito/choro", "Impacto", "Trem", "Ferramenta", "Veículo", "Aeronave", "Animal", "Chuva/trov.", "Fala/mult.", "Música"];
const URG = [3, 3, 3, 3, 3, 2, 2, 1, 1, 0, 0, 0, 0, 0];
const MATRIZ = [
  [83, 1, 5, 1, 1, 0, 1, 1, 1, 2, 1, 0, 0, 3],
  [1, 77, 10, 1, 0, 0, 3, 2, 1, 2, 0, 1, 0, 1],
  [3, 2, 68, 1, 3, 3, 2, 3, 2, 2, 4, 1, 2, 4],
  [1, 2, 13, 41, 2, 7, 5, 3, 2, 7, 4, 9, 2, 2],
  [4, 3, 9, 1, 54, 1, 3, 5, 0, 2, 7, 1, 6, 4],
  [1, 0, 7, 2, 1, 77, 1, 4, 3, 0, 3, 2, 1, 0],
  [4, 2, 4, 2, 1, 1, 55, 4, 3, 13, 2, 5, 2, 2],
  [1, 1, 4, 1, 2, 3, 3, 70, 3, 5, 2, 4, 2, 1],
  [4, 2, 6, 3, 1, 4, 13, 5, 34, 11, 4, 10, 1, 1],
  [1, 1, 1, 1, 0, 0, 5, 1, 2, 87, 0, 0, 0, 0],
  [3, 1, 5, 2, 5, 4, 6, 4, 3, 4, 52, 6, 2, 1],
  [1, 1, 6, 3, 1, 3, 4, 2, 3, 11, 2, 62, 0, 0],
  [2, 1, 5, 1, 10, 2, 8, 4, 2, 2, 7, 2, 51, 2],
  [1, 3, 14, 2, 4, 1, 3, 4, 1, 5, 2, 2, 1, 56],
];
const Medidor: React.FC<{ de: number; valor: number; meta: number }> = ({ de, valor, meta }) => {
  const f = useCurrentFrame();
  const v = interpolate(f, [de, de + 60], [0, valor], { ...clamp, easing: easeOut });
  const arco = (a: number, b: number, r: number) => {
    const [x1, y1] = polar(0, 0, r, -90 + a * 1.8);
    const [x2, y2] = polar(0, 0, r, -90 + b * 1.8);
    return `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const [nx, ny] = polar(0, 0, 120, -90 + v * 1.8);
  const [mx, my] = polar(0, 0, 165, -90 + meta * 1.8);
  return (
    <svg width={380} height={250} viewBox="-190 -180 380 250">
      <path d={arco(0, 100, 140)} stroke={C.line} strokeWidth={26} fill="none" strokeLinecap="round" />
      <path d={arco(0.01, Math.max(0.02, v), 140)} stroke={C.orange} strokeWidth={26} fill="none" strokeLinecap="round" />
      <line x1={polar(0, 0, 125, -90 + meta * 1.8)[0]} y1={polar(0, 0, 125, -90 + meta * 1.8)[1]} x2={mx} y2={my} stroke={C.green} strokeWidth={6} />
      <text x={mx + 43} y={-128} fill={C.green} fontSize={20} fontFamily={FONT} textAnchor="end">meta {meta}%</text>
      <line x1={0} y1={0} x2={nx} y2={ny} stroke={C.text} strokeWidth={6} strokeLinecap="round" />
      <circle r={12} fill={C.text} />
      <text y={64} fill={C.text} fontSize={54} fontWeight={800} fontFamily={FONT} textAnchor="middle">{Math.round(v)}%</text>
    </svg>
  );
};
export const Resultados = () => {
  const f = useCurrentFrame();
  const cel = 37, mx = 290, my = 300;
  const col = useSp(220);
  const pulso = 0.6 + 0.4 * Math.sin(f * 0.2);
  return (
    <Palco brilho="#1c2240">
      <Titulo passo="RESULTADOS" cor={C.yellow}>O que funcionou e o que falta</Titulo>
      <Svg>
        <text x={mx} y={my - 34} fill={C.muted} fontSize={20} fontFamily={FONT}>Matriz de confusão · CNN int8 embarcada (% por linha)</text>
        {ABREV.map((a, c) => <text key={a} x={mx + c * cel + cel / 2} y={my - 8} fill={C.muted} fontSize={15} fontFamily={FONT} textAnchor="middle">{a}</text>)}
        {NOMES.map((n, r) => (
          <g key={n}>
            <circle cx={mx - 172} cy={my + r * cel + cel / 2} r={6} fill={COR_URG[URG[r]]} />
            <text x={mx - 10} y={my + r * cel + cel / 2 + 6} fill={C.text} fontSize={18} fontFamily={FONT} textAnchor="end">{n}</text>
          </g>
        ))}
        {MATRIZ.map((linha, r) => linha.map((v, c) => {
          const d = 15 + (r + c) * 4;
          const o = interpolate(f, [d, d + 12], [0, 1], clamp);
          const diag = r === c;
          const forte = Math.min(1, v / 85);
          return (
            <g key={`${r}-${c}`} opacity={o}>
              <rect x={mx + c * cel} y={my + r * cel} width={cel - 3} height={cel - 3} rx={5}
                fill={diag ? `rgba(61,220,151,${0.2 + forte * 0.8})` : `rgba(90,169,255,${0.05 + forte * 2.2})`} />
              <text x={mx + c * cel + cel / 2 - 1} y={my + r * cel + cel / 2 + 5} fill={diag ? C.bg : v >= 10 ? C.text : C.muted} fontSize={14} fontWeight={diag ? 800 : 400} fontFamily={FONT} textAnchor="middle">{v}</text>
            </g>
          );
        }))}
        {/* coluna do alarme concentra os erros */}
        <g opacity={col}>
          <rect x={mx + 2 * cel - 4} y={my - 4} width={cel + 5} height={14 * cel + 5} rx={8} fill="none" stroke={C.red} strokeWidth={4} opacity={pulso} />
          <rect x={mx + 2 * cel - 6} y={my + 13 * cel - 6} width={cel + 9} height={cel + 9} rx={8} fill="none" stroke={C.yellow} strokeWidth={4} />
          <text x={mx + 2 * cel + cel / 2} y={my + 14 * cel + 40} fill={C.red} fontSize={22} fontFamily={FONT} textAnchor="middle">música → alarme: 14%</text>
        </g>
      </Svg>
      <div style={{ position: "absolute", left: 900, top: 230, display: "grid", gridTemplateColumns: "440px 440px", gap: 26 }}>
        <Cartao de={60} cor={C.green}>
          <div style={{ fontSize: 22, color: C.muted }}>Acerto por janela · CNN int8</div>
          <div style={{ fontSize: 76, fontWeight: 800, color: C.green }}><Contador de={65} valor={58.5} casas={1} sufixo="%" /></div>
          <div style={{ fontSize: 20, color: C.muted }}>aeronave 87% · sirene 83% · veículo 34%</div>
        </Cartao>
        <Cartao de={130} cor={C.orange} style={{ gridRow: "span 2", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 22, color: C.muted, alignSelf: "flex-start" }}>Sensibilidade · urgência 3</div>
          <div style={{ fontSize: 18, color: C.muted, alignSelf: "flex-start" }}>YAMNet + MLP · 728 clipes · 13,84 h</div>
          <div style={{ marginTop: 30 }}><Medidor de={140} valor={31} meta={85} /></div>
          <div style={{ fontSize: 24, marginTop: 22, textAlign: "center" }}>Ainda <b style={{ color: C.orange }}>longe da meta</b>.<br /><span style={{ color: C.muted, fontSize: 20 }}>buzina 49% · sirene 34% · grito 23%</span></div>
        </Cartao>
        <Cartao de={200} cor={C.blue}>
          <div style={{ fontSize: 22, color: C.muted }}>Falsos alertas por hora</div>
          <div style={{ fontSize: 60, fontWeight: 800 }}>0,51–0,87</div>
          <div style={{ fontSize: 22, color: C.green }}>meta ≤ 2 · atingida</div>
        </Cartao>
        <Cartao de={260} style={{ gridColumn: "span 2", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 22, color: C.muted }}>Testes automatizados · v1.3.0</div>
            <div style={{ fontSize: 36, fontWeight: 800, whiteSpace: "nowrap" }}><Contador de={265} valor={189} /> Python · <Contador de={265} valor={27} /> firmware</div>
          </div>
          <div style={{ fontSize: 22, color: C.muted, textAlign: "right", lineHeight: 1.4 }}>
            Ainda não medidos na placa:<br /><span style={{ color: C.text }}>latência, direção e usuários</span>
          </div>
        </Cartao>
      </div>
      <Fala de={330}>O erro não é confundir sons urgentes entre si, seria o equivalente a <b style={{ color: C.red }}>música virar alarme</b>.</Fala>
    </Palco>
  );
};

// ============================================================ 10. Próximos passos
const PASSOS = [
  "Gravar sons reais de rua com o próprio sensor",
  "Ajuste fino da YAMNet (32–34% em testes preliminares)",
  "Rever a meta de 85% e alertar por urgência",
  "Medir o erro de direção, com ruído e sons simultâneos",
  "Medir o consumo e a autonomia da bateria",
];
export const Passos = () => {
  const f = useCurrentFrame();
  const pts = PASSOS.map((_, i) => [180 + i * 260, i % 2 ? 640 : 460] as const);
  const prog = interpolate(f, [20, 300], [0, PASSOS.length - 1], clamp);
  const k = Math.min(PASSOS.length - 2, Math.floor(prog));
  const t = prog - k;
  const mx = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t;
  const my = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t;
  const comprimento = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  return (
    <Palco brilho="#1a2c3c">
      <Camera de={1} ate={1.04}>
        <Titulo passo="PRÓXIMOS PASSOS">O caminho até a rua</Titulo>
        <Svg>
          <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={C.line} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
          <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={C.green} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round"
            strokeDasharray={comprimento} strokeDashoffset={comprimento * (1 - prog / (PASSOS.length - 1))} style={{ filter: `drop-shadow(0 0 10px ${C.green})` }} />
          {pts.map(([x, y], i) => {
            const on = prog >= i - 0.02;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={on ? 30 : 22} fill={on ? C.green : C.panel} stroke={C.green} strokeWidth={4} />
                <text x={x} y={y + 10} fill={on ? C.bg : C.green} fontSize={28} fontWeight={800} fontFamily={FONT} textAnchor="middle">{i + 1}</text>
              </g>
            );
          })}
          <Ondas x={mx} y={my} cor={C.green} max={70} periodo={12} n={3} />
          <circle cx={mx} cy={my} r={12} fill={C.text} />
        </Svg>
        {PASSOS.map((p, i) => {
          const [x, y] = pts[i];
          const o = interpolate(prog, [i - 0.3, i], [0, 1], clamp);
          const cima = i % 2 === 0;
          return (
            <div key={p} style={{ position: "absolute", left: x - 120, width: 240, top: cima ? y - 170 : y + 50, textAlign: "center", fontSize: 25, lineHeight: 1.3,
              opacity: o, transform: `translateY(${(1 - o) * (cima ? 20 : -20)}px)`, color: i === 6 ? C.orange : C.text, fontWeight: i === 6 ? 700 : 400 }}>
              {p}
            </div>
          );
        })}
      </Camera>
    </Palco>
  );
};

// ============================================================ 11. Encerramento
export const Fim = () => {
  const f = useCurrentFrame();
  const logo = useSp(10, 14);
  const nomes = useSp(50);
  const fim = useSp(100);
  return (
    <Palco brilho="#1d2c5c">
      <Svg>
        {Array.from({ length: 6 }).map((_, k) => {
          const p = ((f + k * 30) % 180) / 180;
          return <circle key={k} cx={960} cy={380} r={100 + p * 900} fill="none" stroke={k % 2 ? C.orange : C.green} strokeWidth={3} opacity={(1 - p) * 0.3} />;
        })}
      </Svg>
      <AbsoluteFill style={{ alignItems: "center", fontFamily: FONT }}>
        <div style={{ marginTop: 200, fontSize: 170, fontWeight: 800, letterSpacing: 10, opacity: logo, transform: `scale(${0.7 + logo * 0.3})`, textShadow: `0 0 40px ${C.green}55` }}>
          ELEX<span style={{ color: C.green }}>20</span>
        </div>
        <div style={{ marginTop: 70, fontSize: 34, opacity: nomes, transform: `translateY(${(1 - nomes) * 30}px)` }}>
          Chan Hong Lik, Gustavo Olsson Felchner, Mohamed Telles Cansiz
        </div>
        <div style={{ marginTop: 18, fontSize: 24, color: C.muted, opacity: nomes, textAlign: "center", lineHeight: 1.5 }}>
          Orientação: Prof. Dr. Ronnier Frates Rohrich, Prof. Dr. André Schneider de Oliveira e Prof. Dr. Eduardo Nunes dos Santos<br />
          Engenharia de Computação - UTFPR - Curitiba
        </div>
        <div style={{ marginTop: 50, fontSize: 30, fontFamily: MONO, color: C.green, opacity: fim, border: `2px solid ${C.green}`, borderRadius: 14, padding: "10px 26px" }}>
          github.com/Chan-28/ELEX20 · código aberto (MIT) · v1.3.0
        </div>
      </AbsoluteFill>
    </Palco>
  );
};
