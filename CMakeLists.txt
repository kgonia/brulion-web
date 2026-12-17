set(TARGET sd-web)

add_executable(${TARGET} sd_web.cpp)
target_link_libraries(${TARGET} PRIVATE stable-diffusion)
target_compile_features(${TARGET} PUBLIC cxx_std_17)

# The Web Worker mounts user-selected model files with WORKERFS, which reads
# them lazily, so weights never need to be copied into the wasm heap as a whole.
target_link_options(${TARGET} PRIVATE
    -lembind
    -lworkerfs.js
    -sMODULARIZE=1
    -sEXPORT_ES6=1
    -sEXPORT_NAME=createSdModule
    -sENVIRONMENT=worker
    -sINITIAL_MEMORY=128MB
    -sALLOW_MEMORY_GROWTH=1
    -sMAXIMUM_MEMORY=4GB
    -sSTACK_SIZE=8MB
    -sEXPORTED_RUNTIME_METHODS=FS
)

# A C++ catch must work in this build's configuration: every engine link runs tests/eh/check.mjs
# in Node on a small program built the same way, so a toolchain or flag change that drops the
# catches fails the build instead of breaking Cancel in the browser.
if(GGML_WEBGPU_JSPI)
    add_executable(sd-web-eh-check tests/eh/eh_check.cpp)
    target_link_options(sd-web-eh-check PRIVATE
        -fwasm-exceptions -sJSPI -lembind -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=node)
    set_target_properties(sd-web-eh-check PROPERTIES SUFFIX ".mjs"
        RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/tests)
    add_dependencies(sd-web sd-web-eh-check)
    add_custom_command(TARGET sd-web POST_BUILD
        COMMAND ${CMAKE_CROSSCOMPILING_EMULATOR} ${CMAKE_CURRENT_SOURCE_DIR}/tests/eh/check.mjs
                $<TARGET_FILE:sd-web-eh-check>
        VERBATIM)
endif()

include(${CMAKE_CURRENT_SOURCE_DIR}/ui-files.cmake)
# The license notices of everything compiled into the engine are collected by the stable-diffusion.cpp
# checkout this repository is built in (below); a checkout without that module builds without them.
set(SD_WEB_LICENSES_MODULE ${CMAKE_CURRENT_SOURCE_DIR}/../../cmake/third-party-licenses.cmake)
# SD_WEB_DEPLOY_FILES collects every file a deployment copies from the output folder (web-files.txt below).
set(SD_WEB_DEPLOY_FILES sd-web.js sd-web.wasm)
if(EXISTS ${SD_WEB_LICENSES_MODULE})
    list(APPEND SD_WEB_DEPLOY_FILES THIRD_PARTY_LICENSES.txt)
endif()
foreach(asset ${SD_WEB_UI_FILES} worker.js)
    configure_file(${asset} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${asset} COPYONLY)
    list(APPEND SD_WEB_DEPLOY_FILES ${asset})
endforeach()

# The Polish page at /pl/ (tools/build-pl.mjs) and static SEO pages (tools/build-pages.mjs).
foreach(page pl/index.html benchmarks.html pl/benchmarks.html models.html pl/models.html desktop.html pl/desktop.html)
    configure_file(${page} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${page} COPYONLY)
    list(APPEND SD_WEB_DEPLOY_FILES ${page})
endforeach()

# License copies and notices for the preset models, linked from the About page.
foreach(file ${SD_WEB_MODEL_LICENSES})
    configure_file(licenses/models/${file} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/model-licenses/${file} COPYONLY)
    list(APPEND SD_WEB_DEPLOY_FILES model-licenses/${file})
endforeach()

# provenance.js: the invisible watermark runs Adobe's TrustMark Q models with ONNX Runtime Web, and
# c2pa-web builds the signed Content Credentials. All are MIT or ISC; they are downloaded once,
# pinned by hash, and served from our own origin. ONNX Runtime's third-party notices, for the
# libraries its WebAssembly compiles in, are vendored in licenses/: the v1.30.0 file (sha256
# 143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3), kept since its
# github.com/microsoft/onnxruntime address started answering 404 and a new build folder stopped here.
set(SD_WEB_ORT_VERSION 1.30.0)
set(SD_WEB_DOWNLOADS
    "vendor/ort/ort.wasm.min.mjs|https://cdn.jsdelivr.net/npm/onnxruntime-web@${SD_WEB_ORT_VERSION}/dist/ort.wasm.min.mjs|219e6a1fc8a9938268d18efca3c91d310bd2f4a59bbd13744df5b2b7fc6cee3b"
    "vendor/ort/ort-wasm-simd-threaded.mjs|https://cdn.jsdelivr.net/npm/onnxruntime-web@${SD_WEB_ORT_VERSION}/dist/ort-wasm-simd-threaded.mjs|e13f7f94fc51b4ca72b12faeb1ee95f4ace6dfbc8939bc718aabdc0a27c4299b"
    "vendor/ort/ort-wasm-simd-threaded.wasm|https://cdn.jsdelivr.net/npm/onnxruntime-web@${SD_WEB_ORT_VERSION}/dist/ort-wasm-simd-threaded.wasm|3398c10d07d229bd91b364548e130e0e51a8e5704b88c7c083ebbeb78842dee2"
    "trustmark/encoder_Q.onnx|https://cai-watermark.adobe.net/watermarking/trustmark-models/encoder_Q.onnx|19b3d1b25836130ffd78775a8f61539f993375d1823ef0e59ba5b8dffb4f892d"
    "trustmark/decoder_Q.onnx|https://cai-watermark.adobe.net/watermarking/trustmark-models/decoder_Q.onnx|ee3268f057c9dabef680e169302f5973d0589feea86189ed229a896cc3aa88df"
    "vendor/c2pa/index.js|https://cdn.jsdelivr.net/npm/@contentauth/c2pa-web@0.15.3/dist/index.js|09be2a01cd873e68ee4254734a1a52bdd01f00bea82e71f3aa993490b8df85b3"
    "vendor/c2pa/c2pa-ekHbRvhf.js|https://cdn.jsdelivr.net/npm/@contentauth/c2pa-web@0.15.3/dist/c2pa-ekHbRvhf.js|a98038ade65cdb4fcb5ac2516c2e81f185736be84585f97b6a0f33abe4cf03b0"
    "vendor/c2pa/c2pa_bg.wasm|https://cdn.jsdelivr.net/npm/@contentauth/c2pa-web@0.15.3/dist/resources/c2pa_bg.wasm|29e981f3c6c96e5500b476b5ba8970e631f7520b684b8f5610a356fd0238fa92"
    "vendor/c2pa/highgain.js|https://cdn.jsdelivr.net/npm/highgain@0.1.0/dist/index.js|318220c98cc72436b2a9108f54f64b904476a3e738d2866da9e946567373a078"
    "vendor/trustmark/bch_ecc.min.js|https://raw.githubusercontent.com/adobe/trustmark/59bde8b41c973d2fac3be7ef89e3ac0fea2254fa/js/deps/bch_ecc.min.js|b7344949753e4ee67e201e7c98e211c8f1ec8ead10bf419ee18746662d5fb5b4"
    "vendor/trustmark/tm_datalayer.js|https://raw.githubusercontent.com/adobe/trustmark/59bde8b41c973d2fac3be7ef89e3ac0fea2254fa/js/tm_datalayer.js|0c01d9ef18ebaf0bc1955802be80d864a1c646a65beab325bf7507c0c15c2a8a"
)
foreach(entry ${SD_WEB_DOWNLOADS})
    string(REPLACE "|" ";" fields "${entry}")
    list(GET fields 0 path)
    list(GET fields 1 url)
    list(GET fields 2 hash)
    file(DOWNLOAD ${url} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${path} EXPECTED_HASH SHA256=${hash})
    list(APPEND SD_WEB_DEPLOY_FILES ${path})
endforeach()
# The deployment copies exactly these files (its update script reads the list), so a new
# page file reaches the site without editing the deploy script.
list(JOIN SD_WEB_DEPLOY_FILES "\n" SD_WEB_DEPLOY_TEXT)
file(WRITE ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/web-files.txt "${SD_WEB_DEPLOY_TEXT}\n")

# License notices for everything compiled into sd-web.js / sd-web.wasm, shown on the About page.
# Texts that are not in this repository are kept in licenses/.
if(NOT EXISTS ${SD_WEB_LICENSES_MODULE})
    message(WARNING "sd-web: ${SD_WEB_LICENSES_MODULE} not found, so THIRD_PARTY_LICENSES.txt is not written. "
                    "A deployment must still ship the notices of everything compiled into sd-web.wasm.")
    return()
endif()
include(${SD_WEB_LICENSES_MODULE})
sd_write_third_party_licenses(${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/THIRD_PARTY_LICENSES.txt
    "Third-party software in this web app"
    ${SD_CORE_LICENSES}
    "Dawn (WebGPU C++ bindings)|https://dawn.googlesource.com/dawn|${CMAKE_CURRENT_SOURCE_DIR}/licenses/dawn.txt"
    "Emscripten|https://github.com/emscripten-core/emscripten|${CMAKE_CURRENT_SOURCE_DIR}/licenses/emscripten.txt"
    "musl libc|https://musl.libc.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/musl.txt"
    "LLVM runtime libraries|https://llvm.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/llvm-runtime.txt"
    "ONNX Runtime Web|https://onnxruntime.ai/|${CMAKE_CURRENT_SOURCE_DIR}/licenses/onnxruntime.txt"
    "ONNX Runtime ${SD_WEB_ORT_VERSION} third-party notices (Eigen, abseil, protobuf, flatbuffers, onnx, SafeInt and others)|https://onnxruntime.ai/|${CMAKE_CURRENT_SOURCE_DIR}/licenses/onnxruntime-ThirdPartyNotices.txt"
    "TrustMark (code and models)|https://github.com/adobe/trustmark|${CMAKE_CURRENT_SOURCE_DIR}/licenses/trustmark.txt"
    "c2pa-web (Content Credentials in the browser)|https://github.com/contentauth/c2pa-js|${CMAKE_CURRENT_SOURCE_DIR}/licenses/c2pa-js.txt"
    "c2pa-rs (compiled into c2pa-web's WebAssembly)|https://github.com/contentauth/c2pa-rs|${CMAKE_CURRENT_SOURCE_DIR}/licenses/c2pa-rs.txt"
    "Rust crates in c2pa-web's WebAssembly (cargo-about)|https://github.com/contentauth/c2pa-js|${CMAKE_CURRENT_SOURCE_DIR}/licenses/c2pa-web-crates.txt"
    "highgain (c2pa-web dependency)|https://www.npmjs.com/package/highgain|${CMAKE_CURRENT_SOURCE_DIR}/licenses/highgain.txt"
)
