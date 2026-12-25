import { api, savedRun, slugFromAddress } from './api.js';
import { el, find, formatDuration, show, showText } from './dom.js';

const slug = slugFromAddress();
const myNickname = savedRun.read(slug)?.nickname;
find('trial-link').href = `/trial.html?t=${encodeURIComponent(slug)}`;
if (myNickname) find('trial-link').textContent = 'Back to my trial';

function row({ rank, nickname, score, tries, timeTaken }) {
  const isMe = nickname === myNickname;
  return el('tr', { className: isMe ? 'me' : '' },
    el('td', { className: 'rank' }, String(rank)),
    el('td', {}, nickname, isMe ? el('span', { className: 'tag' }, 'You') : ''),
    el('td', { className: 'number score-cell' }, String(score)),
    el('td', { className: 'number' }, String(tries)),
    el('td', { className: 'number' }, formatDuration(timeTaken)),
  );
}

async function showBoard() {
  const message = find('board-message');
  try {
    const board = await api('GET', `/api/leaderboard/${encodeURIComponent(slug)}`);
    find('board-title').textContent = `${board.title}, out of ${board.maxScore} points`;
    if (board.rows.length === 0) {
      showText(message, 'Nobody has finished this trial yet. The first place is free.');
      return;
    }
    find('board').tBodies[0].replaceChildren(...board.rows.map(row));
    show(message, false);
    show(find('board-pane'));
    show(find('board-note'));
  } catch (error) {
    message.classList.add('error');
    showText(message, error.message);
  }
}

showBoard();
