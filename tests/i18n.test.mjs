// Run with node --test from examples/web.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DESKTOP, STRINGS, formatNumber, languageOffer, setVariant, t, tp } from "../i18n.js";

test("Polish plurals pick one, few, many and other", () => {
    STRINGS.en["test.steps"] = { one: "{n} step", other: "{n} steps" };
    STRINGS.pl["test.steps"] = { one: "{n} krok", few: "{n} kroki", many: "{n} kroków", other: "{n} kroku" };
    try {
        assert.equal(tp("test.steps", 1, {}, "pl"), "1 krok");
        assert.equal(tp("test.steps", 2, {}, "pl"), "2 kroki");
        assert.equal(tp("test.steps", 5, {}, "pl"), "5 kroków");
        assert.equal(tp("test.steps", 22, {}, "pl"), "22 kroki");
        assert.equal(tp("test.steps", 12, {}, "pl"), "12 kroków");
        assert.equal(tp("test.steps", 1.5, {}, "pl"), "1,5 kroku");
        assert.equal(tp("test.steps", 1, {}, "en"), "1 step");
        assert.equal(tp("test.steps", 2, {}, "en"), "2 steps");
        // t() on a plural entry gives the "other" form rather than an object.
        assert.equal(t("test.steps", { n: 3 }, "en"), "3 steps");
    } finally {
        delete STRINGS.en["test.steps"];
        delete STRINGS.pl["test.steps"];
    }
});

test("numbers use the language's separators", () => {
    assert.equal(formatNumber(0.58, {}, "pl"), "0,58");
    assert.equal(formatNumber(0.58, {}, "en"), "0.58");
    assert.equal(formatNumber(4.1, { maximumFractionDigits: 1 }, "pl"), "4,1");
    assert.match(formatNumber(12345, {}, "pl"), /^12\s345$/);
});

test("placeholders, fallbacks and the desktop variant", () => {
    assert.equal(t("setup.ok", { gpu: "RTX" }, "pl"), "GPU: RTX");
    assert.equal(t("no.such.key", {}, "pl"), "no.such.key");
    assert.equal(t("setup.ok", {}, "en"), "GPU: {gpu}");
    setVariant("desktop");
    try {
        assert.equal(t("model.preset", {}, "en"), DESKTOP.en["model.preset"]);
        assert.equal(t("nav.create", {}, "pl"), STRINGS.pl["nav.create"]);
    } finally {
        setVariant(null);
    }
});

test("every language has the same keys", () => {
    for (const table of [STRINGS, DESKTOP]) {
        const keys = Object.values(table).map((strings) => Object.keys(strings).sort().join("\n"));
        assert.ok(keys.every((k) => k === keys[0]));
    }
});

test("counts take the language's plural form and number format", () => {
    const steps = (n, language) => tp("bench.steps", n, {}, language);
    assert.deepEqual([1, 2, 5, 22, 1.5].map((n) => steps(n, "pl")), ["1 krok", "2 kroki", "5 kroków", "22 kroki", "1,5 kroku"]);
    assert.deepEqual([1, 2, 1.5].map((n) => steps(n, "en")), ["1 step", "2 steps", "1.5 steps"]);
    assert.equal(tp("gallery.info", 22, { size: "3,4" }, "pl"), "22 obrazy · 3,4 MB w tej przeglądarce");
    assert.equal(tp("gallery.info", 12, { size: "3,4" }, "pl"), "12 obrazów · 3,4 MB w tej przeglądarce");
    assert.equal(tp("gallery.infoFiltered", 1, { shown: "1" }, "pl"), "1 z 1 obrazu");
    assert.equal(tp("gallery.info", 1234, { size: "1" }, "pl"), "1234 obrazy · 1 MB w tej przeglądarce");
    assert.match(formatNumber(12345.6, {}, "pl"), /^12\s345,6$/u, "a no-break space groups the thousands");
    assert.equal(tp("confirm.clearGallery", 1, {}, "en"), "Delete the image from this browser? Export it first if you want to keep it.");
    assert.match(tp("confirm.clearGallery", 22, {}, "pl"), /^Usunąć wszystkie obrazy \(22\)/u, "a plain string still takes {n}");
});

test("the banner offers the saved language first, else the browser's, never a dismissed pair", () => {
    assert.equal(languageOffer("en", "pl", ["en-US"]), "pl", "a saved choice wins over the browser");
    assert.equal(languageOffer("en", "en", ["pl-PL"]), null, "the saved choice is this page's language");
    assert.equal(languageOffer("en", null, ["pl-PL", "en"]), "pl");
    assert.equal(languageOffer("en", null, ["de-DE", "pl"]), "pl", "the first supported one, not the first one");
    assert.equal(languageOffer("en", null, ["en-GB", "pl"]), null);
    assert.equal(languageOffer("en", null, ["de", "fr"]), null, "no match: English, nothing offered");
    assert.equal(languageOffer("pl", "en", ["pl"]), "en");
    assert.equal(languageOffer("en", "pl", [], ["en>pl"]), null, "dismissed");
    assert.equal(languageOffer("pl", "en", [], ["en>pl"]), "en", "another pair stays offered");
    assert.equal(languageOffer("en", "xx", ["pl"]), "pl", "an unknown saved value counts as none");
});
