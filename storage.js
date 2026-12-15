// Model files cached in the Origin Private File System, shared by the page and the worker.
const MODEL_DIR = "models";

// Files are cached by name, so generic diffusers names (vae/diffusion_pytorch_model.safetensors)
// get the Hugging Face repo prepended to keep different models apart.
export function cacheName(url) {
    const parts = new URL(url, self.location.href).pathname.split("/").filter(Boolean);
    const name = decodedName(parts.at(-1));
    if (!/^(diffusion_pytorch_model|model|tokenizer)\./.test(name) || parts.length < 2) {
        return name;
    }
    return `${parts[0]}_${parts[1]}_${name}`;
}

// QteaMix-%CE%A9.safetensors is cached as QteaMix-Ω.safetensors, its name in catalog.json. A name
// that doesn't decode, or decodes to a path, stays as it is.
function decodedName(name) {
    try {
        const decoded = decodeURIComponent(name);
        return /[\\/]/.test(decoded) ? name : decoded;
    } catch {
        return name;
    }
}

export async function modelDir() {
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle(MODEL_DIR, { create: true });
}

export async function listCachedModels() {
    const files = [];
    try {
        for await (const handle of (await modelDir()).values()) {
            if (handle.kind === "file") {
                files.push({ name: handle.name, size: (await handle.getFile()).size });
            }
        }
    } catch {}
    return files.sort((a, b) => b.size - a.size);
}

// Fails while the worker holds the file open for a loaded model.
export async function deleteCachedModel(name) {
    await (await modelDir()).removeEntry(name);
}
