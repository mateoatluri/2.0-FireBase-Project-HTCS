const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function counter(saved = {}) {
    const storage = new Map(Object.entries(saved));
    const nodes = new Map();
    const events = [];
    let now = 100000;
    const node = id => {
        if (!nodes.has(id)) nodes.set(id, { listeners: {}, textContent: '',
            addEventListener(type, callback) { this.listeners[type] = callback; },
            animate() { return { cancel() {} }; }
        });
        return nodes.get(id);
    };
    vm.runInNewContext(fs.readFileSync('public/scripts/counter.js', 'utf8'), {
        localStorage: { getItem: key => storage.get(key) || null,
            setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
        document: { getElementById: node, dispatchEvent: event => events.push(event.type) },
        window: { matchMedia: () => ({ matches: false }), location: { reload() {} } },
        Date: { now: () => now }, CustomEvent: class { constructor(type) { this.type = type; } }, setInterval() {}
    });
    return { storage, nodes, events, click() { node('increment').listeners.click(); },
        advance(ms) { now += ms; }, reset() { node('logo').listeners.click(); } };
}

test('timing starts at the first click, finishes at exactly 31, and ignores later clicks', () => {
    const page = counter();
    page.advance(20000); // Time reading the name prompt does not count.
    page.click();
    assert.equal(JSON.parse(page.storage.get('celticsClickRun')).startedAt, 120000);
    for (let i = 0; i < 29; i++) { page.advance(100); page.click(); }
    assert.equal(page.events.length, 0);
    page.advance(150);
    page.click();
    assert.equal(page.nodes.get('count').textContent, 31);
    assert.equal(JSON.parse(page.storage.get('celticsClickRun')).elapsedMs, 3050);
    assert.equal(page.nodes.get('increment').disabled, true);
    assert.deepEqual(page.events, ['counter:finished']);
    page.advance(5000);
    page.click();
    assert.equal(JSON.parse(page.storage.get('celticsClickRun')).elapsedMs, 3050);
    assert.equal(page.nodes.get('run-time').textContent, 'Finished · 3.050 s');
});

test('reloading an unfinished run includes elapsed time away from the page', () => {
    const page = counter({ celticsClickCount: '30', celticsClickRun: '{"startedAt":90000}' });
    page.click();
    assert.equal(JSON.parse(page.storage.get('celticsClickRun')).elapsedMs, 10000);
});

test('untimed legacy totals restart without creating a fabricated finish time', () => {
    const page = counter({ celticsClickCount: '40', celticsGrowingName: '{"name":"Fan","stage":31}' });
    assert.equal(page.storage.get('celticsClickCount'), '0');
    assert.equal(JSON.parse(page.storage.get('celticsGrowingName')).stage, 0);
    assert.equal(page.events.length, 0);
    assert.equal(page.nodes.get('increment').disabled, false);
});

test('reset clears the timed run and name while preserving pending best times', () => {
    const page = counter({ celticsLeaderboardTimePending: '{"name":"Fan","elapsedMs":1234}' });
    page.click();
    page.reset();
    assert.equal(page.storage.has('celticsClickRun'), false);
    assert.equal(page.storage.has('celticsClickCount'), false);
    assert.equal(page.storage.has('celticsGrowingName'), false);
    assert.equal(page.storage.has('celticsLeaderboardTimePending'), true);
});
