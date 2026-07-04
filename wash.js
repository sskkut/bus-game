/* ============================================================
   あらって！ばす — 洗車ゲーム
   2歳児向け:
     ・泥だらけのバスを指でこすって洗う（手のひらでゴシゴシでもOK）
     ・失敗なし。フェーズは全部自動で進み、詰みが存在しない
     ・仕上げはステッカーでデコレーション

   あそびの流れ:
     arrive（とうじょう）→ wash（ゴシゴシ）→ rinse（シャワー）
     → shine（ピカピカ！）→ sticker（デコ）→ end（おしまい）

   拡張のしかた:
     ・WASH_STAGES にステージ設定を足すと「別の汚れ」「別の乗り物」が作れる
     ・汚れ / ステッカー は game.js と同じレジストリ方式
       （DIRT_TYPES / STICKER_TYPES に描画関数を登録して名前で指定）

   game.js のグローバル（ctx, VW, U, rr, circle, starPath, VEHICLES,
   drawSun, drawCloud, drawHills, drawTinyStego, drawTinyRex,
   SCENERY_TYPES, CONFETTI_COLORS, scene）をそのまま使う。
   公開は window.WashGame だけ（const だと window に載らないため）。
   ============================================================ */

'use strict';

window.WashGame = (() => {

  /* ============================================================
     1. レジストリ（汚れ・ステッカー・ステージ）
     ============================================================ */

  /* 汚れの種類。将来「ペンキ」「雪」などを足すときはここに追加 */
  const DIRT_TYPES = {
    mud: {
      colors: ['#9c7a55', '#85643f', '#70543a'],
      /** 泥のかたまり1つを描く（blob.spots は作ったとき決めた形） */
      drawBlob(ctx, blob, x, y, r) {
        blob.spots.forEach((sp, i) => {
          ctx.fillStyle = this.colors[i % this.colors.length];
          ctx.beginPath();
          ctx.ellipse(x + sp.dx * r, y + sp.dy * r, sp.rx * r, sp.ry * r, sp.rot, 0, Math.PI * 2);
          ctx.fill();
        });
      },
    },
  };

  /* ステッカーの種類。draw は原点中心・大きさ s で描く */
  const STICKER_TYPES = {
    // バスのシールと同じ恐竜たち（game.js の描画関数をそのまま呼ぶ）
    stego: { draw(ctx, s) { drawTinyStego(ctx, 0, 0, s * 2); } },
    rex:   { draw(ctx, s) { drawTinyRex(ctx, 0, 0, s * 2); } },
    star: {
      draw(ctx, s) {
        starPath(ctx, 0, 0, s, s * 0.42);
        ctx.fillStyle = '#ffd93d';
        ctx.fill();
        ctx.strokeStyle = '#ffb300';
        ctx.lineWidth = s * 0.12;
        ctx.stroke();
      },
    },
    heart: {
      draw(ctx, s) {
        ctx.fillStyle = '#ff5a76';
        ctx.beginPath();
        ctx.moveTo(0, s * 0.45);
        ctx.bezierCurveTo(-s * 1.15, -s * 0.35, -s * 0.5, -s * 1.1, 0, -s * 0.45);
        ctx.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.15, -s * 0.35, 0, s * 0.45);
        ctx.fill();
        circle(ctx, -s * 0.3, -s * 0.4, s * 0.14, 'rgba(255,255,255,0.6)'); // つや
      },
    },
    flower: {
      draw(ctx, s) {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
          circle(ctx, Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55, s * 0.4, '#ff8fa3');
        }
        circle(ctx, 0, 0, s * 0.34, '#ffb300');
      },
    },
  };

  /* 洗車ステージ。将来は消防車を洗う…なども足せる */
  const WASH_STAGES = [
    {
      id: 'bus-mud',
      vehicle: 'schoolbus',                   // VEHICLES にある名前
      dirt: 'mud',                            // DIRT_TYPES にある名前
      dirtCols: 6,                            // 泥のかたまりの数（横×縦）
      dirtRows: 3,
      stickers: ['stego', 'rex', 'star', 'heart', 'flower'],
    },
  ];

  /* ステッカーを貼る場所（バス相対: fx=車体幅の割合, fy=車体高さの割合）
     下の段は白いパネル、上の段はルーフ。埋まったらランダムに重ね貼り */
  const SLOT_POS = [
    [0.12, 0.72], [0.31, 0.76], [0.50, 0.80], [0.69, 0.76], [0.88, 0.72],
    [0.15, 0.08], [0.32, 0.05], [0.50, 0.09], [0.68, 0.05], [0.85, 0.08],
  ];

  /* ============================================================
     2. 状態
     ============================================================ */

  const GROUND_Y = 400;        // バスのタイヤが接地する高さ（仮想単位）
  const MAX_STICKERS = 40;     // 貼れるステッカーの上限（重くならないように）

  let stage = WASH_STAGES[0];
  let phase = 'arrive';        // いまのフェーズ
  let phaseT = 0;              // フェーズ内の経過時間
  let time = 0;                // ゲーム全体の経過時間（アニメ用）

  let busW = 0;                // バスの幅（毎フレーム VW から計算）
  let busCurX = 0;             // バスのいまの位置（arrive で左から入ってくる）
  let wheelRot = 0;            // タイヤの回転
  let scaleY = 1;              // shine のぽよんぽよん（縦つぶれ）

  let mud = [];                // 泥のかたまりたち
  let mudTotal0 = 1;           // 泥の初期合計（完了判定用）
  let bubbles = [];            // 泡
  let drops = [];              // シャワーの水滴
  let particles = [];          // キラキラ・水しぶき（画面座標）
  let confetti = [];           // 紙吹雪
  let stickers = [];           // 貼った（貼っている途中の）ステッカー
  let slots = [];              // ステッカーの貼り場所
  let clouds = [];             // 背景の雲

  let pointers = new Map();    // いま触っている指ぜんぶ（pointerId → {x,y}）
  let drag = null;             // ドラッグ中のステッカー
  let squeakCd = 0;            // キュッキュ音の間隔タイマー
  let popCd = 0;               // 泡ぽこ音の間隔タイマー
  let rubbedAgo = 9;           // 最後にこすってからの秒数（ヒント表示用）
  let endShown = false;        // 「もう一回」オーバーレイを出したか

  const washEndOverlay = document.getElementById('wash-end-overlay');

  /* ============================================================
     3. 小さなヘルパー
     ============================================================ */

  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }

  /** 行きすぎてから戻る、ぷるんとした補間（ステッカーが飛んでいく用） */
  function easeOutBack(p) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  }

  /** 車体（泥をクリップする形）の位置。VEHICLES.schoolbus と同じ値 */
  function bodyRect() {
    const top = GROUND_Y - busW * 0.62;
    const bottom = GROUND_Y - busW * 0.06;
    return { top, h: bottom - top, r: busW * 0.11 };
  }

  function busTargetX() { return (VW - busW) / 2; }
  function stickerSize() { return busW * 0.05; }

  /* ============================================================
     4. 開始・停止（menu.js から呼ばれる）
     ============================================================ */

  function start() {
    stage = WASH_STAGES[0];
    busW = Math.min(430, VW * 0.62);
    busCurX = -busW - 80; // 画面の左の外からスライドイン
    wheelRot = 0;
    scaleY = 1;
    time = 0;

    makeMud();
    slots = SLOT_POS.map(([fx, fy]) => ({ fx, fy, taken: false }));
    bubbles = [];
    drops = [];
    particles = [];
    confetti = [];
    stickers = [];
    drag = null;
    pointers.clear();
    squeakCd = 0;
    popCd = 0;
    rubbedAgo = 9;
    endShown = false;

    // 背景の雲（位置は画面幅の割合で持つ → 回転しても大丈夫）
    clouds = [0.16, 0.52, 0.85].map((fx, i) => ({
      fx, y: 42 + i * 38, s: 0.7 + i * 0.2, drift: 7 + i * 4,
    }));

    washEndOverlay.classList.add('hidden');
    setPhase('arrive');
    scene = 'wash';
    AudioFX.engine(0); // ドライブから残ったエンジン音を消す
    AudioFX.horn();    // 泥だらけで「ブッブー！」と帰ってきた
  }

  /** メニューに戻るときの後始末（鳴りっぱなし防止） */
  function stop() {
    AudioFX.showerStop();
    pointers.clear();
    drag = null;
  }

  /** 泥を車体全体にまんべんなく配る（ジッター付きグリッド） */
  function makeMud() {
    mud = [];
    for (let row = 0; row < stage.dirtRows; row++) {
      for (let col = 0; col < stage.dirtCols; col++) {
        const blob = {
          fx: (col + 0.5) / stage.dirtCols + (Math.random() - 0.5) * 0.09,
          fy: (row + 0.5) / stage.dirtRows + (Math.random() - 0.5) * 0.14,
          r: 0.05 + Math.random() * 0.03, // バス幅に対する大きさ（小さめの点々）
          alpha: 1,
          spots: [],
        };
        // かたまりの形（楕円3つの重なり）は最初に決めておく
        for (let i = 0; i < 3; i++) {
          blob.spots.push({
            dx: (Math.random() - 0.5) * 0.7,
            dy: (Math.random() - 0.5) * 0.7,
            rx: 0.5 + Math.random() * 0.35,
            ry: 0.35 + Math.random() * 0.3,
            rot: Math.random() * Math.PI,
          });
        }
        mud.push(blob);
      }
    }
    mudTotal0 = mud.length;
  }

  /* ============================================================
     5. フェーズ管理
     ============================================================ */

  function setPhase(name) {
    phase = name;
    phaseT = 0;

    if (name === 'rinse') {
      AudioFX.showerStart(); // ザーッ
    } else if (name === 'shine') {
      AudioFX.showerStop();
      AudioFX.horn();        // うれしくて「ブッブー！」
      AudioFX.sparkle();
      // バスのまわりにキラキラをぱーっと
      const body = bodyRect();
      for (let i = 0; i < 30; i++) {
        burstStar(busCurX + Math.random() * busW, body.top + Math.random() * body.h);
      }
    } else if (name === 'end') {
      AudioFX.applause();
      AudioFX.sparkle();
      endShown = false;
    }
  }

  /* ============================================================
     6. 更新（毎フレーム）
     ============================================================ */

  function update(dt) {
    time += dt;
    phaseT += dt;
    squeakCd -= dt;
    popCd -= dt;

    // 画面サイズ・回転に追従（バスの大きさは毎フレーム計算し直す）
    busW = Math.min(430, VW * 0.62);
    if (phase !== 'arrive') busCurX = busTargetX();

    const body = bodyRect();

    if (phase === 'arrive') {
      // 左からすーっと入ってくる（タイヤも回る）
      const p = Math.min(1, phaseT / 1.3);
      const prevX = busCurX;
      busCurX = (-busW - 80) + (busTargetX() - (-busW - 80)) * easeOutCubic(p);
      wheelRot += (busCurX - prevX) / (busW * 0.085);
      if (phaseT > 1.5) setPhase('wash');

    } else if (phase === 'wash') {
      // --- 指でこすって泥を消す（全部の指で同時にこすれる） ---
      let rubbed = false;
      const reach = busW * 0.22; // 当たり判定は激甘（2歳児の雑なこすり対策）
      for (const p of pointers.values()) {
        for (const b of mud) {
          if (b.alpha <= 0) continue;
          const bx = busCurX + b.fx * busW;
          const by = body.top + b.fy * body.h;
          if ((p.x - bx) ** 2 + (p.y - by) ** 2 < reach * reach) {
            b.alpha = Math.max(0, b.alpha - dt * 2.4); // 約0.4秒こすれば消える
            rubbed = true;
          }
        }
        // 指のまわりから泡がもこもこ
        if (bubbles.length < 90 &&
            Math.abs(p.x - (busCurX + busW / 2)) < busW * 0.75 &&
            p.y > body.top - 50 && p.y < GROUND_Y + 30) {
          for (let i = 0; i < 2; i++) {
            bubbles.push({
              x: p.x + (Math.random() - 0.5) * 46,
              y: p.y + (Math.random() - 0.5) * 46,
              r: 5 + Math.random() * 10,
              rise: 15 + Math.random() * 25,
              vy: 0,
              wob: Math.random() * Math.PI * 2,
              life: 1.5 + Math.random() * 2,
            });
          }
        }
      }
      if (rubbed) {
        rubbedAgo = 0;
        if (squeakCd <= 0) { AudioFX.squeak(); squeakCd = 0.18; }
      }
      rubbedAgo += dt;

      // --- 完了判定（端っこの取り残しは自然に薄れて必ず終わる） ---
      const remain = mud.reduce((s, b) => s + b.alpha, 0);
      if (remain < mudTotal0 * 0.25) {
        for (const b of mud) b.alpha = Math.max(0, b.alpha - dt * 0.15);
      }
      if (remain < mudTotal0 * 0.02) setPhase('rinse');

    } else if (phase === 'rinse') {
      // 泥の食べ残しもシャワーで完全に流す
      for (const b of mud) b.alpha = Math.max(0, b.alpha - dt * 0.8);
      // --- シャワーの水滴を降らせる ---
      if (drops.length < 130) {
        for (let i = 0; i < 8; i++) {
          drops.push({
            x: busCurX - 20 + Math.random() * (busW + 40),
            y: 66 + Math.random() * 10,
            vy: 550 + Math.random() * 200,
            len: 14 + Math.random() * 10,
          });
        }
      }
      // 泡は流れ落ちる
      for (const b of bubbles) { b.vy += 900 * dt; b.life -= dt * 1.5; }
      // 3秒たって泡が流れきったらピカピカへ
      if (phaseT > 3 && bubbles.length === 0) setPhase('shine');

    } else if (phase === 'shine') {
      // ぽよんぽよん（縦にぷるぷる、だんだんおさまる）
      scaleY = 1 + 0.12 * Math.sin(phaseT * 13) * Math.exp(-phaseT * 2);
      // キラキラが体のあちこちで瞬く
      if (Math.random() < dt * 10) {
        burstStar(busCurX + Math.random() * busW, body.top + Math.random() * body.h);
      }
      if (phaseT > 1.8) { scaleY = 1; setPhase('sticker'); }

    } else if (phase === 'sticker') {
      // ステッカーの飛行と着地
      for (const st of stickers) {
        if (st.prog < 1) {
          st.prog = Math.min(1, st.prog + dt / 0.35);
          if (st.prog >= 1) {
            st.landT = 0;
            AudioFX.peta(); // ぺたっ！
            const tx = busCurX + st.fx * busW;
            const ty = body.top + st.fy * body.h;
            for (let i = 0; i < 5; i++) burstStar(tx, ty);
          }
        } else {
          st.landT += dt;
        }
      }

    } else if (phase === 'end') {
      // 紙吹雪をふらせ続ける（ドライブのゴールと同じお祝い）
      if (confetti.length < 130) {
        for (let i = 0; i < 3; i++) addConfettiLocal(Math.random() * VW, -12, false);
      }
      if (phaseT > 2 && !endShown) {
        washEndOverlay.classList.remove('hidden');
        endShown = true;
      }
    }

    updateEffects(dt, body);
  }

  /** 泡・水滴・キラキラ・紙吹雪の物理（フェーズ共通） */
  function updateEffects(dt, body) {
    // 泡
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.life -= dt;
      b.wob += dt * 5;
      b.x += Math.sin(b.wob) * 14 * dt;
      if (phase === 'rinse') b.y += b.vy * dt; // シャワーで流れ落ちる
      else b.y -= b.rise * dt;                 // ふわふわ上る
      if (b.life <= 0 || b.y > 470 || b.y < -20) {
        bubbles.splice(i, 1);
        // ときどき「ぷく」と鳴る（全部鳴らすとうるさい）
        if (popCd <= 0 && Math.random() < 0.4) { AudioFX.bubblePop(); popCd = 0.15; }
      }
    }

    // シャワーの水滴（バスや地面に当たると小さなしぶきに）
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += d.vy * dt;
      const onBus = d.x > busCurX && d.x < busCurX + busW && d.y > body.top;
      if (onBus || d.y > GROUND_Y + 40) {
        drops.splice(i, 1);
        for (let j = 0; j < 2; j++) burstDrop(d.x, onBus ? body.top : GROUND_Y + 40);
      }
    }
    if (phase !== 'rinse' && drops.length) drops.length = 0;

    // キラキラ・しぶき（game.js のパーティクルと同じ動き）
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // 紙吹雪（game.js と同じひらひら）
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.sway += dt * 3;
      c.x += (c.vx + Math.sin(c.sway) * 40) * dt;
      c.vy = Math.min(c.vy + 300 * dt, 170);
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      if (c.y > CONFIG.VIRTUAL_H + 20) confetti.splice(i, 1);
    }
  }

  /* ---------- パーティクル生成 ---------- */

  function burstStar(x, y) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 200;
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 150,
      life: 0.8 + Math.random() * 0.5,
      color: Math.random() < 0.5 ? '#ffd93d' : '#fff6c9',
      star: true,
    });
  }

  function burstDrop(x, y) {
    const a = -Math.PI * (0.25 + Math.random() * 0.5); // 上向きに跳ねる
    const sp = 60 + Math.random() * 160;
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.4 + Math.random() * 0.3,
      color: Math.random() < 0.5 ? '#6fc3ff' : '#d5efff',
      star: false,
    });
  }

  function addConfettiLocal(x, y, fromTap) {
    confetti.push({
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
     7. 入力（マルチタッチ対応。各ハンドラは wash 中だけ動く）
     ============================================================ */

  function toXY(e) { return { x: e.clientX / U, y: e.clientY / U }; }

  canvas.addEventListener('pointerdown', (e) => {
    if (scene !== 'wash') return;
    e.preventDefault();
    AudioFX.init(); // 念のため毎回（iOSの音対策）
    const p = toXY(e);
    pointers.set(e.pointerId, p);
    onTap(p, e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (scene !== 'wash' || !pointers.has(e.pointerId)) return;
    const p = toXY(e);
    pointers.set(e.pointerId, p);
    if (drag && drag.pointerId === e.pointerId) {
      drag.x = p.x;
      drag.y = p.y;
    }
  });

  function endPointer(e) {
    if (drag && drag.pointerId === e.pointerId && scene === 'wash') dropSticker();
    pointers.delete(e.pointerId);
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  /** タップされた瞬間の反応（どのフェーズでも必ず何かが起きる） */
  function onTap(p, pointerId) {
    if (phase === 'rinse') {
      AudioFX.splash();
      for (let i = 0; i < 8; i++) burstDrop(p.x, p.y);

    } else if (phase === 'sticker') {
      // はた（おしまい）ボタン
      if (flagVisible() && (p.x - flagPos().x) ** 2 + (p.y - flagPos().y) ** 2 < 55 * 55) {
        setPhase('end');
        return;
      }
      // トレイのステッカーをつまむ（タップでもドラッグでもOK）
      const chip = chipAt(p);
      if (chip) {
        drag = { name: chip.name, x: p.x, y: p.y, sx: p.x, sy: p.y, pointerId };
        return;
      }
      for (let i = 0; i < 6; i++) burstStar(p.x, p.y);

    } else if (phase === 'end') {
      for (let i = 0; i < 16; i++) addConfettiLocal(p.x, p.y, true);
      AudioFX.pop();

    } else if (phase !== 'wash') {
      // arrive / shine 中のタップもキラキラ（wash はこすり自体が反応）
      for (let i = 0; i < 6; i++) burstStar(p.x, p.y);
    }
  }

  /* ---------- ステッカーの配置 ---------- */

  /** 指を離したら、必ずどこかに貼れる（失敗なし） */
  function dropSticker() {
    if (!drag || stickers.length >= MAX_STICKERS) { drag = null; return; }
    const moved = (drag.x - drag.sx) ** 2 + (drag.y - drag.sy) ** 2 > 24 * 24;
    // ちょい押し（タップ）なら次の空きへ、ドラッグなら一番近い場所へ
    const slot = moved ? nearestSlot(drag.x, drag.y) : nextFreeSlot();
    stickers.push({
      name: drag.name,
      fx: slot.fx, fy: slot.fy,
      x0: drag.x, y0: drag.y, // ここから飛んでいく
      prog: 0, landT: -1,
    });
    drag = null;
  }

  function nextFreeSlot() {
    const free = slots.find((s) => !s.taken);
    if (free) { free.taken = true; return free; }
    // 全部埋まったらランダムに重ね貼り（それも楽しい）
    return { fx: 0.1 + Math.random() * 0.8, fy: 0.05 + Math.random() * 0.85 };
  }

  function nearestSlot(x, y) {
    const body = bodyRect();
    let best = null;
    let bestD = Infinity;
    for (const s of slots) {
      if (s.taken) continue;
      const d = (x - (busCurX + s.fx * busW)) ** 2 + (y - (body.top + s.fy * body.h)) ** 2;
      if (d < bestD) { bestD = d; best = s; }
    }
    if (best) { best.taken = true; return best; }
    return nextFreeSlot();
  }

  /* ---------- トレイ・はたボタンの位置と当たり判定 ---------- */

  function trayTop() {
    return CONFIG.VIRTUAL_H - 78 * easeOutCubic(Math.min(1, phaseT * 2.2));
  }

  function chipPositions() {
    const names = stage.stickers;
    const spacing = Math.min(96, (VW - 90) / (names.length - 1));
    const startX = VW / 2 - (spacing * (names.length - 1)) / 2;
    return names.map((name, i) => ({ name, x: startX + i * spacing, y: trayTop() + 39 }));
  }

  function chipAt(p) {
    for (const c of chipPositions()) {
      if ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 < 44 * 44) return c;
    }
    return null;
  }

  function flagVisible() { return phase === 'sticker' && phaseT > 0.8; }
  function flagPos() { return { x: VW - 64, y: 64 }; }

  /* ============================================================
     8. 描画（毎フレーム）
     ============================================================ */

  function draw() {
    const body = bodyRect();

    // --- 空（ドライブと同じさわやかな青空） ---
    const sky = ctx.createLinearGradient(0, 0, 0, 288);
    sky.addColorStop(0, '#79ccff');
    sky.addColorStop(1, '#c9ecff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VW, 288);

    drawSun(85, 72, time); // はたボタン（右上）とかぶらないよう、洗車では左上に

    // 雲（風でゆっくり流れる）
    for (const c of clouds) {
      const loop = VW + 300;
      let cx = c.fx * VW - time * c.drift;
      cx = ((cx % loop) + loop) % loop - 150;
      drawCloud(cx, c.y, c.s);
    }

    drawHills(0); // 遠くの丘（止まっているのでカメラ位置は0）

    // --- 草むらと洗車場のパッド ---
    ctx.fillStyle = '#7ed957';
    ctx.fillRect(0, 288, VW, CONFIG.VIRTUAL_H - 288);

    const padW = Math.min(VW - 24, busW * 1.6);
    rr(ctx, VW / 2 - padW / 2, 336, padW, 128, 18);
    ctx.fillStyle = '#cfd4dc';
    ctx.fill();
    rr(ctx, VW / 2 - padW / 2, 336, padW, 10, 5); // ふちのハイライト
    ctx.fillStyle = '#e2e6ec';
    ctx.fill();

    // 道ばたの飾り（木としげみ。広い画面のときだけ。ドライブの描画関数を再利用）
    if (VW > 780) {
      ctx.save();
      ctx.translate(VW * 0.05, 340);
      SCENERY_TYPES.tree.draw(ctx, 85, time);
      ctx.restore();
    }
    if (VW * 0.94 > busCurX + busW + 45) {
      ctx.save();
      ctx.translate(VW * 0.94, 345);
      SCENERY_TYPES.bush.draw(ctx, 55, time);
      ctx.restore();
    }

    // シャワー以降は足もとに水たまり
    if (phase === 'rinse' || phase === 'shine' || phase === 'sticker' || phase === 'end') {
      ctx.beginPath();
      ctx.ellipse(busCurX + busW / 2, GROUND_Y + 26, busW * 0.58, 13, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(140,200,255,0.4)';
      ctx.fill();
    }

    // バケツとスポンジ（洗車の小道具。狭い画面では省略）
    if (busCurX > 100) drawBucket(busCurX - 58, GROUND_Y + 34);

    // --- バス本体（泥・水・ステッカーごと描く） ---
    drawWashBus(body);

    // --- 泡 ---
    for (const b of bubbles) {
      const a = Math.min(1, b.life);
      ctx.globalAlpha = a * 0.9;
      circle(ctx, b.x, b.y, b.r, 'rgba(255,255,255,0.75)');
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      circle(ctx, b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 'rgba(255,255,255,0.95)');
      ctx.globalAlpha = 1;
    }

    // --- シャワー ---
    if (phase === 'rinse') drawShower();

    // --- キラキラ・水しぶき ---
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      if (p.star) {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 5);
        starPath(ctx, 0, 0, 7, 3);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        circle(ctx, p.x, p.y, 4, p.color);
      }
      ctx.restore();
    }

    // --- ステッカートレイと、はたボタン ---
    if (phase === 'sticker') {
      drawTray();
      if (flagVisible()) drawFlag();
    }

    // --- ドラッグ中のステッカー（指の下） ---
    if (drag) {
      ctx.save();
      ctx.translate(drag.x, drag.y);
      ctx.scale(1.25, 1.25);
      STICKER_TYPES[drag.name].draw(ctx, stickerSize());
      ctx.restore();
    }

    // --- 紙吹雪（いちばん手前） ---
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.s / 2, -c.s / 3, c.s, c.s * 0.66);
      ctx.restore();
    }

    // --- タイトル（登場中に出て、こすりはじめたら消える） ---
    const titleAlpha = phase === 'arrive' ? 1 : phase === 'wash' ? Math.max(0, 1 - phaseT * 1.2) : 0;
    if (titleAlpha > 0.01) drawWashTitle(titleAlpha);

    // --- ヒント: しばらく触っていないと、スポンジがゴシゴシしてみせる ---
    if (phase === 'wash' && rubbedAgo > 2.5 && pointers.size === 0) {
      const hx = busCurX + busW / 2 + Math.cos(time * 2.2) * busW * 0.24;
      const hy = body.top + body.h * 0.4 + Math.sin(time * 4.4) * 18;
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(time * 6);
      drawSponge(hx, hy, 36, Math.sin(time * 8) * 0.2);
      ctx.globalAlpha = 1;
    }

    // --- 指の下のスポンジ（こすっている実感） ---
    if (phase === 'wash') {
      for (const p of pointers.values()) {
        drawSponge(p.x, p.y, 34, Math.sin(time * 10) * 0.15);
      }
    }
  }

  /** バス＋泥＋水の流れ＋ステッカー（shine のぽよんも込み） */
  function drawWashBus(body) {
    const cx = busCurX + busW / 2;

    // 地面の影
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 8, busW * 0.5, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fill();

    ctx.save();
    // ぽよん（接地点を基準に縦へぷるぷる）
    ctx.translate(cx, GROUND_Y);
    ctx.scale(1, scaleY);
    ctx.translate(-cx, -GROUND_Y);

    VEHICLES[stage.vehicle].draw(ctx, busCurX, GROUND_Y, busW, time, wheelRot);

    // --- 泥（車体の形でクリップして重ねる。こすると子どもたちが現れる！） ---
    if (mud.some((b) => b.alpha > 0.01)) {
      ctx.save();
      rr(ctx, busCurX, body.top, busW, body.h, body.r);
      ctx.clip();
      const dirt = DIRT_TYPES[stage.dirt];
      for (const b of mud) {
        if (b.alpha <= 0.01) continue;
        ctx.globalAlpha = Math.min(1, b.alpha);
        dirt.drawBlob(ctx, b, busCurX + b.fx * busW, body.top + b.fy * body.h, b.r * busW);
      }
      ctx.restore();
    }

    // --- シャワーの水が車体をつたう ---
    if (phase === 'rinse') {
      ctx.save();
      rr(ctx, busCurX, body.top, busW, body.h, body.r);
      ctx.clip();
      ctx.fillStyle = 'rgba(170,215,255,0.16)';
      ctx.fillRect(busCurX, body.top, busW, body.h);
      ctx.fillStyle = 'rgba(210,235,255,0.4)';
      for (let i = 0; i < 6; i++) {
        const sx = busCurX + ((i + 0.5) / 6) * busW + Math.sin(i * 3.7) * 10;
        const flow = (time * 420 + i * 97) % (body.h + 60);
        rr(ctx, sx - 3, body.top - 30 + flow - 50, 6, 50, 3);
        ctx.fill();
      }
      ctx.restore();
    }

    // --- ピカピカの反射（洗い上がりのつや） ---
    if (phase === 'shine' || phase === 'sticker' || phase === 'end') {
      ctx.save();
      rr(ctx, busCurX, body.top, busW, body.h, body.r);
      ctx.clip();
      const shineX = busCurX + ((time * 0.35) % 1.6 - 0.3) * busW; // つやが流れる
      const grad = ctx.createLinearGradient(shineX - busW * 0.1, 0, shineX + busW * 0.1, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(busCurX, body.top, busW, body.h);
      ctx.restore();
    }

    // --- 貼ったステッカー（飛んでいる途中のものも） ---
    for (const st of stickers) {
      const tx = busCurX + st.fx * busW;
      const ty = body.top + st.fy * body.h;
      let x = tx;
      let y = ty;
      let sc = 1;
      let rot = 0;
      if (st.prog < 1) {
        const q = easeOutBack(st.prog);
        x = st.x0 + (tx - st.x0) * q;
        y = st.y0 + (ty - st.y0) * q;
        sc = 1.25 - 0.25 * st.prog;
      } else if (st.landT < 0.5) {
        sc = 1 + Math.max(0, 0.3 - st.landT * 1.2);          // 着地でぷるん
        rot = Math.sin(st.landT * 22) * 0.14 * (0.5 - st.landT);
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      STICKER_TYPES[st.name].draw(ctx, stickerSize());
      ctx.restore();
    }

    ctx.restore();
  }

  /** シャワーのパイプと水滴 */
  function drawShower() {
    const pipeY = -40 + 94 * easeOutCubic(Math.min(1, phaseT * 2.5));

    // 上へのびる給水パイプ
    ctx.fillStyle = '#8b95a1';
    ctx.fillRect(busCurX + busW + 20, 0, 12, Math.max(0, pipeY + 8));

    // 横向きのシャワーパイプとノズル
    rr(ctx, busCurX - 36, pipeY, busW + 72, 16, 8);
    ctx.fillStyle = '#9aa3ad';
    ctx.fill();
    ctx.fillStyle = '#7d8791';
    for (let x = busCurX - 16; x < busCurX + busW + 20; x += 42) {
      circle(ctx, x, pipeY + 18, 4, '#7d8791');
    }

    // 水滴（短い縦線）
    ctx.strokeStyle = 'rgba(120,190,255,0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x, d.y + d.len);
    }
    ctx.stroke();
  }

  /** ステッカートレイ（下からスライドしてくる棚） */
  function drawTray() {
    const top = trayTop();
    rr(ctx, 10, top, VW - 20, 100, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();

    for (const c of chipPositions()) {
      // 白いチップ（押せる場所の目印）
      circle(ctx, c.x, c.y + 3, 34, 'rgba(0,0,0,0.08)'); // 下の厚み
      circle(ctx, c.x, c.y, 34, '#fff');
      ctx.strokeStyle = '#e3e9f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(c.x, c.y);
      STICKER_TYPES[c.name].draw(ctx, 19);
      ctx.restore();
    }
  }

  /** はたボタン（おしまい） */
  function drawFlag() {
    const f = flagPos();
    const pop = easeOutBack(Math.min(1, (phaseT - 0.8) / 0.3)); // ぽんっと出てくる
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(pop, pop);
    circle(ctx, 0, 3, 38, 'rgba(0,0,0,0.1)');
    circle(ctx, 0, 0, 38, '#fff');
    // 旗
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 20);
    ctx.lineTo(-6, -20);
    ctx.stroke();
    ctx.fillStyle = '#ff5252';
    ctx.beginPath();
    ctx.moveTo(-6, -20);
    ctx.quadraticCurveTo(12, -16 + Math.sin(time * 6) * 2, 24, -12);
    ctx.lineTo(-6, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** スポンジ（指の下とヒントで使う） */
  function drawSponge(x, y, s, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    rr(ctx, -s * 0.55, -s * 0.35, s * 1.1, s * 0.7, s * 0.15);
    ctx.fillStyle = '#ffd93d';
    ctx.fill();
    // スポンジの穴
    circle(ctx, -s * 0.2, -s * 0.05, s * 0.07, '#e8b820');
    circle(ctx, s * 0.15, s * 0.12, s * 0.06, '#e8b820');
    circle(ctx, s * 0.05, -s * 0.18, s * 0.05, '#e8b820');
    // 上にのった泡
    circle(ctx, -s * 0.3, -s * 0.4, s * 0.16, 'rgba(255,255,255,0.9)');
    circle(ctx, 0, -s * 0.48, s * 0.2, 'rgba(255,255,255,0.9)');
    circle(ctx, s * 0.3, -s * 0.4, s * 0.14, 'rgba(255,255,255,0.9)');
    ctx.restore();
  }

  /** バケツとスポンジ（洗車場の小道具） */
  function drawBucket(x, groundY) {
    // 赤いバケツ（台形）
    ctx.fillStyle = '#e05252';
    ctx.beginPath();
    ctx.moveTo(x - 26, groundY - 46);
    ctx.lineTo(x + 26, groundY - 46);
    ctx.lineTo(x + 20, groundY);
    ctx.lineTo(x - 20, groundY);
    ctx.closePath();
    ctx.fill();
    rr(ctx, x - 28, groundY - 50, 56, 9, 4); // ふち
    ctx.fillStyle = '#c94444';
    ctx.fill();
    // あふれる泡
    circle(ctx, x - 12, groundY - 52, 9, 'rgba(255,255,255,0.95)');
    circle(ctx, x + 2, groundY - 57, 11, 'rgba(255,255,255,0.95)');
    circle(ctx, x + 15, groundY - 51, 8, 'rgba(255,255,255,0.95)');
    // 立てかけたスポンジ
    drawSponge(x + 42, groundY - 14, 26, -0.35);
  }

  /** タイトル「あらって！ばす」（ドライブのタイトルと同じぽよぽよ文字） */
  function drawWashTitle(alpha) {
    const text = 'あらって！ばす';
    const size = Math.min(52, VW * 0.1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${size}px "Hiragino Maru Gothic ProN", "BIZ UDGothic", "Yu Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const colors = ['#58a8e8', '#4fd42b', '#ff9f2a', '#ff5252', '#9d8bff'];
    const totalW = size * text.length * 0.95;
    let x = VW / 2 - totalW / 2 + size / 2;
    for (let i = 0; i < text.length; i++) {
      const bounce = Math.sin(time * 3 + i * 0.7) * 7;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = size * 0.22;
      ctx.lineJoin = 'round';
      ctx.strokeText(text[i], x, 82 + bounce);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillText(text[i], x, 82 + bounce);
      x += size * 0.95;
    }
    ctx.restore();
  }

  // 外に公開するのはこれだけ
  return { start, stop, update, draw };
})();
