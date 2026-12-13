/* ============ screens ============ */
'use strict';

const IMG = (k) => (window.PW_ASSETS && window.PW_ASSETS[k]) || '';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const won = (n) => '₩' + Number(n || 0).toLocaleString('ko-KR');

function dots(v, n) {
  n = n || 5;
  let s = '';
  for (let i = 0; i < n; i++) s += (i < v ? '●' : '○');
  return s;
}
function stageName(w) { return WSTAGE[wetStage(w)].name; }
function stageCol(w) { return WSTAGE[wetStage(w)].col; }

/* weather strip: this lap + the next few, with the drying/rain forecast */
function radarCells(W, fromLap, laps, lapT, n, opts) {
  opts = opts || {};
  if (W.rainStart == null && (W.wet || 0) < 0.02) return '';
  const fc = forecastWet(W, fromLap, lapT, n);
  let html = '';
  fc.forEach(f => {
    if (f.lap > laps) { html += `<div class="rdC off"><b>—</b><i></i></div>`; return; }
    const st = wetStage(f.wet);
    const now = f.lap === fromLap;
    html += `<div class="rdC s${st} ${now ? 'now' : ''} ${f.raining ? 'rain' : ''}" title="L${f.lap} ${stageName(f.wet)}">
      <b>${f.lap}</b>
      <span class="rdBar"><i style="height:${Math.round(clamp(f.wet, 0, 1) * 100)}%;background:${WSTAGE[st].col}"></i></span>
    </div>`;
  });
  return html;
}
function radarNote(W, fromLap) {
  if (W.rainStart != null && !W.raining && !W.stopped && fromLap < W.rainStart) {
    const d = W.rainStart - fromLap;
    return '비 ' + d + '랩 뒤';
  }
  if (W.raining) {
    const left = W.rainEnd != null ? Math.max(0, W.rainEnd - fromLap) : 99;
    return '비 내리는 중 · ' + (left ? left + '랩 뒤 그침' : '곧 그침');
  }
  if (W.wet >= 0.24) return '노면 젖음 · 마르는 중';
  if (W.wet >= 0.09) return '노면 습함 · 마르는 중';
  if (W.wet >= 0.02) return '거의 마름';
  return W.type === 'cloud' ? '흐림 · 건조' : '건조';
}

const UI = {
  stage: null,
  init() {
    this.stage = document.getElementById('stage');
    this.stage.addEventListener('click', (e) => this.onClick(e));
    window.addEventListener('resize', () => this.resize());
  },
  resize() {
    if (APP.screen === 'race') RACEUI.layout();
  },
  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    AUD.init(); AUD.resume();
    const act = b.dataset.act;
    const id = b.dataset.id;
    const key = b.dataset.key, val = b.dataset.val;
    switch (act) {
      case 'new': AUD.play('tap'); APP.seedPick = Math.floor(Math.random() * 1e9); this.screenSeason(); break;
      case 'cont': AUD.play('tap'); this.screenSetup(); break;
      case 'garage': AUD.play('tap'); this.screenGarage(); break;
      case 'hall': AUD.play('tap'); this.screenHall(); break;
      case 'codex': AUD.play('tap'); this.screenCodex(); break;
      case 'gp': AUD.play('tap'); this.screenGP(); break;
      case 'gp-go': this.startGPScreen(); break;
      case 'gp-again': AUD.play('tap'); this.screenGP(); break;
      case 'title': AUD.play('back'); APP.gpMode = false; this.screenTitle(); break;
      case 'pick-chassis': APP.pickChassis = id; AUD.play('tap'); this.refreshSeason(); break;
      case 'pick-driver': APP.pickDriver = id; AUD.play('tap'); this.refreshSeason(); break;
      case 'season-go': this.startSeason(); break;
      case 'opt': this.setOpt(key, val); break;
      case 'fix-fuel': this.fixFuel(); break;
      case 'mount': if (swapPart(b.dataset.slot, id)) { AUD.play('tap'); APP.setup = APP.setup; this.screenSetup(); } break;
      case 'race-start': this.startRaceScreen(); break;
      case 'speed': APP.speedMul = Number(val); AUD.play('tap'); RACEUI.sync(APP.race); break;
      case 'pause': APP.paused = !APP.paused; AUD.play('tap'); RACEUI.sync(APP.race); break;
      case 'quit-race': this.confirmQuit(); break;
      case 'call-pit': if (callPit()) RACEUI.sync(APP.race); break;
      case 'call-push': if (callMode('attack')) RACEUI.sync(APP.race); break;
      case 'call-save': if (callMode('save')) RACEUI.sync(APP.race); break;
      case 'call-boost': if (callBoost()) RACEUI.sync(APP.race); break;
      case 'call-start': if (tapStart(APP.race)) RACEUI.sync(APP.race); break;
      case 'call-pitout': if (callPitOut()) RACEUI.sync(APP.race); break;
      case 'part': this.takePart(id); break;
      case 'skip-part': AUD.play('tap'); this.afterReward(); break;
      case 'next-race': AUD.play('tap'); this.nextAfterResult(); break;
      case 'sign-driver': if (signDriver(id)) { this.renderResult(APP.pending); } else AUD.play('back'); break;
      case 'sign-sponsor': if (signSponsor(id)) { this.renderResult(APP.pending); } else AUD.play('back'); break;
      case 'quit-sponsor': if (quitSponsor()) { this.renderResult(APP.pending); } else AUD.play('back'); break;
      case 'buy': this.buy(id); break;
      case 'end-next': AUD.play('tap'); APP.run = null; saveRun(); this.screenSeason(); break;
      case 'end-title': AUD.play('back'); APP.run = null; saveRun(); this.screenTitle(); break;
      case 'codex-tab': this.codexTab = id; AUD.play('tap'); this.screenCodex(); break;
      case 'mute': AUD.setMuted(!AUD.muted); AUD.play('tap'); this.screenTitle(); break;
    }
  },

  mount(html) {
    this.stage.innerHTML = html;
  },
  setBg(node, key) {
    if (!node) return;
    node.style.backgroundImage = "url('" + IMG(key) + "')";
  },

  /* ---------- title ---------- */
  screenTitle() {
    APP.screen = 'title'; APP.race = null;
    AUD.bgm('menu');
    const run = loadRun();
    APP.run = run;
    APP.gpMode = false;
    const M = APP.meta;
    const gp = gpToday();
    const gb = gpBest(gp.key);
    const stats = M.races ? `${M.races}레이스 · 우승 ${M.wins} · 시즌 ${M.seasons}` : '첫 시즌을 기다리는 중';
    this.mount(`
      <section class="screen title" id="titleScr">
        <div class="tTop">
          <div class="tKick">GRAND PRIX MANAGEMENT · 1958</div>
          <h1 class="tTitle">PIT<br>WALL</h1>
          <div class="tKo">피트 월</div>
        </div>
        <div class="tArtWrap">
          <img class="tArtImg" src="${IMG('title')}" alt="">
          <div class="tTag">당신은 운전하지 않는다.<br>결정하고, 지켜본다.</div>
        </div>
        <div class="tBot">
          ${run ? `<button class="btn red" data-act="cont">이어서 · R${run.round + 1} ${esc(trackById(run.tracks[run.round]).name)}</button>` : ''}
          <button class="btn ${run ? 'ghost' : 'red'}" data-act="new">새 시즌 시작</button>
          <button class="btn ghost gpBtn" data-act="gp">오늘의 그랑프리<small>${esc(gp.track.name)} · ${gb && gb.best ? '기록 ' + fmtTime(gb.best) : '첫 도전'}</small></button>
          <div class="tRow">
            <button class="btn mini ghost" data-act="garage">차고 · ★${M.trophies}</button>
            <button class="btn mini ghost" data-act="hall">기록실</button>
            <button class="btn mini ghost" data-act="codex">도감</button>
            <button class="btn mini ghost icon" data-act="mute">${AUD.muted ? '소리 끔' : '소리 켬'}</button>
          </div>
          <div class="tStat">${esc(stats)}</div>
        </div>
      </section>`);
  },

  /* ---------- 새 시즌: 차체 + 드라이버 ---------- */
  screenSeason() {
    APP.screen = 'season';
    if (!APP.pickChassis) APP.pickChassis = 'cigar';
    if (!APP.pickDriver) APP.pickDriver = 'han';
    AUD.bgm('menu');
    this.refreshSeason();
  },
  refreshSeason() {
    const M = APP.meta;
    const chCards = CHASSIS.map(c => {
      const on = APP.pickChassis === c.id;
      const lock = !M.chassis[c.id];
      return `<button class="chCard ${on ? 'on' : ''} ${lock ? 'locked' : ''}" data-act="${lock ? '' : 'pick-chassis'}" data-id="${c.id}">
        <div class="chPic"><img src="${IMG(c.img)}" alt=""></div>
        <div class="chMeta">
          <div class="chName">${esc(c.name)}<span>${esc(c.sub)}</span></div>
          <div class="chBars">
            <span>속도<b><i style="width:${c.power}%"></i></b></span>
            <span>코너<b><i style="width:${c.aero}%"></i></b></span>
            <span>내구<b><i style="width:${c.chassis}%"></i></b></span>
          </div>
          <div class="chTrait">${esc(c.trait)}</div>
        </div>
        ${lock ? `<div class="lockTag">★ ${c.unlock}</div>` : ''}
      </button>`;
    }).join('');
    const dCards = DRIVERS.map(d => {
      const on = APP.pickDriver === d.id;
      const lock = !M.drivers[d.id];
      return `<button class="dCard ${on ? 'on' : ''} ${lock ? 'locked' : ''}" data-act="${lock ? '' : 'pick-driver'}" data-id="${d.id}">
        <img class="face" src="${IMG(d.img)}" alt="">
        <div class="dName">${esc(d.name)}</div>
        <div class="dTrait">${esc(d.trait)}</div>
        <div class="dNums">${d.pace}<i>속도</i></div>
        ${lock ? `<div class="lockTag">★ ${d.unlock}</div>` : ''}
      </button>`;
    }).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">새 시즌<small>8레이스 · 계약선을 넘어야 합니다</small></div>
          <div class="chip">★ ${M.trophies}</div>
        </header>
        <div class="scroller">
          <h2 class="sec">차체</h2>
          <div class="chList">${chCards}</div>
          <h2 class="sec">드라이버</h2>
          <div class="dGrid">${dCards}</div>
        </div>
        <div class="foot">
          <button class="btn red big" data-act="season-go">시즌 개막</button>
        </div>
      </section>`);
    APP.screen = 'season';
  },
  startSeason() {
    const M = APP.meta;
    if (!M.chassis[APP.pickChassis] || !M.drivers[APP.pickDriver]) { AUD.play('back'); return; }
    AUD.play('ok');
    M.seasons++;
    saveMeta();
    newSeason({ seed: APP.seedPick || Math.floor(Math.random() * 1e9), chassis: APP.pickChassis, driver: APP.pickDriver, season: M.seasons });
    APP.setup = null;
    this.screenSetup();
  },

  /* ---------- 프리 레이스: 예고 + 세팅 ---------- */
  screenSetup() {
    const run = APP.run;
    if (!run) { this.screenTitle(); return; }
    APP.screen = 'setup';
    APP.gpMode = false;
    AUD.bgm('menu');
    const track = trackById(run.tracks[run.round]);
    const T = buildTrack(track);
    const laps = lapsFor(track);
    if (!APP.setup) {
      APP.setup = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one', pitSet: 1 };
    }
    const st = APP.setup;
    if (st.pit === 'zero' && !zeroPitAllowed(run)) st.pit = 'one';
    const wx = previewWeather(run, track, laps);
    /* v1.8: the surface heat and the wind the race will be run in */
    const cn = wx.cond || condFor((run.seed + run.round * 7919 + run.season * 131) >>> 0, track);
    const cnWear = Math.round((cn.wearMul - 1) * 100);
    const cnArrow = cn.wind === 'head' ? '⇠' : cn.wind === 'tail' ? '⇢' : cn.wind === 'cross' ? '⇅' : '·';
    const tgt = targetFor(run);
    const grace = cutGraceLeft(run);
    /* v2.0: the name this season is measured against */
    const rv = seasonRival(run);
    const rvLine = rv
      ? (rv.preseason
        ? `시즌 라이벌 <b>${esc(rv.name)}</b> · 개막전 — 필드에서 가장 강한 상대`
        : `시즌 라이벌 <b>${esc(rv.name)}</b> · ${rv.gap ? rv.gap + '점 ' + (rv.chasing ? '뒤' : '앞') : '동점'} (P${rv.pos})${rv.chasing ? ' — 추격당하는 중' : ' — 이번 레이스에서 앞서면'}`)
      : '';
    const rows = [
      ['engine', '엔진'], ['tyre', '타이어'], ['aero', '에어로'], ['fuel', '연료'], ['pit', '피트']
    ].map(([k, label]) => {
      const zeroRoutes = zeroPitRoutes(run);
      const opts = SETUP_DEF[k].map(v => {
        const on = st[k] === v;
        const L = SETUP_LABEL[k][v];
        const lock = (k === 'pit' && v === 'zero' && !zeroRoutes.length);
        const sub = (k === 'pit' && v === 'zero')
          ? (lock ? '부품 필요 — 내마모 타이어 · 저마모 에어로 · 연료 탱크' : '피트 없이 · ' + zeroRoutes[0])
          : L[1];
        return `<button class="opt ${on ? 'on' : ''} ${lock ? 'off' : ''}" data-act="" data-key="${k}" data-val="${v}"
          ${lock ? '' : `onclick="UI.setOpt('${k}','${v}')"`}><b>${lock ? '잠금' : L[0]}</b><i>${sub}</i></button>`;
      }).join('');
      return `<div class="sRow"><div class="sLabel">${label}</div><div class="sOpts c${SETUP_DEF[k].length}">${opts}</div></div>`;
    }).join('');
    const pred = predictedGrid(run, track, st);
    const fp = fuelPlan(st, laps);
    /* what the crew will actually do at the start, so the line never promises
       a fix the race does not make */
    const fx = safeSetup(st);
    const fixText = fx.fuel !== st.fuel
      ? `${SETUP_LABEL.fuel[fx.fuel][0]} 연료로 채워 출발`
      : (fx.pit !== st.pit ? '2정지로 맞춰 출발' : '연비 주행으로 완주');
    const fuelLine = fp.ok
      ? `연료 ${SETUP_LABEL.fuel[st.fuel][0]} ${fp.load.toFixed(2)} · ${fp.stints === 3 ? '피트마다 보급 · ' : ''}${Math.round(fp.frac * 100)}% 주행 가능`
      : `연료 부족 — ${SETUP_LABEL.fuel[st.fuel][0]} ${fp.load.toFixed(2)}로는 ${Math.max(1, Math.floor(fp.lapsRange))}랩째 바닥 · ${fixText}`;
    const fuelBad = !fp.ok;
    const straight = Math.round(T.straightFrac * 5);
    const cornerNeed = 5 - straight;
    const wearNeed = clamp(Math.round(track.wear * 3.4), 1, 5);
    const ovNeed = clamp(Math.round(track.overtake * 3.2), 1, 5);
    const rainChance = track.rain;
    const dr = driverById(run.driver);
    const spSt = sponsorState(run);
    const sp = spSt ? spSt.sp : null;
    const gar = ['engine', 'tyre', 'aero', 'chassis'].map(slot => {
      const own = ownedParts(run).filter(p => p.slot === slot);
      const cur = mountedPart(run, slot);
      const badge = (p) => {
        const m = p.mod || {};
        if (slot === 'tyre' && (m.wear || 0) <= -0.1) return '<em class="garTag">무피트</em>';
        if (slot === 'aero' && (m.wear || 0) <= -0.1) return '<em class="garTag">무피트</em>';
        if (slot === 'chassis' && (m.fuel || 0) <= -0.08) return '<em class="garTag">무피트</em>';
        return '';
      };
      return `<div class="garRow">
        <div class="garName">${slotName(slot)}</div>
        <div class="garOpts">${own.map(p => `<button class="garOpt ${cur && cur.id === p.id ? 'on' : ''}" data-act="mount" data-slot="${slot}" data-id="${p.id}">
          <b>${esc(p.name)}${badge(p)}</b><i>${modText(p.mod)}</i></button>`).join('') || '<span class="dim small">보유 없음</span>'}</div>
      </div>`;
    }).join('');
    /* ---- v1.7: what the mounted combination currently pays ---- */
    const synFx = synergyEffects(run.parts.map(partById).filter(Boolean));
    const synIds = synFx.list.map(s => s.id);
    const synRows = SYNERGIES.map(s => `<div class="synRow ${synIds.includes(s.id) ? 'on' : ''}">
      <b>${esc(s.name)}</b><i>${esc(synIds.includes(s.id) ? s.desc : s.need)}</i></div>`).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">R${run.round + 1} / 8<small>시즌 ${run.season} · ${run.points}점 · 계약선 ${CUT[Math.min(run.round + 1, 7)]} · ${won(run.money)}</small></div>
          <div class="chip">★ ${APP.meta.trophies}</div>
        </header>
        <div class="scroller">
          <div class="poster" id="poster">
            <div class="posterBg" id="posterBg"></div>
            <div class="posterInner">
              <div class="pNum">R${run.round + 1}</div>
              <div class="pName">${esc(track.name)}</div>
              <canvas class="minimap" id="miniCv"></canvas>
              <div class="pMeta"><span>${(track.len / 1000).toFixed(1)} km</span><span>${laps}랩</span><span class="${rainChance >= 30 ? 'warn' : ''}">비 ${rainChance}%</span></div>
            </div>
          </div>
          <p class="blurb">${esc(track.blurb)}</p>
          <div class="need">
            <span>직선 <b>${dots(straight)}</b></span>
            <span>코너 <b>${dots(cornerNeed)}</b></span>
            <span>마모 <b>${dots(wearNeed)}</b></span>
            <span>추월 <b>${dots(ovNeed)}</b></span>
          </div>
          <div class="goalBox ${tgt.met ? 'ok' : (grace ? 'warn' : '')}">
            <div class="gBig">${tgt.met ? '계약선 확보' : tgt.impossible ? '계약선까지 ' + tgt.need + '점 · 사실상 불가능' : `이번 레이스 목표 <b>P${tgt.minPos}</b> 이상`}</div>
            <div class="gSmall">계약선 ${CUT[Math.min(run.round + 1, 7)]}점 · 현재 ${run.points}점 · ${tgt.met ? '이미 넘었습니다 — 더 벌어두세요' : tgt.need + '점 필요'}
              ${!tgt.met && grace ? `<br>남은 유예 ${grace}레이스 — 미달이면 상금 40% 삭감` : (!tgt.met ? `<br>미달이면 경고 ${(run.strikes || 0) + 1}회${(run.strikes || 0) >= 1 ? ' · 계약 종료' : ''}` : '')}</div>
            ${sp ? `<div class="gSpon">스폰서 ${esc(sp.name)} · ${esc(sp.line)} · ${run.sponsorLeft || 1}레이스 남음 · 성공 ${run.sponsorHits || 0}회 → +${won(sp.bonus)}</div>` : ''}
            ${rvLine ? `<div class="gRival">${rvLine}</div>` : ''}
            ${run.adapt && run.adapt.left > 0 ? `<div class="gAdapt">새 드라이버 적응 ${run.adapt.left}레이스 남음 — 페이스 −3%</div>` : ''}
          </div>
          <div class="wxStrip">
            <div class="wxHead"><b>${stageName(wx.wetNow)}</b><span>${radarNote(wx, 0)}</span></div>
            <div class="radar">${radarCells(wx, 0, laps, wx.lapT, 7)}</div>
            <div class="wxSub">${wx.rainStart != null ? `레이스 중 비 · ${wx.rainStart}랩경 시작 → ${wx.rainEnd}랩경 그침 → 노면 마름` : (wx.type === 'cloud' ? '흐림 — 비는 없습니다' : '맑음 — 비 예보 없음')}</div>
          </div>
          <div class="condStrip">
            <div class="condHead"><b>오늘의 노면</b><span>비가 와도 이 변수는 그대로 걸립니다</span></div>
            <div class="condRow">
              <span class="condTag">노면</span><b>${cn.surf}℃</b><i>${condTempWord(cn.surf)}</i>
              <em>타이어 마모 ${cnWear >= 0 ? '+' : '−'}${Math.abs(cnWear)}%</em>
            </div>
            <div class="condRow">
              <span class="condTag">바람</span><b>${cnArrow} ${WIND[cn.wind].name}${cn.kph ? ' ' + cn.kph + 'km/h' : ''}</b><i>${WIND[cn.wind].desc}</i>
            </div>
            <div class="condAdv">${condAdvice(cn)}</div>
          </div>
          <h2 class="sec">차고 <small>${esc(dr.name)} · ${won(run.money)} · 장착한 부품이 세팅 상한을 정합니다</small></h2>
          <div class="garage">${gar}</div>
          <div class="synList">
            <div class="synHead">부품 시너지 <b>${synIds.length}/${SYNERGIES.length}</b><span>서로 다른 두 칸을 맞추면 붙습니다</span></div>
            ${synRows}
          </div>
          <h2 class="sec">세팅 <small>레이스는 알아서 달립니다</small></h2>
          <div class="setup">${rows}</div>
          ${(st.fuel === 'light' && st.pit !== 'two') ? `<p class="fuelWarn">가벼운 연료는 피트마다 보급하는 <b>2정지</b>에서만 끝까지 갑니다 — 이대로 시작하면 <b>2정지로 맞춰 출발</b>합니다. <button class="fwBtn" data-act="fix-fuel">2정지로 맞추기</button></p>` : ''}
          ${(st.fuel !== 'light' && !fp.ok) ? `<p class="fuelWarn">보급이 없는 계획에는 ${SETUP_LABEL.fuel[st.fuel][0]} 연료가 모자랍니다 — 이대로 시작하면 <b>${SETUP_LABEL.fuel[safeSetup(st).fuel][0]} 연료</b>로 채워 출발합니다.</p>` : ''}
          <div class="predict">
            <div class="pBig">페이스 <b>P${pred.pos}</b></div>
            <div class="pSmall">예상 랩 ${fmtTime(pred.lap)} · 최고 상대 ${fmtTime(pred.best)}<br>${pred.pos <= 3 ? '속도는 시상대권입니다' : pred.pos <= 6 ? '포인트권 속도입니다' : '전략으로 뒤집어야 합니다'}</div>
            <div class="pFuel ${fuelBad ? 'bad' : ''}">${fuelLine}</div>
          </div>
        </div>
        <div class="foot">
          <button class="btn red big" data-act="race-start">레이스 시작</button>
        </div>
      </section>`);
    this.setBg(document.getElementById('posterBg'), track.bg);
    const cv = document.getElementById('miniCv');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 120 * dpr; cv.height = 90 * dpr; cv.style.width = '120px'; cv.style.height = '90px';
    drawMini(cv, T, 'rgba(27,23,18,0.85)');
    APP.screen = 'setup';
  },
  setOpt(k, v) {
    if (!APP.setup) return;
    if (k === 'pit' && v === 'zero' && APP.run && !zeroPitAllowed(APP.run)) { AUD.play('back'); return; }
    APP.setup[k] = v;
    /* the two-stop plan is a package: soft tyres, a light load, a normal
       engine and fuel going back in at every stop */
    if (k === 'pit' && v === 'two') { APP.setup.tyre = 'S'; APP.setup.fuel = 'light'; APP.setup.engine = 'normal'; }
    AUD.play('tap');
    this.screenSetup();
  },
  fixFuel() {
    if (!APP.setup) return;
    APP.setup.pit = 'two';
    APP.setup.tyre = 'S';
    APP.setup.engine = 'normal';
    AUD.play('ok');
    this.screenSetup();
  },

  /* ---------- 오늘의 그랑프리 ---------- */
  screenGP() {
    APP.screen = 'gp';
    APP.gpMode = false;
    APP.race = null;
    AUD.bgm('menu');
    const gp = gpToday();
    APP.gp = gp;
    const gb = gpBest(gp.key);
    const T = buildTrack(gp.track);
    const lock = {};
    gp.mods.forEach(m => Object.keys(m.set).forEach(k => lock[k] = m));
    if (!APP.gpSetup) APP.gpSetup = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one', pitSet: 1 };
    const st = APP.gpSetup;
    Object.keys(lock).forEach(k => st[k] = lock[k].set[k]);
    const rows = [['engine', '엔진'], ['tyre', '타이어'], ['aero', '에어로'], ['fuel', '연료'], ['pit', '피트']]
      .map(([k, label]) => {
        if (lock[k]) {
          return `<div class="sRow"><div class="sLabel">${label}</div><div class="sLocked"><b>${SETUP_LABEL[k][st[k]][0]}</b><i>오늘 고정 · ${SETUP_LABEL[k][st[k]][1]}</i></div></div>`;
        }
        const opts = SETUP_DEF[k].map(v => {
          const on = st[k] === v;
          const L = SETUP_LABEL[k][v];
          return `<button class="opt ${on ? 'on' : ''}" data-act=""
            onclick="UI.setGPOpt('${k}','${v}')"><b>${L[0]}</b><i>${L[1]}</i></button>`;
        }).join('');
        return `<div class="sRow"><div class="sLabel">${label}</div><div class="sOpts c${SETUP_DEF[k].length}">${opts}</div></div>`;
      }).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">오늘의 그랑프리<small>${esc(gp.key)} · 하루 하나 · 같은 조건</small></div>
          <div class="chip">★ ${APP.meta.trophies}</div>
        </header>
        <div class="scroller">
          <div class="poster" id="poster">
            <div class="posterBg" id="posterBg"></div>
            <div class="posterInner">
              <div class="pNum">GP</div>
              <div class="pName">${esc(gp.track.name)}</div>
              <canvas class="minimap" id="miniCv"></canvas>
              <div class="pMeta"><span>${(gp.track.len / 1000).toFixed(1)} km</span><span>${gp.laps}랩</span><span class="${gp.weather.rain ? 'warn' : ''}">${gp.weather.rain ? '비' : '건조'}${gp.cond ? ' · ' + gp.cond.surf + '℃' : ''}</span></div>
            </div>
          </div>
          <p class="blurb">${esc(gp.track.blurb)}</p>
          ${gp.cond ? `<div class="condStrip tight">
            <div class="condRow"><span class="condTag">노면</span><b>${gp.cond.surf}℃</b><i>${condTempWord(gp.cond.surf)}</i><em>마모 ${Math.round((gp.cond.wearMul - 1) * 100) >= 0 ? '+' : '−'}${Math.abs(Math.round((gp.cond.wearMul - 1) * 100))}%</em></div>
            <div class="condRow"><span class="condTag">바람</span><b>${WIND[gp.cond.wind].name}${gp.cond.kph ? ' ' + gp.cond.kph + 'km/h' : ''}</b><i>${WIND[gp.cond.wind].desc}</i></div>
            <div class="condAdv">${condAdvice(gp.cond)}</div>
          </div>` : ''}
          <div class="gpLocks">${gp.mods.map(m => `<span>${esc(m.label)}</span>`).join('')}</div>
          <div class="goalBox ok">
            <div class="gBig">${gb && gb.best ? '오늘 최고 기록 ' + fmtTime(gb.best) : '오늘 첫 도전'}</div>
            <div class="gSmall">${gb ? `도전 ${gb.runs}회 · 최고 순위 P${gb.bestPos || '—'} · 차량·드라이버·날씨·세팅 제약이 모두 같습니다` : '차량 쿠페 · 드라이버 한도윤 · 날씨와 세팅 제약은 오늘 고정입니다'}</div>
          </div>
          <div class="wxStrip">
            <div class="wxHead"><b>${stageName(gp.weather.wetStart || 0)}</b><span>${radarNote(gp.weather, 0)}</span></div>
            <div class="radar">${radarCells(gp.weather, 0, gp.laps, Math.max(28, gp.track.len / 45), 7)}</div>
            <div class="wxSub">${gp.weather.rainStart != null ? `비 · ${gp.weather.rainStart}랩경 시작 → ${gp.weather.rainEnd}랩경 그침` : '비 예보 없음'}</div>
          </div>
          <h2 class="sec">세팅 <small>고정된 항목은 바꿀 수 없습니다</small></h2>
          <div class="setup">${rows}</div>
          ${(() => {
            const fp = fuelPlan(st, gp.laps);
            const fx = safeSetup(st);
            const fuelMsg = fx.fuel !== st.fuel
              ? `${SETUP_LABEL.fuel[fx.fuel][0]} 연료로 채워 출발`
              : (fx.pit !== st.pit ? '2정지로 맞춰 출발' : '연비 주행으로 완주');
            return `<div class="predict"><div class="pFuel ${fp.ok ? '' : 'bad'}">${fp.ok
              ? `연료 ${SETUP_LABEL.fuel[st.fuel][0]} ${fp.load.toFixed(2)} · ${fp.stints === 3 ? '피트마다 보급 · ' : ''}${Math.round(fp.frac * 100)}% 주행 가능`
              : `연료 부족 — ${SETUP_LABEL.fuel[st.fuel][0]} ${fp.load.toFixed(2)}로는 ${Math.max(1, Math.floor(fp.lapsRange))}랩째 바닥 · ${fuelMsg}`}</div></div>`;
          })()}
        </div>
        <div class="foot">
          <button class="btn red big" data-act="gp-go">출발</button>
        </div>
      </section>`);
    this.setBg(document.getElementById('posterBg'), gp.track.bg);
    const cv = document.getElementById('miniCv');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 120 * dpr; cv.height = 90 * dpr; cv.style.width = '120px'; cv.style.height = '90px';
    drawMini(cv, T, 'rgba(27,23,18,0.85)');
  },
  setGPOpt(k, v) {
    const gp = APP.gp;
    if (!gp) return;
    if (gp.mods.some(m => m.set[k] != null)) { AUD.play('back'); return; }
    APP.gpSetup[k] = v;
    AUD.play('tap');
    this.screenGP();
  },
  startGPScreen() {
    const gp = APP.gp;
    if (!gp) { this.screenTitle(); return; }
    const st = Object.assign({}, APP.gpSetup);
    gp.mods.forEach(m => Object.assign(st, m.set));
    const R = gpStart(st);
    APP.screen = 'race';
    AUD.init(); AUD.resume(); AUD.bgm('race');
    this.mountRace(R, { gp: true });
  },

  /* ---------- 레이스 ---------- */
  startRaceScreen() {
    const R = startRace(APP.setup);
    APP.gpMode = false;
    APP.screen = 'race';
    AUD.init(); AUD.resume(); AUD.bgm('race');
    this.mountRace(R, { gp: false });
  },
  mountRace(R, opts) {
    const run = APP.run;
    const track = trackById(opts.gp ? APP.gp.track.id : run.tracks[run.round]);
    const tgt = opts.gp ? null : targetFor(Object.assign({}, run, { round: run.round }));
    this.mount(`
      <section class="screen race" id="raceScr">
        <div class="rTop">
          <div class="rRound">${opts.gp ? 'GP' : 'R'}${opts.gp ? '' : '<b>' + (run.round + 1) + '</b><span>/8</span>'}</div>
          <div class="rLap">LAP <b id="rLap">1</b><span>/${R.laps}</span></div>
          <div class="rGoal" id="rGoal"></div>
          <div class="rWx" id="rWx">건조</div>
          <div class="rSpd">
            <button data-act="speed" data-val="1" class="sp on">1×</button>
            <button data-act="speed" data-val="2" class="sp">2×</button>
            <button data-act="speed" data-val="4" class="sp">4×</button>
            <button data-act="pause" class="sp pz" id="rPause">❚❚</button>
          </div>
        </div>
        <div class="mapWrap"><canvas id="map"></canvas>
          <div class="hintChip" id="hintChip"></div>
          <div class="battleChip" id="battleChip"></div>
          <div class="comboChip" id="comboChip"></div>
          <button class="startBtn" data-act="call-start" id="cStart">⚡ 스타트!</button>
        </div>
        <div class="focus"><canvas id="focusCv"></canvas></div>
        <div class="side">
          <div class="radio" id="rRadio"><span class="rTag">라디오</span><span id="rText">…</span></div>
          <div class="wxRow">
            <div class="wxNow"><b id="rWx2">건조</b><span id="rbTop"></span></div>
            <div class="radar" id="rbCells"></div>
          </div>
          <div class="towerLeg"><span>🔥푸시</span><span>💨드래프트</span><span>🛡방어</span><span>🔧피트</span><span>⚔접전</span><span>⚠️손상</span></div>
          <ol class="tower" id="tower"></ol>
          <div class="lapArea"><canvas id="lapCv"></canvas></div>
          <div class="rNotes">
            <div><span>타이어</span><b id="nTyre">—</b></div>
            <div class="bar"><i id="nTyreBar" style="width:100%"></i></div>
            <div><span>손상</span><b id="nDmg">—</b></div>
            <div class="bar dmgBar"><i id="nDmgBar" style="width:0%"></i></div>
            <div><span>연료</span><b id="nFuel">—</b></div>
            <div class="bar fuelBar"><i id="nFuelBar" style="width:100%"></i></div>
            <div><span>피트 계획</span><b id="nPlan">—</b></div>
          </div>
          <div class="rInfo">
            <div><b id="iLast">—</b><span>내 랩</span></div>
            <div><b id="iBest">—</b><span>베스트</span></div>
            <div><b id="iPos">—</b><span>순위</span></div>
            <div><b id="iPit">0</b><span>피트</span></div>
          </div>
          <div class="calls" id="calls">
            <button class="call" data-act="call-pit" id="cPit"><b>피트 인</b><i>이번 랩</i></button>
            <button class="call boost" data-act="call-boost" id="cBoost"><b>🔥 부스트</b><i id="cBoostN">0%</i><span class="ng"><i id="ngBar"></i></span></button>
            <button class="call" data-act="call-push" id="cPush"><b>푸시</b><i id="cPushN">2회</i></button>
            <button class="call" data-act="call-save" id="cSave"><b>아껴라</b><i id="cSaveN">2회</i></button>
            <div class="pitMini" id="pitMini">
              <div class="pmHead"><b>피트스톱</b><span id="pmGo">골드 존에 맞춰 탭!</span></div>
              <div class="pmBar"><span class="pmGold"></span><b class="pmMark" id="pmMark"></b></div>
              <button class="pmBtn" data-act="call-pitout">🔧 지금 출고!</button>
            </div>
          </div>
        </div>
        <div class="pauseOv" id="pauseOv">
          <div class="poCard">
            <div class="poTitle">일시정지</div>
            <button class="btn red" data-act="pause">계속 관전</button>
            <button class="btn ghost" data-act="quit-race">레이스 포기</button>
          </div>
        </div>
      </section>`);
    APP.target = tgt;
    RACEUI.init(R);
  },
  confirmQuit() {
    const R = APP.race;
    if (!R) return;
    R.player.dnf = { lap: R.player.lap, reason: '기권' };
    R.phase = 'playerDone'; R.phaseT = 99;
  },

  /* ---------- 결과 ---------- */
  renderResult(out) {
    APP.screen = 'result';
    AUD.bgm('menu');
    const run = APP.run;
    const a = out.analysis;
    const mx = a ? Math.max(1.2, ...a.rows.map(r => Math.abs(r.v))) : 1;
    const rows = a ? a.rows.map(r => {
      const neg = r.v < 0;
      const w = Math.min(100, Math.abs(r.v) / mx * 100);
      return `<div class="whyRow" title="${esc(r.hint || '')}">
        <span class="wk">${r.k}</span>
        <span class="wv ${neg ? 'good' : 'bad'}">${r.v >= 0 ? '+' : '−'}${Math.abs(r.v).toFixed(2)}초</span>
        <span class="wbar"><i class="${neg ? 'good' : 'bad'}" style="width:${w}%"></i></span>
      </div>`;
    }).join('') : '';
    const rivalLabel = out.pos === 1 ? '2위와의 차이' : '우승자와의 차이';
    const gapAbs = a ? Math.abs(a.gap).toFixed(2) : '';
    const gapSign = out.pos === 1 ? '−' : '+';
    /* DNF: no time breakdown exists, so show what the race actually cost */
    const dnfPanel = out.dnf ? `<div class="dnfWhy">
        <div><b>L${out.res && out.res.dnf ? out.res.dnf.lap : '—'}</b><span>멈춘 랩</span></div>
        <div><b>${Math.round((out.res && out.res.dmg) || 0)}</b><span>손상</span></div>
        <div><b>${(out.res && out.res.pits) || 0}</b><span>피트</span></div>
        <div><b>${out.pos || '—'}</b><span>분류 순위</span></div>
      </div>
      <p class="whynote">${esc(out.res && out.res.dnf ? (out.res.dnf.reason === '손상' ? '손상이 한계를 넘어 차가 멈췄습니다 — 접촉과 실수가 쌓인 결과입니다.' : out.res.dnf.reason === '기권' ? '레이스를 포기했습니다.' : '기계 고장으로 멈췄습니다 — 내구 부품으로 줄일 수 있습니다.') : '')}</p>` : '';
    const partRng = mulberry32((APP.race ? APP.race.seed : 1) + 999 + run.round);
    if (!APP.partOffers) APP.partOffers = partOffers(partRng, run.round).map(p => p.id);
    const offers = APP.partOffers.map(partById).filter(Boolean);
    const partCards = offers.map(p => `
      <button class="partCard r${p.rar} ${APP.pickedPart === p.id ? 'picked' : ''} ${APP.pickedPart && APP.pickedPart !== p.id ? 'dim2' : ''}" data-act="${APP.pickedPart ? '' : 'part'}" data-id="${p.id}">
        <img class="pIcon" src="${IMG('ic_' + (p.slot === 'engine' ? 'engine' : p.slot === 'tyre' ? 'tyre' : p.slot === 'aero' ? 'wing' : 'chassis'))}" alt="">
        <div class="pName">${esc(p.name)}</div>
        <div class="pSlot">${slotName(p.slot)}${p.rar >= 2 ? ' · 희귀' : ''}</div>
        <div class="pMods">${modText(p.mod)}</div>
        <div class="pTrait">${esc(p.trait)}</div>
      </button>`).join('');
    sanitizeStandings(run);
    const allStand = Object.entries(run.standings).map(([k, v]) => ({ name: k === '__player' ? driverById(run.driver).name : k, pts: v, me: k === '__player' }))
      .sort((x, y) => y.pts - x.pts);
    const meIdx = allStand.findIndex(x => x.me);
    /* v2.0: the gold diamond is the season rival, wherever it is on the table;
       it never falls out of the five rows just because it is far down */
    const rvNow = out.rivalNext || null;
    const isRv = (s) => !!rvNow && !s.me && s.name === rvNow;
    const rvIdx = allStand.findIndex(s => isRv(s));
    let standings = allStand.slice(0, 5);
    const extra = [];
    if (meIdx >= 5) extra.push(allStand[meIdx]);
    if (rvIdx >= 5) extra.push(allStand[rvIdx]);
    if (extra.length) standings = allStand.slice(0, Math.max(1, 5 - extra.length)).concat(extra);
    /* sponsor contract block: the live deal first, then the market */
    const cur = sponsorState(run);
    const spOffers = sponsorOffers(run);
    const spLive = cur ? `
      <div class="spCard live">
        <div class="spTop"><b>${esc(cur.sp.name)}</b><span>${cur.left}레이스 남음</span></div>
        <div class="spGoal">매 레이스 ${esc(cur.sp.line)} → +${won(cur.sp.bonus)} · 성공 ${cur.hits}/${cur.term}회 · 2회 이상이면 완료 보너스 +${won(cur.sp.final || 0)}</div>
        <div class="spTrack"><i style="width:${Math.min(100, cur.hits / 2 * 100)}%"></i><em>${cur.hits} / 2</em></div>
        <button class="spQuit" data-act="quit-sponsor">중도 해지 · 위약금 ${won(sponsorQuitFee(cur.sp))}</button>
      </div>` : '';
    const spCards = spOffers.map(sp => `
      <button class="spCard" data-act="sign-sponsor" data-id="${sp.id}">
        <div class="spTop"><b>${esc(sp.name)}</b><span>3레이스 · 선금 ${won(sp.pay)}</span></div>
        <div class="spGoal">매 레이스 ${esc(sp.line)} 달성 시 <b>+${won(sp.bonus)}</b>${sp.pen ? ` · 미달 시 −${won(sp.pen)}` : ''} · 2회 성공 시 +${won(sp.final || 0)}</div>
        ${cur ? `<div class="spSwitch">해지하고 서명 · 위약금 −${won(sponsorQuitFee(cur.sp))}</div>` : ''}
      </button>`).join('');
    const drOffers = driverOffers(run);
    const drCards = drOffers.map(d => `
      <button class="drCard ${run.money < d.fee ? 'off' : ''}" data-act="sign-driver" data-id="${d.id}">
        <img class="face sm" src="${IMG(d.img)}" alt="">
        <div class="drMain"><b>${esc(d.name)}</b><i>속도 ${d.pace} · 비 ${d.wet} · 관리 ${d.smooth} · ${esc(d.trait)}</i>
          <em class="drAdapt">적응 ${adaptRacesFor(d)}레이스 · 그동안 페이스 −3%</em></div>
        <div class="drFee">${won(d.fee)}</div>
      </button>`).join('');
    const tgtNow = targetFor(run);
    const cutText = out.cutNote
      ? (out.cutNote.early
        ? `<b>계약선 미달</b> — 유예 기간이라 상금 ${won(out.cutNote.lost)}이 깎였습니다. ${tgtNow.impossible ? `다음 레이스에서 최대 25점을 얻어도 계약선 ${CUT[Math.min(run.round + 1, 7)]}점에는 닿지 않습니다` : `다음 레이스 P${tgtNow.minPos} 이상 필요`}`
        : out.cutNote.strikes >= 2
          ? `<b>경고 2회</b> — 계약이 종료됩니다.`
          : `<b>경고 ${out.cutNote.strikes}회</b> — 다음 레이스도 미달이면 계약이 끝납니다. ${CUT[Math.min(run.round, 7)]}점 필요`)
      : `<b>계약선 통과</b> — ${run.points}점 / ${CUT[Math.min(run.round, 7)]}점${(run.strikes || 0) ? ' · 경고 초기화' : ''}`;
    const cutNow = CUT[Math.min(run.round, 7)];
    const cutMax = CUT[7] || 1;
    const noteTxt = whyNote(a, out);
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <div class="hdTitle">${esc(out.track.name)}<small>R${run.round} / 8 · ${fmtWx(APP.race)}</small></div>
          <div class="chip">${won(run.money)}</div>
        </header>
        <div class="scroller">
          <div class="resHero">
            <div class="resPos ${out.dnf ? 'dnf' : ''}"><small>${out.dnf ? 'RETIRED' : 'FINISH'}</small><b>${out.dnf ? 'L' + ((out.res && out.res.dnf && out.res.dnf.lap) || '—') : 'P' + out.pos}</b></div>
            <div class="resMeta">
              <div class="rmGap">${a ? `<b>${gapSign}${gapAbs}</b><span>초</span><i>· ${out.pos === 1 ? '2위와의 차' : '우승자와의 차'}</i>` : `<b>리타이어</b><i>· ${out.res && out.res.dnf ? esc(out.res.dnf.reason) : ''}</i>`}</div>
              <div class="rmLine"><b>+${out.pts}점</b> · 상금 ${won(out.prize)} · ★${out.trophies}</div>
              <div class="rmLine">추월 <b>${out.passes || 0}</b>회 · 접전 <b>${(out.battles && out.battles.n) || 0}</b>회${out.battles && out.battles.n ? ` · 승 ${out.battles.w} / 패 ${out.battles.l}` : ''}${out.battleMax ? ` · 최장 ${out.battleMax.toFixed(1)}초` : ''}</div>
              ${out.rivalLine ? `<div class="rmRival">시즌 라이벌 <b>${esc(out.rivalLine.name)}</b> ${out.rivalLine.dnf ? '리타이어' : 'P' + out.rivalLine.pos} — ${out.rivalLine.ahead ? '이번 레이스에서 앞섰습니다' : '뒤졌습니다'}${out.rivalPasses ? ` · 추월 ${out.rivalPasses}회` : ''}</div>` : ''}
              ${out.overtakeKing ? `<div class="rmKing">필드 추월왕 <b>${esc(out.overtakeKing.name)}</b> · ${out.overtakeKing.n}회${out.overtakeKing.isPlayer ? '<i>내가 최다 추월</i>' : ''}</div>` : ''}
              ${out.bonus ? `<div class="rmBonus">보너스 +${won(out.bonus)}<i>콤보 ${won(out.comboBonus || 0)} · 패스티스트 랩 ${won(out.fastestBonus || 0)}${out.passBonus ? ' · 최다 추월 ' + won(out.passBonus) : ''}</i></div>` : ''}
            </div>
          </div>
          <div class="cutWrap">
            <div class="cutTop">
              <span class="ctL">시즌 <b>${run.points}</b>점</span>
              <span class="ctR ${run.points >= cutNow ? 'ok' : 'warn'}">계약선 <b>${cutNow}</b>점</span>
            </div>
            <div class="cutBar"><i style="width:${clamp(run.points / cutMax * 100, 0, 100)}%"></i><b style="left:${clamp(cutNow / cutMax * 100, 0, 100)}%"></b></div>
          </div>
          <p class="cutLine">${cutText}</p>
          ${out.syn && out.syn.length ? `<p class="synLine">시너지 작동 — ${out.syn.map(esc).join(' · ')}</p>` : ''}
          ${out.sponsorOut ? `<p class="spLine ${out.sponsorOut.ok ? 'ok' : 'bad'}">스폰서 ${esc(out.sponsorOut.sp.name)} · ${esc(out.sponsorOut.sp.line)} ${out.sponsorOut.ok ? '달성' : '미달'} → ${out.sponsorOut.money >= 0 ? '+' : '−'}${won(Math.abs(out.sponsorOut.money))}${out.sponsorOut.done ? (out.sponsorOut.final ? ` · 계약 완료 보너스 +${won(out.sponsorOut.final)}` : ' · 계약 종료') : ` · ${out.sponsorOut.left}레이스 남음`}</p>` : ''}
          <canvas class="posGraph" id="posGraph"></canvas>
          <h2 class="sec">왜 이렇게 됐나 <small>${out.dnf ? '리타이어' : rivalLabel + ' ' + gapSign + gapAbs + '초'}</small></h2>
          ${a ? `<div class="why">${rows}</div>` : dnfPanel}
          ${noteTxt ? `<p class="whynote">${noteTxt}</p>` : ''}
          <h2 class="sec">부품 3택 1 <small>${APP.pickedPart ? '장착 완료 — 다음 레이스부터' : '하나를 골라 차에 답니다'}</small></h2>
          <div class="partList">${partCards}</div>
          <h2 class="sec">스폰서 계약 <small>3레이스 · 선금 즉시 입금</small></h2>
          <div class="spList">${spLive}${spCards || (cur ? '' : '<p class="spNow">이번 시즌 남은 스폰서가 없습니다.</p>')}</div>
          ${drCards ? `<h2 class="sec">드라이버 시장 <small>보유 ${won(run.money)} · 교체하면 적응 기간</small></h2>
            <div class="drList">${drCards}</div>` : ''}
          <div class="standings">
            <h3>시즌 순위 <small>◆ 시즌 라이벌</small></h3>
            ${standings.map((s, i) => `<div class="sRow2 ${s.me ? 'me' : ''} ${isRv(s) ? 'rv' : ''}"><span>${i + 1}</span><b>${isRv(s) ? '<em class="rvD">◆</em>' : ''}${esc(s.name)}</b><i>${s.pts}</i></div>`).join('')}
          </div>
        </div>
        <div class="foot">
          <button class="btn ghost" data-act="skip-part">부품 없이</button>
          <button class="btn red big" data-act="next-race">다음 레이스</button>
        </div>
      </section>`);
    const cv = document.getElementById('posGraph');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || 320;
    cv.width = w * dpr; cv.height = 110 * dpr;
    cv.style.height = '110px';
    const hist = (APP.race ? APP.race.player.posHist : []).slice();
    if (!hist.length) hist.push(out.pos);
    drawPosGraph(cv, hist, Math.max(hist.length, 2), dpr);
    APP.pending = out;
    if (APP.newAch) { const id = APP.newAch; APP.newAch = null; setTimeout(() => { RACEUI.achToast(id); }, 350); }
  },
  takePart(id) {
    if (APP.pickedPart) return;
    const p = partById(id);
    if (!p) return;
    AUD.play('ok');
    applyPart(p);
    APP.pickedPart = id;
    this.renderResult(APP.pending);
  },
  afterReward() {
    const out = APP.pending;
    const run = APP.run;
    APP.pickedPart = null; APP.partOffers = null;
    if (isCutFailed()) { this.screenEnd(false); return; }
    if (run.round >= SEASON_RACES) { this.screenEnd(run.points >= CUT[SEASON_RACES - 1]); return; }
    APP.setup = null;
    this.screenSetup();
  },
  nextAfterResult() { AUD.play('tap'); this.afterReward(); },

  /* ---------- GP 결과 ---------- */
  renderGPResult(out) {
    APP.screen = 'gpresult';
    APP.gpMode = true;
    AUD.bgm('menu');
    const gp = APP.gp;
    AUD.play(out.dnf ? 'lose' : out.record ? 'win' : 'ok');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">오늘의 그랑프리<small>${esc(gp.key)} · ${esc(gp.track.name)}</small></div>
          <div class="chip">★ ${APP.meta.trophies}</div>
        </header>
        <div class="scroller">
          <div class="resHero">
            <div class="resPos ${out.dnf ? 'dnf' : ''}"><small>${out.dnf ? 'RETIRED' : 'FINISH'}</small><b>${out.dnf ? 'L' + ((out.res && out.res.dnf && out.res.dnf.lap) || '—') : 'P' + out.pos}</b></div>
            <div class="resMeta">
              <div class="rmBig">${out.time != null ? fmtTime(out.time) : '—'}</div>
              <div class="rmSub">${out.record ? '오늘의 최고 기록 갱신!' : '오늘 최고 ' + fmtTime(out.best)}</div>
              <div class="rmCut">도전 ${out.runs}회 · 최고 순위 P${out.bestPos || '—'}</div>
            </div>
          </div>
          <div class="gpRes">
            <div><b>${gp.mods.map(m => esc(m.label)).join(' · ') || '제약 없음'}</b><span>오늘의 세팅 제약</span></div>
            <div><b>${gp.weather.rain ? '비' : '건조'}${gp.cond ? ' · ' + gp.cond.surf + '℃' : ''}</b><span>오늘의 날씨</span></div>
            <div><b>${out.pos}</b><span>순위</span></div>
          </div>
          ${out.dnf
            ? `<p class="gpBtl dnf">리타이어 <b>L${(out.res && out.res.dnf && out.res.dnf.lap) || '—'}</b> · ${esc(dnfText(out.res))}${out.battles && out.battles.n ? ` · 접전 ${out.battles.n}회` : ''}</p>`
            : (out.battles ? `<p class="gpBtl">접전 <b>${out.battles.n}</b>회${out.battles.n ? ` · 승 ${out.battles.w} / 패 ${out.battles.l}` : ''}${out.battleMax ? ` · 최장 ${out.battleMax.toFixed(1)}초` : ''}</p>` : '')}
          ${out.overtakeKing ? `<div class="gpKing">필드 추월왕 <b>${esc(out.overtakeKing.name)}</b> · ${out.overtakeKing.n}회${out.overtakeKing.isPlayer ? '<i>내가 최다 추월</i>' : ''}<span>내 추월 ${out.passes || 0}회</span></div>` : ''}
          <h2 class="sec">오늘의 기록</h2>
          <div class="gpBest">
            <span>최고 ${out.best != null ? fmtTime(out.best) : '—'}</span>
            <span>이번 ${out.time != null ? fmtTime(out.time) : '—'}</span>
            ${out.best != null && out.time != null ? `<span>${out.time <= out.best ? '기록' : '+' + (out.time - out.best).toFixed(2) + '초'}</span>` : ''}
          </div>
          <div class="standings gpList">
            <h3>결과</h3>
            ${out.res.order.map(o => `<div class="sRow2 ${o.isPlayer ? 'me' : ''}"><span>${o.pos}</span><b>${esc(o.name)}</b><i>${o.dnf ? 'OUT' : (o.time != null ? fmtTime(o.time) : (out.dnf ? 'L' + (o.laps || 0) : ''))}</i></div>`).join('')}
          </div>
        </div>
        <div class="foot">
          <button class="btn ghost" data-act="title">타이틀</button>
          <button class="btn red" data-act="gp-again">다시 도전</button>
        </div>
      </section>`);
  },

  /* ---------- 시즌 종료 ---------- */
  screenEnd(passed) {
    APP.screen = 'end';
    const run = APP.run;
    const sum = seasonSummary();
    const won1 = sum.pos === 1;
    if (passed) { APP.meta.seasons = Math.max(APP.meta.seasons, run.season); if (!APP.meta.achs.season) APP.meta.achs.season = 1; }
    if (won1) APP.meta.achs.champ = 1;
    if (!run.history.some(h => h.dnf)) APP.meta.achs.nodnf = 1;
    const rec = seasonRecord(run, passed);
    if (!run.hallSaved) { run.hallSaved = 1; pushHall(rec); saveRun(); }
    const M = APP.meta;
    const canBuy = UNLOCKS.filter(u => !hasUnlock(u)).slice(0, 3);
    const rv = seasonRival(run);
    const isRv = (o) => !!rv && !o.me && o.name === rv.name;
    AUD.play(passed ? 'win' : 'lose');
    const driver = driverById(run.driver), chassis = chassisById(run.chassis);
    this.mount(`
      <section class="screen pad">
        <div class="scroller center">
          <div class="endKick">${passed ? 'SEASON COMPLETE' : 'CONTRACT ENDED'}</div>
          <h1 class="endTitle">${passed ? (won1 ? '챔피언' : '시즌 완주') : '계약 종료'}</h1>
          <div class="endPos">${sum.pos}<small>위 / 10</small></div>
          <p class="endLine">${passed
        ? (won1 ? '당신의 세팅이 시즌을 지배했습니다.' : `최종 ${run.points}점. 계약선 ${CUT[7]}점을 넘었습니다.`)
        : `최종 ${run.points}점. 계약선 ${CUT[Math.min(run.round, 7)]}점에 닿지 못했습니다.`}</p>
          <div class="endStats">
            <div><b>${run.points}</b><span>시즌 포인트</span></div>
            <div><b>${rec.wins} · ${rec.pods}</b><span>우승 · 포디움</span></div>
            <div><b>${rec.bestLap ? fmtTime(rec.bestLap) : '—'}</b><span>최고 랩</span></div>
          </div>
          <h2 class="sec">최종 순위 <small>10명 · 시즌 포인트${rv ? ' · ◆ 시즌 라이벌' : ''}</small></h2>
          <div class="standings endStand">
            ${sum.order.map((o, i) => `<div class="sRow2 ${o.me ? 'me' : ''} ${isRv(o) ? 'rv' : ''}">
              <span>${i + 1}</span><b>${isRv(o) ? '<em class="rvD">◆</em>' : ''}${esc(o.name)}</b><i>${o.pts}점</i></div>`).join('')}
          </div>
          ${rv ? `<p class="rmRival">시즌 라이벌 <b>${esc(rv.name)}</b>${rv.preseason ? ' — 개막전 가장 강한 상대' : ` 최종 P${rv.pos} · ${rv.myPts}점 대 ${rv.pts}점`}</p>` : ''}
          <div class="endCard">
            <div class="ecRow"><span>시즌 ${run.season} · ${esc(driver.name)} · ${esc(chassis.name)}</span><b>${rec.races}레이스</b></div>
            <div class="ecRow"><span>획득 부품</span><b>${rec.parts}종 보유</b></div>
            <div class="ecRow"><span>스폰서 계약</span><b>${rec.sponsors ? rec.sponsors + '건 체결' : '없음'}</b></div>
            <div class="ecRow"><span>이번 시즌 트로피</span><b>★${run.trophies}</b></div>
          </div>
          <p class="endNext">${passed ? nextSeasonLine(run) : '부품과 트로피는 그대로 남습니다 — 다음 시즌 다시 도전하세요.'}</p>
          <h2 class="sec">차고 해금</h2>
          <div class="unlockList">
            ${canBuy.length ? canBuy.map(u => `<div class="unlock ${hasUnlock(u) ? 'have' : ''}">
              <div class="ulMain"><b>${esc(u.name)}</b><i>${esc(u.desc)}</i></div>
              <button class="btn mini ${M.trophies >= u.cost ? '' : 'off'}" data-act="buy" data-id="${u.kind}:${u.id}">★ ${u.cost}</button>
            </div>`).join('') : '<p class="dim">모든 해금을 열었습니다.</p>'}
          </div>
          <p class="dim small">보유 트로피 ★${M.trophies} · 기록실에 시즌 기록을 남겼습니다</p>
        </div>
        <div class="foot">
          <button class="btn ghost" data-act="hall">기록실</button>
          <button class="btn ghost" data-act="end-title">타이틀</button>
          <button class="btn red big" data-act="end-next">다음 시즌</button>
        </div>
      </section>`);
    saveMeta();
  },

  /* ---------- 기록실 (명예의 전당) ---------- */
  screenHall() {
    APP.screen = 'hall';
    AUD.bgm('menu');
    const M = APP.meta;
    const hall = (M.hall || []).slice().reverse();
    const bestPts = hall.reduce((m, h) => Math.max(m, h.pts), 0);
    const bestLap = hall.reduce((m, h) => h.bestLap && h.bestLap < m ? h.bestLap : m, 9e9);
    const champs = hall.filter(h => h.passed && h.pos === 1).length;
    const rows = hall.map(h => `
      <div class="hRow ${h.passed ? 'ok' : 'fail'} ${h.pts === bestPts ? 'top' : ''}">
        <div class="hRank">${h.pos === 1 ? '★' : h.pos}<small>위</small></div>
        <div class="hMain">
          <b>시즌 ${h.season} · ${esc((driverById(h.driver) || { name: h.driver }).name)}</b>
          <i>${esc((chassisById(h.chassis) || { name: h.chassis }).name)} · ${h.pts}점 · 우승 ${h.wins} · 포디움 ${h.pods}${h.bestLap ? ' · 최고 ' + fmtTime(h.bestLap) : ''}</i>
        </div>
        <div class="hTag">${h.passed ? (h.pos === 1 ? '챔피언' : '완주') : '계약 종료'}</div>
      </div>`).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">기록실<small>역대 시즌 · 명예의 전당</small></div>
          <div class="chip">★ ${M.trophies}</div>
        </header>
        <div class="scroller">
          <div class="gStats">
            <div><b>${hall.length}</b><span>시즌</span></div>
            <div><b>${M.wins}</b><span>우승</span></div>
            <div><b>${M.pods}</b><span>포디움</span></div>
            <div><b>${champs}</b><span>타이틀</span></div>
          </div>
          <div class="hallHead">
            <span>최고 포인트 <b>${bestPts || '—'}</b></span>
            <span>최고 랩 <b>${bestLap < 9e9 ? fmtTime(bestLap) : '—'}</b></span>
            <span>기록 ${hall.length}시즌</span>
          </div>
          ${hall.length ? `<div class="hallList">${rows}</div>` : '<p class="dim small">아직 기록이 없습니다 — 첫 시즌을 끝내면 여기에 남습니다.</p>'}
        </div>
      </section>`);
  },

  /* ---------- 차고 ---------- */
  screenGarage() {
    APP.screen = 'garage';
    AUD.bgm('menu');
    const M = APP.meta;
    const list = UNLOCKS.map(u => {
      const have = hasUnlock(u);
      return `<div class="unlock ${have ? 'have' : ''}">
        <div class="ulMain"><b>${esc(u.name)}</b><i>${esc(u.desc)}</i></div>
        ${have ? '<span class="haveTag">보유</span>' : `<button class="btn mini ${M.trophies >= u.cost ? '' : 'off'}" data-act="buy" data-id="${u.kind}:${u.id}">★ ${u.cost}</button>`}
      </div>`;
    }).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">차고<small>트로피로 영구 해금</small></div>
          <div class="chip">★ ${M.trophies}</div>
        </header>
        <div class="scroller">
          <div class="gStats">
            <div><b>${M.races}</b><span>레이스</span></div>
            <div><b>${M.wins}</b><span>우승</span></div>
            <div><b>${M.pods}</b><span>포디움</span></div>
            <div><b>${M.seasons}</b><span>시즌</span></div>
          </div>
          <div class="unlockList">${list}</div>
        </div>
      </section>`);
  },

  buy(key) {
    const [kind, id] = key.split(':');
    const u = UNLOCKS.find(x => x.kind === kind && x.id === id);
    if (!u) return;
    if (buyUnlock(u)) { this.screenGarage(); }
    else AUD.play('back');
  },

  /* ---------- 도감 ---------- */
  screenCodex() {
    APP.screen = 'codex';
    AUD.bgm('menu');
    const tab = this.codexTab || 'track';
    const M = APP.meta;
    let body = '';
    if (tab === 'track') {
      body = TRACKS.map(t => {
        const open = !!M.tracks[t.id];
        return `<div class="cxRow ${open ? '' : 'locked'}">
          <div class="cxName">${esc(t.name)}<i>${esc(t.blurb)}</i></div>
          <div class="cxNum">${open ? `${(t.len / 1000).toFixed(1)}km` : '★ ' + t.unlock}</div>
        </div>`;
      }).join('');
    } else if (tab === 'driver') {
      body = DRIVERS.map(d => `<div class="cxRow ${M.drivers[d.id] ? '' : 'locked'}">
        <img class="face sm" src="${IMG(d.img)}">
        <div class="cxName">${esc(d.name)}<i>${esc(d.trait)} · 속도 ${d.pace} 비 ${d.wet} 관리 ${d.smooth}</i></div>
        <div class="cxNum">${M.drivers[d.id] ? '' : '★ ' + d.unlock}</div>
      </div>`).join('');
    } else if (tab === 'part') {
      body = PARTS.map(p => `<div class="cxRow ${M.partSeen[p.id] ? '' : 'locked'}">
        <div class="cxName">${esc(p.name)}<i>${slotName(p.slot)} · ${esc(p.trait)}</i></div>
        <div class="cxNum">${modText(p.mod)}</div>
      </div>`).join('');
    } else if (tab === 'synergy') {
      /* the six combinations, and which one the current car is running */
      const parts = (APP.run ? APP.run.parts : []).map(partById).filter(Boolean);
      const on = new Set(activeSynergies(parts).map(s => s.id));
      body = SYNERGIES.map(s => `<div class="cxRow ${on.has(s.id) ? 'got' : ''}">
        <div class="cxName">${esc(s.name)}<i>${esc(s.need)} → ${esc(s.desc)}</i></div>
        <div class="cxNum">${on.has(s.id) ? '작동 중' : '—'}</div>
      </div>`).join('');
    } else {
      body = ACHS.map(a => `<div class="cxRow ${M.achs[a.id] ? 'got' : 'locked'}">
        <div class="cxName">${esc(a.name)}<i>${esc(a.desc)}</i></div>
        <div class="cxNum">${M.achs[a.id] ? '달성' : '—'}</div>
      </div>`).join('');
    }
    const tabs = [['track', '트랙'], ['driver', '드라이버'], ['part', '부품'], ['synergy', '시너지'], ['ach', '업적']]
      .map(([k, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-act="codex-tab" data-id="${k}">${n}</button>`).join('');
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">도감</div>
          <div class="chip">${Object.keys(M.achs).length}/${ACHS.length}</div>
        </header>
        <div class="tabs">${tabs}</div>
        <div class="scroller">${body}</div>
      </section>`);
  }
};

function slotName(s) { return { engine: '엔진', tyre: '타이어', aero: '에어로', chassis: '섀시' }[s]; }
function modText(mod) {
  const nm = { power: '속도', aero: '코너', chassis: '내구', wear: '마모', pit: '피트', reliab: '고장', fuel: '연료' };
  return Object.entries(mod).map(([k, v]) => {
    const sign = v > 0 ? '+' : '';
    const val = (k === 'wear' || k === 'fuel' || k === 'reliab') ? Math.round(v * 100) : v;
    const unit = (k === 'wear' || k === 'fuel' || k === 'reliab') ? '%' : '';
    return `${nm[k] || k} ${sign}${val}${unit}`;
  }).join(' · ');
}
function fmtWx(R) {
  if (!R) return '';
  let t = '건조';
  if (R.weather.wet > 0.45) t = '젖은 노면';
  else if (R.weather.wet > 0.15) t = '노면 습함';
  if (R.cond) t += ' · 노면 ' + R.cond.surf + '℃ · ' + WIND[R.cond.wind].name + (R.cond.kph ? ' ' + R.cond.kph + 'km/h' : '');
  return t;
}
/* v2.0: a retirement is a cause, not just a missing result — the grand prix
   card says why the car stopped instead of leaving only a pile of losses */
function dnfText(res) {
  const r = res && res.dnf ? res.dnf.reason : '';
  if (r === '손상') return '손상 누적 — 접촉이 쌓여 차가 멈췄습니다';
  if (r === '기계') return '기계 고장 — 내구 부품으로 줄일 수 있습니다';
  if (r === '기권') return '기권 — 레이스를 포기했습니다';
  return '차를 세웠습니다';
}
function whyNote(a, out) {
  if (!a) return '';
  if (out && out.dnf) return '';
  const worst = a.rows.slice().sort((x, y) => y.v - x.v)[0];
  if (!worst) return '';
  if (worst.v <= 0.4) return '모든 항목에서 밀리지 않았습니다. 세팅이 트랙에 맞았습니다.';
  const tips = {
    '차량·세팅': '더 빠른 차체나 세팅이 필요합니다',
    '타이어 마모': '피트를 앞당기거나 마모가 적은 부품을 끼우세요',
    '타이어·노면': '이 노면에 맞는 컴파운드를 고르세요',
    '손상': '접촉을 줄이거나 정비를 위해 피트를 부르세요',
    '작전': '푸시와 아껴라를 더 과감하게 쓰세요',
    '연료': '연료를 줄이거나 연료를 아끼는 부품을 쓰세요',
    '피트': '정지 횟수를 줄이거나 피트 크루를 훈련하세요',
    '교통': '막힌 흐름을 피해 피트 타이밍을 바꿔 보세요',
    '실수': '압박을 받을 때 아껴라로 타이어를 지키세요'
  };
  return `가장 큰 손실은 ${worst.k}(${worst.v.toFixed(1)}초) — ${tips[worst.k] || '다음 레이스에서 이 항목을 줄여야 합니다'}.`;
}

/* preview weather for the setup screen (same seed as the race) */
function previewWeather(run, track, laps) {
  const seed = (run.seed + run.round * 7919 + run.season * 131) >>> 0;
  const rng = mulberry32(seed);
  const w = rollWeather(rng, track, laps);
  const T = buildTrack(track);
  const spec = playerSpecOf(run);
  w.cond = condFor(seed, track);
  const lpT = lapTime(T, spec.vmax, spec.mu * (track.corner || 1));
  w.lapT = lpT;
  w.wetNow = w.wetStart || 0;
  w.wet = w.wetStart || 0;
  w.raining = false;
  if (w.rainStart != null && w.rainStart === 0) w.wet = w.wetStart || 0.3;
  return w;
}

/* ---------- race HUD ---------- */
const RACEUI = {
  R: null, lastOrder: '', lastRadio: '', lastTower: 0, started: false, lastRb: 0,
  init(R) {
    this.R = R;
    this.lastOrder = ''; this.lastRadio = ''; this.lastTower = 0; this.lastRb = 0;
    this.layout();
    requestAnimationFrame(() => this.layout());
    document.getElementById('rLap').textContent = '1';
    this.sync(R);
  },
  layout() {
    const dpr = Math.min(2.8, window.devicePixelRatio || 1);
    APP.dpr = dpr;
    const scr = document.getElementById('raceScr');
    if (scr && this.R) {
      const portrait = window.innerWidth < 900 && !(window.innerHeight < 560 && window.innerWidth > window.innerHeight);
      if (portrait) {
        const T = this.R.T;
        const aspect = Math.max(0.8, T.bboxW / Math.max(1, T.bboxH));
        const w = scr.clientWidth || 390;
        const topEl = scr.querySelector('.rTop');
        const focusEl = scr.querySelector('.focus');
        const sideEl = scr.querySelector('.side');
        let sideNeed = 0;
        if (sideEl) sideEl.querySelectorAll(':scope > *').forEach(el => {
          if (el.classList.contains('lapArea')) {
            if (getComputedStyle(el).display !== 'none') sideNeed += 64;
          } else sideNeed += el.offsetHeight;
        });
        const chrome = (topEl ? topEl.offsetHeight : 34) + (focusEl ? focusEl.offsetHeight : 74);
        const avail = Math.max(132, scr.clientHeight - chrome - sideNeed - 2);
        const ideal = Math.round(w / aspect + 26);
        const hh = clamp(ideal, 132, avail);
        scr.style.setProperty('--mapH', hh + 'px');
      } else {
        scr.style.removeProperty('--mapH');
      }
    }
    ['map', 'focusCv', 'lapCv'].forEach(id => {
      const cv = document.getElementById(id);
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      if (r.width < 2) return;
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
    });
  },
  sync(R) {
    if (!R) return;
    const p = R.player;
    const lapEl = document.getElementById('rLap');
    if (lapEl) lapEl.textContent = String(Math.min(R.laps, p.lap + 1));
    if (R._lastLap === undefined) R._lastLap = 0;
    if (p.lap !== R._lastLap && p.lap > 0 && !p.finished && p.lap < R.laps &&
      !(R.banner && R.banner.kind === 'fast' && performance.now() - (R.banner.t0 || 0) < 1500) &&
      !(R.banner && (R.banner.kind === 'rain' || R.banner.kind === 'dry') && performance.now() - (R.banner.t0 || 0) < 1500)) {
      R._lastLap = p.lap;
      R.banner = { text: 'LAP ' + (p.lap + 1), t0: performance.now(), dur: 850 };
    }
    const wx = document.getElementById('rWx');
    if (wx) {
      const W = R.weather;
      let t = weatherLabel(W);
      if (W.rainStart != null && !W.raining && !W.stopped && p.lap < W.rainStart) t = '비 ' + (W.rainStart - p.lap) + '랩';
      else if (W.raining) t = '비';
      else if (R.cond) t += ' ' + R.cond.surf + '℃';
      wx.textContent = t;
      wx.className = 'rWx ' + (W.wet > 0.24 || W.raining ? 'wet' : W.wet > 0.02 ? 'damp' : '') +
        ((R.weatherAlert && R.t - R.weatherAlert.t < 14) || (W.rainStart != null && !W.raining && !W.stopped && W.rainStart - p.lap <= 2) ? ' alert' : '');
    }
    // goal chip
    const goal = document.getElementById('rGoal');
    if (goal) {
      const t = APP.target;
      if (t && !t.met) {
        goal.textContent = t.impossible ? '계약선 ' + t.need + '점' : '목표 P' + t.minPos;
        goal.style.display = '';
      } else goal.style.display = 'none';
    }
    // radar (refreshed a few times per second, not every frame)
    const now0 = performance.now();
    if (now0 - this.lastRb > 260) {
      this.lastRb = now0;
      const rbT = document.getElementById('rbTop');
      const rbC = document.getElementById('rbCells');
      const rbN = document.getElementById('rWx2');
      if (rbT) rbT.textContent = radarNote(R.weather, p.lap);
      if (rbN) rbN.textContent = weatherLabel(R.weather) + ' ' + Math.round(R.weather.wet * 100) + '%' +
        (R.cond ? ' · ' + WIND[R.cond.wind].name + (R.cond.kph ? ' ' + R.cond.kph : '') : '');
      if (rbC) rbC.innerHTML = radarCells(R.weather, p.lap, R.laps, R.lapPar || 40, 6);
    }
    // radio
    const radio = R.radio[R.radio.length - 1];
    const rt = document.getElementById('rText');
    if (rt && radio && radio.text !== this.lastRadio) {
      this.lastRadio = radio.text;
      rt.textContent = radio.text;
      const rr = document.getElementById('rRadio');
      rr.classList.remove('pop');
      void rr.offsetWidth;
      rr.classList.add('pop');
      AUD.play('radio');
    }
    // tower
    const now = performance.now();
    const ordKey = R.order.map(c => c.id + ':' + c.pos + (c.pitT > 0 ? 'p' : '') + Math.round(c.dmg / 20) +
      (c.intent || '') + (c.draftOn ? 'd' : '') + (c.wear > 0.8 ? 'w' : '') + ((R.t - (c.posDT == null ? -99 : c.posDT) < 6) ? 'm' + (c.posD || 0) : '')).join(',') +
      (R.battle ? 'B' + R.battle.car.id + Math.round(R.battle.gapS * 20) : '');
    if (now - this.lastTower > 120 || ordKey !== this.lastOrder) {
      this.lastTower = now; this.lastOrder = ordKey;
      const tw = document.getElementById('tower');
      if (tw) {
        const lead = R.order[0];
        const leadP = progOf(R, lead);
        const refV = Math.max(22, lead.v || 40);
        const gaps = R.order.map(c => c.dnf ? 999 : (leadP - progOf(R, c)) / refV);
        const maxGap = Math.max(0.8, Math.max.apply(null, gaps.filter((g, i) => !R.order[i].dnf)));
        tw.innerHTML = R.order.map((c, oi) => {
          let gap = '';
          if (c === lead) gap = 'LEAD';
          else if (c.dnf) gap = 'OUT';
          else gap = '+' + ((leadP - progOf(R, c)) / refV).toFixed(1);
          const dm = c.dmg >= DMG.danger ? ' dgr' : c.dmg >= DMG.warn ? ' wn' : '';
          const bd = intentBadge(c);
          /* a place gained or lost in the last few seconds, on the race clock */
          const fresh = c.posDT != null && (R.t - c.posDT) < 6 && c.posD;
          const dTxt = fresh ? (c.posD > 0 ? '▲' + c.posD : '▼' + (-c.posD)) : '';
          const dCls = fresh ? (c.posD > 0 ? ' up' : ' dn') : '';
          /* ---- v1.7 battle: the two cars in the fight are called out ---- */
          const btl = !!(R.battle && !c.dnf && (c.isPlayer || R.battle.car === c));
          /* v2.0: the season rival keeps a gold diamond on the board */
          const rv = !c.isPlayer && !!R.rivalName && c.name === R.rivalName;
          const tyre = TIRE[c.tyre.comp] || TIRE.M;
          const tyreInk = c.tyre.comp === 'H' ? '#1b1712' : '#fff8ec';
          const bar = c.dnf ? 0 : clamp(1 - (gaps[oi] || 0) / maxGap, 0, 1) * 100;
          return `<li class="${c.isPlayer ? 'me' : ''} ${c.dnf ? 'out' : ''}${dm}${btl ? ' btl' : ''}${rv ? ' rv' : ''}">
            <i class="gb" style="width:${bar.toFixed(0)}%"></i>
            <span class="tp">${c.pos}</span>
            <span class="td${btl ? ' bt' : dCls}">${btl ? 'VS' : dTxt}</span>
            <span class="tn"><i class="tnm" style="background:${c.isPlayer ? PAL.red : c.col}"></i>${rv ? `<em class="rvm" title="시즌 라이벌">◆</em>` : ''}${esc(c.name)}${btl && c.isPlayer && R.battle ? `<em class="btlN">${R.battle.gapS.toFixed(2)}</em>` : ''}</span>
            <span class="tc${!c.dnf && c.wear > 0.85 ? ' lim' : ''}" style="background:${tyre.color};color:${tyreInk}">${c.pitT > 0 ? '·' : tyre.short}</span>
            <span class="ti" title="${bd.t}">${bd.ic}</span>
            <span class="tg">${gap}</span>
          </li>`;
        }).join('');
      }
    }
    // info
    const laps = p.laps;
    const last = laps.length ? laps[laps.length - 1].t : null;
    const best = laps.length ? Math.min.apply(null, laps.map(l => l.t)) : null;
    const iLast = document.getElementById('iLast');
    if (iLast) iLast.textContent = last ? fmtLap(last) : '—';
    const iBest = document.getElementById('iBest');
    if (iBest) iBest.textContent = best ? fmtLap(best) : '—';
    const iPos = document.getElementById('iPos');
    if (iPos) iPos.textContent = 'P' + p.pos;
    const iPit = document.getElementById('iPit');
    if (iPit) iPit.textContent = String(p.pitCount);
    // notes
    const nT = document.getElementById('nTyre');
    if (nT) {
      const left = clamp(1 - p.wear, 0, 1);
      nT.textContent = TIRE[p.tyre.comp].name + ' ' + Math.round(left * 100) + '%';
      document.getElementById('nTyreBar').style.width = (left * 100) + '%';
      const fl = clamp(p.fuel / Math.max(0.01, p.fuelMax || 1), 0, 1);
      const dmgPct = clamp(p.dmg / 100, 0, 1);
      const nD = document.getElementById('nDmg');
      nD.textContent = Math.round(p.dmg) + '%' + (nDmgText(p) ? ' · ' + nDmgText(p) : '');
      nD.className = p.dmg >= DMG.danger ? 'bad' : p.dmg >= DMG.warn ? 'warn' : '';
      const db = document.getElementById('nDmgBar');
      db.style.width = (dmgPct * 100) + '%';
      db.style.background = p.dmg >= DMG.danger ? PAL.red : p.dmg >= DMG.warn ? PAL.gold : PAL.teal;
      const planned = R.plan ? R.plan.laps.slice(R.plan.done) : [];
      const pk = R.setup && R.setup.pit === 'two' ? '2정지' : R.setup && R.setup.pit === 'zero' ? '무피트' : '1정지';
      document.getElementById('nPlan').textContent = planned.length
        ? pk + ' · 다음 ' + planned[0] + '랩' : pk + ' · 완료';
      /* the fuel bar reads in laps, not tank percent: a light load that is
         full to the brim still has to see the flag */
      const nF = document.getElementById('nFuel');
      if (nF) {
        const range = fuelRangeLaps(R, p);
        /* what the tank has to cover before it is filled again: the next
           planned stop on a refueling plan, otherwise the flag */
        let need = Math.max(0.5, R.laps - p.lap);
        if (R.refuel && R.plan && R.plan.done < R.plan.laps.length) {
          const toStop = R.plan.laps[R.plan.done] - p.lap;
          need = Math.min(need, Math.max(0.5, toStop));
        }
        const pct = clamp(range / need, 0, 1);
        const short = range < need - 0.05;
        nF.textContent = p.pitT > 0 ? '보급 중' : range.toFixed(1) + '랩분' + (p.lean ? ' · 연비' : '') + (short ? ' · 부족' : '');
        nF.className = (p.lean || short) ? 'bad' : range < need + 0.6 ? 'warn' : '';
        const nb = document.getElementById('nFuelBar');
        if (nb) {
          nb.style.width = (pct * 100).toFixed(0) + '%';
          nb.style.background = (p.lean || short) ? PAL.red : PAL.teal;
        }
      }
    }
    // calls
    const sh = strategyHint(R);
    this.strat = sh;
    if (sh && sh.k !== this.lastStrat && now0 - (this.lastStratAt || 0) > 7000 && R.phase !== 'done') {
      this.lastStrat = sh.k; this.lastStratAt = now0;
      R.radio.push({ lap: p.lap + 1, text: sh.text });
    }
    const cp = document.getElementById('cPit');
    if (cp) {
      cp.classList.toggle('on', p.pitRequest || p.pitT > 0);
      cp.classList.toggle('hot', !!(sh && (sh.k === 'sc' || sh.k === 'under' || sh.k === 'under2')));
      cp.querySelector('i').textContent = p.pitT > 0 ? '정비 중' : p.pitCount >= 3 ? '불가' : p.pitRequest ? '예약됨'
        : sh && sh.k === 'sc' ? 'SC · 손실 40%' : sh && (sh.k === 'under' || sh.k === 'under2') ? '언더컷' : (p.dmg > 15 ? '정비 포함' : '이번 랩');
    }
    const cpush = document.getElementById('cPushN');
    if (cpush) cpush.textContent = R.call.push > 0 ? R.call.push + '회' : '없음';
    const csave = document.getElementById('cSaveN');
    if (csave) csave.textContent = R.call.save > 0 ? R.call.save + '회' : '없음';
    const cb = document.getElementById('cPush');
    if (cb) cb.classList.toggle('on', p.mode === 'attack');
    const cs = document.getElementById('cSave');
    if (cs) cs.classList.toggle('on', p.mode === 'save');
    /* ---- v1.6: nitro gauge, start button, pit timing bar, combo chip ---- */
    const cBst = document.getElementById('cBoost');
    if (cBst) {
      const nv = clamp(R.nitro || 0, 0, 100);
      const ng = document.getElementById('ngBar');
      if (ng) ng.style.width = nv.toFixed(1) + '%';
      const bn = document.getElementById('cBoostN');
      if (bn) bn.textContent = p.boostT > 0 ? '가속 중!' : Math.round(nv) + '%';
      cBst.classList.toggle('ready', nv >= 50 && !(p.boostT > 0));
      cBst.classList.toggle('on', p.boostT > 0);
    }
    const stB = document.getElementById('cStart');
    if (stB) {
      const show = R.phase === 'grid' || (R.goT != null && (R.t - R.goT) < 0.5 * (R.timeScale || 1));
      stB.classList.toggle('show', !!show && !p.dnf);
      stB.classList.toggle('hit', !!R.startBoost);
      stB.textContent = R.startBoost ? '⚡ 로켓 스타트!' : '⚡ 스타트!';
    }
    const callsEl = document.getElementById('calls');
    if (callsEl) {
      const inBox = p.pitT > 0 && (p.pitProg || 0) > 0.18 && (p.pitProg || 0) < 0.84;
      callsEl.classList.toggle('pit', inBox);
      if (inBox) {
        const mk = this.pitMark();
        const pm = document.getElementById('pmMark');
        if (pm) pm.style.left = (mk * 100).toFixed(1) + '%';
        const hit = !!(R.pitMini && R.pitMini.hit);
        const go = document.getElementById('pmGo');
        if (go) go.textContent = hit ? '-1.2초 로켓 피트!' : '골드 존에 맞춰 탭!';
      }
    }
    const cc = document.getElementById('comboChip');
    if (cc) {
      const onC = (R.combo || 0) >= 2 && (R.t - (R.comboT == null ? -99 : R.comboT)) < 10;
      cc.textContent = onC ? ((R.combo >= 3 ? R.combo + 'x STREAK' : R.combo + 'x COMBO') + ' · ₩' + Math.round(R.comboBonus || 0).toLocaleString('ko-KR')) : '';
      cc.classList.toggle('on', onC);
    }
    /* ---- v1.7 battle chip: who, how close, and which side ---- */
    const bc = document.getElementById('battleChip');
    if (bc) {
      const B = R.battle;
      const onB = !!(B && !p.dnf && R.phase !== 'grid');
      const isRv = !!(onB && R.rivalName && B.car.name === R.rivalName);
      bc.textContent = onB ? (isRv ? '⚔ 라이벌 ' : '⚔ ') + B.car.name + ' ' + B.gapS.toFixed(2) + '초 ' + (B.ahead ? '앞' : '뒤') +
        (R.battleN ? ' · ' + R.battleW + '승' + R.battleL + '패' : '') : '';
      bc.classList.toggle('on', onB);
      bc.classList.toggle('rival', isRv);
    }
    // hint
    const hint = document.getElementById('hintChip');
    if (hint) {
      const h = this.strat ? this.strat.text : this.hint(R);
      hint.textContent = h || '';
      hint.style.opacity = h ? '1' : '0';
      hint.className = 'hintChip' + (this.strat ? ' hot' : '');
    }
    // pause overlay
    const po = document.getElementById('pauseOv');
    if (po) po.classList.toggle('on', APP.paused);
    document.querySelectorAll('.sp[data-val]').forEach(b => b.classList.toggle('on', Number(b.dataset.val) === APP.speedMul));
    const pz = document.getElementById('rPause');
    if (pz) pz.textContent = APP.paused ? '▶' : '❚❚';
    // lap graph
    const lc = document.getElementById('lapCv');
    if (lc && now - (this.lastGraph || 0) > 180) { this.lastGraph = now; drawLapGraph(lc, R, APP.dpr || 1); }
  },
  hint(R) {
    const p = R.player;
    if (p.pitT > 0) return '피트 정비 중';
    if (p.dmg >= DMG.danger) return '손상 위험 — 피트에서 정비하세요';
    if (R.sc.active) return '세이프티카 — 지금 피트가 이득입니다';
    if (R.weather.raining && !TIRE[p.tyre.comp].slick) return '인터로 달리는 중 — 마르면 슬릭으로 교체';
    if (R.weather.raining && TIRE[p.tyre.comp].slick && p.lap >= (R.weather.rainStart || 0)) return '슬릭으로 젖은 노면 — 피트 인 또는 아껴라';
    if (R.weather.wet > 0.09 && !R.weather.raining && TIRE[p.tyre.comp].slick) return '노면이 마르는 중 — 곧 그립이 돌아옵니다';
    if (R.weather.wet > 0.09 && !R.weather.raining && !TIRE[p.tyre.comp].slick) return '마르는 트랙 — 슬릭으로 바꿀 타이밍';
    if (p.wear > 0.8) return '타이어가 위험합니다 — 피트 인';
    const ahead = findAhead(R, p, 40);
    if (ahead && ahead.pitT > 0) return '앞차가 피트인 — 지금이 푸시 기회';
    if (ahead && p.press > 0.6) return '추월 기회 — 푸시로 밀어붙이기';
    if (p.lap >= R.laps - 2) return '마지막 랩 — 아끼지 말고 밀어라';
    return '';
  },
  finish(R) {
    if (APP.gpMode) {
      const out = finishGP(R);
      if (!out) return;
      setTimeout(() => UI.renderGPResult(out), 550);
      return;
    }
    const out = finishRunRound(R);
    if (!out) return;
    APP.race = R;
    /* a finishing car gets a moment of confetti on the track before the
       result screen takes over */
    setTimeout(() => UI.renderResult(out), R.player.dnf ? 550 : 1700);
  },
  /* the pit timing marker: a needle sweeping the bar, gold in the middle */
  pitMark() {
    const t = (typeof performance !== 'undefined' ? performance.now() : 0);
    return (Math.sin(t / 190) + 1) / 2;
  },
  achToast(id) {
    const a = ACHS.find(x => x.id === id);
    if (!a) return;
    /* inline at the top of the page, so it never covers the standings */
    const host = document.querySelector('#stage .scroller');
    if (!host) return;
    const d = document.createElement('div');
    d.className = 'achBanner';
    d.innerHTML = `<b>업적 달성</b><span>${esc(a.name)}</span>`;
    host.insertBefore(d, host.firstChild);
    setTimeout(() => d.classList.add('on'), 30);
    setTimeout(() => {
      d.classList.add('out');
      setTimeout(() => d.remove(), 420);
    }, 2600);
  }
};

function nDmgText(p) {
  if (p.dmg >= DMG.danger) return '위험';
  if (p.dmg >= DMG.warn) return '주의';
  return '';
}

/* what a car is doing, as one badge for the running order */
function intentBadge(c) {
  if (c.dnf) return { ic: '', t: '' };
  if (c.pitT > 0) return { ic: '🔧', t: '피트' };
  if (c.dmg >= DMG.warn) return { ic: '⚠️', t: '손상' };
  if (c.draftOn) return { ic: '💨', t: '드래프트' };
  if (c.intent === 'push') return { ic: '🔥', t: '푸시' };
  if (c.intent === 'defend') return { ic: '🛡', t: '방어' };
  if (c.intent === 'save') return { ic: '🌱', t: '아낌' };
  if (c.intent === 'sc') return { ic: '🟡', t: '세이프티카' };
  return { ic: '', t: '' };
}
