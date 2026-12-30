// whenboat.com in Vietnamese. Machine translation; its native-speaker check
// is tracked in docs/localization.md, Status.
import type { Strings } from "./en";

const vi: Strings = {
  site: {
    skip: "Chuyển đến nội dung",
    home: "Trang chủ WhenBoat",
    openBoard: "Mở bản web",
    language: "Ngôn ngữ",
    footer: "Chân trang",
    openOnWeb: "Mở WhenBoat trên web",
    privacy: "Quyền riêng tư",
    terms: "Điều khoản",
    licenses: "Giấy phép",
    support: "Hỗ trợ",
    assistants: "Dành cho trợ lý AI",
    sourceCode: "Mã nguồn",
    independent:
      "WhenBoat là dự án độc lập. WhenBoat không liên kết với và không được bảo trợ bởi San Francisco Bay Ferry, WETA, Golden Gate Ferry, Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC hay 511.",
    checkNotices: "Hãy xem thông báo của nhà vận hành trước khi đi.",
    storeMarks:
      "Apple, the Apple logo, iPhone, iPad, Mac and Apple Watch are trademarks of Apple Inc. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.",
    legalNote:
      "Các trang Quyền riêng tư, Điều khoản, Giấy phép và Hỗ trợ chỉ có bằng tiếng Anh, và bản tiếng Anh là bản có hiệu lực.",
  },
  home: {
    title: "WhenBoat — biết khi nào cần đi để kịp phà",
    description:
      "WhenBoat cho biết khi nào cần đi để kịp chuyến phà San Francisco Bay Ferry, Golden Gate Ferry, Angel Island Tiburon Ferry hoặc Treasure Island Ferry tiếp theo. Miễn phí, riêng tư và dùng được khi ngoại tuyến.",
    hero: ["Không phải lúc phà chạy.", "Mà là lúc bạn đi."],
    lede: "WhenBoat biến lịch phà của San Francisco Bay Ferry, Golden Gate Ferry, cùng phà Angel Island và Treasure Island thành một câu trả lời: còn bao lâu nữa thì cần xuất phát. Miễn phí, riêng tư và dùng được khi ngoại tuyến.",
    clockNote: "Cùng lịch phà, cùng quy tắc như các ứng dụng.",
    noscriptHtml:
      'Đây là câu trả lời cho một buổi tối ngày thường. Bật JavaScript để thử đồng hồ, hoặc <a class="link" href="{board}">mở bản web</a>.',

    howH: "Ba bước, rồi một con số.",
    sumSpoken: "Ví dụ: chuyến phà 5:20, trừ 15 phút đến bến phà, trừ 5 phút dự phòng, bằng 5:00, lúc bạn đi.",
    sum: {
      ferry: "phà",
      walk: "15 phút",
      toTerminal: "đến bến phà",
      margin: "5 phút",
      marginLabel: "dự phòng",
      youLeave: "bạn đi",
    },
    steps: [
      {
        h: "Chọn chuyến phà.",
        html: "Lên phà ở đâu, đi đến đâu. Bất kỳ tuyến nào của San Francisco Bay Ferry hoặc Golden Gate Ferry, Tiburon đi Angel Island, hoặc phà Treasure Island.",
      },
      {
        h: "Cho biết bạn mất bao lâu.",
        html: "Thời gian đi bộ, đạp xe hoặc lái xe đến bến phà, cộng thêm vài phút dự phòng. Trong ứng dụng, có thể bấm giờ quãng đi bộ một lần rồi dùng số đó.",
      },
      {
        h: "Đến giờ báo thì đi.",
        html: 'WhenBoat tính toán lịch phà và đếm ngược đến lúc cần đi: <span class="str">Đi từ đây sau 12 phút</span>. Bên dưới, <span class="str">Rời chỗ làm trước 5:00 · chuyến phà 5:20</span> cho biết lý do, và <span class="str">Lựa chọn tiếp theo: đi trước 5:45</span> luôn sẵn nếu bạn lỡ chuyến.',
      },
    ],
    remembers:
      "Ứng dụng nhớ những chuyến bạn hay đi, nên tự hiện chiều đi vào buổi sáng và chiều về vào buổi tối. Chạm một lần để đổi chiều.",
    roundsDown: "Luôn làm tròn xuống, không bao giờ lên. Phà trễ không bao giờ cho bạn thêm thời gian.",

    whereH: "Xem nhanh ở mọi nơi.",
    whereHtml:
      'Tiện ích hiển thị giờ cần đi, như <span class="str">Đi 5:00</span>, nên vẫn đúng dù không thể làm mới mỗi phút.',
    alt: {
      widgetLight: "Tiện ích nhỏ, nền sáng: Đi 5:00, chuyến phà 5:20 đến Alameda Seaplane. Lịch phà demo.",
      widgetDark: "Tiện ích nhỏ, nền tối: Đi 5:00, chuyến phà 5:20 đến Alameda Seaplane. Lịch phà demo.",
      liveActivity:
        "Hoạt động trực tiếp: San Francisco đến Alameda Seaplane. Đi sau 11:39. Đi trước 5:00 · chuyến phà 5:20. Lịch phà demo.",
      android:
        "WhenBoat trên Android, chế độ tối. Buổi tối, từ San Francisco Ferry Building đến Alameda Seaplane Lagoon Ferry Terminal. Đi sau 12 phút. Rời chỗ làm trước 5:00 · chuyến phà 5:20. Lựa chọn tiếp theo: đi trước 5:45. Đã đặt lời nhắc · 5:00 CH. Đi bộ 15 phút + 5 phút dự phòng · Lịch phà demo.",
      ipad: "WhenBoat trên iPad: đồng hồ, đi sau 12 phút, rời chỗ làm trước 5:00 · chuyến phà 5:20, bên cạnh lịch phà đầy đủ từ San Francisco đến Alameda Seaplane, mỗi chuyến kèm giờ đến. Lịch phà demo.",
      watch:
        "WhenBoat trên Apple Watch: San Francisco đến Alameda Seaplane. Đi sau 12 phút. Rời chỗ làm trước 5:00, chuyến phà 5:20. Lựa chọn tiếp theo: đi trước 5:45. Lịch phà demo.",
      mac: "Cửa sổ WhenBoat mở dưới biểu tượng chiếc phà trên thanh menu của Mac, chế độ tối, lúc 12:35 CH ngày Chủ nhật. Từ San Francisco Ferry Building đến Alameda Seaplane Lagoon Ferry Terminal: hôm nay hết phà. Tiếp theo: chuyến phà 6:55 SA ngày mai · đi trước 6:40 SA. Sau đó là các chuyến 6:55, 7:50 và 8:45, đi lúc 6:40, 7:35 và 8:30.",
      reminder:
        "Đặt lời nhắc trên iPhone: từ San Francisco Ferry Building đến Alameda Seaplane Lagoon Ferry Terminal, chuyến phà 5:20 CH vào T2, 7/12. Đến bến phà 15 phút, dự phòng lên phà 5 phút, âm thanh còi tàu. Nhắc lúc 5:00 CH. Đã đặt còi tàu lúc 5:00 CH. Lịch phà demo.",
      woodstock:
        "Woodstock by WhenBoat trên iPhone, màu xanh navy với chiếc tàu vàng. Hướng Oakland, từ Alameda Landing đến Jack London Square. Đi sau 12 phút. Đi trước 5:16 · chuyến phà 5:26. Lựa chọn tiếp theo: đi trước 5:38. Sau đó là các chuyến 5:26, 5:48 và 6:10.",
      web: "Bản web của WhenBoat trong trình duyệt: từ San Francisco Ferry Building đến Alameda Seaplane Lagoon Ferry Terminal, kèm lời mời dùng vị trí của bạn. Đi sau 12 phút. Đi trước 5:00 · chuyến phà 5:20. Lựa chọn tiếp theo: đi trước 5:45. Bên cạnh là lịch phà Thứ Hai, 7 tháng 12, mỗi chuyến kèm giờ đến. Lịch phà demo.",
      woodstockAndroid:
        "Woodstock by WhenBoat trên Android, chế độ tối. Hướng Oakland, từ Alameda Landing đến Jack London Square. Đi sau 12 phút. Đi trước 5:16 · chuyến phà 5:26. Lựa chọn tiếp theo: đi trước 5:38. Sau đó là các chuyến 5:26, 5:48 và 6:10. 8 phút đến bến + 2 phút dự phòng · Lịch phà demo.",
    },
    captions: {
      widgetsHtml: "<b>iPhone</b> Tiện ích, nền sáng hoặc tối, và đếm ngược khi bạn đặt lời nhắc.",
      androidHtml: "<b>Android</b> Cùng câu trả lời, chế độ tối, thêm tiện ích và ô Cài đặt nhanh.",
      ipadHtml: "<b>iPad</b> Đồng hồ bên cạnh lịch phà đầy đủ.",
      watchHtml: "<b>Apple Watch</b> Câu trả lời ngay trên cổ tay và mặt đồng hồ.",
      mac: "Trên Mac, ở thanh menu.",
      reminder: "Đặt lời nhắc trên iPhone, với lịch phà demo: còi tàu, lúc 5:00 CH.",
      woodstock: "Woodstock by WhenBoat trên iPhone.",
      web: "Bản đầy đủ trên mọi trình duyệt, với lịch phà demo.",
      woodstockAndroid: "Woodstock by WhenBoat trên Android, với lịch phà demo.",
    },
    macClock: "CN 12:35 CH",
    mac: "Mac",
    macHtml:
      'Một đồng hồ nhỏ trên thanh menu: <span class="str">12 phút</span>, hoặc <span class="str">Đi 5:00</span>. Bấm vào để xem toàn bộ câu trả lời.',
    web: "Web",
    webHtml: 'Bản đầy đủ trên mọi trình duyệt tại <a href="{board}" class="link">whenboat.app</a>. Không cần cài đặt.',

    hornH: "Tu-tu! Đến giờ đi rồi.",
    hornHtml: [
      'Chạm vào bất kỳ chuyến nào và chọn <span class="font-semibold text-ink">Nhắc tôi giờ đi</span>. Đến giờ đi, điện thoại sẽ phát một tiếng còi tàu ngắn, là bản ghi âm thật: hai tiếng tu tu thân thiện. Không thích? Chọn Im lặng.',
      'Lời nhắc được hẹn trên điện thoại, nên vẫn kêu khi ứng dụng đã đóng và không có sóng. WhenBoat chỉ hiện <span class="str">Đã đặt còi tàu lúc 5:00 CH</span> khi điện thoại đã thật sự nhận lời nhắc. Đồng hồ cũng rung nhẹ.',
      "Trên bản web, lời nhắc hoạt động khi trang đang mở.",
    ],
    playHorn: "Nghe còi tàu",
    hornCaptions: "Mô tả âm thanh (tiếng Anh)",

    privH: "Không cần biết bạn là ai.",
    priv: [
      { b: "Không cần tài khoản.", rest: "Không có gì phải đăng ký." },
      {
        b: "Vị trí là của bạn.",
        rest: "Vị trí là tùy chọn. Khi bật, WhenBoat tìm bến phà gần nhất và tính khi nào cần đi, trong lúc ứng dụng đang mở và trong chuyến đi bạn bắt đầu bằng Tôi đang đến. Ứng dụng không lưu tọa độ và không gửi vị trí đi đâu cả, trừ khi bạn bật Thời gian chính xác hơn.",
      },
      {
        b: "Cài đặt ở lại trên thiết bị.",
        rest: "Bến phà, tốc độ đi, các chuyến ứng dụng ghi nhớ và lời nhắc của bạn không bao giờ được tải lên.",
      },
      { b: "Không quảng cáo, không theo dõi, không phân tích của bên thứ ba.", rest: "" },
    ],
    privCount:
      "Cũng không đếm gì cả: WhenBoat không gửi dữ liệu sử dụng, kể cả số lượt xem ẩn danh của các tuyến bạn tra cứu. Nếu phiên bản sau có tính năng đó, tính năng này sẽ mặc định tắt cho đến khi bạn tự bật.",
    privLink: "Đọc chính sách quyền riêng tư (tiếng Anh)",

    freeH: "Miễn phí. Vậy thôi.",
    free: "Không tốn tiền, không thuê bao, không quảng cáo. WhenBoat là một dự án nhỏ, độc lập dành cho người đi phà.",

    whyH: "Vì sao tôi làm WhenBoat.",
    whyHtml: [
      "Các app khác cho tôi biết khi nào phà chạy. Tôi muốn một app cho tôi biết khi nào tôi cần đi để kịp chuyến phà.",
      'WhenBoat miễn phí, tôi không tìm cách kiếm tiền từ nó, và <a class="link" href="{source}">mã nguồn của nó là mã nguồn mở</a>. Tôi làm nó vì yêu thích, như một lá thư tình gửi chuyến phà. Nó còn mới và tôi vẫn đang làm tiếp, nên nếu nó bảo bạn đi quá sớm hoặc quá sát giờ, tôi muốn được biết.',
    ],
    madeHtml:
      '<a href="{author}" class="link">Zac Bowling</a> làm ra bằng cả tình yêu ở Alameda, CA. Ủng hộ công việc của tôi bằng cách <a href="{coffee}" class="link">mời tôi một ly cà phê</a>.',

    woodH: "Làm quen với Woodstock by WhenBoat.",
    wood: "Oakland–Alameda Water Shuttle là một chiếc tàu nhỏ màu vàng: Woodstock. Vì vậy nó có một ứng dụng nhỏ màu vàng riêng. Chạm một lần để chọn hướng, một câu trả lời cho biết khi nào cần đi.",
    /** The Woodstock card in the hero, above the fold; `more` goes to the Woodstock section. */
    woodCard: {
      h: "Đi Water Shuttle?",
      body: "Woodstock by WhenBoat là ứng dụng nhỏ màu vàng riêng cho Oakland–Alameda Water Shuttle.",
      more: "Làm quen với Woodstock",
    },

    ossH: "Mã nguồn mở, để bạn kiểm tra.",
    ossHtml: [
      "Mã của WhenBoat là công khai. Đọc chính xác cách ứng dụng tính giờ cần đi, và tự kiểm chứng rằng các chuyến đi của bạn không bao giờ rời khỏi điện thoại.",
      'Các quy tắc nằm trong một bộ ca kiểm thử viết tay mà bản iPhone, Android và web đều vượt qua, nên <span class="str">Đi từ đây sau 12 phút</span> có cùng một ý nghĩa ở mọi nơi. Mỗi ứng dụng đều được viết trực tiếp cho nền tảng của mình: Swift, Kotlin và TypeScript. Muốn đóng góp, hãy bắt đầu từ các quy tắc rồi chọn một nền tảng.',
    ],
    ossLink: "Xem mã nguồn",

    faqH: "Câu hỏi",
    faq: [
      {
        q: "Ứng dụng có những tuyến phà nào?",
        html: "San Francisco Bay Ferry, mọi tuyến trong lịch phà đã công bố. Bao gồm San Francisco Ferry Building, Alameda (Main Street và Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo và Mare Island, cùng Oakland–Alameda Water Shuttle. Và Golden Gate Ferry, giữa Ferry Building và Larkspur, Sausalito, Tiburon và Angel Island. Angel Island Tiburon Ferry, giữa Tiburon và Angel Island. Và Treasure Island Ferry, giữa Ferry Building và Treasure Island. Không bao gồm các nhà vận hành phà khác.",
      },
      {
        q: "WhenBoat có phải ứng dụng chính thức không?",
        html: "Không. WhenBoat là dự án độc lập, không liên kết với và không được bảo trợ bởi San Francisco Bay Ferry, WETA, Golden Gate Ferry, Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, MTC hay 511. Ứng dụng dùng lịch phà do các nhà vận hành công bố. Về thông báo dịch vụ, nhà vận hành luôn là bên quyết định cuối cùng.",
      },
      {
        q: "Giờ lấy từ đâu, và chính xác đến mức nào?",
        html: 'Từ lịch phà do các nhà vận hành công bố, không thay đổi giờ nào. Angel Island Tiburon Ferry và Treasure Island Ferry chỉ đăng lịch trên trang web của họ, nên WhenBoat chép lại thủ công. Dưới mỗi câu trả lời, WhenBoat ghi tên nhà vận hành có giờ đang hiển thị. Nếu lịch của Golden Gate Ferry hết hạn trước khi lịch mới được đăng, WhenBoat tiếp tục hiển thị lịch hàng tuần thường lệ trong một thời gian giới hạn và có ghi rõ. WhenBoat làm tròn xuống, nên không bao giờ báo bạn còn nhiều thời gian hơn thực tế. Khi không thể bảo đảm dữ liệu, ứng dụng hiện <span class="str">Lịch phà đã hết hạn</span> thay vì đoán. Giờ cần đi chính xác đến đâu tùy thuộc vào số phút bạn nhập, nên hãy bấm giờ quãng đi bộ một lần.',
      },
      {
        q: "Có dùng được khi ngoại tuyến không?",
        html: "Có. Ứng dụng có sẵn lịch phà, nên trả lời ngay từ lần mở đầu tiên, kể cả ở chế độ máy bay, và cập nhật khi có thể. Lời nhắc được hẹn trên điện thoại, nên vẫn kêu khi không có sóng. Bản web vẫn chạy sau khi đã tải và nhớ khoảng một tuần lịch phà. Nếu thiết bị ngoại tuyến lâu đến mức lịch phà hết hạn, ứng dụng sẽ báo.",
      },
      { q: "Có tốn tiền không?", html: "Không. Không tốn tiền, không thuê bao, không quảng cáo." },
      {
        q: "Ai làm ra WhenBoat?",
        html: '<a href="{author}" class="link">Zac Bowling</a> làm ra bằng cả tình yêu ở Alameda, CA. Ủng hộ công việc của tôi bằng cách <a href="{coffee}" class="link">mời tôi một ly cà phê</a>. Miễn phí, không có quảng cáo, và là <a href="{source}" class="link">mã nguồn mở</a>.',
      },
      {
        q: "WhenBoat biết gì về tôi?",
        html: 'Hầu như không gì cả. Không có tài khoản. Vị trí là tùy chọn: WhenBoat dùng vị trí trên thiết bị trong lúc ứng dụng đang mở và trong chuyến đi bạn bắt đầu bằng Tôi đang đến. Vị trí ở lại trên thiết bị, trừ khi bạn bật Thời gian chính xác hơn, và WhenBoat không lưu tọa độ. Các chuyến ứng dụng nhớ và lời nhắc cũng ở lại trên thiết bị. Như mọi ứng dụng hay trang web, nhà cung cấp máy chủ của chúng tôi (Cloudflare) thấy địa chỉ IP khi lịch phà được tải về. WhenBoat không gửi dữ liệu sử dụng, kể cả số lượt ẩn danh của các tuyến bạn dùng. <a href="/privacy" class="link" hreflang="en">Chính sách quyền riêng tư (tiếng Anh)</a>.',
      },
      {
        q: "Có ứng dụng Android không? Dùng trên web được không?",
        html: 'Cả hai. WhenBoat có trên <a href="{googlePlay}" class="link">Google Play</a> cho Android, và trên <a href="{appStore}" class="link">App Store</a> cho iPhone, iPad, Mac và Apple Watch. Woodstock by WhenBoat cũng có trên cả hai cửa hàng, cho iPhone, iPad và Android. Ứng dụng cần iOS 18, macOS 15, watchOS 11 hoặc Android 10 trở lên. Bản web dùng được ngay hôm nay trên mọi trình duyệt hiện hành tại <a href="{board}" class="link">whenboat.app</a>.',
      },
      {
        q: "Nếu phà trễ hoặc bị hủy thì sao?",
        html: 'Hiện tại, WhenBoat chưa biết được. Cập nhật trực tiếp chưa được bật, nên ứng dụng hiển thị giờ theo lịch, và dòng dưới câu trả lời ghi rõ lịch của ai (<span class="str">Lịch phà San Francisco Bay Ferry</span>). Hãy xem thông báo của nhà vận hành, nhất là khi thời tiết xấu, ngày lễ và chuyến cuối. Khi có cập nhật trực tiếp, phà trễ vẫn không cho bạn thêm thời gian, và chuyến bị hủy sẽ bị bỏ khỏi câu trả lời, cùng lời nhắc của chuyến đó.',
      },
    ],
  },
  clock: {
    tryIt: "Thử ngay. Chọn chuyến phà.",
    example: "Ví dụ: {time}",
    now: "Bây giờ: {time}",
    whenToLeave: "Khi nào đi",
    nextSailings: "Các chuyến tiếp theo",
    margin: "Dự phòng",
    pinLabel: "Hiện một ngày thường lúc {time}",
    pinHint: "Khi tắt, dùng giờ thực.",
    failed: "Lịch phà không tải được, nên đồng hồ dừng ở một buổi tối ngày thường. Bản web có chuyến phà của bạn.",
    saidFlip: "Đã đổi chiều. ",
    saidPinned: "Đang hiện một ngày thường. ",
    saidReal: "Đang hiện giờ thực. ",
  },
  stores: {
    /** Where WhenBoat runs, under its badges. */
    whenboatOn: "Cho iPhone, iPad, Mac, Apple Watch và Android.",
    /** Where Woodstock runs, under its badges (no Mac or watch app). */
    woodstockOn: "Cho iPhone, iPad và Android.",
    /** Each badge's alt text, which names its link; {app} is the product's name. */
    heardAppStore: "{app} trên App Store",
    heardGooglePlay: "{app} trên Google Play",
  },
  beta: {
    h: "Dùng phiên bản mới trước tiên.",
    intro:
      "Phiên bản mới có trong bản thử nghiệm trước khi lên App Store: WhenBoat trên iPhone, iPad và Mac, và Woodstock trên iPhone và iPad, qua TestFlight của Apple. Để lại email và chúng tôi sẽ gửi liên kết cho bạn. Bản thử nghiệm Android chưa mở: chọn Android và “Thỉnh thoảng gửi tin cập nhật cho tôi”, chúng tôi sẽ gửi email cho bạn khi mở.",
    email: "Email",
    useOn: "Tôi sẽ dùng trên",
    iphone: "iPhone và iPad",
    updates: "Thỉnh thoảng gửi tin cập nhật cho tôi",
    honeypot: "Để trống ô này",
    submit: "Gửi cho tôi liên kết thử nghiệm",
    note: "Email chỉ được dùng cho bản thử nghiệm, và mỗi email đều có liên kết hủy đăng ký.",
    thanks: "Cảm ơn. Bạn đã có tên trong danh sách.",
    thanksBody:
      "Chúng tôi đang gửi email chứa các liên kết TestFlight cho bạn. Bạn cũng có thể mở ngay bên dưới trên iPhone, iPad hoặc Mac; bạn cần ứng dụng TestFlight miễn phí của Apple.",
    problemH: "Chưa gửi được.",
    problemBody: "Hãy kiểm tra địa chỉ email và thử lại sau một phút.",
    whenboatFor: "iPhone, iPad và Mac",
    joinWhenboat: "Tham gia thử nghiệm WhenBoat",
    woodstockFor: "Oakland–Alameda Water Shuttle, trên iPhone và iPad",
    joinWoodstock: "Tham gia thử nghiệm Woodstock",
    emailLangNote: "Email của chúng tôi hiện chỉ có tiếng Anh.",
    thanksTitle: "Cảm ơn · WhenBoat",
    thanksDescription: "Bạn đã có tên trong danh sách thử nghiệm WhenBoat.",
    backHome: "Quay lại WhenBoat",
    tryAgainTitle: "Thử lại · WhenBoat",
    tryAgainDescription: "Chưa đăng ký được bản thử nghiệm WhenBoat.",
    backToSignup: "Quay lại phần đăng ký",
    unsubscribeTitle: "Hủy đăng ký · WhenBoat",
    unsubscribeDescription: "Ngừng nhận email thử nghiệm WhenBoat.",
    unsubscribeH: "Ngừng nhận email thử nghiệm WhenBoat?",
    unsubscribeBody: "Chúng tôi sẽ không gửi email về bản thử nghiệm đến địa chỉ này nữa, kể cả tin cập nhật.",
    unsubscribeButton: "Hủy đăng ký",
    deleteHtml:
      'Để xóa luôn địa chỉ khỏi danh sách, hãy gửi email đến <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
    unsubscribedTitle: "Đã hủy đăng ký · WhenBoat",
    unsubscribedDescription: "Bạn sẽ không nhận email thử nghiệm WhenBoat nữa.",
    unsubscribedH: "Bạn đã hủy đăng ký.",
    unsubscribedHtml:
      'WhenBoat sẽ không gửi email về bản thử nghiệm cho bạn nữa. Để xóa luôn địa chỉ khỏi danh sách, hãy gửi email đến <a class="link" href="mailto:hello@whenboat.com">hello@whenboat.com</a>.',
  },
  notFound: {
    title: "Không tìm thấy · WhenBoat",
    description: "Trang này không tồn tại.",
    h: "Trang này không tồn tại.",
    html: 'Thử <a class="link" href="{home}">trang chủ WhenBoat</a>, hoặc <a class="link" href="{board}">mở bản web</a> để xem chuyến phà của bạn.',
  },
};

export default vi;
