// app.js
// Lógica principal y control de la SPA para Notas de Crédito Casa Ayala
// Versión con seguridad NIP, impresión en lotes, cascada de descuentos, y restricciones de roles.

// --- SISTEMA DE DATOS (LOCALSTORAGE) ---
function loadData(key, defaultData) {
  const data = localStorage.getItem(key);
  if (!data) {
    localStorage.setItem(key, JSON.stringify(defaultData));
    return defaultData;
  }
  return JSON.parse(data);
}

function saveData(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {}
}

// Utilidades de fecha en hora local (evita desfase UTC después de las 18:00 hrs en México)
function localDateStr(d = new Date()) {
  const dt = (d instanceof Date && !isNaN(d)) ? d : new Date();
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function localMonthStr(d = new Date()) {
  return localDateStr(d).substring(0, 7);
}
window.ultimoFolioReservado = parseInt(localStorage.getItem('ca_ultimo_folio'), 10) || 0;

const DEFAULT_USUARIOS_FALLBACK = [
  { id: "U01", id_usuario: "U01", nombre: "Administrador Universal", email: "cansagdl@gmail.com", rol: "Administrador", sucursalId: "S01", id_sucursal: "S01", nip: "4819", bloqueado: false, adminTipo: "Ambos", telefono: "3339567196" },
  { id: "U02", id_usuario: "U02", nombre: "Consuelo Carrillo", email: "consuelo.carrillo2022@gmail.com", rol: "Contabilidad", sucursalId: "S01", id_sucursal: "S01", nip: "1145", bloqueado: false, adminTipo: "Ninguno", telefono: "3313613035" },
  { id: "U04", id_usuario: "U04", nombre: "Laura Sanchez", email: "laurasanchezvazquez07@gmail.com", rol: "Vendedor", sucursalId: "S01", id_sucursal: "S01", nip: "2020", bloqueado: false, adminTipo: "Ninguno", telefono: "6641234567" },
  { id: "U48921", id_usuario: "U48921", nombre: "Araceli Escobar", email: "lafer7522@gmail.com", rol: "Vendedor", sucursalId: "S01", id_sucursal: "S01", nip: "4823", bloqueado: false, adminTipo: "Ninguno", telefono: "6647654321" }
];

const DEFAULT_CLIENTES_FALLBACK = [
  { id: "2543", codigo: "2543", nombre: "Rosalina Varela Rivera", derechoDescuento: true },
  { id: "2471", codigo: "2471", nombre: "Alejandro Ortiz", derechoDescuento: true },
  { id: "001", codigo: "001", nombre: "Pepe Ayala", derechoDescuento: true },
  { id: "2465", codigo: "2465", nombre: "Plasticos el Carrousel", derechoDescuento: true },
  { id: "2500", codigo: "2500", nombre: "Pedro Perez González", derechoDescuento: true },
  { id: "PRU20260917_1", codigo: "PRU20260917", nombre: "Cliente P", derechoDescuento: false },
  { id: "PRU20260917_2", codigo: "PRU20260917", nombre: "Cliente Prueba Remota SQL", derechoDescuento: false }
];

function ensureAllSqlUsersExist(localUsers) {
  if (Array.isArray(localUsers) && localUsers.length > 0) {
    return localUsers
      .filter(u => u && (u.id || u.id_usuario))
      .map(u => ({ ...u, id: String(u.id || u.id_usuario), id_usuario: String(u.id_usuario || u.id) }));
  }
  return DEFAULT_USUARIOS_FALLBACK.map(u => ({ ...u }));
}

function ensureAllSqlClientsExist(localClients) {
  if (Array.isArray(localClients) && localClients.length > 0) {
    return localClients
      .filter(c => !c.eliminado)
      .map(c => ({
        ...c,
        id: String(c.id || c.id_cliente || c.codigo || c.codigoInterno),
        codigoInterno: String(c.codigoInterno || c.codigo_interno || c.codigo || c.id),
        nombre: c.nombre,
        tieneDerechoDescuento: c.tieneDerechoDescuento !== undefined ? c.tieneDerechoDescuento : (c.tiene_derecho_descuento !== undefined ? c.tiene_derecho_descuento : true),
        vendedorId: String(c.vendedorId || c.id_vendedor || 'PUBLICO'),
        eliminado: false
      }));
  }
  return [];
}

const DEFAULT_SUCURSALES_MAESTRAS = [
  { id: "S01", nombre: "Tijuana Matriz", direccion: "Av. España #1168, Col. Moderna", activaFinanciera: true },
  { id: "S02", nombre: "Mexicali Centro", direccion: "Blvd. Benito Juárez #450, Col. Jardines", activaFinanciera: true },
  { id: "S03", nombre: "Ensenada Puerto", direccion: "Av. Ruiz #120, Col. Centro", activaFinanciera: false }
];

// Cargar caché local persistente o datos maestros para que el sistema NUNCA aparezca en ceros
const _persistedCache = loadData('ca_master_cache', null);
let usuarios = (_persistedCache && Array.isArray(_persistedCache.usuarios) && _persistedCache.usuarios.length > 0) ? _persistedCache.usuarios : (typeof INITIAL_USUARIOS !== 'undefined' ? INITIAL_USUARIOS : DEFAULT_USUARIOS_FALLBACK);
let sucursales = (_persistedCache && Array.isArray(_persistedCache.sucursales) && _persistedCache.sucursales.length > 0) ? _persistedCache.sucursales : (typeof INITIAL_SUCURSALES !== 'undefined' ? INITIAL_SUCURSALES : DEFAULT_SUCURSALES_MAESTRAS);
let clientes = (_persistedCache && Array.isArray(_persistedCache.clientes) && _persistedCache.clientes.length > 0) ? _persistedCache.clientes : (typeof INITIAL_CLIENTES !== 'undefined' ? INITIAL_CLIENTES : []);
let operadores = (_persistedCache && Array.isArray(_persistedCache.operadores)) ? _persistedCache.operadores : (typeof INITIAL_OPERADORES !== 'undefined' ? INITIAL_OPERADORES : []);
let vendedores = (_persistedCache && Array.isArray(_persistedCache.vendedores)) ? _persistedCache.vendedores : (typeof INITIAL_VENDEDORES !== 'undefined' ? INITIAL_VENDEDORES : []);
let presupuestos = (_persistedCache && Array.isArray(_persistedCache.presupuestos)) ? _persistedCache.presupuestos : (typeof INITIAL_PRESUPUESTOS !== 'undefined' ? INITIAL_PRESUPUESTOS : []);
let proveedores = (_persistedCache && Array.isArray(_persistedCache.proveedores)) ? _persistedCache.proveedores : (typeof INITIAL_PROVEEDORES !== 'undefined' ? INITIAL_PROVEEDORES : []);
const _bootCaNotas = loadData('ca_notas', []);
const _bootMasterNotas = (_persistedCache && Array.isArray(_persistedCache.notas)) ? _persistedCache.notas : [];
let notas = _bootMasterNotas.length > 0 ? _bootMasterNotas : (_bootCaNotas.length > 0 ? _bootCaNotas : (typeof INITIAL_NOTAS !== 'undefined' ? INITIAL_NOTAS : []));
let faltantesPicking = (_persistedCache && Array.isArray(_persistedCache.faltantesPicking)) ? _persistedCache.faltantesPicking : [];
let conteosPicking = (_persistedCache && Array.isArray(_persistedCache.conteosPicking)) ? _persistedCache.conteosPicking : loadData('ca_conteos_picking', []);
let productosMasterPicking = loadData('ca_productos_picking_master', []);

// --- SINCRONIZACIÓN HÍBRIDA 24/7: SQL SERVER + GOOGLE CLOUD FIREBASE ---
const PERMANENT_TUNNEL_URL = 'https://sql.controlcasayala.com';
const FIREBASE_RTDB_URL = 'https://casa-ayala-905ab-default-rtdb.firebaseio.com';
const GITHUB_TUNNEL_FILE = 'https://raw.githubusercontent.com/infojmayalaramirez/Antigravity-Notas-de-cr-dito/main/current_tunnel.json';
let SQL_TUNNEL_BASE = ''; // Se llena automáticamente al arrancar
const CLOUD_SYNC_ENDPOINT = '/.netlify/functions/sync';
let isSyncingWithCloud = false;
let cloudPushTimer = null;
let isMergingFromCloud = false;
window._lastBackendSource = 'cloud';

// Guardar referencia al fetch nativo del navegador antes de instalar el interceptor Cloud 24/7
const _nativeFetch = window.fetch.bind(window);

// Detectar si corremos directamente desde el servidor SQL local
const IS_SAME_ORIGIN = (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname === 'sql.controlcasayala.com' ||
  window.location.hostname.includes('trycloudflare.com') ||
  window.location.hostname.includes('192.168.') ||
  window.location.hostname.includes('26.179.')
);

// Resolver la URL del servidor SQL dinámicamente
async function resolveServerURL() {
  if (IS_SAME_ORIGIN) {
    SQL_TUNNEL_BASE = window.location.origin;
    console.log('[SQL] Modo directo:', SQL_TUNNEL_BASE);
    return;
  }

  SQL_TUNNEL_BASE = PERMANENT_TUNNEL_URL;
  localStorage.setItem('ca_last_active_tunnel', SQL_TUNNEL_BASE);
  console.log('[SQL] Conectado a túnel SQL + respaldo Google Cloud 24/7:', SQL_TUNNEL_BASE);
}

function normalizeFirebaseStore(fbData) {
  const d = fbData && typeof fbData === 'object' ? fbData : {};
  const toArr = (v) => Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []);
  return {
    usuarios: toArr(d.usuarios),
    sucursales: toArr(d.sucursales),
    clientes: toArr(d.clientes),
    operadores: toArr(d.operadores),
    vendedores: toArr(d.vendedores),
    proveedores: toArr(d.proveedores),
    presupuestos: toArr(d.presupuestos),
    notas: toArr(d.notas),
    faltantes: toArr(d.faltantes || d.faltantesPicking),
    conteosPicking: toArr(d.conteosPicking),
    ultimoFolioReservado: Number(d.ultimoFolioReservado) || 0,
    updatedAt: d.updatedAt || new Date().toISOString()
  };
}

async function fetchStoreFromFirebase() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await _nativeFetch(`${FIREBASE_RTDB_URL}/store.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Accept': 'application/json' },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') return null;
    return normalizeFirebaseStore(raw);
  } catch (e) {
    clearTimeout(timer);
    return null;
  }
}

async function saveStoreToFirebase(storeObj) {
  const payload = {
    ...normalizeFirebaseStore(storeObj),
    updatedAt: new Date().toISOString()
  };
  const res = await _nativeFetch(`${FIREBASE_RTDB_URL}/store.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return res.ok;
}

// Motor API en la Nube (Google Cloud Firebase 24/7) para cuando la laptop con SQL Server está apagada
async function handleFirebaseCloudAPI(apiPath, method, bodyText) {
  let body = {};
  if (bodyText) {
    try { body = typeof bodyText === 'string' ? JSON.parse(bodyText) : bodyText; } catch (e) { body = {}; }
  }
  const makeResp = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

  const store = (await fetchStoreFromFirebase()) || normalizeFirebaseStore({
    usuarios, sucursales, clientes, operadores, vendedores, proveedores, presupuestos, notas,
    faltantes: faltantesPicking, conteosPicking, ultimoFolioReservado: window.ultimoFolioReservado || 0
  });

  const cleanPath = apiPath.split('?')[0];
  const m = (method || 'GET').toUpperCase();

  // 1. GET /api/catalogos/all
  if (m === 'GET' && cleanPath === '/api/catalogos/all') {
    window._lastBackendSource = 'firebase';
    return makeResp(store, 200);
  }

  // 2. POST /api/login
  if (m === 'POST' && cleanPath === '/api/login') {
    const login = String(body.login || '').trim().toLowerCase();
    const nip = String(body.nip || '').trim();
    const usr = store.usuarios.find(u => {
      const uId = String(u.id || u.id_usuario || '').trim().toLowerCase();
      const uEmail = String(u.email || '').trim().toLowerCase();
      const uNom = String(u.nombre || '').trim().toLowerCase();
      return (uId === login || uEmail === login || uNom === login) && String(u.nip || '').trim() === nip;
    });
    if (!usr) return makeResp({ success: false, message: 'Usuario o NIP incorrecto.' }, 401);
    if (usr.bloqueado) return makeResp({ success: false, message: 'Cuenta bloqueada. Contacte al Administrador.' }, 403);
    return makeResp({ success: true, user: usr }, 200);
  }

  // 3. POST /api/clientes & DELETE /api/clientes/:id
  if (cleanPath === '/api/clientes' && m === 'POST') {
    const cId = String(body.id || '').trim();
    const cNom = String(body.nombre || '').trim();
    const cCod = String(body.codigoInterno || body.codigo || cId).trim();
    const cDesc = !!body.tieneDerechoDescuento;
    const cVen = String(body.vendedorId || 'PUBLICO').trim();
    if (!cId || !cNom) return makeResp({ error: 'id y nombre son requeridos' }, 400);

    if (!body.soloVendedor) {
      const dup = store.clientes.find(c =>
        !c.eliminado &&
        String(c.id || c.id_cliente) !== cId &&
        String(c.codigoInterno || c.codigo || '').trim().toLowerCase() === cCod.toLowerCase()
      );
      if (dup) {
        return makeResp({
          error: `El Código Interno "${cCod}" ya está registrado con el cliente "${dup.nombre}". No se permiten códigos internos duplicados.`
        }, 409);
      }
    }
    const idx = store.clientes.findIndex(c => String(c.id || c.id_cliente) === cId);
    const cliObj = { id: cId, nombre: cNom, codigoInterno: cCod, tieneDerechoDescuento: cDesc, vendedorId: cVen, eliminado: false };
    if (idx !== -1) store.clientes[idx] = { ...store.clientes[idx], ...cliObj };
    else store.clientes.push(cliObj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/clientes/') && m === 'DELETE') {
    const id = decodeURIComponent(cleanPath.replace('/api/clientes/', '')).trim();
    store.clientes = store.clientes.filter(c => String(c.id) !== id && String(c.codigoInterno) !== id);
    await saveStoreToFirebase(store);
    return makeResp({ success: true, deleted: id }, 200);
  }

  // 4. Operadores
  if (cleanPath === '/api/operadores' && m === 'POST') {
    const oId = String(body.id || '').trim();
    const idx = store.operadores.findIndex(o => String(o.id) === oId);
    const obj = { id: oId, nombre: String(body.nombre || '').trim(), puesto: String(body.puesto || '').trim(), eliminado: false };
    if (idx !== -1) store.operadores[idx] = obj;
    else store.operadores.push(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/operadores/') && m === 'DELETE') {
    const id = decodeURIComponent(cleanPath.replace('/api/operadores/', '')).trim();
    store.operadores = store.operadores.filter(o => String(o.id) !== id);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 5. Vendedores
  if (cleanPath === '/api/vendedores' && m === 'POST') {
    const vId = String(body.id || '').trim();
    const idx = store.vendedores.findIndex(v => String(v.id) === vId);
    const obj = { id: vId, nombre: String(body.nombre || '').trim(), sucursalId: String(body.sucursalId || 'S01'), userId: body.userId || null, eliminado: false };
    if (idx !== -1) store.vendedores[idx] = { ...store.vendedores[idx], ...obj };
    else store.vendedores.push(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/vendedores/') && m === 'DELETE') {
    const id = decodeURIComponent(cleanPath.replace('/api/vendedores/', '')).trim();
    store.vendedores = store.vendedores.filter(v => String(v.id) !== id);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 6. Proveedores
  if (cleanPath === '/api/proveedores' && m === 'POST') {
    const pId = String(body.id || '').trim();
    const idx = store.proveedores.findIndex(p => String(p.id) === pId);
    const obj = { ...body, id: pId, eliminado: false };
    if (idx !== -1) store.proveedores[idx] = obj;
    else store.proveedores.push(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/proveedores/') && m === 'DELETE') {
    const id = decodeURIComponent(cleanPath.replace('/api/proveedores/', '')).trim();
    store.proveedores = store.proveedores.filter(p => String(p.id) !== id);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 7. Usuarios
  if (cleanPath === '/api/usuarios' && m === 'POST') {
    const uId = String(body.id_usuario || body.id || ('U' + Date.now().toString().slice(-6))).trim();
    const usrObj = {
      id: uId,
      id_usuario: uId,
      nombre: String(body.nombre || '').trim(),
      email: String(body.email || '').trim(),
      rol: String(body.rol || 'Vendedor').trim(),
      nip: String(body.nip || '').trim(),
      id_sucursal: String(body.id_sucursal || body.sucursalId || 'S01'),
      sucursalId: String(body.sucursalId || body.id_sucursal || 'S01'),
      adminTipo: body.adminTipo || 'Ambos',
      bloqueado: !!body.bloqueado
    };
    const idx = store.usuarios.findIndex(u => String(u.id || u.id_usuario) === uId);
    if (idx !== -1) store.usuarios[idx] = { ...store.usuarios[idx], ...usrObj };
    else store.usuarios.push(usrObj);

    if (usrObj.rol === 'Vendedor') {
      const vIdx = store.vendedores.findIndex(v => String(v.userId) === uId || String(v.nombre).toLowerCase() === usrObj.nombre.toLowerCase());
      if (vIdx !== -1) {
        store.vendedores[vIdx] = { ...store.vendedores[vIdx], nombre: usrObj.nombre, sucursalId: usrObj.sucursalId, userId: uId, eliminado: false };
      } else {
        store.vendedores.push({ id: 'V' + uId, nombre: usrObj.nombre, sucursalId: usrObj.sucursalId, userId: uId, eliminado: false });
      }
    }
    await saveStoreToFirebase(store);
    return makeResp({ success: true, id_usuario: uId }, 200);
  }
  if (cleanPath.startsWith('/api/usuarios/') && m === 'PUT') {
    const uId = decodeURIComponent(cleanPath.replace('/api/usuarios/', '')).trim();
    const idx = store.usuarios.findIndex(u => String(u.id || u.id_usuario) === uId);
    if (idx !== -1) {
      store.usuarios[idx] = {
        ...store.usuarios[idx],
        ...body,
        id: uId,
        id_usuario: uId,
        sucursalId: String(body.sucursalId || body.id_sucursal || store.usuarios[idx].sucursalId || 'S01'),
        id_sucursal: String(body.id_sucursal || body.sucursalId || store.usuarios[idx].id_sucursal || 'S01'),
        bloqueado: body.bloqueado !== undefined ? !!body.bloqueado : !!store.usuarios[idx].bloqueado
      };
      await saveStoreToFirebase(store);
    }
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/usuarios/') && m === 'DELETE') {
    const uId = decodeURIComponent(cleanPath.replace('/api/usuarios/', '')).trim();
    store.usuarios = store.usuarios.filter(u => String(u.id || u.id_usuario) !== uId);
    store.vendedores = store.vendedores.filter(v => String(v.userId) !== uId);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 8. Sucursales
  if (cleanPath === '/api/sucursales' && m === 'POST') {
    const sId = String(body.id || body.id_sucursal || '').trim();
    const idx = store.sucursales.findIndex(s => String(s.id || s.id_sucursal) === sId);
    const obj = { id: sId, nombre: body.nombre, direccion: body.direccion, activaFinanciera: !!body.activaFinanciera };
    if (idx !== -1) store.sucursales[idx] = obj;
    else store.sucursales.push(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/sucursales/') && m === 'DELETE') {
    const sId = decodeURIComponent(cleanPath.replace('/api/sucursales/', '')).trim();
    store.sucursales = store.sucursales.filter(s => String(s.id || s.id_sucursal) !== sId);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 9. Presupuestos
  if (cleanPath === '/api/presupuestos' && m === 'POST') {
    const pId = String(body.id || `${body.vendedorId}_${body.mes}`).trim();
    const idx = store.presupuestos.findIndex(p => String(p.id) === pId || (String(p.vendedorId) === String(body.vendedorId) && String(p.mes) === String(body.mes)));
    const obj = { ...body, id: pId };
    if (idx !== -1) store.presupuestos[idx] = { ...store.presupuestos[idx], ...obj };
    else store.presupuestos.push(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }
  if (cleanPath.startsWith('/api/presupuestos/') && m === 'DELETE') {
    const pId = decodeURIComponent(cleanPath.replace('/api/presupuestos/', '')).trim();
    store.presupuestos = store.presupuestos.filter(p => String(p.id) !== pId);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 10. Faltantes Picking (con candado anti-duplicados por numPicking + codigoInterno + clienteId)
  if (cleanPath === '/api/faltantes-picking' && m === 'POST') {
    const fId = String(body.id || ('PK' + Date.now())).trim();
    const numPk = String(body.numPicking || '').trim().toUpperCase();
    const codInt = String(body.codigoInterno || body.codigo || '').trim().toUpperCase();
    const cliId = String(body.clienteId || '').trim();
    const idx = store.faltantes.findIndex(f =>
      String(f.id) === fId ||
      (numPk && codInt &&
       String(f.numPicking || '').trim().toUpperCase() === numPk &&
       String(f.codigoInterno || f.codigo || '').trim().toUpperCase() === codInt &&
       String(f.clienteId || '').trim() === cliId)
    );
    const obj = { ...body, id: idx !== -1 ? store.faltantes[idx].id : fId, codigoInterno: codInt };
    if (idx !== -1) store.faltantes[idx] = obj;
    else store.faltantes.unshift(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true, id: obj.id }, 200);
  }
  if (cleanPath === '/api/faltantes-picking/reset-inventario' && m === 'POST') {
    const fechaReset = (body && body.fechaReset) || new Date().toISOString();
    const usuarioReset = (body && body.usuarioNombre) || 'Administrador';
    let updatedCount = 0;
    if (Array.isArray(store.faltantes)) {
      store.faltantes = store.faltantes.map(f => {
        if (f && !f.eliminado && !f.reseteadoInventario) {
          updatedCount++;
          return {
            ...f,
            reseteadoInventario: true,
            fechaResetInventario: fechaReset,
            usuarioResetInventario: usuarioReset
          };
        }
        return f;
      });
    }
    await saveStoreToFirebase(store);
    return makeResp({ success: true, updatedCount, fechaReset }, 200);
  }
  if (cleanPath.startsWith('/api/faltantes-picking/') && m === 'DELETE') {
    const fId = decodeURIComponent(cleanPath.replace('/api/faltantes-picking/', '')).trim();
    store.faltantes = store.faltantes.filter(f => String(f.id) !== fId);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 10.5 Conteos Físicos de Picking (Concentrado y Captura de Razones)
  if (cleanPath === '/api/conteos-picking' && m === 'GET') {
    return makeResp(store.conteosPicking || [], 200);
  }
  if (cleanPath === '/api/conteos-picking' && m === 'POST') {
    const cId = String(body.id || ('CNT-' + Date.now())).trim();
    if (!Array.isArray(store.conteosPicking)) store.conteosPicking = [];
    const idx = store.conteosPicking.findIndex(c => String(c.id) === cId);
    const obj = { ...body, id: cId };
    if (idx !== -1) store.conteosPicking[idx] = obj;
    else store.conteosPicking.unshift(obj);
    await saveStoreToFirebase(store);
    return makeResp({ success: true, id: cId }, 200);
  }
  if (cleanPath.startsWith('/api/conteos-picking/') && m === 'DELETE') {
    const cId = decodeURIComponent(cleanPath.replace('/api/conteos-picking/', '')).trim();
    if (Array.isArray(store.conteosPicking)) {
      store.conteosPicking = store.conteosPicking.filter(c => String(c.id) !== cId);
    }
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  // 11. Reserva de folios para Lotes Impresos
  if (cleanPath === '/api/folios/reservar' && m === 'POST') {
    const cant = Math.max(1, Math.min(500, parseInt(body.cantidad, 10) || 1));
    const desdeSugerido = parseInt(body.desdeFolio, 10) || 0;
    const maxEnNotas = store.notas.reduce((mx, n) => Math.max(mx, parseInt(n.folio || String(n.id || '').replace(/\D/g, ''), 10) || 0), 0);
    const base = Math.max(maxEnNotas, store.ultimoFolioReservado || 0);
    const desde = desdeSugerido > base ? desdeSugerido : base + 1;
    const hasta = desde + cant - 1;
    store.ultimoFolioReservado = Math.max(base, hasta);
    await saveStoreToFirebase(store);
    return makeResp({ success: true, desde, hasta, ultimoFolioReservado: store.ultimoFolioReservado }, 200);
  }

  // 12. Crear o actualizar Nota de Crédito (POST /api/notas)
  if (cleanPath === '/api/notas' && m === 'POST') {
    const rawFolio = parseInt(body.folio || String(body.id || '').replace(/\D/g, ''), 10);
    const maxEnNotas = store.notas.reduce((mx, n) => Math.max(mx, parseInt(n.folio || String(n.id || '').replace(/\D/g, ''), 10) || 0), 0);
    const byUidIdx = body.uid ? store.notas.findIndex(n => n && n.uid && String(n.uid) === String(body.uid)) : -1;
    if (byUidIdx !== -1 && body.esNueva) {
      const existingNota = store.notas[byUidIdx];
      return makeResp({ success: true, id: existingNota.id, folio: existingNota.folio, serie: existingNota.serie, nota: existingNota, repetida: true }, 200);
    }
    const existingIdx = byUidIdx !== -1
      ? byUidIdx
      : store.notas.findIndex(n => rawFolio > 0 && parseInt(n.folio || String(n.id || '').replace(/\D/g, ''), 10) === rawFolio && !body.esNueva);
    const folioNum = existingIdx !== -1
      ? (parseInt(store.notas[existingIdx].folio, 10) || rawFolio)
      : (rawFolio > 0 && !store.notas.some(n => parseInt(n.folio, 10) === rawFolio) ? rawFolio : Math.max(maxEnNotas, store.ultimoFolioReservado || 0) + 1);
    const folStr = String(folioNum).padStart(4, '0');
    const grupo = Math.floor((Math.max(1, folioNum) - 1) / 1000);
    const serie = String.fromCharCode(65 + Math.max(0, grupo));
    const notaId = 'N' + folStr;

    const savedNota = {
      ...(existingIdx !== -1 ? store.notas[existingIdx] : {}),
      ...body,
      id: notaId,
      folio: folStr,
      serie,
      estado_operacion: body.estado_operacion || (body.estado === 'Cancelada' ? 'Cancelada' : 'Activa'),
      estado_autorizacion: body.estado_autorizacion || (body.estado && body.estado !== 'Cancelada' ? body.estado : 'Autorizada')
    };
    delete savedNota.esNueva;

    if (existingIdx !== -1) store.notas[existingIdx] = savedNota;
    else store.notas.unshift(savedNota);
    store.ultimoFolioReservado = Math.max(store.ultimoFolioReservado || 0, folioNum);
    await saveStoreToFirebase(store);
    return makeResp({ success: true, id: notaId, folio: folStr, serie, nota: savedNota }, 200);
  }

  // 13. Acción sobre una Nota (POST /api/notas/:id/accion)
  if (cleanPath.startsWith('/api/notas/') && cleanPath.endsWith('/accion') && m === 'POST') {
    const rawId = decodeURIComponent(cleanPath.replace('/api/notas/', '').replace('/accion', '')).trim();
    const folNum = parseInt(rawId.replace(/\D/g, ''), 10);
    const idx = store.notas.findIndex(n => String(n.id) === rawId || parseInt(n.folio, 10) === folNum);
    if (idx === -1) return makeResp({ success: false, error: 'Nota no encontrada.' }, 404);

    const nota = { ...store.notas[idx], firmas: { elaboro: null, almacen: null, contabilidad: null, autorizo: null, ...(store.notas[idx].firmas || {}) } };
    const usr = store.usuarios.find(u => String(u.id || u.id_usuario) === String(body.userId)) || currentUser;
    const accion = String(body.accion || '').toLowerCase();

    if (accion === 'cancelar') {
      nota.estado_operacion = 'Cancelada';
      nota.estado = 'Cancelada';
      nota.motivoCancelacion = body.motivo || 'Cancelada por usuario autorizado';
      nota.canceladaPor = usr ? usr.nombre : 'Administrador';
      nota.fechaCancelacion = new Date().toISOString();
    } else if (accion === 'aprobar') {
      nota.estado_autorizacion = 'Autorizada';
      if (nota.estado_operacion !== 'Cancelada') nota.estado = 'Autorizada';
      if (!nota.firmas.autorizo && usr) {
        nota.firmas.autorizo = { usuario: usr.nombre, rol: usr.rol, fecha: new Date().toLocaleString('es-MX') };
      }
    } else if (accion === 'rechazar') {
      nota.estado_autorizacion = 'Rechazada';
      if (nota.estado_operacion !== 'Cancelada') nota.estado = 'Rechazada';
      nota.motivoRechazo = body.motivo || '';
    } else if (accion === 'firmar') {
      const slot = body.key || body.tipoFirma || 'autorizo';
      nota.firmas[slot] = {
        usuario: usr ? usr.nombre : 'Usuario',
        rol: usr ? usr.rol : '',
        fecha: new Date().toLocaleString('es-MX')
      };
      if (slot === 'autorizo' && (nota.estado_autorizacion === 'Borrador' || nota.estado === 'Borrador')) {
        nota.estado_autorizacion = 'Autorizada';
        if (nota.estado_operacion !== 'Cancelada') nota.estado = 'Autorizada';
      }
      const reqSlots = String(nota.tipo || '').toLowerCase().includes('finan')
        ? ['elaboro', 'contabilidad', 'autorizo']
        : ['elaboro', 'almacen', 'autorizo'];
      if (reqSlots.every(s => !!nota.firmas[s])) {
        nota.estado_autorizacion = 'Firmada';
        if (nota.estado_operacion !== 'Cancelada') nota.estado = 'Firmada';
      }
    } else if (accion === 'imprimir') {
      nota.impresa = true;
      nota.fechaImpresion = new Date().toISOString();
    }

    store.notas[idx] = nota;
    await saveStoreToFirebase(store);
    return makeResp({ success: true, nota }, 200);
  }

  // 14. DELETE /api/notas/:id
  if (cleanPath.startsWith('/api/notas/') && m === 'DELETE') {
    const rawId = decodeURIComponent(cleanPath.replace('/api/notas/', '')).trim();
    const folNum = parseInt(rawId.replace(/\D/g, ''), 10);
    store.notas = store.notas.filter(n => String(n.id) !== rawId && parseInt(n.folio, 10) !== folNum);
    await saveStoreToFirebase(store);
    return makeResp({ success: true }, 200);
  }

  return makeResp({ success: true }, 200);
}

// Interceptor global de fetch: usa SQL Server si la laptop está encendida y cae automáticamente a Google Cloud Firebase 24/7 si está apagada
window.fetch = async function(input, init = {}) {
  const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : String(input));
  const apiIdx = urlStr.indexOf('/api/');
  if (apiIdx === -1 || urlStr.includes('/api/catalogos/all') || urlStr.includes('firebaseio.com')) {
    return _nativeFetch(input, init);
  }

  const apiPath = urlStr.substring(apiIdx);
  const method = (init && init.method) ? init.method.toUpperCase() : 'GET';
  const bodyText = init && init.body ? init.body : null;

  // Intentar primero contra SQL Server (timeout de 2.5s en lecturas y 15s en escrituras para evitar abortos prematuros)
  try {
    const ctrl = new AbortController();
    const timeoutMs = method === 'GET' ? 2500 : 15000;
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await _nativeFetch(input, { ...init, signal: ctrl.signal });
    clearTimeout(timer);
    const ct = res.headers.get('content-type') || '';
    if ((res.ok || (res.status >= 400 && res.status < 500)) && ct.includes('application/json')) {
      window._lastBackendSource = 'sql';
      // El servidor SQL ya replica automáticamente a Google Cloud Firebase con el folio definitivo asignado;
      // solo replicamos desde el navegador operaciones que NO asignan folio en servidor
      if (res.ok && method !== 'GET' && !apiPath.startsWith('/api/notas') && !apiPath.startsWith('/api/folios')) {
        handleFirebaseCloudAPI(apiPath, method, bodyText).catch(() => {});
      }
      return res;
    }
  } catch (e) {
    // SQL Server apagado o fuera de red -> usar Google Cloud Firebase 24/7
  }

  window._lastBackendSource = 'firebase';
  return handleFirebaseCloudAPI(apiPath, method, bodyText);
};

// Función principal: obtiene TODOS los datos desde SQL Server (si está prendido) o desde Google Cloud Firebase 24/7 (si la laptop está apagada)
async function fetchFromSQLServer() {
  if (!SQL_TUNNEL_BASE) await resolveServerURL();
  if (SQL_TUNNEL_BASE) {
    try {
      const fetchCtrl = new AbortController();
      const fetchTimer = setTimeout(() => fetchCtrl.abort(), 20000);
      const res = await _nativeFetch(`${SQL_TUNNEL_BASE}/api/catalogos/all`, {
        cache: 'no-store',
        headers: { 'Accept': 'application/json' },
        signal: fetchCtrl.signal
      });
      clearTimeout(fetchTimer);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        window._lastBackendSource = 'sql';
        return data;
      }
    } catch (e) {
      // Laptop apagada o sin túnel -> caer de inmediato a Google Cloud Firebase 24/7
    }
  }

  const fbStore = await fetchStoreFromFirebase();
  if (fbStore) {
    window._lastBackendSource = 'firebase';
    return fbStore;
  }
  return null;
}

// --- COLA DE NOTAS PENDIENTES (garantiza que ninguna nota se pierda si el túnel falla) ---
const PENDING_NOTAS_KEY = 'ca_notas_pendientes';
function getPendingNotas() {
  try { return JSON.parse(localStorage.getItem(PENDING_NOTAS_KEY)) || []; } catch (e) { return []; }
}
function setPendingNotas(arr) {
  try {
    localStorage.setItem(PENDING_NOTAS_KEY, JSON.stringify(arr || []));
  } catch (e) {
    // Si localStorage se llena por múltiples fotos, guardar versión ligera en cola local
    try {
      const slim = (arr || []).map(x => {
        const c = { ...x };
        delete c.incidenciaFoto;
        delete c.incidenciaFotos;
        return c;
      });
      localStorage.setItem(PENDING_NOTAS_KEY, JSON.stringify(slim));
    } catch (e2) {}
  }
}
function queuePendingNota(nota) {
  const arr = getPendingNotas().filter(n =>
    String(n.id) !== String(nota.id) &&
    !(nota.uid && n.uid && String(n.uid) === String(nota.uid))
  );
  const copy = { ...nota };
  arr.push(copy);
  setPendingNotas(arr);
}

const _inFlightNotaUids = new Set();

async function sendNotaToServer(nota) {
  if (!SQL_TUNNEL_BASE) await resolveServerURL();
  if (!SQL_TUNNEL_BASE) throw new Error('Servidor no disponible');
  const payload = { ...nota };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  const res = await fetch(`${SQL_TUNNEL_BASE}/api/notas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: ctrl.signal
  });
  clearTimeout(timer);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  if (!data || data.success === false) throw new Error((data && data.error) || 'Respuesta inválida');
  return data;
}

// Si el servidor reasignó el folio (colisión entre usuarios), actualizar la nota local
function applyServerFolio(oldId, data, uid) {
  if (!data || !data.folio) return;
  const newId = 'N' + data.folio;
  const idx = notas.findIndex(n =>
    (uid && n.uid && String(n.uid) === String(uid)) ||
    String(n.id) === String(oldId)
  );
  if (idx !== -1) {
    notas[idx].id = newId;
    notas[idx].folio = data.folio;
    if (data.serie) notas[idx].serie = data.serie;
  }
}

let _flushingNotas = false;
async function flushPendingNotas() {
  if (_flushingNotas) return;
  const pend = getPendingNotas().filter(n => !(n.uid && _inFlightNotaUids.has(String(n.uid))));
  if (!pend.length) return;
  _flushingNotas = true;
  const remaining = [];
  for (const n of pend) {
    if (n.uid && _inFlightNotaUids.has(String(n.uid))) continue;
    if (n.uid) _inFlightNotaUids.add(String(n.uid));
    try {
      const data = await sendNotaToServer(n);
      applyServerFolio(n.id, data, n.uid);
      const local = notas.find(x =>
        (n.uid && x.uid && String(x.uid) === String(n.uid)) ||
        String(x.id) === String((data && data.folio) ? 'N' + data.folio : n.id)
      );
      if (local) delete local.esNueva;
    } catch (e) {
      remaining.push(n);
    } finally {
      if (n.uid) _inFlightNotaUids.delete(String(n.uid));
    }
  }
  // Conservar también lo que se haya encolado mientras se enviaba
  const added = getPendingNotas().filter(p => !pend.some(o =>
    String(o.id) === String(p.id) || (p.uid && o.uid && String(o.uid) === String(p.uid))
  ));
  setPendingNotas([...remaining, ...added]);
  _flushingNotas = false;
}

// Función para escribir al SQL Server via túnel (guardar cambios)
async function pushToSQLServer(entity, item) {
  if (entity === 'notas' && item) {
    const uidKey = item.uid ? String(item.uid) : '';
    if (uidKey && _inFlightNotaUids.has(uidKey)) {
      return null;
    }
    if (uidKey) _inFlightNotaUids.add(uidKey);
    try {
      const oldId = item.id;
      const data = await sendNotaToServer(item);
      setPendingNotas(getPendingNotas().filter(n =>
        String(n.id) !== String(oldId) &&
        !(uidKey && n.uid && String(n.uid) === uidKey)
      ));
      applyServerFolio(oldId, data, uidKey);
      delete item.esNueva;
      return data;
    } catch (e) {
      // Solo encolar para reintento si falló el envío directo
      queuePendingNota(item);
      console.warn('[pushToSQLServer] Nota en cola para reintento:', item.id, e.message);
      return null;
    } finally {
      if (uidKey) _inFlightNotaUids.delete(uidKey);
    }
  }
  if (!SQL_TUNNEL_BASE) await resolveServerURL();
  try {
    const endpoint = `${SQL_TUNNEL_BASE}/api/${entity}`;
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
  } catch (e) {}
}

// Función para eliminar registros de SQL Server via túnel con auto-reintento
async function deleteFromSQLServer(entity, id) {
  if (!SQL_TUNNEL_BASE) await resolveServerURL();

  async function tryDelete(baseUrl) {
    const res = await fetch(`${baseUrl}/api/${entity}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }

  try {
    return await tryDelete(SQL_TUNNEL_BASE);
  } catch (err) {
    console.warn(`[deleteFromSQLServer] Reintentando borrado tras actualizar URL del túnel...`);
    if (!IS_SAME_ORIGIN) {
      await resolveServerURL();
      return await tryDelete(SQL_TUNNEL_BASE);
    }
    throw err;
  }
}

// Arrancar resolución de URL inmediatamente (asíncrono)
resolveServerURL();

// Inicialización de Google Cloud Firebase (como respaldo secundario)
let googleCloudDb = null;
if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp({
        databaseURL: FIREBASE_RTDB_URL
      });
    }
    googleCloudDb = firebase.database();
  } catch (e) {}
}

function updateSyncStatusUI(statusText, isSuccess = true) {
  const el = document.getElementById('cloud-sync-status-indicator');
  if (el) {
    el.innerHTML = `<i class="fa-solid fa-cloud"></i> ${statusText}`;
    el.style.color = isSuccess ? '#ffffff' : '#fde047';
  }
}

function triggerCloudPushDebounced() {
  if (cloudPushTimer) clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => {
    pushToCloudStorage();
  }, 400);
}

// Publica el almacén unificado completo (Todas las 9 entidades) a la Nube 24/7
async function pushToCloudStorage() {
  const payload = {
    clientes: clientes || [],
    notas: notas || [],
    operadores: operadores || [],
    vendedores: vendedores || [],
    proveedores: proveedores || [],
    presupuestos: presupuestos || [],
    faltantes: faltantesPicking || [],
    conteosPicking: conteosPicking || [],
    usuarios: ensureAllSqlUsersExist(usuarios || []),
    sucursales: DEFAULT_SUCURSALES_MAESTRAS,
    updatedAt: new Date().toISOString()
  };

  let pushSuccess = false;

  // 1. Envío a Netlify Serverless Cloud API 24/7
  try {
    const res = await fetch(CLOUD_SYNC_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) pushSuccess = true;
  } catch (err) {}

  // 2. Envío a Google Cloud Firebase
  if (googleCloudDb) {
    try {
      googleCloudDb.ref('store').set(payload);
      pushSuccess = true;
    } catch (e) {}
  }

  if (pushSuccess) {
    updateSyncStatusUI('☁️ Nube Administrada 24/7 Activa', true);
  } else {
    updateSyncStatusUI('⚡ Modo Local / Esperando Nube', false);
  }
}

// Lee el almacén unificado desde la Nube 24/7 (Netlify Serverless -> Google Firebase)
async function syncWithCloudStorage() {
  if (isSyncingWithCloud) return;
  isSyncingWithCloud = true;
  try {
    let cloudStore = null;

    // 1. Netlify Serverless Cloud Endpoint
    try {
      const res = await fetch(CLOUD_SYNC_ENDPOINT, { cache: 'no-store' });
      if (res.ok) {
        cloudStore = await res.json();
      }
    } catch (e) {}

    // 2. Respaldo en Google Cloud Firebase
    if (!cloudStore && googleCloudDb) {
      try {
        const snapshot = await googleCloudDb.ref('store').once('value');
        if (snapshot.exists()) {
          cloudStore = snapshot.val();
        }
      } catch (e) {}
    }

    if (cloudStore && typeof cloudStore === 'object') {
      applyServerMasterStore(cloudStore);
      updateSyncStatusUI('☁️ Nube Administrada 24/7 Activa', true);
    } else {
      updateSyncStatusUI('⚡ Modo Local / Esperando Nube', false);
    }
  } catch (err) {
    console.warn('[Cloud Sync] Error al sincronizar con la nube:', err);
  } finally {
    isSyncingWithCloud = false;
  }
}

// Aplica el almacén unificado protegiendo los catálogos y combinando datos sin pérdidas
function safeMergeArrays(localArr, cloudArr) {
  const map = new Map();
  (localArr || []).forEach(item => {
    if (item && (item.id || item.codigo || item.id_cliente || item.id_usuario || item.nombre)) {
      const key = String(item.id || item.codigo || item.id_cliente || item.id_usuario || item.nombre);
      map.set(key, item);
    }
  });
  (cloudArr || []).forEach(item => {
    if (item && (item.id || item.codigo || item.id_cliente || item.id_usuario || item.nombre)) {
      const key = String(item.id || item.codigo || item.id_cliente || item.id_usuario || item.nombre);
      map.set(key, { ...map.get(key), ...item });
    }
  });
  return Array.from(map.values());
}

function applyServerMasterStore(store) {
  if (!store || typeof store !== 'object') return;
  isMergingFromCloud = true;

  let changed = false;

  if (Array.isArray(store.clientes)) {
    clientes = ensureAllSqlClientsExist(safeMergeArrays(clientes, store.clientes));
    saveData('ca_clientes', clientes);
    changed = true;
  } else {
    clientes = ensureAllSqlClientsExist(clientes);
    saveData('ca_clientes', clientes);
  }
  if (Array.isArray(store.notas)) {
    const merged = safeMergeArrays(notas, store.notas);
    if (merged.length > 0 || notas.length > 0) {
      notas = merged;
      saveData('ca_notas', notas);
      changed = true;
    }
  }
  if (Array.isArray(store.operadores)) {
    operadores = safeMergeArrays(operadores, store.operadores);
    saveData('ca_operadores', operadores);
    changed = true;
  }
  if (Array.isArray(store.vendedores)) {
    vendedores = safeMergeArrays(vendedores, store.vendedores);
    saveData('ca_vendedores', vendedores);
    changed = true;
  }
  if (Array.isArray(store.proveedores)) {
    proveedores = safeMergeArrays(proveedores, store.proveedores);
    saveData('ca_proveedores', proveedores);
    changed = true;
  }
  if (Array.isArray(store.presupuestos)) {
    presupuestos = safeMergeArrays(presupuestos, store.presupuestos);
    saveData('ca_presupuestos', presupuestos);
    changed = true;
  }
  if (Array.isArray(store.faltantes)) {
    faltantesPicking = safeMergeArrays(faltantesPicking, store.faltantes);
    saveData('ca_faltantes_picking', faltantesPicking);
    changed = true;
  }
  if (Array.isArray(store.conteosPicking)) {
    conteosPicking = safeMergeArrays(conteosPicking, store.conteosPicking);
    saveData('ca_conteos_picking', conteosPicking);
    changed = true;
  }

  // Garantizar SIEMPRE los usuarios espejo de SQL Server + nuevos usuarios personalizados
  usuarios = ensureAllSqlUsersExist(Array.isArray(store.usuarios) ? safeMergeArrays(usuarios, store.usuarios) : usuarios);
  saveData('ca_usuarios', usuarios);

  // Garantizar SIEMPRE estrictamente las 3 sucursales maestras
  if (Array.isArray(store.sucursales) && store.sucursales.length > 0) {
    sucursales = safeMergeArrays(DEFAULT_SUCURSALES_MAESTRAS, store.sucursales);
  } else {
    sucursales = DEFAULT_SUCURSALES_MAESTRAS;
  }
  saveData('ca_sucursales', sucursales);

  if (changed || true) {
    if (typeof populateLoginUserSelect === 'function') populateLoginUserSelect();
    if (typeof refreshAllModuleDropdowns === 'function') refreshAllModuleDropdowns();
    if (typeof renderCatalogosTables === 'function') renderCatalogosTables();
    if (typeof renderNotasFisicasList === 'function') renderNotasFisicasList();
    if (typeof renderNotasFinancierasList === 'function') renderNotasFinancierasList();
    if (typeof renderUsuariosTable === 'function') renderUsuariosTable();
    if (typeof renderSucursalesTable === 'function') renderSucursalesTable();
    if (typeof renderPresupuestosTable === 'function') renderPresupuestosTable();
    if (typeof renderFaltantesPickingTable === 'function') renderFaltantesPickingTable();
    if (typeof updateDashboard === 'function') updateDashboard();
  }
  isMergingFromCloud = false;
}

// Acción atómica en SQL Server para notas (cancelar | firmar | aprobar | rechazar | imprimir)
async function ejecutarAccionNota(notaId, payload) {
  if (!SQL_TUNNEL_BASE) await resolveServerURL();
  if (!SQL_TUNNEL_BASE) {
    alert('No hay conexión con el servidor SQL. Verifica tu red o el túnel.');
    return { ok: false };
  }
  try {
    const userId = currentUser ? (currentUser.id || currentUser.id_usuario) : '';
    const res = await fetch(`${SQL_TUNNEL_BASE}/api/notas/${encodeURIComponent(notaId)}/accion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, ...payload })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      alert(data.error || `No se pudo ejecutar la acción (HTTP ${res.status}).`);
      return { ok: false, error: data.error };
    }
    if (data.nota) {
      const idx = notas.findIndex(n => String(n.id) === String(data.nota.id) || String(n.id) === String(notaId) || parseInt(n.folio, 10) === parseInt(data.nota.folio, 10));
      if (idx !== -1) notas[idx] = { ...notas[idx], ...data.nota };
      saveData('ca_notas', notas);
    }
    await fetchAPIData();
    return { ok: true, nota: data.nota };
  } catch (e) {
    console.error('[ejecutarAccionNota]', e);
    alert('Error de comunicación con el servidor: ' + e.message);
    return { ok: false, error: e.message };
  }
}

// Polling continuo: lee y escribe SIEMPRE contra SQL Server real (via túnel Cloudflare)
let _syncRunning = false;
// Polling cada 4 segundos: Computadora y Celular ven automáticamente lo que hizo cualquier otro equipo
setInterval(async () => {
  if (!_syncRunning) {
    _syncRunning = true;
    try { await fetchAPIData(); } finally { _syncRunning = false; }
  }
}, 4000);

// Función principal — ÚNICA FUENTE DE VERDAD: SQL Server via túnel Cloudflare
async function fetchAPIData() {
  // Reintentar primero cualquier nota nueva que no haya llegado a SQL Server
  try { await flushPendingNotas(); } catch (e) {}
  const sqlData = await fetchFromSQLServer();
  if (sqlData) {
    // --- SINCRONIZACIÓN TOTAL: reemplazar arrays locales con lo que dice SQL Server ---
    if (Array.isArray(sqlData.usuarios) && sqlData.usuarios.length > 0) {
      usuarios = sqlData.usuarios.map(u => ({
        ...u,
        id: String(u.id || u.id_usuario),
        id_usuario: String(u.id_usuario || u.id),
        sucursalId: String(u.sucursalId || u.id_sucursal || 'S01'),
        bloqueado: !!u.bloqueado
      }));
    }
    if (Array.isArray(sqlData.sucursales) && sqlData.sucursales.length > 0) {
      sucursales = sqlData.sucursales.map(s => ({
        ...s,
        id: String(s.id || s.id_sucursal),
        activaFinanciera: !!s.activaFinanciera
      }));
    }
    if (Array.isArray(sqlData.clientes)) {
      clientes = ensureAllSqlClientsExist(sqlData.clientes);
    } else {
      clientes = ensureAllSqlClientsExist(clientes);
    }
    if (Array.isArray(sqlData.operadores)) {
      operadores = sqlData.operadores;
    }
    if (Array.isArray(sqlData.vendedores)) {
      vendedores = sqlData.vendedores;
    }
    if (Array.isArray(sqlData.proveedores)) {
      proveedores = sqlData.proveedores;
    }
    if (typeof sqlData.ultimoFolioReservado === 'number') {
      window.ultimoFolioReservado = sqlData.ultimoFolioReservado;
      localStorage.setItem('ca_ultimo_folio', String(sqlData.ultimoFolioReservado));
    }
    if (Array.isArray(sqlData.notas)) {
      const prevNotasMap = new Map((notas || []).map(prev => [String(prev.id), prev]));
      notas = sqlData.notas.map(n => {
        let parsedJson = {};
        if (n.datos_json) {
          try { parsedJson = typeof n.datos_json === 'string' ? JSON.parse(n.datos_json) : n.datos_json; } catch(e){}
        }
        const fullNota = { ...parsedJson, ...n };
        const rawTipo = String(fullNota.tipo || fullNota.tipo_nota || 'Fisico').trim().toLowerCase();
        const isFin = rawTipo.includes('finan');
        const folStr = String(fullNota.folio || fullNota.folio_consecutivo || fullNota.id_nota || String(fullNota.id || '').replace(/\D/g, '')).padStart(4, '0');
        const numId = 'N' + folStr;
        const prevLocal = prevNotasMap.get(numId);
        const estOp = fullNota.estado_operacion || (fullNota.estado === 'Cancelada' ? 'Cancelada' : 'Activa');
        const estAut = fullNota.estado_autorizacion || (fullNota.estado && fullNota.estado !== 'Cancelada' ? fullNota.estado : 'Autorizada');
        const incidenciaFotos = (Array.isArray(fullNota.incidenciaFotos) && fullNota.incidenciaFotos.length > 0)
          ? fullNota.incidenciaFotos
          : (fullNota.incidenciaFoto
              ? [fullNota.incidenciaFoto]
              : (prevLocal && Array.isArray(prevLocal.incidenciaFotos) && prevLocal.incidenciaFotos.length > 0
                  ? prevLocal.incidenciaFotos
                  : (prevLocal && prevLocal.incidenciaFoto ? [prevLocal.incidenciaFoto] : [])));
        const incidenciaFoto = incidenciaFotos[0] || null;

        return {
          ...fullNota,
          id: numId,
          folio: folStr,
          serie: fullNota.serie || getFolioSeriesAndNumber(parseInt(folStr, 10) || 1).serie,
          tipo: isFin ? 'Financiero' : 'Fisico',
          tipo_nota: isFin ? 'Financiera' : 'Física',
          clienteId: String(fullNota.clienteId || fullNota.id_cliente || ''),
          clienteNombre: String(fullNota.clienteNombre || fullNota.cliente_nombre || ''),
          vendedorId: String(fullNota.vendedorId || fullNota.id_vendedor || fullNota.id_usuario_creador || 'U01'),
          sucursalId: String(fullNota.sucursalId || fullNota.id_sucursal || 'S01'),
          operadorId: String(fullNota.operadorId || fullNota.id_operador || ''),
          operadorNombre: String(fullNota.operadorNombre || fullNota.operador_nombre || ''),
          fechaEmision: (fullNota.fechaEmision || fullNota.fecha_emision) ? String(fullNota.fechaEmision || fullNota.fecha_emision).substring(0, 10) : localDateStr(),
          fechaAplicacion: (fullNota.fechaAplicacion || fullNota.fecha_aplicacion || fullNota.fechaEmision) ? String(fullNota.fechaAplicacion || fullNota.fecha_aplicacion || fullNota.fechaEmision).substring(0, 10) : localDateStr(),
          total: parseFloat(fullNota.total || fullNota.monto_total || fullNota.montoTotal || fullNota.importeDescuento || 0) || 0,
          subtotal: parseFloat(fullNota.subtotal || fullNota.total || 0) || 0,
          importeDescuento: parseFloat(fullNota.importeDescuento || (isFin ? fullNota.total : 0) || 0) || 0,
          incidenciaFotos,
          incidenciaFoto,
          estado_operacion: estOp,
          estado_autorizacion: estAut,
          estado: estOp === 'Cancelada' ? 'Cancelada' : estAut,
          firmas: {
            elaboro: null,
            almacen: null,
            contabilidad: null,
            autorizo: null,
            ...(fullNota.firmas || {})
          },
          productos: Array.isArray(fullNota.productos) ? fullNota.productos : []
        };
      });
      // Mantener visibles las notas nuevas aún en cola pendiente de envío
      getPendingNotas().forEach(p => {
        if (!notas.some(n => String(n.id) === String(p.id) || (p.uid && n.uid === p.uid))) notas.push(p);
      });

      // Rescate automático de notas guardadas en localStorage (ca_notas / ca_master_cache) de cualquier dispositivo
      // que no hayan llegado aún al servidor o a Firebase
      try {
        window._rescuedLocalNotasKeys = window._rescuedLocalNotasKeys || new Set();
        const currentCaNotas = loadData('ca_notas', []);
        const candidatesMap = new Map();
        [...(Array.isArray(_bootCaNotas) ? _bootCaNotas : []), ...(Array.isArray(_bootMasterNotas) ? _bootMasterNotas : []), ...(Array.isArray(currentCaNotas) ? currentCaNotas : [])].forEach(c => {
          if (!c || (!c.id && !c.folio)) return;
          const folNum = parseInt(c.folio || String(c.id || '').replace(/\D/g, ''), 10) || 0;
          const fEm = String(c.fechaEmision || c.fecha_emision || '').substring(0, 10);
          if (folNum < 1040 && fEm < '2026-11-07') return;
          const monto = parseFloat(c.total || c.monto_total || c.importeDescuento || 0) || 0;
          if (monto <= 0) return;
          const key = c.uid ? String(c.uid) : `${c.clienteId || c.id_cliente || ''}_${c.factura || ''}_${monto.toFixed(2)}_${fEm}_${folNum}`;
          if (!candidatesMap.has(key)) candidatesMap.set(key, c);
        });

        candidatesMap.forEach((loc, rescueKey) => {
          const locCli = String(loc.clienteId || loc.id_cliente || '');
          const locMonto = parseFloat(loc.total || loc.monto_total || loc.importeDescuento || 0) || 0;
          const locFact = String(loc.factura || '').trim();
          const locFecha = String(loc.fechaEmision || loc.fecha_emision || '').substring(0, 10);
          const locFol = parseInt(loc.folio || String(loc.id || '').replace(/\D/g, ''), 10) || 0;

          const existsInServer = notas.some(srv => {
            if (loc.uid && srv.uid && String(loc.uid) === String(srv.uid)) return true;
            const srvCli = String(srv.clienteId || srv.id_cliente || '');
            const srvMonto = parseFloat(srv.total || srv.monto_total || srv.importeDescuento || 0) || 0;
            const srvFact = String(srv.factura || '').trim();
            const srvFecha = String(srv.fechaEmision || srv.fecha_emision || '').substring(0, 10);
            if (srvCli && locCli && srvCli === locCli && Math.abs(srvMonto - locMonto) < 0.02) {
              if (srvFecha === locFecha) return true;
              if (locFact && srvFact && locFact === srvFact) return true;
            }
            return false;
          });

          if (!existsInServer) {
            const folioCollision = locFol > 0 && notas.some(srv => parseInt(srv.folio, 10) === locFol);
            const locCopy = { ...loc, esNueva: folioCollision };
            notas.unshift(locCopy);
            if (!window._rescuedLocalNotasKeys.has(rescueKey)) {
              window._rescuedLocalNotasKeys.add(rescueKey);
              console.log('[Rescate Automático] Subiendo nota local faltante al servidor:', locCopy.id, locCli, locMonto);
              pushToSQLServer('notas', locCopy).catch(() => {
                window._rescuedLocalNotasKeys.delete(rescueKey);
              });
            }
          }
        });
        saveData('ca_notas', notas);
      } catch (rescueErr) {
        console.warn('[Rescate Automático] Aviso:', rescueErr);
      }
    }
    if (Array.isArray(sqlData.presupuestos)) {
      presupuestos = sqlData.presupuestos.map(p => ({
        ...p,
        limite: parseFloat(p.limite) || 0,
        consumido: typeof getBudgetConsumedForSeller === 'function' ? getBudgetConsumedForSeller(p.vendedorId, p.mes) : (parseFloat(p.consumido) || 0),
        bloquearExceso: !!p.bloquearExceso
      }));
    }
    if (Array.isArray(sqlData.faltantes)) {
      faltantesPicking = sqlData.faltantes;
    } else if (Array.isArray(sqlData.faltantesPicking)) {
      faltantesPicking = sqlData.faltantesPicking;
    }
    if (window._pendingPickingItem && !faltantesPicking.some(f => String(f.id) === String(window._pendingPickingItem.id))) {
      faltantesPicking.unshift(window._pendingPickingItem);
    }
    if (Array.isArray(sqlData.conteosPicking)) {
      conteosPicking = sqlData.conteosPicking;
      if (window._pendingConteoPicking && !conteosPicking.some(c => String(c.id) === String(window._pendingConteoPicking.id))) {
        conteosPicking.unshift(window._pendingConteoPicking);
      }
      saveData('ca_conteos_picking', conteosPicking);
    }

    // Sincronizar en vivo los datos/permisos del usuario logueado en este dispositivo
    if (activeUserId && usuarios.length > 0) {
      const freshMe = usuarios.find(u => String(u.id) === String(activeUserId) || String(u.id_usuario) === String(activeUserId));
      if (freshMe) {
        if (freshMe.bloqueado) {
          alert('Tu cuenta ha sido bloqueada por el Administrador.');
          logout();
          return;
        }
        const roleChanged = !currentUser || currentUser.rol !== freshMe.rol || currentUser.sucursalId !== freshMe.sucursalId || currentUser.adminTipo !== freshMe.adminTipo || currentUser.nombre !== freshMe.nombre;
        currentUser = freshMe;
        localStorage.setItem('ca_current_user', JSON.stringify(freshMe));
        if (roleChanged) {
          const hdr = document.getElementById('header-user-info');
          if (hdr) hdr.innerHTML = `<i class="fa-solid fa-circle-user"></i> Hola, <strong>${currentUser.nombre}</strong> (${currentUser.rol})`;
          applyRolePermissions();
        }
      }
    }

    if (window._lastBackendSource === 'firebase') {
      updateSyncStatusUI('🟢 Google Cloud 24/7 Conectado', true);
    } else {
      updateSyncStatusUI('🟢 SQL Server + Google Cloud Activo', true);
    }
    // Guardar copia local persistente de respaldo para cuando no haya red
    saveData('ca_master_cache', {
      usuarios, sucursales, clientes, operadores, vendedores, proveedores, presupuestos, notas, faltantesPicking, conteosPicking,
      ultimoFolioReservado: window.ultimoFolioReservado,
      updatedAt: new Date().toISOString()
    });
  } else {
    // Si el servidor SQL no responde de inmediato por túnel:
    const cached = loadData('ca_master_cache', null);
    if (cached) {
      if (Array.isArray(cached.usuarios) && cached.usuarios.length > 0) usuarios = cached.usuarios;
      if (Array.isArray(cached.sucursales) && cached.sucursales.length > 0) sucursales = cached.sucursales;
      if (Array.isArray(cached.clientes) && cached.clientes.length > 0) clientes = cached.clientes;
      if (Array.isArray(cached.operadores)) operadores = cached.operadores;
      if (Array.isArray(cached.vendedores)) vendedores = cached.vendedores;
      if (Array.isArray(cached.proveedores)) proveedores = cached.proveedores;
      if (Array.isArray(cached.presupuestos)) presupuestos = cached.presupuestos;
      if (Array.isArray(cached.notas)) notas = cached.notas;
      if (Array.isArray(cached.faltantesPicking)) faltantesPicking = cached.faltantesPicking;
      if (Array.isArray(cached.conteosPicking)) conteosPicking = cached.conteosPicking;
      if (typeof cached.ultimoFolioReservado === 'number') window.ultimoFolioReservado = cached.ultimoFolioReservado;
    }

    if (IS_SAME_ORIGIN) {
      updateSyncStatusUI('🟡 Conectando servidor local...', false);
    } else {
      updateSyncStatusUI('🟡 Modo Respaldo (Sin Conexión Remota)', false);
    }
    if (!IS_SAME_ORIGIN) resolveServerURL();
  }

  // --- REPINTAR TODA LA UI con datos frescos del SQL Server sin interrumpir formularios ---
  populateLoginUserSelect();
  if (typeof refreshAllModuleDropdowns === 'function') refreshAllModuleDropdowns();

  if (typeof renderNotasFisicasTableOnly === 'function') renderNotasFisicasTableOnly();
  if (typeof renderNotasFinancierasTableOnly === 'function') renderNotasFinancierasTableOnly();

  // Actualizar el folio sugerido en formularios abiertos sin borrar lo que escribe el usuario
  const nextFolObj = getFolioSeriesAndNumber(getNextFolioNumber());
  const nfFolioEl = document.getElementById('nf-folio');
  if (nfFolioEl) nfFolioEl.value = `${nextFolObj.folio} - ${nextFolObj.serie}`;
  const nfiFolioEl = document.getElementById('nfi-folio');
  if (nfiFolioEl) nfiFolioEl.value = `${nextFolObj.folio} - ${nextFolObj.serie}`;

  if (typeof renderUsuariosTable === 'function') renderUsuariosTable();
  if (typeof renderCatalogosTables === 'function') renderCatalogosTables();
  if (typeof renderSucursalesTable === 'function') renderSucursalesTable();
  if (typeof renderPresupuestosGrid === 'function' && currentView === 'presupuestos') renderPresupuestosGrid();
  if (currentView === 'dashboard' && typeof initDashboard === 'function') initDashboard();
  if (currentView === 'reportes') {
    if (typeof generateReport === 'function') generateReport();
    if (typeof calculateAndRenderStatistics === 'function') calculateAndRenderStatistics();
  }
  if (currentView === 'notas-detail' && currentDetailNotaId && typeof viewNotaDetail === 'function') {
    viewNotaDetail(currentDetailNotaId, true);
  }
  if (typeof renderFaltantesPickingTable === 'function') renderFaltantesPickingTable();
  if (currentView === 'faltantes-picking' && typeof renderFaltantesPickingHorizontalChart === 'function') {
    renderFaltantesPickingHorizontalChart(currentPkChartPeriod);
  }
}

// Funciones globales para respaldo manual JSON (Exportar e Importar)
window.exportarDatosJSON = function() {
  const data = {
    fechaExportacion: new Date().toISOString(),
    clientes: clientes || [],
    operadores: operadores || [],
    vendedores: vendedores || [],
    proveedores: proveedores || [],
    presupuestos: presupuestos || [],
    notas: notas || [],
    faltantesPicking: faltantesPicking || []
  };
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `casa_ayala_respaldo_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

// Migración única: sube todos los datos del localStorage de ESTE navegador a SQL Server
window.migrarLocalStorageASQL = async function() {
  const btn = document.getElementById('btn-migrar-sql');
  const originalText = btn ? btn.innerHTML : '';

  // Leer directamente del localStorage (este código corre en nccansa.netlify.app)
  function leerLS(key) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : []; }
    catch { return []; }
  }

  const payload = {
    clientes:    leerLS('ca_clientes').filter(c => c && c.id),
    operadores:  leerLS('ca_operadores').filter(o => o && o.id),
    vendedores:  leerLS('ca_vendedores').filter(v => v && v.id),
    proveedores: leerLS('ca_proveedores').filter(p => p && p.id),
    usuarios:    leerLS('ca_usuarios').filter(u => u && (u.id || u.id_usuario)),
    notas:       leerLS('ca_notas').filter(n => n && n.id),
  };

  const total = payload.clientes.length + payload.operadores.length + payload.vendedores.length + payload.proveedores.length;

  if (total === 0) {
    alert('No se encontraron datos en el localStorage de este navegador.\n\nAsegúrese de estar usando el navegador donde normalmente trabaja con el sistema.');
    return;
  }

  const confirmar = confirm(
    `Se van a subir a SQL Server:\n\n` +
    `👥 ${payload.clientes.length} clientes\n` +
    `🚗 ${payload.operadores.length} operadores\n` +
    `💼 ${payload.vendedores.length} vendedores\n` +
    `🏭 ${payload.proveedores.length} proveedores\n` +
    `👤 ${payload.usuarios.length} usuarios\n\n` +
    `¿Continuar?`
  );
  if (!confirmar) return;

  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...'; }

  try {
    const res = await fetch(`${SQL_TUNNEL_BASE}/api/migrar-localstorage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = await res.json();

    if (result.success) {
      alert(
        `✅ ¡Migración exitosa!\n\n` +
        `Clientes subidos:    ${result.clientes}\n` +
        `Operadores subidos:  ${result.operadores}\n` +
        `Vendedores subidos:  ${result.vendedores}\n` +
        `Proveedores subidos: ${result.proveedores}\n` +
        `Usuarios subidos:    ${result.usuarios}\n\n` +
        `Todos los dispositivos verán estos datos ahora.`
      );
      await fetchAPIData(); // Refrescar la vista con los datos de SQL
    } else {
      throw new Error(result.error || 'Error desconocido');
    }
  } catch (err) {
    alert(`❌ Error al migrar: ${err.message}\n\nVerifique que el servidor esté corriendo y el túnel activo.`);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
  }
};

window.importarDatosJSON = function(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const imported = JSON.parse(e.target.result);
      if (imported && typeof imported === 'object') {
        applyServerMasterStore(imported);
        if (!SQL_TUNNEL_BASE) await resolveServerURL();
        if (SQL_TUNNEL_BASE) {
          await fetch(`${SQL_TUNNEL_BASE}/api/migrar-localstorage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(imported)
          }).catch(() => {});
          await fetchAPIData();
        }
        alert('Datos importados y sincronizados correctamente.');
      } else {
        alert('El archivo no contiene un formato de respaldo válido.');
      }
    } catch (err) {
      alert('Error al leer el archivo JSON: ' + err.message);
    }
  };
  reader.readAsText(file);
};

// Sincronización inmediata al recuperar foco o visibilidad
window.addEventListener('focus', () => { fetchAPIData(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fetchAPIData(); });

// Curar base de datos de notas (asegurar que el total financiero sea el descuento y no el remanente)
let notasModificadas = false;
notas.forEach(n => {
  if (n.tipo === 'Financiero') {
    const remanenteCalculado = n.subtotal - n.importeDescuento;
    if (Math.abs(n.total - remanenteCalculado) < 0.01 && Math.abs(n.total - n.importeDescuento) > 0.01) {
      n.total = n.importeDescuento;
      notasModificadas = true;
    }
  }
});
if (notasModificadas) {
  saveData('ca_notas', notas);
}

// Curar/Resetear ca_ultimo_folio si excede 3000
const startupLastFolio = parseInt(localStorage.getItem('ca_ultimo_folio')) || 0;
if (startupLastFolio > 3000) {
  localStorage.setItem('ca_ultimo_folio', '0');
}

// Sesión del usuario actual
let activeUserId = localStorage.getItem('ca_active_user_id') || null;
let currentUser = null;
try {
  const savedUser = localStorage.getItem('ca_current_user');
  currentUser = savedUser ? JSON.parse(savedUser) : (activeUserId && usuarios.length > 0 ? usuarios.find(u => u.id === activeUserId) : null);
} catch (e) {
  currentUser = null;
}

// --- VARIABLES GLOBALES DE APLICACIÓN ---
let currentView = 'dashboard';
let currentFisicaProducts = [];
let tempFinancialAuthorized = false; // Indica si se autorizó excepcionalmente la nota financiera actual
let currentDetailNotaId = null;
let dashboardPeriod = 'mes'; // 'mes', 'semana', 'dia'

// Catálogo de causas mapeadas
const CAUSAS_MAP = {
  'A': 'A) Diferencia en precio',
  'B': 'B) Cliente ausente',
  'C': 'C) Error de chofer',
  'D': 'D) No se surtió',
  'E': 'E) Envío atrasado',
  'F': 'F) Devolución: No pidieron',
  'G': 'G) Devolución: Mal estado',
  'H': 'H) Error Varios'
};
// --- UTILERÍAS DE FOLIOS Y SERIES ---
function getNotaStates(n) {
  let auth = n.estado_autorizacion;
  let oper = n.estado_operacion;
  if (!auth) {
    if (n.estado === 'Cancelada') {
      auth = 'Autorizada';
      oper = 'Cancelada';
    } else if (n.estado === 'Rechazada') {
      auth = 'Rechazada';
      oper = 'Activa';
    } else if (n.estado === 'Pendiente') {
      auth = 'Pendiente';
      oper = 'Activa';
    } else if (n.estado === 'Borrador') {
      auth = 'Borrador';
      oper = 'Activa';
    } else {
      auth = n.estado || 'Autorizada';
      oper = oper || 'Activa';
    }
  }
  return { auth, oper };
}

function getNotaDisplayState(n) {
  if (!n) return 'Autorizada';
  const { auth, oper } = getNotaStates(n);
  if (oper === 'Cancelada' || n.estado === 'Cancelada' || n.estado_operacion === 'Cancelada') return 'Cancelada';
  return auth;
}

function getNextFolioNumber() {
  const activeNotas = notas.filter(n => n.estado !== 'Eliminada');
  const foliosInDb = activeNotas.map(n => parseInt(n.folio, 10)).filter(f => !isNaN(f));
  const maxDbFolio = foliosInDb.length > 0 ? Math.max(...foliosInDb) : 0;
  const lastFolioUsed = parseInt(localStorage.getItem('ca_ultimo_folio'), 10) || 0;
  const serverReserved = parseInt(window.ultimoFolioReservado, 10) || 0;
  return Math.max(maxDbFolio, lastFolioUsed, serverReserved) + 1;
}

function getFolioSeriesAndNumber(nextFolioNum) {
  const group = Math.floor((nextFolioNum - 1) / 1000);
  const seriesLetter = String.fromCharCode(65 + Math.max(0, group)); // 0 -> A, 1 -> B, 2 -> C, etc.
  const paddedFolio = String(nextFolioNum).padStart(4, '0');
  return { folio: paddedFolio, serie: seriesLetter };
}

function setupClientAutocomplete(prefix) { // prefix = 'nf' o 'nfi'
  const searchInput = document.getElementById(`${prefix}-cliente-search`);
  const hiddenInput = document.getElementById(`${prefix}-cliente`);
  const dropdown = document.getElementById(`${prefix}-cliente-autocomplete-list`);
  
  if (!searchInput || !hiddenInput || !dropdown) return;
  
  const normalizeStr = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const renderMatches = () => {
    const rawQuery = searchInput.value.trim();
    
    // Obtener lista de clientes activos
    let listClients = (clientes || []).filter(c => c && !c.eliminado);
    if (listClients.length === 0) {
      listClients = ensureAllSqlClientsExist([]);
      clientes = listClients;
    }
    let matches = [];

    if (!rawQuery) {
      // Si el campo está vacío, mostrar primeros 25 clientes disponibles
      matches = listClients.slice(0, 25);
    } else {
      // Extraer texto de búsqueda limpio (removiendo prefijo de código [C01])
      const cleanRaw = rawQuery.replace(/^\[.*?\]\s*/, '').replace(/[\[\]]/g, '').trim();
      const cleanNorm = normalizeStr(cleanRaw);
      const rawNorm = normalizeStr(rawQuery);
      
      matches = listClients.filter(c => {
        const nomNorm = normalizeStr(c.nombre);
        const codNorm = normalizeStr(c.codigoInterno || c.codigo || c.id);
        const fullNorm = normalizeStr(`[${codNorm}] ${nomNorm}`);
        
        return nomNorm.includes(cleanNorm) || 
               codNorm.includes(cleanNorm) || 
               fullNorm.includes(rawNorm) ||
               nomNorm.includes(rawNorm) ||
               codNorm.includes(rawNorm);
      });
    }
    
    dropdown.innerHTML = '';
    if (matches.length === 0) {
      const noResults = document.createElement('div');
      noResults.className = 'autocomplete-item';
      noResults.style.color = 'var(--text-muted)';
      noResults.textContent = 'Sin resultados';
      dropdown.appendChild(noResults);
      dropdown.classList.remove('hidden');
      return;
    }
    
    matches.forEach(c => {
      const item = document.createElement('div');
      item.className = 'autocomplete-item';
      const codeStr = c.codigoInterno || c.codigo || c.id || '';
      item.innerHTML = `
        <span>${c.nombre}</span>
        <span class="autocomplete-item-code">${codeStr}</span>
      `;
      const selectItem = (evt) => {
        if (evt) evt.preventDefault();
        searchInput.value = `[${codeStr}] ${c.nombre}`;
        hiddenInput.value = c.id;
        dropdown.classList.add('hidden');
        
        // Disparar evento change en el input oculto y sincronizar el vendedor asignado al cliente
        if (typeof syncVendorFromSelectedClient === 'function') {
          syncVendorFromSelectedClient(prefix, c);
        }
        hiddenInput.dispatchEvent(new Event('change'));
        if (prefix === 'nfi') {
          const provSelect = document.getElementById('nfi-proveedor');
          const provId = provSelect ? provSelect.value : '';
          const p = (proveedores || []).find(pr => pr.id === provId);
          if (p && p.tipoPromo !== 'promocion_abierta') {
            if (!(p.clientesCajon || []).includes(c.id)) {
              alert("Atención: El cliente seleccionado no pertenece a la lista exclusiva de este proveedor.");
            }
          }
          if (typeof validateFinancialBudgetAndClient === 'function') {
            validateFinancialBudgetAndClient();
          }
        }
      };

      item.addEventListener('mousedown', selectItem);
      item.addEventListener('click', selectItem);
      dropdown.appendChild(item);
    });
    dropdown.classList.remove('hidden');
  };

  const autoResolveClient = () => {
    if (hiddenInput.value) return;
    const val = searchInput.value.trim();
    if (!val) return;
    let listClients = (clientes || []).filter(c => c && !c.eliminado);
    if (listClients.length === 0) {
      listClients = ensureAllSqlClientsExist([]);
      clientes = listClients;
    }
    const cleanNorm = normalizeStr(val.replace(/^\[.*?\]\s*/, '').replace(/[\[\]]/g, '').trim());
    const valNorm = normalizeStr(val);
    
    const found = listClients.find(c => {
      const code = normalizeStr(c.codigoInterno || c.codigo || c.id);
      const nom = normalizeStr(c.nombre);
      return code === cleanNorm || nom === cleanNorm || code === valNorm || nom === valNorm;
    }) || listClients.find(c => {
      const code = normalizeStr(c.codigoInterno || c.codigo || c.id);
      const nom = normalizeStr(c.nombre);
      return code.includes(cleanNorm) || nom.includes(cleanNorm);
    });

    if (found) {
      const codeStr = found.codigoInterno || found.codigo || found.id || '';
      searchInput.value = `[${codeStr}] ${found.nombre}`;
      hiddenInput.value = found.id;
      if (typeof syncVendorFromSelectedClient === 'function') {
        syncVendorFromSelectedClient(prefix, found);
      }
      hiddenInput.dispatchEvent(new Event('change'));
    }
  };

  searchInput.addEventListener('input', () => {
    hiddenInput.value = ''; // Limpiar id si el usuario vuelve a escribir
    renderMatches();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      autoResolveClient();
      dropdown.classList.add('hidden');
    }
  });
  
  searchInput.addEventListener('blur', () => {
    setTimeout(autoResolveClient, 200);
  });

  // Mostrar opciones al hacer clic o al enfocar el campo
  searchInput.addEventListener('focus', () => {
    try { searchInput.select(); } catch(e) {}
    renderMatches();
  });

  searchInput.addEventListener('click', () => {
    renderMatches();
  });
  
  // Cerrar el dropdown al hacer click fuera
  document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !dropdown.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  });
}

function syncVendorFromSelectedClient(prefix, clientObj) {
  if (!clientObj) return;
  const vendSelect = document.getElementById(`${prefix}-vendedor`);
  if (!vendSelect) return;

  const assignedVendId = String(clientObj.vendedorId || '').trim();
  if (assignedVendId) {
    // Buscar opción exacta o coincidencia por nombre/ID
    const matchedOpt = Array.from(vendSelect.options).find(o =>
      o.value === assignedVendId || matchSellerIdOrName(o.value, assignedVendId)
    );
    if (matchedOpt) {
      vendSelect.value = matchedOpt.value;
      vendSelect.dispatchEvent(new Event('change'));
    }
    // Si el vendedor tiene sucursal asignada, sincronizar sucursal
    if (assignedVendId !== 'PUBLICO') {
      const vendObj = (vendedores || []).find(v => v.id === assignedVendId || matchSellerIdOrName(v.id, assignedVendId));
      const sucSelect = document.getElementById(`${prefix}-sucursal`);
      if (vendObj && vendObj.sucursalId && sucSelect && Array.from(sucSelect.options).some(o => o.value === vendObj.sucursalId)) {
        sucSelect.value = vendObj.sucursalId;
      }
    }
  }
}

// --- INICIALIZACIÓN ---
document.addEventListener('DOMContentLoaded', async () => {
  // Registrar manejadores de login e interfaz de inmediato para prevenir envíos tradicionales por defecto
  setupLoginHandler();
  setupUnlockAdminHandler();
  setupNavigation();
  setupPhysicalNoteForm();
  setupFinancialNoteForm();
  setupPresupuestosView();
  setupSucursalesView();
  setupUsuariosView();
  setupCatalogosView();
  setupReportesView();
  setupDashboardPeriodFilters();
  setupLotesPrintView();

  // Verificar sesión y mostrar pantalla de inmediato (sin congelar en peticiones lentas)
  checkLoginSession();
  refreshAllModuleDropdowns();

  // Sincronizar con la API en segundo plano sin demorar la interacción del usuario
  fetchAPIData();

  // Registrar Autocompletados de Clientes
  setupClientAutocomplete('nf');
  setupClientAutocomplete('nfi');
  populateProductDatalists();

  // Registrar Filtros de Búsqueda de Listas
  const filterNfCli = document.getElementById('filter-nf-cliente');
  const filterNfDate = document.getElementById('filter-nf-fecha');
  const btnClearNf = document.getElementById('btn-clear-nf-filters');
  if (filterNfCli) filterNfCli.addEventListener('input', () => renderNotasFisicasList());
  if (filterNfDate) filterNfDate.addEventListener('change', () => renderNotasFisicasList());
  if (btnClearNf) {
    btnClearNf.addEventListener('click', () => {
      filterNfCli.value = '';
      filterNfDate.value = '';
      renderNotasFisicasList();
    });
  }

  const filterNfiCli = document.getElementById('filter-nfi-cliente');
  const filterNfiDate = document.getElementById('filter-nfi-fecha');
  const btnClearNfi = document.getElementById('btn-clear-nfi-filters');
  if (filterNfiCli) filterNfiCli.addEventListener('input', () => renderNotasFinancierasList());
  if (filterNfiDate) filterNfiDate.addEventListener('change', () => renderNotasFinancierasList());
  if (btnClearNfi) {
    btnClearNfi.addEventListener('click', () => {
      filterNfiCli.value = '';
      filterNfiDate.value = '';
      renderNotasFinancierasList();
    });
  }

  // Botón rápido del Dashboard (Redirige según rol)
  document.getElementById('btn-quick-new-nota').addEventListener('click', () => {
    switchView('notas-fisicas');
    showSubView('notas-fisicas', 'form');
  });

  // Cerrar sesión
  document.getElementById('btn-logout').addEventListener('click', () => {
    logout();
  });
});

// --- SISTEMA DE LOGIN SEGURO Y NIP ---
function checkLoginSession() {
  const loginContainer = document.getElementById('login-container');
  const appContainer = document.getElementById('app-container');
  
  if (currentUser && !currentUser.bloqueado) {
    loginContainer.classList.add('hidden');
    appContainer.classList.remove('hidden');
    
    // Set user info in header
    document.getElementById('header-user-info').innerHTML = `
      <i class="fa-solid fa-circle-user"></i> Hola, <strong>${currentUser.nombre}</strong> (${currentUser.rol})
    `;
    
    applyRolePermissions();
    refreshCurrentView();
  } else {
    // Si la sesión de localStorage estaba bloqueada, forzar limpieza
    if (currentUser && currentUser.bloqueado) {
      logout();
      return;
    }
    
    loginContainer.classList.remove('hidden');
    appContainer.classList.add('hidden');
    populateLoginUserSelect();
  }
}

function populateLoginUserSelect() {
  const select = document.getElementById('login-email');
  if (!select) return;
  const prevVal = select.value;
  
  usuarios = ensureAllSqlUsersExist(usuarios);
  saveData('ca_usuarios', usuarios);

  select.innerHTML = '';
  if (usuarios && usuarios.length > 0) {
    usuarios.forEach(u => {
      const userVal = (u.email && String(u.email).trim() !== '') ? u.email.trim() : (u.id_usuario || u.id || u.nombre);
      const opt = document.createElement('option');
      opt.value = userVal;
      opt.textContent = `${u.nombre} (${u.rol || 'Usuario'}) - ${userVal}`;
      select.appendChild(opt);
    });
    if (prevVal && Array.from(select.options).some(o => o.value === prevVal)) {
      select.value = prevVal;
    }
  } else {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Ingrese NIP de acceso';
    select.appendChild(opt);
  }
}

function setupLoginHandler() {
  const form = document.getElementById('form-login');
  if (!form) return;
  
  form.onsubmit = async function(event) {
    event.preventDefault();
    
    const email = document.getElementById('login-email')?.value || '';
    const nipInput = document.getElementById('login-nip')?.value?.trim() || '';
    const errorMsg = document.getElementById('login-error-msg');
    
    if (!nipInput) {
      const msg = "Ingrese su NIP de acceso.";
      if (errorMsg) errorMsg.textContent = msg;
      alert(msg);
      return;
    }

    if (errorMsg) errorMsg.textContent = "Verificando NIP...";

    // 1. Intentar autenticación mediante API REST (con timeout rápido de 3.5 segundos)
    if (SQL_TUNNEL_BASE) {
      try {
        const loginCtrl = new AbortController();
        const loginTimer = setTimeout(() => loginCtrl.abort(), 3500);
        const response = await fetch(`${SQL_TUNNEL_BASE}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nip: nipInput, email: email }),
          signal: loginCtrl.signal
        });
        clearTimeout(loginTimer);

        const contentType = response.headers.get('content-type') || '';
        if (response.ok && contentType.includes('application/json')) {
          const data = await response.json();
          if (data.success !== false && (data.user || data.id)) {
            const user = data.user || data;
            currentUser = user;
            activeUserId = user.id || user.id_usuario;
            localStorage.setItem('ca_active_user_id', activeUserId);
            localStorage.setItem('ca_current_user', JSON.stringify(user));

            if (document.getElementById('login-nip')) {
              document.getElementById('login-nip').value = '';
            }
            if (errorMsg) errorMsg.textContent = '';

            checkLoginSession();
            switchView('dashboard');
            return;
          } else {
            const msg = data.message || "NIP incorrecto o usuario no registrado.";
            if (errorMsg) errorMsg.textContent = msg;
            alert(msg);
            return;
          }
        }
      } catch (err) {
        console.warn('API /api/login lenta o fuera de línea (procediendo con verificación inmediata):', err.message);
      }
    }

    // 2. Fallback a Verificación Local (Netlify / Modo Estático u Offline)
    usuarios = ensureAllSqlUsersExist(usuarios);

    const foundUser = usuarios.find(u => {
      const userNip = String(u.nip || '').trim();
      const isConsueloAlias = (u.id === 'U02' || u.id_usuario === 'U02') && (nipInput === '1145' || nipInput === '2526');
      const matchNip = (userNip === nipInput) || isConsueloAlias;
      if (!email || email.trim() === '') return matchNip;

      const userEmail = String(u.email || u.id_usuario || u.id || '').trim().toLowerCase();
      const searchEmail = email.trim().toLowerCase();
      const matchEmail = (userEmail === searchEmail || u.id === email || u.id_usuario === email);
      return matchNip && matchEmail;
    });

    let targetUser = foundUser;
    if (!targetUser) {
      const matchedByNip = usuarios.filter(u => String(u.nip || '').trim() === nipInput);
      if (matchedByNip.length === 1) {
        targetUser = matchedByNip[0];
      }
    }

    if (targetUser) {
      if (targetUser.bloqueado) {
        const msg = "Usuario bloqueado. Contacte al Administrador Universal.";
        if (errorMsg) errorMsg.textContent = msg;
        alert(msg);
        return;
      }

      currentUser = targetUser;
      activeUserId = targetUser.id || targetUser.id_usuario;
      localStorage.setItem('ca_active_user_id', activeUserId);
      localStorage.setItem('ca_current_user', JSON.stringify(targetUser));

      if (document.getElementById('login-nip')) {
        document.getElementById('login-nip').value = '';
      }
      if (errorMsg) errorMsg.textContent = '';

      checkLoginSession();
      switchView('dashboard');
    } else {
      const msg = "NIP incorrecto o usuario no registrado.";
      if (errorMsg) errorMsg.textContent = msg;
      alert(msg);
    }
  };
}

let generatedUnlockCode = null;

function setupUnlockAdminHandler() {
  const btnShow = document.getElementById('btn-show-unlock-admin');
  const btnBack = document.getElementById('btn-back-to-login');
  const btnSendCode = document.getElementById('btn-send-recovery-code');
  const formUnlock = document.getElementById('form-unlock-admin');
  const loginForm = document.getElementById('form-login');
  const loginUnlockWrapper = document.getElementById('login-unlock-wrapper');
  const unlockContainer = document.getElementById('unlock-admin-container');
  
  const stepEmail = document.getElementById('unlock-step-email');
  const stepCode = document.getElementById('unlock-step-code');
  
  const unlockCodeInput = document.getElementById('unlock-code');
  const errorMsg = document.getElementById('unlock-error-msg');
  const successMsg = document.getElementById('unlock-success-msg');

  btnShow.addEventListener('click', (e) => {
    e.preventDefault();
    loginForm.classList.add('hidden');
    loginUnlockWrapper.classList.add('hidden');
    unlockContainer.classList.remove('hidden');
    
    // Reset state
    stepEmail.classList.remove('hidden');
    stepCode.classList.add('hidden');
    unlockCodeInput.value = '';
    errorMsg.textContent = '';
    successMsg.textContent = '';
    generatedUnlockCode = null;
  });

  btnBack.addEventListener('click', (e) => {
    e.preventDefault();
    unlockContainer.classList.add('hidden');
    loginForm.classList.remove('hidden');
    loginUnlockWrapper.classList.remove('hidden');
  });

  btnSendCode.addEventListener('click', () => {
    // Generar código de 6 dígitos
    generatedUnlockCode = String(Math.floor(100000 + Math.random() * 900000));
    
    // Simular el correo
    showEmailToast(
      "admin@casaayala.com",
      "Código de Seguridad para Desbloqueo de Cuenta",
      `Estimado Administrador Universal,<br><br>Hemos recibido una solicitud para desbloquear tu cuenta de Casa Ayala.<br>Tu <strong>código de seguridad temporal</strong> es: <strong style="font-size:18px; color:#60a5fa; font-family:monospace;">${generatedUnlockCode}</strong>.<br><br>Introduce este código en el portal web para desbloquear tu cuenta.`
    );
    
    // Cambiar de paso
    stepEmail.classList.add('hidden');
    stepCode.classList.remove('hidden');
    unlockCodeInput.value = '';
    unlockCodeInput.focus();
    errorMsg.textContent = '';
  });

  formUnlock.addEventListener('submit', (e) => {
    e.preventDefault();
    const codeValue = unlockCodeInput.value.trim();
    
    if (!generatedUnlockCode || codeValue !== generatedUnlockCode) {
      errorMsg.textContent = "El código de seguridad ingresado es incorrecto.";
      return;
    }
    
    // Buscar administrador universal
    const adminIdx = usuarios.findIndex(u => u.email === 'admin@casaayala.com' || u.id === 'U01');
    if (adminIdx !== -1) {
      usuarios[adminIdx].bloqueado = false;
      usuarios[adminIdx].intentosFallidos = 0;
      // Mostrar éxito
      errorMsg.textContent = '';
      stepCode.classList.add('hidden');
      successMsg.innerHTML = `✓ Cuenta del Administrador Universal desbloqueada con éxito.<br>Tu NIP de acceso es: <strong style="font-family:monospace; font-size: 16px;">${usuarios[adminIdx].nip}</strong>.<br>Ya puedes regresar e iniciar sesión.`;
      
      populateLoginUserSelect(); // Refrescar menú
    } else {
      errorMsg.textContent = "Error: No se encontró el usuario Administrador Universal.";
    }
  });
}

function logout() {
  activeUserId = null;
  currentUser = null;
  try { localStorage.removeItem('ca_active_user_id'); } catch(e){}
  try { localStorage.removeItem('ca_current_user'); } catch(e){}
  try { sessionStorage.clear(); } catch(e){}
  
  const loginContainer = document.getElementById('login-container');
  const appContainer = document.getElementById('app-container');
  if (loginContainer) loginContainer.classList.remove('hidden');
  if (appContainer) appContainer.classList.add('hidden');
  
  // Forzar recarga o redirección limpia al login
  window.location.href = window.location.pathname;
}
window.logout = logout;

function generateRandomNIP() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// --- CONEXIÓN DE CORREO DESHABILITADA ---
function showEmailToast(email, subject, bodyHtml) {
  // Deshabilitado por instrucción del usuario
  return;
}

// --- SESIÓN Y PERMISOS POR ROLES ---
function applyRolePermissions() {
  if (!currentUser) return;
  const rol = currentUser.rol || 'Vendedor';
  const adminTipo = currentUser.adminTipo || "Ambos";
  const userSuc = sucursales.find(s => s.id === currentUser.sucursalId);
  const activaFinanciera = rol === 'Administrador' ? true : (userSuc ? !!userSuc.activaFinanciera : true);
  
  // 1. Mostrar/Ocultar controles de administración en formularios
  const formBudget = document.getElementById('form-budget-container');
  const formSucursal = document.getElementById('form-sucursal-card');
  const formUsuario = document.getElementById('form-usuario-card');
  
  if (rol === 'Administrador' || rol === 'Gerente') {
    if (formBudget) formBudget.classList.remove('hidden');
  } else {
    if (formBudget) formBudget.classList.add('hidden');
  }

  if (rol === 'Administrador') {
    if (formSucursal) formSucursal.classList.remove('hidden');
    if (formUsuario) formUsuario.classList.remove('hidden');
  } else {
    if (formSucursal) formSucursal.classList.add('hidden');
    if (formUsuario) formUsuario.classList.add('hidden');
  }

  // Formularios de alta y limpieza en Catálogos (solo Administrador y Gerente pueden crear/modificar catálogos)
  const canEditCatalogos = (rol === 'Administrador' || rol === 'Gerente');
  ['form-cat-cliente', 'form-cat-operador', 'form-cat-vendedor', 'form-cat-proveedor'].forEach(formId => {
    const f = document.getElementById(formId);
    const card = f ? f.closest('.card') : null;
    if (card) {
      if (canEditCatalogos) card.classList.remove('hidden');
      else card.classList.add('hidden');
    }
  });
  const btnClearCat = document.querySelector('#view-catalogos button[onclick*="clearCatalogosData"]');
  if (btnClearCat) {
    btnClearCat.style.display = canEditCatalogos ? 'inline-flex' : 'none';
  }

  // Botones de crear nota e imprimir lotes según rol
  const btnNewFisica = document.getElementById('btn-new-nota-fisica');
  const btnNewFinanciera = document.getElementById('btn-new-nota-financiera');
  const btnGoLotesReparto = document.getElementById('btn-go-lotes-reparto');
  const canCreateFisica = ['Administrador', 'Gerente', 'Contabilidad', 'Vendedor'].includes(rol);
  const canCreateFinanciera = ['Administrador', 'Gerente', 'Contabilidad', 'Vendedor'].includes(rol);
  const canPrintLotes = ['Administrador', 'Gerente', 'Contabilidad'].includes(rol);
  if (btnNewFisica) {
    if (canCreateFisica) btnNewFisica.classList.remove('hidden');
    else btnNewFisica.classList.add('hidden');
  }
  if (btnNewFinanciera) {
    if (canCreateFinanciera) btnNewFinanciera.classList.remove('hidden');
    else btnNewFinanciera.classList.add('hidden');
  }
  if (btnGoLotesReparto) {
    if (canPrintLotes) btnGoLotesReparto.classList.remove('hidden');
    else btnGoLotesReparto.classList.add('hidden');
  }

  // 2. Control de accesos de la barra de navegación según Rol y Obligaciones
  const roleAllowedViews = {
    'Administrador': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'presupuestos', 'sucursales', 'usuarios', 'catalogos', 'reportes', 'faltantes-picking'],
    'Gerente': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'presupuestos', 'catalogos', 'reportes', 'faltantes-picking'],
    'Almacen': ['dashboard', 'notas-fisicas', 'catalogos', 'faltantes-picking'],
    'Contabilidad': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'presupuestos', 'catalogos', 'reportes', 'faltantes-picking'],
    'Vendedor': ['dashboard', 'notas-fisicas', 'notas-financieras', 'presupuestos', 'catalogos']
  };
  const allowedSet = new Set(roleAllowedViews[rol] || roleAllowedViews['Vendedor']);

  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    const view = link.dataset.view;
    let allowed = allowedSet.has(view);

    if ((rol === 'Gerente' || rol === 'Vendedor') && !activaFinanciera) {
      if (view === 'notas-financieras' || view === 'presupuestos') allowed = false;
    }

    if (rol === 'Administrador') {
      if (adminTipo === 'Fisico') {
        if (view === 'notas-financieras' || view === 'presupuestos') allowed = false;
      } else if (adminTipo === 'Financiero') {
        if (view === 'notas-fisicas' || view === 'lotes') allowed = false;
      }
    }

    if (allowed) {
      link.parentElement.classList.remove('hidden');
    } else {
      link.parentElement.classList.add('hidden');
    }
  });
}

// --- NAVEGACIÓN SPA ---
function setupNavigation() {
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const view = link.dataset.view;
      switchView(view);
    });
  });
}

function switchView(viewName) {
  if (currentUser && viewName !== 'notas-detail') {
    const rol = currentUser.rol || 'Vendedor';
    const roleAllowedViews = {
      'Administrador': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'presupuestos', 'sucursales', 'usuarios', 'catalogos', 'reportes', 'faltantes-picking'],
      'Gerente': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'presupuestos', 'catalogos', 'reportes', 'faltantes-picking'],
      'Almacen': ['dashboard', 'notas-fisicas', 'catalogos', 'faltantes-picking'],
      'Contabilidad': ['dashboard', 'notas-fisicas', 'notas-financieras', 'lotes', 'catalogos', 'reportes', 'faltantes-picking'],
      'Vendedor': ['dashboard', 'notas-fisicas', 'notas-financieras', 'presupuestos', 'catalogos']
    };
    const allowedList = roleAllowedViews[rol] || roleAllowedViews['Vendedor'];
    if (!allowedList.includes(viewName)) {
      alert(`Acceso denegado: El módulo seleccionado no está disponible para el rol ${rol}.`);
      viewName = 'dashboard';
    } else if (rol === 'Gerente' || rol === 'Vendedor') {
      const userSuc = sucursales.find(s => s.id === currentUser.sucursalId);
      const activaFinanciera = userSuc ? !!userSuc.activaFinanciera : true;
      if (!activaFinanciera && (viewName === 'notas-financieras' || viewName === 'presupuestos')) {
        alert("Acceso denegado: Tu sucursal no tiene habilitado el módulo financiero.");
        viewName = 'dashboard';
      }
    }
  }

  currentView = viewName;
  
  // Ocultar todas las secciones
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
  
  // Mostrar la sección activa
  const targetSection = document.getElementById(`view-${viewName}`);
  if (targetSection) {
    targetSection.classList.remove('hidden');
  }

  // Al seleccionar Módulo de Notas Físicas o Financieras, mostrar la lista de notas (con botón "+ Crear Nota")
  if (viewName === 'notas-fisicas') {
    renderNotasFisicasList();
  } else if (viewName === 'notas-financieras') {
    renderNotasFinancierasList();
  }

  // Actualizar link activo en sidebar
  document.querySelectorAll('.nav-link').forEach(link => {
    if (link.dataset.view === viewName) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });

  // Cambiar título en header
  const titles = {
    'dashboard': 'Dashboard de Control',
    'notas-fisicas': 'Notas de Crédito Físicas (Logística)',
    'notas-financieras': 'Notas de Crédito Financieras',
    'lotes': 'Impresión de Lotes de Folios',
    'notas-detail': 'Detalle de Nota de Crédito',
    'presupuestos': 'Gestión de Presupuestos',
    'sucursales': 'Administración de Sucursales',
    'usuarios': 'Administración de Usuarios',
    'catalogos': 'Catálogos de Operación',
    'reportes': 'Generador de Reportes',
    'faltantes-picking': 'Faltantes en Pickings (Antes de Surtir)'
  };
  const viewTitleEl = document.getElementById('view-title');
  if (viewTitleEl) {
    viewTitleEl.textContent = titles[viewName] || 'Casa Ayala';
  }

  // Refrescar
  refreshCurrentView();
}

function showSubView(viewName, subviewName) {
  if (viewName === 'notas-fisicas') {
    document.getElementById('subview-notas-fisicas-list').classList.add('hidden');
    document.getElementById('subview-notas-fisicas-form').classList.add('hidden');
    const targetEl = document.getElementById(`subview-notas-fisicas-${subviewName}`);
    if (targetEl) targetEl.classList.remove('hidden');
  } else if (viewName === 'notas-financieras') {
    document.getElementById('subview-notas-financieras-list').classList.add('hidden');
    document.getElementById('subview-notas-financieras-form').classList.add('hidden');
    const targetEl = document.getElementById(`subview-notas-financieras-${subviewName}`);
    if (targetEl) targetEl.classList.remove('hidden');
  }
}

function refreshCurrentView() {
  if (!currentUser) return;
  switch (currentView) {
    case 'dashboard':
      initDashboard();
      break;
    case 'notas-fisicas':
      if (typeof refreshAllModuleDropdowns === 'function') refreshAllModuleDropdowns();
      renderNotasFisicasTableOnly();
      break;
    case 'notas-financieras':
      if (typeof refreshAllModuleDropdowns === 'function') refreshAllModuleDropdowns();
      renderNotasFinancierasTableOnly();
      break;
    case 'presupuestos':
      renderPresupuestosGrid();
      break;
    case 'sucursales':
      renderSucursalesTable();
      break;
    case 'usuarios':
      renderUsuariosTable();
      break;
    case 'catalogos':
      renderCatalogosTables();
      break;
    case 'reportes':
      if (typeof refreshAllModuleDropdowns === 'function') refreshAllModuleDropdowns();
      if (typeof generateReport === 'function') generateReport();
      if (typeof calculateAndRenderStatistics === 'function') calculateAndRenderStatistics();
      if (typeof renderCuadreSapReport === 'function') renderCuadreSapReport();
      break;
    case 'faltantes-picking':
      setupFaltantesPickingView();
      renderFaltantesPickingView();
      break;
  }
}

// --- 1. VIEW: DASHBOARD CON FILTROS DE TIEMPO Y ROL ---
function setupDashboardPeriodFilters() {
  const buttons = document.querySelectorAll('#dashboard-period-filters button');
  buttons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      buttons.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      dashboardPeriod = e.target.dataset.period;
      initDashboard();
    });
  });
}

// --- AYUDANTES DE COINCIDENCIA DE VENDEDOR Y CÁLCULO DINÁMICO DE PRESUPUESTO ---
function matchSellerIdOrName(idOrName1, idOrName2) {
  if (!idOrName1 || !idOrName2) return false;
  const s1 = String(idOrName1).trim();
  const s2 = String(idOrName2).trim();
  if (s1 === s2) return true;

  const norm1 = s1.toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "");
  const norm2 = s2.toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "");
  if (norm1 === norm2) return true;

  const u1 = usuarios.find(u => u.id === s1 || u.id_usuario === s1 || u.email === s1 || String(u.nombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "") === norm1);
  const u2 = usuarios.find(u => u.id === s2 || u.id_usuario === s2 || u.email === s2 || String(u.nombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "") === norm2);

  if (u1 && u2) {
    return u1.id === u2.id || u1.id_usuario === u2.id_usuario || u1.email === u2.email;
  }
  if (u1 && (u1.id === s2 || u1.id_usuario === s2 || u1.email === s2)) return true;
  if (u2 && (u2.id === s1 || u2.id_usuario === s1 || u2.email === s1)) return true;

  return false;
}

function getBudgetConsumedForSeller(vendId, mes) {
  const targetMes = mes || localMonthStr();
  return notas
    .filter(n => isNoteTipoMatch(n, 'Financiero'))
    .filter(n => {
      const st = getNotaDisplayState(n);
      if (st === 'Cancelada' || st === 'Borrador' || st === 'Pendiente' || st === 'Rechazada') return false;
      const isSellerMatch = isNoteVendorMatch(n, vendId);
      if (!isSellerMatch) return false;
      const notaMes = (n.fechaEmision || '').substring(0, 7);
      return notaMes === targetMes;
    })
    .reduce((sum, n) => sum + (parseFloat(n.total || n.importeDescuento) || 0), 0);
}

function initDashboard() {
  if (!currentUser) return;
  const hoyStr = localDateStr();
  const hoyDt = new Date(hoyStr + 'T00:00:00');
  const currentMes = hoyStr.substring(0, 7);
  
  // Filtrar notas según el rol del usuario logueado
  let notasFiltradas = [...notas];
  
  if (currentUser.rol === 'Vendedor') {
    notasFiltradas = notasFiltradas.filter(n => isNoteVendorMatch(n, currentUser.id) || isNoteVendorMatch(n, currentUser.nombre));
    document.getElementById('dash-vendedor-info').innerHTML = `
      <i class="fa-solid fa-user-tag"></i> Vendedor: <strong>${currentUser.nombre}</strong> (Tus Notas)
    `;
    const cardTitle = document.querySelector('#view-dashboard .card-title');
    if (cardTitle) {
      cardTitle.innerHTML = `
        <span>Mis Notas Recientes</span>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-primary btn-sm" onclick="switchView('notas-fisicas'); resetPhysicalForm(); showSubView('notas-fisicas', 'form');"><i class="fa-solid fa-plus"></i> Nota Física</button>
          <button class="btn btn-warning btn-sm" onclick="switchView('notas-financieras'); resetFinancialForm(); showSubView('notas-financieras', 'form');"><i class="fa-solid fa-plus"></i> Nota Financiera</button>
        </div>
      `;
    }
  } else {
    document.getElementById('dash-vendedor-info').innerHTML = '';
    if (currentUser.rol === 'Gerente' || currentUser.rol === 'Almacen') {
      notasFiltradas = notasFiltradas.filter(n => !n.sucursalId || n.sucursalId === currentUser.sucursalId);
    }
    if (currentUser.rol === 'Almacen') {
      notasFiltradas = notasFiltradas.filter(n => isNoteTipoMatch(n, 'Fisico'));
    }
  }

  // Filtrar por período de tiempo (Día, Semana, Mes)
  notasFiltradas = notasFiltradas.filter(n => {
    const fEmision = String(n.fechaEmision || '').substring(0, 10);
    if (!fEmision) return true;
    const notaDate = new Date(fEmision + 'T00:00:00');
    if (dashboardPeriod === 'dia') {
      return fEmision === hoyStr;
    } else if (dashboardPeriod === 'semana') {
      const diffTime = Math.abs(hoyDt - notaDate);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= 7;
    } else {
      return fEmision.startsWith(currentMes);
    }
  });

  // Totales (excluyendo canceladas de montos y conteos activos)
  const notasActivas = notasFiltradas.filter(n => getNotaDisplayState(n) !== 'Cancelada');
  document.getElementById('dash-total-notas').textContent = notasActivas.length;
  
  const notasFisicasActivas = notasActivas.filter(n => isNoteTipoMatch(n, 'Fisico'));
  const countFisicas = notasFisicasActivas.length;
  let totalFisicasMonto = 0;
  let totalFisicasSubtotal = 0;
  let totalFisicasIeps = 0;
  let totalFisicasIva = 0;

  notasFisicasActivas.forEach(n => {
    const nTotal = parseFloat(n.total) || 0;
    let nSub = parseFloat(n.subtotal) || 0;
    let nIva = n.iva !== undefined && n.iva !== null ? (parseFloat(n.iva) || 0) : null;
    let nIeps = n.ieps !== undefined && n.ieps !== null ? (parseFloat(n.ieps) || 0) : null;

    if ((nIva === null && nIeps === null) || (Array.isArray(n.productos) && n.productos.length > 0 && nIva === 0 && nIeps === 0 && Math.abs(nSub - nTotal) < 0.01)) {
      let calcSub = 0;
      let calcIva = 0;
      let calcIeps = 0;
      (n.productos || []).forEach(p => {
        if (!p) return;
        const subRow = (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);
        const hasIva = p.hasIva !== undefined ? !!p.hasIva : true;
        const hasIeps = p.hasIeps !== undefined ? !!p.hasIeps : false;
        calcSub += subRow;
        if (hasIva) calcIva += subRow * 0.16;
        if (hasIeps) calcIeps += subRow * 0.08;
      });
      if (nIva === null || (nIva === 0 && calcIva > 0)) nIva = calcIva;
      if (nIeps === null || (nIeps === 0 && calcIeps > 0)) nIeps = calcIeps;
      if (calcSub > 0 && (nSub <= 0 || Math.abs(nSub - nTotal) < 0.01)) nSub = calcSub;
    }

    nIva = nIva || 0;
    nIeps = nIeps || 0;
    if (nSub <= 0 || (Math.abs(nSub - nTotal) < 0.01 && (nIva > 0 || nIeps > 0))) {
      nSub = Math.max(0, nTotal - nIva - nIeps);
    }

    totalFisicasMonto += nTotal;
    totalFisicasSubtotal += nSub;
    totalFisicasIeps += nIeps;
    totalFisicasIva += nIva;
  });

  const elDashFisicas = document.getElementById('dash-total-fisicas');
  if (elDashFisicas) {
    elDashFisicas.innerHTML = `
      <div style="font-size: 13px; font-weight: 800; color: #0f172a; line-height: 1.25;">
        Importe: <span style="font-size: 17px; color: #0f172a;">${formatCurrency(totalFisicasSubtotal)}</span>
        <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 700;">(${countFisicas} ${countFisicas === 1 ? 'nota' : 'notas'})</span>
      </div>
      <div style="margin-top: 4px; padding-top: 4px; border-top: 1px dashed #cbd5e1; font-size: 12px; font-weight: 700; color: #334155; display: flex; flex-wrap: wrap; gap: 4px 12px; line-height: 1.35;">
        <span>IVA: <strong style="color:#0284c7;">${formatCurrency(totalFisicasIva)}</strong></span>
        <span>IEPS: <strong style="color:#b45309;">${formatCurrency(totalFisicasIeps)}</strong></span>
      </div>
      <div style="margin-top: 4px; padding-top: 4px; border-top: 1px solid #cbd5e1; font-size: 14px; font-weight: 800; color: var(--danger-color); line-height: 1.2;">
        Total Neto: <span style="font-size: 20px;">${formatCurrency(totalFisicasMonto)}</span>
      </div>
    `;
  }

  const totalFin = notasActivas
    .filter(n => isNoteTipoMatch(n, 'Financiero'))
    .reduce((sum, n) => sum + (parseFloat(n.total) || 0), 0);
  document.getElementById('dash-total-financieras').textContent = formatCurrency(totalFin);

  // Presupuesto disponible en Dashboard según el rol del usuario
  let pptoVal = 0;
  let pptoLabelText = '';

  if (currentUser.rol === 'Vendedor') {
    const vend = vendedores.find(v => matchSellerIdOrName(v.id, currentUser.id) || matchSellerIdOrName(v.nombre, currentUser.nombre));
    const targetVendId = vend ? vend.id : currentUser.id;
    
    let ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, targetVendId) && p.mes === currentMes);
    if (!ppto) {
      const sellerPptos = presupuestos.filter(p => matchSellerIdOrName(p.vendedorId, targetVendId));
      if (sellerPptos.length > 0) ppto = sellerPptos[sellerPptos.length - 1];
    }
    const firstName = (vend ? vend.nombre : currentUser.nombre).split(' ')[0];
    pptoLabelText = `Ppto. ${firstName} Disponible`;

    const limite = ppto ? (parseFloat(ppto.limite) || 0) : 0;
    const consumidoTotal = getBudgetConsumedForSeller(targetVendId, currentMes);
    pptoVal = Math.max(0, limite - consumidoTotal);
  } else {
    let targetVends = vendedores.filter(v => !v.eliminado);
    if (currentUser.rol === 'Gerente') {
      targetVends = targetVends.filter(v => v.sucursalId === currentUser.sucursalId);
    }
    pptoLabelText = `Ppto. Global Disponible`;
    
    pptoVal = targetVends.reduce((sum, v) => {
      let p = presupuestos.find(pr => matchSellerIdOrName(pr.vendedorId, v.id) && pr.mes === currentMes);
      if (!p) {
        const sellerPptos = presupuestos.filter(pr => matchSellerIdOrName(pr.vendedorId, v.id));
        if (sellerPptos.length > 0) p = sellerPptos[sellerPptos.length - 1];
      }
      const limite = p ? (parseFloat(p.limite) || 0) : 0;
      const consumidoTotal = getBudgetConsumedForSeller(v.id, currentMes);
      const disp = Math.max(0, limite - consumidoTotal);
      return sum + disp;
    }, 0);
  }

  const pptoLabel = document.querySelector('#view-dashboard .metric-card.danger .metric-label');
  if (pptoLabel) pptoLabel.textContent = pptoLabelText;

  const pptoValEl = document.getElementById('dash-presupuesto-restante');
  if (pptoValEl) pptoValEl.textContent = formatCurrency(pptoVal);

  // Tarjeta de Resumen de Avance Presupuestal Mensual Exclusiva para Vendedor en su Dashboard
  const cardSellerBudget = document.getElementById('card-vendedor-budget-detail');
  if (currentUser.rol === 'Vendedor') {
    const vend = vendedores.find(v => matchSellerIdOrName(v.id, currentUser.id) || matchSellerIdOrName(v.nombre, currentUser.nombre));
    const targetVendId = vend ? vend.id : currentUser.id;
    
    let ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, targetVendId) && p.mes === currentMes);
    if (!ppto) {
      const sellerPptos = presupuestos.filter(p => matchSellerIdOrName(p.vendedorId, targetVendId));
      if (sellerPptos.length > 0) ppto = sellerPptos[sellerPptos.length - 1];
    }

    if (cardSellerBudget) {
      cardSellerBudget.classList.remove('hidden');
      const limite = ppto ? (parseFloat(ppto.limite) || 0) : 0;
      const consumidoTotal = getBudgetConsumedForSeller(targetVendId, currentMes);
      const disponible = Math.max(0, limite - consumidoTotal);
      let pct = 0;
      if (limite > 0) {
        pct = (consumidoTotal / limite) * 100;
      } else if (consumidoTotal > 0) {
        pct = 100;
      }

      document.getElementById('dash-vendedor-limite').textContent = formatCurrency(limite);
      document.getElementById('dash-vendedor-consumido').textContent = formatCurrency(consumidoTotal);
      document.getElementById('dash-vendedor-disponible').textContent = formatCurrency(disponible);
      document.getElementById('dash-vendedor-porcentaje').textContent = pct.toFixed(1) + '%';

      const fillEl = document.getElementById('dash-vendedor-progress-fill');
      if (fillEl) {
        fillEl.style.width = Math.min(pct, 100) + '%';
        fillEl.className = 'budget-progress-fill';
        if (pct >= 90) fillEl.classList.add('danger');
        else if (pct >= 70) fillEl.classList.add('warning');
      }

      const badgeEl = document.getElementById('dash-vendedor-status-badge');
      if (badgeEl) {
        if (pct >= 100 && consumidoTotal > 0) {
          badgeEl.className = 'badge badge-cancelled';
          badgeEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Límite Excedido';
        } else if (pct >= 70) {
          badgeEl.className = 'badge badge-warning';
          badgeEl.innerHTML = '<i class="fa-solid fa-clock"></i> Alerta Presupuesto';
        } else {
          badgeEl.className = 'badge badge-signed';
          badgeEl.innerHTML = '<i class="fa-solid fa-check"></i> En Rango';
        }
      }
    }
  } else {
    if (cardSellerBudget) cardSellerBudget.classList.add('hidden');
  }

  // Tarjeta de Desglose de Avance Presupuestal por Vendedor para Administrador, Gerente y Contabilidad en Dashboard
  const cardAdminBudget = document.getElementById('card-admin-budget-breakdown');
  if (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente' || currentUser.rol === 'Contabilidad') {
    if (cardAdminBudget) {
      cardAdminBudget.classList.remove('hidden');
      const periodBadge = document.getElementById('dash-admin-budget-period-badge');
      if (periodBadge) periodBadge.innerHTML = `<i class="fa-solid fa-calendar-days"></i> Período: ${currentMes}`;

      let targetVends = vendedores.filter(v => !v.eliminado);
      if (currentUser.rol === 'Gerente') {
        targetVends = targetVends.filter(v => v.sucursalId === currentUser.sucursalId);
      }

      const tbodyAdminBudget = document.querySelector('#table-dash-admin-vendedores-budget tbody');
      if (tbodyAdminBudget) {
        tbodyAdminBudget.innerHTML = '';
        if (targetVends.length === 0) {
          tbodyAdminBudget.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:15px; color:var(--text-muted);">No hay vendedores registrados</td></tr>`;
        } else {
          targetVends.forEach(v => {
            const suc = sucursales.find(s => s.id === v.sucursalId);
            let ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, v.id) && p.mes === currentMes);
            if (!ppto) {
              const sellerPptos = presupuestos.filter(p => matchSellerIdOrName(p.vendedorId, v.id));
              if (sellerPptos.length > 0) ppto = sellerPptos[sellerPptos.length - 1];
            }

            const limite = ppto ? (parseFloat(ppto.limite) || 0) : 0;
            const consumidoTotal = getBudgetConsumedForSeller(v.id, currentMes);
            const disponible = Math.max(0, limite - consumidoTotal);
            let pct = 0;
            if (limite > 0) {
              pct = (consumidoTotal / limite) * 100;
            } else if (consumidoTotal > 0) {
              pct = 100;
            }

            let fillClass = '';
            if (pct >= 90) fillClass = 'danger';
            else if (pct >= 70) fillClass = 'warning';

            let statusBadge = '';
            if (pct >= 100 && (limite > 0 || consumidoTotal > 0)) {
              statusBadge = '<span class="badge badge-cancelled"><i class="fa-solid fa-triangle-exclamation"></i> Excedido</span>';
            } else if (pct >= 70) {
              statusBadge = '<span class="badge badge-warning"><i class="fa-solid fa-clock"></i> Alerta</span>';
            } else {
              statusBadge = '<span class="badge badge-signed"><i class="fa-solid fa-check"></i> En Rango</span>';
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
              <td><strong>${v.nombre}</strong></td>
              <td>${suc ? suc.nombre : 'N/A'}</td>
              <td>${formatCurrency(limite)}</td>
              <td style="color:#d97706; font-weight:600;">${formatCurrency(consumidoTotal)}</td>
              <td style="color:#16a34a; font-weight:600;">${formatCurrency(disponible)}</td>
              <td style="min-width:180px;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span style="min-width:42px; font-weight:600; font-size:12px;">${pct.toFixed(1)}%</span>
                  <div class="budget-progress-bar" style="flex:1; height:8px; border-radius:4px; background:#e2e8f0; overflow:hidden;">
                    <div class="budget-progress-fill ${fillClass}" style="width:${Math.min(pct, 100)}%; height:100%; transition:width 0.5s ease;"></div>
                  </div>
                </div>
              </td>
              <td>${statusBadge}</td>
            `;
            tbodyAdminBudget.appendChild(tr);
          });
        }
      }
    }
  } else {
    if (cardAdminBudget) cardAdminBudget.classList.add('hidden');
  }

  // Tabla recientes (incluye canceladas para visibilidad inmediata y botón Cancelar directo)
  const tbody = document.querySelector('#table-recent-notas tbody');
  tbody.innerHTML = '';
  
  const recientes = [...notasFiltradas]
    .sort((a, b) => (parseInt(b.folio) || 0) - (parseInt(a.folio) || 0) || String(b.fechaEmision || '').localeCompare(String(a.fechaEmision || '')))
    .slice(0, 8);
  
  if (recientes.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:15px; color:var(--text-muted);">No hay notas registradas para este filtro</td></tr>`;
  } else {
    const canCancel = currentUser && (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente');
    recientes.forEach(n => {
      const suc = sucursales.find(s => s.id === n.sucursalId);
      const cli = clientes.find(c => c.id === n.clienteId);
      const st = getNotaDisplayState(n);
      const isCancelled = st === 'Cancelada';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${n.folio}-${n.serie}</strong></td>
        <td>${isNoteTipoMatch(n, 'Fisico') ? '<i class="fa-solid fa-box text-muted"></i> Físico' : '<i class="fa-solid fa-coins text-warning"></i> Financiero'}</td>
        <td>${suc ? suc.nombre : 'N/A'}</td>
        <td>${cli ? cli.nombre : (n.clienteNombre || 'N/A')}</td>
        <td>${n.fechaEmision}</td>
        <td><strong style="${isCancelled ? 'text-decoration:line-through; color:#94a3b8;' : ''}">${formatCurrency(n.total)}</strong></td>
        <td><span class="badge badge-${st.toLowerCase()}">${st}</span></td>
        <td>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${n.id}')">Ver</button>
            ${canCancel && !isCancelled ? `<button class="btn btn-danger btn-sm" onclick="cancelarNota('${n.id}')" title="Cancelar Nota"><i class="fa-solid fa-ban"></i></button>` : ''}
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  // Renderizar las 3 Gráficas Interactivas de Pie (Inteligencia de Negocio)
  renderDashboardPieCharts(notasFiltradas);
}

// --- GRÁFICAS INTERACTIVAS DE PIE (INTELIGENCIA DE NEGOCIO EN DASHBOARD) ---
let instancePieFisicas = null;
let instancePieFinancieras = null;
let instancePieProductos = null;

const chartColorsPalette = [
  '#b45309', '#1e293b', '#0284c7', '#16a34a', '#eab308',
  '#dc2626', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'
];

function renderDashboardPieCharts(notasFiltradas) {
  if (typeof Chart === 'undefined') return;

  const activeNotas = notasFiltradas.filter(n => getNotaDisplayState(n) !== 'Cancelada');

  // A. Gráfica 1: Notas Físicas (Clientes / Vendedores)
  renderPieFisicasChart(activeNotas);

  // B. Gráfica 2: Notas Financieras (Clientes / Vendedores)
  renderPieFinancierasChart(activeNotas);

  // C. Gráfica 3: Productos Más Devueltos (%)
  renderPieProductosChart(activeNotas);
}

function renderPieFisicasChart(activeNotas) {
  const canvasEl = document.getElementById('graficaPieFisicas');
  if (!canvasEl) return;

  const mode = document.getElementById('dash-pie-fisicas-mode')?.value || 'clientes';
  const fisicas = activeNotas.filter(n => n.tipo === 'Fisico');

  const countsMap = {};
  let totalGlobal = 0;

  fisicas.forEach(n => {
    let key = '';
    let name = '';
    if (mode === 'vendedores') {
      const v = vendedores.find(ven => ven.id === n.vendedorId);
      key = n.vendedorId || 'desconocido';
      name = v ? v.nombre : 'Vendedor General';
    } else {
      const c = clientes.find(cli => cli.id === n.clienteId);
      key = n.clienteId || 'desconocido';
      name = c ? c.nombre : 'Cliente General';
    }
    const val = parseFloat(n.total) || 1;
    if (!countsMap[key]) countsMap[key] = { nombre: name, total: 0 };
    countsMap[key].total += val;
    totalGlobal += val;
  });

  let sortedItems = Object.values(countsMap).sort((a, b) => b.total - a.total).slice(0, 6);
  const isEmpty = sortedItems.length === 0;
  if (isEmpty) {
    sortedItems = [{ nombre: 'Sin registros en el período', total: 100 }];
    totalGlobal = 100;
  }

  const labels = sortedItems.map(item => item.nombre);
  const dataPercentages = sortedItems.map(item => Math.round((item.total / (totalGlobal || 1)) * 100));

  if (instancePieFisicas) instancePieFisicas.destroy();

  const ctx = canvasEl.getContext('2d');
  instancePieFisicas = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: dataPercentages,
        backgroundColor: isEmpty ? ['#cbd5e1'] : chartColorsPalette.slice(0, labels.length),
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'right', labels: { boxWidth: 12, font: { size: 10 } } },
        tooltip: {
          callbacks: {
            label: function (context) {
              return isEmpty ? ` Sin datos registrados` : ` ${context.label}: ${context.raw}% del total físico`;
            }
          }
        }
      }
    }
  });
}

function renderPieFinancierasChart(activeNotas) {
  const canvasEl = document.getElementById('graficaPieFinancieras');
  if (!canvasEl) return;

  const mode = document.getElementById('dash-pie-financieras-mode')?.value || 'clientes';
  const financieras = activeNotas.filter(n => isNoteTipoMatch(n, 'Financiero'));

  const countsMap = {};
  let totalGlobal = 0;

  financieras.forEach(n => {
    let key = '';
    let name = '';
    if (mode === 'vendedores') {
      const v = vendedores.find(ven => ven.id === n.vendedorId);
      key = n.vendedorId || 'desconocido';
      name = v ? v.nombre : 'Vendedor General';
    } else {
      const c = clientes.find(cli => cli.id === n.clienteId);
      key = n.clienteId || 'desconocido';
      name = c ? c.nombre : 'Cliente General';
    }
    const val = parseFloat(n.total) || 1;
    if (!countsMap[key]) countsMap[key] = { nombre: name, total: 0 };
    countsMap[key].total += val;
    totalGlobal += val;
  });

  let sortedItems = Object.values(countsMap).sort((a, b) => b.total - a.total).slice(0, 6);
  const isEmpty = sortedItems.length === 0;
  if (isEmpty) {
    sortedItems = [{ nombre: 'Sin registros en el período', total: 100 }];
    totalGlobal = 100;
  }

  const labels = sortedItems.map(item => item.nombre);
  const dataPercentages = sortedItems.map(item => Math.round((item.total / (totalGlobal || 1)) * 100));

  if (instancePieFinancieras) instancePieFinancieras.destroy();

  const ctx = canvasEl.getContext('2d');
  instancePieFinancieras = new Chart(ctx, {
    type: 'pie',
    data: {
      labels: labels,
      datasets: [{
        data: dataPercentages,
        backgroundColor: isEmpty ? ['#cbd5e1'] : chartColorsPalette.slice(2, 2 + labels.length),
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'right', labels: { boxWidth: 12, font: { size: 10 } } },
        tooltip: {
          callbacks: {
            label: function (context) {
              return isEmpty ? ` Sin datos registrados` : ` ${context.label}: ${context.raw}% del total financiero`;
            }
          }
        }
      }
    }
  });
}

function renderPieProductosChart(activeNotas) {
  const canvasEl = document.getElementById('graficaPieProductos');
  if (!canvasEl) return;

  const fisicas = activeNotas.filter(n => isNoteTipoMatch(n, 'Fisico'));
  const prodMap = {};
  let totalCant = 0;

  fisicas.forEach(n => {
    if (n.productos && n.productos.length > 0) {
      n.productos.forEach(p => {
        const name = p.descripcion || p.codigo || 'Producto Incidencia';
        const cant = parseFloat(p.cantidad) || 1;
        if (!prodMap[name]) prodMap[name] = { nombre: name, cantidad: 0 };
        prodMap[name].cantidad += cant;
        totalCant += cant;
      });
    }
  });

  let sortedProds = Object.values(prodMap).sort((a, b) => b.cantidad - a.cantidad).slice(0, 5);
  const isEmpty = sortedProds.length === 0;
  if (isEmpty) {
    sortedProds = [{ nombre: 'Sin devoluciones registradas', cantidad: 100 }];
    totalCant = 100;
  }

  const labels = sortedProds.map(item => item.nombre);
  const dataPercentages = sortedProds.map(item => parseFloat(((item.cantidad / (totalCant || 1)) * 100).toFixed(2)));

  if (instancePieProductos) instancePieProductos.destroy();

  const ctx = canvasEl.getContext('2d');
  instancePieProductos = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: dataPercentages,
        backgroundColor: isEmpty ? ['#cbd5e1'] : ['#dc2626', '#b45309', '#0284c7', '#16a34a', '#8b5cf6'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'right', labels: { boxWidth: 12, font: { size: 10 } } },
        tooltip: {
          callbacks: {
            label: function (context) {
              return isEmpty ? ` Sin datos registrados` : ` ${context.label}: ${context.raw}% de devoluciones`;
            }
          }
        }
      }
    }
  });
}

window.exportDashboardChartsAsImage = function() {
  const canvas1 = document.getElementById('graficaPieFisicas');
  const canvas2 = document.getElementById('graficaPieFinancieras');
  const canvas3 = document.getElementById('graficaPieProductos');

  if (!canvas1 || !canvas2 || !canvas3) {
    alert("No se encontraron las gráficas en pantalla.");
    return;
  }

  try {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = 1200;
    exportCanvas.height = 550;
    const ctx = exportCanvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1200, 550);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 1200, 12);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 22px Inter, sans-serif';
    ctx.fillText('CASA AYALA - Inteligencia de Negocio y Estadísticas', 40, 48);

    ctx.fillStyle = '#64748b';
    ctx.font = '13px Inter, sans-serif';
    const fechaStr = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    ctx.fillText(`Exportación de Gráficas de Dashboard | Fecha: ${fechaStr}`, 40, 72);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 14px Inter, sans-serif';
    
    ctx.fillText('1. Notas Físicas (%)', 50, 115);
    ctx.drawImage(canvas1, 40, 130, 360, 360);

    ctx.fillText('2. Notas Financieras (%)', 430, 115);
    ctx.drawImage(canvas2, 420, 130, 360, 360);

    ctx.fillText('3. Productos Más Devueltos (%)', 810, 115);
    ctx.drawImage(canvas3, 800, 130, 360, 360);

    const imageURI = exportCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `CasaAyala_Graficas_Dashboard_${new Date().toISOString().substring(0, 10)}.png`;
    link.href = imageURI;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.error("Error exportando gráfica:", err);
    alert("No se pudo generar la imagen de las gráficas.");
  }
};

// Listeners interactivos para cambiar la vista (Clientes / Vendedores)
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    const selFis = document.getElementById('dash-pie-fisicas-mode');
    if (selFis) {
      selFis.addEventListener('change', () => {
        initDashboard();
      });
    }
    const selFin = document.getElementById('dash-pie-financieras-mode');
    if (selFin) {
      selFin.addEventListener('change', () => {
        initDashboard();
      });
    }
  }, 500);
});

// --- 2. VIEW: NOTAS FÍSICAS ---
function renderNotasFisicasList() {
  if (!currentUser) return;
  showSubView('notas-fisicas', 'list');
  renderNotasFisicasTableOnly();
}

function renderNotasFisicasTableOnly() {
  if (!currentUser) return;
  const tbody = document.querySelector('#table-notas-fisicas tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  let notasFis = notas.filter(n => isNoteTipoMatch(n, 'Fisico'));

  if (currentUser.rol === 'Vendedor') {
    notasFis = notasFis.filter(n => isNoteVendorMatch(n, currentUser.id) || isNoteVendorMatch(n, currentUser.nombre));
  } else if (currentUser.rol === 'Gerente' || currentUser.rol === 'Almacen') {
    notasFis = notasFis.filter(n => !n.sucursalId || n.sucursalId === currentUser.sucursalId);
  }

  // Filtros de búsqueda (Cliente y Fecha)
  const searchCli = (document.getElementById('filter-nf-cliente')?.value || '').toLowerCase().trim();
  const searchFecha = document.getElementById('filter-nf-fecha')?.value || '';

  if (searchCli) {
    notasFis = notasFis.filter(n => {
      const cli = clientes.find(c => c.id === n.clienteId);
      const nom = cli ? `${cli.codigoInterno || ''} ${cli.nombre || ''}` : (n.clienteNombre || '');
      return nom.toLowerCase().includes(searchCli);
    });
  }
  if (searchFecha) {
    notasFis = notasFis.filter(n => String(n.fechaEmision || '').substring(0, 10) === searchFecha);
  }
  
  if (notasFis.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:15px; color:var(--text-muted);">No hay notas de crédito físicas registradas</td></tr>`;
    return;
  }

  const canCancel = currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente';

  notasFis.forEach(n => {
    const suc = sucursales.find(s => s.id === n.sucursalId);
    const cli = clientes.find(c => c.id === n.clienteId);
    const ope = operadores.find(o => o.id === n.operadorId);
    const st = getNotaDisplayState(n);
    const isCancelled = st === 'Cancelada';
    
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${n.folio}-${n.serie}</strong></td>
      <td>${suc ? suc.nombre : 'N/A'}</td>
      <td>${cli ? `[${cli.codigoInterno}] ${cli.nombre}` : (n.clienteNombre || 'N/A')}</td>
      <td>${n.factura}</td>
      <td>${ope ? ope.nombre : (n.operadorNombre || 'N/A')}</td>
      <td>${n.fechaAplicacion || n.fechaEmision}</td>
      <td><strong style="${isCancelled ? 'text-decoration:line-through; color:#94a3b8;' : ''}">${formatCurrency(n.total)}</strong></td>
      <td><span class="badge badge-${st.toLowerCase()}">${st}</span></td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${n.id}')"><i class="fa-solid fa-eye"></i> Ver</button>
          <button class="btn btn-primary btn-sm" onclick="printNotaFormat('${n.id}')"><i class="fa-solid fa-print"></i></button>
          ${canCancel && !isCancelled ? `<button class="btn btn-danger btn-sm" onclick="cancelarNota('${n.id}')" title="Cancelar Nota"><i class="fa-solid fa-ban"></i></button>` : ''}
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function setupPhysicalNoteForm() {
  document.getElementById('btn-new-nota-fisica').addEventListener('click', () => {
    resetPhysicalForm();
    showSubView('notas-fisicas', 'form');
  });

  document.getElementById('btn-cancel-nota-fisica').addEventListener('click', () => {
    if (currentUser.rol === 'Vendedor') {
      switchView('dashboard');
    } else {
      renderNotasFisicasList();
    }
  });

  // Carga de múltiples imágenes (click y arrastre / drag & drop) con compresión inteligente y auto-ajuste
  const uploadWrapper = document.getElementById('nf-upload-wrapper');
  const fotoInput = document.getElementById('nf-foto-input');

  function compressImageFileToDataURL(file, maxDim = 950, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
      reader.onload = function(evt) {
        const img = new Image();
        img.onerror = () => resolve(evt.target.result);
        img.onload = function() {
          let w = img.width || 800;
          let h = img.height || 600;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try {
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (e) {
            resolve(evt.target.result);
          }
        };
        img.src = evt.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  window.renderPhysicalNoteFotosPreview = function() {
    const previewContainer = document.getElementById('nf-preview-container');
    const previewGrid = document.getElementById('nf-preview-grid');
    const uploadPrompt = document.getElementById('nf-upload-prompt');
    const countBadge = document.getElementById('nf-fotos-count-badge');
    const legacyImg = document.getElementById('nf-foto-preview');

    if (!Array.isArray(window.currentFisicaFotos)) window.currentFisicaFotos = [];
    const total = window.currentFisicaFotos.length;

    if (legacyImg) {
      legacyImg.src = total > 0 ? window.currentFisicaFotos[0] : '';
    }

    if (total === 0) {
      if (previewContainer) previewContainer.classList.add('hidden');
      if (uploadPrompt) uploadPrompt.classList.remove('hidden');
      if (countBadge) {
        countBadge.classList.add('hidden');
        countBadge.textContent = '0 imágenes';
      }
      if (previewGrid) previewGrid.innerHTML = '';
      return;
    }

    if (previewContainer) previewContainer.classList.remove('hidden');
    if (uploadPrompt) uploadPrompt.classList.add('hidden');
    if (countBadge) {
      countBadge.classList.remove('hidden');
      countBadge.textContent = `${total} ${total === 1 ? 'imagen adjunta' : 'imágenes adjuntas'}`;
    }

    if (previewGrid) {
      // Ajustar columnas y altura automáticamente al espacio otorgado según el número de imágenes
      const cols = total === 1 ? '1fr' : (total === 2 ? 'repeat(2, 1fr)' : (total <= 4 ? 'repeat(auto-fit, minmax(150px, 1fr))' : 'repeat(auto-fit, minmax(125px, 1fr))'));
      const cardHeight = total === 1 ? '175px' : (total <= 4 ? '140px' : '120px');
      const imgHeight = total === 1 ? '135px' : (total <= 4 ? '102px' : '82px');
      previewGrid.style.gridTemplateColumns = cols;

      previewGrid.innerHTML = window.currentFisicaFotos.map((dataUrl, idx) => `
        <div class="nf-preview-card" style="height: ${cardHeight};">
          <button type="button" class="remove-image-btn" onclick="event.stopPropagation(); window.removePhysicalNoteFoto(${idx});" title="Quitar imagen ${idx + 1}">&times;</button>
          <img src="${dataUrl}" alt="Evidencia ${idx + 1}" style="height: ${imgHeight};" />
          <div class="nf-preview-card-label">Imagen / Factura ${idx + 1} de ${total}</div>
        </div>
      `).join('');
    }
  };

  window.removePhysicalNoteFoto = function(idx) {
    if (!Array.isArray(window.currentFisicaFotos)) return;
    window.currentFisicaFotos.splice(idx, 1);
    window.renderPhysicalNoteFotosPreview();
  };

  async function handleImageFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    if (!Array.isArray(window.currentFisicaFotos)) window.currentFisicaFotos = [];
    const files = Array.from(fileList);
    for (const file of files) {
      if (!file.type || !file.type.startsWith('image/')) {
        alert(`El archivo "${file.name}" no es una imagen válida (usa JPG, PNG o WebP).`);
        continue;
      }
      if (window.currentFisicaFotos.length >= 12) {
        alert('Se permite un máximo de 12 imágenes por nota de crédito física.');
        break;
      }
      try {
        const compressedDataUrl = await compressImageFileToDataURL(file, 950, 0.72);
        window.currentFisicaFotos.push(compressedDataUrl);
      } catch (e) {
        console.warn('Error procesando imagen:', e);
      }
    }
    fotoInput.value = '';
    window.renderPhysicalNoteFotosPreview();
  }
  
  uploadWrapper.addEventListener('click', (e) => {
    if (e.target.closest('#btn-nf-remove-img') || e.target.closest('.remove-image-btn')) {
      return;
    }
    fotoInput.click();
  });

  const btnAddMoreImgs = document.getElementById('btn-nf-add-more-imgs');
  if (btnAddMoreImgs) {
    btnAddMoreImgs.addEventListener('click', (e) => {
      e.stopPropagation();
      fotoInput.click();
    });
  }

  fotoInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleImageFiles(e.target.files);
    }
  });

  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    uploadWrapper.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
    }, false);
  });

  ['dragenter', 'dragover'].forEach(eventName => {
    uploadWrapper.addEventListener(eventName, () => {
      uploadWrapper.classList.add('highlight');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    uploadWrapper.addEventListener(eventName, () => {
      uploadWrapper.classList.remove('highlight');
    }, false);
  });

  uploadWrapper.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length > 0) {
      handleImageFiles(dt.files);
    }
  }, false);

  document.getElementById('btn-nf-remove-img').addEventListener('click', (e) => {
    e.stopPropagation();
    fotoInput.value = '';
    window.currentFisicaFotos = [];
    window.renderPhysicalNoteFotosPreview();
  });

  document.getElementById('btn-nf-add-row').addEventListener('click', () => {
    addPhysicalProductRow();
  });

  document.getElementById('btn-nf-draft').addEventListener('click', () => {
    submitPhysicalNote(true);
  });

  document.getElementById('form-nota-fisica').addEventListener('submit', (e) => {
    e.preventDefault();
    submitPhysicalNote(false);
  });
}

function resetPhysicalForm() {
  const form = document.getElementById('form-nota-fisica');
  form.reset();
  
  const hoy = localDateStr();
  document.getElementById('nf-fecha-emision').value = hoy;
  document.getElementById('nf-fecha-aplicacion').value = hoy;

  // Llenar selectores
  refreshAllModuleDropdowns();
  
  // Limpiar buscador autocomplete de clientes
  document.getElementById('nf-cliente-search').value = '';
  document.getElementById('nf-cliente').value = '';

  // Limpiar facturas adicionales
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById(`nf-factura-${i}`);
    if (el) el.value = '';
  }

  // Auto-seleccionar sucursal y vendedor de usuario logueado
  if (currentUser && currentUser.sucursalId) {
    document.getElementById('nf-sucursal').value = currentUser.sucursalId;
  }
  if (currentUser && currentUser.rol === 'Vendedor') {
    const myVend = vendedores.find(v => v.userId === currentUser.id || matchSellerIdOrName(v.id, currentUser.id) || matchSellerIdOrName(v.nombre, currentUser.nombre));
    if (myVend) {
      document.getElementById('nf-vendedor').value = myVend.id;
    }
  }

  document.getElementById('nf-foto-input').value = '';
  window.currentFisicaFotos = [];
  if (typeof window.renderPhysicalNoteFotosPreview === 'function') {
    window.renderPhysicalNoteFotosPreview();
  } else {
    document.getElementById('nf-foto-preview').src = '';
    document.getElementById('nf-preview-container').classList.add('hidden');
  }

  // Calcular siguiente Folio y Serie
  const nextFolio = getNextFolioNumber();
  const { folio, serie } = getFolioSeriesAndNumber(nextFolio);
  document.getElementById('nf-folio').value = `${folio} - ${serie}`;

  const tbody = document.querySelector('#table-nf-products tbody');
  tbody.innerHTML = '';
  currentFisicaProducts = [];
  addPhysicalProductRow();
  calculatePhysicalTotals();
}

function getDefaultBodega() {
  const sucursalSelect = document.getElementById('nf-sucursal');
  const selectedId = sucursalSelect && sucursalSelect.value ? sucursalSelect.value : (currentUser ? currentUser.sucursalId : null);
  const suc = sucursales.find(s => s.id === selectedId) || (currentUser ? sucursales.find(s => s.id === currentUser.sucursalId) : null);
  return suc ? (suc.nombre || suc.id || '') : '';
}

function addPhysicalProductRow(data = {}) {
  const defaultBodega = getDefaultBodega();
  const rowData = {
    codigo: data.codigo || '',
    cantidad: data.cantidad !== undefined ? data.cantidad : 1,
    pv: data.pv !== undefined && data.pv !== '' ? data.pv : '1',
    bodega: data.bodega !== undefined && data.bodega !== '' ? data.bodega : defaultBodega,
    descripcion: data.descripcion || '',
    causa: data.causa || '',
    unitario: data.unitario !== undefined ? data.unitario : 0,
    hasIva: data.hasIva !== undefined ? data.hasIva : true,
    hasIeps: data.hasIeps !== undefined ? data.hasIeps : false
  };

  const tbody = document.querySelector('#table-nf-products tbody');
  const index = currentFisicaProducts.length;
  currentFisicaProducts.push(rowData);

  const tr = document.createElement('tr');
  tr.id = `nf-row-${index}`;
  tr.innerHTML = `
    <td><input type="text" class="form-control nf-code-input" value="${rowData.codigo}" list="datalist-product-codes" oninput="onProductCodeChange(${index}, this.value)" required></td>
    <td><input type="number" class="form-control nf-cant-input" value="${rowData.cantidad}" min="0.01" step="any" oninput="updateFisicaProduct(${index}, 'cantidad', parseFloat(this.value) || 0); calculatePhysicalTotals();" onchange="updateFisicaProduct(${index}, 'cantidad', parseFloat(this.value) || 0); calculatePhysicalTotals();" required></td>
    <td><input type="text" class="form-control" value="${rowData.pv}" onchange="updateFisicaProduct(${index}, 'pv', this.value)"></td>
    <td><input type="text" class="form-control" value="${rowData.bodega}" onchange="updateFisicaProduct(${index}, 'bodega', this.value)" required></td>
    <td><input type="text" class="form-control nf-desc-input" value="${rowData.descripcion}" list="datalist-product-descs" oninput="onProductDescChange(${index}, this.value)" required></td>
    <td>
      <select class="form-control" onchange="updateFisicaProduct(${index}, 'causa', this.value)" required>
        <option value="">-- Causa --</option>
        <option value="Diferencia" ${rowData.causa === 'Diferencia' || rowData.causa === 'A' || rowData.causa === 'A) Diferencia en precio' ? 'selected' : ''}>A) Diferencia en precio</option>
        <option value="Cliente ausente" ${rowData.causa === 'Cliente ausente' || rowData.causa === 'B' || rowData.causa === 'B) Cliente ausente' ? 'selected' : ''}>B) Cliente ausente</option>
        <option value="Error Reparto" ${rowData.causa === 'Error Reparto' || rowData.causa === 'C' || rowData.causa === 'C) Error de chofer' ? 'selected' : ''}>C) Error de chofer</option>
        <option value="No se surtió" ${rowData.causa === 'No se surtió' || rowData.causa === 'D' || rowData.causa === 'D) No se surtió' ? 'selected' : ''}>D) No se surtió</option>
        <option value="Atrasado" ${rowData.causa === 'Atrasado' || rowData.causa === 'E' || rowData.causa === 'E) Envío atrasado' ? 'selected' : ''}>E) Envío atrasado</option>
        <option value="No pidieron" ${rowData.causa === 'No pidieron' || rowData.causa === 'F' || rowData.causa === 'F) Devolución: No pidieron' ? 'selected' : ''}>F) Devolución: No pidieron</option>
        <option value="Mal Estado" ${rowData.causa === 'Mal Estado' || rowData.causa === 'G' || rowData.causa === 'G) Devolución: Mal estado' ? 'selected' : ''}>G) Devolución: Mal estado</option>
        <option value="Error Varios" ${rowData.causa === 'Error Varios' || rowData.causa === 'H' || rowData.causa === 'H) Error Varios' ? 'selected' : ''}>H) Error Varios</option>
      </select>
    </td>
    <td><input type="number" class="form-control nf-unit-input" value="${rowData.unitario}" step="any" min="0" oninput="updateFisicaProduct(${index}, 'unitario', parseFloat(this.value) || 0); calculatePhysicalTotals();" onchange="updateFisicaProduct(${index}, 'unitario', parseFloat(this.value) || 0); calculatePhysicalTotals();" required></td>
    <td style="text-align: center;"><input type="checkbox" onchange="updateFisicaProductTax(${index}, 'hasIva', this.checked); calculatePhysicalTotals();" ${rowData.hasIva ? 'checked' : ''}></td>
    <td style="text-align: center;"><input type="checkbox" onchange="updateFisicaProductTax(${index}, 'hasIeps', this.checked); calculatePhysicalTotals();" ${rowData.hasIeps ? 'checked' : ''}></td>
    <td><input type="text" class="form-control nf-importe-row" value="${formatCurrency(rowData.cantidad * rowData.unitario)}" disabled readonly></td>
    <td><button type="button" class="btn btn-danger btn-sm" onclick="removePhysicalProductRow(${index})"><i class="fa-solid fa-trash"></i></button></td>
  `;
  tbody.appendChild(tr);
}

window.updateFisicaProduct = function(index, field, val) {
  if (currentFisicaProducts[index]) {
    currentFisicaProducts[index][field] = val;
  }
};

window.updateFisicaProductTax = function(index, field, val) {
  if (currentFisicaProducts[index]) {
    currentFisicaProducts[index][field] = val;
  }
};

window.removePhysicalProductRow = function(index) {
  if (currentFisicaProducts.filter(p => p !== null).length <= 1) {
    alert("Debe incluir al menos un producto en la Nota de Crédito.");
    return;
  }
  currentFisicaProducts[index] = null;
  document.getElementById(`nf-row-${index}`).remove();
  calculatePhysicalTotals();
};

function calculatePhysicalTotals() {
  let subtotalGeneral = 0;
  let totalIva = 0;
  let totalIeps = 0;

  currentFisicaProducts.forEach((p, idx) => {
    if (p) {
      const subtotalRow = p.cantidad * p.unitario;
      const ivaRow = p.hasIva ? subtotalRow * 0.16 : 0;
      const iepsRow = p.hasIeps ? subtotalRow * 0.08 : 0;
      const importeRow = subtotalRow + ivaRow + iepsRow;

      subtotalGeneral += subtotalRow;
      totalIva += ivaRow;
      totalIeps += iepsRow;
      
      const row = document.getElementById(`nf-row-${idx}`);
      if (row) {
        row.querySelector('.nf-importe-row').value = formatCurrency(importeRow);
      }
    }
  });

  const totalGeneral = subtotalGeneral + totalIva + totalIeps;

  const subLabel = document.getElementById('nf-subtotal-val');
  const ivaLabel = document.getElementById('nf-iva-val');
  const iepsLabel = document.getElementById('nf-ieps-val');

  if (subLabel) subLabel.textContent = subtotalGeneral.toFixed(2);
  if (ivaLabel) ivaLabel.textContent = totalIva.toFixed(2);
  if (iepsLabel) iepsLabel.textContent = totalIeps.toFixed(2);
  
  document.getElementById('nf-total-label').textContent = totalGeneral.toFixed(2);
}

// Autocompletado de productos
window.onProductCodeChange = function(index, codeVal) {
  updateFisicaProduct(index, 'codigo', codeVal);
  let history = JSON.parse(localStorage.getItem('ca_historial_productos')) || [
    { codigo: "P001", descripcion: "Caja de Detergente Líquido 10L", unitario: 250.00 },
    { codigo: "P004", descripcion: "Paquete de Suavizante Floral", unitario: 120.00 }
  ];
  const matched = history.find(h => h.codigo === codeVal);
  if (matched) {
    const row = document.getElementById(`nf-row-${index}`);
    if (row) {
      const descInput = row.querySelector('.nf-desc-input');
      const unitInput = row.querySelector('.nf-unit-input');
      if (descInput) {
        descInput.value = matched.descripcion;
        updateFisicaProduct(index, 'descripcion', matched.descripcion);
      }
      if (unitInput && matched.unitario) {
        unitInput.value = matched.unitario;
        updateFisicaProduct(index, 'unitario', matched.unitario);
      }
      calculatePhysicalTotals();
    }
  }
};

window.onProductDescChange = function(index, descVal) {
  updateFisicaProduct(index, 'descripcion', descVal);
  let history = JSON.parse(localStorage.getItem('ca_historial_productos')) || [
    { codigo: "P001", descripcion: "Caja de Detergente Líquido 10L", unitario: 250.00 },
    { codigo: "P004", descripcion: "Paquete de Suavizante Floral", unitario: 120.00 }
  ];
  const matched = history.find(h => h.descripcion === descVal);
  if (matched) {
    const row = document.getElementById(`nf-row-${index}`);
    if (row) {
      const codeInput = row.querySelector('.nf-code-input');
      const unitInput = row.querySelector('.nf-unit-input');
      if (codeInput) {
        codeInput.value = matched.codigo;
        updateFisicaProduct(index, 'codigo', matched.codigo);
      }
      if (unitInput && matched.unitario) {
        unitInput.value = matched.unitario;
        updateFisicaProduct(index, 'unitario', matched.unitario);
      }
      calculatePhysicalTotals();
    }
  }
};

function populateProductDatalists() {
  let history = JSON.parse(localStorage.getItem('ca_historial_productos')) || [
    { codigo: "P001", descripcion: "Caja de Detergente Líquido 10L", unitario: 250.00 },
    { codigo: "P004", descripcion: "Paquete de Suavizante Floral", unitario: 120.00 }
  ];
  
  let dlCodes = document.getElementById('datalist-product-codes');
  let dlDescs = document.getElementById('datalist-product-descs');
  if (!dlCodes) {
    dlCodes = document.createElement('datalist');
    dlCodes.id = 'datalist-product-codes';
    document.body.appendChild(dlCodes);
  }
  if (!dlDescs) {
    dlDescs = document.createElement('datalist');
    dlDescs.id = 'datalist-product-descs';
    document.body.appendChild(dlDescs);
  }
  
  dlCodes.innerHTML = history.map(p => `<option value="${p.codigo}">${p.descripcion}</option>`).join('');
  dlDescs.innerHTML = history.map(p => `<option value="${p.descripcion}">${p.codigo}</option>`).join('');
}

function saveProductsToHistory(validProducts) {
  let history = JSON.parse(localStorage.getItem('ca_historial_productos')) || [
    { codigo: "P001", descripcion: "Caja de Detergente Líquido 10L", unitario: 250.00 },
    { codigo: "P004", descripcion: "Paquete de Suavizante Floral", unitario: 120.00 }
  ];
  validProducts.forEach(p => {
    const idx = history.findIndex(h => h.codigo === p.codigo);
    if (idx !== -1) {
      if (p.descripcion) history[idx].descripcion = p.descripcion;
      if (p.unitario !== undefined) history[idx].unitario = p.unitario;
    } else if (p.codigo && p.descripcion) {
      history.push({ codigo: p.codigo, descripcion: p.descripcion, unitario: p.unitario });
    }
  });
  localStorage.setItem('ca_historial_productos', JSON.stringify(history));
  populateProductDatalists();
}

let _isSubmittingNota = false;

async function submitPhysicalNote(isDraft) {
  if (_isSubmittingNota) return;
  const validProducts = currentFisicaProducts.filter(p => p !== null);
  if (validProducts.length === 0) {
    alert("Debe registrar al menos un producto.");
    return;
  }

  const sucursalId = document.getElementById('nf-sucursal').value;
  let clienteId = document.getElementById('nf-cliente').value;
  const searchVal = document.getElementById('nf-cliente-search').value.trim();

  if (!clienteId && searchVal) {
    const clean = searchVal.replace(/^\[.*?\]\s*/, '').replace(/[\[\]]/g, '').trim().toLowerCase();
    const listClients = (clientes || []).filter(c => c && !c.eliminado);
    const found = listClients.find(c => {
      const code = String(c.codigoInterno || c.codigo || c.id || '').toLowerCase();
      const nom = String(c.nombre || '').toLowerCase();
      return code === clean || nom === clean || code === searchVal.toLowerCase() || nom === searchVal.toLowerCase();
    }) || listClients.find(c => {
      const code = String(c.codigoInterno || c.codigo || c.id || '').toLowerCase();
      const nom = String(c.nombre || '').toLowerCase();
      return code.includes(clean) || nom.includes(clean);
    });

    if (found) {
      clienteId = found.id;
      document.getElementById('nf-cliente').value = found.id;
      const codeStr = found.codigoInterno || found.codigo || found.id || '';
      document.getElementById('nf-cliente-search').value = `[${codeStr}] ${found.nombre}`;
    }
  }

  if (!isDraft && !clienteId) {
    alert("Debe seleccionar un cliente válido del buscador de autocompletado.");
    document.getElementById('nf-cliente-search').focus();
    return;
  }
  const vendedorId = document.getElementById('nf-vendedor').value;
  const operadorId = document.getElementById('nf-operador').value;
  
  // Capturar hasta 5 facturas
  const facturas = [];
  for (let i = 1; i <= 5; i++) {
    const val = document.getElementById(`nf-factura-${i}`).value.trim();
    if (val) facturas.push(val);
  }
  if (!isDraft && facturas.length === 0) {
    alert("Debe ingresar al menos una factura (últimos 4 dígitos).");
    return;
  }
  const factura = facturas.join(', ');

  const fechaEmision = document.getElementById('nf-fecha-emision').value;
  const fechaAplicacion = document.getElementById('nf-fecha-aplicacion').value;
  const claveInterna = document.getElementById('nf-clave-interna').value;
  const documentoFiscal = ''; // No longer needed
  const observaciones = document.getElementById('nf-observaciones').value;
  
  const causaRad = document.querySelector('input[name="nf-razon"]:checked');
  if (!isDraft && !causaRad) {
    alert("Debe seleccionar la razón de la nota de crédito.");
    return;
  }
  const causaMarcar = causaRad ? causaRad.value : '';
  const incidenciaFotos = Array.isArray(window.currentFisicaFotos) && window.currentFisicaFotos.length > 0
    ? [...window.currentFisicaFotos]
    : (() => {
        const imgPreview = document.getElementById('nf-foto-preview');
        return (imgPreview && imgPreview.src && imgPreview.src.startsWith('data:')) ? [imgPreview.src] : [];
      })();
  const incidenciaFoto = incidenciaFotos[0] || null;

  const subtotalVal = parseFloat(document.getElementById('nf-subtotal-val').textContent) || 0;
  const ivaVal = parseFloat(document.getElementById('nf-iva-val').textContent) || 0;
  const iepsVal = parseFloat(document.getElementById('nf-ieps-val').textContent) || 0;
  const totalGeneralVal = parseFloat(document.getElementById('nf-total-label').textContent) || 0;

  if (!isDraft) {
    saveProductsToHistory(validProducts);
  }

  // Folio y Serie Automático
  const nextFolio = getNextFolioNumber();
  const { folio, serie } = getFolioSeriesAndNumber(nextFolio);
  localStorage.setItem('ca_ultimo_folio', folio);

  const nuevaNota = {
    id: "N" + folio,
    uid: 'uid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    folio: folio,
    serie: serie,
    tipo: "Fisico",
    sucursalId,
    clienteId,
    vendedorId,
    operadorId,
    factura,
    facturas,
    fechaEmision,
    fechaAplicacion,
    claveInterna,
    documentoFiscal,
    causaMarcar,
    observaciones,
    productos: validProducts,
    subtotal: subtotalVal,
    iva: ivaVal,
    ieps: iepsVal,
    total: totalGeneralVal,
    incidenciaFoto,
    incidenciaFotos,
    firmas: {
      elaboro: currentUser.id,
      almacen: null,
      autorizo: (currentUser.rol === 'Gerente' || currentUser.rol === 'Administrador') ? currentUser.id : null,
      cliente: null
    },
    estado_autorizacion: isDraft ? 'Borrador' : 'Autorizada',
    estado_operacion: 'Activa',
    esNueva: true
  };

  _isSubmittingNota = true;
  try {
    notas.push(nuevaNota);
    saveData('ca_notas', notas);
    try {
      await pushToSQLServer('notas', nuevaNota);
    } catch(e) {
      console.warn('[submitPhysicalNote] Error SQL:', e);
    }
    await fetchAPIData();

    alert(isDraft ? "Borrador guardado." : "Nota de crédito física emitida.");
    resetPhysicalForm();
    renderNotasFisicasList();
  } finally {
    _isSubmittingNota = false;
  }
}

// --- 3. VIEW: NOTAS FINANCIERAS CON DESCUENTOS EN CASCADA ---
function renderNotasFinancierasList() {
  if (!currentUser) return;
  showSubView('notas-financieras', 'list');
  renderNotasFinancierasTableOnly();
}

function renderNotasFinancierasTableOnly() {
  if (!currentUser) return;
  const tbody = document.querySelector('#table-notas-financieras tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  let notasFin = notas.filter(n => isNoteTipoMatch(n, 'Financiero'));

  if (currentUser.rol === 'Vendedor') {
    notasFin = notasFin.filter(n => isNoteVendorMatch(n, currentUser.id) || isNoteVendorMatch(n, currentUser.nombre));
  } else if (currentUser.rol === 'Gerente') {
    notasFin = notasFin.filter(n => !n.sucursalId || n.sucursalId === currentUser.sucursalId);
  }

  // Filtros de búsqueda (Cliente y Fecha)
  const searchCli = (document.getElementById('filter-nfi-cliente')?.value || '').toLowerCase().trim();
  const searchFecha = document.getElementById('filter-nfi-fecha')?.value || '';

  if (searchCli) {
    notasFin = notasFin.filter(n => {
      const cli = clientes.find(c => c.id === n.clienteId);
      const nom = cli ? `${cli.codigoInterno || ''} ${cli.nombre || ''}` : (n.clienteNombre || '');
      return nom.toLowerCase().includes(searchCli);
    });
  }
  if (searchFecha) {
    notasFin = notasFin.filter(n => String(n.fechaEmision || '').substring(0, 10) === searchFecha);
  }
  
  if (notasFin.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:15px; color:var(--text-muted);">No hay notas de crédito financieras registradas</td></tr>`;
    return;
  }

  const canCancel = currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente';

  notasFin.forEach(n => {
    const suc = sucursales.find(s => s.id === n.sucursalId);
    const cli = clientes.find(c => c.id === n.clienteId);
    const st = getNotaDisplayState(n);
    const isCancelled = st === 'Cancelada';
    
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${n.folio}-${n.serie}</strong></td>
      <td>${suc ? suc.nombre : 'N/A'}</td>
      <td>${cli ? `[${cli.codigoInterno}] ${cli.nombre}` : (n.clienteNombre || 'N/A')}</td>
      <td>${n.proveedor || 'N/A'}</td>
      <td>${n.factura}</td>
      <td>${n.descuentosEscalonados ? n.descuentosEscalonados.join('% + ') + '%' : 'N/A'}</td>
      <td>${formatCurrency(n.subtotal)}</td>
      <td><strong style="${isCancelled ? 'text-decoration:line-through; color:#94a3b8;' : ''}">${formatCurrency(n.total)}</strong></td>
      <td><span class="badge badge-${st.toLowerCase()}">${st}</span></td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${n.id}')"><i class="fa-solid fa-eye"></i> Ver</button>
          <button class="btn btn-primary btn-sm" onclick="printNotaFormat('${n.id}')"><i class="fa-solid fa-print"></i></button>
          ${canCancel && !isCancelled ? `<button class="btn btn-danger btn-sm" onclick="cancelarNota('${n.id}')" title="Cancelar Nota"><i class="fa-solid fa-ban"></i></button>` : ''}
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function setupFinancialNoteForm() {
  document.getElementById('btn-new-nota-financiera').addEventListener('click', () => {
    resetFinancialForm();
    showSubView('notas-financieras', 'form');
  });

  document.getElementById('btn-cancel-nota-financiera').addEventListener('click', () => {
    if (currentUser.rol === 'Vendedor') {
      switchView('dashboard');
    } else {
      renderNotasFinancierasList();
    }
  });

  const subtotalInput = document.getElementById('nfi-subtotal');
  const d1 = document.getElementById('nfi-desc1');
  const d2 = document.getElementById('nfi-desc2');
  const d3 = document.getElementById('nfi-desc3');

  [d1, d2, d3].forEach(input => {
    input.addEventListener('input', () => {
      calculateFinancialTotals();
    });
  });

  // Escuchar inputs de facturas para recalcular subtotal
  for (let i = 1; i <= 5; i++) {
    document.getElementById(`nfi-factura-num-${i}`).addEventListener('input', updateFinancialSubtotalFromInvoices);
    document.getElementById(`nfi-factura-monto-${i}`).addEventListener('input', updateFinancialSubtotalFromInvoices);
  }

  // Cambio de proveedor autocompleta descuentos y filtra clientes de cajón
  document.getElementById('nfi-proveedor').addEventListener('change', (e) => {
    const provId = e.target.value;
    const p = proveedores.find(pr => pr.id === provId);
    
    // Si ya hay un cliente seleccionado, validar si pertenece a la lista exclusiva del nuevo proveedor
    const selectedClientId = document.getElementById('nfi-cliente').value;
    if (selectedClientId && p && p.tipoPromo !== 'promocion_abierta') {
      if (!(p.clientesCajon || []).includes(selectedClientId)) {
        alert("Atención: El cliente previamente seleccionado no pertenece a la lista exclusiva de este proveedor.");
      }
    }
    
    if (p) {
      document.getElementById('nfi-desc1').value = p.desc1;
      document.getElementById('nfi-desc2').value = p.desc2;
      document.getElementById('nfi-desc3').value = p.desc3;
    } else {
      document.getElementById('nfi-desc1').value = 0;
      document.getElementById('nfi-desc2').value = 0;
      document.getElementById('nfi-desc3').value = 0;
    }
    
    calculateFinancialTotals();
  });

  document.getElementById('nfi-cliente').addEventListener('change', () => {
    validateFinancialBudgetAndClient();
  });
  
  document.getElementById('nfi-vendedor').addEventListener('change', () => {
    updateBudgetInfoForm();
    validateFinancialBudgetAndClient();
  });

  document.getElementById('nfi-sucursal').addEventListener('change', () => {
    updateBudgetInfoForm();
    validateFinancialBudgetAndClient();
  });



  document.getElementById('btn-nfi-draft').addEventListener('click', () => {
    submitFinancialNote(true);
  });

  document.getElementById('form-nota-financiera').addEventListener('submit', (e) => {
    e.preventDefault();
    submitFinancialNote(false);
  });
}

function updateFinancialSubtotalFromInvoices() {
  let subtotal = 0;
  for (let i = 1; i <= 5; i++) {
    const num = document.getElementById(`nfi-factura-num-${i}`).value.trim();
    const montoInput = document.getElementById(`nfi-factura-monto-${i}`);
    
    if (num) {
      montoInput.setAttribute('required', 'true');
      const monto = parseFloat(montoInput.value) || 0;
      subtotal += monto;
    } else {
      montoInput.removeAttribute('required');
    }
  }
  document.getElementById('nfi-subtotal').value = subtotal.toFixed(2);
  calculateFinancialTotals();
}

function resetFinancialForm() {
  const form = document.getElementById('form-nota-financiera');
  form.reset();
  tempFinancialAuthorized = false;
  document.getElementById('nfi-auth-status-msg').textContent = '';

  const hoy = localDateStr();
  document.getElementById('nfi-fecha-emision').value = hoy;
  document.getElementById('nfi-fecha-aplicacion').value = hoy;

  // Llenar selectores
  refreshAllModuleDropdowns();

  // Limpiar facturas adicionales
  for (let i = 1; i <= 5; i++) {
    document.getElementById(`nfi-factura-num-${i}`).value = '';
    document.getElementById(`nfi-factura-monto-${i}`).value = '';
    document.getElementById(`nfi-factura-monto-${i}`).removeAttribute('required');
  }

  // Limpiar buscador autocomplete de clientes
  document.getElementById('nfi-cliente-search').value = '';
  document.getElementById('nfi-cliente').value = '';
  document.getElementById('nfi-cliente-autocomplete-list').innerHTML = '';
  document.getElementById('nfi-cliente-autocomplete-list').classList.add('hidden');
  document.getElementById('nfi-cliente-right-msg').textContent = '';

  if (currentUser && currentUser.sucursalId) {
    document.getElementById('nfi-sucursal').value = currentUser.sucursalId;
  }
  if (currentUser && currentUser.rol === 'Vendedor') {
    const myVend = vendedores.find(v => v.userId === currentUser.id || matchSellerIdOrName(v.id, currentUser.id) || matchSellerIdOrName(v.nombre, currentUser.nombre));
    if (myVend) {
      document.getElementById('nfi-vendedor').value = myVend.id;
    }
  }

  // Calcular siguiente Folio y Serie
  const nextFolio = getNextFolioNumber();
  const { folio, serie } = getFolioSeriesAndNumber(nextFolio);
  document.getElementById('nfi-folio').value = `${folio} - ${serie}`;

  updateBudgetInfoForm();
  calculateFinancialTotals();
}

function updateBudgetInfoForm() {
  const vendId = document.getElementById('nfi-vendedor').value;
  const mes = localMonthStr();
  
  const ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, vendId) && p.mes === mes);
  if (ppto) {
    const consumidoTotal = getBudgetConsumedForSeller(vendId, mes);
    const disp = Math.max(0, (parseFloat(ppto.limite) || 0) - consumidoTotal);
    document.getElementById('nfi-budget-total').textContent = formatCurrency(ppto.limite);
    document.getElementById('nfi-budget-used').textContent = formatCurrency(consumidoTotal);
    document.getElementById('nfi-budget-left').textContent = formatCurrency(disp);
  } else {
    document.getElementById('nfi-budget-total').textContent = '$0.00';
    document.getElementById('nfi-budget-used').textContent = '$0.00';
    document.getElementById('nfi-budget-left').textContent = '$0.00';
  }
}

function calculateFinancialTotals() {
  const subtotal = parseFloat(document.getElementById('nfi-subtotal').value) || 0;
  const desc1 = parseFloat(document.getElementById('nfi-desc1').value) || 0;
  const desc2 = parseFloat(document.getElementById('nfi-desc2').value) || 0;
  const desc3 = parseFloat(document.getElementById('nfi-desc3').value) || 0;

  // Descuento en cascada sucesivo (Correction 3)
  const step1 = subtotal * (1 - desc1/100);
  const step2 = step1 * (1 - desc2/100);
  const step3 = step2 * (1 - desc3/100);
  
  const remanente = step3;
  const descAmount = subtotal - remanente;

  const remLabel = document.getElementById('nfi-remanente-label');
  if (remLabel) remLabel.textContent = remanente.toFixed(2);
  
  // El total de la Nota de Crédito Financiera es el descuento aplicado
  document.getElementById('nfi-total-label').textContent = descAmount.toFixed(2);

  // Renderizar desglose en cascada interactivo
  const breakdownDiv = document.getElementById('nfi-calculation-breakdown');
  if (breakdownDiv) {
    breakdownDiv.innerHTML = `
      <strong>Desglose de Descuentos Sucesivos ("Cascada"):</strong><br>
      • Suerte Principal: <strong>${formatCurrency(subtotal)}</strong><br>
      • Remanente tras Descto 1 (${desc1}%): <strong>${formatCurrency(step1)}</strong> (Ahorro: -${formatCurrency(subtotal * desc1/100)})<br>
      • Remanente tras Descto 2 (${desc2}%): <strong>${formatCurrency(step2)}</strong> (Ahorro: -${formatCurrency(step1 * desc2/100)})<br>
      • Remanente Final tras Descto 3 (${desc3}%): <strong>${formatCurrency(step3)}</strong> (Ahorro: -${formatCurrency(step2 * desc3/100)})<br>
      Descuento Neto Total (Valor de la Nota): <strong style="color:var(--danger-color);">${formatCurrency(descAmount)} (${((descAmount/subtotal)*100).toFixed(1)}% de descuento)</strong>
    `;
  }

  validateFinancialBudgetAndClient();
}

function validateFinancialBudgetAndClient() {
  const cliId = document.getElementById('nfi-cliente').value;
  const vendId = document.getElementById('nfi-vendedor').value;
  const sucId = document.getElementById('nfi-sucursal').value;
  const totalNota = parseFloat(document.getElementById('nfi-total-label').textContent) || 0;
  const mes = localMonthStr();
  const fechaEmision = document.getElementById('nfi-fecha-emision').value;
  
  const cli = clientes.find(c => c.id === cliId);
  const ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, vendId) && p.mes === mes);
  
  let requiereAutorizacion = false;
  let blockActive = false;
  let detallesAlerta = [];

  const userSuc = sucursales.find(s => s.id === sucId);
  if (userSuc && !userSuc.activaFinanciera) {
    requiereAutorizacion = true;
    blockActive = true;
    detallesAlerta.push("Sucursal no autorizada para notas financieras (BLOQUEADO)");
  }

  const clienteMsg = document.getElementById('nfi-cliente-right-msg');
  if (cli) {
    if (cli.tieneDerechoDescuento) {
      clienteMsg.textContent = "✓ Cliente pre-aprobado para descuentos financieros.";
      clienteMsg.style.color = "var(--success-color)";
    } else {
      clienteMsg.textContent = "⚠ Cliente NO autorizado previamente para descuentos financieros.";
      clienteMsg.style.color = "var(--danger-color)";
      requiereAutorizacion = true;
      detallesAlerta.push("Cliente sin derecho pre-aprobado");
    }
  }

  if (ppto) {
    const consumidoTotal = getBudgetConsumedForSeller(vendId, mes);
    const disponible = Math.max(0, (parseFloat(ppto.limite) || 0) - consumidoTotal);
    if (totalNota > disponible) {
      requiereAutorizacion = true;
      if (ppto.bloquearExceso) {
        blockActive = true;
        detallesAlerta.push("Supera el presupuesto (BLOQUEADO)");
      } else {
        detallesAlerta.push("Supera el presupuesto disponible");
      }
    }
    
    if (ppto.fechaLimite && fechaEmision > ppto.fechaLimite) {
      requiereAutorizacion = true;
      blockActive = true;
      detallesAlerta.push(`Fecha límite vencida (${ppto.fechaLimite}) (BLOQUEADO)`);
    }
  }

  const alertBox = document.getElementById('nfi-auth-special-box');
  
  if (requiereAutorizacion) {
    alertBox.classList.remove('hidden');
    alertBox.querySelector('span').textContent = `RESTRICCIÓN: ${detallesAlerta.join(' / ')}`;
    
    if (blockActive) {
      alertBox.style.backgroundColor = "#fee2e2";
      alertBox.style.borderColor = "var(--danger-color)";
      alertBox.querySelector('span').style.color = "var(--danger-color)";
    } else {
      alertBox.style.backgroundColor = "#fffbeb";
      alertBox.style.borderColor = "var(--warning-color)";
      alertBox.querySelector('span').style.color = "#b45309";
    }
  } else {
    alertBox.classList.add('hidden');
    document.getElementById('nfi-auth-status-msg').textContent = '';
  }
}

async function submitFinancialNote(isDraft) {
  if (_isSubmittingNota) return;
  const subtotal = parseFloat(document.getElementById('nfi-subtotal').value) || 0;
  const total = parseFloat(document.getElementById('nfi-total-label').textContent) || 0;
  
  if (!isDraft && total <= 0) {
    alert("El total de la nota debe ser mayor a cero.");
    return;
  }

  const alertBox = document.getElementById('nfi-auth-special-box');
  const requiereAutorizacion = !alertBox.classList.contains('hidden');
  const motivo = document.getElementById('nfi-auth-motivo').value.trim();

  let esPendiente = false;
  if (!isDraft && requiereAutorizacion) {
    if (!motivo) {
      alert("Debes escribir el motivo de la solicitud de autorización especial.");
      document.getElementById('nfi-auth-motivo').focus();
      return;
    }
    if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
      esPendiente = true;
    }
  }

  const sucursalId = document.getElementById('nfi-sucursal').value;
  let clienteId = document.getElementById('nfi-cliente').value;
  const searchVal = document.getElementById('nfi-cliente-search').value.trim();

  if (!clienteId && searchVal) {
    const clean = searchVal.replace(/^\[.*?\]\s*/, '').replace(/[\[\]]/g, '').trim().toLowerCase();
    const listClients = (clientes || []).filter(c => c && !c.eliminado);
    const found = listClients.find(c => {
      const code = String(c.codigoInterno || c.codigo || c.id || '').toLowerCase();
      const nom = String(c.nombre || '').toLowerCase();
      return code === clean || nom === clean || code === searchVal.toLowerCase() || nom === searchVal.toLowerCase();
    }) || listClients.find(c => {
      const code = String(c.codigoInterno || c.codigo || c.id || '').toLowerCase();
      const nom = String(c.nombre || '').toLowerCase();
      return code.includes(clean) || nom.includes(clean);
    });

    if (found) {
      clienteId = found.id;
      document.getElementById('nfi-cliente').value = found.id;
      const codeStr = found.codigoInterno || found.codigo || found.id || '';
      document.getElementById('nfi-cliente-search').value = `[${codeStr}] ${found.nombre}`;
    }
  }

  if (!isDraft && !clienteId) {
    alert("Debe seleccionar un cliente válido del buscador de autocompletado.");
    document.getElementById('nfi-cliente-search').focus();
    return;
  }
  const vendedorId = document.getElementById('nfi-vendedor').value;
  const proveedorId = document.getElementById('nfi-proveedor').value;
  const provObj = proveedores.find(p => p.id === proveedorId);
  const proveedor = provObj ? provObj.nombre : '';

  // Capturar hasta 5 facturas
  const facturas = [];
  for (let i = 1; i <= 5; i++) {
    const num = document.getElementById(`nfi-factura-num-${i}`).value.trim();
    const montoVal = parseFloat(document.getElementById(`nfi-factura-monto-${i}`).value) || 0;
    if (num && montoVal > 0) {
      facturas.push({ numero: num, monto: montoVal });
    }
  }
  if (!isDraft && facturas.length === 0) {
    alert("Debe ingresar al menos una factura y su monto.");
    return;
  }
  const factura = facturas.map(f => f.numero).join(', ');

  const fechaEmision = document.getElementById('nfi-fecha-emision').value;
  const fechaAplicacion = document.getElementById('nfi-fecha-aplicacion').value;
  const claveInterna = document.getElementById('nfi-clave-interna').value;
  const documentoFiscal = '';
  const observaciones = document.getElementById('nfi-observaciones').value;

  const desc1 = parseFloat(document.getElementById('nfi-desc1').value) || 0;
  const desc2 = parseFloat(document.getElementById('nfi-desc2').value) || 0;
  const desc3 = parseFloat(document.getElementById('nfi-desc3').value) || 0;

  // Validaciones estrictas de presupuesto en emisión oficial
  const mes = fechaEmision.substring(0, 7);
  const ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, vendedorId) && p.mes === mes);
  const totalDescuento = total;

  if (!isDraft) {
    const userSuc = sucursales.find(s => s.id === sucursalId);
    if (userSuc && !userSuc.activaFinanciera) {
      alert("No se puede emitir la nota: La sucursal seleccionada no tiene permisos para Notas Financieras.");
      return;
    }

    if (ppto) {
      if (ppto.fechaLimite && fechaEmision > ppto.fechaLimite) {
        alert("No se puede emitir la nota: La fecha de captura supera la fecha límite del presupuesto (" + ppto.fechaLimite + ").");
        return;
      }
      const consumidoActual = getBudgetConsumedForSeller(vendedorId, mes);
      const disponible = Math.max(0, (parseFloat(ppto.limite) || 0) - consumidoActual);
      if (totalDescuento > disponible && ppto.bloquearExceso) {
        if (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente') {
          if (!confirm("El descuento excede el presupuesto disponible y el bloqueo de excedentes está activo. ¿Deseas autorizar esta excepción y emitir la nota?")) {
            return;
          }
          esPendiente = false;
        } else {
          alert("No se puede emitir la nota: El monto de descuento (" + formatCurrency(totalDescuento) + ") supera el presupuesto disponible (" + formatCurrency(disponible) + ") y el bloqueo de excedentes está activo.");
          return;
        }
      }
    }
  }

  // Folio y Serie Automático
  const nextFolio = getNextFolioNumber();
  const { folio, serie } = getFolioSeriesAndNumber(nextFolio);
  localStorage.setItem('ca_ultimo_folio', folio);

  const nuevaNota = {
    id: "N" + folio,
    uid: 'uid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    folio: folio,
    serie: serie,
    tipo: "Financiero",
    sucursalId,
    clienteId,
    vendedorId,
    proveedorId,
    proveedor,
    factura,
    facturas,
    fechaEmision,
    fechaAplicacion,
    claveInterna,
    documentoFiscal,
    causaMarcar: document.querySelector('input[name="nfi-razon"]:checked')?.value || '',
    observaciones,
    descuentosEscalonados: [desc1, desc2, desc3],
    subtotal,
    total,
    importeDescuento: totalDescuento,
    autorizacionEspecial: requiereAutorizacion,
    motivoAutorizacion: requiereAutorizacion ? motivo : '',
    productos: [
      { codigo: "FINANCIERO", cantidad: 1, pv: "-", bodega: "-", descripcion: `Descuento financiero s/ facturas ${factura}. Prov: ${proveedor}`, causa: "Diferencia precio", unitario: totalDescuento, importe: totalDescuento }
    ],
    firmas: {
      elaboro: currentUser.id,
      almacen: null,
      contabilidad: currentUser.rol === 'Contabilidad' ? currentUser.id : null,
      autorizo: (currentUser.rol === 'Gerente' || currentUser.rol === 'Administrador') && !esPendiente ? currentUser.id : null,
      cliente: null
    },
    estado_autorizacion: isDraft ? 'Borrador' : (esPendiente ? 'Pendiente' : 'Autorizada'),
    estado_operacion: 'Activa',
    esNueva: true
  };

  if (!isDraft && !esPendiente) {
    let pptoIdx = presupuestos.findIndex(p => matchSellerIdOrName(p.vendedorId, vendedorId) && p.mes === mes);
    if (pptoIdx !== -1) {
      presupuestos[pptoIdx].consumido = getBudgetConsumedForSeller(vendedorId, mes) + totalDescuento;
    } else {
      presupuestos.push({
        vendedorId: vendedorId,
        mes: mes,
        limite: 0,
        consumido: totalDescuento,
        fechaLimite: '',
        bloquearExceso: false
      });
    }
    saveData('ca_presupuestos', presupuestos);
  }

  _isSubmittingNota = true;
  try {
    notas.push(nuevaNota);
    saveData('ca_notas', notas);
    try {
      await pushToSQLServer('notas', nuevaNota);
    } catch(e) {
      console.warn('[submitFinancialNote] Error SQL:', e);
    }
    await fetchAPIData();

    if (isDraft) {
      alert("Borrador guardado.");
    } else if (esPendiente) {
      alert("Esta nota requiere autorización de la gerencia. Se ha enviado una solicitud remota.");
    } else {
      alert("Nota financiera emitida.");
    }

    resetFinancialForm();
    renderNotasFinancierasList();
  } finally {
    _isSubmittingNota = false;
  }
}

// --- 4. DETALLE DE NOTAS Y FIRMAS ---
window.viewNotaDetail = function(notaId, keepView = false) {
  const nota = notas.find(n => n.id === notaId || String(n.folio) === String(notaId));
  if (!nota) return;

  currentDetailNotaId = nota.id;
  const isFisico = isNoteTipoMatch(nota, 'Fisico');
  
  if (!keepView) {
    switchView('notas-detail');
  }

  // Cargar datos
  const displaySt = getNotaDisplayState(nota);
  document.getElementById('detail-title').innerHTML = `Nota de Crédito #${nota.folio}-${nota.serie} &nbsp; <span class="badge badge-${displaySt.toLowerCase()}">${displaySt}</span>`;
  document.getElementById('det-folio').textContent = `${nota.folio} - ${nota.serie}`;
  document.getElementById('det-tipo').textContent = isFisico ? 'Físico (Producto/Logística)' : 'Financiero (Descuento)';
  
  const suc = sucursales.find(s => s.id === nota.sucursalId);
  document.getElementById('det-sucursal').textContent = suc ? suc.nombre : 'N/A';
  
  const cli = clientes.find(c => c.id === nota.clienteId);
  document.getElementById('det-cliente').textContent = cli ? `[${cli.codigoInterno}] ${cli.nombre}` : (nota.clienteNombre || 'N/A');
  
  document.getElementById('det-factura').textContent = nota.factura;
  document.getElementById('det-fecha-emision').textContent = nota.fechaEmision;
  document.getElementById('det-fecha-aplicacion').textContent = nota.fechaAplicacion || nota.fechaEmision;
  
  const ven = getNoteEffectiveVendorObj(nota);
  document.getElementById('det-vendedor').textContent = ven ? ven.nombre : (nota.operadorNombre || 'N/A');
  
  document.getElementById('det-ci').textContent = nota.claveInterna || 'N/A';

  const containerChofer = document.getElementById('det-container-chofer');
  const containerProv = document.getElementById('det-container-prov');
  const financialDetails = document.getElementById('det-financial-details');
  const containerFoto = document.getElementById('det-container-foto');

  if (isFisico) {
    containerChofer.classList.remove('hidden');
    containerProv.classList.add('hidden');
    financialDetails.classList.add('hidden');
    
    const ope = operadores.find(o => o.id === nota.operadorId);
    document.getElementById('det-chofer').textContent = ope ? `${ope.nombre} (${ope.puesto})` : (nota.operadorNombre || 'N/A');

    const fotosList = (Array.isArray(nota.incidenciaFotos) && nota.incidenciaFotos.length > 0)
      ? nota.incidenciaFotos
      : (nota.incidenciaFoto ? [nota.incidenciaFoto] : []);

    const renderFotosGrid = (list) => {
      containerFoto.classList.remove('hidden');
      const detFotoLegacy = document.getElementById('det-foto');
      if (detFotoLegacy) detFotoLegacy.src = list[0];
      const detTitle = document.getElementById('det-fotos-title');
      if (detTitle) {
        detTitle.textContent = `Evidencia Fotográfica de Incidencia / Facturas (${list.length} ${list.length === 1 ? 'imagen' : 'imágenes'})`;
      }
      const detGrid = document.getElementById('det-fotos-grid');
      if (detGrid) {
        const cols = list.length === 1
          ? 'minmax(200px, 420px)'
          : (list.length === 2 ? 'repeat(2, minmax(180px, 1fr))' : 'repeat(auto-fit, minmax(175px, 1fr))');
        detGrid.style.gridTemplateColumns = cols;
        detGrid.innerHTML = list.map((src, idx) => `
          <div class="det-foto-card">
            <img src="${src}" alt="Evidencia ${idx + 1}" onclick="window.open('${src}', '_blank')" title="Clic para abrir imagen ${idx + 1}" />
            <div style="font-size: 11px; font-weight: 700; color: #475569; margin-top: 6px;">
              Evidencia / Factura #${idx + 1}
            </div>
          </div>
        `).join('');
      }
    };

    if (fotosList.length > 0) {
      renderFotosGrid(fotosList);
    } else if (nota.tieneFotos) {
      containerFoto.classList.remove('hidden');
      const detTitle = document.getElementById('det-fotos-title');
      if (detTitle) detTitle.textContent = `Cargando evidencia fotográfica (${nota.cantidadFotos || 1})...`;
      const detGrid = document.getElementById('det-fotos-grid');
      if (detGrid) detGrid.innerHTML = '<div style="padding:12px;color:#64748b;font-size:12px;">Cargando imágenes desde el servidor...</div>';
      const targetUrl = `${SQL_TUNNEL_BASE || window.location.origin}/api/notas/${encodeURIComponent(nota.id)}`;
      _nativeFetch(targetUrl, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(full => {
          if (!full) return;
          const loaded = (Array.isArray(full.incidenciaFotos) && full.incidenciaFotos.length > 0)
            ? full.incidenciaFotos
            : (full.incidenciaFoto ? [full.incidenciaFoto] : []);
          if (loaded.length > 0) {
            nota.incidenciaFotos = loaded;
            nota.incidenciaFoto = loaded[0];
            renderFotosGrid(loaded);
          } else {
            containerFoto.classList.add('hidden');
          }
        })
        .catch(() => {
          if (detGrid) detGrid.innerHTML = '<div style="padding:12px;color:#991b1b;font-size:12px;">No se pudieron cargar las imágenes en este momento.</div>';
        });
    } else {
      containerFoto.classList.add('hidden');
    }
  } else {
    containerChofer.classList.add('hidden');
    containerProv.classList.remove('hidden');
    financialDetails.classList.remove('hidden');
    containerFoto.classList.add('hidden');

    document.getElementById('det-proveedor').textContent = nota.proveedor || 'N/A';
    document.getElementById('det-subtotal').textContent = (nota.subtotal || 0).toFixed(2);
    document.getElementById('det-desctos').textContent = nota.descuentosEscalonados ? nota.descuentosEscalonados.join('% + ') + '%' : 'N/A';
    document.getElementById('det-importe-descto').textContent = (nota.importeDescuento || nota.total || 0).toFixed(2);

    const specialBadge = document.getElementById('det-special-badge');
    const specialMotive = document.getElementById('det-special-motive');
    if (nota.autorizacionEspecial) {
      specialBadge.classList.remove('hidden');
      specialMotive.classList.remove('hidden');
      specialMotive.textContent = `Motivo Excepción: "${nota.motivoAutorizacion}"`;
    } else {
      specialBadge.classList.add('hidden');
      specialMotive.classList.add('hidden');
    }
  }

  document.getElementById('det-razon-texto').textContent = CAUSAS_MAP[nota.causaMarcar] || nota.causaMarcar || 'No marcada / Varios';

  // Tabla conceptos
  const tbody = document.querySelector('#table-det-items tbody');
  tbody.innerHTML = '';
  (nota.productos || []).forEach(p => {
    const tr = document.createElement('tr');
    const hasIva = p.hasIva !== undefined ? p.hasIva : true;
    const hasIeps = p.hasIeps !== undefined ? p.hasIeps : false;
    const subRow = (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);
    const ivaVal = hasIva ? subRow * 0.16 : 0;
    const iepsVal = hasIeps ? subRow * 0.08 : 0;
    const computedImporte = subRow + ivaVal + iepsVal;

    tr.innerHTML = `
      <td>${p.codigo}</td>
      <td>${formatQtyMin2(p.cantidad)}</td>
      <td>${p.pv || '-'}</td>
      <td>${p.bodega || '-'}</td>
      <td>${p.descripcion}</td>
      <td>${p.causa || '-'}</td>
      <td style="text-align: right;">${formatCurrency(p.unitario)}</td>
      <td style="text-align: center;">${hasIva ? 'Sí' : 'No'}</td>
      <td style="text-align: center;">${hasIeps ? 'Sí' : 'No'}</td>
      <td style="text-align: right;"><strong>${formatCurrency(p.importe || computedImporte)}</strong></td>
    `;
    tbody.appendChild(tr);
  });

  const subRow = document.getElementById('det-subtotal-row');
  const ivaRow = document.getElementById('det-iva-row');
  const iepsRow = document.getElementById('det-ieps-row');
  const subVal = document.getElementById('det-subtotal-val');
  const ivaVal = document.getElementById('det-iva-val');
  const iepsVal = document.getElementById('det-ieps-val');

  if (isFisico) {
    if (subRow) subRow.classList.remove('hidden');
    if (ivaRow) ivaRow.classList.remove('hidden');
    if (iepsRow) iepsRow.classList.remove('hidden');
    if (subVal) subVal.textContent = (nota.subtotal || nota.total || 0).toFixed(2);
    if (ivaVal) ivaVal.textContent = (nota.iva || 0).toFixed(2);
    if (iepsVal) iepsVal.textContent = (nota.ieps || 0).toFixed(2);
  } else {
    if (subRow) subRow.classList.add('hidden');
    if (ivaRow) ivaRow.classList.add('hidden');
    if (iepsRow) iepsRow.classList.add('hidden');
  }

  document.getElementById('det-total').textContent = (parseFloat(nota.total) || 0).toFixed(2);

  const badgeEstado = document.getElementById('det-estado-badge');
  badgeEstado.className = `badge badge-${displaySt.toLowerCase()}`;
  badgeEstado.textContent = displaySt;

  // Renderizar firmas digitales y botones de firma según rol
  updateDetailedSignaturesSection(nota);

  // Mostrar/Ocultar caja de aprobación/rechazo si está Pendiente
  const pendingAuthBox = document.getElementById('det-pending-auth-box');
  if (pendingAuthBox) {
    const canApprove = currentUser && (currentUser.rol === 'Administrador' || (currentUser.rol === 'Gerente' && (!nota.sucursalId || nota.sucursalId === currentUser.sucursalId)));
    if (displaySt === 'Pendiente' && canApprove) {
      pendingAuthBox.classList.remove('hidden');
    } else {
      pendingAuthBox.classList.add('hidden');
    }
  }

  const btnCancel = document.getElementById('btn-cancel-nota-action');
  if (currentUser && (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente')) {
    btnCancel.classList.remove('hidden');
    if (displaySt === 'Cancelada') {
      btnCancel.disabled = true;
      btnCancel.style.opacity = '0.5';
    } else {
      btnCancel.disabled = false;
      btnCancel.style.opacity = '1';
    }
  } else {
    btnCancel.classList.add('hidden');
  }
};

function getRequiredSignatures(nota) {
  if (isNoteTipoMatch(nota, 'Fisico')) {
    return [
      { key: 'elaboro', label: 'Elaboró', rol: 'Vendedor' },
      { key: 'almacen', label: 'Almacén', rol: 'Almacen' },
      { key: 'autorizo', label: 'Gerente / Admin', rol: 'Gerente' }
    ];
  } else {
    return [
      { key: 'elaboro', label: 'Elaboró', rol: 'Vendedor' },
      { key: 'contabilidad', label: 'Contabilidad', rol: 'Contabilidad' },
      { key: 'autorizo', label: 'Gerente / Admin', rol: 'Gerente' }
    ];
  }
}

function updateDetailedSignaturesSection(nota) {
  const required = getRequiredSignatures(nota);
  const isFisico = isNoteTipoMatch(nota, 'Fisico');
  const containerAlmacen = document.getElementById('sig-box-almacen');
  const containerContabilidad = document.getElementById('sig-box-contabilidad');
  if (containerAlmacen) {
    if (isFisico) containerAlmacen.classList.remove('hidden');
    else containerAlmacen.classList.add('hidden');
  }
  if (containerContabilidad) {
    if (!isFisico) containerContabilidad.classList.remove('hidden');
    else containerContabilidad.classList.add('hidden');
  }

  const statusElements = {
    elaboro: document.getElementById('sig-status-elaboro'),
    almacen: document.getElementById('sig-status-almacen'),
    contabilidad: document.getElementById('sig-status-contabilidad'),
    gerente: document.getElementById('sig-status-gerente')
  };

  const buttonElements = {
    elaboro: document.getElementById('btn-sig-elaboro'),
    almacen: document.getElementById('btn-sig-almacen'),
    contabilidad: document.getElementById('btn-sig-contabilidad'),
    gerente: document.getElementById('btn-sig-gerente')
  };

  Object.keys(statusElements).forEach(k => {
    if (statusElements[k]) {
      statusElements[k].textContent = 'N/A';
      statusElements[k].className = 'signature-status';
    }
    if (buttonElements[k]) {
      buttonElements[k].style.display = 'none';
    }
  });

  const isCancelada = getNotaDisplayState(nota) === 'Cancelada';
  const firmasObj = nota.firmas || {};

  required.forEach(req => {
    const sigUserVal = firmasObj[req.key];
    const domKey = req.key === 'autorizo' ? 'gerente' : req.key;
    const statusEl = statusElements[domKey];
    const btnEl = buttonElements[domKey];
    if (!statusEl || !btnEl) return;
    
    if (sigUserVal) {
      const u = usuarios.find(usr => usr.id === sigUserVal || usr.id_usuario === sigUserVal);
      statusEl.textContent = `✓ Firmado por: ${u ? u.nombre : sigUserVal}`;
      statusEl.className = 'signature-status signed';
      btnEl.style.display = 'none';
    } else {
      statusEl.textContent = 'Pendiente';
      statusEl.className = 'signature-status';
      
      const rol = currentUser ? currentUser.rol : '';
      const canSign = !isCancelada && (
        rol === 'Administrador' ||
        rol === req.rol ||
        (req.key === 'elaboro' && (rol === 'Gerente' || rol === 'Contabilidad'))
      );
      if (canSign) {
        btnEl.style.display = 'inline-block';
        btnEl.onclick = () => signNota(nota.id, req.key);
      }
    }
  });
}

window.signNota = async function(notaId, key) {
  const res = await ejecutarAccionNota(notaId, { accion: 'firmar', key });
  if (res.ok) {
    alert("Nota firmada digitalmente y sincronizada en SQL Server.");
    await fetchAPIData();
    viewNotaDetail(notaId, true);
  } else {
    alert(res.message || "No se pudo firmar la nota.");
  }
};

window.cancelarNota = async function(notaId) {
  const targetId = notaId || currentDetailNotaId;
  if (!targetId) return;
  if (!currentUser || (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente')) {
    alert("Solo el Gerente y el Administrador General pueden cancelar notas de crédito.");
    return;
  }
  const nota = notas.find(n => n.id === targetId || String(n.folio) === String(targetId));
  if (nota && getNotaDisplayState(nota) === 'Cancelada') {
    alert("Esta nota ya se encuentra cancelada.");
    return;
  }
  if (!confirm(`¿Estás seguro de que deseas cancelar la nota #${nota ? nota.folio + '-' + nota.serie : targetId}? Esta acción es definitiva y liberará el presupuesto en todos los dispositivos.`)) {
    return;
  }
  const motivo = prompt("Motivo de cancelación (opcional):", "Cancelada por " + currentUser.nombre) || "Cancelada por usuario";

  const res = await ejecutarAccionNota(targetId, { accion: 'cancelar', motivo });
  if (res.ok) {
    alert("Nota de crédito cancelada con éxito en SQL Server.");
    await fetchAPIData();
    if (currentView === 'notas-detail' && currentDetailNotaId === targetId) {
      viewNotaDetail(targetId, true);
    }
  } else {
    alert(res.message || "Error al cancelar la nota en el servidor.");
  }
};

window.aprobarNota = async function(notaId) {
  const targetId = notaId || currentDetailNotaId;
  if (!targetId) return;
  const res = await ejecutarAccionNota(targetId, { accion: 'aprobar' });
  if (res.ok) {
    alert("Nota autorizada con éxito.");
    await fetchAPIData();
    viewNotaDetail(targetId, true);
  } else {
    alert(res.message || "No se pudo autorizar la nota.");
  }
};

window.rechazarNota = async function(notaId) {
  const targetId = notaId || currentDetailNotaId;
  if (!targetId) return;
  const motivo = prompt("Indica el motivo del rechazo:", "Rechazada por gerencia");
  if (motivo === null) return;
  const res = await ejecutarAccionNota(targetId, { accion: 'rechazar', motivo });
  if (res.ok) {
    alert("Nota rechazada.");
    await fetchAPIData();
    viewNotaDetail(targetId, true);
  } else {
    alert(res.message || "No se pudo rechazar la nota.");
  }
};

document.getElementById('btn-detail-back').addEventListener('click', () => {
  const nota = notas.find(n => n.id === currentDetailNotaId);
  if (nota && isNoteTipoMatch(nota, 'Fisico')) {
    switchView('notas-fisicas');
  } else if (nota && isNoteTipoMatch(nota, 'Financiero')) {
    switchView('notas-financieras');
  } else {
    switchView('dashboard');
  }
});

document.getElementById('btn-detail-print').addEventListener('click', () => {
  printNotaFormat(currentDetailNotaId);
});

document.getElementById('btn-cancel-nota-action').addEventListener('click', () => {
  window.cancelarNota(currentDetailNotaId);
});

document.getElementById('btn-approve-nota-action')?.addEventListener('click', () => {
  window.aprobarNota(currentDetailNotaId);
});

document.getElementById('btn-reject-nota-action')?.addEventListener('click', () => {
  window.rechazarNota(currentDetailNotaId);
});

function refreshAllModuleDropdowns() {
  const activeSucs = sucursales.filter(s => !s.eliminada);
  const activeVends = vendedores.filter(v => {
    if (v.eliminado) return false;
    if (v.userId) {
      const u = usuarios.find(usr => usr.id === v.userId);
      if (u && u.bloqueado) return false;
    }
    return true;
  });
  const activeOpes = operadores.filter(o => !o.eliminado);
  const hoy = new Date().toISOString().split('T')[0];
  const activeProvs = proveedores.filter(p => !p.eliminado);

  // 1. Catálogo Vendedores y Clientes
  fillSelect('cat-ven-sucursal', activeSucs, s => s.nombre);
  const vendsWithPublico = [{ id: 'PUBLICO', nombre: 'Público / General' }, ...activeVends];
  fillSelect('cat-cli-vendedor', vendsWithPublico, v => v.nombre);
  const cliVendSelect = document.getElementById('cat-cli-vendedor');
  if (cliVendSelect) {
    cliVendSelect.disabled = !(currentUser && currentUser.rol === 'Administrador');
  }

  // 2. Usuarios
  fillSelect('usr-sucursal', activeSucs, s => s.nombre);

  // 3. Notas Físicas Form
  fillSelect('nf-sucursal', activeSucs, s => s.nombre);
  fillSelect('nf-vendedor', vendsWithPublico, v => v.nombre);
  fillSelect('nf-operador', activeOpes, o => `${o.nombre} - ${o.puesto}`);

  // 4. Notas Financieras Form
  const activeSucsFin = activeSucs.filter(s => s.activaFinanciera);
  fillSelect('nfi-sucursal', activeSucsFin, s => s.nombre);
  fillSelect('nfi-vendedor', vendsWithPublico, v => v.nombre);
  
  const provSelect = document.getElementById('nfi-proveedor');
  if (provSelect) {
    const prevProv = provSelect.value;
    provSelect.innerHTML = '<option value="">-- Selecciona Proveedor --</option>';
    activeProvs.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.nombre;
      provSelect.appendChild(opt);
    });
    if (prevProv && Array.from(provSelect.options).some(o => o.value === prevProv)) {
      provSelect.value = prevProv;
    }
  }

  // 5. Presupuestos Form
  let budgetVends = activeVends;
  if (currentUser && currentUser.rol === 'Gerente') {
    budgetVends = budgetVends.filter(v => v.sucursalId === currentUser.sucursalId);
  }
  fillSelect('budget-vendedor', budgetVends, v => v.nombre);

  // 6. Reportes y Estadísticas Filters
  fillSelect('rep-vendedor', vendsWithPublico, v => v.nombre, true);
  fillSelect('rep-sucursal', activeSucs, s => s.nombre, true);
  fillSelect('rep-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);
  fillSelect('rep-proveedor', activeProvs, p => p.nombre, true);

  fillSelect('stats-vendedor', vendsWithPublico, v => v.nombre, true);
  fillSelect('stats-sucursal', activeSucs, s => s.nombre, true);
  fillSelect('stats-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);
  fillSelect('stats-proveedor', activeProvs, p => p.nombre, true);

  fillSelect('sap-sucursal', activeSucs, s => s.nombre, true);
  fillSelect('sap-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);

  // 7. Faltantes Picking Form & Filters
  fillSelect('pk-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`);
  fillSelect('pk-sucursal', activeSucs, s => s.nombre);
  fillSelect('filter-pk-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);
}

// --- 5. VIEW: GESTIÓN DE PRESUPUESTOS ---
function setupPresupuestosView() {
  const curMes = localMonthStr();
  const filterMonthEl = document.getElementById('budget-filter-month');
  const budgetMonthEl = document.getElementById('budget-month');
  const budgetDeadlineEl = document.getElementById('budget-deadline');
  if (filterMonthEl && (!filterMonthEl.value || filterMonthEl.value === '2026-03' || filterMonthEl.value === '2026-07')) {
    filterMonthEl.value = curMes;
  }
  if (budgetMonthEl && (!budgetMonthEl.value || budgetMonthEl.value === '2026-03' || budgetMonthEl.value === '2026-07')) {
    budgetMonthEl.value = curMes;
  }
  if (budgetDeadlineEl && !budgetDeadlineEl.value) {
    budgetDeadlineEl.value = curMes + '-28';
  }

  document.getElementById('budget-filter-month').addEventListener('change', () => {
    if (budgetMonthEl && filterMonthEl.value) {
      budgetMonthEl.value = filterMonthEl.value;
    }
    renderPresupuestosGrid();
  });

  document.getElementById('form-set-budget').addEventListener('submit', async (e) => {
    e.preventDefault();
    const vendId = document.getElementById('budget-vendedor').value;
    const mes = document.getElementById('budget-month').value || localMonthStr();
    const limite = parseFloat(document.getElementById('budget-limit').value) || 0;
    const fechaLimite = document.getElementById('budget-deadline').value || (mes + '-28');
    const bloquearExceso = document.getElementById('budget-block-excess').checked;

    if (!vendId) {
      alert("Por favor selecciona un vendedor.");
      return;
    }

    const idx = presupuestos.findIndex(p => matchSellerIdOrName(p.vendedorId, vendId) && p.mes === mes);
    const consumidoActual = getBudgetConsumedForSeller(vendId, mes);
    let pptoObj;
    if (idx !== -1) {
      presupuestos[idx].limite = limite;
      presupuestos[idx].consumido = consumidoActual;
      presupuestos[idx].fechaLimite = fechaLimite;
      presupuestos[idx].bloquearExceso = bloquearExceso;
      pptoObj = presupuestos[idx];
    } else {
      pptoObj = { id: 'PP_' + vendId + '_' + mes, vendedorId: vendId, mes, limite, consumido: consumidoActual, fechaLimite, bloquearExceso };
      presupuestos.push(pptoObj);
    }

    if (filterMonthEl) {
      filterMonthEl.value = mes;
    }

    saveData('ca_presupuestos', presupuestos);
    try {
      await pushToSQLServer('presupuestos', pptoObj);
      await fetchAPIData();
    } catch (err) {
      console.warn('[setupPresupuestosView] Error guardando presupuesto en SQL:', err);
    }
    alert("Presupuesto guardado y sincronizado correctamente.");
    renderPresupuestosGrid();
    initDashboard();
  });
}

function renderPresupuestosGrid() {
  const filterEl = document.getElementById('budget-filter-month');
  if (filterEl && (!filterEl.value || filterEl.value === '2026-03' || filterEl.value === '2026-07')) {
    filterEl.value = localMonthStr();
  }
  const selectFilter = (filterEl && filterEl.value) ? filterEl.value : localMonthStr();
  const container = document.getElementById('container-budgets-grid');
  container.innerHTML = '';

  // Filtrar vendedores activos según el rol del usuario (Aislamiento unilateral por rol)
  let activeVendedores = vendedores.filter(v => !v.eliminado);

  if (currentUser && currentUser.rol === 'Vendedor') {
    const currentVend = activeVendedores.find(v => v.userId === currentUser.id || matchSellerIdOrName(v.id, currentUser.id) || matchSellerIdOrName(v.nombre, currentUser.nombre));
    if (currentVend) {
      activeVendedores = [currentVend];
    } else {
      activeVendedores = [];
    }
  } else if (currentUser && currentUser.rol === 'Gerente') {
    activeVendedores = activeVendedores.filter(v => v.sucursalId === currentUser.sucursalId);
  }

  refreshAllModuleDropdowns();
  const budgetMonthEl = document.getElementById('budget-month');
  if (budgetMonthEl && !budgetMonthEl.value) {
    budgetMonthEl.value = selectFilter;
  }

  const pptoFiltrados = activeVendedores.map(v => {
    let p = presupuestos.find(pr => matchSellerIdOrName(pr.vendedorId, v.id) && pr.mes === selectFilter);
    if (!p) {
      const sellerPptos = presupuestos.filter(pr => matchSellerIdOrName(pr.vendedorId, v.id));
      if (sellerPptos.length > 0) p = sellerPptos[sellerPptos.length - 1];
    }
    const targetMes = p ? p.mes : selectFilter;
    const consumidoTotal = getBudgetConsumedForSeller(v.id, targetMes);
    return {
      vendedor: v,
      limite: p ? (parseFloat(p.limite) || 0) : 0,
      consumido: consumidoTotal,
      fechaLimite: p && p.fechaLimite ? p.fechaLimite : selectFilter + "-28",
      bloquearExceso: p ? !!p.bloquearExceso : false
    };
  });

  pptoFiltrados.forEach(item => {
    const disp = Math.max(0, item.limite - item.consumido);
    const pct = item.limite > 0 ? (item.consumido / item.limite) * 100 : 0;
    
    let colorClass = '';
    if (pct >= 90) colorClass = 'danger';
    else if (pct >= 70) colorClass = 'warning';

    const uMatch = usuarios.find(u => u.id === item.vendedor.id || u.id_usuario === item.vendedor.id || u.nombre === item.vendedor.nombre || u.email === item.vendedor.email);
    const telVal = (uMatch && uMatch.telefono) ? uMatch.telefono : (item.vendedor.telefono || '');

    const div = document.createElement('div');
    div.className = 'budget-card';
    div.innerHTML = `
      <h3>${item.vendedor.nombre}</h3>
      <p style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">
        Vendedor de Sucursal: ${sucursales.find(s => s.id === item.vendedor.sucursalId)?.nombre || 'N/A'}
      </p>
      
      <div style="display:flex; justify-content:space-between; margin-top:10px;">
        <span>Límite:</span> <strong>${formatCurrency(item.limite)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between;">
        <span>Consumido:</span> <strong>${formatCurrency(item.consumido)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; border-top:1px solid var(--border-color); padding-top:4px;">
        <span>Disponible:</span> <strong style="color:${disp > 0 ? 'var(--success-color)' : 'var(--danger-color)'}">${formatCurrency(disp)}</strong>
      </div>

      <div class="budget-progress-bar">
        <div class="budget-progress-fill ${colorClass}" style="width: ${Math.min(pct, 100)}%"></div>
      </div>
      <div class="budget-text-summary" style="margin-bottom:8px;">
        <span>Progreso:</span> <span>${pct.toFixed(1)}%</span>
      </div>

      <div style="font-size:11px; color:var(--text-muted); display:flex; flex-direction:column; gap:2px; border-top:1px dashed var(--border-color); padding-top:6px; margin-top:6px;">
        <div><i class="fa-solid fa-calendar-xmark"></i> Vence: <strong>${item.fechaLimite}</strong></div>
        <div><i class="fa-solid fa-shield"></i> Exceso: <strong>${item.bloquearExceso ? 'Bloqueado' : 'Excepción Autorizada'}</strong></div>
      </div>
    `;
    container.appendChild(div);
  });
}

// --- 6. VIEW: SUCURSALES (PERSISTENCIA EN SQL SERVER) ---
function setupSucursalesView() {
  document.getElementById('form-sucursal').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = document.getElementById('suc-nombre').value.trim();
    const direccion = document.getElementById('suc-direccion').value.trim();
    const activaFinanciera = document.getElementById('suc-financiera').checked;

    const nuevoId = "S" + String(sucursales.length + 1).padStart(2, '0');
    const payload = { id: nuevoId, nombre, direccion, activaFinanciera };

    // Siempre guardar en SQL Server via tunel (fuente real)
    pushToSQLServer('sucursales', payload);

    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/sucursales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert("Sucursal registrada en SQL Server.");
        document.getElementById('form-sucursal').reset();
        await fetchAPIData();
      }
    } catch (err) {
      console.warn("Tunel SQL no disponible, guardando local:", err);
    }

    if (!apiWorked) {
      sucursales.push(payload);
      saveData('ca_sucursales', sucursales);
      alert("Sucursal registrada (local). Se sincronizará cuando el servidor esté disponible.");
      document.getElementById('form-sucursal').reset();
      renderSucursalesTable();
      refreshAllModuleDropdowns();
    }
  });
}

function renderSucursalesTable() {
  const tbody = document.querySelector('#table-sucursales tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const canUserDelete = currentUser && (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente');

  sucursales.filter(s => !s.eliminada).forEach(s => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${s.id}</td>
      <td><strong>${s.nombre}</strong></td>
      <td>${s.direccion}</td>
      <td><span class="badge ${s.activaFinanciera ? 'badge-signed' : 'badge-draft'}">${s.activaFinanciera ? 'Sí' : 'No'}</span></td>
      <td>
        ${canUserDelete ? `
        ${currentUser.rol === 'Administrador' ? `<button class="btn btn-secondary btn-sm" onclick="toggleSucursalFinanciera('${s.id}')">Cambiar Tipo</button>` : ''}
        <button class="btn btn-danger btn-sm" onclick="removeSucursal('${s.id}')"><i class="fa-solid fa-trash"></i></button>
        ` : '-'}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

window.toggleSucursalFinanciera = async function(id) {
  if (currentUser.rol !== 'Administrador') {
    alert("Solo el Administrador puede cambiar el tipo de sucursal.");
    return;
  }
  const s = sucursales.find(suc => suc.id === id);
  if (s) {
    s.activaFinanciera = !s.activaFinanciera;
    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/sucursales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(s)
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/sucursales no disponible:', err);
    }

    if (!apiWorked) {
      saveData('ca_sucursales', sucursales);
      renderSucursalesTable();
      refreshAllModuleDropdowns();
    }
  }
};

window.removeSucursal = async function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert("Solo el Administrador o el Gerente pueden eliminar sucursales.");
    return;
  }
  if (confirm("¿Estás seguro de eliminar esta sucursal?")) {
    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/sucursales/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert("Sucursal eliminada correctamente de SQL Server.");
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/sucursales DELETE no disponible:', err);
    }

    if (!apiWorked) {
      const idx = sucursales.findIndex(s => s.id === id);
      if (idx !== -1) {
        sucursales.splice(idx, 1);
        saveData('ca_sucursales', sucursales);
        alert("Sucursal eliminada correctamente.");
        renderSucursalesTable();
        refreshAllModuleDropdowns();
      }
    }
  }
};

// --- 7. VIEW: USUARIOS (PERSISTENCIA DIRECTA EN SQL SERVER) ---
function setupUsuariosView() {
  const selectRol = document.getElementById('usr-rol');
  const groupAdminTipo = document.getElementById('group-usr-admin-tipo');

  function updateAdminTipoVisibility() {
    if (groupAdminTipo) {
      if (selectRol && selectRol.value === 'Administrador') {
        groupAdminTipo.classList.remove('hidden');
      } else {
        groupAdminTipo.classList.add('hidden');
      }
    }
  }

  if (selectRol) {
    selectRol.addEventListener('change', updateAdminTipoVisibility);
    updateAdminTipoVisibility();
  }

  document.getElementById('form-usuario').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInput = document.getElementById('usr-id').value;
    const nombre = document.getElementById('usr-nombre').value.trim();
    const email = document.getElementById('usr-email').value.trim();
    const rol = document.getElementById('usr-rol').value;
    const adminTipo = document.getElementById('usr-admin-tipo')?.value || 'Ambos';
    const sucursalId = document.getElementById('usr-sucursal').value;
    const direccion = document.getElementById('usr-direccion').value.trim();
    const telefono = document.getElementById('usr-telefono').value.trim();
    
    // NIP de acceso
    let nip = document.getElementById('usr-nip').value.trim();
    if (!nip) {
      nip = generateRandomNIP();
    }

    const payload = {
      id: idInput || undefined,
      nombre,
      email,
      rol,
      adminTipo,
      sucursalId,
      nip,
      direccion,
      telefono
    };

    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const ct = res.headers.get('content-type') || '';

      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert(idInput ? "Usuario actualizado con éxito en SQL Server." : "Usuario registrado con éxito en SQL Server.");
        showEmailToast(
          email, 
          "Tu NIP de acceso - Casa Ayala", 
          `Hola ${nombre}, tu cuenta ha sido registrada.<br>Tu <strong>NIP de acceso de 4 dígitos</strong> es: <strong style="font-size:16px; color:#60a5fa; font-family:monospace;">${nip}</strong>`
        );
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/usuarios no disponible:', err);
    }

    if (!apiWorked) {
      if (idInput) {
        const idx = usuarios.findIndex(u => (u.id === idInput || u.id_usuario === idInput));
        if (idx !== -1) {
          usuarios[idx] = { ...usuarios[idx], ...payload, id: idInput, id_usuario: idInput };
        }
      } else {
        const nuevoId = "U" + String(usuarios.length + 1).padStart(2, '0');
        usuarios.push({ ...payload, id: nuevoId, id_usuario: nuevoId, bloqueado: false });
      }
      saveData('ca_usuarios', usuarios);
      alert(idInput ? "Usuario actualizado con éxito (Almacenamiento Local)." : "Usuario registrado con éxito (Almacenamiento Local).");
      showEmailToast(
        email, 
        "Tu NIP de acceso - Casa Ayala", 
        `Hola ${nombre}, tu cuenta ha sido registrada.<br>Tu <strong>NIP de acceso de 4 dígitos</strong> es: <strong style="font-size:16px; color:#60a5fa; font-family:monospace;">${nip}</strong>`
      );
      populateLoginUserSelect();
      renderUsuariosTable();
    }

    resetUsuarioForm();
  });

  document.getElementById('btn-cancel-edit-usuario').addEventListener('click', () => {
    resetUsuarioForm();
  });
}

function resetUsuarioForm() {
  document.getElementById('form-usuario').reset();
  document.getElementById('usr-id').value = '';
  document.getElementById('usr-admin-tipo').value = 'Ambos';
  const groupAdminTipo = document.getElementById('group-usr-admin-tipo');
  if (groupAdminTipo) groupAdminTipo.classList.remove('hidden');

  document.getElementById('form-usuario-title').textContent = 'Registrar Nuevo Usuario';
  document.getElementById('btn-save-usuario').innerHTML = '<i class="fa-solid fa-plus"></i> Guardar Usuario';
  document.getElementById('btn-cancel-edit-usuario').classList.add('hidden');
}

window.editUsuario = function(id) {
  const u = usuarios.find(usr => usr.id === id || usr.id_usuario === id || usr.email === id);
  if (!u) return;
  
  document.getElementById('usr-id').value = u.id || u.id_usuario;
  document.getElementById('usr-nombre').value = u.nombre;
  document.getElementById('usr-email').value = u.email;
  document.getElementById('usr-rol').value = u.rol;
  if (document.getElementById('usr-admin-tipo')) {
    document.getElementById('usr-admin-tipo').value = u.adminTipo || 'Ambos';
    const groupAdminTipo = document.getElementById('group-usr-admin-tipo');
    if (groupAdminTipo) {
      if (u.rol === 'Administrador') groupAdminTipo.classList.remove('hidden');
      else groupAdminTipo.classList.add('hidden');
    }
  }
  document.getElementById('usr-sucursal').value = u.sucursalId || u.id_sucursal || '';
  document.getElementById('usr-nip').value = u.nip || '';
  document.getElementById('usr-direccion').value = u.direccion || '';
  document.getElementById('usr-telefono').value = u.telefono || '';
  
  document.getElementById('form-usuario-title').textContent = 'Editar Usuario: ' + u.nombre;
  document.getElementById('btn-save-usuario').innerHTML = '<i class="fa-solid fa-save"></i> Actualizar Usuario';
  document.getElementById('btn-cancel-edit-usuario').classList.remove('hidden');
};

function renderUsuariosTable() {
  const tbody = document.querySelector('#table-usuarios tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  fillSelect('usr-sucursal', sucursales, s => s.nombre);

  usuarios.forEach(u => {
    const suc = sucursales.find(s => s.id === u.sucursalId || s.id === u.id_sucursal);
    const tr = document.createElement('tr');
    
    const isCurrentUserAdmin = currentUser && currentUser.rol === 'Administrador';
    const nipDisplay = isCurrentUserAdmin ? `<strong style="font-family:monospace; color:#3b82f6;">${u.nip}</strong>` : '••••';
    
    const estadoBadge = u.bloqueado 
      ? '<span class="badge badge-cancelled"><i class="fa-solid fa-lock"></i> Bloqueado</span>' 
      : '<span class="badge badge-signed"><i class="fa-solid fa-lock-open"></i> Activo</span>';

    const userIdVal = u.id || u.id_usuario;
    let actionButtons = '';
    if (isCurrentUserAdmin) {
      actionButtons += `<button class="btn btn-secondary btn-sm" onclick="editUsuario('${userIdVal}')" style="margin-right:5px;"><i class="fa-solid fa-user-pen"></i> Editar</button>`;
      if (u.bloqueado) {
        actionButtons += `<button class="btn btn-success btn-sm" onclick="unlockUsuario('${userIdVal}')" style="margin-right:5px;"><i class="fa-solid fa-key"></i> Desbloquear</button>`;
      }
      actionButtons += `<button class="btn btn-secondary btn-sm" onclick="regenerateUserNip('${userIdVal}')" style="margin-right:5px;"><i class="fa-solid fa-rotate"></i> Nuevo NIP</button>`;
    }
    
    if (userIdVal !== activeUserId && isCurrentUserAdmin) {
      actionButtons += `<button class="btn btn-danger btn-sm" onclick="removeUsuario('${userIdVal}')"><i class="fa-solid fa-trash"></i></button>`;
    }

    const rolDisplay = u.rol === 'Administrador' ? `Administrador <small style="color:var(--text-muted);">(${u.adminTipo || 'Ambos'})</small>` : u.rol;

    tr.innerHTML = `
      <td><strong>${u.nombre}</strong></td>
      <td>${u.email}</td>
      <td><span style="color:#16a34a; font-weight:600;"><i class="fa-brands fa-whatsapp"></i> ${u.telefono || 'Sin registrar'}</span></td>
      <td>${rolDisplay}</td>
      <td>${suc ? suc.nombre : 'N/A'}</td>
      <td>${nipDisplay}</td>
      <td>${estadoBadge}</td>
      <td>${actionButtons}</td>
    `;
    tbody.appendChild(tr);
  });
}

window.unlockUsuario = async function(id) {
  if (currentUser.rol !== 'Administrador') {
    alert("Solo el Administrador Universal puede desbloquear cuentas.");
    return;
  }
  const u = usuarios.find(usr => usr.id === id || usr.id_usuario === id || usr.email === id);
  if (u) {
    u.bloqueado = false;
    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...u, bloqueado: false })
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert(`La cuenta de ${u.nombre} ha sido desbloqueada.`);
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/usuarios no disponible:', err);
    }

    if (!apiWorked) {
      saveData('ca_usuarios', usuarios);
      alert(`La cuenta de ${u.nombre} ha sido desbloqueada.`);
      populateLoginUserSelect();
      renderUsuariosTable();
    }
  }
};

window.regenerateUserNip = async function(id) {
  if (currentUser.rol !== 'Administrador') {
    alert("Solo el Administrador Universal puede generar nuevos NIPs.");
    return;
  }
  const u = usuarios.find(usr => usr.id === id || usr.id_usuario === id || usr.email === id);
  if (u) {
    const nuevoNip = generateRandomNIP();
    u.nip = nuevoNip;
    u.bloqueado = false;

    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...u, nip: nuevoNip, bloqueado: false })
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert(`NIP regenerado con éxito: ${nuevoNip}. Se envió un correo de alerta.`);
        showEmailToast(
          u.email, 
          "Tu NIP de acceso ha sido restablecido", 
          `Hola ${u.nombre}, tu NIP ha sido regenerado por el Administrador.<br>Tu nuevo <strong>NIP de acceso</strong> es: <strong style="font-size:16px; color:#60a5fa; font-family:monospace;">${nuevoNip}</strong>`
        );
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/usuarios no disponible:', err);
    }

    if (!apiWorked) {
      saveData('ca_usuarios', usuarios);
      alert(`NIP regenerado con éxito: ${nuevoNip}. Se envió un correo de alerta.`);
      showEmailToast(
        u.email, 
        "Tu NIP de acceso ha sido restablecido", 
        `Hola ${u.nombre}, tu NIP ha sido regenerado por el Administrador.<br>Tu nuevo <strong>NIP de acceso</strong> es: <strong style="font-size:16px; color:#60a5fa; font-family:monospace;">${nuevoNip}</strong>`
      );
      populateLoginUserSelect();
      renderUsuariosTable();
    }
  }
};

window.removeUsuario = async function(id) {
  if (currentUser.rol !== 'Administrador') {
    alert("Solo el Administrador puede eliminar usuarios.");
    return;
  }
  if (confirm("¿Estás seguro de eliminar este usuario?")) {
    let apiWorked = false;
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/usuarios/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        apiWorked = true;
        alert("Usuario eliminado correctamente de la base de datos.");
        await fetchAPIData();
      }
    } catch (err) {
      console.warn('API /api/usuarios DELETE no disponible:', err);
    }

    if (!apiWorked) {
      const idx = usuarios.findIndex(usr => usr.id === id || usr.id_usuario === id);
      if (idx !== -1) {
        usuarios.splice(idx, 1);
        saveData('ca_usuarios', usuarios);
        alert("Usuario eliminado correctamente.");
        populateLoginUserSelect();
        renderUsuariosTable();
      }
    }
  }
};

// --- 8. VIEW: CATÁLOGOS GENERALES (CÓDIGO INTERNO) ---
function setupCatalogosView() {
  const tabs = ['clientes', 'operadores', 'vendedores', 'proveedores'];

  tabs.forEach(tab => {
    document.getElementById(`tab-cat-${tab}`).addEventListener('click', (e) => {
      tabs.forEach(t => {
        document.getElementById(`tab-cat-${t}`).classList.remove('active');
        document.getElementById(`panel-cat-${t}`).classList.add('hidden');
      });
      e.target.classList.add('active');
      document.getElementById(`panel-cat-${tab}`).classList.remove('hidden');
    });
  });

  // CLIENTES — POST directo a SQL Server, repintar con fetchAPIData()
  document.getElementById('form-cat-cliente').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInput = document.getElementById('cat-cli-id')?.value || '';
    const nombre = document.getElementById('cat-cli-nombre').value.trim();
    const codigoInterno = document.getElementById('cat-cli-rfc').value.trim();
    const tieneDerechoDescuento = document.getElementById('cat-cli-descto').checked;

    // Validar que no se duplique el Código Interno en otro cliente activo
    const dupCli = (clientes || []).find(c =>
      !c.eliminado &&
      String(c.id) !== String(idInput) &&
      String(c.codigoInterno || c.codigo || '').trim().toLowerCase() === codigoInterno.toLowerCase()
    );
    if (dupCli) {
      alert(`No se puede guardar: El Código Interno "${codigoInterno}" ya pertenece al cliente "${dupCli.nombre}". No se permiten clientes con código interno duplicado.`);
      document.getElementById('cat-cli-rfc').focus();
      return;
    }

    const isAdmin = currentUser && currentUser.rol === 'Administrador';
    const existingCli = idInput ? clientes.find(c => String(c.id) === String(idInput)) : null;
    const vendedorId = isAdmin
      ? (document.getElementById('cat-cli-vendedor')?.value || 'PUBLICO')
      : (existingCli?.vendedorId || 'PUBLICO');

    const nuevoId = idInput || ('C' + Date.now().toString().slice(-8));
    const newClient = { id: nuevoId, nombre, codigoInterno, tieneDerechoDescuento, vendedorId };
    try {
      if (!SQL_TUNNEL_BASE) await resolveServerURL();
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/clientes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newClient)
      });
      if (res.ok) {
        delete pendingClientVendorSelections[nuevoId];
        alert(idInput ? 'Cliente actualizado correctamente.' : 'Cliente registrado.');
        resetClienteForm();
        await fetchAPIData();
        renderCatalogosTables(true);
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Error al guardar el cliente. Intente nuevamente.');
      }
    } catch (err) {
      alert('Sin conexión al servidor SQL. Verifique el túnel Cloudflare.');
    }
  });

  document.getElementById('btn-cancel-edit-cliente')?.addEventListener('click', () => {
    resetClienteForm();
  });

  // OPERADORES — POST directo a SQL Server, repintar con fetchAPIData()
  document.getElementById('form-cat-operador').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = document.getElementById('cat-ope-nombre').value.trim();
    const puesto = document.getElementById('cat-ope-puesto').value.trim();
    const nuevoId = 'O' + Date.now().toString().slice(-8);
    const newOperador = { id: nuevoId, nombre, puesto };
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/operadores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newOperador)
      });
      if (res.ok) {
        alert('Operador registrado.');
        document.getElementById('form-cat-operador').reset();
        await fetchAPIData();
      } else {
        alert('Error al guardar el operador.');
      }
    } catch (err) {
      alert('Sin conexión al servidor SQL. Verifique el túnel Cloudflare.');
    }
  });

  // VENDEDORES — POST directo a SQL Server, repintar con fetchAPIData()
  document.getElementById('form-cat-vendedor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = document.getElementById('cat-ven-nombre').value.trim();
    const sucursalId = document.getElementById('cat-ven-sucursal').value;
    const nuevoId = 'V' + Date.now().toString().slice(-8);
    const newVend = { id: nuevoId, nombre, sucursalId, userId: null };
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/vendedores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newVend)
      });
      if (res.ok) {
        alert('Vendedor registrado.');
        document.getElementById('form-cat-vendedor').reset();
        await fetchAPIData();
      } else {
        alert('Error al guardar el vendedor.');
      }
    } catch (err) {
      alert('Sin conexión al servidor SQL. Verifique el túnel Cloudflare.');
    }
  });

  // PROVEEDORES — POST directo a SQL Server, repintar con fetchAPIData()
  document.getElementById('form-cat-proveedor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInput = document.getElementById('cat-prov-id').value;
    const nombre = document.getElementById('cat-prov-nombre').value.trim();
    const desc1 = parseFloat(document.getElementById('cat-prov-desc1').value) || 0;
    const desc2 = parseFloat(document.getElementById('cat-prov-desc2').value) || 0;
    const desc3 = parseFloat(document.getElementById('cat-prov-desc3').value) || 0;
    const tipoPromo = document.getElementById('cat-prov-tipo-promo').value;
    const fechaInicio = document.getElementById('cat-prov-inicio').value;
    const fechaFin = document.getElementById('cat-prov-fin').value;
    const clientesCajon = [];
    document.querySelectorAll('.cat-prov-cli-cb:checked').forEach(cb => {
      clientesCajon.push(cb.value);
    });
    const nuevoId = idInput || ('P' + Date.now().toString().slice(-8));
    const provObj = { id: nuevoId, nombre, desc1, desc2, desc3, clientesCajon, fechaInicio, fechaFin, tipoPromo };
    try {
      const res = await fetch(`${SQL_TUNNEL_BASE}/api/proveedores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(provObj)
      });
      if (res.ok) {
        alert(idInput ? 'Proveedor actualizado.' : 'Proveedor registrado.');
        resetProveedorForm();
        await fetchAPIData();
      } else {
        alert('Error al guardar el proveedor.');
      }
    } catch (err) {
      alert('Sin conexión al servidor SQL. Verifique el túnel Cloudflare.');
    }
  });

  document.getElementById('btn-cancel-edit-proveedor').addEventListener('click', () => {
    resetProveedorForm();
  });
}


function resetProveedorForm() {
  document.getElementById('form-cat-proveedor').reset();
  document.getElementById('cat-prov-id').value = '';
  document.getElementById('cat-prov-tipo-promo').value = 'clientes_exclusivos';
  document.getElementById('form-cat-proveedor-title').textContent = 'Registrar Proveedor';
  document.getElementById('btn-save-proveedor').textContent = 'Guardar Proveedor';
  document.getElementById('btn-cancel-edit-proveedor').classList.add('hidden');
  document.querySelectorAll('.cat-prov-cli-cb').forEach(cb => cb.checked = false);
}

window.editProveedor = function(id) {
  const p = proveedores.find(prov => prov.id === id);
  if (!p) return;
  
  document.getElementById('cat-prov-id').value = p.id;
  document.getElementById('cat-prov-nombre').value = p.nombre;
  document.getElementById('cat-prov-desc1').value = p.desc1;
  document.getElementById('cat-prov-desc2').value = p.desc2;
  document.getElementById('cat-prov-desc3').value = p.desc3;
  document.getElementById('cat-prov-tipo-promo').value = p.tipoPromo || 'clientes_exclusivos';
  document.getElementById('cat-prov-inicio').value = p.fechaInicio;
  document.getElementById('cat-prov-fin').value = p.fechaFin;
  
  document.querySelectorAll('.cat-prov-cli-cb').forEach(cb => {
    cb.checked = p.clientesCajon.includes(cb.value);
  });
  
  document.getElementById('form-cat-proveedor-title').textContent = 'Editar Proveedor: ' + p.nombre;
  document.getElementById('btn-save-proveedor').textContent = 'Actualizar Proveedor';
  document.getElementById('btn-cancel-edit-proveedor').classList.remove('hidden');
};

window.removeProveedor = function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert("Solo el Administrador o el Gerente pueden eliminar proveedores.");
    return;
  }
  if (confirm("¿Estás seguro de eliminar este proveedor?")) {
    const idx = proveedores.findIndex(p => p.id === id);
    if (idx !== -1) {
      proveedores[idx].eliminado = true;
      saveData('ca_proveedores', proveedores);
      renderCatalogosTables();
    }
  }
};

function resetClienteForm() {
  const form = document.getElementById('form-cat-cliente');
  if (form) form.reset();
  if (document.getElementById('cat-cli-id')) document.getElementById('cat-cli-id').value = '';
  if (document.getElementById('cat-cli-vendedor')) document.getElementById('cat-cli-vendedor').value = 'PUBLICO';
  if (document.getElementById('form-cat-cliente-title')) document.getElementById('form-cat-cliente-title').textContent = 'Registrar Cliente';
  if (document.getElementById('btn-save-cliente')) document.getElementById('btn-save-cliente').textContent = 'Guardar Cliente';
  document.getElementById('btn-cancel-edit-cliente')?.classList.add('hidden');
}

window.editCliente = function(id) {
  const c = clientes.find(cli => String(cli.id) === String(id));
  if (!c) return;
  if (document.getElementById('cat-cli-id')) document.getElementById('cat-cli-id').value = c.id;
  document.getElementById('cat-cli-nombre').value = c.nombre || '';
  document.getElementById('cat-cli-rfc').value = c.codigoInterno || c.codigo || '';
  document.getElementById('cat-cli-descto').checked = !!c.tieneDerechoDescuento;
  const selVen = document.getElementById('cat-cli-vendedor');
  if (selVen) {
    selVen.value = c.vendedorId || 'PUBLICO';
    selVen.disabled = !(currentUser && currentUser.rol === 'Administrador');
  }
  if (document.getElementById('form-cat-cliente-title')) document.getElementById('form-cat-cliente-title').textContent = 'Editar Cliente: ' + c.nombre;
  if (document.getElementById('btn-save-cliente')) document.getElementById('btn-save-cliente').textContent = 'Actualizar Cliente';
  document.getElementById('btn-cancel-edit-cliente')?.classList.remove('hidden');
  document.getElementById('form-cat-cliente-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

// Mapa temporal para preservar selecciones de vendedor en la tabla de clientes durante el polling de 4s
const pendingClientVendorSelections = {};

window.onChangeClientVendorSelect = function(clienteId, val) {
  const key = String(clienteId);
  pendingClientVendorSelections[key] = val;
  const btn = document.getElementById(`btn-save-cli-vend-${key}`);
  if (btn) {
    btn.style.backgroundColor = '#16a34a';
    btn.style.borderColor = '#16a34a';
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar*';
  }
};

window.saveClientVendorRow = async function(clienteId) {
  if (!currentUser || currentUser.rol !== 'Administrador') {
    alert('Solo el Administrador puede asignar o cambiar el vendedor de un cliente.');
    return;
  }
  const key = String(clienteId);
  const sel = document.getElementById(`cli-vend-sel-${key}`);
  const btn = document.getElementById(`btn-save-cli-vend-${key}`);
  const nuevoVendedorId = sel ? sel.value : (pendingClientVendorSelections[key] || 'PUBLICO');
  const c = clientes.find(cli => String(cli.id) === key);
  if (!c) return;

  c.vendedorId = nuevoVendedorId || 'PUBLICO';
  delete pendingClientVendorSelections[key];
  saveData('ca_clientes', clientes);

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  }

  try {
    if (!SQL_TUNNEL_BASE) await resolveServerURL();
    const res = await fetch(`${SQL_TUNNEL_BASE}/api/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: c.id,
        nombre: c.nombre,
        codigoInterno: c.codigoInterno || c.codigo || c.id,
        tieneDerechoDescuento: !!c.tieneDerechoDescuento,
        vendedorId: c.vendedorId,
        soloVendedor: true
      })
    });
    if (res.ok) {
      await fetchAPIData();
      renderCatalogosTables(true);
      const savedBtn = document.getElementById(`btn-save-cli-vend-${key}`);
      if (savedBtn) {
        savedBtn.style.backgroundColor = '#15803d';
        savedBtn.style.borderColor = '#15803d';
        savedBtn.innerHTML = '<i class="fa-solid fa-check"></i> Guardado';
        setTimeout(() => {
          if (savedBtn.isConnected) {
            savedBtn.style.backgroundColor = '';
            savedBtn.style.borderColor = '';
            savedBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar';
          }
        }, 2000);
      }
    } else {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar';
      }
      const errData = await res.json().catch(() => ({}));
      alert(errData.error || 'Error al guardar el vendedor del cliente.');
    }
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar';
    }
    alert('Sin conexión al servidor SQL.');
  }
};

window.quickAssignClientVendor = window.saveClientVendorRow;

function renderCatalogosTables(force = false) {
  refreshAllModuleDropdowns();

  // Si el usuario tiene abierto/enfocado un selector o tiene un cambio pendiente por guardar en la tabla de clientes, no destruir el DOM en el polling automático de 4s
  const tbodyCli = document.querySelector('#table-cat-clientes tbody');
  const activeEl = document.activeElement;
  const hasPendingVendorChanges = Object.keys(pendingClientVendorSelections).length > 0;
  const isInteractingWithCliTable = !force && ((activeEl && tbodyCli && tbodyCli.contains(activeEl)) || hasPendingVendorChanges);

  const canUserDelete = currentUser && (currentUser.rol === 'Administrador' || currentUser.rol === 'Gerente');
  const isAdmin = currentUser && currentUser.rol === 'Administrador';
  const activeVends = (vendedores || []).filter(v => !v.eliminado);

  if (tbodyCli && !isInteractingWithCliTable) {
    tbodyCli.innerHTML = '';
    clientes.filter(c => !c.eliminado).forEach(c => {
      const cKey = String(c.id);
      const pendingVal = pendingClientVendorSelections[cKey];
      const assignedVid = pendingVal !== undefined ? pendingVal : (c.vendedorId || 'PUBLICO');
      const vendObj = activeVends.find(v => String(v.id) === String(assignedVid) || matchSellerIdOrName(v.id, assignedVid));
      const vendLabel = vendObj ? vendObj.nombre : 'Público / General';
      const hasUnsaved = pendingVal !== undefined && pendingVal !== (c.vendedorId || 'PUBLICO');

      let vendCellHtml = '';
      if (isAdmin) {
        const optsHtml = [
          `<option value="PUBLICO" ${assignedVid === 'PUBLICO' || !vendObj ? 'selected' : ''}>Público / General</option>`,
          ...activeVends.map(v => `<option value="${v.id}" ${(vendObj && String(vendObj.id) === String(v.id)) ? 'selected' : ''}>${v.nombre}</option>`)
        ].join('');
        vendCellHtml = `
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="cli-vend-sel-${cKey}" class="form-control" style="font-size:12px; padding:4px 8px; min-width:155px; height:32px;" onchange="onChangeClientVendorSelect('${cKey}', this.value)">${optsHtml}</select>
            <button type="button" id="btn-save-cli-vend-${cKey}" class="btn btn-primary btn-sm" style="height:32px; padding:0 10px; white-space:nowrap; ${hasUnsaved ? 'background-color:#16a34a; border-color:#16a34a;' : ''}" onclick="saveClientVendorRow('${cKey}')" title="Guardar Vendedor Asignado">
              <i class="fa-solid fa-floppy-disk"></i> ${hasUnsaved ? 'Guardar*' : 'Guardar'}
            </button>
          </div>
        `;
      } else {
        vendCellHtml = `<span class="badge ${vendObj ? 'badge-signed' : 'badge-secondary'}"><i class="fa-solid ${vendObj ? 'fa-user-tie' : 'fa-users'}"></i> ${vendLabel}</span>`;
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${c.nombre}</strong></td>
        <td><strong style="color:var(--accent-hover);">${c.codigoInterno}</strong></td>
        <td>${vendCellHtml}</td>
        <td><span class="badge ${c.tieneDerechoDescuento ? 'badge-signed' : 'badge-draft'}">${c.tieneDerechoDescuento ? 'Sí' : 'No'}</span></td>
        <td>
          <div style="display:flex; gap:6px;">
            ${canUserDelete ? `<button type="button" class="btn btn-secondary btn-sm" onclick="editCliente('${c.id}')" title="Editar Cliente"><i class="fa-solid fa-pen"></i> Editar</button>` : ''}
            ${canUserDelete ? `<button type="button" class="btn btn-danger btn-sm" onclick="removeCliente('${c.id}')" title="Eliminar Cliente"><i class="fa-solid fa-trash"></i></button>` : '-'}
          </div>
        </td>
      `;
      tbodyCli.appendChild(tr);
    });
  }

  const tbodyOpe = document.querySelector('#table-cat-operadores tbody');
  if (tbodyOpe) {
    tbodyOpe.innerHTML = '';
    operadores.filter(o => !o.eliminado).forEach(o => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${o.nombre}</strong></td>
        <td>${o.puesto}</td>
        <td>${canUserDelete ? `<button class="btn btn-danger btn-sm" onclick="removeOperador('${o.id}')"><i class="fa-solid fa-trash"></i></button>` : '-'}</td>
      `;
      tbodyOpe.appendChild(tr);
    });
  }

  const tbodyVen = document.querySelector('#table-cat-vendedores tbody');
  if (tbodyVen) {
    tbodyVen.innerHTML = '';
    vendedores.filter(v => !v.eliminado).forEach(v => {
      const suc = sucursales.find(s => s.id === v.sucursalId);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${v.nombre}</strong></td>
        <td>${suc ? suc.nombre : 'N/A'}</td>
        <td>${canUserDelete ? `<button class="btn btn-danger btn-sm" onclick="removeVendedor('${v.id}')"><i class="fa-solid fa-trash"></i></button>` : '-'}</td>
      `;
      tbodyVen.appendChild(tr);
    });
  }

  // Checklist de clientes en formulario proveedor (preservando selección activa)
  const listDiv = document.getElementById('cat-prov-clientes-list');
  if (listDiv) {
    const previouslyChecked = new Set(
      Array.from(listDiv.querySelectorAll('.cat-prov-cli-cb:checked')).map(cb => cb.value)
    );
    listDiv.innerHTML = '';
    clientes.filter(c => !c.eliminado).forEach(c => {
      const div = document.createElement('div');
      div.style.display = 'flex';
      div.style.alignItems = 'center';
      div.style.gap = '6px';
      div.style.marginBottom = '4px';
      const isChecked = previouslyChecked.has(String(c.id)) ? 'checked' : '';
      div.innerHTML = `<input type="checkbox" value="${c.id}" class="cat-prov-cli-cb" id="cat-prov-cli-${c.id}" ${isChecked}> <label for="cat-prov-cli-${c.id}" style="text-transform:none; font-weight:normal; cursor:pointer;">${c.nombre}</label>`;
      listDiv.appendChild(div);
    });
  }

  // Tabla Proveedores
  const tbodyProv = document.querySelector('#table-cat-proveedores tbody');
  if (tbodyProv) {
    tbodyProv.innerHTML = '';
    proveedores.filter(p => !p.eliminado).forEach(p => {
      const listNames = p.clientesCajon.map(cId => {
        const c = clientes.find(cli => cli.id === cId);
        return c ? c.nombre.split(' ')[0] : 'Desconocido';
      }).join(', ');
      
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${p.nombre}</strong></td>
        <td>${p.desc1}% + ${p.desc2}% + ${p.desc3}%</td>
        <td>${p.fechaInicio} a ${p.fechaFin}</td>
        <td style="font-size:11px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${listNames}">${listNames || 'Ninguno'}</td>
        <td>
          ${canUserDelete ? `
          <button class="btn btn-secondary btn-sm" onclick="editProveedor('${p.id}')"><i class="fa-solid fa-edit"></i></button>
          <button class="btn btn-danger btn-sm" onclick="removeProveedor('${p.id}')"><i class="fa-solid fa-trash"></i></button>
          ` : '-'}
        </td>
      `;
      tbodyProv.appendChild(tr);
    });
  }
}

window.removeCliente = async function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert('Solo el Administrador o el Gerente pueden eliminar clientes.');
    return;
  }
  if (confirm('¿Estás seguro de eliminar este cliente?')) {
    // Optimistic UI: quitarlo de la pantalla de inmediato
    clientes = clientes.filter(c => String(c.id) !== String(id) && String(c.codigoInterno) !== String(id) && String(c.codigo) !== String(id));
    renderCatalogosTables();
    try {
      await deleteFromSQLServer('clientes', id);
      await fetchAPIData();
    } catch (e) {
      console.warn('[removeCliente] Error sincronizando borrado con SQL Server:', e);
      await fetchAPIData();
    }
  }
};

window.removeOperador = async function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert('Solo el Administrador o el Gerente pueden eliminar operadores.');
    return;
  }
  if (confirm('¿Estás seguro de eliminar este operador?')) {
    operadores = operadores.filter(o => String(o.id) !== String(id));
    renderCatalogosTables();
    try {
      await deleteFromSQLServer('operadores', id);
      await fetchAPIData();
    } catch (e) {
      console.warn('[removeOperador] Error sincronizando borrado con SQL Server:', e);
      await fetchAPIData();
    }
  }
};

window.removeVendedor = async function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert('Solo el Administrador o el Gerente pueden eliminar vendedores.');
    return;
  }
  if (confirm('¿Estás seguro de eliminar este vendedor?')) {
    vendedores = vendedores.filter(v => String(v.id) !== String(id));
    renderCatalogosTables();
    try {
      await deleteFromSQLServer('vendedores', id);
      await fetchAPIData();
    } catch (e) {
      console.warn('[removeVendedor] Error sincronizando borrado con SQL Server:', e);
      await fetchAPIData();
    }
  }
};

window.removeProveedor = async function(id) {
  if (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente') {
    alert('Solo el Administrador o el Gerente pueden eliminar proveedores.');
    return;
  }
  if (confirm('¿Estás seguro de eliminar este proveedor?')) {
    proveedores = proveedores.filter(p => String(p.id) !== String(id));
    renderCatalogosTables();
    try {
      await deleteFromSQLServer('proveedores', id);
      await fetchAPIData();
    } catch (e) {
      console.warn('[removeProveedor] Error sincronizando borrado con SQL Server:', e);
      await fetchAPIData();
    }
  }
};

window.clearCatalogosData = async function() {
  if (!currentUser || (currentUser.rol !== 'Administrador' && currentUser.rol !== 'Gerente')) {
    alert("Solo el Administrador o el Gerente pueden limpiar los catálogos.");
    return;
  }
  
  if (confirm("¿Estás seguro de borrar los catálogos de prueba? Esta acción limpiará los registros en SQL Server para que queden únicamente los que tú des de alta desde cero.\n\n(Se conservará tu usuario Administrador actual para no perder el acceso al sistema).")) {
    clientes = [];
    operadores = [];
    vendedores = [];
    proveedores = [];

    renderCatalogosTables();
    refreshAllModuleDropdowns();

    try {
      if (!SQL_TUNNEL_BASE) await resolveServerURL();
      await fetch(`${SQL_TUNNEL_BASE}/api/catalogos/limpiar`, { method: 'POST' });
      await fetchAPIData();
      alert("Catálogos limpiados con éxito en SQL Server.");
    } catch (e) {
      console.warn('[clearCatalogosData] Falló POST a SQL Server:', e);
      alert("Catálogos limpiados localmente.");
    }
  }
};

// --- 9. VIEW: REPORTES ---
function setupReportesView() {
  fillSelect('rep-vendedor', vendedores, v => v.nombre, true);
  fillSelect('rep-sucursal', sucursales, s => s.nombre, true);
  fillSelect('rep-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);
  fillSelect('rep-proveedor', proveedores, p => p.nombre, true);

  fillSelect('stats-vendedor', vendedores, v => v.nombre, true);
  fillSelect('stats-sucursal', sucursales, s => s.nombre, true);
  fillSelect('stats-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);
  fillSelect('stats-proveedor', proveedores, p => p.nombre, true);

  // Sincronización bi-direccional de los 7 filtros entre buscador general y estadísticas
  const syncPairs = [
    ['rep-vendedor', 'stats-vendedor'],
    ['rep-sucursal', 'stats-sucursal'],
    ['rep-cliente', 'stats-cliente'],
    ['rep-proveedor', 'stats-proveedor'],
    ['rep-tipo-nota', 'stats-tipo-nota'],
    ['rep-fecha-inicio', 'stats-fecha-inicio'],
    ['rep-fecha-fin', 'stats-fecha-fin']
  ];

  syncPairs.forEach(([id1, id2]) => {
    const el1 = document.getElementById(id1);
    const el2 = document.getElementById(id2);
    if (el1 && el2) {
      const syncValues = (from, to) => {
        if (to.value !== from.value) {
          to.value = from.value;
        }
        generateReport();
        calculateAndRenderStatistics();
      };
      el1.addEventListener('change', () => syncValues(el1, el2));
      el1.addEventListener('input', () => syncValues(el1, el2));
      el2.addEventListener('change', () => syncValues(el2, el1));
      el2.addEventListener('input', () => syncValues(el2, el1));
    }
  });

  const adminAndGerentes = usuarios.filter(u => u.email && (u.rol === 'Administrador' || u.rol === 'Gerente' || u.rol === 'Contabilidad'));
  if (adminAndGerentes.length > 0) {
    fillSelect('rep-email-target', adminAndGerentes, u => `${u.nombre} (${u.rol}) - ${u.email}`, false);
  }

  // Pestañas
  const tabGeneral = document.getElementById('tab-rep-general');
  const tabStats = document.getElementById('tab-rep-statistics');
  const tabCuadreSap = document.getElementById('tab-rep-cuadre-sap');
  const panelGeneral = document.getElementById('panel-rep-general');
  const panelStats = document.getElementById('panel-rep-statistics');
  const panelCuadreSap = document.getElementById('panel-rep-cuadre-sap');

  const activateRepTab = (activeBtn, activePanel) => {
    [tabGeneral, tabStats, tabCuadreSap].forEach(t => {
      if (!t) return;
      t.style.borderBottom = 'none';
      t.style.color = 'var(--text-muted)';
      t.style.fontWeight = '600';
    });
    [panelGeneral, panelStats, panelCuadreSap].forEach(p => {
      if (p) p.classList.add('hidden');
    });
    if (activeBtn) {
      activeBtn.style.borderBottom = '3px solid var(--accent-color)';
      activeBtn.style.color = 'var(--primary-color)';
      activeBtn.style.fontWeight = '700';
    }
    if (activePanel) activePanel.classList.remove('hidden');
  };

  if (tabGeneral && tabStats && panelGeneral && panelStats) {
    tabGeneral.addEventListener('click', (e) => {
      e.preventDefault();
      activateRepTab(tabGeneral, panelGeneral);
      generateReport();
    });

    tabStats.addEventListener('click', (e) => {
      e.preventDefault();
      activateRepTab(tabStats, panelStats);
      calculateAndRenderStatistics();
    });

    if (tabCuadreSap && panelCuadreSap) {
      tabCuadreSap.addEventListener('click', (e) => {
        e.preventDefault();
        activateRepTab(tabCuadreSap, panelCuadreSap);
        ensureDefaultCuadreSapDates();
        renderCuadreSapReport();
      });
    }
  }

  fillSelect('sap-sucursal', sucursales, s => s.nombre, true);
  fillSelect('sap-cliente', clientes, c => `[${c.codigoInterno}] ${c.nombre}`, true);

  ['sap-tipo-nota', 'sap-sucursal', 'sap-cliente', 'sap-fecha-inicio', 'sap-fecha-fin', 'sap-incluir-canceladas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => renderCuadreSapReport());
    }
  });

  document.getElementById('btn-generate-report')?.addEventListener('click', () => {
    generateReport();
  });

  document.getElementById('btn-print-report')?.addEventListener('click', () => {
    printReportResults();
  });

  const btnEmailReport = document.getElementById('btn-send-email-report');
  if (btnEmailReport) {
    btnEmailReport.addEventListener('click', (e) => {
      e.preventDefault();
      sendEmailReport();
    });
  }

  const btnCalcStats = document.getElementById('btn-calculate-stats');
  if (btnCalcStats) {
    btnCalcStats.addEventListener('click', () => {
      calculateAndRenderStatistics();
    });
  }

  // Asignar listeners directos a todos los inputs por si alguno no está sincronizado
  const allFilterIds = [
    'rep-tipo-nota', 'rep-proveedor', 'rep-vendedor', 'rep-sucursal', 'rep-cliente', 'rep-fecha-inicio', 'rep-fecha-fin',
    'stats-tipo-nota', 'stats-proveedor', 'stats-vendedor', 'stats-sucursal', 'stats-cliente', 'stats-fecha-inicio', 'stats-fecha-fin'
  ];
  allFilterIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => {
        generateReport();
        calculateAndRenderStatistics();
      });
      el.addEventListener('input', () => {
        generateReport();
        calculateAndRenderStatistics();
      });
    }
  });

  // Ejecutar render inicial completo de vistas
  generateReport();
  calculateAndRenderStatistics();
  ensureDefaultCuadreSapDates();
  renderCuadreSapReport();
}

// --- REPORTE 1 A 1 PARA CUADRE CONTRA SAP (IMPORTE, IVA, IEPS, TOTAL NETO) ---
function getNotaTaxBreakdown(n) {
  const nTotal = parseFloat(n.total || n.monto_total || n.montoTotal || n.importeDescuento || 0) || 0;
  if (!isNoteTipoMatch(n, 'Fisico')) {
    return { importe: nTotal, iva: 0, ieps: 0, total: nTotal };
  }
  let nSub = parseFloat(n.subtotal) || 0;
  let nIva = n.iva !== undefined && n.iva !== null ? (parseFloat(n.iva) || 0) : null;
  let nIeps = n.ieps !== undefined && n.ieps !== null ? (parseFloat(n.ieps) || 0) : null;

  if ((nIva === null && nIeps === null) || (Array.isArray(n.productos) && n.productos.length > 0 && nIva === 0 && nIeps === 0 && Math.abs(nSub - nTotal) < 0.01)) {
    let calcSub = 0;
    let calcIva = 0;
    let calcIeps = 0;
    (n.productos || []).forEach(p => {
      if (!p) return;
      const subRow = (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);
      const hasIva = p.hasIva !== undefined ? !!p.hasIva : true;
      const hasIeps = p.hasIeps !== undefined ? !!p.hasIeps : false;
      calcSub += subRow;
      if (hasIva) calcIva += subRow * 0.16;
      if (hasIeps) calcIeps += subRow * 0.08;
    });
    if (nIva === null || (nIva === 0 && calcIva > 0)) nIva = calcIva;
    if (nIeps === null || (nIeps === 0 && calcIeps > 0)) nIeps = calcIeps;
    if (calcSub > 0 && (nSub <= 0 || Math.abs(nSub - nTotal) < 0.01)) nSub = calcSub;
  }

  nIva = Math.round((nIva || 0) * 100) / 100;
  nIeps = Math.round((nIeps || 0) * 100) / 100;
  if (nSub <= 0 || (Math.abs(nSub - nTotal) < 0.01 && (nIva > 0 || nIeps > 0))) {
    nSub = Math.max(0, Math.round((nTotal - nIva - nIeps) * 100) / 100);
  } else {
    nSub = Math.round(nSub * 100) / 100;
  }
  return { importe: nSub, iva: nIva, ieps: nIeps, total: Math.round(nTotal * 100) / 100 };
}

function ensureDefaultCuadreSapDates() {
  const fIniEl = document.getElementById('sap-fecha-inicio');
  const fFinEl = document.getElementById('sap-fecha-fin');
  if (!fIniEl || !fFinEl) return;
  if (fIniEl.value || fFinEl.value || fIniEl.dataset.userTouched === 'true') return;

  const curMes = localMonthStr();
  const hasThisMonth = (notas || []).some(n =>
    isNoteTipoMatch(n, 'Fisico') &&
    getNotaDisplayState(n) !== 'Cancelada' &&
    String(n.fechaEmision || '').startsWith(curMes)
  );
  setCuadreSapPeriod(hasThisMonth ? 'mes_actual' : 'mes_anterior', false);
}

window.setCuadreSapPeriod = function(period, triggerRender = true) {
  const fIniEl = document.getElementById('sap-fecha-inicio');
  const fFinEl = document.getElementById('sap-fecha-fin');
  if (!fIniEl || !fFinEl) return;
  fIniEl.dataset.userTouched = 'true';

  const now = new Date();
  if (period === 'mes_actual') {
    const y = now.getFullYear();
    const m = now.getMonth();
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    fIniEl.value = localDateStr(first);
    fFinEl.value = localDateStr(last);
  } else if (period === 'mes_anterior') {
    const y = now.getFullYear();
    const m = now.getMonth() - 1;
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    fIniEl.value = localDateStr(first);
    fFinEl.value = localDateStr(last);
  } else {
    fIniEl.value = '';
    fFinEl.value = '';
  }
  if (triggerRender) renderCuadreSapReport();
};

function getCuadreSapFilteredData() {
  const tipoSel = document.getElementById('sap-tipo-nota')?.value ?? 'Fisico';
  const sucId = document.getElementById('sap-sucursal')?.value || '';
  const cliId = document.getElementById('sap-cliente')?.value || '';
  const fInicio = document.getElementById('sap-fecha-inicio')?.value || '';
  const fFin = document.getElementById('sap-fecha-fin')?.value || '';
  const incluirCanceladas = !!document.getElementById('sap-incluir-canceladas')?.checked;

  let base = (notas || []).filter(n => {
    if (tipoSel && !isNoteTipoMatch(n, tipoSel)) return false;
    if (sucId && !isNoteSucursalMatch(n, sucId)) return false;
    if (cliId && !isNoteClienteMatch(n, cliId)) return false;
    if ((fInicio || fFin) && !isNoteDateMatch(n, fInicio, fFin)) return false;
    if (currentUser && currentUser.rol === 'Gerente' && n.sucursalId && n.sucursalId !== currentUser.sucursalId) return false;
    return true;
  });

  // Ordenar por Folio ascendente para cuadrar 1 a 1 en orden consecutivo contra SAP
  base.sort((a, b) => (parseInt(a.folio, 10) || 0) - (parseInt(b.folio, 10) || 0));

  const canceladasCount = base.filter(n => getNotaDisplayState(n) === 'Cancelada').length;
  const rows = incluirCanceladas ? base : base.filter(n => getNotaDisplayState(n) !== 'Cancelada');

  let sumImporte = 0;
  let sumIva = 0;
  let sumIeps = 0;
  let sumNeto = 0;
  let activasCount = 0;

  const enriched = rows.map(n => {
    const st = getNotaDisplayState(n);
    const isCancelada = st === 'Cancelada';
    const tax = getNotaTaxBreakdown(n);
    const cli = (clientes || []).find(c => String(c.id) === String(n.clienteId));
    const suc = (sucursales || []).find(s => String(s.id) === String(n.sucursalId));
    const ven = getNoteEffectiveVendorObj(n);
    const facturasStr = (Array.isArray(n.facturas) && n.facturas.length > 0)
      ? n.facturas.map(f => typeof f === 'object' ? f.numero : f).filter(Boolean).join(', ')
      : (n.factura || '');

    if (!isCancelada) {
      activasCount++;
      sumImporte += tax.importe;
      sumIva += tax.iva;
      sumIeps += tax.ieps;
      sumNeto += tax.total;
    }

    return {
      nota: n,
      folioLabel: `${n.folio || ''}${n.serie ? '-' + n.serie : ''}`,
      fechaEmision: String(n.fechaEmision || '').substring(0, 10),
      fechaAplicacion: String(n.fechaAplicacion || n.fechaEmision || '').substring(0, 10),
      tipoLabel: isNoteTipoMatch(n, 'Fisico') ? 'Física' : 'Financiera',
      sucursalNombre: suc ? suc.nombre : (n.sucursalNombre || n.sucursalId || 'N/A'),
      clienteNombre: cli ? cli.nombre : (n.clienteNombre || 'Cliente General'),
      vendedorNombre: ven ? ven.nombre : 'N/A',
      facturas: facturasStr,
      estado: st,
      isCancelada,
      importe: tax.importe,
      iva: tax.iva,
      ieps: tax.ieps,
      total: tax.total
    };
  });

  return {
    rows: enriched,
    activasCount,
    canceladasCount,
    sumImporte: Math.round(sumImporte * 100) / 100,
    sumIva: Math.round(sumIva * 100) / 100,
    sumIeps: Math.round(sumIeps * 100) / 100,
    sumNeto: Math.round(sumNeto * 100) / 100,
    periodoText: (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Todo el Historial',
    tipoLabel: tipoSel === 'Fisico' ? 'Notas Físicas' : (tipoSel === 'Financiero' ? 'Notas Financieras' : 'Todas las Notas')
  };
}

window.renderCuadreSapReport = function() {
  const tbody = document.querySelector('#table-rep-cuadre-sap tbody');
  const tfoot = document.getElementById('tfoot-rep-cuadre-sap');
  if (!tbody) return;

  const data = getCuadreSapFilteredData();
  window._lastCuadreSapData = data;

  const elCount = document.getElementById('sap-kpi-count');
  const elCanc = document.getElementById('sap-kpi-canceladas');
  const elImp = document.getElementById('sap-kpi-importe');
  const elIva = document.getElementById('sap-kpi-iva');
  const elIeps = document.getElementById('sap-kpi-ieps');
  const elNeto = document.getElementById('sap-kpi-neto');

  if (elCount) elCount.textContent = data.activasCount;
  if (elCanc) elCanc.textContent = `${data.canceladasCount} cancelada(s) excluida(s) de totales`;
  if (elImp) elImp.textContent = formatCurrency(data.sumImporte);
  if (elIva) elIva.textContent = formatCurrency(data.sumIva);
  if (elIeps) elIeps.textContent = formatCurrency(data.sumIeps);
  if (elNeto) elNeto.textContent = formatCurrency(data.sumNeto);

  tbody.innerHTML = '';
  if (data.rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding:22px; color:var(--text-muted);">No hay notas para los filtros seleccionados. Usa los botones <strong>Mes Anterior</strong>, <strong>Este Mes</strong> o <strong>Todo</strong> arriba.</td></tr>`;
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

  data.rows.forEach((r, idx) => {
    const tr = document.createElement('tr');
    const strike = r.isCancelada ? 'text-decoration:line-through; color:#94a3b8;' : '';
    if (r.isCancelada) tr.style.backgroundColor = '#f8fafc';
    tr.innerHTML = `
      <td style="text-align:center; color:#64748b; font-weight:600;">${idx + 1}</td>
      <td><strong style="${strike}">${escapeHtmlAttr(r.folioLabel)}</strong></td>
      <td style="white-space:nowrap; ${strike}">${escapeHtmlAttr(r.fechaEmision)}</td>
      <td style="${strike}">${escapeHtmlAttr(r.clienteNombre)}</td>
      <td style="font-family:monospace; font-size:11.5px; ${strike}">${escapeHtmlAttr(r.facturas || '-')}</td>
      <td><span class="badge badge-${r.estado.toLowerCase()}">${escapeHtmlAttr(r.estado)}</span></td>
      <td style="text-align:right; font-weight:600; ${strike}">${formatCurrency(r.importe)}</td>
      <td style="text-align:right; color:#0284c7; font-weight:600; ${strike}">${formatCurrency(r.iva)}</td>
      <td style="text-align:right; color:#b45309; font-weight:600; ${strike}">${formatCurrency(r.ieps)}</td>
      <td style="text-align:right; font-weight:800; color:${r.isCancelada ? '#94a3b8' : 'var(--danger-color)'}; ${strike}">${formatCurrency(r.total)}</td>
      <td style="text-align:center;">
        <button type="button" class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${escapeHtmlAttr(r.nota.id)}')" title="Ver productos y detalle de esta nota" style="padding:2px 8px;">
          <i class="fa-solid fa-eye"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  if (tfoot) {
    tfoot.innerHTML = `
      <tr style="background:#f1f5f9; border-top:2px solid #0f172a; font-weight:800; font-size:13px;">
        <td colspan="6" style="text-align:right; padding:10px 8px;">TOTALES ACTIVOS (${data.activasCount} NOTAS):</td>
        <td style="text-align:right; padding:10px 8px; color:#0f172a;">${formatCurrency(data.sumImporte)}</td>
        <td style="text-align:right; padding:10px 8px; color:#0284c7;">${formatCurrency(data.sumIva)}</td>
        <td style="text-align:right; padding:10px 8px; color:#b45309;">${formatCurrency(data.sumIeps)}</td>
        <td style="text-align:right; padding:10px 8px; color:#dc2626; font-size:14px;">${formatCurrency(data.sumNeto)}</td>
        <td></td>
      </tr>
    `;
  }
};

window.exportCuadreSapToCSV = function() {
  const data = getCuadreSapFilteredData();
  if (!data.rows || data.rows.length === 0) {
    alert('No hay notas en la lista actual para exportar.');
    return;
  }
  const fechaHoy = localDateStr();
  const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;

  let csv = '\uFEFF';
  csv += 'CASA AYALA - REPORTE DE CUADRE 1 A 1 CONTRA SAP\n';
  csv += `Tipo,${q(data.tipoLabel)},Periodo,${q(data.periodoText)},Fecha Descarga,${fechaHoy}\n\n`;
  csv += '#,Folio,Fecha Emision,Fecha Aplicacion,Tipo,Sucursal,Cliente,Facturas,Vendedor,Estado,Importe (Subtotal),IVA (16%),IEPS (8%),Total Neto,Cuadre SAP (OK/Dif)\n';

  data.rows.forEach((r, idx) => {
    csv += [
      idx + 1,
      q(r.folioLabel),
      r.fechaEmision,
      r.fechaAplicacion,
      q(r.tipoLabel),
      q(r.sucursalNombre),
      q(r.clienteNombre),
      q(r.facturas),
      q(r.vendedorNombre),
      q(r.estado),
      r.isCancelada ? '0.00' : r.importe.toFixed(2),
      r.isCancelada ? '0.00' : r.iva.toFixed(2),
      r.isCancelada ? '0.00' : r.ieps.toFixed(2),
      r.isCancelada ? '0.00' : r.total.toFixed(2),
      '""'
    ].join(',') + '\n';
  });

  csv += `\n,TOTALES ACTIVOS (${data.activasCount} notas),,,,,,,,,${data.sumImporte.toFixed(2)},${data.sumIva.toFixed(2)},${data.sumIeps.toFixed(2)},${data.sumNeto.toFixed(2)},\n`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CasaAyala_Cuadre_SAP_1a1_${fechaHoy}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

window.printCuadreSapReport = function() {
  const data = getCuadreSapFilteredData();
  if (!data.rows || data.rows.length === 0) {
    alert('No hay notas en la lista actual para imprimir.');
    return;
  }
  const printArea = document.getElementById('print-area');
  if (!printArea) return;

  printArea.innerHTML = '';
  const div = document.createElement('div');
  div.style.padding = '16px';
  div.style.fontFamily = 'Inter, sans-serif';
  div.style.color = '#000';

  div.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0284c7; padding-bottom:8px; margin-bottom:12px;">
      <div>
        <h2 style="margin:0; font-size:16px; color:#0f172a;">CASA AYALA — CUADRE DE NOTAS DE CRÉDITO 1 A 1 (SAP)</h2>
        <div style="font-size:11px; color:#334155; font-weight:600;">${escapeHtmlAttr(data.tipoLabel)} | Desglose por Folio: Importe, IVA (16%), IEPS (8%) y Total Neto</div>
      </div>
      <div style="text-align:right; font-size:10.5px;">
        <div><strong>Período:</strong> ${escapeHtmlAttr(data.periodoText)}</div>
        <div><strong>Fecha Emisión:</strong> ${localDateStr()}</div>
        <div><strong>Notas Activas:</strong> ${data.activasCount} (${data.canceladasCount} canceladas excluidas)</div>
      </div>
    </div>

    <table style="width:100%; border-collapse:collapse; font-size:9.5px; margin-bottom:14px;">
      <thead>
        <tr style="background:#e0f2fe; border:1px solid #000;">
          <th style="padding:5px 4px; border:1px solid #000; text-align:center; width:24px;">#</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:left; width:58px;">Folio</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:left; width:66px;">Fecha</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:left;">Cliente</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:left; width:70px;">Factura(s)</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:right; width:74px;">Importe</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:right; width:66px;">IVA</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:right; width:66px;">IEPS</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:right; width:78px;">Total Neto</th>
          <th style="padding:5px 4px; border:1px solid #000; text-align:center; width:40px;">SAP</th>
        </tr>
      </thead>
      <tbody>
        ${data.rows.map((r, idx) => {
          const stCss = r.isCancelada ? 'text-decoration:line-through; color:#64748b; background:#f8fafc;' : '';
          return `
            <tr style="border:1px solid #cbd5e1; page-break-inside:avoid; ${stCss}">
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:center;">${idx + 1}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; font-weight:bold;">${escapeHtmlAttr(r.folioLabel)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1;">${escapeHtmlAttr(r.fechaEmision)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1;">${escapeHtmlAttr(r.clienteNombre)}${r.isCancelada ? ' [CANCELADA]' : ''}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; font-family:monospace;">${escapeHtmlAttr(r.facturas || '-')}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:right;">${formatCurrency(r.importe)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:right;">${formatCurrency(r.iva)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:right;">${formatCurrency(r.ieps)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:right; font-weight:bold;">${formatCurrency(r.total)}</td>
              <td style="padding:4px; border:1px solid #cbd5e1; text-align:center;">&#9744;</td>
            </tr>
          `;
        }).join('')}
      </tbody>
      <tfoot>
        <tr style="background:#f1f5f9; border:2px solid #000; font-weight:bold; font-size:10.5px;">
          <td colspan="5" style="padding:6px 4px; border:1px solid #000; text-align:right;">TOTALES ACTIVOS (${data.activasCount} NOTAS):</td>
          <td style="padding:6px 4px; border:1px solid #000; text-align:right;">${formatCurrency(data.sumImporte)}</td>
          <td style="padding:6px 4px; border:1px solid #000; text-align:right;">${formatCurrency(data.sumIva)}</td>
          <td style="padding:6px 4px; border:1px solid #000; text-align:right;">${formatCurrency(data.sumIeps)}</td>
          <td style="padding:6px 4px; border:1px solid #000; text-align:right; color:#dc2626;">${formatCurrency(data.sumNeto)}</td>
          <td style="padding:6px 4px; border:1px solid #000;"></td>
        </tr>
      </tfoot>
    </table>
  `;

  printArea.appendChild(div);
  window.print();
};

// --- FUNCIONES GLOBALIZADAS: EXPORTACIÓN A EXCEL / CSV Y RECORDATORIOS WHATSAPP ---
window.exportReportToCSV = function() {
  window.exportStatisticsToCSV();
};

window.exportStatisticsToCSV = function() {
  const fInicio = document.getElementById('stats-fecha-inicio')?.value || document.getElementById('rep-fecha-inicio')?.value || '';
  const fFin = document.getElementById('stats-fecha-fin')?.value || document.getElementById('rep-fecha-fin')?.value || '';
  const vSelId = document.getElementById('stats-vendedor')?.value || document.getElementById('rep-vendedor')?.value || '';
  const sSelId = document.getElementById('stats-sucursal')?.value || document.getElementById('rep-sucursal')?.value || '';
  const cSelId = document.getElementById('stats-cliente')?.value || document.getElementById('rep-cliente')?.value || '';
  const pSelId = document.getElementById('stats-proveedor')?.value || document.getElementById('rep-proveedor')?.value || '';
  const tSelVal = document.getElementById('stats-tipo-nota')?.value || document.getElementById('rep-tipo-nota')?.value || '';

  const vObj = vendedores.find(v => v.id === vSelId);
  const sObj = sucursales.find(s => s.id === sSelId);
  const cObj = clientes.find(c => c.id === cSelId);
  const pObj = proveedores.find(p => p.id === pSelId);

  const filtroVendedorText = vObj ? vObj.nombre : 'Todos los Vendedores';
  const filtroSucursalText = sObj ? sObj.nombre : 'Todas las Sucursales';
  const filtroClienteText = cObj ? `[${cObj.codigoInterno}] ${cObj.nombre}` : 'Todos los Clientes';
  const filtroProveedorText = pObj ? pObj.nombre : 'Todos los Proveedores';
  const filtroTipoText = tSelVal === 'Fisico' ? 'Notas Físicas' : (tSelVal === 'Financiero' ? 'Notas Financieras' : 'Todos los Tipos');
  const filtroPeriodoText = (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Período Completo Vigente';

  // 1. Filtrar notas físicas
  let fisicas = [];
  if (!tSelVal || tSelVal === 'Fisico') {
    fisicas = notas.filter(n => n.tipo === 'Fisico' && getNotaDisplayState(n) !== 'Cancelada' && getNotaDisplayState(n) !== 'Borrador');
    if (fInicio || fFin) fisicas = fisicas.filter(n => isNoteDateMatch(n, fInicio, fFin));
    if (vSelId) fisicas = fisicas.filter(n => isNoteVendorMatch(n, vSelId));
    if (sSelId) fisicas = fisicas.filter(n => isNoteSucursalMatch(n, sSelId));
    if (cSelId) fisicas = fisicas.filter(n => isNoteClienteMatch(n, cSelId));
    if (pSelId) fisicas = fisicas.filter(n => isNoteProveedorMatch(n, pSelId));
  }

  // 2. Filtrar notas financieras
  let financieras = [];
  if (!tSelVal || tSelVal === 'Financiero') {
    financieras = notas.filter(n => n.tipo === 'Financiero' && getNotaDisplayState(n) !== 'Cancelada' && getNotaDisplayState(n) !== 'Borrador');
    if (fInicio || fFin) financieras = financieras.filter(n => isNoteDateMatch(n, fInicio, fFin));
    if (vSelId) financieras = financieras.filter(n => isNoteVendorMatch(n, vSelId));
    if (sSelId) financieras = financieras.filter(n => isNoteSucursalMatch(n, sSelId));
    if (cSelId) financieras = financieras.filter(n => isNoteClienteMatch(n, cSelId));
    if (pSelId) financieras = financieras.filter(n => isNoteProveedorMatch(n, pSelId));
  }

  const totalNotasFisicas = fisicas.length;
  const totalVolumenFisico = fisicas.reduce((sum, n) => {
    return sum + (n.productos ? n.productos.reduce((s, p) => s + (parseFloat(p.cantidad) || 0), 0) : 0);
  }, 0);
  const totalMontoFisico = fisicas.reduce((sum, n) => sum + (parseFloat(n.total) || 0), 0);

  const totalNotasFinancieras = financieras.length;
  const totalMontoFinanciero = financieras.reduce((sum, n) => sum + (parseFloat(n.total || n.importeDescuento) || 0), 0);
  const totalMontoCombinado = totalMontoFisico + totalMontoFinanciero;

  // Productos más devueltos
  const prodMap = {};
  const historyRows = [];
  fisicas.forEach(n => {
    const cli = clientes.find(c => c.id === n.clienteId);
    const cliNombre = cli ? cli.nombre : (n.clienteNombre || 'Cliente General');
    const ven = getNoteEffectiveVendorObj(n);
    const venNombre = ven ? ven.nombre : (n.vendedorNombre || 'Vendedor');

    if (n.productos && n.productos.length > 0) {
      n.productos.forEach(p => {
        const code = p.codigo || 'N/A';
        const desc = p.descripcion || 'Sin descripción';
        const rowTotal = (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);

        if (!prodMap[code]) {
          prodMap[code] = { codigo: code, descripcion: desc, count: 0, cantidad: 0, total: 0 };
        }
        prodMap[code].count++;
        prodMap[code].cantidad += (parseFloat(p.cantidad) || 0);
        prodMap[code].total += rowTotal;

        historyRows.push({
          folio: `${n.folio}-${n.serie}`,
          fecha: n.fechaEmision ? String(n.fechaEmision).substring(0, 10) : '',
          cliente: cliNombre,
          vendedor: venNombre,
          codigo: code,
          descripcion: desc,
          cantidad: p.cantidad || 0,
          causa: p.causa || 'N/A',
          unitario: p.unitario || 0,
          total: rowTotal
        });
      });
    }
  });

  const topProducts = Object.values(prodMap).sort((a, b) => b.total - a.total);

  // Vendedores en el filtro
  let vendsList = vendedores.filter(v => !v.eliminado);
  if (currentUser && currentUser.rol === 'Gerente') {
    vendsList = vendsList.filter(v => v.sucursalId === currentUser.sucursalId);
  }
  if (vSelId) {
    vendsList = vendsList.filter(v => v.id === vSelId);
  }

  const currentMes = fInicio ? fInicio.substring(0, 7) : new Date().toISOString().substring(0, 7);
  const vendsBreakdown = vendsList.map(v => {
    const suc = sucursales.find(s => s.id === v.sucursalId);
    let ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, v.id) && p.mes === currentMes);
    if (!ppto) {
      const sellerPptos = presupuestos.filter(p => matchSellerIdOrName(p.vendedorId, v.id));
      if (sellerPptos.length > 0) ppto = sellerPptos[sellerPptos.length - 1];
    }
    const limite = ppto ? (parseFloat(ppto.limite) || 0) : 0;
    
    const vendorFisicas = fisicas.filter(n => isNoteVendorMatch(n, v.id));
    const countFis = vendorFisicas.length;
    const montoFis = vendorFisicas.reduce((s, n) => s + (parseFloat(n.total) || 0), 0);

    const vendorFinancieras = financieras.filter(n => isNoteVendorMatch(n, v.id));
    const countFin = vendorFinancieras.length;
    const consFin = vendorFinancieras.reduce((s, n) => s + (parseFloat(n.total || n.importeDescuento) || 0), 0);
    const disponible = Math.max(0, limite - consFin);
    const pct = limite > 0 ? (consFin / limite) * 100 : 0;

    return {
      vendedor: v.nombre,
      sucursal: suc ? suc.nombre : 'N/A',
      countFis,
      montoFis,
      countFin,
      consFin,
      limite,
      disponible,
      pct
    };
  });

  // Rankings: Clientes y Vendedores
  const clientMap = {};
  const sellerMap = {};
  fisicas.forEach(n => {
    const cli = clientes.find(c => c.id === n.clienteId);
    const cliNombre = cli ? cli.nombre : (n.clienteNombre || 'Cliente General');
    const ven = getNoteEffectiveVendorObj(n);
    const venNombre = ven ? ven.nombre : (n.vendedorNombre || 'Vendedor');

    if (!clientMap[n.clienteId || cliNombre]) {
      clientMap[n.clienteId || cliNombre] = { nombre: cliNombre, count: 0, total: 0 };
    }
    clientMap[n.clienteId || cliNombre].count++;
    clientMap[n.clienteId || cliNombre].total += (parseFloat(n.total) || 0);

    if (!sellerMap[n.vendedorId || venNombre]) {
      sellerMap[n.vendedorId || venNombre] = { nombre: venNombre, count: 0, total: 0 };
    }
    sellerMap[n.vendedorId || venNombre].count++;
    sellerMap[n.vendedorId || venNombre].total += (parseFloat(n.total) || 0);
  });

  const topClients = Object.values(clientMap).sort((a, b) => b.total - a.total);
  const topSellers = Object.values(sellerMap).sort((a, b) => b.total - a.total);

  // UTF-8 BOM
  let csvContent = "\uFEFF";
  csvContent += "CASA AYALA DEL NOROESTE S.A. DE C.V.\n";
  csvContent += "REPORTE UNIFICADO DE NOTAS DE CRÉDITO Y RANKING DE ESTADÍSTICAS\n";
  csvContent += `Filtros Aplicados: Periodo: ${filtroPeriodoText} | Tipo: ${filtroTipoText} | Vendedor: ${filtroVendedorText} | Sucursal: ${filtroSucursalText} | Cliente: ${filtroClienteText} | Proveedor: ${filtroProveedorText}\n`;
  csvContent += `Fecha de Descarga: ${new Date().toLocaleString('es-MX')}\n\n`;

  csvContent += "=== RESUMEN GLOBAL DEL EJERCICIO ===\n";
  csvContent += "Concepto,Cantidad / Notas,Volumen Piezas,Monto Total ($ MXN)\n";
  csvContent += `"Notas Credito Fisicas (Devolucion Mercancia)",${totalNotasFisicas},${totalVolumenFisico},${totalMontoFisico.toFixed(2)}\n`;
  csvContent += `"Notas Credito Financieras (Descuentos)",${totalNotasFinancieras},N/A,${totalMontoFinanciero.toFixed(2)}\n`;
  csvContent += `"TOTAL COMBINADO DEL EJERCICIO",${totalNotasFisicas + totalNotasFinancieras},N/A,${totalMontoCombinado.toFixed(2)}\n\n`;

  csvContent += "=== 1. RANKING DE PRODUCTOS MAS DEVUELTOS ===\n";
  csvContent += "Codigo Producto,Descripcion,Incidencias Devolucion,Volumen Devuelto,Monto Total ($ MXN)\n";
  topProducts.forEach(p => {
    csvContent += `"${p.codigo}","${p.descripcion.replace(/"/g, '""')}",${p.count},${p.cantidad},${p.total.toFixed(2)}\n`;
  });
  csvContent += "\n";

  csvContent += "=== 2. RANKING DE CLIENTES QUE MAS DEVUELVEN ===\n";
  csvContent += "Cliente,Notas Devolucion,Monto Total ($ MXN)\n";
  topClients.forEach(c => {
    csvContent += `"${c.nombre.replace(/"/g, '""')}",${c.count},${c.total.toFixed(2)}\n`;
  });
  csvContent += "\n";

  csvContent += "=== 3. RANKING DE VENDEDORES CON MAS INCIDENCIAS ===\n";
  csvContent += "Vendedor,Notas Incidencia,Monto Total ($ MXN)\n";
  topSellers.forEach(s => {
    csvContent += `"${s.nombre.replace(/"/g, '""')}",${s.count},${s.total.toFixed(2)}\n`;
  });
  csvContent += "\n";

  csvContent += "=== 4. DESGLOSE INDIVIDUAL POR VENDEDOR Y PRESUPUESTO ===\n";
  csvContent += "Vendedor,Sucursal,Notas Fisicas,Total Fisico ($),Notas Financieras,Consumo Financiero ($),Presupuesto Asignado ($),Disponible Restante ($),% Consumo\n";
  vendsBreakdown.forEach(v => {
    csvContent += `"${v.vendedor}","${v.sucursal}",${v.countFis},${v.montoFis.toFixed(2)},${v.countFin},${v.consFin.toFixed(2)},${v.limite.toFixed(2)},${v.disponible.toFixed(2)},${v.pct.toFixed(1)}%\n`;
  });
  csvContent += "\n";

  csvContent += "=== 5. HISTORIAL DETALLADO DE NOTAS E INCIDENCIAS ===\n";
  csvContent += "Folio,Fecha,Cliente,Vendedor,Codigo,Descripcion Producto,Cantidad,Causa,Precio Unitario ($),Total ($)\n";
  historyRows.forEach(h => {
    csvContent += `"${h.folio}","${h.fecha}","${h.cliente}","${h.vendedor}","${h.codigo}","${h.descripcion.replace(/"/g, '""')}",${h.cantidad},"${h.causa}",${h.unitario.toFixed(2)},${h.total.toFixed(2)}\n`;
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Reporte_Unificado_Notas_Estadistica_Casa_Ayala_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

function findUserByVendorNameOrId(vId, vNombre) {
  if (!vNombre && !vId) return null;
  const cleanVNombre = String(vNombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "").trim();
  const cleanVId = String(vId || '').trim();

  return usuarios.find(u => {
    const uId = String(u.id || u.id_usuario || '').trim();
    if (uId && cleanVId && uId === cleanVId) return true;

    const uNombre = String(u.nombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u06ff]/g, "").trim();
    if (uNombre && cleanVNombre && (uNombre.includes(cleanVNombre) || cleanVNombre.includes(uNombre))) return true;

    const uEmail = String(u.email || '').toLowerCase().trim();
    if (uEmail && cleanVNombre && uEmail.includes(cleanVNombre)) return true;

    return false;
  });
}

function calculateAndRenderStatistics() {
  const fInicio = document.getElementById('stats-fecha-inicio')?.value || document.getElementById('rep-fecha-inicio')?.value || '';
  const fFin = document.getElementById('stats-fecha-fin')?.value || document.getElementById('rep-fecha-fin')?.value || '';
  const vSelId = document.getElementById('stats-vendedor')?.value || document.getElementById('rep-vendedor')?.value || '';
  const sSelId = document.getElementById('stats-sucursal')?.value || document.getElementById('rep-sucursal')?.value || '';
  const cSelId = document.getElementById('stats-cliente')?.value || document.getElementById('rep-cliente')?.value || '';
  const pSelId = document.getElementById('stats-proveedor')?.value || document.getElementById('rep-proveedor')?.value || '';
  const tSelVal = document.getElementById('stats-tipo-nota')?.value || document.getElementById('rep-tipo-nota')?.value || '';

  // 1. NOTAS FÍSICAS (excluyendo canceladas de los montos acumulados)
  let filtradasFisicas = [];
  if (!tSelVal || tSelVal === 'Fisico') {
    filtradasFisicas = notas.filter(n => {
      if (!isNoteTipoMatch(n, 'Fisico')) return false;
      if (!isNoteVendorMatch(n, vSelId)) return false;
      if (!isNoteSucursalMatch(n, sSelId)) return false;
      if (!isNoteClienteMatch(n, cSelId)) return false;
      if (!isNoteProveedorMatch(n, pSelId)) return false;
      if (!isNoteDateMatch(n, fInicio, fFin)) return false;
      return true;
    });
  }

  const productStats = {};
  const clientStats = {};
  const sellerStats = {};
  const historyRows = [];

  filtradasFisicas.forEach(n => {
    const isCancelada = getNotaDisplayState(n) === 'Cancelada';
    const cli = clientes.find(c => c.id === n.clienteId);
    const cliNombre = cli ? cli.nombre : 'Cliente Desconocido';
    const ven = getNoteEffectiveVendorObj(n);
    const venNombre = ven ? ven.nombre : 'Vendedor Desconocido';
    const venKey = ven ? ven.id : n.vendedorId;

    if (!isCancelada) {
      // Sumar a clientes si no está cancelada
      if (!clientStats[n.clienteId]) {
        clientStats[n.clienteId] = { nombre: cliNombre, count: 0, total: 0 };
      }
      clientStats[n.clienteId].count++;
      clientStats[n.clienteId].total += n.total;

      // Sumar a vendedores si no está cancelada
      if (!sellerStats[venKey]) {
        sellerStats[venKey] = { nombre: venNombre, count: 0, total: 0 };
      }
      sellerStats[venKey].count++;
      sellerStats[venKey].total += n.total;
    }

    // Procesar productos
    if (n.productos && n.productos.length > 0) {
      n.productos.forEach(p => {
        const prodCode = p.codigo || 'N/A';
        const prodDesc = p.descripcion || 'Sin descripción';
        const rowTotal = isCancelada ? 0 : (p.cantidad * p.unitario);

        if (!isCancelada) {
          if (!productStats[prodCode]) {
            productStats[prodCode] = { codigo: prodCode, descripcion: prodDesc, count: 0, cantidadTotal: 0, montoTotal: 0 };
          }
          productStats[prodCode].count++;
          productStats[prodCode].cantidadTotal += p.cantidad;
          productStats[prodCode].montoTotal += rowTotal;
        }

        // Historial (incluye referencia como Cancelada si corresponde)
        historyRows.push({
          folio: `${n.folio}-${n.serie}`,
          fecha: n.fechaEmision,
          cliente: cliNombre,
          vendedor: venNombre,
          codigo: prodCode,
          descripcion: prodDesc,
          cantidad: p.cantidad,
          causa: isCancelada ? 'CANCELADA' : (p.causa || 'N/A'),
          unitario: p.unitario,
          total: rowTotal,
          isCancelada
        });
      });
    }
  });

  // Renderizar Tablas Físicas
  // A. Productos
  const tbodyProd = document.querySelector('#table-stats-products tbody');
  if (tbodyProd) {
    tbodyProd.innerHTML = '';
    const sortedProds = Object.values(productStats).sort((a, b) => b.montoTotal - a.montoTotal);
    if (sortedProds.length === 0) {
      tbodyProd.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Sin datos</td></tr>`;
    } else {
      sortedProds.forEach(p => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${p.codigo}</strong></td>
          <td style="max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${p.descripcion}">${p.descripcion}</td>
          <td style="text-align: center;">${p.count}</td>
          <td style="text-align: center;">${formatQtyMin2(p.cantidadTotal)}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(p.montoTotal)}</td>
        `;
        tbodyProd.appendChild(tr);
      });
    }
  }

  // B. Clientes Físicos
  const tbodyCli = document.querySelector('#table-stats-clients tbody');
  if (tbodyCli) {
    tbodyCli.innerHTML = '';
    const sortedClis = Object.values(clientStats).sort((a, b) => b.total - a.total);
    if (sortedClis.length === 0) {
      tbodyCli.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Sin datos</td></tr>`;
    } else {
      sortedClis.forEach(c => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${c.nombre}</strong></td>
          <td style="text-align: center;">${c.count}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(c.total)}</td>
        `;
        tbodyCli.appendChild(tr);
      });
    }
  }

  // C. Vendedores Físicos
  const tbodyVen = document.querySelector('#table-stats-sellers tbody');
  if (tbodyVen) {
    tbodyVen.innerHTML = '';
    const sortedVens = Object.values(sellerStats).sort((a, b) => b.count - a.count);
    if (sortedVens.length === 0) {
      tbodyVen.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Sin datos</td></tr>`;
    } else {
      sortedVens.forEach(v => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${v.nombre}</strong></td>
          <td style="text-align: center;">${v.count}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(v.total)}</td>
        `;
        tbodyVen.appendChild(tr);
      });
    }
  }

  // D. Historial Completo de Incidencias
  const tbodyHist = document.querySelector('#table-stats-history tbody');
  if (tbodyHist) {
    tbodyHist.innerHTML = '';
    if (historyRows.length === 0) {
      tbodyHist.innerHTML = `<tr><td colspan="9" style="text-align:center; color:var(--text-muted);">No hay devoluciones en el rango seleccionado</td></tr>`;
    } else {
      historyRows.forEach(h => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${h.folio}</strong></td>
          <td>${h.fecha}</td>
          <td>${h.cliente}</td>
          <td>${h.vendedor}</td>
          <td>[${h.codigo}] ${h.descripcion}</td>
          <td style="text-align: center;">${formatQtyMin2(h.cantidad)}</td>
          <td><span class="badge ${h.isCancelada ? 'badge-danger' : 'badge-cancelada'}" style="${h.isCancelada ? 'background-color:#fee2e2; color:#b91c1c;' : 'background-color:#f1f5f9; color:var(--primary-color);'} border:1px solid var(--border-color);">${h.causa}</span></td>
          <td style="text-align: right;">${formatCurrency(h.unitario)}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(h.total)}</td>
        `;
        tbodyHist.appendChild(tr);
      });
    }
  }

  // 2. NOTAS FINANCIERAS (Ranking de Proveedores, Clientes y Vendedores que más las usan)
  let filtradasFinancieras = [];
  if (!tSelVal || tSelVal === 'Financiero') {
    filtradasFinancieras = notas.filter(n => {
      if (!isNoteTipoMatch(n, 'Financiero')) return false;
      if (!isNoteVendorMatch(n, vSelId)) return false;
      if (!isNoteSucursalMatch(n, sSelId)) return false;
      if (!isNoteClienteMatch(n, cSelId)) return false;
      if (!isNoteProveedorMatch(n, pSelId)) return false;
      if (!isNoteDateMatch(n, fInicio, fFin)) return false;
      return true;
    });
  }

  const finProviderStats = {};
  const finClientStats = {};
  const finSellerStats = {};

  filtradasFinancieras.forEach(n => {
    const isCancelada = getNotaDisplayState(n) === 'Cancelada';
    
    // Identificar Proveedor
    const provObj = proveedores.find(p => p.id === n.proveedorId || p.nombre === n.proveedor);
    const provNombre = provObj ? provObj.nombre : (n.proveedor || 'Proveedor General');
    const provKey = provObj ? provObj.id : provNombre;

    // Identificar Cliente
    const cliObj = clientes.find(c => c.id === n.clienteId);
    const cliNombre = cliObj ? cliObj.nombre : 'Cliente Desconocido';
    const cliKey = n.clienteId || cliNombre;

    // Identificar Vendedor (asociado al cliente o capturado en la nota)
    const venObj = getNoteEffectiveVendorObj(n);
    const venNombre = venObj ? venObj.nombre : 'Vendedor Desconocido';
    const venKey = venObj ? venObj.id : (n.vendedorId || venNombre);

    const montoReal = isCancelada ? 0 : (parseFloat(n.total) || 0);

    // Sumar Proveedores
    if (!finProviderStats[provKey]) {
      finProviderStats[provKey] = { nombre: provNombre, count: 0, total: 0 };
    }
    finProviderStats[provKey].count++;
    finProviderStats[provKey].total += montoReal;

    // Sumar Clientes
    if (!finClientStats[cliKey]) {
      finClientStats[cliKey] = { nombre: cliNombre, count: 0, total: 0 };
    }
    finClientStats[cliKey].count++;
    finClientStats[cliKey].total += montoReal;

    // Sumar Vendedores
    if (!finSellerStats[venKey]) {
      finSellerStats[venKey] = { nombre: venNombre, count: 0, total: 0 };
    }
    finSellerStats[venKey].count++;
    finSellerStats[venKey].total += montoReal;
  });

  // Renderizar Ranking de Proveedores Financieros
  const tbodyFinProv = document.querySelector('#table-stats-financial-providers tbody');
  if (tbodyFinProv) {
    tbodyFinProv.innerHTML = '';
    const sortedProvs = Object.values(finProviderStats).sort((a, b) => b.count - a.count || b.total - a.total);
    if (sortedProvs.length === 0) {
      tbodyFinProv.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Sin datos financieros</td></tr>`;
    } else {
      sortedProvs.forEach(p => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${p.nombre}</strong></td>
          <td style="text-align: center;">${p.count}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(p.total)}</td>
        `;
        tbodyFinProv.appendChild(tr);
      });
    }
  }

  // Renderizar Ranking de Clientes Financieros
  const tbodyFinCli = document.querySelector('#table-stats-financial-clients tbody');
  if (tbodyFinCli) {
    tbodyFinCli.innerHTML = '';
    const sortedFinClis = Object.values(finClientStats).sort((a, b) => b.count - a.count || b.total - a.total);
    if (sortedFinClis.length === 0) {
      tbodyFinCli.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Sin datos financieros</td></tr>`;
    } else {
      sortedFinClis.forEach(c => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${c.nombre}</strong></td>
          <td style="text-align: center;">${c.count}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(c.total)}</td>
        `;
        tbodyFinCli.appendChild(tr);
      });
    }
  }

  // Renderizar Ranking de Vendedores Financieros
  const tbodyFinVen = document.querySelector('#table-stats-financial-sellers tbody');
  if (tbodyFinVen) {
    tbodyFinVen.innerHTML = '';
    const sortedFinVens = Object.values(finSellerStats).sort((a, b) => b.count - a.count || b.total - a.total);
    if (sortedFinVens.length === 0) {
      tbodyFinVen.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">Sin datos financieros</td></tr>`;
    } else {
      sortedFinVens.forEach(v => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${v.nombre}</strong></td>
          <td style="text-align: center;">${v.count}</td>
          <td style="text-align: right; font-weight: bold;">${formatCurrency(v.total)}</td>
        `;
        tbodyFinVen.appendChild(tr);
      });
    }
  }

  // Renderizar Registro y Reporte Detallado de Notas de Crédito Financieras
  const tbodyFinHist = document.querySelector('#table-stats-financial-history tbody');
  if (tbodyFinHist) {
    tbodyFinHist.innerHTML = '';
    if (filtradasFinancieras.length === 0) {
      tbodyFinHist.innerHTML = `<tr><td colspan="10" style="text-align:center; color:var(--text-muted);">No hay notas financieras registradas en el período seleccionado.</td></tr>`;
    } else {
      filtradasFinancieras.forEach(n => {
        const isCancelada = getNotaDisplayState(n) === 'Cancelada';
        const suc = sucursales.find(s => s.id === n.sucursalId);
        const cli = clientes.find(c => c.id === n.clienteId);
        const ven = getNoteEffectiveVendorObj(n);
        const provObj = proveedores.find(p => p.id === n.proveedorId || p.nombre === n.proveedor);
        const provNombre = provObj ? provObj.nombre : (n.proveedor || 'General');

        let facturasText = '';
        if (n.facturas && n.facturas.length > 0) {
          facturasText = n.facturas.map(f => `${f.numero}`).join(', ');
        } else {
          facturasText = n.factura || 'N/A';
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${n.folio}-${n.serie}</strong></td>
          <td>${n.fechaEmision}</td>
          <td>${suc ? suc.nombre : 'N/A'}</td>
          <td>${provNombre}</td>
          <td>${cli ? cli.nombre : 'N/A'}</td>
          <td>${ven ? ven.nombre : 'N/A'}</td>
          <td style="font-size:11px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${facturasText}">${facturasText}</td>
          <td style="text-align: right; font-weight: bold; color: ${isCancelada ? '#94a3b8' : 'var(--accent-hover)'};">${formatCurrency(isCancelada ? 0 : n.total)}</td>
          <td style="text-align: center;"><span class="badge badge-${getNotaDisplayState(n).toLowerCase()}">${getNotaDisplayState(n)}</span></td>
          <td style="text-align: center;">
            <div style="display:flex; gap:4px; justify-content:center;">
              <button class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${n.id}')" title="Ver Detalle"><i class="fa-solid fa-eye"></i></button>
              <button class="btn btn-primary btn-sm" onclick="printNotaFormat('${n.id}')" title="Imprimir"><i class="fa-solid fa-print"></i></button>
            </div>
          </td>
        `;
        tbodyFinHist.appendChild(tr);
      });
    }
  }
}

// --- HELPER FUNCIONAL DE FILTRADO UNIFICADO Y EXACTO DE REPORTES Y ESTADÍSTICAS ---
function matchSellerIdOrName(sellerVal, targetVendId) {
  if (!sellerVal || !targetVendId) return false;
  const sStr = String(sellerVal).trim();
  const tStr = String(targetVendId).trim();
  if (!sStr || !tStr) return false;
  if (sStr === tStr) return true;

  const normalize = (str) => String(str || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

  // Buscar objeto vendedor/usuario correspondiente al ID o nombre objetivo
  const targetVendObj = (vendedores || []).find(v => String(v.id).trim() === tStr || String(v.id_vendedor || '').trim() === tStr) ||
                        (usuarios || []).find(u => String(u.id || u.id_usuario || '').trim() === tStr);
  const targetName = targetVendObj ? targetVendObj.nombre : tStr;

  const normSeller = normalize(sStr);
  const normTarget = normalize(targetName);
  const normTargetId = normalize(tStr);

  if (normSeller && normTarget && (normSeller === normTarget || normSeller.includes(normTarget) || normTarget.includes(normSeller))) return true;
  if (normSeller && normTargetId && normSeller === normTargetId) return true;

  // Si sellerVal es un ID, resolver el nombre real del vendedor/usuario
  const sellerVendObj = (vendedores || []).find(v => String(v.id).trim() === sStr || String(v.id_vendedor || '').trim() === sStr) ||
                        (usuarios || []).find(u => String(u.id || u.id_usuario || '').trim() === sStr);
  if (sellerVendObj) {
    const normSellerResolvedName = normalize(sellerVendObj.nombre);
    if (normSellerResolvedName && normTarget && (normSellerResolvedName === normTarget || normSellerResolvedName.includes(normTarget) || normTarget.includes(normSellerResolvedName))) return true;
  }

  return false;
}

function getClientAssignedVendorId(clienteIdOrName) {
  if (!clienteIdOrName) return '';
  const cli = (clientes || []).find(c =>
    String(c.id) === String(clienteIdOrName) ||
    String(c.codigoInterno) === String(clienteIdOrName) ||
    (c.nombre && String(c.nombre).toLowerCase() === String(clienteIdOrName).toLowerCase())
  );
  return (cli && cli.vendedorId) ? String(cli.vendedorId).trim() : '';
}

function getNoteEffectiveVendorObj(n) {
  if (!n) return { id: 'PUBLICO', nombre: 'Público / General' };
  const cliVendId = getClientAssignedVendorId(n.clienteId || n.clienteNombre);
  if (cliVendId && cliVendId !== 'PUBLICO') {
    const vFromCli = (vendedores || []).find(v => matchSellerIdOrName(v.id, cliVendId) || matchSellerIdOrName(v.nombre, cliVendId));
    if (vFromCli) return { id: vFromCli.id, nombre: vFromCli.nombre };
  }
  const rawVid = n.vendedorId || n.id_vendedor || n.id_usuario_creador || '';
  if (String(rawVid).toUpperCase() === 'PUBLICO') {
    return { id: 'PUBLICO', nombre: 'Público / General' };
  }
  const vObj = (vendedores || []).find(v => matchSellerIdOrName(v.id, rawVid) || matchSellerIdOrName(v.nombre, rawVid));
  if (vObj) return { id: vObj.id, nombre: vObj.nombre };
  if (cliVendId === 'PUBLICO') return { id: 'PUBLICO', nombre: 'Público / General' };
  return { id: rawVid || 'PUBLICO', nombre: n.vendedorNombre || 'Público / General' };
}

function isNoteVendorMatch(n, targetVendId) {
  if (!targetVendId) return true;
  const eff = getNoteEffectiveVendorObj(n);
  if (String(targetVendId).toUpperCase() === 'PUBLICO') {
    return String(eff.id).toUpperCase() === 'PUBLICO';
  }
  return matchSellerIdOrName(eff.id, targetVendId) ||
         matchSellerIdOrName(eff.nombre, targetVendId) ||
         matchSellerIdOrName(n.vendedorId, targetVendId) ||
         matchSellerIdOrName(n.id_vendedor, targetVendId) ||
         matchSellerIdOrName(n.firmas?.elaboro, targetVendId) ||
         matchSellerIdOrName(n.idUsuarioCreador, targetVendId) ||
         matchSellerIdOrName(n.id_usuario_creador, targetVendId) ||
         matchSellerIdOrName(n.vendedorNombre, targetVendId) ||
         matchSellerIdOrName(n.vendedor, targetVendId) ||
         matchSellerIdOrName(n.operadorNombre, targetVendId) ||
         matchSellerIdOrName(n.creador, targetVendId);
}

function isNoteSucursalMatch(n, targetSucId) {
  if (!targetSucId) return true;
  const nSuc = String(n.sucursalId || n.id_sucursal || n.sucursal || '').trim();
  const tSuc = String(targetSucId).trim();
  if (nSuc && nSuc === tSuc) return true;
  const sObj = sucursales.find(s => s.id === targetSucId);
  if (sObj && (nSuc === sObj.id || nSuc.toLowerCase() === String(sObj.nombre || '').toLowerCase())) return true;
  return false;
}

function isNoteClienteMatch(n, targetCliId) {
  if (!targetCliId) return true;
  const nCliId = String(n.clienteId || n.cliente_id || '').trim();
  const tCliId = String(targetCliId).trim();
  if (nCliId && nCliId === tCliId) return true;

  const cObj = clientes.find(c => c.id === targetCliId);
  if (cObj) {
    if (nCliId === cObj.id || nCliId === cObj.codigoInterno) return true;
    const nCliName = String(n.clienteNombre || n.cliente_nombre || n.cliente || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const cObjName = String(cObj.nombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (nCliName && cObjName && (nCliName.includes(cObjName) || cObjName.includes(nCliName))) return true;
  }
  return false;
}

function isNoteProveedorMatch(n, targetProvId) {
  if (!targetProvId) return true;
  const nProvId = String(n.proveedorId || n.proveedor_id || n.proveedor || '').trim();
  const tProvId = String(targetProvId).trim();
  if (nProvId && nProvId === tProvId) return true;
  const pObj = proveedores.find(p => p.id === targetProvId);
  if (pObj && (nProvId === pObj.id || nProvId.toLowerCase() === String(pObj.nombre || '').toLowerCase())) return true;
  if (n.productos && Array.isArray(n.productos)) {
    return n.productos.some(p => {
      const pProv = String(p.proveedorId || p.proveedor || '').trim();
      if (!pProv) return false;
      return pProv === tProvId || (pObj && (pProv === pObj.id || pProv.toLowerCase() === String(pObj.nombre || '').toLowerCase()));
    });
  }
  return false;
}

function isNoteTipoMatch(n, targetTipo) {
  if (!targetTipo) return true;
  const nTipo = String(n.tipo || n.tipo_nota || '').trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const tTipo = String(targetTipo).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (tTipo.includes('fisic')) return nTipo.includes('fisic');
  if (tTipo.includes('finan')) return nTipo.includes('finan');
  return nTipo === tTipo;
}

function isNoteDateMatch(n, fInicio, fFin) {
  let rawDate = n.fechaEmision || n.fecha_emision || n.fecha || '';
  if (!rawDate) return true;
  let fechaNota = String(rawDate).trim();
  if (fechaNota.includes('T')) fechaNota = fechaNota.split('T')[0];
  if (fechaNota.includes('/')) {
    const p = fechaNota.split('/');
    if (p.length === 3) {
      if (p[2].length === 4) fechaNota = `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`;
      else if (p[0].length === 4) fechaNota = `${p[0]}-${p[1].padStart(2,'0')}-${p[2].padStart(2,'0')}`;
    }
  }
  if (fechaNota.length >= 10) fechaNota = fechaNota.substring(0, 10);

  let start = fInicio ? String(fInicio).trim().substring(0, 10) : '';
  let end = fFin ? String(fFin).trim().substring(0, 10) : '';

  if (start && fechaNota < start) return false;
  if (end && fechaNota > end) return false;
  return true;
}

function generateReport() {
  const tipoSel = document.getElementById('rep-tipo-nota')?.value || '';
  const provSel = document.getElementById('rep-proveedor')?.value || '';
  const vendId = document.getElementById('rep-vendedor')?.value || '';
  const sucId = document.getElementById('rep-sucursal')?.value || '';
  const cliId = document.getElementById('rep-cliente')?.value || '';
  const fInicio = document.getElementById('rep-fecha-inicio')?.value || '';
  const fFin = document.getElementById('rep-fecha-fin')?.value || '';

  let filtradas = notas.filter(n => {
    if (!isNoteTipoMatch(n, tipoSel)) return false;
    if (!isNoteProveedorMatch(n, provSel)) return false;
    if (!isNoteVendorMatch(n, vendId)) return false;
    if (!isNoteSucursalMatch(n, sucId)) return false;
    if (!isNoteClienteMatch(n, cliId)) return false;
    if (!isNoteDateMatch(n, fInicio, fFin)) return false;
    return true;
  });

  window.currentReportResults = filtradas;

  const tbody = document.querySelector('#table-report-results tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (filtradas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:var(--text-muted);">No se encontraron notas con los filtros seleccionados.</td></tr>`;
    document.getElementById('report-total-container')?.classList.add('hidden');
    return;
  }

  let totalAcumulado = 0;
  filtradas.forEach(n => {
    const suc = sucursales.find(s => s.id === n.sucursalId || s.id === n.id_sucursal);
    const cliName = n.clienteNombre || n.cliente || (clientes.find(c => c.id === n.clienteId)?.nombre) || 'Cliente General';
    const ven = getNoteEffectiveVendorObj(n);
    
    const displayTotal = parseFloat(n.montoTotal || n.total || n.monto_total || 0);
    const displayState = getNotaDisplayState(n);

    if (displayState !== 'Cancelada') {
      totalAcumulado += displayTotal;
    }

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${n.folio || n.id || n.id_nota || ''}${n.serie ? '-' + n.serie : ''}</strong></td>
      <td>${(n.tipo === 'Fisico' || n.tipo_nota === 'Fisico') ? 'Físico' : 'Financiero'}</td>
      <td>${suc ? suc.nombre : (n.sucursalNombre || n.id_sucursal || 'N/A')}</td>
      <td>${ven ? ven.nombre : 'N/A'}</td>
      <td>${cliName}</td>
      <td>${n.fechaEmision ? String(n.fechaEmision).substring(0, 10) : ''}</td>
      <td><strong>${formatCurrency(displayTotal)}</strong></td>
      <td><span class="badge badge-${displayState.toLowerCase()}">${displayState}</span></td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="viewNotaDetail('${n.id}')" title="Ver Detalle"><i class="fa-solid fa-eye"></i></button>
          <button class="btn btn-primary btn-sm" onclick="printNotaFormat('${n.id}')" title="Imprimir"><i class="fa-solid fa-print"></i></button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const totalEl = document.getElementById('report-total-amount');
  if (totalEl) totalEl.textContent = totalAcumulado.toFixed(2);
  document.getElementById('report-total-container')?.classList.remove('hidden');
}

function printReportResults() {
  printReturnsStatisticsBriefForSignatures();
}

window.sendEmailReport = function() {
  alert("El envío automático por correo está deshabilitado. Utiliza los botones 'Descargar Excel' o 'Imprimir PDF' para compartir el reporte.");
};

// --- 10. PRE-IMPRESIÓN DE LOTES DE NOTAS EN BLANCO (Correction 1) ---
function setupLotesPrintView() {
  const form = document.getElementById('form-print-lotes');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cantidad = parseInt(document.getElementById('lote-cantidad').value);

    if (cantidad < 20) {
      alert("La cantidad mínima para imprimir es de 20 notas de crédito.");
      return;
    }

    let startFolio = getNextFolioNumber();
    try {
      if (!SQL_TUNNEL_BASE) await resolveServerURL();
      if (SQL_TUNNEL_BASE) {
        const res = await fetch(`${SQL_TUNNEL_BASE}/api/folios/reservar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cantidad })
        });
        if (res.ok) {
          const data = await res.json();
          const desde = data.desdeFolio || data.inicio;
          const hasta = data.hastaFolio || data.fin;
          if ((data.ok || data.success) && desde) {
            startFolio = parseInt(desde, 10);
            window.ultimoFolioReservado = parseInt(hasta, 10) || (startFolio + cantidad - 1);
          }
        }
      }
    } catch (err) {
      console.warn('[setupLotesPrintView] No se pudo reservar lote en SQL, usando consecutivo local:', err);
    }

    printBlankLote(startFolio, cantidad);
  });
}

function printBlankLote(startFolio, cantidad) {
  const printArea = document.getElementById('print-area');
  printArea.innerHTML = '';
  
  for (let i = 0; i < cantidad; i++) {
    const nextFol = startFolio + i;
    const { folio, serie } = getFolioSeriesAndNumber(nextFol);
    
    const sheet = document.createElement('div');
    sheet.className = 'print-lote-sheet';
    
    // Generar formato Original y formato Copia
    const originalHtml = getBlankFormatHtml(folio, serie, "ORIGINAL");
    const copiaHtml = getBlankFormatHtml(folio, serie, "COPIA");
    
    sheet.innerHTML = originalHtml + copiaHtml;
    printArea.appendChild(sheet);
  }
  
  // Guardar el último folio impreso en localStorage para reservar el rango
  const endFolio = startFolio + cantidad - 1;
  localStorage.setItem('ca_ultimo_folio', String(endFolio));
  
  window.print();
}

function getBlankFormatHtml(folio, serie, tipoCopia) {
  // Construir 6 filas de tabla vacías
  let emptyRowsHtml = '';
  for (let i = 0; i < 6; i++) {
    emptyRowsHtml += `
      <tr>
        <td style="height:17px;">&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
        <td>&nbsp;</td>
      </tr>
    `;
  }

  return `
    <div class="nota-print-container">
      <div class="print-watermark">${tipoCopia}</div>
      <div class="print-badge">${tipoCopia}</div>
      
      <!-- ENCABEZADO -->
      <div class="print-header">
        <div class="print-logo-placeholder">
          <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6">
            <rect x="10" y="20" width="80" height="60" rx="5" />
            <path d="M30 45 L45 60 L75 30" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div class="print-company-info">
          <div class="print-company-title">CASA AYALA DEL NOROESTE SA DE CV</div>
          <div class="print-company-subtitle">
            AV ESPAÑA # 1168 COL. MODERNA<br>
            TEL. 36501550 36501552<br>
            <strong>NOTA DE CRÉDITO</strong>
          </div>
        </div>
        <div>
          <div class="print-meta-box">
            <div class="print-meta-header">DÍA / MES / AÑO</div>
            <span>&nbsp;&nbsp;&nbsp;&nbsp;</span>
            <span>&nbsp;&nbsp;&nbsp;&nbsp;</span>
            <span>&nbsp;&nbsp;&nbsp;&nbsp;</span>
            <div class="print-folio-container">
              <span>FOLIO</span>
              <span class="print-folio-number">${folio} - ${serie}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- CAMPOS -->
      <div class="print-fields-row" style="grid-template-columns: 1.5fr 1.5fr 1fr;">
        <div class="print-field">
          <span class="print-field-label">CLIENTE:</span>
          <span>.................................................</span>
        </div>
        <div class="print-field">
          <span class="print-field-label">FACTURAS (4 dgt.):</span>
          <span style="font-size: 8px;">[1] .... [2] .... [3] .... [4] .... [5] ....</span>
        </div>
        <div class="print-field">
          <span class="print-field-label">FECHA EMISIÓN:</span>
          <span>....................</span>
        </div>
      </div>

      <!-- RAZONES -->
      <div class="print-reasons-container">
        <div class="print-reasons-grid">
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>A) DIFERENCIA EN PRECIO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>D) NO SE SURTIO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>G) DEV. MAL ESTADO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>B) CLIENTE AUSENTE</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>E) ENVIO ATRASADO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>H) ERROR VARIOS</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>C) ERROR DE CHOFER</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">&nbsp;</span>
            <span>F) DEV. NO PIDIERON</span>
          </div>
        </div>
        <div class="print-instruction-box">
          “ FAVOR DE MARCAR LA RAZÓN<br>
          DE LA NOTA DE CRÉDITO<br>
          PARA SU VALIDACIÓN ”
        </div>
      </div>

      <!-- TABLA CONCEPTOS -->
      <table class="print-table">
        <thead>
          <tr>
            <th style="width: 10%;">CODIGO</th>
            <th style="width: 8%;">CANTIDAD</th>
            <th style="width: 6%;">PV</th>
            <th style="width: 8%;">BODEGA</th>
            <th style="width: 40%;">DESCRIPCION</th>
            <th style="width: 10%;">CAUSA</th>
            <th style="width: 8%;">UNITARIO</th>
            <th style="width: 10%;">IMPORTE</th>
          </tr>
        </thead>
        <tbody>
          ${emptyRowsHtml}
        </tbody>
      </table>

      <!-- CAMPOS INFERIORES -->
      <div class="print-bottom-row" style="grid-template-columns: 1fr 1.5fr 1fr;">
        <div class="print-bottom-cell">
          <span class="print-bottom-label">C.I.</span>
          <span class="print-bottom-value">&nbsp;</span>
        </div>
        <div class="print-bottom-cell">
          <span class="print-bottom-label">FECHA APLICACIÓN</span>
          <span class="print-bottom-value">&nbsp;</span>
        </div>
        <div class="print-bottom-cell" style="text-align: right;">
          <span class="print-bottom-label" style="text-align: left;">TOTAL</span>
          <strong class="print-bottom-value">&nbsp;</strong>
        </div>
      </div>

      <!-- FIRMAS -->
      <div class="print-signatures-row" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px;">
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Elaboró</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Almacén</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Autorizó</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Cliente</div>
        </div>
      </div>
    </div>
  `;
}

// --- IMPRESIÓN FORMATO INDIVIDUAL DUPLICADO ---
// --- IMPRESIÓN FORMATO INDIVIDUAL DUPLICADO Y RESUMEN CON FOTO ---
function printNotaFormat(notaId) {
  const nota = notas.find(n => n.id === notaId);
  if (!nota) return;

  const printArea = document.getElementById('print-area');
  printArea.innerHTML = '';

  const fotosList = (Array.isArray(nota.incidenciaFotos) && nota.incidenciaFotos.length > 0)
    ? nota.incidenciaFotos
    : (nota.incidenciaFoto ? [nota.incidenciaFoto] : []);

  // Hoja de Resumen de Incidencias con Fotografías (Página 1 de respaldo si la Nota Física contiene 1 o más fotos)
  if (nota.tipo === 'Fisico' && fotosList.length > 0) {
    const summarySheet = document.createElement('div');
    summarySheet.className = 'print-summary-sheet';
    summarySheet.innerHTML = getPhysicalNoteSummaryPrintHtml(nota);
    printArea.appendChild(summarySheet);
  }

  // Formato Oficial Duplicado (ORIGINAL y COPIA encuadradas en 1 sola hoja de papel)
  const sheet = document.createElement('div');
  sheet.className = 'print-lote-sheet';
  
  const originalHtml = getFilledFormatHtml(nota, "ORIGINAL");
  const copiaHtml = getFilledFormatHtml(nota, "COPIA");
  
  sheet.innerHTML = originalHtml + copiaHtml;
  printArea.appendChild(sheet);

  window.print();
}

function getPhysicalNoteSummaryPrintHtml(nota) {
  const suc = sucursales.find(s => s.id === nota.sucursalId);
  const cli = clientes.find(c => c.id === nota.clienteId);
  const ven = getNoteEffectiveVendorObj(nota) || vendedores.find(v => v.id === nota.vendedorId);
  const ope = operadores.find(o => o.id === nota.operadorId);

  const fotosList = (Array.isArray(nota.incidenciaFotos) && nota.incidenciaFotos.length > 0)
    ? nota.incidenciaFotos
    : (nota.incidenciaFoto ? [nota.incidenciaFoto] : []);
  const nFotos = fotosList.length;
  const nProds = (nota.productos && nota.productos.length) || 1;
  const isCompact = nFotos > 2 || nProds > 4;
  const cellPad = isCompact ? '2px 5px' : '4px 6px';
  const tableFontSize = isCompact ? '8.5px' : '9.5px';

  let subtotalCalc = 0;
  let ivaCalc = 0;
  let iepsCalc = 0;

  let productRowsHtml = '';
  if (nota.productos && nota.productos.length > 0) {
    nota.productos.forEach(p => {
      const subRow = (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);
      const hasIva = p.hasIva !== undefined ? p.hasIva : true;
      const hasIeps = p.hasIeps !== undefined ? p.hasIeps : false;
      const ivaRow = hasIva ? subRow * 0.16 : 0;
      const iepsRow = hasIeps ? subRow * 0.08 : 0;
      const rowImporte = p.importe || (subRow + ivaRow + iepsRow);

      subtotalCalc += subRow;
      ivaCalc += ivaRow;
      iepsCalc += iepsRow;

      productRowsHtml += `
        <tr>
          <td style="padding: ${cellPad}; text-align: center; border: 1px solid #94a3b8;">${p.codigo || '-'}</td>
          <td style="padding: ${cellPad}; text-align: center; border: 1px solid #94a3b8;">${formatQtyMin2(p.cantidad)}</td>
          <td style="padding: ${cellPad}; text-align: center; border: 1px solid #94a3b8;">${p.pv || '1'}</td>
          <td style="padding: ${cellPad}; text-align: center; border: 1px solid #94a3b8;">${p.bodega || (suc ? suc.nombre : '-')}</td>
          <td style="padding: ${cellPad}; border: 1px solid #94a3b8;">${p.descripcion || '-'}</td>
          <td style="padding: ${cellPad}; text-align: center; border: 1px solid #94a3b8;">${p.causa || '-'}</td>
          <td style="padding: ${cellPad}; text-align: right; border: 1px solid #94a3b8;">${formatCurrency(p.unitario)}</td>
          <td style="padding: ${cellPad}; text-align: right; font-weight: bold; border: 1px solid #94a3b8;">${formatCurrency(rowImporte)}</td>
        </tr>
      `;
    });
  } else {
    productRowsHtml = `<tr><td colspan="8" style="text-align: center; padding: 6px; color: #64748b;">Sin productos registrados</td></tr>`;
  }

  const realSubtotal = nota.subtotal || subtotalCalc;
  const realIva = nota.iva !== undefined ? nota.iva : ivaCalc;
  const realIeps = nota.ieps !== undefined ? nota.ieps : iepsCalc;
  const computedTotal = realSubtotal + realIva + realIeps;
  const realTotal = (nota.total && nota.total > 0) ? nota.total : computedTotal;

  const causaGeneralStr = CAUSAS_MAP[nota.causaMarcar] || nota.causaMarcar || 'No especificada';
  const facturasStr = (Array.isArray(nota.facturas) && nota.facturas.length > 0)
    ? nota.facturas.filter(Boolean).join(', ')
    : (nota.factura || 'N/A');

  // Cálculo de cuadrícula dinámica auto-ajustable al espacio otorgado en la hoja
  let gridCols = '1fr';
  let gridRows = 'minmax(0, 1fr)';
  if (nFotos === 2) {
    gridCols = 'repeat(2, minmax(0, 1fr))';
    gridRows = 'minmax(0, 1fr)';
  } else if (nFotos === 3 || nFotos === 4) {
    gridCols = 'repeat(2, minmax(0, 1fr))';
    gridRows = 'repeat(2, minmax(0, 1fr))';
  } else if (nFotos === 5 || nFotos === 6) {
    gridCols = 'repeat(3, minmax(0, 1fr))';
    gridRows = 'repeat(2, minmax(0, 1fr))';
  } else if (nFotos >= 7 && nFotos <= 9) {
    gridCols = 'repeat(3, minmax(0, 1fr))';
    gridRows = `repeat(${Math.ceil(nFotos / 3)}, minmax(0, 1fr))`;
  } else if (nFotos >= 10) {
    gridCols = 'repeat(4, minmax(0, 1fr))';
    gridRows = `repeat(${Math.ceil(nFotos / 4)}, minmax(0, 1fr))`;
  }

  const fotosGridHtml = nFotos > 0
    ? `
      <div style="flex: 1; min-height: 0; width: 100%; display: grid; grid-template-columns: ${gridCols}; grid-template-rows: ${gridRows}; gap: 6px; overflow: hidden; box-sizing: border-box;">
        ${fotosList.map((src, idx) => `
          <div style="min-height: 0; min-width: 0; width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1.5px solid #0f172a; border-radius: 6px; padding: 4px; background: #ffffff; box-sizing: border-box; overflow: hidden;">
            <div style="font-size: 8px; font-weight: 800; color: #334155; margin-bottom: 2px; flex-shrink: 0; text-transform: uppercase;">
              Evidencia / Factura #${idx + 1} ${nFotos > 1 ? `(${idx + 1}/${nFotos})` : ''}
            </div>
            <img src="${src}" style="max-width: 100%; max-height: calc(100% - 14px); width: auto; height: auto; object-fit: contain; display: block;" />
          </div>
        `).join('')}
      </div>
    `
    : `
      <div style="text-align: center; padding: 16px; border: 2px dashed #cbd5e1; border-radius: 6px; color: #94a3b8; font-size: 10px; background: #fafafa;">
        (Sin fotografía de incidencia adjunta para este folio)
      </div>
    `;

  return `
    <div class="print-summary-container" style="border: 2px solid #0f172a; padding: ${isCompact ? '10px 12px' : '14px 16px'}; border-radius: 8px; font-family: 'Outfit', Arial, sans-serif; background: #fff; box-sizing: border-box; height: 98.5vh; max-height: 98.5vh; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;">
      <div style="flex-shrink: 0;">
        <!-- ENCABEZADO HOJA RESUMEN -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 8px;">
          <div>
            <h2 style="margin: 0; font-size: 14px; font-weight: 800; color: #0f172a; text-transform: uppercase;">CASA AYALA DEL NOROESTE S.A. DE C.V.</h2>
            <div style="font-size: 10.5px; font-weight: 700; color: #dc2626; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.4px;">HOJA DE RESUMEN DE INCIDENCIA Y EVIDENCIA FOTOGRÁFICA (${nFotos} ${nFotos === 1 ? 'IMAGEN' : 'IMÁGENES'})</div>
          </div>
          <div style="text-align: right; border: 1.5px solid #0f172a; padding: 3px 10px; border-radius: 4px; background: #f8fafc;">
            <div style="font-size: 8px; font-weight: bold; color: #475569;">FOLIO Y SERIE</div>
            <div style="font-size: 13.5px; font-weight: 800; color: #dc2626;">#${nota.folio}-${nota.serie}</div>
          </div>
        </div>

        <!-- RESUMEN DE PROPIEDAD: DE QUIÉN ES -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px 10px; margin-bottom: 8px; font-size: 9.5px;">
          <div><strong>CLIENTE:</strong> ${cli ? `[${cli.codigoInterno}] ${cli.nombre}` : (nota.clienteNombre || 'N/A')}</div>
          <div><strong>SUCURSAL:</strong> ${suc ? suc.nombre : 'N/A'}</div>
          <div><strong>VENDEDOR:</strong> ${ven ? ven.nombre : 'Público / General'}</div>
          <div><strong>CHOFER / REPARTIDOR:</strong> ${ope ? `${ope.nombre} (${ope.puesto})` : (nota.operadorNombre || 'N/A')}</div>
          <div style="grid-column: span 2;"><strong>FACTURA(S):</strong> ${facturasStr} &nbsp;|&nbsp; <strong>FECHAS (EMISIÓN / APLICACIÓN):</strong> ${nota.fechaEmision} / ${nota.fechaAplicacion}</div>
          <div style="grid-column: span 2; border-top: 1px dashed #cbd5e1; padding-top: 3px;">
            <strong>RAZÓN / CAUSA PRINCIPAL:</strong> <span style="color: #b45309; font-weight: 700;">${causaGeneralStr}</span>
          </div>
        </div>

        <!-- TABLA DE PRODUCTOS Y CAUSAS -->
        <div style="margin-bottom: 6px;">
          <div style="font-size: 9.5px; font-weight: 800; color: #0f172a; margin-bottom: 3px;">PRODUCTOS Y DETALLE DE MONTOS</div>
          <table style="width: 100%; border-collapse: collapse; font-size: ${tableFontSize}; border: 1px solid #94a3b8;">
            <thead>
              <tr style="background: #e2e8f0; color: #0f172a; font-weight: 800;">
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: center; width: 9%;">CÓDIGO</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: center; width: 7%;">CANT.</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: center; width: 6%;">P.V.</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: center; width: 12%;">BODEGA</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: left; width: 34%;">DESCRIPCIÓN</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: center; width: 12%;">CAUSA</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: right; width: 10%;">UNITARIO</th>
                <th style="border: 1px solid #94a3b8; padding: ${cellPad}; text-align: right; width: 10%;">IMPORTE</th>
              </tr>
            </thead>
            <tbody>
              ${productRowsHtml}
            </tbody>
          </table>
        </div>

        <!-- TOTALES CALCULADOS Y MONTOS -->
        <div style="display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; margin-bottom: 6px;">
          <div style="font-size: 8.5px; color: #475569;">
            <strong>DESGLOSE:</strong> SUB: ${formatCurrency(realSubtotal)} | IVA: ${formatCurrency(realIva)} | IEPS: ${formatCurrency(realIeps)}
          </div>
          <div style="font-size: 12px; font-weight: 900; color: #0f172a;">
            TOTAL NOTA DE CRÉDITO: <span style="color: #059669;">${formatCurrency(realTotal)}</span>
          </div>
        </div>

        ${nota.observaciones ? `
          <div style="font-size: 8.5px; background: #fffbeb; border: 1px solid #fef08a; padding: 4px 8px; border-radius: 4px; margin-bottom: 6px; color: #78350f;">
            <strong>OBSERVACIONES:</strong> ${nota.observaciones}
          </div>
        ` : ''}
      </div>

      <!-- GALERÍA DE EVIDENCIA FOTOGRÁFICA AUTOAJUSTABLE AL ESPACIO OTORGADO -->
      <div style="flex: 1; min-height: 0; display: flex; flex-direction: column; width: 100%; margin-top: 4px; page-break-inside: avoid; overflow: hidden;">
        <div style="font-size: 9.5px; font-weight: 800; color: #0f172a; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.4px; text-align: center; flex-shrink: 0;">
          📷 EVIDENCIA FOTOGRÁFICA DE INCIDENCIA / FACTURAS (${nFotos} ${nFotos === 1 ? 'IMAGEN AUTOAJUSTADA' : 'IMÁGENES AUTOAJUSTADAS AL ESPACIO OTORGADO'})
        </div>
        ${fotosGridHtml}
      </div>
    </div>
  `;
}

function getFilledFormatHtml(nota, tipoCopia) {
  const suc = sucursales.find(s => s.id === nota.sucursalId);
  const cli = clientes.find(c => c.id === nota.clienteId);
  const ven = vendedores.find(v => v.id === nota.vendedorId);
  const ope = operadores.find(o => o.id === nota.operadorId);

  const dt = new Date(nota.fechaEmision);
  const dia = String(dt.getDate() + 1).padStart(2, '0');
  const mes = String(dt.getMonth() + 1).padStart(2, '0');
  const anio = dt.getFullYear();

  let facturasText = '';
  if (nota.facturas && nota.facturas.length > 0) {
    if (nota.tipo === 'Financiero') {
      facturasText = nota.facturas.map(f => `${f.numero} ($${f.monto.toFixed(2)})`).join(', ');
    } else {
      facturasText = nota.facturas.join(', ');
    }
  } else {
    facturasText = nota.factura || 'N/A';
  }

  const maxFilas = Math.max(6, (nota.productos || []).length);
  let tableRowsHtml = '';
  
  for (let i = 0; i < maxFilas; i++) {
    const p = nota.productos[i];
    if (p) {
      tableRowsHtml += `
        <tr>
          <td class="center">${p.codigo}</td>
          <td class="center">${formatQtyMin2(p.cantidad)}</td>
          <td class="center">${p.pv || ''}</td>
          <td class="center">${p.bodega || ''}</td>
          <td>${p.descripcion}</td>
          <td class="center">${p.causa || ''}</td>
          <td class="right">${formatCurrency(p.unitario)}</td>
          <td class="right">${formatCurrency(p.importe)}</td>
        </tr>
      `;
    } else {
      tableRowsHtml += `
        <tr>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
        </tr>
      `;
    }
  }

  const uElaboro = usuarios.find(u => u.id === nota.firmas.elaboro);
  const uAlmacen = usuarios.find(u => u.id === nota.firmas.almacen);
  const uAutorizo = usuarios.find(u => u.id === nota.firmas.autorizo);

  let taxBreakdownHtml = '';
  if (nota.tipo === 'Fisico') {
    taxBreakdownHtml = `
      <div style="font-size: 8px; line-height: 1.1; text-align: right; margin-bottom: 2px;">
        SUB: ${formatCurrency(nota.subtotal || nota.total)} | IVA: ${formatCurrency(nota.iva || 0)} | IEPS: ${formatCurrency(nota.ieps || 0)}
      </div>
    `;
  }

  const isCancelada = getNotaDisplayState(nota) === 'Cancelada';
  const cancelledWatermarkHtml = isCancelada ? '<div class="print-cancel-watermark">CANCELADA</div>' : '';

  // Leyendas de firmas físicas oficiales para enterado y firma
  const sig1 = 'Elaboró';
  const sig2 = 'Almacén';
  const sig3 = 'Autorizó';
  const sig4 = 'Cliente';

  return `
    <div class="nota-print-container">
      <div class="print-watermark">${tipoCopia}</div>
      ${cancelledWatermarkHtml}
      <div class="print-badge">${tipoCopia}</div>
      
      <div class="print-header">
        <div class="print-logo-placeholder">
          <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6">
            <rect x="10" y="20" width="80" height="60" rx="5" />
            <path d="M30 45 L45 60 L75 30" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div class="print-company-info">
          <div class="print-company-title">CASA AYALA DEL NOROESTE SA DE CV</div>
          <div class="print-company-subtitle">
            AV ESPAÑA # 1168 COL. MODERNA<br>
            TEL. 36501550 36501552<br>
            <strong>NOTA DE CRÉDITO</strong>
          </div>
        </div>
        <div>
          <div class="print-meta-box">
            <div class="print-meta-header">DÍA / MES / AÑO</div>
            <span>${dia}</span>
            <span>${mes}</span>
            <span>${anio}</span>
            <div class="print-folio-container">
              <span>FOLIO</span>
              <span class="print-folio-number">${nota.folio} - ${nota.serie}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="print-fields-row" style="grid-template-columns: 1.5fr 1.5fr 1fr;">
        <div class="print-field">
          <span class="print-field-label">CLIENTE:</span>
          <span>${cli ? `[${cli.codigoInterno}] ${cli.nombre}` : 'N/A'}</span>
        </div>
        <div class="print-field">
          <span class="print-field-label">FACTURAS:</span>
          <span style="font-size: 9px; font-weight: bold;">${facturasText}</span>
        </div>
        <div class="print-field">
          <span class="print-field-label">FECHA EMISIÓN:</span>
          <span>${nota.fechaEmision}</span>
        </div>
      </div>

      <div class="print-reasons-container">
        <div class="print-reasons-grid">
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'A' ? 'X' : ''}</span>
            <span>A) DIFERENCIA EN PRECIO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'D' ? 'X' : ''}</span>
            <span>D) NO SE SURTIO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'G' ? 'X' : ''}</span>
            <span>G) DEV. MAL ESTADO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'B' ? 'X' : ''}</span>
            <span>B) CLIENTE AUSENTE</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'E' ? 'X' : ''}</span>
            <span>E) ENVIO ATRASADO</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'H' ? 'X' : ''}</span>
            <span>H) ERROR VARIOS</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'C' ? 'X' : ''}</span>
            <span>C) ERROR DE CHOFER</span>
          </div>
          <div class="print-reason-item">
            <span class="print-reason-box">${nota.causaMarcar === 'F' ? 'X' : ''}</span>
            <span>F) DEV. NO PIDIERON</span>
          </div>
        </div>
        <div class="print-instruction-box">
          “ FAVOR DE MARCAR LA RAZÓN<br>
          DE LA NOTA DE CRÉDITO<br>
          PARA SU VALIDACIÓN ”
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th style="width: 10%;">CODIGO</th>
            <th style="width: 8%;">CANTIDAD</th>
            <th style="width: 6%;">PV</th>
            <th style="width: 8%;">BODEGA</th>
            <th style="width: 40%;">DESCRIPCION</th>
            <th style="width: 10%;">CAUSA</th>
            <th style="width: 8%;">UNITARIO</th>
            <th style="width: 10%;">IMPORTE</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      <div class="print-bottom-row" style="grid-template-columns: 1fr 1.2fr 1.8fr;">
        <div class="print-bottom-cell">
          <span class="print-bottom-label">C.I.</span>
          <span class="print-bottom-value">${nota.claveInterna || 'N/A'}</span>
        </div>
        <div class="print-bottom-cell">
          <span class="print-bottom-label">FECHA APLICACIÓN</span>
          <span class="print-bottom-value">${nota.fechaAplicacion}</span>
        </div>
        <div class="print-bottom-cell" style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; justify-content: center;">
          ${taxBreakdownHtml}
          <div>
            <span class="print-bottom-label" style="display:inline; margin-right: 5px;">TOTAL:</span>
            <strong class="print-bottom-value" style="font-size:11px;">${formatCurrency(nota.total)}</strong>
          </div>
        </div>
      </div>

      <div class="print-signatures-row" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px;">
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Elaboró</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Almacén</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Autorizó</div>
        </div>
        <div class="print-signature-box" style="text-align: center;">
          <div style="height: 18px;"></div>
          <div class="print-signature-line" style="border-top: 1.5px solid #000; padding-top: 3px; font-weight: 800; font-size: 9.5px; color: #000;">Cliente</div>
        </div>
      </div>
    </div>
  `;
}

// --- UTILERÍAS ---
function fillSelect(selectId, items, labelFn, includeEmpty = false) {
  const select = document.getElementById(selectId);
  if (!select) return;
  const prevVal = select.value;
  select.innerHTML = '';

  if (includeEmpty) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = selectId.includes('filter') || selectId.startsWith('rep-') || selectId.startsWith('stats-') ? '-- Todos --' : '-- Seleccionar --';
    select.appendChild(opt);
  }

  items.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = labelFn(item);
    select.appendChild(opt);
  });

  if (prevVal !== undefined && prevVal !== null && Array.from(select.options).some(o => o.value === prevVal)) {
    select.value = prevVal;
  }
}

function formatCurrency(num) {
  const val = parseFloat(num) || 0;
  return '$' + val.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Formatea cantidades garantizando mínimo 2 decimales cuando son productos fraccionados o en kilos (rollo/bolsa)
function formatQtyMin2(val, forceTwoDecimals = false) {
  const num = parseFloat(val) || 0;
  if (forceTwoDecimals || !Number.isInteger(num)) {
    return num.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  return num.toLocaleString('es-MX');
}

// --- BRIEF DESCARGABLE / IMPRIMIBLE DE ESTADÍSTICA DE DEVOLUCIONES Y RANKINGS PARA FIRMA ---
function printReturnsStatisticsBriefForSignatures() {
  if (currentUser && currentUser.rol === 'Vendedor') {
    alert("Acceso exclusivo para Gerente y Administrador.");
    return;
  }

  // 1. Obtener filtros aplicados (Sincronización de controles stats y rep)
  const fInicio = document.getElementById('stats-fecha-inicio')?.value || document.getElementById('rep-fecha-inicio')?.value || '';
  const fFin = document.getElementById('stats-fecha-fin')?.value || document.getElementById('rep-fecha-fin')?.value || '';
  const vSelId = document.getElementById('stats-vendedor')?.value || document.getElementById('rep-vendedor')?.value || '';
  const sSelId = document.getElementById('stats-sucursal')?.value || document.getElementById('rep-sucursal')?.value || '';
  const cSelId = document.getElementById('stats-cliente')?.value || document.getElementById('rep-cliente')?.value || '';
  const pSelId = document.getElementById('stats-proveedor')?.value || document.getElementById('rep-proveedor')?.value || '';
  const tSelVal = document.getElementById('stats-tipo-nota')?.value || document.getElementById('rep-tipo-nota')?.value || '';

  const vObj = vendedores.find(v => v.id === vSelId);
  const sObj = sucursales.find(s => s.id === sSelId);
  const cObj = clientes.find(c => c.id === cSelId);
  const pObj = proveedores.find(p => p.id === pSelId);

  const filtroVendedorText = vObj ? vObj.nombre : 'Todos los Vendedores';
  const filtroSucursalText = sObj ? sObj.nombre : 'Todas las Sucursales';
  const filtroClienteText = cObj ? `[${cObj.codigoInterno}] ${cObj.nombre}` : 'Todos los Clientes';
  const filtroProveedorText = pObj ? pObj.nombre : 'Todos los Proveedores';
  const filtroTipoText = tSelVal === 'Fisico' ? 'Notas Físicas' : (tSelVal === 'Financiero' ? 'Notas Financieras' : 'Todos los Tipos');
  const filtroPeriodoText = (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Período Completo Vigente';

  // 2. SEPARACIÓN ESTRICTA: NOTAS DE CRÉDITO FÍSICAS (Devolución de Producto a Almacén)
  let fisicas = [];
  if (!tSelVal || tSelVal === 'Fisico') {
    fisicas = notas.filter(n => isNoteTipoMatch(n, 'Fisico') && getNotaDisplayState(n) !== 'Cancelada' && getNotaDisplayState(n) !== 'Borrador');
    if (fInicio || fFin) fisicas = fisicas.filter(n => isNoteDateMatch(n, fInicio, fFin));
    if (vSelId) fisicas = fisicas.filter(n => isNoteVendorMatch(n, vSelId));
    if (sSelId) fisicas = fisicas.filter(n => isNoteSucursalMatch(n, sSelId));
    if (cSelId) fisicas = fisicas.filter(n => isNoteClienteMatch(n, cSelId));
    if (pSelId) fisicas = fisicas.filter(n => isNoteProveedorMatch(n, pSelId));
  }

  // 3. SEPARACIÓN ESTRICTA: NOTAS DE CRÉDITO FINANCIERAS (Descuento/Bonificación en Dinero)
  let financieras = [];
  if (!tSelVal || tSelVal === 'Financiero') {
    financieras = notas.filter(n => isNoteTipoMatch(n, 'Financiero') && getNotaDisplayState(n) !== 'Cancelada' && getNotaDisplayState(n) !== 'Borrador');
    if (fInicio || fFin) financieras = financieras.filter(n => isNoteDateMatch(n, fInicio, fFin));
    if (vSelId) financieras = financieras.filter(n => isNoteVendorMatch(n, vSelId));
    if (sSelId) financieras = financieras.filter(n => isNoteSucursalMatch(n, sSelId));
    if (cSelId) financieras = financieras.filter(n => isNoteClienteMatch(n, cSelId));
    if (pSelId) financieras = financieras.filter(n => isNoteProveedorMatch(n, pSelId));
  }

  // Métricas Físicas
  const totalNotasFisicas = fisicas.length;
  const totalVolumenFisico = fisicas.reduce((sum, n) => {
    return sum + (n.productos ? n.productos.reduce((s, p) => s + (parseFloat(p.cantidad) || 0), 0) : 0);
  }, 0);
  const totalMontoFisico = fisicas.reduce((sum, n) => sum + (parseFloat(n.total) || 0), 0);

  // Métricas Financieras
  const totalNotasFinancieras = financieras.length;
  const totalMontoFinanciero = financieras.reduce((sum, n) => sum + (parseFloat(n.total || n.importeDescuento) || 0), 0);
  const totalMontoCombinadoEjercicio = totalMontoFisico + totalMontoFinanciero;

  // Rankings: Productos, Clientes y Vendedores
  const prodMap = {};
  const clientMap = {};
  const sellerMap = {};

  fisicas.forEach(n => {
    const cli = clientes.find(c => c.id === n.clienteId);
    const cliName = cli ? cli.nombre : (n.clienteNombre || 'Cliente General');
    const ven = vendedores.find(v => v.id === n.vendedorId);
    const venName = ven ? ven.nombre : (n.vendedorNombre || 'Vendedor General');

    if (!clientMap[n.clienteId || cliName]) {
      clientMap[n.clienteId || cliName] = { nombre: cliName, count: 0, total: 0 };
    }
    clientMap[n.clienteId || cliName].count++;
    clientMap[n.clienteId || cliName].total += (parseFloat(n.total) || 0);

    if (!sellerMap[n.vendedorId || venName]) {
      sellerMap[n.vendedorId || venName] = { nombre: venName, count: 0, total: 0 };
    }
    sellerMap[n.vendedorId || venName].count++;
    sellerMap[n.vendedorId || venName].total += (parseFloat(n.total) || 0);

    if (n.productos && n.productos.length > 0) {
      n.productos.forEach(p => {
        const code = p.codigo || 'N/A';
        if (!prodMap[code]) {
          prodMap[code] = { codigo: code, descripcion: p.descripcion || 'Sin descripción', count: 0, cantidad: 0, total: 0 };
        }
        prodMap[code].count++;
        prodMap[code].cantidad += (parseFloat(p.cantidad) || 0);
        prodMap[code].total += (parseFloat(p.cantidad) || 0) * (parseFloat(p.unitario) || 0);
      });
    }
  });

  const topProductsFisicos = Object.values(prodMap).sort((a, b) => b.total - a.total).slice(0, 10);
  const topClientsFisicos = Object.values(clientMap).sort((a, b) => b.total - a.total).slice(0, 5);
  const topSellersFisicos = Object.values(sellerMap).sort((a, b) => b.total - a.total).slice(0, 5);

  // Vendedores filtrados
  let vendsList = vendedores.filter(v => !v.eliminado);
  if (currentUser && currentUser.rol === 'Gerente') {
    vendsList = vendsList.filter(v => v.sucursalId === currentUser.sucursalId);
  }
  if (vSelId) {
    vendsList = vendsList.filter(v => v.id === vSelId);
  }

  const currentMes = fInicio ? fInicio.substring(0, 7) : new Date().toISOString().substring(0, 7);
  const vendsBreakdown = vendsList.map(v => {
    const suc = sucursales.find(s => s.id === v.sucursalId);
    let ppto = presupuestos.find(p => matchSellerIdOrName(p.vendedorId, v.id) && p.mes === currentMes);
    if (!ppto) {
      const sellerPptos = presupuestos.filter(p => matchSellerIdOrName(p.vendedorId, v.id));
      if (sellerPptos.length > 0) ppto = sellerPptos[sellerPptos.length - 1];
    }
    const limite = ppto ? (parseFloat(ppto.limite) || 0) : 0;
    
    // Conteo Notas Físicas del Vendedor
    const vendorFisicas = fisicas.filter(n => isNoteVendorMatch(n, v.id));
    const countFis = vendorFisicas.length;
    const montoFis = vendorFisicas.reduce((s, n) => s + (parseFloat(n.total) || 0), 0);

    // Conteo Notas Financieras y Consumo Presupuestal
    const vendorFinancieras = financieras.filter(n => isNoteVendorMatch(n, v.id));
    const countFin = vendorFinancieras.length;
    const consFin = vendorFinancieras.reduce((s, n) => s + (parseFloat(n.total || n.importeDescuento) || 0), 0);
    const disponible = Math.max(0, limite - consFin);
    const pct = limite > 0 ? (consFin / limite) * 100 : 0;

    return {
      vendedor: v.nombre,
      sucursal: suc ? suc.nombre : 'N/A',
      countFis,
      montoFis,
      countFin,
      consFin,
      limite,
      disponible,
      pct
    };
  });

  const printArea = document.getElementById('print-area');
  if (!printArea) return;
  printArea.innerHTML = '';

  const div = document.createElement('div');
  div.className = 'print-page';
  const fechaHoy = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  // Listado unificado de notas seleccionadas
  const todasNotasSeleccionadas = [...fisicas, ...financieras].sort((a, b) => (b.fechaEmision || '').localeCompare(a.fechaEmision || ''));

  div.innerHTML = `
    <div class="print-header" style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px;">
      <div style="font-size: 15px; font-weight: bold; letter-spacing: 0.5px;">CASA AYALA DEL NOROESTE S.A. DE C.V.</div>
      <div style="font-size: 12px; font-weight: bold; color: #1e293b; margin-top: 3px;">REPORTE UNIFICADO DE NOTAS DE CRÉDITO Y RANKING DE ESTADÍSTICAS</div>
      <div style="font-size: 9.5px; color: #64748b; margin-top: 3px;">
        Documento de Control Interno y Conciliación General | Fecha de Generación: ${fechaHoy}
      </div>
    </div>

    <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; border-radius: 4px; font-size: 9.5px; margin-bottom: 12px;">
      <strong>PARÁMETROS Y FILTROS APLICADOS:</strong> &nbsp;
      Período: <strong>${filtroPeriodoText}</strong> &nbsp;|&nbsp;
      Tipo: <strong>${filtroTipoText}</strong> &nbsp;|&nbsp;
      Vendedor: <strong>${filtroVendedorText}</strong> &nbsp;|&nbsp;
      Sucursal: <strong>${filtroSucursalText}</strong> &nbsp;|&nbsp;
      Cliente: <strong>${filtroClienteText}</strong> &nbsp;|&nbsp;
      Proveedor: <strong>${filtroProveedorText}</strong>
    </div>

    <!-- TARJETAS DE EJERCICIO CONSOLIDADO -->
    <div style="display: flex; justify-content: space-around; background: #f1f5f9; padding: 8px; border-radius: 4px; font-size: 10px; margin-bottom: 15px; border: 1px solid #cbd5e1;">
      <div style="text-align:center;">
        <span style="color:#475569; display:block; font-size:8.5px; font-weight:bold;">📦 NOTAS DE CRÉDITO FÍSICAS</span>
        <strong style="font-size:12px; color:#2563eb;">${totalNotasFisicas} notas (${totalVolumenFisico} pzas) = ${formatCurrency(totalMontoFisico)}</strong>
      </div>
      <div style="text-align:center;">
        <span style="color:#475569; display:block; font-size:8.5px; font-weight:bold;">💰 NOTAS DE CRÉDITO FINANCIERAS</span>
        <strong style="font-size:12px; color:#d97706;">${totalNotasFinancieras} notas = ${formatCurrency(totalMontoFinanciero)}</strong>
      </div>
      <div style="text-align:center;">
        <span style="color:#475569; display:block; font-size:8.5px; font-weight:bold;">⚖️ TOTAL COMBINADO DEL EJERCICIO</span>
        <strong style="font-size:12px; color:#16a34a;">${formatCurrency(totalMontoCombinadoEjercicio)}</strong>
      </div>
    </div>

    <!-- SECCION 1: RANKING DE PRODUCTOS MAS DEVUELTOS -->
    <div style="font-size: 10.5px; font-weight: bold; margin-bottom: 4px; color: #1e293b; border-bottom: 1px solid #94a3b8; padding-bottom: 2px;">
      1. RANKING DE PRODUCTOS MÁS DEVUELTOS EN EL PERÍODO
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 12px;">
      <thead>
        <tr style="background: #e2e8f0; border-bottom: 1.5px solid #94a3b8; text-align: left;">
          <th style="padding: 4px;">Código</th>
          <th style="padding: 4px;">Descripción de Producto Devuelto</th>
          <th style="padding: 4px; text-align: center;">Incidencias</th>
          <th style="padding: 4px; text-align: center;">Piezas Devueltas</th>
          <th style="padding: 4px; text-align: right;">Importe Físico ($)</th>
        </tr>
      </thead>
      <tbody>
        ${topProductsFisicos.length === 0 ? '<tr><td colspan="5" style="padding:5px; text-align:center; color:#64748b;">No hay devoluciones físicas registradas con este filtro</td></tr>' : 
          topProductsFisicos.map(p => `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 4px;"><strong>${p.codigo}</strong></td>
              <td style="padding: 4px;">${p.descripcion}</td>
              <td style="padding: 4px; text-align: center;">${p.count}</td>
              <td style="padding: 4px; text-align: center;">${p.cantidad}</td>
              <td style="padding: 4px; text-align: right; font-weight: bold;">${formatCurrency(p.total)}</td>
            </tr>
          `).join('')
        }
      </tbody>
    </table>

    <!-- SECCION 2: RANKINGS DE CLIENTES Y VENDEDORES -->
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
      <div>
        <div style="font-size: 10px; font-weight: bold; margin-bottom: 4px; color: #1e293b; border-bottom: 1px solid #94a3b8; padding-bottom: 2px;">
          2. RANKING DE CLIENTES QUE MÁS DEVUELVEN
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 9px;">
          <thead>
            <tr style="background: #e2e8f0; text-align: left;">
              <th style="padding: 3px;">Cliente</th>
              <th style="padding: 3px; text-align: center;">Notas</th>
              <th style="padding: 3px; text-align: right;">Monto Total ($)</th>
            </tr>
          </thead>
          <tbody>
            ${topClientsFisicos.length === 0 ? '<tr><td colspan="3" style="padding:4px; text-align:center; color:#64748b;">Sin datos</td></tr>' :
              topClientsFisicos.map(c => `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 3px;"><strong>${c.nombre}</strong></td>
                  <td style="padding: 3px; text-align: center;">${c.count}</td>
                  <td style="padding: 3px; text-align: right; font-weight: bold;">${formatCurrency(c.total)}</td>
                </tr>
              `).join('')
            }
          </tbody>
        </table>
      </div>
      <div>
        <div style="font-size: 10px; font-weight: bold; margin-bottom: 4px; color: #1e293b; border-bottom: 1px solid #94a3b8; padding-bottom: 2px;">
          3. RANKING DE VENDEDORES CON MÁS INCIDENCIAS
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 9px;">
          <thead>
            <tr style="background: #e2e8f0; text-align: left;">
              <th style="padding: 3px;">Vendedor</th>
              <th style="padding: 3px; text-align: center;">Notas</th>
              <th style="padding: 3px; text-align: right;">Monto Total ($)</th>
            </tr>
          </thead>
          <tbody>
            ${topSellersFisicos.length === 0 ? '<tr><td colspan="3" style="padding:4px; text-align:center; color:#64748b;">Sin datos</td></tr>' :
              topSellersFisicos.map(s => `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 3px;"><strong>${s.nombre}</strong></td>
                  <td style="padding: 3px; text-align: center;">${s.count}</td>
                  <td style="padding: 3px; text-align: right; font-weight: bold;">${formatCurrency(s.total)}</td>
                </tr>
              `).join('')
            }
          </tbody>
        </table>
      </div>
    </div>

    <!-- SECCION 3: DESGLOSE POR VENDEDOR Y PRESUPUESTO -->
    <div style="font-size: 10.5px; font-weight: bold; margin-bottom: 4px; color: #1e293b; border-bottom: 1px solid #94a3b8; padding-bottom: 2px;">
      4. DESGLOSE INDIVIDUALIZADO POR VENDEDOR Y EJERCICIO PRESUPUESTAL
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 16px;">
      <thead>
        <tr style="background: #e2e8f0; border-bottom: 1.5px solid #94a3b8; text-align: left;">
          <th style="padding: 4px;">Vendedor</th>
          <th style="padding: 4px;">Sucursal</th>
          <th style="padding: 4px; text-align: center;">Notas Físicas</th>
          <th style="padding: 4px; text-align: right;">Total Físico ($)</th>
          <th style="padding: 4px; text-align: center;">Notas Financieras</th>
          <th style="padding: 4px; text-align: right;">Consumo Financiero ($)</th>
          <th style="padding: 4px; text-align: right;">Ppto. Asignado ($)</th>
          <th style="padding: 4px; text-align: right;">Disponible Restante ($)</th>
          <th style="padding: 4px; text-align: center;">% Consumo</th>
        </tr>
      </thead>
      <tbody>
        ${vendsBreakdown.map(v => `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 4px;"><strong>${v.vendedor}</strong></td>
            <td style="padding: 4px;">${v.sucursal}</td>
            <td style="padding: 4px; text-align: center;">${v.countFis}</td>
            <td style="padding: 4px; text-align: right; color:#2563eb;">${formatCurrency(v.montoFis)}</td>
            <td style="padding: 4px; text-align: center;">${v.countFin}</td>
            <td style="padding: 4px; text-align: right; color:#d97706; font-weight:bold;">${formatCurrency(v.consFin)}</td>
            <td style="padding: 4px; text-align: right;">${formatCurrency(v.limite)}</td>
            <td style="padding: 4px; text-align: right; color:#16a34a; font-weight:bold;">${formatCurrency(v.disponible)}</td>
            <td style="padding: 4px; text-align: center;">${v.pct.toFixed(1)}%</td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- SECCION 4: HISTORIAL DE NOTAS SELECCIONADAS -->
    <div style="font-size: 10.5px; font-weight: bold; margin-bottom: 4px; color: #1e293b; border-bottom: 1px solid #94a3b8; padding-bottom: 2px;">
      5. REGISTRO Y HISTORIAL DETALLADO DE NOTAS DE CRÉDITO (${todasNotasSeleccionadas.length} REGISTROS)
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 8.5px; margin-bottom: 20px;">
      <thead>
        <tr style="background: #e2e8f0; border-bottom: 1.5px solid #94a3b8; text-align: left;">
          <th style="padding: 3px;">Folio</th>
          <th style="padding: 3px;">Tipo</th>
          <th style="padding: 3px;">Sucursal</th>
          <th style="padding: 3px;">Vendedor</th>
          <th style="padding: 3px;">Cliente</th>
          <th style="padding: 3px;">Fecha</th>
          <th style="padding: 3px; text-align: right;">Total ($)</th>
          <th style="padding: 3px; text-align: center;">Estado</th>
        </tr>
      </thead>
      <tbody>
        ${todasNotasSeleccionadas.length === 0 ? '<tr><td colspan="8" style="padding:5px; text-align:center; color:#64748b;">No hay registros con los filtros seleccionados</td></tr>' :
          todasNotasSeleccionadas.map(n => {
            const suc = sucursales.find(s => s.id === n.sucursalId);
            const cli = clientes.find(c => c.id === n.clienteId);
            const ven = vendedores.find(v => v.id === n.vendedorId);
            return `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 3px;"><strong>${n.folio}-${n.serie}</strong></td>
                <td style="padding: 3px;">${n.tipo === 'Fisico' ? 'Físico' : 'Financiero'}</td>
                <td style="padding: 3px;">${suc ? suc.nombre : 'N/A'}</td>
                <td style="padding: 3px;">${ven ? ven.nombre : 'N/A'}</td>
                <td style="padding: 3px;">${cli ? cli.nombre : 'N/A'}</td>
                <td style="padding: 3px;">${n.fechaEmision ? String(n.fechaEmision).substring(0, 10) : ''}</td>
                <td style="padding: 3px; text-align: right; font-weight: bold;">${formatCurrency(n.total)}</td>
                <td style="padding: 3px; text-align: center;">${getNotaDisplayState(n)}</td>
              </tr>
            `;
          }).join('')
        }
      </tbody>
    </table>

    <!-- SECCION FIRMAS -->
    <div style="margin-top: 30px; page-break-inside: avoid;">
      <div style="font-weight: bold; font-size: 10px; margin-bottom: 16px; text-align: center;">VALIDEZ Y CONFIRMACIÓN MEDIANTE FIRMAS AUTÓGRAFAS</div>
      <div style="display: flex; justify-content: space-around; gap: 15px;">
        <div style="text-align: center; width: 30%;">
          <div style="border-bottom: 1px solid #000; height: 32px; margin-bottom: 3px;"></div>
          <div style="font-size: 9px; font-weight: bold;">FIRMA VENDEDOR(ES)</div>
          <div style="font-size: 8px; color: #64748b;">Conformidad Devoluciones e Incidencias</div>
        </div>
        <div style="text-align: center; width: 30%;">
          <div style="border-bottom: 1px solid #000; height: 32px; margin-bottom: 3px;"></div>
          <div style="font-size: 9px; font-weight: bold;">GERENCIA DE SUCURSAL</div>
          <div style="font-size: 8.5px; color: #64748b;">Inspección e Inventario</div>
        </div>
        <div style="text-align: center; width: 30%;">
          <div style="border-bottom: 1px solid #000; height: 32px; margin-bottom: 3px;"></div>
          <div style="font-size: 9px; font-weight: bold;">ADMINISTRACIÓN GENERAL</div>
          <div style="font-size: 8.5px; color: #64748b;">Autorización y Cierre de Ejercicio</div>
        </div>
      </div>
    </div>
  `;

  printArea.appendChild(div);
  window.print();
}

// --- 12. VIEW: MÓDULO FALTANTES EN PICKINGS (ANTES DE SURTIR) ---
let instanceChartFaltantesHorizontal = null;
let currentPkChartPeriod = 'mes';
const MAX_INCIDENCIAS_PICKING_STOP = 5;

// Determina si un producto es "rollo" y/o "bolsa" (se mide en Kilos y se promedia al contar, no se suma)
function isPickingProductKiloPromedio(descripcion) {
  const norm = String(descripcion || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return norm.includes('rollo') || norm.includes('bolsa');
}

// Cuenta cuántas incidencias activas (sin eliminar y sin reset de inventario general) lleva un producto
function getActiveCyclePickingCountForProduct(codigo, descripcion) {
  const codNorm = String(codigo || '').trim().toUpperCase();
  const descNorm = String(descripcion || '').trim().toUpperCase();
  if (!codNorm && !descNorm) return 0;
  return (faltantesPicking || []).filter(f => {
    if (!f || f.eliminado || f.reseteadoInventario) return false;
    const fCod = String(f.codigoInterno || '').trim().toUpperCase();
    const fDesc = String(f.descripcion || '').trim().toUpperCase();
    if (codNorm && fCod) return fCod === codNorm;
    return descNorm && fDesc === descNorm;
  }).length;
}

function updatePickingFormLiveStatus() {
  const inputCodigo = document.getElementById('pk-codigo');
  const inputDesc = document.getElementById('pk-descripcion');
  const banner = document.getElementById('pk-stop-alert-banner');
  const labelCant = document.getElementById('label-pk-cantidad');
  const submitBtn = document.getElementById('btn-submit-faltante-picking');
  if (!banner) return;

  const codigo = (inputCodigo ? inputCodigo.value : '').trim().toUpperCase();
  const descripcion = (inputDesc ? inputDesc.value : '').trim();

  if (!codigo && !descripcion) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    if (labelCant) labelCant.innerHTML = `Cantidad Faltante (Piezas / Cajas o Kilos en Rollo/Bolsa) <span style="color:red;">*</span>`;
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  const esKilo = isPickingProductKiloPromedio(descripcion);
  const countActive = getActiveCyclePickingCountForProduct(codigo, descripcion);

  if (labelCant) {
    labelCant.innerHTML = esKilo
      ? `Cantidad Faltante en <strong>KILOS (kg)</strong> — Producto Rollo/Bolsa (Se promedia al contar) <span style="color:red;">*</span>`
      : `Cantidad Faltante en <strong>PIEZAS / CAJAS</strong> <span style="color:red;">*</span>`;
  }

  banner.classList.remove('hidden');
  if (countActive >= MAX_INCIDENCIAS_PICKING_STOP) {
    banner.style.background = '#fef2f2';
    banner.style.border = '2px solid #dc2626';
    banner.style.color = '#991b1b';
    banner.innerHTML = `
      🛑 <strong>STOP POR REPETICIÓN DE INCIDENCIAS (${countActive}/${MAX_INCIDENCIAS_PICKING_STOP}):</strong>
      El producto <strong>${escapeHtmlAttr(codigo || descripcion)}</strong> ya alcanzó <strong>5 incidencias seguidas</strong>.
      Se da por <strong>"ENTERADO QUE ESTÁ BOTANDO"</strong> y no hay necesidad de seguir poniéndolo hasta que el Administrador realice el <strong>Reset de Inventario General</strong>.
      ${esKilo ? `<div style="margin-top:4px; color:#0369a1;">⚖️ Nota: Este producto contiene "Rollo/Bolsa", por lo que se maneja en <strong>KILOS (kg)</strong> y se <strong>PROMEDIA</strong> al contar.</div>` : ''}
    `;
    if (submitBtn) submitBtn.disabled = true;
  } else {
    if (submitBtn) submitBtn.disabled = false;
    if (esKilo || countActive > 0) {
      banner.style.background = esKilo ? '#f0f9ff' : '#fffbeb';
      banner.style.border = esKilo ? '1px solid #0284c7' : '1px solid #f59e0b';
      banner.style.color = esKilo ? '#0369a1' : '#92400e';
      banner.innerHTML = `
        ${esKilo ? `<div>⚖️ <strong>PRODUCTO EN KILOS (Rollo / Bolsa):</strong> La cantidad capturada se considera en <strong>Kilos (kg)</strong> y al contar en el concentrado <strong>se promedia</strong> (no se suma).</div>` : ''}
        <div>📊 <strong>Incidencias acumuladas en el inventario actual:</strong> <strong>${countActive} de ${MAX_INCIDENCIAS_PICKING_STOP}</strong> ${countActive === 4 ? '<span style="color:#dc2626; font-weight:800;">(¡Atención! Con esta 5ª incidencia se activará el STOP de "Enterado que está botando")</span>' : ''}</div>
      `;
    } else {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
  }
}

function renderPickingBotandoStatusPanel() {
  const btnReset = document.getElementById('btn-pk-reset-inventario-general');
  if (btnReset) {
    if (currentUser && currentUser.rol === 'Administrador') {
      btnReset.classList.remove('hidden');
    } else {
      btnReset.classList.add('hidden');
    }
  }

  const panel = document.getElementById('pk-botando-status-panel');
  if (!panel) return;

  // Agrupar incidencias activas por producto (no eliminadas y no reseteadas por inventario general)
  const countsMap = new Map();
  let lastResetDate = null;
  let lastResetUser = null;

  (faltantesPicking || []).forEach(f => {
    if (!f || f.eliminado) return;
    if (f.reseteadoInventario && f.fechaResetInventario) {
      if (!lastResetDate || f.fechaResetInventario > lastResetDate) {
        lastResetDate = f.fechaResetInventario;
        lastResetUser = f.usuarioResetInventario || 'Administrador';
      }
      return;
    }
    const cod = String(f.codigoInterno || '').trim().toUpperCase();
    const desc = String(f.descripcion || '').trim();
    const key = cod || desc.toUpperCase();
    if (!key) return;
    if (!countsMap.has(key)) {
      countsMap.set(key, { codigo: cod || 'S/C', descripcion: desc, count: 0 });
    }
    countsMap.get(key).count += 1;
  });

  const botandoList = Array.from(countsMap.values()).filter(p => p.count >= MAX_INCIDENCIAS_PICKING_STOP);
  const porBotarList = Array.from(countsMap.values()).filter(p => p.count >= 3 && p.count < MAX_INCIDENCIAS_PICKING_STOP);

  if (botandoList.length === 0 && porBotarList.length === 0 && !lastResetDate) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }

  panel.classList.remove('hidden');
  panel.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <div style="font-size:13px; font-weight:800; color:#991b1b;">
        <i class="fa-solid fa-hand"></i> Control de Repetición de Incidencias (Stop a las 5 Incidencias Seguidas — "Enterado que están botando")
      </div>
      ${lastResetDate ? `<div style="font-size:11px; color:#475569; background:#fff; padding:3px 8px; border-radius:4px; border:1px solid #cbd5e1;">Último Reset de Inventario General: <strong>${escapeHtmlAttr(lastResetDate.substring(0, 10))}</strong> (${escapeHtmlAttr(lastResetUser)})</div>` : ''}
    </div>
    ${botandoList.length > 0 ? `
      <div style="margin-top:8px; font-size:12px; color:#7f1d1d;">
        <strong>🛑 Productos en STOP (5/5 — Enterado que están botando, bloqueados hasta el Inventario General):</strong>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
          ${botandoList.map(p => `<span style="background:#dc2626; color:#fff; padding:4px 10px; border-radius:999px; font-size:11.5px; font-weight:700;">🛑 ${escapeHtmlAttr(p.codigo)} - ${escapeHtmlAttr(p.descripcion)} (${p.count}/5 BOTANDO)</span>`).join('')}
        </div>
      </div>
    ` : `<div style="margin-top:6px; font-size:12px; color:#15803d; font-weight:600;">✅ Ningún producto se encuentra bloqueado en STOP (5/5) en el ciclo de inventario actual.</div>`}
    ${porBotarList.length > 0 ? `
      <div style="margin-top:8px; font-size:11.5px; color:#92400e;">
        <strong>⚠️ Próximos a llegar a 5 incidencias:</strong>
        ${porBotarList.map(p => `<span style="background:#fef3c7; color:#92400e; border:1px solid #f59e0b; padding:2px 8px; border-radius:999px; margin-left:4px; font-weight:700;">${escapeHtmlAttr(p.codigo)} (${p.count}/5)</span>`).join('')}
      </div>
    ` : ''}
  `;
}

// Botón Rojo de Reset de Incidencias por Inventario General (SOLO ADMINISTRADOR)
window.resetIncidenciasPickingInventarioGeneral = async function() {
  if (!currentUser || currentUser.rol !== 'Administrador') {
    alert('⛔ Acceso denegado: Solamente el Administrador puede ejecutar el Reset de Incidencias por Inventario General.');
    return;
  }

  const activosCount = (faltantesPicking || []).filter(f => f && !f.eliminado && !f.reseteadoInventario).length;
  if (!confirm(`🛑 RESET DE INCIDENCIAS POR INVENTARIO GENERAL (SOLO ADMINISTRADOR)\n\n¿Confirmas que se realizó el Inventario General y deseas RESETEAR el contador de repetición de incidencias (Stop 5/5 de productos "botando")?\n\n• Se reiniciarán los contadores de ${activosCount} incidencia(s) activa(s) a 0/5.\n• Todos los productos podrán volver a capturarse nuevamente.\n• El historial y reportes anteriores se conservan intactos.`)) {
    return;
  }

  const fechaReset = new Date().toISOString();
  const usuarioNombre = currentUser.nombre || 'Administrador';

  faltantesPicking = (faltantesPicking || []).map(f => {
    if (f && !f.eliminado && !f.reseteadoInventario) {
      return {
        ...f,
        reseteadoInventario: true,
        fechaResetInventario: fechaReset,
        usuarioResetInventario: usuarioNombre
      };
    }
    return f;
  });

  saveData('ca_faltantes_picking', faltantesPicking);
  updatePickingFormLiveStatus();
  renderFaltantesPickingView();

  try {
    if (!SQL_TUNNEL_BASE) await resolveServerURL();
    await fetch(`${SQL_TUNNEL_BASE}/api/faltantes-picking/reset-inventario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fechaReset, usuarioNombre })
    });
  } catch (err) {
    console.warn('[resetIncidenciasPickingInventarioGeneral] Aviso sincronizando API:', err);
  }

  alert('✅ Reset por Inventario General aplicado correctamente. Todos los contadores de repetición de incidencias (5/5) han quedado en 0.');
};

function setupFaltantesPickingView() {
  const form = document.getElementById('form-faltante-picking');
  if (!form || form.dataset.initialized === 'true') return;
  form.dataset.initialized = 'true';

  // Llenar dropdowns
  refreshAllModuleDropdowns();
  populatePickingProductDatalist();

  // Autocompletado dinámico de descripción al escribir/seleccionar código y verificación de Kilos / Stop 5/5
  const inputCodigo = document.getElementById('pk-codigo');
  const inputDesc = document.getElementById('pk-descripcion');
  if (inputCodigo && inputDesc) {
    inputCodigo.addEventListener('input', (e) => {
      const val = e.target.value.trim().toUpperCase();
      if (val) {
        const match = productosMasterPicking.find(p => String(p.codigoInterno).trim().toUpperCase() === val);
        if (match && match.descripcion) {
          inputDesc.value = match.descripcion;
        }
      }
      updatePickingFormLiveStatus();
    });
    inputDesc.addEventListener('input', () => {
      updatePickingFormLiveStatus();
    });
  }

  // Envío de formulario con candado anti-duplicados y respuesta inmediata
  let _isSubmittingPicking = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (_isSubmittingPicking) return;
    if (!currentUser) return;
    if (currentUser.rol === 'Vendedor') {
      alert("Acceso denegado: Los vendedores no pueden registrar faltantes en pickings.");
      return;
    }

    const numPicking = document.getElementById('pk-num-picking').value.trim();
    const clienteId = document.getElementById('pk-cliente').value;
    const codigo = document.getElementById('pk-codigo').value.trim().toUpperCase();
    const descripcion = document.getElementById('pk-descripcion').value.trim();
    const rawCant = parseFloat(document.getElementById('pk-cantidad').value) || 0;
    const esKilo = isPickingProductKiloPromedio(descripcion);
    const cantidad = Math.round(rawCant * 10000) / 10000;
    const sucursalId = document.getElementById('pk-sucursal').value;
    const observaciones = document.getElementById('pk-observaciones').value.trim();

    if (!numPicking || !clienteId || !codigo || !descripcion || cantidad <= 0 || !sucursalId) {
      alert("Por favor completa todos los campos requeridos con datos válidos.");
      return;
    }

    // STOP POR REPETICIÓN DE INCIDENCIAS (5 incidencias seguidas -> "Enterado que están botando")
    const incidenciasActivas = getActiveCyclePickingCountForProduct(codigo, descripcion);
    if (incidenciasActivas >= MAX_INCIDENCIAS_PICKING_STOP) {
      alert(`🛑 STOP — PRODUCTO "BOTANDO" (${incidenciasActivas}/${MAX_INCIDENCIAS_PICKING_STOP} incidencias):\n\nEl producto "${codigo} - ${descripcion}" ya tiene 5 incidencias seguidas registradas.\nSe da por ENTERADO que está "botando" y no hay necesidad de seguir poniéndolo.\n\nSolo se podrá volver a capturar cuando el Administrador realice el Reset por Inventario General (botón rojo).`);
      updatePickingFormLiveStatus();
      return;
    }

    // Evitar duplicar el mismo Picking + Producto + Cliente
    const dupIdx = faltantesPicking.findIndex(f =>
      !f.eliminado &&
      String(f.numPicking || '').trim().toUpperCase() === numPicking.toUpperCase() &&
      String(f.codigoInterno || '').trim().toUpperCase() === codigo &&
      String(f.clienteId || '').trim() === String(clienteId).trim()
    );
    if (dupIdx !== -1) {
      alert(`El faltante del producto ${codigo} en el Picking ${numPicking} para este cliente ya está registrado.`);
      form.reset();
      if (currentUser.sucursalId) {
        document.getElementById('pk-sucursal').value = currentUser.sucursalId;
      }
      updatePickingFormLiveStatus();
      renderFaltantesPickingView();
      return;
    }

    const cliObj = clientes.find(c => c.id === clienteId);
    const cliNombre = cliObj ? cliObj.nombre : 'Cliente General';
    const sucObj = sucursales.find(s => s.id === sucursalId);
    const sucNombre = sucObj ? sucObj.nombre : 'Sucursal Matriz';

    const fechaHoy = new Date().toISOString().split('T')[0];

    const nuevoTotalIncidencias = incidenciasActivas + 1;
    const llegaAlStopQuinta = nuevoTotalIncidencias >= MAX_INCIDENCIAS_PICKING_STOP;

    const nuevoFaltante = {
      id: 'FP-' + Date.now(),
      numPicking: numPicking,
      fecha: fechaHoy,
      fechaRegistro: new Date().toISOString(),
      clienteId: clienteId,
      clienteNombre: cliNombre,
      codigoInterno: codigo,
      descripcion: descripcion,
      cantidad: cantidad,
      unidadMedida: esKilo ? 'kg' : 'pzas',
      numIncidenciaCiclo: nuevoTotalIncidencias,
      bloqueadoBotando: llegaAlStopQuinta,
      sucursalId: sucursalId,
      sucursalNombre: sucNombre,
      observaciones: llegaAlStopQuinta
        ? (observaciones ? `${observaciones} | [STOP 5/5: ENTERADO QUE ESTÁ BOTANDO]` : '[STOP 5/5: ENTERADO QUE ESTÁ BOTANDO]')
        : observaciones,
      usuarioId: currentUser.id,
      usuarioNombre: currentUser.nombre,
      usuarioRol: currentUser.rol
    };

    _isSubmittingPicking = true;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      // 1. Guardar en memoria de faltantes y limpiar formulario DE INMEDIATO (para evitar segundos clics)
      window._pendingPickingItem = nuevoFaltante;
      faltantesPicking.unshift(nuevoFaltante);
      saveData('ca_faltantes_picking', faltantesPicking);

      // Si alcanzó la 5ª incidencia, guardar de inmediato el bloqueo en el borrador del Concentrado
      if (llegaAlStopQuinta && typeof window.updateDraftConteoPicking === 'function') {
        const draftKey = codigo || ('DESC:' + descripcion.toUpperCase());
        const existingDraft = (window._draftConteoPicking && window._draftConteoPicking[draftKey]) || {};
        window.updateDraftConteoPicking(
          draftKey,
          'loSucedido',
          existingDraft.loSucedido
            ? `${existingDraft.loSucedido} | 🛑 STOP 5/5: Enterado que está botando (${fechaHoy})`
            : `🛑 STOP 5/5: Enterado que está botando (${fechaHoy})`
        );
      }

      // 2. Guardar/Actualizar catálogo máster de productos reutilizables
      const masterIdx = productosMasterPicking.findIndex(p => String(p.codigoInterno).trim().toUpperCase() === codigo);
      if (masterIdx !== -1) {
        productosMasterPicking[masterIdx].descripcion = descripcion;
      } else {
        productosMasterPicking.push({ codigoInterno: codigo, descripcion: descripcion });
      }
      saveData('ca_productos_picking_master', productosMasterPicking);

      form.reset();
      if (currentUser.sucursalId) {
        document.getElementById('pk-sucursal').value = currentUser.sucursalId;
      }
      updatePickingFormLiveStatus();
      populatePickingProductDatalist();
      renderFaltantesPickingView();

      // 3. Enviar a la API remota
      try {
        await fetch(`${SQL_TUNNEL_BASE}/api/faltantes-picking`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nuevoFaltante)
        });
      } catch (err) {
        console.warn("No se pudo sincronizar faltante con la API:", err);
      } finally {
        window._pendingPickingItem = null;
      }

      const unidadTxt = esKilo ? 'kg' : 'unidades';
      if (llegaAlStopQuinta) {
        alert(`✅ 5ª INCIDENCIA GUARDADA Y PRODUCTO BLOQUEADO (${cantidad} ${unidadTxt} de ${codigo}).\n\n🛑 SE DA POR "ENTERADO QUE ESTÁ BOTANDO" (5/5):\nLa incidencia ya quedó guardada y el producto ha quedado BLOQUEADO automáticamente en el módulo de Picking hasta que el Administrador realice el Reset en el Inventario General.`);
      } else {
        alert(`Faltante en Picking ${numPicking} registrado con éxito (${cantidad} ${unidadTxt} de ${codigo} — Incidencia ${nuevoTotalIncidencias}/5).`);
      }
      renderFaltantesPickingView();
    } finally {
      _isSubmittingPicking = false;
      if (submitBtn) submitBtn.disabled = false;
      updatePickingFormLiveStatus();
    }
  });

  // Listeners para filtros de gráfica por período
  const periodButtons = document.querySelectorAll('#pk-chart-period-filters button');
  periodButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      periodButtons.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      currentPkChartPeriod = e.target.dataset.period || 'mes';
      renderFaltantesPickingHorizontalChart(currentPkChartPeriod);
    });
  });

  // Listeners para filtros de la tabla de histórico
  ['filter-pk-fecha-inicio', 'filter-pk-fecha-fin', 'filter-pk-cliente', 'filter-pk-search'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => renderFaltantesPickingTable());
      el.addEventListener('input', () => renderFaltantesPickingTable());
    }
  });
}

function populatePickingProductDatalist() {
  const datalist = document.getElementById('list-productos-picking');
  if (!datalist) return;
  datalist.innerHTML = '';
  productosMasterPicking.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.codigoInterno;
    opt.textContent = `${p.codigoInterno} - ${p.descripcion}`;
    datalist.appendChild(opt);
  });
}

function renderFaltantesPickingView() {
  if (!currentUser) return;
  refreshAllModuleDropdowns();
  populatePickingProductDatalist();

  // Autoseleccionar sucursal del usuario
  const selectSuc = document.getElementById('pk-sucursal');
  if (selectSuc && currentUser.sucursalId && !selectSuc.value) {
    selectSuc.value = currentUser.sucursalId;
  }

  renderPickingBotandoStatusPanel();
  updatePickingFormLiveStatus();
  renderFaltantesPickingTable();
  renderFaltantesPickingHorizontalChart(currentPkChartPeriod);
}

function renderFaltantesPickingTable() {
  const tbody = document.querySelector('#table-faltantes-picking-results tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  renderPickingBotandoStatusPanel();

  const fInicio = document.getElementById('filter-pk-fecha-inicio')?.value || '';
  const fFin = document.getElementById('filter-pk-fecha-fin')?.value || '';
  const cliSel = document.getElementById('filter-pk-cliente')?.value || '';
  const query = (document.getElementById('filter-pk-search')?.value || '').toLowerCase().trim();

  let filtrados = faltantesPicking.filter(n => {
    if (n.eliminado) return false;

    // Filtro sucursal para Gerente
    if (currentUser.rol === 'Gerente' && n.sucursalId !== currentUser.sucursalId) {
      return false;
    }

    if (fInicio && n.fecha < fInicio) return false;
    if (fFin && n.fecha > fFin) return false;
    if (cliSel && n.clienteId !== cliSel) return false;
    if (query) {
      const matchPk = String(n.numPicking || '').toLowerCase().includes(query);
      const matchCod = String(n.codigoInterno || '').toLowerCase().includes(query);
      const matchDesc = String(n.descripcion || '').toLowerCase().includes(query);
      const matchCli = String(n.clienteNombre || '').toLowerCase().includes(query);
      if (!matchPk && !matchCod && !matchDesc && !matchCli) return false;
    }
    return true;
  });

  // Guardar resultado global para exportación
  window.currentFaltantesPickingFiltered = filtrados;

  if (filtrados.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:var(--text-muted);">No hay faltantes en picking registrados para los filtros seleccionados.</td></tr>`;
    document.getElementById('pk-total-units').textContent = '0';
    if (typeof renderPickingConcentradoTable === 'function') renderPickingConcentradoTable();
    if (typeof renderPickingHistorialConteos === 'function') renderPickingHistorialConteos();
    return;
  }

  let totalUnidades = 0;

  filtrados.forEach(item => {
    const cant = parseFloat(item.cantidad) || 0;
    const esKilo = isPickingProductKiloPromedio(item.descripcion);
    const incCount = getActiveCyclePickingCountForProduct(item.codigoInterno, item.descripcion);
    const isBotando = !item.reseteadoInventario && incCount >= MAX_INCIDENCIAS_PICKING_STOP;
    totalUnidades += cant;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${item.fecha || ''}</td>
      <td><strong>${item.numPicking || 'N/A'}</strong></td>
      <td>${item.clienteNombre || 'N/A'}</td>
      <td><span class="badge badge-secondary" style="font-family:monospace;">${item.codigoInterno || ''}</span></td>
      <td>
        <strong>${item.descripcion || ''}</strong>
        ${esKilo ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; font-size:10px; margin-left:4px;">⚖️ Kilos (Promedia)</span>` : ''}
        ${isBotando ? `<span class="badge" style="background:#dc2626; color:#fff; font-size:10px; margin-left:4px;">🛑 BOTANDO (${incCount}/5 - Enterado)</span>` : ''}
        ${item.reseteadoInventario ? `<span class="badge" style="background:#f1f5f9; color:#64748b; font-size:10px; margin-left:4px;"> Inv. Anterior</span>` : ''}
      </td>
      <td style="text-align: center; color: var(--danger-color); font-size: 14px; font-weight: 700;">
        ${formatQtyMin2(cant, esKilo)} <span style="font-size:11px; font-weight:600; color:#475569;">${esKilo ? 'kg' : 'pzas'}</span>
      </td>
      <td>${item.sucursalNombre || 'N/A'}</td>
      <td>${item.usuarioNombre || 'Usuario'} (${item.usuarioRol || 'Rol'})</td>
      <td style="text-align: center;">
        <button class="btn btn-danger btn-sm" onclick="deleteFaltantePicking('${item.id}')" title="Eliminar Incidencia" style="padding: 2px 8px;"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const totalEl = document.getElementById('pk-total-units');
  if (totalEl) totalEl.textContent = formatQtyMin2(Math.round(totalUnidades * 100) / 100);

  if (typeof renderPickingConcentradoTable === 'function') renderPickingConcentradoTable();
  if (typeof renderPickingHistorialConteos === 'function') renderPickingHistorialConteos();
}

function renderFaltantesPickingHorizontalChart(period = 'mes') {
  const canvasEl = document.getElementById('chartFaltantesPickingHorizontal');
  if (!canvasEl || typeof Chart === 'undefined') return;

  const hoyStr = new Date().toISOString().split('T')[0];
  const hoyDt = new Date(hoyStr);

  let filtrados = faltantesPicking.filter(n => !n.eliminado);

  if (currentUser.rol === 'Gerente') {
    filtrados = filtrados.filter(n => n.sucursalId === currentUser.sucursalId);
  }

  filtrados = filtrados.filter(n => {
    if (!n.fecha) return true;
    if (period === 'dia') {
      return n.fecha === hoyStr;
    } else if (period === 'semana') {
      const nDt = new Date(n.fecha);
      const diffTime = Math.abs(hoyDt - nDt);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= 7;
    } else if (period === 'mes') {
      return n.fecha.substring(0, 7) === hoyStr.substring(0, 7);
    }
    return true; // 'todo'
  });

  // Agrupar por producto (Código - Descripción); para Rollo/Bolsa se promedia en Kilos
  const productTotals = {};
  filtrados.forEach(item => {
    const cod = String(item.codigoInterno || '').trim().toUpperCase();
    const desc = String(item.descripcion || '').trim();
    const esKilo = isPickingProductKiloPromedio(desc);
    const key = cod || desc;
    const qty = parseFloat(item.cantidad) || 0;
    if (!productTotals[key]) {
      productTotals[key] = {
        label: `${cod} - ${desc}${esKilo ? ' (kg Prom.)' : ''}`,
        suma: 0,
        count: 0,
        esKilo,
        cantidad: 0
      };
    }
    productTotals[key].suma += qty;
    productTotals[key].count += 1;
    productTotals[key].cantidad = productTotals[key].esKilo
      ? Math.round((productTotals[key].suma / productTotals[key].count) * 100) / 100
      : productTotals[key].suma;
  });

  let sorted = Object.values(productTotals).sort((a, b) => b.cantidad - a.cantidad).slice(0, 10);

  if (sorted.length === 0) {
    sorted = [
      { label: 'Sin faltantes registrados en el período', cantidad: 0 }
    ];
  }

  const labels = sorted.map(i => i.label);
  const dataValues = sorted.map(i => i.cantidad);

  if (instanceChartFaltantesHorizontal) {
    instanceChartFaltantesHorizontal.destroy();
  }

  const ctx = canvasEl.getContext('2d');
  instanceChartFaltantesHorizontal = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Faltantes en Picking (Piezas o Kilos Promedio en Rollo/Bolsa)',
        data: dataValues,
        backgroundColor: 'rgba(220, 38, 38, 0.85)',
        borderColor: 'rgba(185, 28, 28, 1)',
        borderWidth: 1.5,
        borderRadius: 4
      }]
    },
    options: {
      indexAxis: 'y', // Convertir a Gráfica de Barras Horizontal
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'top' },
        tooltip: {
          callbacks: {
            label: function (context) {
              const itemObj = sorted[context.dataIndex];
              if (itemObj && itemObj.esKilo) {
                return ` ${formatQtyMin2(context.raw, true)} kg (Promedio de ${itemObj.count} incidencia(s))`;
              }
              return ` ${formatQtyMin2(context.raw)} piezas faltantes en picking`;
            }
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true
        }
      }
    }
  });
}

window.deleteFaltantePicking = function(id) {
  if (!confirm("¿Estás seguro de que deseas eliminar este registro de faltante en picking?")) return;
  const idx = faltantesPicking.findIndex(n => n.id === id);
  if (idx !== -1) {
    faltantesPicking.splice(idx, 1);
    saveData('ca_faltantes_picking', faltantesPicking);
    try {
      fetch(`${SQL_TUNNEL_BASE}/api/faltantes-picking/${id}`, { method: 'DELETE' });
    } catch (err) {}
    alert("Registro eliminado.");
    renderFaltantesPickingView();
  }
};

window.exportFaltantesPickingToCSV = function() {
  const items = window.currentFaltantesPickingFiltered || faltantesPicking.filter(n => !n.eliminado);

  const fInicio = document.getElementById('filter-pk-fecha-inicio')?.value || 'Inicio';
  const fFin = document.getElementById('filter-pk-fecha-fin')?.value || 'Hoy';
  const fechaHoy = new Date().toISOString().split('T')[0];

  let csvContent = "\uFEFF";
  csvContent += "=== CASA AYALA - REPORTE DE INCIDENCIAS DE FALTANTES EN PICKINGS ===\n";
  csvContent += `Fecha Generación,${fechaHoy}\n`;
  csvContent += `Período Consultado,${fInicio} al ${fFin}\n`;
  csvContent += `Generado Por,${currentUser ? currentUser.nombre : 'Usuario'} (${currentUser ? currentUser.rol : 'Rol'})\n\n`;

  csvContent += "Fecha,No. Picking,Cliente,Sucursal,Código Interno,Descripción Producto,Cantidad Faltante,Observaciones,Capturó\n";

  let totalUnidades = 0;

  items.forEach(n => {
    const qty = parseFloat(n.cantidad) || 0;
    const esKilo = isPickingProductKiloPromedio(n.descripcion);
    totalUnidades += qty;
    const cleanObs = String(n.observaciones || '').replace(/,/g, ' ');
    const cleanDesc = String(n.descripcion || '').replace(/,/g, ' ');
    const cleanCli = String(n.clienteNombre || '').replace(/,/g, ' ');
    const qtyFormatted = (esKilo || !Number.isInteger(qty)) ? qty.toFixed(2) : qty;
    csvContent += `${n.fecha || ''},"${n.numPicking || ''}","${cleanCli}","${n.sucursalNombre || ''}","${n.codigoInterno || ''}","${cleanDesc}",${qtyFormatted},"${cleanObs}","${n.usuarioNombre || ''}"\n`;
  });

  csvContent += `\nTOTAL REGISTROS,${items.length}\n`;
  csvContent += `TOTAL UNIDADES FALTANTES,${!Number.isInteger(totalUnidades) ? totalUnidades.toFixed(2) : totalUnidades}\n`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `CasaAyala_Faltantes_Picking_${fechaHoy}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

window.printFaltantesPickingReport = function() {
  const items = window.currentFaltantesPickingFiltered || faltantesPicking.filter(n => !n.eliminado);
  const printArea = document.getElementById('print-area');
  if (!printArea) return;

  const fInicio = document.getElementById('filter-pk-fecha-inicio')?.value || '';
  const fFin = document.getElementById('filter-pk-fecha-fin')?.value || '';
  const periodText = (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Período Completo';

  let totalUnidades = 0;

  printArea.innerHTML = '';
  const div = document.createElement('div');
  div.style.padding = '20px';
  div.style.fontFamily = 'Inter, sans-serif';
  div.style.color = '#000';

  div.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #800000; padding-bottom:10px; margin-bottom:15px;">
      <div>
        <h2 style="margin:0; font-size:18px; color:#800000;">CASA AYALA - REPORTE DE FALTANTES EN PICKING</h2>
        <div style="font-size:11px; color:#475569;">Incidencias Detectadas Antes del Surtido de Mercancía</div>
      </div>
      <div style="text-align:right; font-size:11px;">
        <div><strong>Fecha Emisión:</strong> ${new Date().toLocaleDateString('es-MX')}</div>
        <div><strong>Período:</strong> ${periodText}</div>
        <div><strong>Usuario:</strong> ${currentUser ? currentUser.nombre : ''} (${currentUser ? currentUser.rol : ''})</div>
      </div>
    </div>

    <table style="width:100%; border-collapse:collapse; font-size:10px; margin-bottom:20px;">
      <thead>
        <tr style="background:#f1f5f9; border-bottom:1px solid #000;">
          <th style="padding:6px; text-align:left;">Fecha</th>
          <th style="padding:6px; text-align:left;">No. Picking</th>
          <th style="padding:6px; text-align:left;">Cliente</th>
          <th style="padding:6px; text-align:left;">Código</th>
          <th style="padding:6px; text-align:left;">Descripción Producto</th>
          <th style="padding:6px; text-align:center;">Cant. Faltante</th>
          <th style="padding:6px; text-align:left;">Sucursal</th>
          <th style="padding:6px; text-align:left;">Observaciones</th>
        </tr>
      </thead>
      <tbody>
        ${items.map(item => {
          const qty = parseFloat(item.cantidad) || 0;
          const esKilo = isPickingProductKiloPromedio(item.descripcion);
          totalUnidades += qty;
          return `
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:5px;">${item.fecha || ''}</td>
              <td style="padding:5px;"><strong>${item.numPicking || ''}</strong></td>
              <td style="padding:5px;">${item.clienteNombre || ''}</td>
              <td style="padding:5px;">${item.codigoInterno || ''}</td>
              <td style="padding:5px;">${item.descripcion || ''}</td>
              <td style="padding:5px; text-align:center; font-weight:bold; color:#dc2626;">${formatQtyMin2(qty, esKilo)} ${esKilo ? 'kg' : ''}</td>
              <td style="padding:5px;">${item.sucursalNombre || ''}</td>
              <td style="padding:5px;">${item.observaciones || 'N/A'}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>

    <div style="text-align:right; font-size:13px; font-weight:bold; margin-bottom:30px;">
      TOTAL UNIDADES FALTANTES EN EL PERÍODO: <span style="color:#dc2626;">${formatQtyMin2(totalUnidades)}</span>
    </div>

    <div style="margin-top:40px; page-break-inside:avoid;">
      <div style="display:flex; justify-content:space-around;">
        <div style="text-align:center; width:35%;">
          <div style="border-bottom:1px solid #000; height:35px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">SUPERVISIÓN DE ALMACÉN / PICKING</div>
          <div style="font-size:9px; color:#64748b;">Reporte e Inspección de Faltantes</div>
        </div>
        <div style="text-align:center; width:35%;">
          <div style="border-bottom:1px solid #000; height:35px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">CONTABILIDAD / GERENCIA</div>
          <div style="font-size:9px; color:#64748b;">Revisión y Ajuste de Inv. / Compras</div>
        </div>
      </div>
    </div>
  `;

  printArea.appendChild(div);
  window.print();
};

// =========================================================================
// CONCENTRADO DE PRODUCTOS PARA CONTEO FÍSICO Y CAPTURA DE RAZONES / LO SUCEDIDO
// =========================================================================
window._draftConteoPicking = loadData('ca_draft_conteo_picking', {});
window._lastConcentradoSignature = '';

const RAZONES_CONTEO_PICKING = [
  'Sin existencia física real en bodega',
  'Sí había existencia (Error de surtido / ubicación)',
  'Mal acomodado / En otro pasillo',
  'Mercancía dañada / Caducada / Mal estado',
  'Diferencia de inventario / Merma',
  'Pendiente de ingreso / Recepción de proveedor',
  'Error de captura en pedido / Picking',
  'Otra razón'
];

function escapeHtmlAttr(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getPickingConcentradoItems(customSource) {
  const items = Array.isArray(customSource)
    ? customSource
    : (window.currentFaltantesPickingFiltered || faltantesPicking.filter(n => !n.eliminado));

  const map = new Map();
  items.forEach(item => {
    if (!item || item.eliminado) return;
    const rawCode = String(item.codigoInterno || '').trim().toUpperCase();
    const rawDesc = String(item.descripcion || '').trim();
    const key = rawCode || ('DESC:' + rawDesc.toUpperCase());
    if (!key) return;

    const cant = parseFloat(item.cantidad) || 0;
    if (!map.has(key)) {
      const masterMatch = rawCode
        ? (productosMasterPicking || []).find(p => String(p.codigoInterno || '').trim().toUpperCase() === rawCode)
        : null;
      const resolvedDesc = (masterMatch && masterMatch.descripcion) ? masterMatch.descripcion : (rawDesc || 'Sin descripción');
      const esKilo = isPickingProductKiloPromedio(resolvedDesc);
      map.set(key, {
        key,
        codigoInterno: rawCode || 'S/C',
        descripcion: resolvedDesc,
        esKiloPromedio: esKilo,
        unidadMedida: esKilo ? 'kg' : 'pzas',
        sumaCantidades: 0,
        numIncidencias: 0,
        cantidadTotalFaltante: 0,
        incidenciasCicloActivo: getActiveCyclePickingCountForProduct(rawCode, resolvedDesc),
        pickings: [],
        clientes: [],
        sucursales: [],
        fechas: [],
        observacionesPrevias: []
      });
    }
    const entry = map.get(key);
    entry.sumaCantidades += cant;
    entry.numIncidencias += 1;
    if (rawDesc && (!entry.descripcion || entry.descripcion === 'Sin descripción')) {
      entry.descripcion = rawDesc;
      entry.esKiloPromedio = isPickingProductKiloPromedio(rawDesc);
      entry.unidadMedida = entry.esKiloPromedio ? 'kg' : 'pzas';
    }
    // Productos con "rollo" y/o "bolsa" son KILOS y SE PROMEDIAN al contar (no se suman)
    if (entry.esKiloPromedio) {
      entry.cantidadTotalFaltante = Math.round((entry.sumaCantidades / entry.numIncidencias) * 100) / 100;
    } else {
      entry.cantidadTotalFaltante = Math.round(entry.sumaCantidades * 100) / 100;
    }

    const pkNum = String(item.numPicking || '').trim();
    if (pkNum && !entry.pickings.includes(pkNum)) entry.pickings.push(pkNum);
    const cliNom = String(item.clienteNombre || '').trim();
    if (cliNom && !entry.clientes.includes(cliNom)) entry.clientes.push(cliNom);
    const sucNom = String(item.sucursalNombre || item.sucursalId || '').trim();
    if (sucNom && !entry.sucursales.includes(sucNom)) entry.sucursales.push(sucNom);
    const fStr = String(item.fecha || '').trim();
    if (fStr && !entry.fechas.includes(fStr)) entry.fechas.push(fStr);
    const obsStr = String(item.observaciones || '').trim();
    if (obsStr && !entry.observacionesPrevias.includes(obsStr)) entry.observacionesPrevias.push(obsStr);
  });

  return Array.from(map.values()).sort((a, b) => {
    if (b.cantidadTotalFaltante !== a.cantidadTotalFaltante) {
      return b.cantidadTotalFaltante - a.cantidadTotalFaltante;
    }
    return String(a.codigoInterno).localeCompare(String(b.codigoInterno));
  });
}

window.updateDraftConteoPicking = function(key, field, value) {
  if (!window._draftConteoPicking || typeof window._draftConteoPicking !== 'object') {
    window._draftConteoPicking = {};
  }
  if (!window._draftConteoPicking[key]) {
    window._draftConteoPicking[key] = { conteoFisico: '', razon: '', loSucedido: '' };
  }
  window._draftConteoPicking[key][field] = value;
  saveData('ca_draft_conteo_picking', window._draftConteoPicking);
};

function renderPickingConcentradoTable(forceRebuild = false) {
  const tbody = document.querySelector('#table-pk-concentrado-conteo tbody');
  if (!tbody) return;

  const fechaInput = document.getElementById('pk-conteo-fecha');
  if (fechaInput && !fechaInput.value) {
    fechaInput.value = localDateStr();
  }
  const respInput = document.getElementById('pk-conteo-responsable');
  if (respInput && !respInput.value && currentUser && currentUser.nombre) {
    respInput.value = currentUser.nombre;
  }

  const concentrado = getPickingConcentradoItems();
  const totalProdsEl = document.getElementById('pk-concentrado-total-prods');
  const totalUnitsEl = document.getElementById('pk-concentrado-total-units');

  const totalUnidades = Math.round(concentrado.reduce((acc, c) => acc + (c.cantidadTotalFaltante || 0), 0) * 100) / 100;
  if (totalProdsEl) totalProdsEl.textContent = concentrado.length.toLocaleString('es-MX');
  if (totalUnitsEl) totalUnitsEl.textContent = formatQtyMin2(totalUnidades);

  const newSig = concentrado.map(c => `${c.key}:${c.cantidadTotalFaltante}:${c.incidenciasCicloActivo}:${c.pickings.join(',')}`).join('|');

  // Si el usuario está escribiendo dentro de la tabla de captura y los productos concentrados no cambiaron, no reconstruir el DOM
  const activeEl = document.activeElement;
  const isTypingInsideTable = activeEl && tbody.contains(activeEl);
  if (!forceRebuild && isTypingInsideTable && window._lastConcentradoSignature === newSig) {
    return;
  }
  window._lastConcentradoSignature = newSig;

  tbody.innerHTML = '';

  if (concentrado.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-muted);">No hay productos faltantes en el período filtrado para concentrar.</td></tr>`;
    return;
  }

  concentrado.forEach(item => {
    const draft = (window._draftConteoPicking && window._draftConteoPicking[item.key]) || {
      conteoFisico: '',
      razon: '',
      loSucedido: item.observacionesPrevias.length > 0 ? item.observacionesPrevias.join(' / ') : ''
    };
    const safeKey = escapeHtmlAttr(item.key);
    const optionsHtml = [
      `<option value="">-- Seleccionar razón --</option>`,
      ...RAZONES_CONTEO_PICKING.map(r => `<option value="${escapeHtmlAttr(r)}" ${draft.razon === r ? 'selected' : ''}>${escapeHtmlAttr(r)}</option>`)
    ].join('');

    const isBotando = (item.incidenciasCicloActivo || 0) >= MAX_INCIDENCIAS_PICKING_STOP;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="badge badge-secondary" style="font-family:monospace; font-size:12px;">${escapeHtmlAttr(item.codigoInterno)}</span></td>
      <td>
        <strong>${escapeHtmlAttr(item.descripcion)}</strong>
        ${item.esKiloPromedio ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; font-size:10px; margin-left:4px;">⚖️ KILOS (Se promedia)</span>` : ''}
        ${isBotando ? `<span class="badge" style="background:#dc2626; color:#fff; font-size:10px; margin-left:4px;">🛑 BOTANDO (${item.incidenciasCicloActivo}/5 - Enterado)</span>` : ''}
        ${item.clientes.length > 0 ? `<div style="font-size:11px; color:var(--text-muted);">Clientes: ${escapeHtmlAttr(item.clientes.join(', '))}</div>` : ''}
      </td>
      <td style="text-align:center;">
        <span class="badge badge-primary" style="background:#0284c7; color:#fff;">${item.pickings.length} picking(s)</span>
        <div style="font-size:11px; color:var(--text-muted); margin-top:3px; max-width:180px; margin-left:auto; margin-right:auto; word-break:break-word;">
          ${escapeHtmlAttr(item.pickings.join(', '))}
        </div>
      </td>
      <td style="text-align:center; color:var(--danger-color); font-size:15px; font-weight:800;">
        ${formatQtyMin2(item.cantidadTotalFaltante, item.esKiloPromedio)} <span style="font-size:11px; font-weight:700; color:${item.esKiloPromedio ? '#0369a1' : '#475569'};">${item.esKiloPromedio ? 'kg (Prom.)' : 'pzas'}</span>
        ${item.esKiloPromedio && item.numIncidencias > 1 ? `<div style="font-size:10px; color:#0369a1; font-weight:600;">Prom. de ${item.numIncidencias} inc.</div>` : ''}
      </td>
      <td style="text-align:center;">
        <input type="number" class="form-control pk-input-conteo-fisico" data-key="${safeKey}" step="any" min="0"
          placeholder="${item.esKiloPromedio ? 'Kilos (kg)' : 'Piezas'}" value="${escapeHtmlAttr(draft.conteoFisico)}"
          style="font-size:13px; font-weight:700; text-align:center; height:34px;"
          oninput="updateDraftConteoPicking(this.getAttribute('data-key'), 'conteoFisico', this.value)">
      </td>
      <td>
        <select class="form-control pk-select-razon-conteo" data-key="${safeKey}"
          style="font-size:12px; height:34px;"
          onchange="updateDraftConteoPicking(this.getAttribute('data-key'), 'razon', this.value)">
          ${optionsHtml}
        </select>
      </td>
      <td>
        <input type="text" class="form-control pk-input-sucedido-conteo" data-key="${safeKey}"
          placeholder="¿Qué sucedió / qué se encontró al contar?" value="${escapeHtmlAttr(draft.loSucedido)}"
          style="font-size:12px; height:34px;"
          oninput="updateDraftConteoPicking(this.getAttribute('data-key'), 'loSucedido', this.value)">
      </td>
    `;
    tbody.appendChild(tr);
  });
}

window.clearPickingConteoDraft = function() {
  if (!confirm('¿Deseas limpiar los datos capturados en la tabla de conteo actual?')) return;
  window._draftConteoPicking = {};
  saveData('ca_draft_conteo_picking', {});
  const notasGral = document.getElementById('pk-conteo-notas-gral');
  if (notasGral) notasGral.value = '';
  const fechaEl = document.getElementById('pk-conteo-fecha');
  if (fechaEl) fechaEl.value = localDateStr();
  renderPickingConcentradoTable(true);
};

// 1. IMPRIMIBLE APARTE: FORMATO CONCENTRADO PARA IR A CONTAR A BODEGA
window.printPickingConcentradoParaContar = function() {
  const concentrado = getPickingConcentradoItems();
  if (concentrado.length === 0) {
    alert('No hay productos en el concentrado actual para imprimir.');
    return;
  }
  const printArea = document.getElementById('print-area');
  if (!printArea) return;

  const fInicio = document.getElementById('filter-pk-fecha-inicio')?.value || '';
  const fFin = document.getElementById('filter-pk-fecha-fin')?.value || '';
  const periodText = (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Período Activo';
  const fechaConteo = document.getElementById('pk-conteo-fecha')?.value || localDateStr();
  const responsable = document.getElementById('pk-conteo-responsable')?.value || (currentUser ? currentUser.nombre : 'Almacén / Contabilidad');

  let totalUnidades = 0;

  printArea.innerHTML = '';
  const div = document.createElement('div');
  div.style.padding = '18px';
  div.style.fontFamily = 'Inter, sans-serif';
  div.style.color = '#000';

  div.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0284c7; padding-bottom:10px; margin-bottom:14px;">
      <div>
        <h2 style="margin:0; font-size:17px; color:#0f172a;">CASA AYALA - CONCENTRADO DE PRODUCTOS PARA CONTEO FÍSICO EN BODEGA</h2>
        <div style="font-size:11px; color:#334155; font-weight:600;">Formato de Verificación Física de Faltantes en Pickings (Para Ir a Contar — Productos en Rollo/Bolsa expresados en Kilos Promedio)</div>
      </div>
      <div style="text-align:right; font-size:11px;">
        <div><strong>Fecha de Conteo:</strong> ${escapeHtmlAttr(fechaConteo)}</div>
        <div><strong>Período Pickings:</strong> ${escapeHtmlAttr(periodText)}</div>
        <div><strong>Responsable:</strong> ${escapeHtmlAttr(responsable)}</div>
      </div>
    </div>

    <table style="width:100%; border-collapse:collapse; font-size:10.5px; margin-bottom:18px;">
      <thead>
        <tr style="background:#e0f2fe; border:1px solid #000;">
          <th style="padding:6px; border:1px solid #000; text-align:center; width:28px;">#</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:85px;">Código</th>
          <th style="padding:6px; border:1px solid #000; text-align:left;">Descripción del Producto</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:130px;">Pickings Afectados</th>
          <th style="padding:6px; border:1px solid #000; text-align:center; width:85px;">Faltante (Pzas / Kg Prom.)</th>
          <th style="padding:6px; border:1px solid #000; text-align:center; width:95px;">Conteo Físico Bodega</th>
          <th style="padding:6px; border:1px solid #000; text-align:center; width:75px;">Diferencia</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:220px;">Razón Encontrada / Lo Sucedido en Pasillo</th>
        </tr>
      </thead>
      <tbody>
        ${concentrado.map((item, idx) => {
          totalUnidades += item.cantidadTotalFaltante;
          const isBotando = (item.incidenciasCicloActivo || 0) >= MAX_INCIDENCIAS_PICKING_STOP;
          return `
            <tr style="border:1px solid #000; page-break-inside:avoid;">
              <td style="padding:8px 5px; border:1px solid #000; text-align:center; font-weight:bold;">${idx + 1}</td>
              <td style="padding:8px 5px; border:1px solid #000; font-family:monospace; font-weight:bold; font-size:11px;">${escapeHtmlAttr(item.codigoInterno)}</td>
              <td style="padding:8px 5px; border:1px solid #000;">
                <strong>${escapeHtmlAttr(item.descripcion)}</strong>
                ${item.esKiloPromedio ? `<div style="font-size:9px; color:#0369a1; font-weight:bold;">[KILOS - PROMEDIO DE ${item.numIncidencias} INCIDENCIA(S)]</div>` : ''}
                ${isBotando ? `<div style="font-size:9px; color:#dc2626; font-weight:bold;">[STOP 5/5: ENTERADO QUE ESTÁ BOTANDO]</div>` : ''}
                ${item.sucursales.length ? `<div style="font-size:9px; color:#475569;">Suc: ${escapeHtmlAttr(item.sucursales.join(', '))}</div>` : ''}
              </td>
              <td style="padding:8px 5px; border:1px solid #000; font-size:9.5px;">
                <strong>(${item.pickings.length})</strong> ${escapeHtmlAttr(item.pickings.join(', '))}
              </td>
              <td style="padding:8px 5px; border:1px solid #000; text-align:center; font-weight:bold; font-size:11.5px; color:#dc2626;">
                ${formatQtyMin2(item.cantidadTotalFaltante, item.esKiloPromedio)} ${item.esKiloPromedio ? 'kg (Prom.)' : 'pzas'}
              </td>
              <td style="padding:8px 5px; border:1px solid #000; background:#fafafa;"></td>
              <td style="padding:8px 5px; border:1px solid #000; background:#fafafa;"></td>
              <td style="padding:8px 5px; border:1px solid #000; background:#fafafa;"></td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>

    <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:bold; margin-bottom:18px; padding:8px 12px; border:1px solid #000; background:#f8fafc;">
      <div>TOTAL PRODUCTOS DISTINTOS A CONTAR: ${concentrado.length}</div>
      <div>TOTAL FALTANTE CONCENTRADO (PZAS / KG PROM.): <span style="color:#dc2626;">${formatQtyMin2(Math.round(totalUnidades * 100) / 100)}</span></div>
    </div>

    <div style="border:1px solid #000; padding:10px; margin-bottom:28px; min-height:55px; font-size:10.5px;">
      <strong>OBSERVACIONES GENERALES DEL CONTEO / LO SUCEDIDO EN BODEGA:</strong>
      <div style="border-bottom:1px dotted #94a3b8; height:22px; margin-top:6px;"></div>
      <div style="border-bottom:1px dotted #94a3b8; height:22px;"></div>
    </div>

    <div style="margin-top:35px; page-break-inside:avoid;">
      <div style="display:flex; justify-content:space-between;">
        <div style="text-align:center; width:30%;">
          <div style="border-bottom:1px solid #000; height:32px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">REALIZÓ CONTEO FÍSICO</div>
          <div style="font-size:9px; color:#64748b;">Nombre, Fecha y Firma</div>
        </div>
        <div style="text-align:center; width:30%;">
          <div style="border-bottom:1px solid #000; height:32px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">SUPERVISIÓN DE ALMACÉN / PICKING</div>
          <div style="font-size:9px; color:#64748b;">Validación en Bodega</div>
        </div>
        <div style="text-align:center; width:30%;">
          <div style="border-bottom:1px solid #000; height:32px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">CONTABILIDAD / AUDITORÍA</div>
          <div style="font-size:9px; color:#64748b;">Recepción de Conteo</div>
        </div>
      </div>
    </div>
  `;

  printArea.appendChild(div);
  window.print();
};

// Construye el objeto de Conteo a partir de lo capturado actualmente en pantalla
function buildCurrentPickingConteoObject() {
  const concentrado = getPickingConcentradoItems();
  const fechaConteo = document.getElementById('pk-conteo-fecha')?.value || localDateStr();
  const responsable = (document.getElementById('pk-conteo-responsable')?.value || (currentUser ? currentUser.nombre : 'Usuario')).trim();
  const notasGenerales = (document.getElementById('pk-conteo-notas-gral')?.value || '').trim();
  const fInicio = document.getElementById('filter-pk-fecha-inicio')?.value || '';
  const fFin = document.getElementById('filter-pk-fecha-fin')?.value || '';
  const periodo = (fInicio || fFin) ? `${fInicio || 'Inicio'} al ${fFin || 'Hoy'}` : 'Período Activo';

  const productosContados = concentrado.map(item => {
    const draft = (window._draftConteoPicking && window._draftConteoPicking[item.key]) || {};
    const rawFisico = draft.conteoFisico !== undefined && draft.conteoFisico !== '' ? parseFloat(draft.conteoFisico) : null;
    const conteoFisico = (rawFisico !== null && !isNaN(rawFisico)) ? rawFisico : null;
    const diferencia = conteoFisico !== null ? Math.round((conteoFisico - item.cantidadTotalFaltante) * 100) / 100 : null;
    return {
      key: item.key,
      codigoInterno: item.codigoInterno,
      descripcion: item.descripcion,
      esKiloPromedio: item.esKiloPromedio,
      unidadMedida: item.unidadMedida || (item.esKiloPromedio ? 'kg' : 'pzas'),
      numIncidencias: item.numIncidencias || 1,
      pickings: item.pickings,
      clientes: item.clientes,
      sucursales: item.sucursales,
      cantidadTotalFaltante: item.cantidadTotalFaltante,
      conteoFisico,
      diferencia,
      razon: String(draft.razon || '').trim(),
      loSucedido: String(draft.loSucedido || '').trim()
    };
  });

  const totalUnidadesFaltantes = Math.round(productosContados.reduce((acc, p) => acc + (p.cantidadTotalFaltante || 0), 0) * 100) / 100;

  return {
    fecha: fechaConteo,
    responsable,
    observaciones: notasGenerales,
    notasGenerales,
    periodo,
    idUsuario: currentUser ? (currentUser.id || currentUser.id_usuario) : 'U01',
    usuarioNombre: currentUser ? currentUser.nombre : responsable,
    usuarioRol: currentUser ? currentUser.rol : '',
    sucursalId: currentUser && currentUser.sucursalId ? currentUser.sucursalId : 'S01',
    totalProductos: productosContados.length,
    totalUnidadesFaltantes,
    productos: productosContados
  };
}

// 2. GUARDAR EL CONTEO FÍSICO Y LAS RAZONES ENCONTRADAS
window.savePickingConteo = async function() {
  const baseObj = buildCurrentPickingConteoObject();
  if (!baseObj.productos || baseObj.productos.length === 0) {
    alert('No hay productos en el concentrado actual para guardar.');
    return;
  }

  const capturadosCount = baseObj.productos.filter(p => p.conteoFisico !== null || p.razon || p.loSucedido).length;
  if (capturadosCount === 0) {
    if (!confirm('Aún no has capturado cantidades físicas ni razones en las filas. ¿Deseas guardar el conteo así de todas formas?')) {
      return;
    }
  }

  const nextNum = (conteosPicking ? conteosPicking.length : 0) + 1;
  const folioConteo = `CNT-${String(nextNum).padStart(4, '0')}`;
  const idConteo = window._editingConteoId || `CNT-${Date.now()}`;

  const existingIdx = (conteosPicking || []).findIndex(c => String(c.id) === String(idConteo));
  const conteoRecord = {
    ...baseObj,
    id: idConteo,
    folioConteo: existingIdx !== -1 && conteosPicking[existingIdx].folioConteo ? conteosPicking[existingIdx].folioConteo : folioConteo,
    fechaRegistro: new Date().toISOString()
  };

  window._pendingConteoPicking = conteoRecord;
  if (existingIdx !== -1) {
    conteosPicking[existingIdx] = conteoRecord;
  } else {
    conteosPicking.unshift(conteoRecord);
  }
  window._editingConteoId = null;

  saveData('ca_conteos_picking', conteosPicking);
  renderPickingHistorialConteos();

  try {
    if (!SQL_TUNNEL_BASE) await resolveServerURL();
    await fetch(`${SQL_TUNNEL_BASE}/api/conteos-picking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(conteoRecord)
    });
  } catch (e) {
    console.warn('[savePickingConteo] Guardado en respaldo:', e.message);
  } finally {
    setTimeout(() => {
      if (window._pendingConteoPicking && window._pendingConteoPicking.id === conteoRecord.id) {
        window._pendingConteoPicking = null;
      }
    }, 10000);
  }

  if (confirm(`✅ Conteo ${conteoRecord.folioConteo} guardado correctamente con fecha ${conteoRecord.fecha}.\n\n¿Deseas imprimir el Reporte del Conteo y Razones Encontradas ahora?`)) {
    printPickingConteoObject(conteoRecord);
  }
};

// 3. IMPRIMIR EL CONTEO (ACTUAL O GUARDADO) CON LO SUCEDIDO Y RAZONES ENCONTRADAS
function printPickingConteoObject(conteoObj) {
  if (!conteoObj || !Array.isArray(conteoObj.productos) || conteoObj.productos.length === 0) {
    alert('No hay datos de conteo para imprimir.');
    return;
  }
  const printArea = document.getElementById('print-area');
  if (!printArea) return;

  let totalFaltante = 0;
  let totalContado = 0;

  printArea.innerHTML = '';
  const div = document.createElement('div');
  div.style.padding = '18px';
  div.style.fontFamily = 'Inter, sans-serif';
  div.style.color = '#000';

  div.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #800000; padding-bottom:10px; margin-bottom:14px;">
      <div>
        <h2 style="margin:0; font-size:17px; color:#800000;">CASA AYALA - REPORTE DE CONTEO FÍSICO Y RAZONES ENCONTRADAS EN PICKING</h2>
        <div style="font-size:11px; color:#334155; font-weight:600;">Resultado de Auditoría de Faltantes, Captura de lo Sucedido y Causas (Rollo/Bolsa en Kilos Promedio)</div>
      </div>
      <div style="text-align:right; font-size:11px;">
        <div><strong>Folio Conteo:</strong> ${escapeHtmlAttr(conteoObj.folioConteo || conteoObj.id || 'ACTUAL')}</div>
        <div><strong>Fecha de Conteo:</strong> ${escapeHtmlAttr(conteoObj.fecha || localDateStr())}</div>
        <div><strong>Responsable:</strong> ${escapeHtmlAttr(conteoObj.responsable || conteoObj.usuarioNombre || '')}</div>
        <div><strong>Período Evaluado:</strong> ${escapeHtmlAttr(conteoObj.periodo || 'Período Activo')}</div>
      </div>
    </div>

    ${conteoObj.observaciones ? `
      <div style="margin-bottom:12px; padding:8px 12px; background:#f8fafc; border-left:4px solid #800000; font-size:11px;">
        <strong>Resumen / Observaciones Generales de lo Sucedido:</strong> ${escapeHtmlAttr(conteoObj.observaciones)}
      </div>
    ` : ''}

    <table style="width:100%; border-collapse:collapse; font-size:10px; margin-bottom:18px;">
      <thead>
        <tr style="background:#f1f5f9; border:1px solid #000;">
          <th style="padding:6px; border:1px solid #000; text-align:center; width:26px;">#</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:78px;">Código</th>
          <th style="padding:6px; border:1px solid #000; text-align:left;">Descripción Producto</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:110px;">Pickings</th>
          <th style="padding:6px; border:1px solid #000; text-align:center; width:78px;">Faltante Rep.</th>
          <th style="padding:6px; border:1px solid #000; text-align:center; width:78px;">Conteo Físico</th>
          <th style="padding:6px; border:1px solid #000; text-align:left; width:155px;">Razón Encontrada</th>
          <th style="padding:6px; border:1px solid #000; text-align:left;">Captura de lo Sucedido / Hallazgo</th>
        </tr>
      </thead>
      <tbody>
        ${conteoObj.productos.map((p, idx) => {
          const falt = parseFloat(p.cantidadTotalFaltante) || 0;
          const esKilo = p.esKiloPromedio !== undefined ? p.esKiloPromedio : isPickingProductKiloPromedio(p.descripcion);
          totalFaltante += falt;
          const tieneFisico = p.conteoFisico !== null && p.conteoFisico !== undefined && p.conteoFisico !== '';
          if (tieneFisico) totalContado += (parseFloat(p.conteoFisico) || 0);
          return `
            <tr style="border:1px solid #cbd5e1; page-break-inside:avoid;">
              <td style="padding:6px 5px; border:1px solid #cbd5e1; text-align:center;">${idx + 1}</td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1; font-family:monospace; font-weight:bold;">${escapeHtmlAttr(p.codigoInterno)}</td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1;">
                <strong>${escapeHtmlAttr(p.descripcion)}</strong>
                ${esKilo ? `<span style="font-size:8.5px; color:#0369a1; font-weight:bold;"> [KG PROM.]</span>` : ''}
              </td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1; font-size:9px;">${escapeHtmlAttr((p.pickings || []).join(', '))}</td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1; text-align:center; font-weight:bold; color:#dc2626;">${formatQtyMin2(falt, esKilo)} ${esKilo ? 'kg (Prom.)' : 'pzas'}</td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1; text-align:center; font-weight:bold; color:#0f172a;">
                ${tieneFisico ? `${formatQtyMin2(p.conteoFisico, esKilo)} ${esKilo ? 'kg' : 'pzas'}` : 'S/C'}
              </td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1; font-weight:600;">
                ${escapeHtmlAttr(p.razon || 'Sin especificar')}
              </td>
              <td style="padding:6px 5px; border:1px solid #cbd5e1;">
                ${escapeHtmlAttr(p.loSucedido || '-')}
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>

    <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; font-weight:bold; margin-bottom:26px; padding:8px 12px; border:1px solid #000; background:#f8fafc;">
      <div>PRODUCTOS AUDITADOS: ${conteoObj.productos.length}</div>
      <div>TOTAL FALTANTES REPORTADOS (PZAS / KG PROM.): <span style="color:#dc2626;">${formatQtyMin2(Math.round(totalFaltante * 100) / 100)}</span></div>
      <div>TOTAL EXISTENCIA FÍSICA CONTADA: <span style="color:#0284c7;">${formatQtyMin2(Math.round(totalContado * 100) / 100)}</span></div>
    </div>

    <div style="margin-top:35px; page-break-inside:avoid;">
      <div style="display:flex; justify-content:space-around;">
        <div style="text-align:center; width:35%;">
          <div style="border-bottom:1px solid #000; height:32px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">REALIZÓ CONTEO Y CAPTURA (${escapeHtmlAttr(conteoObj.responsable || 'ALMACÉN')})</div>
          <div style="font-size:9px; color:#64748b;">Verificación Física de Mercancía</div>
        </div>
        <div style="text-align:center; width:35%;">
          <div style="border-bottom:1px solid #000; height:32px; margin-bottom:5px;"></div>
          <div style="font-size:10px; font-weight:bold;">CONTABILIDAD / GERENCIA</div>
          <div style="font-size:9px; color:#64748b;">Autorización y Ajuste de Inventario</div>
        </div>
      </div>
    </div>
  `;

  printArea.appendChild(div);
  window.print();
}

window.printPickingConteoActual = function() {
  const obj = buildCurrentPickingConteoObject();
  obj.folioConteo = 'VISTA-ACTUAL';
  printPickingConteoObject(obj);
};

window.printPickingConteoById = function(id) {
  const found = (conteosPicking || []).find(c => String(c.id) === String(id));
  if (!found) {
    alert('No se encontró el conteo seleccionado.');
    return;
  }
  printPickingConteoObject(found);
};

window.loadPickingConteoToDraft = function(id) {
  const found = (conteosPicking || []).find(c => String(c.id) === String(id));
  if (!found) return;

  window._editingConteoId = found.id;
  const fechaEl = document.getElementById('pk-conteo-fecha');
  if (fechaEl && found.fecha) fechaEl.value = found.fecha;
  const respEl = document.getElementById('pk-conteo-responsable');
  if (respEl && found.responsable) respEl.value = found.responsable;
  const notasEl = document.getElementById('pk-conteo-notas-gral');
  if (notasEl) notasEl.value = found.observaciones || found.notasGenerales || '';

  if (!window._draftConteoPicking || typeof window._draftConteoPicking !== 'object') {
    window._draftConteoPicking = {};
  }
  (found.productos || []).forEach(p => {
    const k = p.key || String(p.codigoInterno || '').trim().toUpperCase();
    if (k) {
      window._draftConteoPicking[k] = {
        conteoFisico: p.conteoFisico !== null && p.conteoFisico !== undefined ? String(p.conteoFisico) : '',
        razon: p.razon || '',
        loSucedido: p.loSucedido || ''
      };
    }
  });
  saveData('ca_draft_conteo_picking', window._draftConteoPicking);
  renderPickingConcentradoTable(true);

  const tableEl = document.getElementById('table-pk-concentrado-conteo');
  if (tableEl) tableEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.deletePickingConteo = async function(id) {
  if (!confirm('¿Estás seguro de que deseas eliminar este registro de conteo guardado?')) return;
  conteosPicking = (conteosPicking || []).filter(c => String(c.id) !== String(id));
  saveData('ca_conteos_picking', conteosPicking);
  renderPickingHistorialConteos();
  try {
    if (!SQL_TUNNEL_BASE) await resolveServerURL();
    await fetch(`${SQL_TUNNEL_BASE}/api/conteos-picking/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (e) {}
};

function renderPickingHistorialConteos() {
  const tbody = document.querySelector('#table-pk-historial-conteos tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const lista = (conteosPicking || []).filter(c => c && !c.eliminado);
  if (lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:18px; color:var(--text-muted);">Aún no hay conteos físicos guardados. Captura un conteo arriba y haz clic en "Guardar Conteo y Razones".</td></tr>`;
    return;
  }

  lista.forEach(c => {
    const prods = Array.isArray(c.productos) ? c.productos : [];
    const totalFalt = c.totalUnidadesFaltantes || prods.reduce((acc, p) => acc + (parseFloat(p.cantidadTotalFaltante) || 0), 0);
    const resumenRazones = prods
      .filter(p => p.razon || p.loSucedido || (p.conteoFisico !== null && p.conteoFisico !== undefined && p.conteoFisico !== ''))
      .slice(0, 3)
      .map(p => `${p.codigoInterno}: ${p.conteoFisico !== null && p.conteoFisico !== undefined && p.conteoFisico !== '' ? `Contado=${formatQtyMin2(p.conteoFisico, p.esKiloPromedio)}` : ''} ${p.razon ? `(${p.razon})` : ''} ${p.loSucedido ? `- ${p.loSucedido}` : ''}`.trim())
      .join(' | ');

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtmlAttr(c.folioConteo || c.id)}</strong></td>
      <td>${escapeHtmlAttr(c.fecha || '')}</td>
      <td>${escapeHtmlAttr(c.responsable || c.usuarioNombre || '')}</td>
      <td style="text-align:center;"><span class="badge badge-secondary">${prods.length} prod(s)</span></td>
      <td style="text-align:center; font-weight:700; color:var(--danger-color);">${formatQtyMin2(totalFalt)}</td>
      <td style="font-size:11.5px; max-width:280px;">${escapeHtmlAttr(resumenRazones || 'Sin detalle individual')}</td>
      <td style="font-size:11.5px;">${escapeHtmlAttr(c.observaciones || c.notasGenerales || '-')}</td>
      <td style="text-align:center; white-space:nowrap;">
        <button type="button" class="btn btn-secondary btn-sm" onclick="printPickingConteoById('${escapeHtmlAttr(c.id)}')" title="Imprimir este Conteo" style="padding:3px 8px; background:#0f172a; color:#fff; border:none;">
          <i class="fa-solid fa-print"></i> Imprimir
        </button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="loadPickingConteoToDraft('${escapeHtmlAttr(c.id)}')" title="Ver / Cargar en tabla de captura" style="padding:3px 8px;">
          <i class="fa-solid fa-pen-to-square"></i> Cargar
        </button>
        <button type="button" class="btn btn-danger btn-sm" onclick="deletePickingConteo('${escapeHtmlAttr(c.id)}')" title="Eliminar Conteo" style="padding:3px 8px;">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}
