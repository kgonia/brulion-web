// Opt-out diagnostics posted to api/log. Where no collector answers (plain static hosting),
// the first failed request switches them off.
const FLUSH_INTERVAL_MS = 5000;
const MAX_BATCH_EVENTS = 300;
// sd.cpp echoes the prompt and its tokens in these lines; exact-match redaction would still
// leak single words through the token list, so the whole line is dropped.
const PROMPT_LINE = /split prompt|parse '|prompt: /;

const session = crypto.randomUUID();
let endpoint = "api/log";
let enabled = true;
let held = false;
let queue = [];
let prompts = [];

function redact(text) {
    if (PROMPT_LINE.test(text)) {
        return "<prompt line removed>";
    }
    for (const p of prompts) {
        text = text.split(p).join("<prompt>");
    }
    return text;
}

function flush(useBeacon = false) {
    if (!endpoint || !enabled || held || queue.length === 0) {
        return;
    }
    const body = JSON.stringify({ session, events: queue.splice(0, MAX_BATCH_EVENTS) });
    if (useBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }));
        return;
    }
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 60000 })
        .then((r) => { if (!r.ok) endpoint = null; })
        .catch(() => { endpoint = null; });
}

// defaultOn applies until the visitor makes a choice.
export function initTelemetry(checkbox, defaultOn = true) {
    enabled = defaultOn;
    try {
        const stored = localStorage.getItem("sd-web.telemetry");
        if (stored !== null) {
            enabled = stored !== "off";
        }
    } catch {}
    checkbox.checked = enabled;
    checkbox.onchange = () => {
        enabled = checkbox.checked;
        if (!enabled) {
            queue = [];
        }
        try {
            localStorage.setItem("sd-web.telemetry", enabled ? "on" : "off");
        } catch {}
    };
    setInterval(flush, FLUSH_INTERVAL_MS);
    addEventListener("pagehide", () => flush(true));
    addEventListener("error", (e) => track("error", { message: redact(`${e.message} (${e.filename}:${e.lineno})`) }));
    addEventListener("unhandledrejection", (e) => track("error", { message: redact(String(e.reason?.stack ?? e.reason)) }));
}

// Events queue up but are not sent until the visitor has seen the diagnostics notice.
export function holdTelemetry(value) {
    held = value;
    flush();
}

export function telemetryChoiceMade() {
    try {
        return localStorage.getItem("sd-web.telemetry") !== null;
    } catch {
        return true;
    }
}

// Callers must not put prompt text into event data; log lines and errors are redacted here.
export function setPrompts(values) {
    prompts = values.filter((v) => v.trim().length > 0);
}

export function track(type, data = {}) {
    if (enabled && endpoint) {
        queue.push({ ts: Date.now(), type, data });
        flush();
    }
}

export function trackLog(level, text) {
    if (enabled && endpoint) {
        queue.push({ ts: Date.now(), type: "log", data: { level, text: redact(text) } });
        if (queue.length >= 100) {
            flush();
        }
    }
}

export function redactError(message) {
    return redact(String(message));
}

export async function deviceInfo(adapter) {
    const info = {
        userAgent: navigator.userAgent,
        cores: navigator.hardwareConcurrency,
        deviceMemoryGiB: navigator.deviceMemory,
        jspi: "Suspending" in WebAssembly,
        wgslFeatures: navigator.gpu ? [...navigator.gpu.wgslLanguageFeatures] : [],
    };
    try {
        // Android's user agent string no longer names the phone model.
        info.uaData = await navigator.userAgentData?.getHighEntropyValues(["model", "platformVersion"]);
        info.storage = await navigator.storage?.estimate();
    } catch {}
    if (adapter) {
        const { vendor, architecture, device, description } = adapter.info;
        info.gpu = { vendor, architecture, device, description };
        info.limits = {};
        for (const key in adapter.limits) {
            info.limits[key] = adapter.limits[key];
        }
        info.features = [...adapter.features];
    }
    return info;
}
