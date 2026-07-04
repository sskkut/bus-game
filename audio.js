/* ============================================================
   ばすで おでかけ！ — 効果音モジュール（Web Audio API）
   音声ファイルは使わず、すべてその場で合成する。
   幼児の耳にやさしいよう、全体の音量はマスターゲインで控えめに。

   使い方:
     AudioFX.init()      … 最初のタップ時に呼ぶ（iOSの自動再生制限の解除）
     AudioFX.horn()      … ブッブー（クラクション）
     AudioFX.pop()       … ポン（アイテム取得）
     AudioFX.sparkle()   … キラキラ（星を取ったとき）
     AudioFX.applause()  … 拍手（ゴールのお祝い）
     AudioFX.engine(r)   … 走行音。r は速度の割合 0〜1（毎フレーム呼ぶ）

   せんしゃ（洗車ゲーム）用:
     AudioFX.squeak()      … キュッ（スポンジでこする）
     AudioFX.bubblePop()   … ぷく（泡がはじける）
     AudioFX.showerStart() … シャワーのザーッを鳴らし始める
     AudioFX.showerStop()  … シャワーを止める
     AudioFX.splash()      … パシャ（水しぶき）
     AudioFX.peta()        … ぺたっ（ステッカーを貼る）
   ============================================================ */

const AudioFX = (() => {
  let ctx = null;        // AudioContext（最初のタップで生成する）
  let master = null;     // 全体音量
  let engineGain = null; // エンジン音の音量（速度に連動）
  let engineOsc1 = null; // エンジン音のオシレーター
  let engineOsc2 = null;
  let noiseBuffer = null; // 拍手用のホワイトノイズ

  /* ---------- 初期化 ----------
     iOS Safari はユーザーのタップの中でしか音を出し始められないので、
     必ずタップイベントの中から呼ぶこと */
  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return; // Web Audio 非対応ならすべて無音で続行
      ctx = new AC();

      // マスター音量（子ども向けなので控えめ）
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);

      buildEngine();
      buildNoise();
    }
    // スリープ復帰などで止まっていたら再開
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  }

  /* ---------- エンジン音（ブロロロ…） ----------
     低い音を2つ少しずらして重ねると、それらしいうなりになる。
     常に鳴らしっぱなしにして、音量だけを速度に合わせて上げ下げする */
  function buildEngine() {
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    // こもった音にするローパスフィルター
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    engineOsc1 = ctx.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc1.frequency.value = 50;

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'triangle';
    engineOsc2.frequency.value = 53; // 少しずらしてうなりを作る

    engineOsc1.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);

    engineOsc1.start();
    engineOsc2.start();
  }

  /* 速度の割合（0〜1）に合わせてエンジン音を変える。毎フレーム呼ばれる */
  function engine(ratio) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const r = Math.max(0, Math.min(1, ratio));
    // 速いほど音程が上がり、音量も少しだけ上がる
    engineOsc1.frequency.setTargetAtTime(45 + 65 * r, t, 0.1);
    engineOsc2.frequency.setTargetAtTime(48 + 70 * r, t, 0.1);
    engineGain.gain.setTargetAtTime(r > 0.02 ? 0.05 + 0.05 * r : 0, t, 0.15);
  }

  /* ---------- 拍手用のホワイトノイズを1秒ぶん用意 ---------- */
  function buildNoise() {
    const len = ctx.sampleRate; // 1秒
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  /* ---------- ブッブー（クラクション） ----------
     矩形波を2回「ブッ・ブー」と鳴らす */
  function horn() {
    if (!ctx) return;
    const t = ctx.currentTime;
    hornBeep(t,        235, 0.14); // ブッ
    hornBeep(t + 0.20, 220, 0.30); // ブー
  }

  /* クラクション1音ぶん */
  function hornBeep(start, freq, dur) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;

    // 角を取ってやわらかい音にする
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.22, start + 0.02); // すっと立ち上がる
    gain.gain.setValueAtTime(0.22, start + dur - 0.04);
    gain.gain.linearRampToValueAtTime(0, start + dur);     // すっと消える

    osc.connect(filter).connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  /* ---------- ポン（アイテム取得） ----------
     音程が急降下するサイン波＝マリオのジャンプ的なかわいい音 */
  function pop() {
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(650, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.13);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.30, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /* ---------- キラキラ（星を取ったとき） ----------
     明るい音階（ドミソド…）を高速で駆け上がるアルペジオ */
  function sparkle() {
    if (!ctx) return;
    const t = ctx.currentTime;
    // C6 E6 G6 C7 E7 : 明るいドミソの和音の駆け上がり
    const notes = [1047, 1319, 1568, 2093, 2637];
    notes.forEach((freq, i) => {
      const start = t + i * 0.07;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);

      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  /* ---------- 拍手（ゴールのお祝い） ----------
     短いノイズを不規則に連打すると拍手に聞こえる */
  function applause() {
    if (!ctx || !noiseBuffer) return;
    const t = ctx.currentTime;
    const claps = 22; // 拍手の回数

    for (let i = 0; i < claps; i++) {
      // だんだんまばらになる自然なタイミング
      const start = t + i * 0.09 + Math.random() * 0.06;

      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      // 手を叩く「パチッ」という帯域だけ通す
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900 + Math.random() * 1800;
      filter.Q.value = 1.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.20, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.06);

      src.connect(filter).connect(gain).connect(master);
      src.start(start, Math.random() * 0.5, 0.08); // ノイズの好きな位置から少しだけ再生
    }
  }

  /* ---------- キュッ（スポンジでこする音） ----------
     音程をすばやく上げて戻すと、ガラスをこするキュッになる。
     鳴らしすぎるとうるさいので、呼び出し側で間隔をあけること */
  function squeak() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = 560 + Math.random() * 160; // 毎回すこし違う高さに

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * 1.5, t + 0.05); // キュッと上がって
    osc.frequency.linearRampToValueAtTime(base * 0.95, t + 0.11); // すっと戻る

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  /* ---------- ぷく（泡がはじける音） ----------
     低い音から高い音へ短く駆け上がると「ぷくっ」に聞こえる */
  function bubblePop() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = 250 * (0.8 + Math.random() * 0.6); // 泡の大きさがバラバラな感じ

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 2.4, t + 0.08);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  /* ---------- シャワー（ザーッ） ----------
     拍手用のノイズをループ再生して、水っぽい帯域だけ通す。
     start で鳴らし始め、stop でふわっと止める */
  let showerSrc = null;
  let showerGain = null;

  function showerStart() {
    if (!ctx || !noiseBuffer || showerSrc) return; // 二重に鳴らさない
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800; // シャーッという水の帯域
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.3); // ふわっと出す

    src.connect(filter).connect(gain).connect(master);
    src.start();
    showerSrc = src;
    showerGain = gain;
  }

  function showerStop() {
    if (!ctx || !showerSrc) return;
    const t = ctx.currentTime;
    const src = showerSrc;
    const gain = showerGain;
    showerSrc = null;
    showerGain = null;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t);
    gain.gain.linearRampToValueAtTime(0.0001, t + 0.4); // ふわっと消す
    src.stop(t + 0.45);
  }

  /* ---------- パシャ（水しぶき） ----------
     ノイズの高い成分だけを一瞬鳴らす */
  function splash() {
    if (!ctx || !noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    src.connect(filter).connect(gain).connect(master);
    src.start(t, Math.random() * 0.5, 0.18);
  }

  /* ---------- ぺたっ（ステッカーを貼る） ----------
     低くぷにっと落ちる音＋「貼れた！」の短いチップ音 */
  function peta() {
    if (!ctx) return;
    const t = ctx.currentTime;

    // ぷにっ
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(500, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.13);

    // チップ音（貼れた！）
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = 660;
    const gain2 = ctx.createGain();
    gain2.gain.setValueAtTime(0, t + 0.07);
    gain2.gain.linearRampToValueAtTime(0.1, t + 0.09);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc2.connect(gain2).connect(master);
    osc2.start(t + 0.07);
    osc2.stop(t + 0.17);
  }

  /* ---------- 画面が隠れたとき用（音を止める / 戻す） ---------- */
  function suspend() {
    if (ctx && ctx.state === 'running') ctx.suspend();
  }
  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  // 外に公開する関数たち
  return {
    init, horn, pop, sparkle, applause, engine, suspend, resume,
    squeak, bubblePop, showerStart, showerStop, splash, peta,
  };
})();
