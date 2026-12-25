import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Plus,
  Link2,
  ArrowRight,
  ArrowLeft,
  ArrowLeftRight,
  Minus,
  Pencil,
  Trash2,
  X,
  Search,
  AlertCircle,
  Save,
} from 'lucide-react';
import { db } from '../db';
import { getLinksForEntity } from '../db/queries';
import type {
  EntityKind,
  EntityLink,
  LinkDirection,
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
  { category: '拠点', label: '拠点', reverseLabel: '拠点とする対象', direction: 'directed', color: '#d97706' },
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

const DIRECTION_OPTIONS: Array<{ value: LinkDirection; label: string }> = [
  { value: 'directed', label: '片矢印（→）' },
  { value: 'bidirectional', label: '両矢印（↔）' },
  { value: 'undirected', label: '線のみ（—）' },
];

const LINE_STYLE_OPTIONS: Array<{
  value: EntityLink['lineStyle'];
  label: string;
}> = [
  { value: 'solid', label: '実線' },
  { value: 'dashed', label: '破線' },
  { value: 'dotted', label: '点線' },
];

interface EntityLinksSectionProps {
  entityType: EntityKind;
  entityId: string;
  entityName: string;
  onNavigate: (targetType: EntityKind, targetId: string) => void;
}

export default function EntityLinksSection({
  entityType,
  entityId,
  entityName,
  onNavigate,
}: EntityLinksSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<EntityLink | null>(null);
  const [confirmDeleteLinkId, setConfirmDeleteLinkId] = useState<string | null>(
    null
  );

  // モーダル内の入力状態
  const [sourceType, setSourceType] = useState<EntityKind>(entityType);
  const [sourceId, setSourceId] = useState<string>(entityId);
  const [targetType, setTargetType] = useState<EntityKind>('world');
  const [targetId, setTargetId] = useState<string>('');
  const [targetSearch, setTargetSearch] = useState('');
  const [targetWorldCategoryFilter, setTargetWorldCategoryFilter] =
    useState<string>('all');

  const [category, setCategory] = useState('出身');
  const [label, setLabel] = useState('出身');
  const [reverseLabel, setReverseLabel] = useState('出身人物');
  const [direction, setDirection] = useState<LinkDirection>('directed');
  const [color, setColor] = useState('#2563eb');
  const [lineStyle, setLineStyle] = useState<EntityLink['lineStyle']>('solid');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const data = useLiveQuery(async () => {
    const [links, characters, worldEntities, worldCategories] =
      await Promise.all([
        getLinksForEntity(entityType, entityId),
        db.characters.toArray(),
        db.worldEntities.toArray(),
        db.worldCategories.orderBy('sortOrder').toArray(),
      ]);
    return { links, characters, worldEntities, worldCategories };
  }, [entityType, entityId]);

  const charMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['characters'][number]>();
    if (!data) return map;
    for (const c of data.characters) map.set(c.id, c);
    return map;
  }, [data]);

  const worldMap = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof data>['worldEntities'][number]
    >();
    if (!data) return map;
    for (const w of data.worldEntities) map.set(w.id, w);
    return map;
  }, [data]);

  const categoryMap = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof data>['worldCategories'][number]
    >();
    if (!data) return map;
    for (const cat of data.worldCategories) map.set(cat.id, cat);
    return map;
  }, [data]);

  const resolveEntityInfo = (kind: EntityKind, id: string) => {
    if (kind === 'character') {
      const char = charMap.get(id);
      return {
        exists: char !== undefined,
        name: char?.basic.name ?? '（削除されたキャラ）',
        subtitle: char?.basic.title ?? '',
        badge: 'キャラ',
        color: char?.themeColor ?? '#4f46e5',
        imageId: char?.avatarImageId ?? null,
        iconName: null as string | null,
      };
    }
    const world = worldMap.get(id);
    const cat = world ? categoryMap.get(world.categoryId) : undefined;
    return {
      exists: world !== undefined,
      name: world?.name ?? '（削除された設定）',
      subtitle: world?.subtitle ?? '',
      badge: cat?.name ?? '世界観',
      color: world?.themeColor ?? cat?.color ?? '#2563eb',
      imageId: world?.thumbnailImageId ?? null,
      iconName: cat?.iconName ?? 'globe',
    };
  };

  const openCreateModal = (defaultTargetKind: EntityKind) => {
    setEditingLink(null);
    setSourceType(entityType);
    setSourceId(entityId);
    setTargetType(defaultTargetKind);
    setTargetId('');
    setTargetSearch('');
    setTargetWorldCategoryFilter('all');

    const preset =
      defaultTargetKind === 'world' ? LINK_PRESETS[0] : LINK_PRESETS[7];
    setCategory(preset.category);
    setLabel(preset.label);
    setReverseLabel(preset.reverseLabel);
    setDirection(preset.direction);
    setColor(preset.color);
    setLineStyle('solid');
    setNote('');
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEditModal = (link: EntityLink) => {
    setEditingLink(link);
    setSourceType(link.sourceType);
    setSourceId(link.sourceId);
    setTargetType(link.targetType);
    setTargetId(link.targetId);
    setTargetSearch('');
    setTargetWorldCategoryFilter('all');
    setCategory(link.category);
    setLabel(link.label);
    setReverseLabel(link.reverseLabel ?? '');
    setDirection(link.direction);
    setColor(link.color);
    setLineStyle(link.lineStyle);
    setNote(link.note);
    setErrorMsg('');
    setModalOpen(true);
  };

  const applyPreset = (preset: LinkPreset) => {
    setCategory(preset.category);
    setLabel(preset.label);
    setReverseLabel(preset.reverseLabel);
    setDirection(preset.direction);
    setColor(preset.color);
  };

  const swapEndpoints = () => {
    setSourceType(targetType);
    setSourceId(targetId);
    setTargetType(sourceType);
    setTargetId(sourceId);
  };

  const handleSave = async () => {
    if (!targetId || !sourceId) {
      setErrorMsg('紐づける相手を選択してください。');
      return;
    }
    if (sourceType === targetType && sourceId === targetId) {
      setErrorMsg('同じ項目同士を紐づけることはできません。');
      return;
    }
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setErrorMsg('関係ラベル（例：出身・所属・友人など）を入力してください。');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      const timestamp = nowIso();
      if (editingLink) {
        const updated: EntityLink = {
          ...editingLink,
          sourceType,
          sourceId,
          targetType,
          targetId,
          category: category.trim() || trimmedLabel,
          label: trimmedLabel,
          reverseLabel: reverseLabel.trim() || undefined,
          direction,
          color,
          lineStyle,
          note: note.trim(),
          updatedAt: timestamp,
        };
        await db.entityLinks.put(updated);
      } else {
        const created: EntityLink = {
          id: createId(),
          sourceType,
          sourceId,
          targetType,
          targetId,
          category: category.trim() || trimmedLabel,
          label: trimmedLabel,
          reverseLabel: reverseLabel.trim() || undefined,
          direction,
          color,
          lineStyle,
          note: note.trim(),
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        await db.entityLinks.add(created);
      }
      setModalOpen(false);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `保存に失敗しました: ${err.message}`
          : '保存に失敗しました。'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    await db.entityLinks.delete(linkId);
    setConfirmDeleteLinkId(null);
  };

  const candidateItems = useMemo(() => {
    if (!data) return [];
    const q = targetSearch.trim().toLowerCase();

    if (targetType === 'character') {
      return data.characters
        .filter((c) => {
          if (sourceType === 'character' && c.id === sourceId) return false;
          if (!q) return true;
          return [c.basic.name, c.basic.ruby, c.basic.title, ...c.tags].some(
            (s) => s.toLowerCase().includes(q)
          );
        })
        .sort((a, b) =>
          (a.basic.ruby || a.basic.name).localeCompare(
            b.basic.ruby || b.basic.name,
            'ja'
          )
        )
        .map((c) => ({
          id: c.id,
          name: c.basic.name,
          badge: 'キャラ',
          color: c.themeColor,
          imageId: c.avatarImageId,
          iconName: null as string | null,
        }));
    }

    return data.worldEntities
      .filter((w) => {
        if (sourceType === 'world' && w.id === sourceId) return false;
        if (
          targetWorldCategoryFilter !== 'all' &&
          w.categoryId !== targetWorldCategoryFilter
        ) {
          return false;
        }
        if (!q) return true;
        return [w.name, w.ruby, w.subtitle, ...w.tags].some((s) =>
          s.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.ruby || a.name).localeCompare(b.ruby || b.name, 'ja'))
      .map((w) => {
        const cat = categoryMap.get(w.categoryId);
        return {
          id: w.id,
          name: w.name,
          badge: cat?.name ?? '世界観',
          color: w.themeColor || cat?.color || '#2563eb',
          imageId: w.thumbnailImageId,
          iconName: cat?.iconName ?? 'globe',
        };
      });
  }, [data, targetType, targetSearch, targetWorldCategoryFilter, sourceType, sourceId, categoryMap]);

  const links = data?.links ?? [];
  const sourcePreview = resolveEntityInfo(sourceType, sourceId);
  const targetPreview = targetId
    ? resolveEntityInfo(targetType, targetId)
    : null;

  const renderDirectionIcon = (link: EntityLink, isOutgoing: boolean) => {
    if (link.direction === 'bidirectional') {
      return <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />;
    }
    if (link.direction === 'undirected') {
      return <Minus className="w-3.5 h-3.5 shrink-0" />;
    }
    return isOutgoing ? (
      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
    ) : (
      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
    );
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-800">
          関連キャラ・国・組織（{links.length}）
        </h2>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => openCreateModal('character')}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 px-2.5 py-1.5 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>キャラと紐づけ</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('world')}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-2.5 py-1.5 text-xs font-medium shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>世界観と紐づけ</span>
          </button>
        </div>
      </div>

      {data === undefined ? (
        <p className="text-xs text-slate-500 py-4 text-center">読み込み中...</p>
      ) : links.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-xl py-8 px-4 text-center space-y-2">
          <Link2 className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-xs text-slate-500 leading-relaxed">
            まだ関連付けはありません。出身国・所属組織・友人やライバルなどを紐づけると、双方のページに自動表示されます。
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {links.map((link) => {
            const isOutgoing =
              link.sourceType === entityType && link.sourceId === entityId;
            const otherType = isOutgoing ? link.targetType : link.sourceType;
            const otherId = isOutgoing ? link.targetId : link.sourceId;
            const other = resolveEntityInfo(otherType, otherId);

            const hasReverse = Boolean(link.reverseLabel?.trim());
            const displayLabel = isOutgoing
              ? link.label
              : hasReverse
                ? (link.reverseLabel as string)
                : link.label;
            const showFromOtherHint =
              !isOutgoing && link.direction === 'directed' && !hasReverse;

            return (
              <div
                key={link.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!other.exists}
                    onClick={() => onNavigate(otherType, otherId)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left active:opacity-75 disabled:opacity-60"
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-slate-200 bg-white">
                      <BlobImage
                        imageId={other.imageId}
                        useThumbnail
                        alt={other.name}
                        className="w-full h-full object-cover"
                        fallback={
                          <div
                            className="w-full h-full flex items-center justify-center text-white font-bold text-sm"
                            style={{ backgroundColor: other.color }}
                          >
                            {other.iconName ? (
                              <WorldIcon
                                name={other.iconName}
                                className="w-5 h-5"
                              />
                            ) : (
                              other.name.charAt(0) || '?'
                            )}
                          </div>
                        }
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: link.color || '#475569' }}
                        >
                          {renderDirectionIcon(link, isOutgoing)}
                          <span>
                            {showFromOtherHint
                              ? `相手から「${displayLabel}」`
                              : displayLabel}
                          </span>
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500 font-medium">
                          {other.badge}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900 truncate">
                        {other.name}
                      </div>
                      {other.subtitle && (
                        <div className="text-[11px] text-slate-500 truncate">
                          {other.subtitle}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(link)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
                      aria-label="関連を編集"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteLinkId === link.id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteLink(link.id)}
                        className="px-1.5 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                      >
                        削除
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLinkId(link.id)}
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600"
                        aria-label="関連を削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {link.note && (
                  <p className="text-xs text-slate-600 bg-white border border-slate-100 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">
                    {link.note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 関連の追加・編集モーダル */}
      {modalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">
              {editingLink ? '関連を編集' : '関連を追加'}
            </h3>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3.5 py-1.5 rounded-xl text-sm font-medium shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? '保存中...' : '保存'}</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 pb-16 max-w-2xl w-full mx-auto space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 関係プレビュー */}
            <section className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-600">
                  関係の向きプレビュー
                </span>
                {targetId && (
                  <button
                    type="button"
                    onClick={swapEndpoints}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>始点と終点を入替</span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-200">
                <div className="font-bold text-slate-800 truncate flex-1 text-center">
                  {sourcePreview.name || entityName}
                </div>
                <div
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-white font-bold text-[11px]"
                  style={{ backgroundColor: color }}
                >
                  <span>{label.trim() || '関係'}</span>
                  {direction === 'directed' && (
                    <ArrowRight className="w-3 h-3" />
                  )}
                  {direction === 'bidirectional' && (
                    <ArrowLeftRight className="w-3 h-3" />
                  )}
                  {direction === 'undirected' && <Minus className="w-3 h-3" />}
                </div>
                <div className="font-bold text-slate-800 truncate flex-1 text-center">
                  {targetPreview ? targetPreview.name : '（相手を選択）'}
                </div>
              </div>
            </section>

            {/* 相手を選択（新規作成時のみ変更可） */}
            {!editingLink && (
              <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                <h4 className="text-xs font-bold text-slate-700">
                  紐づける相手を選ぶ
                </h4>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTargetType('character');
                      setTargetId('');
                    }}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      targetType === 'character'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    キャラクター
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetType('world');
                      setTargetId('');
                    }}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      targetType === 'world'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    世界観（国・組織等）
                  </button>
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={targetSearch}
                      onChange={(e) => setTargetSearch(e.target.value)}
                      placeholder="名前で絞り込み"
                      className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  {targetType === 'world' && (
                    <select
                      value={targetWorldCategoryFilter}
                      onChange={(e) =>
                        setTargetWorldCategoryFilter(e.target.value)
                      }
                      className="rounded-xl border border-slate-300 bg-white px-2 text-xs text-slate-700"
                    >
                      <option value="all">全カテゴリ</option>
                      {(data?.worldCategories ?? []).map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {candidateItems.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">
                      候補が見つかりません。先に
                      {targetType === 'character' ? 'キャラ' : '世界観データ'}
                      を登録してください。
                    </p>
                  ) : (
                    candidateItems.map((item) => {
                      const selected = targetId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setTargetId(item.id)}
                          className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-indigo-600 bg-indigo-50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-slate-200">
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
                          {selected && (
                            <span className="text-[10px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                              選択中
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            {/* 関係の内容 */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <h4 className="text-xs font-bold text-slate-700">
                関係の種類（タップで自動入力）
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {LINK_PRESETS.map((preset) => (
                  <button
                    key={preset.category}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      category === preset.category
                        ? 'text-white border-transparent'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                    style={
                      category === preset.category
                        ? { backgroundColor: preset.color }
                        : undefined
                    }
                  >
                    {preset.category}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    関係ラベル（始点 → 終点）{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="例: 出身、師匠、所属"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    逆側のラベル（終点 → 始点／任意）
                  </label>
                  <input
                    type="text"
                    value={reverseLabel}
                    onChange={(e) => setReverseLabel(e.target.value)}
                    placeholder="例: 出身人物、弟子、所属メンバー"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      矢印の向き
                    </label>
                    <select
                      value={direction}
                      onChange={(e) =>
                        setDirection(e.target.value as LinkDirection)
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    >
                      {DIRECTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      線の種類（相関図用）
                    </label>
                    <select
                      value={lineStyle}
                      onChange={(e) =>
                        setLineStyle(e.target.value as EntityLink['lineStyle'])
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    >
                      {LINE_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-600 mb-1.5">
                    色
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {COLOR_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        className={`w-7 h-7 rounded-full border-2 ${
                          color.toLowerCase() === c.toLowerCase()
                            ? 'border-slate-900 scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`色 ${c}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
                      aria-label="カスタムカラー"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    関係メモ（任意）
                  </label>
                  <textarea
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="出会った経緯、役職、特別な感情などの詳細メモ"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
