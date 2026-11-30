// Run with node --test from examples/web.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DESKTOP, STRINGS, formatNumber, setVariant, t, tp } from "../i18n.js";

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
