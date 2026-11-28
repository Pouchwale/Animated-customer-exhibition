import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ratingLevel, recommend, tagMatch, type PriorityInput, type RecommendTopic, type SuggestionParameter } from '@pw/shared';
import { seedParameters, seedSuggestionParameters } from '../../prisma/seed-data.js';

const p = (...keys: string[]): PriorityInput[] => keys.map((key) => ({ key, label: key }));

/** One parameter whose options have topic → stars. */
function param(key: string, options: { label: string; stars: Record<string, number> }[]): SuggestionParameter {
  return {
    id: key,
    key,
    name: key,
    description: null,
    sortOrder: 1,
    enabled: true,
    options: options.map((o, i) => ({
      id: `${key}/${o.label}`,
      parameterId: key,
      label: o.label,
      description: null,
      sortOrder: i + 1,
      enabled: true,
      ratings: Object.entries(o.stars).map(([topicKey, stars]) => ({ topicKey, stars, reason: null })),
    })),
  };
}

const topic = (key: string, sortOrder: number, active = true): RecommendTopic => ({ key, name: key.toUpperCase(), sortOrder, active });

/** The seeded parameters and topics, as the API loads them. */
const seededParams: SuggestionParameter[] = seedSuggestionParameters.map((sp, i) => ({
  ...param(sp.key, []),
  sortOrder: i + 1,
  options: sp.options.map((o, j) => ({
    id: `${sp.key}/${o.label}`,
    parameterId: sp.key,
    label: o.label,
    description: o.description,
    sortOrder: j + 1,
    enabled: true,
    ratings: Object.entries(o.ratings).map(([topicKey, [stars, reason]]) => ({ topicKey, stars, reason })),
  })),
}));
const seededTopics = seedParameters.map((t, i) => ({ key: t.key, name: t.name, sortOrder: i + 1, active: true }));

describe('recommend(): which ranked topics count', () => {
  const world = [
    param('print-type', [
      { label: 'Hidden fan', stars: { hidden: 5, price: 1 } },
      { label: 'Cheap', stars: { hidden: 1, price: 4 } },
    ]),
  ];
  const topics = [topic('price', 1), topic('hidden', 2, false)];

  it('a ranked topic the admin has hidden is ignored', () => {
    const r = recommend(world, p('hidden', 'price'), topics).recommendations[0]!;
    assert.equal(r.recommended.label, 'Cheap');
    assert.equal(r.recommended.stars, 4, 'only price counts');
    assert.deepEqual(
      r.recommended.ratings.map((x) => [x.rank, x.key]),
      [[1, 'price']],
      'the hidden topic is not listed either; the rest are renumbered, so price becomes #1 (full weight)',
    );
    // Without the topic list every ranked key counts, as before.
    assert.equal(recommend(world, p('hidden', 'price')).recommendations[0]!.recommended.label, 'Hidden fan');
  });

  it('only unknown, hidden or "custom:" keys → no recommendations (but the breakdown is kept)', () => {
    const ranking = [{ key: 'custom:mine', label: 'Mine' }, ...p('nope', 'hidden')];
    const rated = [param('print-type', [{ label: 'A', stars: { 'custom:mine': 5, nope: 5, hidden: 5 } }])];
    const r = recommend(rated, ranking, topics);
    assert.deepEqual(r.recommendations, []);
    assert.deepEqual(
      r.breakdown.map((b) => b.key),
      ['custom:mine', 'nope', 'hidden'],
    );
    // One real topic in the list is enough.
    assert.equal(recommend(world, [...ranking, ...p('price')], topics).recommendations.length, 1);
  });

  it('ranks beyond 5 use the fallback weight (10)', () => {
    const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
    const all = keys.map((k, i) => topic(k, i + 1));
    const one = [param('x', [{ label: 'Late bloomer', stars: { a: 1, f: 5 } }])];
    const r = recommend(one, p(...keys), all);
    // Rank 6 is the last Medium with the default 3 High / 3 Medium; its weight is the fallback.
    assert.deepEqual(r.breakdown[5], { rank: 6, key: 'f', label: 'f', level: 'MEDIUM', weight: 10 });
    // (100×1 + 10×5) / (100 + 10) = 1.36
    assert.equal(r.recommendations[0]!.recommended.stars, 1.4);
    assert.equal(r.recommendations[0]!.recommended.matchPercent, 28);
  });
});

describe("recommend(): Step 2 sections match the admin's tags (5★ High, 2–4★ Medium, 1★ Low)", () => {
  const keys = ['a', 'b', 'c'];
  const all = keys.map((k, i) => topic(k, i + 1));
  const world = [
    param('x', [
      { label: 'All-rounder', stars: { a: 3, b: 2, c: 3 } }, // M M M
      { label: 'A star', stars: { a: 5, b: 1, c: 1 } }, // H L L
      { label: 'Strong', stars: { a: 4, b: 5, c: 5 } }, // M H H
    ]),
  ];
  const lv = (...pairs: [string, 'HIGH' | 'MEDIUM' | 'LOW'][]): PriorityInput[] => pairs.map(([key, level]) => ({ key, label: key, level }));

  it('every topic in Medium → the option whose tags are all Medium, even with fewer stars', () => {
    const r = recommend(world, lv(['a', 'MEDIUM'], ['b', 'MEDIUM'], ['c', 'MEDIUM']), all);
    const rec = r.recommendations[0]!;
    assert.equal(rec.recommended.label, 'All-rounder');
    assert.equal(rec.recommended.stars, 5, 'a perfect match');
    assert.deepEqual(
      rec.recommended.ratings.map((x) => [x.key, x.level, x.stars]),
      [
        ['a', 'MEDIUM', 3],
        ['b', 'MEDIUM', 2],
        ['c', 'MEDIUM', 3],
      ],
    );
    assert.deepEqual(
      r.breakdown.map((b) => [b.key, b.level, b.weight]),
      [
        ['a', 'MEDIUM', 1],
        ['b', 'MEDIUM', 1],
        ['c', 'MEDIUM', 1],
      ],
      'every topic counts the same',
    );
  });

  it('each option wins with its own pattern', () => {
    assert.equal(recommend(world, lv(['a', 'HIGH'], ['b', 'LOW'], ['c', 'LOW']), all).recommendations[0]!.recommended.label, 'A star');
    assert.equal(recommend(world, lv(['a', 'MEDIUM'], ['b', 'HIGH'], ['c', 'HIGH']), all).recommendations[0]!.recommended.label, 'Strong');
  });

  it('one step apart is half a match, High vs Low none', () => {
    assert.deepEqual(
      [5, 4, 3, 2, 1, 0].map((stars) => tagMatch('HIGH', stars)),
      [5, 2.5, 2.5, 2.5, 0, 0],
    );
    assert.deepEqual(
      [5, 3, 1].map((stars) => tagMatch('MEDIUM', stars)),
      [2.5, 5, 2.5],
    );
    // Only b in High: Strong (5★ = High) matches, A star (1★ = Low) doesn't.
    const rec = recommend(world, lv(['b', 'HIGH']), all).recommendations[0]!;
    assert.equal(rec.recommended.label, 'Strong');
    assert.deepEqual(
      [rec.recommended.stars, ...rec.others.map((o) => o.stars)],
      [5, 2.5, 0],
    );
  });

  it('a tie goes to more stars overall', () => {
    const tie = [
      param('x', [
        { label: 'Fewer stars', stars: { a: 2 } },
        { label: 'More stars', stars: { a: 4 } },
      ]),
    ];
    assert.equal(recommend(tie, lv(['a', 'MEDIUM']), all).recommendations[0]!.recommended.label, 'More stars');
  });

  it('without sections the rank weights apply, as before', () => {
    assert.deepEqual(
      recommend(world, p('a', 'b'), all).breakdown.map((b) => b.weight),
      [100, 80],
    );
    assert.equal(recommend(world, p('a', 'b'), all).recommendations[0]!.recommended.ratings[0]!.level, undefined);
  });
});

describe('recommend(): result shape', () => {
  it('matchPercent = round(stars × 20) from the rounded stars, for every ranking tried', () => {
    const keys = seededTopics.map((t) => t.key);
    const rankings = [p('price', 'moq'), p('moq', 'price'), p(...keys), p(...[...keys].reverse()), p('print-quality'), p('delivery-time', 'price', 'moq')];
    let checked = 0;
    for (const ranking of rankings) {
      for (const rec of recommend(seededParams, ranking, seededTopics).recommendations) {
        assert.equal(rec.recommended.matchPercent, Math.round(rec.recommended.stars * 20), `${rec.key} ${rec.recommended.stars}`);
        checked++;
      }
    }
    assert.ok(checked >= rankings.length);
  });

  it('others are slim: id, label and stars only, best first', () => {
    const rec = recommend(seededParams, p('price', 'moq'), seededTopics).recommendations.find((r) => r.key === 'print-type')!;
    assert.equal(rec.others.length, 4);
    for (const o of rec.others) assert.deepEqual(Object.keys(o).sort(), ['id', 'label', 'stars']);
    const stars = [rec.recommended.stars, ...rec.others.map((o) => o.stars)];
    assert.deepEqual(
      stars,
      [...stars].sort((a, b) => b - a),
    );
  });

  it('never changes its inputs (the server shares them between requests)', () => {
    const deepFreeze = <T>(x: T): T => {
      if (x && typeof x === 'object') {
        for (const v of Object.values(x)) deepFreeze(v);
        Object.freeze(x);
      }
      return x;
    };
    const params = structuredClone(seededParams);
    const ranking = p('special-colour', 'price', 'moq');
    const topics = [...structuredClone(seededTopics)].reverse(); // not in admin order
    const before = structuredClone({ params, ranking, topics });
    deepFreeze(params);
    deepFreeze(ranking);
    deepFreeze(topics);
    const first = recommend(params, ranking, topics); // frozen: any write would throw
    assert.deepEqual({ params, ranking, topics }, before);
    assert.deepEqual(recommend(params, ranking, topics), first, 'same answer every time');
  });
});

describe('ratingLevel(): stars as tags', () => {
  it('5 = High, 1 = Low, 2–4 = Medium, 0 = not rated', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(ratingLevel), [null, 'LOW', 'MEDIUM', 'MEDIUM', 'MEDIUM', 'HIGH']);
  });
});
