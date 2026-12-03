(() => {
    const storageKey = 'celticsGrowingName';
    const fullScreenStage = 30;
    const prompt = document.getElementById('name-prompt');
    const input = document.getElementById('visitor-name');
    let state;
    let badge;

    try {
        state = JSON.parse(localStorage.getItem(storageKey));
    } catch {
        state = null;
    }
    if (!state || typeof state.name !== 'string' || !state.name.trim()
        || !Number.isInteger(state.stage) || state.stage < 0) {
        state = null;
    }

    function save() {
        // The effect can still run for this visit when browser storage is disabled.
        try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Storage unavailable. */ }
    }

    // Preserve the visible size (and completed scenes) from the faster version.
    if (state && state.growthSteps !== fullScreenStage) {
        const previousSteps = Number.isInteger(state.growthSteps) && state.growthSteps > 0
            ? state.growthSteps : 6;
        state.stage = state.stage > previousSteps
            ? fullScreenStage + 1
            : Math.round(state.stage / previousSteps * fullScreenStage);
        state.growthSteps = fullScreenStage;
        save();
    }

    function sizeBadge() {
        if (!badge) return;
        const label = badge.firstElementChild;
        const textWidth = label.offsetWidth || 1;
        const textHeight = label.offsetHeight || 1;
        const progress = Math.min(state.stage, fullScreenStage) / fullScreenStage;
        const startWidth = Math.min(window.innerWidth, textWidth + 32);
        const startHeight = 56;
        const width = startWidth + (window.innerWidth - startWidth) * progress;
        const height = startHeight + (window.innerHeight - startHeight) * progress;
        badge.style.width = `${width}px`;
        badge.style.height = `${height}px`;
        badge.style.borderRadius = progress === 1 ? '0' : '';
        const scale = Math.max(0.01, Math.min((width - 24) / textWidth, (height - 24) / textHeight));
        label.style.transform = `scale(${scale})`;
    }

    function showName() {
        badge = document.createElement('div');
        badge.className = 'growing-name';
        const label = document.createElement('span');
        label.textContent = state.name;
        badge.append(label);
        document.body.append(badge);
        sizeBadge();
        // Restore saved sizes immediately; animate only subsequent click growth.
        badge.getBoundingClientRect();
        badge.classList.add('is-growing');
    }

    function startDunk(animate = true) {
        window.showDunkScene(state.name, badge, animate);
        badge = null;
    }

    prompt.addEventListener('cancel', event => event.preventDefault());
    const nameError = document.getElementById('name-error');
    let checkingName = false;
    input.addEventListener('input', () => {
        input.setCustomValidity('');
        nameError.textContent = '';
    });
    document.getElementById('name-form').addEventListener('submit', async event => {
        event.preventDefault();
        if (checkingName) return;
        const name = input.value.trim();
        if (!name) {
            input.setCustomValidity('Please enter your name.');
            input.reportValidity();
            return;
        }
        checkingName = true;
        const submit = event.currentTarget.querySelector('[type="submit"]');
        submit.disabled = true;
        input.readOnly = true;
        nameError.textContent = 'Checking name availability…';
        try {
            if (!window.checkLeaderboardName) throw new Error('The leaderboard is still connecting. Please try again.');
            await window.checkLeaderboardName(name);
            nameError.textContent = '';
        } catch (error) {
            nameError.textContent = error.message;
            return;
        } finally {
            checkingName = false;
            submit.disabled = false;
            input.readOnly = false;
        }
        state = { name, stage: 0, growthSteps: fullScreenStage };
        save();
        prompt.close();
        showName();
    });
    window.addEventListener('resize', sizeBadge);
    document.getElementById('increment').addEventListener('click', () => {
        if (!state || state.stage > fullScreenStage) return;
        state.stage++;
        save();
        sizeBadge();
        if (state.stage > fullScreenStage) {
            startDunk();
        }
    });

    if (!state) {
        prompt.showModal();
    } else if (state.stage <= fullScreenStage) {
        showName();
    } else {
        startDunk(false);
    }
})();
