import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Plus,
  Search,
  Pin,
  X,
  Settings2,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  CornerDownRight,
  AlertCircle,
} from 'lucide-react';
import { db } from '../db';
import type { WorldCategory } from '../types/schema';
import { createId } from '../utils/id';
import BlobImage from './BlobImage';
import WorldIcon, { WORLD_ICON_OPTIONS } from './WorldIcon';

type SortMode = 'updatedDesc' | 'nameAsc' | 'createdDesc';

const COLOR_PRESETS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#dc2626',
  '#db2777',
  '#0891b2',
  '#475569',
];

interface WorldListProps {
  onSelectEntity: (id: string) => void;
  onAddEntity: (defaultCategoryId?: string) => void;
}

export default function WorldList({
  onSelectEntity,
  onAddEntity,
}: WorldListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null
  );
  const [sortMode, setSortMode] = useState<SortMode>('updatedDesc');

  // カテゴリ管理モーダル
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catIconName, setCatIconName] = useState('globe');
  const [catColor, setCatColor] = useState('#2563eb');
  const [catError, setCatError] = useState('');

  const data = useLiveQuery(async () => {
    const [categories, entities] = await Promise.all([
      db.worldCategories.orderBy('sortOrder').toArray(),
      db.worldEntities.toArray(),
    ]);
    return { categories, entities };
  }, []);

  const categories = useMemo(() => data?.categories ?? [], [data?.categories]);
  const entities = useMemo(() => data?.entities ?? [], [data?.entities]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, WorldCategory>();
    for (const cat of categories) map.set(cat.id, cat);
    return map;
  }, [categories]);

  const entityMap = useMemo(() => {
    const map = new Map<string, (typeof entities)[number]>();
    for (const e of entities) map.set(e.id, e);
    return map;
  }, [entities]);

  const categoryUsageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entities) {
      map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + 1);
    }
    return map;
  }, [entities]);

  const activeCategoryId =
    selectedCategoryId && categoryMap.has(selectedCategoryId)
      ? selectedCategoryId
      : null;

  const filteredEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = entities.filter((e) => {
      if (activeCategoryId && e.categoryId !== activeCategoryId) return false;
      if (!q) return true;
      const targets = [e.name, e.ruby, e.subtitle, e.summary, ...e.tags];
      return targets.some((t) => t.toLowerCase().includes(q));
    });

    return [...filtered].sort((a, b) => {
      if (a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      if (sortMode === 'nameAsc') {
        return (a.ruby || a.name).localeCompare(b.ruby || b.name, 'ja');
      }
      if (sortMode === 'createdDesc') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [entities, searchQuery, activeCategoryId, sortMode]);

  const resetCatForm = () => {
    setEditingCatId(null);
    setCatName('');
    setCatIconName('globe');
    setCatColor('#2563eb');
    setCatError('');
  };

  const startEditCategory = (cat: WorldCategory) => {
    setEditingCatId(cat.id);
    setCatName(cat.name);
    setCatIconName(cat.iconName);
    setCatColor(cat.color);
    setCatError('');
  };

  const saveCategory = async () => {
    const trimmed = catName.trim();
    if (!trimmed) {
      setCatError('カテゴリ名を入力してください。');
      return;
    }
    setCatError('');
    if (editingCatId) {
      await db.worldCategories.update(editingCatId, {
        name: trimmed,
        iconName: catIconName,
        color: catColor,
      });
    } else {
      await db.worldCategories.add({
        id: createId(),
        name: trimmed,
        iconName: catIconName,
        color: catColor,
        sortOrder: categories.length + 1,
        isSystem: false,
      });
    }
    resetCatForm();
  };

  const moveCategory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const current = next[index];
    next[index] = next[target];
    next[target] = current;
    await db.transaction('rw', db.worldCategories, async () => {
      await db.worldCategories.bulkPut(
        next.map((cat, idx) => ({ ...cat, sortOrder: idx + 1 }))
      );
    });
  };

  const deleteCategory = async (cat: WorldCategory) => {
    const count = categoryUsageCount.get(cat.id) ?? 0;
    if (cat.isSystem) return;
    if (count > 0) {
      setCatError(
        `「${cat.name}」を使用中の設定が${count}件あるため削除できません。`
      );
      return;
    }
    setCatError('');
    await db.worldCategories.delete(cat.id);
    if (editingCatId === cat.id) resetCatForm();
    if (selectedCategoryId === cat.id) setSelectedCategoryId(null);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="国名・都市名・組織名・タグで検索"
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                aria-label="検索をクリア"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none"
            aria-label="並び替え"
          >
            <option value="updatedDesc">更新順</option>
            <option value="nameAsc">名前順</option>
            <option value="createdDesc">登録順</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId(null)}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              activeCategoryId === null
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            すべて ({entities.length})
          </button>

          {categories.map((cat) => {
            const isSelected = activeCategoryId === cat.id;
            const count = categoryUsageCount.get(cat.id) ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  setSelectedCategoryId(isSelected ? null : cat.id)
                }
                className={`shrink-0 inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  isSelected
                    ? 'text-white border-transparent'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
                style={
                  isSelected ? { backgroundColor: cat.color } : undefined
                }
              >
                <WorldIcon name={cat.iconName} className="w-3.5 h-3.5" />
                <span>
                  {cat.name} ({count})
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              resetCatForm();
              setShowCatModal(true);
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-slate-300 bg-slate-50 text-slate-600"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>カテゴリ管理</span>
          </button>
        </div>
      </div>

      {data === undefined ? (
        <p className="text-sm text-slate-500 text-center py-10">
          読み込み中...
        </p>
      ) : entities.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-12 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700">
            まだ世界観設定が登録されていません
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            国・地域・都市・組織・用語などを登録し、階層化やキャラクターとの紐づけができます。
          </p>
          <button
            type="button"
            onClick={() => onAddEntity(activeCategoryId ?? undefined)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white font-medium text-sm px-4 py-2.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>設定を追加</span>
          </button>
        </div>
      ) : filteredEntities.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-10 text-center space-y-2">
          <p className="text-sm text-slate-600">
            条件に一致する世界観設定が見つかりません。
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategoryId(null);
            }}
            className="text-xs text-indigo-600 font-medium"
          >
            絞り込みを解除
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredEntities.map((item) => {
            const cat = categoryMap.get(item.categoryId);
            const parent = item.parentId
              ? entityMap.get(item.parentId)
              : undefined;
            const accentColor = item.themeColor || cat?.color || '#2563eb';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectEntity(item.id)}
                className="w-full text-left bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:border-indigo-300 active:scale-[0.99] transition-all flex"
              >
                <div
                  className="w-1.5 shrink-0"
                  style={{ backgroundColor: accentColor }}
                />
                <div className="flex-1 min-w-0 p-3 flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100">
                    <BlobImage
                      imageId={item.thumbnailImageId}
                      useThumbnail
                      alt={item.name}
                      className="w-full h-full object-cover"
                      fallback={
                        <div
                          className="w-full h-full flex items-center justify-center text-white"
                          style={{
                            background: `linear-gradient(135deg, ${accentColor}, #0f172a)`,
                          }}
                        >
                          <WorldIcon
                            name={cat?.iconName ?? 'globe'}
                            className="w-6 h-6"
                          />
                        </div>
                      }
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                        style={{ backgroundColor: cat?.color ?? '#475569' }}
                      >
                        <WorldIcon
                          name={cat?.iconName ?? 'globe'}
                          className="w-3 h-3"
                        />
                        <span>{cat?.name ?? '世界観'}</span>
                      </span>
                      {parent && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 truncate max-w-[160px]">
                          <CornerDownRight className="w-3 h-3 shrink-0" />
                          <span className="truncate">{parent.name}</span>
                        </span>
                      )}
                      {item.isPinned && (
                        <Pin className="w-3.5 h-3.5 text-indigo-600 fill-indigo-600 shrink-0 ml-auto" />
                      )}
                    </div>

                    <div className="font-bold text-sm text-slate-900 truncate">
                      {item.name}
                    </div>
                    {item.subtitle && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => onAddEntity(activeCategoryId ?? undefined)}
        className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-20 w-14 h-14 rounded-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all"
        aria-label="世界観設定を追加"
      >
        <Plus className="w-7 h-7" />
      </button>

      {/* カテゴリ管理モーダル */}
      {showCatModal && (
        <div className="fixed inset-0 z-30 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowCatModal(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 rounded-lg text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h2 className="text-sm font-bold text-slate-800">カテゴリ管理</h2>
            <div className="w-16" />
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 pb-16 max-w-2xl w-full mx-auto space-y-4">
            {catError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{catError}</span>
              </div>
            )}

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700">
                  {editingCatId ? 'カテゴリを編集' : '新しいカテゴリを追加'}
                </h3>
                {editingCatId && (
                  <button
                    type="button"
                    onClick={resetCatForm}
                    className="text-xs text-slate-500 underline"
                  >
                    新規作成に戻す
                  </button>
                )}
              </div>

              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="例: 種族、宗教、魔法体系、アイテム"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />

              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-500">アイコン</span>
                <div className="grid grid-cols-6 gap-1.5">
                  {WORLD_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.name}
                      type="button"
                      onClick={() => setCatIconName(opt.name)}
                      className={`p-2 rounded-xl border flex flex-col items-center gap-0.5 ${
                        catIconName === opt.name
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                      title={opt.label}
                    >
                      <WorldIcon name={opt.name} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-500">色</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCatColor(c)}
                      className={`w-7 h-7 rounded-full border-2 ${
                        catColor.toLowerCase() === c.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={catColor}
                    onChange={(e) => setCatColor(e.target.value)}
                    className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={saveCategory}
                className="w-full rounded-xl bg-indigo-600 text-white text-sm font-medium py-2.5"
              >
                {editingCatId ? '変更を保存' : 'カテゴリを追加'}
              </button>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
              <h3 className="text-xs font-bold text-slate-700">登録済み一覧</h3>
              <div className="space-y-2">
                {categories.map((cat, index) => {
                  const count = categoryUsageCount.get(cat.id) ?? 0;
                  return (
                    <div
                      key={cat.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div
                        className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                        style={{ backgroundColor: cat.color }}
                      >
                        <WorldIcon name={cat.iconName} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-800 truncate">
                          {cat.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {count}件{cat.isSystem ? ' / 標準' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveCategory(index, -1)}
                          disabled={index === 0}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCategory(index, 1)}
                          disabled={index === categories.length - 1}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditCategory(cat)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {!cat.isSystem && (
                          <button
                            type="button"
                            onClick={() => deleteCategory(cat)}
                            className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
