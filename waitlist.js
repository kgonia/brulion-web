// The waiting lists: one e-mail when an app is available (the iPhone notice, and "Notify me" on
// the Desktop & Android page). Web only.
//
// The contract with the collector (sd-web-deploy, collector/waitlist.py, which must accept exactly
// this; its README points here):
//   POST SITE.waitlistUrl, application/x-www-form-urlencoded, each field once:
//     email           the address as typed (the collector trims and lower-cases it), at most 254
//     lang            en | pl: the page's language, for the e-mails
//     source          iphone | desktop | android: the app
//     consent         yes: sent only once the consent box is ticked
//     consentVersion  a hash of the consent text in every language (main.js), [A-Za-z0-9._-]{1,64}
//     page            where it was given: path and hash, printable ASCII, starts with "/", <= 200
//     website         the honeypot: empty from a person; a filled one is answered as a success and dropped
//   Answers (JSON):
//     200 {"status": "subscribed", "remove"?: url}   on the list; "remove" only for a new address
//     200 {"status": "pending"}                      double opt-in: a confirmation e-mail went out
//     400 {"error": "<field>"}   413, 415 (not a form), 429 (nginx's rate limit), 503 {"error": "mail"}

export const WAITLIST_SOURCES = ["iphone", "desktop", "android"];

// Every consent text the forms have shown, by its consentVersion: textHash (i18n.js) of the English
// and the Polish "waitlist.consent" joined by a newline. A stored version can then be traced to the
// words the person agreed to (GDPR Art. 7(1)). When the text changes, add it here; the tests fail
// until the current text is listed.
export const CONSENT_TEXTS = {
    f82c5583: {
        en: "Send me one e-mail when this app is available. CodeLoom keeps my address only for that, for at most 2 years, and I can withdraw at any time.",
        pl: "Chcę dostać jedną wiadomość, gdy ta aplikacja będzie dostępna. CodeLoom przechowuje mój adres tylko w tym celu, najdłużej 2 lata, a zgodę mogę wycofać w każdej chwili.",
    },
};

// The consent record's page: what location shows, reduced to what the collector accepts.
export function consentPage(pathname, hash) {
    return (pathname + hash).replace(/[^\x21-\x7e]/g, "").slice(0, 200) || "/";
}

export function waitlistBody({ email, lang, source, consentVersion, page, trap = "" }) {
    return new URLSearchParams({ email: email.trim(), lang, source, consent: "yes", consentVersion, page, website: trap });
}

// What the form says after an answer: an i18n key, whether the form is finished, and the address's
// removal link (only a same-origin one, so a wrong answer can't put another site's link here).
export function waitlistOutcome(httpStatus, body, origin) {
    if (httpStatus === 200 && body?.status === "pending") {
        return { key: "waitlist.pending", done: true, remove: null };
    }
    if (httpStatus === 200 && body?.status === "subscribed") {
        let remove = null;
        try {
            const url = new URL(body.remove, origin);
            if (url.origin === origin && url.pathname === "/api/waitlist/unsubscribe") remove = url.href;
        } catch {}
        return { key: "toast.waitlistThanks", done: true, remove };
    }
    if (httpStatus === 400 && body?.error === "email") {
        return { key: "waitlist.badEmail", done: false, remove: null };
    }
    if (httpStatus === 429) {
        return { key: "waitlist.tooMany", done: false, remove: null };
    }
    return { key: "toast.waitlistFailed", done: false, remove: null };
}
