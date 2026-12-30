// whenboat.com in Tagalog. Machine translation; its native-speaker check is
// tracked in docs/localization.md, Status.
import type { Strings } from "./en";

const tl: Strings = {
  site: {
    skip: "Lumaktaw sa nilalaman",
    home: "Home ng WhenBoat",
    openBoard: "Buksan ang web board",
    language: "Wika",
    footer: "Footer",
    openOnWeb: "Buksan ang WhenBoat sa web",
    privacy: "Privacy",
    terms: "Mga Tuntunin",
    licenses: "Mga Lisensya",
    support: "Suporta",
    assistants: "Para sa mga AI assistant",
    sourceCode: "Source code",
    independent:
      "Independiyente ang WhenBoat. Hindi ito kaanib o inendorso ng San Francisco Bay Ferry, WETA, Golden Gate Ferry, Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC o 511.",
    checkNotices: "Tingnan ang mga abiso ng operator bago bumiyahe.",
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    legalNote:
      "Nasa Ingles ang mga pahina ng Privacy, Mga Tuntunin, Mga Lisensya at Suporta, at ang tekstong Ingles ang masusunod.",
  },
  home: {
    title: "WhenBoat — alamin kung kailan aalis papunta sa ferry",
    description:
      "Sinasabi ng WhenBoat kung kailan ka dapat umalis para sa susunod na barko ng San Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry o Treasure Island Ferry. Libre, pribado, at gumagana kahit offline.",
    hero: ["Hindi kung kailan aalis ang barko.", "Kung kailan ka aalis."],
    lede: "Ginagawa ng WhenBoat na isang sagot ang mga iskedyul ng San Francisco Bay Ferry, Golden Gate Ferry, at ng mga ferry ng Angel Island at Treasure Island: gaano pa katagal bago ka kailangang umalis. Libre, pribado, at gumagana kahit offline.",
    clockNote: "Parehong iskedyul, parehong patakaran gaya ng mga app.",
    noscriptHtml:
      'Ito ang sagot para sa isang gabi ng karaniwang araw. I-on ang JavaScript para subukan ang orasan, o <a class="link" href="{board}">buksan ang web board</a>.',

    howH: "Tatlong hakbang, tapos isang numero.",
    sumSpoken:
      "Halimbawa: ang 5:20 na ferry, bawas 15 minuto papunta sa terminal, bawas 5 minutong palugit, ay 5:00, ang oras ng pag-alis mo.",
    sum: {
      ferry: "ferry",
      walk: "15 min",
      toTerminal: "papunta sa terminal",
      margin: "5 min",
      marginLabel: "palugit",
      youLeave: "aalis ka",
    },
    steps: [
      {
        h: "Piliin ang barko mo.",
        html: "Kung saan ka sasakay, kung saan ka pupunta. Kahit anong ruta ng San Francisco Bay Ferry o Golden Gate Ferry, Tiburon papuntang Angel Island, o ang ferry ng Treasure Island.",
      },
      {
        h: "Sabihin kung gaano katagal ang biyahe mo.",
        html: "Ang lakad, sakay o drive mo papunta sa terminal, dagdag ang ilang minutong palugit. Sa mga app, puwede mong orasan ang lakad mo nang isang beses at gamitin iyon.",
      },
      {
        h: "Umalis kapag sinabi nito.",
        html: 'Ang WhenBoat ang nagkukuwenta ng iskedyul at nagco-countdown hanggang sa oras na kailangan mo nang umalis: <span class="str">Umalis dito sa loob ng 12 min</span>. Sa ilalim, sinasabi ng <span class="str">Umalis sa trabaho bago mag-5:00 · 5:20 na ferry</span> kung bakit, at nandiyan ang <span class="str">Susunod na opsyon: umalis bago mag-5:45</span> kung maiwan ka.',
      },
    ],
    remembers:
      "Naaalala nito ang mga biyahe mo, kaya kusa nitong ipinapakita ang papunta sa umaga at ang pauwi sa gabi. Isang tap lang para baligtarin.",
    roundsDown:
      "Pababa ito mag-round, hindi pataas. Hindi ka kailanman bibigyan ng dagdag na oras ng naantalang barko.",

    whereH: "Saan ka man sumulyap.",
    whereHtml:
      'Ipinapakita ng mga widget ang oras ng pag-alis, gaya ng <span class="str">Alis 5:00</span>, kaya tama sila kahit hindi sila makapag-refresh bawat minuto.',
    alt: {
      widgetLight: "Maliit na widget, light: Alis 5:00, 5:20 na ferry papuntang Alameda Seaplane. Demo na iskedyul.",
      widgetDark: "Maliit na widget, dark: Alis 5:00, 5:20 na ferry papuntang Alameda Seaplane. Demo na iskedyul.",
      liveActivity:
        "Live Activity: San Francisco papuntang Alameda Seaplane. Umalis sa loob ng 11:39. Umalis bago mag-5:00 · 5:20 na ferry. Demo na iskedyul.",
      android:
        "WhenBoat sa Android, naka-dark mode. Gabi, mula San Francisco Ferry Building papuntang Alameda Seaplane Lagoon Ferry Terminal. Umalis sa loob ng 12 min. Umalis sa trabaho bago mag-5:00 · 5:20 na ferry. Susunod na opsyon: umalis bago mag-5:45. May paalala · 5:00 PM. Lakad 15 min + 5 min na palugit · Demo na iskedyul.",
      ipad: "WhenBoat sa iPad: ang orasan, umalis sa loob ng 12 min, umalis sa trabaho bago mag-5:00 · 5:20 na ferry, katabi ang buong iskedyul mula San Francisco papuntang Alameda Seaplane, bawat barko may oras ng pagdating. Demo na iskedyul.",
      watch:
        "WhenBoat sa Apple Watch: San Francisco papuntang Alameda Seaplane. Umalis sa loob ng 12 min. Umalis sa trabaho bago mag-5:00, 5:20 na ferry. Susunod na opsyon: umalis bago mag-5:45. Demo na iskedyul.",
      mac: "Ang window ng WhenBoat na nakabukas sa ilalim ng barko nito sa menu bar ng Mac, naka-dark mode, 12:35 PM ng Linggo. Mula San Francisco Ferry Building papuntang Alameda Seaplane Lagoon Ferry Terminal: wala nang barko ngayon. Susunod: bukas, 6:55 AM na ferry · umalis bago mag-6:40 AM. Pagkatapos, ang mga biyahe ng 6:55, 7:50 at 8:45, umalis nang 6:40, 7:35 at 8:30.",
      reminder:
        "Pag-set ng alerto sa iPhone: mula San Francisco Ferry Building papuntang Alameda Seaplane Lagoon Ferry Terminal, ang 5:20 PM na ferry sa Lun, Dis 7. Biyahe papunta sa terminal 15 min, palugit sa pagsakay 5 min, tunog busina ng barko. Alerto nang 5:00 PM. Naka-set ang busina ng barko sa 5:00 PM. Demo na iskedyul.",
      woodstock:
        "Woodstock by WhenBoat sa iPhone, navy na may dilaw na barko. Papuntang Oakland, mula Alameda Landing papuntang Jack London Square. Umalis sa loob ng 12 min. Umalis bago mag-5:16 · 5:26 na ferry. Susunod na opsyon: umalis bago mag-5:38. Pagkatapos, ang mga biyahe ng 5:26, 5:48 at 6:10.",
      web: "Ang web board ng WhenBoat sa isang browser: mula San Francisco Ferry Building papuntang Alameda Seaplane Lagoon Ferry Terminal, may alok na gamitin ang lokasyon mo. Umalis sa loob ng 12 min. Umalis bago mag-5:00 · 5:20 na ferry. Susunod na opsyon: umalis bago mag-5:45. Katabi nito, ang iskedyul ng Lunes, Dis 7, bawat barko may oras ng pagdating. Demo na iskedyul.",
      woodstockAndroid:
        "Woodstock by WhenBoat sa Android, naka-dark mode. Papuntang Oakland, mula Alameda Landing papuntang Jack London Square. Umalis sa loob ng 12 min. Umalis bago mag-5:16 · 5:26 na ferry. Susunod na opsyon: umalis bago mag-5:38. Pagkatapos, ang mga biyahe ng 5:26, 5:48 at 6:10. 8 min papunta sa daungan + 2 min na palugit · Demo na iskedyul.",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> Mga widget, light o dark, at countdown kapag nag-set ka ng alerto.",
      androidHtml: "<b>Android</b> Parehong sagot, naka-dark mode, may mga widget at Quick Settings tile pa.",
      ipadHtml: "<b>iPad</b> Ang orasan katabi ang buong iskedyul.",
      watchHtml: "<b>Apple Watch</b> Ang sagot sa pulso mo, at sa watch face mo.",
      mac: "Sa Mac, nasa menu bar.",
      reminder: "Pag-set ng alerto sa iPhone, gamit ang demo na iskedyul: ang busina ng barko, nang 5:00 PM.",
      woodstock: "Woodstock by WhenBoat sa iPhone.",
      web: "Ang buong board sa kahit anong browser, gamit ang demo na iskedyul.",
      woodstockAndroid: "Woodstock by WhenBoat sa Android, gamit ang demo na iskedyul.",
    },
    macClock: "Lin 12:35 PM",
    mac: "Mac",
    macHtml:
      'Isang maliit na orasan sa menu bar: <span class="str">12 min</span>, o <span class="str">Alis 5:00</span>. I-click para makita ang buong sagot.',
    web: "Web",
    webHtml:
      'Ang buong board sa kahit anong browser sa <a href="{board}" class="link">whenboat.app</a>. Walang kailangang i-install.',

    hornH: "Tuut-tuut. Oras na para umalis.",
    hornHtml: [
      'I-tap ang kahit anong biyahe at piliin ang <span class="font-semibold text-ink">Paalalahanan akong umalis</span>. Sa oras ng pag-alis mo, tutunog sa phone mo ang maikling busina ng barko, isang totoong recording: dalawang magiliw na tuut. Ayaw mo? Piliin ang Tahimik.',
      'Naka-schedule ang alerto sa phone mo, kaya tutunog ito kahit sarado ang app at walang signal. Sasabihin lang ng WhenBoat ang <span class="str">Naka-set ang busina ng barko sa 5:00 PM</span> kapag talagang tinanggap na ito ng phone mo. May tap din sa relo mo.',
      "Sa web board, gumagana ang mga alerto habang nakabukas ang page.",
    ],
    playHorn: "Patugtugin ang busina",
    hornCaptions: "Paglalarawan ng tunog (Ingles)",

    privH: "Hindi ka nito kailangang kilalanin.",
    priv: [
      { b: "Walang account.", rest: "Walang kailangang i-sign up." },
      {
        b: "Sa iyo ang lokasyon mo.",
        rest: "Opsyonal ang lokasyon. I-on ito at hahanapin ng WhenBoat ang pinakamalapit mong terminal at kukuwentahin kung kailan ka dapat umalis, habang nakabukas ito at habang may biyaheng sinimulan mo gamit ang Papunta na ako. Hindi ito nag-iimbak ng coordinates at hindi nito ipinapadala kahit saan ang lokasyon mo maliban kung i-on mo ang Mas eksaktong oras.",
      },
      {
        b: "Sa device mo lang ang mga setting mo.",
        rest: "Hindi kailanman ina-upload ang mga terminal mo, bilis mo, mga biyaheng naaalala nito at mga alerto mo.",
      },
      { b: "Walang ads, walang tracking, walang third-party analytics.", rest: "" },
    ],
    privCount:
      "Wala ring binibilang: hindi nagpapadala ang WhenBoat ng usage data, kahit anonymous na bilang ng mga rutang tinitingnan mo. Kung mag-alok man nito ang susunod na bersyon, naka-off ito maliban kung i-on mo.",
    privLink: "Basahin ang privacy policy (Ingles)",

    freeH: "Libre. Iyon lang.",
    free: "Walang bayad, walang subscription, walang ads. Ang WhenBoat ay isang maliit at independiyenteng proyekto para sa mga sumasakay ng barko.",

    whyH: "Bakit ko ginawa ang WhenBoat.",
    whyHtml: [
      "Sinasabi ng ibang app kung kailan aalis ang ferry. Gusto ko ng app na nagsasabi kung kailan ako dapat umalis para maabutan ito.",
      'Libre ang WhenBoat, hindi ko ito pinagkakakitaan, at <a class="link" href="{source}">open source ang code nito</a>. Ginawa ko ito dahil mahal ko ito, isang liham ng pagmamahal sa ferry. Bago pa ito at patuloy ko pa itong binubuo, kaya kung pinaaalis ka nito nang masyadong maaga o masyadong gipit, gusto kong malaman.',
    ],
    madeHtml:
      'Ginawa nang may pagmamahal sa Alameda, CA ni <a href="{author}" class="link">Zac Bowling</a>. Suportahan ang gawa ko: <a href="{coffee}" class="link">ilibre mo ako ng kape</a>.',

    woodH: "Kilalanin ang Woodstock by WhenBoat.",
    wood: "Ang Oakland–Alameda Water Shuttle ay isang maliit na dilaw na barko: ang Woodstock. Kaya may sarili rin itong maliit na dilaw na app. Isang tap para sa direksyon mo, isang sagot kung kailan aalis.",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "Sumasakay sa Water Shuttle?",
      body: "Ang Woodstock by WhenBoat ay sariling maliit na dilaw na app ng Oakland–Alameda Water Shuttle.",
      more: "Kilalanin ang Woodstock",
    },

    ossH: "Open source, para masuri mo ang gawa namin.",
    ossHtml: [
      "Pampubliko ang code ng WhenBoat. Basahin kung paano eksaktong kinukuwenta nito ang oras ng pag-alis mo, at tingnan mismo na hindi kailanman umaalis sa phone mo ang mga biyahe mo.",
      'Nasa isang set ng mga test case na mano-manong isinulat ang mga patakaran, at pumapasa rito ang mga bersyon sa iPhone, Android at web, kaya pareho ang ibig sabihin ng <span class="str">Umalis dito sa loob ng 12 min</span> kahit saan. Native ang bawat app: Swift, Kotlin at TypeScript. Para tumulong, magsimula sa mga patakaran, tapos pumili ng platform.',
    ],
    ossLink: "Tingnan ang code",

    faqH: "Mga Tanong",
    faq: [
      {
        q: "Aling mga ferry ang sakop nito?",
        html: "San Francisco Bay Ferry, bawat ruta sa nailathala nitong iskedyul. Kasama ang San Francisco Ferry Building, Alameda (Main Street at Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo at Mare Island, pati ang Oakland–Alameda Water Shuttle. At Golden Gate Ferry, sa pagitan ng Ferry Building at Larkspur, Sausalito, Tiburon at Angel Island. Ang Angel Island Tiburon Ferry, sa pagitan ng Tiburon at Angel Island. At ang Treasure Island Ferry, sa pagitan ng Ferry Building at Treasure Island. Hindi kasama ang ibang ferry operator.",
      },
      {
        q: "Opisyal ba ang WhenBoat?",
        html: "Hindi. Independiyenteng proyekto ang WhenBoat. Hindi ito kaanib o inendorso ng San Francisco Bay Ferry, WETA, Golden Gate Ferry, Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC o 511. Ginagamit nito ang mga iskedyul na inilalathala ng mga operator. Para sa mga abiso sa serbisyo, ang operator ang laging may huling salita.",
      },
      {
        q: "Saan galing ang mga oras, at gaano katumpak ang mga ito?",
        html: 'Mula sa mga iskedyul na inilalathala ng mga operator, walang binagong oras. Sa kanilang website lang inilalathala ng Angel Island Tiburon Ferry at Treasure Island Ferry ang kanilang iskedyul, kaya kinokopya ito ng WhenBoat nang mano-mano. Sa ilalim ng bawat sagot, sinasabi ng WhenBoat kung aling operator ang pinagmulan ng mga oras na ipinapakita nito. Kung maubos ang kalendaryo ng Golden Gate Ferry bago mailathala ang susunod, patuloy na ipinapakita ng WhenBoat ang karaniwan nitong lingguhang iskedyul nang limitadong panahon at sinasabi ito. Pababa mag-round ang WhenBoat, kaya hindi ka nito sasabihang mas marami kang oras kaysa sa totoo. Kapag hindi nito matiyak ang data, sinasabi nito ang <span class="str">Luma na ang iskedyul</span> sa halip na manghula. Kasingtumpak lang ng mga minutong ibinibigay mo ang oras ng pag-alis mo, kaya orasan mo ang lakad mo nang isang beses.',
      },
      {
        q: "Gumagana ba ito offline?",
        html: "Oo. May kasamang iskedyul ang mga app, kaya sumasagot sila mula sa unang bukas, kahit naka-airplane mode, at nire-refresh ito kapag kaya. Naka-schedule sa phone mo ang mga alerto, kaya tumutunog sila kahit walang signal. Patuloy na gumagana ang web board kapag na-load na ito at naaalala nito ang humigit-kumulang isang linggong iskedyul. Kung matagal nang offline ang isang device hanggang maubos ang iskedyul nito, sasabihin nito.",
      },
      { q: "Magkano ito?", html: "Wala. Walang bayad, walang subscription, walang ads." },
      {
        q: "Sino ang gumagawa ng WhenBoat?",
        html: 'Ginawa nang may pagmamahal sa Alameda, CA ni <a href="{author}" class="link">Zac Bowling</a>. Suportahan ang gawa ko: <a href="{coffee}" class="link">ilibre mo ako ng kape</a>. Libre ito, walang ads, at <a href="{source}" class="link">open source</a>.',
      },
      {
        q: "Ano ang alam ng WhenBoat tungkol sa akin?",
        html: 'Halos wala. Walang account. Opsyonal ang lokasyon: ginagamit ito ng WhenBoat sa device mo habang nakabukas ito at habang may biyaheng sinimulan mo gamit ang Papunta na ako. Sa device mo lang ang lokasyon mo maliban kung i-on mo ang Mas eksaktong oras, at walang iniimbak na coordinates ang WhenBoat. Nasa device mo rin ang mga biyaheng naaalala nito at ang mga alerto mo. Gaya ng kahit anong app o website, nakikita ng host namin (Cloudflare) ang IP address mo kapag dina-download ang iskedyul. Hindi nagpapadala ang WhenBoat ng usage data, kahit anonymous na bilang ng mga rutang ginagamit mo. <a href="/privacy" class="link" hreflang="en">Privacy policy (Ingles)</a>.',
      },
      {
        q: "May Android app ba? Magagamit ko ba ito sa web?",
        html: 'Pareho. Nasa <a href="{googlePlay}" class="link">Google Play</a> ang WhenBoat para sa Android, at nasa <a href="{appStore}" class="link">App Store</a> para sa iPhone, iPad, Mac at Apple Watch. Nasa dalawang store rin ang Woodstock by WhenBoat, para sa iPhone, iPad at Android. Kailangan ng mga app ang iOS 18, macOS 15, watchOS 11 o Android 10, o mas bago. Gumagana na ngayon ang web board sa kahit anong kasalukuyang browser sa <a href="{board}" class="link">whenboat.app</a>.',
      },
      {
        q: "Paano kung naantala o kanselado ang isang barko?",
        html: 'Sa ngayon, hindi ito malalaman ng WhenBoat. Hindi pa naka-on ang mga live update, kaya ipinapakita nito ang mga oras sa iskedyul, at sinasabi ng linya sa ilalim ng sagot kung kanino ito (<span class="str">Iskedyul ng San Francisco Bay Ferry</span>). Tingnan ang mga abiso ng operator, lalo na kapag masama ang panahon, sa mga holiday at para sa huling barko. Kapag dumating ang mga live update, hindi ka pa rin bibigyan ng dagdag na oras ng pagkaantala, at aalisin sa sagot ang kanseladong barko, kasama ang alerto nito.',
      },
    ],
  },
  clock: {
    tryIt: "Subukan. Piliin ang barko mo.",
    example: "Halimbawa: {time}",
    now: "Ngayon: {time}",
    whenToLeave: "Kailan aalis",
    nextSailings: "Mga susunod na biyahe",
    margin: "Palugit",
    pinLabel: "Ipakita ang isang karaniwang araw nang {time}",
    pinHint: "Kapag naka-off, ang totoong oras ang gamit.",
    failed:
      "Hindi na-load ang iskedyul, kaya nananatili ang orasan sa isang gabi ng karaniwang araw. Nasa web board ang barko mo.",
    saidFlip: "Binaligtad ang direksyon. ",
    saidPinned: "Ipinapakita ang isang karaniwang araw. ",
    saidReal: "Ipinapakita ang totoong oras. ",
  },
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "Para sa iPhone, iPad, Mac, Apple Watch at Android.",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "Para sa iPhone, iPad at Android.",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "{app} sa App Store",
    heardGooglePlay: "{app} sa Google Play",
  },
  beta: {
    h: "Mauna sa mga bagong bersyon.",
    intro:
      "Nauuna sa beta ang mga bagong bersyon bago sa App Store: ang WhenBoat sa iPhone, iPad at Mac, at ang Woodstock sa iPhone at iPad, sa pamamagitan ng TestFlight ng Apple. Iwan ang email mo at ipapadala namin ang mga link. Hindi pa bukas ang beta ng Android: i-check ang Android at ang paminsan-minsang balita, at mag-e-email kami kapag bukas na ito.",
    email: "Email",
    useOn: "Gagamitin ko ito sa",
    iphone: "iPhone at iPad",
    updates: "Padalhan ako ng paminsan-minsang balita",
    honeypot: "Iwanang blangko",
    submit: "Ipadala sa akin ang mga beta link",
    note: "Gagamitin lang ang email mo para sa beta, at may unsubscribe link ang bawat email.",
    thanks: "Salamat. Nasa listahan ka na.",
    thanksBody:
      "Ipinapadala na namin sa email mo ang mga TestFlight link. Narito rin ang mga ito ngayon. Buksan ang isa sa iPhone, iPad o Mac mo; kailangan mo ang libreng TestFlight app ng Apple.",
    problemH: "Hindi iyon natuloy.",
    problemBody: "Tingnan ang email address mo at subukan ulit pagkalipas ng isang minuto.",
    whenboatFor: "iPhone, iPad at Mac",
    joinWhenboat: "Sumali sa WhenBoat beta",
    woodstockFor: "Ang Oakland–Alameda Water Shuttle, sa iPhone at iPad",
    joinWoodstock: "Sumali sa Woodstock beta",
    emailLangNote: "Nasa Ingles muna ang mga email namin sa ngayon.",
    thanksTitle: "Salamat · WhenBoat",
    thanksDescription: "Nasa listahan ka na ng WhenBoat beta.",
    backHome: "Bumalik sa WhenBoat",
    tryAgainTitle: "Subukan ulit · WhenBoat",
    tryAgainDescription: "Hindi natuloy ang pag-sign up sa WhenBoat beta.",
    backToSignup: "Bumalik sa sign-up",
    unsubscribeTitle: "Mag-unsubscribe · WhenBoat",
    unsubscribeDescription: "Itigil ang mga email ng WhenBoat beta.",
    unsubscribeH: "Itigil ang mga email ng WhenBoat beta?",
    unsubscribeBody: "Hindi na kami mag-e-email sa address na ito tungkol sa beta, kasama ang mga balita.",
    unsubscribeButton: "Mag-unsubscribe",
    deleteHtml:
      'Para mabura rin ang address mo sa listahan, mag-email sa <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
    unsubscribedTitle: "Naka-unsubscribe · WhenBoat",
    unsubscribedDescription: "Hindi ka na makakatanggap ng mga email ng WhenBoat beta.",
    unsubscribedH: "Naka-unsubscribe ka na.",
    unsubscribedHtml:
      'Hindi na mag-e-email sa iyo ang WhenBoat tungkol sa beta. Para mabura rin ang address mo sa listahan, mag-email sa <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
  },
  notFound: {
    title: "Hindi nahanap · WhenBoat",
    description: "Walang ganitong pahina.",
    h: "Walang ganitong pahina.",
    html: 'Subukan ang <a class="link" href="{home}">home page ng WhenBoat</a>, o <a class="link" href="{board}">buksan ang web board</a> para sa barko mo.',
  },
};

export default tl;
