// Build: lab-sleepy-basket-10
import {
  cloneState,
  createSession,
  DIRECTIONS,
  performMove,
  resetSession,
  STAGES,
  undoMove,
} from "./engine.js?v=lab-sleepy-basket-10";
import { createGesture, isTapGesture, moveGesture } from "./controls.js?v=build-id-366";

const board = document.querySelector("#board");
const stageNumber = document.querySelector("#stage-number");
const stageLabel = document.querySelector("#stage-label");
const stageTitle = document.querySelector("#stage-title");
const moveCount = document.querySelector("#move-count");
const catStatus = document.querySelector("#cat-status");
const hint = document.querySelector("#hint");
const message = document.querySelector("#message");
const undoButton = document.querySelector("#undo");
const resetButton = document.querySelector("#reset");
const nextButton = document.querySelector("#next-stage");
const stagePicker = document.querySelector("#stage-picker");
const stageOptions = document.querySelector("#stage-options");
const clearCount = document.querySelector("#clear-count");
const clearKey = "wa-awesome:drunken-cat:cleared-v1";
const clearedStages = new Set();
try {
  const stored = JSON.parse(window.localStorage.getItem(clearKey) ?? "[]");
  if (Array.isArray(stored)) for (const id of stored) {
    if (STAGES.some((stage) => stage.id === id)) clearedStages.add(id);
  }
} catch { /* Progress still works in this tab when storage is unavailable. */ }

const directionButtons = document.querySelectorAll("[data-direction]");

let stageIndex = 0;
let session = createSession(stageIndex);
let gesture = null;
let gestureStart = null;
let gestureHistory = null;
let tapCell = null;

const eventMessages = {
  start: "なぞって移動。1マスずつなら矢印ボタン",
  "hole-moved": "かごが1マス動いた",
  "cat-fled": "ネコが反対方向へ移動したよ",
  "cat-blocked": "道がふさがって、ネコはその場にいるよ",
  "cat-drank": "ほろよいで、ネコが眠くなったみたい",
  "cat-fell": "クリア！ ネコが自分からかごに入って、丸まったよ",
};

function at(position, x, y) {
  return Boolean(position && position.x === x && position.y === y);
}

function basketArt(sleeping) {
  return `<svg class="basket-art" viewBox="0 0 64 58" aria-hidden="true" focusable="false">
    <ellipse cx="32" cy="51" rx="26" ry="4" fill="#7d4a4c" opacity=".16"/>
    <path d="M7 33c0-7 11-12 25-12s25 5 25 12v4H7z" fill="#976141" stroke="#633d38" stroke-width="2"/>
    <path d="M9 34c2-8 13-11 23-10 11-1 21 3 23 10-3 6-11 10-23 10S12 40 9 34z" fill="#d5a7d6" stroke="#865683" stroke-width="2"/>
    <path d="M14 32c6-4 12-5 17-5m11 0 5 2" fill="none" stroke="#fce4fb" stroke-width="2" stroke-linecap="round"/>
    ${sleeping ? `<g class="sleeping-cat-art">
      <path d="M18 34c-1-9 6-15 16-15 11 0 18 6 16 13-2 8-12 11-22 10-7-1-10-4-10-8z" fill="#ebb074" stroke="#774836" stroke-width="2"/>
      <path d="M42 29c5 1 6 6 1 8-4 2-9 1-12-1" fill="none" stroke="#a96341" stroke-width="3" stroke-linecap="round"/>
      <path d="m14 27 1-8 7 4 6-1 5-4v9c4 4 2 10-3 12-7 3-17 0-18-5-1-3 0-5 2-7z" fill="#ffcb91" stroke="#774836" stroke-width="2" stroke-linejoin="round"/>
      <path d="M17 31q2 2 4 0m5 0q2 2 4 0" fill="none" stroke="#633b37" stroke-width="1.8" stroke-linecap="round"/>
      <path d="m22 34 2 1 2-1" fill="none" stroke="#9a5e63" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M45 10h5l-5 5h5m2-12h5l-5 5h5" fill="none" stroke="#78558d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>` : ""}
    <path d="M7 35q25 11 50 0l-4 11q-2 6-21 6t-21-6z" fill="#c58b59" stroke="#704337" stroke-width="2" stroke-linejoin="round"/>
    <path d="M11 42q21 8 42 0M15 47q17 5 34 0m-29-6 2 8m6-6 1 7m7-7-1 7m8-9-2 8" fill="none" stroke="#f1cb94" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M7 35q25 11 50 0" fill="none" stroke="#8a543d" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;
}

const stageButtons = STAGES.map((stage, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "stage-choice";
  button.dataset.stageIndex = String(index);
  button.addEventListener("click", () => {
    if (stageIndex !== index) openStage(index);
    stagePicker.open = false;
    stagePicker.querySelector("summary")?.focus({ preventScroll: true });
  });
  stageOptions.append(button);
  return button;
});

function render() {
  const { state, history } = session;
  const stage = STAGES[state.stageIndex];
  if (state.cleared && !clearedStages.has(stage.id)) {
    clearedStages.add(stage.id);
    try { window.localStorage.setItem(clearKey, JSON.stringify([...clearedStages])); } catch { /* optional */ }
  }
  clearCount.textContent = `${clearedStages.size} / ${STAGES.length} クリア`;
  stageButtons.forEach((button, index) => {
    const info = STAGES[index];
    button.textContent = `${info.id} · ${info.name}${clearedStages.has(info.id) ? " ✓" : ""}`;
    button.setAttribute("aria-pressed", String(stageIndex === index));
    if (clearedStages.has(info.id)) button.setAttribute("aria-label", `${info.id} · ${info.name}（クリア済み）`);
  });
  board.style.setProperty("--columns", state.width);
  board.replaceChildren();

  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      cell.dataset.x = String(x);
      cell.dataset.y = String(y);
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `横${x + 1}、縦${y + 1}、空きマス`);

      if (state.walls.some((wall) => at(wall, x, y))) {
        cell.classList.add("wall");
        cell.disabled = true;
        cell.setAttribute("aria-label", `横${x + 1}、縦${y + 1}、壁`);
      } else if (at(state.hole, x, y)) {
        cell.classList.add("basket");
        if (state.cleared) cell.classList.add("sleeping");
        cell.innerHTML = basketArt(state.cleared);
        cell.setAttribute("aria-label", `横${x + 1}、縦${y + 1}、${state.cleared ? "かごで眠っているネコ" : "おやすみかご"}`);
      } else if (at(state.cat, x, y)) {
        cell.classList.add("cat", state.catState);
        cell.innerHTML = state.catState === "drunk"
          ? '<span aria-hidden="true">🐈</span><b aria-hidden="true">うと…</b>'
          : '<span aria-hidden="true">🐈</span>';
        cell.setAttribute("aria-label", `横${x + 1}、縦${y + 1}、${state.catState === "drunk" ? "うとうと" : "起きてる"}ネコ`);
      } else if (at(state.alcohol, x, y)) {
        cell.classList.add("alcohol");
        cell.innerHTML = '<span aria-hidden="true">🍶</span>';
        cell.setAttribute("aria-label", `横${x + 1}、縦${y + 1}、お酒`);
      }
      board.append(cell);
    }
  }

  board.classList.toggle("celebrate", state.event === "cat-fell");
  board.classList.toggle("tipsy", state.event === "cat-drank");
  stageNumber.textContent = `${stage.id} / ${STAGES.length}`;
  stageLabel.textContent = `STAGE ${stage.id}`;
  stageTitle.textContent = stage.name;
  moveCount.textContent = String(state.moves);
  catStatus.textContent = state.cleared ? "すやすや" : state.catState === "drunk" ? "うとうと" : "起きてる";
  catStatus.dataset.state = state.cleared ? "cleared" : state.catState;
  hint.textContent = stage.hint;
  message.textContent = state.cleared && clearedStages.size === STAGES.length
    ? `全${STAGES.length}ステージクリア！ ネコもすやすや。おつかれさま。`
    : eventMessages[state.event] ?? eventMessages.start;
  undoButton.disabled = history.length === 0;
  directionButtons.forEach((button) => { button.disabled = state.cleared; });
  nextButton.hidden = !state.cleared;
  nextButton.textContent = stageIndex === STAGES.length - 1 ? "最初のステージへ ↺" : "次のステージへ →";
}

function act(direction, { groupDrag = false } = {}) {
  if (!DIRECTIONS[direction] || session.state.cleared) return false;
  const previousMoves = session.state.moves;
  session = performMove(session, direction);
  const moved = session.state.moves !== previousMoves;
  if (moved && groupDrag) {
    session.history = [...gestureHistory, gestureStart];
  }
  render();
  if (!moved) message.textContent = "その方向へは動かせない";
  return moved;
}

function tapAdjacentCell(cell) {
  if (!cell || session.state.cleared) return;
  const dx = Number(cell.dataset.x) - session.state.hole.x;
  const dy = Number(cell.dataset.y) - session.state.hole.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return;
  act(dx === 1 ? "right" : dx === -1 ? "left" : dy === 1 ? "down" : "up");
}

function finishGesture() {
  const pointerId = gesture?.pointerId;
  gesture = null;
  gestureStart = null;
  gestureHistory = null;
  tapCell = null;
  if (pointerId !== undefined && board.hasPointerCapture?.(pointerId)) {
    board.releasePointerCapture(pointerId);
  }
}

function updateGesture(event) {
  moveGesture(gesture, { x: event.clientX, y: event.clientY },
    (direction) => act(direction, { groupDrag: true }));
}

board.addEventListener("pointerdown", (event) => {
  if (gesture || event.isPrimary === false || event.button !== 0 || session.state.cleared) return;
  gesture = createGesture({
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    boardWidth: board.getBoundingClientRect().width,
  });
  gestureStart = cloneState(session.state);
  gestureHistory = [...session.history];
  tapCell = event.target.closest(".cell");
  board.setPointerCapture?.(event.pointerId);
});

board.addEventListener("pointermove", (event) => {
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  updateGesture(event);
});

board.addEventListener("pointerup", (event) => {
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  updateGesture(event);
  const cell = isTapGesture(gesture) ? tapCell : null;
  finishGesture();
  tapAdjacentCell(cell);
});

for (const type of ["pointercancel", "lostpointercapture"]) {
  board.addEventListener(type, (event) => {
    if (gesture?.pointerId === event.pointerId) finishGesture();
  });
}
window.addEventListener("blur", finishGesture);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) finishGesture();
});

// Physical taps are handled at pointerup before capture retargets the click.
// Keep detail=0 clicks for keyboard and assistive-technology activation.
board.addEventListener("click", (event) => {
  if (event.detail !== 0 || gesture) return;
  tapAdjacentCell(event.target.closest(".cell"));
});

directionButtons.forEach((button) => button.addEventListener("click", () => {
  finishGesture();
  act(button.dataset.direction);
}));

window.addEventListener("keydown", (event) => {
  const direction = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left" }[event.key];
  if (!direction) return;
  event.preventDefault();
  if (event.repeat) return;
  finishGesture();
  act(direction);
});

undoButton.addEventListener("click", () => {
  finishGesture();
  session = undoMove(session);
  session.state.event = "start";
  render();
});

resetButton.addEventListener("click", () => {
  finishGesture();
  session = resetSession(session);
  render();
});

function openStage(index) {
  finishGesture();
  stageIndex = index;
  session = createSession(stageIndex);
  render();
}

nextButton.addEventListener("click", () => {
  openStage((stageIndex + 1) % STAGES.length);
  document.querySelector(".stage-card").scrollIntoView({ block: "start", behavior: "smooth" });
});

render();
