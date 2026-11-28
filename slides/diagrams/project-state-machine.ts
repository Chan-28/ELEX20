// Projeto ELEX20 inteiro: o caminho de uma detecção do sensor até o usuário e o
// caminho de volta de um comando, em três regiões paralelas. A região `sensor` roda a
// máquina do firmware (firmware-state-machine.ts) como ator filho: o detalhe do ESP32-S3 fica lá.
// Fontes: n8n/workflows/mqtt-ingest.json, n8n/workflows/device-command.json,
// mosquitto/acl, hermes/config.yaml e hermes/mcp/elex_db.py.
import { setup } from 'xstate';
import { firmwareDetection } from './firmware-state-machine';

export const elex20Project = setup({
  types: {
    events: {} as
      | { type: 'MQTT_SOUND_INFERENCE' }
      | { type: 'MQTT_SOUND_STATUS' }
      | { type: 'ACL_NEGADA' }
      | { type: 'MENSAGEM_VALIDA' }
      | { type: 'MENSAGEM_INVALIDA' }
      | { type: 'GRAVADO'; urgency: number }
      | { type: 'HERMES_ACEITOU' }
      | { type: 'ASSINATURA_RECUSADA' }
      | { type: 'ENTREGUE' }
      | { type: 'PERGUNTA_DO_USUARIO' }
      | { type: 'CONSULTA_RESPONDIDA' }
      | { type: 'ENVIAR_COMANDO' }
      | { type: 'COMANDO_VALIDO' }
      | { type: 'COMANDO_RECUSADO' }
      | { type: 'AJUSTE_APLICADO' },
  },
  actors: { firmwareDetection },
  guards: {
    // "Urgência alta?" no mqtt-ingest: urgência >= 3 vinda de sound_classes
    urgenciaAlta: ({ event }) => event.type === 'GRAVADO' && event.urgency >= 3,
  },
}).createMachine({
  id: 'elex20Project',
  type: 'parallel',
  states: {
    sensor: {
      description: 'ESP32-S3 sempre ligado: a máquina firmwareDetection roda aqui como ator filho',
      initial: 'ativo',
      states: {
        ativo: {
          description:
            'Ouve, classifica, estima a direção e vibra (ver firmwareDetection). Publica em sound/inference e sound/status; sem rede, descarta e continua vibrando',
          invoke: { id: 'firmware', src: 'firmwareDetection' },
        },
      },
    },
    servidor: {
      description: 'Caminho de uma mensagem publicada pelo sensor, até o banco e o usuário',
      initial: 'aguardandoMensagem',
      states: {
        aguardandoMensagem: {
          on: {
            MQTT_SOUND_INFERENCE: 'broker',
            MQTT_SOUND_STATUS: 'broker',
          },
        },
        broker: {
          description: 'Mosquitto: usuário device só publica, n8n só assina (mosquitto/acl)',
          on: {
            MENSAGEM_VALIDA: 'gravando',
            MENSAGEM_INVALIDA: 'descartadaNoServidor',
            ACL_NEGADA: 'descartadaNoServidor',
          },
        },
        gravando: {
          description:
            'n8n grava sound_events ou device_status no TimescaleDB (papel n8n_app); o Grafana lê com grafana_ro',
          on: {
            GRAVADO: [{ guard: 'urgenciaAlta', target: 'alertando' }, { target: 'aguardandoMensagem' }],
          },
        },
        alertando: {
          description: 'n8n assina o alerta com HMAC e faz POST no webhook do Hermes',
          on: {
            HERMES_ACEITOU: 'notificando',
            ASSINATURA_RECUSADA: 'aguardandoMensagem',
          },
        },
        notificando: {
          description: 'Hermes entrega texto fixo no Telegram ou Discord, sem passar pelo modelo',
          on: { ENTREGUE: 'aguardandoMensagem' },
        },
        descartadaNoServidor: {
          description: 'Tópico, JSON ou faixa inválidos, ou leitura mock: nada entra no banco',
          always: 'aguardandoMensagem',
        },
      },
    },
    comandos: {
      description: 'Caminho de volta: o usuário conversa com o Hermes',
      initial: 'aguardando',
      states: {
        aguardando: {
          on: { PERGUNTA_DO_USUARIO: 'hermesInterpreta' },
        },
        hermesInterpreta: {
          description: 'Agente Hermes escolhe uma ferramenta MCP (hermes/mcp/elex_db.py)',
          on: {
            CONSULTA_RESPONDIDA: 'aguardando',
            ENVIAR_COMANDO: 'n8nValidaComando',
          },
        },
        n8nValidaComando: {
          description: 'Webhook device-command confere token, device_id, chave e faixa',
          on: {
            COMANDO_VALIDO: 'publicandoComando',
            COMANDO_RECUSADO: 'aguardando',
          },
        },
        publicandoComando: {
          description: 'Só o n8n publica em sound/cmd/<device_id>; a tarefa net do ESP aplica o ajuste',
          on: { AJUSTE_APLICADO: 'aguardando' },
        },
      },
    },
  },
});
