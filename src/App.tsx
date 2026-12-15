import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Feather,
  Globe,
  Layers,
  LogOut,
  Moon,
  Pin,
  Plus,
  Search,
  Sun,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import { api } from './lib/api';
import { sound } from './lib/sound';
import { CATEGORY_META } from './lib/constants';
import type { Category, Entry, User, UserStats } from './types';
import { AuthScreen } from './components/AuthScreen';
import { PinnedSwipeDeck } from './components/PinnedSwipeDeck';
import { EntryCard } from './components/EntryCard';
import { ComposerModal } from './components/ComposerModal';
import { CommonsView } from './components/CommonsView';

type Tab = 'home' | 'vault' | 'commons';

interface ToastState {
  id: number;
  message: string;
  undoAction?: () => void;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [commonsEntries, setCommonsEntries] = useState<Entry[]>([]);
  const [commonsLoading, setCommonsLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('etch_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [soundOn, setSoundOn] = useState<boolean>(() => sound.isEnabled());

  const [toast, setToast] = useState<ToastState | null>(null);
  const pendingDeleteRef = useRef<{ entry: Entry; timer: number } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('etch_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  const showToast = useCallback((message: string, undoAction?: () => void) => {
    const id = Date.now();
    setToast({ id, message, undoAction });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, undoAction ? 4600 : 2600);
  }, []);

  const loadVault = useCallback(async () => {
    const data = await api.getEntries();
    setEntries(data.entries);
    setStats(data.stats);
  }, []);

  const loadCommons = useCallback(async () => {
    setCommonsLoading(true);
    try {
      const data = await api.getCommons();
      setCommonsEntries(data.entries);
    } finally {
      setCommonsLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .me()
      .then(async (res) => {
        if (res.user) {
          setUser(res.user);
          if (res.stats) setStats(res.stats);
          await loadVault();
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, [loadVault]);

  useEffect(() => {
    if (user && activeTab === 'commons') {
      loadCommons();
    }
  }, [user, activeTab, loadCommons]);

  // Global keyboard shortcut: N to open composer
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        sound.tick(580);
        setEditingEntry(null);
        setComposerOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const handleAuthenticated = async (authedUser: User, authedStats: UserStats) => {
    setUser(authedUser);
    setStats(authedStats);
    setActiveTab('home');
    await loadVault();
  };

  const handleLogout = async () => {
    sound.tick(340);
    await api.logout();
    setUser(null);
    setEntries([]);
    setStats(null);
  };

  const handleSaveEntry = async (payload: {
    id?: string;
    statement: string;
    category: Category | null;
    is_pinned: boolean;
    is_public: boolean;
    anonymous: boolean;
    incident?: string;
  }) => {
    if (payload.id) {
      const res = await api.updateEntry(payload.id, {
        statement: payload.statement,
        category: payload.category,
        is_pinned: payload.is_pinned,
        is_public: payload.is_public,
        anonymous: payload.anonymous,
      });
      setEntries((prev) => prev.map((e) => (e.id === res.entry.id ? res.entry : e)));
      setStats(res.stats);
      showToast('Updated.');
    } else {
      const res = await api.createEntry({
        statement: payload.statement,
        category: payload.category,
        is_pinned: payload.is_pinned,
        is_public: payload.is_public,
        anonymous: payload.anonymous,
        incident: payload.incident,
      });
      setEntries((prev) => [res.entry, ...prev]);
      setStats(res.stats);
      showToast(res.entry.is_pinned ? 'Etched and pinned to Home.' : 'Etched into your vault.');
    }
  };

  const handleTogglePin = async (entry: Entry) => {
    const nextPinned = !entry.is_pinned;
    const res = await api.updateEntry(entry.id, { is_pinned: nextPinned });
    setEntries((prev) =>
      prev
        .map((e) => (e.id === res.entry.id ? res.entry : e))
        .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
    );
    setStats(res.stats);

    if (!nextPinned) {
      showToast('Unpinned from Home.', async () => {
        const undoRes = await api.updateEntry(entry.id, { is_pinned: true });
        setEntries((prev) =>
          prev
            .map((e) => (e.id === undoRes.entry.id ? undoRes.entry : e))
            .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
        );
        setStats(undoRes.stats);
        setToast(null);
      });
    } else {
      showToast('Pinned to Home deck.');
    }
  };

  const handleDeleteEntry = (entry: Entry) => {
    if (pendingDeleteRef.current) {
      window.clearTimeout(pendingDeleteRef.current.timer);
      api.deleteEntry(pendingDeleteRef.current.entry.id).catch(() => {});
      pendingDeleteRef.current = null;
    }

    sound.tick(300);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));

    const timer = window.setTimeout(async () => {
      pendingDeleteRef.current = null;
      try {
        const res = await api.deleteEntry(entry.id);
        setStats(res.stats);
      } catch {
        setEntries((prev) => [entry, ...prev]);
      }
    }, 4500);

    pendingDeleteRef.current = { entry, timer };

    showToast('Removed from vault.', () => {
      if (pendingDeleteRef.current?.entry.id === entry.id) {
        window.clearTimeout(pendingDeleteRef.current.timer);
        pendingDeleteRef.current = null;
        sound.tick(620);
        setEntries((prev) => [entry, ...prev]);
        setToast(null);
      }
    });
  };

  const handleAddIncident = async (entryId: string, payload: { story: string }) => {
    const res = await api.addIncident(entryId, payload);
    setEntries((prev) => prev.map((e) => (e.id === res.entry.id ? res.entry : e)));
    setStats(res.stats);
    showToast('Incident attached.');
  };

  const handleDeleteIncident = async (incidentId: string) => {
    sound.tick(340);
    const res = await api.deleteIncident(incidentId);
    setEntries((prev) => prev.map((e) => (e.id === res.entry.id ? res.entry : e)));
    setStats(res.stats);
  };

  const handleAdopt = async (id: string) => {
    const res = await api.adoptEntry(id);
    setEntries((prev) => [res.entry, ...prev]);
    setStats(res.stats);
    setCommonsEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, already_adopted: true } : e))
    );
    showToast('Adopted and pinned to Home.');
  };

  const pinnedCount = useMemo(() => entries.filter((e) => e.is_pinned).length, [entries]);

  const filteredVaultEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      if (e.statement.toLowerCase().includes(q)) return true;
      return e.incidents.some(
        (inc) =>
          inc.title.toLowerCase().includes(q) || inc.story.toLowerCase().includes(q)
      );
    });
  }, [entries, categoryFilter, searchQuery]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center paper-grain">
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="flex items-center gap-2.5 text-sm text-[var(--text-muted)]"
        >
          <Feather className="h-4 w-4 text-[var(--accent-warm)]" />
          <span className="font-mono-meta text-xs uppercase tracking-widest">Opening Etch</span>
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="paper-grain">
        <AuthScreen
          onAuthenticated={handleAuthenticated}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
        />
      </div>
    );
  }

  const navItems: { id: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    {
      id: 'home',
      label: 'Pinned',
      icon: <Pin className="h-3.5 w-3.5" />,
      count: pinnedCount,
    },
    {
      id: 'vault',
      label: 'My Vault',
      icon: <Layers className="h-3.5 w-3.5" />,
    },
    {
      id: 'commons',
      label: 'Commons',
      icon: <Globe className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="min-h-screen paper-grain flex flex-col">
      {/* Sticky Glassmorphic Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="h-8 w-8 rounded-lg bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] flex items-center justify-center shadow-xs shrink-0">
              <Feather className="h-4 w-4" />
            </div>
            <div className="leading-none flex items-baseline whitespace-nowrap">
              <span className="font-semibold tracking-tight text-base">Etch</span>
              <span className="hidden lg:inline font-mono-meta text-[10px] uppercase tracking-widest text-[var(--text-muted)] ml-2">
                {user.name}’s manual
              </span>
            </div>
          </div>

          {/* Center Navigation Pills */}
          <nav className="flex items-center p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] shrink-0">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    sound.tick(540);
                    setActiveTab(item.id);
                  }}
                  className={`relative z-10 px-3 sm:px-4 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="main-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs -z-10"
                    />
                  )}
                  {item.icon}
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="font-mono-meta text-[10px] text-[var(--text-muted)]">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => {
                sound.tick(600);
                setEditingEntry(null);
                setComposerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-3.5 py-1.5 text-xs font-semibold hover:opacity-92 transition-opacity cursor-pointer shadow-xs"
              title="New Etch (shortcut: N)"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Etch</span>
              <kbd className="hidden md:inline-block font-mono-meta text-[9px] opacity-65 border border-current/30 rounded px-1 ml-0.5">
                N
              </kbd>
            </motion.button>

            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                sound.setEnabled(next);
                setSoundOn(next);
                if (next) sound.tick(620);
              }}
              className="h-8 w-8 rounded-full border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              title={soundOn ? 'Mute tactile sounds' : 'Enable tactile sounds'}
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                sound.tick(560);
                setDark((d) => !d);
              }}
              className="h-8 w-8 rounded-full border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              title="Switch theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-8 w-8 rounded-full border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-600 hover:border-rose-500/30 transition-colors cursor-pointer"
              title={`Sign out (${user.email})`}
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <AnimatePresence mode="wait">
          {activeTab === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <PinnedSwipeDeck
                entries={entries}
                onUnpin={handleTogglePin}
                onOpenComposer={() => {
                  setEditingEntry(null);
                  setComposerOpen(true);
                }}
                onJumpToVault={() => setActiveTab('vault')}
              />
            </motion.div>
          )}

          {activeTab === 'vault' && (
            <motion.div
              key="vault"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {/* Vault Header & Calm Counts */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                <div>
                  <span className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent-warm)]">
                    Personal Operating Manual
                  </span>
                  <h1 className="font-serif-editorial text-3xl sm:text-4xl text-[var(--text-primary)] mt-0.5">
                    {user.name}’s Vault
                  </h1>
                </div>

                {stats && (
                  <div className="flex items-center gap-3 flex-wrap text-xs">
                    <div className="rounded-xl surface-card px-3.5 py-2 flex items-center gap-2">
                      <Pin className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                      <span className="font-mono-meta font-semibold">{stats.pinnedCount}</span>
                      <span className="text-[var(--text-muted)]">pinned</span>
                    </div>
                    <div className="rounded-xl surface-card px-3.5 py-2 flex items-center gap-2">
                      <span className="font-mono-meta font-semibold">{stats.totalEntries}</span>
                      <span className="text-[var(--text-muted)]">etched</span>
                    </div>
                    <div className="rounded-xl surface-card px-3.5 py-2 flex items-center gap-2">
                      <span className="font-mono-meta font-semibold">{stats.totalIncidents}</span>
                      <span className="text-[var(--text-muted)]">incidents</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Filter Bar + Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['all', 'principle', 'habit', 'boundary', 'lesson'] as const).map((cat) => {
                    const active = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          sound.tick(520);
                          setCategoryFilter(cat);
                        }}
                        className={`relative z-10 isolate px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'text-[var(--accent-ink-fg)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="vault-filter-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-[var(--accent-ink)] -z-10"
                          />
                        )}
                        {cat === 'all' ? 'All' : CATEGORY_META[cat].shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="relative sm:w-64">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search thoughts or incidents…"
                    className="w-full rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-8 pr-3.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
                  />
                </div>
              </div>

              {/* Entries List */}
              {filteredVaultEntries.length === 0 ? (
                <div className="surface-card rounded-3xl p-10 text-center">
                  <p className="font-serif-editorial text-2xl text-[var(--text-primary)]">
                    {searchQuery || categoryFilter !== 'all'
                      ? 'No matching notes found.'
                      : 'Your vault is waiting for its first thought.'}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1.5">
                    Press{' '}
                    <kbd className="font-mono-meta px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">
                      N
                    </kbd>{' '}
                    anytime to jot something down.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence initial={false}>
                    {filteredVaultEntries.map((entry) => (
                      <EntryCard
                        key={entry.id}
                        entry={entry}
                        onTogglePin={handleTogglePin}
                        onEdit={(e) => {
                          setEditingEntry(e);
                          setComposerOpen(true);
                        }}
                        onDelete={handleDeleteEntry}
                        onAddIncident={handleAddIncident}
                        onDeleteIncident={handleDeleteIncident}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'commons' && (
            <motion.div
              key="commons"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <CommonsView
                entries={commonsEntries}
                loading={commonsLoading}
                onAdopt={handleAdopt}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Composer Modal */}
      <ComposerModal
        open={composerOpen}
        editingEntry={editingEntry}
        onClose={() => setComposerOpen(false)}
        onSave={handleSaveEntry}
      />

      {/* Toast Notification with optional Undo */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2.5 text-xs font-medium shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.undoAction && (
              <button
                type="button"
                onClick={toast.undoAction}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Undo
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
