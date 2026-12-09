/* ============ screens ============ */
'use strict';

const IMG = (k) => (window.PW_ASSETS && window.PW_ASSETS[k]) || '';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function dots(v, n) {
  n = n || 5;
  let s = '';
  for (let i = 0; i < n; i++) s += (i < v ? '●' : '○');
  return s;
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
      case 'codex': AUD.play('tap'); this.screenCodex(); break;
      case 'title': AUD.play('back'); this.screenTitle(); break;
      case 'pick-chassis': APP.pickChassis = id; AUD.play('tap'); this.refreshSeason(); break;
      case 'pick-driver': APP.pickDriver = id; AUD.play('tap'); this.refreshSeason(); break;
      case 'season-go': this.startSeason(); break;
      case 'opt': this.setOpt(key, val); break;
      case 'race-start': this.startRaceScreen(); break;
      case 'speed': APP.speedMul = Number(val); AUD.play('tap'); RACEUI.sync(APP.race); break;
      case 'pause': APP.paused = !APP.paused; AUD.play('tap'); RACEUI.sync(APP.race); break;
      case 'quit-race': this.confirmQuit(); break;
      case 'call-pit': if (callPit()) RACEUI.sync(APP.race); break;
      case 'call-push': if (callMode('attack')) RACEUI.sync(APP.race); break;
      case 'call-save': if (callMode('save')) RACEUI.sync(APP.race); break;
      case 'part': this.takePart(id); break;
      case 'skip-part': AUD.play('tap'); this.afterReward(); break;
      case 'next-race': AUD.play('tap'); this.nextAfterResult(); break;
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
    const M = APP.meta;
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
          <div class="tRow">
            <button class="btn mini ghost" data-act="garage">차고 · ★${M.trophies}</button>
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
    newSeason({ seed: APP.seedPick || Math.floor(Math.random() * 1e9), chassis: APP.pickChassis, driver: APP.pickDriver, season: 1 });
    APP.setup = null;
    this.screenSetup();
  },

  /* ---------- 프리 레이스: 예고 + 세팅 ---------- */
  screenSetup() {
    const run = APP.run;
    if (!run) { this.screenTitle(); return; }
    APP.screen = 'setup';
    AUD.bgm('menu');
    const track = trackById(run.tracks[run.round]);
    const T = buildTrack(track);
    if (!APP.setup) APP.setup = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' };
    if (!APP.setup.pitSet) APP.setup = null;
    if (!APP.setup) {
      APP.setup = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one', pitSet: 1 };
    }
    const st = APP.setup;
    const rows = [
      ['engine', '엔진'], ['tyre', '타이어'], ['aero', '에어로'], ['fuel', '연료'], ['pit', '피트']
    ].map(([k, label]) => {
      const opts = SETUP_DEF[k].map(v => {
        const on = st[k] === v;
        const L = SETUP_LABEL[k][v];
        return `<button class="opt ${on ? 'on' : ''}" data-act="" data-key="${k}" data-val="${v}"
          onclick="UI.setOpt('${k}','${v}')"><b>${L[0]}</b><i>${L[1]}</i></button>`;
      }).join('');
      return `<div class="sRow"><div class="sLabel">${label}</div><div class="sOpts c${SETUP_DEF[k].length}">${opts}</div></div>`;
    }).join('');
    const pred = predictedGrid(run, track, st);
    const straight = Math.round(T.straightFrac * 5);
    const cornerNeed = 5 - straight;
    const wearNeed = clamp(Math.round(track.wear * 3.4), 1, 5);
    const ovNeed = clamp(Math.round(track.overtake * 3.2), 1, 5);
    const rainChance = track.rain;
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <button class="back" data-act="title">←</button>
          <div class="hdTitle">R${run.round + 1} / 8<small>시즌 ${run.season} · ${run.points}점 · 계약선 ${CUT[Math.min(run.round, 7)]}</small></div>
          <div class="chip">★ ${APP.meta.trophies}</div>
        </header>
        <div class="scroller">
          <div class="poster" id="poster">
            <div class="posterBg" id="posterBg"></div>
            <div class="posterInner">
              <div class="pNum">${run.round + 1}</div>
              <div class="pName">${esc(track.name)}</div>
              <canvas class="minimap" id="miniCv"></canvas>
              <div class="pMeta"><span>${(track.len / 1000).toFixed(1)} km</span><span>${lapsFor(track)}랩</span><span class="${rainChance >= 30 ? 'warn' : ''}">비 ${rainChance}%</span></div>
            </div>
          </div>
          <p class="blurb">${esc(track.blurb)}</p>
          <div class="need">
            <span>직선 <b>${dots(straight)}</b></span>
            <span>코너 <b>${dots(cornerNeed)}</b></span>
            <span>마모 <b>${dots(wearNeed)}</b></span>
            <span>추월 <b>${dots(ovNeed)}</b></span>
          </div>
          <h2 class="sec">세팅 <small>레이스는 알아서 달립니다</small></h2>
          <div class="setup">${rows}</div>
          <div class="predict">
            <div class="pBig">페이스 <b>P${pred.pos}</b></div>
            <div class="pSmall">예상 랩 ${fmtTime(pred.lap)} · 최고 상대 ${fmtTime(pred.best)}<br>${pred.pos <= 3 ? '속도는 시상대권입니다' : pred.pos <= 6 ? '포인트권 속도입니다' : '전략으로 뒤집어야 합니다'}</div>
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
    APP.setup[k] = v;
    AUD.play('tap');
    this.screenSetup();
  },

  /* ---------- 레이스 ---------- */
  startRaceScreen() {
    const R = startRace(APP.setup);
    APP.screen = 'race';
    AUD.init(); AUD.resume(); AUD.bgm('race');
    const run = APP.run;
    const track = trackById(run.tracks[run.round]);
    this.mount(`
      <section class="screen race" id="raceScr">
        <div class="rTop">
          <div class="rRound">R<b>${run.round + 1}</b><span>/8</span></div>
          <div class="rLap">LAP <b id="rLap">1</b><span>/${R.laps}</span></div>
          <div class="rWx" id="rWx">건조</div>
          <div class="rSpd">
            <button data-act="speed" data-val="1" class="sp on">1×</button>
            <button data-act="speed" data-val="2" class="sp">2×</button>
            <button data-act="speed" data-val="4" class="sp">4×</button>
            <button data-act="pause" class="sp pz" id="rPause">❚❚</button>
          </div>
        </div>
        <div class="mapWrap"><canvas id="map"></canvas>
          <div class="wxNote" id="wxNote"></div>
          <div class="hintChip" id="hintChip"></div>
        </div>
        <div class="focus"><canvas id="focusCv"></canvas></div>
        <div class="side">
          <div class="radio" id="rRadio"><span class="rTag">라디오</span><span id="rText">…</span></div>
          <ol class="tower" id="tower"></ol>
          <div class="rNotes">
            <div><span>타이어</span><b id="nTyre">—</b></div>
            <div class="bar"><i id="nTyreBar" style="width:100%"></i></div>
            <div><span>연료</span><b id="nFuel">—</b></div>
            <div class="bar"><i id="nFuelBar" style="width:100%"></i></div>
            <div><span>피트 계획</span><b id="nPlan">—</b></div>
          </div>
          <div class="rInfo">
            <div><b id="iLast">—</b><span>내 랩</span></div>
            <div><b id="iBest">—</b><span>베스트</span></div>
            <div><b id="iPos">—</b><span>순위</span></div>
            <div><b id="iPit">0</b><span>피트</span></div>
          </div>
          <div class="calls">
            <button class="call" data-act="call-pit" id="cPit"><b>피트 인</b><i>이번 랩</i></button>
            <button class="call" data-act="call-push" id="cPush"><b>푸시</b><i id="cPushN">2회</i></button>
            <button class="call" data-act="call-save" id="cSave"><b>아껴라</b><i id="cSaveN">2회</i></button>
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
    RACEUI.init(R);
    if (APP.trackNameEl) { }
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
    const T = buildTrack(out.track);
    const a = out.analysis;
    const rows = a ? a.rows.map(r => {
      const neg = r.v < 0; // negative = faster than rival (good)
      const w = Math.min(100, Math.abs(r.v) / Math.max(1.2, Math.abs(a.rows[0].v) + 2) * 100);
      return `<div class="whyRow">
        <span class="wk">${r.k}</span>
        <span class="wv ${neg ? 'good' : 'bad'}">${r.v >= 0 ? '+' : '−'}${Math.abs(r.v).toFixed(2)}초</span>
        <span class="wbar"><i class="${neg ? 'good' : 'bad'}" style="width:${w}%"></i></span>
      </div>`;
    }).join('') : '';
    const rivalLabel = out.pos === 1 ? '2위와의 차이' : '우승자와의 차이';
    const gapTxt = a ? `${a.gap >= 0 ? '+' : '−'}${Math.abs(a.gap).toFixed(2)}초` : '';
    const partRng = mulberry32((APP.race ? APP.race.seed : 1) + 999);
    const offers = partOffers(partRng, run.round);
    const partCards = offers.map(p => `
      <button class="partCard r${p.rar}" data-act="part" data-id="${p.id}">
        <img class="pIcon" src="${IMG('ic_' + (p.slot === 'engine' ? 'engine' : p.slot === 'tyre' ? 'tyre' : p.slot === 'aero' ? 'wing' : 'chassis'))}" alt="">
        <div class="pName">${esc(p.name)}</div>
        <div class="pSlot">${slotName(p.slot)}${p.rar >= 2 ? ' · 희귀' : ''}</div>
        <div class="pMods">${modText(p.mod)}</div>
        <div class="pTrait">${esc(p.trait)}</div>
      </button>`).join('');
    const standings = Object.entries(run.standings).map(([k, v]) => ({ name: k === '__player' ? driverById(run.driver).name : k, pts: v, me: k === '__player' }))
      .sort((x, y) => y.pts - x.pts).slice(0, 5);
    this.mount(`
      <section class="screen pad">
        <header class="hd">
          <div class="hdTitle">${esc(out.track.name)}<small>R${run.round} / 8 · ${fmtWx(APP.race)}</small></div>
          <div class="chip">★ ${APP.meta.trophies}</div>
        </header>
        <div class="scroller">
          <div class="resHero">
            <div class="resPos"><small>${out.dnf ? '리타이어' : 'FINISH'}</small><b>P${10 - 0 + (out.dnf ? 10 : out.pos) === 10 && out.dnf ? '—' : (out.dnf ? '—' : out.pos)}</b></div>
            <div class="resMeta">
              <div class="rmBig">+${out.pts}<span>점</span></div>
              <div class="rmSub">상금 ${out.prize.toLocaleString()} · ★${out.trophies}</div>
              <div class="rmCut">시즌 ${run.points}점 <span>/ 계약선 ${CUT[Math.min(run.round - 1, 7)]}</span></div>
            </div>
          </div>
          <div class="cutBar"><i style="width:${Math.min(100, run.points / CUT[7] * 100)}%"></i><b style="left:${CUT[Math.min(run.round - 1, 7)] / CUT[7] * 100}%"></b></div>
          <canvas class="posGraph" id="posGraph"></canvas>
          <h2 class="sec">왜 이렇게 됐나 <small>${rivalLabel} ${gapTxt}</small></h2>
          <div class="why">${rows}</div>
          <p class="whynote">${whyNote(a, out)}</p>
          <h2 class="sec">부품 3택 1 <small>하나를 골라 차에 답니다</small></h2>
          <div class="partList">${partCards}</div>
          <div class="standings">
            <h3>시즌 순위</h3>
            ${standings.map((s, i) => `<div class="sRow2 ${s.me ? 'me' : ''}"><span>${i + 1}</span><b>${esc(s.name)}</b><i>${s.pts}</i></div>`).join('')}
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
    if (APP.newAch) { setTimeout(() => { RACEUI.achToast(APP.newAch); APP.newAch = null; }, 400); }
  },
  takePart(id) {
    const p = partById(id);
    if (!p) return;
    AUD.play('ok');
    applyPart(p);
    this.afterReward();
  },
  afterReward() {
    const out = APP.pending;
    const run = APP.run;
    if (isCutFailed()) { this.screenEnd(false); return; }
    if (run.round >= SEASON_RACES) { this.screenEnd(true); return; }
    APP.setup = null;
    this.screenSetup();
  },
  nextAfterResult() { AUD.play('tap'); this.afterReward(); },

  /* ---------- 시즌 종료 ---------- */
  screenEnd(passed) {
    APP.screen = 'end';
    const run = APP.run;
    const sum = seasonSummary();
    const won = sum.pos === 1;
    if (passed) { APP.meta.seasons = Math.max(APP.meta.seasons, run.season + 1); if (!APP.meta.achs.season) APP.meta.achs.season = 1; }
    if (won) APP.meta.achs.champ = 1;
    if (!run.history.some(h => h.dnf)) APP.meta.achs.nodnf = 1;
    const M = APP.meta;
    const canBuy = UNLOCKS.filter(u => !hasUnlock(u)).slice(0, 3);
    AUD.play(passed ? 'win' : 'lose');
    this.mount(`
      <section class="screen pad">
        <div class="scroller center">
          <div class="endKick">${passed ? 'SEASON COMPLETE' : 'CONTRACT ENDED'}</div>
          <h1 class="endTitle">${passed ? (won ? '챔피언' : '시즌 완주') : '계약 종료'}</h1>
          <div class="endPos">${sum.pos}<small>위 / 10</small></div>
          <p class="endLine">${passed
        ? (won ? '당신의 세팅이 시즌을 지배했습니다.' : `최종 ${run.points}점. 계약선 ${CUT[7]}점을 넘었습니다.`)
        : `최종 ${run.points}점. 계약선 ${CUT[Math.min(run.round - 1, 7)]}점에 닿지 못했습니다.`}</p>
          <div class="endStats">
            <div><b>${run.points}</b><span>시즌 포인트</span></div>
            <div><b>★${run.trophies}</b><span>이번 시즌 트로피</span></div>
            <div><b>${run.history.filter(h => h.pos === 1).length}</b><span>우승</span></div>
          </div>
          <h2 class="sec">차고 해금</h2>
          <div class="unlockList">
            ${canBuy.length ? canBuy.map(u => `<div class="unlock ${hasUnlock(u) ? 'have' : ''}">
              <div class="ulMain"><b>${esc(u.name)}</b><i>${esc(u.desc)}</i></div>
              <button class="btn mini ${M.trophies >= u.cost ? '' : 'off'}" data-act="buy" data-id="${u.kind}:${u.id}">★ ${u.cost}</button>
            </div>`).join('') : '<p class="dim">모든 해금을 열었습니다.</p>'}
          </div>
          <p class="dim small">보유 트로피 ★${M.trophies}</p>
        </div>
        <div class="foot">
          <button class="btn ghost" data-act="end-title">타이틀</button>
          <button class="btn red big" data-act="end-next">다음 시즌</button>
        </div>
      </section>`);
    saveMeta();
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
    } else {
      body = ACHS.map(a => `<div class="cxRow ${M.achs[a.id] ? 'got' : 'locked'}">
        <div class="cxName">${esc(a.name)}<i>${esc(a.desc)}</i></div>
        <div class="cxNum">${M.achs[a.id] ? '달성' : '—'}</div>
      </div>`).join('');
    }
    const tabs = [['track', '트랙'], ['driver', '드라이버'], ['part', '부품'], ['ach', '업적']]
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
  if (R.weather.wet > 0.4) return '젖은 노면';
  if (R.weather.wet > 0.12) return '노면 습함';
  return '건조';
}
function whyNote(a, out) {
  if (!a) return '';
  const worst = a.rows.slice().filter(r => r.k !== '교통·실수').sort((x, y) => y.v - x.v)[0];
  if (!worst) return '';
  if (worst.v <= 0.4) return '모든 항목에서 밀리지 않았습니다. 세팅이 트랙에 맞았습니다.';
  return `가장 큰 손실은 ${worst.k}(${worst.v.toFixed(1)}초). 다음 레이스에서 이 항목을 줄여야 합니다.`;
}

/* ---------- race HUD ---------- */
const RACEUI = {
  R: null, lastOrder: '', lastRadio: '', lastTower: 0, started: false,
  init(R) {
    this.R = R;
    this.lastOrder = ''; this.lastRadio = ''; this.lastTower = 0;
    this.layout();
    requestAnimationFrame(() => this.layout());
    const p = R.player;
    document.getElementById('rLap').textContent = '1';
    this.sync(R);
    RACEUI.achToast && null;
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
        const avail = Math.max(150, scr.clientHeight - 330);
        const hh = clamp(Math.round(w / aspect + 26), 160, avail);
        scr.style.setProperty('--mapH', hh + 'px');
      } else {
        scr.style.removeProperty('--mapH');
      }
    }
    ['map', 'focusCv'].forEach(id => {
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
    if (p.lap !== R._lastLap && p.lap > 0 && !p.finished && p.lap < R.laps) {
      R._lastLap = p.lap;
      R.banner = { text: 'LAP ' + (p.lap + 1), t0: performance.now(), dur: 850 };
    }
    const wx = document.getElementById('rWx');
    if (wx) wx.textContent = R.weather.wet > 0.45 ? '폭우' : R.weather.wet > 0.15 ? '비' : R.weather.type === 'cloud' ? '흐림' : '건조';
    const wxNote = document.getElementById('wxNote');
    if (wxNote) {
      const w = R.weather;
      if (w.rainLap != null && !w.raining) {
        const left = Math.max(0, w.rainLap - p.lap);
        wxNote.textContent = left > 0 ? `비 ${left}랩 뒤` : '비 곧 도착';
        wxNote.style.opacity = '1';
      } else if (w.raining && w.wet < 0.5) { wxNote.textContent = '노면 젖는 중'; wxNote.style.opacity = '1'; }
      else { wxNote.style.opacity = '0'; }
    }
    // radio
    const radio = R.radio[R.radio.length - 1];
    const rt = document.getElementById('rText');
    if (rt && radio && radio.text !== this.lastRadio) {
      this.lastRadio = radio.text;
      rt.textContent = radio.text;
      document.getElementById('rRadio').classList.remove('pop');
      void document.getElementById('rRadio').offsetWidth;
      document.getElementById('rRadio').classList.add('pop');
      AUD.play('radio');
    }
    // tower
    const now = performance.now();
    const ordKey = R.order.map(c => c.id + ':' + c.pos + (c.pitT > 0 ? 'p' : '')).join(',');
    if (now - this.lastTower > 120 || ordKey !== this.lastOrder) {
      this.lastTower = now; this.lastOrder = ordKey;
      const tw = document.getElementById('tower');
      if (tw) {
        const lead = R.order[0];
        tw.innerHTML = R.order.map(c => {
          let gap = '';
          if (c === lead) gap = 'LEAD';
          else if (c.dnf) gap = 'OUT';
          else {
            const d = (progOf(R, lead) - progOf(R, c)) / Math.max(18, c.v || 40);
            gap = '+' + d.toFixed(1);
          }
          return `<li class="${c.isPlayer ? 'me' : ''} ${c.dnf ? 'out' : ''}">
            <span class="tp">${c.pos}</span>
            <span class="tn">${esc(c.name)}</span>
            <span class="tt">${c.pitT > 0 ? 'PIT' : TIRE[c.tyre.comp].short}</span>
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
      document.getElementById('nFuel').textContent = Math.round(fl * 100) + '%';
      document.getElementById('nFuelBar').style.width = (fl * 100) + '%';
      const planned = R.plan ? R.plan.laps.slice(R.plan.done) : [];
      document.getElementById('nPlan').textContent = planned.length
        ? '다음 피트 ' + planned[0] + '랩' : (p.pitCount ? '피트 완료' : '무피트');
    }
    // calls
    const cp = document.getElementById('cPit');
    if (cp) {
      cp.classList.toggle('on', p.pitRequest || p.pitT > 0);
      cp.querySelector('i').textContent = p.pitT > 0 ? '정비 중' : p.pitCount >= 3 ? '불가' : p.pitRequest ? '예약됨' : '이번 랩';
    }
    const cpush = document.getElementById('cPushN');
    if (cpush) cpush.textContent = R.call.push > 0 ? R.call.push + '회' : '없음';
    const csave = document.getElementById('cSaveN');
    if (csave) csave.textContent = R.call.save > 0 ? R.call.save + '회' : '없음';
    const cb = document.getElementById('cPush');
    if (cb) cb.classList.toggle('on', p.mode === 'attack');
    const cs = document.getElementById('cSave');
    if (cs) cs.classList.toggle('on', p.mode === 'save');
    // hint
    const hint = document.getElementById('hintChip');
    if (hint) {
      const h = this.hint(R);
      hint.textContent = h || '';
      hint.style.opacity = h ? '1' : '0';
    }
    // pause overlay
    const po = document.getElementById('pauseOv');
    if (po) po.classList.toggle('on', APP.paused);
    document.querySelectorAll('.sp[data-val]').forEach(b => b.classList.toggle('on', Number(b.dataset.val) === APP.speedMul));
    const pz = document.getElementById('rPause');
    if (pz) pz.textContent = APP.paused ? '▶' : '❚❚';
  },
  hint(R) {
    const p = R.player;
    if (p.pitT > 0) return '피트 정비 중';
    if (R.sc.active) return '세이프티카 — 지금 피트가 이득';
    if (R.weather.rainLap != null && !R.weather.raining && R.weather.rainLap - p.lap <= 2) return '비가 옵니다 — 인터 타이어로 갈 준비';
    if (p.wear > 0.8) return '타이어가 위험합니다 — 피트 인';
    const ahead = findAhead(R, p, 40);
    if (ahead && ahead.pitT > 0) return '앞차가 피트인 — 지금이 푸시 기회';
    if (ahead && p.press > 0.6) return '추월 기회 — 푸시로 밀어붙이기';
    if (p.lap >= R.laps - 2) return '마지막 랩 — 아끼지 말고 밀어라';
    return '';
  },
  finish(R) {
    const out = finishRunRound(R);
    if (!out) return;
    APP.race = R;
    setTimeout(() => UI.renderResult(out), 550);
  },
  achToast(id) {
    const a = ACHS.find(x => x.id === id);
    if (!a) return;
    const d = document.createElement('div');
    d.className = 'achToast';
    d.innerHTML = `<b>업적 달성</b>${esc(a.name)}`;
    document.body.appendChild(d);
    setTimeout(() => d.classList.add('on'), 30);
    setTimeout(() => { d.classList.remove('on'); setTimeout(() => d.remove(), 500); }, 2400);
  }
};
