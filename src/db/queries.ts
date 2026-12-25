import { db } from './index';
import type { Diagram, EntityKind, EntityLink } from '../types/schema';

export async function getLinksForEntity(
  entityType: EntityKind,
  entityId: string
): Promise<EntityLink[]> {
  const [outgoing, incoming] = await Promise.all([
    db.entityLinks
      .where('[sourceType+sourceId]')
      .equals([entityType, entityId])
      .toArray(),
    db.entityLinks
      .where('[targetType+targetId]')
      .equals([entityType, entityId])
      .toArray(),
  ]);

  const map = new Map<string, EntityLink>();
  for (const link of [...outgoing, ...incoming]) {
    map.set(link.id, link);
  }
  return Array.from(map.values());
}

export async function deleteEntityCascade(
  entityType: EntityKind,
  entityId: string
): Promise<void> {
  await db.transaction(
    'rw',
    [db.characters, db.worldEntities, db.images, db.entityLinks, db.diagrams],
    async () => {
      if (entityType === 'character') {
        await db.characters.delete(entityId);
      } else {
        await db.worldEntities.delete(entityId);
        const children = await db.worldEntities
          .where('parentId')
          .equals(entityId)
          .toArray();
        if (children.length > 0) {
          await db.worldEntities.bulkPut(
            children.map((c) => ({ ...c, parentId: null }))
          );
        }
      }

      await db.images
        .where('[ownerType+ownerId]')
        .equals([entityType, entityId])
        .delete();

      const links = await getLinksForEntity(entityType, entityId);
      const linkIds = links.map((l) => l.id);
      if (linkIds.length > 0) {
        await db.entityLinks.bulkDelete(linkIds);
      }

      const linkIdSet = new Set(linkIds);
      const diagrams = await db.diagrams.toArray();
      const updatedDiagrams = diagrams
        .map((d): Diagram | null => {
          const nextNodes = d.nodes.filter(
            (n) => !(n.entityType === entityType && n.entityId === entityId)
          );
          const nextEdgeOptions = d.edgeOptions.filter(
            (e) => !linkIdSet.has(e.linkId)
          );
          if (
            nextNodes.length === d.nodes.length &&
            nextEdgeOptions.length === d.edgeOptions.length
          ) {
            return null;
          }
          return { ...d, nodes: nextNodes, edgeOptions: nextEdgeOptions };
        })
        .filter((d): d is Diagram => d !== null);

      if (updatedDiagrams.length > 0) {
        await db.diagrams.bulkPut(updatedDiagrams);
      }
    }
  );
}
