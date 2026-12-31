// l10n/cases.json: the engine's text in each language (docs/localization.md,
// docs/domain/leave-time.md "Text").
//
// Hand-written, like everything build.mjs emits: each expectation below was
// put together by reading the templates in strings/<lang>.json and filling
// them in by hand. Nothing here is computed by a WhenBoat implementation.
//
// The cases reuse inputs the English fixtures already pin (a scenario, a
// reminder case, a live case, a pace case) and add `lang`. Only the text
// differs: the times, sailings and states are the English case's own, so a
// client runs the English case's input with `lang` and compares the text.
// The English expectations stay where they are, byte for byte.

// The language input: a BCP 47 tag the catalog has (strings/<lang>.json).
// Anything else is English (the apps match the rider's preferred languages
// first: docs/localization.md "Choosing the language").
const LANGUAGES = ["en", "es", "zh-Hant", "zh-Hans", "tl", "vi"];

// Every answer field the English scenario pins as text, in one clock.
// footnote: the shown text of each segment (null where the client renders it,
// like the operator line) and its spoken form. row: the first row's words.
const answers = [
  {
    id: "es-leave-in-minutes-h12",
    scenario: "evening-12-min",
    lang: "es",
    clock: "h12",
    note: "The hour article: las 5:00. Shown times drop the day period; spoken ones say it (p. m.), and the sentence after p. m. gets no second period.",
    expect: {
      text: {
        headline: "Sal de aquí en 12 min",
        detail: "Sal de work a más tardar a las 5:00 · inicio de viaje a las 5:20",
        next: "Otra opción: sal a las 5:45",
        notes: [],
        zoneNote: null,
      },
      spoken:
        "Sal de aquí en 12 minutos. Sal de work a más tardar a las 5:00 p. m. para el ferry de las 5:20 p. m. Otra opción: sal a las 5:45 p. m.",
      footnote: {
        text: ["A pie 15 min + 5 min de margen", null],
        spoken: ["A pie 15 minutos, más 5 minutos de margen", null],
      },
      row: {
        status: "sal a las 5:00",
        spoken: "sal a más tardar a las 5:00 p. m.",
        arrival: "llegada 5:45",
        arrivalSpoken: "llegada a las 5:45 p. m.",
      },
    },
  },
  {
    id: "zh-Hant-leave-in-minutes-h24",
    scenario: "evening-12-min",
    lang: "zh-Hant",
    clock: "h24",
    note: "No spaces inside a Chinese sentence except around numbers; sentences end with 。.",
    expect: {
      text: {
        headline: "12 分鐘後從這裡出發",
        detail: "17:00 前從work出發 · 17:20 的渡輪",
        next: "下一個選擇：17:45 前出發",
        notes: [],
        zoneNote: null,
      },
      spoken: "12 分鐘後從這裡出發。17:00 前從work出發，搭乘17:20 的渡輪。下一個選擇：17:45 前出發。",
      footnote: { text: ["步行 15 分鐘 + 5 分鐘緩衝", null], spoken: ["步行 15 分鐘，再加 5 分鐘緩衝", null] },
      row: { status: "17:00 出發", spoken: "17:00 前出發", arrival: "17:45 抵達", arrivalSpoken: "17:45 抵達" },
    },
  },
  {
    id: "zh-Hans-leave-in-minutes-h12",
    scenario: "evening-12-min",
    lang: "zh-Hans",
    clock: "h12",
    note: "The day period comes before the time: 下午5:00.",
    expect: {
      text: {
        headline: "12 分钟后从这里出发",
        detail: "5:00 前从work出发 · 5:20 的渡轮",
        next: "下一个选择：5:45 前出发",
        notes: [],
        zoneNote: null,
      },
      spoken: "12 分钟后从这里出发。下午5:00 前从work出发，搭乘下午5:20 的渡轮。下一个选择：下午5:45 前出发。",
      footnote: { text: ["步行 15 分钟 + 5 分钟缓冲", null], spoken: ["步行 15 分钟，再加 5 分钟缓冲", null] },
      row: { status: "5:00 出发", spoken: "下午5:00 前出发", arrival: "5:45 抵达", arrivalSpoken: "下午5:45 抵达" },
    },
  },
  {
    id: "vi-zone-note-h12",
    scenario: "device-in-another-time-zone",
    lang: "vi",
    clock: "h12",
    note: "The zone's name comes from the catalog (zone.America/Los_Angeles), never the platform's.",
    expect: {
      text: {
        headline: "Đi từ đây sau 12 phút",
        detail: "Rời work trước 5:00 · chuyến phà 5:20",
        next: "Lựa chọn tiếp theo: đi trước 5:45",
        notes: [],
        zoneNote: "Giờ theo giờ Thái Bình Dương",
      },
    },
  },
  {
    id: "tl-hours-away-h12",
    scenario: "hours-away",
    lang: "tl",
    clock: "h12",
    expect: {
      text: {
        headline: "Umalis dito sa loob ng 1 oras 15 min",
        detail: "Umalis sa work bago mag-4:15 · 4:35 na ferry",
        next: "Susunod na opsyon: umalis bago mag-5:00",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-leave-at-h12",
    scenario: "far-away-absolute",
    lang: "es",
    clock: "h12",
    expect: {
      text: {
        headline: "Sal a las 6:50",
        detail: "Sal a más tardar a las 6:50 · inicio de viaje a las 7:10",
        next: "Otra opción: sal a las 8:20",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "zh-Hans-leave-at-h24",
    scenario: "far-away-absolute",
    lang: "zh-Hans",
    clock: "h24",
    expect: {
      text: {
        headline: "06:50 出发",
        detail: "06:50 前出发 · 07:10 的渡轮",
        next: "下一个选择：08:20 前出发",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-cancelled-note-h24",
    scenario: "evening-cancelled-selects-next",
    lang: "es",
    clock: "h24",
    expect: {
      text: {
        headline: "Sal de aquí en 57 min",
        detail: "Sal de work a más tardar a las 17:45 · inicio de viaje a las 18:05",
        next: "Otra opción: sal a las 18:40",
        notes: ["Se canceló el ferry de las 17:20"],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-skipped-stop-h12",
    scenario: "skipped-stop",
    lang: "es",
    clock: "h12",
    note: "The ferry label (inicio de viaje a las …) can't be a sentence's subject, and a boat that skips the stop starts no trip, so the note names it as the subject: ferry.timeSubject (El ferry de las …).",
    expect: {
      text: {
        headline: "Sal de aquí en 57 min",
        detail: "Sal de work a más tardar a las 5:45 · inicio de viaje a las 6:05",
        next: "Otra opción: sal a las 6:40",
        notes: ["El ferry de las 5:20 no para aquí"],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-next-tomorrow-h12",
    scenario: "no-more-boats-today",
    lang: "es",
    clock: "h12",
    note: "The Next: line names another day, so its times carry the day period even when shown.",
    expect: {
      text: {
        headline: "No hay más barcos hoy",
        detail: "Siguiente: inicio de viaje mañana a las 7:10 a. m. · sal a más tardar a las 6:50 a. m.",
        next: "El último barco de hoy salió a las 8:10",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "zh-Hant-next-weekday-h12",
    scenario: "weekend-no-service",
    lang: "zh-Hant",
    clock: "h12",
    expect: {
      text: {
        headline: "今天沒有船班",
        detail: "下一班：週一上午7:00 的渡輪 · 上午6:40 前出發",
        next: null,
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "tl-expired-date",
    scenario: "expired-coverage",
    lang: "tl",
    clock: "h12",
    expect: {
      text: {
        headline: "Luma na ang iskedyul",
        detail: "Natapos ang beripikadong iskedyul noong Lin, Dis 6",
        next: "Tingnan sa operator ang kasalukuyang oras",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-too-far-walk",
    scenario: "too-far-walk",
    lang: "es",
    clock: "h12",
    note: "No leave time: the boat's countdown, and the footnote says why.",
    expect: {
      text: {
        headline: "Sale en 43 min",
        detail: "inicio de viaje a las 9:05 · llegada 9:30",
        next: "Luego: inicio de viaje a las 10:35 · llegada 11:00",
        notes: [],
        zoneNote: null,
      },
      footnote: {
        text: ["Demasiado lejos para ir a pie desde aquí", null, "© colaboradores de OpenStreetMap"],
        spoken: ["Demasiado lejos para ir a pie desde aquí", null, "Copyright, colaboradores de OpenStreetMap"],
      },
      row: {
        status: "llegada 9:30",
        spoken: "llegada a las 9:30 p. m.",
        arrival: null,
        arrivalSpoken: null,
      },
    },
  },
  {
    id: "es-untimed-h12",
    scenario: "untimed-22-min",
    lang: "es",
    clock: "h12",
    note: "No time to the terminal: a countdown to the boat, and rows with the arrival only.",
    expect: {
      text: {
        headline: "Sale en 22 min",
        detail: "inicio de viaje a las 5:20 · llegada 5:45",
        next: "Luego: inicio de viaje a las 6:05 · llegada 6:30",
        notes: [],
        zoneNote: null,
      },
      footnote: { text: ["Falta tu tiempo a la terminal", null], spoken: ["Falta tu tiempo a la terminal", null] },
      row: { status: "llegada 5:45", spoken: "llegada a las 5:45 p. m.", arrival: null, arrivalSpoken: null },
    },
  },
  {
    id: "zh-Hant-untimed-delayed-h24",
    scenario: "untimed-delayed",
    lang: "zh-Hant",
    clock: "h24",
    expect: {
      text: {
        headline: "22 分鐘後開船",
        detail: "17:20 的渡輪 · 預計17:28",
        next: "接著是18:05 的渡輪 · 18:30 抵達",
        notes: [],
        zoneNote: null,
      },
      spoken: "22 分鐘後開船。搭乘17:20 的渡輪，預計17:28 開船。接著是18:05 的渡輪，18:30 抵達。",
    },
  },
  {
    id: "zh-Hant-too-far-dock",
    scenario: "too-far-dock",
    lang: "zh-Hant",
    clock: "h24",
    expect: {
      text: {
        headline: "16 分鐘後開船",
        detail: "17:26 的渡輪 · 17:51 抵達",
        next: "接著是17:48 的渡輪 · 18:13 抵達",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "zh-Hans-expired-date",
    scenario: "expired-coverage",
    lang: "zh-Hans",
    clock: "h24",
    expect: {
      text: {
        headline: "时刻表已过期",
        detail: "已核实的时刻表于 12月6日 周日 结束",
        next: "请向运营商查询最新时刻",
        notes: [],
        zoneNote: null,
      },
    },
  },
  {
    id: "es-here-cannot-h12",
    scenario: "here-cannot",
    lang: "es",
    clock: "h12",
    note: "A band from here, the can't-make-it note, and the map attribution.",
    expect: {
      text: {
        headline: "Sal de aquí en 24 min",
        detail: "Sal de aquí a más tardar a las 5:39 · inicio de viaje a las 6:05",
        next: "Otra opción: sal a las 6:34",
        notes: ["No llegas a pie a tiempo para el ferry de las 5:20"],
        zoneNote: null,
      },
      spoken:
        "Sal de aquí en 24 minutos. Sal de aquí a más tardar a las 5:39 p. m. para el ferry de las 6:05 p. m. Otra opción: sal a las 6:34 p. m. No llegas a pie a tiempo para el ferry de las 5:20 p. m.",
      footnote: {
        text: ["11–21 min a pie desde aquí + 5 min de margen", null, "© colaboradores de OpenStreetMap"],
        spoken: [
          "de 11 a 21 minutos a pie desde aquí, más 5 minutos de margen",
          null,
          "Copyright, colaboradores de OpenStreetMap",
        ],
      },
    },
  },
];

// time.ts and labels.ts, each with its own inputs.
const labels = {
  fullTime: [
    // 2026-12-07T17:20 Pacific; 13:05 for the hour article's `la`.
    { at: "2026-12-07T17:20:00-08:00", lang: "en", expect: { h12: "5:20 PM", h24: "17:20" } },
    { at: "2026-12-07T17:20:00-08:00", lang: "es", expect: { h12: "5:20 p. m.", h24: "17:20" } },
    { at: "2026-12-07T17:20:00-08:00", lang: "zh-Hant", expect: { h12: "下午5:20", h24: "17:20" } },
    { at: "2026-12-07T17:20:00-08:00", lang: "zh-Hans", expect: { h12: "下午5:20", h24: "17:20" } },
    { at: "2026-12-07T17:20:00-08:00", lang: "tl", expect: { h12: "5:20 PM", h24: "17:20" } },
    { at: "2026-12-07T17:20:00-08:00", lang: "vi", expect: { h12: "5:20 CH", h24: "17:20" } },
    { at: "2026-12-08T07:10:00-08:00", lang: "es", expect: { h12: "7:10 a. m.", h24: "07:10" } },
    { at: "2026-12-08T07:10:00-08:00", lang: "zh-Hant", expect: { h12: "上午7:10", h24: "07:10" } },
    { at: "2026-12-08T07:10:00-08:00", lang: "vi", expect: { h12: "7:10 SA", h24: "07:10" } },
  ],
  absoluteDate: [
    { date: "2026-12-14", lang: "en", expect: "Mon Dec 14" },
    { date: "2026-12-14", lang: "es", expect: "lun 14 dic" },
    { date: "2026-12-14", lang: "zh-Hant", expect: "12月14日 週一" },
    { date: "2026-12-14", lang: "zh-Hans", expect: "12月14日 周一" },
    { date: "2026-12-14", lang: "tl", expect: "Lun, Dis 14" },
    { date: "2026-12-14", lang: "vi", expect: "T2, 14/12" },
    { date: "2027-01-06", lang: "es", expect: "mié 6 ene" },
    { date: "2027-01-06", lang: "vi", expect: "T4, 6/1" },
  ],
  dayLabel: [
    { today: "2026-12-07", date: "2026-12-07", lang: "es", expect: "hoy" },
    { today: "2026-12-07", date: "2026-12-08", lang: "zh-Hant", expect: "明天" },
    { today: "2026-12-07", date: "2026-12-09", lang: "tl", expect: "Miy" },
    { today: "2026-12-07", date: "2026-12-14", lang: "vi", expect: "T2, 14/12" },
  ],
  dateLines: [
    { today: "2026-12-07", date: "2026-12-07", status: "noService", lang: "es", expect: "No hay barcos hoy" },
    {
      today: "2026-12-07",
      date: "2026-12-08",
      status: "notCovered",
      lang: "zh-Hant",
      expect: "明天尚無已核實的時刻表",
    },
    { today: "2026-12-07", date: "2026-12-12", status: "noService", lang: "es", expect: "No hay barcos el sáb" },
    {
      today: "2026-12-07",
      date: "2026-12-25",
      status: "notCovered",
      lang: "es",
      expect: "Aún no hay horario verificado para el vie 25 dic",
    },
    { today: "2026-12-07", date: "2026-12-14", status: "noService", lang: "zh-Hans", expect: "12月14日 周一没有船班" },
    {
      today: "2026-12-07",
      date: "2026-12-10",
      status: "unknown",
      lang: "tl",
      expect: "Wala pang beripikadong iskedyul para sa Huw",
    },
    { today: "2026-12-07", date: "2026-12-12", status: "noService", lang: "vi", expect: "T7 không có phà" },
  ],
  alternatives: [
    {
      now: "2026-12-07T16:10:00-08:00",
      departure: "2026-12-08T13:20:00-08:00",
      timeZone: "America/Los_Angeles",
      lang: "es",
      note: "One o'clock takes `la`, 13:20 takes `las`.",
      expect: { h12: "Toma el ferry de mañana a la 1:20 p. m.", h24: "Toma el ferry de mañana a las 13:20" },
    },
    {
      now: "2026-12-07T16:10:00-08:00",
      departure: "2026-12-07T18:05:00-08:00",
      timeZone: "America/Los_Angeles",
      lang: "zh-Hant",
      expect: { h12: "改搭下午6:05 的渡輪", h24: "改搭18:05 的渡輪" },
    },
    {
      now: "2026-12-07T16:10:00-08:00",
      departure: "2026-12-14T07:10:00-08:00",
      timeZone: "America/Los_Angeles",
      lang: "tl",
      expect: { h12: "Sumakay sa 7:10 AM na ferry sa Lun, Dis 14", h24: "Sumakay sa 07:10 na ferry sa Lun, Dis 14" },
    },
  ],
  // An armed reminder's line in the apps' Settings (reminder.line): the
  // sailing's time, then the alert's, each with its day period on a 12-hour
  // clock. Spanish puts the hour article before each time.
  reminderLines: [
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-07T17:20:00-08:00",
      fireAt: "2026-12-07T17:00:00-08:00",
      lang: "en",
      expect: {
        h12: "San Francisco → Alameda Seaplane, 5:20 PM ferry · alert 5:00 PM",
        h24: "San Francisco → Alameda Seaplane, 17:20 ferry · alert 17:00",
      },
    },
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-07T17:20:00-08:00",
      fireAt: "2026-12-07T17:00:00-08:00",
      lang: "es",
      expect: {
        h12: "San Francisco → Alameda Seaplane, inicio de viaje a las 5:20 p. m. · alerta a las 5:00 p. m.",
        h24: "San Francisco → Alameda Seaplane, inicio de viaje a las 17:20 · alerta a las 17:00",
      },
    },
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-07T13:00:00-08:00",
      fireAt: "2026-12-07T12:40:00-08:00",
      lang: "es",
      note: "One o'clock in the afternoon takes `la` on a 12-hour clock (1:00 p. m.) and `las` on a 24-hour one (13:00).",
      expect: {
        h12: "San Francisco → Alameda Seaplane, inicio de viaje a la 1:00 p. m. · alerta a las 12:40 p. m.",
        h24: "San Francisco → Alameda Seaplane, inicio de viaje a las 13:00 · alerta a las 12:40",
      },
    },
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-08T01:20:00-08:00",
      fireAt: "2026-12-08T01:00:00-08:00",
      lang: "es",
      note: "One o'clock at night takes `la` on both clocks (1:00 a. m., 01:00), and so does 1:20.",
      expect: {
        h12: "San Francisco → Alameda Seaplane, inicio de viaje a la 1:20 a. m. · alerta a la 1:00 a. m.",
        h24: "San Francisco → Alameda Seaplane, inicio de viaje a la 01:20 · alerta a la 01:00",
      },
    },
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-07T13:00:00-08:00",
      fireAt: "2026-12-07T12:40:00-08:00",
      lang: "zh-Hant",
      expect: {
        h12: "San Francisco → Alameda Seaplane，下午1:00 班次 · 下午12:40 提醒",
        h24: "San Francisco → Alameda Seaplane，13:00 班次 · 12:40 提醒",
      },
    },
    {
      from: "San Francisco",
      to: "Alameda Seaplane",
      departure: "2026-12-07T17:20:00-08:00",
      fireAt: "2026-12-07T17:00:00-08:00",
      lang: "vi",
      expect: {
        h12: "San Francisco → Alameda Seaplane, chuyến 5:20 CH · nhắc lúc 5:00 CH",
        h24: "San Francisco → Alameda Seaplane, chuyến 17:20 · nhắc lúc 17:00",
      },
    },
  ],
  // The apps' and pages' own words (String Catalogs, strings.xml, the web
  // board's and whenboat.com's tables) that put an article before a time
  // carry `{time|art}` and are filled by the engine's `fill` with the time
  // they show: never a hard-coded `las`.
  fill: [
    {
      lang: "es",
      template: "Recordatorio para {time|art} {time}",
      params: { time: "1:00 p. m." },
      expect: "Recordatorio para la 1:00 p. m.",
    },
    {
      lang: "es",
      template: "Recordatorio para {time|art} {time}",
      params: { time: "1:00 a. m." },
      expect: "Recordatorio para la 1:00 a. m.",
    },
    {
      lang: "es",
      template: "Recordatorio para {time|art} {time}",
      params: { time: "01:00" },
      expect: "Recordatorio para la 01:00",
    },
    {
      lang: "es",
      template: "Recordatorio para {time|art} {time}",
      params: { time: "13:00" },
      expect: "Recordatorio para las 13:00",
    },
    {
      lang: "es",
      template: "Recordatorio para {time|art} {time}",
      params: { time: "5:20 p. m." },
      expect: "Recordatorio para las 5:20 p. m.",
    },
    {
      lang: "es",
      template: "barco hacia {time|art} {time}",
      params: { time: "12:59 p. m." },
      expect: "barco hacia las 12:59 p. m.",
    },
    {
      lang: "es",
      template: "Alerta programada para {time|art} 1:15 p. m.; los sonidos de WhenBoat están desactivados en Ajustes",
      params: { time: "1:15 p. m." },
      note: "The apps format their own string first (the time already in it), then fill the article from the same time.",
      expect: "Alerta programada para la 1:15 p. m.; los sonidos de WhenBoat están desactivados en Ajustes",
    },
    {
      lang: "en",
      template: "Reminder set for {time}",
      params: { time: "1:00 PM" },
      expect: "Reminder set for 1:00 PM",
    },
    {
      lang: "en",
      template: "Reminder set for 1:00 PM",
      params: { time: "1:00 PM" },
      expect: "Reminder set for 1:00 PM",
    },
  ],
};

// reminders/cases.json `cases`, by id, with the text in `lang`.
const reminders = [
  {
    case: "pick-1720-although-earlier-boat-available",
    lang: "es",
    clock: "h12",
    expect: {
      title: "Prepárate para salir hacia el ferry",
      body: "Sal a más tardar a las 5:00 p. m. para el ferry de las 5:20 p. m. de San Francisco a Alameda Seaplane.",
      confirmation: "Bocina de barco programada para las 4:55 p. m.",
      summary:
        "San Francisco → Alameda Seaplane · inicio de viaje a las 5:20 p. m. · 15 min para llegar + 5 min de margen · alerta a las 4:55 p. m.",
      message: null,
    },
  },
  {
    case: "quiet-alert",
    lang: "vi",
    clock: "h24",
    expect: {
      title: "Chuẩn bị đi phà",
      body: "Đi trước 17:00 để kịp chuyến phà 17:20 từ San Francisco đến Alameda Seaplane.",
      confirmation: "Đã đặt lời nhắc im lặng lúc 16:55",
      summary:
        "San Francisco → Alameda Seaplane · chuyến phà 17:20 · 15 phút di chuyển + 5 phút dự phòng · nhắc lúc 16:55",
      message: null,
    },
  },
  {
    case: "under-five-minutes-alerts-at-the-leave-time",
    lang: "es",
    clock: "h12",
    expect: {
      title: "Hora de salir para el ferry",
      body: "Sal ahora para el ferry de las 5:20 p. m. de San Francisco a Alameda Seaplane.",
      confirmation: "Bocina de barco programada para las 5:00 p. m.",
      summary:
        "San Francisco → Alameda Seaplane · inicio de viaje a las 5:20 p. m. · 15 min para llegar + 5 min de margen · alerta a las 5:00 p. m.",
      message: null,
    },
  },
];

// live/cases.json `countdown` cases, by id, with settings.lang. Only the
// fields named here are pinned; the rest are the English case's own.
const live = [
  {
    group: "countdown",
    case: "countdown",
    lang: "es",
    clock: "h12",
    expect: {
      ferry: { text: "Inicio de viaje a las 5:20", spoken: "El ferry de las 5:20 p. m." },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco a Alameda Seaplane" },
      lead: { text: "Sal de aquí en", spoken: "Sal de aquí en" },
      arrival: { text: "Llegada 5:45", spoken: "Llegada a las 5:45 p. m." },
      lines: [
        {
          text: "Sal a más tardar a las 5:00 · inicio de viaje a las 5:20",
          spoken: "Sal a más tardar a las 5:00 p. m. para el ferry de las 5:20 p. m.",
        },
        {
          text: "Luego: inicio de viaje a las 6:05 · sal a más tardar a las 5:45",
          spoken: "Luego, el ferry de las 6:05 p. m., sal a más tardar a las 5:45 p. m.",
        },
      ],
      spoken:
        "Sal a más tardar a las 5:00 p. m. para el ferry de las 5:20 p. m. Llegada a las 5:45 p. m. Luego, el ferry de las 6:05 p. m., sal a más tardar a las 5:45 p. m. Horario de demostración.",
    },
  },
  {
    group: "countdown",
    case: "countdown-at-last-call",
    lang: "es",
    clock: "h12",
    note: "The missed boat is the subject of `sale en`: ferry.timeSubject (El ferry de las 5:20), never the label and never a comma before the verb.",
    expect: {
      ferry: { text: "Inicio de viaje a las 6:05", spoken: "El ferry de las 6:05 p. m." },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco a Alameda Seaplane" },
      lead: { text: "Sal de aquí en", spoken: "Sal de aquí en" },
      arrival: { text: "Llegada 6:30", spoken: "Llegada a las 6:30 p. m." },
      lines: [
        {
          text: "Sal a más tardar a las 5:45 · inicio de viaje a las 6:05",
          spoken: "Sal a más tardar a las 5:45 p. m. para el ferry de las 6:05 p. m.",
        },
        { text: "El ferry de las 5:20 sale en", spoken: "El ferry de las 5:20 p. m. sale en" },
      ],
    },
  },
  {
    group: "countdown",
    case: "countdown-skips",
    lang: "es",
    clock: "h12",
    note: "A boat that skips the stop is the note's subject: ferry.timeSubject.",
    expect: {
      ferry: { text: "Inicio de viaje a las 6:05", spoken: "El ferry de las 6:05 p. m." },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco a Alameda Seaplane" },
      lead: { text: "Sal de aquí en", spoken: "Sal de aquí en" },
      arrival: { text: "Llegada 6:30", spoken: "Llegada a las 6:30 p. m." },
      lines: [
        {
          text: "Sal a más tardar a las 5:45 · inicio de viaje a las 6:05",
          spoken: "Sal a más tardar a las 5:45 p. m. para el ferry de las 6:05 p. m.",
        },
        { text: "El ferry de las 5:20 no para aquí", spoken: "El ferry de las 5:20 p. m. no para aquí" },
      ],
    },
  },
  {
    group: "countdown",
    case: "countdown-no-boarding",
    lang: "es",
    clock: "h12",
    note: "As the skip note: El ferry de las 5:20 no se aborda aquí.",
    expect: {
      ferry: { text: "Inicio de viaje a las 6:05", spoken: "El ferry de las 6:05 p. m." },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco a Alameda Seaplane" },
      lead: { text: "Sal de aquí en", spoken: "Sal de aquí en" },
      arrival: { text: "Llegada 6:30", spoken: "Llegada a las 6:30 p. m." },
      lines: [
        {
          text: "Sal a más tardar a las 5:45 · inicio de viaje a las 6:05",
          spoken: "Sal a más tardar a las 5:45 p. m. para el ferry de las 6:05 p. m.",
        },
        { text: "El ferry de las 5:20 no se aborda aquí", spoken: "El ferry de las 5:20 p. m. no se aborda aquí" },
      ],
    },
  },
  {
    group: "countdown",
    case: "countdown-no-drop-off",
    lang: "es",
    clock: "h12",
    note: "As the skip note, with the destination.",
    expect: {
      ferry: { text: "Inicio de viaje a las 6:05", spoken: "El ferry de las 6:05 p. m." },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco a Alameda Seaplane" },
      lead: { text: "Sal de aquí en", spoken: "Sal de aquí en" },
      arrival: { text: "Llegada 6:30", spoken: "Llegada a las 6:30 p. m." },
      lines: [
        {
          text: "Sal a más tardar a las 5:45 · inicio de viaje a las 6:05",
          spoken: "Sal a más tardar a las 5:45 p. m. para el ferry de las 6:05 p. m.",
        },
        {
          text: "El ferry de las 5:20 no deja pasajeros en Alameda Seaplane",
          spoken: "El ferry de las 5:20 p. m. no deja pasajeros en Alameda Seaplane",
        },
      ],
    },
  },
  {
    group: "countdown",
    case: "countdown",
    lang: "zh-Hans",
    clock: "h24",
    expect: {
      ferry: { text: "17:20 的渡轮", spoken: "17:20 的渡轮" },
      route: { text: "San Francisco → Alameda Seaplane", spoken: "San Francisco 到 Alameda Seaplane" },
      lead: { text: "从这里出发倒计时", spoken: "从这里出发倒计时" },
      arrival: { text: "17:45 抵达", spoken: "17:45 抵达" },
      lines: [
        { text: "17:00 前出发 · 17:20 的渡轮", spoken: "17:00 前出发，搭乘17:20 的渡轮" },
        { text: "接着是18:05 的渡轮 · 17:45 前出发", spoken: "接着是18:05 的渡轮，17:45 前出发" },
      ],
      spoken: "17:00 前出发，搭乘17:20 的渡轮。17:45 抵达。接着是18:05 的渡轮，17:45 前出发。演示时刻表。",
    },
  },
];

// pace/cases.json `paceEffect`: the footer under Your pace. No times.
const pace = [
  {
    band: { hiMinutes: 21, floorMinutes: 14 },
    pace: "quick",
    lang: "es",
    expect: { text: "Desde aquí ahora: 21 min → 17 min.", spoken: "Desde aquí ahora: 21 minutos, ahora 17 minutos." },
  },
  {
    band: { hiMinutes: 21, floorMinutes: 14 },
    pace: "quick",
    lang: "zh-Hant",
    expect: { text: "目前從這裡：21 分鐘 → 17 分鐘。", spoken: "目前從這裡：21 分鐘，調整後 17 分鐘。" },
  },
  {
    band: { hiMinutes: 1, floorMinutes: 1 },
    pace: "unhurried",
    lang: "es",
    note: "One minute is singular: 1 minuto. 125% of 1 rounds up to 2.",
    expect: { text: "Desde aquí ahora: 1 min → 2 min.", spoken: "Desde aquí ahora: 1 minuto, ahora 2 minutos." },
  },
];

// glance/cases.json `answers`: what a widget or a watch says. The title is the
// row's `leave {time}` (row.leave) with a capital: `Alis 5:00`, never
// answer.leaveAt's `Umalis nang 5:00`.
const said = (title, ferry, next) => ({ title, detail: ferry, next });
const glance = [
  {
    scenario: "evening-12-min",
    lang: "es",
    expect: {
      h12: {
        title: "Sal a las 5:00",
        ferry: "Inicio de viaje a las 5:20",
        spoken: said("Sal a las 5:00 p. m.", "Inicio de viaje a las 5:20 p. m.", "Otra opción: sal a las 5:45 p. m."),
      },
      h24: {
        title: "Sal a las 17:00",
        ferry: "Inicio de viaje a las 17:20",
        spoken: said("Sal a las 17:00", "Inicio de viaje a las 17:20", "Otra opción: sal a las 17:45"),
      },
    },
  },
  {
    scenario: "evening-12-min",
    lang: "zh-Hant",
    expect: {
      h12: {
        title: "5:00 出發",
        ferry: "5:20 的渡輪",
        spoken: said("下午5:00 出發", "下午5:20 的渡輪", "下一個選擇：下午5:45 前出發"),
      },
      h24: {
        title: "17:00 出發",
        ferry: "17:20 的渡輪",
        spoken: said("17:00 出發", "17:20 的渡輪", "下一個選擇：17:45 前出發"),
      },
    },
  },
  {
    scenario: "evening-12-min",
    lang: "zh-Hans",
    expect: {
      h12: {
        title: "5:00 出发",
        ferry: "5:20 的渡轮",
        spoken: said("下午5:00 出发", "下午5:20 的渡轮", "下一个选择：下午5:45 前出发"),
      },
      h24: {
        title: "17:00 出发",
        ferry: "17:20 的渡轮",
        spoken: said("17:00 出发", "17:20 的渡轮", "下一个选择：17:45 前出发"),
      },
    },
  },
  {
    scenario: "evening-12-min",
    lang: "tl",
    expect: {
      h12: {
        title: "Alis 5:00",
        ferry: "5:20 na ferry",
        spoken: said("Alis 5:00 PM", "5:20 PM na ferry", "Susunod na opsyon: umalis bago mag-5:45 PM"),
      },
      h24: {
        title: "Alis 17:00",
        ferry: "17:20 na ferry",
        spoken: said("Alis 17:00", "17:20 na ferry", "Susunod na opsyon: umalis bago mag-17:45"),
      },
    },
  },
  {
    scenario: "evening-12-min",
    lang: "vi",
    expect: {
      h12: {
        title: "Đi 5:00",
        ferry: "Chuyến phà 5:20",
        spoken: said("Đi 5:00 CH", "Chuyến phà 5:20 CH", "Lựa chọn tiếp theo: đi trước 5:45 CH"),
      },
      h24: {
        title: "Đi 17:00",
        ferry: "Chuyến phà 17:20",
        spoken: said("Đi 17:00", "Chuyến phà 17:20", "Lựa chọn tiếp theo: đi trước 17:45"),
      },
    },
  },
];

export function l10nFixtures() {
  return {
    description:
      "The engine's text in each language (docs/localization.md, docs/domain/leave-time.md \"Text\"). Every case reuses an input the English fixtures pin (a scenario by id, a reminders/cases.json case, a live/cases.json case, a pace band) and adds `lang`, the engine's language input: one of `languages`. The engine looks every string up in strings/<lang>.json by key and fills its {placeholders}; `{x|form}` is a word from that catalog's `forms`, `one` when x's first number is exactly 1, else `other` (Spanish `a la 1:20`, `a las 5:20`; English `1 minute`). Shown times drop the day period, as in English; spoken and other-day times carry it from the catalog (time.am, time.pm, time.withPeriod). Day and month names come from the catalog, never the platform. Times, states, sailings and every non-text field are the English case's own.",
    languages: LANGUAGES,
    answers: {
      description:
        "computeAnswer with the scenario's input, `clock` and `lang`. text is the answer's text; spoken, footnote (segments' text and spoken, in order) and row (the first row's status, spoken, arrival, arrivalSpoken) are pinned where present.",
      cases: answers,
    },
    labels: {
      description:
        "fullTime(at, timeZone America/Los_Angeles, clock, lang); absoluteDate(date, lang); dayLabel(date, today, lang); dateLine(date, status, today, lang); alternativeLabel(departure, now, timeZone, clock, lang); reminderLine(from, to, departure, fireAt, timeZone America/Los_Angeles, clock, lang), Settings' line for an armed reminder (reminder.line); fill(lang, template, params), a template kept outside the catalog (the apps' and pages' own words) filled by the catalog's rules and lang's forms, so a time's article comes from `{time|art}`, never a hard-coded word.",
      ...labels,
    },
    reminders: {
      description: "planReminder with the reminders/cases.json case's input, `clock` and `lang`: its text.",
      cases: reminders,
    },
    live: {
      description:
        "liveContent with the live/cases.json case's input, settings.lang and `clock`: content.ferry, content.route, content.big.lead, content.arrival.line and content.lines, each as { text, spoken } (a line's timer and plain form are the English case's own). `spoken`, in the cases that have it, is content.spoken: the first line, the arrival, the second line and the tags, each its own sentence, joined by punct.sentenceJoin and ended by punct.sentenceEnd. A part that already ends with the mark (Spanish `p. m.`) takes no second one.",
      cases: live,
    },
    pace: { description: "paceEffect(band, pace, lang).", cases: pace },
    glance: {
      description:
        "glance/cases.json's answer for the scenario in `lang`, in both clocks: title, ferry and spoken { title, detail, next }. The title in leave and leaveNow is row.leave with its first letter in upper case. The apps only: the web has no glance.",
      cases: glance,
    },
  };
}
