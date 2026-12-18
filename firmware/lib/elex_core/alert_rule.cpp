#include "alert_rule.h"

#include <math.h>
#include <string.h>

#include "settings.h"

namespace elex {

bool is_rejection_label(const char* label) {
    return label != nullptr && strcmp(label, "resto") == 0;
}

AlertDecision AlertRule::update(const char* const* labels, const float* probs, size_t n, uint32_t now_ms,
                                float threshold, float u3_threshold) {
    AlertDecision d;
    if (labels == nullptr || probs == nullptr || n == 0 || n > kMaxClasses) return d;

    // Janela atrasada demais (perdida ou descartada): a média recomeça, como na fronteira de um clipe
    if (count_ > 0) {
        const uint32_t anterior = ts_[(head_ + kWindows - 1) % kWindows];
        if (static_cast<uint32_t>(now_ms - anterior) > max_gap_ms_) count_ = 0;
    }
    for (size_t i = 0; i < n; i++) probs_[head_][i] = isfinite(probs[i]) ? probs[i] : 0.f;
    ts_[head_] = now_ms;
    head_ = (head_ + 1) % kWindows;
    if (count_ < kWindows) count_++;

    int melhor = -1, melhor_u3 = -1;
    float media_melhor = 0.f, media_u3 = 0.f;
    for (size_t i = 0; i < n; i++) {
        if (is_rejection_label(labels[i])) continue;
        float soma = 0.f;
        for (size_t k = 0; k < count_; k++) soma += probs_[(head_ + kWindows - 1 - k) % kWindows][i];
        const float media = soma / static_cast<float>(count_);
        if (melhor < 0 || media > media_melhor) {
            melhor = static_cast<int>(i);
            media_melhor = media;
        }
        if (urgency_for_label(canonical_label(labels[i])) == 3 && (melhor_u3 < 0 || media > media_u3)) {
            melhor_u3 = static_cast<int>(i);
            media_u3 = media;
        }
    }

    if (melhor_u3 >= 0 && media_u3 >= u3_threshold) {
        d.publish = true;
        d.label = labels[melhor_u3];
        d.confidence = media_u3;
        d.urgency = 3;
        return d;
    }
    if (melhor < 0) return d;
    const uint8_t urgencia = urgency_for_label(canonical_label(labels[melhor]));
    // Urgência 3 só alerta pelo limiar próprio; as outras classes usam o threshold comum
    if (urgencia == 3 || media_melhor < threshold) return d;
    d.publish = true;
    d.label = labels[melhor];
    d.confidence = media_melhor;
    d.urgency = urgencia;
    return d;
}

}  // namespace elex
