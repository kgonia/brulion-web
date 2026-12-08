// Built with the engine's own compile and link options (LTO, wasm exceptions, JSPI): a C++ catch
// must still catch, in a plain export and in a JSPI export before and after it suspends. The
// engine's C API turns every error into a status the same way (sd::api::call); without catching,
// a cancelled generation escaped to JavaScript and left the context busy.
#include <emscripten/bind.h>
#include <emscripten/emscripten.h>

#include <stdexcept>

namespace {

    struct CheckError : std::runtime_error {
        using std::runtime_error::runtime_error;
    };

    __attribute__((noinline)) void fail(int x) {
        if (x > 0) {
            throw CheckError("thrown");
        }
    }

    template <typename F>
    int guarded(F&& f) noexcept {
        try {
            return f();
        } catch (const CheckError&) {
            return 2;
        } catch (...) {
            return 3;
        }
    }

    int sync_catch(int x) {
        return guarded([&] { fail(x); return 1; });
    }

    int async_catch_before(int x) {
        return guarded([&] { fail(x); emscripten_sleep(1); return 1; });
    }

    int async_catch_after(int x) {
        return guarded([&] { emscripten_sleep(1); fail(x); return 1; });
    }

}  // namespace

EMSCRIPTEN_BINDINGS(eh_check) {
    emscripten::function("syncCatch", &sync_catch);
    emscripten::function("asyncCatchBefore", &async_catch_before, emscripten::async());
    emscripten::function("asyncCatchAfter", &async_catch_after, emscripten::async());
}
