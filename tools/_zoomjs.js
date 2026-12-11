() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player, T = R.T;
  let n = 0; while (p.lap < 2 && n < 90000) { stepRace(R, 0.05); n++; }
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  const base = T.len * 0.52;
  const list = [p, ...free.slice(0,4)];
  const offs = [0, 15, 30, 62, 94], lanes = [0, 0.9, -0.9, 0.4, -0.4];
  list.forEach((c,i) => { c.lap = 2; c.s = base - offs[i]; c.pitT = 0; c.pitRequest = false;
    c.lane = lanes[i]; c.laneT = c.lane; c.v = 50; c.vPrev = 50; });
  free.slice(4).forEach((c,i) => { c.lap = 2; c.s = (base - 400 - i*120 + T.len) % T.len; });
  for (let k = 0; k < 5; k++) stepRace(R, 0.05);
  R.banner = null; R.pops.length = 0;
  RACEUI.sync(R);
  return 1;
}
