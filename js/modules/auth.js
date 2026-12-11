window.fbReady.then((FB) => {
const { db, auth, googleProvider, ref, get, set, update, remove, push, onValue, runTransaction, signInWithPopup, onAuthStateChanged, signOut, APP_VERSION } = FB;
const { store, t, esc, icon, vibrate, openPopup, closePopup, toast, getProfile, profileName, profilePhoto, stringToColor } = FNF;

let usuarioActualFirebase = null;
window.usuarioActualFirebase = null;

// Nombre de Google adaptado a las reglas (3-30 letras; "LaloCF" reservado para el admin)
const nombreValido = (raw, uid) => {
  let n = String(raw || '').trim().slice(0, 30);
  if (n.length < 3) n = 'Usuario FNF';
  if (uid !== window.MI_UID_ADMIN && FNF.nombreReservado(n)) n = 'Usuario FNF';
  return n;
};

onAuthStateChanged(auth, async (user) => {
  const overlayAuth = document.getElementById('auth-overlay');

  window.authKnown = true; // ya se sabe si hay sesión (el Inicio lo usa para "solo usuarios / solo invitados")

  // El modo admin depende SOLO de la sesión real de Google (las reglas de Firebase lo respaldan)
  window.setAdminMode(!!user && user.uid === window.MI_UID_ADMIN);

  // ¿Esta cuenta fue borrada por el admin? (se revisa por correo, así funciona aunque la cuenta de Google se vuelva a crear)
  if (user && user.uid !== window.MI_UID_ADMIN && user.email) {
    const llave = String(user.email).trim().toLowerCase().replace(/\./g, ',');
    let borrada = null;
    try { borrada = (await get(ref(db, 'deleted_accounts/' + llave))).val(); } catch (e) { /* reglas viejas o sin internet */ }
    if (borrada && Number(borrada.until) > Date.now()) {
      if (overlayAuth) overlayAuth.style.display = 'none';
      despedida(user, llave, borrada);
      return;
    }
    // Ya pasaron los 6 meses: se quita el bloqueo y puede volver como nuevo
    if (borrada) remove(ref(db, 'deleted_accounts/' + llave)).catch(() => { });
  }

  if (user) {
    usuarioActualFirebase = user;
    window.usuarioActualFirebase = user;
    if (overlayAuth) overlayAuth.style.display = 'none';

    const nombreSeguro = nombreValido(user.displayName, user.uid);
    const fotoSegura = user.photoURL || ''; // sin foto: se muestra la inicial del nombre

    try {
      const userRef = ref(db, 'usuarios/' + user.uid);
      const snap = await get(userRef);
      if (!snap.exists()) {
        await set(userRef, {
          nombre: nombreSeguro,
          foto: fotoSegura,
          correo: user.email || '',
          usernameModificado: false,
          fechaRegistro: new Date().toISOString()
        });
      }

      const datosBD = snap.exists() ? snap.val() : { nombre: nombreSeguro, foto: fotoSegura };
      store.setJson('fnf_user_profile', { nombre: datosBD.nombre, foto: datosBD.foto, key: user.uid });

      // Favoritos: se juntan los del celular con los de la cuenta
      const favRef = ref(db, 'usuarios/' + user.uid + '/favoritos');
      const favSnap = await get(favRef);
      const localFavs = store.json('fnf_favorites', {});
      const merged = { ...localFavs, ...(favSnap.val() || {}) };
      store.setJson('fnf_favorites', merged);
      if (Object.keys(merged).length) await set(favRef, merged);
    } catch (err) {
      console.error('No se pudo sincronizar el perfil:', err);
      store.setJson('fnf_user_profile', { nombre: nombreSeguro, foto: fotoSegura, key: user.uid });
    }

    if (window.refreshFavoritesUI) window.refreshFavoritesUI();
    if (window.listenToPersonalNotifications) window.listenToPersonalNotifications(user.uid);
  } else {
    usuarioActualFirebase = null;
    window.usuarioActualFirebase = null;
    if (overlayAuth) overlayAuth.style.display = store.get('fnf_guest_mode') === 'true' ? 'none' : 'flex';
  }

  if (window.updateHeaderUser) window.updateHeaderUser();
  if (window.renderHome) window.renderHome();
});

// ---- Despedida de una cuenta borrada ----
// "Tu cuenta se borró" + archivo con lo que se borró + adiós. Al cerrar se termina la sesión.
// Durante 6 meses, cada vez que intente entrar verá cuándo podrá volver (las reglas tampoco lo dejan crear perfil).
function despedida(user, llave, b) {
  const yaLaVio = !!b.visto;
  const hasta = FNF.fmtDateTime(b.until).split(' · ')[0];
  let pop = document.getElementById('bye-popup');
  if (!pop) {
    document.body.insertAdjacentHTML('beforeend', `<div id="bye-popup" class="popup"><div class="popup-content popup-center bye-sheet">
      <button class="popup-close" aria-label="${t('Cerrar', 'Close')}">${icon('x', 'icon icon-sm')}</button>
      <div id="bye-body"></div></div></div>`);
    pop = document.getElementById('bye-popup');
  }
  const nombre = esc(b.nombre || user.displayName || '');
  document.getElementById('bye-body').innerHTML = yaLaVio ? `
      <div class="bye-emoji">🔒</div>
      <h2 class="popup-title">${t('Esta cuenta fue borrada', 'This account was deleted')}</h2>
      <p class="popup-sub">${t(`Podrás volver a crear tu cuenta a partir del <b>${hasta}</b>. Mientras, puedes seguir viendo la página sin iniciar sesión.`, `You can create your account again from <b>${hasta}</b>. Meanwhile, you can keep browsing without signing in.`)}</p>
      ${b.data ? `<button class="btn btn-soft btn-block" data-bye="descargar">${icon('download', 'icon icon-sm')} ${t('Descargar lo que se borró', 'Download what was deleted')}</button>` : ''}
      <button class="btn btn-block" data-bye="salir" style="margin-top:8px">${t('Entendido', 'Got it')}</button>` : `
      <div class="bye-emoji">👋</div>
      <h2 class="popup-title">${t('Tu cuenta se borró con éxito', 'Your account was deleted')}</h2>
      <p class="popup-sub">${t(`${nombre ? nombre + ', b' : 'B'}orramos tu perfil, tus comentarios, likes, calificaciones, votos y pedidos, como lo pediste.`, `${nombre ? nombre + ', w' : 'W'}e deleted your profile, comments, likes, ratings, votes and requests, as you asked.`)}</p>
      ${b.data ? `<div class="bye-card">
        <b>${t('Esto fue lo que se borró mientras estuviste aquí', 'This is what was deleted while you were here')}</b>
        <button class="btn btn-block" data-bye="descargar">${icon('download', 'icon icon-sm')} ${t('Descargar mi archivo', 'Download my file')}</button>
      </div>` : ''}
      <p class="bye-gracias">${t('¡Gracias por haber sido parte de FNF\' Ports! 💜<br>Hasta pronto.', 'Thanks for being part of FNF\' Ports! 💜<br>See you soon.')}</p>
      <p class="auth-legal">${t(`Podrás volver a crear una cuenta a partir del ${hasta}.`, `You can create a new account from ${hasta}.`)}</p>
      <button class="btn btn-ghost btn-block" data-bye="salir">${t('Adiós, ¡hasta pronto!', 'Goodbye, see you soon!')}</button>`;

  let cerrando = false;
  const salir = async () => {
    if (cerrando) return;
    cerrando = true;
    // Se anota que ya vio su despedida (la próxima vez solo verá cuándo puede volver) y se cierra su sesión
    if (!yaLaVio) await set(ref(db, `deleted_accounts/${llave}/visto`), true).catch(() => { });
    closePopup('bye-popup');
    ['fnf_user_profile', 'fnf_favorites', 'my_liked_items', 'fnf_guest_dl'].forEach(k => store.remove(k));
    store.set('fnf_guest_mode', 'true');
    await signOut(auth).catch(() => { });
    location.reload();
  };
  pop.onclick = (e) => {
    const a = e.target.closest('[data-bye], .popup-close');
    if (!a && e.target !== pop) return;
    if (a && a.dataset.bye === 'descargar') {
      const blob = new Blob([b.data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `lo-que-se-borro-fnf-ports-${FNF.dayKey()}.json`;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
      vibrate(15);
      return;
    }
    e.stopPropagation();
    salir();
  };
  openPopup('bye-popup');
}

FNF._despedida = despedida; // (solo muestra la ventana: sirve para probarla)

// ---- Aceptar la Política de privacidad antes de entrar ----
// (se guarda la versión de la política: si un día la cambias, sube PRIVACIDAD_VERSION y se vuelve a pedir)
const PRIVACIDAD_VERSION = '2026-12b';
const aceptoPrivacidad = () => store.get('fnf_privacy_ok') === PRIVACIDAD_VERSION;
const casilla = document.getElementById('privacyAccept');
const pintarCasilla = () => {
  const btn = document.getElementById('btn-google-login');
  const ok = !!(casilla && casilla.checked);
  if (btn) { btn.classList.toggle('btn-disabled', !ok); btn.setAttribute('aria-disabled', String(!ok)); }
};
if (casilla) {
  casilla.checked = aceptoPrivacidad();
  casilla.addEventListener('change', () => {
    if (casilla.checked) store.set('fnf_privacy_ok', PRIVACIDAD_VERSION); else store.remove('fnf_privacy_ok');
    document.getElementById('auth-accept').classList.remove('auth-accept-alerta');
    pintarCasilla();
    vibrate(10);
  });
  pintarCasilla();
}
// Abre la pantalla de inicio de sesión (con la casilla de privacidad)
window.mostrarLogin = () => {
  const ov = document.getElementById('auth-overlay');
  if (ov) ov.style.display = 'flex';
  pintarCasilla();
};

// soyAdmin = true: botón "Soy el admin" de la pantalla de mantenimiento (ahí no hay casilla)
window.iniciarSesionConGoogle = async function (soyAdmin) {
  const btn = document.getElementById('btn-google-login');
  if (soyAdmin !== true && !(casilla && casilla.checked)) {
    // Sin aceptar la política no se entra: se muestra la pantalla de login con la casilla resaltada
    window.mostrarLogin();
    const box = document.getElementById('auth-accept');
    if (box) { box.classList.remove('auth-accept-alerta'); void box.offsetWidth; box.classList.add('auth-accept-alerta'); }
    vibrate([20, 40, 20]);
    toast(t('Primero acepta la Política de privacidad (la casilla de arriba).', 'First accept the Privacy Policy (the switch above).'), 'shield');
    return;
  }

  const ua = navigator.userAgent || navigator.vendor || window.opera;
  const esNavegadorInterno = (ua.indexOf("FBAN") > -1) || (ua.indexOf("FBAV") > -1) || (ua.indexOf("Instagram") > -1) || (ua.indexOf("Telegram") > -1);

  if (esNavegadorInterno) {
    window.mostrarMensaje
      ? window.mostrarMensaje(t('Abre la página en tu navegador', 'Open the page in your browser'), t("Estás usando el navegador interno de una app. Para iniciar sesión, toca los 3 puntitos y elige 'Abrir en el navegador' (Chrome o Safari).", "You're in an app's built-in browser. To sign in, tap the 3 dots and choose 'Open in browser' (Chrome or Safari)."))
      : alert("⚠️ Abre la página en Chrome o Safari para iniciar sesión.");
    return;
  }

  const textoOriginal = btn ? btn.innerHTML : '';
  if (btn) {
    btn.innerHTML = "⏳ Accediendo a Google...";
  }

  try {
    await signInWithPopup(auth, googleProvider);
    if (btn) btn.innerHTML = textoOriginal;
  } catch (error) {
    console.error("Error al iniciar sesión:", error);
    if (btn) {
      btn.innerHTML = textoOriginal;
    }

    if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
      console.log("Inicio de sesión cancelado por el usuario.");
    } else {
      toast(t('No se pudo iniciar sesión: ', "Couldn't sign in: ") + (error.code || error.message), 'alert');
    }
  }
};

// Nombre y foto tal como están en Firebase (las reglas exigen que comentarios y pedidos usen exactamente estos)
FNF.perfilReal = async () => {
  const u = window.usuarioActualFirebase;
  const local = getProfile() || {};
  if (!u) return { nombre: profileName(local), foto: profilePhoto(local) };
  try {
    const s = (await get(ref(db, 'usuarios/' + u.uid))).val();
    if (s && s.nombre) {
      store.setJson('fnf_user_profile', { ...local, nombre: s.nombre, foto: s.foto || '', key: u.uid });
      return { nombre: s.nombre, foto: FNF.safeAvatar(s.foto) };
    }
  } catch (err) { /* sin internet: se usa lo guardado */ }
  return { nombre: profileName(local), foto: profilePhoto(local) };
};

window.cerrarSesion = function () {
  signOut(auth).then(() => {
    localStorage.removeItem('fnf_guest_mode');
    localStorage.removeItem('fnf_user_profile');
    location.reload();
  });
};
}).catch(err => console.error(err));
