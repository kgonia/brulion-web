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

set(SD_WEB_ASSETS index.html styles.css main.js worker.js telemetry.js storage.js gallery.js i18n.js benchmarks.js config.js changelog.js provenance.js)
foreach(asset ${SD_WEB_ASSETS})
    configure_file(${asset} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${asset} COPYONLY)
endforeach()

# License copies and notices for the models the presets download, linked from the About page.
set(SD_WEB_MODEL_LICENSES NOTICE.txt apache-2.0.txt creativeml-openrail-pp-m.md stability-ai-community-license.md)
foreach(file ${SD_WEB_MODEL_LICENSES})
    configure_file(licenses/models/${file} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/model-licenses/${file} COPYONLY)
endforeach()

# License notices for everything compiled into sd-web.js / sd-web.wasm, shown on the About page.
# Texts that are not in this repository are kept in licenses/.
include(${CMAKE_CURRENT_SOURCE_DIR}/../../cmake/third-party-licenses.cmake)
sd_write_third_party_licenses(${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/THIRD_PARTY_LICENSES.txt
    "Third-party software in this web app"
    ${SD_CORE_LICENSES}
    "Dawn (WebGPU C++ bindings)|https://dawn.googlesource.com/dawn|${CMAKE_CURRENT_SOURCE_DIR}/licenses/dawn.txt"
    "Emscripten|https://github.com/emscripten-core/emscripten|${CMAKE_CURRENT_SOURCE_DIR}/licenses/emscripten.txt"
    "musl libc|https://musl.libc.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/musl.txt"
    "LLVM runtime libraries|https://llvm.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/llvm-runtime.txt"
    "ONNX Runtime Web|https://github.com/microsoft/onnxruntime|${CMAKE_CURRENT_SOURCE_DIR}/licenses/onnxruntime.txt"
    "TrustMark (code and models)|https://github.com/adobe/trustmark|${CMAKE_CURRENT_SOURCE_DIR}/licenses/trustmark.txt"
)

# The invisible watermark (provenance.js) runs Adobe's TrustMark Q models with ONNX Runtime Web.
# Both are MIT; they are downloaded once, pinned by hash, and served from our own origin.
set(SD_WEB_DOWNLOADS
    "vendor/ort/ort.wasm.min.mjs|https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs|219e6a1fc8a9938268d18efca3c91d310bd2f4a59bbd13744df5b2b7fc6cee3b"
    "vendor/ort/ort-wasm-simd-threaded.mjs|https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort-wasm-simd-threaded.mjs|e13f7f94fc51b4ca72b12faeb1ee95f4ace6dfbc8939bc718aabdc0a27c4299b"
    "vendor/ort/ort-wasm-simd-threaded.wasm|https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort-wasm-simd-threaded.wasm|3398c10d07d229bd91b364548e130e0e51a8e5704b88c7c083ebbeb78842dee2"
    "trustmark/encoder_Q.onnx|https://cai-watermark.adobe.net/watermarking/trustmark-models/encoder_Q.onnx|19b3d1b25836130ffd78775a8f61539f993375d1823ef0e59ba5b8dffb4f892d"
    "trustmark/decoder_Q.onnx|https://cai-watermark.adobe.net/watermarking/trustmark-models/decoder_Q.onnx|ee3268f057c9dabef680e169302f5973d0589feea86189ed229a896cc3aa88df"
)
foreach(entry ${SD_WEB_DOWNLOADS})
    string(REPLACE "|" ";" fields "${entry}")
    list(GET fields 0 path)
    list(GET fields 1 url)
    list(GET fields 2 hash)
    file(DOWNLOAD ${url} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${path} EXPECTED_HASH SHA256=${hash})
endforeach()
