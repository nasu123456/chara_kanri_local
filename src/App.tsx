import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Users, Globe, Share2, Settings, AlertCircle } from 'lucide-react';
import { db, ensureInitialData } from './db';
import type { Character, EntityKind, WorldEntity } from './types/schema';
import CharacterList from './components/CharacterList';
import CharacterDetail from './components/CharacterDetail';
import CharacterFormModal from './components/CharacterFormModal';
import WorldList from './components/WorldList';
import WorldDetail from './components/WorldDetail';
import WorldFormModal from './components/WorldFormModal';
import DiagramEditor from './components/DiagramEditor';
import SettingsSection from './components/SettingsSection';

type TabKey = 'characters' | 'world' | 'diagram' | 'settings';

interface SelectedEntity {
  type: EntityKind;
  id: string;
}

function suggestChildCategoryId(parentCategoryId: string): string {
  if (parentCategoryId === 'cat-country') return 'cat-region';
  if (parentCategoryId === 'cat-region') return 'cat-city';
  return parentCategoryId;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('characters');
  const [navStack, setNavStack] = useState<SelectedEntity[]>([]);
  const [selectedDiagramId, setSelectedDiagramId] = useState<string | null>(
    null
  );

  const [characterFormState, setCharacterFormState] = useState<{
    open: boolean;
    editing?: Character;
  }>({ open: false });

  const [worldFormState, setWorldFormState] = useState<{
    open: boolean;
    editing?: WorldEntity;
    defaultCategoryId?: string;
    defaultParentId?: string | null;
  }>({ open: false });

  const [initStatus, setInitStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [initError, setInitError] = useState<string>('');

  useEffect(() => {
    let active = true;
    ensureInitialData()
      .then(() => {
        if (active) setInitStatus('ready');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setInitStatus('error');
        setInitError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const counts = useLiveQuery(async () => {
    const [characters, worldEntities, diagrams] = await Promise.all([
      db.characters.count(),
      db.worldEntities.count(),
      db.diagrams.count(),
    ]);
    return { characters, worldEntities, diagrams };
  }, []);

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Users }> = [
    { key: 'characters', label: 'キャラ', icon: Users },
    { key: 'world', label: '世界観', icon: Globe },
    { key: 'diagram', label: '相関図', icon: Share2 },
    { key: 'settings', label: '設定', icon: Settings },
  ];

  const currentDetail =
    navStack.length > 0 ? navStack[navStack.length - 1] : null;
  const isDiagramScreen = activeTab === 'diagram' && currentDetail === null;

  const navigateToEntity = (type: EntityKind, id: string) => {
    setNavStack((prev) => {
      const top = prev[prev.length - 1];
      if (top && top.type === type && top.id === id) return prev;
      return [...prev, { type, id }];
    });
  };

  const goBack = () => {
    setNavStack((prev) => prev.slice(0, -1));
  };

  const handleEntityDeleted = (type: EntityKind, id: string) => {
    setNavStack((prev) =>
      prev.filter((item) => !(item.type === type && item.id === id))
    );
  };

  return (
    <div
      className={`flex flex-col bg-slate-50 text-slate-900 ${
        isDiagramScreen ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      {currentDetail ? (
        currentDetail.type === 'character' ? (
          <CharacterDetail
            key={`char-${currentDetail.id}`}
            characterId={currentDetail.id}
            onBack={goBack}
            onEdit={(character) =>
              setCharacterFormState({ open: true, editing: character })
            }
            onDeleted={() =>
              handleEntityDeleted('character', currentDetail.id)
            }
            onNavigateToEntity={navigateToEntity}
          />
        ) : (
          <WorldDetail
            key={`world-${currentDetail.id}`}
            entityId={currentDetail.id}
            onBack={goBack}
            onEdit={(entity) =>
              setWorldFormState({ open: true, editing: entity })
            }
            onDeleted={() => handleEntityDeleted('world', currentDetail.id)}
            onNavigateToEntity={navigateToEntity}
            onAddChild={(parentEntity) =>
              setWorldFormState({
                open: true,
                defaultCategoryId: suggestChildCategoryId(
                  parentEntity.categoryId
                ),
                defaultParentId: parentEntity.id,
              })
            }
          />
        )
      ) : (
        <>
          <header className="shrink-0 sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
                C
              </div>
              <div>
                <h1 className="text-base font-bold leading-tight">
                  創作キャラ管理
                </h1>
                <p className="text-[11px] text-slate-500">
                  {activeTab === 'characters'
                    ? `登録 ${counts?.characters ?? 0} 人`
                    : activeTab === 'world'
                      ? `設定 ${counts?.worldEntities ?? 0} 件`
                      : activeTab === 'diagram'
                        ? `相関図 ${counts?.diagrams ?? 0} 枚`
                        : 'オフライン専用ローカルDB'}
                </p>
              </div>
            </div>
            <span className="text-xs px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium">
              {tabs.find((t) => t.key === activeTab)?.label}
            </span>
          </header>

          {isDiagramScreen ? (
            initStatus === 'ready' ? (
              <DiagramEditor
                selectedDiagramId={selectedDiagramId}
                onSelectDiagramId={setSelectedDiagramId}
                onNavigateToEntity={navigateToEntity}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                データベースを初期化しています...
              </div>
            )
          ) : (
            <main className="flex-1 overflow-y-auto px-4 py-4 pb-24 max-w-2xl w-full mx-auto space-y-4">
              {initStatus === 'error' && (
                <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>エラー: {initError}</span>
                </div>
              )}

              {activeTab === 'characters' ? (
                initStatus === 'ready' ? (
                  <CharacterList
                    onSelectCharacter={(id) =>
                      navigateToEntity('character', id)
                    }
                    onAddCharacter={() => setCharacterFormState({ open: true })}
                  />
                ) : (
                  <p className="text-sm text-slate-500 text-center py-10">
                    データベースを初期化しています...
                  </p>
                )
              ) : activeTab === 'world' ? (
                initStatus === 'ready' ? (
                  <WorldList
                    onSelectEntity={(id) => navigateToEntity('world', id)}
                    onAddEntity={(defaultCategoryId) =>
                      setWorldFormState({ open: true, defaultCategoryId })
                    }
                  />
                ) : (
                  <p className="text-sm text-slate-500 text-center py-10">
                    データベースを初期化しています...
                  </p>
                )
              ) : initStatus === 'ready' ? (
                <SettingsSection
                  onDataChanged={() => {
                    setSelectedDiagramId(null);
                    setNavStack([]);
                  }}
                />
              ) : (
                <p className="text-sm text-slate-500 text-center py-10">
                  データベースを初期化しています...
                </p>
              )}
            </main>
          )}

          <nav
            className={`${
              isDiagramScreen ? 'shrink-0' : 'fixed bottom-0 inset-x-0'
            } z-20 bg-white border-t border-slate-200 pb-safe`}
          >
            <div className="max-w-2xl mx-auto grid grid-cols-4">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.key);
                      setNavStack([]);
                    }}
                    className={`flex flex-col items-center justify-center py-2.5 gap-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'text-indigo-600'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}

      {characterFormState.open && (
        <CharacterFormModal
          key={characterFormState.editing?.id ?? 'new-char'}
          character={characterFormState.editing}
          onClose={() => setCharacterFormState({ open: false })}
          onSaved={(savedId) => {
            const wasEditing = characterFormState.editing !== undefined;
            setCharacterFormState({ open: false });
            if (!wasEditing) {
              navigateToEntity('character', savedId);
            }
          }}
        />
      )}

      {worldFormState.open && (
        <WorldFormModal
          key={
            worldFormState.editing?.id ??
            `new-world-${worldFormState.defaultParentId ?? 'root'}`
          }
          entity={worldFormState.editing}
          defaultCategoryId={worldFormState.defaultCategoryId}
          defaultParentId={worldFormState.defaultParentId}
          onClose={() => setWorldFormState({ open: false })}
          onSaved={(savedId) => {
            const wasEditing = worldFormState.editing !== undefined;
            setWorldFormState({ open: false });
            if (!wasEditing) {
              navigateToEntity('world', savedId);
            }
          }}
        />
      )}
    </div>
  );
}
