// The composer pinned to the bottom of Create (UX-1): the prompt, chips that show the current
// settings (UX-13) and open them in popovers (UX-2), and the inline negative prompt (UX-3).
// The fields keep their ids, so the rest of the page reads them as before.
import { formatNumber, t } from "./i18n.js";

const $ = (id) => document.getElementById(id);

let modelInfo = () => ({ name: "", loaded: false });
let negativeShown = false;

function renderPills() {
    for (const group of document.querySelectorAll(".pills[data-select]")) {
        const select = $(group.dataset.select);
        if (group.children.length !== select.options.length) {
            group.replaceChildren(...[...select.options].map((option) => {
                const pill = document.createElement("button");
                pill.type = "button";
                pill.className = "pill";
                pill.dataset.value = option.value;
                pill.onclick = () => {
                    select.value = option.value;
                    select.dispatchEvent(new Event("change", { bubbles: true }));
                    renderComposer();
                };
                return pill;
            }));
        }
        [...select.options].forEach((option, i) => {
            const pill = group.children[i];
            pill.textContent = option.textContent;
            pill.setAttribute("aria-pressed", String(option.value === select.value));
        });
    }
}

export function renderComposer() {
    // The dot turns on only with the weights in memory, which happens with the first image.
    const { name, loaded, ready } = modelInfo();
    $("chipModelText").textContent = name;
    $("chipModelDot").classList.toggle("on", loaded);
    const modelLabel = t(loaded ? "chip.modelLoaded" : ready ? "chip.modelReady" : "chip.modelNotLoaded", { name });
    $("chipModel").title = modelLabel;
    $("chipModel").setAttribute("aria-label", modelLabel);

    const width = Number($("width").value);
    const height = Number($("height").value);
    const aspect = document.querySelector("[data-aspect][aria-pressed=true]")?.dataset.aspect;
    // Pixel sizes are written without grouping in every language ("1024 × 1024").
    $("chipSize").textContent = `${aspect ? `${aspect} · ` : ""}${width} × ${height}`;
    $("chipSize").setAttribute("aria-label", t("chip.size", { value: $("chipSize").textContent }));
    const loras = $("loras").children.length;
    $("chipLora").setAttribute("aria-label", loras ? t("chip.loras", { n: formatNumber(loras) }) : t("lora.title"));
    $("chipSteps").textContent = t("chip.steps", { n: $("steps").value });
    const cfg = Number($("cfg").value);
    $("chipCfg").textContent = t("chip.cfg", { n: Number.isFinite(cfg) ? formatNumber(cfg) : $("cfg").value });
    $("chipSeed").textContent = $("randomSeed").checked ? t("chip.seedRandom") : t("chip.seed", { n: $("seed").value });

    const negative = $("negativePrompt").value.trim() !== "";
    $("chipNegative").classList.toggle("has-value", negative);
    $("chipNegative").setAttribute("aria-expanded", String(negativeShown));
    $("negativeBox").hidden = !negativeShown;

    const thumb = $("inputThumb").getAttribute("src");
    $("slotThumb").hidden = !thumb;
    if (thumb) $("slotThumb").src = thumb;
    else $("slotThumb").removeAttribute("src");
    $("imageSlot").classList.toggle("has-image", !!thumb);
    $("imageSlot").setAttribute("aria-label", thumb ? t("input.slotSet") : t("input.title"));

    renderPills();
}

export function showNegative(shown, focus = false) {
    negativeShown = shown;
    renderComposer();
    if (focus) (shown ? $("negativePrompt") : $("chipNegative")).focus();
}

// The size, steps, CFG and seed chips share one popover, so each moves the focus to its own field;
// the model chip focuses the chosen preset, other chips the popover's first control. When a popover
// closes, the browser returns the focus to the chip that opened it; the chip it was moved to since
// takes it instead.
function wirePopovers() {
    let opener = null;
    const focusTarget = (chip, pop) => {
        const target = chip?.dataset.focus && $(chip.dataset.focus);
        const field = target?.querySelector('[aria-pressed="true"]') ?? target;
        return field || [...pop.querySelectorAll("button, input, select, textarea, summary, [tabindex]")]
            .find((el) => el.tabIndex >= 0 && el.getClientRects().length);
    };
    const anchor = (chip) => {
        opener = chip;
        for (const other of document.querySelectorAll(".anchored")) other.classList.remove("anchored");
        chip.classList.add("anchored");
    };
    for (const chip of document.querySelectorAll("[popovertarget]")) {
        chip.addEventListener("click", (e) => {
            const pop = $(chip.getAttribute("popovertarget"));
            // The size, steps, CFG and seed chips look like four controls: while their shared
            // popover is open, another of them moves it to itself and its field instead of closing it.
            if (pop.matches(":popover-open") && opener && opener !== chip) {
                e.preventDefault();
                anchor(chip);
                focusTarget(chip, pop)?.focus();
                return;
            }
            anchor(chip);
        });
    }
    for (const pop of document.querySelectorAll(".pop[popover]")) {
        pop.addEventListener("toggle", (e) => {
            if (e.newState !== "open") {
                // Only where the browser put the focus back: a click elsewhere keeps it there.
                if (opener && document.activeElement?.getAttribute("popovertarget") === pop.id) opener.focus();
                return;
            }
            focusTarget(opener, pop)?.focus();
        });
    }
}

export function initComposer(options) {
    modelInfo = options.modelInfo;
    wirePopovers();
    $("chipNegative").onclick = () => showNegative(!negativeShown, true);
    $("negativeHide").onclick = () => showNegative(false, true);
    $("negativePrompt").addEventListener("input", renderComposer);
    for (const pop of document.querySelectorAll(".pop[popover]")) {
        pop.addEventListener("input", renderComposer);
        pop.addEventListener("change", renderComposer);
    }
    // Ctrl+Enter generates from anywhere in the composer or its popovers.
    for (const area of [$("composer"), ...document.querySelectorAll(".pop[popover]")]) {
        area.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                $("generate").click();
            }
        });
    }
    // The content above keeps room for the composer, so the end of the page is never under it.
    new ResizeObserver(([entry]) => {
        document.documentElement.style.setProperty("--composer-h", `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`);
    }).observe($("composerDock"));
    renderComposer();
}
