const m = require('mongoose'); const S = m.Schema;
const User = m.model('User', new S({
  name: String, email: { type: String, unique: true, lowercase: true }, phone: String, dob: String,
  gender: String, address: String, password: String, role: { type: String, default: 'patient' },
  patientId: String, resetHash: String, resetExp: Number, consentAt: Date, consentVersion: String, doctor: { type: S.Types.ObjectId, ref: 'Doctor' }
}, { timestamps: true }));
const Doctor = m.model('Doctor', new S({
  name: String, specialization: String, qualification: String, experience: Number, days: String, timings: String, email: String, fee: Number, photo: String
}));
const Appointment = m.model('Appointment', new S({
  patient: { type: S.Types.ObjectId, ref: 'User' }, name: String, email: String, phone: String,
  doctor: { type: S.Types.ObjectId, ref: 'Doctor' }, date: String, time: String, reason: String,
  status: { type: String, default: 'pending' }, consentAt: Date, reminderSent: Boolean, token: Number,
  reports: [{ title: String, notes: String, at: { type: Date, default: Date.now } }]
}, { timestamps: true }));
const Report = m.model('Report', new S({
  patient: { type: S.Types.ObjectId, ref: 'User' }, title: String, notes: String, fileName: String, fileData: String, by: String
}, { timestamps: true }));
const Feedback = m.model('Feedback', new S({ user: { type: S.Types.ObjectId, ref: 'User' }, name: String, rating: Number, message: String }, { timestamps: true }));
module.exports = { User, Doctor, Appointment, Report, Feedback };
