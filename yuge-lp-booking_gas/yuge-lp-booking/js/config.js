/* ============================================================
   config.js｜予約データの送信先（Google Apps Script）の設定
   ------------------------------------------------------------
   ■ 設定方法
     GAS を「ウェブアプリ」として公開すると、次の形のURLが発行されます。
       https://script.google.com/macros/s/xxxxxxxxxxxx/exec
     そのURLを、下の GAS_URL の "" の中に貼り付けて保存してください。

   ■ 注意
     ・このファイルの内容は、サイトを開いた人なら誰でも見られます。
       パスワードやAPIキーなどの秘密情報は、絶対に書かないでください。
       （GASのURLは「公開される前提」の情報です。守りはGAS側の検証で行います）
     ・GAS_URL が空のままだと、確認画面で「送信先が未設定です」と表示され、
       完了画面には進みません（保存できていないのに完了にしないための仕様です）。
   ============================================================ */
window.YUGE_CONFIG = {
  GAS_URL: "[https://script.google.com/macros/s/AKfycbzPnnKR4RKqeL_LqZptfi4z18F7KkHKUtQnJkRR-b99LnGlpI2RUG6MqU3M9SBdIu-Z3w/exec](https://script.google.com/macros/s/AKfycbzPnnKR4RKqeL_LqZptfi4z18F7KkHKUtQnJkRR-b99LnGlpI2RUG6MqU3M9SBdIu-Z3w/exec)",          // ← ここに GAS のウェブアプリURL（…/exec）を貼り付ける
  TIMEOUT_MS: 20000     // 送信の待ち時間（ミリ秒）。GASは初回に数秒かかることがあります
};
