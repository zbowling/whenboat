// whenboat.com's words in English: the source every other language
// (./es.ts, …) translates, key for key (docs/localization.md). A value that
// ends in `Html` is a small piece of trusted HTML written here (links,
// <span class="str"> for the apps' own words, <b>); `{board}` in one is the
// web board's address, `{appStore}` and `{googlePlay}` WhenBoat's store
// listings. Everything else is plain text. Product and store names (App
// Store, Google Play) are never translated.
//
// The apps' answer words quoted in the copy (`Leave in 12 min`, …) follow
// docs/localization.md's glossary in each language. The screenshots stay
// English pictures; their alt text is translated.

const en = {
  /** The layout: header, language menu, footer. */
  site: {
    skip: "Skip to content",
    home: "WhenBoat home",
    openBoard: "Open the web board",
    language: "Language",
    footer: "Footer",
    openOnWeb: "Open WhenBoat on the web",
    privacy: "Privacy",
    terms: "Terms",
    licenses: "Licenses",
    support: "Support",
    assistants: "For AI assistants",
    sourceCode: "Source code",
    independent:
      "WhenBoat is independent. It isn't affiliated with or endorsed by San Francisco Bay Ferry, WETA, Golden Gate Ferry, the Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC or 511.",
    checkNotices: "Check operator notices before you travel.",
    /** The store badges' owners, in their own words (English in every language). */
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    /** Said on a translated page only: the legal and support pages are English. */
    legalNote: "",
  },
  home: {
    title: "WhenBoat — know when to leave for the ferry",
    description:
      "WhenBoat tells you when to leave for your next San Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry or Treasure Island Ferry boat. Free, private, and it works offline.",
    hero: ["Not when the boat leaves.", "When you do."],
    lede: "WhenBoat turns the timetables of San Francisco Bay Ferry, Golden Gate Ferry, and the Angel Island and Treasure Island ferries into one answer: how long you have before you need to head out. Free, private, and it works offline.",
    clockNote: "Same timetable, same rules as the apps.",
    noscriptHtml:
      'This is the answer for a weekday evening. Turn on JavaScript to try the clock, or <a class="link" href="{board}">open the web board</a>.',

    howH: "Three steps, then one number.",
    sumSpoken:
      "For example: the 5:20 ferry, minus 15 minutes to the terminal, minus 5 minutes of margin, equals 5:00, when you leave.",
    sum: {
      ferry: "ferry",
      walk: "15 min",
      toTerminal: "to the terminal",
      margin: "5 min",
      marginLabel: "margin",
      youLeave: "you leave",
    },
    steps: [
      {
        h: "Pick your boat.",
        html: "Where you get on, where you're going. Any San Francisco Bay Ferry or Golden Gate Ferry route, Tiburon to Angel Island, or the Treasure Island ferry.",
      },
      {
        h: "Say how long it takes you.",
        html: "Your walk, ride or drive to the terminal, plus a few minutes of margin. In the apps you can time your walk once and use that.",
      },
      {
        h: "Leave when it says.",
        html: 'WhenBoat does the timetable math and counts down to the moment you need to go: <span class="str">Leave here in 12 min</span>. Underneath, <span class="str">Leave work by 5:00 · 5:20 ferry</span> says why, and <span class="str">Next option: leave 5:45</span> is there if you miss it.',
      },
    ],
    remembers:
      "It remembers the trips you take, so it shows your way out in the morning and your way back in the evening, on its own. One tap flips it.",
    roundsDown: "It rounds down, never up. A late boat never buys you extra time.",

    whereH: "Wherever you glance.",
    whereHtml:
      "Widgets show the time to leave, like <span class=\"str\">Leave 5:00</span>, so they're right even when they can't refresh every minute.",
    alt: {
      widgetLight: "Small widget, light: Leave 5:00, 5:20 ferry to Alameda Seaplane. Demo timetable.",
      widgetDark: "Small widget, dark: Leave 5:00, 5:20 ferry to Alameda Seaplane. Demo timetable.",
      liveActivity:
        "Live Activity: San Francisco to Alameda Seaplane. Leave in 11:39. Leave by 5:00 · 5:20 ferry. Demo timetable.",
      android:
        "WhenBoat on Android, in dark mode. Evening, from San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal. Leave in 12 min. Leave work by 5:00 · 5:20 ferry. Next option: leave 5:45. Reminder set · 5:00 PM. Walk 15 min + 5 min margin · Demo timetable.",
      ipad: "WhenBoat on iPad: the clock, Leave in 12 min, Leave work by 5:00 · 5:20 ferry, next to the full timetable from San Francisco to Alameda Seaplane, each boat with its arrival. Demo timetable.",
      watch:
        "WhenBoat on Apple Watch: San Francisco to Alameda Seaplane. Leave in 12 min. Leave work by 5:00, 5:20 ferry. Next option: leave 5:45. Demo timetable.",
      mac: "WhenBoat's window open under its boat in the Mac menu bar, in dark mode, at 12:35 PM on a Sunday. From San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal: No more boats today. Next: tomorrow 6:55 AM ferry · leave by 6:40 AM. Then the 6:55, 7:50 and 8:45 sailings, leave 6:40, 7:35 and 8:30.",
      reminder:
        "Setting an alert on iPhone: from San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal, the 5:20 PM ferry on Mon Dec 7. Travel to the terminal 15 min, boarding margin 5 min, sound Boat horn. Alert at 5:00 PM. Boat horn set for 5:00 PM. Demo timetable.",
      woodstock:
        "Woodstock by WhenBoat on iPhone, navy with a yellow boat. Towards Oakland, from Alameda Landing to Jack London Square. Leave in 12 min. Leave by 5:16 · 5:26 ferry. Next option: leave 5:38. Then the 5:26, 5:48 and 6:10 sailings.",
      web: "WhenBoat's web board in a browser: from San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal, with Use my location offered. Leave in 12 min. Leave by 5:00 · 5:20 ferry. Next option: leave 5:45. Beside it, the timetable for Mon Dec 7, each boat with its arrival. Demo timetable.",
      woodstockAndroid:
        "Woodstock by WhenBoat on Android, in dark mode. Towards Oakland, from Alameda Landing to Jack London Square. Leave in 12 min. Leave by 5:16 · 5:26 ferry. Next option: leave 5:38. Then the 5:26, 5:48 and 6:10 sailings. 8 min to the dock + 2 min margin · Demo timetable.",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> Widgets, light or dark, and a countdown once you set an alert.",
      androidHtml: "<b>Android</b> The same answer, in dark mode, plus widgets and a Quick Settings tile.",
      ipadHtml: "<b>iPad</b> The clock next to the full timetable.",
      watchHtml: "<b>Apple Watch</b> The answer on your wrist, and on your watch face.",
      mac: "On the Mac, in the menu bar.",
      reminder: "Setting the alert on iPhone, on the demo timetable: the boat horn, at 5:00 PM.",
      woodstock: "Woodstock by WhenBoat on iPhone.",
      web: "The full board in any browser, on the demo timetable.",
      woodstockAndroid: "Woodstock by WhenBoat on Android, on the demo timetable.",
    },
    macClock: "Sun 12:35 PM",
    mac: "Mac",
    macHtml:
      'A tiny clock in the menu bar: <span class="str">12 min</span>, or <span class="str">Leave 5:00</span>. Click it for the whole answer.',
    web: "Web",
    webHtml: 'The full board in any browser at <a href="{board}" class="link">whenboat.app</a>. Nothing to install.',

    hornH: "Toot-toot. Time to go.",
    hornHtml: [
      'Tap any sailing and choose <span class="font-semibold text-ink">Remind me to leave</span>. At your leave time, your phone plays a short boat horn, a real recording: two friendly toots. Rather not? Pick Quiet.',
      'The alert is scheduled on your phone, so it goes off with the app closed and no signal. WhenBoat only says <span class="str">Boat horn set for 5:00 PM</span> once your phone has actually accepted it. Your watch gets a tap.',
      "On the web board, alerts work while the page is open.",
    ],
    playHorn: "Play the horn",
    hornCaptions: "Sound description",

    privH: "It doesn't need to know you.",
    priv: [
      { b: "No account.", rest: "Nothing to sign up for." },
      {
        b: "Your location is yours.",
        rest: "Location is optional. Turn it on and WhenBoat finds your closest terminal and works out when you need to leave, while it's open and during a trip you start with On my way. It keeps no coordinates, and sends your location nowhere unless you turn on More exact times.",
      },
      {
        b: "Your settings stay on your device.",
        rest: "Your terminals, pace, the trips it remembers and your alerts are never uploaded.",
      },
      { b: "No ads, no tracking, no third-party analytics.", rest: "" },
    ],
    privCount:
      "Nothing is counted, either: WhenBoat sends no usage data, not even an anonymous count of the routes you check. If a later version ever offers that, it will be off unless you turn it on.",
    privLink: "Read the privacy policy",

    freeH: "Free. That's it.",
    free: "No price, no subscription, no ads. WhenBoat is a small, independent project for people who ride the boat.",

    whyH: "Why I built WhenBoat.",
    /** Signed by the author (lib/seo.ts AUTHOR), linked to the author's site. `{source}` is the repository (SOURCE_URL). */
    whyHtml: [
      "Other apps tell me when the ferry leaves. I wanted one that tells me when I need to leave to catch it.",
      "WhenBoat is free, I'm not trying to make money from it, and <a class=\"link\" href=\"{source}\">the code is open source</a>. It's a labor of love, and a love letter to the ferry. It's new and I'm still building it, so if it tells you to leave way too early or cuts it too close, I want to hear about it.",
    ],
    /** The card that signs the note, beside the author's photo. */
    madeHtml:
      'Built with love in Alameda, CA by <a href="{author}" class="link">Zac Bowling</a>. Support my work by <a href="{coffee}" class="link">buying me a coffee</a>.',

    woodH: "Meet Woodstock by WhenBoat.",
    wood: "The Oakland–Alameda Water Shuttle is one little yellow boat: the Woodstock. So it gets its own little yellow app. One tap for your direction, one answer for when to leave.",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "Ride the Water Shuttle?",
      body: "Woodstock by WhenBoat is its own little yellow app for the Oakland–Alameda Water Shuttle.",
      more: "Meet Woodstock",
    },

    ossH: "Open source, so you can check our work.",
    ossHtml: [
      "WhenBoat's code is public. Read exactly how it works out your leave time, and see for yourself that your trips never leave your phone.",
      'The rules live in one set of hand-written test cases that the iPhone, Android and web versions all pass, so <span class="str">Leave here in 12 min</span> means the same thing everywhere. Each app is native: Swift, Kotlin and TypeScript. To help, start with the rules, then pick a platform.',
    ],
    ossLink: "See the code",

    faqH: "Questions",
    faq: [
      {
        q: "Which ferries does it cover?",
        html: "San Francisco Bay Ferry, every route in its published timetable. That includes the San Francisco Ferry Building, Alameda (Main Street and Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo and Mare Island, plus the Oakland–Alameda Water Shuttle. And Golden Gate Ferry, between the Ferry Building and Larkspur, Sausalito, Tiburon and Angel Island. The Angel Island Tiburon Ferry, between Tiburon and Angel Island. And the Treasure Island Ferry, between the Ferry Building and Treasure Island. Other ferry operators aren't included.",
      },
      {
        q: "Is WhenBoat official?",
        html: "No. WhenBoat is an independent project. It isn't affiliated with or endorsed by San Francisco Bay Ferry, WETA, Golden Gate Ferry, the Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC or 511. It uses the timetables the operators publish. For service notices, the operator always has the final word.",
      },
      {
        q: "Where do the times come from, and how accurate are they?",
        html: "From the timetables the operators publish, with no times changed. The Angel Island Tiburon Ferry and the Treasure Island Ferry publish theirs only on their websites, so WhenBoat copies those by hand. Under every answer WhenBoat names the operator whose times it shows. If Golden Gate Ferry's calendar runs out before its next one is posted, WhenBoat keeps showing its usual weekly schedule for a limited time and says so. WhenBoat rounds down, so it never tells you that you have more time than you do. When it can't vouch for the data, it says <span class=\"str\">Timetable expired</span> instead of guessing. Your leave time is only as good as the minutes you give it, so time your walk once.",
      },
      {
        q: "Does it work offline?",
        html: "Yes. The apps come with the timetable built in, so they answer from the first launch, even in airplane mode, and refresh it when they can. Alerts are scheduled on your phone, so they go off without signal. The web board keeps working once it has loaded and remembers about a week of timetable. If a device has been offline so long that its timetable runs out, it says so.",
      },
      { q: "What does it cost?", html: "Nothing. No price, no subscription, no ads." },
      {
        q: "Who makes WhenBoat?",
        html: `Built with love in Alameda, CA by <a href="{author}" class="link">Zac Bowling</a>. Support my work by <a href="{coffee}" class="link">buying me a coffee</a>. It's free, has no ads, and is <a href="{source}" class="link">open source</a>.`,
      },
      {
        q: "What does WhenBoat know about me?",
        html: 'Almost nothing. There\'s no account. Location is optional: WhenBoat uses it on your device while it\'s open and during a trip you start with On my way. Your location stays on your device unless you turn on More exact times, and WhenBoat keeps no coordinates. The trips it remembers and your alerts stay on your device too. Like any app or website, our host (Cloudflare) sees your IP address when the timetable downloads. WhenBoat sends no usage data, not even an anonymous count of the routes you use. <a href="/privacy" class="link">Privacy policy</a>.',
      },
      {
        q: "Is there an Android app? Can I use it on the web?",
        html: 'Both. WhenBoat is on <a href="{googlePlay}" class="link">Google Play</a> for Android, and on the <a href="{appStore}" class="link">App Store</a> for iPhone, iPad, Mac and Apple Watch. Woodstock by WhenBoat is on both stores too, for iPhone, iPad and Android. The apps need iOS 18, macOS 15, watchOS 11 or Android 10, or later. The web board works today in any current browser at <a href="{board}" class="link">whenboat.app</a>.',
      },
      {
        q: "What if a boat is late or cancelled?",
        html: "Today, WhenBoat won't know. Live updates aren't switched on yet, so it shows timetable times, and the line under the answer says whose (<span class=\"str\">San Francisco Bay Ferry timetable</span>). Check the operator's notices, especially in bad weather, on holidays and for the last boat. When live updates arrive, a delay still won't give you extra time, and a cancelled boat will drop out of the answer, along with its alert.",
      },
    ],
  },
  /**
   * The hero clock's own words (site/lib/clock.ts ClockWords) around the
   * engine's, which are in the page's language. `{time}` is the engine's
   * time; a `said…` line is read out before the new answer, so it ends where
   * the answer can follow. Labels the board shows too are the board's
   * (src/lib/client/ui-strings.ts), never copied here.
   */
  clock: {
    tryIt: "Try it. Pick your boat.",
    example: "Example: {time}",
    now: "Now: {time}",
    whenToLeave: "When to leave",
    nextSailings: "Next sailings",
    margin: "Margin",
    pinLabel: "Show a weekday at {time}",
    pinHint: "Off uses the real time.",
    failed: "The timetable didn’t load, so the clock stays on a weekday evening. The web board has your boat.",
    saidFlip: "Switched direction. ",
    saidPinned: "Showing a weekday. ",
    saidReal: "Showing the real time. ",
  },
  /**
   * The apps' stores (components/StoreBadges.astro): the words around
   * WhenBoat's badges (the hero) and Woodstock's (the hero's card and its
   * section). `{app}` is the product's name.
   */
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "For iPhone, iPad, Mac, Apple Watch and Android.",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "For iPhone, iPad and Android.",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "{app} on the App Store",
    heardGooglePlay: "{app} on Google Play",
  },
  /** The beta (new versions first): the home page's form, its thanks, and the pages the Worker sends people to. */
  beta: {
    h: "Get new versions first.",
    intro:
      "New versions go to the beta before the App Store: WhenBoat on iPhone, iPad and Mac, and Woodstock on iPhone and iPad, through Apple's TestFlight. Leave your email and we'll send you the links. Android's beta isn't open yet: tick Android and occasional updates, and we'll email you when it is.",
    email: "Email",
    useOn: "I'd use it on",
    iphone: "iPhone & iPad",
    updates: "Email me occasional updates",
    honeypot: "Leave this empty",
    submit: "Send me the beta links",
    note: "Your email is used only for the beta, and every email has an unsubscribe link.",
    /** The thanks, on the page (script) and on /beta/thanks: the same words. */
    thanks: "Thanks. You're on the list.",
    thanksBody:
      "We're emailing you the TestFlight links. Here they are now, too. Open one on your iPhone, iPad or Mac; you'll need Apple's free TestFlight app.",
    /** The problem, said by the script; /beta/try-again says the same in two parts. */
    problemH: "That didn't go through.",
    problemBody: "Check your email address and try again in a minute.",
    /** The links (components/BetaLinks.astro). */
    whenboatFor: "iPhone, iPad and Mac",
    joinWhenboat: "Join the WhenBoat beta",
    woodstockFor: "The Oakland–Alameda Water Shuttle, on iPhone and iPad",
    joinWoodstock: "Join the Woodstock beta",
    /** The emails are English in every language (site/worker/message.ts). */
    emailLangNote: "",
    thanksTitle: "Thanks · WhenBoat",
    thanksDescription: "You're on the WhenBoat beta list.",
    backHome: "Back to WhenBoat",
    tryAgainTitle: "Try again · WhenBoat",
    tryAgainDescription: "The WhenBoat beta sign-up didn't go through.",
    backToSignup: "Back to the sign-up",
    unsubscribeTitle: "Unsubscribe · WhenBoat",
    unsubscribeDescription: "Stop WhenBoat beta emails.",
    unsubscribeH: "Stop WhenBoat beta emails?",
    unsubscribeBody: "We won't email this address about the beta again, updates included.",
    unsubscribeButton: "Unsubscribe",
    deleteHtml:
      'To have your address deleted from the list too, email <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
    unsubscribedTitle: "Unsubscribed · WhenBoat",
    unsubscribedDescription: "You won't get WhenBoat beta emails again.",
    unsubscribedH: "You're unsubscribed.",
    unsubscribedHtml:
      'WhenBoat won\'t email you about the beta again. To have your address deleted from the list too, email <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
  },
  notFound: {
    title: "Not found · WhenBoat",
    description: "This page doesn't exist.",
    h: "This page doesn't exist.",
    /** {home} is this language's home page. */
    html: 'Try the <a class="link" href="{home}">WhenBoat home page</a>, or <a class="link" href="{board}">open the web board</a> for your boat.',
  },
};

export type Strings = typeof en;
export default en;
