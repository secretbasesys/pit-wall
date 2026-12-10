import sys, os, statistics
sys.path.insert(0, "/workspace/work/pit-wall/tools")
from pw import *
JS = r"""
(n) => {
  const out = [];
  function pick(track){
    const st = {engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit: track.wear>1.15?'two':'one'};
    if (track.overtake < 0.7) st.aero='high';
    if (track.wear < 0.9 && track.len > 3800) st.tyre='S';
    return st;
  }
  for (let i=0;i<n;i++){
    newSeason({seed: 3000+i*11, chassis:'coupe', driver:'han', season:1});
    const run = APP.run;
    const track = trackById(TRACKS[i % TRACKS.length].id);
    run.tracks[0] = track.id;
    const R = startRace(pick(track), {track:track});
    let k=0; while(R.phase!=='done'&&k<90000){stepRace(R,0.05);k++;}
    out.push({t:track.id, pos:R.result.dnf?11:R.result.pos, dmg:Math.round(R.player.dmg),
              time:R.player.finished?+R.player.finishTime.toFixed(1):null, pit:R.player.pitCount,
              sc:R.stats.sc, mk:R.stats.mistakes||0});
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg, "file:///workspace/work/pit-v11/index.html")
    a = pg.evaluate(JS, 40)
    open_game(pg, "file:///workspace/work/pit-wall/index.html")
    c = pg.evaluate(JS, 40)
    b.close()
for tag, rows in (("v11", a), ("v12", c)):
    pos = [r["pos"] for r in rows]
    print("%s avg %.2f win %.0f%% pod %.0f%% dnf %d dmg %.1f sc %d mk %.1f" % (
        tag, statistics.mean(pos), 100*pos.count(1)/len(pos), 100*sum(1 for x in pos if x<=3)/len(pos),
        pos.count(11), statistics.mean([r["dmg"] for r in rows]),
        sum(1 for r in rows if r["sc"]), statistics.mean([r["mk"] for r in rows])))
print()
for x, y in zip(a, c):
    print("%-9s v11 P%-2d dmg%2d pit%d sc%d mk%.0f | v12 P%-2d dmg%2d pit%d sc%d mk%.0f" % (
        x["t"], x["pos"], x["dmg"], x["pit"], x["sc"], x["mk"], y["pos"], y["dmg"], y["pit"], y["sc"], y["mk"]))
