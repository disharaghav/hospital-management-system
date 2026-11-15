const nm = require('nodemailer');
const ok = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS;
const t = ok && nm.createTransport({
  host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587, secure: process.env.SMTP_PORT == '465',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});
// Never put medical reports in emails - send a portal link instead.
module.exports = async (to, subject, text) => {
  if (!to) return;
  if (!t) { console.log(`\n[EMAIL - SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n${text}\n`); return; }
  try { await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text }); }
  catch (e) { console.error('Mail error:', e.message); }
};
