// Regra de alerta sobre as probabilidades do modelo, sem dependência de hardware.
//
// É a mesma regra usada para escolher e medir o modelo (training/distill/search.py):
//   - média causal das probabilidades das últimas 3 janelas (só as recentes, sem buraco no tempo);
//   - alerta de urgência 3 quando o máximo da média entre as classes de urgência 3 passa de u3_threshold;
//   - as outras classes seguem o threshold comum, sobre a mesma média;
//   - classes de rejeição ("resto") nunca são publicadas.
#pragma once

#include <stddef.h>
#include <stdint.h>

namespace elex {

// true para a saída de rejeição do modelo (sons fora das categorias), que nunca é publicada
bool is_rejection_label(const char* label);

struct AlertDecision {
    bool publish = false;        // publica e, se a urgência for > 0, vibra
    const char* label = nullptr; // rótulo do modelo (legado ou inglês), como veio em `labels`
    float confidence = 0.f;      // probabilidade média da classe escolhida
    uint8_t urgency = 0;
};

class AlertRule {
public:
    static constexpr size_t kMaxClasses = 32;
    static constexpr size_t kWindows = 3;

    // `max_gap_ms`: distância máxima entre janelas vizinhas para entrarem na mesma média.
    explicit AlertRule(uint32_t max_gap_ms = 1500) : max_gap_ms_(max_gap_ms) {}

    // Acrescenta uma janela e decide. `labels` e `probs` têm `n` classes (as do modelo, na mesma ordem
    // em toda chamada); `now_ms` é o fim da janela, em millis().
    AlertDecision update(const char* const* labels, const float* probs, size_t n, uint32_t now_ms,
                         float threshold, float u3_threshold);

    void reset() { count_ = 0; }

private:
    float probs_[kWindows][kMaxClasses] = {};
    uint32_t ts_[kWindows] = {};
    size_t head_ = 0;   // posição da próxima escrita
    size_t count_ = 0;  // janelas guardadas
    uint32_t max_gap_ms_;
};

}  // namespace elex
