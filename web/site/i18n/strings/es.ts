// whenboat.com in Spanish (Latin American, `tú`). Machine translation; its
// native-speaker check is tracked in docs/localization.md, Status.
import type { Strings } from "./en";

const es: Strings = {
  site: {
    skip: "Ir al contenido",
    home: "Inicio de WhenBoat",
    openBoard: "Abrir la versión web",
    language: "Idioma",
    footer: "Pie de página",
    openOnWeb: "Abrir WhenBoat en la web",
    privacy: "Privacidad",
    terms: "Términos",
    licenses: "Licencias",
    support: "Soporte",
    assistants: "Para asistentes de IA",
    sourceCode: "Código fuente",
    independent:
      "WhenBoat es independiente. No está afiliado a San Francisco Bay Ferry, WETA, Golden Gate Ferry, el Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC ni 511, ni cuenta con su respaldo.",
    checkNotices: "Revisa los avisos del operador antes de viajar.",
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    legalNote:
      "Las páginas de privacidad, términos, licencias y soporte están en inglés, y el texto en inglés es el que rige.",
  },
  home: {
    title: "WhenBoat: cuándo salir para el ferry",
    description:
      "WhenBoat te dice cuándo salir para tu próximo barco de San Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry o Treasure Island Ferry. Gratis, privado y funciona sin conexión.",
    hero: ["No cuándo sale el barco.", "Cuándo sales tú."],
    lede: "WhenBoat convierte los horarios de San Francisco Bay Ferry, Golden Gate Ferry y los ferris de Angel Island y Treasure Island en una sola respuesta: cuánto tiempo te queda antes de salir. Gratis, privado y funciona sin conexión.",
    clockNote: "Mismo horario, mismas reglas que las apps.",
    noscriptHtml:
      'Esta es la respuesta para una tarde entre semana. Activa JavaScript para probar el reloj, o <a class="link" href="{board}">abre la versión web</a>.',

    howH: "Tres pasos y un solo número.",
    sumSpoken:
      "Por ejemplo: el ferry de las 5:20, menos 15 minutos hasta la terminal, menos 5 minutos de margen, da las 5:00, cuando sales.",
    sum: {
      ferry: "ferry",
      walk: "15 min",
      toTerminal: "hasta la terminal",
      margin: "5 min",
      marginLabel: "margen",
      youLeave: "sales",
    },
    steps: [
      {
        h: "Elige tu barco.",
        html: "Dónde subes y adónde vas. Cualquier ruta de San Francisco Bay Ferry o Golden Gate Ferry, de Tiburon a Angel Island, o el ferry de Treasure Island.",
      },
      {
        h: "Di cuánto tardas.",
        html: "Tu trayecto a pie, en bici o en auto hasta la terminal, más unos minutos de margen. En las apps puedes medir tu caminata una vez y usar ese tiempo.",
      },
      {
        h: "Sal cuando te diga.",
        html: 'WhenBoat hace los cálculos con el horario y lleva la cuenta regresiva hasta el momento de salir: <span class="str">Sal de aquí en 12 min</span>. Debajo, <span class="str">Sal del trabajo a más tardar a las 5:00 · inicio de viaje a las 5:20</span> explica por qué, y <span class="str">Otra opción: sal a las 5:45</span> está ahí por si lo pierdes.',
      },
    ],
    remembers:
      "Recuerda los viajes que haces, así que te muestra la ida por la mañana y la vuelta por la tarde, sin que hagas nada. Con un toque cambias el sentido.",
    roundsDown: "Redondea hacia abajo, nunca hacia arriba. Un barco retrasado nunca te da tiempo extra.",

    whereH: "Dondequiera que mires.",
    whereHtml:
      'Los widgets muestran la hora de salir, como <span class="str">Sal 5:00</span>, así que aciertan aunque no puedan actualizarse cada minuto.',
    alt: {
      widgetLight:
        "Widget pequeño, modo claro: Sal 5:00, inicio de viaje a las 5:20 hacia Alameda Seaplane. Horario de demostración.",
      widgetDark:
        "Widget pequeño, modo oscuro: Sal 5:00, inicio de viaje a las 5:20 hacia Alameda Seaplane. Horario de demostración.",
      liveActivity:
        "Actividad en vivo: de San Francisco a Alameda Seaplane. Sal en 11:39. Sal a más tardar a las 5:00 · inicio de viaje a las 5:20. Horario de demostración.",
      android:
        "WhenBoat en Android, en modo oscuro. Por la tarde, de San Francisco Ferry Building a Alameda Seaplane Lagoon Ferry Terminal. Sal en 12 min. Sal del trabajo a más tardar a las 5:00 · inicio de viaje a las 5:20. Otra opción: sal a las 5:45. Recordatorio a las 5:00 p. m. A pie 15 min + 5 min de margen · Horario de demostración.",
      ipad: "WhenBoat en iPad: el reloj, Sal en 12 min, Sal del trabajo a más tardar a las 5:00 · inicio de viaje a las 5:20, junto al horario completo de San Francisco a Alameda Seaplane, cada barco con su llegada. Horario de demostración.",
      watch:
        "WhenBoat en Apple Watch: de San Francisco a Alameda Seaplane. Sal en 12 min. Sal del trabajo a más tardar a las 5:00, inicio de viaje a las 5:20. Otra opción: sal a las 5:45. Horario de demostración.",
      mac: "La ventana de WhenBoat abierta bajo su barco en la barra de menús del Mac, en modo oscuro, a las 12:35 p. m. de un domingo. De San Francisco Ferry Building a Alameda Seaplane Lagoon Ferry Terminal: no hay más barcos hoy. Siguiente: inicio de viaje mañana a las 6:55 a. m. · sal a más tardar a las 6:40 a. m. Luego las salidas de las 6:55, 7:50 y 8:45: sal a las 6:40, 7:35 y 8:30.",
      reminder:
        "Programar una alerta en iPhone: de San Francisco Ferry Building a Alameda Seaplane Lagoon Ferry Terminal, el ferry de las 5:20 p. m. del lunes 7 de diciembre. Trayecto a la terminal 15 min, margen para abordar 5 min, sonido bocina de barco. Alerta a las 5:00 p. m. Bocina de barco programada para las 5:00 p. m. Horario de demostración.",
      woodstock:
        "Woodstock by WhenBoat en iPhone, azul marino con un barco amarillo. Hacia Oakland, de Alameda Landing a Jack London Square. Sal en 12 min. Sal a más tardar a las 5:16 · inicio de viaje a las 5:26. Otra opción: sal a las 5:38. Luego las salidas de las 5:26, 5:48 y 6:10.",
      web: "La versión web de WhenBoat en un navegador: de San Francisco Ferry Building a Alameda Seaplane Lagoon Ferry Terminal, con la opción de usar tu ubicación. Sal en 12 min. Sal a más tardar a las 5:00 · inicio de viaje a las 5:20. Otra opción: sal a las 5:45. Al lado, el horario del lunes 7 de diciembre, cada barco con su llegada. Horario de demostración.",
      woodstockAndroid:
        "Woodstock by WhenBoat en Android, en modo oscuro. Hacia Oakland, de Alameda Landing a Jack London Square. Sal en 12 min. Sal a más tardar a las 5:16 · inicio de viaje a las 5:26. Otra opción: sal a las 5:38. Luego las salidas de las 5:26, 5:48 y 6:10. 8 min al muelle + 2 min de margen · Horario de demostración.",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> Widgets, claros u oscuros, y una cuenta regresiva cuando pones una alerta.",
      androidHtml:
        "<b>Android</b> La misma respuesta, en modo oscuro, más widgets y un mosaico de Configuración rápida.",
      ipadHtml: "<b>iPad</b> El reloj junto al horario completo.",
      watchHtml: "<b>Apple Watch</b> La respuesta en tu muñeca y en la carátula de tu reloj.",
      mac: "En el Mac, en la barra de menús.",
      reminder: "Programando la alerta en iPhone, con el horario de demostración: la bocina de barco, a las 5:00 p. m.",
      woodstock: "Woodstock by WhenBoat en iPhone.",
      web: "El tablero completo en cualquier navegador, con el horario de demostración.",
      woodstockAndroid: "Woodstock by WhenBoat en Android, con el horario de demostración.",
    },
    macClock: "dom 12:35 p. m.",
    mac: "Mac",
    macHtml:
      'Un pequeño reloj en la barra de menús: <span class="str">12 min</span>, o <span class="str">Sal 5:00</span>. Haz clic para ver la respuesta completa.',
    web: "Web",
    webHtml:
      'El tablero completo en cualquier navegador en <a href="{board}" class="link">whenboat.app</a>. Nada que instalar.',

    hornH: "¡Tuu-tuu! Hora de salir.",
    hornHtml: [
      'Toca cualquier salida y elige <span class="font-semibold text-ink">Recuérdame salir</span>. A tu hora de salida, tu teléfono reproduce una bocina de barco corta, una grabación real: dos toques de bocina amistosos. ¿Prefieres que no? Elige Silencioso.',
      'La alerta se programa en tu teléfono, así que suena con la app cerrada y sin señal. WhenBoat solo dice <span class="str">Bocina de barco programada para las 5:00 p. m.</span> cuando tu teléfono de verdad la aceptó. Tu reloj recibe un toque.',
      "En la versión web, las alertas funcionan mientras la página está abierta.",
    ],
    playHorn: "Escuchar la bocina",
    hornCaptions: "Descripción del sonido (en inglés)",

    privH: "No necesita conocerte.",
    priv: [
      { b: "Sin cuenta.", rest: "No tienes que registrarte en nada." },
      {
        b: "Tu ubicación es tuya.",
        rest: "La ubicación es opcional. Actívala y WhenBoat encuentra tu terminal más cercana y calcula cuándo tienes que salir, mientras la app está abierta y durante un viaje que empiezas con Voy en camino. No guarda coordenadas y no envía tu ubicación a ningún lado, a menos que actives Tiempos más exactos.",
      },
      {
        b: "Tus ajustes se quedan en tu dispositivo.",
        rest: "Tus terminales, tu ritmo, los viajes que recuerda y tus alertas nunca se suben.",
      },
      { b: "Sin anuncios, sin rastreo, sin analítica de terceros.", rest: "" },
    ],
    privCount:
      "Tampoco se cuenta nada: WhenBoat no envía datos de uso, ni siquiera un conteo anónimo de las rutas que consultas. Si alguna versión futura lo ofrece, estará desactivado a menos que tú lo actives.",
    privLink: "Lee la política de privacidad (en inglés)",

    freeH: "Gratis. Así de simple.",
    free: "Sin precio, sin suscripción, sin anuncios. WhenBoat es un proyecto pequeño e independiente para la gente que viaja en barco.",

    whyH: "Por qué hice WhenBoat.",
    whyHtml: [
      "Otras apps me dicen cuándo sale el ferry. Yo quería una que me dijera cuándo tengo que salir yo para alcanzarlo.",
      'WhenBoat es gratis, no busco ganar dinero con ella y <a class="link" href="{source}">el código es abierto</a>. La hice por gusto, como una carta de amor al ferry. Es nueva y la sigo construyendo, así que si te dice que salgas demasiado temprano o te deja muy justo, quiero saberlo.',
    ],
    madeHtml:
      'Hecho con amor en Alameda, CA por <a href="{author}" class="link">Zac Bowling</a>. Apoya mi trabajo <a href="{coffee}" class="link">invitándome un café</a>.',

    woodH: "Conoce Woodstock by WhenBoat.",
    wood: "El Oakland–Alameda Water Shuttle es un pequeño barco amarillo: el Woodstock. Por eso tiene su propia app amarilla. Un toque para elegir el sentido, una respuesta para cuándo salir.",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "¿Viajas en el Water Shuttle?",
      body: "Woodstock by WhenBoat es la pequeña app amarilla del Oakland–Alameda Water Shuttle.",
      more: "Conoce Woodstock",
    },

    ossH: "Código abierto, para que revises nuestro trabajo.",
    ossHtml: [
      "El código de WhenBoat es público. Lee exactamente cómo calcula tu hora de salida y comprueba tú mismo que tus viajes nunca salen de tu teléfono.",
      'Las reglas viven en un conjunto de casos de prueba escritos a mano que pasan las versiones de iPhone, Android y web, así que <span class="str">Sal de aquí en 12 min</span> significa lo mismo en todas partes. Cada app es nativa: Swift, Kotlin y TypeScript. Para ayudar, empieza por las reglas y luego elige una plataforma.',
    ],
    ossLink: "Ver el código",

    faqH: "Preguntas",
    faq: [
      {
        q: "¿Qué ferris cubre?",
        html: "San Francisco Bay Ferry, todas las rutas de su horario publicado. Eso incluye San Francisco Ferry Building, Alameda (Main Street y Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo y Mare Island, además del Oakland–Alameda Water Shuttle. Y Golden Gate Ferry, entre el Ferry Building y Larkspur, Sausalito, Tiburon y Angel Island. El Angel Island Tiburon Ferry, entre Tiburon y Angel Island. Y el Treasure Island Ferry, entre el Ferry Building y Treasure Island. No incluye otros operadores de ferry.",
      },
      {
        q: "¿WhenBoat es oficial?",
        html: "No. WhenBoat es un proyecto independiente. No está afiliado a San Francisco Bay Ferry, WETA, Golden Gate Ferry, el Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC ni 511, ni cuenta con su respaldo. Usa los horarios que publican los operadores. Para avisos de servicio, el operador siempre tiene la última palabra.",
      },
      {
        q: "¿De dónde salen las horas y qué tan exactas son?",
        html: 'De los horarios que publican los operadores, sin cambiar ninguna hora. Angel Island Tiburon Ferry y Treasure Island Ferry publican los suyos solo en sus sitios web, así que WhenBoat los copia a mano. Debajo de cada respuesta, WhenBoat nombra al operador cuyas horas muestra. Si el calendario de Golden Gate Ferry se acaba antes de que publiquen el siguiente, WhenBoat sigue mostrando su horario semanal habitual por un tiempo limitado y lo dice. WhenBoat redondea hacia abajo, así que nunca te dice que tienes más tiempo del que tienes. Cuando no puede verificar los datos, dice <span class="str">Horario vencido</span> en lugar de adivinar. La precisión de tu hora de salida depende de los minutos que le indiques, así que mide tu caminata una vez.',
      },
      {
        q: "¿Funciona sin conexión?",
        html: "Sí. Las apps traen el horario incluido, así que responden desde el primer uso, incluso en modo avión, y lo actualizan cuando pueden. Las alertas se programan en tu teléfono, así que suenan sin señal. La versión web sigue funcionando una vez cargada y recuerda alrededor de una semana de horario. Si un dispositivo pasa tanto tiempo sin conexión que su horario se acaba, lo dice.",
      },
      { q: "¿Cuánto cuesta?", html: "Nada. Sin precio, sin suscripción, sin anuncios." },
      {
        q: "¿Quién hace WhenBoat?",
        html: 'Hecho con amor en Alameda, CA por <a href="{author}" class="link">Zac Bowling</a>. Apoya mi trabajo <a href="{coffee}" class="link">invitándome un café</a>. Es gratis, no tiene anuncios y es de <a href="{source}" class="link">código abierto</a>.',
      },
      {
        q: "¿Qué sabe WhenBoat de mí?",
        html: 'Casi nada. No hay cuenta. La ubicación es opcional: WhenBoat la usa en tu dispositivo mientras la app está abierta y durante un viaje que empiezas con Voy en camino. Tu ubicación se queda en tu dispositivo, a menos que actives Tiempos más exactos, y WhenBoat no guarda coordenadas. Los viajes que recuerda y tus alertas también se quedan en tu dispositivo. Como cualquier app o sitio web, nuestro proveedor de hosting (Cloudflare) ve tu dirección IP cuando se descarga el horario. WhenBoat no envía datos de uso, ni siquiera un conteo anónimo de las rutas que usas. <a href="/privacy" class="link" hreflang="en">Política de privacidad (en inglés)</a>.',
      },
      {
        q: "¿Hay app para Android? ¿Puedo usarlo en la web?",
        html: 'Las dos cosas. WhenBoat está en <a href="{googlePlay}" class="link">Google Play</a> para Android y en el <a href="{appStore}" class="link">App Store</a> para iPhone, iPad, Mac y Apple Watch. Woodstock by WhenBoat también está en las dos tiendas, para iPhone, iPad y Android. Las apps necesitan iOS 18, macOS 15, watchOS 11 o Android 10, o posterior. La versión web ya funciona en cualquier navegador actual en <a href="{board}" class="link">whenboat.app</a>.',
      },
      {
        q: "¿Y si un barco va retrasado o se cancela?",
        html: 'Hoy, WhenBoat no lo sabrá. Las actualizaciones en vivo todavía no están activadas, así que muestra las salidas del horario, y la línea bajo la respuesta dice de quién son (<span class="str">Horario de San Francisco Bay Ferry</span>). Revisa los avisos del operador, sobre todo con mal tiempo, en días festivos y para el último barco. Cuando lleguen las actualizaciones en vivo, un retraso seguirá sin darte tiempo extra, y un barco cancelado desaparecerá de la respuesta, junto con su alerta.',
      },
    ],
  },
  clock: {
    tryIt: "Pruébalo. Elige tu barco.",
    example: "Ejemplo: {time}",
    now: "Ahora: {time}",
    whenToLeave: "Cuándo salir",
    nextSailings: "Próximas salidas",
    margin: "Margen",
    pinLabel: "Mostrar un día entre semana a {time|art} {time}",
    pinHint: "Desactivado, usa la hora real.",
    failed:
      "El horario no se cargó, así que el reloj se queda en una tarde entre semana. La versión web tiene tu barco.",
    saidFlip: "Sentido cambiado. ",
    saidPinned: "Mostrando un día entre semana. ",
    saidReal: "Mostrando la hora real. ",
  },
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "Para iPhone, iPad, Mac, Apple Watch y Android.",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "Para iPhone, iPad y Android.",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "{app} en el App Store",
    heardGooglePlay: "{app} en Google Play",
  },
  beta: {
    h: "Recibe las nuevas versiones primero.",
    intro:
      "Las nuevas versiones llegan a la beta antes que al App Store: WhenBoat en iPhone, iPad y Mac, y Woodstock en iPhone y iPad, a través de TestFlight de Apple. Deja tu correo y te enviamos los enlaces. La beta de Android aún no está abierta: marca Android y “Envíame novedades de vez en cuando”, y te escribiremos cuando abra.",
    email: "Correo electrónico",
    useOn: "Lo usaría en",
    iphone: "iPhone y iPad",
    updates: "Envíame novedades de vez en cuando",
    honeypot: "Deja esto vacío",
    submit: "Envíame los enlaces de la beta",
    note: "Tu correo se usa solo para la beta, y cada correo trae un enlace para darte de baja.",
    thanks: "Gracias. Ya estás en la lista.",
    thanksBody:
      "Te estamos enviando por correo los enlaces de TestFlight. Aquí los tienes también. Abre uno en tu iPhone, iPad o Mac; necesitarás la app gratuita TestFlight de Apple.",
    problemH: "No se pudo completar.",
    problemBody: "Revisa tu correo electrónico y vuelve a intentarlo en un minuto.",
    whenboatFor: "iPhone, iPad y Mac",
    joinWhenboat: "Únete a la beta de WhenBoat",
    woodstockFor: "El Oakland–Alameda Water Shuttle, en iPhone y iPad",
    joinWoodstock: "Únete a la beta de Woodstock",
    emailLangNote: "Por ahora, nuestros correos están en inglés.",
    thanksTitle: "Gracias · WhenBoat",
    thanksDescription: "Ya estás en la lista de la beta de WhenBoat.",
    backHome: "Volver a WhenBoat",
    tryAgainTitle: "Inténtalo de nuevo · WhenBoat",
    tryAgainDescription: "No se pudo completar el registro en la beta de WhenBoat.",
    backToSignup: "Volver al registro",
    unsubscribeTitle: "Darse de baja · WhenBoat",
    unsubscribeDescription: "Dejar de recibir correos de la beta de WhenBoat.",
    unsubscribeH: "¿Dejar de recibir correos de la beta de WhenBoat?",
    unsubscribeBody: "No volveremos a escribir a esta dirección sobre la beta, novedades incluidas.",
    unsubscribeButton: "Darme de baja",
    deleteHtml:
      'Para que también borremos tu dirección de la lista, escribe a <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
    unsubscribedTitle: "Baja confirmada · WhenBoat",
    unsubscribedDescription: "No volverás a recibir correos de la beta de WhenBoat.",
    unsubscribedH: "Te diste de baja.",
    unsubscribedHtml:
      'WhenBoat no volverá a escribirte sobre la beta. Para que también borremos tu dirección de la lista, escribe a <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
  },
  notFound: {
    title: "No encontrada · WhenBoat",
    description: "Esta página no existe.",
    h: "Esta página no existe.",
    html: 'Prueba la <a class="link" href="{home}">página de inicio de WhenBoat</a>, o <a class="link" href="{board}">abre la versión web</a> para tu barco.',
  },
};

export default es;
