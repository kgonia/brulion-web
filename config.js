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
    // Community and source links in the left navigation rail; empty hides the link.
    discordUrl: "https://discord.gg/7aWX3vGGUq",
    githubUrl: "https://github.com/kgonia/brulion-web",
    // Optional sponsor per slot ("rail", "gallery"): { title, text, url, image }. Text fields
    // may be { en, pl }. A slot without a sponsor shows a promo for the apps or the coffee link.
    sponsors: {},
    // RFC 3161 time-stamping authority for the Content Credentials, e.g. "/tsa": a same-origin
    // proxy, since public TSAs send no CORS headers. Empty, or unreachable within 5 s, signs
    // without a time-stamp.
    tsaUrl: "",
    // Where the desktop-app line under a new image links: the landing page once it exists.
    landingUrl: "#apps",
    // The Brulion app on Google Play.
    playUrl: "https://play.google.com/store/apps/details?id=si.brulion.app",
    // Optional waiting-list collector path (e.g. "/api/waitlist") and privacy policy URLs per
    // language (e.g. { en: "/privacy", pl: "/pl/privacy" }). Forms and policy links stay hidden
    // until a deployment sets them.
    waitlistUrl: "",
    privacyUrl: { en: "", pl: "" },
    // Optional extra footer links for a deployment: [{ url: { en, pl }, label: { en, pl } }].
    // Empty hides the group and its separators.
    footerLinks: [],
    // Experimental WebMCP agent tools (webmcp.js). Off by default.
    webmcp: false,
    webmcpTrialToken: "",
};
