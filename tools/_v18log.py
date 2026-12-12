import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
JS = r"""
() => {
  const out=[];
  for (const seed of [7001, 7013, 9100]) {
    newSeason({seed, chassis:'coupe', driver:'han', season:1});
    const r=APP.run; const t=trackById(r.tracks[r.round]);
    const R=startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let n=0; while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}
    out.push({seed, track:t.id, laps:R.laps, pos:R.result.pos, dnf:!!R.result.dnf,
      battles:R.result.battles, max:+(R.battleMax||0).toFixed(1),
      log:(R.battleLog||[]).map(x=>x.name+' '+x.dur+'s '+(x.win?'W':'L')+' L'+x.lap)});
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg)
    print(json.dumps(pg.evaluate(JS), ensure_ascii=False, indent=1))
    b.close()
