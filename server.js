require('dotenv').config();
const express = require('express'), mongoose = require('mongoose'), bcrypt = require('bcryptjs'),
  jwt = require('jsonwebtoken'), path = require('path'), crypto = require('crypto');
const { User, Doctor, Appointment, Report, Feedback } = require('./models'); const mail = require('./mailer');
const app = express(); app.use(express.json({ limit: '6mb' })); app.use(express.static(path.join(__dirname, 'public')));
const H = process.env.HOSPITAL_NAME || 'Sanjeevani Hospital', ADMIN = process.env.ADMIN_EMAIL || 'admin@sanjeevanihospital.com',
  SECRET = process.env.JWT_SECRET || 'change-me', URL = process.env.APP_URL || 'http://localhost:5000';
const wrap = f => (q, s, n) => f(q, s, n).catch(e => s.status(500).json({ error: e.message }));
const auth = (...roles) => async (q, s, n) => {
  try {
    q.user = await User.findById(jwt.verify((q.headers.authorization || '').replace('Bearer ', ''), SECRET).id);
    if (!q.user || (roles.length && !roles.includes(q.user.role))) throw 0; n();
  } catch { s.status(401).json({ error: 'Please log in with the right account' }); }
};
const optAuth = async (q, s, n) => {
  try { q.user = await User.findById(jwt.verify((q.headers.authorization || '').replace('Bearer ', ''), SECRET).id); } catch { }
  n();
};
const tok = u => jwt.sign({ id: u._id }, SECRET, { expiresIn: '7d' });
const pub = u => ({ id: u._id, name: u.name, email: u.email, phone: u.phone, dob: u.dob, gender: u.gender, address: u.address, role: u.role, patientId: u.patientId });
const POLICY = '1.0'; // bump when the privacy policy text changes
const okPhoto = p => /^data:image\/(jpeg|png|webp);base64,/.test(p || '') && p.length < 3e5;
const sha = x => crypto.createHash('sha256').update(x).digest('hex');
const when = a => `${a.date} at ${a.time}`;
const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

// ---------- Auth ----------
app.post('/api/auth/register', wrap(async (q, s) => {
  const { name, email, dob, gender, address, password } = q.body;
  const phone = String(q.body.phone || '').replace(/\D/g, '').slice(-10); // one patient per mobile number
  if (!name || !email || !password || password.length < 6) return s.status(400).json({ error: 'Name, email and a password of at least 6 characters are required' });
  if (await User.findOne({ email: email.toLowerCase() })) return s.status(400).json({ error: 'This email is already registered. Try logging in.' });
  if (!q.body.consent) return s.status(400).json({ error: 'Please accept the Privacy Policy to register' });
  if (phone.length !== 10) return s.status(400).json({ error: 'Enter a valid 10-digit mobile number' });
  if (await User.findOne({ role: 'patient', phone })) return s.status(400).json({ error: 'A patient is already registered with this mobile number' });
  const u = await User.create({ name, email, phone, dob, gender, address, consentAt: new Date(), consentVersion: POLICY, password: await bcrypt.hash(password, 10), patientId: 'HSP' + (Date.now() % 1e7) });
  mail(u.email, `Welcome to ${H} – Registration Successful`,
    `Dear ${u.name},\n\nWelcome to ${H}. Your registration is complete.\n\nPatient ID: ${u.patientId}\nRegistered email: ${u.email}\n\nLogin to your dashboard: ${URL}/#/login\n\n${H} – Emergency: ${process.env.EMERGENCY || '108'}`);
  mail(ADMIN, `New Patient Registration – ${H}`,
    `A new patient registered.\n\nName: ${u.name}\nPatient ID: ${u.patientId}\nDate/time: ${new Date().toLocaleString()}\nPhone: ${u.phone || '-'}\n\nAdmin dashboard: ${URL}/#/dashboard`);
  s.json({ token: tok(u), user: pub(u) });
}));
app.post('/api/auth/login', wrap(async (q, s) => {
  const identifier = (q.body.identifier || q.body.email || '').toString().trim();
  const phone = String(q.body.phone || '').replace(/\D/g, '');
  const u = await User.findOne(
    identifier.includes('@') ? { email: identifier.toLowerCase() }
      : phone ? { phone } : { email: identifier.toLowerCase() }
  );
  if (!u || !(await bcrypt.compare(q.body.password || '', u.password))) return s.status(400).json({ error: 'Wrong email/mobile number or password' });
  s.json({ token: tok(u), user: pub(u) });
}));
app.get('/api/me', auth(), (q, s) => s.json(pub(q.user)));

// ---------- Doctors ----------
app.get('/api/doctors', wrap(async (q, s) => s.json(await Doctor.find().sort('specialization name'))));
app.post('/api/doctors', auth('admin'), wrap(async (q, s) => {
  const { name, specialization, qualification, experience, days, timings, email, password, fee, photo } = q.body;
  if (!name || !specialization || !email) return s.status(400).json({ error: 'Name, specialization and email are required' });
  if (await User.findOne({ email: email.toLowerCase() })) return s.status(400).json({ error: 'A user with this email already exists' });
  const d = await Doctor.create({ name, specialization, qualification, experience, days, timings, email, fee: +fee || undefined, photo: okPhoto(photo) ? photo : undefined });
  await User.create({ name, email, role: 'doctor', doctor: d._id, password: await bcrypt.hash(password || 'Doctor@123', 10) });
  s.json(d);
}));
app.delete('/api/doctors/:id', auth('admin'), wrap(async (q, s) => {
  await Doctor.findByIdAndDelete(q.params.id); await User.deleteOne({ doctor: q.params.id }); s.json({ ok: true });
}));

// ---------- Appointments ----------
const popA = x => x.populate('doctor', 'name specialization email');
app.post('/api/appointments', optAuth, wrap(async (q, s) => {
  const b = q.body, d = await Doctor.findById(b.doctor);
  if (!d || !b.date || !b.time || !b.name || !b.email || !b.phone) return s.status(400).json({ error: 'Please fill in all required fields' });
  if (!b.consent) return s.status(400).json({ error: 'Please accept the Privacy Policy to book an appointment' });
  if (await Appointment.findOne({ doctor: d._id, date: b.date, time: b.time, status: { $in: ['pending', 'approved'] } }))
    return s.status(409).json({ error: 'That time slot is already booked. Please pick another.' });
  const a = await Appointment.create({ patient: q.user?.role === 'patient' ? q.user._id : undefined, name: b.name, email: b.email, phone: b.phone, doctor: d._id, date: b.date, time: b.time, reason: b.reason, consentAt: new Date() });
  mail(b.email, `Appointment request received – ${H}`, `Dear ${b.name},\n\nWe received your appointment request with ${d.name} (${d.specialization}) on ${when(a)}. You will get another email once it is approved.\n\n${H}`);
  mail(ADMIN, `New appointment booked – ${H}`, `${b.name} (${b.phone}) requested ${d.name} (${d.specialization}) on ${when(a)}.\nReason: ${b.reason || '-'}\n\nReview it: ${URL}/#/dashboard`);
  mail(d.email, `New appointment – ${H}`, `Dr. ${d.name}, a new appointment is waiting for approval: ${b.name} on ${when(a)}.\n\nOpen your dashboard: ${URL}/#/dashboard`);
  s.json(a);
}));
app.get('/api/appointments', auth(), wrap(async (q, s) => {
  const f = q.user.role === 'admin' ? {} : q.user.role === 'doctor' ? { doctor: q.user.doctor } : { patient: q.user._id };
  const list = (await popA(Appointment.find(f).sort('-date -time'))).map(x => x.toObject());
  // A populated doctor is null when an appointment references a deleted doctor.
  // Keep that appointment in the response, but skip queue calculations that need the doctor ID.
  for (const a of list) if (a.token && ['approved', 'serving'].includes(a.status) && a.doctor?._id) {
    const act = { doctor: a.doctor._id, date: a.date, status: { $in: ['approved', 'serving'] } };
    a.ahead = await Appointment.countDocuments({ ...act, token: { $lt: a.token } });
    a.serving = (await Appointment.findOne({ doctor: a.doctor._id, date: a.date, status: 'serving' }))?.token || null;
  }
  s.json(list);
}));
const mine = async (q, s) => {
  const a = await Appointment.findById(q.params.id).populate('doctor', 'name email');
  const ok = a && (q.user.role === 'admin' || String(a.patient) === String(q.user._id) || String(a.doctor?._id) === String(q.user.doctor));
  if (!ok) { s.status(404).json({ error: 'Appointment not found' }); return null; } return a;
};
app.patch('/api/appointments/:id/status', auth('admin', 'doctor'), wrap(async (q, s) => {
  const a = await mine(q, s); if (!a) return;
  if (!['approved', 'rejected', 'completed'].includes(q.body.status)) return s.status(400).json({ error: 'Invalid status' });
  a.status = q.body.status;
  if (a.status === 'approved' && !a.token) { // token = next number for this doctor on this date, in order of approval
    const last = await Appointment.findOne({ doctor: a.doctor._id, date: a.date, token: { $exists: true } }).sort('-token');
    a.token = (last?.token || 0) + 1;
  }
  await a.save();
  const msg = { approved: `Your appointment with ${a.doctor.name} on ${when(a)} is confirmed. Your token number is #${a.token}. Please arrive 15 minutes early and watch the live queue on our website.`, rejected: `Sorry, your appointment request with ${a.doctor.name} on ${when(a)} could not be accepted. Please book another slot.`, completed: `Your visit with ${a.doctor.name} on ${when(a)} is marked complete. Any reports will appear in your patient portal: ${URL}/#/dashboard` }[a.status];
  mail(a.email, `Appointment ${a.status} – ${H}`, `Dear ${a.name},\n\n${msg}\n\n${H}`); s.json(a);
}));
app.patch('/api/appointments/:id/cancel', auth('patient', 'admin'), wrap(async (q, s) => {
  const a = await mine(q, s); if (!a) return; a.status = 'cancelled'; await a.save();
  mail(a.email, `Appointment cancelled – ${H}`, `Your appointment on ${when(a)} has been cancelled.`);
  mail(ADMIN, `Appointment cancelled – ${H}`, `${a.name} cancelled the appointment on ${when(a)}.`);
  mail(a.doctor.email, `Appointment cancelled – ${H}`, `${a.name} cancelled the appointment on ${when(a)}.`); s.json(a);
}));
app.patch('/api/appointments/:id/reschedule', auth('patient', 'admin'), wrap(async (q, s) => {
  const a = await mine(q, s); if (!a) return; const { date, time } = q.body;
  if (!date || !time) return s.status(400).json({ error: 'Date and time required' });
  if (await Appointment.findOne({ _id: { $ne: a._id }, doctor: a.doctor._id, date, time, status: { $in: ['pending', 'approved'] } })) return s.status(409).json({ error: 'That slot is already booked' });
  a.date = date; a.time = time; a.status = 'pending'; a.reminderSent = false; a.token = undefined; await a.save();
  mail(a.email, `Appointment rescheduled – ${H}`, `Your appointment is now ${when(a)} and is awaiting approval.`);
  mail(a.doctor.email, `Appointment rescheduled – ${H}`, `${a.name}'s appointment moved to ${when(a)}.`); s.json(a);
}));

// ---------- Admin ----------
app.get('/api/admin/dashboard-data', auth('admin'), wrap(async (q, s) => {
  const today = todayStr();
  const [patients, doctors, appointments, feedback, patientCount, doctorCount, todayCount, pendingCount, byDoc, byStatus] = await Promise.all([
    User.find({ role: 'patient' }).sort('-createdAt').lean(),
    Doctor.find().sort('specialization name').lean(),
    popA(Appointment.find().sort('-date -time')),
    Feedback.find().sort('-createdAt').lean(),
    User.countDocuments({ role: 'patient' }),
    Doctor.countDocuments(),
    Appointment.countDocuments({ date: today }),
    Appointment.countDocuments({ status: 'pending' }),
    Appointment.aggregate([{ $group: { _id: '$doctor', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }, { $sort: { total: -1 } }]),
    Appointment.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
  ]);
  s.json({
    stats: { patients: patientCount, doctors: doctorCount, today: todayCount, pending: pendingCount },
    patients: patients.map(pub), doctors,
    appointments: appointments.map(a => a.toObject()),
    feedback, analytics: { byDoc, byStatus }
  });
}));
app.get('/api/admin/stats', auth('admin'), wrap(async (q, s) => {
  const today = todayStr();
  s.json({
    patients: await User.countDocuments({ role: 'patient' }), doctors: await Doctor.countDocuments(),
    today: await Appointment.countDocuments({ date: today }), pending: await Appointment.countDocuments({ status: 'pending' })
  });
}));
app.get('/api/admin/patients', auth('admin'), wrap(async (q, s) => s.json((await User.find({ role: 'patient' }).sort('-createdAt')).map(pub))));
app.delete('/api/admin/patients/:id', auth('admin'), wrap(async (q, s) => { await Report.deleteMany({ patient: q.params.id }); await Feedback.deleteMany({ user: q.params.id }); await User.deleteOne({ _id: q.params.id, role: 'patient' }); s.json({ ok: true }); }));

app.post('/api/admin/email', auth('admin'), wrap(async (q, s) => {
  const { to, subject, message } = q.body;
  if (!to || !subject || !message) return s.status(400).json({ error: 'Choose a recipient and write a subject and message' });
  let list = [];
  if (to === 'all-patients') list = await User.find({ role: 'patient' });
  else if (to === 'all-doctors') list = await User.find({ role: 'doctor' });
  else {
    const recipient = String(to).trim().toLowerCase();
    const u = await User.findOne({ $or: [{ _id: to }, { email: recipient }] });
    if (!u) return s.status(404).json({ error: 'Selected patient not found for that email or ID' });
    list = [u];
  }
  for (const u of list) await mail(u.email, subject, `Dear ${u.name},\n\n${message}\n\n${H}`);
  s.json({ sent: list.length });
}));

app.post('/api/admin/patient-email/:id', auth('admin'), wrap(async (q, s) => {
  const u = await User.findOne({ _id: q.params.id, role: 'patient' });
  if (!u) return s.status(404).json({ error: 'Patient not found' });
  await mail(u.email, `Message from ${H}`, `Dear ${u.name},\n\nThis is a direct email from ${H}.\n\n${H}`);
  s.json({ ok: true, email: u.email });
}));

// ---------- Password reset, feedback, doctor edit, analytics ----------
app.post('/api/auth/forgot', wrap(async (q, s) => {
  const u = await User.findOne({ email: (q.body.email || '').toLowerCase() });
  if (u) {
    const t = crypto.randomBytes(24).toString('hex'); u.resetHash = sha(t); u.resetExp = Date.now() + 36e5; await u.save();
    mail(u.email, `Reset your password – ${H}`, `Dear ${u.name},\n\nUse this link within 1 hour to set a new password:\n${URL}/#/reset?email=${encodeURIComponent(u.email)}&token=${t}\n\nIf you did not ask for this, ignore this email.\n\n${H}`);
  }
  s.json({ ok: true }); // same answer whether or not the email exists
}));
app.post('/api/auth/reset', wrap(async (q, s) => {
  const { email, token, password } = q.body, u = await User.findOne({ email: (email || '').toLowerCase() });
  if (!u || !u.resetHash || u.resetExp < Date.now() || u.resetHash !== sha(token || '') || !password || password.length < 6)
    return s.status(400).json({ error: 'This reset link is invalid or expired, or the password is too short (min 6 characters)' });
  u.password = await bcrypt.hash(password, 10); u.resetHash = undefined; u.resetExp = undefined; await u.save(); s.json({ ok: true });
}));
app.patch('/api/doctors/:id', auth('admin'), wrap(async (q, s) => {
  const u = {};
  if (q.body.fee != null) u.fee = Math.max(0, +q.body.fee || 0);
  if (q.body.photo) { if (!okPhoto(q.body.photo)) return s.status(400).json({ error: 'Photo must be a small JPEG, PNG or WebP image' }); u.photo = q.body.photo; }
  await Doctor.findByIdAndUpdate(q.params.id, u); s.json({ ok: true });
}));
app.get('/api/feedback', wrap(async (q, s) => s.json(await Feedback.find().sort('-createdAt').limit(6).select('name rating message'))));
app.post('/api/feedback', auth('patient'), wrap(async (q, s) => {
  const message = (q.body.message || '').trim().slice(0, 400), rating = Math.min(5, Math.max(1, +q.body.rating || 5));
  if (!message) return s.status(400).json({ error: 'Please write a short message' });
  await Feedback.findOneAndUpdate({ user: q.user._id }, { user: q.user._id, name: q.user.name.split(' ')[0], rating, message }, { upsert: true });
  s.json({ ok: true });
}));
app.get('/api/admin/feedback', auth('admin'), wrap(async (q, s) => s.json(await Feedback.find().sort('-createdAt'))));
app.delete('/api/feedback/:id', auth('admin'), wrap(async (q, s) => { await Feedback.findByIdAndDelete(q.params.id); s.json({ ok: true }); }));
app.get('/api/admin/analytics', auth('admin'), wrap(async (q, s) => s.json({
  byDoc: await Appointment.aggregate([{ $group: { _id: '$doctor', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }, { $sort: { total: -1 } }]),
  byStatus: await Appointment.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
})));

// ---------- Patient deletes own data ----------
app.delete('/api/me', auth('patient'), wrap(async (q, s) => {
  if (!(await bcrypt.compare(q.body.password || '', q.user.password))) return s.status(400).json({ error: 'Wrong password' });
  const id = q.user._id;
  await Promise.all([Report.deleteMany({ patient: id }), Feedback.deleteMany({ user: id }), Appointment.deleteMany({ patient: id }), User.deleteOne({ _id: id })]);
  mail(q.user.email, `Your data has been deleted – ${H}`, `Dear ${q.user.name},\n\nAs you asked, your account, appointments, reports and feedback have been deleted from the ${H} website.\n\n${H}`);
  s.json({ ok: true });
}));

// ---------- Token & queue ----------
app.get('/api/queue/today', wrap(async (q, s) => {
  const out = {};
  for (const a of await Appointment.find({ date: todayStr(), status: { $in: ['approved', 'serving'] } }).select('doctor token status')) {
    const k = String(a.doctor); out[k] = out[k] || { serving: null, waiting: 0 };
    if (a.status === 'serving') out[k].serving = a.token; else out[k].waiting++;
  }
  s.json(out);
}));
app.post('/api/queue/next', auth('doctor'), wrap(async (q, s) => {
  const f = { doctor: q.user.doctor, date: q.body.date || todayStr() };
  await Appointment.updateMany({ ...f, status: 'serving' }, { status: 'completed' });
  const n = await Appointment.findOne({ ...f, status: 'approved', token: { $exists: true } }).sort('token');
  if (!n) return s.json({ done: true });
  n.status = 'serving'; await n.save();
  mail(n.email, `It's your turn – ${H}`, `Dear ${n.name},\n\nToken #${n.token}: the doctor is ready to see you now. Please go to the consultation room.\n\n${H}`);
  s.json({ token: n.token });
}));

// ---------- Reports, messages, config ----------
app.get('/api/config', (q, s) => s.json({ hospital: H, emergency: process.env.EMERGENCY_NUMBER || '112', ambulance: process.env.AMBULANCE_NUMBER || '108', phone: process.env.HOSPITAL_PHONE || '+91 98993 65230', email: process.env.HOSPITAL_EMAIL || '', address: process.env.HOSPITAL_ADDRESS || 'Gurgaon Road, Near Radha Krishan Mandir, Opposite Corporation Bank, Badshahpur, Sector 66, Gurugram, Haryana 122101 / 122018', grievance: process.env.GRIEVANCE_OFFICER || '' }));
async function makeReport(q, s, patientId, b) {
  const p = await User.findOne({ _id: patientId, role: 'patient' });
  if (!p || !b.title) return s.status(400).json({ error: 'Choose a patient and add a report title' });
  if ((b.fileData || '').length > 4.2e6) return s.status(400).json({ error: 'File is too large (max 3 MB)' });
  await Report.create({ patient: p._id, title: b.title, notes: b.notes, fileName: b.fileName, fileData: b.fileData, by: q.user.role === 'doctor' ? q.user.name : 'Hospital' });
  mail(p.email, `New medical report available – ${H}`, `Dear ${p.name},\n\nA new report ("${b.title}") has been added to your record. For your privacy, please log in to view it: ${URL}/#/dashboard\n\n${H}`);
  s.json({ ok: true });
}
app.post('/api/reports', auth('admin'), wrap(async (q, s) => makeReport(q, s, q.body.patient, q.body)));
app.post('/api/appointments/:id/report', auth('admin', 'doctor'), wrap(async (q, s) => {
  const a = await mine(q, s); if (!a) return;
  if (!a.patient) return s.status(400).json({ error: 'This was a guest booking, so there is no patient account to attach a report to' });
  await makeReport(q, s, a.patient, q.body);
}));
app.get('/api/reports', auth('patient'), wrap(async (q, s) => s.json(await Report.find({ patient: q.user._id }).select('-fileData').sort('-createdAt'))));
app.get('/api/reports/:id/file', auth('patient', 'admin'), wrap(async (q, s) => {
  const r = await Report.findById(q.params.id);
  if (!r || !r.fileData || (q.user.role === 'patient' && String(r.patient) !== String(q.user._id))) return s.status(404).json({ error: 'File not found' });
  s.json({ fileName: r.fileName, fileData: r.fileData });
}));
app.post('/api/appointments/:id/message', auth('admin', 'doctor'), wrap(async (q, s) => {
  const a = await mine(q, s); if (!a) return;
  if (!q.body.message) return s.status(400).json({ error: 'Write a message first' });
  await mail(a.email, `Message from ${q.user.role === 'doctor' ? q.user.name : H}`, `Dear ${a.name},\n\n${q.body.message}\n\n${a.doctor.name} – ${H}\nRegarding your appointment on ${when(a)}`);
  s.json({ ok: true });
}));
app.post('/api/admin/patients/:id/confirmation', auth('admin'), wrap(async (q, s) => {
  const u = await User.findOne({ _id: q.params.id, role: 'patient' }); if (!u) return s.status(404).json({ error: 'Patient not found' });
  await mail(u.email, `Welcome to ${H} – Registration Successful`, `Dear ${u.name},\n\nYour registration at ${H} is confirmed.\n\nPatient ID: ${u.patientId}\nRegistered email: ${u.email}\n\nLogin: ${URL}/#/login\n\n${H}`);
  s.json({ ok: true });
}));

// ---------- Reminders: 24h before approved appointments ----------
setInterval(wrap(async () => {
  const list = await popA(Appointment.find({ status: 'approved', reminderSent: { $ne: true } }));
  for (const a of list) {
    const diff = new Date(`${a.date}T${a.time}:00`) - Date.now();
    if (diff > 0 && diff <= 864e5) {
      await mail(a.email, `Appointment reminder – ${H}`, `Reminder: you have an appointment with ${a.doctor.name} on ${when(a)}.`);
      a.reminderSent = true; await a.save();
    }
  }
}), 36e5);

// ---------- Seed ----------
const DOCS = [
  ['Dr. Anil Sharma', 'Cardiologist', 'MBBS, MD, DM (Cardiology)', 18, 'Mon, Wed, Fri', '10:00 – 14:00'],
  ['Dr. Priya Mehta', 'Dentist', 'BDS, MDS (Orthodontics)', 9, 'Mon – Sat', '09:00 – 17:00'],
  ['Dr. Rakesh Gupta', 'Neurologist', 'MBBS, MD, DM (Neurology)', 15, 'Tue, Thu', '11:00 – 15:00'],
  ['Dr. Sunita Verma', 'Gynecologist', 'MBBS, MS (Obstetrics & Gynaecology)', 14, 'Mon – Fri', '10:00 – 16:00'],
  ['Dr. Vikram Singh', 'Orthopedic Surgeon', 'MBBS, MS (Orthopaedics)', 12, 'Tue, Thu, Sat', '09:00 – 13:00'],
  ['Dr. Neha Kapoor', 'Pediatrician', 'MBBS, MD (Paediatrics)', 10, 'Mon – Sat', '10:00 – 18:00'],
  ['Dr. Arjun Malhotra', 'Dermatologist', 'MBBS, MD (Dermatology)', 8, 'Wed, Fri, Sat', '12:00 – 17:00'],
  ['Dr. Kavita Rao', 'General Physician', 'MBBS, MD (General Medicine)', 11, 'Mon – Sat', '09:00 – 17:00'],
  ['Dr. Sameer Khan', 'ENT Specialist', 'MBBS, MS (ENT)', 13, 'Mon, Wed, Fri', '10:00 – 14:00'],
  ['Dr. Isha Bansal', 'Ophthalmologist', 'MBBS, MS (Ophthalmology)', 7, 'Tue, Thu, Sat', '10:00 – 16:00'],
  ['Dr. Manoj Tiwari', 'Psychiatrist', 'MBBS, MD (Psychiatry)', 16, 'Mon, Thu', '14:00 – 18:00'],
  ['Dr. Rhea Joshi', 'Pulmonologist', 'MBBS, MD (Pulmonary Medicine)', 9, 'Tue, Fri', '09:00 – 13:00']
];
const FEES = { Cardiologist: 800, Dentist: 400, Neurologist: 900, Gynecologist: 700, 'Orthopedic Surgeon': 800, Pediatrician: 500, Dermatologist: 600, 'General Physician': 300, 'ENT Specialist': 500, Ophthalmologist: 500, Psychiatrist: 800, Pulmonologist: 700 };
async function seed() {
  if (!(await User.findOne({ role: 'admin' })))
    await User.create({ name: 'Hospital Admin', email: ADMIN, role: 'admin', password: await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@123', 10) });
  if (!(await Doctor.countDocuments())) {
    for (const [name, specialization, qualification, experience, days, timings] of DOCS) {
      const email = name.toLowerCase().replace(/dr\. /, '').replace(/ /g, '.') + '@sanjeevanihospital.com';
      const d = await Doctor.create({ name, specialization, qualification, experience, days, timings, email, fee: FEES[specialization] || 500 });
      await User.create({ name, email, role: 'doctor', doctor: d._id, password: await bcrypt.hash('Doctor@123', 10) });
    }
    console.log('Seeded sample doctors (login: <firstname>.<lastname>@sanjeevanihospital.com / Doctor@123)');
  }
}
if (!process.env.MONGO_URI || process.env.MONGO_URI.startsWith('PASTE')) { console.error('Set MONGO_URI in .env first (see .env.example)'); process.exit(1); }
mongoose.connect(process.env.MONGO_URI).then(async () => {
  await seed(); for (const d of await Doctor.find({ fee: { $exists: false } })) { d.fee = FEES[d.specialization] || 500; await d.save(); } const P = process.env.PORT || 5000; app.listen(P, () => console.log(`${H} running at http://localhost:${P}`));
}).catch(e => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
