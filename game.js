/* ============================================================
   ばすで おでかけ！ — ゲーム本体
   2歳児向け:
     ・タップするだけでバスが前進（長押し・スワイプ不要）
     ・ゲームオーバーなし。障害物に当たっても少し止まるだけ
     ・ゴール（幼稚園）に着くと子どもたちが手を振ってお祝い

   拡張のしかた:
     ・STAGES 配列にステージ設定を足すと新しいコースが作れる
     ・アイテム / 障害物 / 背景 / ゴール / 車両 はすべて
       「名前 → 描画関数」のレジストリ方式。
       新しい絵を描く関数を登録して、ステージ設定で名前を
       指定するだけで登場させられる（恐竜・工事現場・動物園なども同様）
   ============================================================ */

'use strict';

/* ============================================================
   1. 基本設定
   ============================================================ */

const CONFIG = {
  VIRTUAL_H: 480,   // 仮想画面の高さ。すべての座標はこの単位で描く
  tapBoost: 150,    // タップ1回でどれだけ加速するか
  maxSpeed: 470,    // 最高速度（連打してもここまで）
  minRoll: 26,      // 一度走り出したら完全には止まらない、ゆっくり進む速度
  speedDecay: 0.9,  // 減速の強さ（大きいほどすぐ遅くなる）
  hitStopTime: 0.8, // 障害物に当たったとき止まっている時間（秒）
  hitLockTime: 0.6, // 当たった直後、タップが効かない時間（秒）
};

// レイアウト（仮想単位。画面の高さ=480 として配置する）
const LAYOUT = {
  horizonY: 288,  // 空と地面の境目
  grassTop: 288,  // 草むらのはじまり
  roadTop: 352,   // 道路のはじまり
  roadBottom: 462,// 道路のおわり
  busGroundY: 436,// バスのタイヤが接地する高さ
};

/* ============================================================
   2. ステージ定義（ここに足せば新ステージが作れる）
   ============================================================
   例: 恐竜ステージを作るなら
   {
     id: 'dino',
     sky: ['#ffd9a0', '#ffb46b'],           // 夕焼け空など
     scenery: ['palm', 'volcano'],          // SCENERY_TYPES に描画関数を追加
     items: ['star', 'egg'],                // ITEM_TYPES に追加
     obstacles: ['rock'],
     goal: 'dinoNest',                      // GOAL_TYPES に追加
     vehicle: 'schoolbus',
     length: 9000,
   }
   ============================================================ */

const STAGES = [
  {
    id: 'town',                       // まちステージ（幼稚園までおさんぽ）
    sky: ['#79ccff', '#c9ecff'],      // 空のグラデーション（上→下）
    grass: '#7ed957',                 // 草むらの色
    road: '#8d8d99',                  // 道路の色
    scenery: ['tree', 'flower', 'bush'], // 道ばたに置く飾り
    items: ['apple', 'star', 'present', 'bear'], // 道に置くアイテム
    obstacles: ['cone', 'rock', 'puddle'],       // 障害物
    goal: 'kindergarten',             // ゴールの建物
    vehicle: 'schoolbus',             // 主人公の乗り物
    length: 8000,                     // コースの長さ（仮想単位）
  },
];

/* ============================================================
   3. 小さな描画ヘルパー
   ============================================================ */

/** 角丸四角形のパスを作る（古いSafariでも動くよう自前で実装） */
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 塗りつぶしの丸 */
function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 5つのとがりがある星のパス */
function starPath(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/* ============================================================
   4. 子どものイラスト（バスの窓・ゴールのお出迎えで共用）
   ============================================================ */

const KID_SHIRTS = ['#ff8fa3', '#6fc3ff', '#ffd93d', '#9d8bff', '#7ed957'];

/** 窓からのぞく子ども（黄色い帽子で両手バンザイ。おもちゃのシールと同じポーズ） */
function drawKidBust(ctx, x, y, s, time, phase) {
  const wave = Math.sin(time * 5 + phase); // バンザイの手が交互にゆれる

  // 上げている両腕（バンザイ！）
  ctx.strokeStyle = '#ffd9b3';
  ctx.lineWidth = s * 0.18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.45, y + s * 0.25);
  ctx.lineTo(x - s * 0.78, y - s * 0.62 - wave * s * 0.12);
  ctx.moveTo(x + s * 0.45, y + s * 0.25);
  ctx.lineTo(x + s * 0.78, y - s * 0.62 + wave * s * 0.12);
  ctx.stroke();
  circle(ctx, x - s * 0.78, y - s * 0.62 - wave * s * 0.12, s * 0.2, '#ffd9b3');
  circle(ctx, x + s * 0.78, y - s * 0.62 + wave * s * 0.12, s * 0.2, '#ffd9b3');

  // カラフルな服（肩まわり。窓の下で自然に切れる）
  const shirt = KID_SHIRTS[Math.floor(Math.abs(phase) * 3) % KID_SHIRTS.length];
  rr(ctx, x - s * 0.6, y + s * 0.4, s * 1.2, s * 0.7, s * 0.3);
  ctx.fillStyle = shirt;
  ctx.fill();

  // 顔
  circle(ctx, x, y, s * 0.62, '#ffd9b3');

  // 黄色い帽子（写真のバスの子どもたちと同じ）
  ctx.fillStyle = '#ffcf3d';
  ctx.beginPath();
  ctx.arc(x, y - s * 0.18, s * 0.6, Math.PI, 0);
  ctx.fill();
  rr(ctx, x - s * 0.75, y - s * 0.24, s * 1.5, s * 0.16, s * 0.08); // 帽子のつば
  ctx.fill();

  // 目と口（にっこり）
  ctx.fillStyle = '#5a4632';
  circle(ctx, x - s * 0.22, y + s * 0.08, s * 0.07, '#5a4632');
  circle(ctx, x + s * 0.22, y + s * 0.08, s * 0.07, '#5a4632');
  ctx.strokeStyle = '#c96a5a';
  ctx.lineWidth = s * 0.08;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y + s * 0.2, s * 0.18, 0.2, Math.PI - 0.2);
  ctx.stroke();
}

/** 全身の子ども（ゴールでお出迎えしてくれる） */
function drawKidFull(ctx, x, groundY, s, time, phase, jumping) {
  // ぴょんぴょんジャンプ（ゴールのお祝いのとき）
  const hop = jumping ? Math.abs(Math.sin(time * 5 + phase)) * s * 0.35 : 0;
  const y = groundY - hop;
  const wave = Math.sin(time * 6 + phase);
  const shirt = KID_SHIRTS[Math.floor(phase * 7) % KID_SHIRTS.length];

  // 足
  ctx.strokeStyle = '#8a6d5a';
  ctx.lineWidth = s * 0.16;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.15, y - s * 0.55);
  ctx.lineTo(x - s * 0.15, y);
  ctx.moveTo(x + s * 0.15, y - s * 0.55);
  ctx.lineTo(x + s * 0.15, y);
  ctx.stroke();

  // 体（カラフルなシャツ）
  rr(ctx, x - s * 0.32, y - s * 1.05, s * 0.64, s * 0.62, s * 0.2);
  ctx.fillStyle = shirt;
  ctx.fill();

  // 振っている腕と、下ろしている腕
  ctx.strokeStyle = shirt;
  ctx.lineWidth = s * 0.15;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.28, y - s * 0.95);
  ctx.lineTo(x + s * 0.62, y - s * 1.28 - wave * s * 0.14); // 上でフリフリ
  ctx.moveTo(x - s * 0.28, y - s * 0.95);
  ctx.lineTo(x - s * 0.5, y - s * 0.62);
  ctx.stroke();
  circle(ctx, x + s * 0.62, y - s * 1.28 - wave * s * 0.14, s * 0.11, '#ffd9b3'); // 手

  // 顔と帽子
  circle(ctx, x, y - s * 1.35, s * 0.34, '#ffd9b3');
  ctx.fillStyle = '#ffcf3d';
  ctx.beginPath();
  ctx.arc(x, y - s * 1.45, s * 0.33, Math.PI, 0);
  ctx.fill();
  rr(ctx, x - s * 0.42, y - s * 1.48, s * 0.84, s * 0.09, s * 0.04);
  ctx.fill();
  ctx.fillStyle = '#5a4632';
  circle(ctx, x - s * 0.12, y - s * 1.32, s * 0.045, '#5a4632');
  circle(ctx, x + s * 0.12, y - s * 1.32, s * 0.045, '#5a4632');
  ctx.strokeStyle = '#c96a5a';
  ctx.lineWidth = s * 0.05;
  ctx.beginPath();
  ctx.arc(x, y - s * 1.26, s * 0.1, 0.2, Math.PI - 0.2);
  ctx.stroke();
}

/* ============================================================
   5. 主人公の乗り物レジストリ
   将来「消防車」「パトカー」を足すときは、ここに描画関数を追加して
   ステージ設定の vehicle を差し替えるだけでよい
   ============================================================ */

const VEHICLES = {
  /* 黄緑のスクールバス（息子さんのお気に入りのおもちゃがモデル）
     写真から取り入れた特徴:
       ・緑はルーフ・フチ・前後で、側面はほぼ全体が白いシールパネル
       ・ルーフの上の出っぱり（ベンチレーター）
       ・大きな窓に、黄色い帽子で両手バンザイしている子どもたち
       ・青い斜体の SCHOOL BUS ロゴと小さな恐竜、星や惑星の落書き
       ・黒いタイヤ＋スポークホイール */
  schoolbus: {
    aspect: 0.66, // 高さ / 幅
    draw(ctx, x, groundY, w, time, wheelRot) {
      const wheelR = w * 0.085;
      const bodyTop = groundY - w * 0.62;
      const bodyBottom = groundY - w * 0.06;

      // --- ルーフの上のベンチレーター（おもちゃの特徴的なでこぼこ） ---
      ctx.fillStyle = '#35c528';
      rr(ctx, x + w * 0.24, bodyTop - w * 0.045, w * 0.2, w * 0.06, w * 0.02);
      ctx.fill();
      rr(ctx, x + w * 0.54, bodyTop - w * 0.045, w * 0.14, w * 0.06, w * 0.02);
      ctx.fill();

      // --- ボディ（鮮やかな黄緑のフレーム） ---
      rr(ctx, x, bodyTop, w, bodyBottom - bodyTop, w * 0.11);
      ctx.fillStyle = '#3fd933';
      ctx.fill();

      // ボディの形で切り抜いて、ルーフの帯と下側の影をつける
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#35c528'; // ルーフの帯（少し濃い緑）
      ctx.fillRect(x, bodyTop, w, w * 0.1);
      ctx.fillStyle = 'rgba(0,0,0,0.10)'; // 下側のうっすら影
      ctx.fillRect(x, bodyBottom - w * 0.06, w, w * 0.06);
      ctx.restore();

      // --- 白いサイドパネル（おもちゃは側面ほぼ全体が白いシール） ---
      const panelTop = bodyTop + w * 0.1;
      const panelBottom = groundY - w * 0.115;
      rr(ctx, x + w * 0.035, panelTop, w * 0.93, panelBottom - panelTop, w * 0.035);
      ctx.fillStyle = '#fffdf5';
      ctx.fill();

      // パネル下の青いライン
      rr(ctx, x + w * 0.05, groundY - w * 0.16, w * 0.9, w * 0.028, w * 0.014);
      ctx.fillStyle = '#58a8e8';
      ctx.fill();

      // --- 大きな窓と、バンザイしている子どもたち ---
      const winTop = groundY - w * 0.48;
      const winH = w * 0.2;
      for (let i = 0; i < 3; i++) {
        const wx = x + w * (0.065 + i * 0.2);
        rr(ctx, wx, winTop, w * 0.165, winH, w * 0.03);
        ctx.fillStyle = '#c3e9ff';
        ctx.fill();
        ctx.save();
        ctx.clip();
        drawKidBust(ctx, wx + w * 0.0825, winTop + winH * 0.62, w * 0.07, time, i * 1.9);
        ctx.restore();
      }
      // 一番前は運転席（帽子の運転手さん）
      const dx = x + w * 0.67;
      rr(ctx, dx, winTop, w * 0.245, winH, w * 0.03);
      ctx.fillStyle = '#c3e9ff';
      ctx.fill();
      ctx.save();
      ctx.clip();
      // ハンドル
      ctx.strokeStyle = '#555';
      ctx.lineWidth = w * 0.015;
      ctx.beginPath();
      ctx.arc(dx + w * 0.2, winTop + winH * 0.72, w * 0.05, 0, Math.PI * 2);
      ctx.stroke();
      // 顔と紺の帽子
      circle(ctx, dx + w * 0.105, winTop + winH * 0.58, w * 0.047, '#ffd9b3');
      ctx.fillStyle = '#2f4d8a';
      ctx.beginPath();
      ctx.arc(dx + w * 0.105, winTop + winH * 0.45, w * 0.047, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(dx + w * 0.05, winTop + winH * 0.42, w * 0.115, w * 0.014);
      ctx.fillStyle = '#5a4632';
      circle(ctx, dx + w * 0.09, winTop + winH * 0.6, w * 0.008, '#5a4632');
      ctx.restore();

      // --- SCHOOL BUS ロゴ（青い斜体。おもちゃと同じ雰囲気） ---
      ctx.fillStyle = '#2f6fd6';
      ctx.font = `italic 900 ${w * 0.085}px "Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCHOOL BUS', x + w * 0.5, groundY - w * 0.215);

      // --- パネルの小さな恐竜たち（おもちゃにも描いてある！） ---
      drawTinyStego(ctx, x + w * 0.125, groundY - w * 0.215, w * 0.11);
      drawTinyRex(ctx, x + w * 0.875, groundY - w * 0.215, w * 0.11);

      // --- シールの落書きアイコン（星と土星） ---
      starPath(ctx, x + w * 0.215, groundY - w * 0.245, w * 0.024, w * 0.011);
      ctx.fillStyle = '#ffcf3d';
      ctx.fill();
      circle(ctx, x + w * 0.785, groundY - w * 0.24, w * 0.018, '#e8a25c'); // 土星
      ctx.strokeStyle = '#b8c4e8';
      ctx.lineWidth = w * 0.008;
      ctx.beginPath();
      ctx.ellipse(x + w * 0.785, groundY - w * 0.24, w * 0.032, w * 0.011, -0.4, 0, Math.PI * 2);
      ctx.stroke();

      // --- ヘッドライトとバンパー ---
      circle(ctx, x + w * 0.955, groundY - w * 0.115, w * 0.03, '#ffe066');
      circle(ctx, x + w * 0.947, groundY - w * 0.123, w * 0.011, '#fff8d9');
      ctx.fillStyle = '#d7dce1';
      rr(ctx, x - w * 0.015, groundY - w * 0.115, w * 0.05, w * 0.05, w * 0.015); // 後ろ
      ctx.fill();
      rr(ctx, x + w * 0.965, groundY - w * 0.115, w * 0.05, w * 0.05, w * 0.015); // 前
      ctx.fill();

      // --- タイヤ（黒＋スポークホイール、走ると回転する） ---
      drawWheel(ctx, x + w * 0.235, groundY - wheelR, wheelR, wheelRot);
      drawWheel(ctx, x + w * 0.775, groundY - wheelR, wheelR, wheelRot);
    },
  },
};

/** スポーク付きのタイヤ（おもちゃと同じ5本スポーク） */
function drawWheel(ctx, cx, cy, r, rot) {
  circle(ctx, cx, cy, r, '#26262b');           // タイヤ
  circle(ctx, cx, cy, r * 0.62, '#4a4a52');    // ホイール
  ctx.strokeStyle = '#26262b';
  ctx.lineWidth = r * 0.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52);
    ctx.stroke();
  }
  circle(ctx, cx, cy, r * 0.14, '#8b8b94');    // 中心のボルト
}

/** パネルの小さなステゴサウルス（緑） */
function drawTinyStego(ctx, x, y, s) {
  ctx.fillStyle = '#3aa845';
  ctx.beginPath();
  ctx.ellipse(x, y, s * 0.55, s * 0.32, 0, 0, Math.PI * 2); // 体
  ctx.fill();
  circle(ctx, x - s * 0.6, y - s * 0.1, s * 0.18, '#3aa845'); // 頭
  for (let i = -1; i <= 1; i++) { // 背中の板
    ctx.beginPath();
    ctx.moveTo(x + i * s * 0.28 - s * 0.12, y - s * 0.25);
    ctx.lineTo(x + i * s * 0.28, y - s * 0.55);
    ctx.lineTo(x + i * s * 0.28 + s * 0.12, y - s * 0.25);
    ctx.fill();
  }
}

/** パネルの小さなティラノサウルス（赤） */
function drawTinyRex(ctx, x, y, s) {
  ctx.fillStyle = '#e05252';
  ctx.beginPath();
  ctx.ellipse(x, y, s * 0.4, s * 0.3, -0.2, 0, Math.PI * 2); // 体
  ctx.fill();
  circle(ctx, x + s * 0.35, y - s * 0.35, s * 0.22, '#e05252'); // 頭
  ctx.beginPath(); // しっぽ
  ctx.moveTo(x - s * 0.3, y);
  ctx.lineTo(x - s * 0.75, y - s * 0.15);
  ctx.lineTo(x - s * 0.3, y - s * 0.2);
  ctx.fill();
}

/* ============================================================
   6. アイテムレジストリ（取るとうれしいもの）
   ============================================================ */

const ITEM_TYPES = {
  // りんご
  apple: {
    special: false,
    draw(ctx, s) {
      circle(ctx, -s * 0.18, 0, s * 0.4, '#ff5252');
      circle(ctx, s * 0.18, 0, s * 0.4, '#ff5252');
      circle(ctx, 0, s * 0.05, s * 0.42, '#ff5252');
      ctx.strokeStyle = '#8a5a33'; // 軸
      ctx.lineWidth = s * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.3);
      ctx.lineTo(s * 0.06, -s * 0.58);
      ctx.stroke();
      ctx.fillStyle = '#5cbf4a'; // 葉っぱ
      ctx.beginPath();
      ctx.ellipse(s * 0.22, -s * 0.5, s * 0.2, s * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, -s * 0.18, -s * 0.12, s * 0.09, 'rgba(255,255,255,0.7)'); // つや
    },
  },
  // 星（取ると画面全体がキラキラする特別アイテム）
  star: {
    special: true,
    draw(ctx, s, t) {
      ctx.save();
      ctx.rotate(Math.sin(t * 3) * 0.15); // ゆらゆら回る
      starPath(ctx, 0, 0, s * 0.58, s * 0.24);
      ctx.fillStyle = '#ffd93d';
      ctx.fill();
      ctx.strokeStyle = '#ffb300';
      ctx.lineWidth = s * 0.06;
      ctx.stroke();
      circle(ctx, -s * 0.1, -s * 0.1, s * 0.08, 'rgba(255,255,255,0.8)');
      ctx.restore();
    },
  },
  // プレゼント
  present: {
    special: false,
    draw(ctx, s) {
      rr(ctx, -s * 0.42, -s * 0.38, s * 0.84, s * 0.76, s * 0.08);
      ctx.fillStyle = '#ff6b81';
      ctx.fill();
      ctx.fillStyle = '#ffe066'; // リボン
      ctx.fillRect(-s * 0.09, -s * 0.38, s * 0.18, s * 0.76);
      ctx.fillRect(-s * 0.42, -s * 0.09, s * 0.84, s * 0.18);
      circle(ctx, -s * 0.13, -s * 0.46, s * 0.11, '#ffe066'); // ちょうちょ結び
      circle(ctx, s * 0.13, -s * 0.46, s * 0.11, '#ffe066');
    },
  },
  // くまのぬいぐるみ
  bear: {
    special: false,
    draw(ctx, s) {
      circle(ctx, -s * 0.3, -s * 0.42, s * 0.16, '#b5784f'); // 耳
      circle(ctx, s * 0.3, -s * 0.42, s * 0.16, '#b5784f');
      circle(ctx, -s * 0.3, -s * 0.42, s * 0.08, '#e8b88a');
      circle(ctx, s * 0.3, -s * 0.42, s * 0.08, '#e8b88a');
      circle(ctx, 0, -s * 0.18, s * 0.38, '#b5784f'); // 顔
      ctx.beginPath(); // 体
      ctx.ellipse(0, s * 0.3, s * 0.3, s * 0.26, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b5784f';
      ctx.fill();
      ctx.beginPath(); // 口もと
      ctx.ellipse(0, -s * 0.08, s * 0.16, s * 0.12, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#e8b88a';
      ctx.fill();
      circle(ctx, 0, -s * 0.13, s * 0.05, '#5a4632'); // 鼻
      circle(ctx, -s * 0.14, -s * 0.25, s * 0.045, '#5a4632'); // 目
      circle(ctx, s * 0.14, -s * 0.25, s * 0.045, '#5a4632');
    },
  },
};

/* ============================================================
   7. 障害物レジストリ（当たっても少し止まるだけ。ゲームオーバーなし）
   react: 当たった瞬間に呼ばれる。かわいいリアクションを登録する
   ============================================================ */

const OBSTACLE_TYPES = {
  // 三角コーン → 当たるとコロンと転がっていく
  cone: {
    draw(ctx, s) {
      ctx.fillStyle = '#ff7f2a';
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, 0);
      ctx.lineTo(-s * 0.1, -s * 0.78);
      ctx.lineTo(s * 0.1, -s * 0.78);
      ctx.lineTo(s * 0.3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff'; // 白い帯
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, -s * 0.28);
      ctx.lineTo(-s * 0.17, -s * 0.46);
      ctx.lineTo(s * 0.17, -s * 0.46);
      ctx.lineTo(s * 0.22, -s * 0.28);
      ctx.closePath();
      ctx.fill();
      rr(ctx, -s * 0.38, -s * 0.07, s * 0.76, s * 0.09, s * 0.03); // 台座
      ctx.fillStyle = '#e56a1a';
      ctx.fill();
    },
    react(world, obs) {
      // コロンと前に転がって消える
      obs.vx = 260;
      obs.vy = -280;
      obs.spin = 7;
    },
  },
  // 石ころ → バスがぽよんと弾んで、石はパリンと砕ける
  rock: {
    draw(ctx, s) {
      circle(ctx, -s * 0.14, -s * 0.2, s * 0.3, '#9aa0a6');
      circle(ctx, s * 0.16, -s * 0.18, s * 0.26, '#9aa0a6');
      circle(ctx, 0, -s * 0.28, s * 0.28, '#a7adb3');
      circle(ctx, -s * 0.1, -s * 0.3, s * 0.06, '#c4c9ce'); // ハイライト
    },
    react(world, obs) {
      world.bounceV = -240; // バスがぽよん
      obs.gone = true;      // 石はすぐ消えて…
      burstParticles(world, obs.x, LAYOUT.busGroundY - 20, 8, '#9aa0a6'); // 破片が飛ぶ
    },
  },
  // 水たまり → バシャッと水しぶき
  puddle: {
    flat: true, // 道路にぺたんと平ら
    draw(ctx, s) {
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.75, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(90,180,255,0.85)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-s * 0.15, -s * 0.03, s * 0.3, s * 0.07, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220,245,255,0.8)';
      ctx.fill();
    },
    react(world, obs) {
      obs.fade = 1; // じわっと消える
      burstParticles(world, obs.x, LAYOUT.busGroundY - 10, 14, '#6fc3ff'); // 水しぶき
    },
  },
};

/* ============================================================
   8. 背景の飾りレジストリ（道ばたの木や花）
   ============================================================ */

const SCENERY_TYPES = {
  tree: {
    draw(ctx, s) {
      ctx.fillStyle = '#8a5a33';
      rr(ctx, -s * 0.07, -s * 0.45, s * 0.14, s * 0.45, s * 0.05); // 幹
      ctx.fill();
      circle(ctx, 0, -s * 0.62, s * 0.3, '#3da043');     // もこもこの葉
      circle(ctx, -s * 0.22, -s * 0.48, s * 0.24, '#46b04a');
      circle(ctx, s * 0.22, -s * 0.48, s * 0.24, '#46b04a');
    },
  },
  flower: {
    draw(ctx, s, t) {
      const sway = Math.sin(t * 2 + s) * 0.08; // そよそよ揺れる
      ctx.save();
      ctx.rotate(sway);
      ctx.strokeStyle = '#3da043';
      ctx.lineWidth = s * 0.1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -s * 0.55);
      ctx.stroke();
      const colors = ['#ff8fa3', '#ffd93d', '#9d8bff'];
      const c = colors[Math.floor(s * 13) % colors.length];
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        circle(ctx, Math.cos(a) * s * 0.16, -s * 0.55 + Math.sin(a) * s * 0.16, s * 0.12, c);
      }
      circle(ctx, 0, -s * 0.55, s * 0.1, '#ffb300');
      ctx.restore();
    },
  },
  bush: {
    draw(ctx, s) {
      circle(ctx, -s * 0.2, -s * 0.14, s * 0.2, '#57c25c');
      circle(ctx, s * 0.2, -s * 0.14, s * 0.2, '#57c25c');
      circle(ctx, 0, -s * 0.24, s * 0.22, '#63cf68');
    },
  },
};

/* ============================================================
   9. ゴールレジストリ（幼稚園。将来は動物園なども追加できる）
   ============================================================ */

const GOAL_TYPES = {
  kindergarten: {
    width: 400, // 建物の幅（仮想単位）
    /** 幼稚園の建物。celebrate=true でお祝いモード */
    draw(ctx, x, groundY, time, celebrate) {
      const w = 400;
      const bodyH = 230;

      // 建物の本体（クリーム色）
      rr(ctx, x, groundY - bodyH, w, bodyH, 14);
      ctx.fillStyle = '#fff2cf';
      ctx.fill();

      // 赤い三角屋根
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath();
      ctx.moveTo(x - 24, groundY - bodyH + 8);
      ctx.lineTo(x + w / 2, groundY - bodyH - 78);
      ctx.lineTo(x + w + 24, groundY - bodyH + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 24, groundY - bodyH + 2, w + 48, 10); // 屋根の白いふち

      // 屋根の上の旗（ぱたぱた揺れる）
      const fx = x + w / 2;
      const fy = groundY - bodyH - 78;
      ctx.strokeStyle = '#8a5a33';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx, fy - 46);
      ctx.stroke();
      ctx.fillStyle = '#ff8fa3';
      ctx.beginPath();
      ctx.moveTo(fx, fy - 46);
      ctx.quadraticCurveTo(fx + 22, fy - 42 + Math.sin(time * 6) * 4, fx + 40, fy - 38);
      ctx.lineTo(fx, fy - 28);
      ctx.closePath();
      ctx.fill();

      // にこにこのお日さまマーク（看板がわり。文字はなし）
      circle(ctx, fx, groundY - bodyH + 52, 30, '#ffd93d');
      ctx.fillStyle = '#5a4632';
      circle(ctx, fx - 10, groundY - bodyH + 46, 3.5, '#5a4632');
      circle(ctx, fx + 10, groundY - bodyH + 46, 3.5, '#5a4632');
      ctx.strokeStyle = '#c96a5a';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(fx, groundY - bodyH + 56, 11, 0.25, Math.PI - 0.25);
      ctx.stroke();

      // 青い入口ドア（アーチ型）
      rr(ctx, x + 40, groundY - 108, 72, 108, 26);
      ctx.fillStyle = '#58a8e8';
      ctx.fill();
      circle(ctx, x + 96, groundY - 54, 5, '#fff'); // ドアノブ

      // 窓ふたつ
      for (const wx of [x + 168, x + 282]) {
        rr(ctx, wx, groundY - 130, 62, 58, 8);
        ctx.fillStyle = '#cdeeff';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(wx + 31, groundY - 130);
        ctx.lineTo(wx + 31, groundY - 72);
        ctx.moveTo(wx, groundY - 101);
        ctx.lineTo(wx + 62, groundY - 101);
        ctx.stroke();
      }

      // 花だんのチューリップ
      for (let i = 0; i < 5; i++) {
        const tx = x + 150 + i * 52;
        ctx.strokeStyle = '#3da043';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(tx, groundY);
        ctx.lineTo(tx, groundY - 22);
        ctx.stroke();
        const c = i % 2 === 0 ? '#ff5252' : '#ffd93d';
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(tx - 9, groundY - 22);
        ctx.quadraticCurveTo(tx - 9, groundY - 38, tx, guessTulipTop(groundY));
        ctx.quadraticCurveTo(tx + 9, groundY - 38, tx + 9, groundY - 22);
        ctx.closePath();
        ctx.fill();
      }

      // お出迎えの子どもたち（お祝いのときはぴょんぴょん跳ねる）
      drawKidFull(ctx, x - 60, groundY + 46, 34, time, 0.4, celebrate);
      drawKidFull(ctx, x - 118, groundY + 52, 32, time, 1.7, celebrate);
      drawKidFull(ctx, x + 20, groundY + 60, 36, time, 2.9, celebrate);
    },
  },
};

/** チューリップの頭の高さ（描画のこまかい調整用） */
function guessTulipTop(groundY) {
  return groundY - 36;
}

/* ============================================================
   10. キャンバスの準備（Retina対応・画面回転対応）
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let W = 0;   // 画面の幅（CSSピクセル）
let H = 0;   // 画面の高さ（CSSピクセル）
let U = 1;   // 仮想単位 → CSSピクセルの倍率
let VW = 0;  // 仮想単位で見た画面の幅

/** 画面サイズが変わったら呼ばれる（回転・リサイズ対応） */
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  U = H / CONFIG.VIRTUAL_H; // 高さ480の仮想画面として扱う
  VW = W / U;
  ctx.setTransform(dpr * U, 0, 0, dpr * U, 0, 0);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 100));
resize();

/* ============================================================
   11. ゲームの状態
   ============================================================ */

let scene = 'menu';  // どのゲーム画面か: 'menu'（えらぶ） / 'drive'（うんてん） / 'wash'（せんしゃ）
let state = 'title'; // ドライブ内部の状態: 'title'（はじまり） / 'drive'（ドライブ中） / 'goal'（とうちゃく！）
let world = null;    // 走っている世界のすべての情報

/** 新しい世界（1回のドライブ）を用意する */
function makeWorld(stage) {
  const w = {
    stage,
    x: 0,            // バスが進んだ距離（仮想単位）
    speed: 0,        // いまの速度
    started: false,  // 一度でもタップしたか
    score: 0,        // 集めたアイテムの数
    time: 0,         // 経過時間
    wheelRot: 0,     // タイヤの回転角
    hitTimer: 0,     // 障害物に当たって止まっている時間
    hitLock: 0,      // タップを受け付けない時間
    bounceY: 0,      // バスのジャンプ量（石に当たるとぽよん）
    bounceV: 0,
    goalT: -1,       // ゴールしてからの時間（-1 = まだ）
    items: [],
    obstacles: [],
    scenery: [],
    clouds: [],
    birds: [],
    birdTimer: 3 + Math.random() * 5,
    particles: [],   // キラキラや水しぶき（世界座標）
    confetti: [],    // 紙吹雪（画面座標）
    ripples: [],     // タップしたときの波紋（画面座標）
    flash: 0,        // 星を取ったときの画面全体キラキラ
    hudPop: 0,       // スターカウンターがぽよんとなる演出
    rainbowAlpha: 0, // 虹の濃さ
    rainbowTimer: 0, // 虹が出ている残り時間
  };

  // --- アイテムを道に並べる ---
  const itemNames = stage.items;
  let ix = 550;
  while (ix < stage.length - 750) {
    // 星は少しレアに、それ以外はまんべんなく
    const name = Math.random() < 0.22
      ? 'star'
      : itemNames[Math.floor(Math.random() * itemNames.length)];
    w.items.push({ name, x: ix, taken: false, t: Math.random() * 6 });
    ix += 260 + Math.random() * 180;
  }

  // --- 障害物をまばらに置く（アイテムと重ならないように） ---
  const obsNames = stage.obstacles;
  let ox = 1000;
  while (ox < stage.length - 900) {
    const name = obsNames[Math.floor(Math.random() * obsNames.length)];
    // 近くのアイテムをどける
    for (const it of w.items) {
      if (Math.abs(it.x - ox) < 130) it.taken = true;
    }
    w.obstacles.push({
      name, x: ox, hit: false, gone: false,
      t: 0, vx: 0, vy: 0, spin: 0, rot: 0, yOff: 0, fade: -1,
    });
    ox += 1150 + Math.random() * 650;
  }

  // --- 道ばたの飾り（木・花・しげみ）---
  let sx = 100;
  while (sx < stage.length + 700) {
    // ゴールの建物のまわりには置かない
    if (Math.abs(sx - stage.length - 250) > 480) {
      const name = stage.scenery[Math.floor(Math.random() * stage.scenery.length)];
      // 花は小さく、木やしげみは大きめに
      const size = name === 'flower' ? 26 + Math.random() * 14 : 60 + Math.random() * 55;
      w.scenery.push({ name, x: sx, s: size });
    }
    sx += 170 + Math.random() * 260;
  }

  // --- 空に浮かぶ雲 ---
  for (let i = 0; i < 6; i++) {
    w.clouds.push({
      x: Math.random() * 2000,
      y: 40 + Math.random() * 130,
      s: 0.7 + Math.random() * 0.8,
      drift: 6 + Math.random() * 10, // 風でゆっくり流れる速さ
    });
  }

  return w;
}

/** バスの大きさ（画面が縦長のときは少し小さくして収める） */
function busWidth() {
  return Math.min(170, VW * 0.42);
}
/** バスの画面上の位置（左からどのくらいか） */
function busScreenX() {
  return Math.min(VW * 0.24, 240);
}

/* ============================================================
   12. パーティクル（キラキラ・破片・紙吹雪）
   ============================================================ */

const CONFETTI_COLORS = ['#ff5252', '#ffd93d', '#4fd42b', '#58a8e8', '#ff8fa3', '#9d8bff'];

/** その場でぱっと飛び散る粒（世界座標） */
function burstParticles(w, x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 200;
    w.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 120,
      life: 0.7 + Math.random() * 0.4,
      color,
      star: false,
    });
  }
}

/** キラキラの星形パーティクル（世界座標） */
function burstSparkles(w, x, y, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 220;
    w.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 150,
      life: 0.8 + Math.random() * 0.5,
      color: Math.random() < 0.5 ? '#ffd93d' : '#fff6c9',
      star: true,
    });
  }
}

/** 紙吹雪を1枚追加（画面座標） */
function addConfetti(w, x, y, fromTap) {
  w.confetti.push({
    x, y,
    vx: fromTap ? (Math.random() - 0.5) * 260 : (Math.random() - 0.5) * 40,
    vy: fromTap ? -150 - Math.random() * 150 : 60 + Math.random() * 120,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 10,
    sway: Math.random() * Math.PI * 2,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    s: 5 + Math.random() * 6,
  });
}

/* ============================================================
   13. 入力（タップ）
   ============================================================ */

const startOverlay = document.getElementById('start-overlay');
const replayOverlay = document.getElementById('replay-overlay');

/** ドライブ開始（メニューから & もう一回から） */
function startDrive() {
  scene = 'drive';
  world = makeWorld(STAGES[0]);
  state = 'drive';
  startOverlay.classList.add('hidden');
  replayOverlay.classList.add('hidden');
  AudioFX.init();
  AudioFX.horn(); // 「しゅっぱつ！ブッブー！」
}

// ※ メニューのボタン配線は menu.js にある（うんてん / せんしゃ の2択のため）

replayOverlay.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  startDrive();
});

// ゲーム画面のタップ = バスが前進！
canvas.addEventListener('pointerdown', (e) => {
  if (scene !== 'drive') return; // 洗車中などのタップがドライブ世界に漏れないように
  e.preventDefault();
  AudioFX.init(); // 念のため毎回（iOSの音対策）

  if (state === 'drive' && world) {
    if (world.hitLock <= 0) {
      // タップで加速（連打すると速くなる。でも最高速度まで）
      world.speed = Math.min(world.speed + CONFIG.tapBoost, CONFIG.maxSpeed);
      world.started = true;
    }
    // タップした場所に波紋を出す（押せた！という手ごたえ）
    world.ripples.push({ x: e.clientX / U, y: e.clientY / U, r: 8, alpha: 0.9 });
  } else if (state === 'goal' && world) {
    // ゴール後は、タップするたびに紙吹雪がぱーっと舞う（ごほうびタイム）
    for (let i = 0; i < 16; i++) {
      addConfetti(world, e.clientX / U, e.clientY / U, true);
    }
    AudioFX.pop();
  }
});

// ブラウザのおせっかい操作をすべて止める（2歳児の連打対策）
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// アプリを離れたら音を止め、戻ったら再開する
document.addEventListener('visibilitychange', () => {
  if (document.hidden) AudioFX.suspend();
  else AudioFX.resume();
});

/* ============================================================
   14. 更新（毎フレームの計算）
   ============================================================ */

function update(dt) {
  if (!world) return;
  const w = world;
  w.time += dt;

  const busW = busWidth();
  const busFront = w.x + busW * 0.9; // バスの前バンパーの位置

  // --- 速度の計算 ---
  if (state === 'drive') {
    if (w.hitTimer > 0) {
      // 障害物に当たった直後は少し止まる
      w.hitTimer -= dt;
      w.speed = 0;
    } else if (w.started) {
      // タップしないとゆっくり減速していく（最低速度でトコトコ進む）
      w.speed = CONFIG.minRoll + (w.speed - CONFIG.minRoll) * Math.exp(-CONFIG.speedDecay * dt);
    }
    w.hitLock = Math.max(0, w.hitLock - dt);
  } else if (state === 'goal') {
    // ゴールしたらすーっと停車
    w.speed = Math.max(0, w.speed - 500 * dt);
  }

  // --- 前進とタイヤの回転 ---
  w.x += w.speed * dt;
  w.wheelRot += (w.speed * dt) / (busW * 0.085);

  // --- ぽよんジャンプ（石に当たったとき）---
  w.bounceV += 1000 * dt;
  w.bounceY += w.bounceV * dt;
  if (w.bounceY > 0) { w.bounceY = 0; w.bounceV = 0; }

  // --- エンジン音（速度に連動）---
  AudioFX.engine(state === 'goal' ? 0 : w.speed / CONFIG.maxSpeed);

  if (state === 'drive') {
    // --- アイテムを取る ---
    for (const it of w.items) {
      if (!it.taken && it.x < busFront && it.x > w.x + busW * 0.2) {
        it.taken = true;
        w.score++;
        w.hudPop = 1;
        const type = ITEM_TYPES[it.name];
        if (type.special) {
          // 星！ 画面全体がキラキラ + キラキラ音
          w.flash = 1;
          burstSparkles(w, it.x, LAYOUT.busGroundY - 60, 26);
          AudioFX.sparkle();
        } else {
          burstSparkles(w, it.x, LAYOUT.busGroundY - 40, 12);
          AudioFX.pop();
        }
      }
    }

    // --- 障害物に当たる ---
    for (const obs of w.obstacles) {
      if (!obs.hit && obs.x < busFront && obs.x > w.x + busW * 0.3) {
        obs.hit = true;
        w.hitTimer = CONFIG.hitStopTime;
        w.hitLock = CONFIG.hitLockTime;
        w.speed = 0;
        AudioFX.horn(); // ブッブー！
        const type = OBSTACLE_TYPES[obs.name];
        if (type.react) type.react(w, obs);
      }
    }

    // --- ゴール判定 ---
    if (busFront >= w.stage.length) {
      state = 'goal';
      w.goalT = 0;
      AudioFX.applause(); // 拍手！
      AudioFX.sparkle();
    }
  }

  // --- ゴールのお祝い ---
  if (state === 'goal') {
    w.goalT += dt;
    // 紙吹雪をふらせ続ける（多すぎないように上限あり）
    if (w.confetti.length < 130) {
      for (let i = 0; i < 3; i++) {
        addConfetti(w, Math.random() * VW, -12, false);
      }
    }
    // 少し見せてから「もう一回」ボタンを出す
    if (w.goalT > 1.6 && replayOverlay.classList.contains('hidden')) {
      replayOverlay.classList.remove('hidden');
    }
  }

  // --- 当たった障害物のアニメーション ---
  for (const obs of w.obstacles) {
    if (obs.hit && !obs.gone) {
      obs.t += dt;
      if (obs.vx || obs.vy) {
        // コーンがコロンと転がる
        obs.x += obs.vx * dt;
        obs.vy += 900 * dt;
        obs.yOff += obs.vy * dt;
        obs.rot += obs.spin * dt;
        if (obs.t > 1.2) obs.gone = true;
      }
      if (obs.fade >= 0) {
        // 水たまりがじわっと消える
        obs.fade -= dt * 1.8;
        if (obs.fade <= 0) obs.gone = true;
      }
    }
  }

  // --- パーティクル（キラキラなど）---
  for (let i = w.particles.length - 1; i >= 0; i--) {
    const p = w.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 500 * dt;
    p.life -= dt;
    if (p.life <= 0) w.particles.splice(i, 1);
  }

  // --- 紙吹雪 ---
  for (let i = w.confetti.length - 1; i >= 0; i--) {
    const c = w.confetti[i];
    c.sway += dt * 3;
    c.x += (c.vx + Math.sin(c.sway) * 40) * dt;
    c.vy = Math.min(c.vy + 300 * dt, 170); // ひらひら落ちる（落ちすぎない）
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    if (c.y > CONFIG.VIRTUAL_H + 20) w.confetti.splice(i, 1);
  }

  // --- タップの波紋 ---
  for (let i = w.ripples.length - 1; i >= 0; i--) {
    const r = w.ripples[i];
    r.r += 260 * dt;
    r.alpha -= 3 * dt;
    if (r.alpha <= 0) w.ripples.splice(i, 1);
  }

  // --- 鳥（ときどき飛んでくる）---
  w.birdTimer -= dt;
  if (w.birdTimer <= 0) {
    w.birds.push({
      x: VW + 60,
      y: 40 + Math.random() * 130,
      sp: 55 + Math.random() * 60,
      t: Math.random() * 5,
    });
    w.birdTimer = 6 + Math.random() * 9;
  }
  for (let i = w.birds.length - 1; i >= 0; i--) {
    const b = w.birds[i];
    b.t += dt;
    b.x -= (b.sp + w.speed * 0.15) * dt; // バスが速いと鳥も速く流れて見える
    if (b.x < -80) w.birds.splice(i, 1);
  }

  // --- 虹（アイテム5個ごと＋ときどきランダムに出る）---
  if (w.rainbowTimer > 0) {
    w.rainbowTimer -= dt;
    w.rainbowAlpha = Math.min(1, w.rainbowAlpha + dt * 1.5);
  } else {
    w.rainbowAlpha = Math.max(0, w.rainbowAlpha - dt * 0.8);
    if (state === 'drive' && Math.random() < dt / 30) {
      w.rainbowTimer = 6; // ランダム出現
    }
  }
  if (w.score > 0 && w.score % 5 === 0 && w.hudPop > 0.99 && w.rainbowTimer <= 0) {
    w.rainbowTimer = 6; // 5個集めるたびに出現
  }

  // --- こまかい演出タイマー ---
  w.flash = Math.max(0, w.flash - dt * 0.8);
  w.hudPop = Math.max(0, w.hudPop - dt * 3);
}

/* ============================================================
   15. 描画（毎フレームの絵）
   ============================================================ */

function draw() {
  if (!world) {
    // 世界がまだ無いとき（起動直後）用に仮の世界を作る
    world = makeWorld(STAGES[0]);
  }
  const w = world;
  const stage = w.stage;
  const busW = busWidth();
  const camX = w.x - busScreenX(); // カメラの位置（世界座標）

  // --- 空（グラデーション）---
  const sky = ctx.createLinearGradient(0, 0, 0, LAYOUT.horizonY);
  sky.addColorStop(0, stage.sky[0]);
  sky.addColorStop(1, stage.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VW, LAYOUT.horizonY);

  // --- お日さま（ゆっくり光る）---
  drawSun(VW - 85, 72, w.time);

  // --- 虹（ときどき出る）---
  if (w.rainbowAlpha > 0.01) drawRainbow(w.rainbowAlpha);

  // --- 雲（風＋バスの速度でゆっくり流れる）---
  for (const c of w.clouds) {
    const loop = VW + 500;
    let cx = c.x - camX * 0.22 - w.time * c.drift;
    cx = ((cx % loop) + loop) % loop - 250;
    drawCloud(cx, c.y, c.s);
  }

  // --- 鳥 ---
  for (const b of w.birds) drawBird(b.x, b.y, b.t);

  // --- 遠くの丘（ゆっくり動く = 遠近感）---
  drawHills(camX);

  // --- 草むら ---
  ctx.fillStyle = stage.grass;
  ctx.fillRect(0, LAYOUT.grassTop, VW, CONFIG.VIRTUAL_H - LAYOUT.grassTop);

  // --- 道路 ---
  ctx.fillStyle = stage.road;
  ctx.fillRect(0, LAYOUT.roadTop, VW, LAYOUT.roadBottom - LAYOUT.roadTop);
  ctx.fillStyle = '#b8b8c2'; // 道路のふち
  ctx.fillRect(0, LAYOUT.roadTop, VW, 6);
  ctx.fillRect(0, LAYOUT.roadBottom - 6, VW, 6);
  // 白い破線（流れると走ってる感じがする）
  ctx.fillStyle = '#f2f2f2';
  const dashW = 46, gap = 44;
  const period = dashW + gap;
  let dx = -(((camX % period) + period) % period);
  for (; dx < VW; dx += period) {
    rr(ctx, dx, 404, dashW, 9, 4);
    ctx.fill();
  }

  // --- 道ばたの飾り（木・花・しげみ）---
  for (const s of w.scenery) {
    const sx = s.x - camX;
    if (sx < -150 || sx > VW + 150) continue;
    ctx.save();
    ctx.translate(sx, LAYOUT.roadTop - 4);
    SCENERY_TYPES[s.name].draw(ctx, s.s, w.time);
    ctx.restore();
  }

  // --- ゴールの幼稚園（近づいたら見えてくる）---
  const goalX = stage.length + 60 - camX;
  if (goalX < VW + 500) {
    GOAL_TYPES[stage.goal].draw(ctx, goalX, LAYOUT.roadTop + 22, w.time, state === 'goal');
  }

  // --- アイテム ---
  for (const it of w.items) {
    if (it.taken) continue;
    const sx = it.x - camX;
    if (sx < -80 || sx > VW + 80) continue;
    const bob = Math.sin(w.time * 2.4 + it.t) * 5; // ふわふわ上下
    ctx.save();
    ctx.translate(sx, LAYOUT.busGroundY - 26 + bob);
    ITEM_TYPES[it.name].draw(ctx, 36, w.time + it.t);
    ctx.restore();
  }

  // --- 障害物 ---
  for (const obs of w.obstacles) {
    if (obs.gone) continue;
    const sx = obs.x - camX;
    if (sx < -100 || sx > VW + 100) continue;
    ctx.save();
    ctx.globalAlpha = obs.fade >= 0 ? Math.max(0, obs.fade) : 1;
    ctx.translate(sx, LAYOUT.busGroundY + obs.yOff);
    ctx.rotate(obs.rot);
    OBSTACLE_TYPES[obs.name].draw(ctx, 42);
    ctx.restore();
  }

  // --- バス（主人公！）---
  drawBus(w, busW);

  // --- パーティクル（キラキラ・しぶき・破片）---
  for (const p of w.particles) {
    const sx = p.x - camX;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life * 2);
    if (p.star) {
      ctx.translate(sx, p.y);
      ctx.rotate(p.life * 5);
      starPath(ctx, 0, 0, 7, 3);
      ctx.fillStyle = p.color;
      ctx.fill();
    } else {
      circle(ctx, sx, p.y, 4.5, p.color);
    }
    ctx.restore();
  }

  // --- タップの波紋 ---
  for (const r of w.ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, r.alpha)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- 星を取ったときの画面全体キラキラ ---
  if (w.flash > 0.01) {
    ctx.fillStyle = `rgba(255,230,120,${w.flash * 0.22})`;
    ctx.fillRect(0, 0, VW, CONFIG.VIRTUAL_H);
    // ランダムな場所に星が瞬く
    for (let i = 0; i < 3; i++) {
      const fx = Math.random() * VW;
      const fy = Math.random() * CONFIG.VIRTUAL_H;
      ctx.save();
      ctx.globalAlpha = w.flash;
      starPath(ctx, fx, fy, 6 + Math.random() * 8, 3);
      ctx.fillStyle = '#fff6c9';
      ctx.fill();
      ctx.restore();
    }
  }

  // --- 紙吹雪（いちばん手前）---
  for (const c of w.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.s / 2, -c.s / 3, c.s, c.s * 0.66);
    ctx.restore();
  }

  // --- UI ---
  if (state === 'title') {
    drawTitle(w.time);
  } else {
    drawHud(w);
  }
}

/** 主人公のバスを描く（揺れ・ぽよん・回転タイヤつき） */
function drawBus(w, busW) {
  const speedRatio = w.speed / CONFIG.maxSpeed;
  // 走っているとき小刻みに揺れる ＋ 障害物に当たるとぷるぷるする
  const rumble = Math.sin(w.time * 9) * 0.012 * speedRatio;
  const wobble = w.hitTimer > 0
    ? Math.sin(w.hitTimer * 26) * 0.08 * (w.hitTimer / CONFIG.hitStopTime)
    : 0;
  const bob = Math.sin(w.time * 7) * 2.2 * Math.max(speedRatio, 0.15); // ゆらゆら上下
  const x = busScreenX();
  const y = LAYOUT.busGroundY + w.bounceY + bob;

  // 地面の影
  ctx.beginPath();
  ctx.ellipse(x + busW / 2, LAYOUT.busGroundY + 8, busW * 0.5, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fill();

  ctx.save();
  ctx.translate(x + busW / 2, y);
  ctx.rotate(rumble + wobble);
  ctx.translate(-(x + busW / 2), -y);
  VEHICLES[w.stage.vehicle].draw(ctx, x, y, busW, w.time, w.wheelRot);
  ctx.restore();
}

/** お日さま */
function drawSun(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.1); // 光の筋がゆーっくり回る
  ctx.strokeStyle = 'rgba(255,220,90,0.55)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
    ctx.lineTo(Math.cos(a) * 56, Math.sin(a) * 56);
    ctx.stroke();
  }
  ctx.restore();
  circle(ctx, x, y, 34, '#ffdf5e');
  circle(ctx, x - 10, y - 10, 9, 'rgba(255,255,255,0.55)');
}

/** 雲（丸を3つ重ねるだけでかわいい） */
function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, 26 * s, 0, Math.PI * 2);
  ctx.arc(x + 30 * s, y + 6 * s, 20 * s, 0, Math.PI * 2);
  ctx.arc(x - 30 * s, y + 8 * s, 18 * s, 0, Math.PI * 2);
  ctx.fill();
}

/** 鳥（羽ばたきながら横切る） */
function drawBird(x, y, t) {
  const flap = Math.sin(t * 11) * 8; // 羽ばたき
  ctx.strokeStyle = '#4a6a8a';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 13, y - flap);
  ctx.quadraticCurveTo(x - 4, y + 4, x, y);
  ctx.quadraticCurveTo(x + 4, y + 4, x + 13, y - flap);
  ctx.stroke();
}

/** 遠くの丘（パララックスで遠近感を出す） */
function drawHills(camX) {
  const loop = 560;
  const off = ((camX * 0.3) % loop + loop) % loop;
  ctx.fillStyle = '#a8e08a';
  for (let x = -off - loop; x < VW + loop; x += loop) {
    ctx.beginPath();
    ctx.ellipse(x + 200, LAYOUT.horizonY + 40, 260, 95, 0, Math.PI, 0);
    ctx.fill();
  }
  const loop2 = loop * 1.2;
  const off2 = ((camX * 0.42) % loop2 + loop2) % loop2;
  ctx.fillStyle = '#93d977';
  for (let x = -off2 - loop2; x < VW + loop2; x += loop2) {
    ctx.beginPath();
    ctx.ellipse(x + 430, LAYOUT.horizonY + 50, 300, 75, 0, Math.PI, 0);
    ctx.fill();
  }
}

/** 虹 */
function drawRainbow(alpha) {
  const colors = ['#ff5252', '#ff9f2a', '#ffd93d', '#4fd42b', '#58a8e8', '#9d8bff'];
  const cx = VW * 0.62;
  const cy = LAYOUT.horizonY + 60;
  ctx.save();
  ctx.globalAlpha = alpha * 0.55;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  colors.forEach((c, i) => {
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.arc(cx, cy, 195 - i * 11, Math.PI, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
}

/** タイトル画面の文字（ぽよぽよ跳ねるひらがな） */
function drawTitle(t) {
  const text = 'ばすで おでかけ！';
  const size = Math.min(52, VW * 0.09);
  ctx.font = `900 ${size}px "Hiragino Maru Gothic ProN", "BIZ UDGothic", "Yu Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const colors = ['#ff5252', '#ff9f2a', '#ffb300', '#4fd42b', '#58a8e8', '#9d8bff'];
  const totalW = size * text.length * 0.95;
  let x = VW / 2 - totalW / 2 + size / 2;
  for (let i = 0; i < text.length; i++) {
    const bounce = Math.sin(t * 3 + i * 0.7) * 7; // 1文字ずつぽよぽよ
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = size * 0.22;
    ctx.lineJoin = 'round';
    ctx.strokeText(text[i], x, 96 + bounce);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillText(text[i], x, 96 + bounce);
    x += size * 0.95;
  }
}

/** ドライブ中のUI（スターの数と、ゴールまでの進みぐあい） */
function drawHud(w) {
  // --- 集めたアイテムの数（左上。星アイコン＋数字だけ）---
  const pop = 1 + w.hudPop * 0.25; // 取った瞬間ぽよんと大きくなる
  ctx.save();
  ctx.translate(16 + 55, 16 + 24);
  ctx.scale(pop, pop);
  rr(ctx, -55, -24, 110, 48, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fill();
  starPath(ctx, -26, 0, 15, 6.5);
  ctx.fillStyle = '#ffd93d';
  ctx.fill();
  ctx.strokeStyle = '#ffb300';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#5a5a66';
  ctx.font = '900 27px "Hiragino Maru Gothic ProN", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(w.score), -4, 2);
  ctx.restore();

  // --- 進みぐあいバー（上まんなか。ミニバスが幼稚園に近づいていく）---
  const barW = Math.min(VW * 0.44, 360);
  const bx = VW / 2 - barW / 2;
  // 画面が狭くて左上のカウンターとぶつかるときは1段下げる
  const by = bx < 140 ? 78 : 30;
  const progress = Math.min(1, (w.x + busWidth()) / w.stage.length);

  rr(ctx, bx, by - 6, barW, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fill();
  if (progress > 0.02) {
    rr(ctx, bx, by - 6, barW * progress, 12, 6);
    ctx.fillStyle = '#4fd42b';
    ctx.fill();
  }

  // 終点の小さな幼稚園アイコン
  ctx.fillStyle = '#fff2cf';
  ctx.fillRect(bx + barW + 8, by - 8, 18, 16);
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath();
  ctx.moveTo(bx + barW + 4, by - 8);
  ctx.lineTo(bx + barW + 17, by - 20);
  ctx.lineTo(bx + barW + 30, by - 8);
  ctx.closePath();
  ctx.fill();

  // 進みぐあいの場所を走るミニバス
  const mx = bx + barW * progress;
  rr(ctx, mx - 14, by - 13, 28, 15, 5);
  ctx.fillStyle = '#3fd933';
  ctx.fill();
  ctx.fillStyle = '#fffdf5';
  ctx.fillRect(mx - 11, by - 10, 22, 9);
  circle(ctx, mx - 7, by + 2, 3.5, '#26262b');
  circle(ctx, mx + 7, by + 2, 3.5, '#26262b');
}

/* ============================================================
   16. メインループ
   ============================================================ */

let lastTime = 0;

function loop(now) {
  // 前フレームからの経過秒数（タブ復帰などで大きく飛んでも0.05秒まで）
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // せんしゃ（洗車ゲーム）中は wash.js に任せる。
  // window.WashGame のガードのおかげで、wash.js が読み込みに
  // 失敗していてもドライブゲームは今まで通り遊べる
  if (scene === 'wash' && window.WashGame) {
    WashGame.update(dt);
    WashGame.draw();
  } else {
    update(dt);
    draw();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame((now) => {
  lastTime = now;
  requestAnimationFrame(loop);
});
