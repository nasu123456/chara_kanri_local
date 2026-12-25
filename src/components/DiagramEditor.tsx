import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  EdgeLabelRenderer,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Plus,
  Link2,
  Maximize2,
  X,
  Search,
  Settings2,
  Trash2,
  Pencil,
  EyeOff,
  Eye,
  ArrowRight,
  ArrowLeftRight,
  Minus,
  Save,
  AlertCircle,
  ExternalLink,
  Share2,
} from 'lucide-react';
import { db } from '../db';
import type {
  Character,
  Diagram,
  DiagramEdgeOption,
  DiagramNode,
  EntityKind,
  EntityLink,
  LinkDirection,
  WorldCategory,
  WorldEntity,
} from '../types/schema';
import { createId, nowIso } from '../utils/id';
import BlobImage from './BlobImage';
import WorldIcon from './WorldIcon';

interface LinkPreset {
  category: string;
  label: string;
  reverseLabel: string;
  direction: LinkDirection;
  color: string;
}

const LINK_PRESETS: LinkPreset[] = [
  { category: '出身', label: '出身', reverseLabel: '出身人物', direction: 'directed', color: '#2563eb' },
  { category: '所属', label: '所属', reverseLabel: '所属メンバー', direction: 'directed', color: '#7c3aed' },
  { category: '居住', label: '居住', reverseLabel: '居住者', direction: 'directed', color: '#059669' },
  { category: '血縁', label: '血縁', reverseLabel: '血縁', direction: 'undirected', color: '#db2777' },
  { category: '主従', label: '主君', reverseLabel: '従者', direction: 'directed', color: '#b45309' },
  { category: '師弟', label: '師匠', reverseLabel: '弟子', direction: 'directed', color: '#0891b2' },
  { category: '友好', label: '友人', reverseLabel: '友人', direction: 'bidirectional', color: '#10b981' },
  { category: '恋愛', label: '好意・恋人', reverseLabel: '好意・恋人', direction: 'bidirectional', color: '#ec4899' },
  { category: '敵対', label: '敵対', reverseLabel: '敵対', direction: 'bidirectional', color: '#dc2626' },
  { category: '同盟', label: '同盟', reverseLabel: '同盟', direction: 'bidirectional', color: '#0d9488' },
  { category: '関連', label: '関連', reverseLabel: '関連', direction: 'undirected', color: '#475569' },
];

const COLOR_PRESETS = [
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#d97706',
  '#db2777',
  '#dc2626',
  '#0891b2',
  '#475569',
];

interface EntityNodeData extends Record<string, unknown> {
  entityType: EntityKind;
  entityId: string;
  name: string;
  badge: string;
  themeColor: string;
  imageId: string | null;
  iconName: string | null;
  scale: number;
  isSelected: boolean;
  isLinkSource: boolean;
}

type FlowEntityNode = Node<EntityNodeData, 'entity'>;

interface RelationEdgeData extends Record<string, unknown> {
  linkId: string;
  label: string;
  color: string;
  direction: LinkDirection;
  lineStyle: EntityLink['lineStyle'];
  curveOffset: number;
  startRadius: number;
  endRadius: number;
  isSelected: boolean;
  onSelect: (linkId: string) => void;
}

type FlowRelationEdge = Edge<RelationEdgeData, 'relation'>;

function EntityNodeComponent({ data }: NodeProps<FlowEntityNode>) {
  const ringClass = data.isLinkSource
    ? 'ring-4 ring-emerald-500 ring-offset-2'
    : data.isSelected
      ? 'ring-4 ring-indigo-500 ring-offset-2'
      : 'ring-2 ring-white shadow-md';

  const isWorld = data.entityType === 'world';

  return (
    <div
      className="relative flex flex-col items-center select-none"
      style={{ width: 96 }}
    >
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={{
          top: 36,
          left: '50%',
          width: 2,
          height: 2,
          minWidth: 0,
          minHeight: 0,
          opacity: 0,
          border: 'none',
          background: 'transparent',
          pointerEvents: 'none',
          transform: 'translate(-50%, -50%)',
        }}
      />
      <Handle
        type="source"
        position={Position.Top}
        isConnectable={false}
        style={{
          top: 36,
          left: '50%',
          width: 2,
          height: 2,
          minWidth: 0,
          minHeight: 0,
          opacity: 0,
          border: 'none',
          background: 'transparent',
          pointerEvents: 'none',
          transform: 'translate(-50%, -50%)',
        }}
      />

      <div
        className="flex flex-col items-center"
        style={{
          transform: data.scale !== 1 ? `scale(${data.scale})` : undefined,
          transformOrigin: 'center 36px',
        }}
      >
        <div className="relative">
          <div
            className={`w-[72px] h-[72px] overflow-hidden border-[3px] bg-slate-100 ${
              isWorld ? 'rounded-2xl' : 'rounded-full'
            } ${ringClass}`}
            style={{ borderColor: data.themeColor || '#4f46e5' }}
          >
            <BlobImage
              imageId={data.imageId}
              useThumbnail
              alt={data.name}
              className="w-full h-full object-cover pointer-events-none select-none"
              fallback={
                <div
                  className="w-full h-full flex items-center justify-center text-white font-bold text-2xl pointer-events-none"
                  style={{
                    background: `linear-gradient(135deg, ${data.themeColor || '#4f46e5'}, #0f172a)`,
                  }}
                >
                  {data.iconName ? (
                    <WorldIcon name={data.iconName} className="w-8 h-8" />
                  ) : (
                    data.name.charAt(0) || '?'
                  )}
                </div>
              }
            />
          </div>

          {data.isLinkSource && (
            <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-bold shadow">
              始点
            </span>
          )}
        </div>

        <div className="mt-1.5 px-2 py-0.5 rounded-full bg-white/95 border border-slate-200 shadow-sm max-w-[120px] text-center">
          <div className="text-[11px] font-bold text-slate-900 leading-tight truncate">
            {data.name}
          </div>
          {isWorld && (
            <div className="text-[9px] text-slate-500 leading-tight truncate">
              {data.badge}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function buildArrowPoints(
  tipX: number,
  tipY: number,
  dirX: number,
  dirY: number,
  size = 10
): string {
  const bx = tipX - dirX * size;
  const by = tipY - dirY * size;
  const wx = -dirY * (size * 0.54);
  const wy = dirX * (size * 0.54);
  return `${tipX},${tipY} ${bx + wx},${by + wy} ${bx - wx},${by - wy}`;
}

function RelationEdgeComponent({
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<FlowRelationEdge>) {
  if (!data) return null;

  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;

  const mx = (sourceX + targetX) / 2;
  const my = (sourceY + targetY) / 2;
  const cx = mx + px * data.curveOffset * 56;
  const cy = my + py * data.curveOffset * 56;

  const startOffset = Math.min(data.startRadius, dist * 0.35);
  const endOffset = Math.min(data.endRadius, dist * 0.35);

  const scx = cx - sourceX;
  const scy = cy - sourceY;
  const scLen = Math.hypot(scx, scy) || 1;
  const p0x = sourceX + (scx / scLen) * startOffset;
  const p0y = sourceY + (scy / scLen) * startOffset;

  const tcx = cx - targetX;
  const tcy = cy - targetY;
  const tcLen = Math.hypot(tcx, tcy) || 1;
  const p1x = targetX + (tcx / tcLen) * endOffset;
  const p1y = targetY + (tcy / tcLen) * endOffset;

  const pathD = `M ${p0x} ${p0y} Q ${cx} ${cy} ${p1x} ${p1y}`;
  const labelX = 0.25 * p0x + 0.5 * cx + 0.25 * p1x;
  const labelY = 0.25 * p0y + 0.5 * cy + 0.25 * p1y;

  const dashArray =
    data.lineStyle === 'dashed'
      ? '8 5'
      : data.lineStyle === 'dotted'
        ? '2 5'
        : undefined;

  const strokeWidth = data.isSelected ? 3.5 : 2.3;
  const showTargetArrow =
    data.direction === 'directed' || data.direction === 'bidirectional';
  const showSourceArrow = data.direction === 'bidirectional';

  const targetArrowPoints = showTargetArrow
    ? buildArrowPoints(p1x, p1y, -tcx / tcLen, -tcy / tcLen, data.isSelected ? 12 : 10)
    : null;
  const sourceArrowPoints = showSourceArrow
    ? buildArrowPoints(p0x, p0y, -scx / scLen, -scy / scLen, data.isSelected ? 12 : 10)
    : null;

  return (
    <>
      <path
        d={pathD}
        fill="none"
        stroke="transparent"
        strokeWidth={22}
        className="react-flow__edge-interaction"
        onClick={(e) => {
          e.stopPropagation();
          data.onSelect(data.linkId);
        }}
      />
      <path
        d={pathD}
        fill="none"
        stroke={data.color}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        style={{
          filter: data.isSelected
            ? 'drop-shadow(0 0 4px rgba(79,70,229,0.5))'
            : undefined,
        }}
      />
      {targetArrowPoints && (
        <polygon points={targetArrowPoints} fill={data.color} />
      )}
      {sourceArrowPoints && (
        <polygon points={sourceArrowPoints} fill={data.color} />
      )}

      <EdgeLabelRenderer>
        <div
          className="nodrag nopan"
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
            zIndex: data.isSelected ? 20 : 10,
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onSelect(data.linkId);
            }}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow border whitespace-nowrap transition-transform ${
              data.isSelected ? 'scale-110 border-slate-900' : 'border-white/80'
            }`}
            style={{ backgroundColor: data.color }}
          >
            {data.label}
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { entity: EntityNodeComponent };
const edgeTypes = { relation: RelationEdgeComponent };

function entityKey(type: EntityKind, id: string): string {
  return `${type}:${id}`;
}

interface ResolvedEntityMeta {
  exists: boolean;
  name: string;
  subtitle: string;
  badge: string;
  color: string;
  imageId: string | null;
  iconName: string | null;
}

interface DiagramCanvasProps {
  diagram: Diagram;
  characters: Character[];
  worldEntities: WorldEntity[];
  worldCategories: WorldCategory[];
  entityLinks: EntityLink[];
  onNavigateToEntity: (type: EntityKind, id: string) => void;
  onOpenDiagramSettings: () => void;
}

function DiagramCanvas({
  diagram,
  characters,
  worldEntities,
  worldCategories,
  entityLinks,
  onNavigateToEntity,
  onOpenDiagramSettings,
}: DiagramCanvasProps) {
  const { fitView, getNodes, screenToFlowPosition } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  // ノード追加モーダル
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState<EntityKind>('character');
  const [addSearch, setAddSearch] = useState('');
  const [addPickedKeys, setAddPickedKeys] = useState<Set<string>>(new Set());

  // 線を結ぶ（タップ式リンクモード）
  const [linkMode, setLinkMode] = useState(false);
  const [linkSource, setLinkSource] = useState<{
    type: EntityKind;
    id: string;
  } | null>(null);

  // リンク作成・編集モーダル
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<EntityLink | null>(null);
  const [draftSourceType, setDraftSourceType] =
    useState<EntityKind>('character');
  const [draftSourceId, setDraftSourceId] = useState('');
  const [draftTargetType, setDraftTargetType] =
    useState<EntityKind>('character');
  const [draftTargetId, setDraftTargetId] = useState('');
  const [draftCategory, setDraftCategory] = useState('友好');
  const [draftLabel, setDraftLabel] = useState('友人');
  const [draftReverseLabel, setDraftReverseLabel] = useState('友人');
  const [draftDirection, setDraftDirection] =
    useState<LinkDirection>('bidirectional');
  const [draftColor, setDraftColor] = useState('#10b981');
  const [draftLineStyle, setDraftLineStyle] =
    useState<EntityLink['lineStyle']>('solid');
  const [draftNote, setDraftNote] = useState('');
  const [linkError, setLinkError] = useState('');
  const [confirmDeleteLinkId, setConfirmDeleteLinkId] = useState<string | null>(
    null
  );

  const charMap = useMemo(
    () => new Map(characters.map((c) => [c.id, c])),
    [characters]
  );
  const worldMap = useMemo(
    () => new Map(worldEntities.map((w) => [w.id, w])),
    [worldEntities]
  );
  const categoryMap = useMemo(
    () => new Map(worldCategories.map((c) => [c.id, c])),
    [worldCategories]
  );

  const resolveMeta = useCallback(
    (type: EntityKind, id: string): ResolvedEntityMeta => {
      if (type === 'character') {
        const char = charMap.get(id);
        return {
          exists: char !== undefined,
          name: char?.basic.name ?? '（削除済）',
          subtitle: char?.basic.title ?? '',
          badge: 'キャラ',
          color: char?.themeColor ?? '#4f46e5',
          imageId: char?.avatarImageId ?? null,
          iconName: null,
        };
      }
      const world = worldMap.get(id);
      const cat = world ? categoryMap.get(world.categoryId) : undefined;
      return {
        exists: world !== undefined,
        name: world?.name ?? '（削除済）',
        subtitle: world?.subtitle ?? '',
        badge: cat?.name ?? '世界観',
        color: world?.themeColor ?? cat?.color ?? '#2563eb',
        imageId: world?.thumbnailImageId ?? null,
        iconName: cat?.iconName ?? 'globe',
      };
    },
    [charMap, worldMap, categoryMap]
  );

  const linkSourceKey = linkSource
    ? entityKey(linkSource.type, linkSource.id)
    : null;

  const computedNodes = useMemo<FlowEntityNode[]>(() => {
    return diagram.nodes.map((dn) => {
      const meta = resolveMeta(dn.entityType, dn.entityId);
      const key = entityKey(dn.entityType, dn.entityId);
      return {
        id: dn.id,
        type: 'entity',
        position: { x: dn.x, y: dn.y },
        data: {
          entityType: dn.entityType,
          entityId: dn.entityId,
          name: dn.overrideLabel || meta.name,
          badge: meta.badge,
          themeColor: dn.overrideColor || meta.color,
          imageId: meta.imageId,
          iconName: meta.iconName,
          scale: dn.scale ?? 1,
          isSelected: selectedNodeId === dn.id,
          isLinkSource: linkSourceKey === key,
        },
      };
    });
  }, [diagram.nodes, resolveMeta, selectedNodeId, linkSourceKey]);

  const handleSelectEdge = useCallback((linkId: string) => {
    setSelectedEdgeId(linkId);
    setSelectedNodeId(null);
    setConfirmDeleteLinkId(null);
  }, []);

  const computedEdges = useMemo<FlowRelationEdge[]>(() => {
    const nodeByEntityKey = new Map<string, DiagramNode>();
    for (const dn of diagram.nodes) {
      nodeByEntityKey.set(entityKey(dn.entityType, dn.entityId), dn);
    }
    const edgeOptionMap = new Map<string, DiagramEdgeOption>();
    for (const opt of diagram.edgeOptions) {
      edgeOptionMap.set(opt.linkId, opt);
    }

    const visibleLinks = entityLinks.filter((link) => {
      const opt = edgeOptionMap.get(link.id);
      if (opt?.hidden) return false;
      const src = nodeByEntityKey.get(entityKey(link.sourceType, link.sourceId));
      const tgt = nodeByEntityKey.get(entityKey(link.targetType, link.targetId));
      return src !== undefined && tgt !== undefined;
    });

    // 同じ2ノード間の複数リンクを自動で扇状に広げる
    const pairBuckets = new Map<string, EntityLink[]>();
    for (const link of visibleLinks) {
      const sk = entityKey(link.sourceType, link.sourceId);
      const tk = entityKey(link.targetType, link.targetId);
      const pairKey = sk < tk ? `${sk}|${tk}` : `${tk}|${sk}`;
      const list = pairBuckets.get(pairKey) ?? [];
      list.push(link);
      pairBuckets.set(pairKey, list);
    }

    const autoCurveMap = new Map<string, number>();
    for (const list of pairBuckets.values()) {
      const sorted = [...list].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
      const n = sorted.length;
      if (n <= 1) {
        autoCurveMap.set(sorted[0].id, 0);
        continue;
      }
      sorted.forEach((link, idx) => {
        const sk = entityKey(link.sourceType, link.sourceId);
        const tk = entityKey(link.targetType, link.targetId);
        const sign = sk < tk ? 1 : -1;
        autoCurveMap.set(link.id, (idx - (n - 1) / 2) * 1.15 * sign);
      });
    }

    return visibleLinks.map((link) => {
      const srcNode = nodeByEntityKey.get(
        entityKey(link.sourceType, link.sourceId)
      ) as DiagramNode;
      const tgtNode = nodeByEntityKey.get(
        entityKey(link.targetType, link.targetId)
      ) as DiagramNode;
      const opt = edgeOptionMap.get(link.id);

      return {
        id: link.id,
        source: srcNode.id,
        target: tgtNode.id,
        type: 'relation',
        data: {
          linkId: link.id,
          label: link.label,
          color: opt?.colorOverride || link.color || '#475569',
          direction: link.direction,
          lineStyle: link.lineStyle,
          curveOffset: opt?.curveOffset ?? autoCurveMap.get(link.id) ?? 0,
          startRadius: 42 * (srcNode.scale ?? 1),
          endRadius: 42 * (tgtNode.scale ?? 1),
          isSelected: selectedEdgeId === link.id,
          onSelect: handleSelectEdge,
        },
      };
    });
  }, [
    diagram.nodes,
    diagram.edgeOptions,
    entityLinks,
    selectedEdgeId,
    handleSelectEdge,
  ]);

  const [nodes, setNodes, onNodesChange] =
    useNodesState<FlowEntityNode>(computedNodes);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<FlowRelationEdge>(computedEdges);

  useEffect(() => {
    if (isDraggingRef.current) return;
    setNodes(computedNodes);
  }, [computedNodes, setNodes]);

  useEffect(() => {
    setEdges(computedEdges);
  }, [computedEdges, setEdges]);

  const handleNodeDragStart = useCallback(() => {
    isDraggingRef.current = true;
  }, []);

  const handleNodeDragStop = useCallback(async () => {
    const latestNodes = getNodes();
    const posMap = new Map(latestNodes.map((n) => [n.id, n.position]));
    const nextDiagramNodes: DiagramNode[] = diagram.nodes.map((dn) => {
      const pos = posMap.get(dn.id);
      return pos ? { ...dn, x: Math.round(pos.x), y: Math.round(pos.y) } : dn;
    });
    await db.diagrams.update(diagram.id, {
      nodes: nextDiagramNodes,
      updatedAt: nowIso(),
    });
    isDraggingRef.current = false;
  }, [diagram.id, diagram.nodes, getNodes]);

  const handleMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      void db.diagrams.update(diagram.id, { viewport });
    },
    [diagram.id]
  );

  const openLinkModalForCreate = (
    srcType: EntityKind,
    srcId: string,
    tgtType: EntityKind,
    tgtId: string
  ) => {
    setEditingLink(null);
    setDraftSourceType(srcType);
    setDraftSourceId(srcId);
    setDraftTargetType(tgtType);
    setDraftTargetId(tgtId);

    const preset =
      srcType === 'character' && tgtType === 'world'
        ? LINK_PRESETS[0]
        : LINK_PRESETS[6];
    setDraftCategory(preset.category);
    setDraftLabel(preset.label);
    setDraftReverseLabel(preset.reverseLabel);
    setDraftDirection(preset.direction);
    setDraftColor(preset.color);
    setDraftLineStyle('solid');
    setDraftNote('');
    setLinkError('');
    setLinkModalOpen(true);
  };

  const openLinkModalForEdit = (link: EntityLink) => {
    setEditingLink(link);
    setDraftSourceType(link.sourceType);
    setDraftSourceId(link.sourceId);
    setDraftTargetType(link.targetType);
    setDraftTargetId(link.targetId);
    setDraftCategory(link.category);
    setDraftLabel(link.label);
    setDraftReverseLabel(link.reverseLabel ?? '');
    setDraftDirection(link.direction);
    setDraftColor(link.color);
    setDraftLineStyle(link.lineStyle);
    setDraftNote(link.note);
    setLinkError('');
    setLinkModalOpen(true);
  };

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, flowNode: FlowEntityNode) => {
      const clickedType = flowNode.data.entityType;
      const clickedId = flowNode.data.entityId;

      if (linkMode) {
        if (!linkSource) {
          setLinkSource({ type: clickedType, id: clickedId });
          setSelectedNodeId(null);
          setSelectedEdgeId(null);
          return;
        }
        if (linkSource.type === clickedType && linkSource.id === clickedId) {
          setLinkSource(null);
          return;
        }
        openLinkModalForCreate(
          linkSource.type,
          linkSource.id,
          clickedType,
          clickedId
        );
        return;
      }

      setSelectedNodeId(flowNode.id);
      setSelectedEdgeId(null);
    },
    [linkMode, linkSource]
  );

  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConfirmDeleteLinkId(null);
  }, []);

  const handleSaveLink = async () => {
    const trimmedLabel = draftLabel.trim();
    if (!trimmedLabel) {
      setLinkError('関係ラベルを入力してください。');
      return;
    }
    setLinkError('');
    const now = nowIso();
    if (editingLink) {
      await db.entityLinks.put({
        ...editingLink,
        sourceType: draftSourceType,
        sourceId: draftSourceId,
        targetType: draftTargetType,
        targetId: draftTargetId,
        category: draftCategory.trim() || trimmedLabel,
        label: trimmedLabel,
        reverseLabel: draftReverseLabel.trim() || undefined,
        direction: draftDirection,
        color: draftColor,
        lineStyle: draftLineStyle,
        note: draftNote.trim(),
        updatedAt: now,
      });
    } else {
      await db.entityLinks.add({
        id: createId(),
        sourceType: draftSourceType,
        sourceId: draftSourceId,
        targetType: draftTargetType,
        targetId: draftTargetId,
        category: draftCategory.trim() || trimmedLabel,
        label: trimmedLabel,
        reverseLabel: draftReverseLabel.trim() || undefined,
        direction: draftDirection,
        color: draftColor,
        lineStyle: draftLineStyle,
        note: draftNote.trim(),
        createdAt: now,
        updatedAt: now,
      });
      setLinkSource(null);
      setLinkMode(false);
    }
    setLinkModalOpen(false);
  };

  const removeSelectedNodeFromDiagram = async () => {
    if (!selectedNodeId) return;
    const nextNodes = diagram.nodes.filter((n) => n.id !== selectedNodeId);
    await db.diagrams.update(diagram.id, {
      nodes: nextNodes,
      updatedAt: nowIso(),
    });
    setSelectedNodeId(null);
  };

  const adjustSelectedEdgeCurve = async (delta: number) => {
    if (!selectedEdgeId) return;
    const currentFlowEdge = edges.find((e) => e.id === selectedEdgeId);
    const currentCurve = currentFlowEdge?.data?.curveOffset ?? 0;
    const nextCurve = Math.max(-4, Math.min(4, Number((currentCurve + delta).toFixed(2))));

    const exists = diagram.edgeOptions.some((o) => o.linkId === selectedEdgeId);
    const nextEdgeOptions: DiagramEdgeOption[] = exists
      ? diagram.edgeOptions.map((o) =>
          o.linkId === selectedEdgeId ? { ...o, curveOffset: nextCurve } : o
        )
      : [
          ...diagram.edgeOptions,
          { linkId: selectedEdgeId, hidden: false, curveOffset: nextCurve },
        ];

    await db.diagrams.update(diagram.id, {
      edgeOptions: nextEdgeOptions,
      updatedAt: nowIso(),
    });
  };

  const hideSelectedEdgeInDiagram = async () => {
    if (!selectedEdgeId) return;
    const exists = diagram.edgeOptions.some((o) => o.linkId === selectedEdgeId);
    const nextEdgeOptions: DiagramEdgeOption[] = exists
      ? diagram.edgeOptions.map((o) =>
          o.linkId === selectedEdgeId ? { ...o, hidden: true } : o
        )
      : [...diagram.edgeOptions, { linkId: selectedEdgeId, hidden: true }];

    await db.diagrams.update(diagram.id, {
      edgeOptions: nextEdgeOptions,
      updatedAt: nowIso(),
    });
    setSelectedEdgeId(null);
  };

  const deleteSelectedLink = async (linkId: string) => {
    await db.entityLinks.delete(linkId);
    setSelectedEdgeId(null);
    setConfirmDeleteLinkId(null);
  };

  // ノード追加モーダル用の未配置候補
  const existingKeys = useMemo(
    () => new Set(diagram.nodes.map((n) => entityKey(n.entityType, n.entityId))),
    [diagram.nodes]
  );

  const addCandidates = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (addTab === 'character') {
      return characters
        .filter((c) => !existingKeys.has(entityKey('character', c.id)))
        .filter((c) => {
          if (!q) return true;
          return [c.basic.name, c.basic.ruby, c.basic.title, ...c.tags].some(
            (s) => s.toLowerCase().includes(q)
          );
        })
        .map((c) => ({
          type: 'character' as EntityKind,
          id: c.id,
          key: entityKey('character', c.id),
          name: c.basic.name,
          badge: 'キャラ',
          color: c.themeColor,
          imageId: c.avatarImageId,
          iconName: null as string | null,
        }));
    }
    return worldEntities
      .filter((w) => !existingKeys.has(entityKey('world', w.id)))
      .filter((w) => {
        if (!q) return true;
        return [w.name, w.ruby, w.subtitle, ...w.tags].some((s) =>
          s.toLowerCase().includes(q)
        );
      })
      .map((w) => {
        const cat = categoryMap.get(w.categoryId);
        return {
          type: 'world' as EntityKind,
          id: w.id,
          key: entityKey('world', w.id),
          name: w.name,
          badge: cat?.name ?? '世界観',
          color: w.themeColor || cat?.color || '#2563eb',
          imageId: w.thumbnailImageId,
          iconName: cat?.iconName ?? 'globe',
        };
      });
  }, [addTab, addSearch, characters, worldEntities, existingKeys, categoryMap]);

  const togglePickKey = (key: string) => {
    setAddPickedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const commitAddPickedNodes = async (keysToAdd: string[]) => {
    if (keysToAdd.length === 0) return;

    const rect = wrapperRef.current?.getBoundingClientRect();
    const center = rect
      ? screenToFlowPosition({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        })
      : { x: 0, y: 0 };

    const radius = keysToAdd.length === 1 ? 0 : Math.max(120, keysToAdd.length * 36);
    const additions: DiagramNode[] = keysToAdd.map((key, idx) => {
      const sepIdx = key.indexOf(':');
      const entityType = key.slice(0, sepIdx) as EntityKind;
      const entityId = key.slice(sepIdx + 1);
      const angle = (Math.PI * 2 * idx) / keysToAdd.length - Math.PI / 2;
      return {
        id: createId(),
        entityType,
        entityId,
        x: Math.round(center.x - 48 + Math.cos(angle) * radius),
        y: Math.round(center.y - 36 + Math.sin(angle) * radius),
        scale: 1,
      };
    });

    await db.diagrams.update(diagram.id, {
      nodes: [...diagram.nodes, ...additions],
      updatedAt: nowIso(),
    });
    setAddPickedKeys(new Set());
    setAddModalOpen(false);
    window.setTimeout(() => {
      void fitView({ padding: 0.25, duration: 250 });
    }, 80);
  };

  const selectedDiagramNode =
    diagram.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedNodeMeta = selectedDiagramNode
    ? resolveMeta(selectedDiagramNode.entityType, selectedDiagramNode.entityId)
    : null;

  const selectedLink =
    entityLinks.find((l) => l.id === selectedEdgeId) ?? null;
  const selectedLinkSrcMeta = selectedLink
    ? resolveMeta(selectedLink.sourceType, selectedLink.sourceId)
    : null;
  const selectedLinkTgtMeta = selectedLink
    ? resolveMeta(selectedLink.targetType, selectedLink.targetId)
    : null;

  const hiddenCount = diagram.edgeOptions.filter((o) => o.hidden).length;

  return (
    <div ref={wrapperRef} className="relative flex-1 min-h-0 w-full bg-slate-100">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={diagram.viewport}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        onMoveEnd={handleMoveEnd}
        nodesDraggable={!linkMode}
        nodesConnectable={false}
        elementsSelectable={false}
        minZoom={0.2}
        maxZoom={2.5}
      >
        <Background gap={24} size={1.2} color="#cbd5e1" />
        <Controls
          position="bottom-left"
          showInteractive={false}
          className="!mb-2 !ml-2 !shadow-md !rounded-xl !overflow-hidden"
        />
      </ReactFlow>

      {/* 上部ツールバー */}
      <div className="absolute top-2.5 inset-x-2.5 z-20 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            setAddSearch('');
            setAddPickedKeys(new Set());
            setAddModalOpen(true);
          }}
          className="pointer-events-auto inline-flex items-center gap-1 rounded-xl bg-white/95 backdrop-blur border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800 shadow-sm active:scale-95"
        >
          <Plus className="w-3.5 h-3.5 text-indigo-600" />
          <span>配置を追加</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setLinkMode((prev) => {
              const next = !prev;
              if (!next) setLinkSource(null);
              else {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }
              return next;
            });
          }}
          className={`pointer-events-auto inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold shadow-sm border active:scale-95 transition-colors ${
            linkMode
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white/95 backdrop-blur text-slate-800 border-slate-200'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>{linkMode ? '接続モード終了' : '線を結ぶ'}</span>
        </button>

        <button
          type="button"
          onClick={() => void fitView({ padding: 0.25, duration: 250 })}
          className="pointer-events-auto inline-flex items-center gap-1 rounded-xl bg-white/95 backdrop-blur border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700 shadow-sm active:scale-95"
          aria-label="全体表示"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenDiagramSettings}
          className="pointer-events-auto inline-flex items-center gap-1 rounded-xl bg-white/95 backdrop-blur border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700 shadow-sm active:scale-95 ml-auto"
          aria-label="図の設定"
        >
          <Settings2 className="w-3.5 h-3.5" />
          {hiddenCount > 0 && (
            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 rounded-full">
              隠{hiddenCount}
            </span>
          )}
        </button>
      </div>

      {/* 接続モード案内バナー */}
      {linkMode && (
        <div className="absolute top-14 inset-x-3 z-20 pointer-events-none flex justify-center">
          <div className="bg-emerald-700/95 text-white text-xs font-bold px-3.5 py-2 rounded-full shadow-md">
            {linkSource
              ? `2つ目のノード（相手）をタップしてください`
              : '1つ目のノード（始点）をタップしてください'}
          </div>
        </div>
      )}

      {/* ノード未配置時の案内 */}
      {diagram.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="pointer-events-auto bg-white/95 backdrop-blur rounded-2xl border border-slate-200 p-5 shadow-md max-w-xs w-full text-center space-y-3">
            <p className="text-sm font-bold text-slate-800">
              まだノードが配置されていません
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              左上の「配置を追加」から、相関図に載せたいキャラや国・組織を選んでください。
            </p>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>配置を追加</span>
            </button>
          </div>
        </div>
      )}

      {/* ノード選択時のミニカード */}
      {selectedDiagramNode && selectedNodeMeta && (
        <div className="absolute bottom-3 inset-x-3 z-20 max-w-md mx-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-3 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
              <BlobImage
                imageId={selectedNodeMeta.imageId}
                useThumbnail
                alt={selectedNodeMeta.name}
                className="w-full h-full object-cover"
                fallback={
                  <div
                    className="w-full h-full flex items-center justify-center text-white font-bold"
                    style={{ backgroundColor: selectedNodeMeta.color }}
                  >
                    {selectedNodeMeta.iconName ? (
                      <WorldIcon
                        name={selectedNodeMeta.iconName}
                        className="w-5 h-5"
                      />
                    ) : (
                      selectedNodeMeta.name.charAt(0) || '?'
                    )}
                  </div>
                }
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                  {selectedNodeMeta.badge}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900 truncate">
                {selectedNodeMeta.name}
              </div>
              {selectedNodeMeta.subtitle && (
                <div className="text-[11px] text-slate-500 truncate">
                  {selectedNodeMeta.subtitle}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="p-1.5 rounded-lg text-slate-400"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={!selectedNodeMeta.exists}
              onClick={() =>
                onNavigateToEntity(
                  selectedDiagramNode.entityType,
                  selectedDiagramNode.entityId
                )
              }
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 disabled:opacity-40 text-white py-2 px-2 text-xs font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>詳細を開く</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLinkSource({
                  type: selectedDiagramNode.entityType,
                  id: selectedDiagramNode.entityId,
                });
                setLinkMode(true);
                setSelectedNodeId(null);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 py-2 px-2 text-xs font-bold"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>線を結ぶ</span>
            </button>
            <button
              type="button"
              onClick={removeSelectedNodeFromDiagram}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 text-slate-700 py-2 px-2 text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>図から外す</span>
            </button>
          </div>
        </div>
      )}

      {/* 関係線選択時のミニパネル */}
      {selectedLink && selectedLinkSrcMeta && selectedLinkTgtMeta && (
        <div className="absolute bottom-3 inset-x-3 z-20 max-w-md mx-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 text-xs">
              <span className="font-bold text-slate-800 truncate">
                {selectedLinkSrcMeta.name}
              </span>
              <span
                className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-white text-[10px] font-bold"
                style={{ backgroundColor: selectedLink.color }}
              >
                <span>{selectedLink.label}</span>
                {selectedLink.direction === 'directed' && (
                  <ArrowRight className="w-3 h-3" />
                )}
                {selectedLink.direction === 'bidirectional' && (
                  <ArrowLeftRight className="w-3 h-3" />
                )}
                {selectedLink.direction === 'undirected' && (
                  <Minus className="w-3 h-3" />
                )}
              </span>
              <span className="font-bold text-slate-800 truncate">
                {selectedLinkTgtMeta.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedEdgeId(null);
                setConfirmDeleteLinkId(null);
              }}
              className="p-1 text-slate-400 shrink-0"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl px-3 py-1.5 border border-slate-100">
            <span className="text-slate-600 font-medium">カーブ調整</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void adjustSelectedEdgeCurve(-0.8)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => void adjustSelectedEdgeCurve(0.8)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700"
              >
                ＋
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => openLinkModalForEdit(selectedLink)}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 text-white py-2 px-2 text-xs font-bold"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>編集</span>
            </button>
            <button
              type="button"
              onClick={() => void hideSelectedEdgeInDiagram()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 text-slate-700 py-2 px-2 text-xs font-medium"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>非表示</span>
            </button>
            {confirmDeleteLinkId === selectedLink.id ? (
              <button
                type="button"
                onClick={() => void deleteSelectedLink(selectedLink.id)}
                className="rounded-xl bg-red-600 text-white py-2 px-2 text-xs font-bold"
              >
                本当に削除
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteLinkId(selectedLink.id)}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-red-50 border border-red-200 text-red-600 py-2 px-2 text-xs font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>削除</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ノード追加モーダル */}
      {addModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">ノードを配置</h3>
            <button
              type="button"
              disabled={addPickedKeys.size === 0}
              onClick={() => void commitAddPickedNodes(Array.from(addPickedKeys))}
              className="rounded-xl bg-indigo-600 disabled:opacity-40 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              追加 ({addPickedKeys.size})
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAddTab('character')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  addTab === 'character'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                キャラクター
              </button>
              <button
                type="button"
                onClick={() => setAddTab('world')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  addTab === 'world'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                世界観（国・組織等）
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                placeholder="名前で絞り込み"
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {addCandidates.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    void commitAddPickedNodes(addCandidates.map((c) => c.key))
                  }
                  className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1"
                >
                  表示中の{addCandidates.length}件をまとめて追加
                </button>
              </div>
            )}

            {addCandidates.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8 bg-white rounded-2xl border border-slate-200">
                未配置の候補がありません。
              </p>
            ) : (
              <div className="space-y-2">
                {addCandidates.map((item) => {
                  const picked = addPickedKeys.has(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => togglePickKey(item.key)}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                        picked
                          ? 'bg-indigo-50 border-indigo-600'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        readOnly
                        className="w-4 h-4 accent-indigo-600 pointer-events-none"
                      />
                      <div className="w-10 h-10 rounded-xl overflow-hidden border border-slate-200 shrink-0">
                        <BlobImage
                          imageId={item.imageId}
                          useThumbnail
                          alt={item.name}
                          className="w-full h-full object-cover"
                          fallback={
                            <div
                              className="w-full h-full flex items-center justify-center text-white text-xs font-bold"
                              style={{ backgroundColor: item.color }}
                            >
                              {item.iconName ? (
                                <WorldIcon
                                  name={item.iconName}
                                  className="w-4 h-4"
                                />
                              ) : (
                                item.name.charAt(0) || '?'
                              )}
                            </div>
                          }
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-800 truncate">
                          {item.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {item.badge}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* リンク作成・編集モーダル */}
      {linkModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setLinkModalOpen(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">
              {editingLink ? '関係を編集' : '関係を追加'}
            </h3>
            <button
              type="button"
              onClick={() => void handleSaveLink()}
              className="flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
            {linkError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{linkError}</span>
              </div>
            )}

            <section className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 truncate flex-1 text-center">
                {resolveMeta(draftSourceType, draftSourceId).name}
              </span>
              <span
                className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-white font-bold text-[10px]"
                style={{ backgroundColor: draftColor }}
              >
                <span>{draftLabel.trim() || '関係'}</span>
                {draftDirection === 'directed' && (
                  <ArrowRight className="w-3 h-3" />
                )}
                {draftDirection === 'bidirectional' && (
                  <ArrowLeftRight className="w-3 h-3" />
                )}
                {draftDirection === 'undirected' && (
                  <Minus className="w-3 h-3" />
                )}
              </span>
              <span className="font-bold text-slate-800 truncate flex-1 text-center">
                {resolveMeta(draftTargetType, draftTargetId).name}
              </span>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {LINK_PRESETS.map((preset) => (
                  <button
                    key={preset.category}
                    type="button"
                    onClick={() => {
                      setDraftCategory(preset.category);
                      setDraftLabel(preset.label);
                      setDraftReverseLabel(preset.reverseLabel);
                      setDraftDirection(preset.direction);
                      setDraftColor(preset.color);
                    }}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      draftCategory === preset.category
                        ? 'text-white border-transparent'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                    style={
                      draftCategory === preset.category
                        ? { backgroundColor: preset.color }
                        : undefined
                    }
                  >
                    {preset.category}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  関係ラベル（始点 → 終点）
                </label>
                <input
                  type="text"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  逆側のラベル（任意）
                </label>
                <input
                  type="text"
                  value={draftReverseLabel}
                  onChange={(e) => setDraftReverseLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    矢印の向き
                  </label>
                  <select
                    value={draftDirection}
                    onChange={(e) =>
                      setDraftDirection(e.target.value as LinkDirection)
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="directed">片矢印（→）</option>
                    <option value="bidirectional">両矢印（↔）</option>
                    <option value="undirected">線のみ（—）</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    線の種類
                  </label>
                  <select
                    value={draftLineStyle}
                    onChange={(e) =>
                      setDraftLineStyle(
                        e.target.value as EntityLink['lineStyle']
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="solid">実線</option>
                    <option value="dashed">破線</option>
                    <option value="dotted">点線</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDraftColor(c)}
                    className={`w-7 h-7 rounded-full border-2 ${
                      draftColor.toLowerCase() === c.toLowerCase()
                        ? 'border-slate-900 scale-110'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <input
                  type="color"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.target.value)}
                  className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  メモ（任意）
                </label>
                <textarea
                  rows={3}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

interface DiagramEditorProps {
  selectedDiagramId: string | null;
  onSelectDiagramId: (id: string | null) => void;
  onNavigateToEntity: (type: EntityKind, id: string) => void;
}

export default function DiagramEditor({
  selectedDiagramId,
  onSelectDiagramId,
  onNavigateToEntity,
}: DiagramEditorProps) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('全体相関図');
  const [newDesc, setNewDesc] = useState('');
  const [includeAllChars, setIncludeAllChars] = useState(true);
  const [includeAllWorld, setIncludeAllWorld] = useState(false);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteDiagram, setConfirmDeleteDiagram] = useState(false);

  const data = useLiveQuery(async () => {
    const [diagrams, characters, worldEntities, worldCategories, entityLinks] =
      await Promise.all([
        db.diagrams.orderBy('updatedAt').reverse().toArray(),
        db.characters.toArray(),
        db.worldEntities.toArray(),
        db.worldCategories.orderBy('sortOrder').toArray(),
        db.entityLinks.toArray(),
      ]);
    return {
      diagrams,
      characters,
      worldEntities,
      worldCategories,
      entityLinks,
    };
  }, []);

  const diagrams = data?.diagrams ?? [];
  const characters = data?.characters ?? [];
  const worldEntities = data?.worldEntities ?? [];
  const worldCategories = data?.worldCategories ?? [];
  const entityLinks = data?.entityLinks ?? [];

  const activeDiagram =
    diagrams.find((d) => d.id === selectedDiagramId) ?? diagrams[0] ?? null;

  const createDiagram = async () => {
    const trimmed = newName.trim() || `相関図 ${diagrams.length + 1}`;
    const targets: Array<{ type: EntityKind; id: string }> = [];
    if (includeAllChars) {
      for (const c of characters) targets.push({ type: 'character', id: c.id });
    }
    if (includeAllWorld) {
      for (const w of worldEntities) targets.push({ type: 'world', id: w.id });
    }

    const radius = targets.length <= 1 ? 0 : Math.max(130, targets.length * 40);
    const initialNodes: DiagramNode[] = targets.map((t, idx) => {
      const angle = (Math.PI * 2 * idx) / targets.length - Math.PI / 2;
      return {
        id: createId(),
        entityType: t.type,
        entityId: t.id,
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius),
        scale: 1,
      };
    });

    const now = nowIso();
    const id = createId();
    const created: Diagram = {
      id,
      name: trimmed,
      description: newDesc.trim(),
      nodes: initialNodes,
      edgeOptions: [],
      viewport: { x: 180, y: 260, zoom: 0.9 },
      createdAt: now,
      updatedAt: now,
    };
    await db.diagrams.add(created);
    onSelectDiagramId(id);
    setShowCreateModal(false);
    setNewName('');
    setNewDesc('');
  };

  const openSettings = () => {
    if (!activeDiagram) return;
    setEditName(activeDiagram.name);
    setEditDesc(activeDiagram.description);
    setConfirmDeleteDiagram(false);
    setShowSettingsModal(true);
  };

  const saveDiagramSettings = async () => {
    if (!activeDiagram) return;
    await db.diagrams.update(activeDiagram.id, {
      name: editName.trim() || activeDiagram.name,
      description: editDesc.trim(),
      updatedAt: nowIso(),
    });
    setShowSettingsModal(false);
  };

  const unhideEdge = async (linkId: string) => {
    if (!activeDiagram) return;
    const nextEdgeOptions = activeDiagram.edgeOptions.map((opt) =>
      opt.linkId === linkId ? { ...opt, hidden: false } : opt
    );
    await db.diagrams.update(activeDiagram.id, {
      edgeOptions: nextEdgeOptions,
      updatedAt: nowIso(),
    });
  };

  const deleteActiveDiagram = async () => {
    if (!activeDiagram) return;
    const remaining = diagrams.find((d) => d.id !== activeDiagram.id);
    await db.diagrams.delete(activeDiagram.id);
    onSelectDiagramId(remaining?.id ?? null);
    setShowSettingsModal(false);
  };

  if (data === undefined) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* 相関図切り替えバー */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-2">
        {diagrams.length > 0 ? (
          <select
            value={activeDiagram?.id ?? ''}
            onChange={(e) => onSelectDiagramId(e.target.value)}
            className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-800"
          >
            {diagrams.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}（{d.nodes.length}件）
              </option>
            ))}
          </select>
        ) : (
          <div className="flex-1 text-sm font-bold text-slate-700">
            相関図エディタ
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setNewName(
              diagrams.length === 0
                ? '全体相関図'
                : `相関図 ${diagrams.length + 1}`
            );
            setNewDesc('');
            setIncludeAllChars(true);
            setIncludeAllWorld(false);
            setShowCreateModal(true);
          }}
          className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3 py-1.5 text-xs font-bold shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>新規図</span>
        </button>
      </div>

      {/* キャンバス本体 */}
      {activeDiagram ? (
        <ReactFlowProvider>
          <DiagramCanvas
            key={activeDiagram.id}
            diagram={activeDiagram}
            characters={characters}
            worldEntities={worldEntities}
            worldCategories={worldCategories}
            entityLinks={entityLinks}
            onNavigateToEntity={onNavigateToEntity}
            onOpenDiagramSettings={openSettings}
          />
        </ReactFlowProvider>
      ) : (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 max-w-sm w-full text-center space-y-3 shadow-sm">
            <Share2 className="w-10 h-10 text-indigo-300 mx-auto" />
            <h2 className="text-base font-bold text-slate-800">
              相関図を作成しましょう
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              詳細画面で登録した「関連リンク」がそのまま矢印になって表示されます。複数枚作って「全体図」「第1部」のように使い分けられます。
            </p>
            <button
              type="button"
              onClick={() => {
                setNewName('全体相関図');
                setIncludeAllChars(true);
                setIncludeAllWorld(true);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-sm font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>最初の相関図を作成</span>
            </button>
          </div>
        </div>
      )}

      {/* 新規相関図作成モーダル */}
      {showCreateModal && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              新しい相関図を作成
            </h3>

            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  相関図の名前
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例: 全体相関図、第1部・帝国編"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  説明（任意）
                </label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="用途メモなど"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <input
                  type="checkbox"
                  checked={includeAllChars}
                  onChange={(e) => setIncludeAllChars(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <span>登録済みキャラ（{characters.length}人）を円形に配置</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <input
                  type="checkbox"
                  checked={includeAllWorld}
                  onChange={(e) => setIncludeAllWorld(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <span>
                  登録済み世界観（{worldEntities.length}件）も一緒に配置
                </span>
              </label>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm text-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void createDiagram()}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"
              >
                作成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 相関図設定モーダル */}
      {showSettingsModal && activeDiagram && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowSettingsModal(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">相関図の設定</h3>
            <button
              type="button"
              onClick={() => void saveDiagramSettings()}
              className="rounded-xl bg-indigo-600 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              保存
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  相関図の名前
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  説明（任意）
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
              <h4 className="text-xs font-bold text-slate-700">
                この図で非表示にしている線
              </h4>
              {activeDiagram.edgeOptions.filter((o) => o.hidden).length ===
              0 ? (
                <p className="text-xs text-slate-400">
                  非表示にしている線はありません。
                </p>
              ) : (
                <div className="space-y-2">
                  {activeDiagram.edgeOptions
                    .filter((o) => o.hidden)
                    .map((opt) => {
                      const link = entityLinks.find((l) => l.id === opt.linkId);
                      return (
                        <div
                          key={opt.linkId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-slate-700">
                            {link ? link.label : '（削除された関連）'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void unhideEdge(opt.linkId)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-slate-700 font-bold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>再表示</span>
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl border border-red-200 p-4 shadow-sm space-y-2.5">
              <h4 className="text-xs font-bold text-red-700">この相関図を削除</h4>
              <p className="text-[11px] text-slate-500">
                配置データのみ削除されます。キャラクター本体や関連リンクは消えません。
              </p>
              {confirmDeleteDiagram ? (
                <button
                  type="button"
                  onClick={() => void deleteActiveDiagram()}
                  className="w-full rounded-xl bg-red-600 text-white py-2.5 text-sm font-bold"
                >
                  本当に「{activeDiagram.name}」を削除する
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDiagram(true)}
                  className="w-full rounded-xl bg-red-50 border border-red-200 text-red-600 py-2.5 text-sm font-bold"
                >
                  相関図を削除
                </button>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
