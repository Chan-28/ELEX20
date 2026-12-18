// Testes nativos (sem hardware) da biblioteca elex_core com sinais sintéticos.
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <unity.h>

#include "alert_rule.h"
#include "backoff.h"
#include "doa.h"
#include "mic_stats.h"
#include "motor_timer.h"
#include "perf_stats.h"
#include "settings.h"

using namespace elex;

namespace {

constexpr size_t kLen = 2048;
constexpr float kFs = 16000.f;
constexpr float kPi = 3.14159265358979f;

int16_t g_mics[kNumMics][kLen];

// Sinal de banda larga determinístico: soma de senoides com fase pseudoaleatória.
// Avaliado em tempo contínuo, então atrasos fracionários são exatos.
float broadband(float t, uint32_t seed) {
    uint32_t s = seed;
    float acc = 0.f;
    for (int k = 0; k < 48; k++) {
        s = s * 1664525u + 1013904223u;
        const float f = 350.f + static_cast<float>(s % 5400u);
        s = s * 1664525u + 1013904223u;
        const float ph = static_cast<float>(s % 6283u) / 1000.f;
        acc += sinf(2.f * kPi * f * t + ph);
    }
    return acc / 48.f;
}

// Gera o campo de uma fonte em onda plana vinda de azimute_deg (0 = frente, horário)
void synth(float azimuth_deg, float radius, float port1_skew, float noise_amp, uint32_t seed) {
    const float c = 343.f;
    const float az = azimuth_deg * kPi / 180.f;
    const float ux = sinf(az), uy = cosf(az);
    uint32_t rng = seed * 2654435761u + 12345u;
    for (uint8_t m = 0; m < kNumMics; m++) {
        const float a = static_cast<float>(m) * kPi / 2.f;
        const float px = radius * sinf(a), py = radius * cosf(a);
        float t_arrival = -(px * ux + py * uy) / c;
        if (m == 1 || m == 3) t_arrival += port1_skew / kFs;
        for (size_t n = 0; n < kLen; n++) {
            const float t = static_cast<float>(n) / kFs - t_arrival;
            rng = rng * 1664525u + 1013904223u;
            const float noise = (static_cast<float>(rng >> 8) / 8388608.f - 1.f) * noise_amp;
            g_mics[m][n] = static_cast<int16_t>(8000.f * (broadband(t, 7u) + noise));
        }
    }
}

float angle_diff(float a, float b) {
    float d = fmodf(a - b + 540.f, 360.f) - 180.f;
    return fabsf(d);
}

DoaResult run(float skew_cfg = 0.f) {
    const int16_t* mics[kNumMics] = {g_mics[0] + 600, g_mics[1] + 600, g_mics[2] + 600, g_mics[3] + 600};
    DoaConfig cfg;
    cfg.port1_skew_samples = skew_cfg;
    return doa_estimate(mics, cfg);
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_oito_setores_sem_ruido() {
    for (int s = 0; s < 8; s++) {
        const float az = 45.f * static_cast<float>(s);
        synth(az, 0.09f, 0.f, 0.f, 1);
        const DoaResult r = run();
        TEST_ASSERT_TRUE_MESSAGE(r.valid, "resultado deveria ser válido");
        TEST_ASSERT_FLOAT_WITHIN(8.f, 0.f, angle_diff(r.azimuth_deg, az));
        TEST_ASSERT_EQUAL_UINT8(s, r.sector);
    }
}

void test_azimutes_intermediarios() {
    const float azs[] = {20.f, 70.f, 110.f, 200.f, 250.f, 340.f};
    for (float az : azs) {
        synth(az, 0.09f, 0.f, 0.f, 2);
        const DoaResult r = run();
        TEST_ASSERT_TRUE(r.valid);
        TEST_ASSERT_FLOAT_WITHIN(10.f, 0.f, angle_diff(r.azimuth_deg, az));
    }
}

void test_com_ruido() {
    // Ruído do mesmo nível do sinal (≈ 0 dB): ainda estima, com confiança menor
    synth(135.f, 0.09f, 0.f, 0.2f, 3);
    const DoaResult r = run();
    TEST_ASSERT_TRUE(r.valid);
    TEST_ASSERT_FLOAT_WITHIN(10.f, 0.f, angle_diff(r.azimuth_deg, 135.f));
    TEST_ASSERT_TRUE(r.confidence < 0.8f);
}

void test_ruido_dominante_e_rejeitado() {
    // Sinal ≈ 7 dB abaixo do ruído: o resultado deve ser marcado inválido
    synth(135.f, 0.09f, 0.f, 0.4f, 3);
    TEST_ASSERT_FALSE(run().valid);
}

void test_calibracao_de_desvio_entre_i2s() {
    // O desvio entre os dois controladores I2S derruba a coerência dos pares;
    // informar o desvio medido recupera a confiança (e o azimute fora dos eixos).
    synth(90.f, 0.09f, 2.f, 0.f, 4);
    const DoaResult sem = run(0.f);
    const DoaResult com = run(2.f);
    TEST_ASSERT_TRUE(com.valid);
    TEST_ASSERT_FLOAT_WITHIN(10.f, 0.f, angle_diff(com.azimuth_deg, 90.f));
    TEST_ASSERT_TRUE(com.confidence > sem.confidence + 0.3f);

    synth(30.f, 0.09f, 3.f, 0.f, 5);
    const DoaResult d = run(3.f);
    TEST_ASSERT_TRUE(d.valid);
    TEST_ASSERT_FLOAT_WITHIN(10.f, 0.f, angle_diff(d.azimuth_deg, 30.f));
}

void test_silencio_nao_e_valido() {
    for (uint8_t m = 0; m < kNumMics; m++)
        for (size_t n = 0; n < kLen; n++) g_mics[m][n] = 0;
    TEST_ASSERT_FALSE(run().valid);
}

void test_ruido_incoerente_tem_baixa_confianca() {
    uint32_t rng = 99u;
    for (uint8_t m = 0; m < kNumMics; m++) {
        for (size_t n = 0; n < kLen; n++) {
            rng = rng * 1664525u + 1013904223u;
            g_mics[m][n] = static_cast<int16_t>((static_cast<int32_t>(rng >> 16) - 32768) / 4);
        }
    }
    const DoaResult r = run();
    TEST_ASSERT_TRUE(r.confidence < 0.5f);
}

void test_janela_mais_energetica() {
    static int16_t mono[3000];
    for (size_t i = 0; i < 3000; i++) mono[i] = 10;
    for (size_t i = 1500; i < 2100; i++) mono[i] = 12000;
    const size_t start = doa_loudest_window(mono, 3000);
    TEST_ASSERT_TRUE(start >= 1100 && start <= 1700);
    TEST_ASSERT_EQUAL_UINT32(0, static_cast<uint32_t>(doa_loudest_window(mono, 100)));
}

void test_setores() {
    TEST_ASSERT_EQUAL_UINT8(0, sector_from_azimuth(0.f));
    TEST_ASSERT_EQUAL_UINT8(0, sector_from_azimuth(22.f));
    TEST_ASSERT_EQUAL_UINT8(1, sector_from_azimuth(23.f));
    TEST_ASSERT_EQUAL_UINT8(0, sector_from_azimuth(359.f));
    TEST_ASSERT_EQUAL_UINT8(6, sector_from_azimuth(-90.f));
    TEST_ASSERT_EQUAL_STRING("NE", sector_name(1));
    TEST_ASSERT_EQUAL_STRING("SO", sector_name(5));
}

void test_comandos_validos_e_invalidos() {
    Settings s;
    TEST_ASSERT_TRUE(settings_apply(s, "threshold", 0.8f));
    TEST_ASSERT_EQUAL_FLOAT(0.8f, s.threshold);
    TEST_ASSERT_FALSE(settings_apply(s, "threshold", 0.1f));
    TEST_ASSERT_FALSE(settings_apply(s, "threshold", 1.5f));
    TEST_ASSERT_FALSE(settings_apply(s, "threshold", NAN));
    TEST_ASSERT_EQUAL_FLOAT(0.8f, s.threshold);
    TEST_ASSERT_TRUE(settings_apply(s, "motor_enabled", 0.f));
    TEST_ASSERT_FALSE(s.motor_enabled);
    TEST_ASSERT_FALSE(settings_apply(s, "motor_enabled", 2.f));
    TEST_ASSERT_TRUE(settings_apply(s, "port1_skew", -3.5f));
    TEST_ASSERT_FALSE(settings_apply(s, "port1_skew", 20.f));
    TEST_ASSERT_TRUE(settings_apply(s, "motor_max_ms", 800.f));
    TEST_ASSERT_EQUAL_UINT16(800, s.motor_max_ms);
    TEST_ASSERT_FALSE(settings_apply(s, "motor_max_ms", 5000.f));
    TEST_ASSERT_EQUAL_FLOAT(0.994f, Settings{}.u3_threshold);
    TEST_ASSERT_TRUE(settings_apply(s, "u3_threshold", 0.99f));
    TEST_ASSERT_EQUAL_FLOAT(0.99f, s.u3_threshold);
    TEST_ASSERT_TRUE(settings_apply(s, "u3_threshold", 0.9999f));
    TEST_ASSERT_FALSE(settings_apply(s, "u3_threshold", 0.4f));
    TEST_ASSERT_FALSE(settings_apply(s, "u3_threshold", 1.f));
    TEST_ASSERT_FALSE(settings_apply(s, "desconhecida", 1.f));
    TEST_ASSERT_FALSE(settings_apply(s, nullptr, 1.f));
}

void test_urgencia_e_motor() {
    TEST_ASSERT_EQUAL_UINT8(3, urgency_for_label("siren"));
    TEST_ASSERT_EQUAL_UINT8(3, urgency_for_label("gunshot_explosion"));
    TEST_ASSERT_EQUAL_UINT8(2, urgency_for_label("impact"));
    TEST_ASSERT_EQUAL_UINT8(1, urgency_for_label("power_tool"));
    TEST_ASSERT_EQUAL_UINT8(0, urgency_for_label("music"));
    TEST_ASSERT_EQUAL_UINT8(0, urgency_for_label("rotulo_inexistente"));
    TEST_ASSERT_EQUAL_UINT8(0, urgency_for_label(nullptr));
    TEST_ASSERT_EQUAL_UINT8(0, motor_duty_for_urgency(0));
    TEST_ASSERT_TRUE(motor_duty_for_urgency(3) > motor_duty_for_urgency(1));
}

void test_rotulo_legado_vira_ingles() {
    TEST_ASSERT_EQUAL_STRING("siren", canonical_label("sirene"));
    TEST_ASSERT_EQUAL_STRING("gunshot_explosion", canonical_label("tiro_explosao"));
    TEST_ASSERT_EQUAL_STRING("siren", canonical_label("siren"));
    TEST_ASSERT_EQUAL_STRING("outro", canonical_label("outro"));
    TEST_ASSERT_NULL(canonical_label(nullptr));
    TEST_ASSERT_EQUAL_UINT8(3, urgency_for_label(canonical_label("sirene")));
}

void test_tempos_media_e_maximo_por_periodo() {
    PerfStats s;
    PerfWindow vazio = s.take();
    TEST_ASSERT_EQUAL_UINT32(0, vazio.count);
    s.add(100.f);
    s.add(300.f);
    s.add(-5.f);    // relógio errado: ignorada
    s.add(NAN);     // idem
    PerfWindow w = s.take();
    TEST_ASSERT_EQUAL_UINT32(2, w.count);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 200.f, w.avg_ms);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 300.f, w.max_ms);
    // take() zera: o próximo período começa do nada
    s.add(50.f);
    w = s.take();
    TEST_ASSERT_EQUAL_UINT32(1, w.count);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 50.f, w.max_ms);
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 123.5f, round1(123.456f));
}

void test_microfone_seno_tem_rms_esperado() {
    // Seno de 1 kHz com amplitude 16384 (-6 dBFS de pico, -9 dBFS RMS) e DC de 100
    MicStats m(16000);
    static int16_t x[16000];
    for (int i = 0; i < 16000; i++) x[i] = static_cast<int16_t>(100 + 16384 * sin(2 * M_PI * 1000 * i / 16000.0));
    m.add(x, 16000);
    MicReport r = m.take();
    TEST_ASSERT_EQUAL_UINT32(16000, r.samples);
    TEST_ASSERT_FLOAT_WITHIN(1.f, 100.f, r.dc);
    TEST_ASSERT_FLOAT_WITHIN(0.2f, -9.03f, r.rms_dbfs);
    TEST_ASSERT_FLOAT_WITHIN(0.2f, -6.0f, r.peak_dbfs);
    TEST_ASSERT_EQUAL_FLOAT(0.f, r.clip_pct);
    TEST_ASSERT_TRUE(r.hum_db < -40.f);  // 1 kHz não é zumbido
    // take() zera
    TEST_ASSERT_EQUAL_UINT32(0, m.take().samples);
}

void test_microfone_detecta_zumbido_saturacao_e_canal_morto() {
    MicStats m(16000);
    static int16_t x[16000];
    for (int i = 0; i < 16000; i++) x[i] = static_cast<int16_t>(3000 * sin(2 * M_PI * 60 * i / 16000.0));
    m.add(x, 16000);
    TEST_ASSERT_TRUE(m.take().hum_db > -1.f);  // a energia toda está em 60 Hz

    for (int i = 0; i < 16000; i++) x[i] = (i % 2) ? 32767 : -32768;
    m.add(x, 16000);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 100.f, m.take().clip_pct);

    for (int i = 0; i < 16000; i++) x[i] = 0;
    m.add(x, 16000);
    MicReport morto = m.take();
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 100.f, morto.zero_pct);
    TEST_ASSERT_EQUAL_FLOAT(-120.f, morto.rms_dbfs);
}

void test_recuo_primeira_tentativa_imediata() {
    Backoff b(1000, 8000);
    TEST_ASSERT_TRUE(b.due(0));
    b.attempted(0);
    TEST_ASSERT_FALSE(b.due(999));
    TEST_ASSERT_TRUE(b.due(1000));
}

void test_recuo_dobra_ate_o_teto() {
    Backoff b(1000, 5000);
    uint32_t agora = 0;
    const uint32_t esperadas[] = {1000, 2000, 4000, 5000, 5000};
    for (const uint32_t espera : esperadas) {
        TEST_ASSERT_TRUE(b.due(agora));
        b.attempted(agora);
        TEST_ASSERT_EQUAL_UINT32(espera, b.wait_ms());
        TEST_ASSERT_FALSE(b.due(agora + espera - 1));
        agora += espera;
    }
}

void test_recuo_recomeca_ao_conectar() {
    Backoff b(1000, 8000);
    b.attempted(0);
    b.attempted(1000);
    b.attempted(3000);
    TEST_ASSERT_EQUAL_UINT32(4000, b.wait_ms());
    b.connected();
    // Queda longe da última tentativa: reconecta na hora
    TEST_ASSERT_TRUE(b.due(60000));
    b.attempted(60000);
    TEST_ASSERT_EQUAL_UINT32(1000, b.wait_ms());
}

void test_recuo_enlace_instavel_respeita_espera_minima() {
    Backoff b(1000, 8000);
    b.attempted(5000);
    b.connected();
    // A conexão caiu logo depois de subir: não tenta de novo em laço apertado
    TEST_ASSERT_FALSE(b.due(5100));
    TEST_ASSERT_TRUE(b.due(6000));
}

void test_recuo_atravessa_virada_do_millis() {
    Backoff b(1000, 8000);
    const uint32_t antes = UINT32_MAX - 200;
    b.attempted(antes);
    TEST_ASSERT_FALSE(b.due(antes + 999));  // já virou, vale 798
    TEST_ASSERT_TRUE(b.due(antes + 1000));
}

void test_recuo_teto_nao_transborda() {
    Backoff b(3000000000u, UINT32_MAX);
    b.attempted(0);
    b.attempted(0);
    TEST_ASSERT_EQUAL_UINT32(UINT32_MAX, b.wait_ms());
}

void test_recuo_teto_menor_que_piso() {
    Backoff b(5000, 1000);
    b.attempted(0);
    b.attempted(0);
    TEST_ASSERT_EQUAL_UINT32(5000, b.wait_ms());
}

void test_motor_desliga_no_tempo_e_uma_vez() {
    MotorTimer t;
    TEST_ASSERT_TRUE(t.start(1000, 600));
    TEST_ASSERT_TRUE(t.active());
    TEST_ASSERT_EQUAL_UINT32(600, t.remaining_ms(1000));
    TEST_ASSERT_EQUAL_UINT32(1, t.remaining_ms(1599));
    TEST_ASSERT_FALSE(t.expired(1599));
    TEST_ASSERT_TRUE(t.expired(1600));
    TEST_ASSERT_FALSE(t.active());
    TEST_ASSERT_FALSE(t.expired(1601));
    TEST_ASSERT_EQUAL_UINT32(0, t.remaining_ms(1601));
}

void test_motor_atrasado_desliga_mesmo_assim() {
    MotorTimer t;
    t.start(0, 600);
    TEST_ASSERT_EQUAL_UINT32(0, t.remaining_ms(5000));
    TEST_ASSERT_TRUE(t.expired(5000));
}

void test_motor_respeita_descanso() {
    MotorTimer t;
    t.start(0, 600);
    TEST_ASSERT_FALSE(t.start(100, 600));  // ainda vibrando: não prolonga
    TEST_ASSERT_TRUE(t.expired(600));
    TEST_ASSERT_FALSE(t.start(899, 600));
    TEST_ASSERT_TRUE(t.start(900, 600));
}

void test_motor_primeira_vibracao_em_qualquer_momento() {
    // Sem vibração anterior não há descanso, mesmo depois de 25 dias ligado
    MotorTimer t;
    TEST_ASSERT_TRUE(t.start(0x80000010u, 600));
}

void test_motor_atravessa_virada_do_millis() {
    MotorTimer t;
    const uint32_t inicio = UINT32_MAX - 100;
    t.start(inicio, 600);
    TEST_ASSERT_EQUAL_UINT32(1, t.remaining_ms(inicio + 599));
    TEST_ASSERT_FALSE(t.expired(inicio + 599));
    TEST_ASSERT_TRUE(t.expired(inicio + 600));
    TEST_ASSERT_FALSE(t.start(inicio + 899, 600));
    TEST_ASSERT_TRUE(t.start(inicio + 900, 600));
}

// ── Regra de alerta ──────────────────────────────────────────
namespace {
// Rótulos do modelo destilado: legados em português, em ordem alfabética, com a classe de rejeição
const char* const kRotulos[] = {"aeronave", "alarme", "buzina", "resto", "sirene", "veiculo"};
constexpr size_t kN = 6;

AlertDecision janela(AlertRule& r, float aeronave, float alarme, float buzina, float resto, float sirene,
                     float veiculo, uint32_t ms) {
    const float p[kN] = {aeronave, alarme, buzina, resto, sirene, veiculo};
    return r.update(kRotulos, p, kN, ms, 0.6f, 0.99f);
}
}  // namespace

void test_alerta_resto_nunca_publica() {
    AlertRule r;
    TEST_ASSERT_TRUE(is_rejection_label("resto"));
    TEST_ASSERT_FALSE(is_rejection_label("siren"));
    TEST_ASSERT_FALSE(is_rejection_label(nullptr));
    const AlertDecision d = janela(r, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f, 0);
    TEST_ASSERT_FALSE(d.publish);
}

void test_alerta_urgencia_3_usa_media_de_3_janelas() {
    AlertRule r;
    // Uma janela forte sozinha já alerta (como no começo de um clipe)
    AlertDecision d = janela(r, 0.f, 0.f, 0.f, 0.f, 0.995f, 0.005f, 0);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_EQUAL_STRING("sirene", d.label);
    TEST_ASSERT_EQUAL_UINT8(3, d.urgency);
    // Depois de duas janelas fracas, a média das 3 cai abaixo do limiar
    janela(r, 0.f, 0.f, 0.f, 0.9f, 0.1f, 0.f, 975);
    d = janela(r, 0.f, 0.f, 0.f, 0.9f, 0.1f, 0.f, 1950);
    TEST_ASSERT_FALSE(d.publish);
    // Três janelas fortes seguidas voltam a alertar
    janela(r, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 2925);
    janela(r, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 3900);
    d = janela(r, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 4875);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_FLOAT_WITHIN(1e-6f, 1.f, d.confidence);
}

void test_alerta_urgencia_3_e_o_maximo_entre_as_classes_urgentes() {
    AlertRule r;
    // "resto" é a mais provável, mas a sirene passa o limiar: alerta pela sirene
    const AlertDecision d = janela(r, 0.f, 0.002f, 0.f, 0.003f, 0.995f, 0.f, 0);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_EQUAL_STRING("sirene", d.label);
    // Abaixo do limiar próprio, urgência 3 não publica nem com o threshold comum
    AlertRule r2;
    TEST_ASSERT_FALSE(janela(r2, 0.f, 0.f, 0.f, 0.f, 0.9f, 0.1f, 0).publish);
}

void test_alerta_outras_classes_usam_threshold_comum() {
    AlertRule r;
    AlertDecision d = janela(r, 0.7f, 0.f, 0.f, 0.3f, 0.f, 0.f, 0);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_EQUAL_STRING("aeronave", d.label);
    TEST_ASSERT_EQUAL_UINT8(0, d.urgency);
    AlertRule r2;
    TEST_ASSERT_FALSE(janela(r2, 0.5f, 0.f, 0.f, 0.5f, 0.f, 0.f, 0).publish);
}

void test_alerta_janela_perdida_recomeca_a_media() {
    AlertRule r;
    janela(r, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f, 0);
    janela(r, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f, 975);
    // Buraco de quase 2 s (janela descartada): as fracas antigas não diluem a nova
    const AlertDecision d = janela(r, 0.f, 0.f, 0.f, 0.f, 0.995f, 0.f, 2925);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_FLOAT_WITHIN(1e-6f, 0.995f, d.confidence);
}

void test_alerta_atravessa_virada_do_millis() {
    AlertRule r;
    const uint32_t perto = 0xFFFFFFFFu - 500u;
    janela(r, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, perto);
    // 975 ms depois, já do outro lado da virada: continua na mesma média
    const AlertDecision d = janela(r, 0.f, 0.f, 0.f, 0.f, 0.99f, 0.f, perto + 975u);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_FLOAT_WITHIN(1e-6f, 0.995f, d.confidence);
}

void test_alerta_entrada_invalida() {
    AlertRule r;
    const float p[1] = {1.f};
    TEST_ASSERT_FALSE(r.update(nullptr, p, 1, 0, 0.6f, 0.99f).publish);
    TEST_ASSERT_FALSE(r.update(kRotulos, nullptr, 1, 0, 0.6f, 0.99f).publish);
    TEST_ASSERT_FALSE(r.update(kRotulos, p, 0, 0, 0.6f, 0.99f).publish);
    TEST_ASSERT_FALSE(r.update(kRotulos, p, AlertRule::kMaxClasses + 1, 0, 0.6f, 0.99f).publish);
    // NaN conta como zero
    const AlertDecision d = janela(r, NAN, 0.f, 0.f, 0.f, 0.995f, 0.f, 0);
    TEST_ASSERT_TRUE(d.publish);
    TEST_ASSERT_EQUAL_STRING("sirene", d.label);
}

int main(int, char**) {
    UNITY_BEGIN();
    RUN_TEST(test_oito_setores_sem_ruido);
    RUN_TEST(test_azimutes_intermediarios);
    RUN_TEST(test_com_ruido);
    RUN_TEST(test_ruido_dominante_e_rejeitado);
    RUN_TEST(test_calibracao_de_desvio_entre_i2s);
    RUN_TEST(test_silencio_nao_e_valido);
    RUN_TEST(test_ruido_incoerente_tem_baixa_confianca);
    RUN_TEST(test_janela_mais_energetica);
    RUN_TEST(test_setores);
    RUN_TEST(test_comandos_validos_e_invalidos);
    RUN_TEST(test_urgencia_e_motor);
    RUN_TEST(test_rotulo_legado_vira_ingles);
    RUN_TEST(test_tempos_media_e_maximo_por_periodo);
    RUN_TEST(test_microfone_seno_tem_rms_esperado);
    RUN_TEST(test_microfone_detecta_zumbido_saturacao_e_canal_morto);
    RUN_TEST(test_recuo_primeira_tentativa_imediata);
    RUN_TEST(test_recuo_dobra_ate_o_teto);
    RUN_TEST(test_recuo_recomeca_ao_conectar);
    RUN_TEST(test_recuo_enlace_instavel_respeita_espera_minima);
    RUN_TEST(test_recuo_atravessa_virada_do_millis);
    RUN_TEST(test_recuo_teto_nao_transborda);
    RUN_TEST(test_recuo_teto_menor_que_piso);
    RUN_TEST(test_motor_desliga_no_tempo_e_uma_vez);
    RUN_TEST(test_motor_atrasado_desliga_mesmo_assim);
    RUN_TEST(test_motor_respeita_descanso);
    RUN_TEST(test_motor_primeira_vibracao_em_qualquer_momento);
    RUN_TEST(test_motor_atravessa_virada_do_millis);
    RUN_TEST(test_alerta_resto_nunca_publica);
    RUN_TEST(test_alerta_urgencia_3_usa_media_de_3_janelas);
    RUN_TEST(test_alerta_urgencia_3_e_o_maximo_entre_as_classes_urgentes);
    RUN_TEST(test_alerta_outras_classes_usam_threshold_comum);
    RUN_TEST(test_alerta_janela_perdida_recomeca_a_media);
    RUN_TEST(test_alerta_atravessa_virada_do_millis);
    RUN_TEST(test_alerta_entrada_invalida);
    return UNITY_END();
}
