import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
    getFirestore, collection, doc, query, orderBy, limit, onSnapshot,
    runTransaction, serverTimestamp, getDocsFromServer
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

// Firebase web configuration is public. Access is controlled by firestore.rules.
const app = initializeApp({
    apiKey: 'AIzaSyCxjGwrqOYbIVoUdZLPeB-T5vkHIzkSyRE',
    authDomain: 'website-hosting-htcs.firebaseapp.com',
    projectId: 'website-hosting-htcs',
    appId: '1:1010757696091:web:0bafe1ab97464285b39d7e'
});
const db = getFirestore(app);
const auth = getAuth(app);

export async function connectLeaderboard(onScores, onError) {
    await auth.authStateReady();
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    const entry = doc(db, 'leaderboard', user.uid);
    const rankings = query(collection(db, 'leaderboard'), orderBy('elapsedMs', 'asc'), limit(10));
    async function checkName(name) {
        const normalize = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
        const snapshot = await getDocsFromServer(rankings);
        if (snapshot.docs.some(item => item.id !== user.uid
            && normalize(item.data().name) === normalize(name))) {
            const error = new Error('That name is already on the leaderboard. Please choose another name.');
            error.code = 'name-taken';
            throw error;
        }
    }
    const unsubscribe = onSnapshot(
        rankings,
        snapshot => onScores(snapshot.docs.map(item => ({ ...item.data(), id: item.id })), user.uid),
        onError
    );
    return {
        unsubscribe,
        checkName,
        async save(name, elapsedMs) {
            await checkName(name);
            // Keep the fastest completed run; legacy click totals have no time.
            await runTransaction(db, async transaction => {
                const previous = await transaction.get(entry);
                if (previous.exists() && typeof previous.data().elapsedMs === 'number'
                    && previous.data().elapsedMs <= elapsedMs) return;
                transaction.set(entry, { name, elapsedMs, updatedAt: serverTimestamp() });
            });
        }
    };
}
