/**
 * Happy Ice Cream: immutable rules for a trusted, local prototype.
 *
 * This is not an authentication, networking, anti-cheat, or secure storage layer.
 * Keep the complete state private in the caller; only getPublicView(state) is
 * suitable for shared screens before reveal. A local caller can inspect answers.
 *
 * Players and totalRounds are REQUIRED configuration, not settled product rules.
 * The 2–12 player range and text limits are prototype resource/UI constraints.
 * All players are human; there is no solo mode or CPU opponent.
 * Prompts cycle in caller-provided order. Matching is exact after the documented
 * normalization and small alias table, never broad semantic/AI matching.
 *
 * For delayed/double-clicked actions, pass the public roundId in action options.
 * IDs distinguish rounds/resets within a game; a room adapter must scope games.
 * First successful, sequential buzz call wins its matching group. This does not
 * measure a physical reaction time or provide fairness across remote clients.
 */

export const PROTOTYPE_LIMITS = Object.freeze({
  minPlayers: 2,
  maxPlayers: 12,
  maxAnswerLength: 120,
  maxNameLength: 40,
  maxIdLength: 80,
  maxPromptLength: 240,
});

export const PHASES = Object.freeze({
  ANSWERING: 'answering',
  READY: 'ready',
  REVEALED: 'revealed',
  ROUND_COMPLETE: 'roundComplete',
  FINISHED: 'finished',
});

/** Explicit spelling aliases, not synonyms or a general kana conversion. */
export const ANSWER_ALIASES = Object.freeze({
  '猫': 'ねこ', 'ネコ': 'ねこ', 'ねこ': 'ねこ',
  '犬': 'いぬ', 'イヌ': 'いぬ', 'いぬ': 'いぬ',
  '林檎': 'りんご', 'リンゴ': 'りんご', 'りんご': 'りんご',
});

export class GameRuleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GameRuleError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new GameRuleError(code, message);
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}

function codePointLength(value) {
  return [...value].length;
}

function cleanText(value, code, label, maxLength) {
  if (typeof value !== 'string') fail(code, `${label} must be a string.`);
  const text = value.trim().replace(/\s+/gu, ' ');
  if (!text || !text.replace(/[\u200B-\u200D\u2060\uFEFF]/gu, '').trim()) {
    fail(code, `${label} cannot be blank.`);
  }
  // Avoid hidden control characters; ordinary whitespace has already collapsed.
  if (/[\u0000-\u001F\u007F]/u.test(text)) {
    fail(code, `${label} cannot contain control characters.`);
  }
  if (codePointLength(text) > maxLength) {
    fail(code, `${label} exceeds this prototype's ${maxLength}-character limit.`);
  }
  return text;
}

/** NFKC → trim/collapse whitespace → explicit aliases. Case stays significant. */
export function normalizeAnswer(value) {
  if (typeof value !== 'string') fail('INVALID_ANSWER', 'Answer must be a string.');
  const normalized = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return Object.hasOwn(ANSWER_ALIASES, normalized)
    ? ANSWER_ALIASES[normalized]
    : normalized;
}

function assertState(state) {
  if (!state || state.engineVersion !== 1 || !Array.isArray(state.players)
      || !Array.isArray(state.answers) || !Array.isArray(state.groups)
      || !Array.isArray(state.prompts) || !Object.values(PHASES).includes(state.phase)) {
    fail('INVALID_STATE', 'Use a game state returned by this rules engine.');
  }
}

function assertRound(state, options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    fail('INVALID_OPTIONS', 'Action options must be an object.');
  }
  if (options.roundId !== undefined && options.roundId !== state.roundId) {
    fail('STALE_ROUND', 'This action belongs to an earlier or different round.');
  }
}

function playerFor(state, playerId) {
  const player = state.players.find((item) => item.id === playerId);
  if (!player) fail('UNKNOWN_PLAYER', 'Player does not belong to this game.');
  return player;
}

function roundId(generation, roundNumber) {
  return `${generation}:${roundNumber}`;
}

/** @param {{players: {id: string, name: string}[], totalRounds: number, prompts: string[]}} config */
export function createGame(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    fail('INVALID_CONFIG', 'Game configuration is required.');
  }
  const { players, totalRounds, prompts } = config;
  if (!Array.isArray(players) || players.length < PROTOTYPE_LIMITS.minPlayers
      || players.length > PROTOTYPE_LIMITS.maxPlayers) {
    fail('INVALID_PLAYERS', 'This local prototype supports 2–12 caller-provided human players.');
  }
  if (!Number.isSafeInteger(totalRounds) || totalRounds < 1) {
    fail('INVALID_ROUNDS', 'Provide a positive safe integer for totalRounds.');
  }
  if (!Array.isArray(prompts) || prompts.length === 0) {
    fail('INVALID_PROMPTS', 'Provide at least one prompt.');
  }
  const seen = new Set();
  const nextPlayers = Array.from(players, (player) => {
    if (!player || typeof player !== 'object' || Array.isArray(player)) {
      fail('INVALID_PLAYERS', 'Each player needs an id and name.');
    }
    if (player.type !== undefined && player.type !== 'human') {
      fail('INVALID_PLAYERS', 'This prototype has human players only.');
    }
    const id = cleanText(player.id, 'INVALID_PLAYERS', 'Player id', PROTOTYPE_LIMITS.maxIdLength);
    const name = cleanText(player.name, 'INVALID_PLAYERS', 'Player name', PROTOTYPE_LIMITS.maxNameLength);
    if (seen.has(id)) fail('DUPLICATE_PLAYER', 'Player ids must be unique.');
    seen.add(id);
    return { id, name, scoops: 0 };
  });
  const nextPrompts = Array.from(prompts, (prompt) =>
    cleanText(prompt, 'INVALID_PROMPTS', 'Prompt', PROTOTYPE_LIMITS.maxPromptLength));

  return freeze({
    engineVersion: 1,
    generation: 0,
    players: nextPlayers,
    totalRounds,
    prompts: nextPrompts,
    roundNumber: 1,
    roundId: roundId(0, 1),
    prompt: nextPrompts[0],
    phase: PHASES.ANSWERING,
    answers: [],
    groups: [],
  });
}

/** First submission locks the answer. Equivalent retries are harmless no-ops. */
export function submitAnswer(state, playerId, answer, options = {}) {
  assertState(state);
  assertRound(state, options);
  playerFor(state, playerId);
  const text = cleanText(answer, 'INVALID_ANSWER', 'Answer', PROTOTYPE_LIMITS.maxAnswerLength);
  const normalized = normalizeAnswer(text);
  if (!normalized) fail('INVALID_ANSWER', 'Answer cannot be blank.');
  const previous = state.answers.find((item) => item.playerId === playerId);
  if (previous) {
    if (previous.normalized === normalized) return state;
    fail('ANSWER_LOCKED', 'This player already submitted an answer.');
  }
  if (state.phase !== PHASES.ANSWERING) {
    fail('INVALID_PHASE', 'Answers can only be submitted while answering.');
  }
  const answers = [...state.answers, { playerId, text, normalized }];
  return freeze({
    ...state,
    answers,
    phase: answers.length === state.players.length ? PHASES.READY : PHASES.ANSWERING,
  });
}

/** All answers become visible together in one state transition. */
export function revealAnswers(state, options = {}) {
  assertState(state);
  assertRound(state, options);
  if ([PHASES.REVEALED, PHASES.ROUND_COMPLETE, PHASES.FINISHED].includes(state.phase)) return state;
  if (state.phase !== PHASES.READY) fail('NOT_READY', 'Every player must submit before reveal.');

  // Iterate in player order so asynchronous submission order cannot reorder groups.
  const bins = new Map();
  for (const player of state.players) {
    const answer = state.answers.find((item) => item.playerId === player.id);
    if (!bins.has(answer.normalized)) bins.set(answer.normalized, []);
    bins.get(answer.normalized).push(player.id);
  }
  const groups = [...bins.entries()].map(([normalizedAnswer, playerIds], index) => ({
    id: `${state.roundId}:group:${index + 1}`,
    normalizedAnswer,
    playerIds,
    winnerId: null,
  }));
  return freeze({
    ...state,
    groups,
    phase: groups.some((group) => group.playerIds.length >= 2)
      ? PHASES.REVEALED : PHASES.ROUND_COMPLETE,
  });
}

/** Each matching group awards exactly one scoop to its first successful buzz. */
export function buzz(state, playerId, options = {}) {
  assertState(state);
  assertRound(state, options);
  playerFor(state, playerId);
  if ([PHASES.ANSWERING, PHASES.READY].includes(state.phase)) {
    fail('EARLY_BUZZ', 'Wait until the answers are revealed.');
  }
  const group = state.groups.find((item) => item.playerIds.includes(playerId));
  if (!group || group.playerIds.length < 2) {
    fail('NO_MATCH', 'Only members of a matching group can buzz.');
  }
  if (group.winnerId === playerId) return state;
  if (group.winnerId !== null) fail('GROUP_RESOLVED', 'This matching group already has a winner.');
  if (state.phase !== PHASES.REVEALED) fail('INVALID_PHASE', 'This round is not accepting buzzes.');
  const groups = state.groups.map((item) => item.id === group.id ? { ...item, winnerId: playerId } : item);
  const players = state.players.map((item) => item.id === playerId ? { ...item, scoops: item.scoops + 1 } : item);
  return freeze({
    ...state,
    groups,
    players,
    phase: groups.every((item) => item.playerIds.length < 2 || item.winnerId !== null)
      ? PHASES.ROUND_COMPLETE : PHASES.REVEALED,
  });
}

/** Cannot skip unresolved groups. Finishes only after caller-configured rounds. */
export function nextRound(state, options = {}) {
  assertState(state);
  assertRound(state, options);
  if (state.phase === PHASES.FINISHED) return state;
  if (state.phase !== PHASES.ROUND_COMPLETE) {
    fail('ROUND_UNRESOLVED', 'Resolve every matching group before continuing.');
  }
  if (state.roundNumber === state.totalRounds) return freeze({ ...state, phase: PHASES.FINISHED });
  const roundNumber = state.roundNumber + 1;
  return freeze({
    ...state,
    roundNumber,
    roundId: roundId(state.generation, roundNumber),
    prompt: state.prompts[(roundNumber - 1) % state.prompts.length],
    phase: PHASES.ANSWERING,
    answers: [],
    groups: [],
  });
}

/** Restarts with the same configuration and zero scores; invalidates old round IDs. */
export function resetGame(state) {
  assertState(state);
  if (!Number.isSafeInteger(state.generation + 1)) fail('RESET_LIMIT', 'Create a new game.');
  const generation = state.generation + 1;
  return freeze({
    ...state,
    generation,
    players: state.players.map((player) => ({ ...player, scoops: 0 })),
    roundNumber: 1,
    roundId: roundId(generation, 1),
    prompt: state.prompts[0],
    phase: PHASES.ANSWERING,
    answers: [],
    groups: [],
  });
}

/** Safe display projection, not a security boundary against an untrusted caller. */
export function getPublicView(state) {
  assertState(state);
  const revealed = [PHASES.REVEALED, PHASES.ROUND_COMPLETE, PHASES.FINISHED].includes(state.phase);
  return freeze({
    players: state.players.map((player) => ({
      ...player,
      submitted: state.answers.some((answer) => answer.playerId === player.id),
      canBuzz: state.phase === PHASES.REVEALED && state.groups.some((group) =>
        group.playerIds.length >= 2 && group.winnerId === null && group.playerIds.includes(player.id)),
    })),
    totalRounds: state.totalRounds,
    roundNumber: state.roundNumber,
    roundId: state.roundId,
    prompt: state.prompt,
    phase: state.phase,
    groups: revealed ? state.groups.map((group) => ({ ...group, playerIds: [...group.playerIds] })) : [],
    answers: revealed ? state.players.map((player) => ({
      ...state.answers.find((answer) => answer.playerId === player.id),
    })) : null,
  });
}
