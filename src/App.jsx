import { useEffect, useMemo, useState } from 'react'
import {
  useDatos,
  nuevoId,
  hoy,
  formatearFecha,
  gruposDe,
  leerDatosLocales,
  borrarDatosLocales,
} from './datos.js'
import './App.css'

// Navegación con "#" en la dirección, así el botón "atrás" del celular funciona.
function useRuta() {
  const leer = () => window.location.hash.replace(/^#\/?/, '').split('/')
  const [ruta, setRuta] = useState(leer)
  useEffect(() => {
    const alCambiar = () => {
      setRuta(leer())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return ruta
}

function ir(ruta) {
  window.location.hash = '/' + ruta
}

function volver() {
  if (window.history.length > 1) window.history.back()
  else ir('')
}

const ESTADOS = {
  activo: 'Activo',
  inactivo: 'No activo',
  potencial: 'Potencial',
}

const PESTANAS = [
  ['activo', 'Activos'],
  ['inactivo', 'No activos'],
  ['potencial', 'Potenciales'],
  ['todos', 'Todos'],
]

const TIPOS = {
  clase: 'Clase',
  actividad: 'Actividad',
}

export default function App() {
  const { estado, mensaje, aviso, datos, acciones } = useDatos()

  if (estado === 'cargando') {
    return <Centro>Cargando…</Centro>
  }
  if (estado === 'ingreso') {
    return <Ingreso onEntrar={acciones.entrar} />
  }
  if (estado === 'configurar' || estado === 'sin-conexion') {
    return (
      <Centro>
        <p>{mensaje}</p>
        <button className="boton-principal" onClick={acciones.reintentar}>
          Reintentar
        </button>
      </Centro>
    )
  }

  return (
    <>
      {aviso && (
        <div className="aviso" role="alert">
          <span>{aviso}</span>
          <button className="boton-icono chico" onClick={acciones.cerrarAviso} aria-label="Cerrar">
            ✕
          </button>
        </div>
      )}
      <Pantallas datos={datos} acciones={acciones} />
    </>
  )
}

function Centro({ children }) {
  return (
    <div className="pantalla centro">
      <div className="tarjeta">{children}</div>
    </div>
  )
}

/* ---------- Ingreso con contraseña ---------- */

function Ingreso({ onEntrar }) {
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      await onEntrar(contrasena)
    } catch (err) {
      setError(err.message)
      setEnviando(false)
    }
  }

  return (
    <div className="pantalla centro">
      <form className="tarjeta formulario" onSubmit={enviar}>
        <h1 className="titulo-ingreso">Anoji</h1>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            required
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="boton-principal" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}

function Pantallas({ datos, acciones }) {
  const [pantalla, id] = useRuta()

  const alumno = id ? datos.alumnos.find((a) => a.id === id) : null

  if (pantalla === 'nuevo') {
    return <FormAlumno grupos={datos.grupos} onGuardar={acciones.guardarAlumno} />
  }
  if (pantalla === 'editar' && alumno) {
    return <FormAlumno alumno={alumno} grupos={datos.grupos} onGuardar={acciones.guardarAlumno} />
  }
  if (pantalla === 'grupos') {
    return <Grupos datos={datos} acciones={acciones} />
  }
  if (pantalla === 'alumno' && alumno) {
    return <FichaAlumno alumno={alumno} datos={datos} acciones={acciones} />
  }
  if (pantalla === 'respaldo') {
    return <Respaldo datos={datos} acciones={acciones} />
  }
  return <Lista datos={datos} acciones={acciones} />
}

/* ---------- Subir datos que quedaron solo en este dispositivo ---------- */

function DatosLocales({ acciones }) {
  const [locales, setLocales] = useState(leerDatosLocales)
  const [enviando, setEnviando] = useState(false)

  if (!locales) return null

  const subir = async () => {
    setEnviando(true)
    try {
      await acciones.importar(locales, 'sumar')
      borrarDatosLocales()
      setLocales(null)
    } catch {
      setEnviando(false)
    }
  }

  return (
    <div className="tarjeta aviso-local">
      <p>
        En este dispositivo hay <strong>{locales.alumnos.length}</strong> alumnos de antes que todavía
        no están en la base de datos.
      </p>
      <button className="boton-principal" onClick={subir} disabled={enviando}>
        {enviando ? 'Subiendo…' : 'Subirlos a la base de datos'}
      </button>
    </div>
  )
}

/* ---------- Lista de alumnos ---------- */

function Lista({ datos, acciones }) {
  const [filtro, setFiltro] = useState('activo')
  const [busqueda, setBusqueda] = useState('')

  const ultimaVisita = useMemo(() => {
    const m = {}
    for (const x of datos.asistencias) {
      if (!m[x.alumnoId] || x.fecha > m[x.alumnoId]) m[x.alumnoId] = x.fecha
    }
    return m
  }, [datos.asistencias])

  // Filtro por grupo: '' = todos los grupos, 'sin' = sin grupo, o el id de un grupo.
  const [grupoFiltro, setGrupoFiltro] = useState('')
  const nombreGrupo = useMemo(
    () => Object.fromEntries(datos.grupos.map((g) => [g.id, g.nombre])),
    [datos.grupos],
  )
  const grupoValido = grupoFiltro === 'sin' || nombreGrupo[grupoFiltro] ? grupoFiltro : ''
  const delGrupo = datos.alumnos.filter((a) => {
    if (!grupoValido) return true
    const suyos = gruposDe(a).filter((id) => nombreGrupo[id])
    return grupoValido === 'sin' ? suyos.length === 0 : suyos.includes(grupoValido)
  })

  const cuenta = (estado) => delGrupo.filter((a) => a.estado === estado).length

  const texto = busqueda.trim().toLowerCase()
  const visibles = delGrupo
    .filter((a) => filtro === 'todos' || a.estado === filtro)
    .filter(
      (a) =>
        !texto ||
        a.nombre.toLowerCase().includes(texto) ||
        (a.telefono || '').includes(texto),
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  return (
    <div className="pantalla">
      <header className="barra">
        <h1>Alumnos</h1>
        <button className="boton-texto" onClick={() => ir('grupos')}>
          Grupos
        </button>
        <button className="boton-icono" onClick={() => ir('respaldo')} aria-label="Opciones">
          ⋯
        </button>
      </header>

      <DatosLocales acciones={acciones} />

      <div className="pestanas">
        {PESTANAS.map(([valor, nombre]) => (
          <button
            key={valor}
            className={filtro === valor ? 'activa' : ''}
            onClick={() => setFiltro(valor)}
          >
            <span>{nombre}</span>
            <small>{valor === 'todos' ? delGrupo.length : cuenta(valor)}</small>
          </button>
        ))}
      </div>

      {datos.grupos.length > 0 && (
        <select
          className="buscador filtro-grupo"
          value={grupoValido}
          onChange={(e) => setGrupoFiltro(e.target.value)}
          aria-label="Filtrar por grupo"
        >
          <option value="">Todos los grupos</option>
          {[...datos.grupos]
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
            .map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          <option value="sin">Sin grupo</option>
        </select>
      )}

      <input
        className="buscador"
        type="search"
        placeholder="Buscar por nombre o teléfono"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
      />

      {visibles.length === 0 ? (
        <p className="vacio">
          {datos.alumnos.length === 0
            ? 'Todavía no hay alumnos. Toca "+" para agregar el primero.'
            : 'No hay alumnos que coincidan.'}
        </p>
      ) : (
        <ul className="lista">
          {visibles.map((a) => (
            <li key={a.id}>
              <button className="fila" onClick={() => ir('alumno/' + a.id)}>
                <span className="avatar">{a.nombre.charAt(0).toUpperCase()}</span>
                <span className="fila-texto">
                  <strong>{a.nombre}</strong>
                  <small>
                    {gruposDe(a)
                      .map((id) => nombreGrupo[id])
                      .filter(Boolean)
                      .map((nombre) => nombre + ' · ')
                      .join('')}
                    {ultimaVisita[a.id]
                      ? 'Última vez: ' + formatearFecha(ultimaVisita[a.id])
                      : 'Sin asistencias'}
                  </small>
                </span>
                {filtro === 'todos' && (
                  <span className={'etiqueta ' + a.estado}>{ESTADOS[a.estado]}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <button className="boton-flotante" onClick={() => ir('nuevo')} aria-label="Agregar alumno">
        +
      </button>
    </div>
  )
}

/* ---------- Ficha de un alumno ---------- */

function FichaAlumno({ alumno, datos, acciones }) {
  const [registrando, setRegistrando] = useState(false)

  const historial = datos.asistencias
    .filter((x) => x.alumnoId === alumno.id)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0))

  const clases = historial.filter((x) => x.tipo === 'clase').length
  const actividades = historial.filter((x) => x.tipo === 'actividad').length

  const cambiarEstado = (estado) => {
    if (estado !== alumno.estado) acciones.guardarAlumno({ ...alumno, estado })
  }

  const borrar = () => {
    if (confirm(`¿Borrar a ${alumno.nombre} y todo su historial? No se puede deshacer.`)) {
      acciones.borrarAlumno(alumno.id)
      ir('')
    }
  }

  return (
    <div className="pantalla">
      <header className="barra">
        <button className="boton-icono" onClick={volver} aria-label="Volver">
          ←
        </button>
        <h1>{alumno.nombre}</h1>
        <button className="boton-texto" onClick={() => ir('editar/' + alumno.id)}>
          Editar
        </button>
      </header>

      <section className="tarjeta">
        <div className="selector selector-estado">
          {Object.entries(ESTADOS).map(([valor, nombre]) => (
            <button
              key={valor}
              className={alumno.estado === valor ? 'activa ' + valor : ''}
              onClick={() => cambiarEstado(valor)}
            >
              {nombre}
            </button>
          ))}
        </div>
        <Dato titulo="Teléfono" valor={alumno.telefono} enlace={alumno.telefono && 'tel:' + alumno.telefono} />
        <Dato titulo="Email" valor={alumno.email} enlace={alumno.email && 'mailto:' + alumno.email} />
        <Dato
          titulo={gruposDe(alumno).length > 1 ? 'Grupos' : 'Grupo'}
          valor={
            gruposDe(alumno)
              .map((id) => datos.grupos.find((g) => g.id === id)?.nombre)
              .filter(Boolean)
              .join(', ') || 'Sin grupo'
          }
        />
        <Dato titulo="Barrio" valor={alumno.barrio} />
        <Dato titulo="Beit Chabad" valor={alumno.beitChabad} />
        <Dato titulo="Shliach" valor={alumno.shliach} />
        <Dato titulo="Fecha de nacimiento" valor={formatearFecha(alumno.nacimiento)} />
        <Dato titulo="Desde" valor={formatearFecha(alumno.alta)} />
        <Dato titulo="Notas" valor={alumno.notas} />
      </section>

      <section className="tarjeta">
        <div className="titulo-seccion">
          <h2>Asistencias</h2>
          <small>
            {clases} {clases === 1 ? 'clase' : 'clases'} · {actividades}{' '}
            {actividades === 1 ? 'actividad' : 'actividades'}
          </small>
        </div>

        {registrando ? (
          <FormAsistencia
            alumnoId={alumno.id}
            onGuardar={(x) => {
              acciones.agregarAsistencia(x)
              setRegistrando(false)
            }}
            onCancelar={() => setRegistrando(false)}
          />
        ) : (
          <button className="boton-principal" onClick={() => setRegistrando(true)}>
            Registrar asistencia
          </button>
        )}

        {historial.length === 0 ? (
          <p className="vacio">Todavía no tiene asistencias registradas.</p>
        ) : (
          <ul className="historial">
            {historial.map((x) => (
              <li key={x.id}>
                <span className="historial-fecha">{formatearFecha(x.fecha)}</span>
                <span className="historial-texto">
                  <strong>{TIPOS[x.tipo]}</strong>
                  {x.nota && <small>{x.nota}</small>}
                </span>
                <button
                  className="boton-icono chico"
                  aria-label="Borrar asistencia"
                  onClick={() => {
                    if (confirm('¿Borrar esta asistencia?')) acciones.borrarAsistencia(x.id)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button className="boton-peligro" onClick={borrar}>
        Borrar alumno
      </button>
    </div>
  )
}

function Dato({ titulo, valor, enlace }) {
  if (!valor) return null
  return (
    <div className="dato">
      <small>{titulo}</small>
      {enlace ? <a href={enlace}>{valor}</a> : <span>{valor}</span>}
    </div>
  )
}

function FormAsistencia({ alumnoId, onGuardar, onCancelar }) {
  const [fecha, setFecha] = useState(hoy())
  const [tipo, setTipo] = useState('clase')
  const [nota, setNota] = useState('')

  const enviar = (e) => {
    e.preventDefault()
    if (!fecha) return
    onGuardar({ id: nuevoId(), alumnoId, fecha, tipo, nota: nota.trim() })
  }

  return (
    <form className="form-asistencia" onSubmit={enviar}>
      <div className="selector">
        {Object.entries(TIPOS).map(([valor, nombre]) => (
          <button
            type="button"
            key={valor}
            className={tipo === valor ? 'activa' : ''}
            onClick={() => setTipo(valor)}
          >
            {nombre}
          </button>
        ))}
      </div>
      <label>
        Fecha
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
      </label>
      <label>
        Nota (opcional)
        <input
          type="text"
          value={nota}
          placeholder={tipo === 'actividad' ? 'Ej: salida al parque' : 'Ej: clase de prueba'}
          onChange={(e) => setNota(e.target.value)}
        />
      </label>
      <div className="botones">
        <button type="button" className="boton-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="boton-principal">
          Guardar
        </button>
      </div>
    </form>
  )
}

/* ---------- Formulario de alumno (nuevo o editar) ---------- */

function FormAlumno({ alumno, grupos, onGuardar }) {
  const [form, setForm] = useState({
    nombre: '',
    estado: 'potencial',
    telefono: '',
    email: '',
    barrio: '',
    beitChabad: '',
    shliach: '',
    grupoId: '',
    grupo2Id: '',
    nacimiento: '',
    alta: alumno ? '' : hoy(),
    notas: '',
    ...alumno,
  })

  const cambiar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  // Hasta dos grupos. Si un grupo ya no existe, se trata como vacío.
  const existeGrupo = (id) => grupos.some((g) => g.id === id)
  const grupo1 = existeGrupo(form.grupoId) ? form.grupoId : ''
  const grupo2 = grupo1 && existeGrupo(form.grupo2Id) && form.grupo2Id !== grupo1 ? form.grupo2Id : ''
  const elegirGrupo1 = (id) =>
    // Sin primer grupo no hay segundo; y no puede repetir el mismo.
    setForm({ ...form, grupoId: id, grupo2Id: id && form.grupo2Id !== id ? form.grupo2Id : '' })

  const enviar = (e) => {
    e.preventDefault()
    const nombre = form.nombre.trim()
    if (!nombre) return
    const id = alumno ? alumno.id : nuevoId()
    onGuardar({ ...form, id, nombre, grupoId: grupo1, grupo2Id: grupo2 })
    if (alumno) volver()
    else window.location.replace('#/alumno/' + id)
  }

  return (
    <div className="pantalla">
      <header className="barra">
        <button className="boton-icono" onClick={volver} aria-label="Volver">
          ←
        </button>
        <h1>{alumno ? 'Editar alumno' : 'Nuevo alumno'}</h1>
      </header>

      <form className="tarjeta formulario" onSubmit={enviar}>
        <label>
          Nombre y apellido *
          <input value={form.nombre} onChange={cambiar('nombre')} required autoFocus />
        </label>

        <div className="campo">
          Estado
          <div className="selector">
            {Object.entries(ESTADOS).map(([valor, nombre]) => (
              <button
                type="button"
                key={valor}
                className={form.estado === valor ? 'activa' : ''}
                onClick={() => setForm({ ...form, estado: valor })}
              >
                {nombre}
              </button>
            ))}
          </div>
        </div>

        <label>
          Grupo
          <select value={grupo1} onChange={(e) => elegirGrupo1(e.target.value)}>
            <option value="">Sin grupo</option>
            {[...grupos]
              .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
          </select>
          {grupos.length === 0 && (
            <small className="ayuda">Todavía no hay grupos. Créalos desde "Grupos" en la lista.</small>
          )}
        </label>

        {grupo1 && grupos.length > 1 && (
          <label>
            Segundo grupo (opcional)
            <select value={grupo2} onChange={cambiar('grupo2Id')}>
              <option value="">Ninguno</option>
              {[...grupos]
              .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
                .filter((g) => g.id !== grupo1)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
            </select>
          </label>
        )}

        <label>
          Teléfono
          <input type="tel" value={form.telefono} onChange={cambiar('telefono')} />
        </label>
        <label>
          Email
          <input type="email" value={form.email} onChange={cambiar('email')} />
        </label>
        <label>
          Barrio
          <input value={form.barrio} onChange={cambiar('barrio')} />
        </label>
        <label>
          Beit Chabad
          <input value={form.beitChabad} onChange={cambiar('beitChabad')} />
        </label>
        <label>
          Shliach
          <input value={form.shliach} onChange={cambiar('shliach')} />
        </label>
        <label>
          Fecha de nacimiento
          <input type="date" value={form.nacimiento} onChange={cambiar('nacimiento')} />
        </label>
        <label>
          Desde (fecha de alta)
          <input type="date" value={form.alta} onChange={cambiar('alta')} />
        </label>
        <label>
          Notas
          <textarea rows="4" value={form.notas} onChange={cambiar('notas')} />
        </label>

        <button type="submit" className="boton-principal">
          Guardar
        </button>
      </form>
    </div>
  )
}

/* ---------- Grupos ---------- */

function Grupos({ datos, acciones }) {
  const [nuevo, setNuevo] = useState('')
  const [editando, setEditando] = useState(null) // id del grupo que se está renombrando
  const [nombreEditado, setNombreEditado] = useState('')
  const [abierto, setAbierto] = useState(null) // id del grupo que muestra sus alumnos

  const grupos = [...datos.grupos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const alumnosDe = (id) =>
    datos.alumnos
      .filter((a) => gruposDe(a).includes(id))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  const existe = (nombre, salvoId) =>
    datos.grupos.some(
      (g) => g.id !== salvoId && g.nombre.toLowerCase() === nombre.toLowerCase(),
    )

  const crear = (e) => {
    e.preventDefault()
    const nombre = nuevo.trim()
    if (!nombre) return
    if (existe(nombre)) {
      alert('Ya hay un grupo con ese nombre.')
      return
    }
    acciones.guardarGrupo({ id: nuevoId(), nombre })
    setNuevo('')
  }

  const guardarNombre = (e, grupo) => {
    e.preventDefault()
    const nombre = nombreEditado.trim()
    if (!nombre) return
    if (existe(nombre, grupo.id)) {
      alert('Ya hay un grupo con ese nombre.')
      return
    }
    acciones.guardarGrupo({ ...grupo, nombre })
    setEditando(null)
  }

  const borrar = (grupo) => {
    const cantidad = alumnosDe(grupo.id).length
    const detalle =
      cantidad > 0
        ? ` Se le quita este grupo a ${cantidad} ${cantidad === 1 ? 'alumno' : 'alumnos'} (no se borran).`
        : ''
    if (confirm(`¿Borrar el grupo "${grupo.nombre}"?${detalle}`)) {
      acciones.borrarGrupo(grupo.id)
    }
  }

  return (
    <div className="pantalla">
      <header className="barra">
        <button className="boton-icono" onClick={volver} aria-label="Volver">
          ←
        </button>
        <h1>Grupos</h1>
      </header>

      <form className="tarjeta nuevo-grupo" onSubmit={crear}>
        <input
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          placeholder="Nombre del grupo nuevo"
          aria-label="Nombre del grupo nuevo"
        />
        <button type="submit" className="boton-principal" disabled={!nuevo.trim()}>
          Crear
        </button>
      </form>

      {grupos.length === 0 ? (
        <p className="vacio">Todavía no hay grupos. Escribe un nombre arriba y toca "Crear".</p>
      ) : (
        <ul className="lista">
          {grupos.map((g) => {
            const alumnos = alumnosDe(g.id)
            return (
              <li key={g.id} className="grupo">
                {editando === g.id ? (
                  <form className="grupo-editar" onSubmit={(e) => guardarNombre(e, g)}>
                    <input
                      value={nombreEditado}
                      onChange={(e) => setNombreEditado(e.target.value)}
                      autoFocus
                      aria-label="Nuevo nombre del grupo"
                    />
                    <button type="submit" className="boton-texto">
                      Guardar
                    </button>
                    <button type="button" className="boton-texto gris" onClick={() => setEditando(null)}>
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <div className="grupo-fila">
                    <button
                      className="grupo-nombre"
                      onClick={() => setAbierto(abierto === g.id ? null : g.id)}
                    >
                      <strong>{g.nombre}</strong>
                      <small>
                        {alumnos.length} {alumnos.length === 1 ? 'alumno' : 'alumnos'}{' '}
                        {abierto === g.id ? '▲' : '▼'}
                      </small>
                    </button>
                    <button
                      className="boton-texto"
                      onClick={() => {
                        setEditando(g.id)
                        setNombreEditado(g.nombre)
                      }}
                    >
                      Renombrar
                    </button>
                    <button
                      className="boton-icono chico"
                      onClick={() => borrar(g)}
                      aria-label={'Borrar grupo ' + g.nombre}
                    >
                      ✕
                    </button>
                  </div>
                )}

                {abierto === g.id && editando !== g.id && (
                  <div className="grupo-alumnos">
                    {alumnos.length === 0 ? (
                      <small>
                        Sin alumnos. Para sumar uno, entra en el alumno, toca "Editar" y elige este
                        grupo.
                      </small>
                    ) : (
                      alumnos.map((a) => (
                        <button key={a.id} className="grupo-alumno" onClick={() => ir('alumno/' + a.id)}>
                          {a.nombre}
                          <span className={'etiqueta ' + a.estado}>{ESTADOS[a.estado]}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/* ---------- Respaldo (exportar / importar) ---------- */

function Respaldo({ datos, acciones }) {
  const [mensaje, setMensaje] = useState('')

  const exportar = () => {
    const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `alumnos-respaldo-${hoy()}.json`
    a.click()
    URL.revokeObjectURL(url)
    setMensaje('Respaldo descargado.')
  }

  const importar = (e) => {
    const archivo = e.target.files[0]
    e.target.value = ''
    if (!archivo) return
    const lector = new FileReader()
    lector.onload = async () => {
      let nuevos
      try {
        nuevos = JSON.parse(lector.result)
        if (!Array.isArray(nuevos.alumnos)) throw new Error()
      } catch {
        setMensaje('Ese archivo no es un respaldo válido.')
        return
      }
      if (
        !confirm(
          `El respaldo tiene ${nuevos.alumnos.length} alumnos. Va a reemplazar todos los datos actuales. ¿Continuar?`,
        )
      ) {
        return
      }
      try {
        await acciones.importar(nuevos, 'reemplazar')
        setMensaje('Datos restaurados.')
      } catch (err) {
        setMensaje(err.message)
      }
    }
    lector.readAsText(archivo)
  }

  return (
    <div className="pantalla">
      <header className="barra">
        <button className="boton-icono" onClick={volver} aria-label="Volver">
          ←
        </button>
        <h1>Opciones</h1>
      </header>

      <section className="tarjeta">
        <h2>Respaldo</h2>
        <p>
          Los datos se guardan en la base de datos en internet. Igual puedes descargar una copia en
          un archivo cuando quieras.
        </p>
        <p>
          <strong>{datos.alumnos.length}</strong> alumnos ·{' '}
          <strong>{datos.asistencias.length}</strong> asistencias
        </p>
        <button className="boton-principal" onClick={exportar}>
          Descargar respaldo
        </button>
        <label className="boton-secundario boton-archivo">
          Restaurar desde un respaldo
          <input type="file" accept="application/json,.json" onChange={importar} hidden />
        </label>
        {mensaje && <p className="mensaje">{mensaje}</p>}
      </section>

      <button className="boton-peligro" onClick={acciones.salir}>
        Cerrar sesión
      </button>
    </div>
  )
}
