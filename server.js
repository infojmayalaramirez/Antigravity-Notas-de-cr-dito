const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

// =====================================================================
// CONEXIÓN SQL SERVER
// =====================================================================
const dbConfig = {
    user: 'sa',
    password: 'sql2022',
    server: 'localhost',
    database: 'CasaAyalaDB',
    options: { encrypt: true, trustServerCertificate: true },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 }
};

let _pool = null;
async function getPool() {
    if (_pool && _pool.connected) return _pool;
    _pool = await sql.connect(dbConfig);
    return _pool;
}

// =====================================================================
// MIDDLEWARE
// =====================================================================
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Cache-Control: no-cache en TODOS los GET + replicación automática a Google Cloud Firebase en escrituras
app.use((req, res, next) => {
    if (req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    } else if (req.path.startsWith('/api/') && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
        res.on('finish', () => {
            if (res.statusCode >= 200 && res.statusCode < 300 && typeof schedulePushSQLToFirebase === 'function') {
                schedulePushSQLToFirebase(300);
            }
        });
    }
    next();
});

// Endpoint de Ping / Keep-Alive 24/7
app.get('/api/ping', (req, res) => {
    res.json({ status: 'ok', uptime: process.uptime(), time: new Date().toISOString() });
});

// Prevenir modo de suspensión/reposo en Windows mientras el servidor esté activo
const { exec } = require('child_process');
try {
    exec('powercfg /change standby-timeout-ac 0 && powercfg /change standby-timeout-dc 0 && powercfg /change hibernate-timeout-ac 0 && powercfg /change hibernate-timeout-dc 0', (err) => {
        if (!err) console.log('[PowerConfig] ✅ Windows configurado para NUNCA entrar en reposo/suspensión.');
    });
} catch(e) {}

// =====================================================================
// SUPERVISOR AUTÓNOMO DE TÚNEL CLOUDFLARE 24/7 (AUTO-RECUPERACIÓN TOTAL)
// =====================================================================
// SUPERVISOR AUTÓNOMO DE TÚNEL CLOUDFLARE 24/7 (CERO FUGAS DE PROCESOS)
// =====================================================================
const https = require('https');
const fs = require('fs');
const { spawn } = require('child_process');

let cfProcess = null;
let activeTunnelUrl = null;
let pingFailureCount = 0;
let isStartingTunnel = false;
let isGitPushing = false;
let tunnelRetryTimer = null;

// Mata de forma garantizada todos los procesos de cloudflared en Windows
function killAllCloudflared(callback) {
    if (tunnelRetryTimer) {
        clearTimeout(tunnelRetryTimer);
        tunnelRetryTimer = null;
    }
    if (cfProcess) {
        cfProcess._intentionallyKilled = true;
    }
    exec('taskkill /F /IM cloudflared.exe', () => {
        cfProcess = null;
        if (typeof callback === 'function') callback();
    });
}

function launchTunnel() {
    if (isStartingTunnel) return;
    isStartingTunnel = true;

    // Asegurar que no quede ningún proceso previo antes de arrancar
    killAllCloudflared(() => {
        const cfExePath = path.join(__dirname, 'cloudflared.exe');
        if (!fs.existsSync(cfExePath)) {
            console.warn('[Cloudflare] No se encontró cloudflared.exe en:', cfExePath);
            isStartingTunnel = false;
            return;
        }

        console.log('[Cloudflare] 🌐 Levantando túnel seguro hacia http://127.0.0.1:3000...');
        const cfConfigPath = path.join(__dirname, 'cloudflare_config.json');
        let cfConfig = null;
        if (fs.existsSync(cfConfigPath)) {
            try { cfConfig = JSON.parse(fs.readFileSync(cfConfigPath, 'utf8')); } catch (e) {}
        }

        const tunnelArgs = (cfConfig && cfConfig.token)
            ? ['tunnel', '--edge-ip-version', '4', '--protocol', 'http2', 'run', '--url', 'http://127.0.0.1:3000', '--token', cfConfig.token.trim()]
            : ['tunnel', '--edge-ip-version', '4', '--url', 'http://127.0.0.1:3000', '--protocol', 'http2'];

        if (cfConfig && cfConfig.url && cfConfig.token) {
            const fixedUrl = cfConfig.url.trim().replace(/\/+$/, '');
            if (fixedUrl !== activeTunnelUrl) {
                activeTunnelUrl = fixedUrl;
                console.log(`\n========================================================`);
                console.log(`[Cloudflare] 🔒 TÚNEL FIJO PERMANENTE ACTIVO: ${fixedUrl}`);
                console.log(`========================================================\n`);
                const tunnelJsonPath = path.join(__dirname, 'current_tunnel.json');
                fs.writeFileSync(tunnelJsonPath, JSON.stringify({ url: fixedUrl, updated: new Date().toISOString(), permanent: true }), 'utf8');
            }
        }

        const child = spawn(cfExePath, tunnelArgs, {
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe']
        });

        cfProcess = child;
        isStartingTunnel = false;

        let hasRateLimit = false;
        const onData = (chunk) => {
            const text = chunk.toString();

            if (text.includes('status 429') || text.includes('1015')) {
                hasRateLimit = true;
            }

            // 1. Detectar URL real del túnel (siempre contiene guiones, nunca api.trycloudflare.com)
            const match = text.match(/https:\/\/([a-z0-9]+-[a-z0-9\-]+\.trycloudflare\.com)/);
            if (match) {
                const freshUrl = match[0];
                if (freshUrl !== activeTunnelUrl) {
                    activeTunnelUrl = freshUrl;
                    pingFailureCount = 0;
                    console.log(`\n========================================================`);
                    console.log(`[Cloudflare] ✅ TÚNEL ONLINE Y VERIFICADO: ${freshUrl}`);
                    console.log(`========================================================\n`);

                    const tunnelJsonPath = path.join(__dirname, 'current_tunnel.json');
                    const content = JSON.stringify({
                        url: freshUrl,
                        updated: new Date().toISOString()
                    });
                    fs.writeFileSync(tunnelJsonPath, content, 'utf8');

                    // Sincronizar con GitHub de forma serializada (sin colisiones)
                    if (!isGitPushing) {
                        isGitPushing = true;
                        exec('git add current_tunnel.json && git commit -m "auto: live tunnel -> ' + freshUrl + '" && git -c http.version=HTTP/1.1 -c http.postBuffer=524288000 push origin main', (err) => {
                            isGitPushing = false;
                            if (!err) {
                                console.log('[Cloudflare] 🚀 Nueva URL publicada en GitHub con éxito.');
                            } else {
                                console.warn('[Cloudflare] Aviso sincronización git:', err.message);
                            }
                        });
                    }
                }
            }

            // 2. Detectar desconexión crítica de Cloudflare
            if (text.includes('Unauthorized: Tunnel not found')) {
                console.warn('[Cloudflare] ⚠️ Sesión no autorizada. Reiniciando túnel...');
                restartTunnel();
            }
        };

        child.stdout.on('data', onData);
        child.stderr.on('data', onData);

        child.on('close', (code) => {
            if (child._intentionallyKilled) return;
            cfProcess = null;
            const waitMs = hasRateLimit ? 300000 : 15000;
            if (hasRateLimit) {
                console.warn(`[Cloudflare] ⚠️ Rate limit activo (Error 1015/429). Pausando reintentos por 5 minutos para enfriar la IP...`);
            } else {
                console.warn(`[Cloudflare] Proceso de túnel cerrado (código ${code}). Reintentando en 15s...`);
            }
            if (tunnelRetryTimer) clearTimeout(tunnelRetryTimer);
            tunnelRetryTimer = setTimeout(launchTunnel, waitMs);
        });

        child.on('error', (err) => {
            if (child._intentionallyKilled) return;
            console.error('[Cloudflare] Error ejecutando cloudflared:', err.message);
            cfProcess = null;
            if (tunnelRetryTimer) clearTimeout(tunnelRetryTimer);
            tunnelRetryTimer = setTimeout(launchTunnel, 15000);
        });
    });
}

function restartTunnel() {
    killAllCloudflared(() => {
        if (tunnelRetryTimer) clearTimeout(tunnelRetryTimer);
        tunnelRetryTimer = setTimeout(launchTunnel, 3000);
    });
}

// Limpiar procesos al cerrar Node.js
process.on('exit', () => killAllCloudflared());
process.on('SIGINT', () => { killAllCloudflared(); process.exit(); });
process.on('SIGTERM', () => { killAllCloudflared(); process.exit(); });

// Iniciar el túnel automáticamente al arrancar Node.js
setTimeout(launchTunnel, 2000);

// Watchdog automático: si la laptop cambia de red Wi-Fi o sale de suspensión y el túnel queda colgado (Error 1033), reconectar automáticamente
setInterval(() => {
    if (!activeTunnelUrl || isStartingTunnel) return;
    const req = https.get(`${activeTunnelUrl}/api/ping`, { family: 4, timeout: 8000 }, (res) => {
        res.resume();
        if (res.statusCode === 200) {
            pingFailureCount = 0;
        } else {
            pingFailureCount++;
            if (pingFailureCount >= 2) {
                console.warn(`[Cloudflare Watchdog] ⚠️ Túnel devolvió HTTP ${res.statusCode} tras cambio de red. Reconectando túnel...`);
                pingFailureCount = 0;
                restartTunnel();
            }
        }
    });
    req.on('timeout', () => { req.destroy(); });
    req.on('error', () => {
        pingFailureCount++;
        if (pingFailureCount >= 2) {
            console.warn('[Cloudflare Watchdog] ⚠️ Túnel sin respuesta tras cambio de red. Reconectando túnel...');
            pingFailureCount = 0;
            restartTunnel();
        }
    });
}, 35000);

// =====================================================================
// SETUP DE ESQUEMA SQL SERVER
// =====================================================================
// =====================================================================
// UTILIDADES COMPARTIDAS (integridad entre módulos)
// =====================================================================

// Mutex simple: serializa operaciones críticas (folios, cambios de estado de notas)
// para que dos usuarios simultáneos nunca se pisen entre sí.
let _lockChain = Promise.resolve();
function withLock(fn) {
    const run = _lockChain.then(fn, fn);
    _lockChain = run.catch(() => {});
    return run;
}

const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

const SUCURSALES_MAESTRAS = {
    S01: { nombre: 'Tijuana Matriz',  direccion: 'Av. España #1168, Col. Moderna',          fin: 1 },
    S02: { nombre: 'Mexicali Centro', direccion: 'Blvd. Benito Juárez #450, Col. Jardines', fin: 1 },
    S03: { nombre: 'Ensenada Puerto', direccion: 'Av. Ruiz #120, Col. Centro',              fin: 0 }
};

function serieDeFolio(folioNum) {
    const grupo = Math.floor((Math.max(1, folioNum) - 1) / 1000);
    return String.fromCharCode(65 + Math.max(0, grupo));
}

// Crea/enlaza un registro de Vendedores por cada Usuario con rol 'Vendedor'.
// Así "Usuario vendedor" y "Vendedor del catálogo" son la MISMA persona en notas y presupuestos.
async function sincronizarVendedores(pool) {
    const users = (await pool.request().query(
        `SELECT id_usuario, nombre, id_sucursal FROM dbo.Usuarios WHERE rol='Vendedor'`)).recordset;
    const vends = (await pool.request().query(
        `SELECT id_vendedor, nombre, id_sucursal, id_usuario, ISNULL(eliminado,0) AS eliminado FROM dbo.Vendedores`)).recordset;
    const reclamados = new Set();

    for (const u of users) {
        const uid = String(u.id_usuario).trim();
        let v = vends.find(x => String(x.id_usuario || '').trim() === uid && !x.eliminado && !reclamados.has(x.id_vendedor))
             || vends.find(x => String(x.id_usuario || '').trim() === uid && !reclamados.has(x.id_vendedor));
        if (!v) {
            const cand = vends.filter(x => !String(x.id_usuario || '').trim() && normTxt(x.nombre) === normTxt(u.nombre) && !reclamados.has(x.id_vendedor));
            v = cand.find(x => !x.eliminado) || cand[0];
        }
        if (v) {
            reclamados.add(v.id_vendedor);
            await pool.request()
                .input('id', sql.VarChar, v.id_vendedor).input('nom', sql.VarChar, u.nombre)
                .input('suc', sql.VarChar, u.id_sucursal).input('usr', sql.VarChar, uid)
                .query(`UPDATE dbo.Vendedores SET nombre=@nom, id_sucursal=@suc, id_usuario=@usr, eliminado=0 WHERE id_vendedor=@id`);
        } else {
            const newId = ('V' + uid).slice(0, 50);
            reclamados.add(newId);
            await pool.request()
                .input('id', sql.VarChar, newId).input('nom', sql.VarChar, u.nombre)
                .input('suc', sql.VarChar, u.id_sucursal).input('usr', sql.VarChar, uid)
                .query(`IF EXISTS (SELECT 1 FROM dbo.Vendedores WHERE id_vendedor=@id)
                            UPDATE dbo.Vendedores SET nombre=@nom, id_sucursal=@suc, id_usuario=@usr, eliminado=0 WHERE id_vendedor=@id
                        ELSE
                            INSERT INTO dbo.Vendedores (id_vendedor,nombre,id_sucursal,id_usuario,eliminado) VALUES (@id,@nom,@suc,@usr,0)`);
        }
    }

    // Vendedores ligados a un usuario que ya no existe o dejó de ser Vendedor => dar de baja
    await pool.request().query(`
        UPDATE dbo.Vendedores SET eliminado=1
        WHERE ISNULL(id_usuario,'') <> '' AND ISNULL(eliminado,0)=0
          AND id_usuario NOT IN (SELECT id_usuario FROM dbo.Usuarios WHERE rol='Vendedor')`);
}

async function repararIntegridad(pool) {
    try {
        await sincronizarVendedores(pool);

        // Sucursales referenciadas por usuarios/notas/vendedores que ya no existen en el catálogo
        const huerf = await pool.request().query(`
            SELECT DISTINCT s FROM (
                SELECT id_sucursal AS s FROM dbo.Usuarios
                UNION SELECT id_sucursal FROM dbo.Notas
                UNION SELECT id_sucursal FROM dbo.Vendedores WHERE ISNULL(eliminado,0)=0
            ) x
            WHERE s IS NOT NULL AND LTRIM(RTRIM(s)) <> ''
              AND s NOT IN (SELECT id_sucursal FROM dbo.Sucursales)`);
        for (const row of huerf.recordset) {
            const m = SUCURSALES_MAESTRAS[row.s];
            await pool.request()
                .input('id', sql.VarChar, row.s)
                .input('nom', sql.VarChar, m ? m.nombre : row.s)
                .input('dir', sql.VarChar, m ? m.direccion : 'Recuperada automáticamente (tenía registros asociados)')
                .input('fin', sql.Bit, m ? m.fin : 0)
                .query(`INSERT INTO dbo.Sucursales (id_sucursal,nombre,direccion,activa_financiera) VALUES (@id,@nom,@dir,@fin)`);
            console.log(`[Integridad] Sucursal '${row.s}' recuperada porque aún tenía registros asociados.`);
        }
    } catch (e) {
        console.error('[Integridad] Error:', e.message);
    }
}

// Siguiente folio libre = máximo entre notas existentes y lo reservado por lotes impresos
async function folioBase(pool) {
    const r = await pool.request().query(`
        SELECT ISNULL(MAX(id_nota),0) AS m FROM dbo.Notas;
        SELECT ISNULL(MAX(ultimo_folio),0) AS u FROM dbo.FolioControl;`);
    return Math.max(r.recordsets[0][0].m || 0, r.recordsets[1][0].u || 0);
}

const RANGO_AUTH = { Borrador: 0, Pendiente: 1, Rechazada: 2, Autorizada: 3, Emitida: 3, Firmada: 4 };

function firmasPorDefecto() {
    return { elaboro: null, almacen: null, contabilidad: null, autorizo: null };
}

// Firmas requeridas por tipo de nota — alineado con la matriz de permisos del sistema:
//  Física:     Vendedor (elabora) + Almacén (recepción) + Gerente (autoriza)
//  Financiera: Vendedor (elabora) + Contabilidad (auditoría) + Gerente (autoriza)
function firmasRequeridas(tipo) {
    return tipo === 'Fisico' ? ['elaboro', 'almacen', 'autorizo'] : ['elaboro', 'contabilidad', 'autorizo'];
}

// Convierte una fila de dbo.Notas en el objeto nota que consume TODO el frontend
function rowToNota(n) {
    let full = {};
    if (n.datos_json) { try { full = JSON.parse(n.datos_json) || {}; } catch (e) { full = {}; } }
    const tipoTxt = String(full.tipo || full.tipo_nota || n.tipo_nota || '').toLowerCase();
    const esFin = tipoTxt.includes('finan');
    const idNum = parseInt(n.id_nota, 10);
    const total = Number.isFinite(parseFloat(full.total)) ? parseFloat(full.total) : parseFloat(n.monto_total || 0);
    const estAut = n.estado_autorizacion || full.estado_autorizacion || 'Autorizada';
    const estOp  = n.estado_operacion || full.estado_operacion || 'Activa';
    const firmas = { ...firmasPorDefecto(), ...(full.firmas || {}) };
    const fecha = full.fechaEmision || n.fecha_emision_txt || '';
    return {
        ...full,
        id: full.id || ('N' + String(idNum).padStart(4, '0')),
        id_nota: idNum,
        folio: String(full.folio || String(idNum).padStart(4, '0')),
        serie: full.serie || serieDeFolio(idNum),
        tipo: esFin ? 'Financiero' : 'Fisico',
        tipo_nota: esFin ? 'Financiera' : 'Física',
        sucursalId: full.sucursalId || n.id_sucursal || 'S01',
        vendedorId: full.vendedorId || n.id_usuario_creador || '',
        clienteId: full.clienteId || n.id_cliente || '',
        operadorId: full.operadorId || n.id_operador || '',
        clienteNombre: full.clienteNombre || n.cliente_nombre || '',
        operadorNombre: full.operadorNombre || n.operador_nombre || '',
        fechaEmision: String(fecha || '').substring(0, 10),
        fechaAplicacion: String(full.fechaAplicacion || fecha || '').substring(0, 10),
        total,
        montoTotal: total,
        subtotal: Number.isFinite(parseFloat(full.subtotal)) ? parseFloat(full.subtotal) : total,
        importeDescuento: Number.isFinite(parseFloat(full.importeDescuento)) ? parseFloat(full.importeDescuento) : (esFin ? total : 0),
        impresa: !!n.impresa,
        firmas,
        productos: Array.isArray(full.productos) ? full.productos : [],
        estado_autorizacion: estAut,
        estado_operacion: estOp,
        estado: estOp === 'Cancelada' ? 'Cancelada' : estAut
    };
}

const SQL_SELECT_NOTAS = `
    SELECT id_nota, folio_consecutivo, ISNULL(tipo_nota,'Fisico') AS tipo_nota,
           ISNULL(monto_total,0) AS monto_total, ISNULL(id_usuario_creador,'') AS id_usuario_creador,
           ISNULL(id_sucursal,'S01') AS id_sucursal, ISNULL(id_cliente,'') AS id_cliente,
           ISNULL(id_operador,'') AS id_operador, ISNULL(cliente_nombre,'') AS cliente_nombre,
           ISNULL(operador_nombre,'') AS operador_nombre, ISNULL(impresa,0) AS impresa,
           CONVERT(VARCHAR(10), fecha_emision, 23) AS fecha_emision_txt,
           estado_autorizacion, estado_operacion, ISNULL(datos_json,'') AS datos_json
    FROM dbo.Notas`;

async function ensureDatabaseSchema() {
    try {
        const pool = await getPool();

        // 1. Eliminar foreign keys restrictivas
        await pool.request().query(`
            IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Usuarios_Sucursales')
                ALTER TABLE dbo.Usuarios DROP CONSTRAINT FK_Usuarios_Sucursales;
            IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Notas_Usuarios')
                ALTER TABLE dbo.Notas DROP CONSTRAINT FK_Notas_Usuarios;
            IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Notas_Sucursales')
                ALTER TABLE dbo.Notas DROP CONSTRAINT FK_Notas_Sucursales;

            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Usuarios') AND name = 'telefono')
                ALTER TABLE dbo.Usuarios ADD telefono VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Usuarios') AND name = 'direccion')
                ALTER TABLE dbo.Usuarios ADD direccion VARCHAR(255) NULL;
        `);

        // 2. Sembrar usuarios base SOLO si la tabla está vacía (primer arranque).
        //    Antes se re-insertaban en cada reinicio, resucitando usuarios eliminados por el Administrador.
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM dbo.Usuarios)
            BEGIN
                INSERT INTO dbo.Usuarios (id_usuario, nombre, email, rol, id_sucursal, nip, bloqueado, admin_tipo)
                VALUES ('U01', 'Administrador Universal', 'cansagdl@gmail.com', 'Administrador', 'S01', '4819', 0, 'Ambos');
                INSERT INTO dbo.Usuarios (id_usuario, nombre, email, rol, id_sucursal, nip, bloqueado, admin_tipo)
                VALUES ('U02', 'Consuelo Carrillo', 'consuelo.carrillo2022@gmail.com', 'Contabilidad', 'S01', '1145', 0, 'Ninguno');
                INSERT INTO dbo.Usuarios (id_usuario, nombre, email, rol, id_sucursal, nip, bloqueado, admin_tipo)
                VALUES ('U04', 'Laura Sanchez', 'laurasanchezvazquez07@gmail.com', 'Vendedor', 'S01', '2020', 0, 'Ninguno');
                INSERT INTO dbo.Usuarios (id_usuario, nombre, email, rol, id_sucursal, nip, bloqueado, admin_tipo)
                VALUES ('U48921', 'Araceli Escobar', 'lafer7522@gmail.com', 'Vendedor', 'S01', '4823', 0, 'Ninguno');
            END
        `);

        // 3. Sembrar sucursales maestras SOLO si la tabla está vacía (no pisar lo que edite el Administrador)
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM dbo.Sucursales)
            BEGIN
                INSERT INTO dbo.Sucursales (id_sucursal, nombre, direccion, activa_financiera)
                VALUES ('S01', 'Tijuana Matriz', 'Av. España #1168, Col. Moderna', 1);
                INSERT INTO dbo.Sucursales (id_sucursal, nombre, direccion, activa_financiera)
                VALUES ('S02', 'Mexicali Centro', 'Blvd. Benito Juárez #450, Col. Jardines', 1);
                INSERT INTO dbo.Sucursales (id_sucursal, nombre, direccion, activa_financiera)
                VALUES ('S03', 'Ensenada Puerto', 'Av. Ruiz #120, Col. Centro', 0);
            END
        `);

        // 4. Crear tablas de catálogos
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='Clientes')
                CREATE TABLE dbo.Clientes (
                    id_cliente VARCHAR(50) PRIMARY KEY,
                    nombre VARCHAR(255) NOT NULL,
                    codigo_interno VARCHAR(50) NULL,
                    tiene_derecho_descuento BIT DEFAULT 0,
                    id_vendedor VARCHAR(50) NULL,
                    eliminado BIT DEFAULT 0
                );
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Clientes') AND name='id_vendedor')
                ALTER TABLE dbo.Clientes ADD id_vendedor VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='Operadores')
                CREATE TABLE dbo.Operadores (
                    id_operador VARCHAR(50) PRIMARY KEY,
                    nombre VARCHAR(255) NOT NULL,
                    puesto VARCHAR(255) NULL,
                    eliminado BIT DEFAULT 0
                );
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='Vendedores')
                CREATE TABLE dbo.Vendedores (
                    id_vendedor VARCHAR(50) PRIMARY KEY,
                    nombre VARCHAR(255) NOT NULL,
                    id_sucursal VARCHAR(50) NULL,
                    id_usuario VARCHAR(50) NULL,
                    eliminado BIT DEFAULT 0
                );
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='Proveedores')
                CREATE TABLE dbo.Proveedores (
                    id_proveedor VARCHAR(50) PRIMARY KEY,
                    nombre VARCHAR(255) NOT NULL,
                    desc1 DECIMAL(18,2) DEFAULT 0,
                    desc2 DECIMAL(18,2) DEFAULT 0,
                    desc3 DECIMAL(18,2) DEFAULT 0,
                    clientes_cajon_json VARCHAR(MAX) NULL,
                    fecha_inicio VARCHAR(50) NULL,
                    fecha_fin VARCHAR(50) NULL,
                    tipo_promo VARCHAR(50) NULL,
                    eliminado BIT DEFAULT 0
                );
        `);

        // 5. Tabla Presupuestos con esquema completo (nueva versión)
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='Presupuestos')
                CREATE TABLE dbo.Presupuestos (
                    id_presupuesto VARCHAR(100) PRIMARY KEY,
                    vendedor_id VARCHAR(50) NULL,
                    mes VARCHAR(20) NULL,
                    limite DECIMAL(18,2) DEFAULT 0,
                    consumido DECIMAL(18,2) DEFAULT 0,
                    fecha_limite VARCHAR(50) NULL,
                    bloquear_exceso BIT DEFAULT 0
                );
        `);
        // Añadir columnas faltantes si la tabla ya existía con esquema viejo y relajar columnas legacy NOT NULL
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='vendedor_id')
                ALTER TABLE dbo.Presupuestos ADD vendedor_id VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='mes')
                ALTER TABLE dbo.Presupuestos ADD mes VARCHAR(20) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='limite')
                ALTER TABLE dbo.Presupuestos ADD limite DECIMAL(18,2) DEFAULT 0;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='consumido')
                ALTER TABLE dbo.Presupuestos ADD consumido DECIMAL(18,2) DEFAULT 0;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='fecha_limite')
                ALTER TABLE dbo.Presupuestos ADD fecha_limite VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='bloquear_exceso')
                ALTER TABLE dbo.Presupuestos ADD bloquear_exceso BIT DEFAULT 0;
            IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='id_sucursal')
                ALTER TABLE dbo.Presupuestos ALTER COLUMN id_sucursal VARCHAR(50) NULL;
            IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Presupuestos') AND name='mes_anio')
                ALTER TABLE dbo.Presupuestos ALTER COLUMN mes_anio VARCHAR(20) NULL;
        `);

        // 6. Tabla FaltantesPicking y ConteosPicking en SQL Server
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='FaltantesPicking')
                CREATE TABLE dbo.FaltantesPicking (
                    id VARCHAR(100) PRIMARY KEY,
                    codigo_interno VARCHAR(100) NULL,
                    descripcion VARCHAR(500) NULL,
                    motivo VARCHAR(255) NULL,
                    id_usuario VARCHAR(50) NULL,
                    id_sucursal VARCHAR(50) NULL,
                    fecha_registro DATETIME DEFAULT GETDATE(),
                    resuelto BIT DEFAULT 0,
                    datos_json VARCHAR(MAX) NULL
                );
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='ConteosPicking')
                CREATE TABLE dbo.ConteosPicking (
                    id VARCHAR(100) PRIMARY KEY,
                    fecha VARCHAR(50) NULL,
                    responsable VARCHAR(255) NULL,
                    id_usuario VARCHAR(50) NULL,
                    id_sucursal VARCHAR(50) NULL,
                    observaciones VARCHAR(500) NULL,
                    fecha_registro DATETIME DEFAULT GETDATE(),
                    eliminado BIT DEFAULT 0,
                    datos_json VARCHAR(MAX) NULL
                );
        `);

        // 7. Añadir columnas extra a dbo.Notas si la tabla ya existía con esquema viejo
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='datos_json')
                ALTER TABLE dbo.Notas ADD datos_json VARCHAR(MAX) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='id_cliente')
                ALTER TABLE dbo.Notas ADD id_cliente VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='id_operador')
                ALTER TABLE dbo.Notas ADD id_operador VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='partidas')
                ALTER TABLE dbo.Notas ADD partidas VARCHAR(MAX) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='productos')
                ALTER TABLE dbo.Notas ADD productos VARCHAR(MAX) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='estado_autorizacion')
                ALTER TABLE dbo.Notas ADD estado_autorizacion VARCHAR(50) NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Notas') AND name='estado_operacion')
                ALTER TABLE dbo.Notas ADD estado_operacion VARCHAR(50) NULL;
        `);

        // 8. Control global de folios (reserva de lotes impresos visible para TODOS los equipos)
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name='FolioControl')
                CREATE TABLE dbo.FolioControl (
                    id INT PRIMARY KEY,
                    ultimo_folio INT NOT NULL DEFAULT 0
                );
            IF NOT EXISTS (SELECT 1 FROM dbo.FolioControl WHERE id=1)
                INSERT INTO dbo.FolioControl (id, ultimo_folio) VALUES (1, 0);
        `);

        // 9. Integridad entre módulos: sucursales huérfanas + vínculo Usuario <-> Vendedor
        await repararIntegridad(pool);

        console.log('[SQL Server] ✅ Esquema verificado y listo.');
    } catch (err) {
        console.error('[SQL Server] ❌ Error ajustando esquema:', err.message);
    }
}

// =====================================================================
// ENDPOINTS API — FUENTE ÚNICA DE VERDAD: SQL SERVER
// =====================================================================

// GET /api/status
app.get('/api/status', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query('SELECT GETDATE() AS ServerTime');
        res.json({ status: 'ok', serverTime: result.recordset[0].ServerTime });
    } catch (error) {
        res.status(500).json({ status: 'error', error: error.message });
    }
});

// =====================================================================
// 1. USUARIOS
// =====================================================================
app.get('/api/usuarios', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(`
            SELECT id_usuario AS id, id_usuario, nombre, email, rol,
                   id_sucursal AS sucursalId, nip, bloqueado,
                   admin_tipo AS adminTipo,
                   ISNULL(telefono,'') AS telefono,
                   ISNULL(direccion,'') AS direccion
            FROM dbo.Usuarios
            ORDER BY nombre
        `);
        res.json(result.recordset);
    } catch (error) {
        console.error('[GET /api/usuarios]', error.message);
        res.status(500).json({ error: error.message });
    }
});

const ROLES_VALIDOS = ['Administrador', 'Gerente', 'Almacen', 'Contabilidad', 'Vendedor'];

app.post('/api/usuarios', async (req, res) => {
    try {
        const { id, id_usuario, nombre, email, rol, sucursalId, id_sucursal, nip, adminTipo, telefono, direccion, bloqueado } = req.body;
        const uId       = String(id || id_usuario || '').trim().slice(0,10);
        const uNombre   = String(nombre || 'Usuario').trim().slice(0,100);
        const uRol      = String(rol || 'Vendedor').trim();
        const uEmail    = String(email || uId).trim().slice(0,150);
        const uSucursal = String(sucursalId || id_sucursal || 'S01').trim().slice(0,10);
        const uNip      = String(nip || '1234').trim().slice(0,10);
        const uAdmin    = String(adminTipo || (uRol === 'Administrador' ? 'Ambos' : 'Ninguno')).trim().slice(0,50);
        const uTel      = String(telefono || '').trim().slice(0,50);
        const uDir      = String(direccion || '').trim().slice(0,255);

        if (!ROLES_VALIDOS.includes(uRol)) return res.status(400).json({ error: `Rol inválido: ${uRol}` });

        const pool = await getPool();

        // La sucursal asignada DEBE existir (ya no se crean sucursales fantasma)
        const chk = await pool.request().input('sid', sql.VarChar, uSucursal)
            .query('SELECT 1 FROM dbo.Sucursales WHERE id_sucursal=@sid');
        if (!chk.recordset.length) return res.status(400).json({ error: `La sucursal '${uSucursal}' no existe.` });

        // Id nuevo sin colisión
        let finalId = uId;
        if (!finalId) {
            const ids = (await pool.request().query('SELECT id_usuario FROM dbo.Usuarios')).recordset.map(r => r.id_usuario);
            let n = ids.length + 1;
            while (ids.includes('U' + String(n).padStart(2, '0'))) n++;
            finalId = 'U' + String(n).padStart(2, '0');
        }

        // Email único
        const dup = await pool.request().input('em', sql.VarChar, uEmail).input('id', sql.VarChar, finalId)
            .query('SELECT 1 FROM dbo.Usuarios WHERE LOWER(LTRIM(RTRIM(email)))=LOWER(@em) AND id_usuario<>@id');
        if (dup.recordset.length) return res.status(409).json({ error: `Ya existe un usuario con el correo ${uEmail}.` });

        // No dejar al sistema sin Administrador
        const actual = await pool.request().input('id', sql.VarChar, finalId)
            .query('SELECT rol, bloqueado FROM dbo.Usuarios WHERE id_usuario=@id');
        const existe = actual.recordset.length > 0;
        if (existe && actual.recordset[0].rol === 'Administrador' && uRol !== 'Administrador') {
            const otros = await pool.request().input('id', sql.VarChar, finalId)
                .query(`SELECT COUNT(*) AS c FROM dbo.Usuarios WHERE rol='Administrador' AND id_usuario<>@id AND ISNULL(bloqueado,0)=0`);
            if (!otros.recordset[0].c) return res.status(409).json({ error: 'No se puede cambiar el rol del único Administrador.' });
        }

        const bloq = typeof bloqueado === 'boolean' ? (bloqueado ? 1 : 0)
                   : (existe ? (actual.recordset[0].bloqueado ? 1 : 0) : 0);
        if (bloq && uRol === 'Administrador') {
            const otros = await pool.request().input('id', sql.VarChar, finalId)
                .query(`SELECT COUNT(*) AS c FROM dbo.Usuarios WHERE rol='Administrador' AND id_usuario<>@id AND ISNULL(bloqueado,0)=0`);
            if (!otros.recordset[0].c) return res.status(409).json({ error: 'No se puede bloquear al único Administrador.' });
        }

        await pool.request()
            .input('id',       sql.VarChar, finalId)
            .input('nombre',   sql.VarChar, uNombre)
            .input('email',    sql.VarChar, uEmail)
            .input('rol',      sql.VarChar, uRol)
            .input('sucursal', sql.VarChar, uSucursal)
            .input('nip',      sql.VarChar, uNip)
            .input('admin',    sql.VarChar, uAdmin)
            .input('tel',      sql.VarChar, uTel)
            .input('dir',      sql.VarChar, uDir)
            .input('bloq',     sql.Bit, bloq)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Usuarios WHERE id_usuario=@id)
                    UPDATE dbo.Usuarios
                    SET nombre=@nombre, email=@email, rol=@rol, id_sucursal=@sucursal,
                        nip=@nip, admin_tipo=@admin, telefono=@tel, direccion=@dir, bloqueado=@bloq,
                        intentos_fallidos = CASE WHEN @bloq=0 THEN 0 ELSE intentos_fallidos END
                    WHERE id_usuario=@id
                ELSE
                    INSERT INTO dbo.Usuarios (id_usuario,nombre,email,rol,id_sucursal,nip,bloqueado,admin_tipo,telefono,direccion)
                    VALUES (@id,@nombre,@email,@rol,@sucursal,@nip,@bloq,@admin,@tel,@dir)
            `);

        // Vendedor del catálogo <-> Usuario siempre alineados (nombre, sucursal, alta/baja)
        await sincronizarVendedores(pool);

        console.log(`[POST /api/usuarios] Usuario '${finalId}' (${uNombre}) guardado.`);
        res.json({ success: true, id: finalId });
    } catch (error) {
        console.error('[POST /api/usuarios]', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/usuarios/:id', async (req, res) => {
    try {
        const pool = await getPool();
        const id = String(req.params.id || '').trim();
        const u = await pool.request().input('id', sql.VarChar, id)
            .query('SELECT rol FROM dbo.Usuarios WHERE id_usuario=@id');
        if (u.recordset.length && u.recordset[0].rol === 'Administrador') {
            const otros = await pool.request().input('id', sql.VarChar, id)
                .query(`SELECT COUNT(*) AS c FROM dbo.Usuarios WHERE rol='Administrador' AND id_usuario<>@id AND ISNULL(bloqueado,0)=0`);
            if (!otros.recordset[0].c) return res.status(409).json({ error: 'No se puede eliminar al único Administrador.' });
        }
        await pool.request().input('id', sql.VarChar, id).query('DELETE FROM dbo.Usuarios WHERE id_usuario=@id');
        await sincronizarVendedores(pool); // el Vendedor ligado se da de baja automáticamente
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 2. SUCURSALES
// =====================================================================
app.get('/api/sucursales', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(`
            SELECT id_sucursal AS id, id_sucursal, nombre,
                   ISNULL(direccion,'') AS direccion,
                   activa_financiera AS activaFinanciera
            FROM dbo.Sucursales
            ORDER BY id_sucursal
        `);
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/sucursales', async (req, res) => {
    try {
        const { id, nombre, direccion, activaFinanciera } = req.body;
        const pool = await getPool();

        let sId = String(id || '').trim().slice(0,10);
        if (!sId) {
            const ids = (await pool.request().query('SELECT id_sucursal FROM dbo.Sucursales')).recordset.map(r => r.id_sucursal);
            let n = ids.length + 1;
            while (ids.includes('S' + String(n).padStart(2, '0'))) n++;
            sId = 'S' + String(n).padStart(2, '0');
        }
        const sNom = String(nombre || sId).trim().slice(0,100);
        const sDir = String(direccion || '').trim().slice(0,255);
        const sAct = activaFinanciera ? 1 : 0;

        await pool.request()
            .input('id',  sql.VarChar, sId)
            .input('nom', sql.VarChar, sNom)
            .input('dir', sql.VarChar, sDir)
            .input('act', sql.Bit, sAct)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Sucursales WHERE id_sucursal=@id)
                    UPDATE dbo.Sucursales SET nombre=@nom, direccion=@dir, activa_financiera=@act WHERE id_sucursal=@id
                ELSE
                    INSERT INTO dbo.Sucursales (id_sucursal,nombre,direccion,activa_financiera) VALUES (@id,@nom,@dir,@act)
            `);

        res.json({ success: true, id: sId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/sucursales/:id', async (req, res) => {
    try {
        const pool = await getPool();
        const id = String(req.params.id || '').trim();
        const ref = await pool.request().input('id', sql.VarChar, id).query(`
            SELECT (SELECT COUNT(*) FROM dbo.Usuarios  WHERE id_sucursal=@id) AS usuarios,
                   (SELECT COUNT(*) FROM dbo.Vendedores WHERE id_sucursal=@id AND ISNULL(eliminado,0)=0) AS vendedores,
                   (SELECT COUNT(*) FROM dbo.Notas WHERE id_sucursal=@id) AS notas`);
        const r = ref.recordset[0];
        if (r.usuarios || r.vendedores || r.notas) {
            return res.status(409).json({
                error: `No se puede eliminar: la sucursal tiene ${r.usuarios} usuario(s), ${r.vendedores} vendedor(es) y ${r.notas} nota(s) asociados. Reasigna o cancela primero.`
            });
        }
        await pool.request().input('id', sql.VarChar, id).query('DELETE FROM dbo.Sucursales WHERE id_sucursal=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 3. CATÁLOGOS — CLIENTES, OPERADORES, VENDEDORES, PROVEEDORES, PRESUPUESTOS
//    Fuente única: SQL Server. Sin archivo catalog_store.json.
// =====================================================================

// --- CLIENTES ---
app.get('/api/clientes', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id_cliente AS id, nombre,
                    ISNULL(codigo_interno,'') AS codigoInterno,
                    tiene_derecho_descuento AS tieneDerechoDescuento,
                    ISNULL(NULLIF(id_vendedor,''),'PUBLICO') AS vendedorId
             FROM dbo.Clientes WHERE ISNULL(eliminado,0)=0
             ORDER BY nombre`
        );
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/clientes', async (req, res) => {
    try {
        const { id, nombre, codigoInterno, tieneDerechoDescuento, vendedorId, soloVendedor } = req.body;
        const cId   = String(id || '').trim().slice(0,50);
        const cNom  = String(nombre || '').trim().slice(0,255);
        const cCod  = String(codigoInterno || cId).trim().slice(0,50);
        const cDesc = tieneDerechoDescuento ? 1 : 0;
        const cVen  = String(vendedorId || 'PUBLICO').trim().slice(0,50);

        if (!cId || !cNom) return res.status(400).json({ error: 'id y nombre son requeridos' });

        const pool = await getPool();

        // Validar que el código interno no esté duplicado en otro cliente activo (al registrar o editar cliente)
        if (!soloVendedor) {
            const dupCheck = await pool.request()
                .input('id',  sql.VarChar, cId)
                .input('cod', sql.VarChar, cCod)
                .query(`
                    SELECT TOP 1 id_cliente, nombre
                    FROM dbo.Clientes
                    WHERE ISNULL(eliminado, 0) = 0
                      AND LOWER(LTRIM(RTRIM(ISNULL(codigo_interno, '')))) = LOWER(LTRIM(RTRIM(@cod)))
                      AND id_cliente <> @id
                `);
            if (dupCheck.recordset.length > 0) {
                const dup = dupCheck.recordset[0];
                return res.status(409).json({
                    error: `El Código Interno "${cCod}" ya está registrado con el cliente "${dup.nombre}". No se permiten códigos internos duplicados.`
                });
            }
        }

        await pool.request()
            .input('id',   sql.VarChar, cId)
            .input('nom',  sql.VarChar, cNom)
            .input('cod',  sql.VarChar, cCod)
            .input('desc', sql.Bit, cDesc)
            .input('ven',  sql.VarChar, cVen)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Clientes WHERE id_cliente=@id)
                    UPDATE dbo.Clientes
                    SET nombre=@nom, codigo_interno=@cod, tiene_derecho_descuento=@desc,
                        id_vendedor=CASE WHEN @ven='' THEN ISNULL(id_vendedor,'PUBLICO') ELSE @ven END,
                        eliminado=0
                    WHERE id_cliente=@id
                ELSE
                    INSERT INTO dbo.Clientes (id_cliente,nombre,codigo_interno,tiene_derecho_descuento,id_vendedor,eliminado)
                    VALUES (@id,@nom,@cod,@desc,@ven,0)
            `);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/clientes/:id', async (req, res) => {
    try {
        const id = String(req.params.id || '').trim();
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, id)
            .query('UPDATE dbo.Clientes SET eliminado=1 WHERE id_cliente=@id OR codigo_interno=@id');
        console.log(`[DELETE /api/clientes] Cliente '${id}' marcado como eliminado en SQL Server.`);
        res.json({ success: true, deleted: id });
    } catch (error) {
        console.error('[DELETE /api/clientes/:id]', error.message);
        res.status(500).json({ error: error.message });
    }
});

// --- OPERADORES ---
app.get('/api/operadores', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id_operador AS id, nombre, ISNULL(puesto,'') AS puesto
             FROM dbo.Operadores WHERE ISNULL(eliminado,0)=0
             ORDER BY nombre`
        );
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/operadores', async (req, res) => {
    try {
        const { id, nombre, puesto } = req.body;
        const oId    = String(id || '').trim().slice(0,50);
        const oNom   = String(nombre || '').trim().slice(0,255);
        const oPuest = String(puesto || '').trim().slice(0,255);

        if (!oId || !oNom) return res.status(400).json({ error: 'id y nombre son requeridos' });

        const pool = await getPool();
        await pool.request()
            .input('id',    sql.VarChar, oId)
            .input('nom',   sql.VarChar, oNom)
            .input('puest', sql.VarChar, oPuest)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Operadores WHERE id_operador=@id)
                    UPDATE dbo.Operadores SET nombre=@nom, puesto=@puest WHERE id_operador=@id
                ELSE
                    INSERT INTO dbo.Operadores (id_operador,nombre,puesto,eliminado) VALUES (@id,@nom,@puest,0)
            `);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/operadores/:id', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, req.params.id)
            .query('UPDATE dbo.Operadores SET eliminado=1 WHERE id_operador=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- VENDEDORES ---
app.get('/api/vendedores', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id_vendedor AS id, nombre,
                    ISNULL(id_sucursal,'S01') AS sucursalId,
                    ISNULL(id_usuario,'') AS userId
             FROM dbo.Vendedores WHERE ISNULL(eliminado,0)=0
             ORDER BY nombre`
        );
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/vendedores', async (req, res) => {
    try {
        const { id, nombre, sucursalId, userId, id_sucursal, id_usuario } = req.body;
        const vId  = String(id || '').trim().slice(0,50);
        const vNom = String(nombre || '').trim().slice(0,255);
        const vSuc = String(sucursalId || id_sucursal || 'S01').trim().slice(0,10);
        const vUsr = String(userId || id_usuario || '').trim().slice(0,10);

        if (!vId || !vNom) return res.status(400).json({ error: 'id y nombre son requeridos' });

        const pool = await getPool();
        await pool.request()
            .input('id',  sql.VarChar, vId)
            .input('nom', sql.VarChar, vNom)
            .input('suc', sql.VarChar, vSuc)
            .input('usr', sql.VarChar, vUsr)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Vendedores WHERE id_vendedor=@id)
                    UPDATE dbo.Vendedores SET nombre=@nom, id_sucursal=@suc, id_usuario=@usr WHERE id_vendedor=@id
                ELSE
                    INSERT INTO dbo.Vendedores (id_vendedor,nombre,id_sucursal,id_usuario,eliminado) VALUES (@id,@nom,@suc,@usr,0)
            `);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/vendedores/:id', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, req.params.id)
            .query('UPDATE dbo.Vendedores SET eliminado=1 WHERE id_vendedor=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- PROVEEDORES ---
app.get('/api/proveedores', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id_proveedor AS id, nombre,
                    ISNULL(desc1,0) AS desc1, ISNULL(desc2,0) AS desc2, ISNULL(desc3,0) AS desc3,
                    ISNULL(clientes_cajon_json,'[]') AS clientesCajonJson,
                    ISNULL(fecha_inicio,'') AS fechaInicio,
                    ISNULL(fecha_fin,'') AS fechaFin,
                    ISNULL(tipo_promo,'clientes_exclusivos') AS tipoPromo
             FROM dbo.Proveedores WHERE ISNULL(eliminado,0)=0
             ORDER BY nombre`
        );
        const rows = result.recordset.map(p => ({
            id: p.id,
            nombre: p.nombre,
            desc1: parseFloat(p.desc1 || 0),
            desc2: parseFloat(p.desc2 || 0),
            desc3: parseFloat(p.desc3 || 0),
            clientesCajon: (() => { try { return JSON.parse(p.clientesCajonJson || '[]'); } catch(e){ return []; } })(),
            fechaInicio: p.fechaInicio,
            fechaFin: p.fechaFin,
            tipoPromo: p.tipoPromo
        }));
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/proveedores', async (req, res) => {
    try {
        const { id, nombre, desc1, desc2, desc3, clientesCajon, fechaInicio, fechaFin, tipoPromo } = req.body;
        const pId  = String(id || '').trim().slice(0,50);
        const pNom = String(nombre || '').trim().slice(0,255);
        const pD1  = parseFloat(desc1 || 0);
        const pD2  = parseFloat(desc2 || 0);
        const pD3  = parseFloat(desc3 || 0);
        const pCajon = JSON.stringify(Array.isArray(clientesCajon) ? clientesCajon : []);
        const pFI  = String(fechaInicio || '').trim().slice(0,50);
        const pFF  = String(fechaFin || '').trim().slice(0,50);
        const pTip = String(tipoPromo || 'clientes_exclusivos').trim().slice(0,50);

        if (!pId || !pNom) return res.status(400).json({ error: 'id y nombre son requeridos' });

        const pool = await getPool();
        await pool.request()
            .input('id',    sql.VarChar, pId)
            .input('nom',   sql.VarChar, pNom)
            .input('d1',    sql.Decimal(18,2), pD1)
            .input('d2',    sql.Decimal(18,2), pD2)
            .input('d3',    sql.Decimal(18,2), pD3)
            .input('cajon', sql.VarChar, pCajon)
            .input('fi',    sql.VarChar, pFI)
            .input('ff',    sql.VarChar, pFF)
            .input('tip',   sql.VarChar, pTip)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Proveedores WHERE id_proveedor=@id)
                    UPDATE dbo.Proveedores SET nombre=@nom,desc1=@d1,desc2=@d2,desc3=@d3,
                        clientes_cajon_json=@cajon,fecha_inicio=@fi,fecha_fin=@ff,tipo_promo=@tip
                    WHERE id_proveedor=@id
                ELSE
                    INSERT INTO dbo.Proveedores (id_proveedor,nombre,desc1,desc2,desc3,clientes_cajon_json,fecha_inicio,fecha_fin,tipo_promo,eliminado)
                    VALUES (@id,@nom,@d1,@d2,@d3,@cajon,@fi,@ff,@tip,0)
            `);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/proveedores/:id', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, req.params.id)
            .query('UPDATE dbo.Proveedores SET eliminado=1 WHERE id_proveedor=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Limpiar catálogos de prueba en SQL Server
app.post('/api/catalogos/limpiar', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request().query(`
            UPDATE dbo.Clientes SET eliminado=1;
            UPDATE dbo.Operadores SET eliminado=1;
            UPDATE dbo.Vendedores SET eliminado=1;
            UPDATE dbo.Proveedores SET eliminado=1;
        `);
        console.log('[POST /api/catalogos/limpiar] Catálogos limpiados en SQL Server.');
        res.json({ success: true, message: 'Catálogos limpiados con éxito en SQL Server' });
    } catch (error) {
        console.error('[POST /api/catalogos/limpiar]', error.message);
        res.status(500).json({ error: error.message });
    }
});

// --- PRESUPUESTOS ---
app.get('/api/presupuestos', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id_presupuesto AS id,
                    ISNULL(vendedor_id,'') AS vendedorId,
                    ISNULL(mes,'') AS mes,
                    ISNULL(limite,0) AS limite,
                    ISNULL(consumido,0) AS consumido,
                    ISNULL(fecha_limite,'') AS fechaLimite,
                    ISNULL(bloquear_exceso,0) AS bloquearExceso
             FROM dbo.Presupuestos
             ORDER BY mes DESC`
        );
        res.json(result.recordset);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/presupuestos', async (req, res) => {
    try {
        const { id, vendedorId, mes, limite, consumido, fechaLimite, bloquearExceso } = req.body;
        // Generar ID si no viene
        const pId  = String(id || `${vendedorId || 'V'}_${mes || new Date().toISOString().slice(0,7)}`).trim().slice(0,100);
        const pVid = String(vendedorId || '').trim().slice(0,50);
        const pMes = String(mes || '').trim().slice(0,20);
        const pLim = parseFloat(limite || 0);
        const pCon = parseFloat(consumido || 0);
        const pFL  = String(fechaLimite || '').trim().slice(0,50);
        const pBE  = bloquearExceso ? 1 : 0;

        const pool = await getPool();
        await pool.request()
            .input('id',  sql.VarChar, pId)
            .input('vid', sql.VarChar, pVid)
            .input('mes', sql.VarChar, pMes)
            .input('lim', sql.Decimal(18,2), pLim)
            .input('con', sql.Decimal(18,2), pCon)
            .input('fl',  sql.VarChar, pFL)
            .input('be',  sql.Bit, pBE)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.Presupuestos WHERE id_presupuesto=@id OR (vendedor_id=@vid AND mes=@mes))
                    UPDATE dbo.Presupuestos
                    SET vendedor_id=@vid, mes=@mes, limite=@lim, consumido=@con,
                        fecha_limite=@fl, bloquear_exceso=@be
                    WHERE id_presupuesto=@id OR (vendedor_id=@vid AND mes=@mes)
                ELSE
                    INSERT INTO dbo.Presupuestos (id_presupuesto,vendedor_id,mes,limite,consumido,fecha_limite,bloquear_exceso)
                    VALUES (@id,@vid,@mes,@lim,@con,@fl,@be)
            `);
        res.json({ success: true, id: pId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 4. NOTAS DE CRÉDITO — SELECT global sin filtros de usuario
// =====================================================================
// Notas, folios globales y endpoint unificado /api/catalogos/all viven en routes_notas.js
require('./routes_notas')(app, {
    getPool, sql, withLock, rowToNota, SQL_SELECT_NOTAS, folioBase, serieDeFolio,
    firmasRequeridas, firmasPorDefecto, RANGO_AUTH
});

// =====================================================================
// 6. FALTANTES PICKING — ahora persistido en SQL Server
// =====================================================================
app.get('/api/faltantes-picking', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(
            `SELECT id, ISNULL(codigo_interno,'') AS codigoInterno,
                    ISNULL(descripcion,'') AS descripcion,
                    ISNULL(motivo,'') AS motivo,
                    ISNULL(id_usuario,'') AS idUsuario,
                    ISNULL(id_sucursal,'S01') AS sucursalId,
                    CONVERT(VARCHAR(23),fecha_registro,126) AS fechaRegistro,
                    ISNULL(resuelto,0) AS resuelto,
                    ISNULL(datos_json,'{}') AS datosJson
             FROM dbo.FaltantesPicking
             WHERE ISNULL(resuelto,0)=0
             ORDER BY fecha_registro DESC`
        );
        const rows = result.recordset.map(r => {
            let extra = {};
            try { extra = JSON.parse(r.datosJson || '{}'); } catch(e) {}
            return { ...extra, id: r.id, codigoInterno: r.codigoInterno, descripcion: r.descripcion,
                     motivo: r.motivo, idUsuario: r.idUsuario, sucursalId: r.sucursalId,
                     fechaRegistro: r.fechaRegistro };
        });
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/faltantes-picking', async (req, res) => {
    try {
        const item = req.body;
        if (!item || !item.id) return res.status(400).json({ error: 'id es requerido' });

        const fId   = String(item.id).trim().slice(0,100);
        const fCod  = String(item.codigoInterno || item.codigo || '').trim().toUpperCase().slice(0,100);
        const fDesc = String(item.descripcion || '').trim().slice(0,500);
        const fMot  = String(item.motivo || '').trim().slice(0,255);
        const fUsr  = String(item.idUsuario || item.id_usuario || item.usuarioId || '').trim().slice(0,50);
        const fSuc  = String(item.sucursalId || item.id_sucursal || 'S01').trim().slice(0,10);
        const numPk = String(item.numPicking || '').replace(/[%_\[\]"]/g, '').trim();
        const cliId = String(item.clienteId || '').replace(/[%_\[\]"]/g, '').trim();
        const pkPat = numPk ? `%"numPicking":"${numPk}"%` : '';
        const cliPat = cliId ? `%"clienteId":"${cliId}"%` : '';
        const fJson = JSON.stringify({ ...item, codigoInterno: fCod });

        const pool = await getPool();
        await pool.request()
            .input('id',   sql.VarChar, fId)
            .input('cod',  sql.VarChar, fCod)
            .input('desc', sql.VarChar, fDesc)
            .input('mot',  sql.VarChar, fMot)
            .input('usr',  sql.VarChar, fUsr)
            .input('suc',  sql.VarChar, fSuc)
            .input('pkPat', sql.VarChar, pkPat)
            .input('cliPat', sql.VarChar, cliPat)
            .input('json', sql.VarChar(sql.MAX), fJson)
            .query(`
                IF EXISTS (
                    SELECT 1 FROM dbo.FaltantesPicking
                    WHERE id=@id
                       OR (ISNULL(resuelto,0)=0 AND UPPER(LTRIM(RTRIM(codigo_interno)))=@cod
                           AND @pkPat <> '' AND datos_json LIKE @pkPat
                           AND (@cliPat = '' OR datos_json LIKE @cliPat))
                )
                    UPDATE dbo.FaltantesPicking
                    SET codigo_interno=@cod, descripcion=@desc, motivo=@mot, datos_json=@json
                    WHERE id=@id
                       OR (ISNULL(resuelto,0)=0 AND UPPER(LTRIM(RTRIM(codigo_interno)))=@cod
                           AND @pkPat <> '' AND datos_json LIKE @pkPat
                           AND (@cliPat = '' OR datos_json LIKE @cliPat))
                ELSE
                    INSERT INTO dbo.FaltantesPicking (id,codigo_interno,descripcion,motivo,id_usuario,id_sucursal,fecha_registro,resuelto,datos_json)
                    VALUES (@id,@cod,@desc,@mot,@usr,@suc,GETDATE(),0,@json)
            `);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/faltantes-picking/:id', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, req.params.id)
            .query('UPDATE dbo.FaltantesPicking SET resuelto=1 WHERE id=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/faltantes-picking/reset-inventario', async (req, res) => {
    try {
        const pool = await getPool();
        const b = req.body || {};
        const fechaReset = b.fechaReset || new Date().toISOString();
        const usuarioReset = b.usuarioNombre || 'Administrador';
        const rowsRes = await pool.request().query(`
            SELECT id, ISNULL(datos_json,'') AS datosJson
            FROM dbo.FaltantesPicking
            WHERE ISNULL(resuelto,0) = 0
        `);
        let updatedCount = 0;
        for (const r of (rowsRes.recordset || [])) {
            let parsed = {};
            if (r.datosJson) {
                try { parsed = JSON.parse(r.datosJson); } catch (e) {}
            }
            if (!parsed.reseteadoInventario) {
                parsed.reseteadoInventario = true;
                parsed.fechaResetInventario = fechaReset;
                parsed.usuarioResetInventario = usuarioReset;
                await pool.request()
                    .input('id', sql.VarChar, r.id)
                    .input('json', sql.VarChar(sql.MAX), JSON.stringify(parsed))
                    .query('UPDATE dbo.FaltantesPicking SET datos_json=@json WHERE id=@id');
                updatedCount++;
            }
        }
        pushSQLToFirebase().catch(() => {});
        res.json({ success: true, updatedCount, fechaReset });
    } catch (error) {
        console.error('[POST /api/faltantes-picking/reset-inventario] Error:', error);
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 6.5 CONTEOS FÍSICOS DE PICKING (CONCENTRADO Y CAPTURA DE RAZONES)
// =====================================================================
app.get('/api/conteos-picking', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query(`
            SELECT id, ISNULL(fecha,'') AS fecha, ISNULL(responsable,'') AS responsable,
                   ISNULL(id_usuario,'') AS idUsuario, ISNULL(id_sucursal,'S01') AS sucursalId,
                   ISNULL(observaciones,'') AS observaciones,
                   CONVERT(VARCHAR(23),fecha_registro,126) AS fechaRegistro,
                   ISNULL(datos_json,'{}') AS datosJson
            FROM dbo.ConteosPicking
            WHERE ISNULL(eliminado,0)=0
            ORDER BY fecha_registro DESC
        `);
        const rows = result.recordset.map(r => {
            let extra = {};
            try { extra = JSON.parse(r.datosJson || '{}'); } catch (e) {}
            return {
                ...extra,
                id: r.id,
                fecha: r.fecha || extra.fecha,
                responsable: r.responsable || extra.responsable,
                idUsuario: r.idUsuario || extra.idUsuario,
                sucursalId: r.sucursalId || extra.sucursalId,
                observaciones: r.observaciones || extra.observaciones,
                fechaRegistro: extra.fechaRegistro || r.fechaRegistro
            };
        });
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/conteos-picking', async (req, res) => {
    try {
        const item = req.body;
        if (!item || !item.id) return res.status(400).json({ error: 'id es requerido' });

        const cId = String(item.id).trim().slice(0, 100);
        const cFecha = String(item.fecha || '').trim().slice(0, 50);
        const cResp = String(item.responsable || item.usuarioNombre || '').trim().slice(0, 255);
        const cUsr = String(item.idUsuario || item.usuarioId || '').trim().slice(0, 50);
        const cSuc = String(item.sucursalId || 'S01').trim().slice(0, 50);
        const cObs = String(item.observaciones || item.notasGenerales || '').trim().slice(0, 500);
        const cJson = JSON.stringify(item);

        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, cId)
            .input('fecha', sql.VarChar, cFecha)
            .input('resp', sql.VarChar, cResp)
            .input('usr', sql.VarChar, cUsr)
            .input('suc', sql.VarChar, cSuc)
            .input('obs', sql.VarChar, cObs)
            .input('json', sql.VarChar(sql.MAX), cJson)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.ConteosPicking WHERE id=@id)
                    UPDATE dbo.ConteosPicking
                    SET fecha=@fecha, responsable=@resp, id_usuario=@usr, id_sucursal=@suc,
                        observaciones=@obs, datos_json=@json, eliminado=0
                    WHERE id=@id
                ELSE
                    INSERT INTO dbo.ConteosPicking (id,fecha,responsable,id_usuario,id_sucursal,observaciones,fecha_registro,eliminado,datos_json)
                    VALUES (@id,@fecha,@resp,@usr,@suc,@obs,GETDATE(),0,@json)
            `);
        res.json({ success: true, id: cId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/conteos-picking/:id', async (req, res) => {
    try {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.VarChar, req.params.id)
            .query('UPDATE dbo.ConteosPicking SET eliminado=1 WHERE id=@id');
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 7. LOGIN — autenticación contra SQL Server
// =====================================================================
app.post('/api/login', async (req, res) => {
    const loginInput = String(req.body.email || req.body.usuario || req.body.id_usuario || '').trim();
    const cleanNip   = String(req.body.nip || '').trim();

    if (!loginInput || !cleanNip) {
        return res.status(401).json({ success: false, message: 'Faltan datos de acceso.' });
    }

    try {
        const pool = await getPool();
        const result = await pool.request()
            .input('login', sql.VarChar, loginInput)
            .input('nip',   sql.VarChar, cleanNip)
            .query(`
                SELECT u.id_usuario AS id, u.id_usuario, u.nombre, u.email, u.rol,
                       u.id_sucursal AS sucursalId, u.nip, u.bloqueado,
                       u.admin_tipo AS adminTipo,
                       s.nombre AS sucursalNombre,
                       s.direccion AS sucursalDireccion
                FROM dbo.Usuarios u
                LEFT JOIN dbo.Sucursales s ON u.id_sucursal = s.id_sucursal
                WHERE (LOWER(LTRIM(RTRIM(u.email)))      = LOWER(@login)
                    OR LOWER(LTRIM(RTRIM(u.id_usuario))) = LOWER(@login)
                    OR LOWER(LTRIM(RTRIM(u.nombre)))     = LOWER(@login))
                  AND LTRIM(RTRIM(u.nip)) = @nip
            `);

        if (!result.recordset.length) {
            return res.status(401).json({ success: false, message: 'Usuario o NIP incorrecto.' });
        }

        const user = result.recordset[0];
        if (user.bloqueado) {
            return res.status(403).json({ success: false, message: 'Cuenta bloqueada. Contacte al Administrador.' });
        }

        console.log(`[LOGIN] ✅ ${user.nombre} (${user.rol})`);
        return res.json({ success: true, user });
    } catch (error) {
        console.error('[POST /api/login]', error.message);
        return res.status(500).json({ success: false, message: 'Error en servidor', error: error.message });
    }
});

// =====================================================================
// MIGRACIÓN: localStorage -> SQL Server (ejecutar UNA VEZ desde localhost)
// =====================================================================
app.get('/migrar', (req, res) => res.sendFile(path.join(__dirname, 'migrar.html')));

app.post('/api/migrar-localstorage', async (req, res) => {
    const { clientes = [], operadores = [], vendedores = [], proveedores = [], usuarios = [], notas = [] } = req.body;
    const pool = await getPool();
    let counts = { clientes: 0, operadores: 0, vendedores: 0, proveedores: 0, usuarios: 0, notas: 0 };

    // Clientes
    for (const c of clientes.filter(c => c && c.id)) {
        try {
            const id     = String(c.id).slice(0, 50);
            const nombre = String(c.nombre || '').slice(0, 255);
            const codigo = String(c.codigoInterno || c.codigo || c.id).slice(0, 50);
            const desc   = (c.tieneDerechoDescuento || c.derechoDescuento) ? 1 : 0;
            if (c.eliminado) { await pool.request().input('id', sql.VarChar, id).query('UPDATE dbo.Clientes SET eliminado=1 WHERE id_cliente=@id'); continue; }
            await pool.request()
                .input('id', sql.VarChar, id).input('nombre', sql.VarChar, nombre)
                .input('codigo', sql.VarChar, codigo).input('desc', sql.Bit, desc)
                .query(`IF NOT EXISTS (SELECT 1 FROM dbo.Clientes WHERE id_cliente=@id)
                    INSERT INTO dbo.Clientes (id_cliente,nombre,codigo_interno,tiene_derecho_descuento,eliminado) VALUES (@id,@nombre,@codigo,@desc,0)
                    ELSE UPDATE dbo.Clientes SET nombre=@nombre,codigo_interno=@codigo,tiene_derecho_descuento=@desc WHERE id_cliente=@id`);
            counts.clientes++;
        } catch(e) { console.warn('[migrar] cliente', c.id, e.message); }
    }

    // Operadores
    for (const o of operadores.filter(o => o && o.id && !o.eliminado)) {
        try {
            await pool.request()
                .input('id', sql.VarChar, String(o.id).slice(0,50))
                .input('nombre', sql.VarChar, String(o.nombre||'').slice(0,255))
                .input('puesto', sql.VarChar, String(o.puesto||'').slice(0,255))
                .query(`IF NOT EXISTS (SELECT 1 FROM dbo.Operadores WHERE id_operador=@id)
                    INSERT INTO dbo.Operadores (id_operador,nombre,puesto,eliminado) VALUES (@id,@nombre,@puesto,0)
                    ELSE UPDATE dbo.Operadores SET nombre=@nombre,puesto=@puesto WHERE id_operador=@id`);
            counts.operadores++;
        } catch(e) { console.warn('[migrar] operador', o.id, e.message); }
    }

    // Vendedores
    for (const v of vendedores.filter(v => v && v.id && !v.eliminado)) {
        try {
            await pool.request()
                .input('id', sql.VarChar, String(v.id).slice(0,50))
                .input('nombre', sql.VarChar, String(v.nombre||'').slice(0,255))
                .input('suc', sql.VarChar, String(v.sucursalId||v.id_sucursal||'S01').slice(0,10))
                .input('usr', sql.VarChar, String(v.userId||v.id_usuario||'').slice(0,10))
                .query(`IF NOT EXISTS (SELECT 1 FROM dbo.Vendedores WHERE id_vendedor=@id)
                    INSERT INTO dbo.Vendedores (id_vendedor,nombre,id_sucursal,id_usuario,eliminado) VALUES (@id,@nombre,@suc,@usr,0)
                    ELSE UPDATE dbo.Vendedores SET nombre=@nombre WHERE id_vendedor=@id`);
            counts.vendedores++;
        } catch(e) { console.warn('[migrar] vendedor', v.id, e.message); }
    }

    // Proveedores
    for (const p of proveedores.filter(p => p && p.id && !p.eliminado)) {
        try {
            const cj = Array.isArray(p.clientesCajon) ? JSON.stringify(p.clientesCajon) : '[]';
            await pool.request()
                .input('id', sql.VarChar, String(p.id).slice(0,50))
                .input('nombre', sql.VarChar, String(p.nombre||'').slice(0,255))
                .input('d1', sql.Float, p.desc1||0).input('d2', sql.Float, p.desc2||0).input('d3', sql.Float, p.desc3||0)
                .input('cj', sql.VarChar, cj.slice(0,2000))
                .input('tp', sql.VarChar, String(p.tipoPromo||'').slice(0,50))
                .input('fi', sql.VarChar, String(p.fechaInicio||'').slice(0,20))
                .input('ff', sql.VarChar, String(p.fechaFin||'').slice(0,20))
                .query(`IF NOT EXISTS (SELECT 1 FROM dbo.Proveedores WHERE id_proveedor=@id)
                    INSERT INTO dbo.Proveedores (id_proveedor,nombre,desc1,desc2,desc3,clientes_cajon_json,tipo_promo,fecha_inicio,fecha_fin,eliminado)
                    VALUES (@id,@nombre,@d1,@d2,@d3,@cj,@tp,@fi,@ff,0)
                    ELSE UPDATE dbo.Proveedores SET nombre=@nombre,desc1=@d1,desc2=@d2,desc3=@d3,clientes_cajon_json=@cj WHERE id_proveedor=@id`);
            counts.proveedores++;
        } catch(e) { console.warn('[migrar] proveedor', p.id, e.message); }
    }

    // Usuarios
    for (const u of usuarios.filter(u => u && (u.id||u.id_usuario))) {
        try {
            const uid = String(u.id||u.id_usuario).slice(0,10);
            await pool.request()
                .input('id', sql.VarChar, uid)
                .input('nombre', sql.VarChar, String(u.nombre||'').slice(0,255))
                .input('rol', sql.VarChar, String(u.rol||'Vendedor').slice(0,50))
                .input('nip', sql.VarChar, String(u.nip||u.pin||'').slice(0,20))
                .input('suc', sql.VarChar, String(u.sucursalId||u.id_sucursal||'S01').slice(0,10))
                .query(`IF NOT EXISTS (SELECT 1 FROM dbo.Usuarios WHERE id_usuario=@id)
                    INSERT INTO dbo.Usuarios (id_usuario,nombre,rol,nip,id_sucursal) VALUES (@id,@nombre,@rol,@nip,@suc)
                    ELSE UPDATE dbo.Usuarios SET nombre=@nombre,rol=@rol,nip=@nip WHERE id_usuario=@id`);
            counts.usuarios++;
        } catch(e) { console.warn('[migrar] usuario', u.id, e.message); }
    }

    console.log('[MIGRACIÓN] Completada:', counts);
    res.json({ success: true, ...counts });
});

// =====================================================================
// SINCRONIZACIÓN BIDIRECCIONAL AUTOMÁTICA: SQL SERVER <-> GOOGLE CLOUD FIREBASE 24/7
// =====================================================================
const http = require('http');
const FIREBASE_STORE_URL = 'https://casa-ayala-905ab-default-rtdb.firebaseio.com/store.json';
let _fbPushTimer = null;
let _isSyncingFirebase = false;

function httpGetJson(urlStr, useIpv4 = true) {
    return new Promise((resolve) => {
        const mod = urlStr.startsWith('https') ? https : http;
        const opts = useIpv4 ? { family: 4, timeout: 8000 } : { timeout: 8000 };
        const req = mod.get(urlStr, opts, (res) => {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { raw += c; });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try { resolve(JSON.parse(raw)); } catch (e) { resolve(null); }
                } else {
                    resolve(null);
                }
            });
        });
        req.on('timeout', () => { req.destroy(); resolve(null); });
        req.on('error', () => resolve(null));
    });
}

function httpsPutFirebase(dataObj) {
    return new Promise((resolve) => {
        const bodyStr = JSON.stringify({ ...dataObj, updatedAt: new Date().toISOString() });
        const bodyBuf = Buffer.from(bodyStr, 'utf8');
        const req = https.request(FIREBASE_STORE_URL, {
            method: 'PUT',
            family: 4,
            timeout: 25000,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': bodyBuf.length
            }
        }, (res) => {
            res.resume();
            resolve(res.statusCode >= 200 && res.statusCode < 300);
        });
        req.on('timeout', () => { req.destroy(); resolve(false); });
        req.on('error', () => resolve(false));
        req.write(bodyBuf);
        req.end();
    });
}

let _pushPendingAfterSync = false;
async function pushSQLToFirebase() {
    if (_isSyncingFirebase) {
        _pushPendingAfterSync = true;
        return;
    }
    _isSyncingFirebase = true;
    try {
        const pulledOk = await _pullFromFirebaseInternal();
        if (!pulledOk) {
            console.warn('[Firebase Sync] No se pudo leer Firebase antes de subir; se cancela subida para NUNCA sobrescribir datos de la nube.');
            return;
        }
        const localData = await httpGetJson(`http://127.0.0.1:${PORT}/api/catalogos/all`, false);
        if (localData && typeof localData === 'object') {
            await httpsPutFirebase(localData);
        }
    } catch (e) {
        console.warn('[Firebase Sync] Error subiendo a Google Cloud:', e.message);
    } finally {
        _isSyncingFirebase = false;
        if (_pushPendingAfterSync) {
            _pushPendingAfterSync = false;
            schedulePushSQLToFirebase(300);
        }
    }
}

function schedulePushSQLToFirebase(delayMs = 400) {
    if (_fbPushTimer) clearTimeout(_fbPushTimer);
    _fbPushTimer = setTimeout(() => {
        pushSQLToFirebase();
    }, delayMs);
}

// Middleware: cada cambio en SQL Server se replica automáticamente a Google Cloud Firebase
app.use((req, res, next) => {
    if (req.path.startsWith('/api/') && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
        res.on('finish', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                schedulePushSQLToFirebase(300);
            }
        });
    }
    next();
});

// Descarga cambios hechos en Google Cloud Firebase mientras la laptop estuvo apagada y los guarda en SQL Server
async function pullFromFirebaseToSQL() {
    if (_isSyncingFirebase) return;
    _isSyncingFirebase = true;
    try {
        await _pullFromFirebaseInternal();
    } catch (e) {
        console.warn('[Firebase Pull] Aviso:', e.message);
    } finally {
        _isSyncingFirebase = false;
    }
}

async function _pullFromFirebaseInternal() {
    try {
        const fb = await httpGetJson(FIREBASE_STORE_URL, true);
        if (!fb || typeof fb !== 'object' || fb.error) return false;
        const pool = await getPool();
        const toArr = (v) => Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []);

        // 1. Folio reservado
        const fbFolio = parseInt(fb.ultimoFolioReservado, 10) || 0;
        if (fbFolio > 0) {
            await pool.request()
                .input('f', sql.Int, fbFolio)
                .query('UPDATE dbo.FolioControl SET ultimo_folio = CASE WHEN @f > ultimo_folio THEN @f ELSE ultimo_folio END WHERE id=1');
        }

        // 2. Clientes (incluyendo vendedorId asignado en la nube)
        for (const c of toArr(fb.clientes)) {
            if (!c.id || c.eliminado) continue;
            await pool.request()
                .input('id', sql.VarChar, String(c.id).slice(0, 50))
                .input('nom', sql.VarChar, String(c.nombre || '').slice(0, 255))
                .input('cod', sql.VarChar, String(c.codigoInterno || c.codigo || c.id).slice(0, 50))
                .input('desc', sql.Bit, c.tieneDerechoDescuento ? 1 : 0)
                .input('ven', sql.VarChar, String(c.vendedorId || 'PUBLICO').slice(0, 50))
                .query(`
                    IF NOT EXISTS (SELECT 1 FROM dbo.Clientes WHERE id_cliente=@id)
                        INSERT INTO dbo.Clientes (id_cliente,nombre,codigo_interno,tiene_derecho_descuento,id_vendedor,eliminado)
                        VALUES (@id,@nom,@cod,@desc,@ven,0)
                    ELSE
                        UPDATE dbo.Clientes
                        SET nombre=@nom, codigo_interno=@cod, tiene_derecho_descuento=@desc,
                            id_vendedor=CASE WHEN @ven<>'PUBLICO' THEN @ven ELSE ISNULL(id_vendedor,'PUBLICO') END
                        WHERE id_cliente=@id
                `).catch(() => {});
        }

        // 2.5. Presupuestos asignados en la nube o localmente
        for (const p of toArr(fb.presupuestos)) {
            const pVid = String(p.vendedorId || '').trim().slice(0, 50);
            if (!pVid) continue;
            const pMes = String(p.mes || new Date().toISOString().slice(0, 7)).trim().slice(0, 20);
            const pId = String(p.id || `PP_${pVid}_${pMes}`).trim().slice(0, 100);
            const pLim = parseFloat(p.limite || 0) || 0;
            const pCon = parseFloat(p.consumido || 0) || 0;
            const pFL = String(p.fechaLimite || '').trim().slice(0, 50);
            const pBE = p.bloquearExceso ? 1 : 0;
            await pool.request()
                .input('id', sql.VarChar, pId)
                .input('vid', sql.VarChar, pVid)
                .input('mes', sql.VarChar, pMes)
                .input('lim', sql.Decimal(18, 2), pLim)
                .input('con', sql.Decimal(18, 2), pCon)
                .input('fl', sql.VarChar, pFL)
                .input('be', sql.Bit, pBE)
                .query(`
                    IF EXISTS (SELECT 1 FROM dbo.Presupuestos WHERE id_presupuesto=@id OR (vendedor_id=@vid AND mes=@mes))
                        UPDATE dbo.Presupuestos
                        SET vendedor_id=@vid, mes=@mes, limite=@lim, consumido=@con,
                            fecha_limite=@fl, bloquear_exceso=@be
                        WHERE id_presupuesto=@id OR (vendedor_id=@vid AND mes=@mes)
                    ELSE
                        INSERT INTO dbo.Presupuestos (id_presupuesto,vendedor_id,mes,limite,consumido,fecha_limite,bloquear_exceso)
                        VALUES (@id,@vid,@mes,@lim,@con,@fl,@be)
                `).catch((err) => console.warn('[Firebase Pull Presupuesto]', err.message));
        }

        // 2.6. Proveedores creados o actualizados en la nube
        for (const p of toArr(fb.proveedores)) {
            if (!p || !p.id || p.eliminado) continue;
            const pId = String(p.id).trim().slice(0, 50);
            const pNom = String(p.nombre || '').trim().slice(0, 255);
            const d1 = parseFloat(p.desc1 || 0) || 0;
            const d2 = parseFloat(p.desc2 || 0) || 0;
            const d3 = parseFloat(p.desc3 || 0) || 0;
            const cj = JSON.stringify(Array.isArray(p.clientesCajon) ? p.clientesCajon : []);
            const fi = String(p.fechaInicio || '').slice(0, 50);
            const ff = String(p.fechaFin || '').slice(0, 50);
            const tp = String(p.tipoPromo || 'clientes_exclusivos').slice(0, 50);
            await pool.request()
                .input('id', sql.VarChar, pId)
                .input('nom', sql.VarChar, pNom)
                .input('d1', sql.Decimal(18, 2), d1)
                .input('d2', sql.Decimal(18, 2), d2)
                .input('d3', sql.Decimal(18, 2), d3)
                .input('cj', sql.VarChar(sql.MAX), cj)
                .input('fi', sql.VarChar, fi)
                .input('ff', sql.VarChar, ff)
                .input('tp', sql.VarChar, tp)
                .query(`
                    IF NOT EXISTS (SELECT 1 FROM dbo.Proveedores WHERE id_proveedor=@id)
                        INSERT INTO dbo.Proveedores (id_proveedor,nombre,desc1,desc2,desc3,clientes_cajon_json,fecha_inicio,fecha_fin,tipo_promo,eliminado)
                        VALUES (@id,@nom,@d1,@d2,@d3,@cj,@fi,@ff,@tp,0)
                `).catch((err) => console.warn('[Firebase Pull Proveedor]', err.message));
        }

        // Mapa rápido de nombres de clientes para completar cliente_nombre cuando venga vacío en la nube
        const fbClientNames = new Map();
        for (const c of toArr(fb.clientes)) {
            if (c && c.id && c.nombre) fbClientNames.set(String(c.id).trim(), String(c.nombre).trim());
        }

        // 3. Notas de crédito creadas o firmadas/canceladas en la nube mientras la laptop estuvo apagada
        for (const n of toArr(fb.notas)) {
            let folNum = parseInt(n.folio || String(n.id || '').replace(/\D/g, ''), 10);
            if (!folNum || folNum <= 0) continue;
            const cleanUid = n.uid ? String(n.uid).replace(/[%_\[\]"]/g, '').trim() : '';
            const uidPat = cleanUid ? `%"uid":"${cleanUid}"%` : '';
            const estAut = String(n.estado_autorizacion || (n.estado && n.estado !== 'Cancelada' ? n.estado : 'Autorizada')).slice(0, 50);
            const estOp = String(n.estado_operacion || (n.estado === 'Cancelada' ? 'Cancelada' : 'Activa')).slice(0, 50);
            const tipoNota = String(n.tipo_nota || (String(n.tipo || '').toLowerCase().includes('finan') ? 'Financiera' : 'Física')).slice(0, 50);
            const idSuc = String(n.sucursalId || n.id_sucursal || 'S01').slice(0, 10);
            const idVen = String(n.vendedorId || n.id_vendedor || 'U01').slice(0, 50);
            const idCli = String(n.clienteId || n.id_cliente || '').slice(0, 50);
            const idOpe = String(n.operadorId || n.id_operador || '').slice(0, 50);
            const resolvedCliName = n.clienteNombre || n.cliente_nombre || fbClientNames.get(idCli) || idCli;
            const cliNom = String(resolvedCliName).slice(0, 200);
            const opeNom = String(n.operadorNombre || n.operador_nombre || idOpe).slice(0, 200);
            const fechaEm = String(n.fechaEmision || n.fecha_emision || new Date().toISOString().substring(0, 10)).substring(0, 10);
            const monto = parseFloat(n.total || n.monto_total || n.importeDescuento || 0) || 0;

            // Verificar si existe por UID, por Folio o por (Cliente + Monto + Fecha) para NUNCA duplicar en ciclos sucesivos
            const checkRes = await pool.request()
                .input('id', sql.Int, folNum)
                .input('uidPat', sql.VarChar, uidPat)
                .input('cli', sql.VarChar, idCli)
                .input('monto', sql.Decimal(18, 2), monto)
                .input('fecha', sql.VarChar, fechaEm)
                .query(`
                    SELECT id_nota, id_cliente, monto_total,
                           CASE WHEN @uidPat <> '' AND datos_json LIKE @uidPat THEN 1 ELSE 0 END AS same_uid,
                           CASE WHEN id_cliente=@cli AND ABS(ISNULL(monto_total,0) - @monto) < 0.02 AND CONVERT(varchar(10), fecha_emision, 23) = @fecha THEN 1 ELSE 0 END AS same_content
                    FROM dbo.Notas
                    WHERE id_nota=@id
                       OR (@uidPat <> '' AND datos_json LIKE @uidPat)
                       OR (id_cliente=@cli AND ABS(ISNULL(monto_total,0) - @monto) < 0.02 AND CONVERT(varchar(10), fecha_emision, 23) = @fecha)
                `).catch(() => ({ recordset: [] }));

            const rows = checkRes.recordset || [];
            const uidRow = rows.find(r => r.same_uid === 1);
            const idRow = rows.find(r => parseInt(r.id_nota, 10) === folNum);
            const contentRow = rows.find(r => r.same_content === 1);

            if (!uidRow && !contentRow && idRow && (String(idRow.id_cliente || '') !== idCli || Math.abs((parseFloat(idRow.monto_total) || 0) - monto) >= 0.02)) {
                // El folio @id ya está ocupado por otra nota distinta y esta nota no existe aún: asignar siguiente folio libre
                const mxRes = await pool.request().query('SELECT ISNULL(MAX(id_nota), 1000) + 1 AS next_id FROM dbo.Notas');
                folNum = mxRes.recordset[0].next_id;
                n.folio = String(folNum).padStart(4, '0');
                n.id = 'N' + n.folio;
            }

            const targetId = uidRow ? parseInt(uidRow.id_nota, 10) : (contentRow ? parseInt(contentRow.id_nota, 10) : folNum);
            n.folio = String(targetId).padStart(4, '0');
            n.id = 'N' + n.folio;
            if (!n.clienteNombre && cliNom !== idCli) n.clienteNombre = cliNom;
            const jsonStr = JSON.stringify(n);

            await pool.request()
                .input('id', sql.Int, targetId)
                .input('tipo', sql.VarChar, tipoNota)
                .input('suc', sql.VarChar, idSuc)
                .input('ven', sql.VarChar, idVen)
                .input('cli', sql.VarChar, idCli)
                .input('ope', sql.VarChar, idOpe)
                .input('cliNom', sql.VarChar, cliNom)
                .input('opeNom', sql.VarChar, opeNom)
                .input('fecha', sql.VarChar, fechaEm)
                .input('monto', sql.Decimal(18, 2), monto)
                .input('aut', sql.VarChar, estAut)
                .input('op', sql.VarChar, estOp)
                .input('json', sql.VarChar(sql.MAX), jsonStr)
                .query(`
                    IF NOT EXISTS (SELECT 1 FROM dbo.Notas WHERE id_nota=@id)
                    BEGIN
                        SET IDENTITY_INSERT dbo.Notas ON;
                        INSERT INTO dbo.Notas
                            (id_nota, folio_consecutivo, tipo_nota, impresa, monto_total,
                             id_cliente, id_operador, cliente_nombre, operador_nombre,
                             id_usuario_creador, id_sucursal, fecha_emision,
                             estado_autorizacion, estado_operacion, datos_json)
                        VALUES (@id, @id, @tipo, 0, @monto, @cli, @ope, @cliNom, @opeNom,
                                @ven, @suc, ISNULL(TRY_CAST(@fecha AS DATE), GETDATE()),
                                @aut, @op, @json);
                        SET IDENTITY_INSERT dbo.Notas OFF;
                    END
                    ELSE
                        UPDATE dbo.Notas
                        SET cliente_nombre = CASE WHEN ISNULL(cliente_nombre,'')='' OR cliente_nombre=id_cliente THEN @cliNom ELSE cliente_nombre END,
                            estado_operacion = CASE WHEN @op='Cancelada' THEN 'Cancelada' ELSE estado_operacion END,
                            estado_autorizacion = CASE WHEN @aut IN ('Firmada','Rechazada','Autorizada') THEN @aut ELSE estado_autorizacion END,
                            datos_json = CASE
                                WHEN (@op='Cancelada' OR @aut IN ('Firmada','Rechazada'))
                                     AND ISNULL(datos_json,'') NOT LIKE '%data:image/%'
                                THEN @json
                                ELSE datos_json
                            END
                        WHERE id_nota=@id
                `).catch((err) => console.warn('[Firebase Pull Nota]', targetId, err.message));
        }

        // 4. Conteos Físicos de Picking guardados en la nube
        for (const c of toArr(fb.conteosPicking)) {
            if (!c || !c.id || c.eliminado) continue;
            const cId = String(c.id).trim().slice(0, 100);
            const cFecha = String(c.fecha || '').trim().slice(0, 50);
            const cResp = String(c.responsable || c.usuarioNombre || '').trim().slice(0, 255);
            const cUsr = String(c.idUsuario || c.usuarioId || '').trim().slice(0, 50);
            const cSuc = String(c.sucursalId || 'S01').trim().slice(0, 50);
            const cObs = String(c.observaciones || c.notasGenerales || '').trim().slice(0, 500);
            const cJson = JSON.stringify(c);
            await pool.request()
                .input('id', sql.VarChar, cId)
                .input('fecha', sql.VarChar, cFecha)
                .input('resp', sql.VarChar, cResp)
                .input('usr', sql.VarChar, cUsr)
                .input('suc', sql.VarChar, cSuc)
                .input('obs', sql.VarChar, cObs)
                .input('json', sql.VarChar(sql.MAX), cJson)
                .query(`
                    IF EXISTS (SELECT 1 FROM dbo.ConteosPicking WHERE id=@id)
                        UPDATE dbo.ConteosPicking
                        SET fecha=@fecha, responsable=@resp, observaciones=@obs, datos_json=@json
                        WHERE id=@id AND ISNULL(eliminado,0)=0
                    ELSE
                        INSERT INTO dbo.ConteosPicking (id,fecha,responsable,id_usuario,id_sucursal,observaciones,fecha_registro,eliminado,datos_json)
                        VALUES (@id,@fecha,@resp,@usr,@suc,@obs,GETDATE(),0,@json)
                `).catch(() => {});
        }

        // 8. Sincronizar todos los FaltantesPicking desde Firebase (insertar nuevos y actualizar existentes)
        for (const f of toArr(fb.faltantes)) {
            if (!f || !f.id || f.eliminado) continue;
            const fId   = String(f.id).trim().slice(0, 100);
            const fCod  = String(f.codigoInterno || f.codigo || '').trim().toUpperCase().slice(0, 100);
            const fDesc = String(f.descripcion || '').trim().slice(0, 500);
            const fMot  = String(f.motivo || '').trim().slice(0, 255);
            const fUsr  = String(f.idUsuario || f.id_usuario || f.usuarioId || '').trim().slice(0, 50);
            const fSuc  = String(f.sucursalId || f.id_sucursal || 'S01').trim().slice(0, 10);
            const fJson = JSON.stringify({ ...f, codigoInterno: fCod });
            await pool.request()
                .input('id',   sql.VarChar, fId)
                .input('cod',  sql.VarChar, fCod)
                .input('desc', sql.VarChar, fDesc)
                .input('mot',  sql.VarChar, fMot)
                .input('usr',  sql.VarChar, fUsr)
                .input('suc',  sql.VarChar, fSuc)
                .input('json', sql.VarChar(sql.MAX), fJson)
                .query(`
                    IF EXISTS (SELECT 1 FROM dbo.FaltantesPicking WHERE id=@id)
                        UPDATE dbo.FaltantesPicking
                        SET codigo_interno=@cod, descripcion=@desc, motivo=@mot, datos_json=@json
                        WHERE id=@id AND ISNULL(resuelto,0)=0
                    ELSE
                        INSERT INTO dbo.FaltantesPicking (id,codigo_interno,descripcion,motivo,id_usuario,id_sucursal,fecha_registro,resuelto,datos_json)
                        VALUES (@id,@cod,@desc,@mot,@usr,@suc,GETDATE(),0,@json)
                `).catch(() => {});
        }
        return true;
    } catch (e) {
        console.warn('[Firebase Pull] Aviso:', e.message);
        return false;
    }
}

// =====================================================================
// ARCHIVOS ESTÁTICOS Y ARRANQUE
// =====================================================================
app.use(express.static(path.join(__dirname)));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, '0.0.0.0', async () => {
    console.log(`\n🚀 Servidor Casa Ayala en http://localhost:${PORT}`);
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                console.log(`   -> http://${iface.address}:${PORT}`);
            }
        }
    }
    console.log('\n[SQL Server] Verificando esquema...');
    await ensureDatabaseSchema();
    await pullFromFirebaseToSQL();
    await pushSQLToFirebase();
    console.log('[Google Cloud] ☁️ Sincronización 24/7 activa con Firebase Realtime Database.');
    setInterval(pullFromFirebaseToSQL, 20000);
});