// Site-specific settings for a deployment. Slots only show content listed here or the built-in
// promos; the page loads no third-party ad scripts.
export const SITE = {
    name: "Brulion",
    // Copyright line on the About page; empty hides it.
    owner: "Krzysztof Gonia",
    copyrightYear: "2026",
    // e.g. "https://buymeacoffee.com/<name>" or "https://ko-fi.com/<name>"; empty hides the link.
    coffeeUrl: "https://ko-fi.com/krzysztofgonia",
    // Optional sponsor per slot ("rail", "gallery"): { title, text, url, image }. Text fields
    // may be { en, pl }. A slot without a sponsor shows a promo for the apps or the coffee link.
    sponsors: {},
};
