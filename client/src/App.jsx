import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Camera,
  ChevronDown,
  ClipboardList,
  Clock3,
  Construction,
  Crosshair,
  Heart,
  LogIn,
  LogOut,
  Map,
  MapPin,
  Navigation,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  Siren,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { api, imageUrl } from './api.js';

const CITY_CENTER = [-2.129, 106.114];
const STATUS_LABELS = {
  dilaporkan: 'Baru dilaporkan',
  diverifikasi: 'Terverifikasi',
  dalam_perbaikan: 'Dalam perbaikan',
  selesai: 'Selesai',
  ditolak: 'Ditolak',
};
const SEVERITY_LABELS = { ringan: 'Ringan', sedang: 'Sedang', berat: 'Berat' };
const STATUS_OPTIONS = ['dilaporkan', 'diverifikasi', 'dalam_perbaikan', 'selesai', 'ditolak'];

function markerIcon(severity, active) {
  return L.divIcon({
    className: 'map-marker-wrapper',
    html: `<span class="map-marker ${severity} ${active ? 'active' : ''}"><i></i></span>`,
    iconSize: [27, 35],
    iconAnchor: [13, 30],
  });
}

function MapController({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 16, { duration: 0.75 });
  }, [map, target]);
  return null;
}

function LocationPicker({ active, onSelect }) {
  useMapEvents({
    click(event) {
      if (active) onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    },
  });
  return null;
}

function MiniLocationMap({ location, onSelect }) {
  const center = location ? [location.latitude, location.longitude] : CITY_CENTER;
  return (
    <div className="mini-map">
      <MapContainer center={center} zoom={14} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapController target={location ? center : null} />
        <LocationPicker active onSelect={onSelect} />
        {location && <Marker position={center} icon={markerIcon('berat', true)} />}
      </MapContainer>
      <span className="mini-map-hint">Ketuk peta untuk memilih titik</span>
    </div>
  );
}

function App() {
  const [reports, setReports] = useState([]);
  const [myReports, setMyReports] = useState([]);
  const [myReportsLoading, setMyReportsLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('map');
  const [stats, setStats] = useState(null);
  const [meta, setMeta] = useState({ districts: [], roads: [] });
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [nearby, setNearby] = useState(false);
  const [nearbyRadius, setNearbyRadius] = useState(500);
  const [nearbyLocation, setNearbyLocation] = useState(null);
  const [target, setTarget] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [reportData, statsData, metaData] = await Promise.all([
        api('/reports'),
        api('/stats'),
        api('/meta'),
      ]);
      setReports(reportData.reports);
      setStats(statsData);
      setMeta(metaData);
      setSelectedId((current) => current && reportData.reports.some((report) => report.id === current)
        ? current
        : reportData.reports[0]?.id ?? null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMyReports = useCallback(async () => {
    if (!user) {
      setMyReports([]);
      if (tab === 'mine') setSelectedId(null);
      setMyReportsLoading(false);
      return;
    }
    setMyReportsLoading(true);
    try {
      const { reports: ownReports } = await api('/reports/mine');
      setMyReports(ownReports);
      if (tab === 'mine') {
        setSelectedId((current) => current && ownReports.some((report) => report.id === current)
          ? current
          : ownReports[0]?.id ?? null);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setMyReportsLoading(false);
    }
  }, [tab, user]);

  useEffect(() => {
    loadData();
    const savedToken = localStorage.getItem('kiteberlubang-token');
    if (savedToken) {
      api('/auth/me').then(({ user: currentUser }) => setUser(currentUser)).catch(() => {
        localStorage.removeItem('kiteberlubang-token');
      });
    }
  }, [loadData]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadNotifications(0);
      return undefined;
    }
    let active = true;
    async function refreshNotifications() {
      try {
        const result = await api('/notifications');
        if (active) {
          setNotifications(result.notifications);
          setUnreadNotifications(result.unreadCount);
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }
    refreshNotifications();
    const interval = window.setInterval(refreshNotifications, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user]);

  useEffect(() => {
    if (tab === 'mine') loadMyReports();
  }, [tab, loadMyReports]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    api(`/reports/${selectedId}`)
      .then(({ report }) => setDetail(report))
      .catch((requestError) => setError(requestError.message));
  }, [selectedId, reports]);

  useEffect(() => {
    const focusReport = (event) => setTarget(event.detail);
    window.addEventListener('focus-report', focusReport);
    return () => window.removeEventListener('focus-report', focusReport);
  }, []);

  useEffect(() => {
    if (!nearby || !nearbyLocation) return undefined;
    let cancelled = false;
    setBusy(true);
    api(`/reports/nearby?lat=${nearbyLocation.latitude}&lng=${nearbyLocation.longitude}&radius=${nearbyRadius}`)
      .then((result) => {
        if (cancelled) return;
        setReports(result.reports);
        setSelectedId(result.reports[0]?.id ?? null);
        setError(result.reports.length ? '' : `Belum ada laporan dalam radius ${nearbyRadius} m.`);
      })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [nearby, nearbyLocation, nearbyRadius]);

  const filteredReports = useMemo(() => reports.filter((report) => {
    const matchesText = !search || [report.address, report.road, report.district]
      .filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase());
    const matchesSeverity = !severityFilter || report.severity === severityFilter;
    const matchesStatus = !statusFilter || report.status === statusFilter;
    return matchesText && matchesSeverity && matchesStatus;
  }), [reports, search, severityFilter, statusFilter]);

  async function handleNearby() {
    if (!navigator.geolocation) {
      setError('Browser ini tidak mendukung lokasi GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      setNearbyLocation({ latitude: coords.latitude, longitude: coords.longitude });
      setNearby(true);
      setTab('map');
      setTarget([coords.latitude, coords.longitude]);
    }, () => {
      setError('Izin lokasi tidak tersedia. Periksa izin lokasi browser Anda.');
    }, { enableHighAccuracy: true, timeout: 10000 });
  }

  async function confirmReport(reportId) {
    if (!user) {
      setAuthMode('login');
      setAuthOpen(true);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`/reports/${reportId}/confirm`, { method: 'POST' });
      setNearby(false);
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(status) {
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      await api(`/reports/${detail.id}/status`, { method: 'PATCH', body: { status } });
      setNearby(false);
      await loadData();
      await loadMyReports();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    localStorage.removeItem('kiteberlubang-token');
    setUser(null);
    setMyReports([]);
    setNotifications([]);
    setUnreadNotifications(0);
    setNotificationsOpen(false);
    setTab('map');
  }

  async function openNotification(notification) {
    try {
      if (!notification.readAt) {
        await api(`/notifications/${notification.id}/read`, { method: 'PATCH' });
        setNotifications((current) => current.map((item) => item.id === notification.id
          ? { ...item, readAt: new Date().toISOString() }
          : item));
        setUnreadNotifications((count) => Math.max(0, count - 1));
      }
      setNotificationsOpen(false);
      setTab('mine');
      setSelectedId(notification.reportId);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function markAllNotificationsRead() {
    try {
      await api('/notifications/read', { method: 'PATCH' });
      setNotifications((current) => current.map((notification) => ({
        ...notification,
        readAt: notification.readAt || new Date().toISOString(),
      })));
      setUnreadNotifications(0);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function uploadAfterPhotos(reportId, files) {
    if (!files.length) return;
    const form = new FormData();
    files.forEach((file) => form.append('photos', file));
    setBusy(true);
    setError('');
    try {
      await api(`/reports/${reportId}/photos/after`, { method: 'POST', body: form });
      const { report: updatedReport } = await api(`/reports/${reportId}`);
      setDetail(updatedReport);
      await loadData();
      await loadMyReports();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAuth(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const formData = new FormData(event.currentTarget);
    const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
    const body = Object.fromEntries(formData.entries());
    try {
      const result = await api(endpoint, { method: 'POST', body });
      localStorage.setItem('kiteberlubang-token', result.token);
      setUser(result.user);
      setAuthOpen(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={() => { setTab('map'); setNearby(false); loadData(); }}>
          <span className="brand-mark"><Construction size={21} strokeWidth={2.2} /></span>
          <span><strong>Kite<span>Berlubang</span></strong><small>PANGKALPINANG</small></span>
        </a>
        <nav className="main-nav" aria-label="Navigasi utama">
          <button className={tab === 'map' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('map')}><Map size={17} /> Peta laporan</button>
          {user && <button className={tab === 'mine' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('mine')}><ClipboardList size={17} /> Laporan saya</button>}
          <button className={tab === 'stats' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('stats')}><BarChart3 size={17} /> Statistik</button>
        </nav>
        <div className="top-actions">
          {user && <div className="notification-control">
            <button
              className="notification-button"
              aria-label={unreadNotifications ? `Notifikasi, ${unreadNotifications} belum dibaca` : 'Notifikasi'}
              aria-expanded={notificationsOpen}
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              <Bell size={18} />
              {unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
            </button>
            {notificationsOpen && <div className="notification-panel" role="dialog" aria-label="Notifikasi status">
              <div className="notification-panel-heading">
                <strong>Notifikasi</strong>
                {unreadNotifications > 0 && <button onClick={markAllNotificationsRead}>Tandai semua dibaca</button>}
              </div>
              <div className="notification-list">
                {notifications.length ? notifications.map((notification) => (
                  <button
                    className={`notification-item ${notification.readAt ? '' : 'unread'}`}
                    key={notification.id}
                    onClick={() => openNotification(notification)}
                  >
                    <strong>{notification.address || notification.road || 'Laporan jalan berlubang'}</strong>
                    <span>{notification.message}</span>
                    <small>{relativeTime(notification.createdAt)}</small>
                  </button>
                )) : <p className="notification-empty">Belum ada notifikasi status.</p>}
              </div>
            </div>}
          </div>}
          {user ? (
            <div className="user-area">
              <span className="user-avatar"><UserRound size={17} /></span>
              <span className="user-label"><strong>{user.name}</strong><small>{roleLabel(user.role)}</small></span>
              <button className="icon-button logout-button" title="Keluar" onClick={signOut}><LogOut size={17} /></button>
            </div>
          ) : (
            <button className="login-button" onClick={() => { setAuthMode('login'); setAuthOpen(true); }}><LogIn size={16} /> Masuk</button>
          )}
          <button className="report-button" onClick={() => {
            if (!user) { setAuthMode('login'); setAuthOpen(true); return; }
            setReportOpen(true);
          }}><Plus size={18} /> <span>Lapor lubang</span></button>
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Navigasi utama">
        <button className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}><Map size={16} />Peta</button>
        {user && <button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}><ClipboardList size={16} />Laporan saya</button>}
        <button className={tab === 'stats' ? 'active' : ''} onClick={() => setTab('stats')}><BarChart3 size={16} />Statistik</button>
      </nav>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot" /> PANTAU KONDISI JALAN KOTA</div>
            <h1>Jalan aman, <span>perjalanan nyaman.</span></h1>
            <p>Temukan dan laporkan jalan berlubang di Pangkalpinang. Satu laporan kecil bisa mencegah kecelakaan.</p>
            <div className="hero-actions">
              <button className="primary-button" onClick={() => {
                if (!user) { setAuthMode('login'); setAuthOpen(true); return; }
                setReportOpen(true);
              }}><Plus size={17} /> Buat laporan</button>
              <button className="text-button" onClick={() => setTab('stats')}>Lihat statistik <ArrowRight size={16} /></button>
            </div>
          </div>
          <div className="hero-sign" aria-hidden="true">
            <span className="sign-top">HATI-HATI</span>
            <span className="sign-pothole"><i /></span>
            <span className="sign-bottom">JALAN BERLUBANG</span>
          </div>
        </section>

        <section className="summary-grid" aria-label="Ringkasan laporan">
          <SummaryCard icon={<ClipboardList />} label="Total laporan" value={stats?.summary.total ?? '—'} accent="yellow" />
          <SummaryCard icon={<AlertTriangle />} label="Perlu perhatian" value={stats?.summary.active ?? '—'} accent="orange" />
          <SummaryCard icon={<BadgeCheck />} label="Sudah ditangani" value={stats?.summary.resolved ?? '—'} accent="green" />
          <SummaryCard icon={<Siren />} label="Prioritas tinggi" value={stats?.summary.urgent ?? '—'} accent="red" />
        </section>

        {error && <div className="notice" role="status"><AlertTriangle size={17} /><span>{error}</span><button onClick={() => setError('')} aria-label="Tutup"><X size={16} /></button></div>}

        {tab === 'map' ? (
          <section className="workspace">
            <div className="map-panel panel">
              <div className="section-heading">
                <div><span className="section-kicker">PETA KOTA</span><h2>Jelajahi laporan</h2></div>
                <span className="demo-pill"><span /> Data simulasi</span>
              </div>
              <div className="map-container">
                <MapContainer center={CITY_CENTER} zoom={14} scrollWheelZoom>
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapController target={target} />
                  {filteredReports.map((report) => (
                    <Marker
                      key={report.id}
                      position={[report.latitude, report.longitude]}
                      icon={markerIcon(report.severity, selectedId === report.id)}
                      eventHandlers={{ click: () => setSelectedId(report.id) }}
                    >
                      <Popup><strong>{report.road || report.address || 'Laporan jalan berlubang'}</strong><br />{SEVERITY_LABELS[report.severity]} · {STATUS_LABELS[report.status]}</Popup>
                    </Marker>
                  ))}
                </MapContainer>
                <div className="map-legend"><span><i className="legend-dot red" /> Berat</span><span><i className="legend-dot yellow" /> Sedang</span><span><i className="legend-dot green" /> Ringan</span></div>
              </div>
              <div className="map-footer"><span><MapPin size={14} /> Pangkalpinang, Kepulauan Bangka Belitung</span><span>© OpenStreetMap</span></div>
            </div>

            <aside className="reports-panel panel">
              <div className="section-heading report-heading">
                <div><span className="section-kicker">LAPORAN WARGA</span><h2>Lubang terpantau <span className="count-badge">{filteredReports.length}</span></h2></div>
                <button className="refresh-button" title="Muat ulang" onClick={() => { setNearby(false); loadData(); }}><ArrowDown size={16} /></button>
              </div>
              <div className="search-field"><Search size={17} /><input placeholder="Cari jalan atau kecamatan" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="nearby-button" onClick={handleNearby} disabled={busy}><Crosshair size={15} /><span>Sekitar saya</span></button></div>
              <div className="filters">
                <label><span className="sr-only">Filter keparahan</span><select value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}><option value="">Semua tingkat</option><option value="berat">Berat</option><option value="sedang">Sedang</option><option value="ringan">Ringan</option></select><ChevronDown size={14} /></label>
                <label><span className="sr-only">Filter status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Semua status</option>{STATUS_OPTIONS.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}</select><ChevronDown size={14} /></label>
                {nearby && <label className="radius-select"><span className="sr-only">Radius sekitar</span><select value={nearbyRadius} onChange={(event) => setNearbyRadius(Number(event.target.value))}><option value={250}>250 m</option><option value={500}>500 m</option><option value={1000}>1 km</option><option value={2000}>2 km</option></select><ChevronDown size={14} /></label>}
              </div>
              {nearby && <div className="nearby-note"><Navigation size={14} /> Menampilkan laporan dekat lokasi Anda. <button onClick={() => { setNearby(false); loadData(); }}>Lihat semua</button></div>}
              <div className="report-list">
                {loading ? <div className="empty-state">Memuat laporan…</div> : filteredReports.length ? filteredReports.map((report) => (
                  <ReportCard key={report.id} report={report} active={selectedId === report.id} onSelect={() => setSelectedId(report.id)} />
                )) : <div className="empty-state"><MapPin size={23} /><strong>Belum ada laporan</strong><span>Ubah filter atau cari laporan lain.</span></div>}
              </div>
              {filteredReports.length > 0 && <button className="all-reports-button" onClick={() => { setNearby(false); setStatusFilter(''); setSeverityFilter(''); loadData(); }}>Lihat semua laporan <ArrowRight size={15} /></button>}
            </aside>

            {detail && <ReportDetail
              report={detail}
              user={user}
              busy={busy}
              onConfirm={() => confirmReport(detail.id)}
              onUpdateStatus={updateStatus}
              onUploadAfterPhotos={uploadAfterPhotos}
            />}
          </section>
        ) : tab === 'stats' ? <Statistics stats={stats} loading={loading} /> : (
          <MyReports
            reports={myReports}
            loading={myReportsLoading}
            selectedId={selectedId}
            detail={detail?.id === selectedId ? detail : null}
            user={user}
            busy={busy}
            onSelect={setSelectedId}
            onConfirm={() => detail && confirmReport(detail.id)}
            onUpdateStatus={updateStatus}
            onUploadAfterPhotos={uploadAfterPhotos}
          />
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-brand"><Construction size={17} /><strong>KiteBerlubang</strong><span>Warga peduli, jalan lebih baik.</span></div>
        <span className="footer-demo">Prototipe · Data lokasi yang ditampilkan adalah simulasi.</span>
      </footer>

      {reportOpen && <ReportModal
        user={user}
        meta={meta}
        onClose={() => setReportOpen(false)}
        onCreated={(report) => {
          setReportOpen(false);
          setNearby(false);
          setReports((current) => [report, ...current]);
          setMyReports((current) => [report, ...current]);
          setSelectedId(report.id);
          setTarget([report.latitude, report.longitude]);
        }}
      />}
      {authOpen && <AuthModal
        mode={authMode}
        busy={busy}
        onClose={() => setAuthOpen(false)}
        onModeChange={setAuthMode}
        onSubmit={handleAuth}
      />}
    </div>
  );
}

function roleLabel(role) {
  return ({ warga: 'Warga', petugas: 'Petugas', admin: 'Administrator' })[role] || 'Warga';
}

function SummaryCard({ icon, label, value, accent }) {
  return <div className={`summary-card ${accent}`}><span className="summary-icon">{icon}</span><span className="summary-value">{value}</span><span className="summary-label">{label}</span></div>;
}

function ReportCard({ report, active, onSelect }) {
  return (
    <button className={`report-card ${active ? 'selected' : ''}`} onClick={onSelect}>
      <span className={`severity-bar ${report.severity}`} />
      <span className={`report-symbol ${report.severity}`}><MapPin size={17} /></span>
      <span className="report-card-copy">
        <span className="report-road">{report.road || 'Lokasi dalam pemetaan'}</span>
        <span className="report-address">{report.address || report.district || 'Pangkalpinang'}</span>
        <span className="report-meta"><i className={`status-dot ${report.status}`} />{STATUS_LABELS[report.status]} <span>·</span> {relativeTime(report.createdAt)}</span>
      </span>
      <span className="report-confirmations"><Heart size={14} />{report.confirmations}</span>
    </button>
  );
}

function MyReports({
  reports,
  loading,
  selectedId,
  detail,
  user,
  busy,
  onSelect,
  onConfirm,
  onUpdateStatus,
  onUploadAfterPhotos,
}) {
  return (
    <section className="my-reports-page">
      <div className="stats-intro">
        <div><span className="section-kicker">AKUN WARGA</span><h2>Laporan saya</h2><p>Lihat status dan dokumentasi perbaikan laporan yang Anda kirim.</p></div>
        <span className="demo-pill"><span /> {reports.length} laporan</span>
      </div>
      {loading ? <div className="panel stats-loading">Memuat laporan Anda…</div> : reports.length ? (
        <div className="my-reports-layout">
          <aside className="panel my-reports-list">
            <div className="section-heading"><div><span className="section-kicker">RIWAYAT PELAPORAN</span><h2>{reports.length} laporan</h2></div><ClipboardList size={18} className="heading-icon" /></div>
            <div className="report-list">{reports.map((report) => (
              <ReportCard key={report.id} report={report} active={selectedId === report.id} onSelect={() => onSelect(report.id)} />
            ))}</div>
          </aside>
          <div className="my-report-detail">
            {detail ? (
              <ReportDetail
                report={detail}
                user={user}
                busy={busy}
                onConfirm={onConfirm}
                onUpdateStatus={onUpdateStatus}
                onUploadAfterPhotos={onUploadAfterPhotos}
              />
            ) : <div className="panel empty-state"><ClipboardList size={23} /><strong>Pilih laporan</strong><span>Pilih satu laporan untuk melihat detailnya.</span></div>}
          </div>
        </div>
      ) : <div className="panel empty-state my-reports-empty"><ClipboardList size={23} /><strong>Belum ada laporan</strong><span>Laporan yang Anda kirim akan tampil di sini.</span></div>}
    </section>
  );
}

function PhotoGroup({ title, photos, report }) {
  const hasDemoAfterPhoto = photos.some((photo) => photo.url.endsWith('/demo-indonesia-jalan-selesai.jpg'));
  return (
    <section className="photo-group">
      <h4>{title} <span>{photos.length}</span></h4>
      {photos.length ? <div className="photo-grid">{photos.map((photo) => (
        <img
          key={photo.id || photo.url}
          className={photo.url.endsWith('/demo-indonesia-jalan-selesai.jpg') ? 'demo-road-focus' : ''}
          src={imageUrl(photo.url)}
          alt={`Foto ${title.toLowerCase()} ${report.address || 'laporan jalan'}`}
        />
      ))}</div> : <div className="photo-empty"><Camera size={19} /><span>Belum ada foto {title.toLowerCase()}</span></div>}
      {hasDemoAfterPhoto && <small className="photo-credit">Foto: Ela Esti · <a href="https://commons.wikimedia.org/wiki/File:Gambar_Jalan_Aspal_dan_Pepohonan.jpg" target="_blank" rel="noreferrer">CC BY-SA 4.0, Wikimedia Commons</a></small>}
    </section>
  );
}

function ReportDetail({ report, user, busy, onConfirm, onUpdateStatus, onUploadAfterPhotos }) {
  const beforePhotos = report.photos?.filter((photo) => photo.type === 'sebelum') || [];
  const afterPhotos = report.photos?.filter((photo) => photo.type === 'sesudah') || [];
  const [photoError, setPhotoError] = useState('');
  const showAfterPhotos = report.status === 'selesai' || user?.role === 'admin';
  const canUploadAfter = user?.role === 'admin' && report.status === 'selesai';
  useEffect(() => setPhotoError(''), [report.id, report.status]);
  return (
    <div className="detail-panel panel">
      <div className="detail-header"><div><span className="section-kicker">RINCIAN LOKASI</span><h2>Detail laporan</h2></div><span className={`severity-pill ${report.severity}`}><i />{SEVERITY_LABELS[report.severity]}</span></div>
      <div className="detail-photo-groups">
        <PhotoGroup title="Sebelum" photos={beforePhotos} report={report} />
        {showAfterPhotos && <PhotoGroup title="Sesudah" photos={afterPhotos} report={report} />}
      </div>
      {canUploadAfter && <label className={`after-photo-upload ${busy || afterPhotos.length >= 3 ? 'disabled' : ''}`}>
        <Camera size={16} /> Tambahkan foto sesudah
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy || afterPhotos.length >= 3}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files || []);
            event.currentTarget.value = '';
            if (files.length + afterPhotos.length > 3) {
              setPhotoError('Maksimal 3 foto sesudah perbaikan untuk setiap laporan.');
              return;
            }
            setPhotoError('');
            if (files.length) onUploadAfterPhotos(report.id, files);
          }}
        />
        <small>{afterPhotos.length}/3 foto</small>
      </label>}
      {photoError && <p className="photo-upload-error" role="alert">{photoError}</p>}
      <h3 className="detail-road">{report.road || report.address || 'Lokasi laporan'}</h3>
      <p className="detail-address"><MapPin size={15} />{report.address || report.district || 'Pangkalpinang'}</p>
      <div className="detail-status-row"><span className={`status-badge ${report.status}`}><i />{STATUS_LABELS[report.status]}</span><span className="detail-time"><Clock3 size={14} />{relativeTime(report.createdAt)}</span></div>
      <div className="detail-facts">
        <Fact icon={<Ruler size={16} />} label="Diameter" value={report.diameterCm ? `${report.diameterCm} cm` : 'Belum diukur'} />
        <Fact icon={<ArrowDown size={16} />} label="Kedalaman" value={report.depthCm ? `${report.depthCm} cm` : 'Belum diukur'} />
        <Fact icon={<Map size={16} />} label="Kecamatan" value={report.district || 'Belum dipetakan'} />
        <Fact icon={<UserRound size={16} />} label="Pelapor" value={report.reporter || 'Warga'} />
      </div>
      {report.note && <p className="detail-note">“{report.note}”</p>}
      <div className="detail-actions">
        <button className="confirm-button" onClick={onConfirm} disabled={busy || user?.id === report.reporterId}><Heart size={16} /> {user?.id === report.reporterId ? 'Laporan Anda' : 'Konfirmasi'} <strong>{report.confirmations}</strong></button>
        <button className="coordinates-button" onClick={() => window.dispatchEvent(new CustomEvent('focus-report', { detail: [report.latitude, report.longitude] }))}><Crosshair size={15} /> Lihat di peta</button>
      </div>
      {user?.id === report.reporterId && <p className="self-confirm-note">Laporan hanya dapat dikonfirmasi oleh pengguna lain.</p>}
      {user && ['petugas', 'admin'].includes(user.role) && (
        <label className="status-control">Perbarui status
          <select value={report.status} disabled={busy} onChange={(event) => onUpdateStatus(event.target.value)}>
            {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </label>
      )}
      {report.history?.length > 0 && <div className="history-block"><h4>Riwayat perbaikan</h4>{report.history.map((item, index) => <div className="history-row" key={`${item.changedAt}-${index}`}><span className="history-line" /><span><strong>{STATUS_LABELS[item.status]}</strong><small>{item.actor || 'Pembaruan sistem'} · {relativeTime(item.changedAt)}</small></span></div>)}</div>}
      <p className="map-coordinates">{report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}</p>
    </div>
  );
}

function Fact({ icon, label, value }) {
  return <div className="fact"><span className="fact-icon">{icon}</span><span><small>{label}</small><strong>{value}</strong></span></div>;
}

function Statistics({ stats, loading }) {
  if (loading || !stats) return <div className="panel stats-loading">Memuat statistik…</div>;
  const maximum = Math.max(1, ...stats.districts.map((district) => Number(district.total)));
  return (
    <section className="stats-page">
      <div className="stats-intro"><div><span className="section-kicker">DATA TERBUKA WARGA</span><h2>Statistik laporan</h2><p>Pantau titik kerusakan yang masuk, kecamatan terdampak, dan ruas jalan yang perlu diprioritaskan.</p></div><span className="demo-pill"><span /> Data simulasi</span></div>
      <div className="stats-layout">
        <div className="panel district-panel"><div className="section-heading"><div><span className="section-kicker">SEBARAN WILAYAH</span><h2>Laporan per kecamatan</h2></div><MapPin size={18} className="heading-icon" /></div>
          <div className="district-bars">{stats.districts.map((district) => <div className="district-row" key={district.id}><div className="district-label"><strong>{district.name}</strong><span>{district.total} laporan · {district.active} aktif</span></div><div className="bar-track"><span style={{ width: `${Math.max(3, (Number(district.total) / maximum) * 100)}%` }} /></div></div>)}</div>
        </div>
        <div className="panel road-panel"><div className="section-heading"><div><span className="section-kicker">TITIK PRIORITAS</span><h2>Ruas jalan</h2></div><Map size={18} className="heading-icon" /></div>
          <div className="road-rank-list">{stats.roads.map((road, index) => <div className="road-rank" key={road.id}><span className={`rank-number ${index < 3 ? 'top' : ''}`}>{String(index + 1).padStart(2, '0')}</span><span className="rank-name"><strong>{road.name}</strong><small>{road.active} laporan aktif</small></span><strong className="rank-total">{road.total}</strong></div>)}</div>
        </div>
      </div>
      <div className="priority-note"><ShieldCheck size={18} /><span><strong>Prioritas berbasis dampak.</strong> Laporan berat dengan konfirmasi warga tinggi perlu ditinjau lebih dulu oleh petugas.</span></div>
    </section>
  );
}

function ReportModal({ meta, onClose, onCreated }) {
  const [location, setLocation] = useState(null);
  const [districtId, setDistrictId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [photoNames, setPhotoNames] = useState([]);
  const [possibleDuplicates, setPossibleDuplicates] = useState(null);
  const [formError, setFormError] = useState('');

  function selectLocation(nextLocation) {
    setLocation(nextLocation);
    setPossibleDuplicates(null);
    setFormError('');
  }

  function useGps() {
    if (!navigator.geolocation) {
      setFormError('Browser ini tidak mendukung GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => selectLocation({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setFormError('Lokasi tidak bisa diakses. Izinkan akses lokasi atau pilih titik pada peta.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (!location) {
      setFormError('Pilih lokasi melalui GPS atau klik titik pada peta.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    const form = new FormData(event.currentTarget);
    form.set('latitude', String(location.latitude));
    form.set('longitude', String(location.longitude));
    try {
      if (possibleDuplicates === null) {
        const query = new URLSearchParams({
          lat: String(location.latitude),
          lng: String(location.longitude),
          radius: '100',
        });
        const { reports } = await api(`/reports/nearby?${query}`);
        const activeReports = reports.filter((report) => !['selesai', 'ditolak'].includes(report.status));
        if (activeReports.length) {
          setPossibleDuplicates(activeReports);
          return;
        }
        setPossibleDuplicates([]);
      }
      const { report } = await api('/reports', { method: 'POST', body: form });
      onCreated(report);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-card report-modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <div className="modal-heading"><div><span className="section-kicker">LAPORKAN KERUSAKAN</span><h2 id="report-title">Buat laporan baru</h2></div><button className="icon-button" onClick={onClose} aria-label="Tutup"><X size={20} /></button></div>
        <p className="modal-description">Tambahkan foto dan lokasi agar petugas lebih mudah memverifikasi.</p>
        {formError && <div className="form-error" role="alert"><AlertTriangle size={16} /><span>{formError}</span></div>}
        {possibleDuplicates?.length > 0 && <div className="duplicate-warning" role="status" aria-live="polite">
          <div className="duplicate-warning-heading"><AlertTriangle size={17} /><strong>Ada {possibleDuplicates.length} laporan aktif dalam radius 100 m.</strong></div>
          <p>Periksa apakah salah satu laporan ini sudah mencatat lubang yang sama:</p>
          <ul>{possibleDuplicates.slice(0, 3).map((report) => (
            <li key={report.id}>
              <strong>{report.address || report.road || 'Laporan jalan rusak'}</strong>
              <span>{report.distanceM} m · {STATUS_LABELS[report.status]}</span>
            </li>
          ))}</ul>
          <small>Jika ini kerusakan yang berbeda, Anda tetap bisa mengirim laporan.</small>
        </div>}
        <form onSubmit={submit} className="report-form">
          <label className="upload-field"><input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple required onChange={(event) => setPhotoNames(Array.from(event.target.files || []).map((file) => file.name))} /><span className="upload-icon"><Upload size={19} /></span><span><strong>Unggah foto jalan</strong><small>Minimal 1 foto · JPG, PNG, WebP · maks. 5 MB/foto (hingga 3 foto)</small>{photoNames.length > 0 && <small className="file-names">{photoNames.join(', ')}</small>}</span><Camera size={17} className="upload-end" /></label>
          <div className="form-grid">
            <label>Tingkat keparahan<select name="severity" defaultValue="sedang" required><option value="ringan">Ringan</option><option value="sedang">Sedang</option><option value="berat">Berat</option></select></label>
            <label>Diameter (cm)<input name="diameterCm" type="number" min="0.1" step="0.1" placeholder="Contoh: 35" /></label>
            <label>Kedalaman (cm)<input name="depthCm" type="number" min="0.1" step="0.1" placeholder="Contoh: 8" /></label>
            <label>Kecamatan<select name="districtId" value={districtId} onChange={(event) => setDistrictId(event.target.value)} required><option value="">Pilih kecamatan</option>{meta.districts.map((district) => <option value={district.id} key={district.id}>{district.name}</option>)}</select></label>
          </div>
          <label>Ruas jalan<select name="roadId" defaultValue=""><option value="">Pilih ruas jalan (opsional)</option>{meta.roads.filter((road) => !districtId || !road.districtId || String(road.districtId) === districtId).map((road) => <option value={road.id} key={road.id}>{road.name}</option>)}</select></label>
          <label>Deskripsi lokasi<input name="address" maxLength="255" placeholder="Nama jalan, patokan, atau arah" /></label>
          <label>Catatan<textarea name="note" rows="2" maxLength="5000" placeholder="Ceritakan kondisi lubang atau risiko bagi pengendara." /></label>
          <div className={`location-box ${location ? 'has-location' : ''}`}><span className="location-icon"><MapPin size={17} /></span><span className="location-text"><strong>{location ? 'Lokasi siap digunakan' : 'Tentukan titik lokasi'}</strong><small>{location ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : 'Pakai GPS atau pilih titik pada peta.'}</small></span><button type="button" className="gps-button" onClick={useGps}><Crosshair size={15} /> GPS</button></div>
          <MiniLocationMap location={location} onSelect={selectLocation} />
          <div className="modal-footer"><span><ShieldCheck size={15} /> Hanya lokasi laporan yang dibagikan</span><button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Memproses…' : possibleDuplicates?.length ? 'Tetap kirim laporan' : 'Kirim laporan'} <ArrowRight size={16} /></button></div>
        </form>
      </div>
    </div>
  );
}

function AuthModal({ mode, busy, onClose, onModeChange, onSubmit }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-card auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="icon-button auth-close" onClick={onClose} aria-label="Tutup"><X size={20} /></button>
        <span className="auth-mark"><Construction size={22} /></span><span className="section-kicker">WARGA PEDULI JALAN</span>
        <h2 id="auth-title">{mode === 'login' ? 'Selamat datang kembali' : 'Bergabung bersama warga'}</h2>
        <p>{mode === 'login' ? 'Masuk untuk membuat laporan dan mengonfirmasi kondisi jalan.' : 'Buat akun untuk ikut melaporkan kondisi jalan di sekitar.'}</p>
        <form className="auth-form" onSubmit={onSubmit}>
          {mode === 'register' && <label>Nama lengkap<input name="name" autoComplete="name" required minLength="2" maxLength="100" placeholder="Nama Anda" /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required placeholder="nama@email.com" /></label>
          <label>Kata sandi<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength="8" required placeholder="Minimal 8 karakter" /></label>
          <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'Memproses…' : mode === 'login' ? 'Masuk ke akun' : 'Buat akun'} <ArrowRight size={16} /></button>
        </form>
        <div className="auth-switch">{mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'} <button onClick={() => onModeChange(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Daftar' : 'Masuk'}</button></div>
        <div className="demo-credentials"><small>AKUN DEMO LOKAL</small><span>admin@kiteberlubang.local</span><span>petugas@kiteberlubang.local</span><span>warga@kiteberlubang.local</span><span>Password: KiteDemo2026!</span></div>
      </div>
    </div>
  );
}

function relativeTime(value) {
  if (!value) return 'baru saja';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'baru saja';
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  return `${Math.floor(minutes / 1440)} hari lalu`;
}

export default App;
