/* ============================================================
   plans.js｜プラン・日付・枠・料金のデータと共通関数（練習用）
   ※ 本物の予約システムではありません。外部通信は一切行いません。
   ============================================================ */
(function (w) {
  "use strict";

  /* ============================================================
     ■ 通常の予約ルール（ここを変えると3画面すべてに反映されます）
        予約できるのは「日本時間の明日」以降（今日・過去の日付は選べません）で、BOOKING_END の日までです。
        BOOKING_END をすぎると、通常は「予約受付は終了しました」と表示されます。
     ============================================================ */
  var BOOKING_START = "2026-11-01";   // キャンペーン開始日（これより前は選べません）
  var BOOKING_END   = "2026-12-15";   // 予約できる最後の日（この日をもって受付終了）

  /* ============================================================
     ■ 課題確認用デモの設定（通常の予約ルールとは別の設定です）
        DEMO_MODE が true のとき、BOOKING_END をすぎた後（日本時間の12/16以降）だけ、
        DEMO_NOW_JST を「いま」として動かし、予約フォーム→確認→完了を試せるようにします。
        ・BOOKING_END までの期間中は、この設定の影響を受けません（通常ルールで動きます）。
        ・デモ中は、画面に「課題確認用のデモ（実際の予約受付ではありません）」と表示されます。
        ・実際の運用に使う場合や、受付終了を表示したい場合は DEMO_MODE を false にしてください。
        ※ 提出時は true のままにします。
     ============================================================ */
  var DEMO_MODE = true;
  var DEMO_NOW_JST = "2026-10-31 00:00";   // デモ中に「いま」として扱う日本時間（予約開始日の前日0:00。翌日の11/1から選べる）

  var HOLIDAYS = ["2026-11-23"];      // 朝活ととのい（平日限定）から除外する祝日（勤労感謝の日）。不要なら [] に
  var MAX_PEOPLE = 4;                 // 10周年パック・朝活ととのいの最大人数
  /* 通常価格・割引額の表示。LP（index.html の CONFIG.showOriginalPrice）と必ず同じ値にしてください。
     価格は課題資料のとおり：ペア割 5,600→4,600（1,000円OFF）／10周年パック 2,000→1,600（20%OFF）／朝活ととのい 1,800→1,400（400円OFF） */
  var SHOW_ORIGINAL_PRICE = true;

  /* ---------- プランデータ ---------- */
  var PLANS = {
    pair: {
      id: "pair", name: "ペア割", duration: "120分",
      price: 4600, priceType: "perGroup",      // 1組あたり
      originalPrice: 5600, discountLabel: "¥1,000 OFF",   // 課題資料の価格
      fixedPeople: 2, unit: "組", dailyLimit: 10,
      weekdaysOnly: false,
      slot: { start: "10:00", end: "20:00", step: 30 },   // 練習用の入館枠（120分利用で22:00終了）
      priceNote: "2名合計"
    },
    anniv90: {
      id: "anniv90", name: "10周年パック", duration: "90分",
      price: 1600, priceType: "perPerson",     // 1名あたり
      originalPrice: 2000, discountLabel: "20% OFF",      // 課題資料の価格
      fixedPeople: 0, unit: "名", dailyLimit: 30,
      weekdaysOnly: false,
      slot: { start: "10:00", end: "20:30", step: 30 },   // 練習用の入館枠（90分利用で22:00終了）
      priceNote: "1名あたり"
    },
    morning: {
      id: "morning", name: "朝活ととのい", duration: "",
      price: 1400, priceType: "perPerson",
      originalPrice: 1800, discountLabel: "¥400 OFF",      // 課題資料の価格
      fixedPeople: 0, unit: "名", dailyLimit: 20,
      weekdaysOnly: true,
      slot: { start: "07:00", end: "10:00", step: 30 },   // 入館 7:00〜10:00
      priceNote: "1名あたり"
    }
  };
  var ORDER = ["pair", "anniv90", "morning"];

  /* ---------- 日付 ---------- */
  var WD = ["日", "月", "火", "水", "木", "金", "土"];
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseYmd(s) {
    var p = String(s).split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function dateLabel(s) {
    var d = parseYmd(s);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日（" + WD[d.getDay()] + "）";
  }
  function dateLabelFull(s) { return parseYmd(s).getFullYear() + "年" + dateLabel(s); }
  function isWeekday(s) {
    var g = parseYmd(s).getDay();
    return g >= 1 && g <= 5 && HOLIDAYS.indexOf(s) === -1;
  }
  /* ---------- 予約用の時計（日本時間 Asia/Tokyo 基準） ----------
     端末のタイムゾーンは使いません。現在の世界共通の時刻に9時間を足して日本時間を求めます
     （日本は夏時間がないので、この計算で正確です）。 */
  function jstParts(ms) {
    var t = new Date(ms + 9 * 60 * 60 * 1000);
    return {
      date: t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate()),
      min: t.getUTCHours() * 60 + t.getUTCMinutes()
    };
  }
  function demoNow() {
    var m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})$/.exec(DEMO_NOW_JST);
    return m ? { date: m[1], min: +m[2] * 60 + +m[3] } : { date: BOOKING_START, min: 0 };
  }
  /* 予約ルールで使う「いま」。
     通常：日本時間の現在。BOOKING_END をすぎたら、DEMO_MODE が true のときだけデモ用の日時。 */
  function clock() {
    var real = jstParts(Date.now());
    if (real.date <= BOOKING_END) return { date: real.date, min: real.min, demo: false, ended: false };
    if (DEMO_MODE) { var d = demoNow(); return { date: d.date, min: d.min, demo: true, ended: false }; }
    return { date: real.date, min: real.min, demo: false, ended: true };
  }
  /* 日本時間の実際の今日（予約番号などの表示用。デモ日時の影響を受けません） */
  function realJstDate() { return jstParts(Date.now()).date; }
  /* 予約候補の最初の日：「明日」と「予約開始日」の遅いほう（今日・過去の日付は選べない） */
  function firstBookableDate() {
    var t = parseYmd(clock().date);
    t.setDate(t.getDate() + 1);
    var tomorrow = ymd(t);
    return tomorrow > BOOKING_START ? tomorrow : BOOKING_START;
  }

  /* 予約期間内の日付の一覧（今日より前は含めない）。lenient=true のときは今日を考慮しない（完了画面用） */
  function bookableDates(planId, lenient) {
    var plan = PLANS[planId], list = [];
    var d = parseYmd(lenient ? BOOKING_START : firstBookableDate()), end = parseYmd(BOOKING_END);
    while (d <= end) {
      var s = ymd(d);
      if (!plan || !plan.weekdaysOnly || isWeekday(s)) list.push(s);
      d.setDate(d.getDate() + 1);
    }
    return list;
  }

  /* ---------- 入館時間の枠 ---------- */
  function toMin(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function slotsFor(planId) {
    var s = PLANS[planId].slot, out = [];
    for (var m = toMin(s.start); m <= toMin(s.end); m += s.step) {
      out.push(pad(Math.floor(m / 60)) + ":" + pad(m % 60));
    }
    return out;
  }
  /* 今日の枠で、現在時刻より後でないもの（過ぎた枠）は選べない。時刻ちょうどの枠も選べない */
  function slotPast(planId, date, time) {
    var c = clock();
    if (date < c.date) return true;
    return date === c.date && toMin(time) <= c.min;
  }
  /* 今日で、選べる枠が1つも残っていない日 */
  function isDayClosed(planId, date) {
    if (date !== clock().date) return false;
    return slotsFor(planId).every(function (t) { return slotPast(planId, date, t); });
  }
  function isBookable(planId, s, lenient) {
    if (bookableDates(planId, lenient).indexOf(s) === -1) return false;
    return lenient ? true : !isDayClosed(planId, s);
  }

  /* ---------- 擬似的な空き状況（練習用。日付とプランから常に同じ結果になる） ---------- */
  function hash(str) {
    var x = 5381;
    for (var i = 0; i < str.length; i++) { x = ((x << 5) + x + str.charCodeAt(i)) >>> 0; }
    return x;
  }
  function dayRemaining(planId, date) {
    var plan = PLANS[planId], h = hash("day|" + planId + "|" + date);
    /* 期間中の日付は、すべて選べる（日単位の満席は設けない。満席の練習は、時間枠の満席で行う） */
    if (h % 5 === 1) return 1 + ((h >>> 3) % 3);     // 残りわずか（1〜3）の日。人数オーバーの練習用
    return 1 + (h % plan.dailyLimit);                // 1〜上限
  }
  function slotFull(planId, date, time) {
    return hash("slot|" + planId + "|" + date + "|" + time) % 5 === 0;   // 約20%の枠が満席
  }

  /* ---------- 料金 ---------- */
  function calcPrice(planId, people) {
    var plan = PLANS[planId];
    if (plan.priceType === "perGroup") {
      return { total: plan.price, detail: "1組（2名）" + yen(plan.price) + "／1人あたり " + yen(plan.price / plan.fixedPeople) };
    }
    return { total: plan.price * people, detail: yen(plan.price) + " × " + people + "名" };
  }
  /* 通常価格の合計（比較表示用）。SHOW_ORIGINAL_PRICE が false のときは null */
  function calcOriginal(planId, people) {
    var plan = PLANS[planId];
    if (!SHOW_ORIGINAL_PRICE || !plan.originalPrice) return null;
    var total = plan.priceType === "perGroup" ? plan.originalPrice : plan.originalPrice * people;
    return { total: total, saving: total - calcPrice(planId, people).total };
  }
  function yen(n) { return "¥" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  /* ---------- 保存（sessionStorage。ブラウザ内のみ。送信なし） ---------- */
  function load(key) {
    try { var v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function save(key, obj) {
    try { sessionStorage.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function remove(key) { try { sessionStorage.removeItem(key); } catch (e) {} }

  w.YUGE = {
    BOOKING_START: BOOKING_START, BOOKING_END: BOOKING_END, MAX_PEOPLE: MAX_PEOPLE, SHOW_ORIGINAL_PRICE: SHOW_ORIGINAL_PRICE,
    PLANS: PLANS, ORDER: ORDER,
    dateLabel: dateLabel, dateLabelFull: dateLabelFull, isWeekday: isWeekday,
    bookableDates: bookableDates, isBookable: isBookable, slotsFor: slotsFor,
    clock: clock, realJstDate: realJstDate, firstBookableDate: firstBookableDate,
    slotPast: slotPast, isDayClosed: isDayClosed,
    dayRemaining: dayRemaining, slotFull: slotFull,
    calcPrice: calcPrice, calcOriginal: calcOriginal, yen: yen,
    load: load, save: save, remove: remove,
    KEY_DRAFT: "yuge_demo_draft", KEY_DONE: "yuge_demo_done"
  };
})(window);
