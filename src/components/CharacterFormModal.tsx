import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  X,
  Plus,
  Pin,
  Upload,
  Save,
  AlertCircle,
} from 'lucide-react';
import { db } from '../db';
import type {
  Character,
  CharacterBasicProfile,
  CustomField,
  StatEntry,
  StoredImage,
} from '../types/schema';
import { createId, nowIso } from '../utils/id';
import { processImageFile } from '../utils/image';
import BlobImage from './BlobImage';
import CustomFieldsEditor from './CustomFieldsEditor';

const COLOR_PRESETS = [
  '#4f46e5',
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#db2777',
  '#7c3aed',
  '#475569',
];

const EMPTY_BASIC: CharacterBasicProfile = {
  name: '',
  ruby: '',
  title: '',
  gender: '',
  age: '',
  birthday: '',
  height: '',
  weight: '',
  originText: '',
  summary: '',
  appearance: '',
  personality: '',
  history: '',
};

interface CharacterFormModalProps {
  character?: Character;
  onClose: () => void;
  onSaved: (savedId: string) => void;
}

export default function CharacterFormModal({
  character,
  onClose,
  onSaved,
}: CharacterFormModalProps) {
  const isEditing = character !== undefined;

  const [basic, setBasic] = useState<CharacterBasicProfile>(() =>
    character ? { ...character.basic } : { ...EMPTY_BASIC }
  );
  const [themeColor, setThemeColor] = useState(
    character?.themeColor ?? '#4f46e5'
  );
  const [isPinned, setIsPinned] = useState(character?.isPinned ?? false);
  const [tags, setTags] = useState<string[]>(character ? [...character.tags] : []);
  const [tagInput, setTagInput] = useState('');
  const [customFields, setCustomFields] = useState<CustomField[]>(() =>
    character ? character.customFields.map((f) => ({ ...f })) : []
  );
  const [memo, setMemo] = useState(character?.memo ?? '');

  const [existingAvatarId, setExistingAvatarId] = useState<string | null>(
    character?.avatarImageId ?? null
  );
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pendingAvatarFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingAvatarFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pendingAvatarFile]);

  const updateBasic = (key: keyof CharacterBasicProfile, value: string) => {
    setBasic((prev) => ({ ...prev, [key]: value }));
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

  const handleAvatarFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingAvatarFile(file);
    e.target.value = '';
  };

  const clearAvatarSelection = () => {
    setPendingAvatarFile(null);
    setExistingAvatarId(null);
  };

  const handleSave = async () => {
    const trimmedName = basic.name.trim();
    if (!trimmedName) {
      setErrorMsg('「名前」は必須です。入力してください。');
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErrorMsg('');
    setIsSaving(true);

    try {
      // 画像圧縮は非IndexedDB処理なので、トランザクションの前に済ませる
      const processedAvatar = pendingAvatarFile
        ? await processImageFile(pendingAvatarFile)
        : null;

      const targetId = character?.id ?? createId();
      const timestamp = nowIso();

      const cleanedFields: CustomField[] = customFields.map((f, idx) => ({
        ...f,
        label: f.label.trim() || '無題の項目',
        sortOrder: idx,
      }));

      await db.transaction(
        'rw',
        [db.characters, db.images, db.appMeta, db.statusTemplates],
        async () => {
          let finalAvatarImageId = existingAvatarId;

          if (processedAvatar) {
            const currentImgCount = await db.images
              .where('[ownerType+ownerId]')
              .equals(['character', targetId])
              .count();
            const newImageId = createId();
            const newImage: StoredImage = {
              id: newImageId,
              ownerType: 'character',
              ownerId: targetId,
              role: 'avatar',
              blob: processedAvatar.blob,
              thumbnailBlob: processedAvatar.thumbnailBlob,
              mimeType: processedAvatar.mimeType,
              width: processedAvatar.width,
              height: processedAvatar.height,
              sizeBytes: processedAvatar.sizeBytes,
              caption: `${trimmedName} アイコン`,
              sortOrder: currentImgCount,
              createdAt: timestamp,
            };
            await db.images.add(newImage);
            finalAvatarImageId = newImageId;
          }

          if (character) {
            const updated: Character = {
              ...character,
              basic: { ...basic, name: trimmedName },
              themeColor,
              isPinned,
              tags,
              customFields: cleanedFields,
              avatarImageId: finalAvatarImageId,
              memo,
              updatedAt: timestamp,
            };
            await db.characters.put(updated);
          } else {
            const meta = await db.appMeta.get('singleton');
            const defaultTplId = meta?.defaultStatTemplateId ?? null;
            const tpl = defaultTplId
              ? await db.statusTemplates.get(defaultTplId)
              : undefined;

            const initialStats: StatEntry[] = tpl
              ? tpl.items.map((item, idx) => ({
                  id: createId(),
                  label: item.label,
                  value: item.defaultValue,
                  min: item.min,
                  max: item.max,
                  color: item.color,
                  sortOrder: idx,
                }))
              : [];

            const nextSortOrder = await db.characters.count();

            const created: Character = {
              id: targetId,
              basic: { ...basic, name: trimmedName },
              customFields: cleanedFields,
              stats: initialStats,
              statTemplateId: tpl?.id ?? null,
              statChartType: 'radar',
              avatarImageId: finalAvatarImageId,
              coverImageId: null,
              memo,
              tags,
              themeColor,
              isPinned,
              sortOrder: nextSortOrder,
              createdAt: timestamp,
              updatedAt: timestamp,
            };
            await db.characters.put(created);
          }
        }
      );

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

  const initial = basic.name.trim().charAt(0) || '?';
  const hasAvatar = previewUrl !== null || existingAvatarId !== null;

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
          {isEditing ? 'キャラクターを編集' : '新規キャラクター'}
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

        {/* アイコン・カラー・ピン留め */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="アイコンプレビュー"
                  className="w-full h-full object-cover"
                />
              ) : (
                <BlobImage
                  imageId={existingAvatarId}
                  useThumbnail
                  alt={basic.name || 'アイコン'}
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-3xl font-bold text-white"
                      style={{
                        background: `linear-gradient(135deg, ${themeColor}, #1e293b)`,
                      }}
                    >
                      {initial}
                    </div>
                  }
                />
              )}
            </div>

            <div className="space-y-2 flex-1 min-w-0">
              <div className="text-xs font-bold text-slate-700">
                アイコン画像
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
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
                {hasAvatar && (
                  <button
                    type="button"
                    onClick={clearAvatarSelection}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600"
                  >
                    外す
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                自動でWebP圧縮して端末内に保存されます
              </p>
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
                className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border transition-colors ${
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
              {COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setThemeColor(color)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    themeColor.toLowerCase() === color.toLowerCase()
                      ? 'border-slate-900 scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`テーマカラー ${color}`}
                />
              ))}
              <input
                type="color"
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-slate-200"
                aria-label="カスタムカラー"
              />
            </div>
          </div>
        </section>

        {/* 基本情報（固定項目） */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">
            基本情報（固定項目）
          </h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                名前 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={basic.name}
                onChange={(e) => updateBasic('name', e.target.value)}
                placeholder="例: 霧島 レイ"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                ふりがな（五十音順ソート用）
              </label>
              <input
                type="text"
                value={basic.ruby}
                onChange={(e) => updateBasic('ruby', e.target.value)}
                placeholder="例: きりしま れい"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                肩書き・二つ名・一言紹介
              </label>
              <input
                type="text"
                value={basic.title}
                onChange={(e) => updateBasic('title', e.target.value)}
                placeholder="例: 北方観測隊の記録係"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  性別
                </label>
                <input
                  type="text"
                  value={basic.gender}
                  onChange={(e) => updateBasic('gender', e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  年齢
                </label>
                <input
                  type="text"
                  value={basic.age}
                  onChange={(e) => updateBasic('age', e.target.value)}
                  placeholder="例: 17歳 / 外見10代"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  誕生日
                </label>
                <input
                  type="text"
                  value={basic.birthday}
                  onChange={(e) => updateBasic('birthday', e.target.value)}
                  placeholder="例: 3月12日"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  身長
                </label>
                <input
                  type="text"
                  value={basic.height}
                  onChange={(e) => updateBasic('height', e.target.value)}
                  placeholder="例: 164cm"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  体重
                </label>
                <input
                  type="text"
                  value={basic.weight}
                  onChange={(e) => updateBasic('weight', e.target.value)}
                  placeholder="例: 52kg / 非公開"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  出身（メモ）
                </label>
                <input
                  type="text"
                  value={basic.originText}
                  onChange={(e) => updateBasic('originText', e.target.value)}
                  placeholder="自由記述"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                概要
              </label>
              <textarea
                rows={2}
                value={basic.summary}
                onChange={(e) => updateBasic('summary', e.target.value)}
                placeholder="キャラを一言で紹介する文章"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                容姿
              </label>
              <textarea
                rows={3}
                value={basic.appearance}
                onChange={(e) => updateBasic('appearance', e.target.value)}
                placeholder="髪色、瞳、服装、特徴など"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                性格
              </label>
              <textarea
                rows={3}
                value={basic.personality}
                onChange={(e) => updateBasic('personality', e.target.value)}
                placeholder="性格、価値観、長所・短所など"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                経歴・背景
              </label>
              <textarea
                rows={4}
                value={basic.history}
                onChange={(e) => updateBasic('history', e.target.value)}
                placeholder="過去、現在に至る経緯、物語での役割など"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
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

        {/* 追加項目（自由項目） */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">
            追加情報（項目追加可）
          </h3>
          <CustomFieldsEditor
            fields={customFields}
            onChange={setCustomFields}
            templateScope="character"
          />
        </section>

        {/* 執筆メモ */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <h3 className="text-sm font-bold text-slate-800">執筆メモ</h3>
          <textarea
            rows={4}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="ボツ案・伏線・ネタバレ設定などの自由メモ"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </section>
      </div>
    </div>
  );
}
