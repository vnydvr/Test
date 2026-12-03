'use strict';

const $ = (id) => document.getElementById(id);
const PIECE_GLYPHS = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'
};

class UciEngine {
  constructor() {
    this.worker = null;
    this.active = null;
    this.options = { eloMin: 1350, eloMax: 2850 };
    this.ready = false;
  }

  async init() {
    this.worker = new Worker('/stockfish-19-lite-single.js');
    this.worker.onmessage = (event) => this.onLine(String(event.data));
    this.worker.onerror = (event) => {
      const message = event && event.message ? event.message : 'ошибка Web Worker';
      if (this.active) {
        clearTimeout(this.active.timer);
        this.active.reject(new Error(message));
        this.active = null;
      }
    };

    const uciLines = await this.command('uci', (line) => line === 'uciok', 45000);
    const eloLine = uciLines.find((line) => line.startsWith('option name UCI_Elo '));
    if (eloLine) {
      const min = eloLine.match(/\bmin (\d+)/);
      const max = eloLine.match(/\bmax (\d+)/);
      if (min) this.options.eloMin = Number(min[1]);
      if (max) this.options.eloMax = Number(max[1]);
    }

    this.send('setoption name UCI_Chess960 value true');
    this.send('setoption name UCI_LimitStrength value true');
    await this.command('isready', (line) => line === 'readyok', 15000);
    this.ready = true;
    return this.options;
  }

  onLine(raw) {
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      if (this.active) {
        this.active.lines.push(line);
        if (this.active.done(line)) {
          const task = this.active;
          clearTimeout(task.timer);
          this.active = null;
          task.resolve(task.lines);
        }
      }
    }
  }

  command(command, done, timeoutMs = 30000) {
    if (!this.worker) return Promise.reject(new Error('Stockfish ещё не запущен'));
    if (this.active) return Promise.reject(new Error('Движок занят предыдущей командой'));
    return new Promise((resolve, reject) => {
      const task = {
        lines: [], done, resolve, reject,
        timer: setTimeout(() => {
          if (this.active === task) this.active = null;
          reject(new Error('Истекло время ожидания ответа Stockfish'));
        }, timeoutMs)
      };
      this.active = task;
      this.worker.postMessage(command);
    });
  }

  send(command) {
    if (this.worker) this.worker.postMessage(command);
  }

  async setElo(value) {
    this.send(`setoption name UCI_Elo value ${value}`);
    await this.command('isready', (line) => line === 'readyok', 10000);
  }

  async positionAndFen(startFen, moves) {
    const suffix = moves.length ? ` moves ${moves.join(' ')}` : '';
    this.send(`position fen ${startFen}${suffix}`);
    const lines = await this.command('d', (line) => line.startsWith('Checkers:'), 15000);
    const fenLine = lines.find((line) => line.startsWith('Fen:'));
    if (!fenLine) throw new Error('Stockfish не вернул FEN позиции');
    return {
      fen: fenLine.slice(4).trim(),
      checkers: (lines.find((line) => line.startsWith('Checkers:')) || 'Checkers:').slice(9).trim()
    };
  }

  async legalMoves() {
    const lines = await this.command('go perft 1', (line) => line.startsWith('Nodes searched:'), 20000);
    return lines.map((line) => {
      const match = line.match(/^([a-h][1-8][a-h][1-8][qrbn]?):\s*\d+/i);
      return match ? match[1].toLowerCase() : null;
    }).filter(Boolean);
  }

  async bestMove(milliseconds = 950) {
    const lines = await this.command(`go movetime ${milliseconds}`, (line) => line.startsWith('bestmove '), 30000);
    const line = lines.find((entry) => entry.startsWith('bestmove '));
    if (!line) return null;
    const token = line.split(/\s+/)[1];
    return token && token !== '(none)' ? token.toLowerCase() : null;
  }

  stop() {
    if (this.worker) {
      this.worker.postMessage('stop');
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
  }
}

const state = {
  sf: new UciEngine(),
  startFen: '',
  currentFen: '',
  moves: [],
  legal: [],
  board: Array(64).fill(null),
  selected: null,
  lastMove: null,
  positionId: 0,
  elo: 1800,
  eloMin: 1350,
  eloMax: 2850,
  busy: true,
  ended: false,
  repetitions: new Map(),
  pendingPromotion: null
};

function scharnaglBackRank(index) {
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
  const combinations = [];
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) combinations.push([a, b]);
  const [a, b] = combinations[n % 10];
  back[empty[a]] = 'N';
  back[empty[b]] = 'N';

  empty = back.map((piece, i) => piece ? -1 : i).filter((i) => i >= 0).sort((x, y) => x - y);
  back[empty[0]] = 'R';
  back[empty[1]] = 'K';
  back[empty[2]] = 'R';
  return back;
}

function fenForScharnagl(index) {
  const back = scharnaglBackRank(index);
  const kingFile = back.indexOf('K');
  const rooks = back.map((piece, file) => piece === 'R' ? file : -1).filter((file) => file >= 0);
  const queenRook = rooks[0] < kingFile ? rooks[0] : rooks[1];
  const kingRook = rooks[0] > kingFile ? rooks[0] : rooks[1];
  const rights = String.fromCharCode(65 + kingRook) + String.fromCharCode(65 + queenRook)
    + String.fromCharCode(97 + kingRook) + String.fromCharCode(97 + queenRook);
  const rank = back.join('');
  return `${rank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${rank} w ${rights} - 0 1`;
}

function parseFen(fen) {
  const parts = fen.trim().split(/\s+/);
  const board = Array(64).fill(null);
  const ranks = parts[0].split('/');
  ranks.forEach((row, rowIndex) => {
    let file = 0;
    const rank = 7 - rowIndex;
    for (const char of row) {
      if (/[1-8]/.test(char)) file += Number(char);
      else board[rank * 8 + file++] = char;
    }
  });
  return {
    board,
    turn: parts[1] || 'w',
    castling: parts[2] || '-',
    ep: parts[3] || '-',
    halfmove: Number(parts[4] || 0),
    fullmove: Number(parts[5] || 1)
  };
}

function squareName(index) {
  return 'abcdefgh'[index & 7] + (Math.floor(index / 8) + 1);
}
function squareIndex(square) {
  return (Number(square[1]) - 1) * 8 + 'abcdefgh'.indexOf(square[0]);
}
function isWhite(piece) { return !!piece && piece === piece.toUpperCase(); }
function isKing(piece) { return piece && piece.toUpperCase() === 'K'; }
function isRook(piece) { return piece && piece.toUpperCase() === 'R'; }

function moveInfo(uci) {
  const from = squareIndex(uci.slice(0, 2));
  const to = squareIndex(uci.slice(2, 4));
  const piece = state.board[from];
  const target = state.board[to];
  const castle = isKing(piece) && isRook(target) && isWhite(piece) === isWhite(target)
    ? ((to & 7) > (from & 7) ? 'K' : 'Q') : null;
  return { uci, from, to, promotion: uci[4] || null, castle };
}

function positionKey(fen) {
  return fen.split(/\s+/).slice(0, 4).join(' ');
}
function countCurrentPosition(fen) {
  const key = positionKey(fen);
  state.repetitions.set(key, (state.repetitions.get(key) || 0) + 1);
  return state.repetitions.get(key);
}

function insufficientMaterial(board) {
  const material = [];
  board.forEach((piece, index) => {
    if (!piece || piece.toUpperCase() === 'K') return;
    material.push({ type: piece.toUpperCase(), squareColor: ((index & 7) + (index >> 3)) & 1 });
  });
  if (material.length === 0) return true;
  if (material.length === 1 && ['B', 'N'].includes(material[0].type)) return true;
  return material.every((piece) => piece.type === 'B')
    && material.every((piece) => piece.squareColor === material[0].squareColor);
}

function setStatus(message, indicator = 'ТВОЙ ХОД') {
  $('status').textContent = message;
  $('turn-indicator').textContent = indicator;
}
function setBusy(value) {
  state.busy = value;
  $('new-game').disabled = value;
  $('undo').disabled = value || state.moves.length < 2;
  $('elo-slider').disabled = value;
  $('castle-row').querySelectorAll('button').forEach((button) => button.disabled = value);
}
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add('hidden'), 2200);
}

function drawBoard() {
  const root = $('board');
  root.innerHTML = '';
  const legalFromSelected = state.selected === null ? [] : state.legal
    .map(moveInfo).filter((move) => move.from === state.selected && !move.castle);
  const destinations = new Map();
  for (const move of legalFromSelected) destinations.set(move.to, move);

  for (let rank = 7; rank >= 0; rank--) {
    for (let file = 0; file < 8; file++) {
      const index = rank * 8 + file;
      const square = document.createElement('button');
      square.type = 'button';
      square.className = `square ${(rank + file) % 2 === 0 ? 'light' : 'dark'}`;
      square.dataset.square = squareName(index);
      if (state.selected === index) square.classList.add('selected');
      if (state.lastMove && (state.lastMove.from === index || state.lastMove.to === index)) square.classList.add('last');

      const piece = state.board[index];
      if (piece) {
        const span = document.createElement('span');
        span.className = `piece ${isWhite(piece) ? 'white' : 'black'}`;
        span.textContent = PIECE_GLYPHS[piece] || '';
        square.appendChild(span);
      }
      if (destinations.has(index)) {
        const marker = document.createElement('span');
        marker.className = 'move-dot';
        if (piece) square.classList.add('capture');
        square.appendChild(marker);
      }
      square.addEventListener('click', () => onSquareTap(index));
      root.appendChild(square);
    }
  }
  renderCastleButtons();
}

function renderCastleButtons() {
  const container = $('castle-row');
  container.innerHTML = '';
  const castles = state.legal.map(moveInfo).filter((move) => move.castle && state.board[move.from] === 'K');
  const sides = [...new Set(castles.map((move) => move.castle))];
  sides.forEach((side) => {
    const move = castles.find((candidate) => candidate.castle === side);
    const button = document.createElement('button');
    button.className = 'castle-button';
    button.textContent = side === 'K' ? 'O-O · короткая рокировка' : 'O-O-O · длинная рокировка';
    button.addEventListener('click', () => playHumanMove(move.uci));
    container.appendChild(button);
  });
}

function onSquareTap(index) {
  if (state.busy || state.ended) return;
  const piece = state.board[index];
  const isFriendly = piece && isWhite(piece);

  if (state.selected !== null && state.selected !== index) {
    const candidates = state.legal.filter((uci) => uci.slice(0, 2) === squareName(state.selected)
      && uci.slice(2, 4) === squareName(index) && !moveInfo(uci).castle);
    if (candidates.length) {
      if (candidates.length > 1 && candidates.every((move) => move.length === 5)) {
        openPromotion(candidates);
      } else {
        playHumanMove(candidates[0]);
      }
      return;
    }
  }

  if (isFriendly) {
    state.selected = index;
    drawBoard();
  } else {
    state.selected = null;
    drawBoard();
  }
}

function openPromotion(candidates) {
  state.pendingPromotion = candidates;
  const container = $('promotion-options');
  container.innerHTML = '';
  const symbols = { q: '♕', r: '♖', b: '♗', n: '♘' };
  candidates.forEach((uci) => {
    const button = document.createElement('button');
    button.className = 'promotion-choice';
    button.textContent = symbols[uci[4]];
    button.addEventListener('click', () => {
      $('promotion-dialog').classList.add('hidden');
      playHumanMove(uci);
    });
    container.appendChild(button);
  });
  $('promotion-dialog').classList.remove('hidden');
}

async function playHumanMove(uci) {
  if (state.busy || state.ended) return;
  const info = moveInfo(uci);
  const fromName = squareName(info.from);
  const toName = info.castle ? (info.castle === 'K' ? 'g' : 'c') + fromName[1] : squareName(info.to);
  state.lastMove = { from: info.from, to: info.castle ? squareIndex(toName) : info.to };
  state.moves.push(uci);
  state.selected = null;
  setBusy(true);
  try {
    await refreshPosition();
    if (await checkGameEnd()) return;
    setStatus('Stockfish обдумывает ответ…', 'ХОД СОПЕРНИКА');
    await state.sf.setElo(state.elo);
    const best = await state.sf.bestMove(950);
    if (!best) {
      await checkGameEnd();
      return;
    }
    const blackInfo = moveInfo(best);
    state.lastMove = {
      from: blackInfo.from,
      to: blackInfo.castle ? squareIndex((blackInfo.castle === 'K' ? 'g' : 'c') + '8') : blackInfo.to
    };
    state.moves.push(best);
    await refreshPosition();
    if (!(await checkGameEnd())) setStatus('Твой ход.', 'ТВОЙ ХОД');
  } catch (error) {
    showToast(error.message || 'Ошибка Stockfish');
    setStatus('Ошибка движка. Начни новую партию.');
  } finally {
    setBusy(false);
    drawBoard();
    $('undo').disabled = state.busy || state.moves.length < 2;
  }
}

async function refreshPosition() {
  const result = await state.sf.positionAndFen(state.startFen, state.moves);
  state.currentFen = result.fen;
  const parsed = parseFen(result.fen);
  state.board = parsed.board;
  state.legal = await state.sf.legalMoves();
  state.currentCheckers = result.checkers;
  state.currentHalfmove = parsed.halfmove;
  $('move-number').textContent = `Ход ${parsed.fullmove}`;
  $('last-move').textContent = state.moves.length ? `Последний ход: ${state.moves[state.moves.length - 1]}` : 'Сделай первый ход белыми.';
  drawBoard();
}

async function checkGameEnd() {
  const repetitionCount = countCurrentPosition(state.currentFen);
  if (repetitionCount >= 3) {
    finishGame('Ничья · троекратное повторение позиции');
    return true;
  }
  if (state.currentHalfmove >= 100) {
    finishGame('Ничья · правило 50 ходов');
    return true;
  }
  if (insufficientMaterial(state.board)) {
    finishGame('Ничья · недостаточно материала для мата');
    return true;
  }
  if (state.legal.length > 0) return false;

  if (state.currentCheckers) {
    finishGame(state.currentFen.split(/\s+/)[1] === 'w' ? 'Мат · победил Stockfish' : 'Мат · ты победил!');
  } else {
    finishGame('Пат · ничья');
  }
  return true;
}

function finishGame(message) {
  state.ended = true;
  setStatus(message, 'ПАРТИЯ ОКОНЧЕНА');
  $('last-move').textContent = 'Нажми «Новая партия», чтобы сыграть ещё.';
  showToast(message);
}

async function newGame() {
  if (state.busy) return;
  setBusy(true);
  state.ended = false;
  state.selected = null;
  state.lastMove = null;
  state.moves = [];
  state.repetitions = new Map();
  const id = Math.floor(Math.random() * 960);
  state.positionId = id;
  state.startFen = fenForScharnagl(id);
  $('position-id').textContent = `${String(id + 1).padStart(3, '0')} / 960`;
  try {
    await refreshPosition();
    countCurrentPosition(state.currentFen);
    setStatus('Твой ход. Ты играешь белыми.', 'ТВОЙ ХОД');
  } catch (error) {
    showToast(error.message || 'Не удалось создать позицию');
    setStatus('Ошибка при создании партии.');
  } finally {
    setBusy(false);
    drawBoard();
    $('undo').disabled = true;
  }
}

async function undoPair() {
  if (state.busy || state.moves.length < 2) return;
  state.moves.splice(-2, 2);
  state.ended = false;
  state.lastMove = null;
  state.selected = null;
  state.repetitions = new Map();
  setBusy(true);
  try {
    await refreshPosition();
    // Reconstruct repetition counts from the current board only; subsequent repeats are tracked from here.
    countCurrentPosition(state.currentFen);
    setStatus('Ход отменён. Твой ход.', 'ТВОЙ ХОД');
  } catch (error) {
    showToast(error.message || 'Не удалось отменить ход');
  } finally {
    setBusy(false);
    drawBoard();
    $('undo').disabled = state.moves.length < 2;
  }
}

function setupElo(options) {
  state.eloMin = options.eloMin;
  state.eloMax = options.eloMax;
  state.elo = Math.min(Math.max(1800, state.eloMin), state.eloMax);
  const slider = $('elo-slider');
  slider.min = String(state.eloMin);
  slider.max = String(state.eloMax);
  slider.step = '10';
  slider.value = String(state.elo);
  $('elo-min').textContent = state.eloMin;
  $('elo-max').textContent = state.eloMax;
  $('elo-value').textContent = state.elo;
  slider.disabled = false;
}

async function boot() {
  setStatus('Загружаем Stockfish…', 'ЗАПУСК');
  try {
    const options = await state.sf.init();
    setupElo(options);
    state.busy = false;
    await newGame();
  } catch (error) {
    setStatus('Не удалось запустить Stockfish.', 'ОШИБКА');
    showToast(error.message || 'Ошибка запуска движка');
  }
}

$('new-game').addEventListener('click', newGame);
$('undo').addEventListener('click', undoPair);
$('elo-slider').addEventListener('input', (event) => {
  state.elo = Number(event.target.value);
  $('elo-value').textContent = state.elo;
});
$('promotion-cancel').addEventListener('click', () => $('promotion-dialog').classList.add('hidden'));
$('about-button').addEventListener('click', () => $('about-dialog').classList.remove('hidden'));
$('about-close').addEventListener('click', () => $('about-dialog').classList.add('hidden'));
$('about-dialog').addEventListener('click', (event) => {
  if (event.target === $('about-dialog')) $('about-dialog').classList.add('hidden');
});

// Sanity check: Scharnagl index 518 is the ordinary chess starting position.
if (fenForScharnagl(518).split(' ')[0] !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') {
  setStatus('Ошибка генератора Chess960.', 'ОШИБКА');
} else {
  boot();
}
