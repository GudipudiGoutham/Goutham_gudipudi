'use strict';
/** Meeting slot generation in the owner's timezone, plus .ics invites. */
const { DateTime } = require('luxon');
const config = require('../config');
const { availability, meetings } = require('../models');

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function activeMeetings() {
  return meetings.find((m) => m.status !== 'cancelled' && m.status !== 'declined');
}

/** All bookable slots for a calendar date (YYYY-MM-DD in owner's zone). Returns ISO UTC strings. */
function slotsForDate(dateStr) {
  const a = availability.get();
  if (!a.enabled) return [];
  const zone = config.timezone;
  const day = DateTime.fromISO(dateStr, { zone });
  if (!day.isValid) return [];
  const nowZ = DateTime.now().setZone(zone);
  if (day < nowZ.startOf('day') || day > nowZ.plus({ days: a.maxDaysAhead }).endOf('day')) return [];
  if ((a.blockedDates || []).includes(day.toISODate())) return [];

  const windows = a.days[DAY_KEYS[day.weekday - 1]] || [];
  const earliest = nowZ.plus({ hours: a.minNoticeHours });
  const booked = activeMeetings().map((m) => [DateTime.fromISO(m.start), DateTime.fromISO(m.end)]);
  const step = a.slotMinutes + a.bufferMinutes;
  const out = [];
  for (const w of windows) {
    const [sh, sm] = w.start.split(':').map(Number);
    const [eh, em] = w.end.split(':').map(Number);
    let cur = day.set({ hour: sh, minute: sm, second: 0, millisecond: 0 });
    const end = day.set({ hour: eh, minute: em, second: 0, millisecond: 0 });
    while (cur.plus({ minutes: a.slotMinutes }) <= end) {
      const sEnd = cur.plus({ minutes: a.slotMinutes });
      const clash = booked.some(([bs, be]) => cur < be.plus({ minutes: a.bufferMinutes }) && sEnd.plus({ minutes: a.bufferMinutes }) > bs);
      if (cur >= earliest && !clash) out.push(cur.toUTC().toISO());
      cur = cur.plus({ minutes: step });
    }
  }
  return out;
}

/** Next N days that have at least one open slot. */
function upcomingDays(limit = 14) {
  const a = availability.get();
  const out = [];
  let d = DateTime.now().setZone(config.timezone).startOf('day');
  for (let i = 0; i <= a.maxDaysAhead && out.length < limit; i++, d = d.plus({ days: 1 })) {
    const n = slotsForDate(d.toISODate()).length;
    if (n) out.push({ date: d.toISODate(), slots: n });
  }
  return out;
}

function isSlotOpen(startIso) {
  const start = DateTime.fromISO(startIso, { zone: 'utc' });
  if (!start.isValid) return false;
  const date = start.setZone(config.timezone).toISODate();
  return slotsForDate(date).includes(start.toUTC().toISO());
}

const icsDate = (iso) => DateTime.fromISO(iso, { zone: 'utc' }).toFormat("yyyyMMdd'T'HHmmss'Z'");
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

function buildIcs(meeting, { organizerName, organizerEmail, method = 'REQUEST' }) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Portfolio//Meeting Scheduler//EN', 'CALSCALE:GREGORIAN', `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${meeting.id}@portfolio`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(meeting.start)}`,
    `DTEND:${icsDate(meeting.end)}`,
    `SUMMARY:${icsEsc(`${meeting.topic} — ${organizerName} & ${meeting.name}`)}`,
    `DESCRIPTION:${icsEsc(`${meeting.notes || ''}${meeting.meetingLink ? `\nJoin: ${meeting.meetingLink}` : ''}`)}`,
    meeting.meetingLink ? `LOCATION:${icsEsc(meeting.meetingLink)}` : null,
    organizerEmail ? `ORGANIZER;CN=${icsEsc(organizerName)}:mailto:${organizerEmail}` : null,
    `ATTENDEE;CN=${icsEsc(meeting.name)};RSVP=TRUE:mailto:${meeting.email}`,
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return lines.join('\r\n');
}

function fmt(iso, zone) {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone || config.timezone).toFormat("ccc, d LLL yyyy 'at' h:mm a ZZZZ");
}

module.exports = { slotsForDate, upcomingDays, isSlotOpen, buildIcs, fmt, DAY_KEYS };
