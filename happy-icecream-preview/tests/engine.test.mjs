import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANSWER_ALIASES, PHASES, PROTOTYPE_LIMITS, GameRuleError,
  createGame, submitAnswer, revealAnswers, buzz, nextRound, resetGame,
  getPublicView, normalizeAnswer,
} from '../engine.js';

const players = (count) => Array.from({ length: count }, (_, index) => ({
  id: `p${index + 1}`, name: `参加者 ${index + 1}`,
}));
const config = (count = 4, totalRounds = 3) => ({
  players: players(count), totalRounds, prompts: ['丸いものといえば？', '好きな動物といえば？'],
});
const game = (count = 4, totalRounds = 3) => createGame(config(count, totalRounds));
const submitAll = (state, answers) => answers.reduce((current, answer, index) =>
  submitAnswer(current, current.players[index].id, answer, { roundId: current.roundId }), state);
const reveal = (answers, rounds = 3) => revealAnswers(submitAll(game(answers.length, rounds), answers));
const scores = (state) => state.players.map((player) => player.scoops);
const hasCode = (code) => (error) => error instanceof GameRuleError && error.code === code;
const fails = (fn, code) => assert.throws(fn, hasCode(code));

test('players, round count, and prompts must all be provided; there are no product defaults', () => {
  for (const value of [undefined, null, [], 'config']) fails(() => createGame(value), 'INVALID_CONFIG');
  fails(() => createGame({}), 'INVALID_PLAYERS');
  fails(() => createGame({ players: players(3) }), 'INVALID_ROUNDS');
  fails(() => createGame({ players: players(3), totalRounds: 7 }), 'INVALID_PROMPTS');
  for (const count of [2, 3, 4, 7, 12]) {
    const state = game(count, 7);
    assert.equal(state.players.length, count);
    assert.equal(state.totalRounds, 7);
    assert.equal(state.roundNumber, 1);
    assert.equal(state.phase, PHASES.ANSWERING);
    assert.deepEqual(scores(state), Array(count).fill(0));
  }
});

test('the prototype range excludes solo/empty/CPU and over-capacity games', () => {
  for (const count of [0, 1, 13]) fails(() => game(count), 'INVALID_PLAYERS');
  for (const value of [null, {}, 'players', [null, null], new Array(3)]) {
    fails(() => createGame({ ...config(), players: value }), 'INVALID_PLAYERS');
  }
  const cpu = config(3);
  cpu.players[0].type = 'cpu';
  fails(() => createGame(cpu), 'INVALID_PLAYERS');
  cpu.players[0].type = 'human';
  assert.equal(createGame(cpu).players.length, 3);
});

test('round count must be a positive safe integer, without a fixed five-round rule', () => {
  for (const value of [undefined, null, 0, -1, 1.5, NaN, Infinity, '3', Number.MAX_SAFE_INTEGER + 1]) {
    fails(() => createGame({ ...config(), totalRounds: value }), 'INVALID_ROUNDS');
  }
  for (const value of [1, 2, 7, 101, Number.MAX_SAFE_INTEGER]) {
    assert.equal(createGame({ ...config(), totalRounds: value }).totalRounds, value);
  }
});

test('player ids and names reject blank, wrong-type, duplicate, and oversized values', () => {
  for (const field of ['id', 'name']) {
    for (const value of [undefined, null, 42, {}, '', ' \n\t　', '\u200B', '\0']) {
      const setup = config(3);
      setup.players[1][field] = value;
      fails(() => createGame(setup), 'INVALID_PLAYERS');
    }
  }
  let setup = config(3);
  setup.players[1].id = ' p1 ';
  fails(() => createGame(setup), 'DUPLICATE_PLAYER');
  setup = config(3);
  setup.players[1].name = 'a'.repeat(PROTOTYPE_LIMITS.maxNameLength + 1);
  fails(() => createGame(setup), 'INVALID_PLAYERS');
  setup = config(3);
  setup.players[1].id = 'a'.repeat(PROTOTYPE_LIMITS.maxIdLength + 1);
  fails(() => createGame(setup), 'INVALID_PLAYERS');
});

test('duplicate display names are permitted because identity uses distinct ids', () => {
  const setup = config(3);
  setup.players.forEach((player) => { player.name = 'あお'; });
  assert.equal(createGame(setup).players.length, 3);
});

test('prompts reject empty, sparse, non-text, blank, and overlong values', () => {
  for (const value of [null, [], {}, 'prompt', [null], [''], [' 　'], new Array(2),
    ['p'.repeat(PROTOTYPE_LIMITS.maxPromptLength + 1)]]) {
    fails(() => createGame({ ...config(), prompts: value }), 'INVALID_PROMPTS');
  }
});

test('configuration is copied and deeply frozen without freezing caller-owned inputs', () => {
  const setup = config(3);
  const state = createGame(setup);
  assert.equal(Object.isFrozen(setup), false);
  setup.players[0].name = 'changed';
  setup.players.push({ id: 'new', name: 'new' });
  setup.prompts[0] = 'changed';
  assert.equal(state.players.length, 3);
  assert.equal(state.players[0].name, '参加者 1');
  assert.equal(state.prompt, '丸いものといえば？');
  assert.throws(() => { state.players[0].scoops = 99; }, TypeError);
  assert.throws(() => { state.prompts.push('extra'); }, TypeError);
});

test('normalization applies NFKC and trims/collapses whitespace', () => {
  assert.equal(normalizeAnswer('　ＡＢＣ　１２３\n\t ｘ　'), 'ABC 123 x');
  assert.equal(normalizeAnswer('  りんご\n\tジュース　'), 'りんご ジュース');
  assert.equal(normalizeAnswer('ｶﾞﾗｽ'), 'ガラス');
  assert.equal(normalizeAnswer('　\n\t'), '');
});

test('normalization uses only the small explicit alias table', () => {
  for (const [spelling, expected] of Object.entries(ANSWER_ALIASES)) {
    assert.equal(normalizeAnswer(`　${spelling}　`), expected);
  }
  assert.equal(normalizeAnswer('ﾈｺ'), 'ねこ');
  assert.equal(normalizeAnswer('ｲﾇ'), 'いぬ');
  assert.equal(normalizeAnswer('ﾘﾝｺﾞ'), 'りんご');
  assert.notEqual(normalizeAnswer('子猫'), normalizeAnswer('猫'));
  assert.notEqual(normalizeAnswer('cat'), normalizeAnswer('猫'));
  assert.notEqual(normalizeAnswer('ねこちゃん'), normalizeAnswer('猫'));
  assert.notEqual(normalizeAnswer('アイス'), normalizeAnswer('あいす'));
  assert.notEqual(normalizeAnswer('Apple'), normalizeAnswer('apple'));
  assert.notEqual(normalizeAnswer('ね こ'), normalizeAnswer('猫'));
  assert.equal(normalizeAnswer('__proto__'), '__proto__');
  assert.equal(normalizeAnswer('constructor'), 'constructor');
});

test('normalization rejects non-string inputs rather than coercing them', () => {
  for (const value of [undefined, null, 123, {}, [], true]) {
    fails(() => normalizeAnswer(value), 'INVALID_ANSWER');
  }
});

test('private answers are absent from public views throughout answering and ready', () => {
  let state = game(3);
  let view = getPublicView(state);
  assert.equal(view.answers, null);
  assert.deepEqual(view.groups, []);
  assert.deepEqual(view.players.map((p) => p.submitted), [false, false, false]);
  const secrets = ['秘密の赤い傘', '秘密の青い帽子', '秘密の緑の本'];
  for (let index = 0; index < secrets.length; index += 1) {
    state = submitAnswer(state, `p${index + 1}`, secrets[index]);
    view = getPublicView(state);
    assert.equal(view.answers, null);
    assert.deepEqual(view.groups, []);
    assert.ok(secrets.every((secret) => !JSON.stringify(view).includes(secret)));
    assert.equal(view.players.filter((p) => p.submitted).length, index + 1);
    assert.ok(view.players.every((p) => p.canBuzz === false));
  }
  assert.equal(view.phase, 'ready');
  const revealed = getPublicView(revealAnswers(state));
  assert.deepEqual(revealed.answers.map((a) => a.text), secrets);
  assert.equal(revealed.answers.length, 3);
});

test('the final submission enters ready without revealing anything', () => {
  const initial = game(2);
  const first = submitAnswer(initial, 'p1', '猫');
  const ready = submitAnswer(first, 'p2', 'ネコ');
  assert.equal(initial.answers.length, 0);
  assert.equal(first.phase, 'answering');
  assert.equal(first.answers.length, 1);
  assert.equal(ready.phase, 'ready');
  assert.equal(ready.groups.length, 0);
  assert.equal(getPublicView(ready).answers, null);
});

test('blank, invisible-only, invalid type, control, and overlong answers are rejected', () => {
  const state = game(3);
  for (const value of [undefined, null, {}, [], 9, '', '　 \n\t', '\u200B\u200D', '\u2060',
    'a\0b', 'x'.repeat(PROTOTYPE_LIMITS.maxAnswerLength + 1)]) {
    fails(() => submitAnswer(state, 'p1', value), 'INVALID_ANSWER');
  }
  assert.equal(state.answers.length, 0);
  assert.equal(submitAnswer(state, 'p1', '🍦'.repeat(PROTOTYPE_LIMITS.maxAnswerLength)).answers.length, 1);
});

test('equivalent duplicate submissions are idempotent, different answers stay locked', () => {
  const state = submitAnswer(game(3), 'p1', ' 猫 ');
  assert.strictEqual(submitAnswer(state, 'p1', '猫'), state);
  assert.strictEqual(submitAnswer(state, 'p1', 'ﾈｺ'), state);
  assert.strictEqual(submitAnswer(state, 'p1', 'ねこ'), state);
  assert.equal(state.answers.length, 1);
  assert.equal(state.answers[0].text, '猫');
  fails(() => submitAnswer(state, 'p1', '犬'), 'ANSWER_LOCKED');
  let ready = submitAnswer(state, 'p2', 'ねこ');
  ready = submitAnswer(ready, 'p3', 'りんご');
  assert.strictEqual(submitAnswer(ready, 'p1', '猫'), ready);
  const opened = revealAnswers(ready);
  assert.strictEqual(submitAnswer(opened, 'p1', 'ネコ'), opened);
  fails(() => submitAnswer(opened, 'p1', '犬'), 'ANSWER_LOCKED');
});

test('unknown player identities are rejected for submission and buzz', () => {
  const state = game(3);
  for (const id of ['missing', undefined, null, 0, ' p1 ']) {
    fails(() => submitAnswer(state, id, '猫'), 'UNKNOWN_PLAYER');
    fails(() => buzz(state, id), 'UNKNOWN_PLAYER');
  }
});

test('reveal is forbidden before everybody submits and early buzz never awards points', () => {
  const initial = game(3);
  const partly = submitAnswer(initial, 'p1', '猫');
  for (const state of [initial, partly]) {
    fails(() => revealAnswers(state), 'NOT_READY');
    fails(() => buzz(state, 'p1'), 'EARLY_BUZZ');
    fails(() => nextRound(state), 'ROUND_UNRESOLVED');
    assert.deepEqual(scores(state), [0, 0, 0]);
  }
  const ready = submitAll(initial, ['猫', 'ネコ', 'ねこ']);
  fails(() => buzz(ready, 'p2'), 'EARLY_BUZZ');
  fails(() => nextRound(ready), 'ROUND_UNRESOLVED');
});

test('all equal answers form one matching group with a single winner', () => {
  const opened = reveal(['猫', 'ネコ', 'ねこ', 'ﾈｺ']);
  assert.equal(opened.phase, 'revealed');
  assert.equal(opened.groups.length, 1);
  assert.deepEqual(opened.groups[0].playerIds, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(opened.groups[0].normalizedAnswer, 'ねこ');
  assert.ok(getPublicView(opened).players.every((p) => p.canBuzz));
  const won = buzz(opened, 'p3');
  assert.equal(won.phase, 'roundComplete');
  assert.equal(won.groups[0].winnerId, 'p3');
  assert.deepEqual(scores(won), [0, 0, 1, 0]);
  assert.deepEqual(scores(opened), [0, 0, 0, 0]);
  assert.ok(getPublicView(won).players.every((p) => !p.canBuzz));
});

test('all distinct answers finish the round on reveal and never enable buzz', () => {
  const state = reveal(['月', '海', '森', '空']);
  assert.equal(state.phase, 'roundComplete');
  assert.equal(state.groups.length, 4);
  assert.ok(state.groups.every((group) => group.playerIds.length === 1 && group.winnerId === null));
  for (const player of state.players) fails(() => buzz(state, player.id), 'NO_MATCH');
  assert.ok(getPublicView(state).players.every((p) => !p.canBuzz));
  assert.deepEqual(scores(state), [0, 0, 0, 0]);
  assert.equal(nextRound(state).roundNumber, 2);
});

test('multiple matching groups each have an independent winner; singleton cannot buzz', () => {
  const opened = reveal(['猫', 'ネコ', '犬', 'イヌ', 'りんご', '林檎', '月']);
  assert.equal(opened.groups.length, 4);
  assert.deepEqual(getPublicView(opened).players.map((p) => p.canBuzz), [true, true, true, true, true, true, false]);
  fails(() => buzz(opened, 'p7'), 'NO_MATCH');
  let state = buzz(opened, 'p4');
  assert.equal(state.phase, 'revealed');
  assert.deepEqual(getPublicView(state).players.map((p) => p.canBuzz), [true, true, false, false, true, true, false]);
  fails(() => nextRound(state), 'ROUND_UNRESOLVED');
  state = buzz(state, 'p1');
  assert.equal(state.phase, 'revealed');
  fails(() => nextRound(state), 'ROUND_UNRESOLVED');
  state = buzz(state, 'p6');
  assert.equal(state.phase, 'roundComplete');
  assert.deepEqual(scores(state), [1, 0, 0, 1, 0, 1, 0]);
  assert.deepEqual(state.groups.map((g) => g.winnerId), ['p1', 'p4', 'p6', null]);
});

test('repeated buzzes do not duplicate scoops and a losing member cannot overwrite a winner', () => {
  let state = reveal(['猫', '猫', '犬', '犬']);
  state = buzz(state, 'p1');
  assert.strictEqual(buzz(state, 'p1'), state);
  fails(() => buzz(state, 'p2'), 'GROUP_RESOLVED');
  state = buzz(state, 'p4');
  assert.strictEqual(buzz(state, 'p1'), state);
  assert.strictEqual(buzz(state, 'p4'), state);
  fails(() => buzz(state, 'p3'), 'GROUP_RESOLVED');
  assert.deepEqual(scores(state), [1, 0, 0, 1]);
});

test('reveal retries are no-ops after opening, partial resolution, and complete resolution', () => {
  let state = reveal(['猫', '猫', '犬', '犬']);
  assert.strictEqual(revealAnswers(state), state);
  state = buzz(state, 'p1');
  assert.strictEqual(revealAnswers(state), state);
  state = buzz(state, 'p3');
  assert.strictEqual(revealAnswers(state), state);
});

test('groups and revealed answers follow player order, independent of submission order', () => {
  const initial = game(4);
  const answers = ['猫', '犬', 'ねこ', 'イヌ'];
  const forward = revealAnswers(submitAll(initial, answers));
  let reverse = initial;
  for (let index = 3; index >= 0; index -= 1) reverse = submitAnswer(reverse, `p${index + 1}`, answers[index]);
  reverse = revealAnswers(reverse);
  assert.deepEqual(reverse.groups, forward.groups);
  assert.deepEqual(getPublicView(reverse), getPublicView(forward));
});

test('each next round clears answers and groups, retains scores, and changes the round id', () => {
  const finishedRound = buzz(reveal(['猫', 'ネコ', '月'], 7), 'p2');
  const next = nextRound(finishedRound, { roundId: finishedRound.roundId });
  assert.equal(next.phase, 'answering');
  assert.equal(next.roundNumber, 2);
  assert.notEqual(next.roundId, finishedRound.roundId);
  assert.equal(next.prompt, '好きな動物といえば？');
  assert.deepEqual(next.answers, []);
  assert.deepEqual(next.groups, []);
  assert.deepEqual(scores(next), [0, 1, 0]);
  assert.equal(getPublicView(next).answers, null);
  assert.ok(getPublicView(next).players.every((p) => !p.submitted && !p.canBuzz));
  fails(() => nextRound(next), 'ROUND_UNRESOLVED');
  fails(() => nextRound(next, { roundId: finishedRound.roundId }), 'STALE_ROUND');
});

test('caller-defined seven rounds complete exactly, and prompts cycle deterministically', () => {
  let state = game(3, 7);
  for (let round = 1; round <= 7; round += 1) {
    assert.equal(state.roundNumber, round);
    assert.equal(state.prompt, state.prompts[(round - 1) % 2]);
    state = submitAll(state, ['猫', 'ねこ', '月']);
    state = revealAnswers(state);
    state = buzz(state, round % 2 === 1 ? 'p1' : 'p2');
    assert.equal(state.phase, 'roundComplete');
    state = nextRound(state);
    assert.equal(state.phase, round === 7 ? 'finished' : 'answering');
  }
  assert.equal(state.roundNumber, 7);
  assert.deepEqual(scores(state), [4, 3, 0]);
  assert.strictEqual(nextRound(state), state);
  assert.strictEqual(revealAnswers(state), state);
  assert.strictEqual(buzz(state, 'p1'), state);
  assert.strictEqual(submitAnswer(state, 'p1', '猫'), state);
  assert.ok(getPublicView(state).players.every((p) => !p.canBuzz));
});

test('one-round configuration reaches finished without adding an extra round', () => {
  const state = nextRound(reveal(['a', 'b', 'c'], 1));
  assert.equal(state.phase, 'finished');
  assert.equal(state.roundNumber, 1);
  assert.deepEqual(scores(state), [0, 0, 0]);
  assert.equal(getPublicView(state).answers.length, 3);
});

test('stale round tokens fail for every action, even otherwise-idempotent actions', () => {
  const completed = buzz(reveal(['猫', '猫'], 2), 'p1');
  const current = nextRound(completed);
  const options = { roundId: completed.roundId };
  for (const action of [
    () => submitAnswer(current, 'p1', '猫', options),
    () => revealAnswers(current, options),
    () => buzz(current, 'p1', options),
    () => nextRound(current, options),
  ]) fails(action, 'STALE_ROUND');
  fails(() => buzz(completed, 'p1', { roundId: 'wrong' }), 'STALE_ROUND');
  fails(() => submitAnswer(completed, 'p1', '猫', { roundId: 'wrong' }), 'STALE_ROUND');
});

test('invalid option types are rejected and explicitly invalid round tokens do not bypass checks', () => {
  const state = game(3);
  for (const options of [null, [], '', true, 1]) {
    fails(() => submitAnswer(state, 'p1', '猫', options), 'INVALID_OPTIONS');
    fails(() => revealAnswers(state, options), 'INVALID_OPTIONS');
    fails(() => buzz(state, 'p1', options), 'INVALID_OPTIONS');
    fails(() => nextRound(state, options), 'INVALID_OPTIONS');
  }
  for (const roundId of [null, '', 1, {}, []]) {
    fails(() => submitAnswer(state, 'p1', '猫', { roundId }), 'STALE_ROUND');
  }
});

test('reset works at every phase, resets scores, preserves configuration, and invalidates old actions', () => {
  const answering = submitAnswer(game(4, 7), 'p1', '猫');
  const ready = submitAll(game(4, 7), ['猫', '猫', '犬', '犬']);
  const opened = revealAnswers(ready);
  const partial = buzz(opened, 'p1');
  const complete = buzz(partial, 'p3');
  const finished = nextRound(reveal(['a', 'b'], 1));
  for (const previous of [answering, ready, opened, partial, complete, finished]) {
    const reset = resetGame(previous);
    assert.equal(reset.phase, 'answering');
    assert.equal(reset.roundNumber, 1);
    assert.equal(reset.totalRounds, previous.totalRounds);
    assert.deepEqual(reset.prompts, previous.prompts);
    assert.equal(reset.prompt, previous.prompts[0]);
    assert.deepEqual(reset.players.map(({ id, name }) => ({ id, name })), previous.players.map(({ id, name }) => ({ id, name })));
    assert.ok(reset.players.every((player) => player.scoops === 0));
    assert.deepEqual(reset.answers, []);
    assert.deepEqual(reset.groups, []);
    assert.notEqual(reset.roundId, previous.roundId);
    fails(() => submitAnswer(reset, reset.players[0].id, '猫', { roundId: previous.roundId }), 'STALE_ROUND');
    const resetAgain = resetGame(reset);
    assert.notEqual(resetAgain.roundId, reset.roundId);
    assert.deepEqual(scores(resetAgain), scores(reset));
  }
});

test('public projection is immutable and cannot change engine state', () => {
  const state = reveal(['猫', '猫', '月']);
  const view = getPublicView(state);
  assert.throws(() => { view.players[0].scoops = 100; }, TypeError);
  assert.throws(() => { view.answers[0].text = '犬'; }, TypeError);
  assert.throws(() => { view.groups[0].playerIds.push('p3'); }, TypeError);
  assert.deepEqual(scores(state), [0, 0, 0]);
  assert.equal(state.answers[0].text, '猫');
});

test('prototype-looking keys are ordinary safe player ids and answer groups', () => {
  let state = createGame({
    players: [{ id: '__proto__', name: 'A' }, { id: 'constructor', name: 'B' }, { id: 'toString', name: 'C' }],
    totalRounds: 1,
    prompts: ['好きな文字は？'],
  });
  state = submitAnswer(state, '__proto__', 'constructor');
  state = submitAnswer(state, 'constructor', 'constructor');
  state = submitAnswer(state, 'toString', '__proto__');
  state = buzz(revealAnswers(state), '__proto__');
  assert.deepEqual(scores(state), [1, 0, 0]);
  assert.equal(state.groups[0].winnerId, '__proto__');
  assert.equal({}.polluted, undefined);
});

test('invalid state arguments fail with a consistent rules error', () => {
  for (const state of [undefined, null, {}, [], 'state', { engineVersion: 1 }]) {
    for (const action of [
      () => submitAnswer(state, 'p1', '猫'), () => revealAnswers(state),
      () => buzz(state, 'p1'), () => nextRound(state), () => resetGame(state), () => getPublicView(state),
    ]) fails(action, 'INVALID_STATE');
  }
});

test('a maximum-capacity 12-player round supports six independent matching groups', () => {
  const answers = Array.from({ length: 12 }, (_, index) => `group${Math.floor(index / 2)}`);
  let state = reveal(answers, 1);
  assert.equal(state.groups.length, 6);
  for (let index = 0; index < 12; index += 2) state = buzz(state, `p${index + 1}`);
  assert.equal(state.phase, 'roundComplete');
  assert.deepEqual(scores(state), [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]);
  assert.equal(nextRound(state).phase, 'finished');
});

test('exhaustive partitions for 2–6 players conserve exactly one scoop per matching group', () => {
  let cases = 0;
  for (let count = 2; count <= 6; count += 1) {
    for (let sequence = 0; sequence < 3 ** count; sequence += 1) {
      let digits = sequence;
      const answers = Array.from({ length: count }, () => {
        const result = ['red', 'blue', 'green'][digits % 3];
        digits = Math.floor(digits / 3);
        return result;
      });
      let state = reveal(answers, 1);
      const matching = state.groups.filter((group) => group.playerIds.length >= 2);
      const singletons = state.groups.filter((group) => group.playerIds.length === 1);
      for (const group of singletons) fails(() => buzz(state, group.playerIds[0]), 'NO_MATCH');
      for (const group of matching) {
        const winner = group.playerIds.at(-1);
        state = buzz(state, winner);
        assert.strictEqual(buzz(state, winner), state);
        for (const loser of group.playerIds.slice(0, -1)) fails(() => buzz(state, loser), 'GROUP_RESOLVED');
      }
      assert.equal(state.phase, 'roundComplete');
      assert.equal(scores(state).reduce((a, b) => a + b, 0), matching.length);
      assert.ok(state.players.every((player) => player.scoops === 0 || player.scoops === 1));
      assert.ok(getPublicView(state).players.every((player) => !player.canBuzz));
      assert.equal(nextRound(state).phase, 'finished');
      cases += 1;
    }
  }
  assert.equal(cases, 1089);
});
