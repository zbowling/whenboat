// whenboat.com in Chinese, Traditional script. Machine translation; its
// native-speaker check is tracked in docs/localization.md, Status.
import type { Strings } from "./en";

const zhHant: Strings = {
  site: {
    skip: "跳至主要內容",
    home: "WhenBoat 首頁",
    openBoard: "開啟網頁版",
    language: "語言",
    footer: "頁尾",
    openOnWeb: "在網頁上開啟 WhenBoat",
    privacy: "隱私權",
    terms: "條款",
    licenses: "授權",
    support: "支援",
    assistants: "AI 助理",
    sourceCode: "原始碼",
    independent:
      "WhenBoat 是獨立專案，與 San Francisco Bay Ferry、WETA、Golden Gate Ferry、Golden Gate Bridge, Highway and Transportation District、Angel Island Tiburon Ferry、Treasure Island Ferry、MTC 或 511 均無關聯，也未獲其背書。",
    checkNotices: "出發前請查看營運商的公告。",
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    legalNote: "隱私權、條款、授權和支援頁面僅提供英文版，並以英文內容為準。",
  },
  home: {
    title: "WhenBoat — 知道何時該出發去搭渡輪",
    description:
      "WhenBoat 告訴你何時該出發，趕上下一班 San Francisco Bay Ferry、Golden Gate Ferry、Angel Island Tiburon Ferry 或 Treasure Island Ferry 渡輪。免費、注重隱私，而且離線也能用。",
    hero: ["不是船何時開，", "而是你何時走。"],
    lede: "WhenBoat 把 San Francisco Bay Ferry、Golden Gate Ferry，以及 Angel Island 和 Treasure Island 渡輪的時刻表變成一個答案：你還有多少時間才需要出門。免費、注重隱私，而且離線也能用。",
    clockNote: "與 App 相同的時刻表、相同的規則。",
    noscriptHtml: '這是平日傍晚的答案。開啟 JavaScript 即可試用時鐘，或<a class="link" href="{board}">開啟網頁版</a>。',

    howH: "三個步驟，一個數字。",
    sumSpoken: "例如：5:20 的渡輪，減去到碼頭的 15 分鐘，再減去 5 分鐘緩衝，等於 5:00，就是你出發的時間。",
    sum: {
      ferry: "渡輪",
      walk: "15 分鐘",
      toTerminal: "到碼頭",
      margin: "5 分鐘",
      marginLabel: "緩衝",
      youLeave: "你出發",
    },
    steps: [
      {
        h: "選擇你的船。",
        html: "從哪裡上船、要去哪裡。任何 San Francisco Bay Ferry 或 Golden Gate Ferry 航線、Tiburon 往返 Angel Island，或 Treasure Island 渡輪都可以。",
      },
      {
        h: "告訴它你要多久。",
        html: "你步行、騎車或開車到碼頭的時間，再加上幾分鐘緩衝。在 App 中，你可以實際計時走一次，之後就用這個時間。",
      },
      {
        h: "它說走，你就走。",
        html: 'WhenBoat 幫你算好時刻表，倒數到你該出發的那一刻：<span class="str">12 分鐘後從這裡出發</span>。下方的 <span class="str">5:00 前從公司出發 · 5:20 的渡輪</span> 說明原因，錯過的話還有 <span class="str">下一個選擇：5:45 前出發</span>。',
      },
    ],
    remembers: "它會記住你常走的行程，所以早上自動顯示去程，傍晚自動顯示回程。點一下就能切換方向。",
    roundsDown: "它只會往下取整，絕不往上。誤點的船也不會讓你多出時間。",

    whereH: "隨時一眼就看到。",
    whereHtml:
      '小工具顯示出發的時間，例如 <span class="str">5:00 出發</span>，所以即使無法每分鐘更新，顯示也依然正確。',
    alt: {
      widgetLight: "小型小工具，淺色：5:00 出發，5:20 開往 Alameda Seaplane 的渡輪。示範時刻表。",
      widgetDark: "小型小工具，深色：5:00 出發，5:20 開往 Alameda Seaplane 的渡輪。示範時刻表。",
      liveActivity:
        "即時動態：San Francisco 到 Alameda Seaplane。出發倒數 11:39。5:00 前出發 · 5:20 的渡輪。示範時刻表。",
      android:
        "Android 上的 WhenBoat，深色模式。傍晚，從 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal。12 分鐘後出發。5:00 前從公司出發 · 5:20 的渡輪。下一個選擇：5:45 前出發。已設定提醒 · 下午5:00。步行 15 分鐘 + 5 分鐘緩衝 · 示範時刻表。",
      ipad: "iPad 上的 WhenBoat：時鐘顯示 12 分鐘後出發、5:00 前從公司出發 · 5:20 的渡輪，旁邊是 San Francisco 到 Alameda Seaplane 的完整時刻表，每班船都附抵達時間。示範時刻表。",
      watch:
        "Apple Watch 上的 WhenBoat：San Francisco 到 Alameda Seaplane。12 分鐘後出發。5:00 前從公司出發，5:20 的渡輪。下一個選擇：5:45 前出發。示範時刻表。",
      mac: "Mac 選單列中，WhenBoat 的小船下方開啟的視窗，深色模式，週日 下午12:35。從 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal：今天已無船班。下一班：明天上午6:55 的渡輪 · 上午6:40 前出發。接著是 6:55、7:50 和 8:45 的班次，分別在 6:40、7:35 和 8:30 出發。",
      reminder:
        "在 iPhone 上設定提醒：從 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal，12月7日週一下午5:20 的渡輪。到碼頭 15 分鐘，登船緩衝 5 分鐘，聲音為船笛。下午5:00 提醒。已設定下午5:00 響起船笛。示範時刻表。",
      woodstock:
        "iPhone 上的 Woodstock by WhenBoat，海軍藍配一艘黃色小船。往 Oakland，從 Alameda Landing 到 Jack London Square。12 分鐘後出發。5:16 前出發 · 5:26 的渡輪。下一個選擇：5:38 前出發。接著是 5:26、5:48 和 6:10 的班次。",
      web: "瀏覽器中的 WhenBoat 網頁版：從 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal，並提供使用你的位置。12 分鐘後出發。5:00 前出發 · 5:20 的渡輪。下一個選擇：5:45 前出發。旁邊是 12 月 7 日星期一的時刻表，每班船都附抵達時間。示範時刻表。",
      woodstockAndroid:
        "Android 上的 Woodstock by WhenBoat，深色模式。往 Oakland，從 Alameda Landing 到 Jack London Square。12 分鐘後出發。5:16 前出發 · 5:26 的渡輪。下一個選擇：5:38 前出發。接著是 5:26、5:48 和 6:10 的班次。到碼頭 8 分鐘 + 2 分鐘緩衝 · 示範時刻表。",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> 淺色或深色的小工具，設定提醒後還有倒數。",
      androidHtml: "<b>Android</b> 同樣的答案，深色模式，另有小工具和快速設定方塊。",
      ipadHtml: "<b>iPad</b> 時鐘旁邊就是完整時刻表。",
      watchHtml: "<b>Apple Watch</b> 答案就在你的手腕上，也在錶面上。",
      mac: "在 Mac 的選單列中。",
      reminder: "在 iPhone 上用示範時刻表設定提醒：船笛，下午5:00。",
      woodstock: "iPhone 上的 Woodstock by WhenBoat。",
      web: "任何瀏覽器都能用的完整版，使用示範時刻表。",
      woodstockAndroid: "Android 上的 Woodstock by WhenBoat，使用示範時刻表。",
    },
    macClock: "週日 下午12:35",
    mac: "Mac",
    macHtml:
      '選單列中的小時鐘：<span class="str">12 分鐘</span>，或 <span class="str">5:00 出發</span>。點一下就能看到完整答案。',
    web: "網頁",
    webHtml: '在任何瀏覽器開啟 <a href="{board}" class="link">whenboat.app</a> 就是完整版。不需安裝。',

    hornH: "嘟嘟！該出發了。",
    hornHtml: [
      '點選任一班次，選擇<span class="font-semibold text-ink">提醒我出發</span>。到了出發時間，你的手機會播放一段短短的船笛聲，是真實錄音：兩聲親切的嘟嘟。不想要？選擇靜音。',
      '提醒是排定在你的手機上的，所以即使 App 已關閉、沒有訊號也會響。只有在你的手機確實接受後，WhenBoat 才會顯示 <span class="str">已設定下午5:00 響起船笛</span>。你的手錶會輕震提醒。',
      "在網頁版上，提醒只在頁面開著時有效。",
    ],
    playHorn: "播放船笛",
    hornCaptions: "聲音描述（英文）",

    privH: "它不需要認識你。",
    priv: [
      { b: "不需帳號。", rest: "完全不必註冊。" },
      {
        b: "你的位置由你決定。",
        rest: "位置是選用的。開啟後，WhenBoat 會找出離你最近的碼頭，算出你何時該出發，只在 App 開著時，以及你用「我在路上」開始的行程中使用。它不保存座標，而且除非你開啟「更準確的時間」，否則不會把你的位置傳到任何地方。",
      },
      {
        b: "你的設定留在你的裝置上。",
        rest: "你的碼頭、速度、它記住的行程和你的提醒，從不上傳。",
      },
      { b: "沒有廣告、沒有追蹤、沒有第三方分析。", rest: "" },
    ],
    privCount:
      "也不做任何計數：WhenBoat 不傳送使用資料，連你查看的航線的匿名計數也沒有。如果日後的版本提供這項功能，除非你自己開啟，否則一律關閉。",
    privLink: "閱讀隱私權政策（英文）",

    freeH: "免費，就這樣。",
    free: "沒有付費項目、沒有訂閱、沒有廣告。WhenBoat 是為搭船的人而做的小型獨立專案。",

    whyH: "我為什麼做 WhenBoat。",
    whyHtml: [
      "其他 app 告訴我渡輪幾點開。我想要的是告訴我幾點該出門才趕得上的 app。",
      'WhenBoat 免費，我也不打算靠它賺錢，而且<a class="link" href="{source}">程式碼是開源的</a>。這是我出於熱愛做的，是寫給渡輪的一封情書。它還很新，我仍在繼續做，所以如果它叫你太早出門，或讓你趕得太緊，請告訴我。',
    ],
    madeHtml:
      '由 <a href="{author}" class="link">Zac Bowling</a> 在 Alameda, CA 用愛打造。支持我的作品：<a href="{coffee}" class="link">請我喝杯咖啡</a>。',

    woodH: "認識 Woodstock by WhenBoat。",
    wood: "Oakland–Alameda Water Shuttle 是一艘黃色小船：Woodstock。所以它有自己專屬的黃色小 App。點一下選方向，一個答案告訴你何時出發。",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "搭 Water Shuttle 嗎？",
      body: "Woodstock by WhenBoat 是 Oakland–Alameda Water Shuttle 專屬的黃色小 App。",
      more: "認識 Woodstock",
    },

    ossH: "開放原始碼，讓你親自檢驗。",
    ossHtml: [
      "WhenBoat 的程式碼是公開的。你可以看清楚它如何算出你的出發時間，親自確認你的行程從未離開你的手機。",
      '規則寫在一組手寫的測試案例中，iPhone、Android 和網頁版全都通過，所以 <span class="str">12 分鐘後從這裡出發</span> 在每個地方的意思都一樣。每個 App 都是原生的：Swift、Kotlin 和 TypeScript。想幫忙的話，先從規則開始，再挑一個平台。',
    ],
    ossLink: "查看程式碼",

    faqH: "常見問題",
    faq: [
      {
        q: "涵蓋哪些渡輪？",
        html: "San Francisco Bay Ferry 已公布時刻表中的所有航線，包括 San Francisco Ferry Building、Alameda（Main Street 和 Seaplane Lagoon）、Oakland、Harbor Bay、South San Francisco、Richmond、Vallejo 和 Mare Island，以及 Oakland–Alameda Water Shuttle。還有 Golden Gate Ferry，往返 Ferry Building 與 Larkspur、Sausalito、Tiburon 和 Angel Island。Angel Island Tiburon Ferry，往返 Tiburon 與 Angel Island。以及 Treasure Island Ferry，往返 Ferry Building 與 Treasure Island。不包括其他渡輪營運商。",
      },
      {
        q: "WhenBoat 是官方的嗎？",
        html: "不是。WhenBoat 是獨立專案，與 San Francisco Bay Ferry、WETA、Golden Gate Ferry、Golden Gate Bridge, Highway and Transportation District、Angel Island Tiburon Ferry、Treasure Island Ferry、MTC 或 511 均無關聯，也未獲其背書。它使用各營運商公布的時刻表。服務公告一律以營運商為準。",
      },
      {
        q: "時間從哪裡來？準確嗎？",
        html: '來自各營運商公布的時刻表，沒有更改任何時間。Angel Island Tiburon Ferry 和 Treasure Island Ferry 只在自己的網站上公布時刻表，所以 WhenBoat 以人工方式抄錄。每個答案下方，WhenBoat 都會標明所顯示時間的營運商。如果 Golden Gate Ferry 的班表在下一份公布前就到期，WhenBoat 會在有限時間內繼續顯示其平常的每週班表，並加以說明。WhenBoat 只往下取整，所以絕不會告訴你比實際更多的時間。無法確認資料時，它會顯示 <span class="str">時刻表已過期</span>，而不是用猜的。你的出發時間取決於你給它的分鐘數，所以請實際計時走一次。',
      },
      {
        q: "離線也能用嗎？",
        html: "可以。App 內建時刻表，所以從第一次開啟就能回答，即使在飛航模式下也行，並在有網路時自動更新。提醒排定在你的手機上，所以沒有訊號也會響。網頁版載入後就能持續運作，並記住大約一週的時刻表。如果裝置離線太久，時刻表到期了，它會告訴你。",
      },
      { q: "要多少錢？", html: "完全免費：沒有訂閱，也沒有廣告。" },
      {
        q: "WhenBoat 是誰做的？",
        html: '由 <a href="{author}" class="link">Zac Bowling</a> 在 Alameda, CA 用愛打造。支持我的作品：<a href="{coffee}" class="link">請我喝杯咖啡</a>。免費、沒有廣告，而且<a href="{source}" class="link">開源</a>。',
      },
      {
        q: "WhenBoat 知道我哪些事？",
        html: '幾乎什麼都不知道。不需要帳號。位置是選用的：WhenBoat 只在 App 開著時，以及你用「我在路上」開始的行程中，在你的裝置上使用位置。除非你開啟「更準確的時間」，否則你的位置留在你的裝置上，WhenBoat 不保存座標。它記住的行程和你的提醒也都留在你的裝置上。和任何 App 或網站一樣，我們的主機服務商（Cloudflare）在下載時刻表時會看到你的 IP 位址。WhenBoat 不傳送使用資料，連你使用的航線的匿名計數也沒有。<a href="/privacy" class="link" hreflang="en">隱私權政策（英文）</a>。',
      },
      {
        q: "有 Android App 嗎？可以在網頁上用嗎？",
        html: '兩者都有。Android 版 WhenBoat 已在 <a href="{googlePlay}" class="link">Google Play</a> 上架，iPhone、iPad、Mac 和 Apple Watch 版則在 <a href="{appStore}" class="link">App Store</a>。Woodstock by WhenBoat 也在兩家商店上架，支援 iPhone、iPad 和 Android。App 需要 iOS 18、macOS 15、watchOS 11 或 Android 10 以上版本。網頁版現在就能在任何新版瀏覽器使用：<a href="{board}" class="link">whenboat.app</a>。',
      },
      {
        q: "如果船誤點或取消怎麼辦？",
        html: '目前 WhenBoat 不會知道。即時更新尚未啟用，所以它顯示時刻表上的時間，答案下方那一行會註明時刻表來源（<span class="str">San Francisco Bay Ferry 時刻表</span>）。請查看營運商的公告，尤其是天氣不好、假日和末班船時。即時更新推出後，誤點仍然不會讓你多出時間，而取消的船班會連同其提醒一起從答案中移除。',
      },
    ],
  },
  clock: {
    tryIt: "試試看。選擇你的船。",
    example: "範例：{time}",
    now: "現在：{time}",
    whenToLeave: "何時出發",
    nextSailings: "接下來的班次",
    margin: "緩衝",
    pinLabel: "顯示平日 {time}",
    pinHint: "關閉時使用實際時間。",
    failed: "時刻表未能載入，所以時鐘停在平日傍晚。網頁版有你的船班。",
    saidFlip: "已切換方向。",
    saidPinned: "正在顯示平日。",
    saidReal: "正在顯示實際時間。",
  },
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "支援 iPhone、iPad、Mac、Apple Watch 和 Android。",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "支援 iPhone、iPad 和 Android。",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "App Store 上的 {app}",
    heardGooglePlay: "Google Play 上的 {app}",
  },
  beta: {
    h: "搶先用到新版本。",
    intro:
      "新版本會先透過 Apple 的 TestFlight 推出測試版，再上架 App Store：iPhone、iPad 和 Mac 上的 WhenBoat，以及 iPhone 和 iPad 上的 Woodstock。留下你的電子郵件，我們會把連結寄給你。Android 測試版尚未開放：勾選 Android 和「偶爾寄最新消息給我」，開放時我們會寄信通知你。",
    email: "電子郵件",
    useOn: "我會在這些裝置上使用",
    iphone: "iPhone 和 iPad",
    updates: "偶爾寄最新消息給我",
    honeypot: "請留空",
    submit: "把測試版連結寄給我",
    note: "你的電子郵件只用於測試版，每封郵件都附有取消訂閱連結。",
    thanks: "謝謝，你已加入名單。",
    thanksBody:
      "我們正在把 TestFlight 連結寄給你，這裡也直接提供連結。請在你的 iPhone、iPad 或 Mac 上開啟其中一個連結；你需要 Apple 免費的 TestFlight App。",
    problemH: "沒有成功送出。",
    problemBody: "請確認你輸入的電子郵件地址，一分鐘後再試一次。",
    whenboatFor: "iPhone、iPad 和 Mac",
    joinWhenboat: "加入 WhenBoat 測試版",
    woodstockFor: "Oakland–Alameda Water Shuttle，適用 iPhone 和 iPad",
    joinWoodstock: "加入 Woodstock 測試版",
    emailLangNote: "我們的郵件目前只有英文。",
    thanksTitle: "謝謝 · WhenBoat",
    thanksDescription: "你已加入 WhenBoat 測試版名單。",
    backHome: "回到 WhenBoat",
    tryAgainTitle: "請再試一次 · WhenBoat",
    tryAgainDescription: "WhenBoat 測試版申請未成功送出。",
    backToSignup: "回到申請頁面",
    unsubscribeTitle: "取消訂閱 · WhenBoat",
    unsubscribeDescription: "停止接收 WhenBoat 測試版郵件。",
    unsubscribeH: "停止接收 WhenBoat 測試版郵件？",
    unsubscribeBody: "我們不會再寄任何關於測試版的郵件到這個信箱，包括最新消息。",
    unsubscribeButton: "取消訂閱",
    deleteHtml:
      '如果也想把你的信箱從名單中刪除，請寄信到 <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>。',
    unsubscribedTitle: "已取消訂閱 · WhenBoat",
    unsubscribedDescription: "你不會再收到 WhenBoat 測試版郵件。",
    unsubscribedH: "你已取消訂閱。",
    unsubscribedHtml:
      'WhenBoat 不會再寄關於測試版的郵件給你。如果也想把你的信箱從名單中刪除，請寄信到 <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>。',
  },
  notFound: {
    title: "找不到頁面 · WhenBoat",
    description: "此頁面不存在。",
    h: "此頁面不存在。",
    html: '試試 <a class="link" href="{home}">WhenBoat 首頁</a>，或<a class="link" href="{board}">開啟網頁版</a>查看你的船。',
  },
};

export default zhHant;
