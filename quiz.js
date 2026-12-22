(() => {
    "use strict";

    const defaults = {
        word: "NAGGER",
        hint: "Раздражительный человек на английском",
        blank: 2,
        tries: 3
    };
    const q = id => document.getElementById(id);
    const form = q("qForm"),
        cells = q("qCells"),
        input = q("qGuess"),
        reset = q("qReset"),
        submit = form.querySelector('button[type="submit"]');
    const WRONG = ["Нет-нет-нет, я бы так не сказал!", "Эй, дай я попробую!", "Да это же очевидно, ты чего!"];
    const say = t => (q("qBubble").textContent = t);
    const host = t => (q("qHost").textContent = t);
    let config = defaults, letters = [], missing = 1, tries = 0, over = true;

    function start(focus = false) {
        letters = [...config.word.toUpperCase()];
        missing = config.blank - 1;
        tries = config.tries;
        over = false;
        input.value = "";
        input.disabled = false;
        input.setAttribute("aria-label", `Буква №${config.blank}`);
        submit.disabled = false;
        q("qHint").textContent = config.hint;
        cells.style.setProperty("--columns", Math.min(letters.length, 6));
        const fragment = document.createDocumentFragment();
        letters.forEach((letter, index) => {
            if (index === missing) {
                fragment.append(input);
            } else {
                const cell = document.createElement("span");
                cell.className = "cell";
                cell.textContent = letter;
                fragment.append(cell);
            }
        });
        cells.replaceChildren(fragment);
        say(`Я знаю это слово! Ну... почти. Вставь букву №${config.blank}!`);
        host(`Попыток: ${tries}`);
        if (focus) input.focus({ preventScroll: true });
    }

    function finish(message) {
        over = true;
        input.value = letters[missing];
        input.disabled = true;
        submit.disabled = true;
        host(message);
    }

    input.addEventListener("input", () => {
        input.value = input.value.toUpperCase();
    });
    form.addEventListener("submit", e => {
        e.preventDefault();
        if (over) return;
        const guess = input.value.trim().toUpperCase();
        if (!/^\p{L}$/u.test(guess)) {
            host(`Введи одну букву. Попыток: ${tries}`);
            return;
        }
        if (guess === letters[missing]) {
            say("Ха! Я же говорил! Я с самого начала так и думал!");
            finish("Верно! Слово: " + letters.join(""));
            return;
        }
        tries--;
        input.value = "";
        if (typeof window.tone === "function") window.tone("square", 220, 90, .5, .15);
        say(WRONG[Math.floor(Math.random() * WRONG.length)]);
        if (tries <= 0) {
            finish("Попытки кончились. Слово: " + letters.join(""));
        } else {
            host(`Не та буква. Попыток: ${tries}`);
            input.focus({ preventScroll: true });
        }
    });
    reset.addEventListener("click", () => start(true));

    async function init() {
        reset.disabled = true;
        submit.disabled = true;
        input.disabled = true;
        try {
            const response = await fetch("data.xml", { signal: AbortSignal.timeout(3000) });
            if (!response.ok) throw new Error("XML недоступен");
            const xml = new DOMParser().parseFromString(await response.text(), "application/xml");
            if (xml.querySelector("parsererror")) throw new Error("Некорректный XML");
            const read = key => xml.querySelector("quiz > " + key)?.textContent.trim();
            const word = read("word")?.toUpperCase();
            const blank = Number(read("blank") || defaults.blank);
            const attempts = Number(read("tries") || defaults.tries);
            if (!word || !/^\p{L}{2,20}$/u.test(word) ||
                !Number.isInteger(blank) || blank < 1 || blank > [...word].length ||
                !Number.isInteger(attempts) || attempts < 1 || attempts > 20) {
                throw new Error("Некорректные данные квиза");
            }
            config = { word, blank, hint: read("hint") || defaults.hint, tries: attempts };
        } catch {
            // Квиз остаётся доступен, даже если XML не загрузился.
        } finally {
            start();
            reset.disabled = false;
        }
    }
    init();
})();
