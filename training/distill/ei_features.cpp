// Extrai, no computador, as mesmas 3.840 características MFE que a placa calcula, e as
// probabilidades do modelo embarcado atual, usando o SDK exportado pelo Edge Impulse.
//
// Entrada (stdin): janelas de 15.600 amostras int16, uma atrás da outra.
// Saída (stdout): para cada janela, 3.840 float32 (MFE) e depois 14 float32 (modelo atual).
// Compile com build_ei_features.sh.
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <vector>

#include "edge-impulse-sdk/classifier/ei_run_classifier.h"

// Porte mínimo para Linux: o SDK do Arduino não traz o de POSIX.
EI_IMPULSE_ERROR ei_run_impulse_check_canceled() { return EI_IMPULSE_OK; }
EI_IMPULSE_ERROR ei_sleep(int32_t) { return EI_IMPULSE_OK; }
uint64_t ei_read_timer_us() {
    timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return static_cast<uint64_t>(t.tv_sec) * 1000000ULL + t.tv_nsec / 1000;
}
uint64_t ei_read_timer_ms() { return ei_read_timer_us() / 1000; }
void ei_printf(const char *format, ...) {
    va_list args;
    va_start(args, format);
    vfprintf(stderr, format, args);
    va_end(args);
}
void ei_printf_float(float f) { fprintf(stderr, "%f", f); }
void ei_putchar(char c) { fputc(c, stderr); }
char ei_getchar() { return 0; }
void *ei_malloc(size_t size) { return malloc(size); }
void *ei_calloc(size_t nitems, size_t size) { return calloc(nitems, size); }
void ei_free(void *ptr) { free(ptr); }

static std::vector<float> janela(EI_CLASSIFIER_RAW_SAMPLE_COUNT);

static int le_janela(size_t offset, size_t length, float *out) {
    memcpy(out, janela.data() + offset, length * sizeof(float));
    return 0;
}

int main() {
    std::vector<int16_t> bruto(EI_CLASSIFIER_RAW_SAMPLE_COUNT);
    std::vector<float> saida(EI_CLASSIFIER_NN_INPUT_FRAME_SIZE + EI_CLASSIFIER_LABEL_COUNT);
    while (fread(bruto.data(), sizeof(int16_t), bruto.size(), stdin) == bruto.size()) {
        // A placa entrega int16 convertido para float sem normalizar; o MFE depende dessa escala.
        for (size_t i = 0; i < bruto.size(); i++) janela[i] = bruto[i];
        signal_t sinal;
        sinal.total_length = janela.size();
        sinal.get_data = &le_janela;

        ei::matrix_t mfe(1, EI_CLASSIFIER_NN_INPUT_FRAME_SIZE);
        if (extract_mfe_features(&sinal, &mfe, ei_dsp_blocks[0].config, EI_CLASSIFIER_FREQUENCY) != 0) return 1;
        memcpy(saida.data(), mfe.buffer, EI_CLASSIFIER_NN_INPUT_FRAME_SIZE * sizeof(float));

        ei_impulse_result_t res = {};
        if (run_classifier(&sinal, &res, false) != EI_IMPULSE_OK) return 2;
        for (size_t k = 0; k < EI_CLASSIFIER_LABEL_COUNT; k++) {
            saida[EI_CLASSIFIER_NN_INPUT_FRAME_SIZE + k] = res.classification[k].value;
        }
        fwrite(saida.data(), sizeof(float), saida.size(), stdout);
    }
    return 0;
}
