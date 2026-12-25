import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Download,
  Upload,
  HardDrive,
  ShieldCheck,
  Database,
  Layers,
  ListPlus,
  FolderCog,
  Plus,
  Trash2,
  Pencil,
  Save,
  X,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  ArrowRightLeft,
  Star,
} from 'lucide-react';
import { db } from '../db';
import type {
  CustomFieldType,
  EntityKind,
  FieldTemplate,
  StatusTemplate,
  WorldCategory,
} from '../types/schema';
import { createId, nowIso } from '../utils/id';
import WorldIcon, { WORLD_ICON_OPTIONS } from './WorldIcon';
import {
  exportBackupZip,
  inspectBackupZip,
  restoreBackupZip,
  resetAllDatabaseData,
  type BackupPreview,
  type RestoreMode,
} from '../utils/backup';

type TemplateItem = StatusTemplate['items'][number];

const TABLE_LABELS: Record<string, string> = {
  characters: 'キャラ',
  worldCategories: '世界観カテゴリ',
  worldEntities: '世界観データ',
  entityLinks: '関連リンク',
  diagrams: '相関図',
  images: '画像',
  fieldTemplates: '追加項目テンプレ',
  statusTemplates: 'ステータステンプレ',
  appMeta: 'アプリ設定',
};

const FIELD_TYPE_OPTIONS: Array<{ value: CustomFieldType; label: string }> = [
  { value: 'text', label: '1行テキスト' },
  { value: 'textarea', label: '長文テキスト' },
  { value: 'number', label: '数値' },
  { value: 'date', label: '日付' },
  { value: 'select', label: '選択肢' },
  { value: 'boolean', label: 'はい / いいえ' },
  { value: 'url', label: 'URL' },
];

const FIELD_TYPE_LABEL_MAP: Record<CustomFieldType, string> = Object.fromEntries(
  FIELD_TYPE_OPTIONS.map((o) => [o.value, o.label])
) as Record<CustomFieldType, string>;

const CATEGORY_COLOR_PRESETS = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DC2626',
  '#DB2777',
  '#0891B2',
  '#475569',
];

function parseOptionsText(raw: string): string[] {
  return raw
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

interface SettingsSectionProps {
  onDataChanged?: () => void;
}

export default function SettingsSection({
  onDataChanged,
}: SettingsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [storageInfo, setStorageInfo] = useState<StorageInfo>({
    usage: null,
    quota: null,
    persisted: null,
  });
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);

  const [isWorking, setIsWorking] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // 復元プレビューモーダル
  const [pendingBackupFile, setPendingBackupFile] = useState<File | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('replace');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);

  // 初期化確認モーダル
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetChecked, setResetChecked] = useState(false);

  // 世界観カテゴリ編集モーダル
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<WorldCategory | null>(
    null
  );
  const [draftCatName, setDraftCatName] = useState('');
  const [draftCatIcon, setDraftCatIcon] = useState('globe');
  const [draftCatColor, setDraftCatColor] = useState('#2563EB');
  const [catError, setCatError] = useState('');

  // 世界観カテゴリ削除＆一括移動モーダル
  const [deletingCategory, setDeletingCategory] =
    useState<WorldCategory | null>(null);
  const [moveTargetCatId, setMoveTargetCatId] = useState('');
  const [tplDeleteAction, setTplDeleteAction] = useState<'move' | 'common'>(
    'move'
  );
  const [deleteCatError, setDeleteCatError] = useState('');

  // 追加項目テンプレート管理
  const [fieldTplScope, setFieldTplScope] = useState<EntityKind>('character');
  const [worldTplCategoryFilter, setWorldTplCategoryFilter] = useState('all');
  const [fieldTplModalOpen, setFieldTplModalOpen] = useState(false);
  const [editingFieldTpl, setEditingFieldTpl] = useState<FieldTemplate | null>(
    null
  );
  const [draftFieldScope, setDraftFieldScope] =
    useState<EntityKind>('character');
  const [draftFieldCategoryId, setDraftFieldCategoryId] = useState('');
  const [draftFieldLabel, setDraftFieldLabel] = useState('');
  const [draftFieldType, setDraftFieldType] =
    useState<CustomFieldType>('text');
  const [draftFieldDefaultValue, setDraftFieldDefaultValue] = useState<
    string | number | boolean | null
  >('');
  const [draftFieldOptionsText, setDraftFieldOptionsText] = useState('');
  const [draftFieldUnit, setDraftFieldUnit] = useState('');
  const [fieldTplError, setFieldTplError] = useState('');
  const [confirmDeleteFieldTplId, setConfirmDeleteFieldTplId] = useState<
    string | null
  >(null);

  // ステータステンプレ管理
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<StatusTemplate | null>(
    null
  );
  const [draftTplName, setDraftTplName] = useState('');
  const [draftTplItems, setDraftTplItems] = useState<TemplateItem[]>([]);
  const [tplError, setTplError] = useState('');
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(
    null
  );

  const liveStats = useLiveQuery(async () => {
    const [
      characters,
      categories,
      worldEntities,
      links,
      diagrams,
      fieldTemplates,
      statusTemplates,
      appMeta,
    ] = await Promise.all([
      db.characters.count(),
      db.worldCategories.orderBy('sortOrder').toArray(),
      db.worldEntities.toArray(),
      db.entityLinks.count(),
      db.diagrams.count(),
      db.fieldTemplates.orderBy('sortOrder').toArray(),
      db.statusTemplates.orderBy('name').toArray(),
      db.appMeta.get('singleton'),
    ]);

    const entityCountByCategory: Record<string, number> = {};
    for (const item of worldEntities) {
      entityCountByCategory[item.categoryId] =
        (entityCountByCategory[item.categoryId] ?? 0) + 1;
    }

    let imageCount = 0;
    let imageBytes = 0;
    await db.images.each((img) => {
      imageCount += 1;
      const mainSize =
        img.blob instanceof Blob ? img.blob.size : img.sizeBytes || 0;
      const thumbSize =
        img.thumbnailBlob instanceof Blob ? img.thumbnailBlob.size : 0;
      imageBytes += mainSize + thumbSize;
    });

    return {
      counts: {
        characters,
        categories: categories.length,
        worldEntities: worldEntities.length,
        links,
        diagrams,
        images: imageCount,
        fieldTemplates: fieldTemplates.length,
        statusTemplates: statusTemplates.length,
      },
      categories,
      entityCountByCategory,
      fieldTemplates,
      statusTemplates,
      imageBytes,
      appMeta: appMeta ?? null,
    };
  }, []);

  const categories = useMemo(
    () => liveStats?.categories ?? [],
    [liveStats?.categories]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const entityCountByCategory = useMemo(
    () => liveStats?.entityCountByCategory ?? {},
    [liveStats?.entityCountByCategory]
  );
  const allFieldTemplates = useMemo(
    () => liveStats?.fieldTemplates ?? [],
    [liveStats?.fieldTemplates]
  );

  const fieldTplCountByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tpl of allFieldTemplates) {
      if (tpl.worldCategoryId) {
        map[tpl.worldCategoryId] = (map[tpl.worldCategoryId] ?? 0) + 1;
      }
    }
    return map;
  }, [allFieldTemplates]);

  const charFieldTemplates = useMemo(
    () =>
      allFieldTemplates
        .filter((t) => t.scope === 'character')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [allFieldTemplates]
  );

  const worldFieldTemplates = useMemo(
    () =>
      allFieldTemplates
        .filter((t) => t.scope === 'world')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [allFieldTemplates]
  );

  const visibleFieldTemplates = useMemo(() => {
    if (fieldTplScope === 'character') return charFieldTemplates;
    if (worldTplCategoryFilter === 'all') return worldFieldTemplates;
    if (worldTplCategoryFilter === 'common') {
      return worldFieldTemplates.filter((t) => t.worldCategoryId === null);
    }
    return worldFieldTemplates.filter(
      (t) => t.worldCategoryId === worldTplCategoryFilter
    );
  }, [
    fieldTplScope,
    worldTplCategoryFilter,
    charFieldTemplates,
    worldFieldTemplates,
  ]);

  const canReorderFieldTemplates =
    fieldTplScope === 'character' || worldTplCategoryFilter === 'all';

  const refreshStorageInfo = useCallback(async () => {
    setIsCheckingStorage(true);
    try {
      let usage: number | null = null;
      let quota: number | null = null;
      let persisted: boolean | null = null;

      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        usage = typeof est.usage === 'number' ? est.usage : null;
        quota = typeof est.quota === 'number' ? est.quota : null;
      }
      if (navigator.storage?.persisted) {
        persisted = await navigator.storage.persisted();
      }
      setStorageInfo({ usage, quota, persisted });
    } catch {
      // 未対応環境は黙って無視
    } finally {
      setIsCheckingStorage(false);
    }
  }, []);

  useEffect(() => {
    void refreshStorageInfo();
  }, [refreshStorageInfo]);

  const showNotice = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  };

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) {
      setErrorMsg('お使いのブラウザは永続ストレージ保護APIに対応していません。');
      return;
    }
    try {
      const granted = await navigator.storage.persist();
      await refreshStorageInfo();
      if (granted) {
        showNotice('ストレージの永続化（自動削除されにくい設定）を有効にしました。');
      } else {
        setErrorMsg(
          '永続化のリクエストが保留されました。ホーム画面にインストール（PWA化）してから再度試すと許可されやすくなります。'
        );
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `永続化の設定に失敗しました: ${err.message}`
          : '永続化の設定に失敗しました。'
      );
    }
  };

  const handleExportZip = async () => {
    setIsWorking(true);
    setErrorMsg('');
    setNotice('');
    setProgressPct(0);
    setProgressText('準備中...');
    try {
      const result = await exportBackupZip((pct, msg) => {
        setProgressPct(pct);
        setProgressText(msg);
      });
      const ts = nowIso();
      const existingMeta = await db.appMeta.get('singleton');
      if (existingMeta) {
        await db.appMeta.update('singleton', {
          lastBackupAt: ts,
          updatedAt: ts,
        });
      }
      triggerDownload(result.blob, result.fileName);
      showNotice(
        `バックアップを保存しました（${result.fileName} / ${formatBytes(result.blob.size)}）。`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `バックアップの作成に失敗しました: ${err.message}`
          : 'バックアップの作成に失敗しました。'
      );
    } finally {
      setIsWorking(false);
      setProgressText('');
      setProgressPct(0);
    }
  };

  const handleSelectRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg('');
    setNotice('');
    setIsWorking(true);
    setProgressText('ZIPファイルを検査しています...');
    setProgressPct(25);
    try {
      const preview = await inspectBackupZip(file);
      setPendingBackupFile(file);
      setBackupPreview(preview);
      setRestoreMode('replace');
      setReplaceConfirmed(false);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'バックアップファイルの読み込みに失敗しました。'
      );
    } finally {
      setIsWorking(false);
      setProgressText('');
      setProgressPct(0);
    }
  };

  const closeRestoreModal = () => {
    setPendingBackupFile(null);
    setBackupPreview(null);
    setReplaceConfirmed(false);
  };

  const executeRestore = async () => {
    if (!pendingBackupFile) return;
    if (restoreMode === 'replace' && !replaceConfirmed) return;

    const targetFile = pendingBackupFile;
    const mode = restoreMode;
    closeRestoreModal();

    setIsWorking(true);
    setErrorMsg('');
    setNotice('');
    setProgressPct(0);
    setProgressText('復元を開始しています...');
    try {
      await restoreBackupZip(targetFile, mode, (pct, msg) => {
        setProgressPct(pct);
        setProgressText(msg);
      });
      await refreshStorageInfo();
      onDataChanged?.();
      showNotice(
        mode === 'replace'
          ? 'バックアップから全データを完全復元しました。'
          : 'バックアップを追加・上書き（マージ）しました。'
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `復元に失敗しました: ${err.message}`
          : '復元に失敗しました。'
      );
    } finally {
      setIsWorking(false);
      setProgressText('');
      setProgressPct(0);
    }
  };

  const handleResetAll = async () => {
    if (!resetChecked) return;
    setShowResetConfirm(false);
    setResetChecked(false);
    setIsWorking(true);
    setErrorMsg('');
    try {
      await resetAllDatabaseData();
      setWorldTplCategoryFilter('all');
      await refreshStorageInfo();
      onDataChanged?.();
      showNotice('全データを初期化しました（初期カテゴリは再作成済み）。');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `初期化に失敗しました: ${err.message}`
          : '初期化に失敗しました。'
      );
    } finally {
      setIsWorking(false);
    }
  };

  // --- 世界観カテゴリ CRUD・並べ替え・一括移動削除 ---
  const openNewCategoryModal = () => {
    setEditingCategory(null);
    setDraftCatName('');
    setDraftCatIcon('sparkles');
    setDraftCatColor('#2563EB');
    setCatError('');
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: WorldCategory) => {
    setEditingCategory(cat);
    setDraftCatName(cat.name);
    setDraftCatIcon(cat.iconName);
    setDraftCatColor(cat.color);
    setCatError('');
    setCatModalOpen(true);
  };

  const saveCategory = async () => {
    const trimmed = draftCatName.trim();
    if (!trimmed) {
      setCatError('カテゴリ名を入力してください。');
      return;
    }

    if (editingCategory) {
      await db.worldCategories.put({
        ...editingCategory,
        name: trimmed,
        iconName: draftCatIcon,
        color: draftCatColor,
      });
      showNotice(`カテゴリ「${trimmed}」を更新しました。`);
    } else {
      const maxOrder = categories.reduce(
        (max, c) => (c.sortOrder > max ? c.sortOrder : max),
        0
      );
      await db.worldCategories.add({
        id: createId(),
        name: trimmed,
        iconName: draftCatIcon,
        color: draftCatColor,
        sortOrder: maxOrder + 1,
        isSystem: false,
      });
      showNotice(`カテゴリ「${trimmed}」を追加しました。`);
    }
    setCatModalOpen(false);
  };

  const moveCategory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const reordered = [...categories];
    const cur = reordered[index];
    reordered[index] = reordered[target];
    reordered[target] = cur;
    await db.worldCategories.bulkPut(
      reordered.map((cat, idx) => ({ ...cat, sortOrder: idx + 1 }))
    );
  };

  const openDeleteCategoryModal = (cat: WorldCategory) => {
    if (categories.length <= 1) return;
    const fallbackTarget = categories.find((c) => c.id !== cat.id)?.id ?? '';
    setDeletingCategory(cat);
    setMoveTargetCatId(fallbackTarget);
    setTplDeleteAction('move');
    setDeleteCatError('');
  };

  const executeDeleteCategory = async () => {
    if (!deletingCategory) return;
    const catId = deletingCategory.id;
    const catName = deletingCategory.name;

    const otherCategories = categories.filter((c) => c.id !== catId);
    if (otherCategories.length === 0) {
      setDeleteCatError('最後の1カテゴリは削除できません。');
      return;
    }

    const validTarget = otherCategories.find((c) => c.id === moveTargetCatId);
    const ts = nowIso();

    try {
      let movedEntitiesCount = 0;
      let updatedTplsCount = 0;

      await db.transaction(
        'rw',
        [db.worldCategories, db.worldEntities, db.fieldTemplates],
        async () => {
          const targetEntities = await db.worldEntities
            .where('categoryId')
            .equals(catId)
            .toArray();
          if (targetEntities.length > 0) {
            if (!validTarget) {
              throw new Error('データの移動先カテゴリを選択してください。');
            }
            await db.worldEntities.bulkPut(
              targetEntities.map((item) => ({
                ...item,
                categoryId: validTarget.id,
                updatedAt: ts,
              }))
            );
            movedEntitiesCount = targetEntities.length;
          }

          const targetTpls = await db.fieldTemplates
            .where('worldCategoryId')
            .equals(catId)
            .toArray();
          if (targetTpls.length > 0) {
            if (tplDeleteAction === 'move' && !validTarget) {
              throw new Error('テンプレートの移動先カテゴリを選択してください。');
            }
            const nextWorldCatId =
              tplDeleteAction === 'move' && validTarget ? validTarget.id : null;
            await db.fieldTemplates.bulkPut(
              targetTpls.map((tpl) => ({
                ...tpl,
                worldCategoryId: nextWorldCatId,
                updatedAt: ts,
              }))
            );
            updatedTplsCount = targetTpls.length;
          }

          await db.worldCategories.delete(catId);
        }
      );

      if (worldTplCategoryFilter === catId) {
        setWorldTplCategoryFilter('all');
      }
      setDeletingCategory(null);

      const parts: string[] = [];
      if (movedEntitiesCount > 0 && validTarget) {
        parts.push(`${movedEntitiesCount}件を「${validTarget.name}」へ移動`);
      }
      if (updatedTplsCount > 0) {
        parts.push(
          tplDeleteAction === 'move' && validTarget
            ? `テンプレ${updatedTplsCount}件を移動`
            : `テンプレ${updatedTplsCount}件を共通化`
        );
      }
      showNotice(
        parts.length > 0
          ? `カテゴリ「${catName}」を削除しました（${parts.join('・')}）。`
          : `カテゴリ「${catName}」を削除しました。`
      );
    } catch (err: unknown) {
      setDeleteCatError(
        err instanceof Error
          ? err.message
          : 'カテゴリの削除に失敗しました。'
      );
    }
  };

  // --- 追加項目テンプレート CRUD・並べ替え ---
  const openNewFieldTplModal = () => {
    setEditingFieldTpl(null);
    setDraftFieldScope(fieldTplScope);
    setDraftFieldCategoryId(
      fieldTplScope === 'world' &&
        worldTplCategoryFilter !== 'all' &&
        worldTplCategoryFilter !== 'common'
        ? worldTplCategoryFilter
        : ''
    );
    setDraftFieldLabel('');
    setDraftFieldType('text');
    setDraftFieldDefaultValue('');
    setDraftFieldOptionsText('');
    setDraftFieldUnit('');
    setFieldTplError('');
    setFieldTplModalOpen(true);
  };

  const openEditFieldTplModal = (tpl: FieldTemplate) => {
    setEditingFieldTpl(tpl);
    setDraftFieldScope(tpl.scope);
    setDraftFieldCategoryId(tpl.worldCategoryId ?? '');
    setDraftFieldLabel(tpl.label);
    setDraftFieldType(tpl.type);
    setDraftFieldDefaultValue(tpl.defaultValue);
    setDraftFieldOptionsText((tpl.options ?? []).join(', '));
    setDraftFieldUnit(tpl.unit ?? '');
    setFieldTplError('');
    setFieldTplModalOpen(true);
  };

  const changeDraftFieldType = (nextType: CustomFieldType) => {
    setDraftFieldType(nextType);
    if (nextType === 'boolean') {
      setDraftFieldDefaultValue(false);
      return;
    }
    if (nextType === 'number') {
      setDraftFieldDefaultValue(null);
      return;
    }
    if (nextType === 'select') {
      const existing = parseOptionsText(draftFieldOptionsText);
      if (existing.length === 0) {
        setDraftFieldOptionsText('選択肢1, 選択肢2');
        setDraftFieldDefaultValue('');
      } else {
        setDraftFieldDefaultValue('');
      }
      return;
    }
    setDraftFieldDefaultValue('');
  };

  const saveFieldTpl = async () => {
    const label = draftFieldLabel.trim();
    if (!label) {
      setFieldTplError('項目名を入力してください。');
      return;
    }

    let options: string[] | undefined;
    let defaultValue: FieldTemplate['defaultValue'] = draftFieldDefaultValue;
    let unit: string | undefined;

    if (draftFieldType === 'select') {
      options = parseOptionsText(draftFieldOptionsText);
      if (options.length === 0) {
        setFieldTplError('選択肢を1つ以上入力してください。');
        return;
      }
      if (typeof defaultValue !== 'string' || !options.includes(defaultValue)) {
        defaultValue = '';
      }
    } else if (draftFieldType === 'number') {
      if (
        defaultValue !== null &&
        (typeof defaultValue !== 'number' || !Number.isFinite(defaultValue))
      ) {
        setFieldTplError('初期値には有効な数値を入力してください。');
        return;
      }
      unit = draftFieldUnit.trim() || undefined;
    } else if (draftFieldType === 'boolean') {
      defaultValue = defaultValue === true;
    } else {
      defaultValue = typeof defaultValue === 'string' ? defaultValue : '';
    }

    const worldCategoryId =
      draftFieldScope === 'world' && draftFieldCategoryId
        ? draftFieldCategoryId
        : null;
    const ts = nowIso();

    if (editingFieldTpl) {
      await db.fieldTemplates.put({
        ...editingFieldTpl,
        scope: draftFieldScope,
        worldCategoryId,
        label,
        type: draftFieldType,
        defaultValue,
        options,
        unit,
        updatedAt: ts,
      });
      showNotice(`追加項目テンプレ「${label}」を更新しました。`);
    } else {
      const sameScopeList = allFieldTemplates.filter(
        (t) => t.scope === draftFieldScope
      );
      const maxOrder = sameScopeList.reduce(
        (max, t) => (t.sortOrder > max ? t.sortOrder : max),
        -1
      );
      await db.fieldTemplates.add({
        id: createId(),
        scope: draftFieldScope,
        worldCategoryId,
        label,
        type: draftFieldType,
        defaultValue,
        options,
        unit,
        sortOrder: maxOrder + 1,
        createdAt: ts,
        updatedAt: ts,
      });
      showNotice(`追加項目テンプレ「${label}」を作成しました。`);
    }

    setFieldTplModalOpen(false);
  };

  const moveFieldTpl = async (index: number, delta: -1 | 1) => {
    if (!canReorderFieldTemplates) return;
    const sourceList =
      fieldTplScope === 'character' ? charFieldTemplates : worldFieldTemplates;
    const target = index + delta;
    if (target < 0 || target >= sourceList.length) return;
    const reordered = [...sourceList];
    const cur = reordered[index];
    reordered[index] = reordered[target];
    reordered[target] = cur;
    const ts = nowIso();
    await db.fieldTemplates.bulkPut(
      reordered.map((tpl, idx) => ({ ...tpl, sortOrder: idx, updatedAt: ts }))
    );
  };

  const deleteFieldTpl = async (id: string) => {
    await db.fieldTemplates.delete(id);
    setConfirmDeleteFieldTplId(null);
    showNotice('追加項目テンプレを削除しました。');
  };

  // --- ステータステンプレ CRUD・初期値指定 ---
  const setDefaultStatusTemplate = async (tplId: string | null) => {
    const ts = nowIso();
    const existing = await db.appMeta.get('singleton');
    if (existing) {
      await db.appMeta.update('singleton', {
        defaultStatTemplateId: tplId,
        updatedAt: ts,
      });
    } else {
      await db.appMeta.put({
        key: 'singleton',
        schemaVersion: 1,
        lastBackupAt: null,
        defaultStatTemplateId: tplId,
        updatedAt: ts,
      });
    }
    showNotice(
      tplId
        ? '新規キャラ作成時の初期ステータステンプレを更新しました。'
        : '初期ステータステンプレの指定を解除しました。'
    );
  };

  const openNewTemplateModal = () => {
    setEditingTemplate(null);
    setDraftTplName('');
    setDraftTplItems([
      {
        id: createId(),
        label: '筋力',
        defaultValue: 50,
        min: 0,
        max: 100,
        color: '#4f46e5',
      },
      {
        id: createId(),
        label: '知力',
        defaultValue: 50,
        min: 0,
        max: 100,
        color: '#2563eb',
      },
      {
        id: createId(),
        label: '敏捷',
        defaultValue: 50,
        min: 0,
        max: 100,
        color: '#059669',
      },
    ]);
    setTplError('');
    setTemplateModalOpen(true);
  };

  const openEditTemplateModal = (tpl: StatusTemplate) => {
    setEditingTemplate(tpl);
    setDraftTplName(tpl.name);
    setDraftTplItems(tpl.items.map((item) => ({ ...item })));
    setTplError('');
    setTemplateModalOpen(true);
  };

  const updateTplItem = (id: string, patch: Partial<TemplateItem>) => {
    setDraftTplItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const addTplItem = () => {
    const baseMin = draftTplItems[0]?.min ?? 0;
    const baseMax = draftTplItems[0]?.max ?? 100;
    setDraftTplItems((prev) => [
      ...prev,
      {
        id: createId(),
        label: '',
        defaultValue: Math.round((baseMin + baseMax) / 2),
        min: baseMin,
        max: baseMax,
        color: '#4f46e5',
      },
    ]);
  };

  const moveTplItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftTplItems.length) return;
    setDraftTplItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      next[index] = next[target];
      next[target] = cur;
      return next;
    });
  };

  const removeTplItem = (id: string) => {
    setDraftTplItems((prev) => prev.filter((item) => item.id !== id));
  };

  const saveTemplate = async () => {
    const name = draftTplName.trim();
    if (!name) {
      setTplError('テンプレート名を入力してください。');
      return;
    }
    if (draftTplItems.length === 0) {
      setTplError('1つ以上の項目を追加してください。');
      return;
    }
    for (const item of draftTplItems) {
      if (
        !Number.isFinite(item.defaultValue) ||
        !Number.isFinite(item.min) ||
        !Number.isFinite(item.max)
      ) {
        setTplError('数値には有効な数を入力してください。');
        return;
      }
      if (item.max <= item.min) {
        setTplError(
          `「${item.label.trim() || '項目'}」の最大値は最小値より大きくしてください。`
        );
        return;
      }
    }

    const now = nowIso();
    const cleanedItems: TemplateItem[] = draftTplItems.map((item, idx) => ({
      ...item,
      label: item.label.trim() || `項目${idx + 1}`,
    }));

    if (editingTemplate) {
      await db.statusTemplates.put({
        ...editingTemplate,
        name,
        items: cleanedItems,
        updatedAt: now,
      });
      showNotice(`テンプレート「${name}」を更新しました。`);
    } else {
      await db.statusTemplates.add({
        id: createId(),
        name,
        items: cleanedItems,
        createdAt: now,
        updatedAt: now,
      });
      showNotice(`テンプレート「${name}」を作成しました。`);
    }
    setTemplateModalOpen(false);
  };

  const deleteTemplate = async (tplId: string) => {
    await db.transaction('rw', [db.statusTemplates, db.appMeta], async () => {
      await db.statusTemplates.delete(tplId);
      const meta = await db.appMeta.get('singleton');
      if (meta && meta.defaultStatTemplateId === tplId) {
        await db.appMeta.update('singleton', {
          defaultStatTemplateId: null,
          updatedAt: nowIso(),
        });
      }
    });
    setConfirmDeleteTplId(null);
    showNotice('テンプレートを削除しました。');
  };

  const usagePct =
    storageInfo.usage !== null &&
    storageInfo.quota !== null &&
    storageInfo.quota > 0
      ? Math.min(100, (storageInfo.usage / storageInfo.quota) * 100)
      : null;

  const counts = liveStats?.counts;
  const templates = liveStats?.statusTemplates ?? [];
  const defaultStatTemplateId = liveStats?.appMeta?.defaultStatTemplateId ?? null;
  const lastBackupAt = liveStats?.appMeta?.lastBackupAt ?? null;

  const deletingCatEntityCount = deletingCategory
    ? (entityCountByCategory[deletingCategory.id] ?? 0)
    : 0;
  const deletingCatTplCount = deletingCategory
    ? (fieldTplCountByCategory[deletingCategory.id] ?? 0)
    : 0;
  const deleteTargetCandidates = deletingCategory
    ? categories.filter((c) => c.id !== deletingCategory.id)
    : [];
  const needsMoveTarget =
    deletingCatEntityCount > 0 ||
    (deletingCatTplCount > 0 && tplDeleteAction === 'move');

  const draftSelectOptions = parseOptionsText(draftFieldOptionsText);

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5 leading-relaxed">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {isWorking && (
        <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm space-y-2">
          <div className="flex justify-between text-xs font-bold text-indigo-700">
            <span>{progressText || '処理中...'}</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-indigo-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* バックアップ & 復元 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
            <Download className="w-4 h-4 text-indigo-600" />
            <h2>バックアップ・復元（ZIP）</h2>
          </div>
          {lastBackupAt && (
            <span className="text-[10px] text-slate-500">
              前回：{new Date(lastBackupAt).toLocaleDateString('ja-JP')}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          キャラ・世界観・カテゴリ・追加項目テンプレ・関連リンク・相関図・登録画像のすべてを1つのZIPファイルに保存できます。
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void handleExportZip()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 disabled:opacity-50 text-white py-2.5 px-3 text-sm font-bold shadow-sm active:scale-[0.99]"
          >
            <Download className="w-4 h-4" />
            <span>ZIPバックアップを保存</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            onChange={handleSelectRestoreFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={isWorking}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white disabled:opacity-50 text-slate-800 py-2.5 px-3 text-sm font-bold active:scale-[0.99]"
          >
            <Upload className="w-4 h-4 text-slate-600" />
            <span>バックアップから復元</span>
          </button>
        </div>
      </section>

      {/* 世界観カテゴリ管理 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
            <FolderCog className="w-4 h-4 text-indigo-600" />
            <h2>世界観カテゴリ管理</h2>
          </div>
          <button
            type="button"
            onClick={openNewCategoryModal}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 px-2.5 py-1.5 text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新規</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          「魔法体系」「種族」「年表」などのカテゴリを自由に追加・変更できます。データが残っているカテゴリを削除するときは、別カテゴリへ一括移動できます。
        </p>

        <div className="space-y-2">
          {categories.map((cat, idx) => {
            const eCount = entityCountByCategory[cat.id] ?? 0;
            const tCount = fieldTplCountByCategory[cat.id] ?? 0;
            const disableDelete = categories.length <= 1;
            return (
              <div
                key={cat.id}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                  style={{ backgroundColor: cat.color }}
                >
                  <WorldIcon name={cat.iconName} className="w-4 h-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-800 truncate">
                      {cat.name}
                    </span>
                    {cat.isSystem && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 font-bold shrink-0">
                        初期
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    登録 {eCount} 件
                    {tCount > 0 ? `・専用テンプレ ${tCount} 件` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void moveCategory(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"
                    aria-label="上へ移動"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void moveCategory(idx, 1)}
                    disabled={idx === categories.length - 1}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"
                    aria-label="下へ移動"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCategoryModal(cat)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600"
                    aria-label="編集"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeleteCategoryModal(cat)}
                    disabled={disableDelete}
                    className="p-1.5 rounded-lg bg-white border border-red-200 text-red-600 disabled:opacity-30"
                    aria-label="削除"
                    title={
                      disableDelete ? 'カテゴリは最低1つ必要です' : '削除'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 追加項目テンプレート管理 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
            <ListPlus className="w-4 h-4 text-indigo-600" />
            <h2>追加項目テンプレート管理</h2>
          </div>
          <button
            type="button"
            onClick={openNewFieldTplModal}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 px-2.5 py-1.5 text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新規</span>
          </button>
        </div>

        {/* 種別切り替え（キャラ / 世界観） */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setFieldTplScope('character');
              setConfirmDeleteFieldTplId(null);
            }}
            className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
              fieldTplScope === 'character'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            キャラ用 ({charFieldTemplates.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setFieldTplScope('world');
              setConfirmDeleteFieldTplId(null);
            }}
            className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
              fieldTplScope === 'world'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            世界観用 ({worldFieldTemplates.length})
          </button>
        </div>

        {fieldTplScope === 'world' && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500 shrink-0">
              表示カテゴリ：
            </span>
            <select
              value={worldTplCategoryFilter}
              onChange={(e) => {
                setWorldTplCategoryFilter(e.target.value);
                setConfirmDeleteFieldTplId(null);
              }}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">すべて表示</option>
              <option value="common">全カテゴリ共通のみ</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} 専用のみ
                </option>
              ))}
            </select>
          </div>
        )}

        {visibleFieldTemplates.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-5 border border-dashed border-slate-200 rounded-xl leading-relaxed">
            {fieldTplScope === 'character'
              ? 'キャラ用の追加項目テンプレはまだありません。「一人称」「種族」「口癖」などを登録しておくと、入力フォームからワンタップで呼び出せます。'
              : '該当する世界観用の追加項目テンプレはまだありません。「首都」「人口」「公用語」などをカテゴリごとに登録できます。'}
          </p>
        ) : (
          <div className="space-y-2">
            {visibleFieldTemplates.map((tpl, idx) => {
              const targetCat = tpl.worldCategoryId
                ? categoryMap.get(tpl.worldCategoryId)
                : undefined;
              return (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center gap-2"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-slate-800 truncate">
                        {tpl.label}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-medium">
                        {FIELD_TYPE_LABEL_MAP[tpl.type]}
                        {tpl.type === 'number' && tpl.unit
                          ? `（${tpl.unit}）`
                          : ''}
                      </span>
                      {tpl.scope === 'world' && (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-bold text-white"
                          style={{
                            backgroundColor: targetCat?.color ?? '#64748b',
                          }}
                        >
                          {targetCat ? (
                            <>
                              <WorldIcon
                                name={targetCat.iconName}
                                className="w-2.5 h-2.5"
                              />
                              <span>{targetCat.name}</span>
                            </>
                          ) : tpl.worldCategoryId ? (
                            <span>未分類</span>
                          ) : (
                            <span>共通</span>
                          )}
                        </span>
                      )}
                    </div>
                    {tpl.type === 'select' &&
                      tpl.options &&
                      tpl.options.length > 0 && (
                        <p className="text-[10px] text-slate-500 truncate">
                          選択肢：{tpl.options.join(' / ')}
                        </p>
                      )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {canReorderFieldTemplates && (
                      <>
                        <button
                          type="button"
                          onClick={() => void moveFieldTpl(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"
                          aria-label="上へ移動"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveFieldTpl(idx, 1)}
                          disabled={idx === visibleFieldTemplates.length - 1}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 disabled:opacity-30"
                          aria-label="下へ移動"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditFieldTplModal(tpl)}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600"
                      aria-label="編集"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteFieldTplId === tpl.id ? (
                      <button
                        type="button"
                        onClick={() => void deleteFieldTpl(tpl.id)}
                        className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                      >
                        確定
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFieldTplId(tpl.id)}
                        className="p-1.5 rounded-lg bg-white border border-red-200 text-red-600"
                        aria-label="削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ステータステンプレート管理 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
            <Layers className="w-4 h-4 text-indigo-600" />
            <h2>ステータステンプレート管理</h2>
          </div>
          <button
            type="button"
            onClick={openNewTemplateModal}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 px-2.5 py-1.5 text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新規</span>
          </button>
        </div>

        {templates.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-5 border border-dashed border-slate-200 rounded-xl">
            テンプレートがありません。「新規」またはキャラのステータス画面から保存できます。
          </p>
        ) : (
          <div className="space-y-2">
            {templates.map((tpl) => {
              const isDefault = defaultStatTemplateId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-800 truncate">
                          {tpl.name}
                        </span>
                        {isDefault && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold shrink-0">
                            <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                            <span>初期値</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {tpl.items.length}項目：
                        {tpl.items.map((i) => i.label).join('・')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void setDefaultStatusTemplate(
                            isDefault ? null : tpl.id
                          )
                        }
                        className={`p-2 rounded-lg border ${
                          isDefault
                            ? 'bg-amber-50 border-amber-300 text-amber-600'
                            : 'bg-white border-slate-200 text-slate-400'
                        }`}
                        aria-label={
                          isDefault
                            ? '初期値指定を解除'
                            : '新規キャラの初期値にする'
                        }
                        title={
                          isDefault
                            ? '初期値指定を解除'
                            : '新規キャラの初期値にする'
                        }
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${isDefault ? 'fill-amber-500' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditTemplateModal(tpl)}
                        className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600"
                        aria-label="編集"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteTplId === tpl.id ? (
                        <button
                          type="button"
                          onClick={() => void deleteTemplate(tpl.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold"
                        >
                          確定
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTplId(tpl.id)}
                          className="p-2 rounded-lg bg-white border border-red-200 text-red-600"
                          aria-label="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ストレージ容量と永続化 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
            <HardDrive className="w-4 h-4 text-indigo-600" />
            <h2>容量・データ保護</h2>
          </div>
          <button
            type="button"
            disabled={isCheckingStorage}
            onClick={() => void refreshStorageInfo()}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3 h-3 ${isCheckingStorage ? 'animate-spin' : ''}`}
            />
            <span>更新</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">画像データ合計</div>
            <div className="text-base font-bold text-slate-800 mt-0.5">
              {formatBytes(liveStats?.imageBytes ?? 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">
              ブラウザ使用量 / 上限
            </div>
            <div className="text-sm font-bold text-slate-800 mt-0.5">
              {storageInfo.usage !== null && storageInfo.quota !== null
                ? `${formatBytes(storageInfo.usage)} / ${formatBytes(storageInfo.quota)}`
                : '取得未対応'}
            </div>
          </div>
        </div>

        {usagePct !== null && (
          <div className="space-y-1">
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-500"
                style={{ width: `${Math.max(usagePct > 0 ? 1.5 : 0, usagePct)}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-400 text-right">
              使用率 {usagePct.toFixed(2)}%
            </p>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  storageInfo.persisted ? 'text-emerald-600' : 'text-slate-400'
                }`}
              />
              <span>
                {storageInfo.persisted === true
                  ? 'ストレージ保護：ON（永続化済）'
                  : storageInfo.persisted === false
                    ? 'ストレージ保護：通常モード'
                    : 'ストレージ保護：判定不可'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              容量不足時にブラウザがデータを自動消去するのを防ぎます。
            </p>
          </div>
          {storageInfo.persisted !== true && (
            <button
              type="button"
              onClick={() => void requestPersistentStorage()}
              className="shrink-0 rounded-xl bg-slate-800 text-white px-3 py-1.5 text-xs font-bold"
            >
              保護する
            </button>
          )}
        </div>
      </section>

      {/* ローカルデータベース件数 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
          <Database className="w-4 h-4 text-indigo-600" />
          <h2>ローカルデータベース稼働状況</h2>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'キャラ', value: counts?.characters ?? 0 },
            { label: '世界観カテゴリ', value: counts?.categories ?? 0 },
            { label: '世界観データ', value: counts?.worldEntities ?? 0 },
            { label: '関連リンク', value: counts?.links ?? 0 },
            { label: '相関図', value: counts?.diagrams ?? 0 },
            { label: '画像', value: counts?.images ?? 0 },
            { label: '追加項目テンプレ', value: counts?.fieldTemplates ?? 0 },
            { label: 'ステータステンプレ', value: counts?.statusTemplates ?? 0 },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center"
            >
              <div className="text-lg font-bold text-slate-800">
                {item.value}
              </div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 全データ初期化（危険操作） */}
      <section className="bg-white rounded-2xl border border-red-200 p-4 shadow-sm space-y-2.5">
        <div className="flex items-center gap-2 font-bold text-sm text-red-700">
          <AlertTriangle className="w-4 h-4" />
          <h2>全データの初期化</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          この端末内のキャラ・世界観・相関図・画像をすべて消去し、初期状態に戻します。操作前にZIPバックアップを取っておくことを強くおすすめします。
        </p>
        <button
          type="button"
          disabled={isWorking}
          onClick={() => {
            setResetChecked(false);
            setShowResetConfirm(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 w-full rounded-xl bg-red-50 border border-red-200 text-red-600 py-2.5 text-xs font-bold disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>全データを初期化する</span>
        </button>
      </section>

      {/* 世界観カテゴリ編集モーダル */}
      {catModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">
              {editingCategory ? 'カテゴリを編集' : '新規カテゴリ'}
            </h3>
            <button
              type="button"
              onClick={() => void saveCategory()}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
            {catError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{catError}</span>
              </div>
            )}

            {/* プレビュー */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0"
                style={{ backgroundColor: draftCatColor }}
              >
                <WorldIcon name={draftCatIcon} className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500">表示プレビュー</div>
                <div className="text-base font-bold text-slate-900 truncate">
                  {draftCatName.trim() || 'カテゴリ名'}
                </div>
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  カテゴリ名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={draftCatName}
                  onChange={(e) => setDraftCatName(e.target.value)}
                  placeholder="例: 魔法体系、種族、事件・年表"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-600">
                  アイコン
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {WORLD_ICON_OPTIONS.map((opt) => {
                    const Icon = opt.Icon;
                    const active = draftCatIcon === opt.name;
                    return (
                      <button
                        key={opt.name}
                        type="button"
                        onClick={() => setDraftCatIcon(opt.name)}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[10px] font-medium transition-colors ${
                          active
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700 font-bold'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="truncate w-full text-center">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-600">
                  テーマカラー
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {CATEGORY_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDraftCatColor(c)}
                      className={`w-8 h-8 rounded-full border-2 ${
                        draftCatColor.toLowerCase() === c.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={draftCatColor}
                    onChange={(e) => setDraftCatColor(e.target.value)}
                    className="w-9 h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 世界観カテゴリ削除＆一括移動モーダル */}
      {deletingCategory && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                「{deletingCategory.name}」を削除
              </h3>
              {deletingCategory.isSystem && (
                <p className="text-[11px] text-amber-700">
                  ※初期カテゴリですが、所属データを移動すれば安全に削除できます。
                </p>
              )}
            </div>

            {deleteCatError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteCatError}</span>
              </div>
            )}

            {deletingCatEntityCount === 0 && deletingCatTplCount === 0 ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                このカテゴリに登録されているデータや専用テンプレートはありません。そのまま削除できます。
              </p>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <ArrowRightLeft className="w-4 h-4 shrink-0" />
                    <span>削除前のデータ移動</span>
                  </div>
                  <p className="leading-relaxed">
                    {deletingCatEntityCount > 0 && (
                      <>
                        世界観データ <strong>{deletingCatEntityCount}件</strong>
                      </>
                    )}
                    {deletingCatEntityCount > 0 &&
                      deletingCatTplCount > 0 &&
                      ' と '}
                    {deletingCatTplCount > 0 && (
                      <>
                        専用テンプレ <strong>{deletingCatTplCount}件</strong>
                      </>
                    )}
                    が紐づいています。
                  </p>
                </div>

                {deletingCatTplCount > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-700">
                      専用テンプレートの扱い
                    </div>
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="tplDeleteAction"
                        checked={tplDeleteAction === 'move'}
                        onChange={() => setTplDeleteAction('move')}
                        className="accent-indigo-600"
                      />
                      <span>移動先カテゴリ専用に変更する</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="tplDeleteAction"
                        checked={tplDeleteAction === 'common'}
                        onChange={() => setTplDeleteAction('common')}
                        className="accent-indigo-600"
                      />
                      <span>全カテゴリ共通に変更する</span>
                    </label>
                  </div>
                )}

                {needsMoveTarget && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      移動先カテゴリ
                    </label>
                    <select
                      value={moveTargetCatId}
                      onChange={(e) => setMoveTargetCatId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {deleteTargetCandidates.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}（現在 {entityCountByCategory[cat.id] ?? 0}件）
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setDeletingCategory(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void executeDeleteCategory()}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
              >
                {deletingCatEntityCount > 0 ? '移動して削除' : '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 追加項目テンプレート編集モーダル */}
      {fieldTplModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFieldTplModalOpen(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">
              {editingFieldTpl ? '追加項目テンプレを編集' : '新規追加項目テンプレ'}
            </h3>
            <button
              type="button"
              onClick={() => void saveFieldTpl()}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
            {fieldTplError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{fieldTplError}</span>
              </div>
            )}

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  対象種別
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftFieldScope('character')}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      draftFieldScope === 'character'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    キャラ用
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftFieldScope('world')}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      draftFieldScope === 'world'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    世界観用
                  </button>
                </div>
              </div>

              {draftFieldScope === 'world' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    対象の世界観カテゴリ
                  </label>
                  <select
                    value={draftFieldCategoryId}
                    onChange={(e) => setDraftFieldCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">すべての世界観カテゴリ共通</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name} 専用
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  項目名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={draftFieldLabel}
                  onChange={(e) => setDraftFieldLabel(e.target.value)}
                  placeholder={
                    draftFieldScope === 'character'
                      ? '例: 一人称、口癖、種族'
                      : '例: 首都、人口、公用語'
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  入力形式
                </label>
                <select
                  value={draftFieldType}
                  onChange={(e) =>
                    changeDraftFieldType(e.target.value as CustomFieldType)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {FIELD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {draftFieldType === 'number' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    単位（任意）
                  </label>
                  <input
                    type="text"
                    value={draftFieldUnit}
                    onChange={(e) => setDraftFieldUnit(e.target.value)}
                    placeholder="例: cm、人、ゴールド"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {draftFieldType === 'select' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    選択肢（カンマ「,」または「、」区切り）
                    <span className="text-red-500"> *</span>
                  </label>
                  <input
                    type="text"
                    value={draftFieldOptionsText}
                    onChange={(e) => setDraftFieldOptionsText(e.target.value)}
                    placeholder="例: 人間, エルフ, ドワーフ"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className="pt-1 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  初期値（任意）
                </label>

                {draftFieldType === 'text' && (
                  <input
                    type="text"
                    value={
                      typeof draftFieldDefaultValue === 'string'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => setDraftFieldDefaultValue(e.target.value)}
                    placeholder="空欄可"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}

                {draftFieldType === 'textarea' && (
                  <textarea
                    rows={3}
                    value={
                      typeof draftFieldDefaultValue === 'string'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => setDraftFieldDefaultValue(e.target.value)}
                    placeholder="空欄可"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}

                {draftFieldType === 'number' && (
                  <input
                    type="number"
                    value={
                      typeof draftFieldDefaultValue === 'number'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setDraftFieldDefaultValue(null);
                        return;
                      }
                      const num = Number(raw);
                      setDraftFieldDefaultValue(
                        Number.isFinite(num) ? num : null
                      );
                    }}
                    placeholder="未設定"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}

                {draftFieldType === 'date' && (
                  <input
                    type="date"
                    value={
                      typeof draftFieldDefaultValue === 'string'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => setDraftFieldDefaultValue(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}

                {draftFieldType === 'select' && (
                  <select
                    value={
                      typeof draftFieldDefaultValue === 'string'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => setDraftFieldDefaultValue(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">（未選択）</option>
                    {draftSelectOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}

                {draftFieldType === 'boolean' && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftFieldDefaultValue === true}
                      onChange={(e) =>
                        setDraftFieldDefaultValue(e.target.checked)
                      }
                      className="w-4 h-4 accent-indigo-600"
                    />
                    <span>
                      {draftFieldDefaultValue === true ? 'はい' : 'いいえ'}
                    </span>
                  </label>
                )}

                {draftFieldType === 'url' && (
                  <input
                    type="url"
                    value={
                      typeof draftFieldDefaultValue === 'string'
                        ? draftFieldDefaultValue
                        : ''
                    }
                    onChange={(e) => setDraftFieldDefaultValue(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 復元プレビューモーダル */}
      {backupPreview && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                バックアップの確認
              </h3>
              <p className="text-[11px] text-slate-500 break-all">
                {backupPreview.fileName}（
                {formatBytes(backupPreview.fileSizeBytes)}）
              </p>
              <p className="text-[11px] text-slate-500">
                出力日時：
                {new Date(backupPreview.exportedAt).toLocaleString('ja-JP')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(backupPreview.counts).map(([key, count]) => (
                <div
                  key={key}
                  className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <span className="text-slate-600 truncate pr-1">
                    {TABLE_LABELS[key] ?? key}
                  </span>
                  <span className="font-bold text-slate-900 shrink-0">
                    {count}
                  </span>
                </div>
              ))}
            </div>

            {backupPreview.unknownTables.length > 0 && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                ※現在のバージョンに存在しないテーブル（
                {backupPreview.unknownTables.join(', ')}）はスキップされます。
              </div>
            )}

            <div className="space-y-2">
              <label className="flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer text-xs bg-slate-50 border-slate-200">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'replace'}
                  onChange={() => {
                    setRestoreMode('replace');
                    setReplaceConfirmed(false);
                  }}
                  className="mt-0.5 accent-red-600"
                />
                <span>
                  <strong className="text-slate-900 block">
                    完全復元（入れ替え）
                  </strong>
                  <span className="text-slate-500">
                    現在のデータをすべて消して、このZIPの内容に置き換えます。
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer text-xs bg-slate-50 border-slate-200">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <strong className="text-slate-900 block">
                    追加・上書き（マージ）
                  </strong>
                  <span className="text-slate-500">
                    現在のデータを残し、同じIDだけ上書き・新規IDを追加します。
                  </span>
                </span>
              </label>
            </div>

            {restoreMode === 'replace' && (
              <label className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceConfirmed}
                  onChange={(e) => setReplaceConfirmed(e.target.checked)}
                  className="w-4 h-4 accent-red-600"
                />
                <span>現在の端末内データが置き換わることを確認しました</span>
              </label>
            )}

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={closeRestoreModal}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={restoreMode === 'replace' && !replaceConfirmed}
                onClick={() => void executeRestore()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-40 ${
                  restoreMode === 'replace' ? 'bg-red-600' : 'bg-indigo-600'
                }`}
              >
                {restoreMode === 'replace' ? '完全復元する' : 'マージ復元する'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全データ初期化確認モーダル */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-red-700">
              本当に全データを初期化しますか？
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              バックアップZIPが無い場合、削除したキャラや画像は元に戻せません。
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={resetChecked}
                onChange={(e) => setResetChecked(e.target.checked)}
                className="w-4 h-4 accent-red-600"
              />
              <span>全データ削除に同意して初期化する</span>
            </label>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={!resetChecked}
                onClick={() => void handleResetAll()}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-40"
              >
                初期化する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ステータステンプレ編集モーダル */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
          <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setTemplateModalOpen(false)}
              className="flex items-center gap-1 text-slate-600 px-2 py-1.5 text-sm"
            >
              <X className="w-5 h-5" />
              <span>閉じる</span>
            </button>
            <h3 className="text-sm font-bold text-slate-800">
              {editingTemplate ? 'テンプレートを編集' : '新規テンプレート'}
            </h3>
            <button
              type="button"
              onClick={() => void saveTemplate()}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3.5 py-1.5 text-xs font-bold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
            {tplError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{tplError}</span>
              </div>
            )}

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
              <label className="block text-xs font-bold text-slate-600">
                テンプレート名
              </label>
              <input
                type="text"
                value={draftTplName}
                onChange={(e) => setDraftTplName(e.target.value)}
                placeholder="例: RPG基本6項目、魔法適性"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <h4 className="text-xs font-bold text-slate-600">項目一覧</h4>

              <div className="space-y-2.5">
                {draftTplItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={item.color || '#4f46e5'}
                        onChange={(e) =>
                          updateTplItem(item.id, { color: e.target.value })
                        }
                        className="w-7 h-7 rounded border border-slate-300 shrink-0 cursor-pointer"
                        aria-label="色"
                      />
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          updateTplItem(item.id, { label: e.target.value })
                        }
                        placeholder={`項目名 ${idx + 1}`}
                        className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveTplItem(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                          aria-label="上へ"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveTplItem(idx, 1)}
                          disabled={idx === draftTplItems.length - 1}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                          aria-label="下へ"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTplItem(item.id)}
                          className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600"
                          aria-label="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="text-[10px] text-slate-500 space-y-0.5">
                        <span>初期値</span>
                        <input
                          type="number"
                          value={item.defaultValue}
                          onChange={(e) =>
                            updateTplItem(item.id, {
                              defaultValue:
                                e.target.value === ''
                                  ? 0
                                  : Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                        />
                      </label>
                      <label className="text-[10px] text-slate-500 space-y-0.5">
                        <span>最小</span>
                        <input
                          type="number"
                          value={item.min}
                          onChange={(e) =>
                            updateTplItem(item.id, {
                              min:
                                e.target.value === ''
                                  ? 0
                                  : Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                        />
                      </label>
                      <label className="text-[10px] text-slate-500 space-y-0.5">
                        <span>最大</span>
                        <input
                          type="number"
                          value={item.max}
                          onChange={(e) =>
                            updateTplItem(item.id, {
                              max:
                                e.target.value === ''
                                  ? 100
                                  : Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addTplItem}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-700 font-medium text-sm py-2.5"
              >
                <Plus className="w-4 h-4" />
                <span>項目を追加</span>
              </button>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
