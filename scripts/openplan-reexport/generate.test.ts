// Opens OpenKitchen3D files in OpenPlan3D (createProjectFromRoomPlan), edits them the way a person
// would there, and writes what OpenPlan3D exports (projectToPreparedRoomPlan) into
// tests/fixtures/openplan. tests/openplan-return.test.ts reads those files with our importer.
// describe/it/expect come from vitest globals (this folder has no node_modules).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateRoomPlan } from '$lib/utils/roomplanValidation';
import { createProjectFromRoomPlan } from '$lib/utils/roomplanImport';
import { projectToPreparedRoomPlan, sortedJson } from '$lib/utils/interchange';

const source = process.env.OK3D_SOURCE_DIR!, out = process.env.OK3D_OUT_DIR!;

describe('OpenPlan3D re-exports of OpenKitchen3D files', () => {
  for (const name of ['ios-sample-kitchen', 'roundtrip-web-na-u-kitchen']) {
    it(name, () => {
      const data = JSON.parse(readFileSync(join(source, `${name}.openplan3d.json`), 'utf8'));
      const open = () => createProjectFromRoomPlan(structuredClone(data), 'x') as any;
      const save = (edit: string, project: any) => {
        const file = projectToPreparedRoomPlan(project);
        validateRoomPlan(file);
        writeFileSync(join(out, `${name}--${edit}.json`), sortedJson(file, 1) + '\n');
      };
      const meta: any[] = data.openkitchen3d.cabinets;
      const base = meta.find((c) => c.wallId && c.elevation === 0), lifted = meta.find((c) => c.elevation > 0);
      expect(base && lifted).toBeTruthy();

      save('untouched', open());

      // One base cabinet widened by 30 cm, moved 40 cm and turned; one wall cabinet raised 20 cm.
      let p = open();
      const item = (id: string) => p.floors[0].furniture.find((f: any) => f.id === id);
      const wide = item(base.id), raised = item(lifted.id);
      wide.width = base.width * 100 + 30;
      wide.position.x += 40;
      wide.rotation = (wide.rotation + 90) % 360;
      raised.elevation = lifted.elevation * 100 + 20;
      save('cabinets-edited', p);

      // The wall the base cabinets stand on, with its doors and windows, deleted.
      p = open();
      const floor = p.floors[0];
      floor.walls = floor.walls.filter((w: any) => w.id !== base.wallId);
      floor.doors = floor.doors.filter((d: any) => d.wallId !== base.wallId);
      floor.windows = floor.windows.filter((w: any) => w.wallId !== base.wallId);
      save('wall-deleted', p);

      // A second floor with the same walls and openings, and one chair, above the kitchen.
      p = open();
      const upper = structuredClone(p.floors[0]);
      Object.assign(upper, { id: 'floor-upper', level: 1, name: 'First Floor', rooms: [] });
      upper.furniture = [{ ...structuredClone(upper.furniture[0]), id: 'chair-upstairs', catalogId: 'chair', position: { x: 150, y: 150 } }];
      p.floors.push(upper);
      save('two-floors', p);

      // One cabinet deleted, one object added, the door hung on the other side, opening outward, sliding.
      p = open();
      const f = p.floors[0];
      f.furniture = f.furniture.filter((x: any) => x.id !== base.id);
      f.furniture.push({ ...structuredClone(f.furniture[0]), id: 'added-in-openplan', catalogId: 'chair', position: { x: 150, y: 150 } });
      expect(f.doors.length).toBeGreaterThan(0);
      Object.assign(f.doors[0], { swingDirection: f.doors[0].swingDirection === 'right' ? 'left' : 'right', flipSide: !f.doors[0].flipSide, type: 'sliding' });
      save('door-changed-cabinet-deleted', p);
    });
  }
});
