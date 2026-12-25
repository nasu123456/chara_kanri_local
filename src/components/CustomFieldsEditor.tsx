import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, ChevronUp, ChevronDown, ListPlus, Check } from 'lucide-react';
import { db } from '../db';
import type {
  CustomField,
  CustomFieldType,
  EntityKind,
  FieldTemplate,
} from '../types/schema';
import { createId } from '../utils/id';

const FIELD_TYPE_OPTIONS: Array<{ value: CustomFieldType; label: string }> = [
  { value: 'text', label: '1行テキスト' },
  { value: 'textarea', label: '長文テキスト' },
  { value: 'number', label: '数値' },
  { value: 'date', label: '日付' },
  { value: 'select', label: '選択肢' },
  { value: 'boolean', label: 'はい / いいえ' },
  { value: 'url', label: 'URL' },
];

function buildFieldFromTemplate(
  tpl: FieldTemplate,
  sortOrder: number
): CustomField {
  let value: CustomField['value'] = tpl.defaultValue;
  if (value === undefined || value === null) {
    if (tpl.type === 'boolean') value = false;
    else if (tpl.type === 'number') value = null;
    else value = '';
  }
  return {
    id: createId(),
    templateId: tpl.id,
    label: tpl.label,
    type: tpl.type,
    value,
    options: tpl.options ? [...tpl.options] : undefined,
    unit: tpl.unit,
    sortOrder,
  };
}

interface SelectOptionsInputProps {
  options: string[];
  onChange: (nextOptions: string[]) => void;
}

function SelectOptionsInput({ options, onChange }: SelectOptionsInputProps) {
  const [rawText, setRawText] = useState(options.join(', '));

  const handleChange = (value: string) => {
    setRawText(value);
    const parsed = value
      .split(/[,、]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    onChange(parsed);
  };

  return (
    <div className="space-y-1">
      <label className="text-[11px] text-slate-500">
        選択肢（カンマ「,」または「、」区切り）
      </label>
      <input
        type="text"
        value={rawText}
        onChange={(e) => handleChange(e.target.value)}
        placeholder="例: 人間, エルフ, ドワーフ"
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
      />
    </div>
  );
}

interface CustomFieldsEditorProps {
  fields: CustomField[];
  onChange: (fields: CustomField[]) => void;
  templateScope?: EntityKind;
  worldCategoryId?: string | null;
}

export default function CustomFieldsEditor({
  fields,
  onChange,
  templateScope,
  worldCategoryId = null,
}: CustomFieldsEditorProps) {
  const templates =
    useLiveQuery(async () => {
      if (!templateScope) return [] as FieldTemplate[];
      const list = await db.fieldTemplates
        .where('scope')
        .equals(templateScope)
        .sortBy('sortOrder');
      if (templateScope === 'world') {
        return list.filter(
          (t) =>
            t.worldCategoryId === null ||
            (worldCategoryId !== null && t.worldCategoryId === worldCategoryId)
        );
      }
      return list;
    }, [templateScope, worldCategoryId]) ?? [];

  const usedTemplateIds = new Set(
    fields.map((f) => f.templateId).filter((id): id is string => Boolean(id))
  );
  const unusedTemplates = templates.filter((t) => !usedTemplateIds.has(t.id));

  const addField = () => {
    const next: CustomField = {
      id: createId(),
      templateId: null,
      label: '',
      type: 'text',
      value: '',
      sortOrder: fields.length,
    };
    onChange([...fields, next]);
  };

  const addFromTemplate = (tpl: FieldTemplate) => {
    if (usedTemplateIds.has(tpl.id)) return;
    onChange([...fields, buildFieldFromTemplate(tpl, fields.length)]);
  };

  const addAllUnusedTemplates = () => {
    if (unusedTemplates.length === 0) return;
    const additions = unusedTemplates.map((tpl, idx) =>
      buildFieldFromTemplate(tpl, fields.length + idx)
    );
    onChange([...fields, ...additions]);
  };

  const updateField = (id: string, patch: Partial<CustomField>) => {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const changeType = (field: CustomField, nextType: CustomFieldType) => {
    if (nextType === 'boolean') {
      updateField(field.id, { type: nextType, value: false });
      return;
    }
    if (nextType === 'number') {
      updateField(field.id, {
        type: nextType,
        value: null,
        unit: field.unit ?? '',
      });
      return;
    }
    if (nextType === 'select') {
      const nextOptions =
        field.options && field.options.length > 0
          ? field.options
          : ['選択肢1', '選択肢2'];
      updateField(field.id, {
        type: nextType,
        options: nextOptions,
        value: nextOptions[0] ?? '',
      });
      return;
    }
    updateField(field.id, { type: nextType, value: '' });
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= fields.length) return;
    const next = [...fields];
    const current = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = current;
    onChange(next.map((f, i) => ({ ...f, sortOrder: i })));
  };

  const removeField = (id: string) => {
    onChange(
      fields
        .filter((f) => f.id !== id)
        .map((f, i) => ({ ...f, sortOrder: i }))
    );
  };

  return (
    <div className="space-y-3">
      {templateScope && templates.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-800">
              <ListPlus className="w-3.5 h-3.5" />
              <span>テンプレートから追加</span>
            </span>
            {unusedTemplates.length > 0 && (
              <button
                type="button"
                onClick={addAllUnusedTemplates}
                className="text-[11px] font-bold bg-indigo-600 text-white px-2.5 py-1 rounded-lg"
              >
                未追加をまとめて追加 ({unusedTemplates.length})
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tpl) => {
              const added = usedTemplateIds.has(tpl.id);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={added}
                  onClick={() => addFromTemplate(tpl)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    added
                      ? 'bg-white/60 border-slate-200 text-slate-400 cursor-default'
                      : 'bg-white border-indigo-300 text-indigo-700 hover:bg-indigo-100'
                  }`}
                >
                  {added ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Plus className="w-3 h-3" />
                  )}
                  <span>{tpl.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {fields.length === 0 ? (
        <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl px-3 py-4 text-center">
          まだ追加項目はありません。「項目を追加」から一人称・口癖・能力などを自由に追加できます。
        </p>
      ) : (
        <div className="space-y-3">
          {fields.map((field, index) => (
            <div
              key={field.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-500">
                    項目 {index + 1}
                  </span>
                  {field.templateId && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">
                      テンプレ
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveField(index, -1)}
                    disabled={index === 0}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                    aria-label="上へ移動"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveField(index, 1)}
                    disabled={index === fields.length - 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30"
                    aria-label="下へ移動"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeField(field.id)}
                    className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600"
                    aria-label="項目を削除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={field.label}
                  onChange={(e) =>
                    updateField(field.id, { label: e.target.value })
                  }
                  placeholder="項目名（例: 一人称、種族）"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <select
                  value={field.type}
                  onChange={(e) =>
                    changeType(field, e.target.value as CustomFieldType)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {FIELD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      形式: {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {field.type === 'text' && (
                <input
                  type="text"
                  value={typeof field.value === 'string' ? field.value : ''}
                  onChange={(e) =>
                    updateField(field.id, { value: e.target.value })
                  }
                  placeholder="内容を入力"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              )}

              {field.type === 'textarea' && (
                <textarea
                  rows={3}
                  value={typeof field.value === 'string' ? field.value : ''}
                  onChange={(e) =>
                    updateField(field.id, { value: e.target.value })
                  }
                  placeholder="長文の内容を入力"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              )}

              {field.type === 'number' && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={typeof field.value === 'number' ? field.value : ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        updateField(field.id, { value: null });
                        return;
                      }
                      const parsed = Number(raw);
                      updateField(field.id, {
                        value: Number.isFinite(parsed) ? parsed : null,
                      });
                    }}
                    placeholder="数値"
                    className="col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={field.unit ?? ''}
                    onChange={(e) =>
                      updateField(field.id, { unit: e.target.value })
                    }
                    placeholder="単位(cm等)"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              {field.type === 'date' && (
                <input
                  type="date"
                  value={typeof field.value === 'string' ? field.value : ''}
                  onChange={(e) =>
                    updateField(field.id, { value: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              )}

              {field.type === 'select' && (
                <div className="space-y-2">
                  <SelectOptionsInput
                    options={field.options ?? []}
                    onChange={(nextOptions) => {
                      const currentVal =
                        typeof field.value === 'string' ? field.value : '';
                      const nextVal = nextOptions.includes(currentVal)
                        ? currentVal
                        : (nextOptions[0] ?? '');
                      updateField(field.id, {
                        options: nextOptions,
                        value: nextVal,
                      });
                    }}
                  />
                  <select
                    value={typeof field.value === 'string' ? field.value : ''}
                    onChange={(e) =>
                      updateField(field.id, { value: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">（未選択）</option>
                    {(field.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {field.type === 'boolean' && (
                <label className="flex items-center gap-2 text-sm text-slate-700 bg-white border border-slate-300 rounded-xl px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={field.value === true}
                    onChange={(e) =>
                      updateField(field.id, { value: e.target.checked })
                    }
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span>{field.value === true ? 'はい' : 'いいえ'}</span>
                </label>
              )}

              {field.type === 'url' && (
                <input
                  type="url"
                  value={typeof field.value === 'string' ? field.value : ''}
                  onChange={(e) =>
                    updateField(field.id, { value: e.target.value })
                  }
                  placeholder="https://example.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              )}
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={addField}
        className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium text-sm py-2.5 transition-colors"
      >
        <Plus className="w-4 h-4" />
        <span>項目を追加</span>
      </button>
    </div>
  );
}
