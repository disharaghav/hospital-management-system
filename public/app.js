const $ = s => document.querySelector(s), app = $('#app');
const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let user = null, token = localStorage.token, doctors = [], cfg = {}, queue = {}, fb = [];
let toastTimer = null;
const api = async (p, m = 'GET', b) => {
  const r = await fetch('/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d;
};
const toast = (m, bad) => {
  const t = $('#toast');
  clearTimeout(toastTimer);
  t.textContent = m;
  t.className = 'show' + (bad ? ' bad' : '');
  t.setAttribute('role', bad ? 'alert' : 'status');
  t.setAttribute('aria-live', bad ? 'assertive' : 'polite');
  toastTimer = setTimeout(() => { t.className = ''; }, 4000);
};
const data = f => Object.fromEntries(new FormData(f));
const SLOTS = []; for (let h = 9; h < 17; h++) for (const m of ['00', '30']) SLOTS.push(String(h).padStart(2, '0') + ':' + m);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const initials = n => n.replace('Dr. ', '').split(' ').map(x => x[0]).join('').slice(0, 2);
const docOpts = sel => doctors.map(d => `<option value="${d._id}" ${d._id === sel ? 'selected' : ''}>${e(d.name)} – ${e(d.specialization)}${d.fee ? ' (₹' + d.fee + ')' : ''}</option>`).join('');
const login = r => { token = r.token; localStorage.token = token; user = r.user; };
const logout = () => { token = null; user = null; localStorage.removeItem('token'); location.hash = '#/'; render(); };
window.logout = logout;

function nav() {
  $('#nav').innerHTML = `
    <div class="nav-links">
      <a href="#/">Home</a>
      <a href="#/doctors">Doctors</a>
    </div>
    <div class="nav-actions">
      <a href="#/book" class="primary-action">Book appointment</a>
      ${user ? `<a href="#/dashboard" class="user-pill"><span class="user-dot">👤</span>${e(user.name.split(' ')[0])}'s dashboard</a><button onclick="logout()" class="ghost-btn">Log out</button>` : `<a href="#/login" class="pill-btn">Log in</a><a href="#/register" class="pill-btn filled">Register</a>`}
    </div>
  `;
}
const qtxt = id => { const x = queue[id]; return x ? `Today: now serving #${x.serving || '–'} · ${x.waiting} waiting` : 'Today: no queue yet'; };
const tokenCard = list => {
  const a = list.filter(x => x.token && ['approved', 'serving'].includes(x.status) && x.date >= today()).sort((x, y) => x.date.localeCompare(y.date) || x.token - y.token)[0];
  if (!a) return '';
  return `<div class="card"><b>Your token</b><div class="stat">#${a.token}</div>${e(a.doctor?.name)} · ${a.date}<br><span class="small">${a.status === 'serving' ? 'Your turn now. Please go in!' : `${a.ahead ?? 0} patient(s) ahead of you · now serving #${a.serving || '–'}`}</span></div>`;
};
const docCard = d => `<div class="card doc"><div class="doctor-panel">
  ${d.photo ? `<img class="ph" src="${e(d.photo)}" alt="${e(d.name)}">` : `<div class="av">${e(initials(d.name))}</div>`}
  <div class="doctor-panel-body">
    <div class="doctor-name-panel"><b>${e(d.name)}</b><span class="tag">${e(d.specialization)}</span></div>
    <div class="doctor-meta-grid">
      <div class="doctor-meta-block"><span class="doctor-meta-label">Qualification</span><span class="small">${e(d.qualification)}</span></div>
      <div class="doctor-meta-block"><span class="doctor-meta-label">Experience</span><span class="small">${d.experience} years of experience${d.fee ? '<br><b>Fee: ₹' + d.fee + '</b>' : ''}</span></div>
      <div class="doctor-meta-block"><span class="doctor-meta-label">Schedule</span><span class="small">${e(d.days)} · ${e(d.timings)}</span></div>
      <div class="doctor-meta-block"><span class="doctor-meta-label">Queue</span><span class="tag">${qtxt(d._id)}</span></div>
    </div>
    <a class="btn sm" href="#/book?doctor=${d._id}">Book appointment</a>
  </div>
</div></div>`;

const consentBox = () => `<label style="display:flex;gap:10px;align-items:flex-start;font-weight:500"><input type="checkbox" name="consent" required style="width:auto;margin-top:5px"><span>I have read the <a class="privacy-link-highlight" href="#/privacy" target="_blank">Privacy Policy</a> and agree that ${e(cfg.hospital)} may use my details for appointments, tokens, emails and medical reports.</span></label>`;
const pages = {
  home: () => `<section class="home-shell"><div class="home-hero">
  <div class="hero-copy">
    <span class="eyebrow">Multi-speciality care for every family</span>
    <h1>Care you can reach, when you need it.</h1>
    <p>Sanjeevani Hospital brings ${doctors.length} specialists together under one roof with emergency support, digital reports and seamless appointment care.</p>
    <div class="hero-actions">
      <a class="btn" href="#/book">Book appointment</a>
      <a class="btn alt" href="#/doctors">Find a doctor</a>
    </div>
    <div class="mini-stats">
      <span><b>${doctors.length}+</b> specialists</span>
      <span><b>24×7</b> emergency</span>
      <span><b>Live</b> token queue</span>
    </div>
  </div>
  <div class="hero-visual">
    <div class="glass-panel">
      <div class="panel-header">Emergency contact</div>
      <div class="emergency-number">${e(cfg.emergency)}</div>
      <div class="panel-row"><span>Ambulance</span><strong>${e(cfg.ambulance)}</strong></div>
      <div class="panel-row"><span>OPD</span><strong>9:00 AM – 6:00 PM</strong></div>
      <div class="panel-row"><span>Location</span><strong>${e(cfg.address)}</strong></div>
    </div>
  </div>
</div>
<div class="top-box-grid">${[[doctors.length + '+', 'Specialist doctors'], [new Set(doctors.map(d => d.specialization)).size, 'Departments'], ['24×7', 'Emergency care'], ['Live', 'Token & queue']].map(([n, l]) => `<div class="top-box"><div class="stat">${n}</div><span>${l}</span></div>`).join('')}</div>
<div class="services-panel">
  <div class="section-head"><span>Our services</span><h2>Your personalized care solutions</h2></div>
  <div class="service-grid">${['Family care', 'Pediatric care', 'Vaccinations', 'Preventive care', 'Laboratory services', 'Acute care'].map((s, i) => `<div class="service-card"><div class="service-no">0${i + 1}</div><h3>${s}</h3><p>This is the space to introduce the services section and highlight special benefits or features.</p></div>`).join('')}</div>
</div>
<div class="feature-panel">
  <div class="section-head"><span>What makes us different</span><h2>Patient-centered care</h2></div>
  <div class="feature-layout">
    <div class="feature-grid">${['Holistic care', 'Personalized plans', 'Experienced staff', 'Advanced technology', 'Family support', 'Online appointments'].map(f => `<div class="feature-card"><div class="feature-icon">✓</div><span>${f}</span></div>`).join('')}</div>
    <div class="feature-image-wrap">
      <img src="/images/FFBA58B3-BE1B-4C7D-982C-4E38E6A51D74_PNG.png.avif" alt="Sanjeevani Hospital" class="feature-image" />
    </div>
  </div>
</div>
<div class="insure-panel"><div><h2>Yes, we accept insurance</h2><p>We support your care journey with flexible insurance assistance, easy appointments and dedicated support.</p></div></div>
<div class="experience-grid">${[['Doctors', 'Experienced specialists'], ['Nursing', 'Compassionate care'], ['Diagnostics', 'Modern imaging & lab'], ['Digital care', 'Reports and follow-ups']].map(([t, d]) => `<div class="experience-box"><b>${t}</b><p>${d}</p></div>`).join('')}</div>
${fb.length ? `<div class="review-panel"><div class="section-head"><span>Testimonials</span><h2>What our patients say about us</h2></div><div class="review-grid">${fb.slice(0, 3).map(f => `<div class="review-card"><div class="stars">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</div><p>“${e(f.message)}”</p><strong>– ${e(f.name)}</strong></div>`).join('')}</div></div>` : ''}
</section>`,
  doctors: () => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '').get('s') || '';
    const sp = [...new Set(doctors.map(d => d.specialization))];
    return `<div class="doctor-shell">
      <div class="doctor-hero-panel">
        <div class="doctor-hero-copy">
          <span class="eyebrow">Our doctors</span>
          <h1>Meet our specialists</h1>
          <p>Trusted, patient-first care from experienced specialists across every major discipline.</p>
        </div>
        <div class="doctor-hero-stats">
          <div><strong>${doctors.length}+</strong><span>Specialists</span></div>
          <div><strong>${sp.length}</strong><span>Departments</span></div>
        </div>
      </div>
      <div class="doctor-filter-panel">
        <div class="doctor-filter-row">
          <a class="btn sm ${q ? 'alt' : ''}" href="#/doctors">All</a>
          ${sp.map(s => `<a class="btn sm ${q === s ? '' : 'alt'}" href="#/doctors?s=${encodeURIComponent(s)}">${e(s)}</a>`).join('')}
        </div>
      </div>
      <div class="grid">${doctors.filter(d => !q || d.specialization === q).map(docCard).join('')}</div>
    </div>`;
  },

  book: () => {
    const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('doctor');
    return `<div class="book-shell"><div class="book-panel"><h1>Book an appointment</h1><form class="card" id="f">
<label>Patient name<input name="name" required value="${e(user?.name)}"></label><label>Email address<input type="email" name="email" required value="${e(user?.email)}"></label>
<label>Mobile number<input name="phone" required pattern="[0-9+ ]{10,14}" value="${e(user?.phone)}"></label>
<label>Doctor<select name="doctor" required>${docOpts(pre)}</select></label>
<label>Date<input type="date" name="date" min="${today()}" required></label><label>Time<select name="time">${SLOTS.map(t => `<option>${t}</option>`).join('')}</select></label>
<label>Reason for appointment<textarea name="reason" rows="3"></textarea></label>${consentBox()}<button class="btn">Submit appointment</button></form></div></div>`;
  },

  register: () => `<div class="register-shell"><section class="register-panel">
<div class="register-heading"><span class="register-mark" aria-hidden="true">✚</span><div><h1>Patient registration</h1><p>Create an account to manage appointments and view your reports.</p></div></div>
<form class="register-form" id="f">
  <label class="register-field"><span>Full name <b>*</b></span><input name="name" autocomplete="name" placeholder="Enter your full name" required></label>
  <label class="register-field"><span>Date of birth <b>*</b></span><input type="date" name="dob" max="${today()}" autocomplete="bday" required></label>
  <label class="register-field"><span>Gender</span><select name="gender"><option>Female</option><option>Male</option><option>Other</option></select></label>
  <label class="register-field"><span>Email address <b>*</b></span><input type="email" name="email" autocomplete="email" placeholder="you@example.com" required></label>
  <label class="register-field"><span>Mobile number <b>*</b></span><input name="phone" type="tel" autocomplete="tel" placeholder="10-digit mobile number" required pattern="[0-9]{10}" maxlength="10" inputmode="numeric"><small>One patient account per mobile number.</small></label>
  <label class="register-field register-field-wide"><span>Address</span><textarea name="address" rows="2" autocomplete="street-address" placeholder="Street, city, state"></textarea></label>
  <label class="register-field register-field-wide"><span>Password <b>*</b></span><input type="password" name="password" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required><small>Use at least 6 characters.</small></label>
  <div class="register-consent">${consentBox()}</div>
  <button class="btn register-submit" type="submit">Create account &amp; get Patient ID</button>
</form></section></div>`,

  privacy: () => `<div class="privacy-shell"><div class="privacy-panel"><h1 class="privacy-title"><span class="privacy-title-mark" aria-hidden="true">✓</span>Privacy Policy</h1><p class="small privacy-version">${e(cfg.hospital)} · Version 1.0</p>
<div class="privacy-highlight"><span class="privacy-highlight-icon" aria-hidden="true">🔒</span><div><b>Your privacy, clearly explained</b><p>We use your information to support your care. You can review your details in your dashboard and request correction or deletion. We do not sell your data or use it for advertising.</p></div></div>
<section class="privacy-points"><h2>Privacy policy points</h2><ul>
<li><b>Who we are</b><span>${e(cfg.hospital)} operates this website for appointments, tokens, and medical reports.</span></li>
<li><b>What we collect</b><span>Contact and profile details, appointment information, and reports or notes added by hospital staff. Passwords are stored in hashed form.</span></li>
<li><b>How we use your data</b><span>To manage care, appointments, tokens, reports, and service messages. We do not sell data or use it for advertising.</span></li>
<li><b>Who can access it</b><span>Authorized hospital staff and doctors, plus service providers who handle hosting, database, or email services for the hospital.</span></li>
<li><b>How long we keep it</b><span>Account data is kept while your account is active. Medical records may be retained as required by law.</span></li>
<li><b>Your rights</b><span>You can view your details, request a correction, withdraw consent, or request deletion, subject to legal record-keeping requirements.</span></li>
<li><b>Security</b><span>We use hashed passwords, role-based access, and secure connections to protect your information.</span></li>
<li><b>Children</b><span>A parent or guardian should register and book for patients under 18.</span></li>
<li><b>Complaints and contact</b><span>${cfg.grievance ? 'Grievance officer: ' + e(cfg.grievance) + ' · ' : ''}${e(cfg.phone)}${cfg.email ? ' · ' + e(cfg.email) : ''} · ${e(cfg.address)}</span></li>
<li><b>Policy changes</b><span>Updates to the policy and its version will be shown on this page.</span></li>
</ul></section>
<h2 id="privacy-who">Who we are</h2><p>${e(cfg.hospital)} ("we") runs this website for appointments, tokens and medical reports. We decide why and how your personal data is used.</p>
<h2 id="privacy-collect">What we collect</h2><p>Your name, date of birth, gender, email, mobile number and address; your password (stored in scrambled form, never as plain text); your appointment details; and the reports or notes our doctors and staff add for you.</p>
<h2 id="privacy-use">Why we use it</h2><p>To book and manage your appointments, give you a token, send you emails about your visit, keep your reports in your dashboard, and contact you about your care. We do not sell your data and we do not use it for advertising.</p>
<h2 id="privacy-sharing">Who it is shared with</h2><p>Only the hospital staff and doctors who need it. We also rely on service providers that host this website, store the database and send emails for us. They handle data only on our behalf. We never put medical reports inside emails, only a link to your dashboard.</p>
<h2 id="privacy-retention">How long we keep it</h2><p>While you have an account and as long as the law requires us to keep medical records. If you delete your account, we remove your account, appointments, reports and feedback from this website, except where the law requires us to keep a record.</p>
<h2 id="privacy-rights" class="privacy-rights-heading">Your rights</h2><p class="privacy-rights-content">You can see your details in your dashboard, ask us to correct them, withdraw your consent, and ask us to delete your data. To delete it yourself, go to Dashboard, then Profile, then Delete my account & data. You can also contact us below.</p>
<h2 id="privacy-security">Security</h2><p>We protect your data with passwords stored in scrambled form, role-based access, and secure connections. If a data breach affects you, we will inform you and the authorities as the law requires.</p>
<h2 id="privacy-children">Children</h2><p>If the patient is under 18, a parent or guardian should register and book on the child's behalf.</p>
<h2 id="privacy-contact">Complaints and contact</h2><p>${cfg.grievance ? 'Grievance officer: ' + e(cfg.grievance) + '<br>' : ''}Phone: ${e(cfg.phone)}${cfg.email ? '<br>Email: ' + e(cfg.email) : ''}<br>${e(cfg.address)}</p>
<h2 id="privacy-changes">Changes</h2><p>If we change this policy we will update this page and its version number.</p></div></div>`,
  forgot: () => `<h1>Forgot password</h1><form class="card" id="f"><label>Registered email<input type="email" name="email" required></label><button class="btn">Send reset link</button><span class="small">We will email you a link that works for 1 hour.</span></form>`,
  reset: () => { const p = new URLSearchParams(location.hash.split('?')[1] || ''); return `<h1>Set a new password</h1><form class="card" id="f"><input type="hidden" name="email" value="${e(p.get('email'))}"><input type="hidden" name="token" value="${e(p.get('token'))}"><label>New password (min 6 characters)<input type="password" name="password" minlength="6" required></label><button class="btn">Update password</button></form>`; },
  login: () => `<div class="login-bg"><div class="login-shell"><div class="login-panel"><h1>Log in</h1><form class="card" id="f"><label>Email or mobile number<input type="text" name="identifier" placeholder="Enter email or 10-digit number" required></label><label>Password<input type="password" name="password" required></label>
<button class="btn">Log in</button><span class="small">Patients, doctors and admin all log in here. <a href="#/forgot">Forgot password?</a></span></form></div></div></div>`
};
const forms = {
  book: async d => { await api('/appointments', 'POST', d); toast('Appointment request sent. Check your email.'); location.hash = user ? '#/dashboard' : '#/'; },
  register: async d => { login(await api('/auth/register', 'POST', d)); toast('Registered! Your Patient ID is ' + user.patientId); location.hash = '#/dashboard'; },
  forgot: async d => { await api('/auth/forgot', 'POST', d); toast('If that email is registered, a reset link is on its way.'); location.hash = '#/login'; },
  reset: async d => { await api('/auth/reset', 'POST', d); toast('Password updated. Please log in.'); location.hash = '#/login'; },
  login: async d => {
    const identifier = String(d.identifier || '').trim();
    const payload = { password: d.password };
    if (identifier.includes('@')) payload.email = identifier.toLowerCase();
    else payload.phone = identifier.replace(/\D/g, '');
    login(await api('/auth/login', 'POST', payload));
    toast('Login successful. Welcome back, ' + user.name + '!');
    location.hash = '#/dashboard';
  }
};
const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); render(); } catch (x) { toast(x.message === 'Wrong email/mobile number or password' ? 'Incorrect email or mobile number, or password. Please try again.' : x.message, true); } };
window.setStatus = (id, s) => act(() => api(`/appointments/${id}/status`, 'PATCH', { status: s }), 'Appointment ' + s);
window.cancelA = id => confirm('Cancel this appointment?') && act(() => api(`/appointments/${id}/cancel`, 'PATCH'), 'Appointment cancelled');
window.resched = id => { const date = prompt('New date (YYYY-MM-DD):'), time = date && prompt('New time (HH:MM, e.g. 10:30):'); if (date && time) act(() => api(`/appointments/${id}/reschedule`, 'PATCH', { date, time }), 'Rescheduled'); };
window.addReport = id => { const title = prompt('Report title (e.g. Blood test):'), notes = title && prompt('Report notes / prescription:'); if (title) act(() => api(`/appointments/${id}/report`, 'POST', { title, notes }), 'Report added'); };
window.delDoc = id => confirm('Remove this doctor?') && act(() => api('/doctors/' + id, 'DELETE'), 'Doctor removed');
window.delPat = id => confirm('Remove this patient?') && act(() => api('/admin/patients/' + id, 'DELETE'), 'Patient removed');
window.sendMail = f => { act(async () => { const r = await api('/admin/email', 'POST', data(f)); f.reset(); toast('Email sent to ' + r.sent + ' person(s)'); }); return false; };
window.emailPat = id => { const s = $('#mto'); s.value = id; s.scrollIntoView({ behavior: 'smooth', block: 'center' }); s.focus(); };
window.confirmPat = id => act(() => api(`/admin/patients/${id}/confirmation`, 'POST'), 'Confirmation email sent');
window.msgPat = id => { const message = prompt('Message to the patient (sent by email):'); if (message) act(() => api(`/appointments/${id}/message`, 'POST', { message }), 'Message sent'); };
window.sendReport = f => {
  const d = data(f), file = f.file.files[0];
  const go = (fileData, fileName) => act(() => api('/reports', 'POST', { patient: d.patient, title: d.title, notes: d.notes, fileData, fileName }), 'Report sent to patient');
  if (file) { if (file.size > 3e6) { toast('File must be under 3 MB', true); return false; } const r = new FileReader(); r.onload = () => go(r.result, file.name); r.readAsDataURL(file); } else go();
  return false;
};
window.dlReport = async id => { try { const r = await api(`/reports/${id}/file`); const a = document.createElement('a'); a.href = r.fileData; a.download = r.fileName; a.click(); } catch (x) { toast(x.message, true); } };
window.callNext = async () => { try { const r = await api('/queue/next', 'POST', { date: today() }); toast(r.done ? 'No more patients waiting' : 'Called token #' + r.token); render(); } catch (x) { toast(x.message, true); } };
const shrink = file => new Promise(res => { const r = new FileReader(); r.onload = () => { const i = new Image(); i.onload = () => { const k = 240 / Math.min(i.width, i.height), c = document.createElement('canvas'), w = i.width * k, h = i.height * k; c.width = c.height = 240; c.getContext('2d').drawImage(i, (240 - w) / 2, (240 - h) / 2, w, h); res(c.toDataURL('image/jpeg', .8)); }; i.src = r.result; }; r.readAsDataURL(file); });
window.addDoc = f => { const d = data(f), file = f.photo.files[0]; delete d.photo; (async () => { if (file) d.photo = await shrink(file); act(() => api('/doctors', 'POST', d), 'Doctor added (default password Doctor@123)'); })(); return false; };
window.setPhoto = (id, inp) => { const f = inp.files[0]; if (f) act(async () => api('/doctors/' + id, 'PATCH', { photo: await shrink(f) }), 'Photo updated'); };
window.setFee = id => { const fee = prompt('Consultation fee (₹):'); if (fee) act(() => api('/doctors/' + id, 'PATCH', { fee: +fee }), 'Fee updated'); };
window.delMe = async () => { const password = prompt('This permanently deletes your account, appointments and reports. Type your password to confirm:'); if (!password) return; try { await api('/me', 'DELETE', { password }); toast('Your data has been deleted'); logout(); } catch (x) { toast(x.message, true); } };
window.delFb = id => confirm('Delete this feedback?') && act(() => api('/feedback/' + id, 'DELETE'), 'Feedback deleted');
window.sendFeedback = f => { act(() => api('/feedback', 'POST', data(f)), 'Thank you for your feedback!'); return false; };

function apptTable(list, role) {
  if (!list.length) return '<p class="small">No appointments yet. <a href="#/book">Book one</a>.</p>';
  return `<div class="wrap"><table><tr><th>${role === 'patient' ? 'Doctor' : 'Patient'}</th><th>Date and time</th><th>Reason</th><th>Status</th><th>Actions</th></tr>${list.map(a => {
    const open = ['pending', 'approved', 'serving'].includes(a.status);
    const btns = role === 'patient' ? (open ? `<button class="btn sm alt" onclick="resched('${a._id}')">Reschedule</button> <button class="btn sm red" onclick="cancelA('${a._id}')">Cancel</button>` : '')
      : (a.status === 'pending' ? `<button class="btn sm" onclick="setStatus('${a._id}','approved')">Approve</button> <button class="btn sm red" onclick="setStatus('${a._id}','rejected')">Reject</button>` : '') +
      (['approved', 'serving'].includes(a.status) ? ` <button class="btn sm" onclick="setStatus('${a._id}','completed')">Complete</button>` : '') + ` <button class="btn sm alt" onclick="addReport('${a._id}')">Add report</button> <button class="btn sm alt" onclick="msgPat('${a._id}')">Message</button>`;
    const rep = a.reports?.length ? `<br><span class="small">${a.reports.map(r => `<b>${e(r.title)}:</b> ${e(r.notes)}`).join('<br>')}</span>` : '';
    return `<tr><td>${role === 'patient' ? e(a.doctor?.name) + '<br><span class="small">' + e(a.doctor?.specialization) + '</span>' : e(a.name) + '<br><span class="small">' + e(a.phone) + '</span>' + (role === 'admin' ? '<br><span class="small">Dr: ' + e(a.doctor?.name || 'Doctor record unavailable') + '</span>' : '')}</td>
<td>${a.date}<br>${a.time}${a.token ? `<br><b>Token #${a.token}</b>` : ''}${a.ahead != null ? `<br><span class="small">${a.status === 'serving' ? 'Your turn!' : a.ahead + ' ahead · now serving #' + (a.serving || '–')}</span>` : ''}</td><td>${e(a.reason)}${rep}</td><td><span class="st ${a.status}">${a.status}</span></td><td>${btns}</td></tr>`;
  }).join('')}</table></div>`;
}

async function dashboard() {
  if (!user) { location.hash = '#/login'; return ''; }
  const list = await api('/appointments'), reps = user.role === 'patient' ? await api('/reports') : [];
  if (user.role === 'patient') {
    const tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || 'overview';
    const upc = list.filter(a => ['pending', 'approved', 'serving'].includes(a.status)).sort((x, y) => x.date.localeCompare(y.date) || x.time.localeCompare(y.time));
    const prev = list.filter(a => !['pending', 'approved', 'serving'].includes(a.status)), next = upc.find(a => a.date >= today());
    const tabs = [['overview', 'Overview'], ['token', 'My token'], ['appointments', 'Appointments'], ['reports', 'Reports'], ['profile', 'Profile'], ['feedback', 'Feedback'], ['emergency', 'Emergency help']];
    const nav = `<div class="row" style="margin:14px 0 6px">${tabs.map(([k, l]) => `<a class="btn sm ${tab === k ? '' : 'alt'}" href="#/dashboard?tab=${k}">${l}${k === 'reports' && reps.length ? ' (' + reps.length + ')' : ''}</a>`).join('')}</div>`;
    const tk = tokenCard(list) || '<div class="card"><b>My token</b><br><span class="small">No active token yet. You will receive one when your appointment is confirmed.</span></div>';
    const emerg = `<div class="card" style="border-left:6px solid var(--red);max-width:420px"><b>Emergency help, 24×7</b><br>Emergency: <b>${e(cfg.emergency)}</b><br>Ambulance: <b>${e(cfg.ambulance)}</b><br><span class="small">${e(cfg.address)}</span></div>`;
    const repHtml = reps.map(r => `<div class="card" style="margin-bottom:10px"><b>${e(r.title)}</b> <span class="small">· ${e(r.by)} · ${new Date(r.createdAt).toLocaleDateString()}</span><br>${e(r.notes)}${r.fileName ? `<br><button class="btn sm alt" onclick="dlReport('${r._id}')">Download ${e(r.fileName)}</button>` : ''}</div>`).join('') || '<p class="small">No reports yet. They will appear here when the hospital sends them.</p>';
    const privacyPoints = [
      ['Who we are', `${e(cfg.hospital)} operates this portal for appointments, queue tokens, and medical reports.`],
      ['What we collect', 'Your name, date of birth, gender, email, mobile number, address, appointment details, and reports or notes added by hospital staff. Passwords are stored in hashed form.'],
      ['How we use your data', 'We use your details to manage care, appointments, tokens, reports, and service messages. We do not sell your data or use it for advertising.'],
      ['Who can access it', 'Only hospital staff and doctors who need the information, plus service providers handling hosting, database, or email services on the hospital’s behalf.'],
      ['How long we keep it', 'We keep account data while your account is active and retain medical records as required by law. Deletion requests remove data unless the law requires a record to be kept.'],
      ['Your choices and rights', 'You can view your details, request a correction, withdraw consent, or request deletion. You can delete your account from Dashboard → Profile.'],
      ['Security', 'The site uses hashed passwords, role-based access, and secure connections to protect your information.'],
      ['Children', 'A parent or guardian should register and book on behalf of patients under 18.'],
      ['Contact and complaints', `${cfg.grievance ? 'Grievance officer: ' + e(cfg.grievance) + ' · ' : ''}${e(cfg.phone)}${cfg.email ? ' · ' + e(cfg.email) : ''} · ${e(cfg.address)}`],
      ['Policy updates', 'If the policy changes, the updated text and version will appear on the Privacy Policy page.']
    ];
    const privacyPanel = `<section class="dashboard-privacy"><div class="dashboard-privacy-heading"><span aria-hidden="true">🔒</span><div><h2>Privacy policy points</h2><p>How your information is collected, used, protected, and what choices you have.</p></div></div><div class="dashboard-privacy-grid">${privacyPoints.map(([title, detail]) => `<article class="dashboard-privacy-point"><h3>${title}</h3><p>${detail}</p></article>`).join('')}</div><a class="dashboard-privacy-link" href="#/privacy">Read the complete Privacy Policy</a></section>`;
    const body = {
      overview: `<div class="grid">${tk}<div class="card"><b>Next appointment</b><br>${next ? `${e(next.doctor?.name)}<br>${next.date} at ${next.time}<br><span class="st ${next.status}">${next.status}</span>` : '<span class="small">No appointments yet. <a href="#/book">Book an appointment</a></span>'}</div><div class="card"><div class="stat">${reps.length}</div>Medical reports</div><div class="card"><div class="stat">${list.length}</div>Total appointments</div></div><h2>Emergency help</h2><br>${emerg}${privacyPanel}`,
      token: `<div class="grid">${tk}</div>`,
      appointments: `<p><a class="btn" href="#/book">Book a new appointment</a></p><h2>Upcoming</h2>${apptTable(upc, 'patient')}<h2>Past</h2>${apptTable(prev, 'patient')}`,
      reports: `<h2>Medical reports</h2><br>${repHtml}`,
      profile: `<div class="card" style="max-width:480px"><b>${e(user.name)}</b><br>Patient ID: <span class="tag">${e(user.patientId)}</span><br><span class="small">${e(user.email)}<br>${e(user.phone)} · ${e(user.gender)} · DOB ${e(user.dob)}<br>${e(user.address)}</span></div><div class="card" style="max-width:480px;margin-top:14px"><b>Your data and privacy</b><br><span class="small">You agreed to our Privacy Policy when you registered. You can request deletion of your account and related data. <a href="#/privacy">Read the Privacy Policy</a></span><br><br><button class="btn sm red" onclick="delMe()">Delete my account and data</button></div>`,
      feedback: `<h2>Share your feedback</h2><form class="card" onsubmit="return sendFeedback(this)"><label>Rating<select name="rating"><option value="5">★★★★★ Excellent</option><option value="4">★★★★ Good</option><option value="3">★★★ Fair</option><option value="2">★★ Poor</option><option value="1">★ Very poor</option></select></label><label>Your experience<textarea name="message" rows="3" maxlength="400" required></textarea></label><button class="btn">Send feedback</button><span class="small">Only your first name will be shown on the site. Sending again replaces your previous feedback.</span></form>`,
      emergency: emerg
    }[tab] || '';
    return `<div class="dashboard-shell"><div class="dashboard-panel"><h1>Hello, ${e(user.name)}</h1>${nav}${body}</div></div>`;
  }
  if (user.role === 'doctor') {
    const td = today(), qd = list.filter(a => a.date === td && ['approved', 'serving'].includes(a.status)).sort((x, y) => x.token - y.token), sv = qd.find(a => a.status === 'serving');
    return `<div class="dashboard-shell"><div class="dashboard-panel"><h1>${e(user.name)}</h1><h2>Today's queue</h2><div class="card"><div class="small">Currently being served</div><div class="stat">${sv ? '#' + sv.token + ' · ' + e(sv.name) : '–'}</div><p>${qd.filter(a => a.status === 'approved').map(a => `<span class="tag">#${a.token} ${e(a.name)}</span>`).join(' ') || '<span class="small">No patients waiting.</span>'}</p><button class="btn" onclick="callNext()">Call next patient</button></div><h2>My appointments</h2>${apptTable(list, 'doctor')}</div></div>`;
  }
  const dashboardData = await api('/admin/dashboard-data');
  const st = dashboardData.stats || { patients: 0, doctors: 0, today: 0, pending: 0 };
  const pats = dashboardData.patients || [], an = dashboardData.analytics || { byDoc: [], byStatus: [] }, fbs = dashboardData.feedback || [];
  list.splice(0, list.length, ...(dashboardData.appointments || []));
  doctors.splice(0, doctors.length, ...(dashboardData.doctors || []));
  const byDoc = an.byDoc || [], byStatus = an.byStatus || [];
  const mx = Math.max(1, ...byDoc.map(x => Number(x.total) || 0));
  return `<div class="dashboard-shell"><div class="dashboard-panel"><h1>Admin dashboard</h1><div class="grid">${[['Registered patients', st.patients], ['Doctors', st.doctors], ["Appointments today", st.today], ['Pending requests', st.pending]].map(([l, n]) => `<div class="card"><div class="stat">${n}</div>${l}</div>`).join('')}</div>
<h2>Portal data from database</h2>
<h2 id="patients">Patients</h2><div class="wrap"><table><tr><th>Name</th><th>Patient ID</th><th>Email</th><th>Phone</th><th>Actions</th></tr>${pats.map(p => `<tr><td>${e(p.name)}</td><td>${e(p.patientId)}</td><td>${e(p.email)}</td><td>${e(p.phone)}</td><td><button class="btn sm alt" onclick="emailPat('${p.id}')">Email</button> <button class="btn sm alt" onclick="confirmPat('${p.id}')">Resend confirmation</button> <button class="btn sm red" onclick="delPat('${p.id}')">Delete</button></td></tr>`).join('') || '<tr><td colspan="5" class="small">No registered patients.</td></tr>'}</table></div>
<h2 id="appointments">Appointments</h2>${apptTable(list, 'admin')}
<h2 id="doctors">Doctors</h2><div class="wrap"><table><tr><th>Doctor</th><th>Specialization</th><th>Fee</th><th>Email</th><th>Actions</th></tr>${doctors.map(d => `<tr><td>${e(d.name)}</td><td>${e(d.specialization)}</td><td>${d.fee ? '₹' + d.fee : '–'}</td><td>${e(d.email)}</td><td><div class="row"><label class="btn sm alt" style="cursor:pointer">${d.photo ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" hidden onchange="setPhoto('${d._id}',this)"></label><button class="btn sm alt" onclick="setFee('${d._id}')">Set fee</button><button class="btn sm red" onclick="delDoc('${d._id}')">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="5" class="small">No doctors.</td></tr>'}</table></div>
<h2 id="manage-doctors">Manage doctors</h2>
<form class="doctor-entry-form" onsubmit="return addDoc(this)">
  <section class="doctor-entry-section">
    <h3>Professional details</h3>
    <div class="doctor-entry-grid">
      <label class="doctor-entry-field"><span>Doctor name <b>*</b></span><input name="name" placeholder="e.g. Dr. Anil Sharma" autocomplete="name" required></label>
      <label class="doctor-entry-field"><span>Specialization <b>*</b></span><input name="specialization" placeholder="e.g. Cardiologist" required></label>
      <label class="doctor-entry-field"><span>Qualification</span><input name="qualification" placeholder="e.g. MBBS, MD"></label>
      <label class="doctor-entry-field"><span>Experience</span><input name="experience" type="number" min="0" step="1" placeholder="Years"></label>
      <label class="doctor-entry-field"><span>Working days</span><input name="days" placeholder="e.g. Mon, Wed, Fri"></label>
      <label class="doctor-entry-field"><span>Clinic hours</span><input name="timings" placeholder="e.g. 10:00 – 14:00"></label>
      <label class="doctor-entry-field"><span>Consultation fee</span><div class="doctor-fee-input"><span>₹</span><input name="fee" type="number" min="0" step="1" placeholder="500" inputmode="numeric"></div></label>
    </div>
  </section>
  <section class="doctor-entry-section">
    <h3>Doctor account</h3>
    <div class="doctor-entry-grid doctor-account-grid">
      <label class="doctor-entry-field"><span>Login email <b>*</b></span><input name="email" type="email" placeholder="doctor@hospital.com" autocomplete="email" required></label>
      <label class="doctor-entry-field"><span>Initial password</span><input name="password" type="password" placeholder="Leave blank to use Doctor@123" autocomplete="new-password"><small>Doctors can change this after signing in.</small></label>
    </div>
  </section>
  <div class="doctor-entry-bottom">
    <label class="doctor-photo-field"><span class="doctor-photo-icon" aria-hidden="true">↑</span><span><b>Doctor photo</b><small>Optional · JPEG, PNG or WebP</small></span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
    <button class="btn doctor-submit" type="submit"><span aria-hidden="true">＋</span> Add doctor</button>
  </div>
</form>
<h2>Send email</h2><form class="admin-communication-form" onsubmit="return sendMail(this)">
  <div class="admin-form-intro"><span class="admin-form-icon" aria-hidden="true">✉</span><div><b>Compose a message</b><small>Send a service update to a patient, all patients, or all doctors.</small></div></div>
  <label class="admin-form-field"><span>Recipients <b>*</b></span><select name="to" id="mto" required><option value="" selected disabled>Select recipients</option><option value="all-patients">All patients</option><option value="all-doctors">All doctors</option>${pats.map(p => `<option value="${p.id}">${e(p.name)} (${e(p.patientId)})</option>`).join('')}</select></label>
  <label class="admin-form-field"><span>Subject <b>*</b></span><input name="subject" type="text" placeholder="Enter an email subject" maxlength="160" required></label>
  <label class="admin-form-field"><span>Message <b>*</b></span><textarea name="message" rows="5" maxlength="3000" placeholder="Write your message…" required></textarea><small>Keep medical details inside the patient portal. Email a notification or sign-in link instead.</small></label>
  <div class="admin-form-actions"><span class="admin-form-privacy">🔒 Message content is sent to the selected recipients.</span><button class="btn admin-form-submit" type="submit">Send email</button></div>
</form>
<h2>Send medical report</h2><form class="admin-communication-form" onsubmit="return sendReport(this)">
  <div class="admin-form-intro"><span class="admin-form-icon" aria-hidden="true">✚</span><div><b>Share a report securely</b><small>The report will appear in the selected patient’s dashboard.</small></div></div>
  <label class="admin-form-field"><span>Patient <b>*</b></span><select name="patient" required><option value="" selected disabled>Select a patient</option>${pats.map(p => `<option value="${p.id}">${e(p.name)} · ${e(p.patientId)}</option>`).join('')}</select></label>
  <label class="admin-form-field"><span>Report title <b>*</b></span><input name="title" type="text" placeholder="e.g. Blood test report" maxlength="160" required></label>
  <label class="admin-form-field"><span>Notes or prescription</span><textarea name="notes" rows="4" maxlength="3000" placeholder="Add an explanation or instructions for the patient…"></textarea></label>
  <label class="admin-upload-field"><span class="admin-upload-icon" aria-hidden="true">↑</span><span class="admin-upload-copy"><b>Attach a file <small>(optional)</small></b><small>PDF, JPEG, PNG or WebP · Maximum 3 MB</small></span><input type="file" name="file" accept=".pdf,image/jpeg,image/png,image/webp"></label>
  <div class="admin-form-actions"><span class="admin-form-privacy">🔒 Only this patient and authorized staff can access the report.</span><button class="btn admin-form-submit" type="submit">Send report to patient</button></div>
</form>
<h2 id="analytics">Analytics</h2><div class="card" style="max-width:none">${byDoc.map(x => { const d = doctors.find(z => z._id === x._id); return `<div style="margin:8px 0">${e(d?.name || 'Removed doctor')} <span class="small">· ${x.total} appointments, ${x.done} completed</span><div style="background:var(--mint);border:2px solid var(--ink);border-radius:30px;height:14px"><div style="width:${(Number(x.total) || 0) / mx * 100}%;background:var(--teal);height:100%;border-radius:30px"></div></div></div>`; }).join('') || '<span class="small">No data yet.</span>'}<p class="small">${byStatus.map(s => e(s._id) + ': ' + s.n).join(' · ')}</p></div>
<h2>Patient feedback</h2><div class="wrap"><table><tr><th>Name</th><th>Rating</th><th>Message</th><th></th></tr>${fbs.map(f => `<tr><td>${e(f.name)}</td><td>${'★'.repeat(f.rating)}</td><td>${e(f.message)}</td><td><button class="btn sm red" onclick="delFb('${f._id}')">Delete</button></td></tr>`).join('') || '<tr><td colspan="4" class="small">No feedback yet.</td></tr>'}</table></div></div></div>`;
}

async function render() {
  const key = (location.hash.slice(2).split('?')[0]) || 'home';
  try {
    if (token && !user) user = await api('/me').catch(() => (token = null, localStorage.removeItem('token'), null));
    [doctors, cfg, queue, fb] = await Promise.all([api('/doctors'), api('/config'), api('/queue/today'), api('/feedback')]); nav();
    $('footer').innerHTML = `<div class="fg"><div><h4>${e(cfg.hospital)}</h4>Care you can reach, when you need it.<br>OPD 9:00 AM – 6:00 PM, Mon – Sat</div><div><h4>Quick links</h4><a href="#/doctors">Doctors</a><br><a href="#/book">Book appointment</a><br><a href="#/register">Patient registration</a><br><a href="#/login">Log in</a><br><a href="#/privacy">Privacy Policy</a></div><div><h4>Contact</h4>Emergency: <b>${e(cfg.emergency)}</b><br>Ambulance: <b>${e(cfg.ambulance)}</b><br>${e(cfg.phone)}<br>${e(cfg.address)}${cfg.email ? '<br>' + e(cfg.email) : ''}</div></div><div class="copy">© ${new Date().getFullYear()} ${e(cfg.hospital)}. In an emergency, call ${e(cfg.emergency)}.</div>`;
    app.innerHTML = key === 'dashboard' ? await dashboard() : (pages[key] || pages.home)();
    document.body.classList.toggle('dashboard-page', key === 'dashboard');
    app.classList.remove('route-animate');
    void app.offsetWidth;
    app.classList.add('route-animate');
    const f = $('#f'); if (f && forms[key]) f.onsubmit = async ev => { ev.preventDefault(); try { await forms[key](data(f)); } catch (x) { toast(x.message === 'Wrong email/mobile number or password' ? 'Incorrect email or mobile number, or password. Please try again.' : x.message, true); } nav(); };
  } catch (x) { app.innerHTML = `<p>Could not load: ${e(x.message)}</p>`; }
}
addEventListener('hashchange', render); render();

// ---------- AI healthcare chatbot (rule-based, no API key needed) ----------
const SYM = [[['fever', 'cold', 'cough', 'headache', 'stomach', 'vomiting', 'weakness'], 'General Physician'], [['tooth', 'teeth', 'gum'], 'Dentist'], [['skin', 'rash', 'acne', 'hair'], 'Dermatologist'],
[['child', 'baby', 'kid'], 'Pediatrician'], [['eye', 'vision'], 'Ophthalmologist'], [['ear', 'throat', 'nose', 'sinus'], 'ENT Specialist'], [['heart', 'bp', 'pressure'], 'Cardiologist'],
[['bone', 'joint', 'knee', 'fracture', 'back'], 'Orthopedic Surgeon'], [['pregnancy', 'pregnant', 'periods'], 'Gynecologist'], [['stress', 'anxiety', 'sleep', 'depression'], 'Psychiatrist'],
[['lungs', 'asthma'], 'Pulmonologist'], [['migraine', 'nerve', 'memory'], 'Neurologist']];
function botReply(t) {
  t = t.toLowerCase(); const words = t.split(/\W+/), has = (...k) => k.some(x => t.includes(x)), w = (...k) => k.some(x => words.includes(x));
  const docsOf = sp => doctors.filter(d => d.specialization === sp).map(d => `${d.name} (${d.days}, ${d.timings})`).join('; ');
  if (has('chest pain', 'breathing', 'unconscious', 'bleeding', 'stroke', 'seizure', 'accident', 'सीने में दर्द')) return `This may be an emergency. Call ${cfg.emergency} or the ambulance on ${cfg.ambulance} right now, or come straight to our Emergency department.`;
  if (has('emergency', 'ambulance', 'एम्बुलेंस', 'इमरजेंसी')) return `Emergency: ${cfg.emergency}. Ambulance: ${cfg.ambulance}. Our emergency desk is open 24×7.`;
  const sp = [...new Set(doctors.map(d => d.specialization))].find(s => { const f = s.toLowerCase().split(' ')[0]; return f.length >= 5 && t.includes(f.slice(0, 6)); });
  if (sp) return `${sp}: ${docsOf(sp)}. You can book on the Book appointment page.`;
  const hit = SYM.find(([k]) => k.some(x => words.includes(x)));
  if (hit) return `For this, a ${hit[1]} can help: ${docsOf(hit[1]) || 'please check the Doctors page'}. I can't diagnose, so please see the doctor for advice.`;
  if (has('time', 'timing', 'open', 'hours', 'समय')) return 'OPD: 9:00 AM – 6:00 PM, Mon – Sat. Emergency: 24×7. Each doctor\'s own days and timings are on the Doctors page.';
  if (has('doctor', 'specialist', 'department', 'speciali', 'डॉक्टर')) return 'Our specializations: ' + [...new Set(doctors.map(d => d.specialization))].join(', ') + '. Ask me about any of them, for example "cardiologist".';
  if (has('book', 'appointment', 'अपॉइंटमेंट')) return 'To book: open Book appointment, enter your details, pick a doctor, date and time, then submit. You will get an email, and another one when the hospital approves it.';
  if (has('token', 'queue', 'number', 'turn')) return 'When the hospital approves your appointment you get a token number (1, 2, 3… in order of approval for that doctor and day). Your dashboard shows how many patients are ahead of you and which token is being served now.';
  if (has('password', 'forgot')) return 'On the Log in page click "Forgot password?". We email you a link that works for 1 hour.';
  if (has('fee', 'charge', 'cost', 'price')) return 'Consultation fees are shown on every doctor card on the Doctors page.';
  if (has('privacy', 'my data', 'delete my')) return 'Our Privacy Policy is linked in the footer. You can delete your account and data from Dashboard, then Profile.';
  if (has('cancel', 'reschedule')) return 'Log in, open your dashboard, and use Cancel or Reschedule next to the appointment.';
  if (has('register', 'sign up', 'account', 'patient id')) return 'Click Register, fill in your details and choose a password. Your Patient ID is created instantly and emailed to you.';
  if (has('report', 'lab', 'result')) return 'Medical reports appear in your dashboard under Medical reports as soon as the hospital sends them. Log in to view or download them.';
  if (w('hi', 'hello', 'hey', 'namaste')) return 'Hello! I can help with doctors, timings, booking and emergency numbers. What would you like to know?';
  return 'I can help with doctors and specializations, timings, booking, reports and emergency numbers. For medical advice, please consult a doctor.';
}
document.body.insertAdjacentHTML('beforeend', `<div id="care-widget">
  <section id="bot" role="dialog" aria-label="Ask Sanjeevani Care" aria-modal="false" hidden>
    <div class="bh"><div class="care-chat-title"><span class="care-chat-mark" aria-hidden="true">✦</span><span><b>Sanjeevani Care</b><small>Hospital assistant · Here to help</small></span></div><button id="bot-x" type="button" aria-label="Close assistant">×</button></div>
    <div id="bm" aria-live="polite"></div>
    <form id="bf"><input id="bi" placeholder="Ask about doctors, timings, booking…" autocomplete="off" aria-label="Your question"><button class="btn sm" type="submit">Send</button></form>
  </section>
  <button id="bot-btn" class="care-launcher" type="button" aria-controls="bot" aria-expanded="false"><span class="care-launcher-icon" aria-hidden="true">✦</span><span>Ask Sanjeevani Care</span><span class="care-live-dot" aria-hidden="true"></span></button>
</div>`);
const say = (t, me) => { const d = document.createElement('div'); d.className = me ? 'me' : 'bt'; d.textContent = t; $('#bm').append(d); $('#bm').scrollTop = 1e6; };
$('#bot-btn').onclick = () => { const opening = $('#bot').hidden; $('#bot').hidden = !opening; $('#bot-btn').setAttribute('aria-expanded', String(opening)); if (opening && !$('#bm').children.length) say('Hello! I am the Sanjeevani Hospital assistant. Ask me about doctors, timings, appointments or emergency numbers.'); if (opening) setTimeout(() => $('#bi').focus(), 50); };
$('#bot-x').onclick = () => { $('#bot').hidden = true; $('#bot-btn').setAttribute('aria-expanded', 'false'); $('#bot-btn').focus(); };
addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#bot').hidden) { $('#bot').hidden = true; $('#bot-btn').setAttribute('aria-expanded', 'false'); } });
$('#bf').onsubmit = ev => { ev.preventDefault(); const v = $('#bi').value.trim(); if (!v) return; say(v, true); $('#bi').value = ''; setTimeout(() => say(botReply(v)), 300); };

// ---------- Scroll-triggered reveal animation ----------
function revealOnScroll() {
  const items = [...document.querySelectorAll('.home-shell .home-hero, .home-shell .top-box, .home-shell .services-panel, .home-shell .feature-panel, .home-shell .review-panel, .home-shell .insure-panel, .home-shell .service-card, .home-shell .feature-card, .home-shell .review-card, .home-shell .experience-box, .home-shell .glass-panel, .home-shell .feature-image-wrap')];
  if (!items.length) return;

  const sectionOrder = [
    '.home-shell .home-hero',
    '.home-shell .top-box-grid',
    '.home-shell .services-panel',
    '.home-shell .feature-panel',
    '.home-shell .insure-panel',
    '.home-shell .experience-grid',
    '.home-shell .review-panel'
  ];

  const setReveal = (el, index) => {
    el.classList.add('reveal');
    const isMainSection = ['home-hero', 'services-panel', 'feature-panel', 'insure-panel', 'review-panel'].some(cls => el.classList.contains(cls));
    const isOddIndex = index % 2 !== 0;
    el.style.setProperty('--reveal-dir', isMainSection ? (isOddIndex ? '80px' : '-80px') : (index % 2 === 0 ? '-60px' : '60px'));
    el.style.setProperty('--reveal-delay', `${Math.min(index * 0.18, 1.5)}s`);
  };

  items.forEach((el, index) => setReveal(el, index));

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });

  items.forEach((el) => observer.observe(el));
}
revealOnScroll();
z.addEventListener('scroll', revealOnScroll);
