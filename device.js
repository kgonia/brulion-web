// Whether the page runs on a phone, for the phone notice (FR-W1, FR-W5): "android", "iphone" or
// null for a computer or a tablet, which get the normal page. Client Hints' `mobile` where the
// browser has them (Chromium), the user-agent string elsewhere, and the screen and pointer for
// what both miss: a phone asking for the desktop site reports a desktop user agent. No imports, so
// Node tests it with recorded browser values.
export function detectPhone({ userAgentData = null, userAgent = "", maxTouchPoints = 0, screen = null, coarsePointer = false } = {}) {
    const apple = /iPhone|iPod|iPad|Macintosh/.test(userAgent);
    // No phone runs Windows or ChromeOS, but a small 2-in-1 in tablet mode has a phone-sized screen.
    const computerOs = /^(Windows|Chrome OS|ChromeOS)$/i.test(userAgentData?.platform ?? "") || /Windows NT|CrOS/.test(userAgent);
    // CSS pixels: phones are under 600 on their short side, tablets (iPad mini: 744) above.
    const phoneScreen = !computerOs && coarsePointer && maxTouchPoints > 0 && !!screen && Math.min(screen.width, screen.height) < 600;
    if (/iPhone|iPod/.test(userAgent)) return "iphone";
    if (typeof userAgentData?.mobile === "boolean") {
        if (userAgentData.mobile) return /^(iOS|iPadOS|macOS)$/i.test(userAgentData.platform ?? "") ? "iphone" : "android";
        return phoneScreen ? (apple ? "iphone" : "android") : null;
    }
    // An Android tablet's user agent has no "Mobile".
    if (/Android/.test(userAgent) && /Mobile/.test(userAgent)) return "android";
    // iPadOS and an iPhone asking for the desktop site both say Macintosh; only the screen tells them apart.
    if (phoneScreen) return apple ? "iphone" : "android";
    return null;
}
