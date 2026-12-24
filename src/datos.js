// Datos de la app: alumnos y sus asistencias.
// Se guardan en la base de datos del servidor (Railway), así se ven igual
// en el celular y en la computadora.

import { useCallback, useEffect, useState } from 'react'

// Donde la versión anterior guardaba los datos en el dispositivo.
const CLAVE_LOCAL = 'anoji-datos-v1'

const VACIO = { alumnos: [], asistencias: [], grupos: [] }

export function nuevoId() {
  return crypto.randomUUID()
}

export function hoy() {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

// Ids de los grupos de un alumno (hasta dos), sin vacíos.
export const gruposDe = (a) => [a.grupoId, a.grupo2Id].filter(Boolean)

export function formatearFecha(iso) {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

class ErrorApi extends Error {
  constructor(mensaje, status) {
    super(mensaje)
    this.status = status
  }
}

async function api(metodo, url, cuerpo) {
  let res
  try {
    res = await fetch(url, {
      method: metodo,
      headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      credentials: 'same-origin',
    })
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. Revisa tu internet.', 0)
  }
  let datos = {}
  try {
    datos = await res.json()
  } catch {
    // respuesta sin JSON
  }
  if (!res.ok) throw new ErrorApi(datos.error || 'Algo salió mal. Prueba de nuevo.', res.status)
  return datos
}

// Datos que quedaron guardados solo en este dispositivo (versión anterior).
export function leerDatosLocales() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE_LOCAL) || 'null')
    if (d && Array.isArray(d.alumnos) && d.alumnos.length) {
      return { alumnos: d.alumnos, asistencias: Array.isArray(d.asistencias) ? d.asistencias : [] }
    }
  } catch {
    // datos ilegibles
  }
  return null
}

export function borrarDatosLocales() {
  localStorage.removeItem(CLAVE_LOCAL)
}

// estado: 'cargando' | 'ingreso' | 'listo' | 'configurar' | 'sin-conexion'
export function useDatos() {
  const [estado, setEstado] = useState('cargando')
  const [mensaje, setMensaje] = useState('')
  const [aviso, setAviso] = useState('')
  const [datos, setDatos] = useState(VACIO)

  const manejarError = useCallback((e) => {
    if (e.status === 401) {
      setEstado('ingreso')
    } else if (e.status === 503) {
      setMensaje(e.message)
      setEstado('configurar')
    } else {
      setAviso(e.message)
    }
  }, [])

  const cargar = useCallback(async () => {
    try {
      const d = await api('GET', '/api/datos')
      setDatos({ ...VACIO, ...d })
      setEstado('listo')
    } catch (e) {
      if (e.status === 0) {
        setMensaje(e.message)
        setEstado('sin-conexion')
      } else {
        manejarError(e)
      }
    }
  }, [manejarError])

  useEffect(() => {
    cargar()
  }, [cargar])

  // Cambia la pantalla al instante y después lo guarda en el servidor.
  // Si el servidor falla, avisa y vuelve a traer los datos reales.
  const guardar = useCallback(
    async (cambioLocal, llamada) => {
      setDatos(cambioLocal)
      try {
        await llamada()
      } catch (e) {
        manejarError(e)
        if (e.status !== 401 && e.status !== 503) cargar()
        throw e
      }
    },
    [cargar, manejarError],
  )

  const silencioso = (p) => p.catch(() => {})

  const acciones = {
    guardarAlumno(alumno) {
      return silencioso(
        guardar(
          (d) => {
            const existe = d.alumnos.some((a) => a.id === alumno.id)
            const alumnos = existe
              ? d.alumnos.map((a) => (a.id === alumno.id ? alumno : a))
              : [...d.alumnos, alumno]
            return { ...d, alumnos }
          },
          () => api('PUT', '/api/alumnos/' + encodeURIComponent(alumno.id), alumno),
        ),
      )
    },
    borrarAlumno(id) {
      return silencioso(
        guardar(
          (d) => ({
            ...d,
            alumnos: d.alumnos.filter((a) => a.id !== id),
            asistencias: d.asistencias.filter((x) => x.alumnoId !== id),
          }),
          () => api('DELETE', '/api/alumnos/' + encodeURIComponent(id)),
        ),
      )
    },
    agregarAsistencia(asistencia) {
      return silencioso(
        guardar(
          (d) => ({ ...d, asistencias: [...d.asistencias, asistencia] }),
          () => api('POST', '/api/asistencias', asistencia),
        ),
      )
    },
    borrarAsistencia(id) {
      return silencioso(
        guardar(
          (d) => ({ ...d, asistencias: d.asistencias.filter((x) => x.id !== id) }),
          () => api('DELETE', '/api/asistencias/' + encodeURIComponent(id)),
        ),
      )
    },
    guardarGrupo(grupo) {
      return silencioso(
        guardar(
          (d) => {
            const existe = d.grupos.some((g) => g.id === grupo.id)
            const grupos = existe
              ? d.grupos.map((g) => (g.id === grupo.id ? grupo : g))
              : [...d.grupos, grupo]
            return { ...d, grupos }
          },
          () => api('PUT', '/api/grupos/' + encodeURIComponent(grupo.id), grupo),
        ),
      )
    },
    borrarGrupo(id) {
      return silencioso(
        guardar(
          (d) => ({
            ...d,
            grupos: d.grupos.filter((g) => g.id !== id),
            alumnos: d.alumnos.map((a) => {
              if (a.grupoId === id) return { ...a, grupoId: a.grupo2Id || '', grupo2Id: '' }
              if (a.grupo2Id === id) return { ...a, grupo2Id: '' }
              return a
            }),
          }),
          () => api('DELETE', '/api/grupos/' + encodeURIComponent(id)),
        ),
      )
    },
    // modo: 'reemplazar' (borra todo) o 'sumar' (agrega sin borrar). Lanza error si falla.
    async importar(nuevos, modo) {
      try {
        await api('POST', '/api/importar', { ...nuevos, modo })
      } catch (e) {
        manejarError(e)
        throw e
      }
      await cargar()
    },
    async entrar(contrasena) {
      await api('POST', '/api/login', { contrasena })
      setEstado('cargando')
      await cargar()
    },
    async salir() {
      await silencioso(api('POST', '/api/logout'))
      setDatos(VACIO)
      setEstado('ingreso')
    },
    reintentar() {
      setEstado('cargando')
      cargar()
    },
    cerrarAviso() {
      setAviso('')
    },
  }

  return { estado, mensaje, aviso, datos, acciones }
}
