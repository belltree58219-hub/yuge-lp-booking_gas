/* ========== 設定値（確認が取れたら値を変更） ========== */
const CONFIG = {
  reserveUrl: "reserve.html",      // 予約ページURL（練習用の予約フォーム。実在の予約システムではありません）
  periodText: "2026.11.1（日）〜 12.15（火）",
  periodEndText: "2026年12月15日",
  popularBadge: false,             // 「人気No.1」。根拠確認後に true
  showOriginalPrice: true,         // 通常価格・割引バッジ（課題資料の価格で確認済み。予約フォーム js/plans.js の SHOW_ORIGINAL_PRICE と同じ値にすること）
  showFvPrice: false,              // FVのペア割価格1行（非表示。表示するときは true）
  showGallery: true,               // 館内ギャラリー（写真を実写に差し替えるまで false にもできます）
  queryParams: true                // 予約フォームが ?plan= に対応（reserve.html は pair / anniv90 / morning を受け取ります）
};

(function(){
  /* --- フラグによる表示切替（false/nullはDOMから削除） --- */
  document.querySelectorAll("[data-flag]").forEach(function(el){
    var key = el.getAttribute("data-flag");
    if (CONFIG[key]) { el.hidden = false; } else { el.parentNode && el.parentNode.removeChild(el); }
  });

  /* --- 期間 --- */
  var pt = document.getElementById("period-text"); if (pt) pt.textContent = CONFIG.periodText;
  var pe = document.getElementById("period-end"); if (pe) pe.textContent = CONFIG.periodEndText;

  /* --- 予約ボタンのURL --- */
  document.querySelectorAll("a[data-cta]").forEach(function(a){
    var key = a.getAttribute("data-cta");
    if (key === "line") { return; }
    var url = CONFIG.reserveUrl;
    var plan = a.getAttribute("data-plan");
    if (plan && CONFIG.queryParams && url.charAt(0) !== "#") {
      url += (url.indexOf("?") > -1 ? "&" : "?") + "plan=" + encodeURIComponent(plan);
    }
    a.setAttribute("href", url);
    /* ダミーURLの間は、押してもページ先頭に飛ばさない */
    if (url.charAt(0) === "#" && url.length > 1 && !document.querySelector(url)) {
      a.addEventListener("click", function(e){ e.preventDefault(); });
    }
  });

  /* --- 計測 --- */
  document.addEventListener("click", function(e){
    var a = e.target.closest ? e.target.closest("[data-cta]") : null;
    if (!a) return;
    var pos = a.getAttribute("data-cta");
    try {
      if (window.dataLayer) { window.dataLayer.push({event:"cta_click", cta_position: pos}); }
      else if (typeof window.gtag === "function") { window.gtag("event","cta_click",{cta_position: pos}); }
    } catch(err) {}
  });

  /* --- 友だちに送る ---
     1) スマホ・タブレットでは端末の共有機能（Web Share API）を開く（PCでは呼び出さない）（LINEもその中から選べます）
     2) PC、または共有機能が使えない／失敗したときは共有パネルを開き、LINEで送る・URLをコピーの2つを案内
     ※ JSが無効でも、リンク自体がLINEの共有URLなのでLINEで送れます */
  var share = document.getElementById("share-link");
  if (share) {
    var shareUrl = location.href.split("#")[0];   /* #以降は共有しない */
    var shareTitle = document.title;
    var lineText = shareTitle + "\n" + shareUrl;
    var lineMobile = "https://line.me/R/msg/text/?" + encodeURIComponent(lineText);
    var lineWeb = "https://social-plugins.line.me/lineit/share?url=" + encodeURIComponent(shareUrl) + "&text=" + encodeURIComponent(shareTitle);

    share.setAttribute("href", lineMobile);
    share.setAttribute("target", "_blank");
    share.setAttribute("rel", "noopener noreferrer");

    var modal = document.getElementById("share-modal");
    var urlBox = document.getElementById("share-url");
    var lineBtn = document.getElementById("share-line");
    var copyBtn = document.getElementById("share-copy");
    var closeBtn = document.getElementById("share-close");
    var msg = document.getElementById("share-msg");
    var lastFocus = null;

    var closeModal = function(){
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      document.removeEventListener("keydown", onKey);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    };
    var onKey = function(e){ if (e.key === "Escape") closeModal(); };
    var openModal = function(){
      if (!modal) { window.open(lineWeb, "_blank", "noopener"); return; }
      lastFocus = document.activeElement;
      urlBox.value = shareUrl;
      lineBtn.setAttribute("href", lineWeb);
      msg.textContent = "";
      modal.hidden = false;
      document.addEventListener("keydown", onKey);
      if (lineBtn.focus) lineBtn.focus();
    };

    var copyUrl = function(){
      var done = function(){ msg.textContent = "URLをコピーしました"; };
      var manual = function(){
        urlBox.focus(); urlBox.select();
        try { urlBox.setSelectionRange(0, urlBox.value.length); } catch(e) {}
        var ok = false;
        try { ok = document.execCommand("copy"); } catch(e) {}
        msg.textContent = ok ? "URLをコピーしました" : "URLを選択しました。長押し・右クリックでコピーしてください";
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(done, manual);
      } else { manual(); }
    };

    if (copyBtn) copyBtn.addEventListener("click", copyUrl);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (modal) modal.addEventListener("click", function(e){ if (e.target === modal) closeModal(); });
    if (urlBox) urlBox.addEventListener("focus", function(){ urlBox.select(); });

    share.addEventListener("click", function(e){
      e.preventDefault();
      var data = { title: shareTitle, text: shareTitle, url: shareUrl };
      /* 端末の共有機能はスマホ・タブレットだけで使う（PCのChromeでは呼び出さない） */
      var ua = navigator.userAgent || "";
      var uaData = navigator.userAgentData;
      var isMobile = !!(uaData && uaData.mobile) ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);   /* iPadOS */
      var canNative = isMobile && typeof navigator.share === "function";
      if (canNative) {
        try {
          if (typeof navigator.canShare === "function" && !navigator.canShare(data)) { canNative = false; }
        } catch (err) { canNative = false; }
      }
      if (canNative) {
        var r;
        try { r = navigator.share(data); } catch (err) { openModal(); return; }   /* 同期的に失敗 → 代替手段 */
        if (r && typeof r.catch === "function") {
          r.catch(function(err){
            if (err && err.name === "AbortError") return;   /* ユーザーが閉じただけ */
            openModal();                                     /* 共有に失敗 → 代替手段 */
          });
        }
      } else {
        openModal();
      }
    });
  }

  /* --- スマホ固定CTA：FVのCTAが画面外で表示、最終CTAが画面内で非表示 --- */
  var sticky = document.getElementById("sticky");
  var fvCta = document.getElementById("fv-cta");
  var finalSec = document.getElementById("final");
  if (sticky) {
    if (!("IntersectionObserver" in window) || !fvCta) {
      sticky.classList.add("is-visible");
    } else {
      var fvOut = false, finalIn = false;
      var update = function(){ sticky.classList.toggle("is-visible", fvOut && !finalIn); };
      new IntersectionObserver(function(en){
        fvOut = !en[0].isIntersecting && en[0].boundingClientRect.top < 0; update();
      }).observe(fvCta);
      if (finalSec) {
        new IntersectionObserver(function(en){ finalIn = en[0].isIntersecting; update(); }).observe(finalSec);
      }
    }
  }
})();
