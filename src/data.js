/* ============ PIT WALL · data ============ */
'use strict';

const PAL = {
  paper: '#efe6d2', paper2: '#e4d7bb', paper3: '#d5c5a2', cream: '#f8f1de',
  ink: '#1b1712', ink2: '#463c2e', ink3: '#6d5f4b',
  red: '#cf3a2b', red2: '#9e2a1e', teal: '#1d5f77', teal2: '#14465a',
  gold: '#d99a2b', gold2: '#b2791a', green: '#4a6b3a'
};

const TIRE = {
  S: { id: 'S', name: '소프트', short: 'S', dry: 1.12, damp: 0.76, wet: 0.52, wear: 1.40, color: '#cf3a2b', slick: 1 },
  M: { id: 'M', name: '미디엄', short: 'M', dry: 1.000, damp: 0.735, wet: 0.50, wear: 1.00, color: '#d99a2b', slick: 1 },
  H: { id: 'H', name: '하드', short: 'H', dry: 0.955, damp: 0.715, wet: 0.49, wear: 0.66, color: '#f2ead8', slick: 1 },
  I: { id: 'I', name: '인터', short: 'I', dry: 0.845, damp: 1.010, wet: 0.955, wear: 0.95, color: '#4a8f3a', slick: 0 },
  W: { id: 'W', name: '풀웻', short: 'W', dry: 0.770, damp: 0.955, wet: 1.050, wear: 0.85, color: '#1d5f77', slick: 0 }
};

/* wet-surface stages used by the HUD, radar and the tyre model */
const WSTAGE = [
  { id: 'dry', name: '건조', col: '#d8c9a6' },
  { id: 'drying', name: '마름', col: '#c9b98f' },
  { id: 'damp', name: '습함', col: '#5c7f8d' },
  { id: 'wet', name: '젖음', col: '#1d5f77' },
  { id: 'flood', name: '폭우', col: '#14465a' }
];
function wetStage(w) {
  if (w >= 0.52) return 4;
  if (w >= 0.24) return 3;
  if (w >= 0.09) return 2;
  if (w >= 0.02) return 1;
  return 0;
}

/* chassis: base stats 0..100 */
const CHASSIS = [
  { id: 'cigar', name: '시가', sub: '직선의 왕', img: 'car_cigar', power: 64, aero: 44, chassis: 48,
    trait: '직선에서 가장 빠르다', unlock: 0 },
  { id: 'coupe', name: '쿠페', sub: '균형형', img: 'car_coupe', power: 54, aero: 54, chassis: 54,
    trait: '어디서나 무난하다', unlock: 0 },
  { id: 'junior', name: '주니어', sub: '가벼운 몸', img: 'car_junior', power: 46, aero: 58, chassis: 56,
    trait: '타이어를 덜 먹는다', unlock: 0 },
  { id: 'wedge', name: '쐐기', sub: '코너 사냥꾼', img: 'car_wedge', power: 52, aero: 66, chassis: 44,
    trait: '코너에서 빠르다', unlock: 300 },
  { id: 'sedan', name: '세단', sub: '철인', img: 'car_sedan', power: 46, aero: 42, chassis: 68,
    trait: '잘 고장나지 않는다', unlock: 380 },
  { id: 'stock', name: '스톡', sub: '강철 심장', img: 'car_stock', power: 60, aero: 38, chassis: 62,
    trait: '힘으로 미는 차', unlock: 460 }
];

/* drivers: pace, wet, smooth, brave, cons */
const DRIVERS = [
  { id: 'han', name: '한도윤', img: 'dr_veteran', age: 44, pace: 68, wet: 72, smooth: 76, brave: 58, cons: 82,
    trait: '노련하다 · 실수가 적다', unlock: 0, fee: 3000 },
  { id: 'lia', name: '리아 페레스', img: 'dr_prodigy', age: 21, pace: 76, wet: 58, smooth: 52, brave: 74, cons: 48,
    trait: '빠르지만 들쭉날쭉', unlock: 0, fee: 5200 },
  { id: 'marco', name: '마르코 비안키', img: 'dr_rainmaster', age: 33, pace: 66, wet: 92, smooth: 64, brave: 62, cons: 70,
    trait: '비에서 강하다', unlock: 0, fee: 4800 },
  { id: 'emil', name: '에밀 뒤부아', img: 'dr_smooth', age: 36, pace: 64, wet: 62, smooth: 92, brave: 44, cons: 78,
    trait: '타이어를 아낀다', unlock: 0, fee: 4200 },
  { id: 'kang', name: '강태오', img: 'dr_aggressive', age: 27, pace: 72, wet: 54, smooth: 44, brave: 92, cons: 52,
    trait: '추월에 미쳐 있다', unlock: 0, fee: 5600 },
  { id: 'hart', name: '알렉산더 폰 하르트', img: 'dr_aristocrat', age: 39, pace: 62, wet: 66, smooth: 70, brave: 46, cons: 84,
    trait: '흔들리지 않는다', unlock: 0, fee: 3600 },
  { id: 'park', name: '박세운', img: 'dr_mechanic', age: 31, pace: 60, wet: 60, smooth: 66, brave: 56, cons: 74,
    trait: '기계를 이해한다 · 고장 -', unlock: 0, fee: 2600 },
  { id: 'raoul', name: '라울 멘데스', img: 'dr_champion', age: 34, pace: 84, wet: 70, smooth: 62, brave: 78, cons: 66,
    trait: '챔피언 · 모든 것이 빠르다', unlock: 260, fee: 13500 },
  { id: 'yuna', name: '서유나', img: 'dr_woman', age: 29, pace: 74, wet: 68, smooth: 60, brave: 70, cons: 72,
    trait: '차갑게 계산한다', unlock: 220, fee: 10800 },
  { id: 'ddol', name: '뚱보 보리스', img: 'dr_bigsmile', age: 41, pace: 58, wet: 50, smooth: 58, brave: 64, cons: 60,
    trait: '무거운 몸으로 버틴다', unlock: 0, fee: 1800 },
  { id: 'min', name: '민재우', img: 'dr_nervous', age: 19, pace: 70, wet: 56, smooth: 54, brave: 60, cons: 40,
    trait: '재능은 있지만 긴장한다', unlock: 0, fee: 4600 },
  { id: 'scar', name: '카이 뮐러', img: 'dr_scar', age: 42, pace: 66, wet: 74, smooth: 68, brave: 66, cons: 76,
    trait: '오래 살아남은 자', unlock: 0, fee: 4000 }
];

/* rivals: team, driver-id, base car */
/* every team keeps one body shape for the whole season, so a pack of cars
   reads as four different silhouettes and not ten copies of one */
const TEAMS = [
  { id: 'rosso', name: '로쏘 코르사', car: '시가', power: 60, aero: 50, chassis: 52, body: 'low' },
  { id: 'berga', name: '베르가모', car: '쿠페', power: 56, aero: 56, chassis: 52, body: 'wing' },
  { id: 'high', name: '하이랜드', car: '쐐기', power: 54, aero: 62, chassis: 46, body: 'high' },
  { id: 'kuro', name: '쿠로사와', car: '주니어', power: 50, aero: 58, chassis: 56, body: 'stub' },
  { id: 'atl', name: '애틀랜틱', car: '스톡', power: 62, aero: 42, chassis: 58, body: 'wing' },
  { id: 'monte', name: '몬테로사', car: '쿠페', power: 58, aero: 54, chassis: 54, body: 'low' },
  { id: 'blue', name: '블루버드', car: '시가', power: 58, aero: 48, chassis: 50, body: 'stub' },
  { id: 'grana', name: '그라나다', car: '쐐기', power: 50, aero: 60, chassis: 48, body: 'high' },
  { id: 'nord', name: '노르드 크라프트', car: '세단', power: 48, aero: 46, chassis: 62, body: 'wing' }
];

/* parts: slot engine|tyre|aero|chassis ; mod keys: power aero chassis wear pit reliab fuel */
const PARTS = [
  { id: 'e1', slot: 'engine', name: '표준 크랭크', rar: 0, mod: { power: 5 }, trait: '기본 엔진' },
  { id: 'e2', slot: 'engine', name: '트윈캠 헤드', rar: 1, mod: { power: 10, chassis: -2 }, trait: '회전수 +, 내구 -' },
  { id: 'e3', slot: 'engine', name: '슈퍼차저', rar: 2, mod: { power: 17, chassis: -5, fuel: 0.06 }, trait: '직선 강화 · 연료 많이 먹음' },
  { id: 'e4', slot: 'engine', name: '드라이 섬프', rar: 1, mod: { power: 6, chassis: 4 }, trait: '오일 압력 안정' },
  { id: 'e5', slot: 'engine', name: '리밋 엔진', rar: 2, mod: { power: 13, reliab: 0.4 }, trait: '고장 확률 절반' },
  { id: 'e6', slot: 'engine', name: '늑대의 심장', rar: 3, mod: { power: 22, chassis: -6, fuel: 0.05 }, trait: '전설 · 최강 출력' },
  { id: 't1', slot: 'tyre', name: '표준 타이어', rar: 0, mod: { aero: 2 }, trait: '기본 타이어' },
  { id: 't2', slot: 'tyre', name: '소프트 컴파운드', rar: 1, mod: { aero: 5, wear: 0.12 }, trait: '그립 + · 빨리 닳음' },
  { id: 't3', slot: 'tyre', name: '내마모 컴파운드', rar: 2, mod: { aero: -1, wear: -0.16 }, trait: '타이어 오래 간다' },
  { id: 't4', slot: 'tyre', name: '레인 마스터', rar: 2, mod: { aero: 1, wear: -0.06 }, trait: '젖은 노면 +8%' },
  { id: 't5', slot: 'tyre', name: '와이드 휠', rar: 1, mod: { aero: 4, chassis: -1, wear: 0.05 }, trait: '접지력 강화' },
  { id: 'a1', slot: 'aero', name: '표준 윙', rar: 0, mod: { aero: 4 }, trait: '기본 에어로' },
  { id: 'a2', slot: 'aero', name: '로우 드래그', rar: 1, mod: { aero: -2, power: 6 }, trait: '직선 +, 코너 -' },
  { id: 'a3', slot: 'aero', name: '하이 다운포스', rar: 1, mod: { aero: 9, power: -3 }, trait: '코너 +, 직선 -' },
  { id: 'a4', slot: 'aero', name: '그라운드 이펙트', rar: 3, mod: { aero: 14, power: -2 }, trait: '전설 · 코너의 지배자' },
  { id: 'a5', slot: 'aero', name: '카나드 세트', rar: 2, mod: { aero: 7, chassis: -1 }, trait: '앞머리 고정' },
  { id: 'a6', slot: 'aero', name: '저마모 에어로', rar: 2, mod: { aero: 3, wear: -0.11 }, trait: '공기를 흘려 타이어를 아낀다' },
  { id: 'c1', slot: 'chassis', name: '표준 프레임', rar: 0, mod: { chassis: 4 }, trait: '기본 섀시' },
  { id: 'c2', slot: 'chassis', name: '경량 튜브', rar: 1, mod: { chassis: -1, aero: 3, power: 2 }, trait: '가볍다' },
  { id: 'c3', slot: 'chassis', name: '강화 서스펜션', rar: 1, mod: { chassis: 8 }, trait: '노면 충격을 견딘다' },
  { id: 'c4', slot: 'chassis', name: '피트 크루 훈련', rar: 2, mod: { chassis: 3, pit: -1.8 }, trait: '피트 1.8초 단축' },
  { id: 'c5', slot: 'chassis', name: '브레이크 냉각', rar: 2, mod: { chassis: 5, aero: 2 }, trait: '제동 안정' },
  { id: 'c6', slot: 'chassis', name: '흑철 프레임', rar: 3, mod: { chassis: 14, reliab: 0.3 }, trait: '전설 · 부서지지 않는다' },
  { id: 'c7', slot: 'chassis', name: '연료 탱크 확장', rar: 2, mod: { chassis: 1, fuel: -0.10 }, trait: '연료를 아껴 적재 · 피트 없이 완주' }
];

/* ---- part synergies: two mounted parts that work together pay a bonus that
   neither one has on its own. They share slots, so a garage really forks:
   the soft-tyre package and the wet-master package cannot both be fitted. ---- */
const SYNERGIES = [
  { id: 'soft', name: '소프트 특화', need: '그립형 타이어 + 저마모 에어로',
    desc: '소프트 그립 +3.5% · 소프트 마모 −10%',
    eff: { softGrip: 0.035, softWear: -0.10 },
    test: (m) => !!(m.tyre && m.aero && (m.tyre.mod.aero || 0) >= 4 && (m.tyre.mod.wear || 0) > 0 && (m.aero.mod.wear || 0) <= -0.09) },
  { id: 'wet', name: '웨트 마스터', need: '내구 섀시 + 레인 마스터',
    desc: '젖은 노면 그립 +6% · 스핀 −25%',
    eff: { wetGrip: 0.06, spinMul: 0.75 },
    test: (m) => !!(m.chassis && m.tyre && (m.chassis.mod.chassis || 0) >= 5 && m.tyre.id === 't4') },
  { id: 'rocket', name: '직선 로켓', need: '고출력 엔진 + 로우 드래그',
    desc: '최고속 +1.0% · 연료 +4%',
    eff: { vmaxMul: 1.010, fuelAdd: 0.04 },
    test: (m) => !!(m.engine && m.aero && (m.engine.mod.power || 0) >= 15 && (m.aero.mod.power || 0) > 0) },
  { id: 'iron', name: '철벽', need: '강화 섀시 + 신뢰성 엔진',
    desc: '고장 −30% · 접촉 손상 −12%',
    eff: { dnfMul: 0.70, dmgMul: 0.88 },
    test: (m) => !!(m.chassis && m.engine && (m.chassis.mod.chassis || 0) >= 8 && (m.engine.mod.reliab || 0) > 0) },
  { id: 'long', name: '장거리 크루', need: '연료 탱크 + 저마모 에어로',
    desc: '연료 −8% · 마모 −6%',
    eff: { fuelAdd: -0.08, wearMul: 0.94 },
    test: (m) => !!(m.chassis && m.aero && (m.chassis.mod.fuel || 0) <= -0.08 && (m.aero.mod.wear || 0) <= -0.09) },
  { id: 'corner', name: '코너 사냥', need: '다운포스 에어로 + 브레이크 냉각',
    desc: '코너 그립 +2.5%',
    eff: { muMul: 1.025 },
    test: (m) => !!(m.aero && m.chassis && (m.aero.mod.aero || 0) >= 7 && m.chassis.id === 'c5') },
  /* v1.8: the three slot pairs that had no package of their own */
  { id: 'powergrip', name: '파워 그립', need: '고출력 엔진 + 와이드 휠',
    desc: '코너 탈출 그립 +2% · 타이어 마모 +4%',
    eff: { muMul: 1.02, wearMul: 1.04 },
    test: (m) => !!(m.engine && m.tyre && (m.engine.mod.power || 0) >= 13 && m.tyre.id === 't5') },
  { id: 'pitace', name: '피트 어택', need: '소프트 컴파운드 + 피트 크루 훈련',
    desc: '피트 −0.9초 · 소프트 그립 +1.5%',
    eff: { pitAdd: -0.9, softGrip: 0.015 },
    test: (m) => !!(m.tyre && m.chassis && m.tyre.id === 't2' && m.chassis.id === 'c4') },
  { id: 'cruise', name: '항속 세팅', need: '신뢰성 엔진 + 저마모 에어로',
    desc: '연료 −5% · 고장 −15%',
    eff: { fuelAdd: -0.05, dnfMul: 0.85 },
    test: (m) => !!(m.engine && m.aero && (m.engine.mod.reliab || 0) > 0 && (m.aero.mod.wear || 0) <= -0.09) }
];
function activeSynergies(parts) {
  const m = {};
  (parts || []).forEach(p => { if (p && p.slot && p.mod) m[p.slot] = p; });
  return SYNERGIES.filter(s => { try { return s.test(m); } catch (e) { return false; } });
}
function synergyEffects(parts) {
  const out = { vmaxMul: 1, wearMul: 1, muMul: 1, softGrip: 0, softWear: 0, wetGrip: 0,
    spinMul: 1, dnfMul: 1, dmgMul: 1, fuelAdd: 0, pitAdd: 0, list: [] };
  activeSynergies(parts).forEach(s => {
    const e = s.eff || {};
    out.vmaxMul *= e.vmaxMul || 1; out.wearMul *= e.wearMul || 1; out.muMul *= e.muMul || 1;
    out.softGrip += e.softGrip || 0; out.softWear += e.softWear || 0; out.wetGrip += e.wetGrip || 0;
    out.spinMul *= e.spinMul || 1; out.dnfMul *= e.dnfMul || 1; out.dmgMul *= e.dmgMul || 1;
    out.fuelAdd += e.fuelAdd || 0; out.pitAdd += e.pitAdd || 0;
    out.list.push(s);
  });
  return out;
}
/* the catalogue and one entry, for the screens and the tests (a function is
   reachable from the page's global scope; a const is not) */
function allSynergies() { return SYNERGIES; }
function synergyById(id) { return SYNERGIES.find(s => s.id === id) || null; }

const TRACKS = [
  { id: 'bay', name: '코발트 베이', bg: 'bg_bay', len: 3300, wear: 0.95, overtake: 1.15, corner: 1.0,
    rain: 20, unlock: 0, blurb: '긴 바닥 직선이 있는 해안 서킷. 엔진이 이긴다.',
    pts: [[80,600],[700,600],[850,570],[910,480],[880,390],[760,350],[600,330],[470,270],[380,180],[240,170],[120,250],[80,400]],
    rad: [55,50,170,60,50,220,260,70,45,55,60,70] },
  { id: 'canyon', name: '붉은 협곡', bg: 'bg_canyon', len: 3150, wear: 1.05, overtake: 1.0, corner: 1.0,
    rain: 10, unlock: 0, blurb: '각진 코너가 이어지는 사암 협곡. 제동과 견인이 답이다.',
    pts: [[90,600],[660,620],[730,560],[730,450],[580,440],[540,300],[590,190],[520,110],[400,140],[390,300],[310,380],[170,350],[95,440],[85,530]],
    rad: [40,50,40,40,35,50,60,60,60,45,60,70,80,60] },
  { id: 'city', name: '성벽의 도시', bg: 'bg_city', len: 2600, wear: 1.15, overtake: 0.55, corner: 1.0,
    rain: 25, unlock: 0, blurb: '돌담 사이 90도 코너 열두 개. 좁아서 추월이 거의 없다.',
    pts: [[120,620],[420,620],[420,430],[300,430],[300,300],[470,300],[470,470],[620,470],[620,270],[760,270],[760,470],[880,470],[880,600],[700,640],[300,640]],
    rad: [26,26,26,26,26,26,26,26,26,26,26,26,26,26,26] },
  { id: 'dunes', name: '모래 언덕', bg: 'bg_dunes', len: 3900, wear: 1.30, overtake: 0.9, corner: 1.0,
    rain: 5, unlock: 0, blurb: '모래가 타이어를 갈아먹는 다섯 개의 헤어핀.',
    pts: [[500,105],[597,247],[785,281],[657,403],[676,566],[500,500],[324,566],[343,403],[215,281],[403,247]],
    rad: [80,34,90,34,90,34,90,34,90,34] },
  { id: 'harbor', name: '야간 항구', bg: 'bg_harbor', len: 2900, wear: 1.0, overtake: 0.85, corner: 1.0,
    rain: 35, unlock: 0, blurb: '부두를 감싸는 야간 서킷. 시케인에서 순위가 뒤집힌다.',
    pts: [[80,600],[560,600],[560,470],[700,470],[700,600],[900,600],[900,300],[80,300]],
    rad: [45,35,35,35,35,45,50,50] },
  { id: 'snow', name: '설원 고개', bg: 'bg_snow', len: 3600, wear: 0.90, overtake: 1.1, corner: 0.86,
    rain: 55, unlock: 0, blurb: '눈이 자주 내리는 고속 고개. 노면이 미끄럽다.',
    pts: [[120,520],[300,620],[600,610],[800,480],[890,330],[820,205],[620,170],[400,205],[230,300],[130,400]],
    rad: [220,240,260,240,220,260,240,260,240,220] },
  { id: 'lake', name: '호수의 고리', bg: 'bg_lake', len: 4300, wear: 1.0, overtake: 1.0, corner: 1.0,
    rain: 30, unlock: 0, blurb: '가장 긴 랩. 피트 한 번의 손실이 크다.',
    pts: [[120,610],[880,600],[815,300],[500,150],[180,215]],
    rad: [70,110,130,150,120] },
  { id: 'mine', name: '폐광 트랙', bg: 'bg_mine', len: 2700, wear: 1.25, overtake: 0.7, corner: 1.0,
    rain: 15, unlock: 0, blurb: '버려진 채석장의 좁은 사각 코너. 차가 상한다.',
    pts: [[120,560],[360,560],[360,420],[470,420],[470,300],[340,300],[340,180],[600,180],[600,300],[700,300],[700,180],[860,180],[880,320],[860,460],[740,520],[560,470],[400,540],[240,600]],
    rad: [26,24,24,24,24,24,26,26,26,24,26,26,60,50,26,30,40,40] },
  { id: 'airstrip', name: '활주로', bg: 'bg_airstrip', len: 4100, wear: 0.80, overtake: 1.2, corner: 1.0,
    rain: 10, unlock: 250, blurb: '두 개의 긴 활주로 직선. 슬립스트림 싸움이 벌어진다.',
    pts: [[90,600],[830,600],[900,540],[830,470],[770,530],[700,470],[180,470],[110,400],[180,330],[760,330],[830,270],[890,210],[160,200],[90,270]],
    rad: [30,40,40,40,40,40,40,40,40,40,40,40,40,40] },
  { id: 'ridge', name: '끝없는 능선', bg: 'bg_ridge', len: 4600, wear: 1.10, overtake: 0.95, corner: 0.95,
    rain: 30, unlock: 400, blurb: '끝나지 않는 능선길. 체력과 인내의 서킷.',
    pts: [[80,600],[280,560],[380,620],[500,540],[620,620],[760,540],[900,600],[960,470],[880,370],[720,420],[600,320],[480,400],[360,300],[220,380],[100,420]],
    rad: [60,50,50,45,50,50,60,90,60,50,50,50,50,60,70] }
];

const WEATHER = {
  clear: { id: 'clear', name: '맑음', icon: 'sun' },
  cloud: { id: 'cloud', name: '흐림', icon: 'cloud' },
  shower: { id: 'shower', name: '소나기', icon: 'rain' },
  squall: { id: 'squall', name: '돌발 소나기', icon: 'rain' },
  storm: { id: 'storm', name: '폭우', icon: 'storm' }
};
/* a battle is two cars within this many seconds of each other */
const BATTLE_GAP = 0.5;

/* ---- v1.8: the day's track conditions ----
   even a dry race is not the same race twice. the surface is hot or cold
   (tyre wear), and the wind decides whether the slipstream is a weapon or a
   tax. both come from the race seed alone, so the setup screen and the race
   always agree, and today's grand prix keeps one fixed condition set. ---- */
const WIND = {
  calm: { id: 'calm', name: '무풍', desc: '바람 없음' },
  head: { id: 'head', name: '맞바람', desc: '직선 최고속 −0.6% · 슬립스트림 약화 · 연료 +4.5%' },
  tail: { id: 'tail', name: '뒷바람', desc: '직선 최고속 +0.6% · 슬립스트림 강화 · 연료 −1.5%' },
  cross: { id: 'cross', name: '옆바람', desc: '그립 −0.2% · 미끄러짐 위험 +12%' }
};
function condFor(seed, track) {
  const rng = mulberry32(((seed >>> 0) ^ 0x9e3779b9) >>> 0);
  const surf = 18 + Math.round(rng() * 28);          // 18 … 46 ℃
  const wr = rng();
  const wind = wr > 0.78 ? 'tail' : wr > 0.50 ? 'head' : wr > 0.36 ? 'cross' : 'calm';
  const kph = wind === 'calm' ? 0 : 5 + Math.round(rng() * 17);
  /* a hot surface takes more out of the tyre; a cold one lets it live */
  const wearMul = 1 + (surf - 30) * 0.0065;
  const w = WIND[wind];
  return {
    surf, wind, kph, wearMul,
    vmaxMul: wind === 'head' ? 0.994 : wind === 'tail' ? 1.006 : wind === 'cross' ? 0.998 : 1,
    muMul: wind === 'cross' ? 0.998 : 1,
    fuelMul: wind === 'head' ? 1.045 : wind === 'tail' ? 0.985 : wind === 'cross' ? 1.010 : 1,
    draftAdd: wind === 'head' ? -0.010 : wind === 'tail' ? 0.010 : 0,
    spinMul: wind === 'cross' ? 1.12 : 1
  };
}
function condTempWord(t) {
  return t >= 40 ? '뜨거운 노면' : t >= 32 ? '따뜻한 노면' : t >= 25 ? '보통 노면' : '차가운 노면';
}
function condWearPct(c) { return Math.round((c.wearMul - 1) * 100); }
/* the one line the pit wall reads out: what this surface and this wind ask of
   the setup, so the choice forks before the race and not after it */
function condAdvice(c) {
  const wp = Math.round((c.wearMul - 1) * 100);
  const wt = (wp >= 0 ? '+' : '−') + Math.abs(wp) + '%';
  const hot = c.wearMul >= 1.035, cold = c.wearMul <= 0.985;
  const tyre = hot ? '마모 ' + wt + ' — 하드나 1정지로 버티는 쪽이, 소프트 2정지보다 오래 갑니다.'
    : cold ? '마모 ' + wt + ' — 차가운 노면이라 소프트가 오래 살아, 2정지도 값어치가 있습니다.'
      : '노면이 무난해 어떤 컴파운드든 제 몫을 합니다.';
  const wind = c.wind === 'head' ? '맞바람 — 직선형(직선 강화)의 이점이 줄고 연료가 더 듭니다.'
    : c.wind === 'tail' ? '뒷바람 — 슬립스트림이 강해져 직선에서 붙는 쪽이 유리합니다.'
      : c.wind === 'cross' ? '옆바람 — 다운포스와 단단한 섀시가 차를 붙잡아 줍니다.'
        : '바람이 없어 공기 역학 변수는 없습니다.';
  return tyre + ' ' + wind;
}

const SETUP_DEF = {
  engine: ['save', 'normal', 'attack'],     // 연비 / 표준 / 푸시
  tyre: ['S', 'M', 'H'],
  aero: ['low', 'mid', 'high'],             // 직선 / 균형 / 다운포스
  fuel: ['light', 'mid', 'full'],           // 연료량
  pit: ['one', 'two', 'zero']               // 1정지 / 2정지 / 무피트
};
const SETUP_LABEL = {
  engine: { save: ['연비', '느리지만 연료를 아낀다'], normal: ['표준', '무난한 출력'], attack: ['푸시', '빠르지만 연료·타이어를 먹는다'] },
  tyre: { S: ['소프트', '빠르지만 빨리 닳는다'], M: ['미디엄', '표준'], H: ['하드', '느리지만 오래 간다'] },
  aero: { low: ['직선형', '최고속도 +, 코너 -'], mid: ['균형', '무난'], high: ['다운포스', '코너 +, 직선 -'] },
  fuel: { light: ['가볍게', '가장 빠름 · 보급 없으면 바닥'], mid: ['표준', '무난'], full: ['가득', '무겁지만 안전하다'] },
  pit: { one: ['1정지', '피트 한 번'], two: ['2정지', '두 번 · 스틴트마다 소프트 + 연료 보급'], zero: ['무피트', '피트 없이 끝까지'] }
};

/* team colours used on the map so bunched cars stay apart */
/* no reds here: red belongs to the player's car only */
const CAR_COLORS = ['#1d5f77', '#b2791a', '#4a6b3a', '#463c2e', '#2f6b4f', '#14465a', '#7a4a86', '#a86b2c', '#3a4f7a'];

/* sponsor contracts: sign one for the next race, get paid up front, bonus if the goal is met */
/* sponsor contracts run for three races: an up-front cheque, a bonus each
   race the goal is met, a completion bonus when two of the three land, and a
   penalty to walk away early */
const SPONSOR_TERM = 3;
const SPONSORS = [
  { id: 'penzan', name: '펜잔 오일', pay: 2200, goal: 'podium', bonus: 4200, pen: 0, final: 6000, line: '포디움(P3 이상)' },
  { id: 'corsa', name: '코르사 타이어', pay: 1800, goal: 'points', bonus: 2400, pen: 0, final: 3500, line: '포인트권(P6 이상)' },
  { id: 'veloce', name: '벨로체 모터', pay: 3600, goal: 'win', bonus: 7000, pen: 2500, final: 9000, line: '우승' },
  { id: 'ferro', name: '페로 스틸', pay: 1500, goal: 'finish', bonus: 1500, pen: 0, final: 2200, line: '완주' },
  { id: 'gulf', name: '걸프 드링크', pay: 900, goal: 'gain3', bonus: 3200, pen: 0, final: 4500, line: '그리드보다 3계단 상승' },
  { id: 'nova', name: '아틀리에 노바', pay: 2600, goal: 'clean', bonus: 3400, pen: 1200, final: 4800, line: '손상 15 이하로 완주' },
  { id: 'titan', name: '타이탄 공업', pay: 1200, goal: 'top8', bonus: 1900, pen: 0, final: 2600, line: 'P8 이상' }
];
const SPONSOR_GOAL = {
  podium: 'P3 이상', points: 'P6 이상', win: '우승', finish: '완주', gain3: '3계단 상승', clean: '손상 15 이하', top8: 'P8 이상'
};
function sponsorMet(sp, pos, grid, dnf, dmg) {
  if (!sp) return false;
  switch (sp.goal) {
    case 'podium': return !dnf && pos <= 3;
    case 'points': return !dnf && pos <= 6;
    case 'win': return !dnf && pos === 1;
    case 'finish': return !dnf;
    case 'gain3': return !dnf && (grid - pos) >= 3;
    case 'clean': return !dnf && dmg <= 15;
    case 'top8': return !dnf && pos <= 8;
  }
  return false;
}

/* fixed daily-grand-prix setup constraints */
const GP_MODS = [
  { id: 'tyreH', set: { tyre: 'H' }, label: '타이어 하드 고정' },
  { id: 'tyreM', set: { tyre: 'M' }, label: '타이어 미디엄 고정' },
  { id: 'oneStop', set: { pit: 'one' }, label: '1정지 고정' },
  { id: 'zeroPit', set: { pit: 'zero' }, label: '무피트 고정' },
  { id: 'lightFuel', set: { fuel: 'light' }, label: '연료 가볍게 고정' },
  { id: 'saveMode', set: { engine: 'save' }, label: '엔진 연비 모드 고정' },
  { id: 'pushMode', set: { engine: 'attack' }, label: '엔진 푸시 고정' }
];

/* damage model: contact adds it, damage retires the car only after warnings */
const DMG = { warn: 18, danger: 30, terminal: 40, repair: 20, repairTime: 5.2, dnfFrom: 34 };

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const PRIZE = [12000, 8000, 6000, 4500, 3500, 2800, 2200, 1700, 1300, 1000];
const SEASON_RACES = 8;
/* cumulative contract line after each race; early rounds are forgiving (miss = prize cut, not sacking) */
const CUT = [0, 6, 13, 22, 32, 44, 55, 66];
const CUT_GRACE = 3;

const ACHS = [
  { id: 'first', name: '첫 그리드', desc: '레이스를 한 번 치른다' },
  { id: 'win', name: '포디움 정상', desc: '레이스에서 우승한다' },
  { id: 'podium3', name: '시상대', desc: '포디움 3회' },
  { id: 'season', name: '시즌 완주', desc: '시즌 8레이스를 모두 달린다' },
  { id: 'cut', name: '계약 유지', desc: '시즌 컷을 통과한다' },
  { id: 'champ', name: '챔피언', desc: '시즌 1위로 끝낸다' },
  { id: 'rainwin', name: '비의 지배자', desc: '젖은 레이스에서 우승한다' },
  { id: 'drywin', name: '마른 트랙의 왕', desc: '타이어 교체 없이 우승한다' },
  { id: 'comeback', name: '역전', desc: '6위 이하에서 출발해 우승한다' },
  { id: 'tracks6', name: '여행자', desc: '서로 다른 트랙 6곳에서 달린다' },
  { id: 'alltrack', name: '전국 일주', desc: '트랙 10곳을 모두 달린다' },
  { id: 'troph500', name: '트로피 수집가', desc: '트로피 500개를 모은다' },
  { id: 's2', name: '무한 시즌', desc: '두 번째 시즌에 들어간다' },
  { id: 'nodnf', name: '철인', desc: '한 시즌을 리타이어 없이 끝낸다' },
  { id: 'part10', name: '튜너', desc: '부품 10종을 모아 본다' },
  { id: 'overtake20', name: '추월 본능', desc: '한 레이스에서 20번 추월한다' }
];

/* Korean particle after a name: the final consonant decides it, so the radio
   says "서유나를" and "강태오를", never "서유나을(를)" */
function josa(name, withBatchim, without) {
  const t = String(name || '').trim();
  const code = t ? t.charCodeAt(t.length - 1) : 0;
  const has = (code >= 0xac00 && code <= 0xd7a3) ? ((code - 0xac00) % 28) !== 0 : true;
  return t + (has ? withBatchim : without);
}

const RADIO = {
  green: ['그린 플래그! 가세요.', '레이스 시작. 타이어 온도 올립니다.'],
  overtake: ['좋아요, {p}위로 올라섰습니다!', '{n} 제쳤습니다. {p}위.', '깔끔한 추월! {p}위입니다.'],
  passed: ['{n}에게 자리를 내줬습니다. {p}위.', '밀렸습니다. {p}위로 내려갑니다.'],
  tyre: ['타이어가 떨어집니다. 피트 타이밍입니다.', '그립이 사라지고 있어요.'],
  rain: ['빗방울이 떨어집니다! 젖은 타이어가 필요합니다.', '비가 옵니다. 지금 들어갈까요?'],
  dry: ['비가 그쳤습니다. 노면이 마르고 있어요.', '트랙이 마르고 있습니다. 타이어를 바꿀 때입니다.'],
  dryDone: ['노면이 거의 말랐습니다. 슬릭으로 갈아타세요.', '트랙 건조. 지금이 교체 타이밍입니다.'],
  heading: ['이번 랩에 박스. 정비하고 나갑니다.', '피트 크루 준비. 타이어 교체합니다.'],
  sc: ['세이프티카 나왔습니다. 지금 피트가 이득입니다.', '세이프티카. 간격이 붙습니다.'],
  scIn: ['세이프티카 인. 다시 달립니다.', '재출발! 간격이 없습니다 — 밀어붙이세요.'],
  pit: ['박스 박스. 피트에 들어갑니다.', '타이어 교체 완료. 나갑니다.'],
  refuel: ['연료 보급 완료. 다시 가볍습니다.'],
  lean: ['연료가 부족합니다 — 연비 주행으로 전환합니다. 조금 느려집니다.'],
  fuel: ['연료가 부족합니다. 리미트 모드.'],
  contact: ['접촉! 차가 상했습니다.', '부딪혔습니다. 조심하세요.'],
  dmgWarn: ['차가 상했습니다. 피트에서 정비할 수 있습니다.', '손상이 쌓이고 있습니다. 정비가 필요합니다.'],
  dmgDanger: ['손상이 위험 수준입니다! 이대로면 리타이어합니다.', '더 가면 차가 버티지 못합니다. 정비하세요!'],
  repair: ['정비 완료. 차가 살아났습니다.'],
  spin: ['스핀! 트랙을 벗어났습니다.', '미끄러졌습니다. 차를 되찾았습니다.'],
  mist: ['아껴야 합니다. 이 타이어로는 오래 못 갑니다.'],
  choke: ['뒤에서 압박이 들어옵니다 — 라인을 지키세요.', '압박 속에서 브레이크가 늦었습니다!'],
  last: ['마지막 랩입니다. 전부 걸어야 합니다.'],
  fail: ['리타이어입니다... 차를 세웁니다.'],
  lead: ['선두입니다! 이대로 갑시다.'],
  /* rivals' moves, said out loud when they matter to the player */
  aiUnder: ['{n} 언더컷 피트인! 대응하려면 피트 인'],
  aiCover: ['{n} 대응 피트 — 커버하러 들어갑니다'],
  aiSc: ['{n} 세이프티카에 피트인'],
  /* v1.7: the weather turning into a decision, and the man in front of you */
  rainSoon: ['레이더에 소나기 — {n}랩 뒤 강한 비가 옵니다.', '{n}랩 뒤 비. 지금 들어가면 언더컷입니다.'],
  squall: ['돌발 소나기! 노면이 순식간에 젖습니다 — 지금 결정하세요.', '앞이 보이지 않습니다. 소나기입니다! 타이어를 바꿔야 합니다.'],
  rainNow: ['비가 시작됐습니다! 젖은 타이어로 갈아타야 합니다.', '빗방울입니다. 그립이 사라집니다.'],
  dryingSoon: ['비가 그칩니다 — 1랩이면 노면이 마르기 시작합니다.', '곧 마릅니다. 슬릭 타이밍을 재세요.'],
  dryNow: ['노면이 마릅니다. 슬릭으로 나가면 몇 초를 법니다.'],
  battle: ['{n} 접전 — 붙어 있습니다.', '{n} 바로 뒤에 붙었습니다. 라인을 지키세요.'],
  /* v1.8: how the fight ended, said once, only when it lasted */
  battleWin: ['접전 승리 — {n} 막아냈습니다.', '자리를 지켰습니다. {n} 떼어냈습니다.'],
  battleLost: ['접전 패 — {n}에게 자리를 내줬습니다.', '{n}에게 밀렸습니다. 다시 붙으세요.'],
  /* v2.0: the one name on the pit wall that is not just another car */
  rivalPass: ['라이벌 {n} 제쳤습니다! 이번 레이스 {p}위.', '라이벌을 앞섰습니다 — {n}, {p}위로 올라섭니다.'],
  rivalPassed: ['라이벌 {n}에게 자리를 내줬습니다. {p}위 — 다시 붙으세요.', '라이벌에게 밀렸습니다. {p}위입니다.']
};
