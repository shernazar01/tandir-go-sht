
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

const tabs = [
  { value: 'all', label: 'Barcha buyurtmalar' },
  { value: 'new', label: 'Yangi' },
  { value: 'accepted', label: 'Qabul qilindi' },
  { value: 'preparing', label: 'Tayyorlanmoqda' },
  { value: 'ready', label: 'Tayyor' },
  { value: 'delivered', label: 'Yetkazildi' },
  { value: 'cancelled', label: 'Bekor qilindi' }
];

function getDateStart(days) {
  if (days === 'all') return null;

  const date = new Date();
  date.setHours(0, 0, 0, 0);

  if (days === 'today') return date;

  date.setDate(date.getDate() - Number(days) + 1);
  return date;
}

export default function Admin() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('oshernazar@gmail.com');
  const [password, setPassword] = useState('');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [period, setPeriod] = useState('today');
  const [updatingId, setUpdatingId] = useState(null);

  async function loadOrders() {
    setRefreshing(true);
    setError('');

    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setError('Buyurtmalarni yuklashda xatolik: ' + error.message);
    } else {
      setOrders(data || []);
    }

    setRefreshing(false);
  }

  useEffect(() => {
    let mounted = true;

    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      const current = data.session;

      if (!mounted) return;

      if (current?.user.id === ADMIN_ID) {
        setSession(current);
        await loadOrders();
      } else if (current) {
        await supabase.auth.signOut();
      }

      if (mounted) setLoading(false);
    }

    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, current) => {
        if (!mounted) return;

        if (current?.user.id === ADMIN_ID) {
          setSession(current);
        } else {
          setSession(null);
        }
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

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
    await loadOrders();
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

    setUpdatingId(null);
  }

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
    setOrders([]);
  }

  const periodOrders = useMemo(() => {
    const start = getDateStart(period);

    if (!start) return orders;

    return orders.filter(order =>
      new Date(order.created_at) >= start
    );
  }, [orders, period]);

  const visibleOrders = periodOrders.filter(order =>
    activeTab === 'all' || order.status === activeTab
  );

  const countFor = status =>
    periodOrders.filter(order => order.status === status).length;

  if (loading) {
    return (
      <main className="admin-page">
        <div className="admin-loading">Yuklanmoqda...</div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="admin-page admin-login-page">
        <form className="admin-login" onSubmit={login}>
          <div className="admin-logo">TG</div>
          <h1>TANDIR ADMIN</h1>
          <p>Admin panelga kirish</p>

          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="Email"
            required
          />

          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Parol"
            required
          />

          <button type="submit" className="gold-button">
            Kirish
          </button>

          {error && <p className="admin-error">{error}</p>}
        </form>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <div className="admin-brand">
            <span className="admin-logo">TG</span>
            <div>
              <h1>TANDIR ADMIN</h1>
              <p>Buyurtmalar boshqaruvi</p>
            </div>
          </div>
        </div>

        <button className="logout-button" onClick={logout}>
          Chiqish
        </button>
      </header>

      {error && <p className="admin-error admin-alert">{error}</p>}

      <section className="admin-top">
        <div>
          <h2>Buyurtmalar</h2>
          <p>Barcha buyurtmalarni shu yerdan boshqaring</p>
        </div>

        <div className="admin-top-actions">
          <select
            className="period-select"
            value={period}
            onChange={e => setPeriod(e.target.value)}
          >
            <option value="today">Bugungi</option>
            <option value="7">Oxirgi 7 kun</option>
            <option value="30">Oxirgi 30 kun</option>
            <option value="all">Barcha vaqt</option>
          </select>

          <button
            className="refresh-button"
            onClick={loadOrders}
            disabled={refreshing}
          >
            {refreshing ? 'Yuklanmoqda...' : '↻ Yangilash'}
          </button>
        </div>
      </section>

      <section className="admin-stats">
        <div className="stat-card stat-total">
          <span>Jami buyurtmalar</span>
          <strong>{periodOrders.length}</strong>
        </div>

        <div className="stat-card stat-new">
          <span>Yangi</span>
          <strong>{countFor('new')}</strong>
        </div>

        <div className="stat-card stat-accepted">
          <span>Qabul qilindi</span>
          <strong>{countFor('accepted')}</strong>
        </div>

        <div className="stat-card stat-preparing">
          <span>Tayyorlanmoqda</span>
          <strong>{countFor('preparing')}</strong>
        </div>

        <div className="stat-card stat-ready">
          <span>Tayyor</span>
          <strong>{countFor('ready')}</strong>
        </div>

        <div className="stat-card stat-delivered">
          <span>Yetkazildi</span>
          <strong>{countFor('delivered')}</strong>
        </div>
      </section>

      <nav className="admin-tabs">
        {tabs.map(tab => (
          <button
            key={tab.value}
            className={activeTab === tab.value ? 'active' : ''}
            onClick={() => setActiveTab(tab.value)}
          >
            {tab.label}
            <span>
              {tab.value === 'all'
                ? periodOrders.length
                : countFor(tab.value)}
            </span>
          </button>
        ))}
      </nav>

      <section className="admin-list-heading">
        <h2>
          {tabs.find(tab => tab.value === activeTab)?.label}
        </h2>
        <span>{visibleOrders.length} ta buyurtma</span>
      </section>

      {visibleOrders.length === 0 ? (
        <div className="admin-empty">
          <div>□</div>
          <h3>Buyurtmalar topilmadi</h3>
          <p>Bu bo‘limda hozircha buyurtma mavjud emas.</p>
        </div>
      ) : (
        <section className="admin-orders">
          {visibleOrders.map(order => (
            <article className="admin-order" key={order.id}>
              <div className="order-card-top">
                <div>
                  <span className="order-number">
                    BUYURTMA #{String(order.id).slice(0, 8)}
                  </span>
                  <h3>{order.customer_name}</h3>
                </div>

                <span className={`status-badge status-${order.status}`}>
                  {statuses[order.status] || order.status}
                </span>
              </div>

              <div className="order-info">
                <p><span>Telefon:</span> {order.phone}</p>
                <p><span>Manzil:</span> {order.address || 'Olib ketish'}</p>
                <p><span>Izoh:</span> {order.note || 'Yo‘q'}</p>
                <p>
                  <span>Sana:</span>{' '}
                  {new Date(order.created_at).toLocaleString('uz-UZ')}
                </p>
              </div>

              <div className="order-products">
                <h4>Mahsulotlar</h4>
                {(Array.isArray(order.products) ? order.products : []).map(
                  (item, index) => (
                    <div className="product-row" key={index}>
                      <span>{item.name || item.title || item.id}</span>
                      <strong>× {item.qty || item.quantity || 1}</strong>
                    </div>
                  )
                )}
              </div>

              <div className="order-total">
                <span>Jami summa</span>
                <strong>
                  {Number(order.total).toLocaleString('uz-UZ')} so‘m
                </strong>
              </div>

              <div className="order-status-control">
                <label>Buyurtma holatini o‘zgartirish</label>
                <select
                  value={order.status}
                  disabled={updatingId === order.id}
                  onChange={e => updateStatus(order.id, e.target.value)}
                >
                  {Object.entries(statuses).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                {updatingId === order.id && (
                  <small>Saqlanmoqda...</small>
                )}
              </div>

              <div className="admin-actions">
                <a href={`tel:${order.phone}`}>☎ Qo‘ng‘iroq</a>
                <a
                  href={`sms:${order.phone}?body=${encodeURIComponent(
                    `Assalomu alaykum, ${order.customer_name}! Jarqo‘rg‘on Tandir Go‘shtidan sizga murojaat qilyapmiz. Buyurtmangiz holati: ${statuses[order.status] || order.status}. Rahmat!`
                  )}`}
                >
                  SMS
                </a>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
