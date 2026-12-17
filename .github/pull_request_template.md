## O que muda

<!-- Uma ou duas frases: o que estava antes e o que fica depois. -->

## Como testei

<!-- Comandos que rodou e o que viu. Apague as linhas que não se aplicam. -->

- [ ] `uv run pytest` e `uv run ruff check .`
- [ ] `pio test -e native` (mudou `firmware/lib`)

## Hardware

<!-- Só se o PR mexe em firmware/, debug/firmware/ ou nas tabelas de ligação. Senão, apague esta seção. -->

- [ ] Pinos I2S e dos motores iguais em `firmware/platformio.ini`, `debug/firmware/platformio.ini` e nas tabelas de ligação
- [ ] `mic_check.py report` com o firmware de bancada: os 4 canais com amostras e nenhum "canal morto"
- [ ] `mic_check.py tap`: cada microfone responde no canal certo (frente, direita, trás, esquerda)
- [ ] Firmware principal gravado na placa, conectando ao Wi-Fi e ao MQTT (`sound/status` chegando)
- [ ] Tamanho do firmware conferido no resumo do CI ("Firmware CI")

## Antes de juntar

- [ ] Entrada na seção `[Não lançado]` do `CHANGELOG.md`
- [ ] Nenhum `.env`, token ou senha no diff
