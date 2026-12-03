'use strict';

function backRank(index) {
  let n = index;
  const back = Array(8).fill('');
  back[(n % 4) * 2 + 1] = 'B';
  n = Math.floor(n / 4);
  back[(n % 4) * 2] = 'B';
  n = Math.floor(n / 4);
  let empty = back.map((piece, i) => piece ? -1 : i).filter((i) => i >= 0);
  back[empty[n % 6]] = 'Q';
  n = Math.floor(n / 6);
  empty = back.map((piece, i) => piece ? -1 : i).filter((i) => i >= 0);
  const pairs = [];
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) pairs.push([a, b]);
  const [a, b] = pairs[n % 10];
  back[empty[a]] = 'N';
  back[empty[b]] = 'N';
  empty = back.map((piece, i) => piece ? -1 : i).filter((i) => i >= 0).sort((x, y) => x - y);
  back[empty[0]] = 'R';
  back[empty[1]] = 'K';
  back[empty[2]] = 'R';
  return back;
}

const all = Array.from({ length: 960 }, (_, id) => backRank(id).join(''));
if (new Set(all).size !== 960) throw new Error('Some Chess960 positions are duplicated');
for (const rank of all) {
  const bishops = [...rank].map((p, i) => p === 'B' ? i : -1).filter((i) => i >= 0);
  const rooks = [...rank].map((p, i) => p === 'R' ? i : -1).filter((i) => i >= 0);
  const king = rank.indexOf('K');
  if (bishops.length !== 2 || bishops[0] % 2 === bishops[1] % 2) throw new Error(`Invalid bishops: ${rank}`);
  if (!(rooks[0] < king && king < rooks[1])) throw new Error(`King is not between rooks: ${rank}`);
  if ([...rank].filter((p) => p === 'Q').length !== 1) throw new Error(`Invalid queen count: ${rank}`);
  if ([...rank].filter((p) => p === 'N').length !== 2) throw new Error(`Invalid knight count: ${rank}`);
}
if (all[518] !== 'RNBQKBNR') throw new Error('Scharnagl index 518 must be the standard starting position');
console.log('OK: 960 unique positions, bishops on opposite colors, king between rooks, standard index 518 verified.');
