// The models Brulion offers live in catalog.json (schema 2), which the Qt desktop app reads too;
// catalog-schema.js turns it into the flat, keyed CATALOG the page and the WebView desktop use.
import { adaptCatalog } from "./catalog-schema.js";

export const HF = "https://huggingface.co";

export const CATALOG = adaptCatalog(await (await fetch(new URL("./catalog.json", import.meta.url))).json());
