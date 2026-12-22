const $ = id => document.getElementById(id);
const DECAY_MS = 3000;
const defaults = { life: 60, total: 0, deaths: 0, donors: [], profile: null };
function loadState() {
    try {
        const saved = JSON.parse(localStorage.getItem("kenny") || "null");
        if (!saved || typeof saved !== "object") return {...defaults};
        return {
            life: Number.isFinite(saved.life) ? Math.min(100, Math.max(0, saved.life)) : defaults.life,
            total: Number.isFinite(saved.total) && saved.total >= 0 ? saved.total : 0,
            deaths: Number.isInteger(saved.deaths) && saved.deaths >= 0 ? saved.deaths : 0,
            donors: Array.isArray(saved.donors) ? saved.donors.filter(d => d && typeof d.name === "string" && Number.isFinite(d.amount)).slice(0, 50) : [],
            profile: saved.profile && typeof saved.profile.name === "string" && typeof saved.profile.email === "string" ? saved.profile : null
        };
    } catch { return {...defaults}; }
}
const state = loadState();
const save = () => {
    try { localStorage.setItem("kenny", JSON.stringify(state)); } catch {}
};
let API = false,
    wasDead = state.life <= 0;

let ac;

function tone(type, f0, f1, dur, vol = .2, delay = 0) {
    try {
        ac = ac || new AudioContext();
        const t = ac.currentTime + delay,
            o = ac.createOscillator(),
            g = ac.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(.001, t + dur);
        o.connect(g).connect(ac.destination);
        o.start(t);
        o.stop(t + dur);
    } catch {}
}
const deathSound = () => { tone("sawtooth", 440, 60, 1.1);
    tone("square", 300, 40, 1.3, .1, .1);
    [0, .15, .3].forEach(d => tone("triangle", 260, 200, .12, .15, 1.3 + d)); };
const laugh = () => [0, .18, .36, .54].forEach((d, i) => tone("square", 320 - i * 40, 140, .15, .08, d));

function render() {
    const l = Math.max(0, Math.min(100, state.life)),
        dead = l <= 0,
        hurt = l > 0 && l <= 20;
    $("kenny").style.setProperty("--life", l);
    $("kenny").dataset.state = dead ? "dead" : hurt ? "crit" : l > 50 ? "ok" : "low";
    $("lifeNum").textContent = Math.round(l);
    $("kenny").querySelector('[role="progressbar"]').setAttribute("aria-valuenow", Math.round(l));
    $("totalSum").textContent = state.total;
    $("deaths").textContent = state.deaths;
    $("kennyMsg").textContent = dead ? "Oh my God, они убили Кенни!" : hurt ? "Ммф ммфф! (Помогите!)" : l > 80 ? "Ммф-ммф! Кенни в порядке." : "Кенни жив. Пока.";
    if (dead && !wasDead) deathSound();
    wasDead = dead;
    const ol = $("donors");
    ol.replaceChildren();
    if (state.donors.length) {
        state.donors.slice(0, 10).forEach(d => {
            const li = document.createElement("li");
            li.textContent = `${d.name} — ${d.amount} ₽`;
            ol.appendChild(li);
        });
    } else {
        const li = document.createElement("li");
        li.className = "empty";
        li.textContent = "Пока никого.";
        ol.appendChild(li);
    }
}

let toastTimer;
function toast(t) { const e = $("toast");
    clearTimeout(toastTimer);
    e.textContent = t;
    e.hidden = false;
    toastTimer = setTimeout(() => (e.hidden = true), 4000); }

async function pull() {
    // На GitHub Pages и при открытии файла серверных маршрутов нет.
    if (location.protocol === "file:" || location.hostname.endsWith(".github.io")) return;
    try {
        const r = await fetch("api/state", { cache: "no-store" });
        if (!r.ok) throw new Error("Сервер недоступен");
        const remote = await r.json();
        if (remote.checkoutEnabled !== true ||
            !Number.isFinite(remote.life) || !Number.isFinite(remote.total) ||
            !Number.isInteger(remote.deaths) || !Array.isArray(remote.donors)) {
            API = false;
            return;
        }
        Object.assign(state, { life: remote.life, total: remote.total, deaths: remote.deaths, donors: remote.donors });
        API = true;
        render();
    } catch { API = false; }
}
setInterval(() => {
    if (API) return pull();
    if (state.life > 0) { state.life -= 1; if (state.life <= 0) state.deaths++;
        save();
        render(); }
}, DECAY_MS);

function fixImg(i) {
    const bad = () => { const d = document.createElement("div");
        d.className = "ph";
        d.textContent = i.getAttribute("src");
        i.replaceWith(d); };
    i.addEventListener("error", bad);
    if (i.complete && i.naturalWidth === 0) bad();
}

const modal = $("modal"),
    form = $("payForm");

function openPay(a) {
    form.elements.amount.value = a || "";
    $("payNote").textContent = "";
    if (state.profile) { form.elements.name.value = state.profile.name;
        form.elements.email.value = state.profile.email; }
    modal.hidden = false;
    form.elements.name.focus();
}
document.querySelectorAll("[data-amt]").forEach(b => b.onclick = () => openPay(b.dataset.amt));
$("custom").onclick = () => openPay("");
$("close").onclick = () => (modal.hidden = true);
modal.onclick = e => { if (e.target === modal) modal.hidden = true; };

form.onsubmit = async e => {
    e.preventDefault();
    const name = form.elements.name.value.trim(),
        email = form.elements.email.value.trim(),
        amount = Number(form.elements.amount.value),
        note = $("payNote"),
        submit = form.querySelector('button[type="submit"]');
    if (!name || !email || !Number.isInteger(amount) || amount < 10 || amount > 100000) {
        note.textContent = "Проверь имя, email и сумму (от 10 до 100000).";
        return;
    }
    if (submit.disabled) return;
    submit.disabled = true;
    if (API) {
        note.textContent = "Открываем страницу оплаты…";
        try {
            const r = await fetch("api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, amount }) });
            const j = await r.json();
            if (!r.ok || !j.url) throw new Error("Не удалось создать платёж");
            location.href = j.url;
        } catch {
            note.textContent = "Платёж не создан. Попробуй позже.";
            submit.disabled = false;
        }
        return;
    }
    note.textContent = "Демо-режим: сервер не найден, платёж имитируется.";
    await new Promise(r => setTimeout(r, 1000));
    state.total += amount;
    state.life = Math.min(100, state.life + amount / 5);
    state.donors.unshift({ name, amount });
    state.donors.sort((a, b) => b.amount - a.amount);
    state.donors = state.donors.slice(0, 50);
    submit.disabled = false;
    save();
    render();
    modal.hidden = true;
    toast("Демо-донат принят. Кенни дышит!");
};

const pModal = $("pModal"),
    pForm = $("pForm"),
    say = t => ($("randyTxt").textContent = t);
const randyLines = {
    name: "Как тебя зовут? Только громко, как с трибуны!",
    email: "Почту давай! Судья слепой, так хоть ты пиши разборчиво!",
    fav: "Выбирай с умом. Запасных на скамейке нет!"
};
["name", "email", "fav"].forEach(n => pForm.elements[n].addEventListener("focus", () => say(randyLines[n])));

function greet() {
    const p = state.profile;
    $("profileBtn").textContent = p ? "Привет, " + p.name : "Профиль";
}
$("profileBtn").onclick = () => {
    pModal.hidden = false;
    if (state.profile) {
        pForm.elements.name.value = state.profile.name;
        pForm.elements.email.value = state.profile.email;
        pForm.elements.fav.value = state.profile.fav || "Кенни";
    }
    say("Эй, новичок! Регистрируйся, пока тебя не выгнали с поля!");
    pForm.elements.name.focus();
};
$("pClose").onclick = () => (pModal.hidden = true);
pModal.addEventListener("click", e => { if (e.target === pModal) pModal.hidden = true; });
document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
        modal.hidden = true;
        pModal.hidden = true;
    }
});
pForm.onsubmit = e => {
    e.preventDefault();
    const f = pForm.elements,
        n = f.name.value.trim();
    if (!n) {
        f.name.focus();
        say("Введи имя.");
        return;
    }
    const submit = pForm.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    const seq = ["Ну всё! Регистрация началась! ⚾", "Судья! Да, ты! В команде новый игрок!", `Добро пожаловать, ${n}! Любимчик — ${f.fav.value}. Хороший выбор!`];
    $("randy").classList.add("fight");
    seq.forEach((t, i) => setTimeout(() => say(t), i * 1500));
    state.profile = { name: n, email: f.email.value, fav: f.fav.value };
    save();
    setTimeout(() => { $("randy").classList.remove("fight");
        pModal.hidden = true;
        submit.disabled = false;
        greet();
        toast(`Профиль создан, ${n}!`); }, seq.length * 1500);
};

function rain() {
    for (let i = 0; i < 30; i++) {
        const s = document.createElement("span");
        s.className = "drop";
        s.textContent = ["💥", "🌀", "⚾", "🍁"][i % 4];
        s.style.left = Math.random() * 100 + "vw";
        s.style.animationDelay = Math.random() * 1.5 + "s";
        document.body.appendChild(s);
        setTimeout(() => s.remove(), 4500);
    }
}

function chaos() {
    const on = document.body.classList.toggle("chaos");
    if (on) { laugh();
        rain();
        toast("Секрет найден: Профессор Хаос!");
    } else {
        document.querySelectorAll(".drop").forEach(drop => drop.remove());
    }
}
let buf = "";
addEventListener("keydown", e => {
    if ((e.target instanceof Element && e.target.matches("input,select,textarea,[contenteditable]")) || !e.key || e.key.length !== 1) return;
    buf = (buf + e.key.toLowerCase()).slice(-5);
    if (["chaos", "срфщы"].includes(buf) || buf.endsWith("хаос")) { buf = "";
        chaos(); }
});

const GREET = ["Привет, чувак! Уважай мой авторитет!", "Эй, не уходи! Задонать Кенни, он тебя ждёт.", "Слушай, у тебя случайно нет лишнего бургера?"];
let gi = 0;
$("gFig").onclick = () => ($("gBubble").textContent = GREET[++gi % GREET.length]);

document.querySelectorAll("img.ch").forEach(fixImg);
greet();
render();
pull().then(() => {
    const url = new URL(location.href);
    if (url.searchParams.get("paid") === "1") {
        url.searchParams.delete("paid");
        history.replaceState(null, "", url.pathname + url.search + url.hash);
        toast("Возврат со страницы оплаты. Статус обновится после подтверждения.");
    }
});
