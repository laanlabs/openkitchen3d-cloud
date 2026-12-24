// Our files after a trip through OpenPlan3D. tests/fixtures/openplan holds what OpenPlan3D's own
// exporter wrote after opening tests/fixtures/ios files and editing them
// (scripts/openplan-reexport/run.sh regenerates them against an OpenPlan3D checkout).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromOpenPlan, storyCount, toOpenPlan } from '../src/lib/io/openplan';
import { decodePayload, encodePayload, MAX_PAYLOAD_CHARS } from '../src/lib/io/transfer';
import { generateParts } from '../src/lib/layout/runs';
import { validate } from '../src/lib/layout/validation';
import { defaultRoom, newProject, propose } from '../src/lib/layout/templates';
import type { KitchenCabinetInstance, Project } from '../src/lib/model/types';

const read = (dir: string, file: string) => JSON.parse(readFileSync(join(__dirname, 'fixtures', dir, file), 'utf8'));
const SOURCES = ['ios-sample-kitchen', 'roundtrip-web-na-u-kitchen'];
const sent = (name: string) => fromOpenPlan(read('ios', `${name}.openplan3d.json`));
const returned = (name: string, edit: string) => fromOpenPlan(read('openplan', `${name}--${edit}.json`));
const meta = (name: string): any[] => read('ios', `${name}.openplan3d.json`).openkitchen3d.cabinets;
const cabinet = (p: Project, id: string) => p.kitchen.cabinets.find((c) => c.id === id)!;
/** Position and size to the millimetre, heading to the degree. */
const shape = (c: KitchenCabinetInstance) => [c.anchor.x, c.anchor.y, c.anchor.elevation, c.width, c.depth, c.height, ((c.rotation % 360) + 360) % 360].map(Math.round);

describe.each(SOURCES)('%s back from OpenPlan3D', (name) => {
  it('comes back as it left when nothing was edited there', () => {
    const a = sent(name), b = returned(name, 'untouched');
    expect(b.kitchen.cabinets.map((c) => [c.id, c.sku, c.productId, c.wallId, ...shape(c)])).toEqual(a.kitchen.cabinets.map((c) => [c.id, c.sku, c.productId, c.wallId, ...shape(c)]));
    expect(b.walls.map((w) => w.id)).toEqual(a.walls.map((w) => w.id));
    expect(b.openings.map((o) => [o.id, o.wallId, o.kind, o.hingeLeft])).toEqual(a.openings.map((o) => [o.id, o.wallId, o.kind, o.hingeLeft]));
    expect([b.name, b.units, b.catalogId, b.ceilingHeight, b.kitchen.style]).toEqual([a.name, a.units, a.catalogId, a.ceilingHeight, a.kitchen.style]);
    expect(generateParts(b).map((g) => [g.kind, Math.round(g.width)])).toEqual(generateParts(a).map((g) => [g.kind, Math.round(g.width)]));
    expect(validate(b).map((w) => w.rule)).toEqual(validate(a).map((w) => w.rule));
  });

  it('takes a resize, a move and a lift made in OpenPlan3D', () => {
    const a = sent(name), b = returned(name, 'cabinets-edited');
    const base = meta(name).find((c) => c.wallId && c.elevation === 0), lifted = meta(name).find((c) => c.elevation > 0);
    const was = cabinet(a, base.id), now = cabinet(b, base.id);
    expect(now.width).toBeCloseTo(was.width + 300, 3);
    expect(now.anchor.x).toBeCloseTo(was.anchor.x + 400, 3);
    expect([now.depth, now.height]).toEqual([was.depth, was.height]);
    expect(now.sku).toBe(was.sku);
    // Turned a quarter and pulled along: no longer standing against its wall.
    expect(was.wallId).toBeTruthy();
    expect(now.wallId).toBeUndefined();
    expect(cabinet(b, lifted.id).anchor.elevation).toBeCloseTo(cabinet(a, lifted.id).anchor.elevation + 200, 3);
    // Everything else is where it was.
    for (const c of a.kitchen.cabinets) if (c.id !== base.id && c.id !== lifted.id) expect(shape(cabinet(b, c.id))).toEqual(shape(c));
  });

  it('frees the cabinets of a wall deleted in OpenPlan3D', () => {
    const a = sent(name), b = returned(name, 'wall-deleted');
    const gone = meta(name).find((c) => c.wallId && c.elevation === 0).wallId;
    expect(b.walls).toHaveLength(a.walls.length - 1);
    expect(b.openings.every((o) => b.walls.some((w) => w.id === o.wallId))).toBe(true);
    expect(b.kitchen.cabinets).toHaveLength(a.kitchen.cabinets.length);
    for (const c of b.kitchen.cabinets) {
      if (c.wallId) expect(b.walls.some((w) => w.id === c.wallId)).toBe(true);
      expect(c.wallId === undefined).toBe(cabinet(a, c.id).wallId === gone || cabinet(a, c.id).wallId === undefined);
    }
    expect(() => { generateParts(b); validate(b); toOpenPlan(b); }).not.toThrow();
  });

  it('reads only the kitchen’s floor of a plan with two', () => {
    const file = read('openplan', `${name}--two-floors.json`);
    expect(storyCount(file)).toBe(2);
    const a = sent(name), b = fromOpenPlan(file);
    expect(b.walls.map((w) => w.id)).toEqual(a.walls.map((w) => w.id));
    expect(b.openings.map((o) => o.id)).toEqual(a.openings.map((o) => o.id));
    expect(b.fixtures.map((f) => f.id)).toEqual(a.fixtures.map((f) => f.id));
    expect(b.kitchen.cabinets.map((c) => c.id)).toEqual(a.kitchen.cabinets.map((c) => c.id));
    expect(validate(b).map((w) => w.rule)).toEqual(validate(a).map((w) => w.rule));
  });

  it('keeps a door’s side, swing and style, a deleted cabinet deleted and a new object as a fixture', () => {
    const file = read('openplan', `${name}--door-changed-cabinet-deleted.json`);
    const a = sent(name), b = fromOpenPlan(file);
    const base = meta(name).find((c) => c.wallId && c.elevation === 0);
    expect(b.kitchen.cabinets.map((c) => c.id)).toEqual(a.kitchen.cabinets.map((c) => c.id).filter((id) => id !== base.id));
    expect(b.fixtures.map((f) => f.id)).toEqual([...a.fixtures.map((f) => f.id), 'added-in-openplan']);
    const door = b.openings.find((o) => o.kind === 'door')!;
    expect([door.hingeLeft, door.opensInward, door.style]).toEqual([file.doors[0].hingeLeft, false, 'sliding']);
    // …and writes them again for the trip back.
    const again = (toOpenPlan(b) as any).doors.find((d: any) => d.identifier === door.id);
    expect([again.hingeLeft, again.opensInward, again.style]).toEqual([file.doors[0].hingeLeft, false, 'sliding']);
  });
});

describe('plans drawn in OpenPlan3D', () => {
  const plan = () => {
    const j = toOpenPlan(propose(newProject({ name: 'Plan', room: defaultRoom('rectangle'), catalogId: 'starter', units: 'metric' }), 'l')) as Record<string, any>;
    delete j.openkitchen3d; // a plain OpenPlan3D file: walls, openings and furniture only
    return j;
  };
  const onFloor = (j: Record<string, any>, story: number, suffix: string) => {
    const copy = structuredClone(j);
    for (const key of ['walls', 'doors', 'windows', 'openings', 'objects', 'sections']) {
      for (const x of copy[key]) {
        x.story = story;
        if (x.identifier) x.identifier += suffix;
        if (x.parentIdentifier) x.parentIdentifier += suffix;
      }
    }
    return copy;
  };

  it('opens the floor whose room is the kitchen', () => {
    const ground = plan(), upper = onFloor(plan(), 1, '-s1');
    ground.sections[0] = { ...ground.sections[0], label: 'livingRoom', displayName: 'Lounge' };
    upper.sections[0] = { ...upper.sections[0], label: 'room', displayName: 'Kitchen' };
    const both = { ...ground };
    for (const key of ['walls', 'doors', 'windows', 'openings', 'objects', 'sections']) both[key] = [...ground[key], ...upper[key]];
    both.stories = [{ index: 0, name: 'Ground Floor' }, { index: 1, name: 'First Floor' }];
    const p = fromOpenPlan(both);
    expect(p.walls).toHaveLength(ground.walls.length);
    expect(p.walls.every((w) => w.id.endsWith('-s1'))).toBe(true);
    expect(p.fixtures.every((f) => f.id.endsWith('-s1'))).toBe(true);
    expect(p.name).toBe('Kitchen');
  });

  it('opens the ground floor when no room is a kitchen', () => {
    const ground = plan(), below = onFloor(plan(), -1, '-b');
    for (const j of [ground, below]) j.sections[0] = { ...j.sections[0], label: 'room', displayName: 'Room 1' };
    const both = { ...ground };
    for (const key of ['walls', 'doors', 'windows', 'openings', 'objects', 'sections']) both[key] = [...below[key], ...ground[key]];
    const p = fromOpenPlan(both);
    expect(p.walls.map((w) => w.id)).toEqual(ground.walls.map((w: any) => w.identifier));
  });

  it('leaves out a wall dragged to a point, with its window, instead of refusing the plan', () => {
    const j = plan();
    const wall = j.walls.find((w: any) => j.windows.some((o: any) => o.parentIdentifier === w.identifier)) ?? j.walls[0];
    wall.dimensions[0] = 0;
    const p = fromOpenPlan(j);
    expect(p.walls).toHaveLength(j.walls.length - 1);
    expect(p.openings.every((o) => o.wallId !== wall.identifier)).toBe(true);
    expect(p.openings).toHaveLength([...j.doors, ...j.windows, ...j.openings].filter((o: any) => o.parentIdentifier !== wall.identifier).length);
  });
});

describe('transfer link limits', () => {
  it('refuses a payload longer than the family’s limit before decoding it', async () => {
    await expect(decodePayload('A'.repeat(MAX_PAYLOAD_CHARS + 1))).rejects.toThrow(/more data than a kitchen/);
  });

  it('stops inflating at the byte limit', async () => {
    const payload = await encodePayload({ pad: 'x'.repeat(200_000) });
    expect(payload.length).toBeLessThan(2_000); // compresses to almost nothing
    await expect(decodePayload(payload, 100_000)).rejects.toThrow(/more data than a kitchen/);
    expect(await decodePayload(payload)).toEqual({ pad: 'x'.repeat(200_000) });
  });

  it('reports a damaged payload as damaged', async () => {
    await expect(decodePayload('AAAA____')).rejects.toThrow(/damaged/);
  });
});
