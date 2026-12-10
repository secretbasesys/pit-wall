import sys, os, subprocess, json
sys.path.insert(0, "/workspace/work/pit-wall/tools")
from pw import *
JS = r"""
() => {
  const out = [];
  for (let s=0;s<6;s++){
    newSeason({seed: 1234+s*77, chassis:'coupe', driver:'han', season:1});
    const run = APP.run;
    const track = trackById(run.tracks[run.round]);
    const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let n=0; while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}
    out.push({track:track.id, pos:R.result.pos, time:+(R.player.finishTime||0).toFixed(2),
              laps:R.player.laps.map(l=>+l.t.toFixed(2)), pit:R.player.pitCount, dmg:Math.round(R.player.dmg),
              grid:R.gridPos, parts:run.parts.join(',')});
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg, "file:///workspace/work/pit-v11/index.html")
    a = pg.evaluate(JS)
    open_game(pg, "file:///workspace/work/pit-wall/index.html")
    c = pg.evaluate(JS)
    b.close()
for x, y in zip(a, c):
    print("%-8s v11 P%-2d %7.1f pit%d dmg%2d grid%d | v12 P%-2d %7.1f pit%d dmg%2d grid%d" % (
        x["track"], x["pos"], x["time"], x["pit"], x["dmg"], x["grid"],
        y["pos"], y["time"], y["pit"], y["dmg"], y["grid"]))
    print("   laps v11", x["laps"][:6])
    print("   laps v12", y["laps"][:6])
