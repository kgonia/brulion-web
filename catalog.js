// The models Brulion offers, shared by the web page and the desktop app (examples/desktop).
//
// platforms names where a model was tested end to end; the page offers a model only there. The
// desktop app downloads a model into its models folder as <folder> (host.js installSpec), checking
// every file against files: { name: [bytes, sha256] } and adding the license texts (licenses, from
// licenses/models) and notice. A model's NOTICE and license must also be in licenses/models/NOTICE.txt
// and on the About page.
export const HF = "https://huggingface.co";

// Hugging Face serves model files with CORS headers, so the page can download them directly.
export const CATALOG = {
    "z-image-turbo": {
        name: "Z-Image Turbo",
        gb: 6.4,
        note: {
            en: "Photorealistic images and readable text in 8 steps. Apache-2.0 license. Needs a GPU with about 8 GB of free memory.",
            pl: "Fotorealistyczne obrazy i czytelny tekst w 8 krokach. Licencja Apache-2.0. Potrzebuje karty z około 8 GB wolnej pamięci.",
        },
        urls: {
            diffusionModel: `${HF}/leejet/Z-Image-Turbo-GGUF/resolve/main/z_image_turbo-Q4_K.gguf`,
            llm: `${HF}/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a photo of a red fox in a snowy forest, golden hour", width: 512, height: 512, steps: 8, cfg: 1,
               sampleMethod: "", vaeTileSize: 0, inputMode: "init" },
        folder: "Z-Image Turbo",
        platforms: ["web", "desktop"],
        licenses: ["apache-2.0.txt"],
        files: {
            "z_image_turbo-Q4_K.gguf": [3864250304, "14b375ab4f226bc5378f68f37e899ef3c2242b8541e61e2bc1aff40976086fbd"],
            "Qwen3-4B-Instruct-2507-Q4_K_M.gguf": [2497281120, "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597"],
            "ae.safetensors": [335304388, "afc8e28272cd15db3919bacdb6918ce9c1ed22e96cb12c4d5ed0fba823529e38"],
        },
    },
    "flux2-klein-4b": {
        name: "FLUX.2 Klein 4B",
        gb: 4.9,
        note: {
            en: "Generates in 4 steps, and edits an input image from an instruction such as \"make it night\". Apache-2.0 license.",
            pl: "Generuje w 4 krokach i edytuje obraz wejściowy według polecenia, np. „zrób noc”. Licencja Apache-2.0.",
        },
        urls: {
            diffusionModel: `${HF}/leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_0.gguf`,
            llm: `${HF}/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`,
            vae: `${HF}/black-forest-labs/FLUX.2-klein-4B/resolve/main/vae/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a lighthouse on a rocky coast at sunset", width: 512, height: 512, steps: 4, cfg: 1,
               sampleMethod: "euler", vaeTileSize: 0, inputMode: "ref" },
        folder: "FLUX.2 Klein 4B",
        platforms: ["web", "desktop"],
        licenses: ["apache-2.0.txt"],
        files: {
            "flux-2-klein-4b-Q4_0.gguf": [2460378560, "d1023499ef3f2f82ff7c50e6778495195c1b6cc34835741778868428111f9ff4"],
            "Qwen3-4B-Q4_K_M.gguf": [2497281312, "f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a"],
            "diffusion_pytorch_model.safetensors": [168120878, "ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04"],
        },
    },
    "krea2-turbo": {
        name: "Krea 2 Turbo",
        gb: 9.5,
        note: {
            en: "12B photographic model in 8 steps, the highest quality here. Needs a GPU with about 12 GB of free memory. Krea 2 Community License; as it requires, a content filter checks every prompt and image (the first image downloads the 87 MB filter once).",
            pl: "Fotograficzny model 12B w 8 krokach, najwyższa jakość w tym zestawieniu. Potrzebuje karty z około 12 GB wolnej pamięci. Licencja Krea 2 Community; zgodnie z nią filtr treści sprawdza każdy prompt i obraz (pierwszy obraz jednorazowo pobiera 87 MB filtra).",
        },
        urls: {
            diffusionModel: `${HF}/realrebelai/KREA-2_GGUFs/resolve/main/TURBO/Krea-2-Turbo-Q4_K_M.gguf`,
            llm: `${HF}/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files/vae/wan_2.1_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        // The Krea 2 Community License (section 4.2) requires content filtering; see safety.js.
        contentFilter: true,
        // Untiled, the full-resolution 3D convs need multi-GB im2col buffers and fall back to the CPU.
        gen: { prompt: "a ceramic teapot on a linen tablecloth, soft window light, product photo", width: 1024, height: 1024,
               steps: 8, cfg: 1, sampleMethod: "", vaeTileSize: 512, inputMode: "init" },
        folder: "Krea 2 Turbo",
        platforms: ["web", "desktop"],
        licenses: ["krea-2-community-license.pdf"],
        notice: "Krea 2 is licensed under the Krea 2 Community License Agreement. For more information, visit https://krea.ai/krea-2-licensing.",
        files: {
            "Krea-2-Turbo-Q4_K_M.gguf": [7216993376, "273a98be1afe317bc7228403b6434647eaf866cebe6aff1980c401b950473807"],
            "Qwen3VL-4B-Instruct-Q4_K_M.gguf": [2497281664, "66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a"],
            "wan_2.1_vae.safetensors": [253815318, "2fc39d31359a4b0a64f55876d8ff7fa8d780956ae2cb13463b0223e15148976b"],
        },
    },
    "sdxl-lightning": {
        name: "SDXL + Lightning LoRA",
        gb: 3.4,
        note: {
            en: "SDXL base with the SDXL-Lightning 4-step LoRA; works with other SDXL LoRAs too. CreativeML Open RAIL++-M license: its use restrictions are part of the terms of use.",
            pl: "SDXL base z 4-krokową LoRA SDXL-Lightning; działa też z innymi LoRA dla SDXL. Licencja CreativeML Open RAIL++-M: jej ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            model: `${HF}/kostakoff/stable-diffusion-xl-base-1.0-GGUF/resolve/main/sd_xl_base_1.0_0_Q4_K.gguf`,
            // SDXL's own VAE overflows in F16; this one is fine-tuned not to.
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/SDXL-Lightning/resolve/main/sdxl_lightning_4step_lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        // Untiled, the 1024x1024 decode needs multi-GB im2col buffers and falls back to the CPU.
        gen: { prompt: "a photo of an astronaut riding a horse on the beach at sunset", width: 1024, height: 1024, steps: 4,
               cfg: 1, sampleMethod: "euler", scheduler: "sgm_uniform", vaeTileSize: 512, inputMode: "init" },
        folder: "SDXL",
        platforms: ["web", "desktop"],
        licenses: ["creativeml-openrail-pp-m.md"],
        notice: "CreativeML Open RAIL++-M: the use restrictions in Attachment A of the license apply (see About).",
        files: {
            "sd_xl_base_1.0_0_Q4_K.gguf": [2797752960, "51ab2be4ec58905b4cbfe5c0d2f3d0cdc5b0192e8e85dbe9a00481858c8389b0"],
            "sdxl_vae.safetensors": [334641162, "235745af8d86bf4a4c1b5b4f529868b37019a10f7c0b2e79ad0abca3a22bc6e1"],
            "sdxl_lightning_4step_lora.safetensors": [393854592, "bf56cf2657efb15e465d81402ed481d1e11c4677e4bcce1bc11fe71ad8506b79"],
        },
    },
    "animagine": {
        name: "Animagine XL 4.0",
        gb: 8.0,
        note: {
            en: "Anime illustrations from Danbooru-style tags (1girl, silver hair, cherry blossoms, masterpiece) in 4 steps, with ByteDance's Hyper-SDXL 4-step LoRA. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime z tagów w stylu Danbooru (1girl, silver hair, cherry blossoms, masterpiece) w 4 krokach, z 4-krokową LoRA Hyper-SDXL od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            // The authors' own 4.0-opt file. The only GGUFs that load in sd.cpp are of the earlier
            // 4.0 release, which loses faces with this LoRA; Q4_K blurs them too.
            model: `${HF}/cagliostrolab/animagine-xl-4.0/resolve/main/animagine-xl-4.0-opt.safetensors`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/Hyper-SD/resolve/main/Hyper-SDXL-4steps-lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        // Hyper-SD's N-step LoRAs are made for DDIM with trailing timesteps.
        gen: { prompt: "1girl, solo, silver hair, school uniform, cherry blossoms, smile, masterpiece, best quality", width: 1024,
               height: 1024, steps: 4, cfg: 1, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
        folder: "Animagine XL 4.0",
        platforms: ["web"],
        licenses: ["creativeml-openrail-pp-m.md", "hyper-sd.md"],
        notice: "CreativeML Open RAIL++-M: the use restrictions in Attachment A of the license apply (see About).",
        files: {
            "animagine-xl-4.0-opt.safetensors": [6938350040, "6327eca98bfb6538dd7a4edce22484a1bbc57a8cff6b11d075d40da1afb847ac"],
            "sdxl_vae.safetensors": [334641162, "235745af8d86bf4a4c1b5b4f529868b37019a10f7c0b2e79ad0abca3a22bc6e1"],
            "Hyper-SDXL-4steps-lora.safetensors": [787359648, "12f81a27d00a751a40d68fd15597091896c5a90f3bd632fb6c475607cbdad76e"],
        },
    },
    "illustrious": {
        name: "Illustrious XL",
        gb: 8.1,
        note: {
            en: "Higher-quality anime illustrations from Danbooru-style tags in 8 steps with guidance, about four times slower than Animagine XL 4.0, with ByteDance's Hyper-SDXL 8-step CFG LoRA. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime wyższej jakości z tagów w stylu Danbooru w 8 krokach z guidance, około cztery razy wolniej niż Animagine XL 4.0, z 8-krokową LoRA Hyper-SDXL CFG od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            model: `${HF}/OnomaAIResearch/Illustrious-XL-v1.0/resolve/main/Illustrious-XL-v1.0.safetensors`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/Hyper-SD/resolve/main/Hyper-SDXL-8steps-CFG-lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "masterpiece, best quality, 1girl, solo, witch hat, long black hair, night, full moon, magic circle, glowing",
               negativePrompt: "worst quality, low quality, lowres, bad anatomy, bad hands, blurry, jpeg artifacts", width: 1024,
               height: 1024, steps: 8, cfg: 5, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
        folder: "Illustrious XL",
        platforms: ["web"],
        licenses: ["creativeml-openrail-pp-m.md", "hyper-sd.md"],
        notice: "CreativeML Open RAIL++-M: the use restrictions in Attachment A of the license apply (see About).",
        files: {
            "Illustrious-XL-v1.0.safetensors": [6938040736, "735cf3fefcbdc4f7817f53247e38b836ffd27c7641af6d8daa21d245242cb4bd"],
            "sdxl_vae.safetensors": [334641162, "235745af8d86bf4a4c1b5b4f529868b37019a10f7c0b2e79ad0abca3a22bc6e1"],
            "Hyper-SDXL-8steps-CFG-lora.safetensors": [787359648, "55b51334c85061afff5eff7c550b61963c8b8607a5868bbe4f26db49374719b1"],
        },
    },
    // The same two anime models with their Hyper-SDXL LoRA merged in, as Q8_0 GGUFs we publish
    // (huggingface.co/SearchingMan): about half the download, no LoRA to apply at load. Tested on the
    // desktop only so far.
    "animagine-hyper4-gguf": {
        name: "Animagine XL 4.0",
        gb: 4.2,
        note: {
            en: "Anime illustrations from Danbooru-style tags (1girl, silver hair, cherry blossoms, masterpiece) in 4 steps, with ByteDance's Hyper-SDXL 4-step LoRA merged in. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime z tagów w stylu Danbooru (1girl, silver hair, cherry blossoms, masterpiece) w 4 krokach, z wbudowaną 4-krokową LoRA Hyper-SDXL od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            model: `${HF}/SearchingMan/animagine-xl-4.0-opt-hyper4-GGUF/resolve/main/animagine-xl-4.0-opt-hyper4-Q8_0.gguf`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "1girl, solo, silver hair, school uniform, cherry blossoms, smile, masterpiece, best quality", width: 1024,
               height: 1024, steps: 4, cfg: 1, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
        folder: "Animagine XL 4.0",
        platforms: ["desktop"],
        licenses: ["creativeml-openrail-pp-m.md", "hyper-sd.md"],
        notice: "CreativeML Open RAIL++-M: the use restrictions in Attachment A of the license apply (see About). Modified by Brulion: the Hyper-SDXL 4-step LoRA (ByteDance) merged into Animagine XL 4.0, 8-bit weights.",
        files: {
            "animagine-xl-4.0-opt-hyper4-Q8_0.gguf": [4180186912, "61fa89fdb7492ce58b574e3023bacfbf3bb791efb111e6adcdf91ecddd91f92e"],
            "sdxl_vae.safetensors": [334641162, "235745af8d86bf4a4c1b5b4f529868b37019a10f7c0b2e79ad0abca3a22bc6e1"],
        },
    },
    "illustrious-hyper8cfg-gguf": {
        name: "Illustrious XL",
        gb: 4.2,
        note: {
            en: "Higher-quality anime illustrations from Danbooru-style tags in 8 steps with guidance, about four times slower than Animagine XL 4.0, with ByteDance's Hyper-SDXL 8-step CFG LoRA merged in. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime wyższej jakości z tagów w stylu Danbooru w 8 krokach z guidance, około cztery razy wolniej niż Animagine XL 4.0, z wbudowaną 8-krokową LoRA Hyper-SDXL CFG od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            model: `${HF}/SearchingMan/illustrious-xl-v1.0-hyper8cfg-GGUF/resolve/main/illustrious-xl-v1.0-hyper8cfg-Q8_0.gguf`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "masterpiece, best quality, 1girl, solo, witch hat, long black hair, night, full moon, magic circle, glowing",
               negativePrompt: "worst quality, low quality, lowres, bad anatomy, bad hands, blurry, jpeg artifacts", width: 1024,
               height: 1024, steps: 8, cfg: 5, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
        folder: "Illustrious XL",
        platforms: ["desktop"],
        licenses: ["creativeml-openrail-pp-m.md", "hyper-sd.md"],
        notice: "CreativeML Open RAIL++-M: the use restrictions in Attachment A of the license apply (see About). Modified by Brulion: the Hyper-SDXL 8-step CFG LoRA (ByteDance) merged into Illustrious XL v1.0 (OnomaAI), 8-bit weights.",
        files: {
            "illustrious-xl-v1.0-hyper8cfg-Q8_0.gguf": [4180186912, "acb099be3aa050546451c42db538b53f04eba0711dcfcee065a8ffe5f4bec869"],
            "sdxl_vae.safetensors": [334641162, "235745af8d86bf4a4c1b5b4f529868b37019a10f7c0b2e79ad0abca3a22bc6e1"],
        },
    },
    "sd-turbo": {
        name: "SD-Turbo",
        gb: 1.9,
        note: {
            en: "Stable Diffusion Turbo: one step, no guidance. The fastest way to try the app. Powered by Stability AI; Stability AI Community License.",
            pl: "Stable Diffusion Turbo: jeden krok, bez guidance. Najszybszy sposób, by wypróbować aplikację. Powered by Stability AI; licencja Stability AI Community License.",
        },
        urls: { model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf` },
        load: { prediction: "eps", flashAttn: false },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
        folder: "SD-Turbo",
        platforms: ["web", "desktop"],
        licenses: ["stability-ai-community-license.md"],
        notice: "Powered by Stability AI. This Stability AI Model is licensed under the Stability AI Community License.",
        files: {
            "sd_turbo-f16-q8_0.gguf": [2023745376, "d50be7655f0a554cf8041c145d88b210bd5f3c545423119dee62ae08cae51580"],
        },
    },
    "sd-turbo-mobile": {
        name: { en: "SD-Turbo for phones", pl: "SD-Turbo na telefony" },
        gb: 1.9,
        note: {
            en: "SD-Turbo with the TAESD decoder and flash attention. On Adreno phones the full VAE and plain attention crash or hang the GPU. Powered by Stability AI; Stability AI Community License.",
            pl: "SD-Turbo z dekoderem TAESD i flash attention. Na telefonach z Adreno pełny VAE i zwykła atencja wieszają GPU. Powered by Stability AI; licencja Stability AI Community License.",
        },
        urls: {
            model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf`,
            taesd: `${HF}/madebyollin/taesd/resolve/main/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "eps", flashAttn: true },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
        folder: "SD-Turbo for phones",
        platforms: ["web"],
        licenses: ["stability-ai-community-license.md"],
        notice: "Powered by Stability AI. This Stability AI Model is licensed under the Stability AI Community License.",
        files: {
            "sd_turbo-f16-q8_0.gguf": [2023745376, "d50be7655f0a554cf8041c145d88b210bd5f3c545423119dee62ae08cae51580"],
            "diffusion_pytorch_model.safetensors": [9793292, "db169d69145ec4ff064e49d99c95fa05d3eb04ee453de35824a6d0f325513549"],
        },
    },
};
