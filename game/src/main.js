// 梯田山谷 Terrace Valley — an original farming game, written from scratch for this bounty.
// Desktop browser, offline, mouse + keyboard. Canvas 2D, no libraries, no network requests.
// Loop: till soil -> plant seeds -> water -> harvest -> sell, across 4 seasons of 10 days.
// Goal: reach 300 coins by the end of Day 40. Winter withers standing crops.

import { createSound } from './audio.js';

const W = 960, H = 600;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = createSound();

// ---------- data ----------
const CROPS = {
  rice:    { name: '水稻', seedPrice: 5,  sell: 14, best: ['summer'],          leaf: '#5da83c', ripe: '#e8c33a' },
  cabbage: { name: '白菜', seedPrice: 8,  sell: 22, best: ['spring', 'autumn'], leaf: '#4f9e4a', ripe: '#bfe08a' },
  pumpkin: { name: '南瓜', seedPrice: 12, sell: 35, best: ['autumn'],          leaf: '#3f8f3a', ripe: '#e8862e' },
};
const CROP_KEYS = Object.keys(CROPS);
const SEASONS = [
  { id: 'spring', name: '春季', sky: ['#a8d8f0', '#dff3e3'], hill: '#7fae6d', days: 10 },
  { id: 'summer', name: '夏季', sky: ['#6fb7e8', '#cfeef7'], hill: '#5da24e', days: 10 },
  { id: 'autumn', name: '秋季', sky: ['#f2c184', '#f7e3c0'], hill: '#b98a4e', days: 10 },
  { id: 'winter', name: '冬季', sky: ['#c9d6e2', '#eef2f5'], hill: '#8a9aa8', days: 10 },
];
const ROWS = 4, COLS = 8;
const FIELD = { x: 36, y: 128, w: 600, h: 340 }; // terrace field area
const GOAL_COINS = 300, LAST_DAY = 40;
const TOOLS = [
  { id: 'hoe',     name: '锄头', key: '1', hint: '翻地 / 清除枯萎' },
  { id: 'seed',    name: '种子', key: '2', hint: '播种已选作物' },
  { id: 'water',   name: '水壶', key: '3', hint: '浇水催长' },
  { id: 'harvest', name: '镰刀', key: '4', hint: '收获成熟作物' },
];

// ---------- state ----------
function freshState() {
  const plots = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
    plots.push({ r, c, tilled: false, crop: null, stage: 0, watered: false, withered: false });
  return {
    screen: 'title', // title | play | over
    day: 1,
    coins: 60,
    seeds: { rice: 5, cabbage: 3, pumpkin: 2 },
    stock: { rice: 0, cabbage: 0, pumpkin: 0 },
    plots,
    tool: 'hoe',
    seedSel: 'rice',
    cursor: { r: 1, c: 2 },
    hover: null,
    msg: '欢迎来到梯田山谷！先用锄头翻地，再播种、浇水、收获。',
    floats: [], // {x,y,text,color,life}
    drops: [],  // water particles {x,y,vy,life}
    petals: [], // drifting leaves/petals/snow
    time: 0,
    won: false,
    muted: false,
  };
}
let S = freshState();

const seasonOf = (day) => SEASONS[Math.min(3, Math.floor((day - 1) / 10))];
const seasonName = () => seasonOf(S.day).name;
const score = () => S.coins + CROP_KEYS.reduce((s, k) => s + S.stock[k] * CROPS[k].sell, 0);
const plotAt = (r, c) => S.plots[r * COLS + c];
const plotRect = (r, c) => {
  const pw = FIELD.w / COLS, ph = FIELD.h / ROWS;
  const y = FIELD.y + r * ph + (r % 2 === 0 ? 4 : -2);
  return { x: FIELD.x + c * pw + 4, y, w: pw - 8, h: ph - 10 };
};

// ---------- helpers ----------
function floatText(x, y, text, color = '#fff') {
  S.floats.push({ x, y, text, color, life: 1 });
}
function toast(msg) { S.msg = msg; }
function burstDrops(x, y, n = 10) {
  for (let i = 0; i < n; i++)
    S.drops.push({ x: x + (Math.random() - 0.5) * 40, y: y - Math.random() * 10, vy: 60 + Math.random() * 60, life: 0.6 });
}
function spawnAmbient() {
  const season = seasonOf(S.day).id;
  if (S.petals.length > 26) return;
  const kind = season === 'winter' ? 'snow' : season === 'autumn' ? 'leaf' : season === 'spring' ? 'petal' : 'pollen';
  S.petals.push({ x: Math.random() * W, y: -8, vy: 12 + Math.random() * 22, vx: (Math.random() - 0.5) * 14, kind, life: 1, size: 2 + Math.random() * 3 });
}

// ---------- actions ----------
function applyTool(r, c) {
  const p = plotAt(r, c);
  const rect = plotRect(r, c);
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  if (S.tool === 'hoe') {
    if (p.withered) { p.withered = false; p.crop = null; p.stage = 0; sound.hoe(); toast('清除了枯萎的作物。'); }
    else if (!p.tilled) { p.tilled = true; sound.hoe(); floatText(cx, cy - 10, '翻好了', '#fff'); }
    else { sound.error(); toast('这块地已经翻好了，换个工具吧。'); }
  } else if (S.tool === 'seed') {
    const k = S.seedSel;
    if (!p.tilled) { sound.error(); toast('先用锄头把地翻好才能播种。'); }
    else if (p.crop) { sound.error(); toast('这里已经种着作物了。'); }
    else if (S.seeds[k] <= 0) { sound.error(); toast(`${CROPS[k].name}种子用完了，点击右侧种子栏可以购买。`); }
    else { S.seeds[k]--; p.crop = k; p.stage = 0; p.watered = false; sound.plant(); floatText(cx, cy - 10, CROPS[k].name + '种子', '#cfe8a8'); }
  } else if (S.tool === 'water') {
    if (!p.crop || p.withered) { sound.error(); toast('这里没有需要浇水的作物。'); }
    else if (p.watered) { sound.error(); toast('今天已经浇过水了，明天再来。'); }
    else { p.watered = true; sound.water(); burstDrops(cx, cy); floatText(cx, cy - 10, '💧 浇水', '#9fd8ff'); }
  } else if (S.tool === 'harvest') {
    if (!p.crop || p.withered) { sound.error(); toast('这里没有可收获的作物。'); }
    else if (p.stage < 3) { sound.error(); toast('还没成熟，再浇几天水吧。'); }
    else {
      const k = p.crop;
      S.stock[k]++; p.crop = null; p.stage = 0; p.watered = false;
      sound.harvest();
      floatText(cx, cy - 10, `+1 ${CROPS[k].name}`, '#ffe08a');
      toast(`收获了 1 颗${CROPS[k].name}！记得去右侧出售换金币。`);
    }
  }
}

function nextDay() {
  if (S.screen !== 'play') return;
  const prevSeason = seasonOf(S.day).id;
  S.day++;
  if (S.day > LAST_DAY) { endGame(); return; }
  const season = seasonOf(S.day);
  for (const p of S.plots) {
    if (p.crop && !p.withered) {
      if (p.watered) {
        const boost = CROPS[p.crop].best.includes(season.id) ? 2 : 1;
        p.stage = Math.min(3, p.stage + boost);
      }
      p.watered = false;
    }
  }
  if (season.id !== prevSeason) {
    sound.season();
    if (season.id === 'winter') {
      for (const p of S.plots) if (p.crop) { p.withered = true; }
      toast('冬天来了！地里没收的作物都枯萎了，记得及时收获。');
    } else {
      toast(`${season.name}来了，${CROPS[Object.keys(CROPS).find(k => CROPS[k].best.includes(season.id))].name}在这个季节长得最快！`);
    }
  } else {
    sound.day();
    toast(`第 ${S.day} 天 · ${season.name}。浇过水的作物长大了一点。`);
  }
}

function sellAll() {
  let total = 0, n = 0;
  for (const k of CROP_KEYS) { total += S.stock[k] * CROPS[k].sell; n += S.stock[k]; S.stock[k] = 0; }
  if (n === 0) { sound.error(); toast('仓库里还没有收成，先去收获吧。'); return; }
  S.coins += total;
  sound.coin();
  floatText(800, 300, `+${total} 金币`, '#ffe08a');
  toast(`出售了 ${n} 份收成，赚了 ${total} 金币！`);
}

function buySeed(k) {
  const price = CROPS[k].seedPrice;
  if (S.coins < price) { sound.error(); toast(`金币不够，${CROPS[k].name}种子要 ${price} 金币。`); return; }
  S.coins -= price; S.seeds[k]++;
  S.seedSel = k; S.tool = 'seed';
  sound.coin();
  toast(`买了 1 颗${CROPS[k].name}种子，已选中播种工具。`);
}

function endGame() {
  S.screen = 'over';
  S.won = S.coins >= GOAL_COINS;
  if (S.won) sound.win(); else sound.season();
}

function startGame() {
  S = freshState();
  S.screen = 'play';
  sound.unlock();
  sound.day();
  toast('第 1 天 · 春季。先翻地，再播种！');
}

// ---------- drawing ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky() {
  const season = seasonOf(S.day);
  const g = ctx.createLinearGradient(0, 0, 0, 170);
  g.addColorStop(0, season.sky[0]);
  g.addColorStop(1, season.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 170);
  // sun / moon
  const sx = 850, sy = 52;
  ctx.fillStyle = season.id === 'winter' ? '#f4f7fa' : '#ffd94d';
  ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,77,.25)';
  ctx.beginPath(); ctx.arc(sx, sy, 38, 0, Math.PI * 2); ctx.fill();
  // drifting clouds
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 3; i++) {
    const cx = ((S.time * 8 + i * 340) % (W + 220)) - 110;
    const cy = 34 + i * 26;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 46, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30, cy + 4, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // mountains
  ctx.fillStyle = season.id === 'winter' ? '#9db4c6' : '#6f9e6a';
  ctx.beginPath();
  ctx.moveTo(0, 170); ctx.lineTo(150, 78); ctx.lineTo(300, 170); ctx.closePath(); ctx.fill();
  ctx.fillStyle = season.id === 'winter' ? '#7d99ad' : '#5d8a58';
  ctx.beginPath();
  ctx.moveTo(180, 170); ctx.lineTo(380, 58); ctx.lineTo(580, 170); ctx.closePath(); ctx.fill();
  if (season.id === 'winter') {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(150, 78); ctx.lineTo(128, 100); ctx.lineTo(172, 100); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(380, 58); ctx.lineTo(352, 86); ctx.lineTo(408, 86); ctx.closePath(); ctx.fill();
  }
  // hillside behind terraces
  ctx.fillStyle = season.hill;
  ctx.beginPath();
  ctx.moveTo(0, 170);
  ctx.quadraticCurveTo(W / 2, 108, W, 158);
  ctx.lineTo(W, 170); ctx.lineTo(0, 170);
  ctx.closePath(); ctx.fill();
}

function drawPlot(p) {
  const rect = plotRect(p.r, p.c);
  const { x, y, w, h } = rect;
  // terrace soil
  ctx.fillStyle = p.tilled ? (p.watered ? '#5d4126' : '#7a5230') : '#8fae62';
  roundRect(x, y, w, h, 8); ctx.fill();
  if (p.tilled) {
    ctx.strokeStyle = 'rgba(0,0,0,.18)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(x + 6, y + (h / 3) * i); ctx.lineTo(x + w - 6, y + (h / 3) * i); ctx.stroke();
    }
  } else {
    // grass tufts on untilled plots
    ctx.strokeStyle = '#6d9648'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const gx = x + 12 + i * 20, gy = y + h - 12;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 9); ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 7, gy - 8); ctx.stroke();
    }
  }
  // water shimmer on rice paddies
  if (p.crop === 'rice' && p.watered && !p.withered) {
    ctx.fillStyle = 'rgba(120,190,235,.35)';
    roundRect(x + 3, y + h - 14, w - 6, 11, 5); ctx.fill();
  }
  drawCrop(p, x + w / 2, y + h / 2, w);
  // hover / cursor highlight
  const isCursor = S.cursor.r === p.r && S.cursor.c === p.c;
  const isHover = S.hover && S.hover.r === p.r && S.hover.c === p.c;
  if (isCursor || isHover) {
    ctx.strokeStyle = isCursor ? '#fff' : 'rgba(255,255,255,.55)';
    ctx.lineWidth = isCursor ? 3 : 2;
    roundRect(x - 2, y - 2, w + 4, h + 4, 10); ctx.stroke();
  }
}

function drawCrop(p, cx, cy, w) {
  if (!p.crop) return;
  const crop = CROPS[p.crop];
  const s = p.stage;
  if (p.withered) {
    ctx.strokeStyle = '#8a6b3a'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 14); ctx.lineTo(cx - 2, cy - 6);
    ctx.moveTo(cx, cy + 14); ctx.lineTo(cx + 6, cy + 2); ctx.lineTo(cx + 10, cy - 6);
    ctx.moveTo(cx, cy + 14); ctx.lineTo(cx - 8, cy + 4);
    ctx.stroke();
    return;
  }
  const scale = [0.45, 0.7, 0.9, 1.15][s];
  ctx.save();
  ctx.translate(cx, cy + 12);
  ctx.scale(scale, scale);
  if (p.crop === 'rice') {
    ctx.strokeStyle = s === 3 ? '#d9a92c' : crop.leaf;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * 6, 0); ctx.quadraticCurveTo(i * 8, -16, i * 10, -24 - Math.abs(i)); ctx.stroke();
      if (s === 3) {
        ctx.fillStyle = crop.ripe;
        ctx.beginPath(); ctx.arc(i * 10, -26 - Math.abs(i), 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (p.crop === 'cabbage') {
    ctx.fillStyle = s === 3 ? crop.ripe : crop.leaf;
    ctx.beginPath(); ctx.arc(0, -6, 6 + s * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.arc(-3, -10, 3 + s, 0, Math.PI * 2); ctx.fill();
    if (s >= 2) {
      ctx.fillStyle = crop.leaf;
      ctx.beginPath(); ctx.ellipse(-12, 2, 8, 4, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(12, 2, 8, 4, 0.5, 0, Math.PI * 2); ctx.fill();
    }
  } else { // pumpkin
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-12, -8, -18, -16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(12, -8, 18, -14); ctx.stroke();
    if (s >= 1) {
      ctx.fillStyle = crop.leaf;
      ctx.beginPath(); ctx.ellipse(-10, -10, 7, 4, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -8, 7, 4, 0.4, 0, Math.PI * 2); ctx.fill();
    }
    if (s === 3) {
      ctx.fillStyle = crop.ripe;
      ctx.beginPath(); ctx.arc(-7, 0, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(8, 1, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b45f16'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-7, 8); ctx.moveTo(8, -8); ctx.lineTo(8, 10); ctx.stroke();
    } else if (s === 2) {
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // stage pips
  if (s < 3) {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(cx - 12 + i * 12, cy - 26, 3, 0, Math.PI * 2);
      ctx.fillStyle = i < s ? '#ffd94d' : 'rgba(255,255,255,.6)';
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#ffe08a';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✓ 成熟', cx, cy - 24);
  }
}

function drawFarmer() {
  const rect = plotRect(S.cursor.r, S.cursor.c);
  const x = rect.x + rect.w / 2, y = rect.y + rect.h + 4;
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.beginPath(); ctx.ellipse(0, 2, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  // legs
  ctx.fillStyle = '#4a3b2c';
  ctx.fillRect(-8, -16, 6, 16); ctx.fillRect(2, -16, 6, 16);
  // body (apron)
  ctx.fillStyle = '#3f7ec2';
  roundRect(-11, -36, 22, 22, 6); ctx.fill();
  ctx.fillStyle = '#f2e6c9';
  ctx.fillRect(-11, -36, 22, 6);
  // arm + tool
  ctx.strokeStyle = '#e8b88a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(8, -30); ctx.lineTo(20, -18); ctx.stroke();
  ctx.save();
  ctx.translate(22, -18);
  if (S.tool === 'hoe') {
    ctx.strokeStyle = '#8a6b3a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -12); ctx.stroke();
    ctx.fillStyle = '#9aa3ab';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, -6); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
  } else if (S.tool === 'seed') {
    ctx.fillStyle = '#cfe8a8';
    ctx.beginPath(); ctx.arc(0, -4, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a5230';
    ctx.beginPath(); ctx.arc(-3, -5, 1.6, 0, Math.PI * 2); ctx.arc(3, -5, 1.6, 0, Math.PI * 2); ctx.arc(0, -1, 1.6, 0, Math.PI * 2); ctx.fill();
  } else if (S.tool === 'water') {
    ctx.fillStyle = '#5aa9d6';
    roundRect(-8, -12, 16, 12, 3); ctx.fill();
    ctx.strokeStyle = '#5aa9d6'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(16, 2); ctx.stroke();
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath(); ctx.arc(17, 6, 2, 0, Math.PI * 2); ctx.arc(20, 10, 1.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = '#c9ced4'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(2, -6, 9, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.strokeStyle = '#8a6b3a';
    ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(2, 10); ctx.stroke();
  }
  ctx.restore();
  // head + straw hat
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(0, -44, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8c33a';
  ctx.beginPath(); ctx.ellipse(0, -50, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -51, 8, Math.PI, 0); ctx.fill();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = 'rgba(20,32,22,.82)';
  roundRect(12, 10, 636, 46, 10); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('🌾 梯田山谷', 26, 40);
  ctx.font = '15px sans-serif';
  const season = seasonOf(S.day);
  ctx.fillText(`第 ${S.day} / ${LAST_DAY} 天 · ${season.name}（${((S.day - 1) % 10) + 1}/10 天）`, 170, 39);
  ctx.fillStyle = '#ffe08a';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`🪙 ${S.coins}`, 448, 40);
  ctx.fillStyle = '#cfe8a8';
  ctx.font = '14px sans-serif';
  ctx.fillText(`分数 ${score()} / 目标 ${GOAL_COINS}`, 516, 39);
  // goal progress
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  roundRect(170, 46, 200, 5, 2); ctx.fill();
  ctx.fillStyle = '#ffd94d';
  roundRect(170, 46, Math.min(200, (200 * score()) / GOAL_COINS), 5, 2); ctx.fill();
}

let clickables = [];
function button(x, y, w, h, label, active, action) {
  clickables.push({ x, y, w, h, action });
  ctx.fillStyle = active ? '#ffd94d' : 'rgba(255,255,255,.92)';
  roundRect(x, y, w, h, 8); ctx.fill();
  ctx.fillStyle = active ? '#3a2c10' : '#2c3a26';
  ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 5);
  ctx.textAlign = 'left';
}

function drawSidebar() {
  const x = 660, w = 288;
  ctx.fillStyle = 'rgba(20,32,22,.82)';
  roundRect(x, 10, w, 580, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('🧰 工具（按 1-4 切换）', x + 16, 38);
  TOOLS.forEach((t, i) => {
    const y = 50 + i * 40;
    button(x + 16, y, w - 32, 32, `${t.key} · ${t.name} — ${t.hint}`, S.tool === t.id, () => {
      S.tool = t.id; sound.unlock(); toast(`${t.name}：${t.hint}`);
    });
  });
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
  ctx.fillText('🌱 种子（点击购买，点击选种）', x + 16, 232);
  CROP_KEYS.forEach((k, i) => {
    const y = 244 + i * 40;
    const crop = CROPS[k];
    button(x + 16, y, w - 32, 32,
      `${crop.name} ×${S.seeds[k]}  · ${crop.seedPrice}金币${S.seedSel === k ? ' ●已选' : ''}`,
      S.seedSel === k && S.tool === 'seed',
      () => { S.seedSel = k; S.tool = 'seed'; buySeed(k); });
  });
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
  ctx.fillText('🧺 收成仓库', x + 16, 384);
  ctx.font = '15px sans-serif';
  CROP_KEYS.forEach((k, i) => {
    ctx.fillStyle = '#dfeeda';
    ctx.fillText(`${CROPS[k].name} ×${S.stock[k]}（${CROPS[k].sell}金币/个）`, x + 16, 408 + i * 22);
  });
  button(x + 16, 470, w - 32, 36, '💰 出售全部收成 (S)', false, sellAll);
  button(x + 16, 514, w - 32, 36, '🌅 进入下一天 (N)', false, nextDay);
  ctx.fillStyle = '#b8cbb2'; ctx.font = '13px sans-serif';
  ctx.fillText('方向键/WASD 移动 · 空格使用工具', x + 16, 566);
  ctx.fillText('Q 换种子 · M 静音 · R 重新开始', x + 16, 584);
  void w;
}

function drawBottom() {
  ctx.fillStyle = 'rgba(20,32,22,.82)';
  roundRect(36, 540, 600, 44, 10); ctx.fill();
  ctx.fillStyle = '#e8f0e2'; ctx.font = '14px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(S.msg, 50, 567);
}

function drawAmbient(dt) {
  for (const p of S.petals) {
    p.y += p.vy * dt; p.x += p.vx * dt + Math.sin(S.time * 2 + p.y * 0.05) * 8 * dt;
    if (p.y > H + 10) { p.y = -8; p.x = Math.random() * W; }
    ctx.fillStyle = p.kind === 'snow' ? 'rgba(255,255,255,.9)'
      : p.kind === 'leaf' ? 'rgba(214,138,44,.85)'
      : p.kind === 'petal' ? 'rgba(244,180,200,.8)' : 'rgba(255,255,180,.5)';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  for (const d of S.drops) {
    d.y += d.vy * dt; d.life -= dt;
    ctx.fillStyle = `rgba(120,190,235,${Math.max(0, d.life)})`;
    ctx.beginPath(); ctx.arc(d.x, d.y, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  S.drops = S.drops.filter(d => d.life > 0);
  for (const f of S.floats) {
    f.y -= 26 * dt; f.life -= dt * 0.7;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = f.color;
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }
  S.floats = S.floats.filter(f => f.life > 0);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(15,26,18,.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('🌾 梯田山谷', W / 2, 150);
  ctx.font = '22px sans-serif';
  ctx.fillStyle = '#ffe08a';
  ctx.fillText('Terrace Valley · 在四季轮换里种出丰收', W / 2, 192);
  ctx.fillStyle = '#e8f0e2'; ctx.font = '17px sans-serif';
  const lines = [
    '翻地 → 播种 → 浇水 → 收获 → 出售，40 天内赚够 300 金币！',
    '水稻爱夏天，白菜爱春秋，南瓜爱秋天；冬天会冻枯地里的作物。',
    '鼠标点地块使用工具，方向键移动农夫，N 进入下一天。',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 248 + i * 32));
  ctx.fillStyle = '#ffd94d';
  roundRect(W / 2 - 130, 370, 260, 52, 12); ctx.fill();
  ctx.fillStyle = '#3a2c10'; ctx.font = 'bold 20px sans-serif';
  ctx.fillText('▶ 开始种田（Enter）', W / 2, 403);
  clickables.push({ x: W / 2 - 130, y: 370, w: 260, h: 52, action: startGame });
  ctx.fillStyle = '#b8cbb2'; ctx.font = '14px sans-serif';
  ctx.fillText('离线运行 · 键盘 + 鼠标 · WebAudio 合成音效（M 静音）', W / 2, 462);
}

function drawOver() {
  ctx.fillStyle = 'rgba(15,26,18,.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = S.won ? '#ffd94d' : '#fff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(S.won ? '🎉 大丰收！' : '🌾 一年结束了', W / 2, 150);
  ctx.fillStyle = '#e8f0e2'; ctx.font = '20px sans-serif';
  const harvested = CROP_KEYS.reduce((s, k) => s + S.stock[k], 0);
  ctx.fillText(S.won ? `你赚到了 ${S.coins} 金币，超过了 ${GOAL_COINS} 的目标！` : `你攒了 ${S.coins} 金币，离 ${GOAL_COINS} 的目标还差 ${GOAL_COINS - S.coins}。`, W / 2, 205);
  ctx.font = '17px sans-serif';
  ctx.fillText(`最终分数 ${score()} · 仓库还剩 ${harvested} 份收成 · 40 天的梯田生涯`, W / 2, 245);
  ctx.fillStyle = '#ffd94d';
  roundRect(W / 2 - 130, 300, 260, 52, 12); ctx.fill();
  ctx.fillStyle = '#3a2c10'; ctx.font = 'bold 20px sans-serif';
  ctx.fillText('↻ 再种一年（R）', W / 2, 333);
  clickables.push({ x: W / 2 - 130, y: 300, w: 260, h: 52, action: startGame });
}

function render(dt) {
  clickables = [];
  ctx.clearRect(0, 0, W, H);
  drawSky();
  // field backdrop
  ctx.fillStyle = 'rgba(40,66,40,.35)';
  roundRect(FIELD.x - 10, FIELD.y - 10, FIELD.w + 20, FIELD.h + 20, 14); ctx.fill();
  for (const p of S.plots) drawPlot(p);
  if (S.screen === 'play') drawFarmer();
  drawHUD();
  drawSidebar();
  drawBottom();
  drawAmbient(dt);
  if (S.screen === 'title') drawTitle();
  if (S.screen === 'over') drawOver();
}

// ---------- screenshot presets (?shot=...) ----------
function applyShot(shot) {
  if (!shot) return;
  S.screen = 'play';
  if (shot === 'start') { S.screen = 'title'; return; }
  if (shot === 'field') {
    S.day = 15;
    for (const p of S.plots) {
      if (p.r < 3) { p.tilled = true; }
      if (p.r === 0) { p.crop = 'rice'; p.stage = 1; p.watered = true; }
      if (p.r === 1) { p.crop = 'cabbage'; p.stage = 1; p.watered = false; }
      if (p.r === 2 && p.c < 5) { p.crop = 'pumpkin'; p.stage = 0; p.watered = true; }
    }
    S.tool = 'water'; S.cursor = { r: 1, c: 3 };
    S.msg = '第 15 天 · 夏季。水稻长得飞快，记得每天浇水！';
  } else if (shot === 'harvest') {
    S.day = 12; S.coins = 128;
    S.stock = { rice: 4, cabbage: 2, pumpkin: 1 };
    for (const p of S.plots) {
      if (p.r === 0) { p.tilled = true; p.crop = 'rice'; p.stage = 3; }
      if (p.r === 1) { p.tilled = true; p.crop = 'cabbage'; p.stage = 3; }
      if (p.r === 2) { p.tilled = true; p.crop = 'pumpkin'; p.stage = 3; }
      if (p.r === 3 && p.c < 4) { p.tilled = true; p.crop = 'rice'; p.stage = 2; p.watered = true; }
    }
    S.tool = 'harvest'; S.cursor = { r: 1, c: 4 };
    S.floats.push({ x: 330, y: 300, text: '+1 白菜', color: '#ffe08a', life: 1 });
    S.msg = '第 12 天 · 夏季。作物成熟了！用镰刀收获，再出售换金币。';
  } else if (shot === 'season') {
    S.day = 32; S.coins = 240;
    S.stock = { rice: 6, cabbage: 5, pumpkin: 3 };
    for (const p of S.plots) {
      if (p.r < 2) { p.tilled = true; p.crop = 'rice'; p.stage = 2; p.withered = true; }
      if (p.r === 2) { p.tilled = true; p.crop = 'pumpkin'; p.stage = 3; }
      if (p.r === 3 && p.c < 3) { p.tilled = true; }
    }
    S.tool = 'hoe'; S.cursor = { r: 0, c: 2 };
    S.msg = '第 32 天 · 冬季。雪落梯田，没收的作物枯萎了——清理后等待来年。';
  } else if (shot === 'end') {
    S.day = 40; S.coins = 342;
    S.screen = 'over'; S.won = true;
  }
}

// ---------- input ----------
function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
}
canvas.addEventListener('mousemove', (e) => {
  const { x, y } = canvasPos(e);
  S.hover = null;
  for (const p of S.plots) {
    const r = plotRect(p.r, p.c);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { S.hover = { r: p.r, c: p.c }; S.cursor = { r: p.r, c: p.c }; }
  }
});
canvas.addEventListener('click', (e) => {
  sound.unlock();
  const { x, y } = canvasPos(e);
  for (const b of clickables) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.action(); return; }
  }
  if (S.screen !== 'play') return;
  if (S.hover) applyTool(S.hover.r, S.hover.c);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') { S.muted = sound.toggleMute(); toast(S.muted ? '已静音。' : '音效已开启。'); return; }
  if (e.key === 'Enter' && (S.screen === 'title' || S.screen === 'over')) { startGame(); return; }
  if (e.key === 'r' || e.key === 'R') { startGame(); return; }
  if (S.screen !== 'play') return;
  const k = e.key.toLowerCase();
  if (k === 'n') { nextDay(); return; }
  if (k === 's') { sellAll(); return; }
  if (k === 'q') {
    const i = (CROP_KEYS.indexOf(S.seedSel) + 1) % CROP_KEYS.length;
    S.seedSel = CROP_KEYS[i]; S.tool = 'seed';
    toast(`已选${CROPS[S.seedSel].name}种子。`);
    return;
  }
  const tool = TOOLS.find(t => t.key === k);
  if (tool) { S.tool = tool.id; toast(`${tool.name}：${tool.hint}`); return; }
  const move = { arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1] }[k];
  if (move) {
    S.cursor.r = Math.max(0, Math.min(ROWS - 1, S.cursor.r + move[0]));
    S.cursor.c = Math.max(0, Math.min(COLS - 1, S.cursor.c + move[1]));
    e.preventDefault();
    return;
  }
  if (e.code === 'Space') { applyTool(S.cursor.r, S.cursor.c); e.preventDefault(); }
});

// ---------- main loop ----------
const params = new URLSearchParams(location.search);
applyShot(params.get('shot'));
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  S.time += dt;
  if (Math.random() < dt * 2) spawnAmbient();
  render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
