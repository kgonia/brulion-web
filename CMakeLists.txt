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

set(SD_WEB_ASSETS index.html styles.css main.js worker.js telemetry.js storage.js gallery.js i18n.js benchmarks.js config.js changelog.js)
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
set(SD_ROOT ${CMAKE_CURRENT_SOURCE_DIR}/../..)
set(SD_WEB_LICENSES
    "stable-diffusion.cpp|https://github.com/leejet/stable-diffusion.cpp|${SD_ROOT}/LICENSE"
    "ggml|https://github.com/ggml-org/ggml|${SD_ROOT}/ggml/LICENSE"
    "Oniguruma|https://github.com/kkos/oniguruma|${SD_ROOT}/thirdparty/oniguruma/COPYING"
    "utf8proc|https://github.com/JuliaStrings/utf8proc|${SD_ROOT}/thirdparty/utf8proc/LICENSE.md"
    "darts-clone|https://github.com/s-yata/darts-clone|${SD_ROOT}/thirdparty/LICENSE.darts_clone.txt"
    "JSON for Modern C++|https://github.com/nlohmann/json|${CMAKE_CURRENT_SOURCE_DIR}/licenses/nlohmann-json.txt"
    "zip|https://github.com/kuba--/zip|${CMAKE_CURRENT_SOURCE_DIR}/licenses/kuba-zip.txt"
    "miniz|https://github.com/richgel999/miniz|${CMAKE_CURRENT_SOURCE_DIR}/licenses/miniz.txt"
    "Dawn (WebGPU C++ bindings)|https://dawn.googlesource.com/dawn|${CMAKE_CURRENT_SOURCE_DIR}/licenses/dawn.txt"
    "Emscripten|https://github.com/emscripten-core/emscripten|${CMAKE_CURRENT_SOURCE_DIR}/licenses/emscripten.txt"
    "musl libc|https://musl.libc.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/musl.txt"
    "LLVM runtime libraries|https://llvm.org|${CMAKE_CURRENT_SOURCE_DIR}/licenses/llvm-runtime.txt"
)
set(SD_WEB_LICENSE_OUT ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/THIRD_PARTY_LICENSES.txt)
file(WRITE ${SD_WEB_LICENSE_OUT} "Third-party software in this web app\n")
foreach(entry ${SD_WEB_LICENSES})
    string(REPLACE "|" ";" fields "${entry}")
    list(GET fields 0 name)
    list(GET fields 1 url)
    list(GET fields 2 path)
    file(READ ${path} text)
    file(APPEND ${SD_WEB_LICENSE_OUT} "\n#### ${name} | ${url}\n\n${text}")
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${path})
endforeach()
