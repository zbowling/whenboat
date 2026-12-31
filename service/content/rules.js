"use strict";
var rules = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/lib/rules/index.ts
  var index_exports = {};
  __export(index_exports, {
    tripCheck: () => tripCheckRule
  });

  // src/lib/engine/time.ts
  var fmtCache = /* @__PURE__ */ new Map();
  function formatter(timeZone) {
    let f = fmtCache.get(timeZone);
    if (!f) {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric"
      });
      fmtCache.set(timeZone, f);
    }
    return f;
  }
  function localParts(ms, timeZone) {
    const out = {};
    for (const p of formatter(timeZone).formatToParts(new Date(ms))) {
      if (p.type !== "literal") out[p.type] = Number(p.value);
    }
    return {
      year: out.year,
      month: out.month,
      day: out.day,
      hour: out.hour % 24,
      minute: out.minute,
      second: out.second
    };
  }
  var pad2 = (n) => String(n).padStart(2, "0");
  function localDate(ms, timeZone) {
    const p = localParts(ms, timeZone);
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  }
  function daysBetween(a, b) {
    const ta = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)));
    const tb = Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1, Number(b.slice(8, 10)));
    return Math.round((tb - ta) / 864e5);
  }
  function isoWeekday(date) {
    const d = (/* @__PURE__ */ new Date(`${date}T00:00:00Z`)).getUTCDay();
    return d === 0 ? 7 : d;
  }
  function wallAsUtc(ms, timeZone) {
    const p = localParts(ms, timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  function zonedInstant(date, hour, minute, timeZone, second = 0) {
    const y = Number(date.slice(0, 4));
    const mo = Number(date.slice(5, 7));
    const d = Number(date.slice(8, 10));
    const wanted = Date.UTC(y, mo - 1, d, hour, minute, second);
    const DAY2 = 864e5;
    const before = wallAsUtc(wanted - DAY2, timeZone) - (wanted - DAY2);
    const after = wallAsUtc(wanted + DAY2, timeZone) - (wanted + DAY2);
    const early = wanted - before;
    const late = wanted - after;
    const earlyOk = wallAsUtc(early, timeZone) === wanted;
    const lateOk = wallAsUtc(late, timeZone) === wanted;
    if (earlyOk && lateOk) return Math.min(early, late);
    if (lateOk) return late;
    return early;
  }

  // src/lib/engine/parking.ts
  var MINUTE = 6e4;
  var DAY = 864e5;
  var COPY_MAX_MS = 14 * DAY;
  var CHECKED_MAX_DAYS = 90;
  var LIVE_MAX_MS = 20 * MINUTE;
  var LIVE_AHEAD_MS = 60 * MINUTE;
  var isOld = (source, now, fetchedAt, today) => now - fetchedAt > COPY_MAX_MS || daysBetween(source.checked, today) > CHECKED_MAX_DAYS;
  function ruleOn(lot, date, now, fetchedAt, today) {
    if (isOld(lot.source, now, fetchedAt, today)) return null;
    const rule = lot.rules.find((r) => r.from <= date && (!r.until || date < r.until));
    return rule && !rule.unknownOn.includes(date) ? rule : null;
  }
  var instantOn = (date, hm, timeZone) => zonedInstant(date, Number(hm.slice(0, 2)), Number(hm.slice(3, 5)), timeZone);
  var paidAhead = (rule, date, at, zone) => rule.paid.find((p) => p.days.includes(isoWeekday(date)) && at < instantOn(date, p.end, zone));
  function parkingCosts(doc, terminal, opts) {
    const lot = doc.lots.find((l) => l.terminal === terminal);
    if (!lot) return false;
    const date = localDate(opts.at, doc.timeZone);
    const rule = ruleOn(lot, date, opts.now, opts.fetchedAt, localDate(opts.now, doc.timeZone));
    return rule !== null && paidAhead(rule, date, opts.at, doc.timeZone) !== void 0;
  }

  // src/lib/engine/trip-check.ts
  var TRIP_CHECK_DELAY_MINUTES = 5;
  function tripCheckRule({ now, cancelled, stopped, parking }) {
    if (cancelled || stopped === "lastBoat") return { ask: false };
    const pay = !!parking && parkingCosts(parking.doc, parking.terminal, { ...parking, now });
    return {
      ask: true,
      afterMinutes: TRIP_CHECK_DELAY_MINUTES,
      title: "tripCheck.title",
      body: pay ? "tripCheck.payParking" : null
    };
  }
  return __toCommonJS(index_exports);
})();
