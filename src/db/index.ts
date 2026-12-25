import Dexie, { type EntityTable } from 'dexie';
import type {
  AppMeta,
  Character,
  Diagram,
  EntityLink,
  FieldTemplate,
  StatusTemplate,
  StoredImage,
  WorldCategory,
  WorldEntity,
} from '../types/schema';
import { nowIso } from '../utils/id';

export class CharacterAppDB extends Dexie {
  characters!: EntityTable<Character, 'id'>;
  worldCategories!: EntityTable<WorldCategory, 'id'>;
  worldEntities!: EntityTable<WorldEntity, 'id'>;
  entityLinks!: EntityTable<EntityLink, 'id'>;
  diagrams!: EntityTable<Diagram, 'id'>;
  images!: EntityTable<StoredImage, 'id'>;
  fieldTemplates!: EntityTable<FieldTemplate, 'id'>;
  statusTemplates!: EntityTable<StatusTemplate, 'id'>;
  appMeta!: EntityTable<AppMeta, 'key'>;

  constructor() {
    super('charash_local_db');

    this.version(1).stores({
      characters:
        'id, basic.name, basic.ruby, *tags, updatedAt, createdAt, sortOrder',
      worldCategories: 'id, sortOrder, name',
      worldEntities:
        'id, categoryId, parentId, name, ruby, *tags, updatedAt, createdAt, sortOrder',
      entityLinks:
        'id, [sourceType+sourceId], [targetType+targetId], category, updatedAt',
      diagrams: 'id, name, updatedAt',
      images: 'id, [ownerType+ownerId], role, sortOrder, createdAt',
      fieldTemplates: 'id, scope, worldCategoryId, sortOrder',
      statusTemplates: 'id, name, updatedAt',
      appMeta: 'key',
    });
  }
}

export const db = new CharacterAppDB();

export async function ensureInitialData(): Promise<void> {
  const now = nowIso();
  await db.transaction(
    'rw',
    [db.appMeta, db.worldCategories, db.statusTemplates],
    async () => {
      const existingMeta = await db.appMeta.get('singleton');
      if (existingMeta) return;

      const defaultStatTemplateId = 'tpl-stat-basic6';

      await db.appMeta.put({
        key: 'singleton',
        schemaVersion: 1,
        lastBackupAt: null,
        defaultStatTemplateId,
        updatedAt: now,
      });

      await db.worldCategories.bulkPut([
        {
          id: 'cat-country',
          name: '国',
          iconName: 'flag',
          color: '#2563EB',
          sortOrder: 1,
          isSystem: true,
        },
        {
          id: 'cat-region',
          name: '地域',
          iconName: 'map',
          color: '#059669',
          sortOrder: 2,
          isSystem: true,
        },
        {
          id: 'cat-city',
          name: '都市・施設',
          iconName: 'building',
          color: '#D97706',
          sortOrder: 3,
          isSystem: true,
        },
        {
          id: 'cat-org',
          name: '組織',
          iconName: 'users',
          color: '#7C3AED',
          sortOrder: 4,
          isSystem: true,
        },
        {
          id: 'cat-term',
          name: '用語・歴史',
          iconName: 'book',
          color: '#475569',
          sortOrder: 5,
          isSystem: true,
        },
      ]);

      await db.statusTemplates.put({
        id: defaultStatTemplateId,
        name: '基本能力6項目',
        items: [
          { id: 'stat-1', label: '筋力', defaultValue: 50, min: 0, max: 100, color: '#ef4444' },
          { id: 'stat-2', label: '敏捷', defaultValue: 50, min: 0, max: 100, color: '#f59e0b' },
          { id: 'stat-3', label: '耐久', defaultValue: 50, min: 0, max: 100, color: '#10b981' },
          { id: 'stat-4', label: '知力', defaultValue: 50, min: 0, max: 100, color: '#3b82f6' },
          { id: 'stat-5', label: '魔力', defaultValue: 50, min: 0, max: 100, color: '#8b5cf6' },
          { id: 'stat-6', label: '幸運', defaultValue: 50, min: 0, max: 100, color: '#ec4899' },
        ],
        createdAt: now,
        updatedAt: now,
      });
    }
  );
}
