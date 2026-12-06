// Projeto ELEX20 inteiro: o caminho de uma detecção do sensor até o usuário e o
// caminho de volta de um comando, em cinco regiões paralelas. A região `sensor` roda a
// máquina do firmware (firmware-state-machine.ts) como ator filho: o detalhe do ESP32-S3 fica lá.
// As regiões `banco` e `observabilidade` cobrem o db-init, os jobs do TimescaleDB, o Grafana,
// o Loki e o Alloy. Fontes: docker-compose.yaml, n8n/workflows/mqtt-ingest.json,
// n8n/workflows/device-command.json, mosquitto/acl, hermes/config.yaml, hermes/mcp/elex_db.py,
// timescaledb/init.sql, timescaledb/db-init.sql e grafana/ (datasources, alerting, alloy).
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
      | { type: 'AJUSTE_APLICADO' }
      | { type: 'TIMESCALEDB_SAUDAVEL' }
      | { type: 'DB_INIT_OK' }
      | { type: 'DB_INIT_FALHOU' }
      | { type: 'JOB_AGENDADO' }
      | { type: 'JOB_CONCLUIDO' }
      | { type: 'AVALIAR_ALERTAS' }
      | { type: 'CONDICAO_NORMAL' }
      | { type: 'CONDICAO_VIOLADA' }
      | { type: 'LOG_DO_CONTAINER' }
      | { type: 'LOG_ENVIADO' },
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
            'n8n grava no TimescaleDB com o papel n8n_app: inferência em sound_events (urgência de sound_classes); status em devices e device_status',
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
    banco: {
      description: 'TimescaleDB: sem porta no host; db-init prepara papéis e tabelas a cada subida',
      initial: 'subindo',
      states: {
        subindo: {
          description: 'init.sql só na primeira subida: devices, sound_events (hypertable) e sound_events_hourly',
          on: { TIMESCALEDB_SAUDAVEL: 'dbInit' },
        },
        dbInit: {
          description:
            'db-init (superusuário, idempotente): papéis grafana_ro, n8n_app e hermes_ro, banco do n8n, sound_classes, device_status, views device_last_status e sound_events_public, migrações',
          on: { DB_INIT_OK: 'pronto', DB_INIT_FALHOU: 'falhou' },
        },
        pronto: {
          description: 'n8n, Grafana e Hermes só sobem depois do db-init concluir',
          on: { JOB_AGENDADO: 'manutencao' },
        },
        manutencao: {
          description:
            'Jobs do TimescaleDB: agregado contínuo por hora (últimos 7 dias) e retenção de 90 dias em sound_events e 30 dias em device_status',
          on: { JOB_CONCLUIDO: 'pronto' },
        },
        falhou: {
          description: 'Sem db-init os serviços que dependem do banco não sobem',
          type: 'final',
        },
      },
    },
    observabilidade: {
      description: 'Grafana em 127.0.0.1:3000 com duas datasources: TimescaleDB (grafana_ro) e Loki',
      type: 'parallel',
      states: {
        alertas: {
          initial: 'normal',
          states: {
            normal: {
              description: 'Painel urban_sound lê sound_events, sound_events_hourly e device_last_status',
              on: { AVALIAR_ALERTAS: 'avaliando' },
            },
            avaliando: {
              description:
                'A cada 1 min: sensor sem heartbeat (> 5 min em device_status), ingestão parada e container em loop de reinício (Loki)',
              on: { CONDICAO_NORMAL: 'normal', CONDICAO_VIOLADA: 'disparado' },
            },
            disparado: {
              description: 'Alerta aparece no Grafana; volta ao normal quando a condição some',
              on: { AVALIAR_ALERTAS: 'avaliando' },
            },
          },
        },
        logs: {
          description: 'Alloy só sobe com COMPOSE_PROFILES=logs (Linux)',
          initial: 'aguardandoLog',
          states: {
            aguardandoLog: {
              on: { LOG_DO_CONTAINER: 'coletando' },
            },
            coletando: {
              description:
                'Alloy lê os logs JSON e o RestartCount dos containers, apaga segredos e envia ao Loki com o rótulo service',
              on: { LOG_ENVIADO: 'aguardandoLog' },
            },
          },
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
