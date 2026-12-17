# ELEX20: conteúdo dos slides

Público: professores e colegas. Base: Startup; ondas e diagrama: Thesis Defense; espiral e órbitas: Metallic.
Itens entre colchetes dependem de você.

## 1. Capa

- **ELEX20**
- Percepção sonora por vibração
- [nomes da equipe] · [disciplina] · [data]

Origem: Startup p. 1 + espiral do Metallic p. 1.

## 2. Agenda

Problema · Solução · Como funciona · Demonstração · Resultados · Próximos passos

Origem: Startup p. 2.

## 3. Problema

- **Sons de alerta:** sirenes, buzinas e gritos avisam de perigo.
- **Quem não ouve perde o aviso:** [dado ou fonte do relatório].
- **Saber que há som não basta:** é preciso saber de onde ele vem.

Origem: Startup p. 4 + onda do Thesis p. 4.

## 4. Solução

- **Captar:** 4 microfones ao redor do corpo.
- **Classificar:** o próprio aparelho reconhece o som.
- **Vibrar:** o motor do lado do som avisa, mais forte se for urgente.

Fala: o núcleo funciona sem internet; o servidor é opcional.

Origem: Startup p. 5.

## 5. Arquitetura

Microfones → ESP32-S3 → Motores
ESP32-S3 → MQTT → n8n → TimescaleDB → Grafana

- O caminho do som até a vibração não depende da rede.
- MQTT: protocolo leve de mensagens entre dispositivos.

Origem: diagrama do Thesis p. 9 em cartões do Startup.

## 6. Método

- **Dados:** 9.113 clipes, com autores separados entre treino e teste.
- **Modelo:** YAMNet + MLP, avaliado fora da placa.
- **Firmware:** 4 tarefas; a rede nunca bloqueia som nem motor.

Fala: separar por autor evita que o mesmo autor apareça no treino e no teste.

Origem: blocos do Thesis p. 10.

## 7. Direção do som

- 4 microfones: frente, direita, trás e esquerda.
- 8 setores de 45°.
- GCC-PHAT: compara os atrasos do som entre os microfones.
- Setor diagonal aciona os 2 motores vizinhos.

Origem: órbitas do Metallic p. 14.

## 8. Urgência

| Nível | Sons                                            | Vibração |
| ----- | ----------------------------------------------- | -------- |
| 3     | sirene, buzina, alarme, tiro/explosão, grito    | 100%     |
| 2     | impacto, trem                                   | 71%      |
| 1     | ferramenta, veículo                             | 39%      |
| 0     | aeronave, animal, clima, fala, música, silêncio | nenhuma  |

Fala: os percentuais são a intensidade do PWM (255, 180 e 100 de 255).

Origem: Startup p. 6, com degradê crescente.

## 9. Demonstração

[vídeo ou foto do protótipo]

Origem: Startup p. 3.

## 10. Resultados

- **31%** de sensibilidade em sons de urgência 3 (meta: 85%)
- **0,5 a 0,9** falso alerta por hora (meta: até 2)
- Gráfico, acerto por clipe na mesma comparação: CNN 46,8% · YAMNet direto 61,9% · YAMNet + MLP 73,8% · YAMNet + regressão logística 75,1%

Fala: os 31% são do teste com limiar congelado. O gráfico vem de uma etapa anterior, com vazamento entre treino e teste: serve só para comparar modelos. A taxa de falsos alertas é um ponto de operação escolhido, não uma conquista.

Origem: Startup p. 7 e 10.

## 11. Proposta × implementado

- **Implementado:** firmware, direção, motores, MQTT, n8n, banco, painéis e instalador.
- **Em aberto:** meta de sensibilidade, latência na placa e YAMNet nunca gravado na placa.

Origem: Startup p. 8.

## 12. Próximos passos

[datas do cronograma]

- Medir a latência na placa (meta: menos de 500 ms por janela)
- Gravar sons reais de rua
- Rever a meta ou o tipo de alerta

Origem: Startup p. 11.

## 13. Equipe e encerramento

[nomes e fotos] · Obrigado! Perguntas?

Origem: Startup p. 13 + espiral do Metallic.

## Fontes dos números

- Resultados, dados e metas: `docs/model-refinement/README.md`
- Direção: `firmware/lib/elex_core/doa.h`
- Urgência e vibração: `firmware/lib/elex_core/settings.cpp`
- Tarefas do firmware: `firmware/src/main.cpp`
