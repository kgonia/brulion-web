// Run with node --test from examples/web. The request and answers the collector expects
// (sd-web-deploy collector/waitlist.py), as documented in waitlist.js.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CONSENT_TEXTS, consentPage, waitlistBody, waitlistOutcome, WAITLIST_SOURCES } from "../waitlist.js";
import { allLanguages, textHash } from "../i18n.js";

const ORIGIN = "https://brulion.si";

test("the form carries every field the collector requires, each once", () => {
    const body = waitlistBody({ email: " ada@example.org ", lang: "pl", source: "android", consentVersion: "1a2b3c4d", page: "/pl/#apps" });
    assert.equal(body.toString(), "email=ada%40example.org&lang=pl&source=android&consent=yes&consentVersion=1a2b3c4d&page=%2Fpl%2F%23apps&website=");
    assert.equal(waitlistBody({ email: "a@b.org", lang: "en", source: "iphone", consentVersion: "x", page: "/", trap: "bot" }).get("website"), "bot");
    assert.deepEqual(WAITLIST_SOURCES, ["iphone", "desktop", "android"]);
});

test("every consent version can be traced to its text, the current one included", () => {
    const [en, pl] = allLanguages("waitlist.consent");
    assert.deepEqual(CONSENT_TEXTS[textHash(`${en}\n${pl}`)], { en, pl }, "add the current consent text to CONSENT_TEXTS");
    for (const [version, text] of Object.entries(CONSENT_TEXTS)) {
        assert.equal(textHash(`${text.en}\n${text.pl}`), version);
    }
});

test("the consent page is what the collector accepts", () => {
    assert.equal(consentPage("/pl/", "#apps"), "/pl/#apps");
    assert.equal(consentPage("/", ""), "/");
    assert.equal(consentPage("/", "#żółw x"), "/#wx", "printable ASCII only");
    assert.equal(consentPage("/" + "a".repeat(300), "").length, 200);
    assert.equal(consentPage("", ""), "/");
});

test("answers", () => {
    assert.deepEqual(waitlistOutcome(200, { status: "pending" }, ORIGIN), { key: "waitlist.pending", done: true, remove: null });
    assert.deepEqual(waitlistOutcome(200, { status: "subscribed" }, ORIGIN), { key: "toast.waitlistThanks", done: true, remove: null });
    const remove = `${ORIGIN}/api/waitlist/unsubscribe?token=1.abc&lang=en`;
    assert.equal(waitlistOutcome(200, { status: "subscribed", remove }, ORIGIN).remove, remove);
    for (const bad of ["javascript:alert(1)", "https://evil.example/api/waitlist/unsubscribe?token=1", `${ORIGIN}/elsewhere`, 7]) {
        assert.equal(waitlistOutcome(200, { status: "subscribed", remove: bad }, ORIGIN).remove, null, String(bad));
    }
    assert.equal(waitlistOutcome(400, { error: "email" }, ORIGIN).key, "waitlist.badEmail");
    assert.equal(waitlistOutcome(429, null, ORIGIN).key, "waitlist.tooMany");
    for (const [status, body] of [[400, { error: "consent" }], [503, { error: "mail" }], [415, null], [500, null], [200, { status: "odd" }], [200, null]]) {
        assert.deepEqual(waitlistOutcome(status, body, ORIGIN), { key: "toast.waitlistFailed", done: false, remove: null }, `${status}`);
    }
});
