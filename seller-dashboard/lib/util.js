'use strict';

class ApiError extends Error {
  constructor(status, code, field) {
    super(code);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

const pragueFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

// All dates are stored as Czech local time, "YYYY-MM-DDTHH:MM", whatever the server's time zone is.
const now = () => pragueFormat.format(new Date()).replace(' ', 'T');
const today = () => now().slice(0, 10);

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isDateTime = (s) => /^.{10}T.{5}$/.test(s) && isDate(s.slice(0, 10)) && isTime(s.slice(11));
const isMonday = (s) => new Date(s.slice(0, 10) + 'T00:00:00Z').getUTCDay() === 1;

const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// The first Monday on or after the date.
const mondayFrom = (s) => {
  const day = new Date(s + 'T00:00:00Z').getUTCDay();
  return addDays(s, (8 - day) % 7);
};

// "  Jana Nováková " and "jana novakova" are the same name.
const normalize = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

module.exports = { ApiError, now, today, isDate, isTime, isDateTime, isMonday, addDays, mondayFrom, normalize };
