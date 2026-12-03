const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function namePrompt(checkName) {
    const storage = new Map();
    const nodes = new Map();
    const makeNode = () => ({
        listeners: {}, style: {}, classList: { add() {} },
        addEventListener(type, callback) { this.listeners[type] = callback; },
        append(child) { this.firstElementChild = child; },
        getBoundingClientRect() {}, showModal() { this.open = true; },
        close() { this.open = false; }, setCustomValidity() {}, reportValidity() {}
    });
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, makeNode());
        return nodes.get(id);
    };
    get('name-form').querySelector = () => get('submit');
    vm.runInNewContext(fs.readFileSync('public/scripts/counter-name.js', 'utf8'), {
        localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
        document: { getElementById: get, createElement: makeNode, body: { append() {} } },
        window: { checkLeaderboardName: checkName, addEventListener() {}, innerWidth: 800, innerHeight: 600 }
    });
    return { storage, get, async submit(name) {
        get('visitor-name').value = name;
        await get('name-form').listeners.submit({ preventDefault() {}, currentTarget: get('name-form') });
    } };
}

test('a taken name keeps the prompt open and does not store a player', async () => {
    const page = namePrompt(async () => { throw new Error('That name is already on the leaderboard.'); });
    await page.submit('Taken');
    assert.equal(page.get('name-prompt').open, true);
    assert.equal(page.storage.has('celticsGrowingName'), false);
    assert.match(page.get('name-error').textContent, /already on the leaderboard/);
    assert.equal(page.get('submit').disabled, false);
    assert.equal(page.get('visitor-name').readOnly, false);
});

test('an available name starts the run after availability is confirmed', async () => {
    let checked;
    const page = namePrompt(async name => { checked = name; });
    await page.submit('  New fan  ');
    assert.equal(checked, 'New fan');
    assert.equal(page.get('name-prompt').open, false);
    assert.equal(JSON.parse(page.storage.get('celticsGrowingName')).name, 'New fan');
});

test('names cannot bypass availability checks while the leaderboard loads', async () => {
    const page = namePrompt(undefined);
    await page.submit('New fan');
    assert.equal(page.get('name-prompt').open, true);
    assert.equal(page.storage.has('celticsGrowingName'), false);
    assert.match(page.get('name-error').textContent, /still connecting/);
});
