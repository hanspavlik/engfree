/**
 * SOUBOR: script.js
 * Verze: Plná verze pro PHP server (Raspberry Pi)
 */

const TEST_MODE = false; // Pro testování dej true (jen 3 slova), pro ostrou verzi false

// --- GLOBÁLNÍ PROMĚNNÉ ---
let currentWordList = []; 
let remainingWords = [];  
let currentWordObj = null; 

let gameStats = {
    startTime: 0, totalWords: 0, correctCount: 0, wrongCount: 0
};

// STRUKTURA DAT:
// progressByBook = { "gateway-b2": { "1": {stats}, "2": {stats} } }
let userProgress = {
    gamesPlayed: 0,
    totalSeconds: 0,
    totalCorrect: 0,
    totalWrong: 0,
    progressByBook: {} 
};

let matchingPairs = [];
let selectedCard = null;
let matchedCount = 0;
let currentUser = null;

// --- 1. DARK MODE ---
function toggleTheme() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    initThemeUI(isDark);
}

function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const isDark = savedTheme === 'dark';
    if (isDark) document.body.classList.add('dark-mode');
    initThemeUI(isDark);
}

function initThemeUI(isDark) {
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.innerText = isDark ? '☀️' : '🌙';
}

// --- 2. API & PŘIHLAŠOVÁNÍ ---
async function handleAuth(action) {
    const nameInput = document.getElementById('username');
    const passInput = document.getElementById('password');
    const feedback = document.getElementById('login-feedback');
    const username = nameInput.value.trim();
    const password = passInput.value.trim();

    if (!username || !password) { feedback.innerText = "Vyplň jméno i heslo!"; return; }
    feedback.innerText = "Pracuji...";

    try {
        const response = await fetch('api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, username, password })
        });

        if (!response.ok) throw new Error("Chyba serveru");
        const result = await response.json();

        if (result.status === 'success') {
            if (action === 'register') {
                feedback.innerText = result.message; feedback.style.color = 'green'; passInput.value = ''; 
            } else if (action === 'login') {
                currentUser = username;
                localStorage.setItem('gateway_user', username);
                
                if (result.progress && Object.keys(result.progress).length > 0) {
                    userProgress = result.progress;
                    // Migrace starých dat, pokud chybí nová struktura
                    if (!userProgress.progressByBook) userProgress.progressByBook = {};
                } else {
                    userProgress = { gamesPlayed: 0, totalSeconds: 0, totalCorrect: 0, totalWrong: 0, progressByBook: {} };
                }
                updateUIForLogin(username);
            }
        } else {
            feedback.innerText = result.message; feedback.style.color = '#dc3545';
        }
    } catch (error) {
        // Fallback pro případ výpadku, ale na RPi by to nemělo nastat
        console.error(error);
        feedback.innerText = "Chyba připojení k serveru.";
    }
}

async function saveUserData(username, dataToSave) {
    try {
        await fetch('api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'save_progress', username: username, progress: dataToSave })
        });
    } catch (e) { console.error("Chyba ukládání", e); }
}

function logout() {
    localStorage.removeItem('gateway_user'); currentUser = null; location.reload();
}

function updateUIForLogin(name) {
    document.getElementById('welcome-msg').innerText = `Ahoj, ${name}!`;
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('selection-screen').classList.remove('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    const savedUser = localStorage.getItem('gateway_user');
    if (savedUser) document.getElementById('username').value = savedUser;
});

// --- 3. VÝBĚR SLOV & KONEC HRY ---
function getNextUniqueWord() {
    if (remainingWords.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * remainingWords.length);
    return remainingWords.splice(randomIndex, 1)[0];
}

function finishGame() {
    const endTime = Date.now();
    const durationSeconds = Math.floor((endTime - gameStats.startTime) / 1000);
    
    // Zjistíme aktuální knihu a lekci
    const bookID = document.getElementById('book-select').value;
    const unitID = document.getElementById('unit-select').value;
    
    const minutes = Math.floor(durationSeconds / 60);
    const seconds = durationSeconds % 60;
    const timeString = `${minutes}:${seconds.toString().padStart(2, '0')}`;

    const total = gameStats.totalWords; 
    const score = gameStats.correctCount;
    const percent = total > 0 ? Math.round((score / total) * 100) : 0;

    const timeEl = document.getElementById('final-time');
    const scoreEl = document.getElementById('final-score');
    const percentEl = document.getElementById('final-percent');
    if(timeEl) timeEl.innerText = timeString;
    if(scoreEl) scoreEl.innerText = `${score} / ${total}`;
    if(percentEl) percentEl.innerText = `${percent}%`;

    document.getElementById('summary-overlay').classList.remove('hidden');

    if (currentUser) {
        // Globální
        userProgress.gamesPlayed++;
        userProgress.totalSeconds += durationSeconds;
        userProgress.totalCorrect += score;
        userProgress.totalWrong += gameStats.wrongCount;

        // Hierarchické (Kniha -> Lekce)
        if (!userProgress.progressByBook) userProgress.progressByBook = {};
        if (!userProgress.progressByBook[bookID]) userProgress.progressByBook[bookID] = {};
        
        // Zápis do konkrétní lekce
        if (!userProgress.progressByBook[bookID][unitID]) {
            userProgress.progressByBook[bookID][unitID] = { played: 0, correct: 0, wrong: 0, time: 0 };
        }
        let u = userProgress.progressByBook[bookID][unitID];
        u.played++;
        u.correct += score;
        u.wrong += gameStats.wrongCount;
        u.time += durationSeconds;

        saveUserData(currentUser, userProgress);
    }
}

// --- ZOBRAZENÍ STATISTIK S FILTREM ---

function showGlobalStats() {
    const overlay = document.getElementById('global-stats-overlay');
    
    // 1. Vyplnit Globální data (vlevo)
    const totalSecs = userProgress.totalSeconds || 0;
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const timeStr = hours > 0 ? `${hours}h ${mins}min` : `${mins} min`;
    const totalAttempts = (userProgress.totalCorrect || 0) + (userProgress.totalWrong || 0);
    const totalPercent = totalAttempts > 0 ? Math.round((userProgress.totalCorrect / totalAttempts) * 100) : 0;

    document.getElementById('gs-games').innerText = userProgress.gamesPlayed || 0;
    document.getElementById('gs-time').innerText = timeStr;
    document.getElementById('gs-percent').innerText = `${totalPercent}%`;

    // 2. Naplnit dropdown menu dostupnými knihami (z wordData)
    const bookSelect = document.getElementById('stats-book-filter');
    bookSelect.innerHTML = ''; // Vyčistit
    
    // Projdu všechny knihy v datech (wordData)
    for (const bookKey in wordData) {
        const option = document.createElement('option');
        option.value = bookKey;
        option.innerText = wordData[bookKey].name || bookKey;
        bookSelect.appendChild(option);
    }

    // 3. Vykreslit data pro první knihu (nebo aktuálně vybranou)
    updateStatsView();

    overlay.classList.remove('hidden');
}

// Funkce volaná při změně výběru knihy ve statistikách
function updateStatsView() {
    const selectedBook = document.getElementById('stats-book-filter').value;
    const listContainer = document.getElementById('unit-stats-list');
    listContainer.innerHTML = '';

    // Získám data uživatele pro tuto knihu
    const userBookData = (userProgress.progressByBook && userProgress.progressByBook[selectedBook]) ? userProgress.progressByBook[selectedBook] : {};
    
    // Získám seznam všech lekcí této knihy
    const playedUnitIDs = Object.keys(userBookData).sort((a,b) => a - b);

    if (playedUnitIDs.length === 0) {
        listContainer.innerHTML = '<p style="color:#888; text-align:center; padding:10px;">Pro tuto učebnici nemáš zatím žádná data.</p>';
        return;
    }

    playedUnitIDs.forEach(unitID => {
        const uStats = userBookData[unitID];
        const attempts = uStats.correct + uStats.wrong;
        const uPercent = attempts > 0 ? Math.round((uStats.correct / attempts) * 100) : 0;
        
        // Formát času lekce
        const uMins = Math.floor(uStats.time / 60);
        const uSecs = uStats.time % 60;
        const uTimeStr = `${uMins}:${uSecs.toString().padStart(2, '0')}`;

        const row = document.createElement('div');
        row.className = 'stat-row';
        row.innerHTML = `
            <span class="stat-name">Unit ${unitID}</span>
            <span class="stat-data" style="font-size:0.85em">
                Hry: ${uStats.played} | Čas: ${uTimeStr} | Úsp: <span style="color:${uPercent >= 75 ? 'green' : 'orange'}">${uPercent}%</span>
            </span>
        `;
        listContainer.appendChild(row);
    });
}

function closeGlobalStats() {
    document.getElementById('global-stats-overlay').classList.add('hidden');
}

function resetStatistics() {
    if (confirm("Opravdu smazat vše?")) {
        userProgress = { gamesPlayed: 0, totalSeconds: 0, totalCorrect: 0, totalWrong: 0, progressByBook: {} };
        if (currentUser) saveUserData(currentUser, userProgress);
        showGlobalStats(); // Refresh
        alert("Smazáno.");
    }
}

function restartGame() {
    document.getElementById('summary-overlay').classList.add('hidden');
    startGame();
}

// --- 4. START HRY ---
function startGame() {
    const book = document.getElementById('book-select').value;
    const unit = document.getElementById('unit-select').value;
    const mode = document.getElementById('mode-select').value;

    if (!wordData[book] || !wordData[book].units[unit]) { alert("Data chybí."); return; }

    currentWordList = wordData[book].units[unit];
    
    if (TEST_MODE) {
        remainingWords = currentWordList.slice(0, 3);
        console.log("⚠️ TEST MODE: 3 slova");
    } else {
        remainingWords = [...currentWordList];
    }

    gameStats = { startTime: Date.now(), totalWords: remainingWords.length, correctCount: 0, wrongCount: 0 };

    document.getElementById('selection-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.remove('hidden');
    
    // Skrýt vše
    document.getElementById('options-container').classList.add('hidden');
    document.getElementById('typing-container').classList.add('hidden');
    document.getElementById('matching-container').classList.add('hidden');
    document.getElementById('single-word-header').classList.add('hidden');
    document.getElementById('matching-header').classList.add('hidden');
    document.getElementById('round-finished-overlay').classList.add('hidden');
    document.getElementById('summary-overlay').classList.add('hidden');
    document.getElementById('global-stats-overlay').classList.add('hidden');

    if (mode === 'abc') {
        document.getElementById('single-word-header').classList.remove('hidden');
        document.getElementById('options-container').classList.remove('hidden');
        nextABCWord();
    } else if (mode === 'typing') {
        document.getElementById('single-word-header').classList.remove('hidden');
        document.getElementById('typing-container').classList.remove('hidden');
        nextTypingWord();
    } else if (mode === 'matching') {
        document.getElementById('matching-header').classList.remove('hidden');
        document.getElementById('matching-container').classList.remove('hidden');
        setupMatchingRound();
    }
}

function showSelection() {
    document.getElementById('game-screen').classList.add('hidden');
    document.getElementById('selection-screen').classList.remove('hidden');
}

// --- 5. ABC ---
function nextABCWord() {
    currentWordObj = getNextUniqueWord();
    if (currentWordObj === null) { finishGame(); return; }

    document.getElementById('question-word').innerText = currentWordObj.en;
    document.getElementById('pronunciation').innerText = currentWordObj.pron || '';

    let options = [currentWordObj];
    let maxOptions = Math.min(4, currentWordList.length);
    let s = 0;
    while (options.length < maxOptions && s < 100) {
        let r = currentWordList[Math.floor(Math.random() * currentWordList.length)];
        if (!options.some(o => o.en === r.en)) options.push(r);
        s++;
    }
    options.sort(() => Math.random() - 0.5);
    const grid = document.getElementById('options-grid');
    grid.innerHTML = '';
    options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt.cz;
        btn.onclick = function() {
            const allBtns = document.querySelectorAll('.option-btn');
            allBtns.forEach(b => b.disabled = true);
            if (opt.cz === currentWordObj.cz) {
                btn.classList.add('correct'); gameStats.correctCount++; setTimeout(nextABCWord, 800);
            } else {
                btn.classList.add('wrong'); gameStats.wrongCount++;
                allBtns.forEach(b => { if (b.innerText === currentWordObj.cz) b.classList.add('correct'); });
                setTimeout(nextABCWord, 2000);
            }
        };
        grid.appendChild(btn);
    });
}

// --- 6. TYPING ---
function nextTypingWord() {
    const input = document.getElementById('typing-input');
    input.value = ''; input.disabled = false; input.focus();
    document.getElementById('typing-feedback').innerText = '';
    document.getElementById('check-btn').classList.remove('hidden');
    document.getElementById('next-btn').classList.add('hidden');

    currentWordObj = getNextUniqueWord();
    if (currentWordObj === null) { finishGame(); return; }

    document.getElementById('question-word').innerText = currentWordObj.en;
    document.getElementById('pronunciation').innerText = currentWordObj.pron || '';

    input.onkeypress = function(e) {
        if (e.key === "Enter") {
            if (!document.getElementById('check-btn').classList.contains('hidden')) checkTypingAnswer();
            else if (!document.getElementById('next-btn').classList.contains('hidden')) nextTypingWord();
        }
    };
}

function checkTypingAnswer() {
    const input = document.getElementById('typing-input');
    const userText = input.value.trim().toLowerCase();
    const feedback = document.getElementById('typing-feedback');
    if (!userText) return; 

    const correctText = currentWordObj.cz;
    const possibilities = correctText.split(/[,;]/).map(s => s.trim().toLowerCase());
    const isCorrect = possibilities.some(p => p === userText || userText.includes(p));

    if (isCorrect) {
        feedback.innerText = "Správně! ✅"; feedback.className = 'feedback-correct';
        gameStats.correctCount++;
    } else {
        feedback.innerHTML = `Chyba ❌ <br> Správně je: <strong>${correctText}</strong>`;
        feedback.className = 'feedback-wrong'; gameStats.wrongCount++;
    }
    input.disabled = true;
    document.getElementById('check-btn').classList.add('hidden');
    document.getElementById('next-btn').classList.remove('hidden');
    document.getElementById('next-btn').focus();
}

// --- 7. MATCHING ---
function setupMatchingRound() {
    if (remainingWords.length === 0) { gameStats.correctCount = gameStats.totalWords; finishGame(); return; }
    const colEn = document.getElementById('col-en'); const colCz = document.getElementById('col-cz');
    colEn.innerHTML = ''; colCz.innerHTML = ''; selectedCard = null; matchedCount = 0;

    let roundWords = []; let limit = TEST_MODE ? 3 : 5;
    for (let i = 0; i < limit; i++) {
        let w = getNextUniqueWord(); if (w) roundWords.push(w);
    }
    matchingPairs = roundWords;
    let enCards = roundWords.map((w, i) => ({ text: w.en, id: i, type: 'en' }));
    let czCards = roundWords.map((w, i) => ({ text: w.cz, id: i, type: 'cz' }));
    enCards.sort(() => 0.5 - Math.random()); czCards.sort(() => 0.5 - Math.random());
    renderColumn(colEn, enCards); renderColumn(colCz, czCards);
}

function renderColumn(container, cards) {
    cards.forEach(card => {
        const el = document.createElement('div'); el.className = 'match-card'; el.innerText = card.text;
        el.dataset.id = card.id; el.dataset.type = card.type;
        el.onclick = () => handleCardClick(el); container.appendChild(el);
    });
}

function handleCardClick(el) {
    if (el.classList.contains('matched')) return;
    if (selectedCard === el) { el.classList.remove('selected'); selectedCard = null; return; }
    if (!selectedCard) { selectedCard = el; el.classList.add('selected'); return; }
    if (selectedCard.dataset.type === el.dataset.type) {
        selectedCard.classList.remove('selected'); selectedCard = el; el.classList.add('selected'); return;
    }
    if (selectedCard.dataset.id === el.dataset.id) {
        el.classList.add('matched'); selectedCard.classList.add('matched');
        selectedCard.classList.remove('selected'); selectedCard = null; matchedCount++;
        if (matchedCount === matchingPairs.length) {
            setTimeout(() => {
                if (remainingWords.length === 0) { gameStats.correctCount = gameStats.totalWords; finishGame(); }
                else { document.getElementById('round-finished-overlay').classList.remove('hidden'); }
            }, 500);
        }
    } else {
        el.classList.add('error'); selectedCard.classList.add('error');
        setTimeout(() => {
            el.classList.remove('error'); if (selectedCard) selectedCard.classList.remove('error', 'selected');
            selectedCard = null;
        }, 500);
    }
}

function continueMatching() {
    document.getElementById('round-finished-overlay').classList.add('hidden');
    setupMatchingRound();
}