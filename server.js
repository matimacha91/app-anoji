// Servidor de Anoji: sirve la app y la API de datos.
// Variables (en Railway):
//   DATABASE_URL  -> la base PostgreSQL
//   APP_PASSWORD  -> la contraseña para entrar a la app

import express from 'express'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { conectar, enRailway } from './server/db.js'

const carpeta = path.dirname(fileURLToPath(import.meta.url))
const PUERTO = Number(process.env.PORT) || 3000
const CONTRASENA = process.env.APP_PASSWORD || (enRailway ? '' : 'prueba')
const DURACION_SESION = 90 * 24 * 60 * 60 * 1000 // 90 días

const db = await conectar()

// Clave para firmar las sesiones: se crea una vez y se guarda en la base.
let claveSesion = ''
if (db) {
  const r = await db.query("SELECT valor FROM config WHERE clave = 'clave_sesion'")
  if (r.rows.length) {
    claveSesion = r.rows[0].valor
  } else {
    claveSesion = crypto.randomBytes(32).toString('hex')
    await db.query(
      "INSERT INTO config (clave, valor) VALUES ('clave_sesion', $1) ON CONFLICT (clave) DO NOTHING",
      [claveSesion],
    )
    const r2 = await db.query("SELECT valor FROM config WHERE clave = 'clave_sesion'")
    claveSesion = r2.rows[0].valor
  }
}

const app = express()
app.set('trust proxy', 1)
app.use(express.json({ limit: '5mb' }))

/* ---------- Sesión ---------- */

function firmar(texto) {
  return crypto.createHmac('sha256', claveSesion).update(texto).digest('hex')
}

function crearSesion() {
  const vence = String(Date.now() + DURACION_SESION)
  return vence + '.' + firmar(vence)
}

function sesionValida(valor) {
  if (!valor || !claveSesion) return false
  const [vence, firma] = valor.split('.')
  if (!vence || !firma || Number(vence) < Date.now()) return false
  const esperada = Buffer.from(firmar(vence))
  const recibida = Buffer.from(firma)
  return esperada.length === recibida.length && crypto.timingSafeEqual(esperada, recibida)
}

function leerCookie(req, nombre) {
  const cookies = req.headers.cookie || ''
  for (const parte of cookies.split(';')) {
    const [k, ...v] = parte.trim().split('=')
    if (k === nombre) return decodeURIComponent(v.join('='))
  }
  return ''
}

function contrasenaCorrecta(intento) {
  const a = crypto.createHash('sha256').update(String(intento)).digest()
  const b = crypto.createHash('sha256').update(CONTRASENA).digest()
  return crypto.timingSafeEqual(a, b)
}

function problemaDeConfiguracion() {
  if (!db) return 'Falta conectar la base de datos en Railway (variable DATABASE_URL).'
  if (!CONTRASENA) return 'Falta definir la contraseña en Railway (variable APP_PASSWORD).'
  return ''
}

// Freno simple contra quien pruebe muchas contraseñas.
const intentos = new Map()

app.get('/api/sesion', (req, res) => {
  const problema = problemaDeConfiguracion()
  if (problema) return res.status(503).json({ error: problema })
  res.json({ conectado: sesionValida(leerCookie(req, 'sesion')) })
})

app.post('/api/login', async (req, res) => {
  const problema = problemaDeConfiguracion()
  if (problema) return res.status(503).json({ error: problema })

  const ip = req.ip
  const info = intentos.get(ip) || { fallos: 0, hasta: 0 }
  if (info.hasta > Date.now()) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera un minuto y prueba de nuevo.' })
  }

  if (!contrasenaCorrecta(req.body?.contrasena || '')) {
    info.fallos += 1
    if (info.fallos >= 5) {
      info.fallos = 0
      info.hasta = Date.now() + 60 * 1000
    }
    intentos.set(ip, info)
    await new Promise((r) => setTimeout(r, 500))
    return res.status(401).json({ error: 'Contraseña incorrecta.' })
  }

  intentos.delete(ip)
  res.cookie('sesion', crearSesion(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    maxAge: DURACION_SESION,
    path: '/',
  })
  res.json({ ok: true })
})

app.post('/api/logout', (req, res) => {
  res.clearCookie('sesion', { path: '/' })
  res.json({ ok: true })
})

// Todo lo que sigue en /api requiere haber entrado.
app.use('/api', (req, res, next) => {
  const problema = problemaDeConfiguracion()
  if (problema) return res.status(503).json({ error: problema })
  if (!sesionValida(leerCookie(req, 'sesion'))) {
    return res.status(401).json({ error: 'Tienes que ingresar de nuevo.' })
  }
  next()
})

/* ---------- Validación ---------- */

const ESTADOS = ['activo', 'inactivo', 'potencial']
const TIPOS = ['clase', 'actividad']
const FECHA = /^\d{4}-\d{2}-\d{2}$/

function texto(valor, max = 500) {
  return typeof valor === 'string' ? valor.trim().slice(0, max) : ''
}

function fechaOpcional(valor) {
  return typeof valor === 'string' && FECHA.test(valor) ? valor : ''
}

function limpiarAlumno(b) {
  const alumno = {
    id: texto(b?.id, 100),
    nombre: texto(b?.nombre, 200),
    estado: b?.estado,
    telefono: texto(b?.telefono, 50),
    email: texto(b?.email, 200),
    nacimiento: fechaOpcional(b?.nacimiento),
    alta: fechaOpcional(b?.alta),
    notas: texto(b?.notas, 5000),
    barrio: texto(b?.barrio, 200),
    beitChabad: texto(b?.beitChabad, 200),
    shliach: texto(b?.shliach, 200),
    grupoId: texto(b?.grupoId, 100),
    grupo2Id: texto(b?.grupo2Id, 100),
  }
  // Si eligió el mismo grupo dos veces, o solo el segundo, se acomoda.
  if (alumno.grupo2Id === alumno.grupoId) alumno.grupo2Id = ''
  if (!alumno.grupoId) [alumno.grupoId, alumno.grupo2Id] = [alumno.grupo2Id, '']
  if (!alumno.id || !alumno.nombre || !ESTADOS.includes(alumno.estado)) return null
  return alumno
}

function limpiarGrupo(b) {
  const grupo = { id: texto(b?.id, 100), nombre: texto(b?.nombre, 100) }
  if (!grupo.id || !grupo.nombre) return null
  return grupo
}

function limpiarAsistencia(b) {
  const asistencia = {
    id: texto(b?.id, 100),
    alumnoId: texto(b?.alumnoId, 100),
    fecha: fechaOpcional(b?.fecha),
    tipo: b?.tipo,
    nota: texto(b?.nota, 1000),
  }
  if (!asistencia.id || !asistencia.alumnoId || !asistencia.fecha || !TIPOS.includes(asistencia.tipo)) {
    return null
  }
  return asistencia
}

const COLUMNAS_ALUMNO =
  'id, nombre, estado, telefono, email, nacimiento, alta, notas, barrio, beit_chabad AS "beitChabad", shliach, grupo_id AS "grupoId", grupo2_id AS "grupo2Id"'
const COLUMNAS_ASISTENCIA = 'id, alumno_id AS "alumnoId", fecha, tipo, nota'

async function guardarAlumno(q, a) {
  await q.query(
    `INSERT INTO alumnos (id, nombre, estado, telefono, email, nacimiento, alta, notas, barrio, beit_chabad, shliach, grupo_id, grupo2_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (id) DO UPDATE SET nombre = $2, estado = $3, telefono = $4, email = $5,
       nacimiento = $6, alta = $7, notas = $8, barrio = $9, beit_chabad = $10, shliach = $11,
       grupo_id = $12, grupo2_id = $13, actualizado = now()`,
    [
      a.id, a.nombre, a.estado, a.telefono, a.email, a.nacimiento, a.alta, a.notas,
      a.barrio, a.beitChabad, a.shliach, a.grupoId, a.grupo2Id,
    ],
  )
}

async function guardarGrupo(q, g) {
  await q.query(
    `INSERT INTO grupos (id, nombre) VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET nombre = $2`,
    [g.id, g.nombre],
  )
}

async function guardarAsistencia(q, x) {
  await q.query(
    `INSERT INTO asistencias (id, alumno_id, fecha, tipo, nota) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [x.id, x.alumnoId, x.fecha, x.tipo, x.nota],
  )
}

/* ---------- API de datos ---------- */

const manejar = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(e)
    res.status(500).json({ error: 'Error del servidor. Prueba de nuevo.' })
  })

app.get(
  '/api/datos',
  manejar(async (req, res) => {
    const alumnos = await db.query(`SELECT ${COLUMNAS_ALUMNO} FROM alumnos ORDER BY nombre`)
    const asistencias = await db.query(`SELECT ${COLUMNAS_ASISTENCIA} FROM asistencias ORDER BY fecha`)
    const grupos = await db.query('SELECT id, nombre FROM grupos ORDER BY nombre')
    res.json({ alumnos: alumnos.rows, asistencias: asistencias.rows, grupos: grupos.rows })
  }),
)

app.put(
  '/api/grupos/:id',
  manejar(async (req, res) => {
    const grupo = limpiarGrupo({ ...req.body, id: req.params.id })
    if (!grupo) return res.status(400).json({ error: 'El grupo necesita un nombre.' })
    await guardarGrupo(db, grupo)
    res.json({ ok: true })
  }),
)

// Borrar un grupo: sus alumnos quedan "sin grupo", no se borran.
app.delete(
  '/api/grupos/:id',
  manejar(async (req, res) => {
    await db.transaccion(async (tx) => {
      // Si era su primer grupo, el segundo pasa a ser el primero.
      await tx.query("UPDATE alumnos SET grupo_id = grupo2_id, grupo2_id = '' WHERE grupo_id = $1", [req.params.id])
      await tx.query("UPDATE alumnos SET grupo2_id = '' WHERE grupo2_id = $1", [req.params.id])
      await tx.query('DELETE FROM grupos WHERE id = $1', [req.params.id])
    })
    res.json({ ok: true })
  }),
)

app.put(
  '/api/alumnos/:id',
  manejar(async (req, res) => {
    const alumno = limpiarAlumno({ ...req.body, id: req.params.id })
    if (!alumno) return res.status(400).json({ error: 'Faltan datos del alumno.' })
    await guardarAlumno(db, alumno)
    res.json({ ok: true })
  }),
)

app.delete(
  '/api/alumnos/:id',
  manejar(async (req, res) => {
    await db.query('DELETE FROM alumnos WHERE id = $1', [req.params.id])
    res.json({ ok: true })
  }),
)

app.post(
  '/api/asistencias',
  manejar(async (req, res) => {
    const asistencia = limpiarAsistencia(req.body)
    if (!asistencia) return res.status(400).json({ error: 'Faltan datos de la asistencia.' })
    const existe = await db.query('SELECT 1 FROM alumnos WHERE id = $1', [asistencia.alumnoId])
    if (!existe.rows.length) return res.status(404).json({ error: 'Ese alumno ya no existe.' })
    await guardarAsistencia(db, asistencia)
    res.json({ ok: true })
  }),
)

app.delete(
  '/api/asistencias/:id',
  manejar(async (req, res) => {
    await db.query('DELETE FROM asistencias WHERE id = $1', [req.params.id])
    res.json({ ok: true })
  }),
)

// Importar un respaldo.
// modo "reemplazar": borra todo y carga el respaldo.
// modo "sumar": agrega lo del respaldo sin borrar lo que ya hay.
app.post(
  '/api/importar',
  manejar(async (req, res) => {
    const modo = req.body?.modo === 'sumar' ? 'sumar' : 'reemplazar'
    const alumnos = (Array.isArray(req.body?.alumnos) ? req.body.alumnos : []).map(limpiarAlumno)
    const asistencias = (Array.isArray(req.body?.asistencias) ? req.body.asistencias : []).map(
      limpiarAsistencia,
    )
    const grupos = (Array.isArray(req.body?.grupos) ? req.body.grupos : []).map(limpiarGrupo)
    if (alumnos.includes(null) || asistencias.includes(null) || grupos.includes(null)) {
      return res.status(400).json({ error: 'El respaldo tiene datos incompletos.' })
    }
    const ids = new Set(alumnos.map((a) => a.id))

    await db.transaccion(async (tx) => {
      if (modo === 'reemplazar') {
        await tx.query('DELETE FROM alumnos')
        await tx.query('DELETE FROM grupos')
      }
      for (const g of grupos) await guardarGrupo(tx, g)
      for (const a of alumnos) await guardarAlumno(tx, a)
      for (const x of asistencias) {
        if (ids.has(x.alumnoId)) await guardarAsistencia(tx, x)
      }
    })
    res.json({ ok: true })
  }),
)

app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado.' }))

/* ---------- La app ---------- */

const dist = path.join(carpeta, 'dist')
app.use(express.static(dist, { index: false }))
app.get('/{*ruta}', (req, res) => res.sendFile(path.join(dist, 'index.html')))

app.listen(PUERTO, () => {
  console.log(`Anoji escuchando en el puerto ${PUERTO}`)
  const problema = problemaDeConfiguracion()
  if (problema) console.error(problema)
})
