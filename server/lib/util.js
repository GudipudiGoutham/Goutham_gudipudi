'use strict';
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { escapeHtml, isEmail, clip, asyncH };
