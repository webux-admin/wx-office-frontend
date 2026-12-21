import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  ChevronsUpDown,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
  Sun,
} from 'lucide-react'
import { BrandMark } from '../components/BrandMark'
import { useAuth } from '../auth/useAuth'
import { api } from '../lib/api'
import { initialsOf } from '../lib/format'
import { runsModule } from '../lib/modules'
import { TimerButton } from '../timetracking/TimerButton'
import { navCountText, useNavCounters } from './useNavCounters'
import {
  flattenNav,
  isFolder,
  visibleNavGroups,
  type NavCounterKey,
  type NavEntry,
  type NavFolder,
  type NavModule,
} from './navigation'
import { useSidebarCollapsed } from './useSidebarCollapsed'
import { useTheme } from './useTheme'

/** Width of the sidebar with labels, and as a rail. */
const WIDE = 256
const RAIL = 64

/** Timing shared by everything that folds, so the sidebar moves as one piece. */
const FOLD = { duration: 0.26, ease: [0.16, 1, 0.3, 1] } as const

/**
 * Frame around every signed in screen: sidebar, tenant switcher, account menu.
 *
 * <p>Navigation entries are filtered by permission. That only tidies the sidebar. The
 * backend refuses the request either way.
 *
 * <p><b>The page has one fixed place in the tree.</b> Only the frame around it changes with the
 * width: the sidebar beside it, or a bar with a drawer above it. Were the two layouts two trees,
 * React would build the page anew whenever the window crosses 768 pixels or a tablet turns, and
 * every unsaved entry and every result on it would be gone (frontend issue #1).
 */
export function AppShell() {
  const { collapsed, narrow, toggle } = useSidebarCollapsed()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [narrowBefore, setNarrowBefore] = useState(narrow)

  // A drawer left open on a phone must not hang open again when the window narrows later.
  // Adjusted during render rather than in an effect, so it never paints open for a frame.
  if (narrow !== narrowBefore) {
    setNarrowBefore(narrow)
    setDrawerOpen(false)
  }

  // Escape closes the drawer, as it closes every other layer above the content.
  useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  // Narrow screens: no sidebar beside the content. A bar opens it as a drawer over the page,
  // and a click on a link or on the backdrop closes it again. The keys hold the page in its
  // place while the frame beside it is swapped.
  return (
    <div className={`flex min-h-screen bg-canvas ${narrow ? 'flex-col' : ''}`}>
      {narrow ? (
        <NarrowBar
          key="bar"
          drawerOpen={drawerOpen}
          onOpen={() => setDrawerOpen(true)}
          onClose={() => setDrawerOpen(false)}
        />
      ) : (
        <Sidebar key="sidebar" collapsed={collapsed} onToggle={toggle} />
      )}
      <div key="page" className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
    </div>
  )
}

/** The frame of a narrow screen: a bar above the page, and the sidebar as a drawer over it. */
function NarrowBar({
  drawerOpen,
  onOpen,
  onClose,
}: {
  drawerOpen: boolean
  onOpen: () => void
  onClose: () => void
}) {
  return (
    <>
      <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-line-subtle bg-canvas px-4 py-3">
        <button
          type="button"
          onClick={onOpen}
          aria-expanded={drawerOpen}
          className="inline-flex h-control shrink-0 items-center gap-2 rounded-[var(--radius-md)] border border-line px-3 text-body"
        >
          <Menu size={16} aria-hidden />
          Navigation
        </button>
        {/* The stopwatch has to be stoppable on the phone without opening the menu first. */}
        <TimerButton place="bar" />
      </div>
      {drawerOpen && (
        <>
          <button
            type="button"
            aria-label="Navigation schliessen"
            onClick={onClose}
            className="fixed inset-0 z-40 cursor-default bg-black/40"
          />
          <Sidebar collapsed={false} onToggle={onClose} overlay onNavigate={onClose} />
        </>
      )}
    </>
  )
}

function Sidebar({
  collapsed,
  onToggle,
  overlay = false,
  onNavigate,
}: {
  collapsed: boolean
  onToggle: () => void
  /** On a narrow screen the sidebar floats over the page instead of sitting beside it. */
  overlay?: boolean
  /** Called after a click on a link, so the drawer can close. */
  onNavigate?: () => void
}) {
  const { user, signOut, can } = useAuth()

  // Which switchable modules this tenant runs. The list travels with the session, so hiding
  // a module the tenant does not run costs no request.
  const runs = (module: NavModule) => runsModule(user?.tenants, user?.activeTenantId, module)

  // Groups the user may see at all. Computed up front so the rail knows which one is first
  // and can leave the separator off there.
  const visibleGroups = visibleNavGroups(can, runs, user?.superuser === true)

  // The aside deliberately does not clip its overflow: folded, the tenant menu has to
  // reach past the rail. The scrolling navigation below clips on its own.
  return (
    <motion.aside
      animate={{ width: collapsed ? RAIL : WIDE }}
      initial={false}
      transition={FOLD}
      className={`flex h-screen flex-col border-r border-ink-border bg-ink text-text-inverse ${
        overlay ? 'fixed inset-y-0 left-0 z-50 shadow-xl' : 'sticky top-0 z-20 shrink-0'
      }`}
    >
      {/* The drawer of a phone leaves the stopwatch out: the bar above the page has it. */}
      <SidebarHeader collapsed={collapsed} onToggle={onToggle} withTimer={!overlay} />

      <nav
        className={`mt-2 flex-1 overflow-y-auto overflow-x-hidden pb-4 ${collapsed ? 'px-2' : 'px-3'}`}
        onClick={(event) => {
          if (onNavigate !== undefined && (event.target as HTMLElement).closest('a') !== null) {
            onNavigate()
          }
        }}
      >
        {visibleGroups.map((group, index) => (
          <div key={group.title} className="mb-5">
            {collapsed ? (
              // A rail has no room for a heading, so the groups are told apart by a rule.
              // Not above the first one, which would only underline the tenant switcher.
              index > 0 && <div aria-hidden className="mx-2 mb-3 border-t border-ink-border" />
            ) : (
              <p className="text-overline mb-1.5 px-2.5 text-text-inverse-muted/70">
                {group.title}
              </p>
            )}
            <ul>
              {/* A 64 pixel rail has no room to fold anything open, so it shows the screens
                  themselves rather than the folders they sit in. */}
              {collapsed
                ? flattenNav(group.entries).map((entry) => (
                    <NavItem key={entry.href} entry={entry} collapsed />
                  ))
                : group.entries.map((entry) =>
                    isFolder(entry) ? (
                      <NavFolderItem key={entry.label} folder={entry} />
                    ) : (
                      <NavItem key={entry.href} entry={entry} collapsed={false} />
                    ),
                  )}
            </ul>
          </div>
        ))}
      </nav>

      <div className={`pb-2 ${collapsed ? 'px-2' : 'px-3'}`}>
        <ThemeToggle collapsed={collapsed} />
      </div>

      <div className={`border-t border-ink-border p-3 ${collapsed ? 'px-2' : ''}`}>
        <div className={`flex items-center gap-2.5 ${collapsed ? 'flex-col gap-2' : ''}`}>
          <Link
            to="/profil"
            title={collapsed ? `${user?.username} · Konto` : 'Konto'}
            aria-label="Eigenes Konto"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-full)] bg-ink-hover text-[11px] font-medium transition-colors hover:bg-accent hover:text-on-accent"
          >
            {initialsOf(user?.username ?? '')}
          </Link>

          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={FOLD}
                className="min-w-0 flex-1"
              >
                <Link to="/profil" className="block truncate text-[13px] font-medium">
                  {user?.username}
                </Link>
                <span className="block truncate text-[11px] text-text-inverse-muted">
                  {user?.superuser ? 'Superuser' : `${user?.permissions.length ?? 0} Rechte`}
                </span>
              </motion.span>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Abmelden"
            title="Abmelden"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-text-inverse-muted transition-colors hover:bg-ink-hover hover:text-text-inverse"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </motion.aside>
  )
}

/**
 * Top of the sidebar: which tenant this session works in, and the fold control next to it.
 *
 * <p>The fold control sits here rather than at the foot because that is where people look
 * for it, and because it belongs to the thing it folds. Folded it moves under the mark,
 * since a 64 pixel rail has no second column.
 *
 * <p>The stopwatch sits under both, on every page and always in the same spot; folded it is a
 * symbol with its time in the tooltip (frontend ADR-0083).
 */
function SidebarHeader({
  collapsed,
  onToggle,
  withTimer,
}: {
  collapsed: boolean
  onToggle: () => void
  withTimer: boolean
}) {
  return (
    <div className={collapsed ? 'flex flex-col items-center p-2' : 'p-3 pb-2'}>
      <div className={`flex gap-1 ${collapsed ? 'flex-col items-center' : 'items-center'}`}>
        <TenantSwitcher collapsed={collapsed} />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Navigation ausklappen' : 'Navigation einklappen'}
          title={collapsed ? 'Navigation ausklappen' : 'Navigation einklappen'}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-text-inverse-muted transition-colors hover:bg-ink-hover hover:text-text-inverse"
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
      {withTimer && <TimerButton place={collapsed ? 'rail' : 'sidebar'} />}
    </div>
  )
}

/**
 * Switches between the light and the dark appearance.
 *
 * <p>Labelled with what it switches to, not with what is on screen: a button saying "Dunkel"
 * while the screen is dark reads as a state, and people then click it expecting nothing to
 * happen.
 */
function ThemeToggle({ collapsed }: { collapsed: boolean }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const label = dark ? 'Hell' : 'Dunkel'
  // Written out rather than assembled: "dunkel" loses its e when inflected, and a template
  // that glues on an ending produces "dunkelem".
  const title = dark
    ? 'Zu hellem Erscheinungsbild wechseln'
    : 'Zu dunklem Erscheinungsbild wechseln'

  return (
    <SidebarButton
      collapsed={collapsed}
      onClick={toggle}
      icon={
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={{ opacity: 0, rotate: -80, scale: 0.7 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 80, scale: 0.7 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="grid place-items-center"
          >
            {dark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          </motion.span>
        </AnimatePresence>
      }
      label={label}
      title={title}
    />
  )
}

/**
 * A full width row in the sidebar that turns into a centred icon when the rail is folded.
 *
 * <p>The label is not just hidden but taken out of the flow, so nothing reflows inside a
 * 64 pixel rail while the width animates.
 */
function SidebarButton({
  collapsed,
  icon,
  label,
  title,
  onClick,
}: {
  collapsed: boolean
  icon: ReactNode
  label: string
  title?: string
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? (collapsed ? label : undefined)}
      aria-label={collapsed ? label : undefined}
      className={`flex h-9 w-full items-center gap-2 rounded-[var(--radius-md)] text-[13px] text-text-inverse-muted transition-colors hover:bg-ink-hover hover:text-text-inverse ${
        collapsed ? 'justify-center px-0' : 'px-2.5'
      }`}
    >
      {icon}
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
    </button>
  )
}

/**
 * A group of entries that folds open under its own name.
 *
 * <p>Open whenever the screen on display is one of its own, so nobody has to fold the menu out
 * again to see where they are — including after jumping in by address, which is why this
 * follows the location rather than being decided once at mount. A click overrules that for as
 * long as the session lasts; beyond that the fold remembers nothing, because it is a way to
 * look and not a setting.
 *
 * <p><b>The name leads somewhere, the chevron only folds.</b> Since a folder is also the
 * register strip of its screens, its first screen is the natural thing to open — and a row
 * that reads like a heading but does nothing when clicked is the row everybody clicks first.
 * The address is never stored on the folder: it is whichever child this session may see
 * (ADR-0031).
 *
 * <p>Folded shut it shows the numbers of the screens inside, or whatever waits there would only be
 * seen by whoever is there already (ADR-0127).
 */
function NavFolderItem({ folder }: { folder: NavFolder }) {
  const { pathname } = useLocation()
  // The global rule in index.css reaches CSS transitions only; an animation built in
  // JavaScript has to ask for itself. Asked once here for both the fold and the chevron.
  const reduceMotion = useReducedMotion()
  const holdsCurrent = folder.children.some(
    (child) => pathname === child.href || pathname.startsWith(`${child.href}/`),
  )
  const [toggled, setToggled] = useState<boolean | null>(null)
  const open = toggled ?? holdsCurrent
  const fold = reduceMotion ? { duration: 0 } : FOLD

  return (
    <li>
      <div
        className={`flex h-[34px] w-full items-center rounded-[var(--radius-md)] pr-1 text-[13px] transition-colors ${
          holdsCurrent && !open
            ? 'text-text-inverse'
            : 'text-text-inverse-muted hover:bg-ink-hover/60 hover:text-text-inverse'
        }`}
      >
        <Link
          to={folder.children[0].href}
          className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5"
        >
          <folder.icon size={16} aria-hidden className="shrink-0" />
          <span className="truncate text-left">{folder.label}</span>
          {!open &&
            folder.children.map(({ href, counter }) => (
              <NavCount key={href} counter={counter} />
            ))}
        </Link>
        <button
          type="button"
          onClick={() => setToggled(!open)}
          aria-expanded={open}
          aria-label={`${folder.label} ${open ? 'zuklappen' : 'aufklappen'}`}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-[var(--radius-sm)] hover:bg-ink-hover"
        >
          <motion.span
            animate={{ rotate: open ? 0 : -90 }}
            initial={false}
            transition={fold}
            className="grid place-items-center"
          >
            <ChevronDown size={14} aria-hidden />
          </motion.span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={fold}
            // The rule marks the entries as belonging to the row above them.
            className="ml-[18px] overflow-hidden border-l border-ink-border pl-2"
          >
            {folder.children.map((child) => (
              <NavItem key={child.href} entry={child} collapsed={false} />
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </li>
  )
}

/**
 * How much waits behind an entry; nothing at all while nothing does.
 *
 * <p>Asked only where the entry is visible at all: right and module switch are already decided by
 * the caller, so a user without the right never triggers the request.
 *
 * @param rail in the narrow sidebar the number has no room, so a dot marks the spot and the count
 *   stays in the accessible name. A badge nobody can read is decoration.
 */
function NavCount({ counter, rail = false }: { counter?: NavCounterKey; rail?: boolean }) {
  const { user } = useAuth()
  const counts = useNavCounters(user?.activeTenantId, counter)
  const number = counter === undefined ? 0 : (counts[counter] ?? 0)
  if (counter === undefined || number <= 0) return null

  if (rail) {
    return (
      <>
        <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-text-inverse" />
        <span className="sr-only">{navCountText(counter, number)}</span>
      </>
    )
  }
  // Not a `Badge`: its green is meant for a light page and cannot be read on the sidebar, which is
  // dark in both appearances.
  return (
    <span className="ml-auto shrink-0 rounded-[var(--radius-full)] bg-accent px-2 py-0.5 text-caption font-medium text-on-accent">
      {number}
    </span>
  )
}

function NavItem({ entry, collapsed }: { entry: NavEntry; collapsed: boolean }) {
  return (
    <li>
      <NavLink
        to={entry.href}
        // The overview would otherwise stay marked on every screen, since every path
        // begins with a slash.
        end={entry.href === '/'}
        title={collapsed ? entry.label : undefined}
        className={({ isActive }) =>
          `relative flex h-[34px] items-center gap-2.5 rounded-[var(--radius-md)] text-[13px] transition-colors ${
            collapsed ? 'justify-center px-0' : 'px-2.5'
          } ${
            isActive
              ? 'bg-ink-hover text-text-inverse'
              : 'text-text-inverse-muted hover:bg-ink-hover/60 hover:text-text-inverse'
          }`
        }
      >
        <entry.icon size={16} aria-hidden className="shrink-0" />
        {!collapsed && <span className="truncate">{entry.label}</span>}
        {collapsed && <span className="sr-only">{entry.label}</span>}
        <NavCount counter={entry.counter} rail={collapsed} />
      </NavLink>
    </li>
  )
}

/**
 * Switches the tenant this session works in, and stores the one the next login starts in.
 *
 * <p>The star is the default of this user, kept by the server on the account (backend ADR-0205).
 * Choosing a tenant and starring it are two things: a look into another tenant must not move
 * where tomorrow begins.
 *
 * <p>A superuser sees every tenant, everyone else only the ones granted to them — and the
 * session already says which those are. It used to ask `/api/tenants`, which is reserved for
 * superusers and answered 403 for everyone else; the error was swallowed and the menu stayed
 * empty. See ADR-0023.
 */
function TenantSwitcher({ collapsed }: { collapsed: boolean }) {
  const { user, switchTenant, refresh } = useAuth()
  const [open, setOpen] = useState(false)
  const [foldedWhenOpened, setFoldedWhenOpened] = useState(collapsed)
  const container = useRef<HTMLDivElement>(null)

  // The star is read off the session, so the session is read again once the server has it. The
  // menu stays open: the change shows where it was made.
  const storeDefault = useMutation({
    mutationFn: (tenantId: number | null) =>
      api.put<void>('/api/auth/me/default-tenant', { tenantId }),
    onSuccess: () => refresh(),
  })

  // Folding the sidebar while the menu hangs open would leave it floating over the rail.
  // Adjusted during render rather than in an effect, so the menu never paints in the
  // wrong place for a frame first.
  if (collapsed !== foldedWhenOpened) {
    setFoldedWhenOpened(collapsed)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const selectable = user?.tenants ?? []
  const active = selectable.find((tenant) => tenant.id === user?.activeTenantId)
  // With a single tenant everybody but a superuser starts there anyway.
  const offersDefault = user?.superuser === true || selectable.length > 1

  return (
    <div ref={container} className={`relative min-w-0 ${collapsed ? '' : 'flex-1'}`}>
      <button
        type="button"
        onClick={() => {
          storeDefault.reset()
          setOpen((shown) => !shown)
        }}
        aria-expanded={open}
        aria-label={collapsed ? `Mandant wechseln, aktuell ${active?.name ?? 'keiner'}` : undefined}
        title={collapsed ? (active?.name ?? 'Kein Mandant gewählt') : undefined}
        className={`flex w-full items-center gap-2.5 rounded-[var(--radius-md)] text-left transition-colors hover:bg-ink-hover ${
          collapsed ? 'justify-center p-1' : 'p-1.5'
        }`}
      >
        <BrandMark size={30} className="shrink-0 text-on-accent" />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold tracking-tight">webux ERP</span>
              <span className="block truncate text-[11px] text-text-inverse-muted">
                {active ? `Mandant · ${active.name}` : 'Kein Mandant gewählt'}
              </span>
            </span>
            <ChevronsUpDown size={14} className="shrink-0 text-text-inverse-muted" aria-hidden />
          </>
        )}
      </button>

      <AnimatePresence>
        {open && selectable.length > 0 && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className={`absolute z-20 overflow-hidden rounded-[var(--radius-md)] border border-ink-border bg-ink-hover py-1 shadow-lg ${
              // Folded there is no width to drop into, so the menu opens beside the rail.
              collapsed ? 'left-[calc(100%+12px)] top-0 w-[220px]' : 'inset-x-0 top-[52px]'
            }`}
          >
            {selectable.map((tenant) => (
              <li key={tenant.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    void switchTenant(tenant.id)
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-[12px] text-text-inverse-muted transition-colors hover:bg-ink hover:text-text-inverse"
                >
                  <Building2 size={13} aria-hidden className="shrink-0" />
                  <span className="flex-1 truncate">{tenant.name}</span>
                  {tenant.id === user?.activeTenantId && <Check size={13} aria-hidden />}
                </button>
                {offersDefault && (
                  <button
                    type="button"
                    onClick={() => storeDefault.mutate(tenant.isDefault ? null : tenant.id)}
                    disabled={storeDefault.isPending}
                    aria-pressed={tenant.isDefault}
                    aria-label={`${tenant.name} als Standardmandant`}
                    title={
                      tenant.isDefault
                        ? 'Standardmandant entfernen'
                        : 'Als Standardmandant festlegen: die nächste Anmeldung startet hier'
                    }
                    className={`mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-[var(--radius-sm)] transition-colors hover:bg-ink hover:text-text-inverse ${
                      tenant.isDefault ? 'text-text-inverse' : 'text-text-inverse-muted'
                    }`}
                  >
                    <Star
                      size={13}
                      aria-hidden
                      fill={tenant.isDefault ? 'currentColor' : 'none'}
                    />
                  </button>
                )}
              </li>
            ))}
            {storeDefault.error !== null && (
              // The tones for errors are made for the light page and too dark on this menu.
              <li
                role="alert"
                className="flex items-start gap-2 border-t border-ink-border px-3 py-1.5 text-[12px] text-text-inverse"
              >
                <AlertTriangle size={13} aria-hidden className="mt-0.5 shrink-0" />
                <span>Der Standardmandant wurde nicht gespeichert. {storeDefault.error.message}</span>
              </li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
