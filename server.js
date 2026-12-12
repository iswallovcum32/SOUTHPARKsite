import express from "express";
import Stripe from "stripe";
import nodemailer from "nodemailer";
import fs from "fs";

const E = process.env, FILE = "state.json";
const stripe = new Stripe(E.STRIPE_SECRET_KEY);
const mail = nodemailer.createTransport({ host: E.SMTP_HOST, port: +E.SMTP_PORT || 587, auth: { user: E.SMTP_USER, pass: E.SMTP_PASS } });
let S = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : { life: 60, t: Date.now(), total: 0, deaths: 0, donors: [] };
const save = () => fs.writeFileSync(FILE, JSON.stringify(S));
function tick() { // Кенни теряет 1% каждые 3 секунды, даже когда сайт закрыт
  const d = Math.floor((Date.now() - S.t) / 3000);
  if (d > 0) { const was = S.life; S.life = Math.max(0, S.life - d); if (was > 0 && S.life === 0) S.deaths++; S.t += d * 3000; save(); }
}
const app = express();

// Вебхук Stripe: только он считает платёж оплаченным
app.post("/api/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  let ev;
  try { ev = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], E.STRIPE_WEBHOOK_SECRET); }
  catch { return res.sendStatus(400); }
  if (ev.type === "checkout.session.completed") {
    const s = ev.data.object, amount = s.amount_total / 100, name = s.metadata.name;
    tick(); S.life = Math.min(100, S.life + amount / 5); S.total += amount;
    S.donors.push({ name, amount }); S.donors.sort((a, b) => b.amount - a.amount); S.donors = S.donors.slice(0, 50); save();
    mail.sendMail({ from: E.SMTP_USER, to: [s.customer_details.email, E.OWNER_EMAIL], subject: "Кенни спасён!",
      text: `${name} отправил(а) ${amount} на спасение Кенни. Спасибо!` }).catch(console.error);
  }
  res.sendStatus(200);
});

app.use(express.json());
app.get("/api/state", (_, res) => { tick(); res.json({ life: S.life, total: S.total, deaths: S.deaths, donors: S.donors.slice(0, 10) }); });
app.post("/api/checkout", async (req, res) => {
  try {
    const { name, email } = req.body, a = Math.round(+req.body.amount);
    if (!name || !email || !(a >= 10 && a <= 100000)) return res.status(400).json({ error: "bad input" });
    const s = await stripe.checkout.sessions.create({
      mode: "payment", customer_email: email, metadata: { name: String(name).slice(0, 30) },
      line_items: [{ quantity: 1, price_data: { currency: E.CURRENCY || "rub", unit_amount: a * 100, product_data: { name: "Жизнь для Кенни" } } }],
      success_url: `${E.BASE_URL}/?paid=1`, cancel_url: E.BASE_URL
    });
    res.json({ url: s.url });
  } catch (err) { console.error(err); res.status(500).json({ error: "checkout failed" }); }
});
app.use(express.static("public")); // отдаём только папку public, .env остаётся закрытым
app.listen(3000, () => console.log("http://localhost:3000"));
