(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const config = window.LAB_CONFIG || {};
  const form = el('authForm'), message = el('authMessage');
  const redirectTo = location.origin + location.pathname;
  const initialHash = /^#(?:torno|fresadora|plan|guias|evaluaciones|avance|admin)$/.test(location.hash) ? location.hash : '';
  let client, profile, userId, generation = 0, mode = 'login', recovery = false, signingOut = false;
  let progress = new Map(), pendingChanges = new Map(), queue = Promise.resolve(), adminRequest = 0;
  let adminRows = [], adminFilter = '';
  const api = window.labAuth = {
    ready: false, role: null,
    stored: key => progress.has(key) ? String(progress.get(key)) : null,
    save, renderAdmin
  };

  function notice(text, error = false) {
    message.textContent = text;
    message.classList.toggle('error', error);
  }
  function syncNotice(text, retry = false) {
    const bar = el('syncStatus');
    bar.replaceChildren(document.createTextNode(text));
    bar.hidden = !text;
    if (retry) {
      const b = document.createElement('button');
      b.textContent = 'Reintentar guardado';
      b.onclick = () => {
        for (const [key, value] of pendingChanges) enqueue(key, value);
      };
      bar.append(b);
    }
  }
  function setMode(next) {
    mode = next;
    const signup = mode === 'signup', reset = mode === 'reset', change = mode === 'change';
    el('authTitle').textContent = signup ? 'Crear cuenta de estudiante' : reset ? 'Recuperar contraseña' : change ? 'Nueva contraseña' : 'Acceso a la plataforma';
    el('authIntro').textContent = signup ? 'Registra tu cuenta y confirma tu correo electrónico.' : reset ? 'Te enviaremos un enlace para restablecer tu contraseña.' : change ? 'Ingresa una nueva contraseña de al menos 8 caracteres.' : 'Ingresa con tu cuenta para continuar al laboratorio.';
    el('nameField').hidden = !signup;
    el('fullName').required = signup;
    el('email').parentElement.hidden = change;
    el('email').required = !change;
    el('password').parentElement.hidden = reset;
    el('password').required = !reset;
    el('password').minLength = signup || change ? 8 : 1;
    el('password').autocomplete = signup || change ? 'new-password' : 'current-password';
    el('password').value = '';
    el('authSubmit').textContent = signup ? 'Registrarme' : reset ? 'Enviar enlace' : change ? 'Guardar contraseña' : 'Iniciar sesión';
    el('switchAuth').hidden = change || (mode === 'login' && !config.allowSignup);
    el('switchAuth').textContent = mode === 'login' ? 'Crear cuenta de estudiante' : 'Volver a iniciar sesión';
    el('resetPassword').hidden = reset || change;
    notice('');
  }
  function hideApp() {
    api.ready = false;
    api.role = null;
    document.querySelector('nav').hidden = true;
    el('account').hidden = true;
    el('adminPanel').hidden = true;
    el('adminPanel').replaceChildren();
    document.querySelector('main').hidden = true;
    el('yearly').hidden = true;
    el('yearly').replaceChildren();
    if (dlg.open) dlg.close();
    toggle(false);
    el('authScreen').hidden = false;
  }
  function clearSession() {
    generation++;
    userId = null; profile = null; progress = new Map(); pendingChanges = new Map();
    queue = Promise.resolve(); adminRows = []; adminFilter = '';
    hideApp(); syncNotice('');
  }
  async function allRows(makeQuery) {
    const rows = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await makeQuery().range(start, start + 499);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  async function activate(session) {
    if (recovery || signingOut) return;
    const incoming = session?.user?.id;
    if (!incoming) {
      clearSession();
      return;
    }
    if (api.ready && incoming === userId) return;
    const rev = ++generation;
    hideApp();
    userId = incoming;
    progress = new Map(); pendingChanges = new Map(); queue = Promise.resolve();
    notice('Cargando tu cuenta…');
    try {
      const { data, error } = await client.from('profiles').select('id,display_name,role').eq('id', incoming).single();
      if (error || !data || !['student','admin'].includes(data.role)) throw error || new Error('Perfil no disponible');
      const rows = data.role === 'student' ? await allRows(() => client.from('activity_progress').select('activity_key,value').eq('user_id', incoming).order('activity_key')) : [];
      if (rev !== generation) return;
      profile = data;
      progress = new Map(rows.map(r => [r.activity_key,r.value]));
      api.role = profile.role; api.ready = true;
      el('accountName').textContent = profile.display_name;
      el('accountRole').textContent = profile.role === 'admin' ? 'Administrador' : 'Estudiante';
      el('account').hidden = false;
      el('adminNav').hidden = profile.role !== 'admin';
      document.querySelector('nav').hidden = false;
      el('authScreen').hidden = true;
      const destination = initialHash || (profile.role === 'admin' ? '#admin' : '#torno');
      if (!/^#(?:torno|fresadora|plan|guias|evaluaciones|avance|admin)$/.test(location.hash)) history.replaceState(null, '', destination);
      if (profile.role === 'admin' && !initialHash && location.hash === '#torno') history.replaceState(null, '', '#admin');
      route(); dirty = true;
    } catch (e) {
      if (rev !== generation) return;
      notice('No fue posible cargar tu perfil. Contacta al administrador o vuelve a iniciar sesión.', true);
    }
  }
  function save(key, value) {
    if (!api.ready || api.role !== 'student' || signingOut) return;
    value = Number(value);
    progress.set(key, value);
    pendingChanges.set(key, value);
    enqueue(key, value);
  }
  function enqueue(key, value) {
    const rev = generation, uid = userId;
    syncNotice('Guardando avance…');
    queue = queue.then(async () => {
      if (rev !== generation || pendingChanges.get(key) !== value) return;
      try {
        const { error } = await client.from('activity_progress').upsert({user_id:uid,activity_key:key,value}, {onConflict:'user_id,activity_key'});
        if (error) throw error;
        if (rev !== generation) return;
        if (pendingChanges.get(key) === value) pendingChanges.delete(key);
        syncNotice(pendingChanges.size ? 'Hay cambios pendientes de sincronizar.' : '', pendingChanges.size > 0);
      } catch {
        if (rev === generation) syncNotice('No se guardó todo el avance. Revisa tu conexión y reintenta antes de cerrar sesión.', true);
      }
    });
  }
  async function signOut() {
    if (signingOut) return;
    signingOut = true;
    el('signOut').disabled = true;
    try {
      await queue;
      if (pendingChanges.size && !confirm('Hay avances sin guardar. ¿Cerrar sesión y descartar esos cambios?')) return;
      const { error } = await client.auth.signOut({scope:'local'});
      if (error) throw error;
      clearSession();
      history.replaceState(null,'',location.pathname);
      setMode('login'); notice('Sesión cerrada.');
    } catch {
      syncNotice('No se pudo cerrar la sesión. Intenta nuevamente.', pendingChanges.size > 0);
    } finally {
      signingOut = false;
      el('signOut').disabled = false;
    }
  }
  function score(row, key) {
    return row.values.has(key) ? row.values.get(key) + '/4' : 'Sin intento';
  }
  function adminTable() {
    if (api.role !== 'admin' || location.hash !== '#admin') return;
    const filtered = adminRows.filter(r => r.name.toLocaleLowerCase('es').includes(adminFilter));
    const tbody = el('adminBody');
    if (!tbody) return;
    tbody.replaceChildren();
    for (const row of filtered) {
      const tr = document.createElement('tr');
      const activityCount = items.length;
      const done = items.filter(a => a.action === 2 ? row.values.has('mec-'+a.machine) : row.values.get(a.key) === 1).length;
      const pct = activityCount ? Math.round(100*done/activityCount) : 0;
      for (const text of [row.name, done+' de '+activityCount+' · '+pct+' %', score(row,'mec-0'), score(row,'mec-1'), row.last ? new Date(row.last).toLocaleDateString('es-CL') : 'Sin actividad']) {
        const td = document.createElement('td'); td.textContent = text; tr.append(td);
      }
      tbody.append(tr);
    }
    el('adminEmpty').hidden = filtered.length !== 0;
  }
  async function renderAdmin() {
    if (!api.ready || api.role !== 'admin') return;
    const rev = generation, request = ++adminRequest;
    const panel = el('adminPanel');
    panel.innerHTML = '<div class="tag">ÁREA DOCENTE</div><div class="flex"><h1>Administración</h1><button id="refreshAdmin">Actualizar datos</button></div><p>Consulta los avances y últimos resultados de práctica. No son notas oficiales.</p><p id="adminLoading" role="status">Cargando estudiantes…</p><div id="adminData" hidden><div class="admin-stats"><section><strong id="totalStudents">—</strong><small>Estudiantes registrados</small></section><section><strong id="activeStudents">—</strong><small>Con actividades registradas</small></section><section><strong id="quizStudents">—</strong><small>Con evaluaciones respondidas</small></section></div><div class="admin-tools"><label for="studentSearch">Buscar estudiante</label><input id="studentSearch" placeholder="Nombre y apellido"></div><div class="admin-table"><table><thead><tr><th>Estudiante</th><th>Avance anual</th><th>Torno</th><th>Fresadora</th><th>Última actividad</th></tr></thead><tbody id="adminBody"></tbody></table></div><p id="adminEmpty" hidden>No hay estudiantes para mostrar.</p></div><details><summary>Gestionar guías y evaluaciones</summary><p>Publica documentos con una cuenta que tenga permiso de escritura en el repositorio. Los documentos de GitHub Pages son públicos: no subas notas, datos personales ni solucionarios.</p><a href="https://github.com/josevenegas110711-ui/laboratorio-mecanica-industrial/upload/main" target="_blank" rel="noopener">Subir materiales a GitHub</a></details>';
    el('refreshAdmin').onclick = renderAdmin;
    try {
      const [students, records] = await Promise.all([
        allRows(() => client.from('profiles').select('id,display_name,created_at').eq('role','student').order('id')),
        allRows(() => client.from('activity_progress').select('user_id,activity_key,value,updated_at').order('user_id').order('activity_key'))
      ]);
      if (rev !== generation || request !== adminRequest || location.hash !== '#admin') return;
      const byId = new Map(students.map(s => [s.id,{name:s.display_name,values:new Map(),last:null}]));
      for (const r of records) {
        const row = byId.get(r.user_id);
        if (!row) continue;
        row.values.set(r.activity_key,r.value);
        if (!row.last || r.updated_at > row.last) row.last = r.updated_at;
      }
      adminRows = [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
      el('totalStudents').textContent = adminRows.length;
      el('activeStudents').textContent = adminRows.filter(r=>r.values.size).length;
      el('quizStudents').textContent = adminRows.filter(r=>r.values.has('mec-0')||r.values.has('mec-1')).length;
      el('adminLoading').hidden = true; el('adminData').hidden = false;
      el('studentSearch').value = adminFilter;
      el('studentSearch').oninput = e => { adminFilter = e.target.value.toLocaleLowerCase('es'); adminTable(); };
      adminTable();
    } catch {
      if (rev === generation && request === adminRequest && location.hash === '#admin') el('adminLoading').textContent = 'No se pudieron consultar los registros. Comprueba tu conexión y permisos e intenta actualizar.';
    }
  }
  setMode('login');
  if (!config.supabaseUrl || !config.supabaseKey || !window.supabase) {
    el('authForm').hidden = true;
    el('switchAuth').hidden = true;
    el('resetPassword').hidden = true;
    notice('La plataforma requiere configuración del servicio de cuentas. Contacta al administrador.', true);
    return;
  }
  try { client = window.supabase.createClient(config.supabaseUrl,config.supabaseKey); }
  catch { notice('La configuración de acceso no es válida.',true); return; }

  el('switchAuth').onclick = () => setMode(mode === 'login' ? 'signup' : 'login');
  el('resetPassword').onclick = () => setMode('reset');
  el('signOut').onclick = signOut;
  form.onsubmit = async e => {
    e.preventDefault();
    el('authSubmit').disabled = true;
    const email = el('email').value.trim(), password = el('password').value;
    try {
      notice('Procesando…');
      let response;
      if (mode === 'signup') {
        const name = el('fullName').value.trim();
        if (!name) { notice('Escribe tu nombre y apellido.',true); return; }
        response = await client.auth.signUp({email,password,options:{data:{display_name:name},emailRedirectTo:redirectTo}});
        if (response.error) throw response.error;
        if (!response.data.session) { setMode('login'); notice('Si el correo puede registrarse, recibirás un mensaje para confirmar tu cuenta.'); }
      } else if (mode === 'reset') {
        response = await client.auth.resetPasswordForEmail(email,{redirectTo});
        if (response.error) throw response.error;
        setMode('login'); notice('Si existe una cuenta para ese correo, recibirás un enlace de recuperación.');
      } else if (mode === 'change') {
        response = await client.auth.updateUser({password});
        if (response.error) throw response.error;
        recovery = false;
        await client.auth.signOut({scope:'local'});
        clearSession(); setMode('login'); notice('Contraseña actualizada. Inicia sesión nuevamente.');
      } else {
        response = await client.auth.signInWithPassword({email,password});
        if (response.error) throw response.error;
        el('password').value = '';
      }
    } catch {
      notice(mode === 'login' ? 'No se pudo iniciar sesión. Comprueba tus datos y confirma tu correo.' : 'No se pudo completar la solicitud. Comprueba los datos e intenta nuevamente.',true);
    } finally { el('authSubmit').disabled = false; }
  };
  client.auth.onAuthStateChange((event,session) => {
    if (event === 'PASSWORD_RECOVERY') {
      recovery = true; clearSession(); setMode('change'); return;
    }
    // No ejecutar otras operaciones del SDK dentro de su callback de autenticación.
    setTimeout(() => {
      if (!recovery && !signingOut && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED')) activate(session);
    }, 0);
  });
  window.addEventListener('beforeunload', e => {
    if (pendingChanges.size) { e.preventDefault(); e.returnValue = ''; }
  });
})();
