export type EntityKind = 'character' | 'world';
export type ISODateString = string;

export interface BaseEntity {
  id: string;
  tags: string[];
  themeColor: string;
  isPinned: boolean;
  sortOrder: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'select'
  | 'boolean'
  | 'url';

export interface CustomField {
  id: string;
  templateId: string | null;
  label: string;
  type: CustomFieldType;
  value: string | number | boolean | null;
  options?: string[];
  unit?: string;
  sortOrder: number;
}

export interface FieldTemplate {
  id: string;
  scope: EntityKind;
  worldCategoryId: string | null;
  label: string;
  type: CustomFieldType;
  defaultValue: string | number | boolean | null;
  options?: string[];
  unit?: string;
  sortOrder: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface StatEntry {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  color?: string;
  sortOrder: number;
}

export interface StatusTemplate {
  id: string;
  name: string;
  items: Array<{
    id: string;
    label: string;
    defaultValue: number;
    min: number;
    max: number;
    color?: string;
  }>;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface CharacterBasicProfile {
  name: string;
  ruby: string;
  title: string;
  gender: string;
  age: string;
  birthday: string;
  height: string;
  weight: string;
  originText: string;
  summary: string;
  appearance: string;
  personality: string;
  history: string;
}

export interface Character extends BaseEntity {
  basic: CharacterBasicProfile;
  customFields: CustomField[];
  stats: StatEntry[];
  statTemplateId: string | null;
  statChartType: 'radar' | 'bar';
  avatarImageId: string | null;
  coverImageId: string | null;
  memo: string;
}

export interface WorldCategory {
  id: string;
  name: string;
  iconName: string;
  color: string;
  sortOrder: number;
  isSystem: boolean;
}

export interface MapPinMeta {
  mapImageId: string;
  x: number;
  y: number;
}

export interface WorldEntity extends BaseEntity {
  categoryId: string;
  parentId: string | null;
  name: string;
  ruby: string;
  subtitle: string;
  summary: string;
  description: string;
  customFields: CustomField[];
  thumbnailImageId: string | null;
  coverImageId: string | null;
  mapPin: MapPinMeta | null;
}

export type LinkDirection = 'directed' | 'bidirectional' | 'undirected';

export interface EntityLink {
  id: string;
  sourceType: EntityKind;
  sourceId: string;
  targetType: EntityKind;
  targetId: string;
  category: string;
  label: string;
  reverseLabel?: string;
  direction: LinkDirection;
  color: string;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  strength?: number;
  note: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DiagramNode {
  id: string;
  entityType: EntityKind;
  entityId: string;
  x: number;
  y: number;
  overrideLabel?: string;
  overrideColor?: string;
  scale?: number;
}

export interface DiagramEdgeOption {
  linkId: string;
  hidden: boolean;
  curveOffset?: number;
  colorOverride?: string;
}

export interface Diagram {
  id: string;
  name: string;
  description: string;
  nodes: DiagramNode[];
  edgeOptions: DiagramEdgeOption[];
  viewport: {
    x: number;
    y: number;
    zoom: number;
  };
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type ImageRole = 'avatar' | 'cover' | 'gallery' | 'map';

export interface StoredImage {
  id: string;
  ownerType: EntityKind;
  ownerId: string;
  role: ImageRole;
  blob: Blob;
  thumbnailBlob: Blob;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  caption: string;
  sortOrder: number;
  createdAt: ISODateString;
}

export interface AppMeta {
  key: 'singleton';
  schemaVersion: number;
  lastBackupAt: ISODateString | null;
  defaultStatTemplateId: string | null;
  updatedAt: ISODateString;
}

export type ExportedImageMeta = Omit<StoredImage, 'blob' | 'thumbnailBlob'> & {
  blobPath: string;
  thumbnailPath: string;
};

export interface BackupPayload {
  format: 'charash-local-backup';
  schemaVersion: number;
  exportedAt: ISODateString;
  data: {
    characters: Character[];
    worldCategories: WorldCategory[];
    worldEntities: WorldEntity[];
    entityLinks: EntityLink[];
    diagrams: Diagram[];
    images: ExportedImageMeta[];
    fieldTemplates: FieldTemplate[];
    statusTemplates: StatusTemplate[];
    appMeta: AppMeta[];
  };
}
