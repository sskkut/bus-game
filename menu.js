/* ============================================================
   ばすで おでかけ！ — ゲームえらびメニュー
   どのゲームで遊ぶかのボタン配線と、メニューへ戻る処理だけを置く。
   （scene / state / world は game.js のグローバルをそのまま使う）
   ============================================================ */

'use strict';

(() => {
  const menuOverlay = document.getElementById('start-overlay');
  const washEndOverlay = document.getElementById('wash-end-overlay');

  /* メニューに戻る（どのゲームからでも共通） */
  function goHome() {
    scene = 'menu';
    state = 'title';
    world = makeWorld(STAGES[0]); // speed=0 の新しい世界 → エンジン音も止まる
    if (window.WashGame) WashGame.stop(); // シャワー音などの後始末
    replayOverlay.classList.add('hidden');
    washEndOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
  }

  /* うんてん（既存のドライブゲーム） */
  document.getElementById('menu-drive-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    startDrive(); // 中で scene='drive'、AudioFX.init()、ブッブー！まで面倒を見てくれる
  });

  /* せんしゃ（洗車ゲーム）。wash.js が読み込めていないときは何もしない */
  document.getElementById('menu-wash-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.WashGame) return;
    AudioFX.init();
    menuOverlay.classList.add('hidden');
    WashGame.start();
  });

  /* 洗車の「もう一回」: オーバーレイのどこをタップしてもOK（replay と同じ流儀） */
  washEndOverlay.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!window.WashGame) return;
    washEndOverlay.classList.add('hidden');
    WashGame.start();
  });

  /* ホームボタン（stopPropagation しないと親の「もう一回」が誤発火する） */
  for (const id of ['home-btn', 'wash-home-btn']) {
    document.getElementById(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      goHome();
    });
  }
})();
