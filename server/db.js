// Conexión a la base de datos.
// - En Railway: PostgreSQL, usando la variable DATABASE_URL.
// - En la computadora (sin DATABASE_URL): una base PostgreSQL local de prueba
//   guardada en la carpeta .datos-locales, para poder probar sin Railway.

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS config (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS alumnos (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    estado TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    nacimiento TEXT NOT NULL DEFAULT '',
    alta TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    creado TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS asistencias (
    id TEXT PRIMARY KEY,
    alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
    fecha TEXT NOT NULL,
    tipo TEXT NOT NULL,
    nota TEXT NOT NULL DEFAULT '',
    creado TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS asistencias_alumno ON asistencias(alumno_id);

  -- Campos agregados después (no borran nada de lo que ya existe).
  ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS barrio TEXT NOT NULL DEFAULT '';
  ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS beit_chabad TEXT NOT NULL DEFAULT '';
  ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS shliach TEXT NOT NULL DEFAULT '';

  -- Grupos: cada alumno puede tener hasta dos grupos (grupo_id y grupo2_id; vacío = sin grupo).
  CREATE TABLE IF NOT EXISTS grupos (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    creado TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS grupo_id TEXT NOT NULL DEFAULT '';
  ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS grupo2_id TEXT NOT NULL DEFAULT '';
`

export const enRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_ENVIRONMENT)

// Devuelve { query(sql, params) -> {rows}, transaccion(fn) } o null si falta configurar.
export async function conectar() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
    const db = {
      query: (sql, params) => pool.query(sql, params),
      async transaccion(fn) {
        const cliente = await pool.connect()
        try {
          await cliente.query('BEGIN')
          const r = await fn({ query: (sql, params) => cliente.query(sql, params) })
          await cliente.query('COMMIT')
          return r
        } catch (e) {
          await cliente.query('ROLLBACK')
          throw e
        } finally {
          cliente.release()
        }
      },
    }
    await pool.query(ESQUEMA)
    console.log('Base de datos: PostgreSQL (DATABASE_URL)')
    return db
  }

  // En Railway sin base de datos: no usamos la base local, porque se borraría
  // en cada despliegue y se perderían los datos.
  if (enRailway) {
    console.error('Falta la variable DATABASE_URL. Conecta la base PostgreSQL en Railway.')
    return null
  }

  const { PGlite } = await import('@electric-sql/pglite')
  const local = new PGlite('./.datos-locales')
  await local.exec(ESQUEMA)
  console.log('Base de datos: local de prueba (.datos-locales)')
  return {
    query: (sql, params) => local.query(sql, params),
    transaccion: (fn) => local.transaction((tx) => fn({ query: (sql, params) => tx.query(sql, params) })),
  }
}
