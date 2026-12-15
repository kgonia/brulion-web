// Opt-out diagnostics posted to api/log. Where no collector answers (plain static hosting),
// the first failed request switches them off.
const FLUSH_INTERVAL_MS = 5000;
const MAX_BATCH_EVENTS = 300;
// sd.cpp echoes the prompt and its tokens in these lines; exact-match redaction would still
// leak single words through the token list, so the whole line is dropped.
const PROMPT_LINE = /split prompt|parse '|prompt: /;
// Log lines stay in memory and are only sent with a failure; successful runs send stage timings.
const LOG_TAIL_LINES = 300;
const LOG_TAIL_CHARS = 48000;
// "sample completed in 6.41 s", "vae_encode completed in 842.30 ms"; older engines: "sampling completed, taking 6.41s".
// Namespaced operations keep their name ("sefi::sample"), so they are not added to "sample".
const PHASE_LINE = /([\w:]+) completed,? (?:taking|in) ([\d.]+) ?(ms|s)\b/;

const session = crypto.randomUUID();
let endpoint = "api/log";
let enabled = true;
let held = false;
let queue = [];
let prompts = [];
let logTail = [];
let phases = {};

// A URL in a log line or an error, with any trailing punctuation outside it.
const URL_TEXT = /\bhttps?:\/\/[^\s"'<>()]+/gi;

const extension = (name) => {
    const ext = /\.([a-z0-9]{1,12})$/i.exec(name); // "safetensors" is 11
    return ext ? `.${ext[1].toLowerCase()}` : "";
};

// A custom model's source as diagnostics name it: a picked file as "local" and its extension, a
// URL as its host and extension. Paths, file names and query strings can name the user or carry
// an access token, so they are not sent.
export function sourceSummary(source) {
    if (typeof source !== "string") return `local${extension(source?.name ?? "")}`;
    try {
        const url = new URL(source, globalThis.location?.href);
        return `${url.host}/*${extension(url.pathname)}`;
    } catch {
        return "<url>";
    }
}

// URLs in log lines and errors: the page's own files keep their path (stack traces), any other
// address shows only its host and extension, as in sourceSummary().
function redactUrl(match) {
    const [, text, tail] = /^(.*?)([.,;:!?]*)$/.exec(match);
    try {
        const url = new URL(text);
        if (url.origin === globalThis.location?.origin) return `${url.origin}${url.pathname}${tail}`;
    } catch {}
    return `${sourceSummary(text)}${tail}`;
}

function redact(text) {
    if (PROMPT_LINE.test(text)) {
        return "<prompt line removed>";
    }
    for (const p of prompts) {
        text = text.split(p).join("<prompt>");
    }
    return text.replace(URL_TEXT, redactUrl);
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

// The desktop app sends nothing.
export function disableTelemetry() {
    enabled = false;
    endpoint = null;
    queue = [];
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
    addEventListener("error", (e) => trackFailure("error", { message: redact(`${e.message} (${e.filename}:${e.lineno})`) }));
    addEventListener("unhandledrejection", (e) => trackFailure("error", { message: redact(String(e.reason?.stack ?? e.reason)) }));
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

// Sends the event together with the most recent log lines.
export function trackFailure(type, data = {}) {
    track(type, data);
    if (!enabled || !endpoint || logTail.length === 0) {
        return;
    }
    const lines = [];
    let size = 0;
    for (let i = logTail.length - 1; i >= 0 && size + logTail[i].length <= LOG_TAIL_CHARS; i--) {
        lines.unshift(logTail[i]);
        size += logTail[i].length;
    }
    logTail = [];
    queue.push({ ts: Date.now(), type: "log_tail", data: { reason: type, lines } });
    flush();
}

export function trackLog(level, text) {
    const line = redact(text);
    const phase = PHASE_LINE.exec(line);
    if (phase) {
        const seconds = Number(phase[2]) / (phase[3] === "ms" ? 1000 : 1);
        phases[phase[1]] = +((phases[phase[1]] ?? 0) + seconds).toFixed(2);
    }
    logTail.push(`${level} ${line}`);
    if (logTail.length > LOG_TAIL_LINES) {
        logTail.shift();
    }
}

// Seconds per engine operation ("sample", "vae_decode", ...) logged since the last call.
export function takePhases() {
    const taken = phases;
    phases = {};
    return taken;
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
