/**
 * 湯気 YUGE Sauna & Spa 神田（練習用）｜予約データ受信・保存用 Google Apps Script
 * ------------------------------------------------------------------
 * ・LP の確認画面から送られた予約データ（JSON）を受け取り、検証して、
 *   Google スプレッドシートの1行として保存します。
 * ・「保存できた」ことは「予約が成立した」ことではありません（練習用デモです）。
 * ・個人情報はログ（Logger / console）に出力しません。
 *
 * ■ 使い方（かんたん）
 *   1. 保存先のスプレッドシートを開く →［拡張機能］→［Apps Script］
 *   2. このファイルの中身を貼り付けて保存
 *   3. 関数 setup を1回だけ実行（権限の承認が出ます）
 *   4. ［デプロイ］→［新しいデプロイ］→ 種類「ウェブアプリ」で公開
 *   詳しくは「設定手順書」を見てください。
 *
 * ■ 設定（Script Properties＝スクリプトプロパティ）※任意
 *   SPREADSHEET_ID : 保存先スプレッドシートのID。
 *                    スプレッドシートから開いたスクリプト（コンテナバインド）なら不要です。
 */

/* ===================== 設定 ===================== */
var CONFIG = {
  SHEET_NAME: "予約データ",
  TIMEZONE: "Asia/Tokyo",
  MAX_BODY_LENGTH: 10000,   // 受け取るデータの最大文字数（大きすぎる送信を拒否）
  MAX_ROWS: 5000,           // 保存できる最大行数（スパム等でシートが膨らむのを防ぐ）
  LOCK_WAIT_MS: 10000,      // 同時書き込みの待ち時間
  STATUS_TEXT: "デモ保存のみ（予約は成立していません）"
};

/* ------------------------------------------------------------
   予約ルール（LP の js/plans.js と同じ内容にそろえてください。
   plans.js の BOOKING_START / BOOKING_END / HOLIDAYS / PLANS を変えたら、ここも変えます）
   ------------------------------------------------------------ */
var RULES = {
  BOOKING_START: "2026-11-01",
  BOOKING_END: "2026-12-15",
  HOLIDAYS: ["2026-11-23"],
  MAX_PEOPLE: 4,
  PAYMENTS: ["事前決済", "現地払い"],
  PLANS: {
    pair:    { name: "ペア割",       price: 4600, perGroup: true,  fixedPeople: 2, weekdaysOnly: false, slot: { start: "10:00", end: "20:00", step: 30 } },
    anniv90: { name: "10周年パック", price: 1600, perGroup: false, fixedPeople: 0, weekdaysOnly: false, slot: { start: "10:00", end: "20:30", step: 30 } },
    morning: { name: "朝活ととのい", price: 1400, perGroup: false, fixedPeople: 0, weekdaysOnly: true,  slot: { start: "07:00", end: "10:00", step: 30 } }
  }
};

/* 保存する列（この順番でスプレッドシートに並びます） */
var HEADERS = [
  "受付日時(JST)", "デモ受付番号", "requestId", "プラン", "ご利用日", "入館時間", "人数",
  "お名前", "フリガナ", "メールアドレス", "電話番号", "お支払い方法", "備考", "お支払い予定額(円)", "状態"
];
var COL_REQUEST_ID = 3;   // requestId の列（重複送信の判定に使用）
var COL_RES_NO = 2;       // デモ受付番号の列

/* ===================== 入口 ===================== */

/** 動作確認用：ブラウザでURLを開くと {"ok":true,...} が表示されます（データは返しません） */
function doGet() {
  return json_({ ok: true, service: "yuge-demo-booking", note: "POST only. This is a practice demo." });
}

/** 予約データの受信 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var body = e && e.postData && e.postData.contents;
    if (typeof body !== "string" || !body.length) return fail_("BAD_REQUEST");
    if (body.length > CONFIG.MAX_BODY_LENGTH) return fail_("TOO_LARGE");

    var payload;
    try { payload = JSON.parse(body); } catch (err) { return fail_("BAD_JSON"); }

    var result = validate_(payload);
    if (result.errors.length) return fail_("VALIDATION", { fields: result.errors });
    var d = result.data;

    try {
      lock.waitLock(CONFIG.LOCK_WAIT_MS);   // 同時に届いても1件ずつ処理する
      locked = true;
    } catch (lockErr) {
      return fail_("BUSY");                 // 混み合っている。あとで再送信してもらう
    }

    var sheet = getSheet_();

    // 同じ requestId がすでに保存済みなら、二重登録せず「成功（重複）」を返す
    var existing = findRowByRequestId_(sheet, d.requestId);
    if (existing) return json_({ ok: true, duplicate: true, reservationNo: existing });

    if (sheet.getLastRow() - 1 >= CONFIG.MAX_ROWS) return fail_("FULL");

    var resNo = makeReservationNo_(sheet);
    var row = [
      Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss"),
      resNo,
      d.requestId,
      RULES.PLANS[d.plan].name,
      d.date,
      d.time,
      d.people,
      d.name,
      d.kana,
      d.email,
      d.tel,
      d.payment,
      d.note,
      d.total,
      CONFIG.STATUS_TEXT
    ];

    var next = sheet.getLastRow() + 1;
    var range = sheet.getRange(next, 1, 1, HEADERS.length);
    range.setNumberFormat("@");        // すべて「書式なしテキスト」で保存（電話番号の先頭の0が消える・「=」で始まる文字が数式になる、を防ぐ）
    range.setValues([row]);
    SpreadsheetApp.flush();            // 保存を確定してから成功を返す

    return json_({ ok: true, duplicate: false, reservationNo: resNo });
  } catch (err) {
    // 個人情報を含めないよう、エラーの種類だけを記録する
    console.error("doPost failed: " + (err && err.name ? err.name : "Error"));
    return fail_("SERVER_ERROR");
  } finally {
    if (locked) lock.releaseLock();
  }
}

/* ===================== 初期設定（手動で1回実行） ===================== */

/** シートと見出し行を用意します。GASエディタで setup を選んで［実行］してください。 */
function setup() {
  var sheet = getSheet_();
  console.log("準備OK: シート「" + sheet.getName() + "」");
}

/* ===================== 検証 ===================== */

/**
 * 受信データを検証し、整えたデータを返す。
 * errors には「どの項目が不正か」だけを入れる（入力値そのものは返さない）。
 */
function validate_(p) {
  var errors = [];
  var d = {};
  if (!p || typeof p !== "object" || Array.isArray(p)) return { errors: ["body"], data: null };

  function str(key, max) {
    var v = p[key];
    if (typeof v !== "string") { errors.push(key); return ""; }
    v = v.replace(/\r\n?/g, "\n").trim();
    if (v.length > max) { errors.push(key); return ""; }
    return v;
  }
  function noControl(key, v, allowNewline) {
    var re = allowNewline ? /[\u0000-\u0009\u000B-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/;
    if (re.test(v)) { errors.push(key); return false; }
    return true;
  }

  // requestId（重複送信の判定に使う、英数字とハイフンのみ）
  d.requestId = str("requestId", 64);
  if (!/^[A-Za-z0-9-]{16,64}$/.test(d.requestId)) errors.push("requestId");

  // プラン
  d.plan = str("plan", 20);
  var plan = Object.prototype.hasOwnProperty.call(RULES.PLANS, d.plan) ? RULES.PLANS[d.plan] : null;
  if (!plan) errors.push("plan");

  // 日付
  d.date = str("date", 10);
  if (!isValidDate_(d.date) || d.date < RULES.BOOKING_START || d.date > RULES.BOOKING_END) {
    errors.push("date");
  } else if (plan && plan.weekdaysOnly && !isWeekday_(d.date)) {
    errors.push("date");
  }

  // 入館時間
  d.time = str("time", 5);
  if (!plan || slotsFor_(plan).indexOf(d.time) === -1) errors.push("time");

  // 人数
  d.people = p.people;
  if (typeof d.people !== "number" || d.people % 1 !== 0) {
    errors.push("people");
  } else if (plan) {
    if (plan.fixedPeople ? d.people !== plan.fixedPeople : !(d.people >= 1 && d.people <= RULES.MAX_PEOPLE)) errors.push("people");
  }

  // お客様情報
  d.name = str("name", 40);
  if (!d.name || !noControl("name", d.name, false)) pushOnce_(errors, "name");

  d.kana = str("kana", 60);
  if (!/^[ぁ-んァ-ヶー\s　]+$/.test(d.kana) || !noControl("kana", d.kana, false)) pushOnce_(errors, "kana");

  d.email = str("email", 100);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) pushOnce_(errors, "email");

  d.tel = str("tel", 15);
  if (!/^0\d{9,10}$/.test(d.tel)) pushOnce_(errors, "tel");

  d.payment = str("payment", 10);
  if (RULES.PAYMENTS.indexOf(d.payment) === -1) errors.push("payment");

  // 備考（任意・200文字まで。無い場合は空文字）
  if (p.note === undefined || p.note === null || p.note === "") {
    d.note = "";
  } else {
    d.note = str("note", 200);
    noControl("note", d.note, true);
  }

  // 同意（必須）
  if (p.agree !== true) errors.push("agree");

  // 料金はクライアントの値を信用せず、サーバー側で再計算する
  d.total = plan && !errors.length ? (plan.perGroup ? plan.price : plan.price * d.people) : 0;

  return { errors: uniq_(errors), data: d };
}

function pushOnce_(arr, key) { if (arr.indexOf(key) === -1) arr.push(key); }
function uniq_(arr) { return arr.filter(function (v, i) { return arr.indexOf(v) === i; }); }

/** "2026-11-18" が実在する日付か（2月30日などを弾く） */
function isValidDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split("-"), y = +p[0], m = +p[1], dd = +p[2];
  var t = new Date(Date.UTC(y, m - 1, dd));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === dd;
}

/** 平日（月〜金）かつ祝日でない */
function isWeekday_(s) {
  var p = s.split("-");
  var g = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
  return g >= 1 && g <= 5 && RULES.HOLIDAYS.indexOf(s) === -1;
}

/** 入館できる時間枠の一覧（plans.js と同じ計算） */
function slotsFor_(plan) {
  function toMin(t) { var q = t.split(":"); return +q[0] * 60 + +q[1]; }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  var out = [];
  for (var m = toMin(plan.slot.start); m <= toMin(plan.slot.end); m += plan.slot.step) {
    out.push(pad(Math.floor(m / 60)) + ":" + pad(m % 60));
  }
  return out;
}

/* ===================== スプレッドシート操作 ===================== */

function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("SPREADSHEET_ID");
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("NoSpreadsheet");
  var sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    var head = sheet.getRange(1, 1, 1, HEADERS.length);
    head.setNumberFormat("@");
    head.setValues([HEADERS]).setFontWeight("bold").setBackground("#F3EBDD");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** requestId が保存済みなら、その行のデモ受付番号を返す。なければ null */
function findRowByRequestId_(sheet, requestId) {
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var ids = sheet.getRange(2, COL_REQUEST_ID, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === requestId) return String(sheet.getRange(i + 2, COL_RES_NO).getValue());
  }
  return null;
}

/** DEMO-20261126-AB12 の形。すでに使われている番号とは重ならないようにする */
function makeReservationNo_(sheet) {
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var last = sheet.getLastRow();
  var used = {};
  if (last >= 2) {
    sheet.getRange(2, COL_RES_NO, last - 1, 1).getValues().forEach(function (r) { used[String(r[0])] = true; });
  }
  var day = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyyMMdd");
  for (var n = 0; n < 50; n++) {
    var s = "";
    for (var i = 0; i < 4; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    var no = "DEMO-" + day + "-" + s;
    if (!used[no]) return no;
  }
  throw new Error("NoUniqueNumber");
}

/* ===================== 応答 ===================== */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function fail_(code, extra) {
  var o = { ok: false, code: code };
  if (extra) for (var k in extra) o[k] = extra[k];
  return json_(o);
}
