// The generation queue's rules. Pure: no DOM, no storage, so the tests run them in Node.
//
// "× N" adds N jobs, one image each, as a group (seed, seed + 1, …, or a new seed each). A job is a
// snapshot of every setting at the click, so editing the form never changes a queued job.

export const MAX_COUNT = 16;

// The seeds of a group, fixed when it is added.
export function groupSeeds(count, { seed, newSeedEach, draw }) {
    const n = Math.min(MAX_COUNT, Math.max(1, Math.floor(Number(count)) || 1));
    return Array.from({ length: n }, (_, i) => (newSeedEach ? draw() : seed + i));
}

// The jobs of one group. snapshot holds the generation settings (params), the model's sources and
// load options, the LoRA sources and the input image; each job gets its own seed.
export function makeJobs(snapshot, seeds, { group, nextId }) {
    return seeds.map((seed, i) => ({
        id: nextId(),
        group,
        index: i + 1,
        count: seeds.length,
        ...snapshot,
        params: { ...snapshot.params, seed },
    }));
}

// A held job (back from a closed tab, or stopped by a failure) waits for Continue; new jobs pass it.
export const nextWaiting = (jobs, runningId = null) => jobs.find((job) => job.id !== runningId && !job.held) ?? null;

// Each tab holds a lock named after it while it lives, and its saved jobs name that tab. A saved
// job whose tab's lock can be taken was left by a closed tab or a crash; one whose tab still holds
// its lock belongs to a tab that is running it. Jobs saved before owners existed have none (null).
export const ownerLock = (tab) => `sd-web-queue-tab-${tab ?? null}`;
export const ownersOf = (records) => [...new Set(records.map((record) => record.owner ?? null))];
export const ownedBy = (records, owner) => records.filter((record) => (record.owner ?? null) === owner);

// The jobs by group, in queue order: [{ group, jobs }].
export function groupsOf(jobs) {
    const groups = [];
    for (const job of jobs) {
        const last = groups.at(-1);
        if (last?.group === job.group) {
            last.jobs.push(job);
        } else {
            groups.push({ group: job.group, jobs: [job] });
        }
    }
    return groups;
}

// The file names queued jobs will need (model parts and LoRAs), so they aren't deleted under them.
export function neededFiles(jobs, nameOf) {
    const names = new Set();
    for (const job of jobs) {
        for (const source of [...Object.values(job.sources), ...job.loraSources.map(({ source }) => source)]) {
            const name = nameOf(source);
            if (name) names.add(name);
        }
    }
    return names;
}

// What is saved for a job: a picked file is kept by name only (a model can be gigabytes), and is
// found again in the page's model storage when the job comes back.
const storedSource = (source) => (typeof source === "string" ? source : { file: source.name });

export function toStored(job) {
    return {
        ...job,
        sources: Object.fromEntries(Object.entries(job.sources).map(([key, source]) => [key, storedSource(source)])),
        loraSources: job.loraSources.map(({ source, multiplier }) => ({ source: storedSource(source), multiplier })),
    };
}

// A saved job again, with files from findFile(name) (a File, or null when it is gone). Returns
// { job } or { missing: [names] }.
export function fromStored(record, findFile) {
    const missing = [];
    const source = (value) => {
        if (typeof value === "string") return value;
        const file = findFile(value.file);
        if (!file) missing.push(value.file);
        return file;
    };
    const job = {
        ...record,
        sources: Object.fromEntries(Object.entries(record.sources).map(([key, value]) => [key, source(value)])),
        loraSources: record.loraSources.map(({ source: value, multiplier }) => ({ source: source(value), multiplier })),
    };
    return missing.length ? { missing } : { job };
}
