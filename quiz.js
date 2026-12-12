// Слово, подсказка и число попыток лежат в data.xml (тег <quiz>).
// Сами клетки слова находятся в index.html (7 штук), JS только подставляет буквы.
let WORD = "NAGGER",
    HINT = "Раздражительный человек на английском",
    TRIES = 3; // запасные значения, если data.xml не загрузился

const q = id => document.getElementById(id),
    pick = a => a[Math.random() * a.length | 0];
const WRONG = ["Нет-нет-нет, я бы так не сказал!", "Эй, дай я попробую!", "Да это же очевидно, ты чего!"];
const say = t => (q("qBubble").textContent = t),
    host = t => (q("qHost").textContent = t);
let W, tries, over;
const input = q("qGuess");

function start() {
    tries = TRIES;
    over = false;
    input.value = "";
    input.disabled = false;
    q("qHint").textContent = HINT;
    W = [...WORD.toUpperCase()];
    if (W.length !== 7) { host("Ошибка: в data.xml слово должно быть ровно из 7 букв."); return; }
    q("qCells").querySelectorAll("span.cell").forEach((c, i) => (c.textContent = W[i < 1 ? 0 : i + 1])); // буквы 1, 3, 4, 5, 6, 7
    say("Я знаю это слово! Ну... почти. Вставь вторую букву!");
    host(`Попыток: ${tries}`);
    input.focus();
}
q("qForm").onsubmit = e => {
    e.preventDefault();
    if (over || W.length !== 7) return;
    const g = input.value.trim().toUpperCase();
    if (!g) return;
    if (g === W[1]) {
        over = true;
        input.disabled = true;
        say("Ха! Я же говорил! Я с самого начала так и думал!");
        host("Верно! Слово: " + W.join(""));
        return;
    }
    tries--;
    input.value = "";
    tone("square", 220, 90, .5, .15);
    say(pick(WRONG));
    if (tries <= 0) {
        over = true;
        input.value = W[1];
        input.disabled = true;
        host("Попытки кончились. Слово: " + W.join(""));
    } else host(`Не та буква. Попыток: ${tries}`);
};
q("qReset").onclick = start;

fetch("data.xml").then(r => r.text()).then(t => {
    const x = new DOMParser().parseFromString(t, "application/xml");
    const g = s => { const n = x.querySelector("quiz > " + s); return n ? n.textContent.trim() : ""; };
    WORD = g("word") || WORD;
    HINT = g("hint") || HINT;
    TRIES = +g("tries") || TRIES;
}).catch(() => {}).finally(start);