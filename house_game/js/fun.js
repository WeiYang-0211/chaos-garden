// Small "for fun" features layered over the scene: a discovery album, fortune slips,
// a breathing guide and snapshots. All of them are DOM overlays wired up from main.js.
import { smooth } from './util.js';

const $ = (id) => document.getElementById(id);
const FOUND_KEY = 'zen-garden:found';
const SAND_ENTRY = ['白砂', '轻点投石，切换耙砂后拖动绘纹'];
const CLUES = {
  '白砂': '试着朝砂海里投一粒石子',
  '蓬莱山 · 三尊石': '僧人绕行的那座大岛', '龟岛': '大岛对面，也有一片绿苔',
  '鹤岛': '离木廊最近的小岛', '独立石': '靠近月洞门的一块孤石',
  '月洞门': '后墙上那一轮圆月', '五重塔': '飞檐下，风来铃响',
  '枝垂樱': '春日，风吹落一树粉雪', '枫树': '秋天去门边找一抹红',
  '庭松': '枝叶被修剪成一层层云', '竹林': '墙外青竿，闻风而动',
  '石灯笼': '入夜后，寻路旁的一点暖光', '鹿威し · 蹲踞': '沿木廊往塔那一侧，听竹筒敲石',
  '青龙': '抬头，谁在庭院上空盘旋？', '龙珠': '青龙追逐的那一点光',
  '耙砂僧': '砂上缓行，头戴斗笠', '茶人': '木廊上，有人为你沏茶',
  '游人 · 樱': '石径上撑红伞的客人', '游人 · 雪': '石径上撑蓝伞的客人',
  '屋顶猫': '樱树一侧的墙头，听见喵声了吗？', '蝴蝶': '春秋白昼，在砂上寻一双彩翼',
};

function loadFound() {
  try { return new Set(JSON.parse(localStorage.getItem(FOUND_KEY)) ?? []); } catch { return new Set(); }
}
function saveFound(found) {
  try { localStorage.setItem(FOUND_KEY, JSON.stringify([...found])); } catch { /* storage blocked: keep it for this session only */ }
}

// 图鉴: every clickable thing in the garden (plus the sand) is an entry, keyed by display name.
export function createAlbum(ctx) {
  const found = loadFound();
  const entries = new Map([SAND_ENTRY]);
  for (const o of ctx.interactives) {
    const { name, hint } = o.userData.interactive;
    if (!entries.has(name)) entries.set(name, hint);
  }
  const total = entries.size;
  const count = () => [...entries.keys()].filter((n) => found.has(n)).length;
  const btn = $('btn-album'), list = $('album-list'), root = $('album');
  function progress() {
    const n = count();
    $('album-badge').textContent = n === total ? '齐' : `${n}/${total}`;
    btn.title = `查看图鉴，已收录 ${n} / ${total} (C)`;
    $('album-count').textContent = `${n} / ${total}`;
    $('album-bar').style.width = `${(n / total) * 100}%`;
    if (n === total) $('album-note').textContent = '一庭风物，皆已入册';
  }
  function open() {
    list.replaceChildren(...[...entries].map(([name, hint], i) => {
      const got = found.has(name);
      const li = document.createElement('li');
      li.classList.toggle('got', got);
      li.dataset.no = String(i + 1).padStart(2, '0');
      const b = document.createElement('b');
      b.textContent = got ? name : '未寻访';
      const clue = document.createElement('small');
      clue.textContent = got ? hint : CLUES[name] || hint;
      li.append(b, clue);
      return li;
    }));
    root.showModal();
  }
  function discover(name) {
    if (!entries.has(name) || found.has(name)) return;
    found.add(name);
    saveFound(found);
    progress();
    btn.classList.remove('pulse'); void btn.offsetWidth; btn.classList.add('pulse');
    ctx.toast(count() === total ? '图鉴集齐 · 一庭风物皆入册' : `图鉴新收录 · ${name}`);
  }
  progress();
  return { discover, open };
}

// 禅签: a vertical paper slip with a random verse, reshuffled on each draw.
const FORTUNES = [
  ['大吉', '一期一会此刻即是全部', '静坐 赏花', '急于求成'],
  ['大吉', '砂纹随心风过即平', '耙砂 散步', '执着于形'],
  ['大吉', '龙吟九霄珠在掌中', '追珠 欢笑', '独自忧愁'],
  ['中吉', '枯山无水水在心中', '观石 品茶', '强求结果'],
  ['中吉', '落花有意流水无情', '放下 远行', '回望太久'],
  ['中吉', '一滴落水满池涟漪', '投石 许愿', '多虑'],
  ['小吉', '慢一步看见的更多', '漫步 读书', '赶路'],
  ['小吉', '石不言自有其重', '摆石 守约', '轻许诺言'],
  ['小吉', '猫在墙头观天下事', '晒太阳 发呆', '熬夜'],
  ['吉', '松树千年不争一春', '修剪 养花', '比较'],
  ['吉', '耙过的砂留给下一个人', '分享 留痕', '独占'],
  ['末吉', '不急于成且待花开', '等待 写字', '预支将来'],
];
const SEASON_NOTE = {
  spring: '樱开时宜赏花',
  summer: '雨声里宜静听',
  autumn: '红叶正当时',
  winter: '雪压枝头慢慢走',
};
const LEVEL_CLASS = { 大吉: '', 中吉: 'mid', 小吉: 'soft', 吉: 'soft', 末吉: 'soft' };

export function createFortune(ctx) {
  const root = $('fortune'), slip = $('fortune-slip');
  let last = -1;
  function draw() {
    let i;
    do { i = Math.floor(Math.random() * FORTUNES.length); } while (i === last && FORTUNES.length > 1);
    last = i;
    const [level, verse, yi, ji] = FORTUNES[i];
    $('fortune-level').textContent = level;
    $('fortune-level').className = `slip-level ${LEVEL_CLASS[level]}`;
    $('fortune-verse').textContent = verse;
    $('fortune-yi').textContent = `宜 ${yi}\n忌 ${ji}`;
    $('fortune-note').textContent = SEASON_NOTE[ctx.season.id];
    slip.classList.remove('again'); void slip.offsetWidth; slip.classList.add('again');
    if (!root.open) root.showModal();
    ctx.sfx.chime();
  }
  $('fortune-again').addEventListener('click', draw);
  return { draw };
}

// Use elapsed seconds, not the (capped) physics step; pause in background tabs.
const BREATH_NAMES = ['吸气', '停留', '呼气', '停留'];
const BREATH_TONES = [392, 330, 294, 262];
export function createBreath(ctx) {
  const root = $('breath'), ring = $('breath-ring'), label = $('breath-label');
  const seconds = $('breath-seconds');
  let t = 0, phase = -1;
  function open() {
    t = 0; phase = -1;
    root.showModal();
    update(0);
  }
  function update(dt) {
    if (!root.open) return;
    t = (t + dt) % 16;
    const p = Math.floor(t / 4);
    const k = smooth((t % 4) / 4);
    const s = p === 0 ? k : p === 1 ? 1 : p === 2 ? 1 - k : 0;
    ring.style.transform = ctx.reducedMotion ? 'none' : `scale(${(0.62 + 0.38 * s).toFixed(3)})`;
    const remaining = String(4 - Math.floor(t % 4));
    if (seconds.textContent !== remaining) seconds.textContent = remaining;
    if (p !== phase) {
      phase = p;
      label.textContent = BREATH_NAMES[p];
      ctx.sfx.tone(BREATH_TONES[p], 1.2, { gain: 0.035, attack: 0.3 });
    }
  }
  return { open, update };
}

// 拍照: must be called right after renderer.render() in the same frame, while the drawing
// buffer still holds the picture. Saves the canvas only; overlays are DOM and not included.
export function savePhoto(ctx, canvas) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const name = `zen-garden-${ctx.season.id}-${stamp}.png`;
  canvas.toBlob(blob => {
    if (!blob) { ctx.toast('未能生成照片，请重试'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    ctx.toast('已生成庭院照片');
  }, 'image/png');
  const sh = $('shutter');
  sh.classList.remove('go'); void sh.offsetWidth; sh.classList.add('go');
  ctx.sfx.noise(0.06, { gain: 0.3, freq: 3500, q: 0.6, type: 'highpass' });
}
