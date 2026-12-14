// Panel de admin — Herramientas: respaldo, revisor de links, moderación y registro de actividad.
window.fbReady.then((FB) => {
const { db, ref, get, set, remove } = FB;
const { esc, fi, toast, timeAgo, fmtDateTime, dayKey, downloadJSON, store } = FNF;
const A = window.ADMIN;
const live = A.live;

Object.assign(A.ui, { tool: 'seguridad', logFilter: 'todos', logQuery: '' });
const SUBS = [
  ['seguridad', 'Seguridad', 'shield'],
  ['respaldo', 'Respaldo', 'database'],
  ['links', 'Revisar links', 'link'],
  ['imagenes', 'Imágenes', 'image'],
  ['notas', 'Notas', 'notes'],
  ['moderacion', 'Moderación', 'filter'],
  ['actividad', 'Actividad', 'history']
];

// Todo lo que se guarda en Firebase (para el respaldo)
const NODOS = ['usuarios', 'mod_comments', 'mod_requests', 'likes', 'likes_registry', 'downloads', 'downloads_week', 'downloads_day',
  'ratings', 'notificaciones', 'notifications', 'site_config', 'mods_custom', 'apks_custom', 'scripts_custom', 'broken_links',
  'support_tickets', 'verified_users', 'banned_users', 'pinned_mods', 'new_mods_status', 'updates_led', 'scripts_recomendados',
  'last_comment_time', 'user_notifications', 'request_cooldown', 'ticket_cooldown', 'comment_cooldown', 'admin_log', 'comments', 'reports', 'dev_progress',
  'broken_reports', 'dl_last', 'vault', 'admin_notes', 'deleted_accounts'];

// ---- Seguridad: lo que un desconocido NO debe poder leer (se prueba sin sesión, como lo haría alguien desde la consola) ----
const PRIVADOS = [
  ['vault', 'Links protegidos (secretos, borradores, programados)'],
  ['usuarios', 'Perfiles y correos de los usuarios'],
  ['support_tickets', 'Reportes y mensajes de soporte'],
  ['admin_log', 'Tu registro de actividad'],
  ['admin_notes', 'Tus notas privadas'],
  ['user_notifications', 'Mensajes privados'],
  ['dl_last', 'Historial de descargas por usuario'],
  ['deleted_accounts', 'Cuentas borradas (copias y bloqueos)']
];
let seguridad = { probando: false, res: null, worker: null };
let imagenes = { cargando: false, lista: null, error: '' };
let notasTimer = null;

let checker = { running: false, results: null, done: 0, total: 0 };

const PANELS = {
  seguridad() {
    const sin = sinProteger();
    const enArchivo = linksEnArchivo();
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('shield', 34)}</span>
        <div class="grow"><h3>Revisión de seguridad</h3><p>Prueba tu base de datos <b>como si fueras un desconocido</b> (sin sesión, igual que alguien escribiendo en la consola F12).</p></div>
        ${A.btn('search', seguridad.probando ? 'Probando…' : 'Probar ahora', 'adminProbarSeguridad()', 'btn')}</div>
      <div id="sec-res">${pintarSeguridad()}</div>
    </div>
    <div class="card glass">
      <h3>${fi('lock', 20)} Links protegidos</h3>
      <div class="sec-row"><span>${sin.length ? '⚠️' : '✅'}</span><div class="grow"><b>${sin.length ? `${sin.length} secreto(s)/borrador(es)/programado(s) con links todavía públicos` : 'Todos los secretos, borradores y programados tienen sus links en la bóveda'}</b>
        <small>${sin.length ? esc(sin.map(x => x.d.title).slice(0, 6).join(', ')) + (sin.length > 6 ? '…' : '') : 'Nadie puede sacar esos links antes de tiempo, ni desde la consola.'}</small></div>
        ${sin.length ? A.btn('lock', 'Proteger ahora', 'adminProtegerTodo()', 'btn') : ''}</div>
      <div class="sec-row"><span>${enArchivo.length ? '⚠️' : '✅'}</span><div class="grow"><b>${enArchivo.length ? `${enArchivo.length} secreto(s) con links escritos en los archivos data-*.js` : 'Ningún secreto tiene links en los archivos públicos'}</b>
        <small>${enArchivo.length ? 'Esos archivos se pueden ver en GitHub. Borra ahí sus "downloads" (ya están en la bóveda): ' + esc(enArchivo.map(x => `${x.d.title} (${x.id})`).join(', ')) : 'Los archivos del repo son públicos: ahí solo deben ir los mods normales.'}</small></div></div>
    </div>
    <div class="card glass">
      <h3>${fi('users', 20)} Cuentas borradas</h3>
      <p class="adm-count">Su correo queda bloqueado 6 meses. Copia el UID para quitarlo de Firebase → Authentication.</p>
      <div id="borradas-list"><p class="empty">Cargando…</p></div>
    </div>
    <div class="card glass">
      <h3>${fi('info', 20)} Cómo está protegida tu página</h3>
      <div class="sec-row"><span>🛡️</span><div><b>Las reglas de Firebase mandan</b><small>Todo lo que alguien intente desde la consola pasa por las reglas del servidor: solo tu cuenta puede editar mods, banear, ver reportes o leer correos. Copiar el código de la página no le da acceso a nada.</small></div></div>
      <div class="sec-row"><span>🔑</span><div><b>El token de Telegram no está en la página</b><small>Vive como variable secreta en el Worker de Cloudflare. El Worker revisa la firma de la sesión de Google en cada mensaje.</small></div></div>
      <div class="sec-row"><span>🙈</span><div><b>La "apiKey" de Firebase sí es pública (y está bien)</b><small>Es como el nombre de tu base de datos, no una contraseña. Lo que protege son las reglas. Para más blindaje puedes activar <b>App Check</b> en la consola de Firebase.</small></div></div>
      <div class="sec-row"><span>🧾</span><div><b>Comentarios y pedidos</b><small>El servidor revisa que el nombre sea el del perfil real (nadie puede comentar como "LaloCF"), que no se inflen likes y que se respete la espera entre mensajes.</small></div></div>
    </div>`;
  },

  imagenes() {
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('image', 34)}</span>
        <div class="grow"><h3>Imágenes subidas</h3><p>Las que subiste con 📤 en los editores. Se guardan en tu Worker de Cloudflare (gratis hasta 1 GB).</p></div>
        ${A.btn('upload', 'Subir', 'adminSubirImagenes()', 'btn')}</div>
      <div class="adm-actions">${A.btn('refresh', 'Actualizar', 'adminCargarImagenes(true)')}</div>
      <div id="img-list">${pintarImagenes()}</div>
      ${A.note('antes de borrar una imagen, asegúrate de que ningún mod o bloque del Inicio la use (si no, saldrá rota).')}
    </div>`;
  },

  notas() {
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('notes', 34)}</span>
        <div class="grow"><h3>Mis notas</h3><p>Ideas, pendientes, links… Solo tú las ves (se guardan solas en Firebase).</p></div>
        <small id="notas-estado"></small></div>
      <textarea id="notas-txt" class="field notas-area" maxlength="20000" placeholder="- Portear el mod X&#10;- Revisar links de MediaFire&#10;- Responder a…" oninput="adminNotasCambio()">Cargando…</textarea>
    </div>`;
  },

  respaldo() {
    const ultimo = store.get('fnf_last_backup');
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('database', 34)}</span>
        <div class="grow"><h3>Respaldo de la base de datos</h3><p>Descarga en un archivo todo lo que hay en Firebase: usuarios, comentarios, mods del panel, estadísticas…</p></div>
        ${ultimo ? A.pill(timeAgo(ultimo), 'var(--ok)') : A.pill('Nunca', 'var(--warn)')}</div>
      <div class="status-list">
        <div class="status-row">${fi('calendar', 20)}<span class="grow">Último respaldo desde este celular</span><small>${ultimo ? fmtDateTime(ultimo) : '—'}</small></div>
        <div class="status-row">${fi('box', 20)}<span class="grow">Secciones que se guardan</span><small>${NODOS.length}</small></div>
      </div>
      <div class="adm-actions" style="margin-top:12px">${A.btn('download', 'Descargar respaldo completo', 'adminRespaldo()', 'btn')}</div>
      <p id="backup-result" class="tg-result" hidden></p>
      ${A.note('guarda el archivo en tu PC o en Drive. Para restaurar algo: consola de Firebase → Realtime Database → ⋮ → "Importar JSON" (ojo: reemplaza lo que haya en esa sección). Recomendado: un respaldo por semana.')}
    </div>`;
  },

  links() {
    const url = ((live().config || {}).telegram || {}).url;
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('link', 34)}</span>
        <div class="grow"><h3>Revisor de links de descarga</h3><p>Revisa todos los enlaces de mods, bases y scripts y te dice cuáles parecen caídos.</p></div>
        ${url ? A.pill('Listo', 'var(--ok)') : A.pill('Falta el Worker', 'var(--warn)')}</div>
      ${url ? '' : `<p class="tg-result bad">Necesita el Worker de Cloudflare. Configúralo en Avisos → Telegram (es el mismo).</p>`}
      <div class="adm-actions" style="margin-top:10px">${A.btn('search', checker.running ? 'Revisando…' : 'Revisar todos los enlaces', 'adminRevisarLinks()', 'btn')}</div>
      <div id="lk-progress"></div>
      <div id="lk-results"></div>
      ${A.note('MediaFire y Google Drive a veces bloquean estas revisiones; esos enlaces salen como "no se pudo verificar", revísalos a mano. Los marcados como caídos sí fallaron.')}
    </div>`;
  },

  moderacion() {
    const mod = (live().config || {}).moderation || {};
    const words = mod.badWords || [];
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('filter', 34)}</span>
        <div class="grow"><h3>Filtro de groserías y spam</h3><p>Los comentarios con estas palabras no se publican.</p></div>
        ${A.pill(`${words.length} palabras`, 'var(--accent)')}</div>
      <div class="stack">
        <label class="label" for="mod-words">Palabras bloqueadas (una por línea o separadas por coma)</label>
        <textarea id="mod-words" class="field" style="min-height:140px" placeholder="palabra1&#10;palabra2">${esc(words.join('\n'))}</textarea>
        ${A.btn('check', 'Guardar lista', 'adminGuardarModeracion()', 'btn')}
        <label class="label" for="mod-test">Probar un texto</label>
        <div class="adm-row"><input id="mod-test" class="field" placeholder="Escribe un comentario de prueba" oninput="adminProbarModeracion()"></div>
        <p id="mod-test-result" class="tg-result" hidden></p>
        <div class="status-list">
          <div class="status-row">${fi('clock', 20)}<span class="grow">Límite de comentarios</span><small>1 cada 15 segundos por usuario</small></div>
          <div class="status-row">${fi('ban', 20)}<span class="grow">Usuarios baneados</span><small>no pueden comentar, pedir ni reportar</small></div>
        </div>
        ${A.note('no importa si escriben con mayúsculas, acentos, letras repetidas o números en lugar de letras (ej. "p3nd3jo"). El límite de 15 segundos lo aplica Firebase y no se puede saltar.')}
      </div>
    </div>`;
  },

  actividad() {
    return `<div class="card glass">
      <div class="av-head"><span class="av-icon">${fi('history', 34)}</span>
        <div class="grow"><h3>Registro de actividad</h3><p>Todo lo que haces como admin queda anotado con fecha y hora.</p></div>
        ${A.btn('refresh', 'Actualizar', 'adminRecargarRegistro()', 'btn-soft')}</div>
      <div class="adm-toolbar">
        <div class="search glass" style="flex:1 1 200px;margin:0">${fi('search', 18)}<input type="search" placeholder="Buscar en el registro..." value="${esc(A.ui.logQuery)}" oninput="adminBuscarRegistro(this.value)"></div>
      </div>
      <div class="chips" id="log-chips"></div>
      <div id="log-list" class="list"><p class="empty">Cargando…</p></div>
      <div class="adm-actions" style="margin-top:12px">${A.btn('trash', 'Borrar el registro', 'adminBorrarRegistro()', 'btn-danger')}</div>
      ${A.note('se muestran las últimas 150 acciones. Sirve para recordar qué cambiaste, a quién baneaste o qué borraste y cuándo.')}
    </div>`;
  }
};

const LOG_GROUPS = [
  ['todos', 'Todo', 'history', () => true],
  ['usuarios', 'Usuarios', 'users', a => /^(ban|unban|verify|account)/.test(a)],
  ['contenido', 'Contenido', 'box', a => /^(content|link)/.test(a)],
  ['comentarios', 'Comentarios', 'chat', a => /^comment/.test(a)],
  ['avisos', 'Avisos', 'bell', a => /^notice/.test(a)],
  ['reportes', 'Reportes', 'support', a => /^(ticket|request)/.test(a)],
  ['ajustes', 'Ajustes', 'settings', a => /^(config|backup)/.test(a)]
];

A.TAB.herramientas = {
  shell: () => `
    <div class="chips sub-chips">
      ${SUBS.map(([k, label, ic]) => `<button class="chip${A.ui.tool === k ? ' active' : ''}" onclick="adminIrHerramientas('${k}')">${fi(ic, 16)} ${label}</button>`).join('')}
    </div>
    <div id="tool-panel">${PANELS[A.ui.tool]()}</div>`,
  async list() {
    if (A.ui.tool === 'links') pintarLinks();
    if (A.ui.tool === 'imagenes' && !imagenes.lista && !imagenes.cargando) window.adminCargarImagenes();
    if (A.ui.tool === 'notas') cargarNotas();
    if (A.ui.tool === 'seguridad') { if (!seguridad.res && !seguridad.probando) window.adminProbarSeguridad(); pintarBorradas(); }
    if (A.ui.tool !== 'actividad') return;
    const log = await A.loadLog();
    if (!A.visible('herramientas') || A.ui.tool !== 'actividad') return;
    const counts = Object.fromEntries(LOG_GROUPS.map(([k, , , f]) => [k, log.filter(l => f(String(l.action))).length]));
    document.getElementById('log-chips').innerHTML = LOG_GROUPS.map(([k, label, ic]) =>
      `<button class="chip${A.ui.logFilter === k ? ' active' : ''}" onclick="adminFiltrarRegistro('${k}')">${fi(ic, 16)} ${label} <span class="chip-n">${counts[k]}</span></button>`).join('');
    const f = (LOG_GROUPS.find(g => g[0] === A.ui.logFilter) || LOG_GROUPS[0])[3];
    const q = A.ui.logQuery.trim().toLowerCase();
    const shown = log.filter(l => f(String(l.action)) && (!q || String(l.detail).toLowerCase().includes(q)));
    document.getElementById('log-list').innerHTML = shown.map(l => `
      <div class="list-item mini">${fi(A.logIcon(l.action), 24)}
        <div class="grow"><h4>${esc(l.detail || l.action)}</h4><p>${fmtDateTime(l.ts)} · ${timeAgo(l.ts)}</p></div>
        ${l.target && (A.userOf(l.target) || FNF.itemOf(l.target)) ? A.btn('eye', 'Ver', A.userOf(l.target) ? `adminVerUsuario(${FNF.jsArg(l.target)})` : `openItemById(${FNF.jsArg(l.target)})`) : ''}
      </div>`).join('') || `<div class="empty-state">${fi('history', 48)}<p>Nada por aquí todavía.</p></div>`;
  }
};

window.adminIrHerramientas = (sub) => {
  A.ui.tool = sub;
  if (window.currentSection && window.currentSection() !== 'admin') window.selectSection('admin');
  window.renderAdminTab('herramientas');
};

// ---- Seguridad ----
// Secretos / borradores / programados que todavía tienen los links públicos (guardados antes de la bóveda)
function sinProteger() {
  const out = [];
  Object.entries(FNF.KINDS).forEach(([kind, k]) => {
    Object.entries(window[k.data] || {}).forEach(([id, d]) => {
      if (d && !d.removed && A.esProtegido && A.esProtegido(d) && !d.locked && (d.downloads || []).length) out.push({ id, kind, d });
    });
  });
  return out;
}
// Secretos cuyos links también están escritos en data-*.js (público en GitHub)
function linksEnArchivo() {
  const out = [];
  Object.entries(FNF.KINDS).forEach(([kind, k]) => {
    Object.entries(A.baseOf(kind)).forEach(([id, base]) => {
      const d = (window[k.data] || {})[id] || base;
      if ((d.hidden || d.draft) && (base.downloads || []).length) out.push({ id, kind, d });
    });
  });
  return out;
}
function pintarSeguridad() {
  if (seguridad.probando) return `<p class="adm-count">${fi('search', 16)} Probando…</p>`;
  if (!seguridad.res) return '';
  const malos = seguridad.res.filter(r => r.status === 200);
  const filas = seguridad.res.map(r => {
    const ok = r.status === 401 || r.status === 403;
    return `<div class="sec-row"><span>${ok ? '✅' : r.status === 200 ? '❌' : '❔'}</span><div class="grow"><b>${esc(r.label)}</b>
      <small>${ok ? 'Bloqueado para desconocidos.' : r.status === 200 ? `¡Cualquiera puede leer "${esc(r.p)}"! Publica las reglas nuevas (database.rules.json).` : 'No se pudo probar (¿sin internet?).'}</small></div></div>`;
  }).join('');
  const w = seguridad.worker;
  const worker = !w ? `<div class="sec-row"><span>❔</span><div><b>Worker de Cloudflare</b><small>No está configurado (Avisos → Telegram).</small></div></div>`
    : w.error ? `<div class="sec-row"><span>❌</span><div><b>Worker de Cloudflare</b><small>No respondió. Revisa la dirección en Avisos → Telegram.</small></div></div>`
      : `<div class="sec-row"><span>${Number(w.version) >= 6 ? '✅' : '⚠️'}</span><div><b>Worker de Cloudflare · versión ${esc(w.version || '?')}</b>
        <small>${Number(w.version) >= 6 ? 'Al día.' : 'Pega el nuevo tools/telegram-worker.js en Cloudflare y dale Deploy (para GameBanana e imágenes).'}
        ${(w.origenes_permitidos || []).length ? ` · Solo acepta: ${esc(w.origenes_permitidos.join(', '))}` : ' · ⚠️ Pon ALLOWED_ORIGIN = https://lalocf-ports.xubi.org en sus variables.'}
        ${w.imagenes ? ' · Imágenes: listo.' : ' · Imágenes: falta conectar el KV "IMAGES".'}
        ${w.token_configurado ? '' : ' · ⚠️ Falta TELEGRAM_TOKEN.'}</small></div></div>`;
  return `<p class="tg-result ${malos.length ? 'bad' : 'ok'}">${malos.length ? `⚠️ ${malos.length} sección(es) se pueden leer sin permiso. Publica las reglas nuevas en Firebase → Realtime Database → Reglas.` : '🛡️ Todo lo privado está bloqueado para desconocidos.'}</p>${filas}${worker}`;
}
window.adminProbarSeguridad = async () => {
  if (seguridad.probando) return;
  seguridad.probando = true;
  const pintar = () => { const el = document.getElementById('sec-res'); if (el) el.innerHTML = pintarSeguridad(); };
  pintar();
  const base = String((FB.app && FB.app.options && FB.app.options.databaseURL) || '').replace(/\/+$/, '');
  // Sin sesión y sin el SDK: exactamente lo que vería alguien desde la consola o con un programa
  seguridad.res = await Promise.all(PRIVADOS.map(async ([p, label]) => {
    try { const r = await fetch(`${base}/${p}.json?shallow=true`, { cache: 'no-store', credentials: 'omit' }); return { p, label, status: r.status }; } catch (e) { return { p, label, status: 0 }; }
  }));
  const url = window.urlWorker ? window.urlWorker() : '';
  seguridad.worker = null;
  if (url) { try { seguridad.worker = await (await fetch(url, { cache: 'no-store' })).json(); } catch (e) { seguridad.worker = { error: true }; } }
  seguridad.probando = false;
  if (A.visible('herramientas') && A.ui.tool === 'seguridad') pintar();
};
// ---- Cuentas borradas: UID para Authentication, días que faltan y quitar el bloqueo ----
async function pintarBorradas() {
  const box = document.getElementById('borradas-list');
  if (!box) return;
  let lista = {};
  try { lista = (await get(ref(db, 'deleted_accounts'))).val() || {}; }
  catch (err) { box.innerHTML = `<p class="tg-result bad">Publica las reglas nuevas para ver esta lista.</p>`; return; }
  const filas = Object.entries(lista).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  box.innerHTML = filas.length ? filas.map(([k, x]) => {
    const dias = Math.max(0, Math.ceil((Number(x.until) - Date.now()) / 86400000));
    return `<div class="sec-row"><span>${x.visto ? '👋' : '⏳'}</span><div class="grow">
        <b>${esc(x.nombre || 'Usuario')}</b>
        <small>Borrada ${x.at ? fmtDateTime(x.at).split(' · ')[0] : ''} · ${dias ? `bloqueada ${dias} día(s) más` : 'bloqueo terminado'} · ${x.visto ? 'ya vio su despedida' : 'todavía no entra a ver su despedida'}</small>
        <div class="uid-box"><code>${esc(x.uid || '')}</code></div></div>
      <div class="adm-actions">${A.btn('copy', 'Copiar UID', `adminCopiar(${FNF.jsArg(x.uid || '')})`)}${A.btn('refresh', 'Quitar bloqueo', `adminQuitarBloqueo(${FNF.jsArg(k)})`)}</div></div>`;
  }).join('') : `<p class="empty">No has borrado ninguna cuenta.</p>`;
}
window.adminQuitarBloqueo = async (k) => {
  if (!confirm('¿Quitar el bloqueo? Podrá volver a crear su cuenta desde ya (y se borra la copia de sus datos).')) return;
  try { await remove(ref(db, `deleted_accounts/${k}`)); A.log('account:unblock', 'Quitó el bloqueo de una cuenta borrada'); pintarBorradas(); }
  catch (err) { A.errorGuardar(err, 'quitar el bloqueo'); }
};

window.adminProtegerTodo = async () => {
  const lista = sinProteger();
  if (!lista.length) return toast('No hay nada pendiente.', 'check');
  if (!confirm(`¿Mover los links de ${lista.length} elemento(s) a la bóveda protegida?`)) return;
  let ok = 0;
  for (const x of lista) {
    try {
      await A.guardarItem(x.kind, x.id, { downloads: x.d.downloads || [], draft: x.d.draft || null, hidden: x.d.hidden || null, publishAt: Number(x.d.publishAt) || null });
      ok++;
    } catch (err) { console.warn('Proteger', x.id, err.message); }
  }
  A.log('config:security', `Protegió los links de ${ok} elemento(s) en la bóveda`);
  toast(`Listo: ${ok} protegido(s).`, 'lock');
  setTimeout(() => window.renderAdminTab('herramientas'), 600);
};

// ---- Imágenes subidas ----
function pintarImagenes() {
  if (imagenes.cargando) return `<p class="adm-count">Cargando…</p>`;
  if (imagenes.error) return `<p class="tg-result bad">${esc(imagenes.error)}</p>`;
  if (!imagenes.lista) return '';
  if (!imagenes.lista.length) return `<div class="empty-state">${fi('image', 48)}<p>Todavía no has subido imágenes.</p></div>`;
  const kb = (n) => n ? `${Math.round(n / 1024)} KB` : '';
  const total = imagenes.lista.reduce((a, x) => a + (Number(x.size) || 0), 0);
  return `<p class="adm-count">${imagenes.lista.length} imagen(es) · ${(total / 1048576).toFixed(1)} MB de 1024 MB</p>
    <div class="img-grid">${imagenes.lista.map(x => `
      <div class="img-cell">
        <img src="${esc(x.url)}" alt="" loading="lazy">
        <small>${x.ts ? FNF.fmtDateTime(x.ts).split(' · ')[0] : ''} ${kb(x.size)}</small>
        <div class="adm-actions">${A.btn('copy', 'Copiar', `adminCopiar(${esc(JSON.stringify(x.url))})`)}${A.btn('trash', 'Borrar', `adminBorrarImagen(${esc(JSON.stringify(x.key))})`, 'btn-danger')}</div>
      </div>`).join('')}</div>`;
}
const repintarImagenes = () => { const el = document.getElementById('img-list'); if (el) el.innerHTML = pintarImagenes(); };
window.adminCargarImagenes = async (forzar) => {
  if (imagenes.cargando || (imagenes.lista && !forzar)) return;
  imagenes = { cargando: true, lista: null, error: '' };
  repintarImagenes();
  try {
    const r = await A.llamarWorker({ imgList: true });
    imagenes.lista = (r.images || []).sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  } catch (err) { imagenes.error = err.message; }
  imagenes.cargando = false;
  repintarImagenes();
};
window.adminSubirImagenes = async () => {
  const urls = await FNF.elegirYSubir(true);
  if (urls.length) { A.log('config:images', `Subió ${urls.length} imagen(es)`); window.adminCargarImagenes(true); }
};
window.adminBorrarImagen = async (key) => {
  if (!confirm('¿Borrar esta imagen? Si algún mod o bloque la usa, ahí saldrá rota.')) return;
  try {
    await A.llamarWorker({ imgDelete: key });
    imagenes.lista = (imagenes.lista || []).filter(x => x.key !== key);
    repintarImagenes();
    A.log('config:images', 'Borró una imagen subida', key);
  } catch (err) { toast(err.message, 'alert'); }
};

// ---- Notas privadas (admin_notes: solo el admin las lee y escribe) ----
async function cargarNotas() {
  const tx = document.getElementById('notas-txt');
  if (!tx) return;
  try {
    const v = (await get(ref(db, 'admin_notes'))).val() || {};
    if (document.activeElement !== tx) tx.value = v.text || '';
    document.getElementById('notas-estado').textContent = v.updatedAt ? `Guardado ${timeAgo(v.updatedAt)}` : '';
  } catch (err) {
    tx.value = '';
    document.getElementById('notas-estado').textContent = 'Publica las reglas nuevas para usar las notas.';
  }
}
window.adminNotasCambio = () => {
  const est = document.getElementById('notas-estado');
  if (est) est.textContent = 'Escribiendo…';
  clearTimeout(notasTimer);
  notasTimer = setTimeout(async () => {
    const tx = document.getElementById('notas-txt');
    if (!tx) return;
    try {
      await set(ref(db, 'admin_notes'), { text: tx.value.slice(0, 20000), updatedAt: Date.now() });
      if (document.getElementById('notas-estado')) document.getElementById('notas-estado').textContent = 'Guardado ✓';
    } catch (err) {
      if (document.getElementById('notas-estado')) document.getElementById('notas-estado').textContent = 'No se pudo guardar.';
    }
  }, 900);
};

// ---- Respaldo ----
window.adminRespaldo = async () => {
  const out = document.getElementById('backup-result');
  out.hidden = false; out.className = 'tg-result ok'; out.textContent = 'Juntando datos…';
  const res = await Promise.allSettled(NODOS.map(n => get(ref(db, n)).then(s => [n, s.val()])));
  const data = {};
  const fallaron = [];
  res.forEach((r, i) => { if (r.status === 'fulfilled') data[r.value[0]] = r.value[1]; else fallaron.push(NODOS[i]); });
  const nombre = `respaldo-fnf-ports-${dayKey()}.json`;
  downloadJSON(nombre, { creado: new Date().toISOString(), version: window.APP_VERSION, secciones: data });
  store.set('fnf_last_backup', String(Date.now()));
  A.log('backup', `Descargó un respaldo (${NODOS.length - fallaron.length} secciones)`);
  out.textContent = `Listo: se descargó "${nombre}".` + (fallaron.length ? ` No se pudieron leer: ${fallaron.join(', ')} (publica las reglas nuevas).` : '');
  out.className = 'tg-result ' + (fallaron.length ? 'bad' : 'ok');
};

// ---- Revisor de links ----
// (también los protegidos: se leen de la bóveda)
async function todosLosLinks() {
  const out = [];
  for (const [kind, k] of Object.entries(FNF.KINDS)) {
    for (const [id, d] of Object.entries(window[k.data] || {})) {
      const dls = d.locked ? await A.linksDe(id).catch(() => []) : (d.downloads || []);
      dls.forEach(dl => { if (/^https?:\/\//i.test(dl.link || '')) out.push({ id, kind, name: dl.name, url: dl.link }); });
    }
  }
  return out;
}

function pintarLinks() {
  const prog = document.getElementById('lk-progress');
  const box = document.getElementById('lk-results');
  if (!prog || !box) return;
  if (checker.running) {
    const pct = checker.total ? Math.round(checker.done / checker.total * 100) : 0;
    prog.innerHTML = `<div class="progress" style="margin:12px 0 4px"><div style="width:${pct}%"></div></div><p class="adm-count">${checker.done} de ${checker.total} enlaces revisados…</p>`;
  } else prog.innerHTML = '';
  const r = checker.results;
  if (!r) { box.innerHTML = ''; return; }
  const caidos = r.filter(x => x.estado === 'caido');
  const dudosos = r.filter(x => x.estado === 'dudoso');
  const ok = r.filter(x => x.estado === 'ok');
  const fila = (x) => `
    <div class="list-item adm-item">
      <img src="${esc(A.itemThumb(x.id))}" alt="" loading="lazy">
      <div class="grow"><h4>${esc(A.allTitle(x.id))}</h4><p>${esc(x.name)} · ${esc(x.motivo || '')}</p></div>
      <div class="adm-actions">
        ${A.btn('link', 'Abrir', `window.open(${esc(JSON.stringify(x.url))}, '_blank')`)}
        ${A.btn('edit', 'Editar', `abrirEditorMod(${FNF.jsArg(x.id)}, '${x.kind}')`, 'btn-soft')}
        ${x.estado === 'caido' && !(live().broken || {})[x.id] ? A.btn('ban', 'Bloquear descarga', `adminMarcarCaido(${FNF.jsArg(x.id)})`) : ''}
      </div>
    </div>`;
  box.innerHTML = `
    <div class="user-stats" style="margin:12px 0">
      <span>${fi('check', 16)} <b>${ok.length}</b> funcionan</span>
      <span>${fi('alert', 16)} <b>${caidos.length}</b> caídos</span>
      <span>${fi('help', 16)} <b>${dudosos.length}</b> sin verificar</span>
    </div>
    ${caidos.length ? `<h4 class="label">Caídos</h4><div class="list">${caidos.map(fila).join('')}</div>` : `<p class="tg-result ok">Ningún enlace caído. ¡Excelente!</p>`}
    ${dudosos.length ? `<details class="pf-section" style="margin-top:12px"><summary>${fi('help', 18)} <span>No se pudieron verificar (${dudosos.length})</span></summary><div class="list" style="margin-top:10px">${dudosos.map(fila).join('')}</div></details>` : ''}`;
}

window.adminRevisarLinks = async () => {
  const url = ((live().config || {}).telegram || {}).url;
  if (!url) return toast('Primero configura el Worker en Avisos → Telegram.', 'alert');
  if (checker.running) return;
  const links = await todosLosLinks();
  checker = { running: true, results: [], done: 0, total: links.length };
  pintarLinks();
  for (let i = 0; i < links.length; i += 15) {
    const lote = links.slice(i, i + 15);
    let data = null;
    try {
      const token = await window.tokenSesion();
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ check: lote.map(l => l.url), token }) });
      data = await res.json();
    } catch (err) { data = null; }
    if (!data || !Array.isArray(data.results)) {
      checker.running = false;
      pintarLinks();
      if (data && data.error) return toast(`El Worker respondió: ${data.error}`, 'alert');
      return toast('Tu Worker no tiene el revisor de links. Pega el nuevo tools/telegram-worker.js en Cloudflare.', 'alert');
    }
    lote.forEach((l, j) => {
      const r = data.results[j] || {};
      checker.results.push({ ...l, estado: r.estado || 'dudoso', motivo: r.motivo || '' });
    });
    checker.done = Math.min(links.length, i + lote.length);
    if (A.visible('herramientas') && A.ui.tool === 'links') pintarLinks();
  }
  checker.running = false;
  const caidos = checker.results.filter(x => x.estado === 'caido').length;
  A.log('link:check', `Revisó ${links.length} enlaces: ${caidos} caídos`);
  toast(`Revisión terminada: ${caidos} enlace(s) caído(s).`, caidos ? 'alert' : 'check');
  if (A.visible('herramientas')) window.renderAdminTab('herramientas');
};

// ---- Moderación ----
window.adminGuardarModeracion = async () => {
  const words = [...new Set(document.getElementById('mod-words').value.split(/[\n,]+/).map(w => w.trim().toLowerCase()).filter(Boolean))].slice(0, 500);
  await set(ref(db, 'site_config/moderation'), { badWords: words, updatedAt: Date.now() });
  A.log('config:moderation', `Guardó la lista de palabras bloqueadas (${words.length})`);
  toast(`Lista guardada (${words.length} palabras).`, 'filter');
  setTimeout(() => window.renderAdminTab('herramientas'), 300);
};
window.adminProbarModeracion = () => {
  const txt = document.getElementById('mod-test').value;
  const out = document.getElementById('mod-test-result');
  if (!txt.trim()) { out.hidden = true; return; }
  // Prueba con la lista que está escrita (aunque no se haya guardado)
  const backup = (live().config || {}).moderation;
  const cfg = live().config || (live().config = {});
  cfg.moderation = { badWords: document.getElementById('mod-words').value.split(/[\n,]+/).map(w => w.trim()).filter(Boolean) };
  const bloqueado = FNF.tieneGroserias ? FNF.tieneGroserias(txt) : false;
  cfg.moderation = backup;
  out.hidden = false;
  out.className = 'tg-result ' + (bloqueado ? 'bad' : 'ok');
  out.textContent = bloqueado ? 'Este comentario SE BLOQUEARÍA.' : 'Este comentario se publicaría.';
};

// ---- Registro ----
window.adminFiltrarRegistro = (f) => { A.ui.logFilter = f; A.TAB.herramientas.list(); };
window.adminBuscarRegistro = (q) => { A.ui.logQuery = q; A.TAB.herramientas.list(); };
window.adminRecargarRegistro = async () => { await A.loadLog(true); A.TAB.herramientas.list(); };
window.adminBorrarRegistro = async () => {
  if (!confirm('¿Borrar todo el registro de actividad? No se puede deshacer.')) return;
  await remove(ref(db, 'admin_log'));
  A.cache.log = [];
  A.log('config:log', 'Borró el registro de actividad anterior');
  A.TAB.herramientas.list();
};
}).catch(err => console.error(err));
