import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Pin, X } from 'lucide-react';
import { db } from '../db';
import BlobImage from './BlobImage';

type SortMode = 'updatedDesc' | 'nameAsc' | 'createdDesc';

interface CharacterListProps {
  onSelectCharacter: (id: string) => void;
  onAddCharacter: () => void;
}

export default function CharacterList({
  onSelectCharacter,
  onAddCharacter,
}: CharacterListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('updatedDesc');

  const characters = useLiveQuery(() => db.characters.toArray(), []);

  const allTags = useMemo(() => {
    if (!characters) return [];
    const set = new Set<string>();
    for (const c of characters) {
      for (const t of c.tags) {
        if (t.trim()) set.add(t);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [characters]);

  const activeTag =
    selectedTag && allTags.includes(selectedTag) ? selectedTag : null;

  const filteredCharacters = useMemo(() => {
    if (!characters) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = characters.filter((c) => {
      if (activeTag && !c.tags.includes(activeTag)) return false;
      if (!q) return true;
      const targets = [
        c.basic.name,
        c.basic.ruby,
        c.basic.title,
        c.basic.summary,
        ...c.tags,
      ];
      return targets.some((t) => t.toLowerCase().includes(q));
    });

    return [...filtered].sort((a, b) => {
      if (a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      if (sortMode === 'nameAsc') {
        const keyA = a.basic.ruby || a.basic.name;
        const keyB = b.basic.ruby || b.basic.name;
        return keyA.localeCompare(keyB, 'ja');
      }
      if (sortMode === 'createdDesc') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [characters, searchQuery, activeTag, sortMode]);

  const totalCount = characters?.length ?? 0;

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
              placeholder="名前・ふりがな・肩書き・タグで検索"
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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

        {allTags.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                activeTag === null
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              すべて ({totalCount})
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setSelectedTag(activeTag === tag ? null : tag)
                }
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  activeTag === tag
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {characters === undefined ? (
        <p className="text-sm text-slate-500 text-center py-10">
          読み込み中...
        </p>
      ) : totalCount === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-12 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700">
            まだキャラクターが登録されていません
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            右下の「＋」ボタンから、1人目のキャラクターを追加しましょう。
          </p>
          <button
            type="button"
            onClick={onAddCharacter}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white font-medium text-sm px-4 py-2.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>キャラを追加</span>
          </button>
        </div>
      ) : filteredCharacters.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-10 text-center space-y-2">
          <p className="text-sm text-slate-600">
            条件に一致するキャラクターが見つかりません。
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedTag(null);
            }}
            className="text-xs text-indigo-600 font-medium"
          >
            絞り込みを解除
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {filteredCharacters.map((char) => {
            const initial = char.basic.name.trim().charAt(0) || '?';
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => onSelectCharacter(char.id)}
                className="group text-left bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:border-indigo-300 active:scale-[0.99] transition-all flex flex-col"
              >
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: char.themeColor || '#4f46e5' }}
                />
                <div className="relative aspect-square w-full bg-slate-100 overflow-hidden">
                  <BlobImage
                    imageId={char.avatarImageId}
                    useThumbnail
                    alt={char.basic.name}
                    className="w-full h-full object-cover"
                    fallback={
                      <div
                        className="w-full h-full flex items-center justify-center text-4xl font-bold text-white/90 select-none"
                        style={{
                          background: `linear-gradient(135deg, ${char.themeColor || '#4f46e5'}, #1e293b)`,
                        }}
                      >
                        {initial}
                      </div>
                    }
                  />
                  {char.isPinned && (
                    <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/90 shadow flex items-center justify-center text-indigo-600">
                      <Pin className="w-3.5 h-3.5 fill-indigo-600" />
                    </span>
                  )}
                </div>

                <div className="p-2.5 space-y-1 flex-1 flex flex-col">
                  <div className="font-bold text-sm text-slate-900 truncate">
                    {char.basic.name}
                  </div>
                  {char.basic.title && (
                    <div className="text-[11px] text-slate-500 truncate">
                      {char.basic.title}
                    </div>
                  )}
                  {char.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 mt-auto">
                      {char.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 truncate max-w-full"
                        >
                          #{tag}
                        </span>
                      ))}
                      {char.tags.length > 2 && (
                        <span className="text-[10px] px-1 py-0.5 text-slate-400">
                          +{char.tags.length - 2}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onAddCharacter}
        className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-20 w-14 h-14 rounded-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all"
        aria-label="キャラクターを追加"
      >
        <Plus className="w-7 h-7" />
      </button>
    </div>
  );
}
