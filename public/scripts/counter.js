(() => {
    const countKey = 'celticsClickCount';
    const runKey = 'celticsClickRun';
    const button = document.getElementById('increment');
    const clock = document.getElementById('run-time');
    let count = Number(localStorage.getItem(countKey)) || 0;
    let run;
    try { run = JSON.parse(localStorage.getItem(runKey)); } catch { /* Start fresh. */ }
    // Old click totals have no start time and cannot become timed results.
    if (!run || !Number.isSafeInteger(run.startedAt) || run.startedAt <= 0
        || !Number.isInteger(count) || count < 1 || count > 31
        || (count === 31 && (!Number.isSafeInteger(run.elapsedMs) || run.elapsedMs < 1))
        || (count < 31 && run.elapsedMs != null)) {
        count = 0;
        run = null;
        localStorage.removeItem(runKey);
        localStorage.setItem(countKey, '0');
        try {
            const name = JSON.parse(localStorage.getItem('celticsGrowingName'));
            if (name) {
                name.stage = 0;
                name.growthSteps = 30;
                localStorage.setItem('celticsGrowingName', JSON.stringify(name));
            }
        } catch { /* The name prompt will handle invalid saved names. */ }
    }
    document.getElementById('count').textContent = count;
    button.disabled = count === 31;

    function displayTime() {
        const elapsed = run ? (run.elapsedMs ?? Math.max(0, Date.now() - run.startedAt)) : 0;
        clock.textContent = `${count === 31 ? 'Finished' : 'Time'} · ${(elapsed / 1000).toFixed(3)} s`;
    }
    displayTime();
    setInterval(() => { if (run && count < 31) displayTime(); }, 50);

    const logo = document.getElementById('logo');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation;
    logo.addEventListener('click', () => {
        localStorage.removeItem(countKey);
        localStorage.removeItem(runKey);
        localStorage.removeItem('celticsGrowingName');
        window.location.reload();
    });
    button.addEventListener('click', () => {
        if (count >= 31) return;
        const now = Date.now();
        if (!run) run = { startedAt: now };
        count++;
        if (count === 31) run.elapsedMs = Math.max(1, now - run.startedAt);
        localStorage.setItem(countKey, String(count));
        localStorage.setItem(runKey, JSON.stringify(run));
        document.getElementById('count').textContent = count;
        button.disabled = count === 31;
        displayTime();
        if (count === 31) {
            document.getElementById('run-result').textContent = `Finished in ${(run.elapsedMs / 1000).toFixed(3)} seconds. Click the Celtics logo to race again.`;
            document.dispatchEvent(new CustomEvent('counter:finished'));
        }
        if (animation) animation.cancel();
        animation = logo.animate(
            reducedMotion.matches
                ? [{ opacity: 0.5 }, { opacity: 1 }]
                : [
                    { transform: 'rotate(0deg) scale(1)' },
                    { transform: 'rotate(180deg) scale(1.2)' },
                    { transform: 'rotate(360deg) scale(1)' }
                ],
            { duration: reducedMotion.matches ? 150 : 650, easing: 'ease-out' }
        );
    });
})();
