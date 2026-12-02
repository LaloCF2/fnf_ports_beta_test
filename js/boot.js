// Arranque rápido: pinta la página sin esperar a Firebase.
(() => {
const { store, t, esc, vibrate, openPopup, toast, getProfile, profileName, profilePhoto } = FNF;
// (Los módulos de Firebase cargan después y conectan los datos en vivo.)

// ---- Admin ----
// Solo se activa cuando Firebase confirma que la sesión de Google es la del admin (auth.js).
// Desde la consola (F12) no se puede activar: "isSuperUser" es de solo lectura y setAdminMode revisa la
// sesión real de Firebase. Y aunque alguien lograra ver los botones, las reglas de Firebase le niegan todo.
let esAdmin = false;
Object.defineProperty(window, 'isSuperUser', { get: () => esAdmin, set: () => { }, configurable: false });
const sesionDeAdmin = () => {
  const u = window.auth && window.auth.currentUser;
  return !!(u && window.MI_UID_ADMIN && u.uid === window.MI_UID_ADMIN);
};

// El panel de admin (≈170 KB) solo se descarga cuando entra la cuenta del admin: la página carga más rápido para todos
const ADMIN_JS = ['admin-forms', 'admin', 'admin-users', 'admin-content', 'admin-avisos', 'admin-tools', 'admin-home'];
let panelCargando = null;
const cargarPanelAdmin = () => {
  if (panelCargando) return panelCargando;
  panelCargando = new Promise((resolve, reject) => {
    ADMIN_JS.forEach((name, i) => {
      const s = document.createElement('script');
      s.src = `js/modules/${name}.js`;
      s.async = false; // se ejecutan en este orden
      if (i === ADMIN_JS.length - 1) s.onload = resolve;
      s.onerror = () => { panelCargando = null; reject(new Error('No se pudo cargar ' + name)); };
      document.body.appendChild(s);
    });
  }).then(() => window.fbReady).then(() => new Promise(r => setTimeout(r, 0))).then(() => {
    if (!esAdmin) return;
    window.renderAll();
    if (window.repaintLiveData) window.repaintLiveData();
    if (window.startAdminListeners) window.startAdminListeners();
    if (window.currentSection && window.currentSection() === 'admin' && window.openAdminPanel) window.openAdminPanel();
    if (window.renderHome) window.renderHome();
  });
  panelCargando.catch(err => { console.error(err); toast('No se pudo cargar el panel de admin. Recarga la página.', 'alert'); });
  return panelCargando;
};
window.cargarPanelAdmin = cargarPanelAdmin;

window.setAdminMode = (on) => {
  on = !!on && sesionDeAdmin();
  const changed = on !== esAdmin;
  esAdmin = on;
  document.body.classList.toggle('is-admin', on);
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !on));
  if (!on) document.querySelectorAll('.admin-count').forEach(el => { el.hidden = true; });
  if (on) cargarPanelAdmin();
  if (changed) {
    window.renderAll();
    if (window.repaintLiveData) window.repaintLiveData();
    window.filterContent(true);
    if (on && window.startAdminListeners) window.startAdminListeners();
    if (!on && window.currentSection && window.currentSection() === 'admin') window.selectSection('home');
  }
};

// Aviso en la consola (F12): mucha gente pega código que "regala cosas" y en realidad les roba la cuenta
try {
  console.log('%c¡ALTO!', 'color:#e0245e;font-size:42px;font-weight:800;-webkit-text-stroke:1px #000');
  console.log('%cEsta consola es para programadores. Si alguien te dijo que pegues algo aquí para "desbloquear" mods o funciones, es una ESTAFA para robar tu cuenta.\nTodo lo importante de esta página está protegido en el servidor: aquí no se puede desbloquear nada.', 'font-size:15px;line-height:1.5');
} catch (e) { /* sin consola */ }

// Limpieza de datos de versiones viejas que daban "admin" desde el navegador
store.remove('superUser');

// Contenido guardado desde el panel (copia local para pintarlo al instante, sin esperar a Firebase)
Object.entries(FNF.KINDS).forEach(([kind, k]) => {
  window[k.data + '_BASE'] = window[k.data] || {};
  window.applyCustom(kind, store.json(k.cache, {}));
});

const params = new URLSearchParams(location.search);
if (params.has('set_admin')) history.replaceState({}, document.title, location.pathname + location.hash);

// Mods secretos desbloqueados por enlace (?unlock=modId&k=llave)
// La llave es la que abre sus descargas en Firebase (bóveda): sin ella, los links no se pueden leer ni desde la consola.
const modToUnlock = params.get('unlock');
if (modToUnlock && /^[\w-]{1,60}$/.test(modToUnlock)) {
  const unlocked = store.json('unlocked_mods', []);
  const llave = params.get('k');
  if (llave && /^[\w-]{16,64}$/.test(llave)) {
    const llaves = store.json('unlock_keys', {});
    llaves[modToUnlock] = llave;
    store.setJson('unlock_keys', llaves);
  }
  if (!unlocked.includes(modToUnlock)) {
    unlocked.push(modToUnlock);
    store.setJson('unlocked_mods', unlocked);
    setTimeout(() => { openPopup('secret-unlocked-popup'); vibrate([30, 50, 30]); }, 900);
  }
  history.replaceState({}, document.title, location.pathname + location.hash);
}

// ---- Saludo y avatar del encabezado ----
window.updateHeaderUser = () => {
  const h = new Date().getHours();
  document.getElementById('greet-time').textContent =
    h < 12 ? t('¡Buenos días!', 'Good morning!') : h < 19 ? t('¡Buenas tardes!', 'Good afternoon!') : t('¡Buenas noches!', 'Good evening!');
  const p = getProfile();
  const loggedIn = !!window.usuarioActualFirebase;
  document.getElementById('greet-name').textContent = loggedIn && p ? profileName(p) : "FNF' Ports";
  const photo = loggedIn && profilePhoto(p);
  document.getElementById('profileBtn').innerHTML = photo ? `<img src="${esc(photo)}" alt="">` : '<svg class="icon"><use href="#i-user"/></svg>';
};

// ---- Idioma ----
function applyLanguage() {
  document.querySelectorAll('[data-es][data-en]').forEach(el => {
    el.innerHTML = el.getAttribute(`data-${window.currentLang}`);
  });
  const label = window.currentLang === 'es' ? 'English' : 'Español';
  ['langBtn', 'langBtn2'].forEach(id => { const b = document.getElementById(id); if (b) b.textContent = label; });
  document.documentElement.lang = window.currentLang;
  document.getElementById('globalSearch').placeholder = t('Buscar...', 'Search...');
  window.updateHeaderUser();
}

window.toggleLanguage = () => {
  window.currentLang = window.currentLang === 'es' ? 'en' : 'es';
  store.set('fnf_lang', window.currentLang);
  window.renderAll();
  if (window.repaintLiveData) window.repaintLiveData();
  applyLanguage();
  if (window.refreshFavoritesUI) window.refreshFavoritesUI();
  window.filterContent(true);
  vibrate(15);
};

window.entrarComoInvitado = () => {
  store.set('fnf_guest_mode', 'true');
  document.getElementById('auth-overlay').style.display = 'none';
};

// Mientras Firebase termina de cargar, los botones avisan en vez de fallar.
['openModInfo', 'openApkInfo', 'openScriptInfo', 'handleLike', 'toggleFavorite', 'openModComments', 'abrirReporte', 'reportError',
  'voteRequest', 'enviarSolicitudMod', 'abrirEditorMod', 'rateAppItem', 'toggleGreenLed', 'toggleModPin', 'toggleNewMod', 'fixBrokenLink',
  'abrirPerfil', 'toggleNotificaciones', 'abrirFavoritos', 'abrirPedidos', 'cargarNovedadesTXT', 'enviarMensajeAlBot',
  'iniciarSesionConGoogle', 'toggleFaq', 'abrirGaleria', 'resetSettings']
  .forEach(name => { if (!window[name]) window[name] = () => toast(t('Conectando...', 'Connecting...'), 'globe'); });

// ---- Pintar ----
window.renderAll();
window.initNav();
applyLanguage();
document.getElementById('year').textContent = new Date().getFullYear();

// Barra de arriba fija: al bajar se vuelve de cristal (para que se lea encima de todo)
const topbar = document.querySelector('.topbar');
let topbarPendiente = false;
window.addEventListener('scroll', () => {
  if (topbarPendiente) return;
  topbarPendiente = true;
  requestAnimationFrame(() => {
    topbar.classList.toggle('is-scrolled', window.scrollY > 8);
    topbarPendiente = false;
  });
}, { passive: true });
requestAnimationFrame(() => document.body.classList.add('loaded'));
})();
