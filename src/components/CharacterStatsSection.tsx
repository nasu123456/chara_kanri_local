import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Chart as ChartJS,
  RadialLinearScale,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js';
import { Radar, Bar } from 'react-chartjs-2';
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Pencil,
  Save,
  X,
  BarChart3,
  Radar as RadarIcon,
  BookmarkPlus,
  Layers,
  Check,
  AlertCircle,
} from 'lucide-react';
import { db } from '../db';
import type { Character, StatEntry, StatusTemplate } from '../types/schema';
import { createId, nowIso } from '../utils/id';

ChartJS.register(
  RadialLinearScale,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip
);

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(79, 70, 229, ${alpha})`;
}

interface CharacterStatsSectionProps {
  character: Character;
}

export default function CharacterStatsSection({
  character,
}: CharacterStatsSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftStats, setDraftStats] = useState<StatEntry[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [newTemplateName, setNewTemplateName] = useState('');
  const [showSaveTemplateBox, setShowSaveTemplateBox] = useState(false);
  const [templateNotice, setTemplateNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const templates =
    useLiveQuery(() => db.statusTemplates.orderBy('name').toArray(), []) ?? [];

  const activeStats = isEditing ? draftStats : character.stats;
  const accentColor = character.themeColor || '#4f46e5';

  // 全項目の min/max が一致している場合は生値、バラバラな場合は 0〜100% 正規化で描画
  const scaleMeta = useMemo(() => {
    if (activeStats.length === 0) {
      return { uniform: true, min: 0, max: 100 };
    }
    const firstMin = activeStats[0].min;
    const firstMax = activeStats[0].max;
    const uniform = activeStats.every(
      (s) => s.min === firstMin && s.max === firstMax && s.max > s.min
    );
    return {
      uniform,
      min: firstMin,
      max: firstMax > firstMin ? firstMax : firstMin + 100,
    };
  }, [activeStats]);

  const chartValues = useMemo(() => {
    return activeStats.map((stat) => {
      if (scaleMeta.uniform) return stat.value;
      const range = stat.max - stat.min;
      if (range <= 0) return 0;
      const ratio = ((stat.value - stat.min) / range) * 100;
      return Math.max(0, Math.min(100, Number(ratio.toFixed(1))));
    });
  }, [activeStats, scaleMeta.uniform]);

  const labels = useMemo(
    () => activeStats.map((s) => s.label.trim() || '未設定'),
    [activeStats]
  );

  const radarData = useMemo<ChartData<'radar'>>(
    () => ({
      labels,
      datasets: [
        {
          label: character.basic.name,
          data: chartValues,
          backgroundColor: hexToRgba(accentColor, 0.22),
          borderColor: accentColor,
          borderWidth: 2.5,
          pointBackgroundColor: accentColor,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          pointRadius: 4,
          pointHoverRadius: 6,
        },
      ],
    }),
    [labels, character.basic.name, chartValues, accentColor]
  );

  const radarOptions = useMemo<ChartOptions<'radar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: true,
      animation: { duration: isEditing ? 0 : 250 },
      scales: {
        r: {
          min: scaleMeta.uniform ? scaleMeta.min : 0,
          max: scaleMeta.uniform ? scaleMeta.max : 100,
          ticks: {
            stepSize: scaleMeta.uniform
              ? (scaleMeta.max - scaleMeta.min) / 5
              : 20,
            backdropColor: 'transparent',
            color: '#94a3b8',
            font: { size: 10 },
            callback: (val) => (scaleMeta.uniform ? String(val) : `${val}%`),
          },
          grid: { color: '#e2e8f0' },
          angleLines: { color: '#e2e8f0' },
          pointLabels: {
            color: '#334155',
            font: { size: 12, weight: 'bold' },
          },
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const stat = activeStats[ctx.dataIndex];
              if (!stat) return '';
              return `${stat.label || '項目'}: ${stat.value} / ${stat.max}`;
            },
          },
        },
      },
    }),
    [isEditing, scaleMeta, activeStats]
  );

  const barData = useMemo<ChartData<'bar'>>(
    () => ({
      labels,
      datasets: [
        {
          label: character.basic.name,
          data: chartValues,
          backgroundColor: activeStats.map((s) =>
            hexToRgba(s.color || accentColor, 0.85)
          ),
          borderRadius: 6,
          borderSkipped: false,
        },
      ],
    }),
    [labels, character.basic.name, chartValues, activeStats, accentColor]
  );

  const barOptions = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: true,
      animation: { duration: isEditing ? 0 : 250 },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#334155', font: { size: 11, weight: 'bold' } },
        },
        y: {
          min: scaleMeta.uniform ? scaleMeta.min : 0,
          max: scaleMeta.uniform ? scaleMeta.max : 100,
          grid: { color: '#e2e8f0' },
          ticks: {
            color: '#94a3b8',
            font: { size: 10 },
            callback: (val) => (scaleMeta.uniform ? String(val) : `${val}%`),
          },
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const stat = activeStats[ctx.dataIndex];
              if (!stat) return '';
              return `${stat.label || '項目'}: ${stat.value} / ${stat.max}`;
            },
          },
        },
      },
    }),
    [isEditing, scaleMeta, activeStats]
  );

  const switchChartType = async (nextType: 'radar' | 'bar') => {
    await db.characters.update(character.id, {
      statChartType: nextType,
      updatedAt: nowIso(),
    });
  };

  const startEditing = () => {
    setDraftStats(character.stats.map((s) => ({ ...s })));
    setSelectedTemplateId(character.statTemplateId ?? '');
    setErrorMsg('');
    setTemplateNotice('');
    setShowSaveTemplateBox(false);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setErrorMsg('');
    setTemplateNotice('');
    setShowSaveTemplateBox(false);
  };

  const updateDraft = (id: string, patch: Partial<StatEntry>) => {
    setDraftStats((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const addDraftStat = () => {
    const baseMin = draftStats[0]?.min ?? 0;
    const baseMax = draftStats[0]?.max ?? 100;
    const next: StatEntry = {
      id: createId(),
      label: '',
      value: Math.round((baseMin + baseMax) / 2),
      min: baseMin,
      max: baseMax,
      color: accentColor,
      sortOrder: draftStats.length,
    };
    setDraftStats((prev) => [...prev, next]);
  };

  const moveDraftStat = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftStats.length) return;
    setDraftStats((prev) => {
      const next = [...prev];
      const current = next[index];
      next[index] = next[target];
      next[target] = current;
      return next.map((item, idx) => ({ ...item, sortOrder: idx }));
    });
  };

  const removeDraftStat = (id: string) => {
    setDraftStats((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, idx) => ({ ...item, sortOrder: idx }))
    );
  };

  const applyTemplate = () => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (!tpl) return;
    const nextStats: StatEntry[] = tpl.items.map((item, idx) => ({
      id: createId(),
      label: item.label,
      value: item.defaultValue,
      min: item.min,
      max: item.max,
      color: item.color ?? accentColor,
      sortOrder: idx,
    }));
    setDraftStats(nextStats);
    setTemplateNotice(`テンプレート「${tpl.name}」を反映しました。`);
    window.setTimeout(() => setTemplateNotice(''), 2500);
  };

  const saveAsNewTemplate = async () => {
    const trimmed = newTemplateName.trim();
    if (!trimmed) {
      setErrorMsg('テンプレート名を入力してください。');
      return;
    }
    if (draftStats.length === 0) {
      setErrorMsg('1つ以上のステータス項目を追加してください。');
      return;
    }
    const now = nowIso();
    const tplId = createId();
    const newTpl: StatusTemplate = {
      id: tplId,
      name: trimmed,
      items: draftStats.map((s) => ({
        id: createId(),
        label: s.label.trim() || '項目',
        defaultValue: s.value,
        min: s.min,
        max: s.max > s.min ? s.max : s.min + 1,
        color: s.color,
      })),
      createdAt: now,
      updatedAt: now,
    };
    await db.statusTemplates.add(newTpl);
    setSelectedTemplateId(tplId);
    setNewTemplateName('');
    setShowSaveTemplateBox(false);
    setErrorMsg('');
    setTemplateNotice(`「${trimmed}」をテンプレート保存しました。`);
    window.setTimeout(() => setTemplateNotice(''), 2500);
  };

  const handleSaveStats = async () => {
    for (const s of draftStats) {
      if (!Number.isFinite(s.value) || !Number.isFinite(s.min) || !Number.isFinite(s.max)) {
        setErrorMsg('数値・最小・最大には有効な数を入力してください。');
        return;
      }
      if (s.max <= s.min) {
        setErrorMsg(
          `「${s.label.trim() || '項目'}」の最大値は最小値より大きくしてください。`
        );
        return;
      }
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      const cleaned: StatEntry[] = draftStats.map((s, idx) => ({
        ...s,
        label: s.label.trim() || `項目${idx + 1}`,
        sortOrder: idx,
      }));
      await db.characters.update(character.id, {
        stats: cleaned,
        updatedAt: nowIso(),
      });
      setIsEditing(false);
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

  return (
    <div className="space-y-4">
      {/* グラフカード */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => switchChartType('radar')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                character.statChartType === 'radar'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <RadarIcon className="w-3.5 h-3.5" />
              <span>レーダー</span>
            </button>
            <button
              type="button"
              onClick={() => switchChartType('bar')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                character.statChartType === 'bar'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>棒グラフ</span>
            </button>
          </div>

          {!isEditing ? (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3 py-1.5 text-xs font-medium shadow-sm"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>数値・項目を編集</span>
            </button>
          ) : (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={cancelEditing}
                disabled={isSaving}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white text-slate-600 px-2.5 py-1.5 text-xs font-medium"
              >
                <X className="w-3.5 h-3.5" />
                <span>中止</span>
              </button>
              <button
                type="button"
                onClick={handleSaveStats}
                disabled={isSaving}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3 py-1.5 text-xs font-medium shadow-sm disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? '保存中...' : '保存'}</span>
              </button>
            </div>
          )}
        </div>

        {activeStats.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center space-y-2">
            <p className="text-xs text-slate-500">
              ステータス項目がまだありません。「数値・項目を編集」から追加するか、テンプレートを適用できます。
            </p>
          </div>
        ) : (
          <div className="max-w-sm mx-auto w-full pt-1">
            {character.statChartType === 'radar' ? (
              <>
                <Radar data={radarData} options={radarOptions} />
                {activeStats.length < 3 && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2 text-center">
                    レーダーチャートは3項目以上あると多角形で表示されます。
                  </p>
                )}
              </>
            ) : (
              <Bar data={barData} options={barOptions} />
            )}
            {!scaleMeta.uniform && (
              <p className="text-[10px] text-slate-400 text-center mt-1">
                ※項目ごとに最大値が異なるため、割合（%）で描画しています
              </p>
            )}
          </div>
        )}
      </section>

      {/* 編集パネル */}
      {isEditing ? (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          {errorMsg && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {templateNotice && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{templateNotice}</span>
            </div>
          )}

          {/* テンプレート適用・保存 */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>テンプレート</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSaveTemplateBox((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>現在の構成を保存</span>
              </button>
            </div>

            <div className="flex gap-2">
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700"
              >
                <option value="">テンプレートを選択...</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}（{tpl.items.length}項目）
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={applyTemplate}
                disabled={!selectedTemplateId}
                className="shrink-0 rounded-xl bg-slate-800 disabled:opacity-40 text-white px-3 py-2 text-xs font-medium"
              >
                読込
              </button>
            </div>

            {showSaveTemplateBox && (
              <div className="flex gap-2 pt-1 border-t border-slate-200">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="例: 魔法学園5項目"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={saveAsNewTemplate}
                  className="shrink-0 rounded-xl bg-indigo-600 text-white px-3 py-1.5 text-xs font-medium"
                >
                  保存
                </button>
              </div>
            )}
          </div>

          {/* 各ステータス項目 */}
          <div className="space-y-2.5">
            {draftStats.map((stat, index) => (
              <div
                key={stat.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      type="color"
                      value={stat.color || accentColor}
                      onChange={(e) =>
                        updateDraft(stat.id, { color: e.target.value })
                      }
                      className="w-7 h-7 rounded border border-slate-300 cursor-pointer shrink-0"
                      aria-label="バーの色"
                    />
                    <input
                      type="text"
                      value={stat.label}
                      onChange={(e) =>
                        updateDraft(stat.id, { label: e.target.value })
                      }
                      placeholder={`項目名 ${index + 1}`}
                      className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveDraftStat(index, -1)}
                      disabled={index === 0}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                      aria-label="上へ移動"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDraftStat(index, 1)}
                      disabled={index === draftStats.length - 1}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                      aria-label="下へ移動"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraftStat(stat.id)}
                      className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600"
                      aria-label="削除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={stat.min}
                    max={Math.max(stat.min + 1, stat.max)}
                    value={Math.max(
                      stat.min,
                      Math.min(Math.max(stat.min + 1, stat.max), stat.value)
                    )}
                    onChange={(e) =>
                      updateDraft(stat.id, { value: Number(e.target.value) })
                    }
                    className="flex-1 accent-indigo-600"
                  />
                  <span className="text-xs font-bold text-slate-700 w-10 text-right">
                    {stat.value}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] text-slate-500 space-y-0.5">
                    <span>値</span>
                    <input
                      type="number"
                      value={stat.value}
                      onChange={(e) =>
                        updateDraft(stat.id, {
                          value:
                            e.target.value === '' ? 0 : Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                    />
                  </label>
                  <label className="text-[10px] text-slate-500 space-y-0.5">
                    <span>最小</span>
                    <input
                      type="number"
                      value={stat.min}
                      onChange={(e) =>
                        updateDraft(stat.id, {
                          min:
                            e.target.value === '' ? 0 : Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                    />
                  </label>
                  <label className="text-[10px] text-slate-500 space-y-0.5">
                    <span>最大</span>
                    <input
                      type="number"
                      value={stat.max}
                      onChange={(e) =>
                        updateDraft(stat.id, {
                          max:
                            e.target.value === '' ? 100 : Number(e.target.value),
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
            onClick={addDraftStat}
            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-700 font-medium text-sm py-2.5"
          >
            <Plus className="w-4 h-4" />
            <span>ステータス項目を追加</span>
          </button>
        </section>
      ) : (
        /* 閲覧時の数値バー一覧 */
        character.stats.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
            <h3 className="text-xs font-bold text-slate-500">数値一覧</h3>
            <div className="space-y-2.5">
              {character.stats.map((stat) => {
                const range = stat.max - stat.min;
                const ratio =
                  range > 0
                    ? Math.max(
                        0,
                        Math.min(100, ((stat.value - stat.min) / range) * 100)
                      )
                    : 0;
                return (
                  <div key={stat.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-slate-700">
                        {stat.label}
                      </span>
                      <span className="text-slate-500">
                        {stat.value} / {stat.max}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${ratio}%`,
                          backgroundColor: stat.color || accentColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )
      )}
    </div>
  );
}
