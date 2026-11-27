/* ============================================================
   booking.js｜予約フォーム → 確認 → 完了（練習用）
   - 入力画面・確認画面の途中データは sessionStorage（このタブ内）にだけ保存します。
   - 確認画面で「予約を確定する」を押したときだけ、Google Apps Script（js/config.js の GAS_URL）へ
     予約データを送信し、スプレッドシートに保存できた場合だけ完了画面へ進みます。
   - 画面の表示は textContent で行い、入力値をHTMLとして解釈しません。
   - 入力内容（個人情報）は console などに出力しません。
   ============================================================ */
(function () {
  "use strict";
  var Y = window.YUGE;
  var page = document.body.getAttribute("data-page");

  function $(id) { return document.getElementById(id); }
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function fullToHalf(s) {
    return s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
            .replace(/[‐－ー−]/g, "-");
  }
  function peopleText(plan, n) { return plan.fixedPeople ? "2名（1組）" : n + "名"; }

  /* 共通：確認・完了で使う一覧と料金の描画 */
  function renderSummary(data, listEl) {
    var plan = Y.PLANS[data.plan];
    var rows = [["プラン", plan.name]];
    if (plan.duration) rows.push(["利用時間", plan.duration]);
    rows.push(["ご利用日", Y.dateLabelFull(data.date)]);
    rows.push(["入館時間", data.time]);
    rows.push(["人数", peopleText(plan, data.people)]);
    rows.push(["お名前", data.name]);
    rows.push(["フリガナ", data.kana]);
    rows.push(["メールアドレス", data.email]);
    rows.push(["電話番号", data.tel]);
    rows.push(["お支払い方法", data.payment + "（練習用・実際の決済なし）"]);
    rows.push(["備考", data.note ? data.note : "なし"]);
    listEl.textContent = "";
    rows.forEach(function (r) {
      var row = make("div", "list__row");
      row.appendChild(make("dt", null, r[0]));
      row.appendChild(make("dd", null, r[1]));
      listEl.appendChild(row);
    });
    var price = Y.calcPrice(data.plan, data.people);
    $("sum-total").textContent = Y.yen(price.total);
    $("sum-detail").textContent = price.detail;
  }

  /* 日付の表示用（"2026-11-18" → "2026年11月18日"／"11月18日"） */
  function ymdJa(s) { var p = s.split("-"); return +p[0] + "年" + +p[1] + "月" + +p[2] + "日"; }
  function mdJa(s) { var p = s.split("-"); return +p[1] + "月" + +p[2] + "日"; }

  /* デモ期間中（受付終了後の課題確認用）は、3画面の上部に実際の予約受付ではないことを表示する */
  function showDemoNotice() {
    if (!Y.clock().demo) return;
    var main = document.querySelector("main");
    if (!main) return;
    var box = make("div", "notice demo-period-notice");
    box.setAttribute("role", "note");
    box.appendChild(make("strong", null, "【課題確認用デモ】"));
    box.appendChild(document.createTextNode(
      "キャンペーンの予約受付（" + mdJa(Y.BOOKING_END) + "まで）は終了しています。" +
      "これは予約の流れを確認していただくためのデモで、実際の予約受付ではありません。" +
      "日付・時間は、受付期間中のものとして表示しています。"));
    main.insertBefore(box, main.firstChild);
  }

  /* 保存データが正しい形かを確認（直接アクセス・改ざん対策）
     lenient=true：日付・時刻が「いま」を過ぎていても可（予約後に表示する完了画面用） */
  function isValidData(d, lenient) {
    if (!d || !Y.PLANS[d.plan]) return false;
    var plan = Y.PLANS[d.plan];
    if (!Y.isBookable(d.plan, d.date, lenient)) return false;
    if (Y.slotsFor(d.plan).indexOf(d.time) === -1) return false;
    if (!lenient && Y.slotPast(d.plan, d.date, d.time)) return false;
    if (plan.fixedPeople ? d.people !== 2 : !(d.people >= 1 && d.people <= Y.MAX_PEOPLE)) return false;
    return !!(d.name && d.kana && d.email && d.tel && d.payment);
  }

  /* ============================================================
     ① 予約フォーム
     ============================================================ */
  function initReserve() {
    var form = $("booking-form");
    var draft = Y.load(Y.KEY_DRAFT) || {};
    var planParam = new URLSearchParams(location.search).get("plan");
    var currentPlan = Y.PLANS[draft.plan] ? draft.plan : (Y.PLANS[planParam] ? planParam : "");

    /* --- プラン選択肢を描画 --- */
    var planBox = $("plan-options");
    Y.ORDER.forEach(function (id) {
      var p = Y.PLANS[id];
      var label = make("label", "choice");
      var input = make("input");
      input.type = "radio"; input.name = "plan"; input.value = id;
      if (id === currentPlan) input.checked = true;
      var body = make("span", "choice__body");
      var top = make("span", "choice__top");
      top.appendChild(make("span", "choice__name", p.name));
      top.appendChild(make("span", "choice__camp", "キャンペーン価格"));
      body.appendChild(top);
      var meta = id === "pair" ? "120分・2名1組・全日OK"
               : id === "anniv90" ? "90分・1〜" + Y.MAX_PEOPLE + "名"
               : "入館7:00〜10:00・平日限定・1〜" + Y.MAX_PEOPLE + "名";
      body.appendChild(make("span", "choice__meta", meta));
      if (Y.SHOW_ORIGINAL_PRICE && p.originalPrice) {
        var was = make("span", "choice__was");
        var old = make("span", "choice__old", "通常 ");
        old.appendChild(make("s", null, Y.yen(p.originalPrice)));
        was.appendChild(old);
        if (p.discountLabel) was.appendChild(make("span", "choice__off", p.discountLabel));
        body.appendChild(was);
      }
      var row = make("span", "choice__row");
      var amount = make("span", "choice__amount");
      amount.appendChild(make("small", null, "¥"));
      amount.appendChild(document.createTextNode(Y.yen(p.price).slice(1)));
      row.appendChild(amount);
      row.appendChild(make("span", "choice__unit", p.priceType === "perGroup" ? "2名合計（税込）" : "1名あたり（税込）"));
      body.appendChild(row);
      if (p.priceType === "perGroup") {
        body.appendChild(make("span", "choice__per", "1人あたり " + Y.yen(p.price / p.fixedPeople)));
      }
      label.appendChild(input); label.appendChild(body);
      planBox.appendChild(label);
    });

    var dateSel = $("date"), timeSel = $("time"), peopleSel = $("people");

    function opt(value, text, disabled) {
      var o = document.createElement("option");
      o.value = value; o.textContent = text; if (disabled) o.disabled = true;
      return o;
    }
    function selectedPlan() {
      var c = form.querySelector('input[name="plan"]:checked');
      return c ? c.value : "";
    }

    /* --- 日付 --- */
    /* 日付の説明文：予約できる期間は「明日（日本時間）」と予約開始日の遅いほうから、終了日まで */
    function dateHint(planId) {
      var first = Y.firstBookableDate();
      var base = first > Y.BOOKING_END
        ? "ご予約の受付は終了しました。"
        : first === Y.BOOKING_END
          ? "ご予約いただけるのは" + ymdJa(first) + "のみです。"
          : "ご予約いただけるのは" + ymdJa(first) + "〜" + mdJa(Y.BOOKING_END) + "です。";
      return planId === "morning" ? "朝活ととのいは平日限定です（土日・祝日は選べません）。" + base : base;
    }
    function buildDates(planId, keep) {
      dateSel.textContent = "";
      $("hint-date").textContent = dateHint(planId);
      if (!planId) {
        dateSel.appendChild(opt("", "先にプランを選んでください"));
        dateSel.disabled = true; return;
      }
      var list = Y.bookableDates(planId);
      if (!list.length) {
        dateSel.appendChild(opt("", "ご予約の受付は終了しました"));
        dateSel.disabled = true; return;
      }
      dateSel.disabled = false;
      dateSel.appendChild(opt("", "選択してください"));
      list.forEach(function (d) {
        var closed = Y.isDayClosed(planId, d);                 // 今日で、選べる時間が残っていない
        var full = Y.dayRemaining(planId, d) === 0;
        var label = Y.dateLabel(d) + (closed ? "　本日の受付は終了" : full ? "　満席" : "");
        dateSel.appendChild(opt(d, label, closed || full));
      });
      var ok = keep && Y.isBookable(planId, keep) && Y.dayRemaining(planId, keep) > 0;
      dateSel.value = ok ? keep : "";
    }

    /* --- 入館時間 --- */
    function buildTimes(planId, date, keep) {
      timeSel.textContent = "";
      if (!planId || !date) {
        timeSel.appendChild(opt("", planId ? "先に日付を選んでください" : "先にプランを選んでください"));
        timeSel.disabled = true; return;
      }
      timeSel.disabled = false;
      timeSel.appendChild(opt("", "選択してください"));
      Y.slotsFor(planId).forEach(function (t) {
        var past = Y.slotPast(planId, date, t);                // 今日の、すでに過ぎた時間
        var full = Y.slotFull(planId, date, t);
        timeSel.appendChild(opt(t, t + (past ? "　受付終了" : full ? "　満席" : ""), past || full));
      });
      var ok = keep && Y.slotsFor(planId).indexOf(keep) !== -1 && !Y.slotPast(planId, date, keep) && !Y.slotFull(planId, date, keep);
      timeSel.value = ok ? keep : "";
    }

    /* --- 人数 --- */
    function buildPeople(planId, keep) {
      var fixed = planId === "pair";
      $("people-fixed").hidden = !fixed;
      peopleSel.hidden = fixed;
      peopleSel.textContent = "";
      for (var i = 1; i <= Y.MAX_PEOPLE; i++) peopleSel.appendChild(opt(String(i), i + "名"));
      peopleSel.value = String(keep >= 1 && keep <= Y.MAX_PEOPLE ? keep : 1);
      $("hint-people").textContent = fixed ? "ペア割は2名1組でのご利用です。" : "1〜" + Y.MAX_PEOPLE + "名まで選べます。";
    }

    /* --- 残り枠・料金 --- */
    function updateAvailability() {
      var planId = selectedPlan(), date = dateSel.value;
      var base = planId === "pair" ? "ペア割は2名1組でのご利用です。" : "1〜" + Y.MAX_PEOPLE + "名まで選べます。";
      if (planId && date) {
        var plan = Y.PLANS[planId];
        $("hint-people").textContent = base + "（この日の残り枠：" + Y.dayRemaining(planId, date) + plan.unit + "・練習用の擬似データ）";
      } else {
        $("hint-people").textContent = base;
      }
    }
    function updateSum() {
      var planId = selectedPlan();
      if (!planId) { $("sum-total").textContent = "—"; $("sum-detail").textContent = "プランを選ぶと表示されます。"; $("sum-save").hidden = true; return; }
      var n = planId === "pair" ? 2 : parseInt(peopleSel.value, 10) || 1;
      var price = Y.calcPrice(planId, n);
      $("sum-total").textContent = Y.yen(price.total);
      $("sum-detail").textContent = price.detail;
      var orig = Y.calcOriginal(planId, n), save = $("sum-save");
      if (orig && orig.saving > 0) {
        save.textContent = "通常価格 " + Y.yen(orig.total) + " より " + Y.yen(orig.saving) + " おトク";
        save.hidden = false;
      } else { save.hidden = true; }
    }

    /* --- 初期表示 --- */
    buildDates(currentPlan, draft.date);
    buildTimes(currentPlan, dateSel.value, draft.time);
    buildPeople(currentPlan, draft.people);
    updateAvailability(); updateSum();
    ["name", "kana", "email", "tel", "note"].forEach(function (k) { if (draft[k]) $(k).value = draft[k]; });
    if (draft.payment) {
      var pr = form.querySelector('input[name="payment"][value="' + draft.payment + '"]');
      if (pr) pr.checked = true;
    }
    if (draft.agree) $("agree").checked = true;

    /* --- 変更イベント --- */
    form.addEventListener("change", function (e) {
      var t = e.target;
      if (t.name === "plan") {
        var p = t.value;
        buildDates(p, dateSel.value);
        buildTimes(p, dateSel.value, timeSel.value);
        buildPeople(p, parseInt(peopleSel.value, 10));
        updateAvailability(); updateSum();
        clearError("plan"); clearError("date"); clearError("time"); clearError("people");
      } else if (t.id === "date") {
        buildTimes(selectedPlan(), dateSel.value, timeSel.value);
        updateAvailability(); clearError("date"); clearError("time");
      } else if (t.id === "people") {
        updateSum(); clearError("people");
      } else if (t.name === "payment") { clearError("payment"); }
      else if (t.id === "agree") { clearError("agree"); }
    });
    form.addEventListener("input", function (e) {
      var id = e.target.id;
      if (["name", "kana", "email", "tel", "note"].indexOf(id) !== -1 && !$("err-" + id).hidden) validateField(id);
    });
    form.addEventListener("focusout", function (e) {
      var id = e.target.id;
      if (["name", "kana", "email", "tel"].indexOf(id) !== -1) validateField(id);
    });

    /* --- 値の取得 --- */
    function read() {
      var planId = selectedPlan();
      var pay = form.querySelector('input[name="payment"]:checked');
      return {
        plan: planId,
        date: dateSel.value,
        time: timeSel.value,
        people: planId === "pair" ? 2 : parseInt(peopleSel.value, 10) || 0,
        name: $("name").value.trim(),
        kana: $("kana").value.trim(),
        email: $("email").value.trim(),
        tel: fullToHalf($("tel").value.trim()).replace(/[\s-]/g, ""),
        note: $("note").value.trim(),
        payment: pay ? pay.value : "",
        agree: $("agree").checked
      };
    }

    /* --- 入力チェック --- */
    var rules = {
      plan: function (v) { return v.plan ? "" : "プランを選んでください。"; },
      date: function (v) {
        if (!v.date) return Y.firstBookableDate() > Y.BOOKING_END ? "ご予約の受付は終了しました。" : "ご利用日を選んでください。";
        if (v.plan && Y.isDayClosed(v.plan, v.date)) return "本日の受付は終了しました。別の日をお選びください。";
        if (v.plan && !Y.isBookable(v.plan, v.date)) return v.plan === "morning" ? "朝活ととのいは平日のみご利用いただけます。" : "選べない日付です。";
        if (v.plan && Y.dayRemaining(v.plan, v.date) === 0) return "この日は満席です。別の日をお選びください。";
        return "";
      },
      time: function (v) {
        if (!v.time) return "入館時間を選んでください。";
        if (v.plan && v.date && Y.slotPast(v.plan, v.date, v.time)) return "この時間は受付を終了しました。別の時間をお選びください。";
        if (v.plan && v.date && Y.slotFull(v.plan, v.date, v.time)) return "この時間は満席です。別の時間をお選びください。";
        return "";
      },
      people: function (v) {
        if (v.plan === "pair") return "";
        if (!(v.people >= 1 && v.people <= Y.MAX_PEOPLE)) return "人数を1〜" + Y.MAX_PEOPLE + "名で選んでください。";
        if (v.plan && v.date && Y.isBookable(v.plan, v.date)) {
          var rest = Y.dayRemaining(v.plan, v.date);
          if (v.people > rest && rest > 0) return "この日の残り枠は" + rest + Y.PLANS[v.plan].unit + "です。人数を減らすか、別の日をお選びください。";
        }
        return "";
      },
      name: function (v) { return !v.name ? "お名前を入力してください。" : ""; },
      kana: function (v) {
        if (!v.kana) return "フリガナを入力してください。";
        return /^[ぁ-んァ-ヶー\s　]+$/.test(v.kana) ? "" : "ひらがなまたはカタカナで入力してください。";
      },
      email: function (v) {
        if (!v.email) return "メールアドレスを入力してください。";
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) ? "" : "メールアドレスの形式が正しくありません。";
      },
      tel: function (v) {
        if (!v.tel) return "電話番号を入力してください。";
        return /^0\d{9,10}$/.test(v.tel) ? "" : "電話番号は市外局番から、10〜11桁の数字で入力してください。";
      },
      payment: function (v) { return v.payment ? "" : "お支払い方法を選んでください。"; },
      note: function (v) { return v.note.length > 200 ? "備考は200文字以内で入力してください。" : ""; },
      agree: function (v) { return v.agree ? "" : "内容への同意にチェックを入れてください。"; }
    };
    var ORDER = ["plan", "date", "time", "people", "name", "kana", "email", "tel", "payment", "note", "agree"];
    var FOCUS = { plan: function () { return form.querySelector('input[name="plan"]'); },
                  payment: function () { return form.querySelector('input[name="payment"]'); } };
    function controlOf(id) { return FOCUS[id] ? FOCUS[id]() : $(id === "people" && $("people").hidden ? "label-people" : id); }
    function markInvalid(id, bad) {
      var targets = id === "plan" ? [$("field-plan")] : id === "payment" ? [$("field-payment")] : [$(id)];
      targets.forEach(function (t) { if (!t) return; if (bad) t.setAttribute("aria-invalid", "true"); else t.removeAttribute("aria-invalid"); });
    }
    function setError(id, msg) { var e = $("err-" + id); e.textContent = msg; e.hidden = false; markInvalid(id, true); }
    function clearError(id) { var e = $("err-" + id); if (!e) return; e.textContent = ""; e.hidden = true; markInvalid(id, false); }
    function validateField(id) {
      var msg = rules[id](read());
      if (msg) setError(id, msg); else clearError(id);
      return msg;
    }
    var LABELS = { plan: "プラン", date: "ご利用日", time: "入館時間", people: "人数", name: "お名前", kana: "フリガナ",
                   email: "メールアドレス", tel: "電話番号", payment: "お支払い方法", note: "備考", agree: "同意" };

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var errs = [];
      ORDER.forEach(function (id) { var m = validateField(id); if (m) errs.push({ id: id, msg: m }); });
      var box = $("error-summary"), list = $("error-list");
      if (errs.length) {
        list.textContent = "";
        errs.forEach(function (er) {
          var li = make("li"), a = make("a", null, LABELS[er.id] + "：" + er.msg);
          a.href = "#"; a.addEventListener("click", function (ev) { ev.preventDefault(); var c = controlOf(er.id); if (c && c.focus) c.focus(); });
          li.appendChild(a); list.appendChild(li);
        });
        box.hidden = false; box.focus();
        box.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      box.hidden = true;
      var data = read();
      if (!Y.save(Y.KEY_DRAFT, data)) {
        list.textContent = ""; list.appendChild(make("li", null, "このブラウザでは入力内容を一時保存できないため、先に進めません（プライベートブラウズなどをご確認ください）。"));
        box.hidden = false; box.focus(); return;
      }
      location.href = "confirm.html";
    });
  }

  /* ============================================================
     ② 確認画面
     ============================================================ */
  function initConfirm() {
    var data = Y.load(Y.KEY_DRAFT);
    if (!isValidData(data)) { location.replace("reserve.html"); return; }
    renderSummary(data, $("confirm-list"));

    var btn = $("submit-btn"), errBox = $("confirm-error");
    var busy = false, finished = false;       // busy=送信中、finished=保存成功（以後は送れない）
    var cfg = window.YUGE_CONFIG || {};

    /* 送信ごとの固有ID。通信が途切れて再送しても、GAS側で二重登録されないための目印。
       再読み込みしても変わらないよう、下書きデータに持たせる（内容を修正して入力し直すと新しいIDになる）。 */
    if (!data.requestId) { data.requestId = makeRequestId(); Y.save(Y.KEY_DRAFT, data); }

    function showError(msg) { errBox.textContent = msg; errBox.hidden = false; }
    function resetButton(label) { busy = false; btn.disabled = false; btn.textContent = label || "予約を確定する"; }

    btn.addEventListener("click", function () {
      if (busy || finished) return;                      // 2度押し防止
      errBox.hidden = true;
      if (!isValidData(data)) {                          // 画面を開いたまま時間が過ぎた場合
        showError("ご選択の日時は受付を終了しました。「入力内容を修正する」から日時を選び直してください。");
        return;
      }
      if (!strictCheck(data)) {                          // 送信前の最終チェック（改ざん・直接アクセス対策）
        showError("入力内容に不備があります。「入力内容を修正する」からもう一度ご確認ください。");
        return;
      }
      var url = String(cfg.GAS_URL || "").trim();
      if (!url) {
        showError("送信先（Google Apps Script）が未設定です。js/config.js の GAS_URL にウェブアプリのURLを設定してください。");
        return;
      }
      if (!GAS_URL_RE.test(url)) {
        showError("送信先のURLの形式が正しくありません。js/config.js の GAS_URL をご確認ください（https://script.google.com/macros/s/…/exec の形です）。");
        return;
      }

      busy = true; btn.disabled = true; btn.textContent = "送信中…";
      send(url, data).then(function (res) {
        if (res && res.ok === true && typeof res.reservationNo === "string" && /^DEMO-\d{8}-[A-Z0-9]{4}$/.test(res.reservationNo)) {
          // ★ 保存に成功した場合だけ、ここから先に進む
          var done = {};
          Object.keys(data).forEach(function (k) { done[k] = data[k]; });
          done.reservationNo = res.reservationNo;
          done.confirmedAt = new Date().toISOString();
          finished = true;
          if (!Y.save(Y.KEY_DONE, done)) {
            // 保存自体はできているので、再送信はしない（完了画面だけ表示できない）
            btn.textContent = "保存済み";
            showError("予約データはスプレッドシートに保存されましたが、このブラウザでは完了画面の表示用データを一時保存できませんでした。デモ受付番号は " + res.reservationNo + " です。");
            return;
          }
          Y.remove(Y.KEY_DRAFT);
          location.href = "complete.html";
          return;
        }
        showError(messageFor(res));
        resetButton("もう一度送信する");
      }, function (kind) {
        showError(kind === "timeout"
          ? "送信に時間がかかっています。通信状況をご確認のうえ、もう一度お試しください。（同じ内容を再送信しても二重には登録されません）"
          : "送信できませんでした。通信状況をご確認のうえ、もう一度お試しください。（同じ内容を再送信しても二重には登録されません）");
        resetButton("もう一度送信する");
      });
    });
  }

  /* ---------- GAS への送信まわり ---------- */

  /* GASのウェブアプリURL（個人用 / Google Workspace 用）だけを許可する */
  var GAS_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+\/|macros\/)s\/[A-Za-z0-9_-]+\/exec$/;

  /* 送信用の固有ID（推測されにくい乱数。英数字とハイフンのみ） */
  function makeRequestId() {
    var a = new Uint8Array(16), hex = "";
    try { (window.crypto || window.msCrypto).getRandomValues(a); }
    catch (e) { for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < a.length; j++) hex += (a[j] < 16 ? "0" : "") + a[j].toString(16);
    return "r-" + hex;
  }

  /* 送信前の最終チェック。入力画面（reserve）のチェックと同じ基準にそろえている。
     ※ 入力画面のルールを変えたら、ここと gas/Code.gs も同じように直してください。 */
  function strictCheck(d) {
    if (typeof d.name !== "string" || !d.name || d.name.length > 40) return false;
    if (typeof d.kana !== "string" || !/^[ぁ-んァ-ヶー\s　]+$/.test(d.kana) || d.kana.length > 60) return false;
    if (typeof d.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || d.email.length > 100) return false;
    if (typeof d.tel !== "string" || !/^0\d{9,10}$/.test(d.tel)) return false;
    if (d.payment !== "事前決済" && d.payment !== "現地払い") return false;
    if (d.note != null && (typeof d.note !== "string" || d.note.length > 200)) return false;
    return d.agree === true;
  }

  /* GAS へ送って、結果(JSON)を返す。失敗時は "timeout" か "network" で reject する。
     Content-Type を text/plain にするのは、ブラウザの事前確認(CORSプリフライト)を避けて、GASで確実に受け取るため。 */
  function send(url, d) {
    var body = JSON.stringify({
      requestId: d.requestId, plan: d.plan, date: d.date, time: d.time, people: d.people,
      name: d.name, kana: d.kana, email: d.email, tel: d.tel,
      payment: d.payment, note: d.note || "", agree: d.agree === true
    });
    var ms = +((window.YUGE_CONFIG || {}).TIMEOUT_MS) || 20000;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; if (ctrl) ctrl.abort(); }, ms);
    return new Promise(function (resolve, reject) {
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: body,
        redirect: "follow",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        return r.text();
      }).then(function (t) {
        clearTimeout(timer);
        try { resolve(JSON.parse(t)); } catch (e) { resolve(null); }   // JSONでない応答は「失敗」として扱う
      }, function () {
        clearTimeout(timer);
        reject(timedOut ? "timeout" : "network");
      });
    });
  }

  /* GAS からの失敗応答を、お客様向けの文にする（入力値は表示しない） */
  var FIELD_LABELS = { plan: "プラン", date: "ご利用日", time: "入館時間", people: "人数", name: "お名前", kana: "フリガナ",
                       email: "メールアドレス", tel: "電話番号", payment: "お支払い方法", note: "備考", agree: "同意" };
  function messageFor(res) {
    var code = res && res.code;
    if (code === "VALIDATION") {
      var names = (res.fields || []).filter(function (f) { return FIELD_LABELS[f]; }).map(function (f) { return FIELD_LABELS[f]; });
      return "保存できませんでした。入力内容に問題があります" + (names.length ? "（" + names.join("・") + "）" : "") + "。「入力内容を修正する」からご確認ください。";
    }
    if (code === "BUSY") return "ただいま混み合っています。少し待ってから、もう一度送信してください。";
    if (code === "FULL") return "保存の上限に達しているため、受け付けられません。管理者にご連絡ください。";
    return "保存できませんでした。時間をおいて、もう一度お試しください。（予約データは保存されていません）";
  }

  /* ============================================================
     ③ 完了画面
     ============================================================ */
  function initComplete() {
    var data = Y.load(Y.KEY_DONE);
    if (!isValidData(data, true) || !data.reservationNo) { location.replace("reserve.html"); return; }
    $("res-no").textContent = data.reservationNo;
    renderSummary(data, $("done-list"));
    $("again-link").addEventListener("click", function () { Y.remove(Y.KEY_DONE); });
  }

  showDemoNotice();   // デモ期間中だけ「課題確認用のデモ」の表示を出す
  if (page === "reserve") initReserve();
  else if (page === "confirm") initConfirm();
  else if (page === "complete") initComplete();
})();
