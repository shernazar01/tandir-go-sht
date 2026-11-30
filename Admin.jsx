
import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import './admin.css';

const ADMIN_ID = '7cec38b5-4892-43e0-b20c-db7cdada1d9f';

const statuses = {
  new: 'Yangi',
  accepted: 'Qabul qilindi',
  preparing: 'Tayyorlanmoqda',
  ready: 'Tayyor',
  delivered: 'Yetkazildi',
  cancelled: 'Bekor qilindi'
};

const statusOrder = [
  'new',
  'accepted',
  'preparing',
  'ready',
  'delivered',
  'cancelled'
];

const navigation = [
  { id: 'dashboard', label: 'Bosh sahifa', icon: '⌂' },
  { id: 'orders', label: 'Buyurtmalar', icon: '▤' },
  { id: 'kitchen', label: 'Oshxona ekrani', icon: '♨' },
  { id: 'reports', label: 'Hisobotlar', icon: '▥' }
];

const pageSize = 20;
const batchSize = 1000;

function startOfDay(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getPeriodRange(period) {
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (period === 'today') return { start: today, end: tomorrow };

  if (period === 'yesterday') {
    const start = new Date(today);
    start.setDate(start.getDate() - 1);
    return { start, end: today };
  }

  if (period === '7') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { start, end: tomorrow };
  }

  if (period === '30') {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { start, end: tomorrow };
  }

  if (period === 'month') {
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: tomorrow
    };
  }

  if (period === 'lastMonth') {
    return {
      start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      end: new Date(today.getFullYear(), today.getMonth(), 1)
    };
  }

  if (period === '6') {
    const start = new Date(today);
    start.setMonth(start.getMonth() - 6);
    return { start, end: tomorrow };
  }

  if (period === '12') {
    const start = new Date(today);
    start.setFullYear(start.getFullYear() - 1);
    return { start, end: tomorrow };
  }

  return null;
}

function money(value) {
  return `${Number(value || 0).toLocaleString('uz-UZ')} so‘m`;
}

function formatDate(value) {
  return new Date(value).toLocaleString('uz-UZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getProductName(item) {
  return item.name || item.title || item.id || 'Mahsulot';
}

function getProductQty(item) {
  return item.qty || item.quantity || 1;
}

function getLocalDateStart(value) {
  return new Date(`${value}T00:00:00`);
}

function getLocalDateEnd(value) {
  const end = getLocalDateStart(value);
  end.setDate(end.getDate() + 1);
  return end;
}

async function fetchAllOrders(start, end) {
  let allOrders = [];
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    let query = supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (start) {
      query = query.gte('created_at', start.toISOString());
    }

    if (end) {
      query = query.lt('created_at', end.toISOString());
    }

    const { data, error } = await query;

    if (error) throw error;

    const batch = data || [];
    allOrders = allOrders.concat(batch);

    hasMore = batch.length === batchSize;
    offset += batchSize;
  }

  return allOrders;
}

export default function Admin() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('oshernazar@gmail.com');
  const [password, setPassword] = useState('');

  const [orders, setOrders] = useState([]);
  const [todayStats, setTodayStats] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [page, setPage] = useState('dashboard');
  const [period, setPeriod] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [activeStatus, setActiveStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [updatingId, setUpdatingId] = useState(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => {
  if (mobileMenu) {
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }

  return () => {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  };
}, [mobileMenu]);

  async function loadOrders() {
    setRefreshing(true);
    setError('');

    try {
      let start = null;
      let end = null;

      if (period === 'custom') {
        if (
          customStart &&
          customEnd &&
          customStart > customEnd
        ) {
          throw new Error(
            'Tugash sanasi boshlanish sanasidan oldin bo‘lishi mumkin emas.'
          );
        }

        if (customStart) start = getLocalDateStart(customStart);
        if (customEnd) end = getLocalDateEnd(customEnd);
      } else {
        const range = getPeriodRange(period);
        if (range) {
          start = range.start;
          end = range.end;
        }
      }

      const [selectedOrders, todayOrders] = await Promise.all([
        fetchAllOrders(start, end),
        fetchAllOrders(
          startOfDay(new Date()),
          (() => {
            const tomorrow = startOfDay(new Date());
            tomorrow.setDate(tomorrow.getDate() + 1);
            return tomorrow;
          })()
        )
      ]);

      setOrders(selectedOrders);
      setTodayStats(todayOrders);
    } catch (err) {
      setError('Buyurtmalarni yuklashda xatolik: ' + err.message);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let mounted = true;

    async function checkSession() {
      const { data, error: sessionError } =
        await supabase.auth.getSession();

      if (!mounted) return;

      if (sessionError) {
        setError(sessionError.message);
      }

      const current = data?.session;

      if (current?.user?.id === ADMIN_ID) {
        setSession(current);
      } else if (current) {
        await supabase.auth.signOut();
      }

      if (mounted) setLoading(false);
    }

    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, current) => {
        if (!mounted) return;

        if (current?.user?.id === ADMIN_ID) {
          setSession(current);
        } else {
          setSession(null);
          setOrders([]);
          setTodayStats([]);
        }
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session) loadOrders();
  }, [session, period, customStart, customEnd]);

  useEffect(() => {
    setPageNumber(1);
  }, [activeStatus, search, period, customStart, customEnd]);

  async function login(e) {
    e.preventDefault();
    setError('');

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      setError('Kirish amalga oshmadi: ' + error.message);
      return;
    }

    if (data.user.id !== ADMIN_ID) {
      await supabase.auth.signOut();
      setError('Bu hisob admin uchun ruxsatga ega emas.');
      return;
    }

    setSession(data.session);
  }

  async function updateStatus(id, status) {
    setUpdatingId(id);
    setError('');

    const { error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', id);

    if (error) {
      setError('Holatni o‘zgartirib bo‘lmadi: ' + error.message);
      setUpdatingId(null);
      return;
    }

    setOrders(previous =>
      previous.map(order =>
        order.id === id ? { ...order, status } : order
      )
    );

    setTodayStats(previous =>
      previous.map(order =>
        order.id === id ? { ...order, status } : order
      )
    );

    setUpdatingId(null);
  }

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
    setOrders([]);
    setTodayStats([]);
    setPassword('');
    setMobileMenu(false);
  }

  const counts = useMemo(() => {
    const result = { all: orders.length };

    statusOrder.forEach(status => {
      result[status] = orders.filter(
        order => order.status === status
      ).length;
    });

    return result;
  }, [orders]);

  const deliveredRevenue = useMemo(
    () =>
      orders
        .filter(order => order.status === 'delivered')
        .reduce((sum, order) => sum + Number(order.total || 0), 0),
    [orders]
  );

  const todayOrders = todayStats;

  const todayRevenue = useMemo(
    () =>
      todayStats
        .filter(order => order.status === 'delivered')
        .reduce((sum, order) => sum + Number(order.total || 0), 0),
    [todayStats]
  );

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();

    return orders.filter(order => {
      const matchesStatus =
        activeStatus === 'all' || order.status === activeStatus;

      const matchesSearch =
        !term ||
        String(order.customer_name || '').toLowerCase().includes(term) ||
        String(order.phone || '').toLowerCase().includes(term) ||
        String(order.id || '').toLowerCase().includes(term);

      return matchesStatus && matchesSearch;
    });
  }, [orders, activeStatus, search]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / pageSize)
  );

  const safePageNumber = Math.min(pageNumber, totalPages);

  const paginatedOrders = filteredOrders.slice(
    (safePageNumber - 1) * pageSize,
    safePageNumber * pageSize
  );

  const chartData = useMemo(() => {
    const days = [];

    for (let i = 6; i >= 0; i--) {
      const date = startOfDay(new Date());
      date.setDate(date.getDate() - i);

      const next = new Date(date);
      next.setDate(next.getDate() + 1);

      const dayOrders = todayStats.length
        ? todayStats.filter(order => {
            const created = new Date(order.created_at);
            return created >= date && created < next;
          })
        : [];

      days.push({
        label: date.toLocaleDateString('uz-UZ', {
          day: '2-digit',
          month: '2-digit'
        }),
        count: dayOrders.length
      });
    }

    return days;
  }, [todayStats]);

  const maxChartCount = Math.max(
    1,
    ...chartData.map(item => item.count)
  );

  if (loading) {
    return (
      <main className="admin-page admin-loading-screen">
        <div>
          <div className="admin-loader">TANDIR ADMIN</div>
          <p>Yuklanmoqda...</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="admin-login-screen">
        <form className="admin-login" onSubmit={login}>
          <div className="login-mark">TG</div>
          <span className="eyebrow">JARQO‘RG‘ON TANDIR GO‘SHTI</span>
          <h1>Admin panel</h1>
          <p>Hisobingizga kiring</p>

          <label htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="Email manzilingiz"
            autoComplete="username"
            required
          />

          <label htmlFor="admin-password">Parol</label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Parolingiz"
            autoComplete="current-password"
            required
          />

          <button className="primary-button" type="submit">
            Tizimga kirish
          </button>

          {error && <p className="admin-error">{error}</p>}
        </form>
      </main>
    );
  }

  function renderOrderCard(order) {
    const products = Array.isArray(order.products)
      ? order.products
      : [];

    return (
      <article className="order-card" key={order.id}>
        <div className="order-card-heading">
          <div className="order-customer">
            <span className="order-id">
              #{String(order.id).slice(0, 8)}
            </span>
            <h3>{order.customer_name}</h3>
          </div>

          <span className={`status-pill status-${order.status}`}>
            {statuses[order.status] || order.status}
          </span>
        </div>

        <div className="order-details">
          <p><span>Telefon</span><b>{order.phone}</b></p>
          <p><span>Manzil</span><b>{order.address || 'Olib ketish'}</b></p>
          <p><span>Vaqt</span><b>{formatDate(order.created_at)}</b></p>
          <p><span>Izoh</span><b>{order.note || 'Izoh yo‘q'}</b></p>
        </div>

        <div className="order-items">
          <strong>Buyurtma tarkibi</strong>

          {products.map((item, index) => (
            <div className="order-item" key={index}>
              <span>{getProductName(item)}</span>
              <b>× {getProductQty(item)}</b>
            </div>
          ))}
        </div>

        <div className="order-total">
          <span>Jami</span>
          <strong>{money(order.total)}</strong>
        </div>

        <div className="order-change">
          <label>Buyurtma holati</label>
          <select
            value={order.status}
            disabled={updatingId === order.id}
            onChange={e => updateStatus(order.id, e.target.value)}
          >
            {statusOrder.map(status => (
              <option value={status} key={status}>
                {statuses[status]}
              </option>
            ))}
          </select>

          {updatingId === order.id && (
            <small>Saqlanmoqda...</small>
          )}
        </div>

        <div className="order-actions">
          <a href={`tel:${order.phone}`}>☎ Qo‘ng‘iroq</a>
          <a
            href={`sms:${order.phone}?body=${encodeURIComponent(
              `Assalomu alaykum, ${order.customer_name}! Jarqo‘rg‘on Tandir Go‘shtidan sizga murojaat qilyapmiz. Buyurtmangiz holati: ${statuses[order.status] || order.status}. Rahmat!`
            )}`}
          >
            SMS yuborish
          </a>
        </div>
      </article>
    );
  }

  function renderDashboard() {
    return (
      <>
        <div className="welcome-row">
          <div>
            <span className="eyebrow">BOSHQARUV MARKAZI</span>
            <h2>Xush kelibsiz!</h2>
            <p>Restoran buyurtmalari va savdolarini kuzating.</p>
          </div>

          <button
            className="secondary-button"
            onClick={loadOrders}
            disabled={refreshing}
          >
            {refreshing ? 'Yangilanmoqda...' : '↻ Yangilash'}
          </button>
        </div>

        <div className="dashboard-stats">
          <div className="metric-card metric-highlight">
            <span>Bugungi buyurtmalar</span>
            <strong>{todayOrders.length}</strong>
            <small>Bugun kelib tushgan</small>
          </div>

          <div className="metric-card">
            <span>Yangi buyurtmalar</span>
            <strong>{counts.new || 0}</strong>
            <small>Tanlangan davr bo‘yicha</small>
          </div>

          <div className="metric-card">
            <span>Tayyorlanmoqda</span>
            <strong>{counts.preparing || 0}</strong>
            <small>Oshxonada</small>
          </div>

          <div className="metric-card">
            <span>Yetkazilganlar</span>
            <strong>{counts.delivered || 0}</strong>
            <small>Tanlangan davr bo‘yicha</small>
          </div>

          <div className="metric-card metric-revenue">
            <span>Bugungi tushum</span>
            <strong>{money(todayRevenue)}</strong>
            <small>Bugun yetkazilgan buyurtmalar</small>
          </div>

          <div className="metric-card">
            <span>Davr tushumi</span>
            <strong>{money(deliveredRevenue)}</strong>
            <small>Tanlangan davr bo‘yicha</small>
          </div>
        </div>

        <section className="panel-section">
          <div className="section-heading">
            <div>
              <h3>So‘nggi 7 kun</h3>
              <p>Kunlik buyurtmalar soni</p>
            </div>

            <button
              className="text-button"
              onClick={() => setPage('reports')}
            >
              Hisobotlar →
            </button>
          </div>

          <div className="chart-card">
            <div className="simple-chart">
              {chartData.map((item, index) => (
                <div className="chart-column" key={index}>
                  <strong>{item.count}</strong>
                  <div className="chart-track">
                    <div
                      className="chart-bar"
                      style={{
                        height: `${Math.max(
                          5,
                          (item.count / maxChartCount) * 100
                        )}%`
                      }}
                    />
                  </div>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel-section">
          <div className="section-heading">
            <div>
              <h3>Yangi buyurtmalar</h3>
              <p>Qabul qilish kutilayotgan buyurtmalar</p>
            </div>

            <button
              className="text-button"
              onClick={() => {
                setPage('orders');
                setActiveStatus('new');
              }}
            >
              Barchasini ko‘rish →
            </button>
          </div>

          {orders.filter(order => order.status === 'new').length === 0 ? (
            <div className="empty-state compact-empty">
              <span>✓</span>
              <h3>Yangi buyurtma yo‘q</h3>
              <p>Yangi buyurtmalar shu yerda ko‘rinadi.</p>
            </div>
          ) : (
            <div className="order-grid">
              {orders
                .filter(order => order.status === 'new')
                .slice(0, 3)
                .map(renderOrderCard)}
            </div>
          )}
        </section>
      </>
    );
  }

  function renderOrders() {
    return (
      <>
        <div className="welcome-row">
          <div>
            <span className="eyebrow">BUYURTMALARNI BOSHQARISH</span>
            <h2>Barcha buyurtmalar</h2>
            <p>Buyurtmalar holatini kuzating va boshqaring.</p>
          </div>

          <button
            className="secondary-button"
            onClick={loadOrders}
            disabled={refreshing}
          >
            {refreshing ? 'Yangilanmoqda...' : '↻ Yangilash'}
          </button>
        </div>

        <div className="filter-panel">
          <div className="search-box">
            <span>⌕</span>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Ism, telefon yoki buyurtma raqami..."
            />
          </div>

          <select
            value={period}
            onChange={e => setPeriod(e.target.value)}
            className="filter-select"
          >
            <option value="today">Bugun</option>
            <option value="yesterday">Kecha</option>
            <option value="7">Oxirgi 7 kun</option>
            <option value="30">Oxirgi 30 kun</option>
            <option value="month">Bu oy</option>
            <option value="lastMonth">O‘tgan oy</option>
            <option value="6">Oxirgi 6 oy</option>
            <option value="12">Oxirgi 12 oy</option>
            <option value="all">Barcha vaqt</option>
            <option value="custom">Sanani o‘zim tanlayman</option>
          </select>
        </div>

        {period === 'custom' && (
          <div className="custom-date-panel">
            <label>
              Boshlanish sanasi
              <input
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
              />
            </label>

            <label>
              Tugash sanasi
              <input
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
              />
            </label>
          </div>
        )}

        <div className="status-filters">
          <button
            className={activeStatus === 'all' ? 'selected' : ''}
            onClick={() => setActiveStatus('all')}
          >
            Barchasi <b>{counts.all}</b>
          </button>

          {statusOrder.map(status => (
            <button
              key={status}
              className={activeStatus === status ? 'selected' : ''}
              onClick={() => setActiveStatus(status)}
            >
              {statuses[status]} <b>{counts[status] || 0}</b>
            </button>
          ))}
        </div>

        <div className="section-heading results-heading">
          <h3>{filteredOrders.length} ta buyurtma</h3>
          <span>{safePageNumber}-sahifa / {totalPages}</span>
        </div>

        {paginatedOrders.length === 0 ? (
          <div className="empty-state">
            <span>⌕</span>
            <h3>Buyurtmalar topilmadi</h3>
            <p>Tanlangan sana yoki qidiruv bo‘yicha buyurtma yo‘q.</p>
          </div>
        ) : (
          <div className="order-grid">
            {paginatedOrders.map(renderOrderCard)}
          </div>
        )}

        {totalPages > 1 && (
          <div className="pagination">
            <button
              disabled={safePageNumber === 1}
              onClick={() => setPageNumber(n => Math.max(1, n - 1))}
            >
              ← Oldingi
            </button>

            <span>{safePageNumber} / {totalPages}</span>

            <button
              disabled={safePageNumber === totalPages}
              onClick={() =>
                setPageNumber(n => Math.min(totalPages, n + 1))
              }
            >
              Keyingi →
            </button>
          </div>
        )}
      </>
    );
  }

  function renderKitchen() {
    const kitchenOrders = orders.filter(order =>
      ['new', 'accepted', 'preparing', 'ready'].includes(order.status)
    );

    return (
      <>
        <div className="welcome-row">
          <div>
            <span className="eyebrow">OSHXONA BOSHQARUVI</span>
            <h2>Oshxona ekrani</h2>
            <p>Buyurtmalarni tayyorlash jarayonini kuzating.</p>
          </div>

          <button
            className="secondary-button"
            onClick={loadOrders}
            disabled={refreshing}
          >
            {refreshing ? 'Yangilanmoqda...' : '↻ Yangilash'}
          </button>
        </div>

        <div className="kitchen-columns">
          {['new', 'accepted', 'preparing', 'ready'].map(status => {
            const list = kitchenOrders.filter(
              order => order.status === status
            );

            return (
              <section className="kitchen-column" key={status}>
                <div className="kitchen-column-title">
                  <h3>{statuses[status]}</h3>
                  <span>{list.length}</span>
                </div>

                {list.length === 0 && (
                  <p className="kitchen-empty">Buyurtma yo‘q</p>
                )}

                {list.map(order => (
                  <article className="kitchen-card" key={order.id}>
                    <span className="order-id">
                      #{String(order.id).slice(0, 8)}
                    </span>

                    <h4>{order.customer_name}</h4>
                    <p>{formatDate(order.created_at)}</p>

                    <div className="kitchen-items">
                      {(Array.isArray(order.products)
                        ? order.products
                        : []
                      ).map((item, index) => (
                        <div key={index}>
                          {getProductName(item)}
                          <b>× {getProductQty(item)}</b>
                        </div>
                      ))}
                    </div>

                    <strong className="kitchen-total">
                      {money(order.total)}
                    </strong>

                    <select
                      value={order.status}
                      disabled={updatingId === order.id}
                      onChange={e =>
                        updateStatus(order.id, e.target.value)
                      }
                    >
                      {statusOrder.map(value => (
                        <option key={value} value={value}>
                          {statuses[value]}
                        </option>
                      ))}
                    </select>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      </>
    );
  }

  function renderReports() {
    const monthly = {};

    orders.forEach(order => {
      const date = new Date(order.created_at);
      const key = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, '0')}`;

      if (!monthly[key]) {
        monthly[key] = {
          count: 0,
          revenue: 0,
          delivered: 0
        };
      }

      monthly[key].count += 1;

      if (order.status === 'delivered') {
        monthly[key].revenue += Number(order.total || 0);
        monthly[key].delivered += 1;
      }
    });

    const months = Object.entries(monthly).sort((a, b) =>
      b[0].localeCompare(a[0])
    );

    return (
      <>
        <div className="welcome-row">
          <div>
            <span className="eyebrow">SAVDO TAHLILI</span>
            <h2>Hisobotlar</h2>
            <p>Tanlangan davr uchun buyurtmalar va tushumlar.</p>
          </div>

          <button
            className="secondary-button"
            onClick={loadOrders}
            disabled={refreshing}
          >
            {refreshing ? 'Yangilanmoqda...' : '↻ Yangilash'}
          </button>
        </div>

        <div className="report-period">
          <label>Hisobot davri</label>
          <select
            value={period}
            onChange={e => setPeriod(e.target.value)}
          >
            <option value="today">Bugun</option>
            <option value="7">Oxirgi 7 kun</option>
            <option value="30">Oxirgi 30 kun</option>
            <option value="month">Bu oy</option>
            <option value="lastMonth">O‘tgan oy</option>
            <option value="6">Oxirgi 6 oy</option>
            <option value="12">Oxirgi 12 oy</option>
            <option value="all">Barcha vaqt</option>
            <option value="custom">Sanani o‘zim tanlayman</option>
          </select>
        </div>

        {period === 'custom' && (
          <div className="custom-date-panel">
            <label>
              Boshlanish sanasi
              <input
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
              />
            </label>

            <label>
              Tugash sanasi
              <input
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
              />
            </label>
          </div>
        )}

        <div className="dashboard-stats report-stats">
          <div className="metric-card">
            <span>Jami buyurtmalar</span>
            <strong>{orders.length}</strong>
          </div>

          <div className="metric-card">
            <span>Yetkazilganlar</span>
            <strong>{counts.delivered || 0}</strong>
          </div>

          <div className="metric-card metric-revenue">
            <span>Yetkazilgan buyurtmalar tushumi</span>
            <strong>{money(deliveredRevenue)}</strong>
          </div>
        </div>

        <section className="panel-section">
          <div className="section-heading">
            <div>
              <h3>Oylar bo‘yicha hisobot</h3>
              <p>Eski buyurtmalar ham shu ro‘yxatda saqlanadi.</p>
            </div>
          </div>

          {months.length === 0 ? (
            <div className="empty-state">
              <h3>Hisobot mavjud emas</h3>
              <p>Tanlangan davrda buyurtmalar topilmadi.</p>
            </div>
          ) : (
            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Oy</th>
                    <th>Buyurtmalar</th>
                    <th>Yetkazilgan</th>
                    <th>Tushum</th>
                  </tr>
                </thead>

                <tbody>
                  {months.map(([month, info]) => (
                    <tr key={month}>
                      <td>{month}</td>
                      <td>{info.count}</td>
                      <td>{info.delivered}</td>
                      <td>{money(info.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <div className="admin-layout">
      {mobileMenu && (
        <button
          className="mobile-overlay"
          aria-label="Menyuni yopish"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside
        className={`admin-sidebar ${
          mobileMenu ? 'sidebar-open' : ''
        }`}
      >
        <div className="sidebar-brand">
          <div className="brand-mark">TG</div>

          <div className="brand-text">
            <strong>TANDIR</strong>
            <span>GO‘SHTI ADMIN</span>
          </div>

          <button
            className="mobile-close"
            aria-label="Menyuni yopish"
            onClick={() => setMobileMenu(false)}
          >
            ×
          </button>
        </div>

        <div className="sidebar-caption">ASOSIY MENYU</div>

        <nav className="sidebar-nav">
          {navigation.map(item => (
            <button
              key={item.id}
              className={page === item.id ? 'nav-active' : ''}
              onClick={() => {
                setPage(item.id);
                setMobileMenu(false);
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>

              {item.id === 'orders' && counts.new > 0 && (
                <b className="nav-count">{counts.new}</b>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="user-avatar">A</div>
            <div>
              <strong>Administrator</strong>
              <span>Admin hisob</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={logout}>
            ↪ Chiqish
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="main-topbar">
          <button
            className="mobile-menu-button"
            aria-label="Menyuni ochish"
            aria-expanded={mobileMenu}
            onClick={() => setMobileMenu(true)}
          >
            <span />
            <span />
            <span />
          </button>

          <div className="topbar-title">
            <strong>
              {navigation.find(item => item.id === page)?.label}
            </strong>
            <span>Jarqo‘rg‘on Tandir Go‘shti</span>
          </div>

          <div className="topbar-right">
            <span className="live-indicator">Tizim faol</span>

            <button
              className="topbar-refresh"
              aria-label="Buyurtmalarni yangilash"
              onClick={loadOrders}
              disabled={refreshing}
            >
              ↻
            </button>
          </div>
        </header>

        <main className="admin-content">
          {error && (
            <div className="admin-alert" role="alert">
              <span>{error}</span>
              <button
                aria-label="Xabarni yopish"
                onClick={() => setError('')}
              >
                ×
              </button>
            </div>
          )}

          {page === 'dashboard' && renderDashboard()}
          {page === 'orders' && renderOrders()}
          {page === 'kitchen' && renderKitchen()}
          {page === 'reports' && renderReports()}
        </main>

        <footer className="admin-footer">
          <span>Tandir Go‘shti boshqaruv tizimi</span>
          <span>© {new Date().getFullYear()}</span>
        </footer>
      </div>
    </div>
  );
}
