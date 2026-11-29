// Ciclo de detecção do firmware ELEX20 (firmware/src/main.cpp), para os slides.
// Uma janela de áudio por volta: capture enche, loop() classifica e estima a direção,
// a tarefa motor vibra em paralelo e a tarefa net publica ou descarta.
import { assign, setup } from 'xstate';

export const firmwareDetection = setup({
  types: {
    context: {} as {
      threshold: number;
      doaEnabled: boolean;
      confidence: number;
      urgency: number;
      offlineDropped: number;
    },
    events: {} as
      | { type: 'JANELA_PRONTA' }
      | { type: 'CLASSIFICADO'; confidence: number; urgency: number }
      | { type: 'DIRECAO_VALIDA' }
      | { type: 'DIRECAO_INVALIDA' }
      | { type: 'PEDIDO_NA_FILA_DO_MOTOR' }
      | { type: 'PUBLICADO' }
      | { type: 'SEM_REDE' }
      | { type: 'FILA_CHEIA' },
  },
  guards: {
    // handleDetection: confidence < threshold descarta a janela sem publicar
    abaixoDoLimiar: ({ context, event }) =>
      event.type === 'CLASSIFICADO' && event.confidence < context.threshold,
    // Direção só para som de alerta (urgência > 0) com a DOA ligada
    somDeAlerta: ({ context, event }) =>
      event.type === 'CLASSIFICADO' && context.doaEnabled && event.urgency > 0,
  },
  actions: {
    guardaResultado: assign(({ event }) =>
      event.type === 'CLASSIFICADO' ? { confidence: event.confidence, urgency: event.urgency } : {},
    ),
    contaDescartada: assign({ offlineDropped: ({ context }) => context.offlineDropped + 1 }),
  },
}).createMachine({
  id: 'firmwareDetection',
  initial: 'ouvindo',
  context: { threshold: 0.7, doaEnabled: true, confidence: 0, urgency: 0, offlineDropped: 0 },
  states: {
    ouvindo: {
      description: 'Tarefa capture: lê os 4 microfones (I2S, 16 kHz) e enche a janela',
      on: { JANELA_PRONTA: 'classificando' },
    },
    classificando: {
      description: 'loop(): modelo Edge Impulse escolhe a classe e a confiança',
      on: {
        CLASSIFICADO: [
          { guard: 'abaixoDoLimiar', target: 'ouvindo' },
          { guard: 'somDeAlerta', target: 'estimandoDirecao', actions: 'guardaResultado' },
          { target: 'publicando', actions: 'guardaResultado' },
        ],
      },
    },
    estimandoDirecao: {
      description: 'GCC-PHAT entre os 4 microfones: azimute e setor (8 setores de 45°)',
      on: {
        DIRECAO_VALIDA: 'vibrando',
        DIRECAO_INVALIDA: 'publicando',
      },
    },
    vibrando: {
      description:
        'loop() deixa o pedido na fila do motor e segue; a tarefa motor vibra o setor por motor_max_ms em paralelo',
      on: { PEDIDO_NA_FILA_DO_MOTOR: 'publicando' },
    },
    publicando: {
      description: 'Tarefa net: publica em sound/inference/<device_id>; nunca bloqueia o loop()',
      on: {
        PUBLICADO: 'ouvindo',
        SEM_REDE: 'descartada',
        FILA_CHEIA: 'descartada',
      },
    },
    descartada: {
      description: 'Sem rede ou fila cheia: a detecção não é guardada, só contada em offline_dropped',
      entry: 'contaDescartada',
      always: 'ouvindo',
    },
  },
});
