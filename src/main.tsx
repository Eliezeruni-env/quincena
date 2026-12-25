import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Home,
  ArrowLeftRight,
  Wallet,
  CalendarDays,
  ChartPie,
  Layers,
  PiggyBank,
  Heart,
  Repeat,
  ChartNoAxesColumn,
  Plus,
  Leaf,
  ChevronDown,
  Search,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Check,
  Download,
  Settings,
  Trash2,
  AlertCircle,
  LogOut,
  Eye,
  EyeOff,
  LayoutGrid,
  Calculator,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import './style.css';

type Row = Record<string, any>;
type User = { id: string; name: string; email: string; created_at?: string };
type State = {
  accounts: Row[];
  tx: Row[];
  plans: Row[];
  periodFunds: Row[];
  debts: Row[];
  goals: Row[];
  wishes: Row[];
  recurring: Row[];
  categories: string[];
};

const empty: State = {
  accounts: [],
  tx: [],
  plans: [],
  periodFunds: [],
  debts: [],
  goals: [],
  wishes: [],
  recurring: [],
  categories: [],
};

const money = (n: number) =>
  'RD$ ' + (n / 100).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('sv-SE');
const periodOf = (d = today()) => d.slice(0, 7) + (Number(d.slice(8)) <= 15 ? '-01' : '-16');
const sum = (r: Row[], key = 'amount') => r.reduce((a, x) => a + Number(x[key] || 0), 0);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const fmtDate = (d: string) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'Q';

type NavItem = {
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  shortDesc: string;
};

const navGroups: { label: string; icon: React.ComponentType<{ size?: number }>; items: NavItem[] }[] = [
  {
    label: 'Resumen',
    icon: Home,
    items: [
      { name: 'Inicio', icon: Home, shortDesc: 'Vista general de tu quincena y saldos.' },
      { name: 'Movimientos', icon: ArrowLeftRight, shortDesc: 'Ingresos, gastos, transferencias y CSV.' },
      { name: 'Reportes', icon: ChartNoAxesColumn, shortDesc: 'Gráficos, flujo neto y desglose por categoría.' },
    ],
  },
  {
    label: 'Planificación',
    icon: CalendarDays,
    items: [
      { name: 'Mi quincena', icon: CalendarDays, shortDesc: 'Registra tu ingreso quincenal y distribúyelo.' },
      { name: 'Presupuestos', icon: ChartPie, shortDesc: 'Límites por categoría y gasto real.' },
      { name: 'Pagos recurrentes', icon: Repeat, shortDesc: 'Servicios, cuotas y confirmaciones manuales.' },
    ],
  },
  {
    label: 'Patrimonio',
    icon: Wallet,
    items: [
      { name: 'Cuentas', icon: Wallet, shortDesc: 'Bancos, efectivo, reservas y transferencias.' },
      { name: 'Ahorros', icon: PiggyBank, shortDesc: 'Metas con dinero reservado en tus cuentas.' },
      { name: 'Deudas', icon: Layers, shortDesc: 'Control de préstamos y abonos vinculados.' },
      { name: 'Lista de deseos', icon: Heart, shortDesc: 'Compras futuras ordenadas por prioridad.' },
    ],
  },
  {
    label: 'Herramientas',
    icon: Sparkles,
    items: [
      { name: 'Prestaciones', icon: Calculator, shortDesc: 'Doble sueldo, vacaciones y cesantía (RD / EE. UU.).' },
      { name: 'Configuración', icon: Settings, shortDesc: 'Categorías personalizadas y respaldo SQLite.' },
    ],
  },
];

const allModules = navGroups.flatMap((g) => g.items.map((item) => ({ ...item, group: g.label })));

const moreMobileItems: NavItem[] = [
  navGroups[2].items[0], // Cuentas
  navGroups[1].items[1], // Presupuestos
  navGroups[2].items[1], // Ahorros
  navGroups[2].items[2], // Deudas
  navGroups[1].items[2], // Pagos recurrentes
  navGroups[2].items[3], // Lista de deseos
  navGroups[0].items[2], // Reportes
  navGroups[3].items[0], // Prestaciones
  navGroups[3].items[1], // Configuración
];

const descriptions: Record<string, string> = {
  Inicio: 'Tu dinero, tus prioridades, con claridad.',
  Movimientos: 'Consulta y registra tus operaciones diarias.',
  Cuentas: 'Administra dónde está tu dinero y transfiere fondos.',
  'Mi quincena': 'Distribuye tu dinero antes de gastarlo.',
  Prestaciones: 'Calcula doble sueldo, vacaciones y posibles prestaciones laborales.',
  Presupuestos: 'Controla los límites de cada categoría.',
  Deudas: 'Mantén tus obligaciones y abonos bajo control.',
  Ahorros: 'Reserva dinero para lo que realmente importa.',
  'Lista de deseos': 'Planifica compras sin perder de vista tus prioridades.',
  'Pagos recurrentes': 'Organiza servicios, cuotas y suscripciones.',
  Reportes: 'Comprende cómo se mueve tu dinero.',
  Configuración: 'Personaliza tus categorías y protege tus datos.',
};

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function api(path: string, body?: any) {
  const res = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new ApiError(data.error || 'No se pudo completar la operación.', res.status);
  }
  return data;
}

function Progress({ value }: { value: number }) {
  return (
    <div className={'track ' + (value > 100 ? 'over' : '')}>
      <span style={{ width: Math.min(100, Math.max(0, value)) + '%' }} />
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  tone = '',
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: string;
}) {
  return (
    <div className={'stat ' + tone}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function EmptyState({
  icon: Icon = Wallet,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: {
  icon?: React.ComponentType<{ size?: number }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  return (
    <div className={'empty' + (compact ? ' empty-compact' : '')}>
      <div className="empty-icon">
        <Icon size={24} />
      </div>
      <strong>{title}</strong>
      <small>{description}</small>
      {actionLabel && onAction && (
        <button className="primary mini" onClick={onAction}>
          <Plus size={15} /> {actionLabel}
        </button>
      )}
    </div>
  );
}

function Table({
  headers,
  rows,
  emptyState,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  emptyState?: {
    icon?: React.ComponentType<{ size?: number }>;
    title: string;
    description: string;
    actionLabel?: string;
    onAction?: () => void;
  };
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={headers.length}>
                <EmptyState
                  icon={emptyState?.icon || Wallet}
                  title={emptyState?.title || 'Aún no hay registros'}
                  description={
                    emptyState?.description || 'Los registros aparecerán aquí en cuanto los agregues.'
                  }
                  actionLabel={emptyState?.actionLabel}
                  onAction={emptyState?.onAction}
                />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Badge({ children, tone = 'green' }: { children: React.ReactNode; tone?: string }) {
  return <span className={'badge ' + tone}>{children}</span>;
}

function BenefitsCalculator() {
  const [country, setCountry] = useState<'DO' | 'US'>('DO');
  const [monthly, setMonthly] = useState('50000');
  const [start, setStart] = useState('2024-01-01');
  const [end, setEnd] = useState(today());
  const [pto, setPto] = useState('15');
  const [overtime, setOvertime] = useState('0');
  const wage = Number(monthly) || 0;
  const ptoDays = Number(pto) || 0;
  const overtimeHours = Number(overtime) || 0;
  const startTime = start ? new Date(start + 'T12:00:00') : null;
  const endTime = end ? new Date(end + 'T12:00:00') : null;
  const elapsedDays =
    startTime && endTime && endTime >= startTime
      ? Math.ceil((endTime.getTime() - startTime.getTime()) / 86400000)
      : 0;
  const years = elapsedDays / 365.25;
  const format = (n: number, currency = true) => {
    const symbol = country === 'DO' ? 'RD$ ' : 'US$ ';
    return currency
      ? symbol + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  };
  let bonus = 0,
    notice = 0,
    severance = 0,
    vacation = 0,
    other = 0,
    total = 0,
    summary: string[] = [];
  if (country === 'DO') {
    const daily = wage / 23.83;
    const noticeDays = years < 0.5 ? 7 : years < 1 ? 14 : 28;
    let severanceDays = 0;
    if (years >= 0.25 && years < 1) severanceDays = 6;
    if (years >= 1 && years < 5) severanceDays = 21 * years;
    if (years >= 5) severanceDays = 23 * years;
    bonus = wage * Math.min(1, elapsedDays / 365);
    notice = daily * noticeDays;
    severance = daily * severanceDays;
    vacation = daily * (years >= 5 ? 18 : years >= 1 ? 14 : 14 * years);
    total = bonus + notice + severance + vacation;
    summary = [
      'Sueldo mensual: ' + format(wage),
      'Salario diario estimado (23.83 días): ' + format(daily),
      'Tiempo trabajado: ' + years.toFixed(2) + ' años',
    ];
  } else {
    const daily = wage / 23.83;
    const accruedPto = ptoDays * Math.min(1, elapsedDays / 365);
    vacation = daily * accruedPto;
    bonus = 0;
    severance = 0;
    notice = 0;
    other = overtimeHours > 0 ? (wage / 160) * 1.5 * overtimeHours * 4.333 : 0;
    total = vacation + other;
    summary = [
      'Sueldo mensual: ' + format(wage),
      'PTO/ vacaciones acumuladas: ' + accruedPto.toFixed(2) + ' días',
      'No hay indemnización federal obligatoria',
    ];
  }
  return (
    <>
      <div className="toolbar benefits-toolbar">
        <label>
          País o régimen
          <select value={country} onChange={(e) => setCountry(e.target.value as 'DO' | 'US')}>
            <option value="DO">República Dominicana</option>
            <option value="US">Estados Unidos</option>
          </select>
        </label>
        <label>
          {country === 'DO' ? 'Salario mensual' : 'Sueldo mensual'}
          <input type="number" min="0" step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </label>
        <label>
          Fecha de inicio
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Fecha de cálculo
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        {country === 'US' && (
          <label>
            PTO anual (días)
            <input type="number" min="0" step="0.5" value={pto} onChange={(e) => setPto(e.target.value)} />
          </label>
        )}
        {country === 'US' && (
          <label>
            Horas extra semanales
            <input type="number" min="0" step="0.5" value={overtime} onChange={(e) => setOvertime(e.target.value)} />
          </label>
        )}
      </div>
      <div className="stats">
        <Stat
          label={country === 'DO' ? 'Doble sueldo / salario navideño' : 'Sueldo suplementario'}
          value={format(bonus)}
          tone="accent"
          sub={
            country === 'DO'
              ? `Base proporcional: ${Math.max(0, elapsedDays)} días`
              : 'EE. UU. no tiene una regla federal general'
          }
        />
        <Stat label={country === 'DO' ? 'Vacaciones' : 'PTO / vacaciones'} value={format(vacation)} tone="soft-green" />
        <Stat
          label={country === 'DO' ? 'Aviso de despido' : 'Horas extra estimadas'}
          value={format(country === 'DO' ? notice : other)}
        />
        <Stat label={country === 'DO' ? 'Cesantía estimada' : 'Indemnización federal'} value={format(severance)} />
      </div>
      <div className="grid2 benefits-grid">
        <section className="card">
          <h2>Resumen del cálculo</h2>
          {summary.map((line, i) => (
            <p className="benefit-line" key={i}>
              {line}
            </p>
          ))}
          <div className="benefit-total">
            <span>Estimación total</span>
            <strong>{format(total)}</strong>
          </div>
        </section>
        <section className="card">
          <h2>{country === 'DO' ? 'Notas sobre República Dominicana' : 'Notas sobre Estados Unidos'}</h2>
          {country === 'DO' ? (
            <div className="benefit-notes">
              <p>
                El salario de Navidad se muestra de forma proporcional a los días trabajados del año, con un máximo
                estimado de un mes.
              </p>
              <p>Las vacaciones se estiman en 14 días después de 1 año y 18 días después de 5 años.</p>
              <p>
                La cesantía usa 6 días antes de 1 año, 21 días por año de 1 a 5 años y 23 días por año desde 5 años.
                Esto es una orientación.
              </p>
            </div>
          ) : (
            <div className="benefit-notes">
              <p>
                Las vacaciones pagadas, la separación y el bono de fin de año dependen del contrato y de las políticas
                del empleador.
              </p>
              <p>
                El cálculo de horas extra aplica 1.5 veces la tarifa por horas sobre 40 por semana. Debe verificarse
                elegibilidad bajo la ley federal y estatal.
              </p>
              <p>Algunas ciudades o estados pueden exigir salarios o beneficios adicionales.</p>
            </div>
          )}
        </section>
      </div>
      <div className="banner subtle">
        <AlertCircle size={20} />
        <span>
          Este estimado no constituye asesoría legal ni reemplaza un cálculo de nómina. Verifica convenios, contratos,
          antigüedad, salario de base y legislación vigente.
        </span>
      </div>
    </>
  );
}

function AuthScreen({ onAuth }: { onAuth: (user: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const endpoint = mode === 'login' ? 'auth/login' : 'auth/register';
      const payload = mode === 'login' ? { email, password } : { name, email, password };
      const res = await api(endpoint, payload);
      onAuth(res.user);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-icon">
            <Leaf size={28} />
          </div>
          <div>
            <h1>Quincena</h1>
            <p>Finanzas personales por quincenas, privadas y bajo tu control.</p>
          </div>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Crear cuenta
          </button>
        </div>

        <form className="auth-form" onSubmit={submit}>
          {mode === 'register' && (
            <label>
              Nombre completo
              <input
                type="text"
                required
                autoComplete="name"
                placeholder="Ej. María Peña"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label>
            Correo electrónico
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="tu@correo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Contraseña
            <div className="password-wrap">
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="icon"
                aria-label="Mostrar u ocultar contraseña"
                onClick={() => setShowPass((v) => !v)}
              >
                {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>

          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}

          <button className="primary auth-submit" type="submit" disabled={busy}>
            {busy ? 'Procesando…' : mode === 'login' ? 'Entrar a mi espacio' : 'Crear mi espacio'}
          </button>
        </form>

        <div className="auth-footer">
          <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5, color: '#059669' }} />
          Cada usuario cuenta con su propia base de datos SQLite aislada.
        </div>
      </div>
    </div>
  );
}

type CommandEntry = {
  id: string;
  section: 'Acciones rápidas' | 'Módulos';
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number }>;
  run: () => void;
};

function CommandPalette({
  entries,
  close,
}: {
  entries: CommandEntry[];
  close: () => void;
}) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = entries.filter((item) =>
    (item.title + ' ' + item.subtitle + ' ' + item.section).toLocaleLowerCase().includes(q.toLocaleLowerCase())
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setIdx(0);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[idx]) {
        e.preventDefault();
        filtered[idx].run();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered, idx, close]);

  const actions = filtered.filter((e) => e.section === 'Acciones rápidas');
  const modules = filtered.filter((e) => e.section === 'Módulos');

  return (
    <div
      className="cmd-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="cmd-modal" role="dialog" aria-label="Paleta de comandos">
        <div className="cmd-input-row">
          <Search size={19} />
          <input
            ref={inputRef}
            placeholder="Ir a un módulo o ejecutar una acción rápida..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <kbd>ESC</kbd>
        </div>

        <div className="cmd-list">
          {!filtered.length && (
            <EmptyState
              compact
              icon={Search}
              title="Sin resultados"
              description={`No encontramos módulos ni acciones para "${q}".`}
            />
          )}

          {actions.length > 0 && (
            <>
              <div className="cmd-group-label">Acciones rápidas</div>
              {actions.map((item) => {
                const flatIndex = filtered.indexOf(item);
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={'cmd-item ' + (flatIndex === idx ? 'selected' : '')}
                    onMouseEnter={() => setIdx(flatIndex)}
                    onClick={() => {
                      item.run();
                      close();
                    }}
                  >
                    <div className="cmd-item-icon">
                      <Icon size={17} />
                    </div>
                    <div className="cmd-item-text">
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </div>
                  </button>
                );
              })}
            </>
          )}

          {modules.length > 0 && (
            <>
              <div className="cmd-group-label">Módulos</div>
              {modules.map((item) => {
                const flatIndex = filtered.indexOf(item);
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={'cmd-item ' + (flatIndex === idx ? 'selected' : '')}
                    onMouseEnter={() => setIdx(flatIndex)}
                    onClick={() => {
                      item.run();
                      close();
                    }}
                  >
                    <div className="cmd-item-icon">
                      <Icon size={17} />
                    </div>
                    <div className="cmd-item-text">
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="cmd-footer">
          <span>↑↓ para navegar · Enter para abrir</span>
          <span>Quincena · Acceso rápido</span>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [s, setS] = useState<State>(empty);
  const [page, setPage] = useState('Inicio');
  const [period, setPeriod] = useState(periodOf());
  const [query, setQuery] = useState('');
  const [drawer, setDrawer] = useState<{ action: string; title: string; initial: Row } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api('auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!user) {
      setS(empty);
      return;
    }
    api('state')
      .then(setS)
      .catch((e: any) => {
        if (e?.status === 401) {
          setUser(null);
        } else {
          setError(e.message);
        }
      });
  }, [user]);

  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(''), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);

  // Global Ctrl+K / Cmd+K shortcut + click-outside for topnav popovers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenMenu(null);
        setUserMenuOpen(false);
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpenMenu(null);
        setUserMenuOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  async function handleLogout() {
    try {
      await api('auth/logout', {});
    } catch {
      // ignore network errors on logout
    }
    setUser(null);
    setS(empty);
    setDrawer(null);
    setMoreOpen(false);
    setOpenMenu(null);
    setUserMenuOpen(false);
    setCmdOpen(false);
    setPage('Inicio');
  }

  if (!authReady) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ alignItems: 'center', padding: '44px 28px' }}>
          <div className="brand-icon" style={{ width: 48, height: 48 }}>
            <Leaf size={26} />
          </div>
          <p className="muted">Cargando tu espacio financiero…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={(u) => setUser(u)} />;
  }

  const open = (action: string, title: string, initial: Row = {}) => {
    setError('');
    setOpenMenu(null);
    setUserMenuOpen(false);
    setDrawer({ action, title, initial });
  };

  const act = async (action: string, payload: Row) => {
    setBusy(true);
    setError('');
    try {
      setS(await api('mutate', { action, payload }));
      setDrawer(null);
      setNotice('Cambios guardados correctamente.');
    } catch (e: any) {
      if (e?.status === 401) {
        setUser(null);
        return;
      }
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (action: string, id: string) => {
    if (confirm('¿Confirmas eliminar este registro?')) act(action, { id });
  };

  const go = (p: string) => {
    setPage(p);
    setQuery('');
    setFilter('all');
    setAccountFilter('all');
    setError('');
    setMoreOpen(false);
    setOpenMenu(null);
    setUserMenuOpen(false);
  };

  const acc = (id: string) => s.accounts.find((a) => a.id === id)?.name || '—';
  const current = s.tx.filter((t) => periodOf(t.date) === period);
  const income = sum(current.filter((t) => t.kind === 'income'));
  const expense = sum(current.filter((t) => t.kind === 'expense'));
  const plans = s.plans.filter((p) => p.period === period);
  const allocated = sum(plans);
  const balance = sum(s.accounts, 'balance');
  const reserved = sum(s.accounts, 'reserved');
  const free = sum(s.accounts, 'available');

  function spent(p: Row) {
    return sum(current.filter((t) => t.kind === 'expense' && t.account === p.account && t.category === p.category));
  }

  const remainingPlans = plans.reduce((n, p) => n + Math.max(0, p.amount - spent(p)), 0);
  const matches = (...values: any[]) => values.join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase());
  const planRows = plans.filter((p) => matches(p.category, acc(p.account)));
  const due = s.recurring.filter((r) => r.active && r.due <= today());

  const quick = (kind = 'expense') =>
    open('tx.create', kind === 'income' ? 'Nuevo ingreso' : kind === 'transfer' ? 'Transferir dinero' : 'Nuevo gasto', {
      kind,
      account: s.accounts[0]?.id,
      date: today(),
      category: kind === 'income' ? 'Salario' : 'Alimentación',
    });

  const button = (label: string, fn: () => void, secondary = false) => (
    <button className={secondary ? 'secondary' : 'primary'} onClick={fn}>
      <Plus size={17} />
      {label}
    </button>
  );

  const moneyCell = (n: number, kind: string) => (
    <b className={kind === 'expense' ? 'red' : kind === 'income' ? 'green' : 'blue'}>
      {kind === 'expense' ? '− ' : kind === 'income' ? '+ ' : ''}
      {money(n)}
    </b>
  );

  const txTable = (
    rows: Row[],
    actions = true,
    emptyState?: {
      icon?: React.ComponentType<{ size?: number }>;
      title: string;
      description: string;
      actionLabel?: string;
      onAction?: () => void;
    }
  ) => (
    <Table
      headers={['Fecha', 'Concepto / categoría', 'Cuenta', 'Tipo', 'Monto', ...(actions ? ['Acciones'] : [])]}
      emptyState={
        emptyState || {
          icon: ArrowLeftRight,
          title: 'Sin movimientos en esta quincena',
          description: 'Registra tu primer ingreso, gasto o transferencia para ver el historial aquí.',
          actionLabel: s.accounts.length ? 'Registrar primer movimiento' : 'Crear mi primera cuenta',
          onAction: s.accounts.length
            ? () => quick('income')
            : () => open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 }),
        }
      }
      rows={rows.map((t) => [
        fmtDate(t.date),
        <>
          <b>{t.note || t.category}</b>
          <small>{t.category}</small>
        </>,
        <>
          {acc(t.account)}
          {t.destination && <small>→ {acc(t.destination)}</small>}
        </>,
        <Badge tone={t.kind === 'expense' ? 'rose' : t.kind === 'transfer' ? 'indigo' : 'green'}>
          {({ expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' } as Row)[t.kind]}
        </Badge>,
        moneyCell(t.amount, t.kind),
        ...(actions
          ? [
              t.linked ? (
                <span className="muted">Vinculado</span>
              ) : (
                <button className="icon danger" title="Eliminar movimiento" onClick={() => remove('tx.delete', t.id)}>
                  <Trash2 size={15} />
                </button>
              ),
            ]
          : []),
      ])}
    />
  );

  const periodSelect = (
    <select aria-label="Quincena" value={period} onChange={(e) => setPeriod(e.target.value)}>
      {Array.from(
        new Set([
          period,
          ...Array.from({ length: 25 }, (_, i) => {
            const d = new Date();
            d.setDate(1);
            d.setMonth(d.getMonth() + Math.floor((i - 12) / 2));
            return d.toLocaleDateString('sv-SE').slice(0, 7) + (i % 2 ? '-16' : '-01');
          }),
        ])
      )
        .sort()
        .reverse()
        .map((p) => (
          <option key={p} value={p}>
            {p.slice(8) === '01' ? '1–15' : '16–fin'} ·{' '}
            {new Date(p + 'T12:00:00').toLocaleDateString('es', { month: 'long', year: 'numeric' })}
          </option>
        ))}
    </select>
  );

  const search = (
    <div className="search">
      <Search size={17} />
      <input placeholder="Buscar..." value={query} onChange={(e) => setQuery(e.target.value)} />
    </div>
  );

  const planTable = (
    <Table
      headers={['Categoría', 'Cuenta', 'Asignado', 'Gastado', 'Restante', 'Progreso', 'Acciones']}
      emptyState={{
        icon: ChartPie,
        title: 'Aún no hay asignaciones',
        description: 'Define cuánto planeas destinar a cada categoría en esta quincena para controlar tus límites.',
        actionLabel: 'Asignar primera categoría',
        onAction: () =>
          open('plan.save', 'Nueva asignación', {
            period,
            account: s.accounts[0]?.id,
            category: 'Alimentación',
          }),
      }}
      rows={planRows.map((p) => [
        <b>{p.category}</b>,
        acc(p.account),
        money(p.amount),
        <span className="red">{money(spent(p))}</span>,
        <b className={p.amount - spent(p) < 0 ? 'red' : 'green'}>{money(p.amount - spent(p))}</b>,
        <div className="progress-cell">
          <Progress value={pct(spent(p), p.amount)} />
          <small>{pct(spent(p), p.amount)}%</small>
        </div>,
        <div className="actions">
          <button
            className="secondary mini"
            onClick={() => open('plan.save', 'Editar asignación', { ...p, amount: p.amount / 100 })}
          >
            Editar
          </button>
          <button className="icon danger" onClick={() => remove('plan.delete', p.id)}>
            <Trash2 size={15} />
          </button>
        </div>,
      ])}
    />
  );

  function exportCsv() {
    const q = (v: any) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const safe = (v: any) => (/^[=+\-@\t\r]/.test(String(v)) ? "'" + v : v);
    const csv = [
      'Fecha,Tipo,Cuenta,Destino,Categoría,Concepto,Monto',
      ...s.tx.map((t) =>
        [t.date, t.kind, safe(acc(t.account)), safe(acc(t.destination)), safe(t.category), safe(t.note), t.amount / 100]
          .map(q)
          .join(',')
      ),
    ].join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quincena-movimientos.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function createBackup() {
    try {
      const r = await api('backup', {});
      setNotice('Respaldo guardado: ' + r.path);
    } catch (e: any) {
      if (e?.status === 401) {
        setUser(null);
        return;
      }
      setError(e.message);
    }
  }

  const commandEntries: CommandEntry[] = [
    {
      id: 'act-expense',
      section: 'Acciones rápidas',
      title: 'Registrar gasto',
      subtitle: 'Anotar una salida de dinero en una cuenta',
      icon: ArrowUpRight,
      run: () => quick('expense'),
    },
    {
      id: 'act-income',
      section: 'Acciones rápidas',
      title: 'Registrar ingreso',
      subtitle: 'Agregar salario u otro ingreso a una cuenta',
      icon: ArrowDownLeft,
      run: () => quick('income'),
    },
    {
      id: 'act-transfer',
      section: 'Acciones rápidas',
      title: 'Transferir entre cuentas',
      subtitle: 'Mover fondos sin afectar ingresos ni gastos',
      icon: ArrowLeftRight,
      run: () => quick('transfer'),
    },
    {
      id: 'act-account',
      section: 'Acciones rápidas',
      title: 'Nueva cuenta',
      subtitle: 'Agregar cuenta corriente, ahorro o efectivo',
      icon: Wallet,
      run: () => open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 }),
    },
    {
      id: 'act-csv',
      section: 'Acciones rápidas',
      title: 'Exportar movimientos a CSV',
      subtitle: 'Descargar historial compatible con Excel',
      icon: Download,
      run: exportCsv,
    },
    {
      id: 'act-backup',
      section: 'Acciones rápidas',
      title: 'Crear respaldo SQLite',
      subtitle: 'Guardar una copia consistente de tu base de datos',
      icon: ShieldCheck,
      run: createBackup,
    },
    ...allModules.map((m) => ({
      id: 'mod-' + m.name,
      section: 'Módulos' as const,
      title: m.name,
      subtitle: `${m.group} · ${m.shortDesc}`,
      icon: m.icon,
      run: () => go(m.name),
    })),
  ];

  let content: React.ReactNode;
  switch (page) {
    case 'Inicio':
      content = (
        <>
          <div className="welcome">
            <div>
              <div className="eyebrow">
                <CalendarDays size={16} /> QUINCENA ACTUAL
              </div>
              {periodSelect}
            </div>
            <div className="actions">
              <button className="secondary" onClick={() => quick('expense')}>
                <ArrowUpRight className="red" size={18} /> Gasto
              </button>
              <button className="secondary" onClick={() => quick('income')}>
                <ArrowDownLeft className="green" size={18} /> Ingreso
              </button>
              <button className="secondary" onClick={() => quick('transfer')}>
                <ArrowLeftRight className="blue" size={18} /> Transferencia
              </button>
            </div>
          </div>
          <div className="stats">
            <Stat label="Saldo libre en cuentas" value={money(free)} tone="accent" sub="Después de reservas de ahorro" />
            <Stat label="Total en cuentas" value={money(balance)} />
            <Stat label="Pendiente de presupuesto" value={money(remainingPlans)} />
            <Stat label="Ahorros reservados" value={money(reserved)} tone="soft-green" />
          </div>
          {!s.accounts.length && (
            <div className="banner">
              <div className="symbol">
                <Wallet size={22} />
              </div>
              <div>
                <b>Comienza con tu primera cuenta</b>
                <p>Agrega tu cuenta corriente, ahorros o efectivo para empezar a registrar tu quincena.</p>
              </div>
              {button('Crear mi primera cuenta', () =>
                open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 })
              )}
            </div>
          )}
          <div className="grid2">
            <section className="card">
              <div className="card-head">
                <h2>Próximos compromisos</h2>
                <button className="link" onClick={() => go('Pagos recurrentes')}>
                  Ver todos →
                </button>
              </div>
              {s.recurring.filter((r) => r.active).length ? (
                s.recurring
                  .filter((r) => r.active)
                  .slice(0, 5)
                  .map((r) => (
                    <div className="list-row" key={r.id}>
                      <div className={'symbol ' + (r.due <= today() ? 'amber' : '')}>
                        <CalendarDays size={18} />
                      </div>
                      <div>
                        <b>{r.name}</b>
                        <small>{fmtDate(r.due)}</small>
                      </div>
                      <b className="red">{money(r.amount)}</b>
                    </div>
                  ))
              ) : (
                <EmptyState
                  compact
                  icon={Repeat}
                  title="Sin compromisos programados"
                  description="Programa servicios o cuotas para recordarlos antes de su vencimiento."
                  actionLabel="Crear pago recurrente"
                  onAction={() =>
                    open('recurring.create', 'Nuevo pago recurrente', {
                      account: s.accounts[0]?.id,
                      frequency: 'mensual',
                      category: 'Servicios',
                      due: today(),
                    })
                  }
                />
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Saldos de cuentas</h2>
                <button className="link" onClick={() => go('Cuentas')}>
                  Ver cuentas →
                </button>
              </div>
              {s.accounts.length ? (
                s.accounts.map((a) => (
                  <div key={a.id} className="list-row">
                    <div className="symbol">
                      <Wallet size={18} />
                    </div>
                    <div>
                      <b>{a.name}</b>
                      <small>{a.kind}</small>
                    </div>
                    <b>{money(a.balance)}</b>
                  </div>
                ))
              ) : (
                <EmptyState
                  compact
                  icon={Wallet}
                  title="Aún no tienes cuentas"
                  description="Crea tu cuenta corriente, ahorro o efectivo para llevar el control de tus saldos."
                  actionLabel="Crear cuenta"
                  onAction={() => open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 })}
                />
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Presupuestos de la quincena</h2>
                <button className="link" onClick={() => go('Mi quincena')}>
                  Planificar →
                </button>
              </div>
              {plans.length ? (
                plans.slice(0, 5).map((p) => (
                  <div key={p.id} className="budget-line">
                    <div>
                      <b>{p.category}</b>
                      <span>
                        {money(spent(p))} / {money(p.amount)}
                      </span>
                    </div>
                    <Progress value={pct(spent(p), p.amount)} />
                  </div>
                ))
              ) : (
                <EmptyState
                  compact
                  icon={ChartPie}
                  title="Sin presupuestos esta quincena"
                  description="Asigna montos previstos por categoría antes de empezar a gastar."
                  actionLabel="Planificar quincena"
                  onAction={() => go('Mi quincena')}
                />
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Movimientos recientes</h2>
                <button className="link" onClick={() => go('Movimientos')}>
                  Ver todos →
                </button>
              </div>
              {s.tx.length ? (
                s.tx.slice(0, 5).map((t) => (
                  <div className="list-row" key={t.id}>
                    <div
                      className={
                        'symbol ' + (t.kind === 'expense' ? 'rose' : t.kind === 'transfer' ? 'indigo' : '')
                      }
                    >
                      {t.kind === 'expense' ? (
                        <ArrowUpRight size={18} />
                      ) : t.kind === 'income' ? (
                        <ArrowDownLeft size={18} />
                      ) : (
                        <ArrowLeftRight size={18} />
                      )}
                    </div>
                    <div>
                      <b>{t.note || t.category}</b>
                      <small>
                        {fmtDate(t.date)} · {acc(t.account)}
                      </small>
                    </div>
                    {moneyCell(t.amount, t.kind)}
                  </div>
                ))
              ) : (
                <EmptyState
                  compact
                  icon={ArrowLeftRight}
                  title="Sin movimientos todavía"
                  description="Registra tu primer ingreso o gasto para ver el flujo de tu dinero."
                  actionLabel="Registrar primer ingreso"
                  onAction={() =>
                    s.accounts.length
                      ? quick('income')
                      : open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 })
                  }
                />
              )}
            </section>
          </div>
        </>
      );
      break;

    case 'Movimientos':
      content = (
        <>
          <div className="stats">
            <Stat label="Ingresos de la quincena" value={money(income)} tone="soft-green" />
            <Stat label="Gastos de la quincena" value={money(expense)} tone="negative" />
            <Stat label="Flujo neto" value={money(income - expense)} tone="accent" />
          </div>
          <div className="toolbar">
            {search}
            {periodSelect}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Todos los tipos</option>
              <option value="income">Ingresos</option>
              <option value="expense">Gastos</option>
              <option value="transfer">Transferencias</option>
            </select>
            <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
              <option value="all">Todas las cuentas</option>
              {s.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button className="secondary" onClick={exportCsv}>
              <Download size={16} /> CSV
            </button>
          </div>
          {txTable(
            current.filter(
              (t) =>
                (filter === 'all' || filter === t.kind) &&
                (accountFilter === 'all' || t.account === accountFilter || t.destination === accountFilter) &&
                matches(t.category, t.note, acc(t.account))
            )
          )}
        </>
      );
      break;

    case 'Cuentas':
      content = (
        <>
          <div className="stats">
            <Stat label="Patrimonio en cuentas" value={money(balance)} tone="accent" />
            <Stat label="Disponible" value={money(free)} tone="soft-green" />
            <Stat label="Reservado" value={money(reserved)} />
          </div>
          <div className="section-head">
            <h2>Mis cuentas</h2>
            <div className="actions">
              {button('Transferir', () => quick('transfer'), true)}
              {button('Nueva cuenta', () =>
                open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 })
              )}
            </div>
          </div>
          {s.accounts.length ? (
            <div className="account-grid">
              {s.accounts.map((a) => (
                <section className="card account-card" key={a.id}>
                  <div className="card-head">
                    <div className="symbol">
                      <Wallet size={21} />
                    </div>
                    <Badge tone="gray">{a.kind}</Badge>
                  </div>
                  <h2>{a.name}</h2>
                  <small>Saldo actual</small>
                  <strong className="account-balance">{money(a.balance)}</strong>
                  <div className="split">
                    <span>
                      Libre <b>{money(a.available)}</b>
                    </span>
                    <span>
                      Reservado <b>{money(a.reserved)}</b>
                    </span>
                  </div>
                  <div className="actions">
                    <button className="secondary mini" onClick={() => open('account.rename', 'Editar cuenta', a)}>
                      Editar
                    </button>
                    <button
                      className="secondary mini"
                      onClick={() => {
                        go('Movimientos');
                        setAccountFilter(a.id);
                      }}
                    >
                      Movimientos
                    </button>
                    <button
                      className="icon danger"
                      title="Eliminar cuenta"
                      onClick={() => remove('account.delete', a.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                icon={Wallet}
                title="Crea tu primera cuenta"
                description="Registra tus cuentas bancarias, ahorros o efectivo para comenzar a gestionar tus finanzas."
                actionLabel="Crear mi primera cuenta"
                onAction={() => open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 })}
              />
            </div>
          )}
        </>
      );
      break;

    case 'Mi quincena':
    case 'Presupuestos': {
      const periodFunds = s.periodFunds || [];
      const fund = periodFunds.find((f) => f.period === period);
      const received = fund?.amount || 0;
      const fundSpent = plans.reduce((n, p) => n + spent(p), 0);
      content = (
        <>
          <div className="toolbar">
            {periodSelect}
            {search}
            <div className="spacer" />
            {button(
              'Ingresar dinero recibido',
              () =>
                open('fund.save', 'Dinero recibido de la quincena', {
                  period,
                  account: s.accounts[0]?.id,
                  amount: fund ? fund.amount / 100 : 0,
                }),
              true
            )}
            {button('Asignar dinero', () =>
              open('plan.save', 'Nueva asignación', {
                period,
                account: s.accounts[0]?.id,
                category: 'Transporte',
              })
            )}
          </div>
          <div className="stats">
            <Stat label="Dinero recibido" value={money(received)} tone="accent" />
            <Stat label="Total asignado" value={money(allocated)} tone="soft-green" />
            <Stat label="Gastado real" value={money(fundSpent)} tone="negative" />
            <Stat
              label="Disponible después de gastos"
              value={money(received - fundSpent)}
              tone={received < fundSpent ? 'negative' : ''}
            />
          </div>
          <div className="banner subtle">
            <AlertCircle size={20} />
            <span>
              {fund
                ? fund.applied
                  ? 'El ingreso ya fue aplicado a la cuenta seleccionada.'
                  : 'El ingreso permanece planificado hasta aplicar esta quincena. Los gastos reales se restan del disponible mostrado.'
                : 'Primero registra cuánto dinero recibirás en esta quincena y luego asigna los gastos por categoría.'}
            </span>
            {fund && !fund.applied && (
              <button
                className="primary mini"
                onClick={() => open('fund.apply', 'Aplicar ingreso a una cuenta', { period, account: fund.account, date: today() })}
              >
                <ArrowDownLeft size={16} /> Aplicar a cuenta
              </button>
            )}
          </div>
          {planTable}
          <section className="card">
            <h2>Distribución por categoría</h2>
            {plans.length ? (
              plans.map((p) => (
                <div key={p.id} className="budget-line">
                  <div>
                    <b>
                      {p.category} · {acc(p.account)}
                    </b>
                    <span>{money(p.amount)} asignado</span>
                  </div>
                  <Progress value={pct(spent(p), p.amount)} />
                  <small>
                    {money(spent(p))} gastado · {money(p.amount - spent(p))} restante
                  </small>
                </div>
              ))
            ) : (
              <EmptyState
                compact
                icon={CalendarDays}
                title="Sin distribución para esta quincena"
                description="Cuando asignes dinero a tus categorías verás aquí el desglose visual de tu progreso."
                actionLabel="Asignar dinero"
                onAction={() =>
                  open('plan.save', 'Nueva asignación', {
                    period,
                    account: s.accounts[0]?.id,
                    category: 'Alimentación',
                  })
                }
              />
            )}
          </section>
        </>
      );
      break;
    }

    case 'Prestaciones':
      content = <BenefitsCalculator />;
      break;

    case 'Deudas':
      content = (
        <>
          <div className="stats">
            <Stat label="Total adeudado" value={money(sum(s.debts))} />
            <Stat label="Total abonado" value={money(sum(s.debts, 'paid'))} tone="soft-green" />
            <Stat label="Pendiente" value={money(sum(s.debts) - sum(s.debts, 'paid'))} tone="negative" />
          </div>
          <div className="toolbar">
            {search}
            <div className="spacer" />
            {button('Nueva deuda', () => open('debt.create', 'Nueva deuda', { due: today() }))}
          </div>
          <Table
            headers={['Deuda', 'Vencimiento', 'Monto inicial', 'Abonado', 'Pendiente', 'Estado', 'Acciones']}
            emptyState={{
              icon: Layers,
              title: 'Sin deudas registradas',
              description: 'Registra préstamos, tarjetas o cuotas pendientes para dar seguimiento a cada abono.',
              actionLabel: 'Registrar primera deuda',
              onAction: () => open('debt.create', 'Nueva deuda', { due: today() }),
            }}
            rows={s.debts
              .filter((d) => matches(d.name))
              .map((d) => [
                <>
                  <b>{d.name}</b>
                  <small>{d.note}</small>
                </>,
                fmtDate(d.due),
                money(d.amount),
                money(d.paid),
                <b className="red">{money(d.amount - d.paid)}</b>,
                <Badge tone={d.paid === d.amount ? 'green' : d.due < today() ? 'rose' : 'amber'}>
                  {d.paid === d.amount ? 'Saldada' : d.due < today() ? 'Vencida' : 'Pendiente'}
                </Badge>,
                <button
                  className="secondary mini"
                  disabled={d.paid === d.amount}
                  onClick={() =>
                    open('debt.pay', 'Registrar abono', {
                      id: d.id,
                      account: s.accounts[0]?.id,
                      date: today(),
                      amount: (d.amount - d.paid) / 100,
                    })
                  }
                >
                  Abonar
                </button>,
              ])}
          />
        </>
      );
      break;

    case 'Ahorros':
      content = (
        <>
          <div className="stats">
            <Stat label="Ahorros reservados" value={money(reserved)} tone="accent" />
            <Stat label="Objetivo total" value={money(sum(s.goals, 'target'))} />
            <Stat label="Metas completadas" value={s.goals.filter((g) => g.saved === g.target).length} tone="soft-green" />
          </div>
          <div className="toolbar">
            {search}
            <div className="spacer" />
            {button('Nueva meta', () =>
              open('goal.create', 'Nueva meta de ahorro', { account: s.accounts[0]?.id, due: today() })
            )}
          </div>
          <Table
            headers={['Meta', 'Cuenta', 'Progreso', 'Fecha objetivo', 'Acciones']}
            emptyState={{
              icon: PiggyBank,
              title: 'Aún no tienes metas de ahorro',
              description: 'Reserva fondos dentro de tus cuentas para emergencias, viajes o proyectos.',
              actionLabel: 'Crear primera meta',
              onAction: () =>
                open('goal.create', 'Nueva meta de ahorro', { account: s.accounts[0]?.id, due: today() }),
            }}
            rows={s.goals
              .filter((g) => matches(g.name))
              .map((g) => [
                <b>{g.name}</b>,
                acc(g.account),
                <div className="progress-cell">
                  <span>
                    {money(g.saved)} de {money(g.target)}
                  </span>
                  <Progress value={pct(g.saved, g.target)} />
                  <small>{pct(g.saved, g.target)}%</small>
                </div>,
                fmtDate(g.due),
                <div className="actions">
                  <button
                    className="primary mini"
                    disabled={g.saved === g.target}
                    onClick={() => open('goal.contribute', 'Aportar a ' + g.name, { id: g.id })}
                  >
                    Aportar
                  </button>
                  <button
                    className="secondary mini"
                    disabled={!g.saved}
                    onClick={() => open('goal.release', 'Liberar reserva', { id: g.id })}
                  >
                    Liberar
                  </button>
                </div>,
              ])}
          />
          <div className="banner subtle">
            <AlertCircle size={19} />
            Los aportes reservan dinero dentro de una cuenta; no crean ingresos ni gastos.
          </div>
        </>
      );
      break;

    case 'Lista de deseos':
      content = (
        <>
          <div className="stats">
            <Stat label="Deseos pendientes" value={s.wishes.filter((w) => w.status === 'pending').length} />
            <Stat
              label="Costo estimado pendiente"
              value={money(sum(s.wishes.filter((w) => w.status === 'pending'), 'price'))}
            />
            <Stat label="Comprados" value={s.wishes.filter((w) => w.status === 'bought').length} tone="soft-green" />
          </div>
          <div className="toolbar">
            {search}
            <div className="spacer" />
            {button('Nuevo deseo', () =>
              open('wish.create', 'Nuevo deseo', { priority: 'Media', due: today() })
            )}
          </div>
          <Table
            headers={['Deseo', 'Precio estimado', 'Prioridad', 'Fecha objetivo', 'Estado', 'Acciones']}
            emptyState={{
              icon: Heart,
              title: 'Tu lista de deseos está vacía',
              description: 'Anota compras futuras con prioridad y conviértelas en gastos solo cuando decidas comprar.',
              actionLabel: 'Agregar primer deseo',
              onAction: () => open('wish.create', 'Nuevo deseo', { priority: 'Media', due: today() }),
            }}
            rows={s.wishes
              .filter((w) => matches(w.name))
              .map((w) => [
                <b>{w.name}</b>,
                money(w.price),
                <Badge tone={w.priority === 'Alta' ? 'rose' : w.priority === 'Media' ? 'amber' : 'gray'}>
                  {w.priority}
                </Badge>,
                fmtDate(w.due),
                <Badge tone={w.status === 'bought' ? 'green' : 'gray'}>
                  {w.status === 'bought' ? 'Comprado' : 'Pendiente'}
                </Badge>,
                w.status === 'pending' ? (
                  <div className="actions">
                    <button
                      className="secondary mini"
                      onClick={() =>
                        open('wish.buy', 'Registrar compra', {
                          id: w.id,
                          account: s.accounts[0]?.id,
                          amount: w.price / 100,
                          date: today(),
                        })
                      }
                    >
                      Comprar
                    </button>
                    <button className="icon danger" onClick={() => remove('wish.delete', w.id)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ) : (
                  '—'
                ),
              ])}
          />
        </>
      );
      break;

    case 'Pagos recurrentes':
      content = (
        <>
          <div className="stats">
            <Stat label="Vencidos o para hoy" value={money(sum(due))} tone="negative" />
            <Stat label="Pagos activos" value={s.recurring.filter((r) => r.active).length} />
            <Stat
              label="Pagos registrados"
              value={s.tx.filter((t) => t.linked?.startsWith('recurring:')).length}
              tone="soft-green"
            />
          </div>
          <div className="toolbar">
            {search}
            <div className="spacer" />
            {button('Crear pago recurrente', () =>
              open('recurring.create', 'Nuevo pago recurrente', {
                account: s.accounts[0]?.id,
                frequency: 'mensual',
                category: 'Servicios',
                due: today(),
              })
            )}
          </div>
          <Table
            headers={['Concepto', 'Vencimiento', 'Cuenta', 'Frecuencia', 'Monto', 'Estado', 'Acciones']}
            emptyState={{
              icon: Repeat,
              title: 'Sin pagos recurrentes',
              description: 'Organiza internet, alquiler, suscripciones o cuotas y confírmalos manualmente al pagar.',
              actionLabel: 'Programar pago recurrente',
              onAction: () =>
                open('recurring.create', 'Nuevo pago recurrente', {
                  account: s.accounts[0]?.id,
                  frequency: 'mensual',
                  category: 'Servicios',
                  due: today(),
                }),
            }}
            rows={s.recurring
              .filter((r) => matches(r.name, r.category))
              .map((r) => [
                <>
                  <b>{r.name}</b>
                  <small>{r.category}</small>
                </>,
                fmtDate(r.due),
                acc(r.account),
                r.frequency,
                money(r.amount),
                <Badge tone={!r.active ? 'gray' : r.due <= today() ? 'amber' : 'green'}>
                  {!r.active ? 'Pausado' : r.due <= today() ? 'Por pagar' : 'Programado'}
                </Badge>,
                <div className="actions">
                  <button
                    className="primary mini"
                    disabled={!r.active}
                    onClick={() => open('recurring.pay', 'Confirmar pago', { id: r.id, due: r.due, date: today() })}
                  >
                    Registrar pago
                  </button>
                  <button className="secondary mini" onClick={() => act('recurring.toggle', { id: r.id })}>
                    {r.active ? 'Pausar' : 'Activar'}
                  </button>
                </div>,
              ])}
          />
          <h2>Historial de pagos</h2>
          {txTable(
            s.tx.filter((t) => t.linked?.startsWith('recurring:')),
            false,
            {
              icon: Repeat,
              title: 'Aún no has confirmado pagos recurrentes',
              description: 'Cuando confirmes un pago programado aparecerá aquí su historial.',
            }
          )}
        </>
      );
      break;

    case 'Reportes': {
      const cats = s.categories
        .map((c) => ({ name: c, amount: sum(current.filter((t) => t.kind === 'expense' && t.category === c)) }))
        .filter((c) => c.amount > 0)
        .sort((a, b) => b.amount - a.amount);
      content = (
        <>
          <div className="toolbar">
            {periodSelect}
            <div className="spacer" />
            <button className="secondary" onClick={exportCsv}>
              <Download size={16} /> Exportar movimientos
            </button>
          </div>
          <div className="stats">
            <Stat label="Ingresos" value={money(income)} tone="soft-green" />
            <Stat label="Gastos" value={money(expense)} tone="negative" />
            <Stat label="Flujo neto" value={money(income - expense)} tone="accent" />
            <Stat label="Transferencias internas" value={money(sum(current.filter((t) => t.kind === 'transfer')))} />
          </div>
          <div className="grid2">
            <section className="card">
              <h2>Gastos por categoría</h2>
              {cats.length ? (
                cats.map((c) => (
                  <div className="budget-line" key={c.name}>
                    <div>
                      <b>{c.name}</b>
                      <span>{money(c.amount)}</span>
                    </div>
                    <Progress value={pct(c.amount, expense)} />
                  </div>
                ))
              ) : (
                <EmptyState
                  compact
                  icon={ChartNoAxesColumn}
                  title="Sin gastos en el período"
                  description="Registra gastos en esta quincena para ver cómo se distribuyen por categoría."
                  actionLabel="Registrar gasto"
                  onAction={() => quick('expense')}
                />
              )}
            </section>
            <section className="card">
              <h2>Ingresos vs. gastos</h2>
              <div className="chart">
                <div>
                  <div className="bar" style={{ height: Math.max(4, (100 * income) / Math.max(income, expense, 1)) + '%' }} />
                  <small>Ingresos</small>
                </div>
                <div>
                  <div
                    className="bar redbar"
                    style={{ height: Math.max(4, (100 * expense) / Math.max(income, expense, 1)) + '%' }}
                  />
                  <small>Gastos</small>
                </div>
              </div>
            </section>
          </div>
          <h2>Saldo de cuentas</h2>
          <Table
            headers={['Cuenta', 'Saldo', 'Reservado', 'Disponible']}
            emptyState={{
              icon: Wallet,
              title: 'Sin cuentas registradas',
              description: 'Crea una cuenta para visualizar aquí su resumen de saldos y reservas.',
              actionLabel: 'Crear cuenta',
              onAction: () => open('account.create', 'Nueva cuenta', { kind: 'corriente', opening: 0 }),
            }}
            rows={s.accounts.map((a) => [a.name, money(a.balance), money(a.reserved), money(a.available)])}
          />
        </>
      );
      break;
    }

    default:
      content = (
        <>
          <section className="card">
            <div className="card-head">
              <h2>Tu cuenta de usuario</h2>
              <button className="danger-btn mini" onClick={handleLogout}>
                <LogOut size={15} /> Cerrar sesión
              </button>
            </div>
            <div className="more-user" style={{ background: '#f8faf9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div className="user-avatar">{initialsOf(user.name)}</div>
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', fontSize: 14 }}>{user.name}</b>
                  <small style={{ marginTop: 1 }}>{user.email}</small>
                </div>
              </div>
              <Badge tone="green">Espacio aislado</Badge>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Categorías</h2>
              {button('Nueva categoría', () => open('category.create', 'Nueva categoría'))}
            </div>
            <div className="chips">
              {s.categories.map((c) => (
                <Badge key={c} tone="gray">
                  {c}
                </Badge>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Datos y respaldo</h2>
            <p className="muted" style={{ marginBottom: 16 }}>
              Guarda una copia consistente de tu base de datos SQLite personal o exporta tus movimientos a Excel (CSV).
            </p>
            <div className="actions">
              <button className="primary" onClick={createBackup}>
                <Download size={17} /> Crear respaldo SQLite
              </button>
              <button className="secondary" onClick={exportCsv}>
                <Download size={16} /> Exportar CSV
              </button>
            </div>
          </section>
        </>
      );
  }

  const activeGroup = navGroups.find((g) => g.items.some((item) => item.name === page)) || navGroups[0];
  const isMorePage = moreMobileItems.some((item) => item.name === page);

  return (
    <div className="app">
      {/* Floating Glassmorphism Top Navigation + Visual Mega-Menus */}
      <div className="topnav-shell" ref={navRef}>
        <header className="topnav">
          <button className="topnav-brand" onClick={() => go('Inicio')} title="Ir a Inicio">
            <div className="brand-icon">
              <Leaf size={20} />
            </div>
            <div className="brand-wordmark">
              <strong>Quincena</strong>
              <span>Finanzas</span>
            </div>
          </button>

          <nav className="topnav-pills" aria-label="Menú principal">
            {navGroups.map((group) => {
              const GroupIcon = group.icon;
              const isGroupActive = activeGroup.label === group.label;
              const isOpen = openMenu === group.label;
              return (
                <div
                  key={group.label}
                  className="pill-wrap"
                  onMouseEnter={() => setOpenMenu(group.label)}
                  onMouseLeave={() => setOpenMenu((cur) => (cur === group.label ? null : cur))}
                >
                  <button
                    type="button"
                    className={'pill-trigger ' + (isGroupActive ? 'active ' : '') + (isOpen ? 'open' : '')}
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenu(isOpen ? null : group.label)}
                  >
                    <GroupIcon size={16} />
                    <span>{group.label}</span>
                    <ChevronDown size={14} className="chev" />
                  </button>

                  {isOpen && (
                    <div className="mega-bridge">
                      <div className={'mega-menu ' + (group.items.length >= 4 ? 'wide' : '')}>
                        <div className="mega-head">{group.label}</div>
                        <div className="mega-grid">
                          {group.items.map((item) => {
                            const ItemIcon = item.icon;
                            const isCurrent = page === item.name;
                            return (
                              <button
                                key={item.name}
                                type="button"
                                className={'mega-item ' + (isCurrent ? 'active' : '')}
                                onClick={() => go(item.name)}
                              >
                                <div className="mega-icon">
                                  <ItemIcon size={18} />
                                </div>
                                <div className="mega-text">
                                  <strong>
                                    {item.name}
                                    {isCurrent && <span className="active-dot" />}
                                  </strong>
                                  <small>{item.shortDesc}</small>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="topnav-right">
            <button
              type="button"
              className="cmd-trigger"
              title="Búsqueda rápida (Ctrl+K)"
              onClick={() => {
                setOpenMenu(null);
                setUserMenuOpen(false);
                setCmdOpen(true);
              }}
            >
              <Search size={15} />
              <span>Buscar</span>
              <kbd>Ctrl K</kbd>
            </button>

            <button
              className="primary header-register-desktop"
              onClick={() => open('quick', 'Registrar movimiento')}
            >
              <Plus size={17} /> Registrar
            </button>

            <div className="avatar-wrap">
              <button
                type="button"
                className="avatar-trigger"
                aria-label="Menú de usuario"
                aria-expanded={userMenuOpen}
                onClick={() => {
                  setOpenMenu(null);
                  setUserMenuOpen((v) => !v);
                }}
              >
                <div className="user-avatar">{initialsOf(user.name)}</div>
                <ChevronDown size={14} />
              </button>

              {userMenuOpen && (
                <div className="user-popover">
                  <div className="user-popover-head">
                    <div className="user-avatar">{initialsOf(user.name)}</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{user.name}</strong>
                      <small>{user.email}</small>
                    </div>
                  </div>
                  <button type="button" className="user-popover-item" onClick={() => go('Configuración')}>
                    <Settings size={16} /> Configuración y respaldo
                  </button>
                  <button type="button" className="user-popover-item danger" onClick={handleLogout}>
                    <LogOut size={16} /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      </div>

      <main>
        <div className="body" key={page}>
          {/* 1-click contextual sibling tabs + date badge */}
          <div className="subnav-strip">
            <div className="subnav-tabs" role="tablist" aria-label={activeGroup.label}>
              {activeGroup.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.name}
                    role="tab"
                    aria-selected={page === item.name}
                    className={'subnav-tab ' + (page === item.name ? 'active' : '')}
                    onClick={() => go(item.name)}
                  >
                    <Icon size={14} />
                    {item.name}
                  </button>
                );
              })}
            </div>
            <span className="date-label">
              <CalendarDays size={15} />
              {fmtDate(today())}
            </span>
          </div>

          <div className="page-title">
            <div>
              <h1>{page}</h1>
              <p>{descriptions[page]}</p>
            </div>
          </div>

          {error && !drawer && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          {content}
          <footer>Quincena · Finanzas personales, a tu ritmo.</footer>
        </div>
      </main>

      {/* Native Mobile Bottom Bar (< 768px) */}
      <nav className="bottom-nav" aria-label="Navegación principal">
        <button className={'bottom-nav-item ' + (page === 'Inicio' ? 'active' : '')} onClick={() => go('Inicio')}>
          <Home size={20} />
          <span>Inicio</span>
        </button>
        <button
          className={'bottom-nav-item ' + (page === 'Movimientos' ? 'active' : '')}
          onClick={() => go('Movimientos')}
        >
          <ArrowLeftRight size={20} />
          <span>Movimientos</span>
        </button>
        <button
          className="bottom-nav-fab"
          aria-label="Registrar movimiento"
          onClick={() => open('quick', 'Registrar movimiento')}
        >
          <Plus size={26} />
        </button>
        <button
          className={'bottom-nav-item ' + (page === 'Mi quincena' ? 'active' : '')}
          onClick={() => go('Mi quincena')}
        >
          <CalendarDays size={20} />
          <span>Mi quincena</span>
        </button>
        <button
          className={'bottom-nav-item ' + (moreOpen || isMorePage ? 'active' : '')}
          onClick={() => setMoreOpen(true)}
        >
          <LayoutGrid size={20} />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile "Más" Bottom Sheet */}
      {moreOpen && (
        <div
          className="more-sheet-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="more-sheet">
            <div className="sheet-handle" />
            <div className="card-head" style={{ marginBottom: 0 }}>
              <h2>Más módulos</h2>
              <button className="icon" onClick={() => setMoreOpen(false)} aria-label="Cerrar menú">
                <X size={20} />
              </button>
            </div>
            <div className="more-grid">
              {moreMobileItems.map(({ name, icon: Icon }) => (
                <button key={name} className={'more-item ' + (page === name ? 'active' : '')} onClick={() => go(name)}>
                  <Icon size={19} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            <div className="more-user">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div className="user-avatar">{initialsOf(user.name)}</div>
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', fontSize: 13.5 }}>{user.name}</b>
                  <small style={{ marginTop: 1 }}>{user.email}</small>
                </div>
              </div>
              <button className="danger-btn mini" onClick={handleLogout}>
                <LogOut size={15} /> Salir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Command Palette (Ctrl+K) */}
      {cmdOpen && <CommandPalette entries={commandEntries} close={() => setCmdOpen(false)} />}

      {notice && (
        <div className="toast">
          <Check size={18} />
          <span>{notice}</span>
          <button className="icon" onClick={() => setNotice('')}>
            <X size={16} />
          </button>
        </div>
      )}

      {drawer && (
        <Drawer
          key={drawer.action + drawer.title}
          config={drawer}
          s={s}
          busy={busy}
          error={error}
          close={() => {
            setDrawer(null);
            setError('');
          }}
          save={act}
          quick={quick}
        />
      )}
    </div>
  );
}

function Drawer({
  config,
  s,
  busy,
  error,
  close,
  save,
  quick,
}: {
  config: { action: string; title: string; initial: Row };
  s: State;
  busy: boolean;
  error: string;
  close: () => void;
  save: (a: string, p: Row) => void;
  quick: (k: string) => void;
}) {
  const [v, setV] = useState<Row>(config.initial);
  const set = (k: string, val: any) => setV((p) => ({ ...p, [k]: val }));

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);

  const input = (k: string, label: string, type = 'text', required = true) => (
    <label>
      {label}
      <input
        autoComplete="off"
        required={required}
        type={type}
        min={type === 'number' ? '0' : undefined}
        step={type === 'number' ? '0.01' : undefined}
        value={v[k] ?? ''}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );

  const select = (k: string, label: string, opts: { value: string; label: string }[]) => (
    <label>
      {label}
      <select required value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)}>
        <option value="">Selecciona...</option>
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  const opts = (arr: string[]) => arr.map((x) => ({ value: x, label: x }));
  const accounts = s.accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.available)} libre` }));
  const acct = (k = 'account', label = 'Cuenta') => select(k, label, accounts);
  const amt = (k = 'amount', label = 'Monto (RD$)') => input(k, label, 'number');
  const cat = () => select('category', 'Categoría', opts(s.categories));

  const periodOptions = Array.from({ length: 24 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + Math.floor((i - 12) / 2));
    const value = d.toLocaleDateString('sv-SE').slice(0, 7) + (i % 2 ? '-16' : '-01');
    const label = value.slice(8) === '01' ? '1–15 · ' : '16–fin · ';
    return {
      value,
      label: label + new Date(value + 'T12:00:00').toLocaleDateString('es', { month: 'long', year: 'numeric' }),
    };
  });

  let fields: React.ReactNode;
  switch (config.action) {
    case 'quick':
      fields = (
        <div className="quick-options">
          {[
            ['expense', 'Registrar gasto', ArrowUpRight, 'red'],
            ['income', 'Registrar ingreso', ArrowDownLeft, 'green'],
            ['transfer', 'Transferir entre cuentas', ArrowLeftRight, 'blue'],
          ].map(([k, l, I, cls]) => {
            const Icon = I as typeof ArrowLeftRight;
            return (
              <button type="button" className="secondary" key={String(k)} onClick={() => quick(String(k))}>
                <Icon size={22} className={String(cls)} />
                {String(l)}
              </button>
            );
          })}
        </div>
      );
      break;
    case 'tx.create':
      fields = (
        <>
          {select('kind', 'Tipo', [
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Ingreso' },
            { value: 'transfer', label: 'Transferencia' },
          ])}
          {amt()}
          {acct('account', v.kind === 'transfer' ? 'Cuenta origen' : 'Cuenta')}
          {v.kind === 'transfer' ? acct('destination', 'Cuenta destino') : cat()}
          {input('date', 'Fecha', 'date')}
          {input('note', 'Concepto (opcional)', 'text', false)}
        </>
      );
      break;
    case 'account.create':
      fields = (
        <>
          {input('name', 'Nombre')}
          {select('kind', 'Tipo de cuenta', opts(['corriente', 'ahorro', 'efectivo']))}
          {amt('opening', 'Saldo inicial (RD$)')}
        </>
      );
      break;
    case 'account.rename':
    case 'category.create':
      fields = input('name', 'Nombre');
      break;
    case 'plan.save':
      fields = (
        <>
          {select('period', 'Quincena', periodOptions)}
          {acct()}
          {cat()}
          {amt('amount', 'Monto asignado (RD$)')}
        </>
      );
      break;
    case 'fund.save':
      fields = (
        <>
          {select('period', 'Quincena', periodOptions)}
          {amt('amount', 'Dinero recibido (RD$)')}
          {acct()}
        </>
      );
      break;
    case 'fund.apply':
      fields = (
        <>
          {acct()}
          {input('date', 'Fecha de aplicación', 'date')}
          <p className="muted">
            Se registrará el ingreso completo recibido como movimiento real y no podrá aplicarse otra vez.
          </p>
        </>
      );
      break;
    case 'debt.create':
      fields = (
        <>
          {input('name', 'Nombre de la deuda')}
          {amt()}
          {input('due', 'Fecha de vencimiento', 'date')}
          {input('note', 'Nota (opcional)', 'text', false)}
        </>
      );
      break;
    case 'debt.pay':
    case 'wish.buy':
      fields = (
        <>
          {amt()}
          {acct()}
          {input('date', 'Fecha', 'date')}
        </>
      );
      break;
    case 'goal.create':
      fields = (
        <>
          {input('name', 'Nombre de la meta')}
          {amt('target', 'Objetivo (RD$)')}
          {acct()}
          {input('due', 'Fecha objetivo', 'date')}
        </>
      );
      break;
    case 'goal.contribute':
    case 'goal.release':
      fields = (
        <>
          {amt()}
          <p className="muted">Esta operación ajusta la reserva, no el saldo de la cuenta.</p>
        </>
      );
      break;
    case 'wish.create':
      fields = (
        <>
          {input('name', 'Nombre')}
          {amt('price', 'Precio estimado (RD$)')}
          {select('priority', 'Prioridad', opts(['Alta', 'Media', 'Baja']))}
          {input('due', 'Fecha objetivo', 'date')}
        </>
      );
      break;
    case 'recurring.create':
      fields = (
        <>
          {input('name', 'Concepto')}
          {amt()}
          {acct()}
          {cat()}
          {select('frequency', 'Periodicidad', opts(['semanal', 'quincenal', 'mensual']))}
          {input('due', 'Próximo vencimiento', 'date')}
        </>
      );
      break;
    case 'recurring.pay':
      fields = (
        <>
          <p>Se registrará un gasto en la cuenta configurada y se actualizará el próximo vencimiento.</p>
          {input('date', 'Fecha de pago', 'date')}
        </>
      );
      break;
  }

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <form
        className="drawer"
        onSubmit={(e) => {
          e.preventDefault();
          save(config.action, v);
        }}
      >
        <div className="drawer-header">
          <div>
            <div className="eyebrow">QUINCENA</div>
            <h2>{config.title}</h2>
          </div>
          <button type="button" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <div className="drawer-body">
          {fields}
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
        </div>
        {config.action !== 'quick' && (
          <div className="drawer-footer">
            <button type="button" className="secondary" onClick={close}>
              Cancelar
            </button>
            <button className="primary" disabled={busy} type="submit">
              <Check size={18} />
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed silently in unsupported environments
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
