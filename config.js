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
    // RFC 3161 time-stamping authority for the Content Credentials, e.g. "/tsa": a same-origin
    // proxy, since public TSAs send no CORS headers. Empty, or unreachable within 5 s, signs
    // without a time-stamp.
    tsaUrl: "",
    // Where the desktop-app line under a new image links: the landing page once it exists.
    landingUrl: "#apps",
    // The Brulion app on Google Play. Until it is set, the phone notice and the line under a new
    // image on an Android phone link to the Desktop & Android page and say it is coming.
    playUrl: "",
    // The iPhone waiting list. Its form shows only when both are set; until then the notice offers
    // the "I want this" vote. The form POSTs `email` and `lang`, form-encoded; any 2xx is success.
    // Another origin must answer with `Access-Control-Allow-Origin: https://brulion.si`, or the
    // browser delivers the address but the page reads a failure (and the user may send it again);
    // a same-origin path such as "/api/waitlist", proxied like /api/log, needs no CORS.
    waitlistUrl: "",
    privacyUrl: "",
    // The tools for AI agents (WebMCP, webmcp.js). Off: the page never offers them, even where the
    // browser has WebMCP. Parked by the owner until the site has more visitors; stage 7 review r1
    // findings are open (reports/web-s7.md).
    webmcp: false,
    // The WebMCP origin-trial token for this page's origin. While it is empty the page adds no trial
    // tag; WebMCP then works only where the browser has it on (a flag), and the page is the same
    // without it.
    webmcpTrialToken: "",
};
