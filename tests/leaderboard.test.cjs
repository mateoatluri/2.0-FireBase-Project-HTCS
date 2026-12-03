const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function leaderboard({ fail = false, stored = {}, entries = [] } = {}) {
    const nodes = new Map();
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, {
            textContent: id === 'count' ? '0' : '', children: [], listeners: {},
            addEventListener(type, callback) { this.listeners[type] = callback; },
            append(...items) { this.children.push(...items); },
            replaceChildren() { this.children = []; }, showModal() {}, close() {}
        });
        return nodes.get(id);
    };
    const events = {};
    const storage = new Map(Object.entries({ celticsGrowingName: '{"name":"Garden fan"}', ...stored }));
    const timers = new Map();
    const writes = [];
    let tick = 0;
    const sandbox = {
        document: { getElementById: get, createElement: () => get('node' + ++tick), addEventListener(type, callback) { events[type] = callback; } },
        window: { addEventListener() {} }, navigator: { onLine: true }, console: { error() {} },
        localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
        setTimeout: (callback, ms) => { timers.set(++tick, { callback, ms }); return tick; },
        clearTimeout: id => timers.delete(id),
        connectLeaderboard: async callback => {
            callback(entries, 'visitor');
            return { save: async (name, elapsedMs) => {
                if (fail) throw { code: 'unavailable' };
                writes.push({ name, elapsedMs });
            } };
        }
    };
    const source = fs.readFileSync('public/scripts/counter-leaderboard.js', 'utf8')
        .replace("const { connectLeaderboard } = await import('./firebase.js');", 'const { connectLeaderboard } = globalThis;');
    await vm.runInNewContext('(async () => {' + source + '\nglobalThis.flush = flush; })()', sandbox);
    return { nodes, storage, timers, writes, flush: sandbox.flush, finish(elapsedMs, count = 31) {
        get('count').textContent = String(count);
        storage.set('celticsClickRun', JSON.stringify({ startedAt: 1000, elapsedMs }));
        events['counter:finished']();
    }, recover() { fail = false; } };
}

test('only completed 31-click runs are submitted', async () => {
    const page = await leaderboard();
    page.finish(2000, 30);
    await page.flush();
    assert.equal(page.writes.length, 0);
    page.finish(2345);
    await page.flush();
    assert.deepEqual(page.writes, [{ name: 'Garden fan', elapsedMs: 2345 }]);
    assert.equal(page.storage.has('celticsLeaderboardTimePending'), false);
});

test('failed writes retain the score locally and retry successfully', async () => {
    const page = await leaderboard({ fail: true });
    page.finish(2400);
    await page.flush();
    assert.equal(JSON.parse(page.storage.get('celticsLeaderboardTimePending')).elapsedMs, 2400);
    assert.equal(page.timers.size, 1);
    page.recover();
    await page.flush();
    assert.equal(page.writes[0].elapsedMs, 2400);
    assert.equal(page.storage.has('celticsLeaderboardTimePending'), false);
});

test('a score pending at reload is sent after connecting', async () => {
    const page = await leaderboard({ stored: { celticsLeaderboardTimePending: '{"name":"Previous run","elapsedMs":1234}' } });
    assert.deepEqual(page.writes, [{ name: 'Previous run', elapsedMs: 1234 }]);
});

test('rankings render visitor names as text and identify the current visitor', async () => {
    const page = await leaderboard({ entries: [{ id: 'visitor', name: '<img onerror=alert(1)>', elapsedMs: 4231 }] });
    const [row] = page.nodes.get('leaderboard-list').children;
    assert.equal(row.children[0].textContent, '<img onerror=alert(1)> (you)');
    assert.equal(row.children[1].textContent, '4.231 s');
    assert.equal(page.nodes.get('leaderboard-empty').hidden, true);
});

test('leaderboard can open from the name prompt before a run starts', async () => {
    const page = await leaderboard();
    let opened = false;
    page.nodes.get('leaderboard-dialog').showModal = () => { opened = true; };
    page.nodes.get('name-leaderboard-open').listeners.click();
    assert.equal(opened, true);
    assert.equal(page.writes.length, 0);
});

test('transactions keep the fastest time and migrate legacy click-only entries', async () => {
    let previous = 1000;
    let entries = [];
    const writes = [];
    const source = fs.readFileSync('public/scripts/firebase.js', 'utf8')
        .replace(/^import [\s\S]*? from '[^']+';\n/gm, '')
        .replace('export async function', 'async function');
    const sandbox = {
        initializeApp: () => ({}), getFirestore: () => ({}),
        getAuth: () => ({ authStateReady: async () => {}, currentUser: { uid: 'visitor' } }),
        collection() {}, doc() {}, query() {}, orderBy(field, direction) {
            assert.equal(field, 'elapsedMs');
            assert.equal(direction, 'asc');
        }, limit() {}, onSnapshot() {},
        serverTimestamp: () => 'server-time',
        getDocsFromServer: async () => ({ docs: entries.map(entry => ({ id: entry.id, data: () => entry })) }),
        runTransaction: async (_db, callback) => callback({
            get: async () => ({ exists: () => previous !== null, data: () => previous === 'legacy' ? { clicks: 100 } : { elapsedMs: previous } }),
            set: (_ref, data) => { writes.push(data); previous = data.elapsedMs; }
        })
    };
    vm.runInNewContext(source + '\nglobalThis.connect = connectLeaderboard;', sandbox);
    const service = await sandbox.connect(() => {}, () => {});
    entries = [{ id: 'another-visitor', name: 'Garden Fan' }];
    await assert.rejects(service.checkName('  GARDEN   fan  '), { code: 'name-taken' });
    await assert.rejects(service.save('garden fan', 500), { code: 'name-taken' });
    assert.equal(writes.length, 0);
    entries = [{ id: 'visitor', name: 'Garden Fan' }];
    await service.checkName('garden fan');
    await service.checkName('New fan');
    entries = [];
    await service.save('Slower run', 2000);
    assert.equal(writes.length, 0);
    await service.save('Garden fan', 999);
    assert.equal(writes[0].elapsedMs, 999);
    await service.save('Tied run', 999);
    assert.equal(writes.length, 1);
    previous = 'legacy';
    await service.save('Legacy visitor', 3000);
    assert.equal(writes[1].elapsedMs, 3000);
});
