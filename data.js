// Shared game data: weapons, difficulty, characters (roster), Malayalam messages.

export const WEAPONS = [
  { id: 'blaster', name: 'Water Blaster', icon: '💧', rate: 0.11, dmg: 7, mag: 30, reserve: 90, reload: 1.4, spread: 0.012, range: 130, kind: 'hit', color: 0x6fd8ff },
  { id: 'launcher', name: 'Coconut Launcher', icon: '🥥', rate: 0.85, dmg: 60, radius: 3.6, speed: 38, grav: 14, mag: 4, reserve: 8, reload: 2.0, kind: 'proj', color: 0x6b4423 },
  { id: 'rocket', name: 'Firecracker Rocket', icon: '🧨', rate: 1.25, dmg: 85, radius: 4.4, speed: 34, grav: 0, mag: 2, reserve: 4, reload: 2.4, kind: 'proj', color: 0xff5a2a },
];

export const GRENADES = {
  bomb: { name: 'Coconut Bomb', icon: '🥥', fuse: 3.0, radius: 5.2, dmg: 75 },
  smoke: { name: 'Smoke Pot', icon: '🏺', fuse: 1.6, radius: 5.5 },
};

export const DIFF = {
  easy: { sigma: 0.085, react: 0.7, dmg: 0.5, rate: 1.5, speed: 6.0 },
  medium: { sigma: 0.055, react: 0.45, dmg: 0.65, rate: 1.2, speed: 6.8 },
  hard: { sigma: 0.032, react: 0.28, dmg: 0.85, rate: 1.0, speed: 7.4 },
};

export const BOT_NAMES = ['Kuttappan', 'Babu', 'Raju', 'Sunny', 'Mani', 'Shibu', 'Jose', 'Vinu', 'Anil', 'Sajan', 'Kannan', 'Pappan'];

export const KO_MSGS = [['അടിപൊളി!', 'Adipoli!'], ['പൊളിച്ചു!', 'Polichu!'], ['ആഹാ!', 'Aaha!'], ['ഇതാണ് മോനേ!', 'Ithaanu mone!'], ['കലക്കി!', 'Kalakki!']];
export const DEATH_MSGS = [['അയ്യോ!', 'Ayyo!'], ['പോയി!', 'Poyi!'], ['ചതിച്ചല്ലോ!', 'Chathichallo!']];
export const STREAK_MSGS = { 2: ['ഡബിൾ!', 'Double KO'], 3: ['ഹാട്രിക്!', 'Hat-trick!'], 5: ['രാജാവ്!', 'Unstoppable!'] };

export const SHIRT_COLORS = [0x2d6cdf, 0xe0b020, 0x2faa5a, 0xd23f7a, 0x7a4be0, 0xd9342b, 0x20b2aa, 0xf08a24, 0xffffff, 0x222222];
export const BOTTOM_COLORS = [0xf6f0de, 0x222222, 0x2e86c1, 0x2faa5a, 0xd23f7a, 0xe0b020, 0x7a3b1d, 0x7a4be0];

export const ROSTER = [
  { id: 'appu', name: 'Appu', tag: 'The all-rounder', opts: { skin: 0xb9794c, shirt: 0x2d6cdf, bottomStyle: 'mundu', bottom: 0xf6f0de, hairStyle: 'short', mustache: true } },
  { id: 'meenu', name: 'Meenu', tag: 'Set-mundu sharpshooter', opts: { skin: 0xc88a5c, shirt: 0x1f9d6b, bottomStyle: 'saree', bottom: 0xf6efdc, border: 0xd9a521, hairStyle: 'braid', flowers: true, female: true, sash: true, build: 0.94 } },
  { id: 'kuttan', name: 'Kuttan', tag: 'Small, quick and cheeky', opts: { skin: 0xb97b50, shirt: 0xf08a24, bottomStyle: 'shorts', bottom: 0x2a3f8f, hairStyle: 'short', hat: 'cap', hatColor: 0xd9342b, scale: 0.82 } },
  { id: 'mathai', name: 'Mathai Chettan', tag: 'Old but dangerous', opts: { skin: 0xa8714a, shirt: 0xf4f4f4, bottomStyle: 'mundu', bottom: 0xfffbf0, hair: 0xeeeeee, hairStyle: 'short', mustache: true, glasses: true, build: 0.97 } },
  { id: 'shaji', name: 'Shaji Annan', tag: 'Auto-rickshaw driver', opts: { skin: 0xb0744a, shirt: 0xc2a55a, bottomStyle: 'lungi', bottom: 0x2a4d9c, hairStyle: 'short', mustache: true } },
  { id: 'biju', name: 'Biju', tag: 'Backwater fisherman', opts: { skin: 0x9a6238, shirt: 0xc83a3a, vest: true, bottomStyle: 'lungi', bottom: 0x2e86c1, hat: 'towel', hatColor: 0xffffff, mustache: true } },
  { id: 'sneha', name: 'Sneha', tag: 'Sevens football star', opts: { skin: 0xc48458, shirt: 0xf5c518, stripes: 0x1c4fb8, bottomStyle: 'pants', bottom: 0x1d2433, hairStyle: 'bun', female: true, build: 0.94 } },
  { id: 'rocky', name: 'Rocky', tag: 'The tank', opts: { skin: 0xa9693f, shirt: 0xb8281e, vest: true, bottomStyle: 'mundu', bottom: 0x222222, border: 0xc0392b, hairStyle: 'bald', mustache: true, scale: 1.07, build: 1.2 } },
  { id: 'anu', name: 'Anu', tag: 'Tea-estate scout', opts: { skin: 0xb8784c, shirt: 0x3da35d, bottomStyle: 'mundu', bottom: 0xe9d9ae, hairStyle: 'braid', hat: 'scarf', hatColor: 0xf29a2e, female: true, build: 0.94 } },
  { id: 'gopi', name: 'Gopi Chettan', tag: 'Chaya master', opts: { skin: 0xb67a4c, shirt: 0xa0522d, apron: true, bottomStyle: 'mundu', bottom: 0xf6f0de, hat: 'cap', hatColor: 0xffffff, mustache: true, build: 1.12 } },
  { id: 'trooper', name: 'Trooper', tag: 'Green army jetpacker', opts: { skin: 0xc48a5e, shirt: 0x4b6b2e, vest: false, bottomStyle: 'pants', bottom: 0x3a4a24, hairStyle: 'short', hat: 'helmet', hatColor: 0x5a7a34, bighead: 1.18, scale: 0.95, build: 1.1 } },
  { id: 'ranger', name: 'Blue Ranger', tag: 'Cool-headed sniper', opts: { skin: 0xb9794c, shirt: 0x2850a8, bottomStyle: 'pants', bottom: 0x1d2a52, hairStyle: 'short', hat: 'helmet', hatColor: 0x3a63c4, bighead: 1.18, scale: 0.95, build: 1.1 } },
  { id: 'raider', name: 'Red Raider', tag: 'Charges in first', opts: { skin: 0xa9693f, shirt: 0xa82a22, bottomStyle: 'pants', bottom: 0x3a1a18, hairStyle: 'short', hat: 'helmet', hatColor: 0xc23a2e, mustache: true, bighead: 1.18, scale: 0.95, build: 1.15 } },
  { id: 'desert', name: 'Sandstorm', tag: 'Desert commando', opts: { skin: 0xc48458, shirt: 0xb8975a, bottomStyle: 'pants', bottom: 0x8a7340, hairStyle: 'short', hat: 'helmet', hatColor: 0xcdb070, bighead: 1.18, scale: 0.95, build: 1.1 } },
  { id: 'ninja', name: 'Shadow', tag: 'Night-ops stealth', opts: { skin: 0xb0744a, shirt: 0x24262e, bottomStyle: 'pants', bottom: 0x16171c, hairStyle: 'short', hat: 'helmet', hatColor: 0x30333d, female: true, bighead: 1.18, scale: 0.93, build: 1.05 } },
];

export function lookOpts(look) {
  const r = ROSTER[(look && look.c) | 0] || ROSTER[0];
  const o = { ...r.opts };
  if (look && look.shirt != null) o.shirt = look.shirt;
  if (look && look.bottom != null) o.bottom = look.bottom;
  return o;
}

// deterministic random bots from a seed (host and clients build identical bot lists)
export function makeBots(seed, count) {
  let s = (seed || 1) % 2147483647 || 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const names = BOT_NAMES.slice().sort(() => rnd() - 0.5);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: 'b' + (i + 1), name: names[i % names.length],
      look: { c: Math.floor(rnd() * ROSTER.length), shirt: rnd() < 0.6 ? SHIRT_COLORS[Math.floor(rnd() * SHIRT_COLORS.length)] : null, bottom: null },
    });
  }
  return out;
}
