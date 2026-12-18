import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Chess } from 'chess.js';

const startMarker = '<!-- PROFILE-CHESS:START -->';
const endMarker = '<!-- PROFILE-CHESS:END -->';
const repo = 'https://github.com/abdulahadh3148/abdulahadh3148';
const statePath = 'chess/state.json';
const files = 'abcdefgh';
const names = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const shapes = {
  p: '<circle cx="20" cy="10" r="5"/><path d="M15 18h10l2 10h4v5H9v-5h4z"/>',
  n: '<path d="M9 32v-5l8-8-6 2-3-5 8-11 3 4c8 0 13 7 13 15v8z"/><circle cx="17" cy="13" r="1.4" fill="#8778ba" stroke="none"/>',
  b: '<path d="M10 32v-5h6v-5c-7-3-6-9 0-15l4-4 4 4c6 6 7 12 0 15v5h6v5z"/><path d="m17 9 6 7" fill="none"/>',
  r: '<path d="M8 7h7v5h3V7h4v5h3V7h7v9l-5 4v8h4v5H9v-5h4v-8l-5-4z"/>',
  q: '<path d="m7 12 7 7 6-12 6 12 7-7-5 15h3v6H9v-6h3z"/><circle cx="6" cy="10" r="2"/><circle cx="20" cy="6" r="2"/><circle cx="34" cy="10" r="2"/>',
  k: '<path d="M9 32v-5h5v-5c-9-5-5-16 6-9 11-7 15 4 6 9v5h5v5z"/><path d="M20 3v9m-4-6h8" fill="none"/>',
};

export function loadBoard(state) {
  const chess = new Chess();
  for (const move of state.moves) chess.move(move);
  return chess;
}

function revision(state) {
  return createHash('sha256').update(JSON.stringify([state.round, state.moves])).digest('hex').slice(0, 16);
}

const coordinate = (move) => move.from + move.to + (move.promotion || '');

function evaluate(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 100000 : -100000;
  if (chess.isDraw()) return 0;
  return chess.board().flat().reduce((score, piece) => {
    if (!piece) return score;
    const rank = Number(piece.square[1]);
    const file = files.indexOf(piece.square[0]);
    const center = piece.type === 'k' ? 0 : 7 - Math.abs(file - 3.5) - Math.abs(rank - 4.5);
    const value = values[piece.type] + center * 4;
    return score + (piece.color === 'b' ? value : -value);
  }, 0);
}

function botMove(chess) {
  let best;
  let bestScore = -Infinity;
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    let score = evaluate(chess);
    if (!chess.isGameOver()) {
      score = Infinity;
      for (const reply of chess.moves({ verbose: true })) {
        chess.move(reply);
        score = Math.min(score, evaluate(chess));
        chess.undo();
        if (score < bestScore) break;
      }
    }
    chess.undo();
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best;
}

function status(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'b' ? 'Checkmate · visitors win' : 'Checkmate · computer wins';
  if (chess.isStalemate()) return 'Draw · stalemate';
  if (chess.isInsufficientMaterial()) return 'Draw · insufficient material';
  if (chess.isThreefoldRepetition()) return 'Draw · threefold repetition';
  if (chess.isDrawByFiftyMoves()) return 'Draw · fifty-move rule';
  return chess.isCheck() ? 'White to move · in check' : 'White to move';
}

export function submitMove(state, issue) {
  const match = /^README Chess ([a-f0-9]{16}) ([a-h][1-8][a-h][1-8][qrbn]?|new)$/.exec(issue.title);
  if (!match || !Number.isSafeInteger(issue.number) || issue.number < 1) return { result: 'ignored' };
  if (state.lastIssue === issue.number) return { result: 'already-applied' };
  const [, id, command] = match;
  if (revision(state) !== id) return { result: 'stale' };

  const chess = loadBoard(state);
  if (command === 'new' && chess.isGameOver()) {
    return { result: 'applied', state: { round: state.round + 1, moves: [], lastIssue: issue.number } };
  }
  if (chess.isGameOver() || chess.turn() !== 'w') return { result: 'illegal' };
  const move = chess.moves({ verbose: true }).find((legal) => coordinate(legal) === command);
  if (!move) return { result: 'illegal' };

  chess.move(move);
  const moves = [...state.moves, move.san];
  if (!chess.isGameOver()) moves.push(chess.move(botMove(chess)).san);
  return { result: 'applied', state: { ...state, moves, lastIssue: issue.number } };
}

function moveLink(state, command) {
  const title = 'README Chess ' + revision(state) + ' ' + command;
  return repo + '/issues/new?title=' + encodeURIComponent(title) +
    '&body=' + encodeURIComponent('Submit this move for the shared chessboard on Abdul’s GitHub profile. The board updates after GitHub Actions processes it.');
}

export function renderSection(state, chess = loadBoard(state)) {
  const lastMoves = state.moves.slice(-2).join(' · ');
  const grouped = new Map();
  for (const move of chess.moves({ verbose: true })) {
    if (!grouped.has(move.from)) grouped.set(move.from, []);
    grouped.get(move.from).push(move);
  }
  const turns = [...grouped].map(([from, moves]) => {
    const links = moves.map((move) => '[' + move.san + '](' + moveLink(state, coordinate(move)) + ')');
    return '- **' + names[moves[0].piece] + ' ' + from + '** · ' + links.join(' · ');
  });
  return [
    startMarker,
    '### Play chess',
    '',
    'Play a full game as White. Everyone shares the same board, and the computer plays Black.',
    '',
    '<img src="./assets/profile-chess.svg?v=' + revision(state) + '" width="440" alt="Chessboard. ' +
      status(chess) + (lastMoves ? '. Latest moves ' + lastMoves : '. Starting position') + '" />',
    '',
    '**' + status(chess) + '**' + (lastMoves ? ' · Latest moves ' + lastMoves : ' · Opening position'),
    '',
    ...(chess.isGameOver() ? ['[Start a new game](' + moveLink(state, 'new') + ')'] : [
      'Choose a move, submit the prefilled GitHub issue, then refresh this profile after the computer replies.',
      '',
      '<details open>',
      '<summary><strong>Choose a legal move</strong></summary>',
      '',
      ...turns,
      '',
      '</details>',
    ]),
    '',
    endMarker,
  ].join('\n');
}

export function renderBoard(chess) {
  const last = chess.history({ verbose: true }).at(-1);
  const squares = chess.board().flat().map((piece, index) => {
    const rank = Math.floor(index / 8);
    const file = index % 8;
    const x = 23 + file * 49;
    const y = 18 + rank * 49;
    const square = files[file] + (8 - rank);
    const color = square === last?.from || square === last?.to ? '#a48aea' :
      (rank + file) % 2 ? '#67649b' : '#e9e5fa';
    const background = '<rect x="' + x + '" y="' + y + '" width="49" height="49" fill="' + color + '"/>';
    if (!piece) return background;
    const white = piece.color === 'w';
    return background + '<g transform="translate(' + (x + 4.5) + ' ' + (y + 4.5) +
      ')" fill="' + (white ? '#fffdf6' : '#222038') + '" stroke="' + (white ? '#2a2545' : '#f3eaff') +
      '" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">' + shapes[piece.type] + '</g>';
  });
  const labels = [...files].map((file, i) =>
    '<text x="' + (47.5 + 49 * i) + '" y="429">' + file + '</text>' +
    '<text x="12" y="' + (47 + 49 * i) + '">' + (8 - i) + '</text>');
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="438" height="440" viewBox="0 0 438 440" role="img">',
    '<title>Abdul Ahadh profile chessboard</title>',
    '<rect width="438" height="440" rx="14" fill="#111125"/>',
    ...squares,
    '<g fill="#efe9ff" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700">',
    ...labels,
    '</g></svg>',
    '',
  ].join('\n');
}

async function updateFiles(state) {
  const readme = await readFile('README.md', 'utf8');
  const start = readme.indexOf(startMarker);
  const end = readme.indexOf(endMarker);
  if (start < 0 || end < start || readme.lastIndexOf(startMarker) !== start ||
      readme.lastIndexOf(endMarker) !== end) throw new Error('Expected one chess section in README.md');
  const chess = loadBoard(state);
  const nextReadme = readme.slice(0, start) + renderSection(state, chess) + readme.slice(end + endMarker.length);
  await writeFile('README.md', nextReadme);
  await writeFile('assets/profile-chess.svg', renderBoard(chess));
  await writeFile(statePath, JSON.stringify(state, null, 2) + '\n');
}

async function main() {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  if (process.argv[2] === '--render') {
    await updateFiles(state);
    return;
  }
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const outcome = submitMove(state, event.issue);
  if (outcome.state) await updateFiles(outcome.state);
  console.log(outcome.result);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
