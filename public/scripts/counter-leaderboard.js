const status = document.getElementById('leaderboard-status');
const list = document.getElementById('leaderboard-list');
const dialog = document.getElementById('leaderboard-dialog');
const pendingKey = 'celticsLeaderboardTimePending';
let connection, timer, pending, saving = false, saved = false;

document.getElementById('leaderboard-open').addEventListener('click', () => dialog.showModal());
document.getElementById('name-leaderboard-open').addEventListener('click', () => dialog.showModal());
document.getElementById('leaderboard-close').addEventListener('click', () => dialog.close());

window.checkLeaderboardName = async name => {
    if (!connection || !navigator.onLine) {
        throw new Error('Connect to the leaderboard before choosing a name. Please try again in a moment.');
    }
    try {
        await connection.checkName(name);
    } catch (error) {
        if (error.code === 'name-taken') throw error;
        throw new Error('Could not check name availability. Check your connection and try again.');
    }
};

function valid(entry) {
    return entry && typeof entry.name === 'string' && entry.name.trim().length > 0
        && entry.name.length <= 60 && Number.isSafeInteger(entry.elapsedMs) && entry.elapsedMs > 0;
}

try {
    const stored = JSON.parse(localStorage.getItem(pendingKey));
    if (valid(stored)) pending = stored;
} catch { /* The counter still works without storage. */ }

function remember() {
    try {
        if (pending) localStorage.setItem(pendingKey, JSON.stringify(pending));
        else localStorage.removeItem(pendingKey);
    } catch { /* Keep the unsaved score in memory. */ }
}

function queueCurrentScore() {
    let name, run;
    try {
        name = JSON.parse(localStorage.getItem('celticsGrowingName'))?.name;
        run = JSON.parse(localStorage.getItem('celticsClickRun'));
    } catch { return; }
    if (Number(document.getElementById('count').textContent) !== 31) return;
    const entry = { name, elapsedMs: run?.elapsedMs };
    if (!valid(entry)) return;
    if (!pending || entry.elapsedMs < pending.elapsedMs) pending = entry;
    remember();
    flush();
}

async function flush() {
    clearTimeout(timer);
    timer = null;
    if (!connection || !pending || saving || !navigator.onLine) return;
    const entry = pending;
    saving = true;
    status.textContent = 'Saving your fastest time…';
    try {
        await connection.save(entry.name.trim(), entry.elapsedMs);
        saved = true;
        if (pending === entry) pending = null;
        remember();
        status.textContent = 'Your fastest time is saved. Rankings update live.';
    } catch (error) {
        showError(error);
    } finally {
        saving = false;
        if (pending && !timer) timer = setTimeout(flush, 10000);
    }
}

function showError(error) {
    const code = error.code || '';
    status.textContent = code === 'name-taken'
        ? 'That name is now on the leaderboard. Reset with the Celtics logo and choose another name.'
        : code.includes('permission-denied')
        ? 'Leaderboard access is blocked. The site owner needs to publish the Firestore rules.'
        : code.includes('operation-not-allowed') || code.includes('configuration-not-found')
            ? 'Score saving needs Anonymous sign-in enabled in Firebase Authentication.'
            : 'Leaderboard unavailable. Your finished time stays on this device; try reconnecting.';
    console.error('Leaderboard:', code || error.message);
}

function render(entries, uid) {
    list.replaceChildren();
    for (const entry of entries) {
        const row = document.createElement('li');
        const name = document.createElement('span');
        const score = document.createElement('strong');
        name.textContent = `${entry.name}${entry.id === uid ? ' (you)' : ''}`;
        score.textContent = `${(entry.elapsedMs / 1000).toFixed(3)} s`;
        row.append(name, score);
        list.append(row);
    }
    document.getElementById('leaderboard-empty').hidden = entries.length > 0;
    if (!saving) status.textContent = saved
        ? 'Your fastest time is saved. Rankings update live.'
        : 'Connected. Reach 31 clicks to record a time.';
}

document.addEventListener('counter:finished', queueCurrentScore);
window.addEventListener('online', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

queueCurrentScore();
try {
    const { connectLeaderboard } = await import('./firebase.js');
    connection = await connectLeaderboard(render, showError);
    await flush();
} catch (error) { showError(error); }
