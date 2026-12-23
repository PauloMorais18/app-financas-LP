import { LoginPage } from "./features/auth/LoginPage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Brush,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  Contact,
  ClipboardList,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  FileText,
  Home,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Lock,
  Menu,
  Pencil,
  Package,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  User,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import { api, errorMessage } from "./services/api";
import { supabase } from "./services/supabase";
import type {
  AppUser,
  Company,
  Client,
  Color,
  Group,
  IncomeSource,
  Order,
  OrderInput,
  OrderProductItem,
  Product,
  Transaction,
  TransactionInput,
} from "./types";
import { dateBR, money } from "./utils/format";
import "./catalog.css";
import ConsignmentsPage from "./features/consignments/ConsignmentsPage";
import ProductionBoard from "./features/production/ProductionBoard";
import MarketplacesPage from "./features/marketplaces/MarketplacesPage";

const APP_BUILD_ID = "group-sharing-debug-v1";

const transactionSchema = z.object({
  userId: z.string().min(1, "Selecione o usuário"),
  groupId: z.string().min(1, "Selecione o grupo"),
  sourceId: z.string().optional(),
  date: z.string().min(1, "Informe a data"),
  description: z.string().trim().min(2, "Informe o título"),
  value: z.coerce.number().positive("Informe um valor válido"),
  recurring: z.boolean(),
  observation: z.string().max(500).optional(),
  category: z.string(),
  paymentMethod: z.string(),
  status: z.enum(["paid", "pending", "cancelled"]),
  type: z.enum(["income", "expense"]),
  vehicle: z.string().optional(),
  counterparty: z.string().optional(),
  account: z.string().optional(),
  dueDate: z.string().optional(),
  paymentDate: z.string().optional(),
});
type Toast = { message: string; error?: boolean };
type Session = {
  authenticatedUserId: string;
  authenticatedEmail: string;
  users: AppUser[];
  activeUserId: string;
  activeUser?: AppUser;
  setActiveUserId: (id: string) => void;
  groups: Group[];
  activeGroupId: string;
  activeGroup?: Group;
  setActiveGroupId: (id: string) => void;
  reloadGroups: () => void;
  reloadUsers: () => void;
  logout: () => void;
};
const SessionContext = createContext<Session | null>(null);
const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Sessão indisponível");
  return value;
};
const query = (params: Record<string, string>) =>
  new URLSearchParams(
    Object.entries(params).filter(([, value]) => value),
  ).toString();
const todayBrasilia = () => {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

type TransactionPreferences = Pick<
  TransactionInput,
  "sourceId" | "recurring" | "category" | "paymentMethod" | "status"
>;
const preferenceKey = (userId: string) =>
  `finanbase-transaction-preferences:${userId}`;
const incomeSourceKey = (userId: string) => `finanbase-income-source:${userId}`;
const defaultPreferences: TransactionPreferences = {
  sourceId: "",
  recurring: false,
  category: "Outros",
  paymentMethod: "Não informado",
  status: "paid",
};
const readPreferences = (userId: string): TransactionPreferences => {
  if (!userId) return defaultPreferences;
  try {
    const cached = JSON.parse(localStorage.getItem(preferenceKey(userId)) || "{}");
    return {
      ...defaultPreferences,
      ...cached,
      sourceId: cached.sourceId || localStorage.getItem(incomeSourceKey(userId)) || "",
    };
  } catch {
    return defaultPreferences;
  }
};
const savePreferences = (
  userId: string,
  preferences: TransactionPreferences,
) => {
  if (userId)
    localStorage.setItem(preferenceKey(userId), JSON.stringify(preferences));
  if (userId && preferences.sourceId)
    localStorage.setItem(incomeSourceKey(userId), preferences.sourceId);
};

type AuthUser = { id: string; name: string; email?: string };
export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser>(),
    [checking, setChecking] = useState(true);
  useEffect(() => {
    api.get<{ user: AuthUser }>("/auth/session")
      .then((response) => setAuthUser(response.data.user))
      .catch(() => setAuthUser(undefined))
      .finally(() => setChecking(false));
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setAuthUser(undefined);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const logout = async () => {
    try { await api.post("/auth/logout"); } finally { setAuthUser(undefined); }
  };
  if (checking) return <div className="auth-loading"><span>FB</span><p>Carregando...</p></div>;
  if (!authUser || sessionStorage.getItem("finanbase-recovery")) return <LoginPage onLogin={setAuthUser} />;
  return <AuthenticatedApp authUser={authUser} logout={logout} />;
}


function AuthenticatedApp({ authUser, logout }: { authUser: AuthUser; logout: () => void }) {
  const [toast, setToast] = useState<Toast>();
  const groupsLoad = useLoad<Group[]>("/groups", []);
  const [storedGroupId, setStoredGroupId] = useState(() => localStorage.getItem("finanbase-group") || "");
  const activeGroupId = groupsLoad.data.some((group) => group.id === storedGroupId)
    ? storedGroupId : groupsLoad.data.find((group) => group.isDefault)?.id || groupsLoad.data[0]?.id || "";
  const usersLoad = useLoad<AppUser[]>(activeGroupId ? `/users?${query({ groupId: activeGroupId })}` : "/users", []);
  const [storedUserId, setStoredUserId] = useState(
    () => localStorage.getItem("finanbase-user") || authUser.id,
  );
  const activeUserId = usersLoad.data.some((user) => user.id === storedUserId)
    ? storedUserId
    : usersLoad.data.find((user) => user.id === authUser.id)?.id || usersLoad.data[0]?.id || "";
  useEffect(() => {
    console.info("[Finanbase][sessão]", {
      build: APP_BUILD_ID,
      authenticatedUserId: authUser.id,
      activeGroupId,
      activeUserId,
      accessibleGroups: groupsLoad.data.map((group) => ({ id: group.id, name: group.name })),
      visibleUsers: usersLoad.data.map((user) => ({ id: user.id, name: user.name })),
    });
  }, [authUser.id, activeGroupId, activeUserId, groupsLoad.data, usersLoad.data]);
  useEffect(() => {
    if (activeUserId && storedUserId !== activeUserId) {
      setStoredUserId(activeUserId);
      localStorage.setItem("finanbase-user", activeUserId);
    }
  }, [activeUserId, storedUserId]);
  const setActiveUserId = (id: string) => {
    setStoredUserId(id);
    localStorage.setItem("finanbase-user", id);
  };
  useEffect(() => {
    if (activeGroupId && storedGroupId !== activeGroupId) {
      setStoredGroupId(activeGroupId);
      localStorage.setItem("finanbase-group", activeGroupId);
    }
  }, [activeGroupId, storedGroupId]);
  const setActiveGroupId = (id: string) => {
    setStoredGroupId(id);
    localStorage.setItem("finanbase-group", id);
  };
  const notify = (message: string, error = false) => {
    setToast({ message, error });
    setTimeout(() => setToast(undefined), 3200);
  };
  const session = {
    authenticatedUserId: authUser.id,
    authenticatedEmail: authUser.email || "",
    users: usersLoad.data,
    activeUserId,
    activeUser: usersLoad.data.find((user) => user.id === activeUserId),
    setActiveUserId,
    groups: groupsLoad.data,
    activeGroupId,
    activeGroup: groupsLoad.data.find((group) => group.id === activeGroupId),
    setActiveGroupId,
    reloadGroups: groupsLoad.reload,
    reloadUsers: usersLoad.reload,
    logout,
  };
  return (
    <SessionContext.Provider value={session}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="dashboard" element={<Navigate to="/" replace />} />
          <Route path="usuarios" element={<Navigate to="/perfil" replace />} />
          <Route path="perfil" element={<UserManagement notify={notify} />} />
          <Route path="grupos" element={<GroupManagement notify={notify} />} />
          <Route
            path="fontes-renda"
            element={<IncomeSources notify={notify} />}
          />
          <Route
            path="ganhos"
            element={<Movements type="income" notify={notify} />}
          />
          <Route
            path="despesas"
            element={<Movements type="expense" notify={notify} />}
          />
          <Route
            path="ganhos/novo"
            element={<MovementForm type="income" notify={notify} />}
          />
          <Route
            path="despesas/nova"
            element={<MovementForm type="expense" notify={notify} />}
          />
          <Route path="pedidos" element={<OrderQueue notify={notify} />} />
          <Route path="consignados" element={<ConsignmentsPage key={activeGroupId} groupId={activeGroupId} notify={notify} />} />
          <Route path="ordem-producao" element={<ProductionPage notify={notify} />} />
          <Route path="marketplaces" element={<MarketplacesPage key={activeGroupId} groupId={activeGroupId} canManage={groupsLoad.data.find(group => group.id === activeGroupId)?.ownerId === authUser.id} notify={notify} />} />
          <Route path="pedidos/novo" element={<OrderForm notify={notify} />} />
          <Route path="pedidos/:id" element={<OrderForm notify={notify} />} />
          <Route path="relatorios" element={<WorkshopReports />} />
          <Route path="cadastros/clientes" element={<CatalogManagement kind="clients" notify={notify} />} />
          <Route path="cadastros/produtos" element={<CatalogManagement kind="products" notify={notify} />} />
          <Route
            path="movimentacoes/:id"
            element={<MovementForm notify={notify} />}
          />
          <Route
            path="configuracoes"
            element={<Configuration notify={notify} />}
          />

        </Route>
      </Routes>
      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`}>
          {toast.message}
        </div>
      )}
    </SessionContext.Provider>
  );
}

function Layout() {
  const [open, setOpen] = useState(false),
    [registrationsOpen, setRegistrationsOpen] = useState(false),
    [movementsOpen, setMovementsOpen] = useState(false),
    { authenticatedUserId, users, activeUserId, activeUser, setActiveUserId, groups, activeGroupId, activeGroup, setActiveGroupId, logout } = useSession();
  return (
    <div className="shell">
      <aside className={open ? "open" : ""}>
        <div className="brand">
          <span>FB</span>
          <div>
            <b>Finanbase</b>
            <small>Finance</small>
          </div>
          <button onClick={() => setOpen(false)} aria-label="Fechar menu">
            <X />
          </button>
        </div>
        <nav onClick={() => setOpen(false)}>
          <NavLink to="/" end>
            <Home />
            Dashboard
          </NavLink>
          <NavLink to="/pedidos">
            <ClipboardList />
            Pedidos
          </NavLink>
          <NavLink to="/consignados"><Package />Consignados</NavLink>
          <NavLink to="/ordem-producao"><FileText />Ordem de produção</NavLink>
          <NavLink to="/marketplaces" className="marketplaces-link">
            <svg className="shopee-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M4 7h16l1 15H3L4 7Z" />
              <path d="M8 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M14.7 11.3c-.8-.7-3.8-1.2-4.5.4-1.1 2.6 5.1 1.7 4.2 4.5-.6 1.8-3.8 1.7-5.1.6" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span>Marketplaces</span>
            <svg className="mercado-livre-icon" viewBox="0 0 32 24" aria-hidden="true" focusable="false">
              <ellipse cx="16" cy="12" rx="15" ry="10" fill="#ffe600" stroke="#d4ad00" />
              <path d="m3 10 5-3 5 2 4-1 5 1 7 3-5 5-4 2-3-1-2 1-3-2-3-1-3-4m7-3-3 3c-1 2 1 3 3 2l3-2 6 5m-10-1 4 3m0-4 4 3" fill="#fff" stroke="#293b68" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </NavLink>
          <button className="nav-parent" aria-expanded={movementsOpen} aria-controls="movements-menu" onClick={(event) => { event.stopPropagation(); setMovementsOpen(value => !value); }}>
            <WalletCards /> Movimentações <span>{movementsOpen ? "−" : "+"}</span>
          </button>
          {movementsOpen && <div className="nav-children" id="movements-menu">
            <NavLink to="/ganhos"><ArrowUpRight />Ganhos</NavLink>
            <NavLink to="/despesas"><ArrowDownLeft />Despesas</NavLink>
          </div>}
          {activeGroup?.workshopContracted && activeGroup.workshopEnabled && <NavLink to="/relatorios"><FileText />RelatÃ³rios</NavLink>}
          <button className="nav-parent" onClick={(event) => { event.stopPropagation(); setRegistrationsOpen((value) => !value); }}>
            <Database /> Cadastros <span>{registrationsOpen ? "−" : "+"}</span>
          </button>
          {registrationsOpen && <div className="nav-children">
            <NavLink to="/cadastros/clientes"><Contact />Clientes</NavLink>
            <NavLink to="/cadastros/produtos"><Package />Produtos</NavLink>
          </div>}
          <NavLink to="/grupos">
            <Users />
            Grupos
          </NavLink>
          <NavLink to="/configuracoes">
            <Settings />
            Configurações
          </NavLink>
        </nav>
        <div className="user-card">
          <NavLink to="/perfil" className="user-card-profile" onClick={() => setOpen(false)} aria-label="Abrir meu perfil" title="Abrir meu perfil">
            <span>{users.find(user => user.id === authenticatedUserId)?.name?.[0] || "?"}</span>
            <div>
              <b>{users.find(user => user.id === authenticatedUserId)?.name || "Meu perfil"}</b>
              <small>Ver meu perfil</small>
            </div>
          </NavLink>
          <button className="logout-button" onClick={logout} aria-label="Sair" title="Sair"><LogOut /></button>
        </div>
      </aside>
      <div className="content">
        <header className="app-header">
          <button
            className="menu"
            onClick={() => setOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu />
          </button>
          <div className="welcome">
            <b>Olá, {activeUser?.name || "usuário"} 👋</b>
            <small>Resumo financeiro do usuário selecionado.</small>
          </div>
          <div className="session-controls">
          <label className="session-picker">
            <Users />
            <select
              value={activeGroupId}
              onChange={(event) => setActiveGroupId(event.target.value)}
              aria-label="Grupo ativo"
            >
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
          <label className="session-picker">
            <User />
            <select
              value={activeUserId}
              onChange={(event) => setActiveUserId(event.target.value)}
              aria-label="Usuário ativo"
            >
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
          <NavLink to="/perfil" className="edit-user" aria-label="Editar usuário selecionado" title="Editar usuário"><Pencil /></NavLink>
          </div>
          <NavLink to="/despesas/nova" className="primary header-action">
            <Plus />
            Nova movimentação
          </NavLink>
        </header>
        <main>
          <Outlet />
        </main>
      </div>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
    </div>
  );
}

function useLoad<T>(url: string, initial: T) {
  const [data, setData] = useState(initial),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reload = useCallback(() => {
    setLoading(true);
    setError("");
    console.info("[Finanbase][consulta]", { build: APP_BUILD_ID, url });
    api
      .get<T>(url)
      .then((response) => {
        const result = response.data as unknown;
        const count = Array.isArray(result) ? result.length : Array.isArray((result as {data?:unknown[]})?.data) ? (result as {data:unknown[]}).data.length : undefined;
        console.info("[Finanbase][resposta]", { build: APP_BUILD_ID, url, count });
        setData(response.data);
      })
      .catch((reason) => {
        console.error("[Finanbase][erro]", { build: APP_BUILD_ID, url, message: errorMessage(reason) });
        setError(errorMessage(reason));
      })
      .finally(() => setLoading(false));
  }, [url]);
  useEffect(reload, [reload]);
  useEffect(() => {
    if (!url.startsWith("/orders?")) return;
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    window.addEventListener("orders-updated", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("orders-updated", refresh); };
  }, [url, reload]);
  return { data, loading, error, reload };
}

function Dashboard() {
  const { activeUserId, activeGroupId } = useSession(),
    sources = useLoad<IncomeSource[]>(`/income-sources?${query({ groupId: activeGroupId })}`, []),
    [sourceId, setSourceId] = useState(() => localStorage.getItem(incomeSourceKey(activeUserId)) || ""),
    params = query({ groupId: activeGroupId, sourceId }),
    summary = useLoad(`/dashboard/summary?${params}`, {
      balance: 0,
      income: 0,
      expense: 0,
      pending: 0,
      count: 0,
    }),
    charts = useLoad<{
      monthly: { name: string; income: number; expense: number }[];
      evolution: { date: string; balance: number; createdAt?: string }[];
    }>(`/dashboard/charts?${params}`, { monthly: [], evolution: [] }),
    recent = useLoad<{ data: Transaction[] }>(
      `/transactions?${query({ groupId: activeGroupId, sourceId, limit: "5" })}`,
      { data: [] },
    );
  useEffect(() => {
    const cached = localStorage.getItem(incomeSourceKey(activeUserId)) || "";
    const valid = !cached || sources.data.some((source) => source.id === cached && source.active);
    setSourceId(valid ? cached : "");
  }, [activeUserId, sources.data]);
  const selectSource = (value: string) => {
    setSourceId(value);
    localStorage.setItem(incomeSourceKey(activeUserId), value);
  };
  return (
    <div className="dashboard-bank">
      <PageHeading
        title="Dashboard"
        subtitle="Controle ganhos e despesas por usuário e fonte de renda."
      >
        <label className="dashboard-source">
          <span>Fonte de renda</span>
          <select value={sourceId} onChange={(event) => selectSource(event.target.value)}>
            <option value="">Todas as fontes</option>
            {sources.data.filter((source) => source.active).map((source) => (
              <option key={source.id} value={source.id}>{source.name}</option>
            ))}
          </select>
        </label>
      </PageHeading>
      {summary.error && <div className="notice error">{summary.error}</div>}
      <section className="kpis">
        <Kpi
          featured
          label="Saldo atual"
          value={summary.data.balance}
          icon={<WalletCards />}
        />
        <Kpi
          label="Ganhos no período"
          value={summary.data.income}
          icon={<ArrowUpRight />}
          tone="green"
        />
        <Kpi
          label="Despesas no período"
          value={summary.data.expense}
          icon={<ArrowDownLeft />}
          tone="red"
        />
      </section>
      <section className="charts">
        <article className="card chart">
          <CardTitle
            title="Fluxo financeiro"
            subtitle="Ganhos e despesas por mês"
          />
          <ResponsiveContainer width="100%" height={270}>
            <BarChart data={[...charts.data.monthly].sort((a, b) => a.name.localeCompare(b.name))}>
              <CartesianGrid vertical={false} stroke="#eef1f5" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} />
              <YAxis hide />
              <Tooltip formatter={(value: number) => money.format(value)} />
              <Bar
                dataKey="income"
                name="Ganhos"
                fill="#2161f5"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="expense"
                name="Despesas"
                fill="#ff5c6c"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </article>
        <BalanceChart data={charts.data.evolution} />
      </section>
      <article className="card recent">
        <CardTitle
          title="Movimentações recentes"
          subtitle="Últimos registros do usuário"
          action={
            <NavLink to="/despesas">
              Ver todas <ArrowRight />
            </NavLink>
          }
        />
        <TransactionRows data={recent.data.data} />
      </article>
    </div>
  );
}
function Kpi({
  label,
  value,
  icon,
  tone = "blue",
  featured,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone?: string;
  featured?: boolean;
}) {
  return (
    <article className={`card kpi ${featured ? "featured" : ""}`}>
      <span className={`kpi-icon ${tone}`}>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{money.format(value)}</strong>
        {featured && <em>Usuário selecionado</em>}
      </div>
    </article>
  );
}

function Movements({
  type,
  notify,
}: {
  type: "income" | "expense";
  notify: (message: string, error?: boolean) => void;
}) {
  const { activeUserId, activeGroupId } = useSession(),
    income = type === "income",
    copy = income
      ? {
          title: "Ganhos",
          subtitle: "Registre tudo que entra.",
          new: "Novo ganho",
          url: "/ganhos/novo",
        }
      : {
          title: "Despesas",
          subtitle: "Organize tudo que sai.",
          new: "Nova despesa",
          url: "/despesas/nova",
        },
    load = useLoad<{
      data: Transaction[];
      summary: { totalIncome: number; totalExpense: number };
    }>(`/transactions?${query({ groupId: activeGroupId, type, limit: "100" })}`, {
      data: [],
      summary: { totalIncome: 0, totalExpense: 0 },
    }),
    sources = useLoad<IncomeSource[]>(
      `/income-sources?${query({ groupId: activeGroupId })}`,
      [],
    );
  const [sourceFilterOpen, setSourceFilterOpen] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[] | null>(null);
  const [draftSourceIds, setDraftSourceIds] = useState<string[]>([]);
  const filteredTransactions = useMemo(
    () => selectedSourceIds === null
      ? load.data.data
      : load.data.data.filter((item) => selectedSourceIds.includes(item.sourceId || "__none")),
    [load.data.data, selectedSourceIds],
  );
  const filteredTotal = useMemo(
    () => filteredTransactions
      .filter((item) => item.status === "paid")
      .reduce((sum, item) => sum + item.value, 0),
    [filteredTransactions],
  );
  const recurring = useMemo(
      () =>
        filteredTransactions
          .filter((item) => item.recurring)
          .reduce((sum, item) => sum + item.value, 0),
      [filteredTransactions],
    );
  const openSourceFilter = () => {
    setDraftSourceIds(selectedSourceIds ?? [...sources.data.map((source) => source.id), "__none"]);
    setSourceFilterOpen(true);
  };
  const toggleDraftSource = (id: string) => setDraftSourceIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
  );
  const applySourceFilter = () => {
    const allIds = [...sources.data.map((source) => source.id), "__none"];
    setSelectedSourceIds(draftSourceIds.length === allIds.length ? null : draftSourceIds);
    setSourceFilterOpen(false);
  };
  const remove = async (id: string) => {
    if (!confirm("Excluir esta movimentação?")) return;
    try {
      await api.delete(`/transactions/${id}`);
      notify("Movimentação excluída.");
      load.reload();
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  return (
    <>
      <PageHeading title={copy.title} subtitle={copy.subtitle}>
        <div className="heading-actions">
          {income && <button type="button" className="outline source-filter-button" onClick={openSourceFilter}>
            <Filter />
            {selectedSourceIds === null ? "Todas as fontes" : `${selectedSourceIds.length} fonte(s)`}
          </button>}
          <NavLink className="primary" to={copy.url}>
            <Plus />
            {copy.new}
          </NavLink>
        </div>
      </PageHeading>
      <section className="small-kpis">
        <MiniKpi
          label="Total no período"
          value={
            filteredTotal
          }
          icon={<CircleDollarSign />}
        />
        <MiniKpi
          label="Recorrente mensal"
          value={recurring}
          icon={<RefreshCw />}
        />
        <MiniKpi
          label="Registros"
          text={String(filteredTransactions.length)}
          icon={<Database />}
        />
      </section>
      <article className="card table-card">
        <CardTitle
          title={`Lista de ${copy.title.toLowerCase()}`}
          subtitle="Filtrada pelo usuário ativo."
        />
        {load.loading ? (
          <Empty text="Carregando..." />
        ) : load.error ? (
          <Empty text={load.error} />
        ) : (
          <TransactionRows data={filteredTransactions} actions onDelete={remove} />
        )}
      </article>
      {sourceFilterOpen && <div className="modal-backdrop" onMouseDown={() => setSourceFilterOpen(false)}>
        <div className="card source-filter-modal" role="dialog" aria-modal="true" aria-labelledby="source-filter-title" onMouseDown={(event) => event.stopPropagation()}>
          <CardTitle title="Filtrar fontes de renda" subtitle="Selecione quais fontes devem aparecer nos ganhos." />
          <div className="source-filter-options">
            {sources.data.map((source) => <label key={source.id}>
              <input type="checkbox" checked={draftSourceIds.includes(source.id)} onChange={() => toggleDraftSource(source.id)} />
              <span>{source.name}</span>
            </label>)}
            <label>
              <input type="checkbox" checked={draftSourceIds.includes("__none")} onChange={() => toggleDraftSource("__none")} />
              <span>Ganhos sem fonte</span>
            </label>
          </div>
          <div className="form-actions">
            <button type="button" className="outline" onClick={() => setDraftSourceIds([...sources.data.map((source) => source.id), "__none"])}>Selecionar todas</button>
            <button type="button" className="outline" onClick={() => setSourceFilterOpen(false)}>Cancelar</button>
            <button type="button" className="primary" onClick={applySourceFilter}>Aplicar filtro</button>
          </div>
        </div>
      </div>}
    </>
  );
}
function MiniKpi({
  label,
  value,
  text,
  icon,
}: {
  label: string;
  value?: number;
  text?: string;
  icon: ReactNode;
}) {
  return (
    <article className="card mini-kpi">
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{text ?? money.format(value || 0)}</strong>
      </div>
    </article>
  );
}

function TransactionRows({
  data,
  actions,
  onDelete,
}: {
  data: Transaction[];
  actions?: boolean;
  onDelete?: (id: string) => void;
}) {
  const { activeGroupId } = useSession(),
    sources = useLoad<IncomeSource[]>(
      `/income-sources?${query({ groupId: activeGroupId })}`,
      [],
    ),
    names = new Map(sources.data.map((source) => [source.id, source.name]));
  if (!data.length) return <Empty text="Nenhuma movimentação cadastrada." />;
  return (
    <div className="rows">
      {data.map((item) => (
        <div className="row" key={item.id}>
          <span className={`row-icon ${item.type}`}>
            {item.type === "income" ? <ArrowUpRight /> : <ArrowDownLeft />}
          </span>
          <div>
            <b>{item.description}</b>
            <small>
              {dateBR(item.date)} ·{" "}
              {item.sourceId
                ? names.get(item.sourceId) || "Fonte vinculada"
                : "Sem fonte"}
              {item.recurring ? " · Recorrente" : ""}
            </small>
          </div>
          <strong className={item.type}>
            {item.type === "income" ? "+" : "−"} {money.format(item.value)}
          </strong>
          {actions && (
            <div className="row-actions">
              <NavLink to={`/movimentacoes/${item.id}`} aria-label="Editar">
                <Pencil />
              </NavLink>
              <button onClick={() => onDelete?.(item.id)} aria-label="Excluir">
                <Trash2 />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function MovementForm({
  type: initialType,
  notify,
}: {
  type?: "income" | "expense";
  notify: (message: string, error?: boolean) => void;
}) {
  const { id } = useParams(),
    navigate = useNavigate(),
    { users, activeUserId, activeGroupId, activeGroup } = useSession(),
    [loading, setLoading] = useState(Boolean(id)),
    initialPreferences = readPreferences(activeUserId);
  const form = useForm<TransactionInput>({
      resolver: zodResolver(transactionSchema),
      mode: "onChange",
      defaultValues: {
        userId: activeUserId,
        groupId: activeGroupId,
        sourceId: initialPreferences.sourceId,
        date: todayBrasilia(),
        description: "",
        value: 0,
        recurring: initialPreferences.recurring,
        observation: "",
        type: initialType || "expense",
        category: initialPreferences.category,
        paymentMethod: initialPreferences.paymentMethod,
        status: initialPreferences.status,
        vehicle: "",
        counterparty: "",
        account: "",
        dueDate: "",
        paymentDate: "",
      },
    }),
    selectedUser = form.watch("userId"),
    sources = useLoad<IncomeSource[]>(
      `/income-sources?${query({ groupId: activeGroupId })}`,
      [],
    ), clients = useLoad<Client[]>(`/clients?${query({groupId:activeGroupId})}`,[]),
    products = useLoad<Product[]>(`/products?${query({groupId:activeGroupId})}`,[]);
  const quickCatalog=async(kind:"clients"|"products")=>{const name=prompt(`Nome do ${kind==="clients"?"cliente":"produto"}:`)?.trim();if(!name)return;try{const response=await api.post<Client|Product>(`/${kind}`,{userId:activeUserId,groupId:activeGroupId,name});form.setValue(kind==="clients"?"clientId":"productId",response.data.id);if(kind==="clients")clients.reload();else products.reload();notify("Cadastro rápido concluído.")}catch(error){notify(errorMessage(error),true)}};
  useEffect(() => {
    if (id)
      api
        .get<Transaction>(`/transactions/${id}`)
        .then((response) =>
          form.reset({
            ...response.data,
            recurring: Boolean(response.data.recurring),
          }),
        )
        .catch((error) => notify(errorMessage(error), true))
        .finally(() => setLoading(false));
  }, [id]);
  useEffect(() => {
    if (!id && activeUserId) {
      const preferences = readPreferences(activeUserId);
      form.setValue("userId", activeUserId, { shouldValidate: true });
      form.setValue("groupId", activeGroupId, { shouldValidate: true });
      form.setValue("sourceId", preferences.sourceId);
      form.setValue("recurring", preferences.recurring);
      form.setValue("category", preferences.category);
      form.setValue("paymentMethod", preferences.paymentMethod);
      form.setValue("status", preferences.status);
    }
  }, [activeUserId, activeGroupId, id]);
  useEffect(() => {
    if (id || sources.loading || !selectedUser) return;
    const activeSources = sources.data.filter((source) => source.active);
    const cached = readPreferences(selectedUser);
    const sourceId = activeSources.some((source) => source.id === cached.sourceId)
      ? cached.sourceId
      : activeSources[0]?.id || "";
    if (form.getValues("sourceId") !== sourceId)
      form.setValue("sourceId", sourceId);
  }, [id, selectedUser, sources.loading, sources.data]);
  useEffect(() => {
    if (id) return;
    const subscription = form.watch((values) => {
      if (!values.userId) return;
      savePreferences(values.userId, {
        sourceId: values.sourceId || "",
        recurring: Boolean(values.recurring),
        category: values.category || defaultPreferences.category,
        paymentMethod:
          values.paymentMethod || defaultPreferences.paymentMethod,
        status: values.status || defaultPreferences.status,
      });
    });
    return () => subscription.unsubscribe();
  }, [form, id]);
  const type = form.watch("type"),
    submit = async (values: TransactionInput) => {
      try {
        id
          ? await api.put(`/transactions/${id}`, values)
          : await api.post("/transactions", values);
        notify(id ? "Movimentação atualizada." : "Movimentação cadastrada.");
        navigate(type === "income" ? "/ganhos" : "/despesas");
      } catch (error) {
        notify(errorMessage(error), true);
      }
    };
  return (
    <>
      <PageHeading
        title={
          id
            ? "Editar movimentação"
            : type === "income"
              ? "Registrar ganho"
              : "Registrar despesa"
        }
        subtitle="Vincule o lançamento ao usuário e à fonte de renda."
      />
      <article className="card form-card">
        {loading ? (
          <Empty text="Carregando..." />
        ) : (
          <form onSubmit={form.handleSubmit(submit)}>
            <div className="type-switch">
              <label className={type === "income" ? "active income" : ""}>
                <input type="radio" value="income" {...form.register("type")} />
                Ganho
              </label>
              <label className={type === "expense" ? "active expense" : ""}>
                <input
                  type="radio"
                  value="expense"
                  {...form.register("type")}
                />
                Despesa
              </label>
            </div>
            <div className="form-grid">
              <Field
                label="Título"
                error={form.formState.errors.description?.message}
              >
                <input
                  placeholder="Ex.: Venda de peça 3D"
                  {...form.register("description")}
                />
              </Field>
              <Field label="Valor" error={form.formState.errors.value?.message}>
                <div className="money-input">
                  <span>R$</span>
                  <Controller
                    name="value"
                    control={form.control}
                    render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />}
                  />
                </div>
              </Field>
              <Field label="Data">
                <input type="date" {...form.register("date")} />
              </Field>
              <Field label="Cliente (opcional)"><div className="select-add"><select {...form.register("clientId")}><option value="">Nenhum</option>{clients.data.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className="outline" onClick={()=>quickCatalog("clients")}><Plus/>Rápido</button></div></Field>
              <Field label="Produto (opcional)"><div className="select-add"><select {...form.register("productId")} onChange={event=>{form.setValue("productId",event.target.value);const product=products.data.find(item=>item.id===event.target.value);if(product){form.setValue("description",product.name);form.setValue("value",type==="income"?product.saleValue:product.totalCost)}}}><option value="">Nenhum</option>{products.data.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className="outline" onClick={()=>quickCatalog("products")}><Plus/>Rápido</button></div></Field>
              <Field
                label="Usuário"
                error={form.formState.errors.userId?.message}
              >
                <select {...form.register("userId")}>
                  <option value="">Selecione</option>
                  {users
                    .filter((user) => user.active)
                    .map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Fonte de renda">
                <select {...form.register("sourceId")}>
                  <option value="">Sem fonte específica</option>
                  {sources.data
                    .filter((source) => source.active)
                    .map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.name}
                      </option>
                    ))}
                </select>
              </Field>
              {activeGroup?.workshopContracted && activeGroup.workshopEnabled && <>
                {type === "income" ? <>
                  <Field label="ServiÃ§o / veÃ­culo"><input placeholder="Ex.: Troca de Ã³leo â€” Gol" {...form.register("vehicle")} /></Field>
                  <Field label="Forma de pagamento"><select {...form.register("paymentMethod")}><option>Dinheiro</option><option>PIX</option><option>CartÃ£o de dÃ©bito</option><option>CartÃ£o de crÃ©dito</option><option>TransferÃªncia</option><option>NÃ£o informado</option></select></Field>
                  <Field label="Recebedor / conta"><input placeholder="Ex.: PIX Erick, Banco Jenny" {...form.register("account")} /></Field>
                  <Field label="SituaÃ§Ã£o"><select {...form.register("status")}><option value="paid">Pago</option><option value="pending">A receber</option><option value="cancelled">Cancelado</option></select></Field>
                  <Field label="Vencimento"><input type="date" {...form.register("dueDate")} /></Field>
                  <Field label="Data do pagamento"><input type="date" {...form.register("paymentDate")} /></Field>
                </> : <>
                  <Field label="Distribuidor / fornecedor"><input placeholder="Ex.: Disael, Mercado Livre" {...form.register("counterparty")} /></Field>
                  <Field label="Conta usada"><input placeholder="Ex.: Erick, Jenny, Dinheiro" {...form.register("account")} /></Field>
                  <Field label="Forma de pagamento"><select {...form.register("paymentMethod")}><option>Dinheiro</option><option>PIX</option><option>CartÃ£o de dÃ©bito</option><option>CartÃ£o de crÃ©dito</option><option>TransferÃªncia</option><option>NÃ£o informado</option></select></Field>
                </>}
              </>}
              <label className="recurring">
                <input type="checkbox" {...form.register("recurring")} />
                <span>
                  <b>Movimentação recorrente</b>
                  <small>Repetir automaticamente todos os meses.</small>
                </span>
              </label>
              <Field label="Descrição (opcional)" wide>
                <textarea rows={4} {...form.register("observation")} />
              </Field>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="outline"
                onClick={() => navigate(-1)}
              >
                Cancelar
              </button>
              <button
                className="primary"
                disabled={
                  !form.formState.isValid || form.formState.isSubmitting
                }
              >
                Salvar movimentação
              </button>
            </div>
          </form>
        )}
      </article>
    </>
  );
}

const orderStatusLabel = {
  queued: "Na fila",
  production: "Em produção",
  ready: "Pronto",
  delivered: "Entregue",
  cancelled: "Cancelado",
} as const;
const orderSourceKey = incomeSourceKey;
type OrderQueueFilter = "all" | "pending" | "ready" | "delivered";
const orderQueueFilters: { value: OrderQueueFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "pending", label: "Pendentes" },
  { value: "ready", label: "Prontos" },
  { value: "delivered", label: "Entregues" },
];
const orderStatusFilterKey = (groupId: string) => `finanbase-order-status-${groupId}`;
const savedOrderStatusFilter = (groupId: string): OrderQueueFilter => {
  const saved = localStorage.getItem(orderStatusFilterKey(groupId));
  return orderQueueFilters.some((filter) => filter.value === saved) ? saved as OrderQueueFilter : "all";
};

function ProductionPage({ notify }: { notify: (message: string, error?: boolean) => void }) {
  const { activeGroupId } = useSession();
  const orders = useLoad<Order[]>(`/orders?${query({ groupId: activeGroupId })}`, []);
  return <><PageHeading title="Ordem de produção" subtitle="Gere ordens a partir dos pedidos e arraste os cards entre as etapas." /><ProductionBoard key={activeGroupId} groupId={activeGroupId} orders={orders.data} loading={orders.loading} error={orders.error} reload={orders.reload} notify={notify} /></>;
}

function OrderQueue({ notify }: { notify: (message: string, error?: boolean) => void }) {
  const { activeUserId, activeGroupId } = useSession(),
    sources = useLoad<IncomeSource[]>(`/income-sources?${query({ groupId: activeGroupId })}`, []),
    [sourceId, setSourceId] = useState(() => localStorage.getItem(orderSourceKey(activeUserId)) || ""),
    [statusFilter, setStatusFilter] = useState<OrderQueueFilter>(() => savedOrderStatusFilter(activeGroupId));
  useEffect(() => setStatusFilter(savedOrderStatusFilter(activeGroupId)), [activeGroupId]);
  useEffect(() => {
    const cached = localStorage.getItem(orderSourceKey(activeUserId)) || "";
    const available = sources.data.filter((source) => source.active);
    const next = available.some((source) => source.id === cached) ? cached : "";
    setSourceId(next);
    if (!next) localStorage.removeItem(orderSourceKey(activeUserId));
  }, [activeUserId, sources.data]);
  const orders = useLoad<Order[]>(`/orders?${query({ groupId: activeGroupId, sourceId })}`, []),
    changeSource = (value: string) => {
      setSourceId(value);
      if (value) localStorage.setItem(orderSourceKey(activeUserId), value);
      else localStorage.removeItem(orderSourceKey(activeUserId));
    },
    updateOrder = async (order: Order, changes: Partial<Pick<Order, "status" | "paid">>) => {
      try {
        await api.put(`/orders/${order.id}`, { ...order, ...changes, paid: changes.status === "delivered" ? true : (changes.paid ?? order.paid) });
        orders.reload();
        notify(changes.status === "delivered" ? "Pedido entregue, pago e ganho lançado." : "Pedido atualizado.");
      } catch (error) { notify(errorMessage(error), true); }
    },
    remove = async (id: string) => {
      if (!confirm("Excluir este pedido?")) return;
      try {
        await api.delete(`/orders/${id}`);
        orders.reload();
        notify("Pedido excluído.");
      } catch (error) { notify(errorMessage(error), true); }
    };
  const sortedOrders = [...orders.data].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
  const orderNumbers = new Map(sortedOrders.map((order, index) => [order.id, index + 1]));
  const visibleOrders = sortedOrders.filter((order) => statusFilter === "all"
    || (statusFilter === "pending" && (order.status === "queued" || order.status === "production"))
    || order.status === statusFilter);
  const totalOrderValue = visibleOrders.reduce((total, order) => total + order.value, 0);
  return <>
    <PageHeading title="Fila de produção" subtitle="Acompanhe e atualize os pedidos em andamento.">
      <NavLink className="primary" to="/pedidos/novo"><Plus />Cadastrar pedido</NavLink>
    </PageHeading>
    <article className="card order-filter">
      <Field label="Fonte de renda">
        <select value={sourceId} onChange={(event) => changeSource(event.target.value)}>
          <option value="">Todas as fontes</option>
          {sources.data.filter((source) => source.active).map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
        </select>
      </Field>
      <div className="order-totals">
        <div><small>Total de pedidos</small><strong>{visibleOrders.length}</strong></div>
        <div><small>Valor total dos pedidos</small><strong>{money.format(totalOrderValue)}</strong></div>
      </div>
    </article>
    <div className="order-status-filter" role="navigation" aria-label="Filtrar pedidos por status">
      {orderQueueFilters.map((filter) => <button type="button" key={filter.value} className={statusFilter === filter.value ? "active" : ""} onClick={() => { setStatusFilter(filter.value); localStorage.setItem(orderStatusFilterKey(activeGroupId), filter.value); }}>{filter.label}</button>)}
    </div>
    <section className="order-board">
      {visibleOrders.map((order) => <article className="card order-card" key={order.id}>
        <div className="order-card-head">
          <div className="order-card-identification"><span className="order-number">Pedido #{String(orderNumbers.get(order.id) || 0).padStart(3, "0")}</span><span className={`order-status ${order.status}`}>{orderStatusLabel[order.status]}</span></div>
          <strong>{money.format(order.value)}</strong>
        </div>
        <h3>{order.title}</h3>
        <p>{order.customer}</p>
        <small>Prazo: {dateBR(order.dueDate)}</small>
        {order.colorName && <small>Cor: {order.colorName}</small>}
        {order.observation && <small>{order.observation}</small>}
        <label className={`order-paid ${order.paid ? "checked" : ""}`}>
          <input type="checkbox" checked={order.paid} disabled={order.status === "delivered"} onChange={(event) => updateOrder(order, { paid: event.target.checked })} />
          <span>{order.paid ? "Pago" : "Não pago"}</span>
          {order.status === "delivered" && <small>automático ao entregar</small>}
        </label>
        <div className="order-actions">
          <select value={order.status} onChange={(event) => updateOrder(order, { status: event.target.value as Order["status"] })} aria-label="Status do pedido">
            {Object.entries(orderStatusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <NavLink className="icon-button" to={`/pedidos/${order.id}`} aria-label="Editar pedido"><Pencil /></NavLink>
          <button className="icon-button danger" onClick={() => remove(order.id)} aria-label="Excluir pedido"><Trash2 /></button>
        </div>
      </article>)}
      {!orders.loading && !visibleOrders.length && <article className="card order-empty"><Empty text={!sourceId ? "Cadastre uma fonte de renda para criar pedidos." : orders.data.length ? "Nenhum pedido encontrado neste filtro." : "Nenhum pedido nesta fila."} /></article>}
    </section>
  </>;
}

function OrderForm({ notify }: { notify: (message: string, error?: boolean) => void }) {
  const { id } = useParams(), navigate = useNavigate(), { activeUserId, activeGroupId } = useSession();
  const sources = useLoad<IncomeSource[]>(`/income-sources?${query({ groupId: activeGroupId })}`, []);
  const [values, setValues] = useState<OrderInput & Pick<Partial<Order>, "lastEditedById" | "lastEditedByName">>({
      userId: activeUserId, groupId: activeGroupId, sourceId: localStorage.getItem(orderSourceKey(activeUserId)) || "",
      colorId: "",
      clientId: "", productId: "", productIds: [], productItems: [],
      title: "", customer: "", dueDate: todayBrasilia(), value: 0,
      status: "queued", paid: false, observation: "",
    });
  const [loading, setLoading] = useState(Boolean(id)),
    [colorSearch, setColorSearch] = useState(""),
    [colorOpen, setColorOpen] = useState(false),
    [colorModal, setColorModal] = useState(false),
    [newColorName, setNewColorName] = useState(""),
    [clientOpen, setClientOpen] = useState(false),
    [productSearch, setProductSearch] = useState(""),
    [productOpen, setProductOpen] = useState(false),
    [quickKind, setQuickKind] = useState<"clients" | "products" | null>(null),
    [quickName, setQuickName] = useState(""),
    [quickSaleValue, setQuickSaleValue] = useState(0);
  const colors = useLoad<Color[]>(`/colors?${query({ groupId: activeGroupId, search: colorSearch })}`, []);
  const clients=useLoad<Client[]>(`/clients?${query({groupId:activeGroupId})}`,[]), products=useLoad<Product[]>(`/products?${query({groupId:activeGroupId})}`,[]);
  const quickCatalog=async(kind:"clients"|"products")=>{const name=prompt(`Nome do ${kind==="clients"?"cliente":"produto"}:`)?.trim();if(!name)return;let saleValue=0;if(kind==="products"){const rawValue=prompt("Valor de venda do produto (R$):","0,00");if(rawValue===null)return;saleValue=Number(rawValue.replace(/\s/g,"").replace(/\./g,"").replace(",","."));if(!Number.isFinite(saleValue)||saleValue<0){notify("Informe um valor de venda válido.",true);return}}try{const response=await api.post<Client|Product>(`/${kind}`,{userId:activeUserId,groupId:activeGroupId,name,...(kind==="products"?{saleValue}:{})});if(kind==="clients"){const item=response.data as Client;set("clientId",item.id);set("customer",item.name);clients.reload()}else{const item=response.data as Product;setValues(current=>syncOrderProducts(current,[...(current.productItems||[]),{productId:item.id,name:item.name,quantity:1,saleValue:item.saleValue}]));products.reload()}notify("Cadastro rápido concluído.")}catch(error){notify(errorMessage(error),true)}};
  useEffect(() => {
    if (id) api.get<Order>(`/orders/${id}`).then(({ data }) => {
      setValues(data);
      setColorSearch(data.colorName || "");
    }).catch((error) => notify(errorMessage(error), true)).finally(() => setLoading(false));
  }, [id]);
  useEffect(() => {
    if (id || sources.loading) return;
    const cached = localStorage.getItem(orderSourceKey(activeUserId)) || "";
    const active = sources.data.filter((source) => source.active);
    const sourceId = active.some((source) => source.id === cached) ? cached : active[0]?.id || "";
    setValues((current) => ({ ...current, userId: activeUserId, groupId: activeGroupId, sourceId }));
    if (sourceId) localStorage.setItem(orderSourceKey(activeUserId), sourceId);
  }, [id, activeUserId, activeGroupId, sources.loading, sources.data]);
  const set = <K extends keyof OrderInput>(key: K, value: OrderInput[K]) => setValues((current) => ({ ...current, [key]: value }));
  const selectedProductItems: OrderProductItem[] = values.productItems?.length ? values.productItems : (values.productIds || (values.productId ? [values.productId] : [])).map((productId, index) => { const product=products.data.find((item)=>item.id===productId); return {productId,name:product?.name||values.productNames?.[index]||"Produto",quantity:1,saleValue:product?.saleValue||0}; });
  const selectedProductIds = selectedProductItems.map((item) => item.productId);
  const syncOrderProducts = (current: typeof values, items: OrderProductItem[]) => ({ ...current, productId: items[0]?.productId || "", productIds: items.map((item) => item.productId), productNames: items.map((item) => item.name), productItems: items, title: items.map((item) => item.name).join(" + ") || current.title, value: items.reduce((total, item) => total + item.saleValue * item.quantity, 0) });
  const addProduct = (productId: string) => { const product=products.data.find((item)=>item.id===productId);if(product&&!selectedProductIds.includes(productId))setValues((current)=>syncOrderProducts(current,[...selectedProductItems,{productId:product.id,name:product.name,quantity:1,saleValue:product.saleValue}])); };
  const removeProduct = (productId: string) => setValues((current)=>syncOrderProducts(current,selectedProductItems.filter((item)=>item.productId!==productId)));
  const updateProductQuantity = (productId: string, quantity: number) => setValues((current)=>syncOrderProducts(current,selectedProductItems.map((item)=>item.productId===productId?{...item,quantity:Math.max(1,quantity||1)}:item)));
  const updateProductSaleValue = (productId: string, saleValue: number) => setValues((current)=>syncOrderProducts(current,selectedProductItems.map((item)=>item.productId===productId?{...item,saleValue:Math.max(0,saleValue||0)}:item)));
  const clientSuggestions=clients.data.filter((item)=>item.active&&item.name.toLocaleLowerCase("pt-BR").includes(values.customer.trim().toLocaleLowerCase("pt-BR"))).slice(0,5);
  const normalizeSearch=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
  const normalizedProductSearch=normalizeSearch(productSearch);
  const productSuggestions=products.data.filter((item)=>item.active&&!selectedProductIds.includes(item.id)&&normalizeSearch(item.name).includes(normalizedProductSearch)).slice(0,8);
  const selectProduct=(productId:string)=>{addProduct(productId);setProductSearch("");setProductOpen(false)};
  const openQuickCatalog=(kind:"clients"|"products",suggestedName="")=>{setQuickKind(kind);setQuickName(suggestedName.trim());setQuickSaleValue(0);setClientOpen(false);setProductOpen(false)};
  const createQuickCatalog=async(event:FormEvent)=>{event.preventDefault();if(!quickKind||!quickName.trim())return;try{const response=await api.post<Client|Product>(`/${quickKind}`,{userId:activeUserId,groupId:activeGroupId,name:quickName.trim(),...(quickKind==="products"?{saleValue:quickSaleValue}:{})});if(quickKind==="clients"){const item=response.data as Client;set("clientId",item.id);set("customer",item.name);clients.reload()}else{const item=response.data as Product;setValues(current=>syncOrderProducts(current,[...(current.productItems||[]),{productId:item.id,name:item.name,quantity:1,saleValue:item.saleValue}]));products.reload()}setQuickKind(null);notify("Cadastro rápido concluído.")}catch(error){notify(errorMessage(error),true)}};
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      id ? await api.put(`/orders/${id}`, values) : await api.post("/orders", values);
      localStorage.setItem(orderSourceKey(activeUserId), values.sourceId);
      notify(id ? "Pedido atualizado." : "Pedido cadastrado.");
      navigate("/pedidos");
    } catch (error) { notify(errorMessage(error), true); }
  };
  const createColor = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const response = await api.post<Color>("/colors", { userId: activeUserId, groupId: activeGroupId, name: newColorName });
      set("colorId", response.data.id);
      setColorSearch(response.data.name);
      setNewColorName("");
      setColorModal(false);
      setColorOpen(false);
      notify("Cor cadastrada e selecionada.");
    } catch (error) { notify(errorMessage(error), true); }
  };
  return <>
    <PageHeading title={id ? "Editar pedido" : "Cadastrar pedido"} subtitle="Inclua o pedido na fila de produção." />
    <article className="card form-card">
      {loading ? <Empty text="Carregando..." /> : <form onSubmit={submit}>
        {id && values.lastEditedByName && <div className="order-audit"><User /><span>Última alteração por <strong>{values.lastEditedByName}</strong></span></div>}
        <div className="form-grid">
          <Field label="Pedido"><input value={values.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: 50 peças personalizadas" required /></Field>
          <Field label="Cliente"><div className="client-search" onBlur={(event)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setClientOpen(false)}}><input value={values.customer} onFocus={()=>setClientOpen(true)} onChange={(e)=>{set("customer",e.target.value);set("clientId","");setClientOpen(true)}} placeholder="Digite o nome do cliente" autoComplete="off" required />{clientOpen&&values.customer.trim()&&<div className="client-suggestions">{clientSuggestions.map((item)=><button type="button" key={item.id} onMouseDown={(event)=>event.preventDefault()} onClick={()=>{set("clientId",item.id);set("customer",item.name);setClientOpen(false)}}>{item.name}</button>)}{!clients.loading&&!clientSuggestions.length&&<small>Nenhum cliente encontrado.</small>}<button type="button" className="client-quick-add" onMouseDown={(event)=>event.preventDefault()} onClick={()=>openQuickCatalog("clients",values.customer)}><Plus/>Cadastrar cliente rapidamente</button></div>}</div></Field>
          <Field label="Produtos"><div className="select-add"><div className="client-search product-search" onBlur={(event)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setProductOpen(false)}}><input value={productSearch} onFocus={()=>setProductOpen(true)} onChange={(event)=>{setProductSearch(event.target.value);setProductOpen(true)}} placeholder="Digite o nome do produto" autoComplete="off" />{productOpen&&<div className="client-suggestions product-suggestions">{productSuggestions.map((item)=><button type="button" key={item.id} onMouseDown={(event)=>event.preventDefault()} onClick={()=>selectProduct(item.id)}><span>{item.name}</span><strong>{money.format(item.saleValue)}</strong></button>)}{!products.loading&&!productSuggestions.length&&<small>Nenhum produto encontrado.</small>}<button type="button" className="client-quick-add" onMouseDown={(event)=>event.preventDefault()} onClick={()=>openQuickCatalog("products",productSearch)}><Plus/>Cadastrar produto rapidamente</button></div>}</div><button type="button" className="outline" onClick={()=>openQuickCatalog("products",productSearch)}><Plus/>Novo produto</button></div>{selectedProductItems.length > 0 && <div className="selected-products">{selectedProductItems.map((item) => <div className="selected-product" key={item.productId}><span>{item.name}</span><label>Qtd.<input type="number" min="1" step="1" value={item.quantity} onChange={(event)=>updateProductQuantity(item.productId,Number(event.target.value))}/></label><label>Valor un.<div className="product-price"><span>R$</span><CurrencyInput value={item.saleValue} onChange={(value)=>updateProductSaleValue(item.productId,value)}/></div></label><strong>{money.format(item.saleValue*item.quantity)}</strong><button type="button" onClick={() => removeProduct(item.productId)} aria-label={`Remover ${item.name}`}><X /></button></div>)}</div>}</Field>
          <Field label="Fonte de renda"><select value={values.sourceId} onChange={(e) => { set("sourceId", e.target.value); localStorage.setItem(orderSourceKey(activeUserId), e.target.value); }} required><option value="">Selecione</option>{sources.data.filter((source) => source.active).map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></Field>
          <Field label="Prazo"><input type="date" value={values.dueDate} onChange={(e) => set("dueDate", e.target.value)} required /></Field>
          <Field label="Cor">
            <div className="color-picker-field">
              <div className="color-search" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setColorOpen(false);
              }}>
                <input value={colorSearch} onFocus={() => setColorOpen(true)} onChange={(event) => { setColorSearch(event.target.value); set("colorId", ""); setColorOpen(true); }} placeholder="Digite para pesquisar a cor" autoComplete="off" />
                {colorOpen && <div className="color-suggestions">
                  {colors.data.map((color) => <button type="button" key={color.id} onMouseDown={(event) => event.preventDefault()} onClick={() => { set("colorId", color.id); setColorSearch(color.name); setColorOpen(false); }}>{color.name}</button>)}
                  {!colors.loading && !colors.data.length && <small>Nenhuma cor encontrada.</small>}
                </div>}
              </div>
              <button type="button" className="outline color-add" onClick={() => { setNewColorName(colorSearch); setColorModal(true); setColorOpen(false); }}><Plus />Nova cor</button>
            </div>
          </Field>
          <Field label="Valor total"><div className="money-input automatic-order-value"><span>R$</span><input value={values.value.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})} readOnly aria-label="Valor total calculado pelos produtos" /></div></Field>
          <Field label="Status"><select value={values.status} onChange={(e) => { const status=e.target.value as Order["status"]; setValues((current)=>({...current,status,paid:status==="delivered"?true:current.paid})); }}>{Object.entries(orderStatusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <label className={`order-paid order-paid-form ${values.paid ? "checked" : ""}`}><input type="checkbox" checked={values.paid} disabled={values.status === "delivered"} onChange={(e)=>set("paid",e.target.checked)} /><span>{values.paid ? "Pedido pago" : "Pedido não pago"}</span>{values.status === "delivered" && <small>Pedidos entregues são pagos automaticamente.</small>}</label>
          {id && <OrderPartialPayments orderId={id} orderValue={values.value} paid={values.paid || values.status === "delivered"} notify={notify} />}
          <Field label="Observações" wide><textarea rows={4} value={values.observation} onChange={(e) => set("observation", e.target.value)} /></Field>
        </div>
        <div className="form-actions"><button type="button" className="outline" onClick={() => navigate("/pedidos")}>Cancelar</button><button className="primary" disabled={!values.sourceId || !values.title.trim() || !values.customer.trim()}>{id ? "Salvar alterações" : "Cadastrar pedido"}</button></div>
      </form>}
    </article>
    {colorModal && <div className="modal-backdrop" onMouseDown={() => setColorModal(false)}>
      <div className="card color-modal" onMouseDown={(event) => event.stopPropagation()}>
        <CardTitle title="Cadastrar nova cor" subtitle="Informe somente o nome da cor." />
        <form onSubmit={createColor}>
          <Field label="Nome da cor"><input autoFocus value={newColorName} onChange={(event) => setNewColorName(event.target.value)} placeholder="Ex.: Azul royal" required /></Field>
          <div className="form-actions"><button type="button" className="outline" onClick={() => setColorModal(false)}>Cancelar</button><button className="primary" disabled={!newColorName.trim()}>Cadastrar cor</button></div>
        </form>
      </div>
    </div>}
    {quickKind && <div className="modal-backdrop" onMouseDown={()=>setQuickKind(null)}>
      <div className="card color-modal" onMouseDown={(event)=>event.stopPropagation()}>
        <CardTitle title={`Cadastro rápido de ${quickKind==="clients"?"cliente":"produto"}`} subtitle={quickKind==="clients"?"Informe somente o nome do cliente.":"Informe o nome e o valor de venda."}/>
        <form onSubmit={createQuickCatalog}>
          <Field label="Nome"><input autoFocus value={quickName} onChange={(event)=>setQuickName(event.target.value)} required /></Field>
          {quickKind==="products"&&<Field label="Valor de venda"><div className="money-input"><span>R$</span><CurrencyInput value={quickSaleValue} onChange={setQuickSaleValue}/></div></Field>}
          <div className="form-actions"><button type="button" className="outline" onClick={()=>setQuickKind(null)}>Cancelar</button><button className="primary" disabled={!quickName.trim()}>Cadastrar e selecionar</button></div>
        </form>
      </div>
    </div>}
  </>;
}

function CatalogManagement({kind,notify}:{kind:"clients"|"products";notify:(message:string,error?:boolean)=>void}) {
  const {activeUserId,activeGroupId,activeGroup}=useSession(), isClient=kind==="clients";
  const records=useLoad<(Client|Product)[]>(`/${kind}?${query({groupId:activeGroupId})}`,[]);
  const [search,setSearch]=useState("");
  const visibleCatalogRecords=useMemo(()=>records.data
    .filter((record)=>record.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))
    .sort((a,b)=>a.name.localeCompare(b.name,"pt-BR",{sensitivity:"base"})),[records.data,search]);
  const [editing,setEditing]=useState<Client|Product|null>(null), [name,setName]=useState(""), [place,setPlace]=useState(""), [phone,setPhone]=useState("");
  const [costPerMeter,setCostPerMeter]=useState(()=>activeGroup?.filamentCostPerMeter??0.3),[filamentMeters,setFilamentMeters]=useState(0),[printingTimeMinutes,setPrintingTimeMinutes]=useState(0),[saleValue,setSaleValue]=useState(0);
  const [imageFile,setImageFile]=useState<File|null>(null),[imageUrl,setImageUrl]=useState(""),[modelFileUrl,setModelFileUrl]=useState("");
  const imagePreviewUrl=useMemo(()=>imageFile?URL.createObjectURL(imageFile):imageUrl,[imageFile,imageUrl]);
  useEffect(()=>()=>{if(imageFile&&imagePreviewUrl)URL.revokeObjectURL(imagePreviewUrl)},[imageFile,imagePreviewUrl]);
  const totalCost=costPerMeter*filamentMeters;
  const clear=()=>{setEditing(null);setName("");setPlace("");setPhone("");setCostPerMeter(activeGroup?.filamentCostPerMeter??0.3);setFilamentMeters(0);setPrintingTimeMinutes(0);setSaleValue(0);setImageFile(null);setImageUrl("");setModelFileUrl("")};
  useEffect(()=>{if(!editing&&!isClient)setCostPerMeter(activeGroup?.filamentCostPerMeter??0.3)},[activeGroup?.filamentCostPerMeter,editing,isClient]);
  const edit=(record:Client|Product)=>{setEditing(record);setName(record.name);setImageFile(null);if("place" in record){setPlace(record.place);setPhone(record.phone)}else{setCostPerMeter(record.costPerMeter);setFilamentMeters(record.filamentMeters);setPrintingTimeMinutes(record.printingTimeMinutes);setSaleValue(record.saleValue);setImageUrl(record.imageUrl);setModelFileUrl(record.modelFileUrl)}};
  const uploadProductImage=async()=>{if(!imageFile)return imageUrl;if(imageFile.size>5*1024*1024)throw new Error("A imagem deve ter no máximo 5 MB.");const{data:auth}=await supabase.auth.getUser();if(!auth.user)throw new Error("Faça login novamente para anexar a imagem.");const extension=imageFile.name.split(".").pop()?.toLowerCase()||"jpg";const path=`${auth.user.id}/${crypto.randomUUID()}.${extension}`;const{error}=await supabase.storage.from("product-images").upload(path,imageFile,{contentType:imageFile.type,upsert:false});if(error)throw error;return supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl};
  const submit=async(event:FormEvent)=>{event.preventDefault();try{const uploadedImageUrl=isClient?"":await uploadProductImage();const payload=isClient?{userId:activeUserId,groupId:activeGroupId,name,place,phone,active:true}:{userId:activeUserId,groupId:activeGroupId,name,costPerMeter,filamentMeters,printingTimeMinutes,saleValue,imageUrl:uploadedImageUrl,modelFileUrl,active:true};editing?await api.put(`/${kind}/${editing.id}`,payload):await api.post(`/${kind}`,payload);notify(`${isClient?"Cliente":"Produto"} ${editing?"atualizado":"cadastrado"}.`);clear();records.reload()}catch(error){notify(errorMessage(error),true)}};
  const remove=async(id:string)=>{if(!confirm("Excluir este cadastro?"))return;try{await api.delete(`/${kind}/${id}`);records.reload();notify("Cadastro excluído.")}catch(error){notify(errorMessage(error),true)}};
  return <><PageHeading title={`Cadastros · ${isClient?"Clientes":"Produtos"}`} subtitle={isClient?"Nome é obrigatório; local e telefone são opcionais.":"O custo total é calculado automaticamente."}/>
    <section className="management-grid"><article className="card form-card"><CardTitle title={editing?"Editar cadastro":"Novo cadastro"} subtitle="Preencha as informações abaixo."/><form onSubmit={submit}><div className="form-grid">
      <Field label="Nome"><input value={name} onChange={e=>setName(e.target.value)} required autoFocus/></Field>
      {isClient?<><Field label="Lugar (opcional)"><input value={place} onChange={e=>setPlace(e.target.value)} placeholder="Cidade, bairro ou endereço"/></Field><Field label="Telefone (opcional)"><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="(00) 00000-0000"/></Field></>:<>
        <Field label="Custo por metro"><div className="money-input"><span>R$</span><CurrencyInput value={costPerMeter} onChange={setCostPerMeter} selectOnFocus/></div></Field>
        <Field label="Metros de filamento"><input type="number" min="0" step="0.01" value={filamentMeters||""} onChange={e=>setFilamentMeters(Number(e.target.value))}/></Field>
        <Field label="Tempo de impressão"><div className="duration-input"><label><input type="number" min="0" step="1" value={Math.floor(printingTimeMinutes/60)||""} onChange={e=>setPrintingTimeMinutes(Math.max(0,Number(e.target.value)||0)*60+printingTimeMinutes%60)}/><span>horas</span></label><label><input type="number" min="0" max="59" step="1" value={printingTimeMinutes%60||""} onChange={e=>setPrintingTimeMinutes(Math.floor(printingTimeMinutes/60)*60+Math.min(59,Math.max(0,Number(e.target.value)||0)))}/><span>min</span></label></div></Field>
        <Field label="Valor de venda"><div className="money-input"><span>R$</span><CurrencyInput value={saleValue} onChange={setSaleValue}/></div></Field>
        <Field label="Custo total (automático)"><input value={money.format(totalCost)} readOnly/></Field>
        <Field label="Imagem do produto" wide><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>setImageFile(e.target.files?.[0]||null)}/>{imagePreviewUrl&&<div className="product-image-preview"><img src={imagePreviewUrl} alt="Prévia do produto"/></div>}<small>JPG, PNG, WebP ou GIF, até 5 MB.</small></Field>
        <Field label="Link do arquivo 3MF ou STL (Drive)" wide><input type="url" value={modelFileUrl} onChange={e=>setModelFileUrl(e.target.value)} placeholder="https://drive.google.com/..."/></Field></>}
    </div><div className="form-actions">{editing&&<button type="button" className="outline" onClick={clear}>Cancelar</button>}<button className="primary" disabled={!name.trim()}>Salvar cadastro</button></div></form></article>
    <article className="card"><CardTitle title={isClient?"Clientes cadastrados":"Produtos cadastrados"} subtitle={`${records.data.length} registro(s)`}/><div className="catalog-search"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={`Buscar ${isClient?"cliente":"produto"} por nome...`}/></div><div className="simple-list">{visibleCatalogRecords.map(record=><div className={`list-row ${"imageUrl" in record?"product-list-row":""}`} key={record.id}>{"imageUrl" in record&&(record.imageUrl?<img className="product-thumbnail" src={record.imageUrl} alt={record.name}/>:<span className="product-thumbnail placeholder"><ImageIcon/></span>)}<div><b>{record.name}</b><small>{"place" in record?[record.place,record.phone].filter(Boolean).join(" · ")||"Somente nome":`Custo ${money.format(record.totalCost)} · Venda ${money.format(record.saleValue)} · Impressão ${record.printingTimeMinutes?`${Math.floor(record.printingTimeMinutes/60)}h${record.printingTimeMinutes%60?` ${record.printingTimeMinutes%60}min`:""}`:"não informada"}`}</small>{"modelFileUrl" in record&&record.modelFileUrl&&<a className="model-file-link" href={record.modelFileUrl} target="_blank" rel="noreferrer"><ExternalLink/>Abrir arquivo 3MF/STL</a>}</div><div className="row-actions"><button onClick={()=>edit(record)}><Pencil/></button><button onClick={()=>remove(record.id)}><Trash2/></button></div></div>)}{!records.loading&&!visibleCatalogRecords.length&&<Empty text={search?"Nenhum cadastro encontrado nesta busca.":"Nenhum cadastro encontrado."}/>}</div></article></section></>;
}

function IncomeSources({
  notify,
}: {
  notify: (message: string, error?: boolean) => void;
}) {
  const { activeUserId, activeUser, activeGroupId } = useSession(),
    load = useLoad<IncomeSource[]>(
      `/income-sources?${query({ groupId: activeGroupId })}`,
      [],
    ),
    companies = useLoad<Company[]>(
      `/companies?${query({ groupId: activeGroupId })}`,
      [],
    ),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [editingSourceId, setEditingSourceId] = useState<string>(),
    [companyName, setCompanyName] = useState(""),
    [editingCompanyId, setEditingCompanyId] = useState<string>();
  const clearSource = () => {
    setEditingSourceId(undefined);
    setName("");
    setDescription("");
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    try {
      editingSourceId
        ? await api.put(`/income-sources/${editingSourceId}`, {
            userId: activeUserId,
            groupId: activeGroupId,
            name,
            description,
            active: true,
          })
        : await api.post("/income-sources", {
            userId: activeUserId,
            groupId: activeGroupId,
            name,
            description,
          });
      clearSource();
      load.reload();
      notify(editingSourceId ? "Fonte de renda atualizada." : "Fonte de renda criada.");
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  const editSource = (source: IncomeSource) => {
    setEditingSourceId(source.id);
    setName(source.name);
    setDescription(source.description);
  };
  const saveCompany = async (event: FormEvent) => {
    event.preventDefault();
    try {
      editingCompanyId
        ? await api.put(`/companies/${editingCompanyId}`, {
            userId: activeUserId,
            groupId: activeGroupId,
            name: companyName,
            active: true,
          })
        : await api.post("/companies", { userId: activeUserId, groupId: activeGroupId, name: companyName });
      setCompanyName("");
      setEditingCompanyId(undefined);
      companies.reload();
      notify(editingCompanyId ? "Empresa atualizada." : "Empresa cadastrada.");
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  const removeCompany = async (id: string) => {
    if (!confirm("Excluir esta empresa?")) return;
    try {
      await api.delete(`/companies/${id}`);
      companies.reload();
      notify("Empresa excluída.");
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  const remove = async (id: string) => {
    if (!confirm("Excluir esta fonte de renda? Os pedidos e movimentações serão preservados, sem vínculo com a fonte.")) return;
    try {
      await api.delete(`/income-sources/${id}`);
      load.reload();
      notify("Fonte de renda excluída.");
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  return (
    <>
      <PageHeading
        title="Fontes de renda"
        subtitle={`Organize os negócios e atividades de ${activeUser?.name || "cada usuário"}.`}
      />
      <div className="settings-grid source-layout">
        <article className="card form-card">
          <CardTitle
            title={editingSourceId ? "Editar fonte" : "Nova fonte"}
            subtitle="Ex.: Impressão 3D, consultoria ou loja."
          />
          <form onSubmit={add}>
            <div className="form-grid one">
              <Field label="Nome">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Impressão 3D"
                  required
                />
              </Field>
              <Field label="Descrição">
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  placeholder="Produtos, serviços e custos relacionados"
                />
              </Field>
            </div>
            <div className="form-actions">
              {editingSourceId && (
                <button type="button" className="outline" onClick={clearSource}>
                  Cancelar
                </button>
              )}
              <button className="primary" disabled={!activeUserId}>
                {editingSourceId ? <Pencil /> : <Plus />}
                {editingSourceId ? "Salvar alterações" : "Criar fonte"}
              </button>
            </div>
          </form>
        </article>
        <article className="card table-card">
          <CardTitle
            title="Fontes cadastradas"
            subtitle={`${load.data.length} fonte(s) do usuário ativo`}
          />
          {load.loading ? (
            <Empty text="Carregando..." />
          ) : (
            <div className="source-list">
              {load.data.map((source) => (
                <div className="source-item" key={source.id}>
                  <span>
                    <BriefcaseBusiness />
                  </span>
                  <div>
                    <b>{source.name}</b>
                    <small>{source.description || "Sem descrição"}</small>
                  </div>
                  <div className="user-actions">
                    <button className="icon-button" onClick={() => editSource(source)} aria-label="Editar fonte">
                      <Pencil />
                    </button>
                    <button className="icon-button danger" onClick={() => remove(source.id)} aria-label="Excluir fonte">
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
              {!load.data.length && (
                <Empty text="Nenhuma fonte de renda cadastrada." />
              )}
            </div>
          )}
        </article>
      </div>
      <div className="settings-grid source-layout company-layout">
        <article className="card form-card">
          <CardTitle
            title={editingCompanyId ? "Editar empresa" : "Nova empresa"}
            subtitle="Cadastre clientes e empresas que pagam mensalidades."
          />
          <form onSubmit={saveCompany}>
            <div className="form-grid one">
              <Field label="Empresa">
                <input
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="Nome da empresa"
                  required
                />
              </Field>
            </div>
            <div className="form-actions">
              {editingCompanyId && (
                <button type="button" className="outline" onClick={() => { setEditingCompanyId(undefined); setCompanyName(""); }}>
                  Cancelar
                </button>
              )}
              <button className="primary" disabled={!activeUserId}>
                {editingCompanyId ? <Pencil /> : <Plus />}
                {editingCompanyId ? "Salvar alterações" : "Cadastrar empresa"}
              </button>
            </div>
          </form>
        </article>
        <article className="card table-card">
          <CardTitle title="Empresas cadastradas" subtitle={`${companies.data.length} empresa(s) do usuário ativo`} />
          <div className="source-list">
            {companies.data.map((company) => (
              <div className="source-item" key={company.id}>
                <span><Building2 /></span>
                <div><b>{company.name}</b><small>Empresa</small></div>
                <div className="user-actions">
                  <button className="icon-button" onClick={() => { setEditingCompanyId(company.id); setCompanyName(company.name); }} aria-label="Editar empresa"><Pencil /></button>
                  <button className="icon-button danger" onClick={() => removeCompany(company.id)} aria-label="Excluir empresa"><Trash2 /></button>
                </div>
              </div>
            ))}
            {!companies.loading && !companies.data.length && <Empty text="Nenhuma empresa cadastrada." />}
          </div>
        </article>
      </div>
    </>
  );
}

function UserManagement({
  notify,
}: {
  notify: (message: string, error?: boolean) => void;
}) {
  const { users, groups, authenticatedUserId, authenticatedEmail, activeGroupId, setActiveGroupId, reloadUsers } = useSession();
  const user = users.find((item) => item.id === authenticatedUserId);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  useEffect(() => {
    setName(user?.name || "");
    setEmail(authenticatedEmail || user?.email || "");
  }, [user, authenticatedEmail]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    try {
      await api.put<AppUser>(`/users/${user.id}`, { name, email: authenticatedEmail });
      await reloadUsers();
      notify("Perfil atualizado.");
    } catch (error) {
      notify(errorMessage(error), true);
    }
  };
  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 6) return notify("A nova senha deve ter pelo menos 6 caracteres.", true);
    if (newPassword !== confirmPassword) return notify("A confirmação da nova senha não confere.", true);
    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      notify("Senha alterada com sucesso.");
    } catch (error) {
      notify(errorMessage(error), true);
    } finally {
      setChangingPassword(false);
    }
  };
  return (
    <>
      <PageHeading
        title="Meu perfil"
        subtitle="Atualize os dados da sua conta. Cada acesso possui dados isolados."
      />
      <div className="settings-grid profile-grid">
        <article className="card form-card">
          <CardTitle
            title="Dados pessoais"
            subtitle="O e-mail também é usado para entrar no sistema."
          />
          <form onSubmit={save}>
            <div className="form-grid one">
              <Field label="Nome">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </Field>
              <Field label="Chaveusuario"><input value={authenticatedUserId} readOnly title="Identificador da conta" /></Field>
              <Field label="E-mail">
                <input
                  type="email"
                  value={email}
                  readOnly
                  title="E-mail usado para entrar no sistema"
                />
              </Field>
            </div>
            <div className="form-actions">
              <button className="primary" disabled={!user}>
                <Pencil /> Salvar perfil
              </button>
            </div>
          </form>
        </article>
        <article className="card form-card">
          <CardTitle title="Alterar senha" subtitle="Defina uma nova senha para sua conta usando a sessão atual." />
          <form onSubmit={changePassword}>
            <div className="form-grid one">
              <Field label="Nova senha">
                <div className="password-input"><input type={showNewPassword?"text":"password"} value={newPassword} onChange={(event)=>setNewPassword(event.target.value)} autoComplete="new-password" minLength={6} required/><button type="button" onClick={()=>setShowNewPassword((visible)=>!visible)} aria-label={showNewPassword?"Ocultar nova senha":"Mostrar nova senha"}>{showNewPassword?<EyeOff/>:<Eye/>}</button></div>
              </Field>
              <Field label="Confirmar nova senha">
                <div className="password-input"><input type={showNewPassword?"text":"password"} value={confirmPassword} onChange={(event)=>setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={6} required/><button type="button" onClick={()=>setShowNewPassword((visible)=>!visible)} aria-label={showNewPassword?"Ocultar confirmação":"Mostrar confirmação"}>{showNewPassword?<EyeOff/>:<Eye/>}</button></div>
              </Field>
            </div>
            <div className="form-actions"><button className="primary" disabled={changingPassword||!newPassword||!confirmPassword}>{changingPassword?"Alterando...":"Alterar senha"}</button></div>
          </form>
        </article>
        <article className="card form-card profile-groups">
          <CardTitle title="Grupos que participo" subtitle={`${groups.length} grupo(s) vinculado(s) à sua conta.`} />
          <div className="source-list">
            {groups.map((group) => (
              <div className={`source-item ${group.id === activeGroupId ? "selected" : ""}`} key={group.id}>
                <span><Users /></span>
                <div>
                  <b>{group.name}</b>
                  <small>{group.ownerId === authenticatedUserId ? "Responsável pelo grupo" : "Participante"} · código {group.code}</small>
                </div>
                <button className="outline" disabled={group.id === activeGroupId} onClick={() => { setActiveGroupId(group.id); notify("Grupo de exibição alterado."); }}>
                  {group.id === activeGroupId ? "Em uso" : "Usar grupo"}
                </button>
              </div>
            ))}
            {!groups.length && <Empty text="Você ainda não participa de nenhum grupo." />}
          </div>
        </article>
      </div>
    </>
  );
}

function GroupManagement({ notify }: { notify: (message: string, error?: boolean) => void }) {
  const { groups, activeUserId, activeGroupId, setActiveGroupId, reloadGroups } = useSession();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingName, setEditingName] = useState("");
  const [loading, setLoading] = useState(false);
  const create = async (event: FormEvent) => {
    event.preventDefault(); setLoading(true);
    try {
      const response = await api.post<Group>("/groups", { name });
      await reloadGroups(); setActiveGroupId(response.data.id); setName(""); notify("Grupo criado com sucesso.");
    } catch (error) { notify(errorMessage(error), true); } finally { setLoading(false); }
  };
  const join = async (event: FormEvent) => {
    event.preventDefault(); setLoading(true);
    try {
      const response = await api.post<Group>("/groups/join", { code });
      await reloadGroups(); setActiveGroupId(response.data.id); setCode(""); notify("Você entrou no grupo.");
    } catch (error) { notify(errorMessage(error), true); } finally { setLoading(false); }
  };
  const saveGroup = async (group: Group) => {
    const nextName = editingName.trim();
    if (nextName.length < 2) return notify("Informe um nome com pelo menos 2 caracteres.", true);
    setLoading(true);
    try { await api.put(`/groups/${group.id}`, { name: nextName }); await reloadGroups(); setEditingId(""); notify("Grupo atualizado com sucesso."); }
    catch (error) { notify(errorMessage(error), true); } finally { setLoading(false); }
  };
  const deleteGroup = async (group: Group) => {
    if (!window.confirm(`Excluir o grupo “${group.name}” e todos os dados vinculados a ele? Esta ação não pode ser desfeita.`)) return;
    setLoading(true);
    try {
      await api.delete(`/groups/${group.id}`);
      const remaining = groups.filter((item) => item.id !== group.id);
      if (activeGroupId === group.id && remaining[0]) setActiveGroupId(remaining[0].id);
      await reloadGroups(); notify("Grupo excluído com sucesso.");
    } catch (error) { notify(errorMessage(error), true); } finally { setLoading(false); }
  };
  return <>
    <PageHeading title="Grupos" subtitle="Compartilhe movimentações com outras pessoas usando um código." />
    <div className="settings-grid source-layout">
      <div className="group-forms">
        <article className="card form-card"><CardTitle title="Criar grupo" subtitle="Você será o responsável pelo novo grupo." />
          <form onSubmit={create}><Field label="Nome do grupo"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Família" minLength={2} required /></Field>
            <div className="form-actions"><button className="primary" disabled={loading}><Plus /> Criar grupo</button></div></form>
        </article>
        <article className="card form-card"><CardTitle title="Entrar em um grupo" subtitle="Peça o código a um integrante." />
          <form onSubmit={join}><Field label="Código"><input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="A1B2C3D4" required /></Field>
            <div className="form-actions"><button className="primary" disabled={loading}><LogIn /> Entrar</button></div></form>
        </article>
      </div>
      <article className="card table-card"><CardTitle title="Meus grupos" subtitle={`${groups.length} grupo(s) disponível(is)`} />
        <div className="source-list">{groups.map((group) => <div className={`source-item ${group.id === activeGroupId ? "selected" : ""}`} key={group.id}>
          <span><Users /></span><div>{editingId === group.id ? <input className="group-name-input" value={editingName} onChange={(event) => setEditingName(event.target.value)} minLength={2} autoFocus /> : <b>{group.name}</b>}<small>Código: <strong>{group.code}</strong> · {group.memberCount} membro(s){group.isDefault ? " · Padrão" : ""}</small></div>
          <div className="group-actions">
            <button className="outline" disabled={loading || group.id === activeGroupId} onClick={() => { setActiveGroupId(group.id); notify("Grupo de exibição alterado."); }}>{group.id === activeGroupId ? "Em uso" : "Usar"}</button>
            {group.ownerId === activeUserId && (editingId === group.id ? <><button className="primary icon-button" disabled={loading} title="Salvar grupo" aria-label="Salvar grupo" onClick={() => saveGroup(group)}><CheckCircle2 /></button><button className="outline icon-button" disabled={loading} title="Cancelar edição" aria-label="Cancelar edição" onClick={() => setEditingId("")}><X /></button></> : <><button className="outline icon-button" disabled={loading} title="Editar grupo" aria-label={`Editar ${group.name}`} onClick={() => { setEditingId(group.id); setEditingName(group.name); }}><Pencil /></button><button className="danger icon-button" disabled={loading || group.isDefault} title={group.isDefault ? "O grupo padrão não pode ser excluído" : "Excluir grupo"} aria-label={`Excluir ${group.name}`} onClick={() => deleteGroup(group)}><Trash2 /></button></>)}
          </div>
        </div>)}</div>
      </article>
    </div>
  </>;
}

type SheetsSettings = {
  workbookId: string;
  worksheet: string;
  connected: boolean;
  configured: boolean;
  message?: string;
};

function WorkshopReports() {
  const { activeGroupId, activeGroup } = useSession();
  const now = new Date(), firstDay = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-01`;
  const [startDate,setStartDate]=useState(firstDay),[endDate,setEndDate]=useState(todayBrasilia());
  const load=useLoad<{data:Transaction[]}>(`/transactions?${query({groupId:activeGroupId,startDate,endDate,limit:"1000"})}`,{data:[]});
  const clients=useLoad<Client[]>(`/clients?${query({groupId:activeGroupId})}`,[]);
  if(!activeGroup?.workshopContracted||!activeGroup.workshopEnabled)return <Navigate to="/configuracoes" replace/>;
  const clientName=(id?:string)=>clients.data.find(item=>item.id===id)?.name||"—";
  const income=load.data.data.filter(item=>item.type==="income"&&item.status!=="cancelled");
  const expenses=load.data.data.filter(item=>item.type==="expense"&&item.status!=="cancelled");
  const receivables=income.filter(item=>item.status==="pending");
  const total=(items:Transaction[])=>items.reduce((sum,item)=>sum+item.value,0);
  return <>
    <PageHeading title="Relatórios da oficina" subtitle="Acompanhe serviços, compras e valores a receber."/>
    <article className="card report-filters"><Field label="Data inicial"><input type="date" value={startDate} onChange={event=>setStartDate(event.target.value)}/></Field><Field label="Data final"><input type="date" value={endDate} onChange={event=>setEndDate(event.target.value)}/></Field></article>
    {load.loading?<Empty text="Carregando relatórios..."/>:<div className="workshop-reports">
      <ReportTable title="Recebimentos por forma de pagamento" subtitle={`${income.length} serviço(s) · ${money.format(total(income))}`} headers={["Serviço / veículo","Data","Cliente","Forma de pagamento","Recebedor / conta","Valor"]} rows={income.map(item=>[item.vehicle||item.description,dateBR(item.date),clientName(item.clientId),item.paymentMethod,item.account||"—",money.format(item.value)])}/>
      <ReportTable title="Compras e despesas da oficina" subtitle={`${expenses.length} lançamento(s) · ${money.format(total(expenses))}`} headers={["Produto / despesa","Data","Distribuidor","Conta","Pagamento","Valor"]} rows={expenses.map(item=>[item.description,dateBR(item.date),item.counterparty||"—",item.account||"—",item.paymentMethod,money.format(item.value)])}/>
      <ReportTable title="Contas a receber" subtitle={`${receivables.length} pendência(s) · ${money.format(total(receivables))}`} headers={["Cliente","Venda","Vencimento","Serviço / veículo","Valor devido"]} rows={receivables.map(item=>[clientName(item.clientId),dateBR(item.date),item.dueDate?dateBR(item.dueDate):"—",item.vehicle||item.description,money.format(item.value)])}/>
    </div>}
  </>;
}

function ReportTable({title,subtitle,headers,rows}:{title:string;subtitle:string;headers:string[];rows:string[][]}){
  return <article className="card table-card report-card"><CardTitle title={title} subtitle={subtitle}/>{rows.length?<div className="table-scroll"><table><thead><tr>{headers.map(header=><th key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{row.map((cell,cellIndex)=><td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div>:<Empty text="Nenhum registro no período selecionado."/>}</article>;
}

function Configuration({
  notify,
}: {
  notify: (message: string, error?: boolean) => void;
}) {
  const { groups, activeGroupId, activeGroup, authenticatedUserId, setActiveGroupId, reloadGroups } = useSession();
  const load = useLoad<SheetsSettings>("/settings/excel", {
      workbookId: "",
      worksheet: "Movimentacoes",
      connected: false,
      configured: false,
    }),
    [testing, setTesting] = useState(false),
    [result, setResult] = useState<"success" | "error">();
  const [filamentCost, setFilamentCost] = useState(0.3);
  const [savingFilamentCost, setSavingFilamentCost] = useState(false);
  const [savingWorkshop, setSavingWorkshop] = useState(false);
  useEffect(()=>setFilamentCost(activeGroup?.filamentCostPerMeter??0.3),[activeGroup?.id,activeGroup?.filamentCostPerMeter]);
  const saveFilamentCost=async(event:FormEvent)=>{
    event.preventDefault();
    if(!activeGroup)return;
    setSavingFilamentCost(true);
    try{
      await api.put(`/groups/${activeGroup.id}`,{filamentCostPerMeter:filamentCost});
      await reloadGroups();
      notify("Custo padrão do filamento atualizado.");
    }catch(error){notify(errorMessage(error),true)}
    finally{setSavingFilamentCost(false)}
  };
  const toggleWorkshop=async()=>{
    if(!activeGroup||!activeGroup.workshopContracted)return;
    setSavingWorkshop(true);
    try{await api.put(`/groups/${activeGroup.id}`,{workshopEnabled:!activeGroup.workshopEnabled});await reloadGroups();notify(`Modo oficina ${activeGroup.workshopEnabled?"desativado":"ativado"}.`)}
    catch(error){notify(errorMessage(error),true)}finally{setSavingWorkshop(false)}
  };
  const test = async () => {
    setTesting(true);
    setResult(undefined);
    try {
      await api.post("/sheets/test");
      setResult("success");
      notify("Supabase conectado.");
      load.reload();
    } catch (error) {
      setResult("error");
      notify(errorMessage(error), true);
    } finally {
      setTesting(false);
    }
  };
  const connected =
    result === "success" || (result !== "error" && load.data.connected);
  return (
    <>
      <PageHeading
        title="Configurações"
        subtitle="Verifique a conexão segura com o Supabase."
      />
      <article className="card display-settings">
        <CardTitle title="Exibição geral da aplicação" subtitle="Escolha de qual grupo o aplicativo deve buscar e salvar os dados." />
        <Field label="Grupo em exibição">
          <select value={activeGroupId} onChange={(event) => { setActiveGroupId(event.target.value); notify("Grupo de exibição alterado."); }}>
            {groups.map((group) => <option key={group.id} value={group.id}>{group.name} ({group.code})</option>)}
          </select>
        </Field>
      </article>
      <article className="card display-settings">
        <CardTitle title="Custo do filamento" subtitle="Valor padrão por metro usado ao cadastrar novos produtos neste grupo." />
        <form onSubmit={saveFilamentCost}>
          <Field label="Custo padrão por metro">
            <div className="money-input"><span>R$</span><CurrencyInput value={filamentCost} onChange={setFilamentCost} selectOnFocus/></div>
          </Field>
          {activeGroup?.ownerId!==authenticatedUserId&&<p className="settings-hint">Somente o responsável pelo grupo pode alterar esta configuração.</p>}
          <div className="form-actions"><button className="primary" disabled={savingFilamentCost||!activeGroup||activeGroup.ownerId!==authenticatedUserId}>{savingFilamentCost?"Salvando...":"Salvar custo padrão"}</button></div>
        </form>
      </article>
      <article className="card display-settings">
        <CardTitle title="Modo oficina" subtitle="Habilita campos de serviços, veículos, recebimentos, fornecedores e os relatórios da oficina." />
        <label className={`settings-toggle ${!activeGroup?.workshopContracted?"locked":""}`}><input type="checkbox" checked={Boolean(activeGroup?.workshopContracted&&activeGroup.workshopEnabled)} onChange={toggleWorkshop} disabled={savingWorkshop||!activeGroup?.workshopContracted||activeGroup.ownerId!==authenticatedUserId}/><span><b>{activeGroup?.workshopContracted?"Oficina habilitada":"Módulo não contratado"}</b><small>{activeGroup?.workshopContracted?"Os campos e relatórios especiais aparecem quando esta opção estiver ativa.":"Este recurso está bloqueado para o cliente atual."}</small></span>{!activeGroup?.workshopContracted&&<Lock/>}</label>
        {activeGroup?.ownerId!==authenticatedUserId&&<p className="settings-hint">Somente o responsável pelo grupo pode alterar esta configuração.</p>}
      </article>
      <article className="card connection-card">
        <span className={connected ? "connected" : ""}>
          {connected ? <CheckCircle2 /> : <Database />}
        </span>
        <h3>
          {result === "error"
            ? "❌ Erro de conexão"
            : connected
              ? "✅ Conectado"
              : "Aguardando conexão"}
        </h3>
        <p>
          {result === "error"
            ? "Confira a URL, a chave pública e o script do banco."
            : load.data.message ||
              "Autenticação e dados protegidos pelo Supabase."}
        </p>
        <dl>
          <div>
            <dt>Projeto</dt>
            <dd>{load.data.workbookId || "Não configurada"}</dd>
          </div>
          <div>
            <dt>Tabelas</dt>
            <dd>Perfis, movimentações, fontes de renda, empresas, cores e pedidos</dd>
          </div>
          <div>
            <dt>Autenticação</dt>
            <dd>Supabase Auth + Row Level Security</dd>
          </div>
        </dl>
        <div className="form-actions">
          <button
            type="button"
            className="primary"
            onClick={test}
            disabled={testing}
          >
            <RefreshCw />
            {testing ? "Testando..." : "Testar conexão"}
          </button>
        </div>
      </article>
    </>
  );
}

const partialPaymentMethods=["PIX","Dinheiro","Cartão de débito","Cartão de crédito","Transferência","Não informado"];
function OrderPartialPayments({orderId,orderValue,paid,notify}:{orderId:string;orderValue:number;paid:boolean;notify:(message:string,error?:boolean)=>void}){
  const payments=useLoad<Transaction[]>(`/orders/${orderId}/payments`,[]);
  const empty={date:todayBrasilia(),value:0,paymentMethod:"PIX",observation:""};
  const [draft,setDraft]=useState(empty),[editingId,setEditingId]=useState<string|null>(null),[saving,setSaving]=useState(false);
  const received=payments.data.filter((item)=>item.status==="paid").reduce((total,item)=>total+item.value,0),remaining=Math.max(0,orderValue-received);
  const reset=()=>{setDraft(empty);setEditingId(null)};
  const save=async()=>{if(!draft.date||draft.value<=0){notify("Informe a data e um valor maior que zero.",true);return}setSaving(true);try{editingId?await api.put(`/orders/${orderId}/payments/${editingId}`,draft):await api.post(`/orders/${orderId}/payments`,draft);notify(editingId?"Recebimento atualizado.":"Recebimento lançado.");reset();payments.reload()}catch(error){notify(errorMessage(error),true)}finally{setSaving(false)}};
  const edit=(item:Transaction)=>{setEditingId(item.id);setDraft({date:item.date,value:item.value,paymentMethod:item.paymentMethod||"Não informado",observation:item.observation||""})};
  const remove=async(item:Transaction)=>{if(!confirm(`Excluir o recebimento de ${money.format(item.value)} em ${dateBR(item.date)}?`))return;try{await api.delete(`/orders/${orderId}/payments/${item.id}`);if(editingId===item.id)reset();notify("Recebimento excluído.");payments.reload()}catch(error){notify(errorMessage(error),true)}};
  const enterSaves=(event:KeyboardEvent)=>{if(event.key==="Enter"){event.preventDefault();save()}};
  return <div className="partial-payments">
    <div className="partial-payments-head"><div><strong>Recebimentos parciais</strong><small>Os valores lançados entram no dashboard como ganhos.</small></div><div className="partial-payments-totals"><span>Recebido <strong>{money.format(received)}</strong></span><span>Restante <strong>{money.format(remaining)}</strong></span></div></div>
    {payments.data.length>0&&<div className="partial-payments-list">{payments.data.map((item)=><div className={`partial-payment ${editingId===item.id?"editing":""}`} key={item.id}><span>{dateBR(item.date)}</span><span>{item.paymentMethod}</span><span className="partial-payment-obs">{item.observation||"—"}</span><strong>{money.format(item.value)}</strong><button type="button" onClick={()=>edit(item)} aria-label="Editar recebimento" title="Editar"><Pencil/></button><button type="button" onClick={()=>remove(item)} aria-label="Excluir recebimento" title="Excluir"><Trash2/></button></div>)}</div>}
    {!payments.loading&&!payments.data.length&&<small className="partial-payments-empty">Nenhum recebimento parcial lançado.</small>}
    <div className="partial-payment-form" onKeyDown={enterSaves}>
      <label>Data<input type="date" value={draft.date} onChange={(e)=>setDraft({...draft,date:e.target.value})}/></label>
      <label>Valor<div className="money-input"><span>R$</span><CurrencyInput value={draft.value} onChange={(value)=>setDraft({...draft,value})}/></div></label>
      <label>Forma<select value={draft.paymentMethod} onChange={(e)=>setDraft({...draft,paymentMethod:e.target.value})}>{partialPaymentMethods.map((method)=><option key={method}>{method}</option>)}</select></label>
      <label className="partial-payment-obs-field">Observação<input value={draft.observation} onChange={(e)=>setDraft({...draft,observation:e.target.value})} placeholder="Opcional"/></label>
      <div className="partial-payment-actions">{editingId&&<button type="button" className="outline" onClick={reset}>Cancelar</button>}<button type="button" className="primary" disabled={saving||draft.value<=0} onClick={save}>{editingId?"Salvar":<><Plus/>Lançar</>}</button></div>
    </div>
    {paid&&received>0&&<small className="partial-payments-note">Com o pedido pago, apenas o saldo restante ({money.format(remaining)}) é lançado automaticamente como ganho.</small>}
  </div>;
}

function CurrencyInput({value,onChange,selectOnFocus=false}:{value:number;onChange:(value:number)=>void;selectOnFocus?:boolean}){
  const display=value>0?new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(value):"";
  return <input inputMode="numeric" autoComplete="off" placeholder="0,00" value={display} onFocus={(event)=>{if(selectOnFocus)event.currentTarget.select()}} onClick={(event)=>{if(selectOnFocus)event.currentTarget.select()}} onChange={(event)=>{const digits=event.target.value.replace(/\D/g,"");onChange(digits?Number(digits)/100:0)}} aria-label="Valor em reais"/>;
}

function PageHeading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
function CardTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="card-title">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
function Field({
  label,
  error,
  children,
  wide,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Database />
      <span>{text}</span>
    </div>
  );
}

function BalanceChart({ data }: { data: { date: string; balance: number; createdAt?: string }[] }) {
  const [range, setRange] = useState({ startIndex: 0, endIndex: Math.max(0, data.length - 1) });
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => setRange({ startIndex: 0, endIndex: Math.max(0, data.length - 1) }), [data]);
  const zoom = (factor: number, anchor = 0.5) => setRange(current => {
    const span = current.endIndex - current.startIndex;
    const size = Math.min(data.length - 1, Math.max(Math.min(4, data.length - 1), Math.round(Math.max(1, span) * factor)));
    const startIndex = Math.max(0, Math.min(data.length - 1 - size, Math.round(current.startIndex + (span - size) * anchor)));
    return { startIndex, endIndex: startIndex + size };
  });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const element = container.current;
    if (!element || data.length < 2) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      zoomRef.current(event.deltaY < 0 ? 0.8 : 1.25, Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [data]);
  // Keep the data reference stable so Brush does not reset an active drag.
  const points = useMemo(() => data.map((point, index) => ({ ...point, index })), [data]);
  const label = (index: number) => {
    const point = data[index];
    if (!point) return "";
    const time = point.createdAt && Number.isFinite(Date.parse(point.createdAt)) ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(point.createdAt)) : "";
    return point.date.slice(0, 10).split("-").reverse().join("/") + (time ? " · " + time : "");
  };
  const min = data.reduce((value, point) => Math.min(value, point.balance), Infinity);
  const max = data.reduce((value, point) => Math.max(value, point.balance), -Infinity);
  return <article className="card chart balance-chart">
    <div className="balance-heading"><CardTitle title="Evolução do saldo" subtitle="Saldo acumulado" />
      <div className="balance-extremes" title="Extremos de todo o histórico filtrado">
        <span className="expense"><small>(−) Mínimo</small><b>{data.length ? money.format(min) : "—"}</b></span>
        <span className="income"><small>(+) Máximo</small><b>{data.length ? money.format(max) : "—"}</b></span>
      </div>
    </div>
    {data.length ? <>
      <div className="balance-controls"><span>{range.endIndex - range.startIndex + 1} de {data.length} registros</span>
        <button type="button" aria-label="Desaproximar" disabled={range.endIndex - range.startIndex >= data.length - 1} onClick={() => zoom(1.5)}>−</button>
        <button type="button" aria-label="Aproximar" disabled={range.endIndex - range.startIndex <= Math.min(4, data.length - 1)} onClick={() => zoom(0.67)}>+</button>
        <button type="button" onClick={() => setRange({ startIndex: 0, endIndex: data.length - 1 })}>Ver tudo</button>
      </div>
      <div ref={container}><ResponsiveContainer width="100%" height={300}>
        <LineChart data={points} margin={{ top: 12, right: 12, bottom: 8, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef1f5" />
          <XAxis dataKey="index" tickFormatter={label} interval="preserveStartEnd" minTickGap={35} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} height={40} />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip labelFormatter={value => label(Number(value))} formatter={(value: number) => [money.format(value), "Saldo"]} />
          <Line dataKey="balance" name="Saldo" stroke="#2161f5" strokeWidth={2} dot={data.length === 1 ? { r: 4 } : false} activeDot={{ r: 4 }} isAnimationActive={false} />
          {data.length > 1 && <Brush dataKey="index" tickFormatter={label} height={30} stroke="#2161f5" travellerWidth={10} startIndex={range.startIndex} endIndex={range.endIndex} onChange={next => { if (next.startIndex !== undefined && next.endIndex !== undefined) setRange({ startIndex: next.startIndex, endIndex: next.endIndex }); }} />}
        </LineChart>
      </ResponsiveContainer></div>
      <p className="balance-help">Role para ajustar o zoom. Arraste a barra inferior para navegar. Hora de cadastro (Brasília), quando disponível.</p>
    </> : <div className="empty">Nenhum registro para exibir.</div>}
  </article>;
}
