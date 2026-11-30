// Run with node --test from examples/web.
import assert from "node:assert/strict";
import { test } from "node:test";
import { detectPhone } from "../device.js";

const PHONE = { width: 412, height: 915 };
const IPHONE = { width: 390, height: 844 };
const CASES = [
    ["Pixel, Chrome with Client Hints", "android", {
        userAgentData: { mobile: true, platform: "Android" },
        userAgent: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        maxTouchPoints: 5, screen: PHONE, coarsePointer: true }],
    ["Galaxy S23, Samsung Internet, user agent only", "android", {
        userAgent: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
        maxTouchPoints: 5, screen: { width: 384, height: 832 }, coarsePointer: true }],
    ["Firefox for Android", "android", {
        userAgent: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0", maxTouchPoints: 5, screen: PHONE, coarsePointer: true }],
    ["Android phone, Chrome asking for the desktop site", "android", {
        userAgentData: { mobile: false, platform: "Linux" },
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        maxTouchPoints: 5, screen: PHONE, coarsePointer: true }],
    ["iPhone, Safari", "iphone", {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        maxTouchPoints: 5, screen: IPHONE, coarsePointer: true }],
    ["iPhone, Chrome (WebKit)", "iphone", {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
        maxTouchPoints: 5, screen: IPHONE, coarsePointer: true }],
    ["iPhone, Safari asking for the desktop site", "iphone", {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        maxTouchPoints: 5, screen: IPHONE, coarsePointer: true }],
    ["iPad, Safari in desktop mode (the default)", null, {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        maxTouchPoints: 5, screen: { width: 820, height: 1180 }, coarsePointer: true }],
    ["iPad mini, Safari in desktop mode", null, {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        maxTouchPoints: 5, screen: { width: 744, height: 1133 }, coarsePointer: true }],
    ["iPad, an older user agent", null, {
        userAgent: "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1",
        maxTouchPoints: 5, screen: { width: 768, height: 1024 }, coarsePointer: true }],
    ["Android tablet, Chrome with Client Hints", null, {
        userAgentData: { mobile: false, platform: "Android" },
        userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        maxTouchPoints: 5, screen: { width: 800, height: 1280 }, coarsePointer: true }],
    ["Android tablet, Firefox", null, {
        userAgent: "Mozilla/5.0 (Android 14; Tablet; rv:133.0) Gecko/133.0 Firefox/133.0", maxTouchPoints: 5, screen: { width: 800, height: 1280 }, coarsePointer: true }],
    ["Windows, Chrome", null, {
        userAgentData: { mobile: false, platform: "Windows" },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        maxTouchPoints: 0, screen: { width: 1920, height: 1080 }, coarsePointer: false }],
    ["Windows touch laptop, Edge", null, {
        userAgentData: { mobile: false, platform: "Windows" },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        maxTouchPoints: 10, screen: { width: 1280, height: 800 }, coarsePointer: false }],
    ["Windows 2-in-1 in tablet mode, 853 × 533 CSS px, Edge", null, {
        userAgentData: { mobile: false, platform: "Windows" },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        maxTouchPoints: 10, screen: { width: 853, height: 533 }, coarsePointer: true }],
    ["Windows 2-in-1 in tablet mode, Firefox (no Client Hints)", null, {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
        maxTouchPoints: 10, screen: { width: 853, height: 533 }, coarsePointer: true }],
    ["Chromebook tablet, small screen", null, {
        userAgentData: { mobile: false, platform: "Chrome OS" },
        userAgent: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        maxTouchPoints: 10, screen: { width: 900, height: 560 }, coarsePointer: true }],
    ["Mac, Safari", null, {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        maxTouchPoints: 0, screen: { width: 1512, height: 982 }, coarsePointer: false }],
    ["Linux, Firefox", null, {
        userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", maxTouchPoints: 0, screen: { width: 1920, height: 1080 } }],
];

for (const [name, expected, values] of CASES) {
    test(`${name}: ${expected ?? "the normal page"}`, () => assert.equal(detectPhone(values), expected));
}

test("missing values mean a computer", () => {
    assert.equal(detectPhone(), null);
    assert.equal(detectPhone({ userAgent: "" }), null);
});
