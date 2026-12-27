import { FLOOR } from '../web/renderer/props.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITIES, BOOKS, STOPS, asked, doneness, winner } from '../web/activities.js';
import { DRAWINGS, FILMS, SHEET, long, running } from '../web/renderer/pictures.js';
import { isFree, route, clearLine, furnish, SEATS } from '../web/renderer/floor.js';

test('asking for something in chat starts it, with the kind if one is named', () => {
  for (const [said, id, kind = null] of [['Let’s make some tea', 'tea', 'tea'], ['can you make me a coffee?', 'tea', 'coffee'], ['make hot chocolate', 'tea', 'chocolate'], ['let’s cook something', 'cook'], ['Can we make pancakes?', 'cook', 'pancakes'], ['cook dinner with me', 'cook'],
    ['let’s look out the window', 'window'], ['come and look at the city', 'window'], ['read to me', 'read'], ['Hey Mira, read me a poem', 'read', 'poems'], ['let’s water the plants', 'plants'], ['wanna watch a movie?', 'movie'], ['let’s watch the last lighthouse', 'movie', 'lighthouse'],
    ['do you want to draw something', 'draw'], ['draw a cat', 'draw', 'cat'], ['let’s stretch', 'stretch'], ['let’s play rock paper scissors', 'rps'], ['Rock, paper, scissors!', 'rps'], ['let’s play pool', 'pool'], ['want to play a game of pool?', 'pool'], ['can we play eight ball', 'pool'], ['let’s play darts', 'darts'], ['can we play the arcade machine', 'drift'], ['let’s play star drift', 'drift']]) assert.deepEqual(asked(said), { id, kind }, said);
});
test('only mentioning something does not start it', () => {
  for (const said of ['I watched a movie yesterday', 'do you like tea?', 'I love pancakes', 'can you draw?', 'I read a book about cats', 'what do you want to cook tomorrow', 'don’t make tea', 'make me laugh', 'let’s watch the game later', 'my plants died', 'make a fist', 'see you later', 'I made coffee at work', 'look at me', 'play some music', 'go to the pool room', 'I went to the pool today', 'read my mind and tell me what I should do about my job because I am stuck and it is late']) assert.equal(asked(said), null, said);
});
test('stopping is understood, and only when it is about this', () => {
  for (const t of ['stop', "let's stop", 'stop the movie', 'turn off the film', 'stop reading', 'finish the drawing', 'can we stop now', 'stop watching the movie']) assert.ok(STOPS.test(t), t);
  for (const t of ['stop it, you’re making me blush', 'did the movie stop', 'the bus stop', 'when does the film end']) assert.ok(!STOPS.test(t), t);
});
test('there is room to stand everywhere she and the user go, and a way there, with everything from the store out', () => {
  furnish(FLOOR);
  for (const [id, a] of Object.entries(ACTIVITIES)) for (const [who, p] of [['she', typeof a.at === 'object' && [a.at.x, a.at.z]], ['they', Array.isArray(a.you) && a.you]]) if (p) {
    assert.ok(isFree(p[0], p[1], 0.235), `${id}: ${who}`); let at = [0, 0]; for (const to of route(at, [p[0], p[1]], 0.24)) { assert.ok(clearLine(at, to, 0.22), `${id}: ${who}, on the way`); at = to; } assert.ok(Math.hypot(at[0] - p[0], at[1] - p[1]) < 0.15, `${id}: ${who} arrives`); }
  for (const id of ['sofa-left', 'sofa-right']) assert.ok(SEATS.some(s => s.id === id));
});
test('they never stand in each other', () => { for (const [id, a] of Object.entries(ACTIVITIES)) if (Array.isArray(a.you)) assert.ok(Math.hypot(a.at.x - a.you[0], a.at.z - a.you[1]) > 0.5, id); });
test('rock paper scissors and the pan are fair', () => {
  assert.equal(winner('rock', 'scissors'), 1); assert.equal(winner('rock', 'paper'), -1); assert.equal(winner('paper', 'paper'), 0); assert.equal(winner('scissors', 'paper'), 1);
  assert.deepEqual([0.3, 1, 1.3, 1.6].map(doneness), ['raw', 'right', 'crisp', 'burnt']);
});
test('drawings stay on the paper, films run about a minute, and every book has pages', () => {
  for (const [id, make] of Object.entries(DRAWINGS)) { const s = make(); assert.ok(long(s) > 60, id); for (const { points } of s) for (const [x, y] of points) assert.ok(x >= 0 && x <= SHEET.w && y >= 0 && y <= SHEET.h, `${id} ${x} ${y}`); }
  for (const f of Object.values(FILMS)) assert.ok(running(f) > 45 && running(f) < 80, f.name); for (const b of Object.values(BOOKS)) assert.ok(b.pages.length > 1);
});
