import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Feather,
  Layers,
  LogOut,
  Moon,
  MoveHorizontal,
  Pin,
  Plus,
  Search,
  Sun,
  RotateCcw,
} from 'lucide-react';
import { api } from './lib/api';
import { sound } from './lib/sound';
import { MAC_SHEET, MAC_SPRING_CONTROL, MAC_VIEW } from './lib/motion';
import { CATEGORY_META } from './lib/constants';
import type { Category, Entry, User, UserStats } from './types';
import { AuthScreen } from './components/AuthScreen';
import { PinnedSwipeDeck } from './components/PinnedSwipeDeck';
import { EntryCard } from './components/EntryCard';
import { ComposerModal } from './components/ComposerModal';

type Tab = 'home' | 'vault';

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
  const [contentWidthPx, setContentWidthPx] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('etch_content_width_px'));
      if (!Number.isNaN(saved) && saved >= 460 && saved <= 1360) return saved;
    } catch {
      // ignore
    }
    return 960;
  });
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('etch_content_width_px', String(contentWidthPx));
    } catch {
      // ignore
    }
  }, [contentWidthPx]);

  const startSideResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = contentWidthPx;
    setResizingSide(side);
    sound.tick(500);

    const onMove = (moveEvt: PointerEvent) => {
      const dx = moveEvt.clientX - startX;
      // Centered container: moving one edge by dx changes total width by 2 * dx
      const delta = side === 'right' ? dx * 2 : -dx * 2;
      const maxAllowed = Math.min(1360, Math.max(520, window.innerWidth - 32));
      const next = Math.round(Math.min(maxAllowed, Math.max(460, startWidth + delta)));
      setContentWidthPx(next);
    };

    const onUp = () => {
      setResizingSide(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const [toast, setToast] = useState<ToastState | null>(null);
  const pendingDeleteRef = useRef<{ entry: Entry; timer: number } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  // Global keyboard shortcuts: N for composer, / to focus search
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
      } else if (e.key === '/') {
        e.preventDefault();
        sound.tick(540);
        if (activeTab !== 'vault') {
          setActiveTab('vault');
          window.setTimeout(() => searchInputRef.current?.focus(), 60);
        } else {
          requestAnimationFrame(() => searchInputRef.current?.focus());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, activeTab]);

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
    incident?: string;
  }) => {
    if (payload.id) {
      const res = await api.updateEntry(payload.id, {
        statement: payload.statement,
        category: payload.category,
        is_pinned: payload.is_pinned,
      });
      setEntries((prev) => prev.map((e) => (e.id === res.entry.id ? res.entry : e)));
      setStats(res.stats);
      showToast('Updated.');
    } else {
      const res = await api.createEntry({
        statement: payload.statement,
        category: payload.category,
        is_pinned: payload.is_pinned,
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
  ];

  return (
    <div className="min-h-screen paper-grain flex flex-col overflow-x-clip">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)]/80 bg-[var(--bg-page)]/80 backdrop-blur-md">
        <div
          className={`w-full mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 ${
            resizingSide ? '' : 'transition-[max-width] duration-150 ease-out'
          }`}
          style={{ maxWidth: `${contentWidthPx + 96}px` }}
        >
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="h-7 w-7 rounded-lg bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] flex items-center justify-center shadow-xs shrink-0">
              <Feather className="h-3.5 w-3.5" />
            </div>
            <div className="leading-none flex items-baseline whitespace-nowrap">
              <span className="font-semibold tracking-tight text-[15px]">Etch</span>
              <span className="hidden sm:inline font-mono-meta text-[10px] uppercase tracking-widest text-[var(--text-muted)] ml-2">
                {user.name}’s manual
              </span>
            </div>
          </div>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Content Width Slider */}
            <div
              className="hidden sm:flex items-center gap-2 h-8 px-2.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70"
              title="Adjust main content width (or drag either side edge; click icon to reset)"
            >
              <button
                type="button"
                onClick={() => {
                  sound.tick(520);
                  setContentWidthPx(960);
                }}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer flex items-center"
                aria-label="Reset content width"
                title="Reset width to 960px"
              >
                <MoveHorizontal className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={460}
                max={1360}
                step={4}
                value={contentWidthPx}
                onChange={(e) => setContentWidthPx(Number(e.target.value))}
                aria-label="Main content width"
                className="mac-slider w-24"
              />
              <span className="font-mono-meta text-[10px] text-[var(--text-muted)] tabular-nums whitespace-nowrap w-11 text-right">
                {contentWidthPx}px
              </span>
            </div>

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

      {/* Main Content with Symmetric Left & Right Side Drag Sliders */}
      <main
        className={`relative flex-1 w-full mx-auto px-6 sm:px-9 pt-8 sm:pt-10 pb-28 ${
          resizingSide ? 'select-none' : 'transition-[max-width] duration-150 ease-out'
        }`}
        style={{ maxWidth: `${contentWidthPx}px` }}
      >
        {/* Left Edge Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag left edge to resize main content width"
          onPointerDown={(e) => startSideResize('left', e)}
          onDoubleClick={() => {
            sound.tick(560);
            setContentWidthPx(960);
          }}
          title="Drag to resize · Double-click to reset"
          className="hidden sm:flex fixed sm:absolute inset-y-4 left-0 w-4 cursor-ew-resize items-center justify-center group/rail z-20 touch-none"
        >
          <span
            className={`h-full w-px transition-colors duration-150 ${
              resizingSide
                ? 'bg-[var(--accent-warm)]/75'
                : 'bg-[var(--border-hairline)]/40 group-hover/rail:bg-[var(--accent-warm)]/60'
            }`}
          />
          <span
            className={`absolute h-12 w-1.5 rounded-full transition-all duration-150 ${
              resizingSide === 'left'
                ? 'bg-[var(--accent-warm)] scale-y-110'
                : resizingSide === 'right'
                  ? 'bg-[var(--accent-warm)]/65'
                  : 'bg-[var(--border-strong)]/65 group-hover/rail:bg-[var(--accent-warm)] group-hover/rail:h-14'
            }`}
          />
        </div>

        {/* Right Edge Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag right edge to resize main content width"
          onPointerDown={(e) => startSideResize('right', e)}
          onDoubleClick={() => {
            sound.tick(560);
            setContentWidthPx(960);
          }}
          title="Drag to resize · Double-click to reset"
          className="hidden sm:flex fixed sm:absolute inset-y-4 right-0 w-4 cursor-ew-resize items-center justify-center group/rail z-20 touch-none"
        >
          <span
            className={`h-full w-px transition-colors duration-150 ${
              resizingSide
                ? 'bg-[var(--accent-warm)]/75'
                : 'bg-[var(--border-hairline)]/40 group-hover/rail:bg-[var(--accent-warm)]/60'
            }`}
          />
          <span
            className={`absolute h-12 w-1.5 rounded-full transition-all duration-150 ${
              resizingSide === 'right'
                ? 'bg-[var(--accent-warm)] scale-y-110'
                : resizingSide === 'left'
                  ? 'bg-[var(--accent-warm)]/65'
                  : 'bg-[var(--border-strong)]/65 group-hover/rail:bg-[var(--accent-warm)] group-hover/rail:h-14'
            }`}
          />
        </div>

        {/* Live Width HUD while dragging either side */}
        <AnimatePresence>
          {resizingSide && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-3 py-1 font-mono-meta text-[11px] shadow-md tabular-nums"
            >
              {contentWidthPx}px
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {activeTab === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={MAC_VIEW}
            >
              <PinnedSwipeDeck
                entries={entries}
                maxWidthPx={Math.min(Math.max(360, contentWidthPx - 72), 760)}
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
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={MAC_VIEW}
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
                            transition={MAC_SPRING_CONTROL}
                            className="absolute inset-0 rounded-full bg-[var(--accent-ink)] -z-10"
                          />
                        )}
                        {cat === 'all' ? 'All' : CATEGORY_META[cat].shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="relative sm:w-52">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setSearchQuery('');
                        searchInputRef.current?.blur();
                      }
                    }}
                    placeholder='"/" to search'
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
        </AnimatePresence>
      </main>

      {/* Floating Bottom Dock Navigation + Add Etch */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-3 max-w-full">
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1 p-1.5 rounded-full bg-[var(--bg-elevated)]/88 backdrop-blur-xl border border-[var(--border-hairline)] shadow-[var(--shadow-float)]"
        >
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
                className={`relative z-10 isolate px-3.5 sm:px-4 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="floating-nav-pill"
                    transition={MAC_SPRING_CONTROL}
                    className="absolute inset-0 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] -z-10"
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

          <span
            aria-hidden="true"
            className="h-5 w-px bg-[var(--border-hairline)] mx-1 shrink-0"
          />

          <motion.button
            whileHover={{ y: -0.5 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => {
              sound.tick(600);
              setEditingEntry(null);
              setComposerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2 text-xs font-semibold hover:opacity-92 transition-opacity cursor-pointer whitespace-nowrap shadow-xs"
            title="Add an Etch (shortcut: N)"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
            <span>Add Etch</span>
            <kbd className="hidden sm:inline-block font-mono-meta text-[9px] opacity-65 border border-current/30 rounded px-1 ml-0.5">
              N
            </kbd>
          </motion.button>
        </nav>
      </div>

      {/* Composer Modal */}
      <ComposerModal
        open={composerOpen}
        editingEntry={editingEntry}
        onClose={() => setComposerOpen(false)}
        onSave={handleSaveEntry}
      />

      {/* Toast Notification positioned cleanly above floating dock */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={MAC_SHEET}
            className="fixed bottom-22 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-full bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] px-4 py-2.5 text-xs font-medium shadow-lg whitespace-nowrap"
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
