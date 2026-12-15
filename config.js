// Site-specific settings for a deployment. Slots only show content listed here or the built-in
// promos; the page loads no third-party ad scripts.
export const SITE = {
    // The app's name and the site's domain: the page, its Content Credentials and their signing
    // certificate use them. "Brulion" is not covered by the code's MIT licence; a fork that deploys
    // the page under its own name sets both here.
    name: "Brulion",
    domain: "brulion.si",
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
    // The waiting lists: the iPhone notice and "Notify me" on the Desktop & Android page. The forms
    // show only when both are set; until then the iPhone notice offers the "I want this" vote. The
    // request and its answers are documented in waitlist.js; the site's collector serves this
    // same-origin path (another origin would need CORS).
    waitlistUrl: "/api/waitlist",
    // The site's privacy policy per language, e.g. { en: "/privacy", pl: "/pl/privacy" }. The policy
    // is the deployment's own, not part of this repository; empty hides the links to it.
    privacyUrl: { en: "", pl: "" },
    // The tools for AI agents (webmcp.js). Off: the page never offers agent tools, even where the
    // browser has WebMCP.
    webmcp: false,
    // The WebMCP origin-trial token for this page's origin. While it is empty the page adds no trial
    // tag; WebMCP then works only where the browser has it on (a flag), and the page is the same
    // without it.
    webmcpTrialToken: "",
};
