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

set(SD_WEB_ASSETS index.html styles.css main.js worker.js telemetry.js storage.js gallery.js i18n.js benchmarks.js config.js)
foreach(asset ${SD_WEB_ASSETS})
    configure_file(${asset} ${CMAKE_RUNTIME_OUTPUT_DIRECTORY}/${asset} COPYONLY)
endforeach()
