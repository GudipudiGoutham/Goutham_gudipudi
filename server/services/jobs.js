'use strict';
/** Automations: daily planner digest and meeting reminders. */
const cron = require('node-cron');
const { DateTime } = require('luxon');
const config = require('../config');
const { settings, tasks, meetings } = require('../models');
const notify = require('./notify');
const mailer = require('./mailer');
const { fmt } = require('./scheduling');
const { escapeHtml } = require('../lib/util');

function todaysAgenda(dateStr) {
  const zone = config.timezone;
  const date = dateStr || DateTime.now().setZone(zone).toISODate();
  const dayTasks = tasks.find((t) => t.date === date).sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99')));
  const dayMeetings = meetings
    .find((m) => ['confirmed', 'pending'].includes(m.status) && DateTime.fromISO(m.start).setZone(zone).toISODate() === date)
    .sort((a, b) => a.start.localeCompare(b.start));
  return { date, tasks: dayTasks, meetings: dayMeetings };
}

async function sendDailyDigest() {
  const { date, tasks: t, meetings: m } = todaysAgenda();
  const zone = config.timezone;
  const time = (iso) => DateTime.fromISO(iso).setZone(zone).toFormat('h:mm a');
  const open = t.filter((x) => !x.done);
  const smsText = [
    `Good morning! Plan for ${DateTime.fromISO(date).toFormat('ccc d LLL')}:`,
    m.length ? `Meetings (${m.length}): ${m.map((x) => `${time(x.start)} ${x.name}`).join('; ')}` : 'No meetings.',
    open.length ? `Tasks (${open.length}): ${open.slice(0, 6).map((x) => `${x.time ? x.time + ' ' : ''}${x.title}`).join('; ')}` : 'No open tasks.',
  ].join('\n');
  await notify.ownerSms('digest', smsText);
  const li = (arr, f) => (arr.length ? `<ul>${arr.map((x) => `<li>${f(x)}</li>`).join('')}</ul>` : '<p style="color:#8a8fa8">Nothing scheduled.</p>');
  await notify.ownerEmail('digest', {
    subject: `Your day — ${DateTime.fromISO(date).toFormat('cccc, d LLLL')}`,
    html: mailer.layout('Daily planner', `<h3>Meetings</h3>${li(m, (x) => `<b>${time(x.start)}</b> — ${escapeHtml(x.name)} · ${escapeHtml(x.topic)} (${x.status})`)}
      <h3>Tasks</h3>${li(open, (x) => `${x.time ? `<b>${escapeHtml(x.time)}</b> — ` : ''}${escapeHtml(x.title)} <span style="color:#8a8fa8">[${escapeHtml(x.priority || 'normal')}]</span>`)}
      <p><a href="${config.siteUrl}${config.adminPath}">Open admin portal →</a></p>`),
  });
}

async function meetingReminders() {
  const mins = settings.get().notifications.meetingReminderMinutes || 30;
  const now = DateTime.utc();
  for (const m of meetings.find((x) => x.status === 'confirmed' && !x.reminderSent)) {
    const start = DateTime.fromISO(m.start);
    const diff = start.diff(now, 'minutes').minutes;
    if (diff <= mins && diff > -5) {
      meetings.update(m.id, { reminderSent: true });
      await notify.ownerSms('reminder', `Reminder: meeting with ${m.name} (${m.topic}) at ${fmt(m.start)}.${m.meetingLink ? ' ' + m.meetingLink : ''}`);
      await notify.guestEmail('reminder', m.email, {
        subject: `Reminder: your meeting starts soon`,
        html: mailer.layout('Meeting reminder', `<p>Hi ${escapeHtml(m.name)},</p><p>Just a reminder that our meeting <b>${escapeHtml(m.topic)}</b> starts at <b>${escapeHtml(fmt(m.start, m.guestTimezone))}</b>.</p>${m.meetingLink ? `<p><a href="${escapeHtml(m.meetingLink)}">Join the meeting</a></p>` : ''}`),
      });
    }
  }
}

let lastDigestDate = null;
function start() {
  // Every minute: reminders + check whether it's time for the daily digest.
  cron.schedule('* * * * *', async () => {
    try {
      await meetingReminders();
      const n = settings.get().notifications;
      const nowZ = DateTime.now().setZone(config.timezone);
      if (n.dailyDigest && nowZ.toFormat('HH:mm') === (n.digestTime || '07:30') && lastDigestDate !== nowZ.toISODate()) {
        lastDigestDate = nowZ.toISODate();
        await sendDailyDigest();
      }
    } catch (err) {
      console.error('[jobs]', err.message);
    }
  }, { timezone: config.timezone });
  console.log(`[jobs] automations running (timezone ${config.timezone})`);
}

module.exports = { start, sendDailyDigest, todaysAgenda, meetingReminders };
