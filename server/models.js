'use strict';
/**
 * Data model for the whole product. CONTENT_SECTIONS drive both the public API
 * and the schema-driven editors in the admin portal (served via /api/admin/schema).
 */
const db = require('./db');

const profile = db.doc('profile', {
  name: 'Your Name',
  title: 'Software Engineer',
  tagline: 'I build fast, reliable and delightful software.',
  about: '',
  location: '',
  email: '',
  phone: '',
  avatar: '',
  heroImage: '',
  resumeUrl: '',
  yearsExperience: '',
  availableForWork: true,
  socials: { github: '', linkedin: '', twitter: '', website: '' },
});

const settings = db.doc('settings', {
  siteTitle: 'Portfolio',
  accentColor: '#6d5dfc',
  metaDescription: 'Personal portfolio',
  showSections: {
    about: true, experience: true, education: true, skills: true,
    certifications: true, projects: true, meetings: true, contact: true,
  },
  notifications: {
    smsOnContact: true, emailOnContact: true, autoReplyContact: true,
    smsOnMeeting: true, emailOnMeeting: true,
    dailyDigest: true, digestTime: '07:30',
    meetingReminderMinutes: 30,
  },
  mike: {
    enabled: true,
    greeting: "Hi! I'm Mike, the AI assistant on this site. Ask me anything about skills, projects or experience — or I can help you book a meeting.",
    extraInstructions: '',
  },
});

// Admin-chosen meeting availability (owner's timezone).
const availability = db.doc('availability', {
  enabled: true,
  slotMinutes: 30,
  bufferMinutes: 10,
  minNoticeHours: 12,
  maxDaysAhead: 30,
  meetingLink: '',
  days: {
    mon: [{ start: '10:00', end: '13:00' }, { start: '14:00', end: '18:00' }],
    tue: [{ start: '10:00', end: '13:00' }, { start: '14:00', end: '18:00' }],
    wed: [{ start: '10:00', end: '13:00' }, { start: '14:00', end: '18:00' }],
    thu: [{ start: '10:00', end: '13:00' }, { start: '14:00', end: '18:00' }],
    fri: [{ start: '10:00', end: '13:00' }, { start: '14:00', end: '17:00' }],
    sat: [],
    sun: [],
  },
  blockedDates: [],
});

const F = (name, label, type = 'text', extra = {}) => ({ name, label, type, ...extra });

const CONTENT_SECTIONS = {
  experience: {
    label: 'Experience',
    sortBy: 'startDate',
    fields: [
      F('role', 'Role / Title', 'text', { required: true }),
      F('company', 'Company', 'text', { required: true }),
      F('companyUrl', 'Company website', 'url'),
      F('logo', 'Company logo', 'image'),
      F('location', 'Location'),
      F('employmentType', 'Employment type', 'select', { options: ['Full-time', 'Part-time', 'Internship', 'Contract', 'Freelance'] }),
      F('startDate', 'Start (YYYY-MM)', 'month', { required: true }),
      F('endDate', 'End (YYYY-MM)', 'month'),
      F('current', 'I currently work here', 'checkbox'),
      F('summary', 'Summary', 'textarea'),
      F('highlights', 'Key achievements (one per line)', 'list'),
      F('tech', 'Technologies (comma separated)', 'tags'),
    ],
  },
  education: {
    label: 'Education',
    sortBy: 'startDate',
    fields: [
      F('degree', 'Degree / Program', 'text', { required: true }),
      F('field', 'Field of study'),
      F('institution', 'Institution', 'text', { required: true }),
      F('logo', 'Institution logo', 'image'),
      F('location', 'Location'),
      F('startDate', 'Start (YYYY-MM)', 'month'),
      F('endDate', 'End (YYYY-MM)', 'month'),
      F('grade', 'Grade / GPA'),
      F('description', 'Description', 'textarea'),
      F('highlights', 'Highlights (one per line)', 'list'),
    ],
  },
  skills: {
    label: 'Skills',
    sortBy: 'order',
    fields: [
      F('name', 'Skill', 'text', { required: true }),
      F('category', 'Category', 'text', { placeholder: 'e.g. Languages, Frameworks, Cloud, Tools' }),
      F('level', 'Proficiency (0-100)', 'number', { min: 0, max: 100 }),
      F('icon', 'Icon image (optional)', 'image'),
      F('order', 'Display order', 'number'),
    ],
  },
  certifications: {
    label: 'Certifications',
    sortBy: 'issueDate',
    fields: [
      F('name', 'Certification', 'text', { required: true }),
      F('issuer', 'Issuer', 'text', { required: true }),
      F('image', 'Badge / certificate image', 'image'),
      F('issueDate', 'Issued (YYYY-MM)', 'month'),
      F('expiryDate', 'Expires (YYYY-MM)', 'month'),
      F('credentialId', 'Credential ID'),
      F('credentialUrl', 'Verification URL', 'url'),
    ],
  },
  projects: {
    label: 'Projects',
    sortBy: 'order',
    fields: [
      F('title', 'Project name', 'text', { required: true }),
      F('image', 'Cover image', 'image'),
      F('summary', 'One-line summary', 'text'),
      F('description', 'Description', 'textarea'),
      F('tech', 'Tech stack (comma separated)', 'tags'),
      F('category', 'Category', 'text', { placeholder: 'e.g. Web, AI/ML, Mobile' }),
      F('liveUrl', 'Live demo URL', 'url'),
      F('repoUrl', 'Source code URL', 'url'),
      F('featured', 'Featured project', 'checkbox'),
      F('order', 'Display order', 'number'),
    ],
  },
};

const content = Object.fromEntries(Object.keys(CONTENT_SECTIONS).map((k) => [k, db.collection(k)]));

const messages = db.collection('messages');   // contact-form inbox
const meetings = db.collection('meetings');   // booked meetings
const tasks = db.collection('tasks');         // daily planner
const chats = db.collection('chats');         // Mike conversation log
const notifications = db.collection('notifications'); // delivery log

/** Coerce posted values into the field types defined in the schema. */
function cleanRecord(section, body) {
  const def = CONTENT_SECTIONS[section];
  const out = {};
  for (const f of def.fields) {
    let v = body[f.name];
    switch (f.type) {
      case 'checkbox': v = v === true || v === 'true' || v === 'on'; break;
      case 'number': v = v === '' || v === undefined || v === null ? null : Number(v); if (Number.isNaN(v)) v = null; break;
      case 'list': v = Array.isArray(v) ? v : String(v || '').split('\n'); v = v.map((s) => String(s).trim()).filter(Boolean); break;
      case 'tags': v = Array.isArray(v) ? v : String(v || '').split(','); v = v.map((s) => String(s).trim()).filter(Boolean); break;
      default: v = v === undefined || v === null ? '' : String(v).trim().slice(0, 10000);
    }
    if (f.type === 'number' && v !== null && f.min !== undefined) v = Math.max(f.min, Math.min(f.max ?? v, v));
    if (f.required && (v === '' || v === null)) {
      const err = new Error(`${f.label} is required`);
      err.status = 400;
      throw err;
    }
    out[f.name] = v;
  }
  return out;
}

function sortSection(section, list) {
  const key = CONTENT_SECTIONS[section].sortBy;
  if (key === 'order') return list.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.createdAt.localeCompare(b.createdAt));
  // Dates: current roles first, then newest first.
  return list.sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || String(b[key] || '').localeCompare(String(a[key] || '')));
}

function publicPortfolio() {
  const s = settings.get();
  const out = {
    profile: profile.get(),
    settings: { siteTitle: s.siteTitle, accentColor: s.accentColor, metaDescription: s.metaDescription, showSections: s.showSections, mike: { enabled: s.mike.enabled, greeting: s.mike.greeting } },
    meetingsEnabled: availability.get().enabled,
  };
  for (const k of Object.keys(CONTENT_SECTIONS)) out[k] = sortSection(k, content[k].all());
  return out;
}

module.exports = {
  profile, settings, availability, content, messages, meetings, tasks, chats, notifications,
  CONTENT_SECTIONS, cleanRecord, sortSection, publicPortfolio,
};
