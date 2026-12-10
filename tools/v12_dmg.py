import sys, os, statistics
sys.path.insert(0, "/workspace/work/pit-wall/tools")
from pw import *
JS = r"""
(n) => {
  const out = [];
  function pick(track){
    const st = {engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit: track.wear>1.15?'two':'one'};
    if (track.overtake < 0.7) st.aero='high';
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
      dev:Math.round(R.player.dev||0), devN:R.player.devN||0, spd:Math.round(R.player.spd||0), mkd:Math.round(R.player.mkd||0)});
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg, "file:///workspace/work/pit-v11/index.html")
    a = pg.evaluate(JS, 30)
    open_game(pg, "file:///workspace/work/pit-wall/index.html")
    c = pg.evaluate(JS, 30)
    b.close()
for tag, rows in (("v11", a), ("v12", c)):
    print("%s avg pos %.2f dmg %.1f | contact %.1f (%d hits) | spin %.1f | mistake %.1f" % (
        tag, statistics.mean([r["pos"] for r in rows]), statistics.mean([r["dmg"] for r in rows]),
        statistics.mean([r["dev"] for r in rows]), statistics.mean([r["devN"] for r in rows]),
        statistics.mean([r["spd"] for r in rows]), statistics.mean([r["mkd"] for r in rows])))
