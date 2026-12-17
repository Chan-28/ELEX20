import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { C } from "../ui";
import { Cartao, clamp, Contador, easeOut, Fala, MONO, Palco, Titulo } from "./kit";

// ============================================================ Proposta x implementação (Tabela 1 do artigo)
const MUDANCAS: [string, string, string][] = [
  ["Transporte", "WebSocket", "MQTT (Mosquitto)"],
  ["Validação e gravação", "FastAPI", "n8n"],
  ["Banco", "TimescaleDB", "TimescaleDB"],
  ["Painéis", "Grafana", "Grafana (com Loki)"],
  ["Assistente", "Hermes e Ollama", "Hermes · nuvem ou Ollama"],
  ["Notificação", "E-mail, WhatsApp, Notion", "Telegram, Discord"],
  ["Interface", "Wi-Fi, Bluetooth, USB", "Wi-Fi · USB para teste"],
];
export const Proposta = () => {
  const f = useCurrentFrame();
  return (
    <Palco brilho="#1f2440">
      <Titulo passo="PROPOSTA × IMPLEMENTAÇÃO" cor={C.yellow}>O que mudou no caminho</Titulo>
      <div style={{ position: "absolute", left: 160, top: 250, width: 1600 }}>
        <div style={{ display: "grid", gridTemplateColumns: "380px 520px 80px 620px", fontSize: 22, color: C.muted, letterSpacing: 3, paddingBottom: 12, borderBottom: `2px solid ${C.line}` }}>
          <span>ITEM</span><span>PROPOSTA</span><span /><span>IMPLEMENTADO</span>
        </div>
        {MUDANCAS.map(([item, prop, impl], i) => {
          const d = 20 + i * 22;
          const o = interpolate(f, [d, d + 12], [0, 1], clamp);
          const igual = prop === impl;
          const mantem = impl.includes(prop.split(/[ ,]/)[0]); // ampliado, não trocado
          const risca = igual || mantem ? 0 : interpolate(f, [d + 14, d + 26], [0, 1], { ...clamp, easing: easeOut });
          const novo = interpolate(f, [d + 22, d + 36], [0, 1], clamp);
          return (
            <div key={item} style={{ display: "grid", gridTemplateColumns: "380px 520px 80px 620px", alignItems: "center", fontSize: 32, height: 78, borderBottom: `1px solid ${C.line}`, opacity: o }}>
              <span style={{ fontWeight: 700 }}>{item}</span>
              <span style={{ position: "relative", color: igual ? C.text : C.muted, justifySelf: "start" }}>
                {prop}
                <span style={{ position: "absolute", left: 0, top: "52%", height: 3, width: `${risca * 100}%`, background: C.red }} />
              </span>
              <span style={{ color: igual ? C.muted : C.yellow, opacity: novo }}>{igual ? "=" : "→"}</span>
              <span style={{ color: igual ? C.muted : C.green, fontWeight: igual ? 400 : 700, opacity: novo, transform: `translateX(${(1 - novo) * -20}px)` }}>{impl}</span>
            </div>
          );
        })}
      </div>
      <Fala de={220}>O canal continua <b style={{ color: C.green }}>bidirecional</b>: o sensor publica e assina seus próprios comandos.</Fala>
    </Palco>
  );
};

// ============================================================ Dados e modelos (Tabela 6 e separação por autor)
const MODELOS: [string, number, string, string][] = [
  ["CNN 32-64-128 (embarcada)", 46.8, "1,4 M MACs", C.blue],
  ["YAMNet direto", 61.9, "69,2 M MACs", C.muted],
  ["YAMNet + MLP 256", 73.8, "69,2 M MACs", C.green],
  ["YAMNet + regressão logística", 75.1, "69,2 M MACs", C.green],
];
export const Dados = () => {
  const f = useCurrentFrame();
  const corte = interpolate(f, [200, 240], [0, 1], { ...clamp, easing: easeOut });
  return (
    <Palco brilho="#1a2642">
      <Titulo passo="DADOS E MODELOS" cor={C.blue}>FSD50K, UrbanSound8K e ESC-50</Titulo>
      {/* comparação inicial: acerto por clipe */}
      <div style={{ position: "absolute", left: 110, top: 260, width: 900 }}>
        <div style={{ fontSize: 22, color: C.muted, letterSpacing: 2, marginBottom: 18 }}>COMPARAÇÃO INICIAL · ACERTO POR CLIPE</div>
        {MODELOS.map(([nome, v, macs, cor], i) => {
          const d = 20 + i * 18;
          const w = interpolate(f, [d, d + 40], [0, v], { ...clamp, easing: easeOut });
          return (
            <div key={nome} style={{ marginBottom: 26, opacity: interpolate(f, [d, d + 10], [0, 1], clamp) }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 27 }}>
                <span>{nome}</span>
                <span style={{ fontFamily: MONO, color: C.muted, fontSize: 22 }}>{macs}</span>
              </div>
              <div style={{ height: 26, background: C.line, borderRadius: 13, marginTop: 8, position: "relative" }}>
                <div style={{ height: "100%", width: `${w}%`, background: cor, borderRadius: 13, boxShadow: `0 0 16px ${cor}66` }} />
                <span style={{ position: "absolute", left: `calc(${w}% + 12px)`, top: -4, fontSize: 26, fontWeight: 800 }}>{w.toFixed(1).replace(".", ",")}%</span>
              </div>
            </div>
          );
        })}
        <div style={{ fontSize: 22, color: C.muted, marginTop: 10, opacity: interpolate(f, [120, 140], [0, 1], clamp) }}>
          Feita com vazamento entre autores: os números parecem melhores do que são.
        </div>
      </div>
      {/* vazamento → separação por autor */}
      <div style={{ position: "absolute", left: 1110, top: 250, width: 700, display: "flex", flexDirection: "column", gap: 24 }}>
        <Cartao de={90} cor={C.red}>
          <div style={{ fontSize: 22, color: C.muted }}>Vazamento: clipes de teste com autor já visto no treino</div>
          <div style={{ fontSize: 70, fontWeight: 800, color: C.red }}><Contador de={95} valor={39} sufixo="%" /></div>
        </Cartao>
        <Cartao de={190} cor={C.green}>
          <div style={{ fontSize: 22, color: C.muted, marginBottom: 12 }}>Correção: separar por autor</div>
          <div style={{ display: "flex", height: 54, borderRadius: 12, overflow: "hidden", fontSize: 22, fontWeight: 700 }}>
            <div style={{ flex: 7482 * corte + 1, background: C.green, color: C.bg, display: "flex", alignItems: "center", paddingLeft: 14, whiteSpace: "nowrap", overflow: "hidden" }}>treino</div>
            <div style={{ flex: 1633 * corte + 1, background: C.blue, color: C.bg, display: "flex", alignItems: "center", paddingLeft: 10, whiteSpace: "nowrap", overflow: "hidden" }}>teste</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, marginTop: 12, fontFamily: MONO }}>
            <span>7.482 clipes · 14,29 h</span>
            <span style={{ color: C.blue }}>1.633 · 4,04 h</span>
          </div>
        </Cartao>
        <Cartao de={260} style={{ fontSize: 24, lineHeight: 1.5 }}>
          Limiar congelado antes do teste · alerta pela média de <b>3 janelas</b> · uma ocorrência conta como <b>um</b> falso alerta
        </Cartao>
      </div>
      <Fala de={300}>Os ganhos reais vieram dos <b style={{ color: C.green }}>embeddings da YAMNet</b> e de uma classe de rejeição.</Fala>
    </Palco>
  );
};
