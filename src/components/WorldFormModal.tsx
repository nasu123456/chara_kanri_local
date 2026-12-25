import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X, Plus, Pin, Upload, Save, AlertCircle } from 'lucide-react';
import { db } from '../db';
import type { CustomField, StoredImage, WorldEntity } from '../types/schema';
import { createId, nowIso } from '../utils/id';
import { processImageFile } from '../utils/image';
import BlobImage from './BlobImage';
import CustomFieldsEditor from './CustomFieldsEditor';
import WorldIcon from './WorldIcon';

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

interface WorldFormModalProps {
  entity?: WorldEntity;
  defaultCategoryId?: string;
  defaultParentId?: string | null;
  onClose: () => void;
  onSaved: (savedId: string) => void;
}

export default function WorldFormModal({
  entity,
  defaultCategoryId,
  defaultParentId = null,
  onClose,
  onSaved,
}: WorldFormModalProps) {
  const isEditing = entity !== undefined;

  const lookup = useLiveQuery(async () => {
    const [categories, entities] = await Promise.all([
      db.worldCategories.orderBy('sortOrder').toArray(),
      db.worldEntities.toArray(),
    ]);
    return { categories, entities };
  }, []);

  const categories = useMemo(
    () => lookup?.categories ?? [],
    [lookup?.categories]
  );
  const allEntities = useMemo(
    () => lookup?.entities ?? [],
    [lookup?.entities]
  );

  const [categoryId, setCategoryId] = useState(
    entity?.categoryId ?? defaultCategoryId ?? 'cat-country'
  );
  const [parentId, setParentId] = useState<string>(
    entity ? (entity.parentId ?? '') : (defaultParentId ?? '')
  );
  const [name, setName] = useState(entity?.name ?? '');
  const [ruby, setRuby] = useState(entity?.ruby ?? '');
  const [subtitle, setSubtitle] = useState(entity?.subtitle ?? '');
  const [summary, setSummary] = useState(entity?.summary ?? '');
  const [description, setDescription] = useState(entity?.description ?? '');
  const [themeColor, setThemeColor] = useState(
    entity?.themeColor ?? '#2563eb'
  );
  const [colorTouched, setColorTouched] = useState(isEditing);
  const [isPinned, setIsPinned] = useState(entity?.isPinned ?? false);
  const [tags, setTags] = useState<string[]>(entity ? [...entity.tags] : []);
  const [tagInput, setTagInput] = useState('');
  const [customFields, setCustomFields] = useState<CustomField[]>(() =>
    entity ? entity.customFields.map((f) => ({ ...f })) : []
  );

  const [existingThumbId, setExistingThumbId] = useState<string | null>(
    entity?.thumbnailImageId ?? null
  );
  const [pendingThumbFile, setPendingThumbFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pendingThumbFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingThumbFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pendingThumbFile]);

  const effectiveCategory =
    categories.find((c) => c.id === categoryId) ?? categories[0];

  const parentCandidates = useMemo(() => {
    const blocked = new Set<string>();
    if (entity) {
      const childrenByParent = new Map<string, string[]>();
      for (const item of allEntities) {
        if (!item.parentId) continue;
        const list = childrenByParent.get(item.parentId) ?? [];
        list.push(item.id);
        childrenByParent.set(item.parentId, list);
      }
      const queue = [entity.id];
      while (queue.length > 0) {
        const current = queue.shift() as string;
        if (blocked.has(current)) continue;
        blocked.add(current);
        for (const childId of childrenByParent.get(current) ?? []) {
          queue.push(childId);
        }
      }
    }

    const catNameMap = new Map(categories.map((c) => [c.id, c.name]));

    return allEntities
      .filter((item) => !blocked.has(item.id))
      .sort((a, b) => (a.ruby || a.name).localeCompare(b.ruby || b.name, 'ja'))
      .map((item) => ({
        id: item.id,
        label: `[${catNameMap.get(item.categoryId) ?? '世界観'}] ${item.name}`,
      }));
  }, [allEntities, categories, entity]);

  const handleCategoryChange = (nextCatId: string) => {
    setCategoryId(nextCatId);
    if (!colorTouched) {
      const cat = categories.find((c) => c.id === nextCatId);
      if (cat) setThemeColor(cat.color);
    }
  };

  const addTag = () => {
    const trimmed = tagInput.trim().replace(/^#+/, '');
    if (!trimmed) return;
    if (!tags.includes(trimmed)) {
      setTags((prev) => [...prev, trimmed]);
    }
    setTagInput('');
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag();
    }
  };

  const removeTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
  };

  const handleThumbChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingThumbFile(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('「名称」は必須です。入力してください。');
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErrorMsg('');
    setIsSaving(true);

    try {
      const processedThumb = pendingThumbFile
        ? await processImageFile(pendingThumbFile)
        : null;

      const targetId = entity?.id ?? createId();
      const timestamp = nowIso();
      const finalCategoryId = effectiveCategory?.id ?? categoryId;

      const cleanedFields: CustomField[] = customFields.map((f, idx) => ({
        ...f,
        label: f.label.trim() || '無題の項目',
        sortOrder: idx,
      }));

      await db.transaction('rw', [db.worldEntities, db.images], async () => {
        let finalThumbId = existingThumbId;

        if (processedThumb) {
          const imgCount = await db.images
            .where('[ownerType+ownerId]')
            .equals(['world', targetId])
            .count();
          const newImageId = createId();
          const stored: StoredImage = {
            id: newImageId,
            ownerType: 'world',
            ownerId: targetId,
            role: 'avatar',
            blob: processedThumb.blob,
            thumbnailBlob: processedThumb.thumbnailBlob,
            mimeType: processedThumb.mimeType,
            width: processedThumb.width,
            height: processedThumb.height,
            sizeBytes: processedThumb.sizeBytes,
            caption: `${trimmedName} サムネイル`,
            sortOrder: imgCount,
            createdAt: timestamp,
          };
          await db.images.add(stored);
          finalThumbId = newImageId;
        }

        if (entity) {
          const updated: WorldEntity = {
            ...entity,
            categoryId: finalCategoryId,
            parentId: parentId || null,
            name: trimmedName,
            ruby,
            subtitle,
            summary,
            description,
            customFields: cleanedFields,
            thumbnailImageId: finalThumbId,
            themeColor,
            isPinned,
            tags,
            updatedAt: timestamp,
          };
          await db.worldEntities.put(updated);
        } else {
          const nextSortOrder = await db.worldEntities.count();
          const created: WorldEntity = {
            id: targetId,
            categoryId: finalCategoryId,
            parentId: parentId || null,
            name: trimmedName,
            ruby,
            subtitle,
            summary,
            description,
            customFields: cleanedFields,
            thumbnailImageId: finalThumbId,
            coverImageId: null,
            mapPin: null,
            tags,
            themeColor,
            isPinned,
            sortOrder: nextSortOrder,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          await db.worldEntities.put(created);
        }
      });

      onSaved(targetId);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `保存に失敗しました: ${err.message}`
          : '保存に失敗しました。'
      );
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSaving(false);
    }
  };

  const hasThumb = previewUrl !== null || existingThumbId !== null;

  return (
    <div className="fixed inset-0 z-30 bg-slate-50 flex flex-col">
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={isSaving}
          className="flex items-center gap-1 text-slate-600 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-sm"
        >
          <X className="w-5 h-5" />
          <span>閉じる</span>
        </button>
        <h2 className="text-sm font-bold text-slate-800 truncate">
          {isEditing ? '世界観設定を編集' : '新規世界観設定'}
        </h2>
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

      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-4 py-4 pb-16 max-w-2xl w-full mx-auto space-y-4"
      >
        {errorMsg && (
          <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* サムネイル・カラー */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="サムネイルプレビュー"
                  className="w-full h-full object-cover"
                />
              ) : (
                <BlobImage
                  imageId={existingThumbId}
                  useThumbnail
                  alt={name || 'サムネイル'}
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-white"
                      style={{
                        background: `linear-gradient(135deg, ${themeColor}, #0f172a)`,
                      }}
                    >
                      <WorldIcon
                        name={effectiveCategory?.iconName ?? 'globe'}
                        className="w-8 h-8"
                      />
                    </div>
                  }
                />
              )}
            </div>

            <div className="space-y-2 flex-1 min-w-0">
              <div className="text-xs font-bold text-slate-700">
                代表画像（国旗・地図・紋章など）
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleThumbChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>画像を選ぶ</span>
                </button>
                {hasThumb && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingThumbFile(null);
                      setExistingThumbId(null);
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600"
                  >
                    外す
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                テーマカラー
              </span>
              <button
                type="button"
                onClick={() => setIsPinned((prev) => !prev)}
                className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border ${
                  isPinned
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-indigo-600' : ''}`} />
                <span>{isPinned ? '上部固定中' : '上部に固定'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setThemeColor(c);
                    setColorTouched(true);
                  }}
                  className={`w-7 h-7 rounded-full border-2 ${
                    themeColor.toLowerCase() === c.toLowerCase()
                      ? 'border-slate-900 scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <input
                type="color"
                value={themeColor}
                onChange={(e) => {
                  setThemeColor(e.target.value);
                  setColorTouched(true);
                }}
                className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
              />
            </div>
          </div>
        </section>

        {/* 分類・基本情報 */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">基本設定</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                カテゴリ
              </label>
              <select
                value={effectiveCategory?.id ?? categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                上位の場所・組織（階層設定／任意）
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="">なし（最上位）</option>
                {parentCandidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              名称 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: ベルディア共和国、王都セリオン"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ふりがな（並べ替え・検索用）
            </label>
            <input
              type="text"
              value={ruby}
              onChange={(e) => setRuby(e.target.value)}
              placeholder="例: べるでぃあきょうわこく"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              一言説明・キャッチコピー
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="例: 北方山岳地帯の交易国家"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              概要
            </label>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="簡潔な説明"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              詳細設定（地理・文化・歴史・制度など）
            </label>
            <textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="詳しい設定本文を自由に入力できます"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </section>

        {/* タグ */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">タグ</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="タグを入力して追加"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={addTag}
              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-800 text-white px-3.5 py-2 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>追加</span>
            </button>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 px-2.5 py-1 text-xs font-medium"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    aria-label={`${tag}を削除`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* 追加情報 */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">
            追加情報（人口・首都・気候など自由に追加可）
          </h3>
          <CustomFieldsEditor
            fields={customFields}
            onChange={setCustomFields}
            templateScope="world"
            worldCategoryId={effectiveCategory?.id ?? null}
          />
        </section>
      </div>
    </div>
  );
}
