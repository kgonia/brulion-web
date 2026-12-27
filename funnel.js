// How much faster the desktop app makes the same image, from the measured benchmark rows (BENCH_ROWS).
// Pure: the rows are a parameter, so the tests check every figure.

// Presets measured under another row's name: the phone file set of SD-Turbo is SD-Turbo.
const ROW_OF = { "sd-turbo-mobile": "sd-turbo" };

export const benchRow = (rows, preset) => rows.find((row) => row.preset === (ROW_OF[preset] ?? preset)) ?? null;

// { cuda, vulkan }: web time ÷ desktop time, rounded down to one decimal ("up to 5.4×"); null where
// a time is missing or the desktop isn't faster. Null for a reference row (not offered on the web).
export function speedUp(rows, preset) {
    const row = benchRow(rows, preset);
    if (!row || row.reference || !(row.web > 0)) return null;
    const ratio = (desktop) => {
        if (!(desktop > 0)) return null;
        const down = Math.floor((row.web / desktop) * 10 + 1e-9) / 10;
        return down > 1 ? down : null;
    };
    const figures = { cuda: ratio(row.desktopCuda), vulkan: ratio(row.desktopVulkan) };
    return figures.cuda || figures.vulkan ? figures : null;
}

// The backend to name after `shown` lines: CUDA and Vulkan take turns, CUDA first; a missing one
// gives way to the other.
export function backendFor(figures, shown) {
    const turn = shown % 2 === 0 ? "cuda" : "vulkan";
    return figures[turn] ? turn : turn === "cuda" ? "vulkan" : "cuda";
}

// True when the preset runs in the Brulion Android app (any Android backend present in BENCH_ROWS).
export function hasAndroid(rows, preset) {
    const row = benchRow(rows, preset);
    if (!row || row.reference) return false;
    return Boolean(row.androidGpu || row.androidHexagon || row.androidQnn || row.androidLitert);
}

// Next post-image funnel item on a desktop browser: alternates between the Android app (when the
// preset runs on Android) and the desktop app waitlist (CUDA / Vulkan taking turns).
export function desktopFunnel(rows, preset, shown) {
    const figures = speedUp(rows, preset);
    const android = hasAndroid(rows, preset);
    if (!figures && !android) return null;
    if (android && (!figures || shown % 2 === 0)) return { androidModel: true };
    const desktopTurn = android ? Math.floor(shown / 2) : shown;
    return { figures, backend: backendFor(figures, desktopTurn) };
}
