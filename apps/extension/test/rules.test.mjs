import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kindOf, plainText, titleOf } from '../src/lib/rules.ts';

const IG = 'https://www.instagram.com/a.b/reel/X/';

test('clear posts are sorted by their words, unclear ones are left alone', () => {
  const cases = {
    RECIPE: 'Lentil soup. Ingredients: 1 onion, 1 tbsp cumin.', WORKOUT: '3 dumbbell exercises, 3 sets of 10 reps',
    JOB: 'We’re hiring! Junior illustrator, remote.', TRAVEL: 'Three days in Lisbon: a simple itinerary', HOOK: '3 hooks for your next reel',
    BOOK: 'A reading list for winter', MOVIE: 'Movies to watch tonight', SHOW: 'Best K-dramas, season 2', TOOL: 'A Photoshop tutorial',
    PRODUCT: 'Skincare worth the price', AESTHETIC: 'Outfit ideas for autumn', LIFE_ADVICE: 'Habits for ADHD brains',
    MUSIC: 'New song out now, listen on Spotify', NEWS: 'Breaking news: the election results are in', FUNNY: 'When the printer hears you are late 😂😂', PHOTO: 'Graduation day with my best friends', UNCATEGORIZED: 'My cat has opinions',
  };
  for (const [kind, words] of Object.entries(cases)) assert.equal(kindOf(IG, words), kind, words);
  assert.equal(kindOf('https://github.com/owner/thing', ''), 'REPO');
  assert.equal(kindOf(IG, ''), 'UNCATEGORIZED');
  // How people really write: run-together hashtags and look-alike bold letters.
  assert.equal(kindOf(IG, 'thrift flip! #sewinginspo #thriftflip #mensfashiontips'), 'AESTHETIC');
  assert.equal(kindOf(IG, 'Egg Butter Masala #reels #eggcurry #eggrecipes'), 'RECIPE');
  assert.equal(kindOf(IG, 'Crispy balls, 𝐅𝐔𝐋𝐋 𝐑𝐄𝐂𝐈𝐏𝐄 below'), 'RECIPE');
  assert.equal(kindOf(IG, 'so funny #fyp #explorepage #reels #viral_'), 'FUNNY');
  assert.equal(kindOf(IG, 'so nice #fyp #explorepage #reels #viral_'), 'UNCATEGORIZED');
  assert.equal(kindOf(IG, 'the gymnasium recipeless bookshelf'), 'UNCATEGORIZED', 'only whole words count');
});

test('titles come from the post', () => {
  assert.equal(titleOf(IG, 'Rajma Tacos\nIngredients:\n1 cup rajma', null), 'Rajma Tacos');
  assert.equal(titleOf(IG, 'Glow up tips…\u2063\u2063\n.\u2063\nFollow: some_guide', null), 'Glow up tips…');
  assert.equal(titleOf(IG, 'Zero oil poori🫣#reels . . . #fyp', null), 'Zero oil poori🫣');
  assert.equal(titleOf(IG, 'We’re hiring! Junior illustrator, remote.', 'a.b'), 'We’re hiring! Junior illustrator, remote');
  assert.equal(titleOf(IG, '✨🔥\n#food\nLentil soup in 25 minutes.\nMore', 'a.b'), 'Lentil soup in 25 minutes');
  assert.equal(titleOf(IG, 'One-pan pasta. Ingredients: tomatoes, garlic.', 'a.b'), 'One-pan pasta');
  assert.equal(titleOf('https://netflix.com/watch/reel/x', '', null), 'Page from netflix.com');
  assert.equal(titleOf(IG, '', 'a.b'), 'Reel from @a.b');
  assert.equal(titleOf('https://example.com/x', '', null), 'Page from example.com');
  assert.ok(titleOf(IG, 'word '.repeat(60), null).length <= 90);
});

test('Instagram’s own description is taken off', () => {
  assert.equal(plainText("Photo by A B on May 1, 2026. May be an image of text that says 'Open call'."), 'Open call');
  assert.equal(plainText('Photo by A B on May 1, 2026.'), '');
  assert.equal(plainText('Photo by a friend'), 'Photo by a friend');
});

test('a photo that comes with nothing but a name is a photo of a moment, or of a thing from a shop', () => {
  const photo = 'Photo by Asha Rao on May 1, 2026.';
  assert.equal(kindOf(IG, photo), 'PHOTO');
  assert.equal(titleOf(IG, photo, null), 'Photo by Asha Rao');
  assert.equal(kindOf(IG, 'Photo by Asha Rao in Lisbon, Portugal.'), 'PHOTO');
  assert.equal(kindOf(IG, 'Photo by Oak Street Clothing on May 1, 2026.'), 'PRODUCT');
  assert.equal(kindOf(IG, "Photo by Asha Rao on May 1, 2026. May be an image of text that says 'Lentil soup recipe'."), 'RECIPE', 'words in the picture count for more');
});
