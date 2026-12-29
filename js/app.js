(function () {
  'use strict';

  var DATA = window.QUIZ_DATA;
  if (!DATA || !DATA.bank) {
    document.body.innerHTML = '<p style="padding:40px;text-align:center;color:#eee">题库加载失败，请刷新页面</p>';
    return;
  }

  var META = DATA.meta;
  var BANK = DATA.bank;
  var TOTAL = META.testSize;
  var PER = META.perScore;
  var PREFIX = 'anquan_quiz_v1_';   // 每个展区各自存一份 → 扫不同二维码互不影响
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var DIFF_CLASS = { '易': 'easy', '中': 'mid', '难': 'hard' };
  var RING_C = 2 * Math.PI * 60;

  var $ = function (s) { return document.querySelector(s); };
  var BY_ID = {};
  Object.keys(BANK).forEach(function (z) {
    BANK[z].forEach(function (q) { BY_ID[q.id] = q; });
  });

  // 展区表（含「综合挑战」）
  var ZONES = META.zones.map(function (z) {
    return { name: z.name, slug: z.slug, count: z.count, all: false };
  });
  var ALL_ZONE = { name: META.allName, slug: META.allSlug, count: Object.keys(BY_ID).length, all: true };
  var ZONE_BY_SLUG = {};
  ZONES.forEach(function (z) { ZONE_BY_SLUG[z.slug] = z; });
  ZONE_BY_SLUG[ALL_ZONE.slug] = ALL_ZONE;

  var current = null;      // 当前答的展区
  var state = null;
  var storageOk = true;
  var advanceTimer = null;
  var toastTimer = null;
  var reviewMode = 'all';

  /* ───────── 工具 ───────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function fmtTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    return m > 0 ? (m + '分' + (s % 60) + '秒') : (s + '秒');
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 1900);
  }

  /* ───────── 存档（按展区各一份） ───────── */
  function keyOf(slug) { return PREFIX + slug; }
  function peek(slug) {
    try {
      var raw = localStorage.getItem(keyOf(slug));
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || s.v !== 1 || !Array.isArray(s.paper)) return null;
      return s;
    } catch (e) { return null; }
  }
  function load(slug) {
    var s = peek(slug);
    if (!s || s.paper.length !== TOTAL) return null;
    for (var i = 0; i < s.paper.length; i++) {
      var it = s.paper[i];
      if (!it || !BY_ID[it.id] || !Array.isArray(it.order)) return null;
    }
    if (typeof s.answers !== 'object' || s.answers === null) s.answers = {};
    if (typeof s.idx !== 'number' || s.idx < 0 || s.idx >= TOTAL) s.idx = 0;
    return s;
  }
  function save() {
    try { localStorage.setItem(keyOf(state.zone), JSON.stringify(state)); }
    catch (e) { storageOk = false; }
  }

  /* ───────── 抽题 ───────── */
  function poolOf(zone) {
    if (zone.all) {
      var all = [];
      Object.keys(BANK).forEach(function (z) { BANK[z].forEach(function (q) { all.push(q); }); });
      return all;
    }
    return BANK[zone.name] || [];
  }

  function difficultyTargets(pool) {
    var cnt = {}, total = 0;
    pool.forEach(function (q) {
      cnt[q.diff] = (cnt[q.diff] || 0) + 1; total++;
    });
    var target = {}, assigned = 0, fracs = [];
    Object.keys(cnt).forEach(function (d) {
      var raw = cnt[d] / total * TOTAL;
      var base = Math.floor(raw);
      target[d] = base; assigned += base;
      fracs.push([d, raw - base]);
    });
    fracs.sort(function (a, b) { return b[1] - a[1]; });
    for (var i = 0; assigned < TOTAL; i++, assigned++) {
      target[fracs[i % fracs.length][0]]++;
    }
    return target;
  }

  // 从候选里挑一道：优先补最缺的难度档
  function pickFrom(pool, used, targets) {
    var bestDiff = null, bestNeed = -Infinity;
    Object.keys(targets).forEach(function (d) {
      var need = targets[d] - (used[d] || 0);
      if (need <= 0) return;
      var has = false;
      for (var i = 0; i < pool.length; i++) {
        if (pool[i].diff === d) { has = true; break; }
      }
      if (!has) return;
      if (need > bestNeed) { bestNeed = need; bestDiff = d; }
    });
    var idx, i;
    if (bestDiff !== null) {
      var cand = [];
      for (i = 0; i < pool.length; i++) if (pool[i].diff === bestDiff) cand.push(i);
      idx = cand[Math.floor(Math.random() * cand.length)];
    } else {
      idx = Math.floor(Math.random() * pool.length);
    }
    return idx;
  }

  function buildPaper(zone) {
    var pool = shuffle(poolOf(zone).slice());
    var targets = difficultyTargets(pool);
    var used = {};
    Object.keys(targets).forEach(function (d) { used[d] = 0; });

    var paper = [];
    for (var k = 0; k < TOTAL && pool.length; k++) {
      var q = pool.splice(pickFrom(pool, used, targets), 1)[0];
      used[q.diff] = (used[q.diff] || 0) + 1;
      var order = q.opts.map(function (_, i) { return i; });
      if (q.type !== '判断') shuffle(order);   // 判断题保持「正确/错误」顺序
      paper.push({ id: q.id, zone: q.zone, order: order });
    }
    return paper;
  }

  /* ───────── 首页展区列表 ───────── */
  function statusInfo(slug) {
    var s = peek(slug);
    if (!s) return { cls: '', text: '' };
    if (s.submitted && s.result) return { cls: 'done', text: '已完成 · ' + (s.result.score || 0) + ' 分' };
    return { cls: 'doing', text: '继续答题' };
  }

  function renderHome() {
    var info = statusInfo(ALL_ZONE.slug);
    $('#zone-all').innerHTML =
      '<span class="zl"><span class="zn">' + esc(ALL_ZONE.name) + '</span>' +
      '<span class="zm">全部 ' + ALL_ZONE.count + ' 题 · 12 个展区一起抽</span></span>' +
      '<span class="zs ' + info.cls + '">' + (info.text || '随机 ' + TOTAL + ' 题') + '</span>';

    var html = '';
    ZONES.forEach(function (z) {
      var st = statusInfo(z.slug);
      html += '<button class="zbtn" type="button" data-slug="' + esc(z.slug) + '">' +
        '<span class="zn">' + esc(z.name) + '</span>' +
        '<span class="zm">' + z.count + ' 题 · 抽 ' + TOTAL + '</span>' +
        '<span class="zs ' + st.cls + '">' + (st.text || '未答题') + '</span></button>';
    });
    $('#zone-list').innerHTML = html;
  }

  /* ───────── 进入某个展区 ───────── */
  function openZone(zone, keepUrl) {
    current = zone;
    if (!keepUrl) {
      try { history.replaceState(null, '', '?z=' + zone.slug); } catch (e) {}
    }
    $('#z-back').setAttribute('href', './');
    $('#r-home').setAttribute('href', './');

    state = load(zone.slug);
    if (state && state.submitted && state.result) {
      showScreen('result');
      renderResult();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (state && state.paper) {
      var un = firstUnanswered();
      if (un !== -1) state.idx = un;
      showScreen('quiz');
      renderQuestion();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    $('#z-title').textContent = zone.name;
    $('#z-sub').textContent = zone.all
      ? '从 12 个展区的 ' + zone.count + ' 道题里随机抽 ' + TOTAL + ' 道，看你是不是全场最懂安全的人。'
      : '本展区题库 ' + zone.count + ' 道，随机抽 ' + TOTAL + ' 道；答完看成绩和逐题解析。';
    showScreen('zone');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function startQuiz() {
    state = {
      v: 1, zone: current.slug,
      paper: buildPaper(current), answers: {}, idx: 0,
      startedAt: Date.now(), submitted: false
    };
    save();
    showScreen('quiz');
    renderQuestion();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ───────── 答题 ───────── */
  function answerOf(index) {
    var v = state.answers[index];
    return (v === 0 || v === 1 || v === 2 || v === 3) ? v : null;
  }
  function answeredCount() {
    var n = 0;
    for (var i = 0; i < TOTAL; i++) if (answerOf(i) !== null) n++;
    return n;
  }
  function firstUnanswered() {
    for (var i = 0; i < TOTAL; i++) if (answerOf(i) === null) return i;
    return -1;
  }

  function renderQuestion() {
    var item = state.paper[state.idx];
    var q = BY_ID[item.id];

    $('#q-zone').textContent = item.zone;
    $('#q-index').textContent = state.idx + 1;
    $('#q-total').textContent = TOTAL;
    $('#q-bar').style.width = ((state.idx + 1) / TOTAL * 100).toFixed(2) + '%';

    var typeEl = $('#q-type');
    typeEl.textContent = q.type;
    typeEl.className = 'tag';

    var diffEl = $('#q-diff');
    diffEl.textContent = '难度 ' + q.diff;
    diffEl.className = 'tag diff-' + (DIFF_CLASS[q.diff] || 'mid');

    $('#q-text').textContent = q.q;

    var pickedPos = answerOf(state.idx);
    var html = '';
    for (var pos = 0; pos < item.order.length; pos++) {
      var text = q.opts[item.order[pos]];
      html += '<button type="button" class="opt' + (pickedPos === pos ? ' selected' : '') +
        '" data-pos="' + pos + '">' +
        '<span class="letter">' + LETTERS[pos] + '</span>' +
        '<span class="txt">' + esc(text) + '</span></button>';
    }
    $('#q-opts').innerHTML = html;

    // 重放入场动画
    var card = document.querySelector('.question');
    card.style.animation = 'none';
    void card.offsetWidth;
    card.style.animation = '';

    updateNav();
  }

  function updateNav() {
    $('#btn-prev').disabled = state.idx === 0;
    var last = state.idx === TOTAL - 1;
    $('#btn-next').textContent = last ? '提交试卷' : '下一题';
  }

  function onPick(pos) {
    if (!state || state.submitted) return;
    state.answers[state.idx] = pos;
    save();

    var opts = document.querySelectorAll('#q-opts .opt');
    for (var i = 0; i < opts.length; i++) {
      opts[i].classList.toggle('selected', Number(opts[i].dataset.pos) === pos);
    }

    clearTimeout(advanceTimer);
    var atLast = state.idx === TOTAL - 1;
    advanceTimer = setTimeout(function () {
      if (!state || state.submitted) return;
      if (!atLast) {
        state.idx++;
        save();
        renderQuestion();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        updateNav();
        if (firstUnanswered() === -1) openConfirm(true);
        else toast('还有 ' + (TOTAL - answeredCount()) + ' 题未作答');
      }
    }, 300);
  }

  function goPrev() {
    clearTimeout(advanceTimer);
    if (state.idx === 0) return;
    state.idx--;
    save();
    renderQuestion();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function goNext() {
    clearTimeout(advanceTimer);
    if (state.idx < TOTAL - 1) {
      state.idx++;
      save();
      renderQuestion();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (firstUnanswered() === -1) {
      openConfirm(true);
    } else {
      openConfirm(false, TOTAL - answeredCount());
    }
  }

  /* ───────── 提交确认 ───────── */
  function openConfirm(allDone, left) {
    $('#m-title').textContent = allDone ? '确认提交？' : '还有 ' + left + ' 题未作答';
    $('#m-text').textContent = allDone
      ? '提交后不能修改答案，也不能重新作答。'
      : '未作答的题目按 0 分计，提交后不能修改答案，也不能重新作答。';
    $('#modal').hidden = false;
    $('#m-ok').textContent = allDone ? '确认提交' : '仍然提交';
  }
  function closeConfirm() { $('#modal').hidden = true; }

  function submit() {
    var correct = 0;
    for (var i = 0; i < TOTAL; i++) {
      var item = state.paper[i];
      var q = BY_ID[item.id];
      var sel = answerOf(i);
      if (sel !== null && item.order[sel] === q.ans) correct++;
    }
    state.result = {
      correct: correct,
      total: TOTAL,
      score: correct * PER,
      elapsed: Date.now() - state.startedAt,
      submittedAt: Date.now()
    };
    state.submitted = true;
    save();
    closeConfirm();
    showScreen('result');
    renderResult();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ───────── 成绩页 ───────── */
  function gradeOf(score) {
    if (score >= 90) return { t: '安全小卫士', c: '#3ddc97', sub: '眼明心细，隐患逃不过你的眼睛。' };
    if (score >= 75) return { t: '安全达人', c: '#ff9a52', sub: '大部分都答对了，再补补细节就更稳。' };
    if (score >= 60) return { t: '安全新兵', c: '#ffb054', sub: '基本常识有了，回头再看看展板上的要点。' };
    return { t: '安全预备队', c: '#ff6b6b', sub: '别急，把展区再走一遍，记住要点再来挑战。' };
  }

  function renderResult() {
    var r = state.result;
    var g = gradeOf(r.score);

    $('#r-score').textContent = r.score;
    $('#r-grade').textContent = g.t;
    $('#r-grade').style.color = g.c;
    $('#r-sub').textContent = g.sub + ' 满分 ' + (TOTAL * PER) + ' 分。';
    $('#r-correct').textContent = r.correct;
    $('#r-wrong').textContent = r.total - r.correct;
    $('#r-time').textContent = fmtTime(r.elapsed);

    var ring = $('#ring-fg');
    ring.style.stroke = g.c;
    ring.style.strokeDasharray = '0 ' + RING_C;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        ring.style.strokeDasharray = (RING_C * r.score / (TOTAL * PER)).toFixed(2) + ' ' + RING_C;
      });
    });

    // 分展区：只在「综合挑战」时显示（单展区全是同一个展区，没必要）
    var zonesEl = $('#r-zones');
    if (current && current.all) {
      var zonesHtml = '';
      META.zones.forEach(function (zone) {
        var items = [];
        for (var i = 0; i < TOTAL; i++) if (state.paper[i].zone === zone.name) items.push(i);
        if (!items.length) return;
        var ok = 0;
        items.forEach(function (i) {
          var q = BY_ID[state.paper[i].id];
          var sel = answerOf(i);
          if (sel !== null && state.paper[i].order[sel] === q.ans) ok++;
        });
        var pct = ok / items.length * 100;
        var cls = ok === 0 ? 'zero' : (ok < items.length ? 'partial' : '');
        zonesHtml += '<div class="zone-row"><span class="zname">' + esc(zone.name) + '</span>' +
          '<span class="zone-bar"><i class="' + cls + '" style="width:' + (pct || 0).toFixed(0) + '%"></i></span>' +
          '<span class="znum">' + ok + '/' + items.length + '</span></div>';
      });
      zonesEl.innerHTML = zonesHtml;
      zonesEl.hidden = false;
    } else {
      zonesEl.innerHTML = '';
      zonesEl.hidden = true;
    }

    $('#r-lock').textContent = (current && current.all)
      ? '成绩已记录，综合挑战不能再次作答；各展区二维码仍可分别作答'
      : '成绩已记录，本展区不能再次作答；可以再扫其他展区的二维码';

    renderReview();
  }

  function renderReview() {
    var html = '';
    var shown = 0;
    for (var i = 0; i < TOTAL; i++) {
      var item = state.paper[i];
      var q = BY_ID[item.id];
      var sel = answerOf(i);
      var correctPos = item.order.indexOf(q.ans);
      var isOk = sel !== null && sel === correctPos;
      if (reviewMode === 'wrong' && isOk) continue;
      shown++;

      var mine = sel === null ? '未作答' : q.opts[item.order[sel]];
      var right = q.opts[q.ans];

      html += '<div class="rv ' + (isOk ? 'ok' : 'bad') + '">' +
        '<div class="rv-top"><span class="rv-no">' + (i + 1) + '</span>' +
        '<span>' + esc(item.zone) + ' · ' + esc(q.type) + '</span>' +
        '<span class="rv-mark">' + (isOk ? '✓ 答对' : '✗ 答错') + '</span></div>' +
        '<p class="rv-q">' + esc(q.q) + '</p>' +
        '<p class="rv-line mine' + (isOk ? '' : ' bad') + '">你的答案：<b>' + esc(mine) + '</b></p>' +
        (isOk ? '' : '<p class="rv-line ans">正确答案：<b>' + esc(right) + '</b></p>') +
        (q.exp ? '<p class="rv-exp">' + esc(q.exp) + '</p>' : '') +
        (q.point ? '<p class="rv-point">展项 · ' + esc(q.point) + '</p>' : '') +
        '</div>';
    }
    if (!shown) {
      html = '<div class="empty">全部答对，没有错题 🎉</div>';
    }
    $('#r-review').innerHTML = html;
  }

  /* ───────── 屏幕切换 ───────── */
  function showScreen(name) {
    ['home', 'zone', 'quiz', 'result'].forEach(function (n) {
      $('#screen-' + n).hidden = (n !== name);
    });
  }

  /* ───────── 暖色微粒背景 ───────── */
  function initStars() {
    var c = $('#stars');
    var ctx = c.getContext('2d');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0, h = 0, dots = [];

    function resize() {
      w = c.width = Math.floor(window.innerWidth * dpr);
      h = c.height = Math.floor(window.innerHeight * dpr);
      c.style.width = window.innerWidth + 'px';
      c.style.height = window.innerHeight + 'px';
      var n = Math.min(120, Math.max(40, Math.round(window.innerWidth * window.innerHeight / 14000)));
      dots = [];
      for (var i = 0; i < n; i++) {
        dots.push({
          x: Math.random() * w, y: Math.random() * h,
          r: (Math.random() * 1.3 + 0.4) * dpr,
          a: Math.random() * 0.35 + 0.10,
          sp: Math.random() * 0.6 + 0.25,
          ph: Math.random() * Math.PI * 2,
          vy: -(Math.random() * 0.16 + 0.05) * dpr
        });
      }
      draw(0);
    }
    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < dots.length; i++) {
        var s = dots[i];
        var al = reduce ? s.a : s.a * (0.6 + 0.4 * Math.sin(t / 1000 * s.sp + s.ph));
        if (!reduce) {
          s.y += s.vy;
          if (s.y < -4) s.y = h + 4;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 6.2832);
        ctx.fillStyle = 'rgba(255,206,164,' + al.toFixed(3) + ')';
        ctx.fill();
      }
    }
    function loop(t) {
      draw(t);
      if (!reduce) requestAnimationFrame(loop);
    }
    resize();
    window.addEventListener('resize', resize);
    if (!reduce) requestAnimationFrame(loop);
  }

  /* ───────── 事件绑定 ───────── */
  function bind() {
    $('#btn-start').addEventListener('click', startQuiz);
    $('#btn-prev').addEventListener('click', goPrev);
    $('#btn-next').addEventListener('click', goNext);
    $('#m-cancel').addEventListener('click', closeConfirm);
    $('#m-ok').addEventListener('click', submit);

    // 首页选展区
    $('#screen-home').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.zbtn') : null;
      if (!btn) return;
      var slug = btn.id === 'zone-all' ? ALL_ZONE.slug : btn.dataset.slug;
      if (ZONE_BY_SLUG[slug]) openZone(ZONE_BY_SLUG[slug], false);
    });

    $('#q-opts').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.opt') : null;
      if (!btn) return;
      onPick(Number(btn.dataset.pos));
    });

    $('#r-tabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      reviewMode = b.dataset.mode;
      Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) {
        x.classList.toggle('on', x === b);
      });
      renderReview();
    });

    document.addEventListener('keydown', function (e) {
      if (!$('#modal').hidden) {
        if (e.key === 'Escape') closeConfirm();
        if (e.key === 'Enter') submit();
        return;
      }
      if ($('#screen-quiz').hidden) return;
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4) {
        var btn = document.querySelector('#q-opts .opt[data-pos="' + (n - 1) + '"]');
        if (btn) onPick(n - 1);
      } else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'Enter') goNext();
    });
  }

  /* ───────── 启动 ───────── */
  function boot() {
    var zParam = /[?&]z=([a-z0-9]+)/i.exec(location.search);
    var zone = zParam ? ZONE_BY_SLUG[zParam[1].toLowerCase()] : null;

    // 工作人员重置：?reset=1 清当前展区；不带 z 时清空全部展区记录
    if (/[?&]reset=1/.test(location.search)) {
      try {
        if (zone) localStorage.removeItem(keyOf(zone.slug));
        else {
          ZONES.concat([ALL_ZONE]).forEach(function (z) { localStorage.removeItem(keyOf(z.slug)); });
        }
      } catch (e) {}
    }

    initStars();
    bind();

    if (zone) {
      openZone(zone, true);
    } else {
      renderHome();
      showScreen('home');
    }
  }

  boot();
})();
