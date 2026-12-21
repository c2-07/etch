import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  KeyRound,
  Layers,
  LogOut,
  Moon,
  Pin,
  Plus,
  Search,
  Sun,
  RotateCcw,
} from 'lucide-react';
import { api } from './lib/api';
import { sound } from './lib/sound';
import { MAC_SHEET, MAC_SPRING_CONTROL, MAC_VIEW } from './lib/motion';
import type { Entry, User, UserStats } from './types';
import { AuthScreen } from './components/AuthScreen';
import { PinnedSwipeDeck } from './components/PinnedSwipeDeck';
import { EntryCard } from './components/EntryCard';
import { ComposerModal } from './components/ComposerModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { SetPasswordGate } from './components/SetPasswordGate';
import { SignatureFooter } from './components/SignatureFooter';
import { QuillMark } from './components/QuillMark';
import { GitHubLink } from './components/GitHubLink';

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
  const [searchQuery, setSearchQuery] = useState('');

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [showVaultGuide, setShowVaultGuide] = useState(false);

  useEffect(() => {
    if (!user) {
      setShowVaultGuide(false);
      return;
    }
    try {
      setShowVaultGuide(localStorage.getItem(`etch_vault_guide_${user.id}`) !== '1');
    } catch {
      setShowVaultGuide(false);
    }
  }, [user]);

  const dismissVaultGuide = useCallback(() => {
    setShowVaultGuide(false);
    if (!user) return;
    try {
      localStorage.setItem(`etch_vault_guide_${user.id}`, '1');
    } catch {
      // ignore
    }
  }, [user]);

  const [themeOverride, setThemeOverride] = useState<'dark' | 'light' | null>(() => {
    try {
      const saved = localStorage.getItem('etch_theme');
      return saved === 'dark' || saved === 'light' ? saved : null;
    } catch {
      return null;
    }
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const dark = themeOverride !== null ? themeOverride === 'dark' : systemDark;

  const toggleTheme = useCallback(() => {
    const next: 'dark' | 'light' = dark ? 'light' : 'dark';
    setThemeOverride(next);
    try {
      localStorage.setItem('etch_theme', next);
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [toast, setToast] = useState<ToastState | null>(null);
  const pendingDeleteRef = useRef<{ entry: Entry; timer: number } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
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
          if (res.user.is_guest || res.user.has_password !== false) {
            await loadVault();
          }
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, [loadVault]);

  // Global keyboard shortcuts: N for composer, / to focus search
  useEffect(() => {
    if (!user || (!user.is_guest && user.has_password === false)) return;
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
    setPasswordModalOpen(false);
  };

  const handleSaveEntry = async (payload: {
    id?: string;
    statement: string;
    is_pinned: boolean;
    incident?: string;
  }) => {
    if (payload.id) {
      const res = await api.updateEntry(payload.id, {
        statement: payload.statement,
        is_pinned: payload.is_pinned,
      });
      setEntries((prev) => prev.map((e) => (e.id === res.entry.id ? res.entry : e)));
      setStats(res.stats);
      showToast('Updated.');
    } else {
      const res = await api.createEntry({
        statement: payload.statement,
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
      if (!q) return true;
      if (e.statement.toLowerCase().includes(q)) return true;
      return e.incidents.some(
        (inc) =>
          inc.title.toLowerCase().includes(q) || inc.story.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center paper-grain">
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="flex items-center gap-2.5 text-sm text-[var(--text-muted)]"
        >
          <QuillMark className="h-5 w-5 text-[var(--text-primary)]" />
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
          onToggleTheme={toggleTheme}
        />
      </div>
    );
  }

  if (!user.is_guest && user.has_password === false) {
    return (
      <SetPasswordGate
        user={user}
        dark={dark}
        onToggleTheme={toggleTheme}
        onCompleted={async (nextUser, nextStats) => {
          setUser(nextUser);
          setStats(nextStats);
          setActiveTab('home');
          await loadVault();
          showToast('Password set.');
        }}
        onLogout={handleLogout}
      />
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
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)]/45 bg-[var(--bg-page)]/78 backdrop-blur-md">
        <div className="w-full max-w-[730px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0 select-none">
            <QuillMark className="h-5 w-5 text-[var(--text-primary)]" />
            <span className="font-serif-editorial text-[1.45rem] leading-none tracking-tight text-[var(--text-primary)]">
              Etch
            </span>
          </div>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <GitHubLink />
            <button
              type="button"
              onClick={() => {
                sound.tick(560);
                toggleTheme();
              }}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              title="Switch theme"
              aria-label="Switch theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {!user.is_guest && (
              <button
                type="button"
                onClick={() => {
                  sound.tick(560);
                  setPasswordModalOpen(true);
                }}
                className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                title={`Reset password (${user.email})`}
                aria-label="Reset password"
              >
                <KeyRound className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
              title={`Sign out (${user.is_guest ? user.name : user.email})`}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[730px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-28">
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
                userId={user.id}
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

              {/* Search Bar */}
              <div className="mb-6">
                <div className="relative w-full sm:w-64">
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
                    placeholder="Search"
                    className="w-full rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-8 pr-9 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)] transition-colors"
                  />
                  {!searchQuery && (
                    <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono-meta text-[10px] leading-none text-[var(--text-muted)] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 rounded px-1.5 py-0.5">
                      /
                    </kbd>
                  )}
                </div>
              </div>

              {/* Entries List */}
              {filteredVaultEntries.length === 0 ? (
                <div className="surface-card rounded-3xl p-10 text-center">
                  <p className="font-serif-editorial text-2xl text-[var(--text-primary)]">
                    {searchQuery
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
                    {filteredVaultEntries.map((entry, idx) => (
                      <EntryCard
                        key={entry.id}
                        entry={entry}
                        showExpandGuide={showVaultGuide && idx === 0}
                        onDismissExpandGuide={showVaultGuide ? dismissVaultGuide : undefined}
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

        <SignatureFooter userName={user.name} />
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

      {/* Reset Password Modal (for signed-in accounts) */}
      {!user.is_guest && (
        <ResetPasswordModal
          open={passwordModalOpen}
          email={user.email}
          onClose={() => setPasswordModalOpen(false)}
          onSuccess={(nextUser, nextStats) => {
            setUser(nextUser);
            setStats(nextStats);
            showToast('Password updated.');
          }}
        />
      )}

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
