import express from "express";
import Stripe from "stripe";
import nodemailer from "nodemailer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(ROOT, ".env");
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const E = process.env;
const FILE = path.join(ROOT, "state.json");
const configured = value => Boolean(value && !value.includes("..."));
const checkoutEnabled = configured(E.STRIPE_SECRET_KEY) && configured(E.STRIPE_WEBHOOK_SECRET) && configured(E.BASE_URL);
const stripe = checkoutEnabled ? new Stripe(E.STRIPE_SECRET_KEY) : null;
const mail = E.SMTP_HOST && E.SMTP_USER && E.SMTP_PASS && E.OWNER_EMAIL
    ? nodemailer.createTransport({ host: E.SMTP_HOST, port: +E.SMTP_PORT || 587, auth: { user: E.SMTP_USER, pass: E.SMTP_PASS } })
    : null;
const initState = () => ({ life: 60, t: Date.now(), total: 0, deaths: 0, donors: [], processedSessions: [] });
const S = fs.existsSync(FILE) ? { ...initState(), ...JSON.parse(fs.readFileSync(FILE, "utf8")) } : initState();
const save = () => {
    fs.writeFileSync(FILE + ".tmp", JSON.stringify(S));
    fs.renameSync(FILE + ".tmp", FILE);
};

function tick() {
    const elapsed = Math.floor((Date.now() - S.t) / 3000);
    if (elapsed <= 0) return;
    const before = S.life;
    S.life = Math.max(0, S.life - elapsed);
    if (before > 0 && S.life === 0) S.deaths++;
    S.t += elapsed * 3000;
    save();
}

const app = express();
app.disable("x-powered-by");

app.post("/api/webhook", express.raw({ type: "application/json" }), async (req, res) => {
    if (!stripe) return res.sendStatus(503);
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], E.STRIPE_WEBHOOK_SECRET);
    } catch { return res.sendStatus(400); }
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
        const session = event.data.object;
        if (session.payment_status === "paid" && session.id && !S.processedSessions.includes(session.id)) {
            const amount = session.amount_total / 100;
            const name = String(session.metadata?.name || "Аноним").slice(0, 30);
            if (Number.isFinite(amount) && amount >= 10 && amount <= 100000) {
                tick();
                S.life = Math.min(100, S.life + amount / 5);
                S.total += amount;
                S.donors.push({ name, amount });
                S.donors.sort((a, b) => b.amount - a.amount);
                S.donors = S.donors.slice(0, 50);
                S.processedSessions.push(session.id);
                save();
                if (mail && session.customer_details?.email) {
                    mail.sendMail({
                        from: E.SMTP_USER,
                        to: [session.customer_details.email, E.OWNER_EMAIL],
                        subject: "Кенни спасён!",
                        text: `${name} отправил(а) ${amount} на спасение Кенни. Спасибо!`
                    }).catch(() => console.error("Не удалось отправить письмо"));
                }
            }
        }
    }
    res.sendStatus(200);
});

app.use(express.json({ limit: "16kb" }));
app.get("/api/state", (_, res) => {
    if (checkoutEnabled) tick();
    res.set("Cache-Control", "no-store").json({
        life: S.life, total: S.total, deaths: S.deaths,
        donors: S.donors.slice(0, 10), checkoutEnabled
    });
});

app.post("/api/checkout", async (req, res) => {
    if (!stripe) return res.status(503).json({ error: "Демо-режим: оплата не подключена." });
    try {
        const { name, email, amount } = req.body || {};
        const a = Number(amount);
        if (typeof name !== "string" || !name.trim() || name.trim().length > 30 ||
            typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            !Number.isInteger(a) || a < 10 || a > 100000) {
            return res.status(400).json({ error: "bad input" });
        }
        const baseUrl = E.BASE_URL.replace(/\/$/, "");
        const session = await stripe.checkout.sessions.create({
            mode: "payment", customer_email: email,
            metadata: { name: name.trim() },
            line_items: [{ quantity: 1, price_data: { currency: E.CURRENCY || "rub", unit_amount: a * 100, product_data: { name: "Жизнь для Кенни" } } }],
            success_url: `${baseUrl}/?paid=1`, cancel_url: baseUrl
        });
        res.json({ url: session.url });
    } catch {
        console.error("Не удалось создать платёж");
        res.status(500).json({ error: "checkout failed" });
    }
});

// Для GitHub Pages публичные файлы оставлены в корне.
// Express отдаёт только явно перечисленные файлы, не .env, state.json или server.js.
const publicFiles = [
    "index.html", "style.css", "script.js", "quiz.js", "data.xml",
    "butters.png", "cartman.png", "ike.png", "kenny.png",
    "kyle.png", "pc-principal.png", "randy.png", "stan.png"
];
app.get("/", (_, res) => res.sendFile(path.join(ROOT, "index.html")));
for (const file of publicFiles) {
    app.get("/" + file, (_, res) => res.sendFile(path.join(ROOT, file)));
}

const port = Number(E.PORT) || 3000;
app.listen(port, () => console.log(`http://localhost:${port} — ${checkoutEnabled ? "серверный режим" : "демо-режим"}`));
