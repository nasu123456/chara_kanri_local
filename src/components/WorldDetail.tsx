import { useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Pin,
  Upload,
  X,
  Image as ImageIcon,
  ExternalLink,
  Check,
  AlertCircle,
  CornerDownRight,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { db } from '../db';
import { deleteEntityCascade, getLinksForEntity } from '../db/queries';
import type {
  CustomField,
  EntityKind,
  StoredImage,
  WorldEntity,
} from '../types/schema';
import { createId, nowIso } from '../utils/id';
import { processImageFile } from '../utils/image';
import BlobImage from './BlobImage';
import EntityLinksSection from './EntityLinksSection';
import WorldIcon from './WorldIcon';

type DetailTab = 'overview' | 'gallery' | 'links';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface WorldDetailProps {
  entityId: string;
  onBack: () => void;
  onEdit: (entity: WorldEntity) => void;
  onDeleted: () => void;
  onNavigateToEntity: (targetType: EntityKind, targetId: string) => void;
  onAddChild: (parentEntity: WorldEntity) => void;
}

export default function WorldDetail({
  entityId,
  onBack,
  onEdit,
  onDeleted,
  onNavigateToEntity,
  onAddChild,
}: WorldDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [galleryError, setGalleryError] = useState('');

  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [captionSavedNotice, setCaptionSavedNotice] = useState(false);
  const [confirmDeleteImageId, setConfirmDeleteImageId] = useState<
    string | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recordState = useLiveQuery(async () => {
    const entity = await db.worldEntities.get(entityId);
    if (!entity) return { entity: null, categories: [], parent: null, children: [] };
    const [categories, parent, children] = await Promise.all([
      db.worldCategories.toArray(),
      entity.parentId ? db.worldEntities.get(entity.parentId) : undefined,
      db.worldEntities.where('parentId').equals(entity.id).toArray(),
    ]);
    children.sort((a, b) => (a.ruby || a.name).localeCompare(b.ruby || b.name, 'ja'));
    return {
      entity,
      categories,
      parent: parent ?? null,
      children,
    };
  }, [entityId]);

  const images =
    useLiveQuery(
      () =>
        db.images
          .where('[ownerType+ownerId]')
          .equals(['world', entityId])
          .sortBy('sortOrder'),
      [entityId]
    ) ?? [];

  const linkCount =
    useLiveQuery(
      () => getLinksForEntity('world', entityId).then((list) => list.length),
      [entityId]
    ) ?? 0;

  if (recordState === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  const entity = recordState.entity;
  if (!entity) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 text-center space-y-3">
        <p className="text-sm text-slate-600">
          この世界観設定は削除されたか、見つかりません。
        </p>
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-sm font-medium"
        >
          戻る
        </button>
      </div>
    );
  }

  const categoryMap = new Map(recordState.categories.map((c) => [c.id, c]));
  const category = categoryMap.get(entity.categoryId);
  const accentColor = entity.themeColor || category?.color || '#2563eb';
  const selectedImage =
    images.find((img) => img.id === selectedImageId) ?? null;

  const togglePin = async () => {
    await db.worldEntities.update(entity.id, {
      isPinned: !entity.isPinned,
      updatedAt: nowIso(),
    });
  };

  const handleDeleteEntity = async () => {
    setIsDeleting(true);
    try {
      await deleteEntityCascade('world', entity.id);
      onDeleted();
    } catch {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleUploadGallery = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setGalleryError('');
    setIsUploading(true);

    try {
      let nextSortOrder = images.length;
      let autoThumbId: string | null = null;
      const shouldAssignThumb = entity.thumbnailImageId === null;

      for (const file of files) {
        const processed = await processImageFile(file);
        const imageId = createId();
        const stored: StoredImage = {
          id: imageId,
          ownerType: 'world',
          ownerId: entity.id,
          role: 'gallery',
          blob: processed.blob,
          thumbnailBlob: processed.thumbnailBlob,
          mimeType: processed.mimeType,
          width: processed.width,
          height: processed.height,
          sizeBytes: processed.sizeBytes,
          caption: '',
          sortOrder: nextSortOrder,
          createdAt: nowIso(),
        };
        await db.images.add(stored);
        if (shouldAssignThumb && autoThumbId === null) {
          autoThumbId = imageId;
        }
        nextSortOrder += 1;
      }

      await db.worldEntities.update(entity.id, {
        ...(autoThumbId ? { thumbnailImageId: autoThumbId } : {}),
        updatedAt: nowIso(),
      });
    } catch (err: unknown) {
      setGalleryError(
        err instanceof Error
          ? `画像の追加に失敗しました: ${err.message}`
          : '画像の追加に失敗しました。'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const openLightbox = (img: StoredImage) => {
    setSelectedImageId(img.id);
    setCaptionDraft(img.caption);
    setCaptionSavedNotice(false);
    setConfirmDeleteImageId(null);
  };

  const closeLightbox = () => {
    setSelectedImageId(null);
    setConfirmDeleteImageId(null);
  };

  const saveCaption = async () => {
    if (!selectedImage) return;
    await db.images.update(selectedImage.id, { caption: captionDraft });
    setCaptionSavedNotice(true);
    window.setTimeout(() => setCaptionSavedNotice(false), 1500);
  };

  const setAsThumbnail = async (imageId: string) => {
    await db.worldEntities.update(entity.id, {
      thumbnailImageId: imageId,
      updatedAt: nowIso(),
    });
  };

  const setAsCover = async (imageId: string) => {
    await db.worldEntities.update(entity.id, {
      coverImageId: imageId,
      updatedAt: nowIso(),
    });
  };

  const handleDeleteImage = async (imageId: string) => {
    await db.transaction('rw', [db.images, db.worldEntities], async () => {
      await db.images.delete(imageId);
      const latest = await db.worldEntities.get(entity.id);
      if (!latest) return;
      const patch: Partial<WorldEntity> = { updatedAt: nowIso() };
      if (latest.thumbnailImageId === imageId) patch.thumbnailImageId = null;
      if (latest.coverImageId === imageId) patch.coverImageId = null;
      await db.worldEntities.update(entity.id, patch);
    });
    closeLightbox();
  };

  const renderCustomFieldValue = (field: CustomField) => {
    if (field.type === 'boolean') {
      return <span>{field.value === true ? 'はい' : 'いいえ'}</span>;
    }
    if (field.type === 'number') {
      if (field.value === null || field.value === '') {
        return <span className="text-slate-400">未設定</span>;
      }
      return (
        <span>
          {String(field.value)}
          {field.unit ? ` ${field.unit}` : ''}
        </span>
      );
    }
    if (field.type === 'url') {
      const str = typeof field.value === 'string' ? field.value.trim() : '';
      if (!str) return <span className="text-slate-400">未設定</span>;
      if (isSafeHttpUrl(str)) {
        return (
          <a
            href={str}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-indigo-600 underline break-all"
          >
            <span>{str}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        );
      }
      return <span className="break-all">{str}</span>;
    }
    const text = typeof field.value === 'string' ? field.value : '';
    if (!text.trim()) return <span className="text-slate-400">未設定</span>;
    return <span className="whitespace-pre-wrap break-words">{text}</span>;
  };

  const tabs: Array<{ key: DetailTab; label: string }> = [
    { key: 'overview', label: '設定' },
    { key: 'gallery', label: `ギャラリー(${images.length})` },
    { key: 'links', label: `関連(${linkCount})` },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-slate-700 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-sm font-medium"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>戻る</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePin}
            className={`p-2 rounded-lg transition-colors ${
              entity.isPinned
                ? 'text-indigo-600 bg-indigo-50'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
            aria-label="ピン留め切替"
          >
            <Pin
              className={`w-4 h-4 ${entity.isPinned ? 'fill-indigo-600' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={() => onEdit(entity)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium shadow-sm"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>編集</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 rounded-lg text-red-600 hover:bg-red-50"
            aria-label="削除"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-2xl mx-auto">
        <div className="bg-white border-b border-slate-200">
          <div className="relative h-36 sm:h-44 w-full overflow-hidden">
            <BlobImage
              imageId={entity.coverImageId}
              alt={`${entity.name} カバー`}
              className="w-full h-full object-cover"
              fallback={
                <div
                  className="w-full h-full"
                  style={{
                    background: `linear-gradient(135deg, ${accentColor}, #0f172a)`,
                  }}
                />
              }
            />
          </div>

          <div className="px-4 pb-4">
            <div className="flex items-end gap-3.5 -mt-12 relative z-10">
              <div className="w-24 h-24 rounded-2xl border-4 border-white shadow-md overflow-hidden bg-slate-100 shrink-0">
                <BlobImage
                  imageId={entity.thumbnailImageId}
                  useThumbnail
                  alt={entity.name}
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-white"
                      style={{
                        background: `linear-gradient(135deg, ${accentColor}, #0f172a)`,
                      }}
                    >
                      <WorldIcon
                        name={category?.iconName ?? 'globe'}
                        className="w-10 h-10"
                      />
                    </div>
                  }
                />
              </div>

              <div className="pb-1 min-w-0 flex-1 space-y-1">
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: category?.color ?? '#475569' }}
                >
                  <WorldIcon
                    name={category?.iconName ?? 'globe'}
                    className="w-3 h-3"
                  />
                  <span>{category?.name ?? '世界観'}</span>
                </span>
                {entity.ruby && (
                  <p className="text-[11px] text-slate-500 truncate">
                    {entity.ruby}
                  </p>
                )}
                <h1 className="text-xl font-bold text-slate-900 leading-tight break-words">
                  {entity.name}
                </h1>
              </div>
            </div>

            {recordState.parent && (
              <button
                type="button"
                onClick={() =>
                  onNavigateToEntity('world', recordState.parent!.id)
                }
                className="mt-2.5 inline-flex items-center gap-1 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1"
              >
                <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                <span>上位：{recordState.parent.name}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}

            {entity.subtitle && (
              <p className="text-sm text-slate-600 mt-2">{entity.subtitle}</p>
            )}

            {entity.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {entity.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 border-t border-slate-100">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`py-2.5 text-xs font-bold border-b-2 transition-colors ${
                    isActive
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-4 py-4 space-y-4">
          {activeTab === 'overview' && (
            <>
              {entity.summary && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">概要</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {entity.summary}
                  </p>
                </section>
              )}

              {entity.description && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">詳細設定</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {entity.description}
                  </p>
                </section>
              )}

              {entity.customFields.length > 0 && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <h2 className="text-xs font-bold text-slate-500">追加情報</h2>
                  <div className="divide-y divide-slate-100">
                    {entity.customFields.map((field) => (
                      <div
                        key={field.id}
                        className="py-2.5 first:pt-0 last:pb-0 space-y-1"
                      >
                        <div className="text-[11px] font-bold text-slate-500">
                          {field.label}
                        </div>
                        <div className="text-sm text-slate-800">
                          {renderCustomFieldValue(field)}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 配下の地域・都市・組織 */}
              <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-slate-500">
                    配下の設定（{recordState.children.length}）
                  </h2>
                  <button
                    type="button"
                    onClick={() => onAddChild(entity)}
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 px-2.5 py-1 text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>配下に追加</span>
                  </button>
                </div>

                {recordState.children.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    この配下に属する地域・都市・組織はまだありません。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recordState.children.map((child) => {
                      const childCat = categoryMap.get(child.categoryId);
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => onNavigateToEntity('world', child.id)}
                          className="w-full flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-slate-50 text-left"
                        >
                          <div
                            className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor:
                                child.themeColor || childCat?.color || '#475569',
                            }}
                          >
                            <WorldIcon
                              name={childCat?.iconName ?? 'globe'}
                              className="w-4 h-4"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-slate-800 truncate">
                              {child.name}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {childCat?.name ?? '世界観'}
                              {child.subtitle ? ` ・ ${child.subtitle}` : ''}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'gallery' && (
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-800">
                  画像ギャラリー（地図・紋章・風景）
                </h2>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadGallery}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium shadow-sm"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploading ? '圧縮・保存中...' : '画像を追加'}</span>
                </button>
              </div>

              {galleryError && (
                <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{galleryError}</span>
                </div>
              )}

              {images.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center space-y-2">
                  <ImageIcon className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    まだ画像がありません。地図や国旗、街の雰囲気イラストなどを登録できます。
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {images.map((img) => {
                    const isThumb = entity.thumbnailImageId === img.id;
                    const isCover = entity.coverImageId === img.id;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => openLightbox(img)}
                        className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                      >
                        <BlobImage
                          image={img}
                          useThumbnail
                          alt={img.caption || '登録画像'}
                          className="w-full h-full object-cover"
                        />
                        {(isThumb || isCover) && (
                          <div className="absolute bottom-1 left-1 right-1 flex flex-wrap gap-1">
                            {isThumb && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600/90 text-white">
                                代表
                              </span>
                            )}
                            {isCover && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-900/80 text-white">
                                カバー
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'links' && (
            <EntityLinksSection
              entityType="world"
              entityId={entity.id}
              entityName={entity.name}
              onNavigate={onNavigateToEntity}
            />
          )}
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              「{entity.name}」を削除しますか？
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              この操作は取り消せません。登録された画像・関連リンク・相関図上の配置が削除されます（配下の場所や組織は消えず、上位設定のみ解除されます）。
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm text-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleDeleteEntity}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-medium disabled:opacity-50"
              >
                {isDeleting ? '削除中...' : '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedImage && (
        <div className="fixed inset-0 z-40 bg-slate-950/90 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <span className="text-xs text-slate-300">
              {selectedImage.width} × {selectedImage.height}px（
              {Math.max(1, Math.round(selectedImage.sizeBytes / 1024))} KB）
            </span>
            <button
              type="button"
              onClick={closeLightbox}
              className="p-1.5 rounded-full bg-white/10"
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
            <BlobImage
              image={selectedImage}
              alt={selectedImage.caption || '拡大画像'}
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          </div>

          <div className="bg-white rounded-t-2xl p-4 space-y-3 max-w-2xl w-full mx-auto">
            <div className="flex gap-2">
              <input
                type="text"
                value={captionDraft}
                onChange={(e) => setCaptionDraft(e.target.value)}
                placeholder="画像のキャプション・メモ"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={saveCaption}
                className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-800 text-white px-3 py-2 text-xs font-medium"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{captionSavedNotice ? '保存済' : '保存'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAsThumbnail(selectedImage.id)}
                className={`rounded-xl py-2 px-2 text-xs font-medium border ${
                  entity.thumbnailImageId === selectedImage.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}
              >
                {entity.thumbnailImageId === selectedImage.id
                  ? '代表画像中'
                  : '代表画像に設定'}
              </button>

              <button
                type="button"
                onClick={() => setAsCover(selectedImage.id)}
                className={`rounded-xl py-2 px-2 text-xs font-medium border ${
                  entity.coverImageId === selectedImage.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {entity.coverImageId === selectedImage.id
                  ? 'カバー中'
                  : 'カバーに設定'}
              </button>

              {confirmDeleteImageId === selectedImage.id ? (
                <button
                  type="button"
                  onClick={() => handleDeleteImage(selectedImage.id)}
                  className="rounded-xl py-2 px-2 text-xs font-bold bg-red-600 text-white"
                >
                  本当に削除
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteImageId(selectedImage.id)}
                  className="rounded-xl py-2 px-2 text-xs font-medium bg-red-50 text-red-600 border border-red-200"
                >
                  画像を削除
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
