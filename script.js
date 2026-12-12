const $ = id => document.getElementById(id);
const DECAY_MS = 3000;
const state = JSON.parse(localStorage.getItem("kenny") || "null") || { life: 60, total: 0, deaths: 0, donors: [], profile: null };
const save = () => localStorage.setItem("kenny", JSON.stringify(state));
let API = false,
    wasDead = state.life <= 0;

// ===== Звуки (синтез, без файлов) =====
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

// ===== Отрисовка =====
function render() {
    const l = Math.max(0, Math.min(100, state.life)),
        dead = l <= 0,
        hurt = l > 0 && l <= 20;
    $("kenny").style.setProperty("--life", l);
    $("kenny").dataset.state = dead ? "dead" : hurt ? "crit" : l > 50 ? "ok" : "low"; // всё оформление в style.css
    $("lifeNum").textContent = Math.round(l);
    $("totalSum").textContent = state.total;
    $("deaths").textContent = state.deaths;
    $("kennyMsg").textContent = dead ? "Oh my God, они убили Кенни!" : hurt ? "Ммф ммфф! (Помогите!)" : l > 80 ? "Ммф-ммф! Кенни в порядке." : "Кенни жив. Пока.";
    if (dead && !wasDead) deathSound();
    wasDead = dead;
    if (state.donors.length) {
        const ol = $("donors");
        ol.innerHTML = "";
        state.donors.slice(0, 10).forEach(d => { const li = document.createElement("li");
            li.textContent = `${d.name} — ${d.amount} ₽`;
            ol.appendChild(li); });
    }
}

function toast(t) { const e = $("toast");
    e.textContent = t;
    e.hidden = false;
    setTimeout(() => (e.hidden = true), 4000); }

// ===== Режим: сервер или демо =====
async function pull() {
    try {
        const r = await fetch("/api/state");
        if (!r.ok) throw 0;
        Object.assign(state, await r.json());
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

// ===== Картинки: если файла нет, показываем пунктирный блок с путём =====
function fixImg(i) {
    const bad = () => { const d = document.createElement("div");
        d.className = "ph";
        d.textContent = i.getAttribute("src");
        i.replaceWith(d); };
    i.addEventListener("error", bad);
    if (i.complete && i.naturalWidth === 0) bad();
}

// ===== Оплата =====
const modal = $("modal"),
    form = $("payForm");

function openPay(a) {
    form.amount.value = a || "";
    $("payNote").textContent = "";
    if (state.profile) { form.name.value = state.profile.name;
        form.email.value = state.profile.email; }
    modal.hidden = false;
    form.name.focus();
}
document.querySelectorAll("[data-amt]").forEach(b => b.onclick = () => openPay(b.dataset.amt));
$("custom").onclick = () => openPay("");
$("close").onclick = () => (modal.hidden = true);
modal.onclick = e => { if (e.target === modal) modal.hidden = true; };

form.onsubmit = async e => {
    e.preventDefault();
    const name = form.name.value.trim(),
        email = form.email.value.trim(),
        amount = +form.amount.value,
        note = $("payNote");
    if (API) {
        note.textContent = "Открываем страницу оплаты…";
        try {
            const r = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, amount }) });
            const j = await r.json();
            if (!j.url) throw 0;
            location.href = j.url;
        } catch { note.textContent = "Платёж не создан. Проверь ключи Stripe в .env."; }
        return;
    }
    note.textContent = "Демо-режим: сервер не найден, платёж имитируется.";
    await new Promise(r => setTimeout(r, 1000));
    state.total += amount;
    state.life = Math.min(100, state.life + amount / 5);
    state.donors.unshift({ name, amount });
    state.donors.sort((a, b) => b.amount - a.amount);
    save();
    render();
    modal.hidden = true;
    toast("Демо-донат принят. Кенни дышит!");
};

// ===== Рэнди и регистрация =====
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
$("profileBtn").onclick = () => { pModal.hidden = false;
    say("Эй, новичок! Регистрируйся, пока тебя не выгнали с поля!"); };
$("pClose").onclick = () => (pModal.hidden = true);
pForm.onsubmit = e => {
    e.preventDefault();
    const f = pForm.elements,
        n = f.name.value.trim();
    const seq = ["Ну всё! Регистрация началась! ⚾", "Судья! Да, ты! В команде новый игрок!", `Добро пожаловать, ${n}! Любимчик — ${f.fav.value}. Хороший выбор!`];
    $("randy").classList.add("fight");
    seq.forEach((t, i) => setTimeout(() => say(t), i * 1500));
    state.profile = { name: n, email: f.email.value, fav: f.fav.value };
    save();
    setTimeout(() => { $("randy").classList.remove("fight");
        pModal.hidden = true;
        greet();
        toast(`Профиль создан, ${n}!`); }, seq.length * 1500);
};

// ===== Профессор Хаос (секрет: набери chaos или хаос) =====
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
        toast("Секрет найден: Профессор Хаос!"); }
}
let buf = "";
addEventListener("keydown", e => {
    if (e.target.matches("input,select") || !e.key) return;
    buf = (buf + e.key.toLowerCase()).slice(-5);
    if (["chaos", "срфщы"].includes(buf) || buf.endsWith("хаос")) { buf = "";
        chaos(); }
});

// ===== Картман машет =====
const GREET = ["Привет, чувак! Уважай мой авторитет!", "Эй, не уходи! Задонать Кенни, он тебя ждёт.", "Слушай, у тебя случайно нет лишнего бургера?"];
let gi = 0;
$("gFig").onclick = () => ($("gBubble").textContent = GREET[++gi % GREET.length]);

// ===== Старт =====
document.querySelectorAll("img.ch").forEach(fixImg);
greet();
render();
pull().then(() => { if (location.search.includes("paid=1")) { history.replaceState(null, "", "/");
        toast("Платёж принят! Письмо отправлено на почту."); } });