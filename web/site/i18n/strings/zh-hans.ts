// whenboat.com in Chinese, Simplified script. Machine translation; its
// native-speaker check is tracked in docs/localization.md, Status.
import type { Strings } from "./en";

const zhHans: Strings = {
  site: {
    skip: "跳至主要内容",
    home: "WhenBoat 首页",
    openBoard: "打开网页版",
    language: "语言",
    footer: "页脚",
    openOnWeb: "在网页上打开 WhenBoat",
    privacy: "隐私",
    terms: "条款",
    licenses: "许可",
    support: "支持",
    assistants: "AI 助手",
    sourceCode: "源代码",
    independent:
      "WhenBoat 是独立项目，与 San Francisco Bay Ferry、WETA、Golden Gate Ferry、Golden Gate Bridge, Highway and Transportation District、Angel Island Tiburon Ferry、Treasure Island Ferry、MTC 或 511 均无关联，也未获其认可。",
    checkNotices: "出发前请查看运营商的公告。",
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    legalNote: "隐私、条款、许可和支持页面仅提供英文版，并以英文内容为准。",
  },
  home: {
    title: "WhenBoat — 知道何时该出发去坐渡轮",
    description:
      "WhenBoat 告诉你何时该出发，赶上下一班 San Francisco Bay Ferry、Golden Gate Ferry、Angel Island Tiburon Ferry 或 Treasure Island Ferry 渡轮。免费、注重隐私，而且离线也能用。",
    hero: ["不是船何时开，", "而是你何时走。"],
    lede: "WhenBoat 把 San Francisco Bay Ferry、Golden Gate Ferry，以及 Angel Island 和 Treasure Island 渡轮的时刻表变成一个答案：你还有多少时间才需要出门。免费、注重隐私，而且离线也能用。",
    clockNote: "与 App 相同的时刻表、相同的规则。",
    noscriptHtml:
      '这是工作日傍晚的答案。打开 JavaScript 即可试用时钟，或<a class="link" href="{board}">打开网页版</a>。',

    howH: "三个步骤，一个数字。",
    sumSpoken: "例如：5:20 的渡轮，减去到码头的 15 分钟，再减去 5 分钟缓冲，等于 5:00，就是你出发的时间。",
    sum: {
      ferry: "渡轮",
      walk: "15 分钟",
      toTerminal: "到码头",
      margin: "5 分钟",
      marginLabel: "缓冲",
      youLeave: "你出发",
    },
    steps: [
      {
        h: "选择你的船。",
        html: "从哪里上船、要去哪里。任何 San Francisco Bay Ferry 或 Golden Gate Ferry 航线、Tiburon 往返 Angel Island，或 Treasure Island 渡轮都可以。",
      },
      {
        h: "告诉它你要多久。",
        html: "你步行、骑车或开车到码头的时间，再加上几分钟缓冲。在 App 中，你可以实际计时走一次，之后就用这个时间。",
      },
      {
        h: "它说走，你就走。",
        html: 'WhenBoat 帮你算好时刻表，倒计时到你该出发的那一刻：<span class="str">12 分钟后从这里出发</span>。下方的 <span class="str">5:00 前从公司出发 · 5:20 的渡轮</span> 说明原因，错过的话还有 <span class="str">下一个选择：5:45 前出发</span>。',
      },
    ],
    remembers: "它会记住你常走的行程，所以早上自动显示去程，傍晚自动显示回程。轻点一下就能切换方向。",
    roundsDown: "它只会向下取整，绝不向上。晚点的船也不会让你多出时间。",

    whereH: "随时一眼就看到。",
    whereHtml:
      '小组件显示出发的时间，例如 <span class="str">5:00 出发</span>，所以即使无法每分钟刷新，显示也依然正确。',
    alt: {
      widgetLight: "小号小组件，浅色：5:00 出发，5:20 开往 Alameda Seaplane 的渡轮。演示时刻表。",
      widgetDark: "小号小组件，深色：5:00 出发，5:20 开往 Alameda Seaplane 的渡轮。演示时刻表。",
      liveActivity:
        "实时活动：San Francisco 到 Alameda Seaplane。出发倒计时 11:39。5:00 前出发 · 5:20 的渡轮。演示时刻表。",
      android:
        "Android 上的 WhenBoat，深色模式。傍晚，从 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal。12 分钟后出发。5:00 前从公司出发 · 5:20 的渡轮。下一个选择：5:45 前出发。已设置提醒 · 下午5:00。步行 15 分钟 + 5 分钟缓冲 · 演示时刻表。",
      ipad: "iPad 上的 WhenBoat：时钟显示 12 分钟后出发、5:00 前从公司出发 · 5:20 的渡轮，旁边是 San Francisco 到 Alameda Seaplane 的完整时刻表，每班船都附到达时间。演示时刻表。",
      watch:
        "Apple Watch 上的 WhenBoat：San Francisco 到 Alameda Seaplane。12 分钟后出发。5:00 前从公司出发，5:20 的渡轮。下一个选择：5:45 前出发。演示时刻表。",
      mac: "Mac 菜单栏中，WhenBoat 的小船下方打开的窗口，深色模式，周日下午12:35。从 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal：今天已无船班。下一班：明天上午6:55 的渡轮 · 上午6:40 前出发。接着是 6:55、7:50 和 8:45 的班次，分别在 6:40、7:35 和 8:30 出发。",
      reminder:
        "在 iPhone 上设置提醒：从 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal，12月7日周一下午5:20 的渡轮。到码头 15 分钟，登船缓冲 5 分钟，声音为船笛。下午5:00 提醒。已设置下午5:00 响起船笛。演示时刻表。",
      woodstock:
        "iPhone 上的 Woodstock by WhenBoat，海军蓝配一艘黄色小船。往 Oakland，从 Alameda Landing 到 Jack London Square。12 分钟后出发。5:16 前出发 · 5:26 的渡轮。下一个选择：5:38 前出发。接着是 5:26、5:48 和 6:10 的班次。",
      web: "浏览器中的 WhenBoat 网页版：从 San Francisco Ferry Building 到 Alameda Seaplane Lagoon Ferry Terminal，并提供使用你的位置。12 分钟后出发。5:00 前出发 · 5:20 的渡轮。下一个选择：5:45 前出发。旁边是 12 月 7 日星期一的时刻表，每班船都附到达时间。演示时刻表。",
      woodstockAndroid:
        "Android 上的 Woodstock by WhenBoat，深色模式。往 Oakland，从 Alameda Landing 到 Jack London Square。12 分钟后出发。5:16 前出发 · 5:26 的渡轮。下一个选择：5:38 前出发。接着是 5:26、5:48 和 6:10 的班次。到码头 8 分钟 + 2 分钟缓冲 · 演示时刻表。",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> 浅色或深色的小组件，设置提醒后还有倒计时。",
      androidHtml: "<b>Android</b> 同样的答案，深色模式，另有小组件和快捷设置磁贴。",
      ipadHtml: "<b>iPad</b> 时钟旁边就是完整时刻表。",
      watchHtml: "<b>Apple Watch</b> 答案就在你的手腕上，也在表盘上。",
      mac: "在 Mac 的菜单栏中。",
      reminder: "在 iPhone 上用演示时刻表设置提醒：船笛，下午5:00。",
      woodstock: "iPhone 上的 Woodstock by WhenBoat。",
      web: "任何浏览器都能用的完整版，使用演示时刻表。",
      woodstockAndroid: "Android 上的 Woodstock by WhenBoat，使用演示时刻表。",
    },
    macClock: "周日 下午12:35",
    mac: "Mac",
    macHtml:
      '菜单栏中的小时钟：<span class="str">12 分钟</span>，或 <span class="str">5:00 出发</span>。点击即可查看完整答案。',
    web: "网页",
    webHtml: '在任何浏览器打开 <a href="{board}" class="link">whenboat.app</a> 就是完整版。无需安装。',

    hornH: "嘟嘟！该出发了。",
    hornHtml: [
      '点按任一班次，选择<span class="font-semibold text-ink">提醒我出发</span>。到了出发时间，你的手机会播放一段短短的船笛声，是真实录音：两声亲切的嘟嘟。不想要？选择静音。',
      '提醒是安排在你的手机上的，所以即使 App 已关闭、没有信号也会响。只有在你的手机确实接受后，WhenBoat 才会显示 <span class="str">已设置下午5:00 响起船笛</span>。你的手表会轻震提醒。',
      "在网页版上，提醒只在页面打开时有效。",
    ],
    playHorn: "播放船笛",
    hornCaptions: "声音描述（英文）",

    privH: "它不需要认识你。",
    priv: [
      { b: "无需账号。", rest: "无需任何注册。" },
      {
        b: "你的位置由你做主。",
        rest: "位置是可选的。打开后，WhenBoat 会找出离你最近的码头，算出你何时该出发，只在 App 打开时，以及你用“我在路上”开始的行程中使用。它不保存坐标，而且除非你开启“更准确的时间”，否则不会把你的位置发送到任何地方。",
      },
      {
        b: "你的设置留在你的设备上。",
        rest: "你的码头、速度、它记住的行程和你的提醒，从不上传。",
      },
      { b: "没有广告、没有跟踪、没有第三方分析。", rest: "" },
    ],
    privCount:
      "也不做任何计数：WhenBoat 不发送使用数据，连你查看的航线的匿名计数也没有。如果以后的版本提供这项功能，除非你自己打开，否则一律关闭。",
    privLink: "阅读隐私政策（英文）",

    freeH: "免费，就这样。",
    free: "不收费、无订阅、无广告。WhenBoat 是一个为坐船的人做的小型独立项目。",

    whyH: "我为什么做 WhenBoat。",
    whyHtml: [
      "其他 app 告诉我渡轮几点开。我想要的是告诉我几点该出门才赶得上的 app。",
      'WhenBoat 免费，我也不打算靠它赚钱，而且<a class="link" href="{source}">代码是开源的</a>。这是我出于热爱做的，是写给渡轮的一封情书。它还很新，我仍在继续做，所以如果它让你太早出门，或者让你赶得太紧，请告诉我。',
    ],
    madeHtml:
      '由 <a href="{author}" class="link">Zac Bowling</a> 在 Alameda, CA 用爱打造。支持我的作品：<a href="{coffee}" class="link">请我喝杯咖啡</a>。',

    woodH: "认识 Woodstock by WhenBoat。",
    wood: "Oakland–Alameda Water Shuttle 是一艘黄色小船：Woodstock。所以它有自己专属的黄色小 App。轻点一下选方向，一个答案告诉你何时出发。",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "坐 Water Shuttle 吗？",
      body: "Woodstock by WhenBoat 是 Oakland–Alameda Water Shuttle 专属的黄色小 App。",
      more: "认识 Woodstock",
    },

    ossH: "开源，欢迎亲自检验。",
    ossHtml: [
      "WhenBoat 的代码是公开的。你可以看清楚它如何算出你的出发时间，亲自确认你的行程从未离开你的手机。",
      '规则写在一组手写的测试用例中，iPhone、Android 和网页版全都通过，所以 <span class="str">12 分钟后从这里出发</span> 在每个地方的意思都一样。每个 App 都是原生的：Swift、Kotlin 和 TypeScript。想帮忙的话，先从规则开始，再挑一个平台。',
    ],
    ossLink: "查看代码",

    faqH: "常见问题",
    faq: [
      {
        q: "涵盖哪些渡轮？",
        html: "San Francisco Bay Ferry 已公布时刻表中的所有航线，包括 San Francisco Ferry Building、Alameda（Main Street 和 Seaplane Lagoon）、Oakland、Harbor Bay、South San Francisco、Richmond、Vallejo 和 Mare Island，以及 Oakland–Alameda Water Shuttle。还有 Golden Gate Ferry，往返 Ferry Building 与 Larkspur、Sausalito、Tiburon 和 Angel Island。Angel Island Tiburon Ferry，往返 Tiburon 与 Angel Island。以及 Treasure Island Ferry，往返 Ferry Building 与 Treasure Island。不包括其他渡轮运营商。",
      },
      {
        q: "WhenBoat 是官方的吗？",
        html: "不是。WhenBoat 是独立项目，与 San Francisco Bay Ferry、WETA、Golden Gate Ferry、Golden Gate Bridge, Highway and Transportation District、Angel Island Tiburon Ferry、Treasure Island Ferry、MTC 或 511 均无关联，也未获其认可。它使用各运营商公布的时刻表。服务公告一律以运营商为准。",
      },
      {
        q: "时间从哪里来？准确吗？",
        html: '来自各运营商公布的时刻表，没有更改任何时间。Angel Island Tiburon Ferry 和 Treasure Island Ferry 只在自己的网站上公布时刻表，所以 WhenBoat 以人工方式抄录。每个答案下方，WhenBoat 都会标明所显示时间的运营商。如果 Golden Gate Ferry 的日历在下一份公布前就到期，WhenBoat 会在有限时间内继续显示其常规的每周时刻表，并且会说明。WhenBoat 只向下取整，所以绝不会告诉你比实际更多的时间。无法确认数据时，它会显示 <span class="str">时刻表已过期</span>，而不是去猜。你的出发时间取决于你给它的分钟数，所以请实际计时走一次。',
      },
      {
        q: "离线也能用吗？",
        html: "可以。App 内置时刻表，所以从第一次打开就能回答，即使在飞行模式下也行，并在有网络时自动更新。提醒安排在你的手机上，所以没有信号也会响。网页版加载后就能持续运行，并记住大约一周的时刻表。如果设备离线太久，时刻表到期了，它会告诉你。",
      },
      { q: "要多少钱？", html: "完全免费：无订阅、无广告。" },
      {
        q: "WhenBoat 是谁做的？",
        html: '由 <a href="{author}" class="link">Zac Bowling</a> 在 Alameda, CA 用爱打造。支持我的作品：<a href="{coffee}" class="link">请我喝杯咖啡</a>。免费、没有广告，而且<a href="{source}" class="link">开源</a>。',
      },
      {
        q: "WhenBoat 知道我哪些事？",
        html: '几乎什么都不知道。无需账号。位置是可选的：WhenBoat 只在 App 打开时，以及你用“我在路上”开始的行程中，在你的设备上使用位置。除非你开启“更准确的时间”，否则你的位置留在你的设备上，WhenBoat 不保存坐标。它记住的行程和你的提醒也都留在你的设备上。和任何 App 或网站一样，我们的托管服务商（Cloudflare）在下载时刻表时会看到你的 IP 地址。WhenBoat 不发送使用数据，连你使用的航线的匿名计数也没有。<a href="/privacy" class="link" hreflang="en">隐私政策（英文）</a>。',
      },
      {
        q: "有 Android App 吗？可以在网页上用吗？",
        html: '两者都有。Android 版 WhenBoat 已在 <a href="{googlePlay}" class="link">Google Play</a> 上架，iPhone、iPad、Mac 和 Apple Watch 版则在 <a href="{appStore}" class="link">App Store</a>。Woodstock by WhenBoat 也在两家商店上架，支持 iPhone、iPad 和 Android。App 需要 iOS 18、macOS 15、watchOS 11 或 Android 10 及以上版本。网页版现在就能在任何新版浏览器使用：<a href="{board}" class="link">whenboat.app</a>。',
      },
      {
        q: "如果船晚点或取消怎么办？",
        html: '目前 WhenBoat 不会知道。实时更新尚未启用，所以它显示时刻表上的时间，答案下方那一行会注明时刻表来源（<span class="str">San Francisco Bay Ferry 时刻表</span>）。请查看运营商的公告，尤其是天气不好、节假日和末班船时。实时更新推出后，晚点仍然不会让你多出时间，而取消的船班会连同其提醒一起从答案中移除。',
      },
    ],
  },
  clock: {
    tryIt: "试试看。选择你的船。",
    example: "示例：{time}",
    now: "现在：{time}",
    whenToLeave: "何时出发",
    nextSailings: "接下来的班次",
    margin: "缓冲",
    pinLabel: "显示工作日 {time}",
    pinHint: "关闭时使用实际时间。",
    failed: "时刻表未能加载，所以时钟停在工作日傍晚。网页版有你的船班。",
    saidFlip: "已切换方向。",
    saidPinned: "正在显示工作日。",
    saidReal: "正在显示实际时间。",
  },
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "支持 iPhone、iPad、Mac、Apple Watch 和 Android。",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "支持 iPhone、iPad 和 Android。",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "App Store 上的 {app}",
    heardGooglePlay: "Google Play 上的 {app}",
  },
  beta: {
    h: "抢先用上新版本。",
    intro:
      "新版本会先通过 Apple 的 TestFlight 推出测试版，再上架 App Store：iPhone、iPad 和 Mac 上的 WhenBoat，以及 iPhone 和 iPad 上的 Woodstock。留下你的电子邮箱，我们会把链接发给你。Android 测试版尚未开放：勾选 Android 和“偶尔给我发最新消息”，开放时我们会发邮件通知你。",
    email: "电子邮箱",
    useOn: "我会在这些设备上使用",
    iphone: "iPhone 和 iPad",
    updates: "偶尔给我发最新消息",
    honeypot: "请留空",
    submit: "把测试版链接发给我",
    note: "你的邮箱只用于测试版，每封邮件都附有退订链接。",
    thanks: "谢谢，你已加入名单。",
    thanksBody:
      "我们正把 TestFlight 链接发到你的邮箱，链接也在这里。在你的 iPhone、iPad 或 Mac 上打开其中一个；你需要 Apple 免费的 TestFlight App。",
    problemH: "没有提交成功。",
    problemBody: "请检查你的邮箱地址，一分钟后再试一次。",
    whenboatFor: "iPhone、iPad 和 Mac",
    joinWhenboat: "加入 WhenBoat 测试版",
    woodstockFor: "Oakland–Alameda Water Shuttle，适用于 iPhone 和 iPad",
    joinWoodstock: "加入 Woodstock 测试版",
    emailLangNote: "我们的邮件目前只有英文。",
    thanksTitle: "谢谢 · WhenBoat",
    thanksDescription: "你已加入 WhenBoat 测试版名单。",
    backHome: "回到 WhenBoat",
    tryAgainTitle: "请再试一次 · WhenBoat",
    tryAgainDescription: "WhenBoat 测试版申请没有提交成功。",
    backToSignup: "返回申请页面",
    unsubscribeTitle: "退订 · WhenBoat",
    unsubscribeDescription: "停止接收 WhenBoat 测试版邮件。",
    unsubscribeH: "停止接收 WhenBoat 测试版邮件？",
    unsubscribeBody: "我们不会再发送任何关于测试版的邮件到这个地址，包括最新消息。",
    unsubscribeButton: "退订",
    deleteHtml:
      '如果也想把你的地址从名单中删除，请发邮件到 <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>。',
    unsubscribedTitle: "已退订 · WhenBoat",
    unsubscribedDescription: "你不会再收到 WhenBoat 测试版邮件。",
    unsubscribedH: "你已退订。",
    unsubscribedHtml:
      'WhenBoat 不会再发关于测试版的邮件给你。如果也想把你的地址从名单中删除，请发邮件到 <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>。',
  },
  notFound: {
    title: "找不到页面 · WhenBoat",
    description: "此页面不存在。",
    h: "此页面不存在。",
    html: '试试 <a class="link" href="{home}">WhenBoat 首页</a>，或<a class="link" href="{board}">打开网页版</a>查看你的船。',
  },
};

export default zhHans;
