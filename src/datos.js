// Datos de la app: alumnos y sus asistencias.
// Por ahora se guardan en el navegador del dispositivo (localStorage).

import { useEffect, useState } from 'react'

const CLAVE = 'anoji-datos-v1'

const VACIO = { alumnos: [], asistencias: [] }

function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE)
    if (!texto) return VACIO
    const datos = JSON.parse(texto)
    return {
      alumnos: Array.isArray(datos.alumnos) ? datos.alumnos : [],
      asistencias: Array.isArray(datos.asistencias) ? datos.asistencias : [],
    }
  } catch {
    return VACIO
  }
}

export function nuevoId() {
  return crypto.randomUUID()
}

export function hoy() {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

export function formatearFecha(iso) {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export function useDatos() {
  const [datos, setDatos] = useState(cargar)

  useEffect(() => {
    localStorage.setItem(CLAVE, JSON.stringify(datos))
  }, [datos])

  const acciones = {
    guardarAlumno(alumno) {
      setDatos((d) => {
        const existe = d.alumnos.some((a) => a.id === alumno.id)
        const alumnos = existe
          ? d.alumnos.map((a) => (a.id === alumno.id ? alumno : a))
          : [...d.alumnos, alumno]
        return { ...d, alumnos }
      })
    },
    borrarAlumno(id) {
      setDatos((d) => ({
        alumnos: d.alumnos.filter((a) => a.id !== id),
        asistencias: d.asistencias.filter((x) => x.alumnoId !== id),
      }))
    },
    agregarAsistencia(asistencia) {
      setDatos((d) => ({ ...d, asistencias: [...d.asistencias, asistencia] }))
    },
    borrarAsistencia(id) {
      setDatos((d) => ({ ...d, asistencias: d.asistencias.filter((x) => x.id !== id) }))
    },
    reemplazarTodo(nuevos) {
      setDatos({
        alumnos: Array.isArray(nuevos.alumnos) ? nuevos.alumnos : [],
        asistencias: Array.isArray(nuevos.asistencias) ? nuevos.asistencias : [],
      })
    },
  }

  return [datos, acciones]
}
