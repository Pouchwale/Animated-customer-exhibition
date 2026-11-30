import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PHONE_LIST, boxSpots, moveKey, nearestSpot, phoneBoxRows, phoneBubble, phoneFieldMin, phoneSpots, placesFor, type Spot } from './boxLayout';

/** Every pill (and its 4px shadow) is inside the box, and none of them touch. */
function assertTidy(spots: Spot[], width: number, height: number, label: string) {
  spots.forEach((s, i) => {
    assert.ok(s.x >= 0 && s.x + s.w + 4 <= width + 0.01, `${label}: #${i + 1} sticks out sideways`);
    assert.ok(s.y >= 0 && s.y + s.h + 4 <= height + 0.01, `${label}: #${i + 1} sticks out top or bottom`);
    spots.slice(i + 1).forEach((o) => {
      const apart = o.x >= s.x + s.w + 4 || s.x >= o.x + o.w + 4 || o.y >= s.y + s.h + 4 || s.y >= o.y + o.h + 4;
      assert.ok(apart, `${label}: #${i + 1} touches another`);
    });
  });
}

test('phones: the box always has a place for every topic, and the next free one', () => {
  for (let total = 1; total <= 20; total++) {
    for (let picked = 0; picked <= total; picked++) {
      assert.ok(phoneBoxRows(picked, total) * PHONE_LIST.columns >= placesFor(picked, total), `${picked}/${total}`);
    }
  }
  assert.equal(phoneBoxRows(0, 9), 1);
  assert.equal(phoneBoxRows(9, 9), 5);
});

test('phones: the bubbles make room as the box grows, but stay big enough to read and press', () => {
  // [screen width, height that Step 1's field and the rows of the box share]
  for (const [width, shared] of [
    [390, 446],
    [360, 366],
    [430, 678],
  ] as const) {
    let last = Infinity;
    for (let picked = 0; picked <= 9; picked++) {
      const field = Math.max(phoneFieldMin(9), shared - phoneBoxRows(picked, 9) * PHONE_LIST.row);
      const d = phoneBubble(width, field, 9);
      assert.ok(d >= 68 && d <= last + 0.01, `${width}px, ${picked} picked: ${d}px`);
      assert.ok(9 * Math.PI * (d / 2 + 5) ** 2 <= width * field * 0.65, `${width}px, ${picked} picked: there is room to move`);
      last = d;
    }
  }
});

test('phones: all nine pills fit in the box', () => {
  for (const width of [294, 334, 364, 404]) {
    const rows = phoneBoxRows(9, 9);
    // The inside of the box, as PriorityBox sizes it (54px a row, plus 12px with its 6px border).
    assertTidy(phoneSpots(width, 9), width, rows * PHONE_LIST.row + 6, `${width}px`);
  }
});

test('tablets and desktops: any number of pills fits, all the same size', () => {
  for (const [w, h] of [
    [502, 618],
    [752, 610],
    [241, 800],
    [391, 494],
    [400, 320],
    [1040, 760],
  ] as const) {
    for (let places = 1; places <= 12; places++) {
      const spots = boxSpots(w, h, places);
      assert.equal(spots.length, places);
      assertTidy(spots, w, h, `${w}x${h}, ${places} places`);
      assert.ok(spots.every((s) => s.w === spots[0]!.w && s.h === spots[0]!.h));
    }
  }
});

test('nine topics: one column, or two in a short box; pills stay easy to press', () => {
  const columns = (spots: Spot[]) => new Set(spots.map((s) => Math.round(s.x))).size;
  assert.equal(columns(boxSpots(502, 618, 9)), 1);
  assert.equal(columns(boxSpots(391, 494, 9)), 1);
  assert.equal(columns(boxSpots(400, 320, 9)), 2);
  for (const [w, h] of [[502, 618], [752, 610], [241, 800], [391, 494], [400, 320]] as const) {
    assert.ok(boxSpots(w, h, 9)[0]!.h >= 40, `${w}x${h}`);
  }
});

test('no size yet (before the first measurement): no places', () => {
  assert.deepEqual(boxSpots(0, 0, 4), []);
  assert.deepEqual(phoneSpots(0, 3), []);
});

test('nearestSpot: anywhere on a pill is that pill, and only places with a topic count', () => {
  const spots = boxSpots(502, 618, 9);
  const third = spots[2]!;
  assert.equal(nearestSpot(spots, third.x + 4, third.y + 4, 5), 2, 'its left end');
  assert.equal(nearestSpot(spots, third.x + third.w - 4, third.y + third.h - 4, 5), 2, 'its right end');
  assert.equal(nearestSpot(spots, spots[8]!.x, spots[8]!.y, 5), 4, 'an empty place counts as the last topic');
  const two = phoneSpots(364, 9);
  assert.equal(nearestSpot(two, two[3]!.x + 10, two[3]!.y + 10, 9), 3, 'two columns');
});

test('moveKey moves one topic and keeps the others in order', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveKey(list, 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveKey(list, 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveKey(list, 'b', 99), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveKey(list, 'b', -3), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moveKey(list, 'x', 0), list);
  assert.deepEqual(list, ['a', 'b', 'c', 'd'], 'the original is untouched');
});
