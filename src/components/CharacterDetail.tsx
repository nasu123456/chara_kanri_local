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
} from 'lucide-react';
import { db } from '../db';
import { deleteEntityCascade, getLinksForEntity } from '../db/queries';
import type {
  Character,
  CustomField,
  EntityKind,
  StoredImage,
} from '../types/schema';
import { createId, nowIso } from '../utils/id';
import { processImageFile } from '../utils/image';
import BlobImage from './BlobImage';
import EntityLinksSection from './EntityLinksSection';
import CharacterStatsSection from './CharacterStatsSection';

type DetailTab = 'profile' | 'gallery' | 'stats' | 'links';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface CharacterDetailProps {
  characterId: string;
  onBack: () => void;
  onEdit: (character: Character) => void;
  onDeleted: () => void;
  onNavigateToEntity: (targetType: EntityKind, targetId: string) => void;
}

export default function CharacterDetail({
  characterId,
  onBack,
  onEdit,
  onDeleted,
  onNavigateToEntity,
}: CharacterDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('profile');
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
    const char = await db.characters.get(characterId);
    return { char: char ?? null };
  }, [characterId]);

  const images =
    useLiveQuery(
      () =>
        db.images
          .where('[ownerType+ownerId]')
          .equals(['character', characterId])
          .sortBy('sortOrder'),
      [characterId]
    ) ?? [];

  const linkCount =
    useLiveQuery(
      () =>
        getLinksForEntity('character', characterId).then((list) => list.length),
      [characterId]
    ) ?? 0;

  const character = recordState?.char ?? null;
  const selectedImage =
    images.find((img) => img.id === selectedImageId) ?? null;

  if (recordState === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  if (!character) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 text-center space-y-3">
        <p className="text-sm text-slate-600">
          このキャラクターは削除されたか、見つかりません。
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

  const togglePin = async () => {
    await db.characters.update(character.id, {
      isPinned: !character.isPinned,
      updatedAt: nowIso(),
    });
  };

  const handleDeleteCharacter = async () => {
    setIsDeleting(true);
    try {
      await deleteEntityCascade('character', character.id);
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
      let autoAvatarId: string | null = null;
      const shouldAssignAvatar = character.avatarImageId === null;

      for (const file of files) {
        const processed = await processImageFile(file);
        const imageId = createId();
        const stored: StoredImage = {
          id: imageId,
          ownerType: 'character',
          ownerId: character.id,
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
        if (shouldAssignAvatar && autoAvatarId === null) {
          autoAvatarId = imageId;
        }
        nextSortOrder += 1;
      }

      await db.characters.update(character.id, {
        ...(autoAvatarId ? { avatarImageId: autoAvatarId } : {}),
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

  const setAsAvatar = async (imageId: string) => {
    await db.characters.update(character.id, {
      avatarImageId: imageId,
      updatedAt: nowIso(),
    });
  };

  const setAsCover = async (imageId: string) => {
    await db.characters.update(character.id, {
      coverImageId: imageId,
      updatedAt: nowIso(),
    });
  };

  const handleDeleteImage = async (imageId: string) => {
    await db.transaction('rw', [db.images, db.characters], async () => {
      await db.images.delete(imageId);
      const latest = await db.characters.get(character.id);
      if (!latest) return;
      const patch: Partial<Character> = { updatedAt: nowIso() };
      if (latest.avatarImageId === imageId) patch.avatarImageId = null;
      if (latest.coverImageId === imageId) patch.coverImageId = null;
      await db.characters.update(character.id, patch);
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

  const basicItems = [
    { label: '性別', value: character.basic.gender },
    { label: '年齢', value: character.basic.age },
    { label: '誕生日', value: character.basic.birthday },
    { label: '身長', value: character.basic.height },
    { label: '体重', value: character.basic.weight },
    { label: '出身（メモ）', value: character.basic.originText },
  ].filter((item) => item.value.trim().length > 0);

  const initial = character.basic.name.trim().charAt(0) || '?';

  const tabs: Array<{ key: DetailTab; label: string }> = [
    { key: 'profile', label: 'プロフィール' },
    { key: 'gallery', label: `ギャラリー(${images.length})` },
    { key: 'stats', label: 'ステータス' },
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
              character.isPinned
                ? 'text-indigo-600 bg-indigo-50'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
            aria-label="ピン留め切替"
          >
            <Pin
              className={`w-4 h-4 ${character.isPinned ? 'fill-indigo-600' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={() => onEdit(character)}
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
              imageId={character.coverImageId}
              alt={`${character.basic.name} カバー`}
              className="w-full h-full object-cover"
              fallback={
                <div
                  className="w-full h-full"
                  style={{
                    background: `linear-gradient(135deg, ${character.themeColor || '#4f46e5'}, #0f172a)`,
                  }}
                />
              }
            />
          </div>

          <div className="px-4 pb-4">
            <div className="flex items-end gap-3.5 -mt-12 relative z-10">
              <div className="w-24 h-24 rounded-2xl border-4 border-white shadow-md overflow-hidden bg-slate-100 shrink-0">
                <BlobImage
                  imageId={character.avatarImageId}
                  useThumbnail
                  alt={character.basic.name}
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-4xl font-bold text-white"
                      style={{
                        background: `linear-gradient(135deg, ${character.themeColor || '#4f46e5'}, #1e293b)`,
                      }}
                    >
                      {initial}
                    </div>
                  }
                />
              </div>

              <div className="pb-1 min-w-0 flex-1">
                {character.basic.ruby && (
                  <p className="text-[11px] text-slate-500 truncate">
                    {character.basic.ruby}
                  </p>
                )}
                <h1 className="text-xl font-bold text-slate-900 leading-tight break-words">
                  {character.basic.name}
                </h1>
              </div>
            </div>

            {character.basic.title && (
              <p className="text-sm text-slate-600 mt-2.5">
                {character.basic.title}
              </p>
            )}

            {character.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {character.tags.map((tag) => (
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

          <div className="grid grid-cols-4 border-t border-slate-100">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`py-2.5 text-[11px] sm:text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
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
          {activeTab === 'profile' && (
            <>
              {character.basic.summary && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">概要</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {character.basic.summary}
                  </p>
                </section>
              )}

              {basicItems.length > 0 && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <h2 className="text-xs font-bold text-slate-500">基本情報</h2>
                  <div className="grid grid-cols-2 gap-2.5">
                    {basicItems.map((item) => (
                      <div
                        key={item.label}
                        className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2"
                      >
                        <div className="text-[10px] text-slate-500">
                          {item.label}
                        </div>
                        <div className="text-sm font-medium text-slate-800 break-words">
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {character.basic.appearance && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">容姿</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {character.basic.appearance}
                  </p>
                </section>
              )}

              {character.basic.personality && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">性格</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {character.basic.personality}
                  </p>
                </section>
              )}

              {character.basic.history && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
                  <h2 className="text-xs font-bold text-slate-500">
                    経歴・背景
                  </h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {character.basic.history}
                  </p>
                </section>
              )}

              {character.customFields.length > 0 && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <h2 className="text-xs font-bold text-slate-500">追加情報</h2>
                  <div className="divide-y divide-slate-100">
                    {character.customFields.map((field) => (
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

              {character.memo && (
                <section className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 space-y-1.5">
                  <h2 className="text-xs font-bold text-amber-800">執筆メモ</h2>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {character.memo}
                  </p>
                </section>
              )}
            </>
          )}

          {activeTab === 'gallery' && (
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-800">
                  画像ギャラリー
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
                    まだ画像がありません。「画像を追加」から複数枚まとめて登録できます。
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {images.map((img) => {
                    const isAvatar = character.avatarImageId === img.id;
                    const isCover = character.coverImageId === img.id;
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
                        {(isAvatar || isCover) && (
                          <div className="absolute bottom-1 left-1 right-1 flex flex-wrap gap-1">
                            {isAvatar && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600/90 text-white">
                                アイコン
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

              <p className="text-[11px] text-slate-400">
                画像をタップすると、拡大表示・キャプション編集・アイコン／カバー設定・削除ができます。
              </p>
            </section>
          )}

          {activeTab === 'stats' && (
            <CharacterStatsSection character={character} />
          )}

          {activeTab === 'links' && (
            <EntityLinksSection
              entityType="character"
              entityId={character.id}
              entityName={character.basic.name}
              onNavigate={onNavigateToEntity}
            />
          )}
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              「{character.basic.name}」を削除しますか？
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              この操作は取り消せません。登録された画像・関連リンク・相関図上の配置も同時に削除されます。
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
                onClick={handleDeleteCharacter}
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
                onClick={() => setAsAvatar(selectedImage.id)}
                className={`rounded-xl py-2 px-2 text-xs font-medium border ${
                  character.avatarImageId === selectedImage.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}
              >
                {character.avatarImageId === selectedImage.id
                  ? 'アイコン中'
                  : 'アイコンに設定'}
              </button>

              <button
                type="button"
                onClick={() => setAsCover(selectedImage.id)}
                className={`rounded-xl py-2 px-2 text-xs font-medium border ${
                  character.coverImageId === selectedImage.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {character.coverImageId === selectedImage.id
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
