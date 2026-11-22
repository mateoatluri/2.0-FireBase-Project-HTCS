(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scene;
    let transfer;

    window.showDunkScene = (name, badge, animate = true) => {
        transfer?.cancel();
        scene?.remove();
        scene = document.createElement('section');
        scene.className = 'dunk-scene';
        scene.setAttribute('aria-label', 'Jayson Tatum dunks over LeBron wearing your name');
        scene.innerHTML = `
            <div class="dunk-heading"><p>WELCOME TO THE POSTER</p><h1>Jayson Tatum. Above the rim.</h1></div>
            <svg class="dunk-court" viewBox="0 0 1000 650" role="img" aria-labelledby="dunk-title dunk-description">
                <title id="dunk-title">Tatum dunks over LeBron</title>
                <desc id="dunk-description"></desc>
                <defs>
                    <linearGradient id="arena" x2="0" y2="1"><stop stop-color="#041c16"/><stop offset="1" stop-color="#125840"/></linearGradient>
                    <linearGradient id="wood" x2="0" y2="1"><stop stop-color="#e8b777"/><stop offset="1" stop-color="#bc8245"/></linearGradient>
                    <pattern id="planks" width="100" height="32" patternUnits="userSpaceOnUse"><path d="M0 0H100V32H0Z M50 0V16 M0 16H100" fill="none" stroke="#754b24" stroke-opacity=".22"/></pattern>
                    <pattern id="crowd" width="46" height="38" patternUnits="userSpaceOnUse"><circle cx="15" cy="12" r="6" fill="#91c1a2" opacity=".28"/><path d="M4 32Q15 11 26 32" fill="#469873" opacity=".3"/></pattern>
                    <g id="basketball"><circle r="17" fill="#e98028" stroke="#512f1e" stroke-width="2"/><path d="M-17 0H17 M0-17V17 M-12-12Q6 0-12 12 M12-12Q-6 0 12 12" fill="none" stroke="#512f1e" stroke-width="1.5"/></g>
                </defs>
                <rect width="1000" height="650" fill="url(#arena)"/>
                <path d="M0 160H1000 M0 205H1000 M0 250H1000" stroke="#6ca388" opacity=".15" stroke-width="3"/>
                <rect y="150" width="1000" height="150" fill="url(#crowd)"/>
                <text x="500" y="125" text-anchor="middle" fill="#d9ffe9" opacity=".35" font-size="34" font-weight="900" letter-spacing="12">BOSTON BASKETBALL</text>
                <path d="M0 350L1000 350V650H0Z" fill="url(#wood)"/>
                <path d="M0 350L1000 350V650H0Z" fill="url(#planks)"/>
                <path d="M25 375H975V625H25Z M500 375V625 M860 390H695V555H975 M860 390V555 M695 410C575 410 575 540 695 540" fill="none" stroke="#fff5d8" stroke-width="4"/>
                <ellipse cx="500" cy="500" rx="95" ry="65" fill="none" stroke="#fff5d8" stroke-width="4"/>
                <text x="190" y="588" fill="#005d36" font-size="28" font-weight="900" transform="rotate(-8 190 588)">CELTICS</text>
                <path d="M910 495V190H854" fill="none" stroke="#b5c5bf" stroke-width="13"/>
                <path d="M882 495H946L963 520H863Z" fill="#183e32"/>
                <rect x="770" y="166" width="125" height="106" rx="4" fill="#e6fffa" fill-opacity=".12" stroke="#e5f7ef" stroke-width="5"/>
                <path d="M794 233V210H843V249" fill="none" stroke="#fff" stroke-width="4"/>
                <ellipse class="player-shadow" cx="620" cy="517" rx="67" ry="13" fill="#3c281c" opacity=".25"/>
                <g class="lebron">
                    <path d="M-24-66L-36 6 -56 30 M23-66L37 6 56 30" fill="none" stroke="#75462f" stroke-width="23" stroke-linecap="round"/>
                    <path d="M-65 35L-29 30 M36 30L72 36" stroke="#f4eddd" stroke-width="17" stroke-linecap="round"/>
                    <path d="M-34-148L-65-173 -77-220 M34-148L63-176 74-218" fill="none" stroke="#75462f" stroke-width="18" stroke-linecap="round"/>
                    <path d="M-28-165L-47-136 -38-72H38L47-136 28-165Z" fill="#f7be25" stroke="#62318b" stroke-width="5"/>
                    <path d="M-38-76L-43-36H-4L0-58 4-36H43L38-76" fill="#f7be25" stroke="#62318b" stroke-width="4"/>
                    <rect x="-12" y="-187" width="24" height="26" rx="9" fill="#75462f"/>
                    <ellipse cy="-205" rx="25" ry="30" fill="#75462f"/>
                    <path d="M-24-209Q-25-241 0-237Q26-238 25-209L16-222H-16Z" fill="#251e19"/>
                    <path d="M-24-195Q0-174 24-195L17-179Q0-169-17-179Z" fill="#251e19"/>
                    <text class="jersey-name" x="0" y="-132" text-anchor="middle" fill="#542583" font-family="Arial, sans-serif" font-weight="900" font-size="15"></text>
                    <text x="0" y="-88" text-anchor="middle" fill="#542583" font-size="42" font-weight="900">23</text>
                </g>
                <g class="tatum">
                    <path d="M-20-62L-44-17 -77-22 M20-62L51-15 40 31" fill="none" stroke="#b77c56" stroke-width="20" stroke-linecap="round"/>
                    <path d="M-91-18L-65-15 M29 35H62" stroke="#f5f5f0" stroke-width="15" stroke-linecap="round"/>
                    <path d="M-29-147L-61-115 -93-135" fill="none" stroke="#b77c56" stroke-width="17" stroke-linecap="round"/>
                    <g class="dunk-arm"><path d="M28-147L48-190 74-230" fill="none" stroke="#b77c56" stroke-width="17" stroke-linecap="round"/><path d="M37-168L46-188" stroke="#f2f5ed" stroke-width="18"/><use class="held-ball" href="#basketball" x="77" y="-239"/></g>
                    <path d="M-23-166L-40-142 -32-76H32L40-142 23-166Z" fill="#008348" stroke="#f1f8e8" stroke-width="4"/>
                    <path d="M-32-78L-38-43H-3L0-61 4-43H38L32-78" fill="#008348" stroke="#f1f8e8" stroke-width="4"/>
                    <rect x="-10" y="-186" width="20" height="24" rx="8" fill="#b77c56"/>
                    <ellipse cy="-204" rx="22" ry="28" fill="#b77c56"/>
                    <path d="M-22-208Q-26-237 0-235Q27-235 22-208L13-218H-15Z" fill="#24201c"/>
                    <path d="M-20-192Q0-177 20-192L14-179Q0-171-14-179Z" fill="#33251e"/>
                    <text x="0" y="-136" text-anchor="middle" fill="white" font-size="12" font-weight="900">TATUM</text>
                    <text x="0" y="-95" text-anchor="middle" fill="white" font-size="39" font-weight="900">0</text>
                </g>
                <g class="loose-ball"><use href="#basketball"/></g>
                <g class="basket-net" fill="none" stroke="#effaf5" stroke-width="2"><path d="M775 276L785 320H825L838 276 M785 278L797 320 M799 278L809 320 M814 278L821 320 M830 278L817 320 M779 292H833 M783 307H829"/></g>
                <ellipse cx="806" cy="275" rx="34" ry="7" fill="none" stroke="#f27430" stroke-width="7"/>
                <g class="poster-stamp" transform="translate(470 290) rotate(-10)"><rect x="-173" y="-38" width="346" height="70" rx="6" fill="#e8ff88"/><text text-anchor="middle" y="12" fill="#063b29" font-size="40" font-weight="900">POSTERIZED.</text></g>
                <text x="620" y="575" text-anchor="middle" fill="#342820" font-size="15" font-weight="bold">LEBRON · 23</text>
            </svg>
            <p class="dunk-caption" aria-live="polite"></p>
            <button class="dunk-replay" type="button">Replay dunk</button>`;
        document.body.append(scene);
        scene.querySelector('#dunk-description').textContent = `Jayson Tatum, in Celtics green, dunks over LeBron James. LeBron's number 23 Lakers jersey reads ${name}.`;
        const jersey = scene.querySelector('.jersey-name');
        jersey.textContent = name.toLocaleUpperCase();
        const measured = jersey.getComputedTextLength();
        if (measured > 69) {
            jersey.setAttribute('textLength', '69');
            jersey.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
        scene.querySelector('.dunk-caption').textContent = `${name} got a new jersey. Tatum got the highlight.`;
        scene.querySelector('.dunk-replay').addEventListener('click', () => play());
        document.getElementById('increment').hidden = true;

        function play() {
            scene.classList.remove('is-playing', 'is-still');
            scene.getBoundingClientRect();
            scene.classList.add(motion.matches ? 'is-still' : 'is-playing');
        }

        if (badge && animate && !motion.matches) {
            const start = badge.getBoundingClientRect();
            const end = jersey.getBoundingClientRect();
            scene.classList.add('is-arriving');
            transfer = badge.animate([
                { transform: 'translate(0, 0) scale(1)', opacity: 1 },
                { transform: `translate(${end.x - start.x}px, ${end.y - start.y}px) scale(${Math.max(end.width, 1) / start.width}, ${Math.max(end.height, 1) / start.height})`, opacity: 0.7 }
            ], { duration: 1000, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
            badge.style.transformOrigin = 'top left';
            badge.style.zIndex = '11';
            transfer.finished.then(() => {
                badge.remove();
                scene.classList.remove('is-arriving');
                play();
            }).catch(() => badge.remove());
        } else {
            badge?.remove();
            play();
        }
    };
})();
