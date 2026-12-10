#!/usr/bin/env python3
"""v1.4 screenshots + the one thing they must prove: the season summary and the
record room show the real 10-car standings, wins and podiums (not a phantom
11th place from a doubled table)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

OUT = "/workspace/work/pit-wall/final"

JS_SEASON = r"""
() => {
  localStorage.removeItem('pitwall_meta_v1'); localStorage.removeItem('pitwall_run_v1');
  loadMeta();
  APP.meta.trophies = 0;
  const log = [];
  /* four seasons, so the record room is a record room and not one row */
  for (let season = 0; season < 4; season++) {
    const chassis = ['coupe', 'cigar', 'junior', 'coupe'][season];
    APP.meta.seasons = season + 1;
    newSeason({ seed: 1234 + season * 77, chassis: chassis, driver: 'han', season: season + 1 });
    const run = APP.run;
    for (let r = 0; r < 8; r++) {
      const track = trackById(run.tracks[run.round]);
      const st = { engine: 'normal', tyre: 'M', aero: track.overtake < 0.7 ? 'high' : 'mid',
                   fuel: 'mid', pit: track.wear >= 1.12 ? 'two' : 'one' };
      const R = startRace(st);
      let n = 0;
      while (R.phase !== 'done' && n < 90000) {
        stepRace(R, 0.05); n++;
        const p = R.player;
        if (R.sc.active && p.pitT <= 0 && !p.pitRequest && p.pitCount < 2 && p.lap >= 1 && p.lap < R.laps - 2
            && R.plan.done < R.plan.laps.length) { p.pitRequest = true; callPit(); }
        if (p.pitT <= 0 && R.call.push > 0 && p.mode !== 'attack' && p.lap < R.laps - 1 && p.wear < 0.4) {
          const ah = findAhead(R, p, 24); if (ah) callMode('attack');
        }
        if (p.pitT <= 0 && R.call.save > 0 && p.mode !== 'save' && p.wear > 0.78) callMode('save');
      }
      const out = finishRunRound(R);
      log.push({ season: season + 1, track: track.id, pos: out.pos, dnf: out.dnf, pts: out.pts });
      const offers = partOffers(mulberry32(77 + r + season * 13), run.round).filter(p => !(run.own || []).includes(p.id));
      if (offers.length && r < 7) applyPart(offers[0]);
      const sp = sponsorOffers(run)[0];
      if (sp && !run.sponsor) signSponsor(sp.id);
      if (isCutFailed()) break;
    }
    const passed = !isCutFailed() && run.points >= CUT[SEASON_RACES - 1];
    UI.screenEnd(passed);
    if (season < 3) { if (passed) lastGood = run; continue; }
    var lastRun = run, lastPassed = passed;
  }
  const run = lastRun;
  const sum = seasonSummary();
  const rec = seasonRecord(run, true);
  const wins = run.history.filter(h => !h.dnf && h.pos === 1).length;
  const pods = run.history.filter(h => !h.dnf && h.pos <= 3).length;
  const pts = Object.entries(run.standings).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  const meIdx = pts.findIndex(x => x.k === '__player') + 1;
  return { log, passed: lastPassed, sum: { pos: sum.pos, n: sum.order.length, order: sum.order }, rec,
           hall: (APP.meta.hall || []).length,
           check: { wins, pods, meIdx, tableSize: Object.keys(run.standings).length, points: run.points } };
}
"""

JS_READ = r"""
() => {
  const q = (s) => document.querySelector(s);
  const rows = [...document.querySelectorAll('.endStand .sRow2')].map(r => r.innerText.replace(/\n/g, ' '));
  return {
    pos: q('.endPos') ? q('.endPos').innerText.replace(/\n/g, ' ') : '',
    stats: q('.endStats') ? q('.endStats').innerText.replace(/\n/g, ' ') : '',
    rows,
    meRow: (() => { const m = q('.endStand .sRow2.me'); return m ? m.innerText.replace(/\n/g, ' ') : ''; })(),
    overflow: (() => { const d = document.documentElement; return { sw: d.scrollWidth, iw: window.innerWidth }; })()
  };
}
"""

JS_HALL = r"""
() => {
  UI.screenHall();
  const rows = [...document.querySelectorAll('.hRow')].map(r => r.innerText.replace(/\n/g, ' '));
  return { rows, head: document.querySelector('.hallHead').innerText.replace(/\n/g, ' ') };
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    data = pg.evaluate(JS_SEASON)
    pg.evaluate("(p) => UI.screenEnd(p)", data["passed"])
    pg.wait_for_timeout(500)
    read = pg.evaluate(JS_READ)
    pg.evaluate("() => { const s = document.querySelector('.scroller'); if (s) s.scrollTop = 0; }")
    pg.wait_for_timeout(150)
    pg.screenshot(path=OUT + "/v14_end.png")
    hall = pg.evaluate(JS_HALL)
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + "/v14_hall.png")
    b.close()

print("errors:", errs[:3])
rec, chk, read = data["rec"], data["check"], read
print("season log:", data["log"])
print("record:", {k: rec[k] for k in ("season", "pts", "pos", "wins", "pods", "bestLap", "races", "parts", "sponsors")})
print("independent:", chk)
print("summary order:", [(o["name"], o["pts"]) for o in data["sum"]["order"]])
print("end screen:", read)
print("hall:", hall["head"], "|", hall["rows"][:2])

ok = True
def chk_(name, cond, extra=""):
    global ok
    if not cond:
        ok = False
        print("FAIL", name, extra)
chk_("table has 10 rows", chk["tableSize"] == 10, chk["tableSize"])
chk_("summary pos == independent rank", data["sum"]["pos"] == chk["meIdx"], (data["sum"]["pos"], chk["meIdx"]))
chk_("pos <= 10", data["sum"]["pos"] <= 10, data["sum"]["pos"])
chk_("wins match history", rec["wins"] == chk["wins"], (rec["wins"], chk["wins"]))
chk_("podiums match history", rec["pods"] == chk["pods"], (rec["pods"], chk["pods"]))
chk_("end headline matches the record", ("%d위 / 10" % data["sum"]["pos"]) in read["pos"], read["pos"])
chk_("end lists 10 rows", len(read["rows"]) == 10, len(read["rows"]))
chk_("player row highlighted", bool(read["meRow"]), read["meRow"])
chk_("no horizontal overflow", read["overflow"]["sw"] <= read["overflow"]["iw"] + 1, read["overflow"])
chk_("hall lists every season", len(hall["rows"]) == data["hall"] and data["hall"] == 4, (len(hall["rows"]), data["hall"]))
chk_("hall numbers the seasons", all(("시즌 %d" % (i + 1)) in r for i, r in enumerate(reversed(hall["rows"]))), [r[:12] for r in hall["rows"]])
chk_("hall shows wins/podiums", ("우승 %d" % rec["wins"]) in hall["rows"][0], hall["rows"][:1])
chk_("hall shows points", (str(rec["pts"]) + "점") in hall["rows"][0], hall["rows"][:1])
print("PASS" if ok else "CHECK FAILURES")
