import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';
import './admin.css';

const ADMIN_ID = '7cec38b5-4892-43e0-b20c-db7cdada1d9f';

const STATUS = {
  new: 'Yangi',
  accepted: 'Qabul qilindi',
  preparing: 'Tayyorlanmoqda',
  ready: 'Tayyor',
  delivering: 'Yetkazilmoqda',
  delivered: 'Yetkazildi',
  cancelled: 'Bekor qilindi'
};

const STATUS_ORDER = ['new', 'accepted', 'preparing', 'ready', 'delivering', 'delivered', 'cancelled'];
const PAGE_SIZE = 12;

const money = value =>
  `${Number(value || 0).toLocaleString('uz-UZ')} so‘m`;

const dateTime = value => {
  if (!value) return 'Sana yo‘q';
  return new Date(value).toLocaleString('uz-UZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const dateInputValue = date => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const startOfDay = date => {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
};

function getPeriodRange(period, customFrom, customTo) {
  const now = new Date();
  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (period === 'today') return [today, tomorrow];

  if (period === 'yesterday') {
    const from = new Date(today);
    from.setDate(from.getDate() - 1);
    return [from, today];
  }

  if (period === '7days') {
    const from = new Date(today);
    from.setDate(from.getDate() - 6);
    return [from, tomorrow];
  }

  if (period === '30days') {
    const from = new Date(today);
    from.setDate(from.getDate() - 29);
    return [from, tomorrow];
  }

  if (period === 'thisMonth') {
    return [new Date(now.getFullYear(), now.getMonth(), 1), tomorrow];
  }

  if (period === 'lastMonth') {
    return [
      new Date(now.getFullYear(), now.getMonth() - 1, 1),
      new Date(now.getFullYear(), now.getMonth(), 1)
    ];
  }

  if (period === '6months') {
    return [new Date(now.getFullYear(), now.getMonth() - 5, 1), tomorrow];
  }

  if (period === '1year') {
    return [new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()), tomorrow];
  }

  if (period === 'custom') {
    const from = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : null;
    const to = customTo ? new Date(`${customTo}T00:00:00`) : null;
    if (to) to.setDate(to.getDate() + 1);
    return [from, to];
  }

  return [null, null];
}

function getProducts(order) {
  const products = order?.products ?? order?.items ?? [];

  if (Array.isArray(products)) return products;

  if (products && typeof products === 'object') {
    return Object.values(products);
  }

  return [];
}

function productText(product) {
  if (typeof product === 'string') return product;

  const name =
    product?.name ||
    product?.title ||
    product?.product_name ||
    product?.label ||
    'Mahsulot';

  const quantity =
    product?.qty ??
    product?.quantity ??
    product?.count ??
    1;

  return `${name} × ${quantity}`;
}

function orderTotal(order) {
  return Number(order?.total ?? order?.total_price ?? order?.amount ?? 0);
}

function getOrderType(order) {
  const type = order?.order_type || order?.type || '';
  const normalized = String(type).toLowerCase();

  if (normalized.includes('delivery') || normalized.includes('yetkaz')) {
    return 'Yetkazib berish';
  }

  if (normalized.includes('pickup') || normalized.includes('olib')) {
    return 'Olib ketish';
  }

  return type || 'Buyurtma';
}

function getSmsMessage(order) {
  const customer = order?.customer_name || order?.name || 'mijoz';
  const orderType = getOrderType(order);
  const isDelivery = orderType === 'Yetkazib berish';

  const statusMessages = {
    new: 'Buyurtmangiz qabul qilindi va ko‘rib chiqilmoqda.',
    accepted: 'Buyurtmangiz tasdiqlandi.',
    preparing: 'Buyurtmangiz tayyorlanmoqda.',
    ready: isDelivery
      ? 'Buyurtmangiz tayyor bo‘ldi. Tez orada yetkazib beramiz.'
      : 'Buyurtmangiz tayyor bo‘ldi. Olib ketishingiz mumkin.',
    delivering: 'Buyurtmangiz sizga yetkazib berilmoqda.',
    delivered: isDelivery
      ? 'Buyurtmangiz sizga yetkazildi. Xaridingiz uchun rahmat!'
      : 'Buyurtmangiz olib ketildi. Xaridingiz uchun rahmat!',
    cancelled: 'Buyurtmangiz bekor qilindi. Noqulaylik uchun uzr so‘raymiz.'
  };

  const message = statusMessages[order?.status] || 'Buyurtmangiz holati yangilandi.';

  return `Assalomu alaykum, ${customer}! Jarqo‘rg‘on Tandir Go‘shtidan xabar: ${message}`;
}

function getSmsHref(order, phone) {
  const smsPhone = String(phone || '').replace(/[^0-9+]/g, '');
  const message = encodeURIComponent(getSmsMessage(order));
  return `sms:${smsPhone}?body=${message}`;
}

export default function Admin() {
  const [session, setSession] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activePage, setActivePage] = useState('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioRef = useRef(null);

  const [period, setPeriod] = useState('today');
  const [customFrom, setCustomFrom] = useState(dateInputValue(new Date()));
  const [customTo, setCustomTo] = useState(dateInputValue(new Date()));

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState(null);

  const [lastUpdated, setLastUpdated] = useState(null);
  const [incomingOrder, setIncomingOrder] = useState(null);
  const knownOrderIdsRef = useRef(new Set());
  const ordersInitializedRef = useRef(false);

  const playNotificationSound = useCallback(() => {
    const context = audioRef.current;
    if (!context || context.state !== 'running') return;

    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, context.currentTime);
      oscillator.frequency.setValueAtTime(1175, context.currentTime + 0.16);

      gain.gain.setValueAtTime(0.001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.22, context.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.55);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.56);
    } catch (soundError) {
      console.warn('Ovoz ijro etilmadi:', soundError);
    }
  }, []);

  const enableSound = async () => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        setError('Brauzeringiz ovoz funksiyasini qo‘llab-quvvatlamaydi.');
        return;
      }

      if (!audioRef.current) {
        audioRef.current = new AudioContextClass();
      }

      if (audioRef.current.state === 'suspended') {
        await audioRef.current.resume();
      }

      setSoundEnabled(true);
      setNotice('Yangi buyurtmalar uchun ovoz yoqildi.');
      setError('');
    } catch {
      setError('Ovozni yoqib bo‘lmadi. Sahifani qayta ochib ko‘ring.');
    }
  };

  const loadOrders = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError('');

    try {
      let allOrders = [];
      let from = 0;
      const batchSize = 1000;

      while (true) {
        const { data, error: fetchError } = await supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, from + batchSize - 1);

        if (fetchError) throw fetchError;

        const batch = data || [];
        allOrders = allOrders.concat(batch);

        if (batch.length < batchSize) break;
        from += batchSize;
      }

      setOrders(allOrders);
      knownOrderIdsRef.current = new Set(allOrders.map(order => order.id));
      ordersInitializedRef.current = true;
      setLastUpdated(new Date());
    } catch (fetchError) {
      setError(fetchError.message || 'Buyurtmalarni yuklashda xatolik yuz berdi.');
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (mounted) {
        setSession(data.session || null);
        setCheckingAuth(false);
      }
    };

    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      setCheckingAuth(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setOrders([]);
      return;
    }

    loadOrders();
  }, [session, loadOrders]);

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel('restaurant-orders-live')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'orders'
        },
        payload => {
          const newOrder = payload.new;

          if (!newOrder?.id || knownOrderIdsRef.current.has(newOrder.id)) return;
          knownOrderIdsRef.current.add(newOrder.id);
          setOrders(previous => [newOrder, ...previous.filter(order => order.id !== newOrder.id)]);
          setLastUpdated(new Date());

          if (newOrder.status === 'new') {
            setIncomingOrder(newOrder);
            playNotificationSound();
            setNotice('Yangi buyurtma kelib tushdi!');
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders'
        },
        payload => {
          const updatedOrder = payload.new;
          setOrders(previous =>
            previous.map(order =>
              order.id === updatedOrder.id ? updatedOrder : order
            )
          );
        }
      )
      .subscribe((status, subscriptionError) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Buyurtmalar jonli ulanishida xatolik:', subscriptionError || status);
          setError('Jonli buyurtma aloqasi uzildi. Avtomatik tekshirish davom etadi.');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, playNotificationSound]);

  // Realtime xabari kechiksa yoki uzilsa, yangi buyurtmalarni davriy tekshiradi.
  useEffect(() => {
    if (!session) return;

    let active = true;
    const checkForNewOrders = async () => {
      const { data, error: pollError } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!active || !ordersInitializedRef.current || pollError || !data) return;

      const freshOrders = data.filter(order => !knownOrderIdsRef.current.has(order.id));
      if (!freshOrders.length) return;

      freshOrders.forEach(order => knownOrderIdsRef.current.add(order.id));
      setOrders(previous => {
        const existingIds = new Set(previous.map(order => order.id));
        return [...freshOrders.filter(order => !existingIds.has(order.id)), ...previous];
      });
      setLastUpdated(new Date());

      const newestNewOrder = freshOrders.find(order => order.status === 'new');
      if (newestNewOrder) {
        setIncomingOrder(newestNewOrder);
        playNotificationSound();
        setNotice('Yangi buyurtma kelib tushdi!');
      }
    };

    const interval = window.setInterval(checkForNewOrders, 12000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session, playNotificationSound]);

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

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleLogin = async event => {
    event.preventDefault();
    setLoginLoading(true);
    setError('');

    try {
      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });

      if (loginError) throw loginError;

      if (data.user?.id !== ADMIN_ID) {
        await supabase.auth.signOut();
        throw new Error('Bu hisobda admin huquqi mavjud emas.');
      }

      setSession(data.session);
    } catch (loginError) {
      setError(loginError.message || 'Kirishda xatolik yuz berdi.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setActivePage('dashboard');
  };

  const changeStatus = async (orderId, nextStatus) => {
    setUpdatingId(orderId);
    setError('');

    const { error: updateError } = await supabase
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', orderId);

    if (updateError) {
      setError(updateError.message || 'Buyurtma holatini o‘zgartirib bo‘lmadi.');
    } else {
      setOrders(previous =>
        previous.map(order =>
          order.id === orderId ? { ...order, status: nextStatus } : order
        )
      );
      setNotice(`Buyurtma holati: ${STATUS[nextStatus]}`);
    }

    setUpdatingId(null);
  };

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  const periodOrders = useMemo(() => {
    const [from, to] = range;

    return orders.filter(order => {
      const created = new Date(order.created_at);
      if (from && created < from) return false;
      if (to && created >= to) return false;
      return true;
    });
  }, [orders, range]);

  const todayOrders = useMemo(() => {
    const today = startOfDay(new Date());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    return orders.filter(order => {
      const created = new Date(order.created_at);
      return created >= today && created < tomorrow;
    });
  }, [orders]);

  const todayRevenue = todayOrders
    .filter(order => order.status !== 'cancelled')
    .reduce((sum, order) => sum + orderTotal(order), 0);

  const todayNewCount = todayOrders.filter(order => order.status === 'new').length;
  const todayDoneCount = todayOrders.filter(
    order => order.status === 'delivered'
  ).length;

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();

    return periodOrders.filter(order => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!query) return true;

      const customer = String(order.customer_name || order.name || '').toLowerCase();
      const phone = String(order.phone || '').toLowerCase();
      const id = String(order.id || '').toLowerCase();

      return customer.includes(query) || phone.includes(query) || id.includes(query);
    });
  }, [periodOrders, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const visibleOrders = filteredOrders.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [period, statusFilter, search, customFrom, customTo]);

  const periodRevenue = periodOrders
    .filter(order => order.status !== 'cancelled')
    .reduce((sum, order) => sum + orderTotal(order), 0);

  const statusCounts = STATUS_ORDER.reduce((result, status) => {
    result[status] = periodOrders.filter(order => order.status === status).length;
    return result;
  }, {});

  const lastSevenDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const day = startOfDay(new Date());
      day.setDate(day.getDate() - (6 - index));

      const nextDay = new Date(day);
      nextDay.setDate(nextDay.getDate() + 1);

      const dayOrders = orders.filter(order => {
        const created = new Date(order.created_at);
        return created >= day && created < nextDay;
      });

      return {
        label: day.toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' }),
        count: dayOrders.length,
        revenue: dayOrders
          .filter(order => order.status !== 'cancelled')
          .reduce((sum, order) => sum + orderTotal(order), 0)
      };
    });
  }, [orders]);

  const maxDailyCount = Math.max(1, ...lastSevenDays.map(day => day.count));

  const goTo = pageName => {
    setActivePage(pageName);
    setMobileMenu(false);
    setError('');
  };

  const renderOrderCard = order => {
    const customer = order.customer_name || order.name || 'Mijoz';
    const phone = order.phone || '';
    const products = getProducts(order);
    const status = STATUS[order.status] || order.status || 'Noma’lum';

    return (
      <article className="order-card" key={order.id}>
        <div className="order-card-top">
          <div>
            <span className="order-number">#{String(order.id).slice(0, 8)}</span>
            <h3>{customer}</h3>
            <p className="order-date">{dateTime(order.created_at)}</p>
          </div>
          <span className={`status-badge status-${order.status || 'new'}`}>
            {status}
          </span>
        </div>

        <div className="order-contact">
          {phone ? (
            <>
              <a href={`tel:${phone}`} className="contact-link">Telefon qilish: {phone}</a>
              <a
                href={getSmsHref(order, phone)}
                className="contact-link sms-link"
              >
                SMS tayyorlash
              </a>
            </>
          ) : (
            <span className="muted">Telefon raqami ko‘rsatilmagan</span>
          )}
        </div>

        <div className="order-products">
          <strong>Buyurtma tarkibi</strong>
          {products.length ? (
            <ul>
              {products.map((product, index) => (
                <li key={`${order.id}-${index}`}>{productText(product)}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">Mahsulotlar ma’lumoti yo‘q</p>
          )}
        </div>

        {order.address && (
          <p className="order-extra"><strong>Manzil:</strong> {order.address}</p>
        )}

        {order.note && (
          <p className="order-extra"><strong>Izoh:</strong> {order.note}</p>
        )}

        <div className="order-card-bottom">
          <div>
            <span className="muted">Jami summa</span>
            <strong className="order-total">{money(orderTotal(order))}</strong>
            <span className="order-type">{getOrderType(order)}</span>
          </div>

          <label className="status-select-wrap">
            <span>Holatini o‘zgartirish</span>
            <select
              value={order.status || 'new'}
              disabled={updatingId === order.id}
              onChange={event => changeStatus(order.id, event.target.value)}
            >
              {STATUS_ORDER.map(statusKey => (
                <option key={statusKey} value={statusKey}>
                  {STATUS[statusKey]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </article>
    );
  };

  if (checkingAuth) {
    return (
      <div className="admin-loading">
        <div className="loading-spinner" />
        <p>Admin panel yuklanmoqda...</p>
      </div>
    );
  }

  if (!session || session.user?.id !== ADMIN_ID) {
    return (
      <main className="login-screen">
        <form className="login-card" onSubmit={handleLogin}>
          <div className="login-mark">TG</div>
          <span className="eyebrow">JARQO‘RG‘ON TANDIR GO‘SHTI</span>
          <h1>Admin panel</h1>
          <p className="login-description">Buyurtmalarni boshqarish tizimiga kiring.</p>

          {error && <div className="alert alert-error">{error}</div>}

          <label className="field-label" htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="Admin email"
            autoComplete="username"
            required
          />

          <label className="field-label" htmlFor="admin-password">Parol</label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder="Parol"
            autoComplete="current-password"
            required
          />

          <button className="primary-button login-button" disabled={loginLoading}>
            {loginLoading ? 'Tekshirilmoqda...' : 'Tizimga kirish'}
          </button>
          <p className="login-foot">Faqat ruxsat berilgan administrator uchun</p>
        </form>
      </main>
    );
  }

  return (
    <div className="admin-layout">
      {mobileMenu && (
        <button
          className="sidebar-overlay"
          aria-label="Menyuni yopish"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside className={`admin-sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">TG</div>
          <div>
            <strong>TANDIR GO‘SHTI</strong>
            <span>ADMIN PANEL</span>
          </div>
          <button
            className="sidebar-close"
            onClick={() => setMobileMenu(false)}
            aria-label="Menyuni yopish"
          >
            ×
          </button>
        </div>

        <div className="sidebar-label">ASOSIY MENYU</div>
        <nav className="sidebar-nav">
          <button
            className={activePage === 'dashboard' ? 'nav-item active' : 'nav-item'}
            onClick={() => goTo('dashboard')}
          >
            <span className="nav-icon">⌂</span> Bosh sahifa
          </button>
          <button
            className={activePage === 'orders' ? 'nav-item active' : 'nav-item'}
            onClick={() => goTo('orders')}
          >
            <span className="nav-icon">▤</span> Buyurtmalar
            {todayNewCount > 0 && <span className="nav-count">{todayNewCount}</span>}
          </button>
          <button
            className={activePage === 'kitchen' ? 'nav-item active' : 'nav-item'}
            onClick={() => goTo('kitchen')}
          >
            <span className="nav-icon">♨</span> Oshxona
          </button>
          <button
            className={activePage === 'reports' ? 'nav-item active' : 'nav-item'}
            onClick={() => goTo('reports')}
          >
            <span className="nav-icon">▥</span> Hisobotlar
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-profile">
            <div className="profile-avatar">A</div>
            <div className="profile-info">
              <strong>Administrator</strong>
              <span>Online</span>
            </div>
          </div>
          <button className="logout-button" onClick={handleLogout}>
            ↪ Tizimdan chiqish
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="main-topbar">
          <div className="topbar-left">
            <button
              className="hamburger-button"
              onClick={() => setMobileMenu(true)}
              aria-label="Menyuni ochish"
            >
              <span />
              <span />
              <span />
            </button>
            <div>
              <h1>
                {activePage === 'dashboard' && 'Bosh sahifa'}
                {activePage === 'orders' && 'Buyurtmalar'}
                {activePage === 'kitchen' && 'Oshxona'}
                {activePage === 'reports' && 'Hisobotlar'}
              </h1>
              <p>Jarqo‘rg‘on Tandir Go‘shti boshqaruv tizimi</p>
            </div>
          </div>

          <div className="topbar-right">
            <button
              className={`sound-button ${soundEnabled ? 'sound-active' : ''}`}
              onClick={enableSound}
            >
              {soundEnabled ? 'Ovoz yoqilgan' : 'Ovozni yoqish'}
            </button>
            <button
              className="refresh-button"
              onClick={() => loadOrders()}
              disabled={loading}
            >
              <span className={loading ? 'refresh-icon spinning' : 'refresh-icon'}>↻</span>
              <span>{loading ? 'Yuklanmoqda' : 'Yangilash'}</span>
            </button>
          </div>
        </header>

        <div className="admin-content">
          {error && (
            <div className="alert alert-error">
              {error}
              <button onClick={() => setError('')} aria-label="Yopish">×</button>
            </div>
          )}

          {notice && (
            <div className="alert alert-success">
              {notice}
              <button onClick={() => setNotice('')} aria-label="Yopish">×</button>
            </div>
          )}

          {incomingOrder && (
            <div className="incoming-order-alert" role="alert" aria-live="assertive">
              <div className="incoming-order-symbol">!</div>
              <div className="incoming-order-copy">
                <strong>YANGI BUYURTMA KELDI</strong>
                <span>{incomingOrder.customer_name || incomingOrder.name || 'Mijoz'} · {money(orderTotal(incomingOrder))}</span>
                <small>{dateTime(incomingOrder.created_at)}</small>
              </div>
              <button className="incoming-order-open" onClick={() => { goTo('orders'); setIncomingOrder(null); }}>Buyurtmani ko‘rish</button>
              <button className="incoming-order-close" onClick={() => setIncomingOrder(null)} aria-label="Bildirishnomani yopish">×</button>
            </div>
          )}

          {activePage === 'dashboard' && (
            <>
              <div className="welcome-row">
                <div>
                  <span className="eyebrow">BUGUNGI NATIJA</span>
                  <h2>Xush kelibsiz!</h2>
                  <p>Restoran buyurtmalari va faoliyatini shu yerdan kuzating.</p>
                </div>
                <div className="updated-label">
                  Oxirgi yangilanish
                  <strong>{lastUpdated ? lastUpdated.toLocaleTimeString('uz-UZ') : '—'}</strong>
                </div>
              </div>

              <section className="stats-grid">
                <div className="stat-card">
                  <div className="stat-top"><span>Bugungi buyurtmalar</span><span className="stat-icon">▤</span></div>
                  <strong>{todayOrders.length}</strong>
                  <small>Bugun qabul qilingan</small>
                </div>
                <div className="stat-card">
                  <div className="stat-top"><span>Yangi buyurtmalar</span><span className="stat-icon gold">◷</span></div>
                  <strong>{todayNewCount}</strong>
                  <small>Ko‘rib chiqish kerak</small>
                </div>
                <div className="stat-card">
                  <div className="stat-top"><span>Yetkazilgan</span><span className="stat-icon green">✓</span></div>
                  <strong>{todayDoneCount}</strong>
                  <small>Muvaffaqiyatli yakunlangan</small>
                </div>
                <div className="stat-card stat-revenue">
                  <div className="stat-top"><span>Bugungi tushum</span><span className="stat-icon">₮</span></div>
                  <strong>{money(todayRevenue)}</strong>
                  <small>Bekor qilinganlar hisoblanmagan</small>
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>So‘nggi buyurtmalar</h2>
                    <p>Eng oxirgi kelib tushgan buyurtmalar</p>
                  </div>
                  <button className="text-button" onClick={() => goTo('orders')}>
                    Barchasini ko‘rish →
                  </button>
                </div>

                {loading && orders.length === 0 ? (
                  <div className="empty-state">Buyurtmalar yuklanmoqda...</div>
                ) : orders.length === 0 ? (
                  <div className="empty-state">
                    <span>▤</span>
                    <strong>Hozircha buyurtmalar yo‘q</strong>
                    <p>Yangi buyurtma kelganda shu yerda ko‘rinadi.</p>
                  </div>
                ) : (
                  <div className="recent-orders">
                    {orders.slice(0, 5).map(renderOrderCard)}
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Oxirgi 7 kun</h2>
                    <p>Har kuni kelib tushgan buyurtmalar soni</p>
                  </div>
                </div>
                <div className="week-chart">
                  {lastSevenDays.map(day => (
                    <div className="chart-column" key={day.label}>
                      <strong>{day.count}</strong>
                      <div className="chart-track">
                        <div
                          className="chart-bar"
                          style={{ height: `${Math.max(5, (day.count / maxDailyCount) * 100)}%` }}
                        />
                      </div>
                      <span>{day.label}</span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {activePage === 'orders' && (
            <section className="panel">
              <div className="panel-heading orders-heading">
                <div>
                  <h2>Barcha buyurtmalar</h2>
                  <p>Buyurtmalarni qidiring va holatini boshqaring</p>
                </div>
                <span className="result-count">{filteredOrders.length} ta buyurtma</span>
              </div>

              <div className="filter-row">
                <input
                  className="search-input"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Ism, telefon yoki ID bo‘yicha qidirish..."
                />
                <select
                  value={period}
                  onChange={event => setPeriod(event.target.value)}
                  aria-label="Sana oralig‘i"
                >
                  <option value="today">Bugun</option>
                  <option value="yesterday">Kecha</option>
                  <option value="7days">Oxirgi 7 kun</option>
                  <option value="30days">Oxirgi 30 kun</option>
                  <option value="thisMonth">Shu oy</option>
                  <option value="lastMonth">O‘tgan oy</option>
                  <option value="6months">6 oy</option>
                  <option value="1year">1 yil</option>
                  <option value="all">Barcha vaqt</option>
                  <option value="custom">Sana tanlash</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={event => setStatusFilter(event.target.value)}
                  aria-label="Buyurtma holati"
                >
                  <option value="all">Barcha holatlar</option>
                  {STATUS_ORDER.map(statusKey => (
                    <option value={statusKey} key={statusKey}>{STATUS[statusKey]}</option>
                  ))}
                </select>
              </div>

              {period === 'custom' && (
                <div className="custom-date-row">
                  <label>Dan <input type="date" value={customFrom} onChange={event => setCustomFrom(event.target.value)} /></label>
                  <label>Gacha <input type="date" value={customTo} onChange={event => setCustomTo(event.target.value)} /></label>
                </div>
              )}

              {visibleOrders.length ? (
                <>
                  <div className="orders-list">
                    {visibleOrders.map(renderOrderCard)}
                  </div>
                  <div className="pagination">
                    <span>{filteredOrders.length} tadan {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredOrders.length)} ko‘rsatilmoqda</span>
                    <div>
                      <button disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Oldingi</button>
                      <strong>{page} / {totalPages}</strong>
                      <button disabled={page >= totalPages} onClick={() => setPage(value => value + 1)}>Keyingi</button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty-state">
                  <span>⌕</span>
                  <strong>Buyurtma topilmadi</strong>
                  <p>Tanlangan sana yoki qidiruv bo‘yicha buyurtma yo‘q.</p>
                </div>
              )}
            </section>
          )}

          {activePage === 'kitchen' && (
            <section className="kitchen-section">
              <div className="kitchen-intro">
                <div>
                  <h2>Oshxona buyurtmalari</h2>
                  <p>Buyurtmalarni bosqichma-bosqich tayyor holatga o‘tkazing.</p>
                </div>
                <span className="live-indicator">Jonli kuzatuv</span>
              </div>

              <div className="kitchen-grid">
                {['new', 'accepted', 'preparing', 'ready'].map(statusKey => {
                  const columnOrders = orders.filter(order => order.status === statusKey);

                  return (
                    <div className={`kitchen-column kitchen-${statusKey}`} key={statusKey}>
                      <div className="kitchen-column-heading">
                        <h3>{STATUS[statusKey]}</h3>
                        <span>{columnOrders.length}</span>
                      </div>

                      {columnOrders.length === 0 ? (
                        <div className="kitchen-empty">Buyurtma yo‘q</div>
                      ) : (
                        columnOrders.map(order => (
                          <article className="kitchen-order" key={order.id}>
                            <div className="kitchen-order-head">
                              <strong>#{String(order.id).slice(0, 8)}</strong>
                              <time>{new Date(order.created_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}</time>
                            </div>
                            <h4>{order.customer_name || order.name || 'Mijoz'}</h4>
                            <ul>
                              {getProducts(order).map((product, index) => (
                                <li key={`${order.id}-k-${index}`}>{productText(product)}</li>
                              ))}
                            </ul>
                            {order.note && <p className="kitchen-note">Izoh: {order.note}</p>}
                            <strong className="kitchen-total">{money(orderTotal(order))}</strong>

                            {statusKey !== 'ready' ? (
                              <button
                                className="kitchen-action"
                                disabled={updatingId === order.id}
                                onClick={() => changeStatus(
                                  order.id,
                                  statusKey === 'new'
                                    ? 'accepted'
                                    : statusKey === 'accepted'
                                      ? 'preparing'
                                      : 'ready'
                                )}
                              >
                                {statusKey === 'new' && 'Qabul qilish'}
                                {statusKey === 'accepted' && 'Tayyorlashni boshlash'}
                                {statusKey === 'preparing' && 'Tayyor bo‘ldi'}
                              </button>
                            ) : (
                              <button
                                className="kitchen-action kitchen-deliver"
                                disabled={updatingId === order.id}
                                onClick={() => changeStatus(order.id, 'delivered')}
                              >
                                Yetkazildi
                              </button>
                            )}
                          </article>
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activePage === 'reports' && (
            <>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Hisobotlar</h2>
                    <p>Tanlangan davr bo‘yicha restoran natijalari</p>
                  </div>
                  <select
                    className="report-period"
                    value={period}
                    onChange={event => setPeriod(event.target.value)}
                  >
                    <option value="today">Bugun</option>
                    <option value="yesterday">Kecha</option>
                    <option value="7days">Oxirgi 7 kun</option>
                    <option value="30days">Oxirgi 30 kun</option>
                    <option value="thisMonth">Shu oy</option>
                    <option value="lastMonth">O‘tgan oy</option>
                    <option value="6months">6 oy</option>
                    <option value="1year">1 yil</option>
                    <option value="all">Barcha vaqt</option>
                    <option value="custom">Sana tanlash</option>
                  </select>
                </div>

                {period === 'custom' && (
                  <div className="custom-date-row">
                    <label>Dan <input type="date" value={customFrom} onChange={event => setCustomFrom(event.target.value)} /></label>
                    <label>Gacha <input type="date" value={customTo} onChange={event => setCustomTo(event.target.value)} /></label>
                  </div>
                )}

                <div className="report-stats">
                  <div className="report-stat">
                    <span>Buyurtmalar soni</span>
                    <strong>{periodOrders.length}</strong>
                  </div>
                  <div className="report-stat">
                    <span>Umumiy tushum</span>
                    <strong>{money(periodRevenue)}</strong>
                  </div>
                  <div className="report-stat">
                    <span>O‘rtacha buyurtma</span>
                    <strong>{money(periodOrders.length ? Math.round(periodRevenue / Math.max(1, periodOrders.filter(order => order.status !== 'cancelled').length)) : 0)}</strong>
                  </div>
                </div>

                <h3 className="report-subtitle">Holatlar bo‘yicha taqsimot</h3>
                <div className="status-report-list">
                  {STATUS_ORDER.map(statusKey => {
                    const count = statusCounts[statusKey] || 0;
                    const percentage = periodOrders.length
                      ? (count / periodOrders.length) * 100
                      : 0;

                    return (
                      <div className="status-report-row" key={statusKey}>
                        <div className="status-report-label">
                          <span className={`status-dot dot-${statusKey}`} />
                          <span>{STATUS[statusKey]}</span>
                          <strong>{count}</strong>
                        </div>
                        <div className="status-report-track">
                          <div
                            className={`status-report-fill fill-${statusKey}`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Oxirgi 7 kunlik ko‘rsatkich</h2>
                    <p>Kunlik buyurtmalar soni</p>
                  </div>
                </div>
                <div className="week-chart report-chart">
                  {lastSevenDays.map(day => (
                    <div className="chart-column" key={day.label}>
                      <strong>{day.count}</strong>
                      <div className="chart-track">
                        <div
                          className="chart-bar"
                          style={{ height: `${Math.max(5, (day.count / maxDailyCount) * 100)}%` }}
                        />
                      </div>
                      <span>{day.label}</span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
