'use strict';
/** Phone notifications through Twilio's REST API (SMS or WhatsApp). */
const config = require('../config');

const configured = () => Boolean(config.twilio.sid && config.twilio.token && config.twilio.from && config.ownerPhone);

async function notifyOwner(body) {
  if (!configured()) {
    console.log(`[sms:skipped] Twilio not configured → "${body.slice(0, 80)}"`);
    return { ok: false, skipped: true };
  }
  const wa = config.twilio.whatsapp;
  const to = wa ? `whatsapp:${config.ownerPhone}` : config.ownerPhone;
  const from = wa ? `whatsapp:${config.twilio.from}` : config.twilio.from;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.twilio.sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${config.twilio.sid}:${config.twilio.token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 1500) }),
    });
    if (!res.ok) {
      const detail = await res.text();
      console.error('[sms:error]', res.status, detail.slice(0, 300));
      return { ok: false, error: `Twilio ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error('[sms:error]', err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = { notifyOwner, configured };
