// The only native interface is text completion in an isolated app worker.
// No model paths or inference options are supplied by a project or a renderer.
#include "llama.h"
#include <node_api.h>

#include <algorithm>
#include <chrono>
#include <memory>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#include <cmath>
#include <cstdint>

// Load the faster x64 kernels only if the CPU and the operating system both
// support them. The dispatcher and the portable build use the baseline ISA.
#if defined(_M_X64)
#include <intrin.h>
#elif defined(__x86_64__)
#include <cpuid.h>
#endif

static bool has_avx2() {
#if defined(_M_X64) || defined(__x86_64__)
    unsigned int ecx1, ebx7, state;
#if defined(_M_X64)
    int regs[4];
    __cpuidex(regs, 0, 0);
    if (regs[0] < 7) return false;
    __cpuidex(regs, 1, 0);
    ecx1 = regs[2];
    __cpuidex(regs, 7, 0);
    ebx7 = regs[1];
#else
    unsigned int a, b, c, d;
    if (!__get_cpuid(1, &a, &b, &ecx1, &d) || !__get_cpuid_count(7, 0, &a, &ebx7, &c, &d)) return false;
#endif
    // FMA, SSE4.2, OSXSAVE, AVX, F16C and (in EBX) AVX2, BMI2.
    constexpr unsigned first = (1u << 12) | (1u << 20) | (1u << 27) | (1u << 28) | (1u << 29);
    constexpr unsigned seventh = (1u << 5) | (1u << 8);
    if ((ecx1 & first) != first || (ebx7 & seventh) != seventh) return false;
#if defined(_M_X64)
    state = static_cast<unsigned>(_xgetbv(0));
#else
    __asm__ volatile ("xgetbv" : "=a"(state), "=d"(d) : "c"(0));
#endif
    return (state & 6u) == 6u; // XCR0 enables both XMM and YMM state
#else
    return false;
#endif
}

using Clock = std::chrono::steady_clock;
using Model = std::unique_ptr<llama_model, decltype(&llama_model_free)>;
using Context = std::unique_ptr<llama_context, decltype(&llama_free)>;
using Sampler = std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)>;
using Batch = std::unique_ptr<llama_batch_ext, decltype(&llama_batch_ext_free)>;

static std::string read_string(napi_env env, napi_value value, size_t max) {
    size_t n = 0;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &n) != napi_ok || n > max) {
        throw std::runtime_error("Choose a shorter message.");
    }
    std::vector<char> buf(n + 1);
    if (napi_get_value_string_utf8(env, value, buf.data(), buf.size(), &n) != napi_ok) {
        throw std::runtime_error("Check the message.");
    }
    return std::string(buf.data(), n);
}

static void quiet(ggml_log_level, const char *, void *) {}

// The worker can be inside a synchronous native call when the user presses
// Stop. Poll its shared cancellation word between batches and during CPU work.
struct Stop {
    Clock::time_point deadline;
    int32_t * flag;
};

static bool expired(void * value) {
    auto & stop = *static_cast<Stop *>(value);
    if (Clock::now() >= stop.deadline) return true;
    if (!stop.flag) return false;
#if defined(_MSC_VER)
    return _InterlockedCompareExchange(reinterpret_cast<volatile long *>(stop.flag), 0, 0) != 0;
#else
    return __atomic_load_n(stop.flag, __ATOMIC_RELAXED) != 0;
#endif
}

static std::string generate(const std::string& path, const std::string& prompt,
                            int limit, const std::string& grammar, bool accelerated, int32_t * flag) {
    const auto start = Clock::now();
    Stop deadline{start + std::chrono::seconds(accelerated ? 70 : 150), flag};
    if (expired(&deadline)) throw std::runtime_error("Local chat stopped.");
    llama_log_set(quiet, nullptr);
    llama_backend_init();

    auto mp = llama_model_default_params();
    ggml_backend_dev_t cpu_only[] = {nullptr};
    if (!accelerated) mp.devices = cpu_only;
    mp.load_mode = LLAMA_LOAD_MODE_MMAP;
    mp.n_gpu_layers = accelerated ? 100 : 0;
    Model model(llama_model_load_from_file(path.c_str(), mp), llama_model_free);
    if (!model) throw std::runtime_error("The built-in model could not start.");
    const auto * vocab = llama_model_get_vocab(model.get());

    const int size = -llama_tokenize(vocab, prompt.c_str(), int(prompt.size()), nullptr, 0, true, true);
    if (size < 1 || size + limit > 4096) {
        throw std::runtime_error("Choose a smaller selection or shorten the question.");
    }
    std::vector<llama_token> input(size);
    if (llama_tokenize(vocab, prompt.c_str(), int(prompt.size()), input.data(), size, true, true) != size) {
        throw std::runtime_error("This message could not be read.");
    }
    auto cp = llama_context_default_params();
    cp.op_offload = cp.offload_kqv = accelerated;
    cp.n_ctx = ((size + limit + 255) / 256) * 256;
    cp.n_batch = std::min(512, int(cp.n_ctx));
    cp.n_ubatch = cp.n_batch;
    const int cores = int(std::thread::hardware_concurrency());
    cp.n_threads = std::clamp(cores <= 4 ? cores : cores / 2, 2, 6);
    cp.n_threads_batch = std::clamp(cores, 2, 8);
    cp.abort_callback = expired;
    cp.abort_callback_data = &deadline;
    Context ctx(llama_init_from_model(model.get(), cp), llama_free);
    if (!ctx) throw std::runtime_error("The assistant could not initialize its drawing context.");
    const auto count = llama_vocab_n_tokens(vocab);
    constexpr int keep = 20;
    Sampler rule(nullptr, llama_sampler_free);
    if (!grammar.empty()) {
        rule.reset(llama_sampler_init_grammar(vocab, grammar.c_str(), "root"));
        if (!rule) throw std::runtime_error("The assistant could not load its response format.");
    }
    Sampler penalty(llama_sampler_init_penalties(count, 64, 1.07f, 0.0f, 0.0f), llama_sampler_free);
    Sampler sampler(llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_k(keep));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_p(0.82f, 1));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_temp(0.45f));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_dist(42));

    // The grammar masks tokens without changing accepted logits. If the
    // highest scoring prefix contains 20 valid choices, nothing outside that
    // prefix can enter the final top 20. Otherwise check the entire suffix.
    // In particular, never relax the grammar to emit a rare required symbol.
    std::vector<llama_token_data> choices(count);
    auto sample = [&]() {
        const auto * logits = llama_get_logits_ith(ctx.get(), -1);
        if (!logits) throw std::runtime_error("The assistant could not read its response.");
        for (llama_token i = 0; i < count; ++i) choices[i] = {i, logits[i], 0.0f};
        llama_token_data_array all = {choices.data(), choices.size(), -1, false};
        llama_sampler_apply(penalty.get(), &all);
        const auto valid = [](const auto & t) { return std::isfinite(t.logit); };
        if (rule) {
            const size_t n = std::min<size_t>(64, choices.size());
            const auto end = choices.begin() + n;
            std::partial_sort(choices.begin(), end, choices.end(),
                [](const auto & a, const auto & b) { return a.logit > b.logit; });
            llama_token_data_array first = {choices.data(), n, -1, false};
            llama_sampler_apply(rule.get(), &first);
            if (std::count_if(choices.begin(), end, valid) >= keep) {
                all.size = n;
            } else if (choices.size() > n) {
                llama_token_data_array rest = {choices.data() + n, choices.size() - n, -1, false};
                llama_sampler_apply(rule.get(), &rest);
            }
        }
        if (std::none_of(choices.begin(), choices.begin() + all.size, valid))
            throw std::runtime_error("The assistant could not format a response.");
        llama_sampler_apply(sampler.get(), &all);
        if (all.selected < 0 || size_t(all.selected) >= all.size || !valid(all.data[all.selected]))
            throw std::runtime_error("The assistant could not select a word.");
        const auto token = all.data[all.selected].id;
        if (rule) llama_sampler_accept(rule.get(), token);
        llama_sampler_accept(penalty.get(), token);
        llama_sampler_accept(sampler.get(), token);
        return token;
    };

    Batch batch(llama_batch_ext_init(ctx.get()), llama_batch_ext_free);
    int position = 0;
    auto decode = [&](const llama_token * data, int length) {
        if (expired(&deadline)) throw std::runtime_error("The assistant timed out. Try a shorter prompt.");
        llama_batch_ext_clear(batch.get());
        for (int i = 0; i < length; ++i) {
            const auto idx = llama_batch_ext_add_token(batch.get(), 0, data[i]);
            const llama_pos pos = position++;
            llama_batch_ext_set_pos(batch.get(), idx, &pos);
        }
        llama_batch_ext_set_output_logits(batch.get(), length - 1, true);
        if (llama_process(ctx.get(), LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) {
            if (expired(&deadline)) throw std::runtime_error("The assistant timed out. Try a shorter prompt.");
            throw std::runtime_error("The built-in assistant could not finish this request.");
        }
    };
    for (int i = 0; i < size; i += int(cp.n_batch)) {
        decode(input.data() + i, std::min(size - i, int(cp.n_batch)));
    }
    std::string output;
    for (int i = 0; i < limit; ++i) {
        const auto token = sample();
        if (llama_vocab_is_eog(vocab, token)) break;
        char buf[512];
        const int n = llama_token_to_piece(vocab, token, buf, sizeof(buf), 0, false);
        if (n < 0) throw std::runtime_error("The assistant could not read a character.");
        output.append(buf, size_t(n));
        if (i + 1 < limit) decode(&token, 1);
    }
    return output;
}

static napi_value complete(napi_env env, napi_callback_info info) {
    try {
        size_t count = 6;
        napi_value args[6];
        int32_t limit = 0;
        bool accelerated = false;
        if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count < 5 ||
            napi_get_value_int32(env, args[2], &limit) != napi_ok || limit < 1 || limit > 768 ||
            napi_get_value_bool(env, args[4], &accelerated) != napi_ok) {
            throw std::runtime_error("Invalid response settings.");
        }
        void * flag = nullptr;
        if (count == 6) {
            napi_typedarray_type type;
            size_t length = 0;
            if (napi_get_typedarray_info(env, args[5], &type, &length, &flag, nullptr, nullptr) != napi_ok ||
                type != napi_int32_array || length != 1 || flag == nullptr)
                throw std::runtime_error("Invalid response controls.");
        }
        const auto response = generate(read_string(env, args[0], 4096), read_string(env, args[1], 24000),
                                        limit, read_string(env, args[3], 8192), accelerated, static_cast<int32_t *>(flag));
        napi_value output;
        napi_create_string_utf8(env, response.data(), response.size(), &output);
        return output;
    } catch (const std::exception& e) {
        napi_throw_error(env, nullptr, e.what());
    } catch (...) {
        napi_throw_error(env, nullptr, "The local model could not answer.");
    }
    return nullptr;
}

NAPI_MODULE_INIT() {
    napi_value fn;
    napi_create_function(env, "complete", NAPI_AUTO_LENGTH, complete, nullptr, &fn);
    napi_set_named_property(env, exports, "complete", fn);
    napi_value fast;
    napi_get_boolean(env, has_avx2(), &fast);
    napi_set_named_property(env, exports, "avx2", fast);
    return exports;
}
