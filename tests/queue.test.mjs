import assert from "node:assert/strict";
import { test } from "node:test";
import { fromStored, groupSeeds, groupsOf, makeJobs, MAX_COUNT, neededFiles, nextWaiting, ownedBy, ownerLock, ownersOf, toStored } from "../queue.js";

const ids = () => {
    let id = 0;
    return () => ++id;
};
const snapshot = (prompt = "a fox") => ({
    params: { prompt, steps: 4, seed: 0 },
    preset: "sd-turbo",
    sources: { model: "https://example.test/sd_turbo.gguf" },
    loadOptions: { flashAttn: true },
    loraSources: [],
    input: null,
});

test("× N gives N seeds: seed, seed + 1, …, or a new draw each", () => {
    assert.deepEqual(groupSeeds(3, { seed: 100, newSeedEach: false }), [100, 101, 102]);
    let n = 7;
    assert.deepEqual(groupSeeds(3, { seed: 100, newSeedEach: true, draw: () => n++ }), [7, 8, 9]);
    assert.equal(groupSeeds(99, { seed: 1 }).length, MAX_COUNT);
    assert.equal(groupSeeds("", { seed: 1 }).length, 1);
    assert.equal(groupSeeds(0, { seed: 1 }).length, 1);
});

test("each job is its own snapshot with its own seed", () => {
    const shot = snapshot();
    const jobs = makeJobs(shot, [5, 6], { group: 1, nextId: ids() });
    assert.deepEqual(jobs.map((j) => [j.id, j.index, j.count, j.params.seed]), [[1, 1, 2, 5], [2, 2, 2, 6]]);
    shot.params.prompt = "changed after the click";
    assert.equal(jobs[0].params.prompt, "a fox", "the form changing later doesn't reach a queued job");
    jobs[0].params.steps = 9;
    assert.equal(jobs[1].params.steps, 4, "jobs of a group don't share their settings");
});

test("order, groups and the next job", () => {
    const next = ids();
    const jobs = [...makeJobs(snapshot("a"), [1, 2], { group: 1, nextId: next }), ...makeJobs(snapshot("b"), [3], { group: 2, nextId: next })];
    assert.deepEqual(groupsOf(jobs).map((g) => [g.group, g.jobs.map((j) => j.id)]), [[1, [1, 2]], [2, [3]]]);
    assert.equal(nextWaiting(jobs).id, 1);
    assert.equal(nextWaiting(jobs, 1).id, 2, "the running job is skipped");
    assert.equal(nextWaiting(jobs.filter((j) => j.id !== 2), 1).id, 3, "a removed job is gone from the order");
    assert.equal(nextWaiting([]), null);
    jobs[0].held = true;
    jobs[1].held = true;
    assert.equal(nextWaiting(jobs).id, 3, "held jobs wait for Continue; a later job runs");
});

test("saved jobs are grouped by the tab that owns them", () => {
    const records = [{ id: 1, owner: "a" }, { id: 2, owner: "b" }, { id: 3 }, { id: 4, owner: "a" }];
    assert.deepEqual(ownersOf(records), ["a", "b", null], "a job saved before owners has none");
    assert.deepEqual(ownedBy(records, "a").map((r) => r.id), [1, 4]);
    assert.deepEqual(ownedBy(records, null).map((r) => r.id), [3]);
    assert.notEqual(ownerLock("a"), ownerLock("b"));
    assert.equal(ownerLock(undefined), ownerLock(null));
});

test("files queued jobs need are named", () => {
    const job = { ...snapshot(), sources: { model: "https://x.test/a.gguf", vae: { name: "vae.safetensors" } },
                  loraSources: [{ source: "https://x.test/l.safetensors", multiplier: 1 }] };
    const names = neededFiles([job], (s) => (typeof s === "string" ? s.split("/").pop() : s.name));
    assert.deepEqual([...names].sort(), ["a.gguf", "l.safetensors", "vae.safetensors"]);
});

test("a saved job keeps URLs, names its picked files, and comes back or reports what is gone", () => {
    const file = { name: "my-model.gguf", size: 3 };
    const lora = { name: "my-lora.safetensors" };
    const job = { ...makeJobs(snapshot(), [42], { group: 1, nextId: ids() })[0],
                  sources: { model: file, vae: "https://x.test/vae.safetensors" }, loraSources: [{ source: lora, multiplier: 0.5 }] };
    const stored = toStored(job);
    assert.deepEqual(stored.sources, { model: { file: "my-model.gguf" }, vae: "https://x.test/vae.safetensors" });
    assert.deepEqual(stored.loraSources, [{ source: { file: "my-lora.safetensors" }, multiplier: 0.5 }]);
    assert.equal(stored.params.seed, 42);
    assert.doesNotThrow(() => structuredClone(stored));

    const back = fromStored(stored, (name) => ({ name }));
    assert.equal(back.job.sources.model.name, "my-model.gguf");
    assert.equal(back.job.loraSources[0].source.name, "my-lora.safetensors");
    assert.deepEqual(fromStored(stored, (name) => (name === "my-lora.safetensors" ? { name } : null)), { missing: ["my-model.gguf"] });
});
