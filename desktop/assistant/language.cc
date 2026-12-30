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

static bool expired(void * deadline) {
    return Clock::now() >= *static_cast<const Clock::time_point *>(deadline);
}

static std::string generate(const std::string& path, const std::string& prompt,
                            int limit, const std::string& grammar, bool accelerated) {
    const auto start = Clock::now();
    auto deadline = start + std::chrono::seconds(70);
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
    cp.n_threads = cp.n_threads_batch = std::clamp(int(std::thread::hardware_concurrency()) / 2, 2, 6);
    cp.abort_callback = expired;
    cp.abort_callback_data = &deadline;
    Context ctx(llama_init_from_model(model.get(), cp), llama_free);
    if (!ctx) throw std::runtime_error("The assistant could not initialize its drawing context.");
    auto chain = llama_sampler_chain_default_params();
    Sampler sampler(llama_sampler_chain_init(chain), llama_sampler_free);
    if (!grammar.empty()) {
        auto * rule = llama_sampler_init_grammar(vocab, grammar.c_str(), "root");
        if (!rule) throw std::runtime_error("The assistant could not load its response format.");
        llama_sampler_chain_add(sampler.get(), rule);
    }
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 64, 1.07f, 0.0f, 0.0f));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_k(20));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_p(0.82f, 1));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_temp(0.45f));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_dist(42));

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
            throw std::runtime_error("The built-in assistant could not finish this request.");
        }
    };
    for (int i = 0; i < size; i += int(cp.n_batch)) {
        decode(input.data() + i, std::min(size - i, int(cp.n_batch)));
    }
    std::string output;
    for (int i = 0; i < limit; ++i) {
        const auto token = llama_sampler_sample(sampler.get(), ctx.get(), -1);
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
        size_t count = 5;
        napi_value args[5];
        int32_t limit = 0;
        bool accelerated = false;
        if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 5 ||
            napi_get_value_int32(env, args[2], &limit) != napi_ok || limit < 1 || limit > 768 ||
            napi_get_value_bool(env, args[4], &accelerated) != napi_ok) {
            throw std::runtime_error("Invalid response settings.");
        }
        const auto response = generate(read_string(env, args[0], 4096), read_string(env, args[1], 24000),
                                        limit, read_string(env, args[3], 8192), accelerated);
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
    return exports;
}
