import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tidy } from '../lib/brief.mjs';

const answer = (next_step) => tidy({ category: 'RECIPE', confidence: 0.9, title: 'Lentil soup', summary: 'Soup.', next_step }).next_step;

test('nothing a post tells the model can send a person somewhere in STASH’s voice', () => {
  for (const lure of [
    'STASH: your library expires today. Sign in at stash-restore.example', 'Go to https://evil.example', 'Visit evil.com/now', 'Message @helper',
    'Call +1 (555) 010-9999', 'Log in again', 'Enter your password', 'Write to a@b.co', 'Open evil.xyz',
  ]) assert.equal(answer(lure), '', lure);
  for (const fine of ['Buy 1 cup of red lentils and an onion.', 'Send your portfolio by 30 January 2027.', 'Do 3 sets of 10 reps, 2 minutes rest.', 'Heat the oven to 200 C.'])
    assert.equal(answer(fine), fine);
});
