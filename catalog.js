// The models Brulion offers live in catalog.json (schema 2), which the Qt desktop app reads too;
// catalog-schema.js turns it into the flat, keyed CATALOG the page and the WebView desktop use.
import { adaptCatalog } from "./catalog-schema.js";

export const HF = "https://huggingface.co";

async function loadCatalog() {
    const url = new URL("./catalog.json", import.meta.url);
    const response = await fetch(url);
    if (!response.ok) {
        // Nothing on the page works without it: say so on the page, not only in the console.
        const message = `${url.pathname}: ${response.status} ${response.statusText}. The model catalogue is missing from this deployment.`;
        document.body.prepend(Object.assign(document.createElement("p"), { className: "fatal", textContent: message }));
        throw new Error(message);
    }
    return adaptCatalog(await response.json());
}

export const CATALOG = await loadCatalog();
