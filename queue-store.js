// Queued jobs in IndexedDB, saved when added and removed when done, so a closed tab or a crash
// gives them back (paused). Its own database: the gallery's schema stays as it is.
const DB_NAME = "sd-web-queue";
const STORE = "jobs";

let db = null;

function open() {
    db ??= new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    return db;
}

async function run(mode, action) {
    const tx = (await open()).transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = tx.onabort = () => reject(tx.error);
    });
    return request?.result;
}

export const saveJobs = (records) => run("readwrite", (store) => records.forEach((record) => store.put(record)));
export const deleteJob = (id) => run("readwrite", (store) => store.delete(id));
export const clearJobs = () => run("readwrite", (store) => store.clear());
// In queue order: ids grow with the time they were added.
export const loadJobs = async () => ((await run("readonly", (store) => store.getAll())) ?? []).sort((a, b) => a.id - b.id);
