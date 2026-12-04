/* =====================================================================
 *  GymControl — Sistema web de gestión de gimnasio (Proyecto final ADSO)
 *  app.js: toda la lógica de la aplicación en un solo archivo.
 *
 *  Contenido:
 *    1. Configuración de Firebase
 *    2. Utilidades (fechas, formatos, ventanas, mensajes, CSV)
 *    3. Autenticación, roles y permisos
 *    4. Consultas compartidas a Firestore
 *    5. Módulos: Planes, Membresías, Pagos, Miembros, Entrenadores,
 *       Asistencia, Rutinas, Progreso, Panel, Reportes, Usuarios
 *    6. Pantalla de acceso (login / registro)
 *    7. Arranque de la aplicación y navegación por roles
 *
 *  Usa el SDK "compat" de Firebase cargado en index.html con <script>,
 *  por eso funciona sin servidor de módulos (GitHub Pages, Live Server…).
 * ===================================================================== */
"use strict";

/* =====================================================================
 *  1. CONFIGURACIÓN DE FIREBASE
 *  Firebase Console > Configuración del proyecto > Tus apps > Web.
 *  Esta configuración no es secreta: la seguridad la dan las reglas de
 *  Firestore (archivo firestore.rules). Nunca pongas aquí claves de
 *  servidor ni cuentas de servicio.
 * ===================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyDWja7GIRJi9fxaVfWgN66mha-eXCZf5lI",
  authDomain: "pgym-30cc6.firebaseapp.com",
  projectId: "pgym-30cc6",
  storageBucket: "pgym-30cc6.firebasestorage.app",
  messagingSenderId: "649295146208",
  appId: "1:649295146208:web:2de6ce43b1460d1d16b485",
  measurementId: "G-12LC8Z627D"
};

const configurado = typeof firebase !== "undefined" && !String(firebaseConfig.apiKey).startsWith("TU_");

const app = firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

/* ---------------------------------------------------------------------
 *  Funciones de acceso a Firebase.
 *  Tienen los mismos nombres que el SDK modular (collection, doc,
 *  getDocs, addDoc…) para que el resto del código sea fácil de leer.
 * ------------------------------------------------------------------- */
function initializeApp(config, nombre) { return firebase.initializeApp(config, nombre); }
function deleteApp(instancia) { return instancia.delete(); }
function getAuth(instancia) { return instancia.auth(); }

function signInWithEmailAndPassword(a, correo, clave) { return a.signInWithEmailAndPassword(correo, clave); }
function createUserWithEmailAndPassword(a, correo, clave) { return a.createUserWithEmailAndPassword(correo, clave); }
function sendPasswordResetEmail(a, correo) { return a.sendPasswordResetEmail(correo); }
function signOut(a) { return a.signOut(); }
function onAuthStateChanged(a, callback) { return a.onAuthStateChanged(callback); }

/** Instantánea de documento con la forma del SDK modular: snap.exists() y snap.data() */
function envolverSnap(s) {
  return { id: s.id, ref: s.ref, exists: () => s.exists, data: () => s.data() };
}

function collection(_db, nombre) { return db.collection(nombre); }

/** doc(db, "coleccion", "id")  o  doc(collection(db, "coleccion"))  -> ID automático */
function doc(base, coleccion, id) {
  if (coleccion === undefined) return base.doc();
  return db.collection(coleccion).doc(id);
}

function where(campo, operador, valor) { return { campo, operador, valor }; }
function query(ref, ...filtros) { return filtros.reduce((q, f) => q.where(f.campo, f.operador, f.valor), ref); }

async function getDoc(ref) { return envolverSnap(await ref.get()); }
async function getDocs(q) {
  const snap = await q.get();
  return { docs: snap.docs.map(envolverSnap), size: snap.size, empty: snap.empty };
}
function addDoc(ref, datos) { return ref.add(datos); }
function setDoc(ref, datos) { return ref.set(datos); }
function updateDoc(ref, datos) { return ref.update(datos); }
function deleteDoc(ref) { return ref.delete(); }
function serverTimestamp() { return firebase.firestore.FieldValue.serverTimestamp(); }

/** Transacción: tx.get() devuelve la misma forma de instantánea que getDoc(). */
function runTransaction(_db, funcion) {
  return db.runTransaction((tx) => funcion({
    get: async (ref) => envolverSnap(await tx.get(ref)),
    set: (ref, datos) => tx.set(ref, datos),
    update: (ref, datos) => tx.update(ref, datos),
    delete: (ref) => tx.delete(ref)
  }));
}

/* =====================================================================
 *  2. UTILIDADES
 * ===================================================================== */
/* ---------------------------- Texto / HTML ---------------------------- */

/** Escapa texto para insertarlo en HTML (evita XSS). */
function esc(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Normaliza texto para búsquedas: minúsculas y sin tildes. */
function normalizar(texto) {
  return String(texto ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

function moneda(valor) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 })
    .format(Number(valor) || 0);
}

/* ------------------------------- Fechas ------------------------------- */
// Las fechas se guardan como texto "AAAA-MM-DD" (fácil de comparar y filtrar).

const dosDigitos = (n) => String(n).padStart(2, "0");

function aISO(fecha) {
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}

function deISO(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
}

function hoyISO() {
  return aISO(new Date());
}

function horaActual() {
  const d = new Date();
  return `${dosDigitos(d.getHours())}:${dosDigitos(d.getMinutes())}:${dosDigitos(d.getSeconds())}`;
}

function sumarDias(iso, dias) {
  const f = deISO(iso);
  f.setDate(f.getDate() + dias);
  return aISO(f);
}

function sumarMeses(iso, meses) {
  const f = deISO(iso);
  const dia = f.getDate();
  f.setDate(1);
  f.setMonth(f.getMonth() + meses);
  const ultimo = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
  f.setDate(Math.min(dia, ultimo)); // 31 de enero + 1 mes = 28/29 de febrero
  return aISO(f);
}

/** Días entre dos fechas ISO (b - a). */
function diasEntre(a, b) {
  return Math.round((deISO(b) - deISO(a)) / 86400000);
}

function formatoFecha(iso) {
  if (!iso) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function primerDiaMes(iso = hoyISO()) {
  return iso.slice(0, 8) + "01";
}

function ultimoDiaMes(iso = hoyISO()) {
  const f = deISO(primerDiaMes(iso));
  return aISO(new Date(f.getFullYear(), f.getMonth() + 1, 0));
}

function esFechaValida(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return false;
  return aISO(deISO(iso)) === iso;
}

/* --------------------------- Membresías ------------------------------- */

const DIAS_ALERTA = 7;

/**
 * Fecha de vencimiento según la duración del plan.
 * Es el último día en que la membresía está vigente (inclusive):
 *   30 días desde el 1 de marzo  -> 30 de marzo
 *   1 mes desde el 15 de enero   -> 14 de febrero
 */
function calcularFechaFin(fechaInicio, duracion, unidad) {
  const n = Number(duracion);
  const siguiente = unidad === "meses" ? sumarMeses(fechaInicio, n) : sumarDias(fechaInicio, n);
  return sumarDias(siguiente, -1);
}

/** Estado de una membresía en la fecha indicada. */
function estadoMembresia(m, hoy = hoyISO()) {
  if (!m) return "sin";
  if (m.anulada) return "anulada";
  if (m.fechaInicio > hoy) return "programada";
  if (m.fechaFin < hoy) return "vencida";
  if (diasEntre(hoy, m.fechaFin) <= DIAS_ALERTA) return "porVencer";
  return "vigente";
}

/** ¿Permite entrar hoy? (vigente o por vencer) */
function esVigente(m, hoy = hoyISO()) {
  const e = estadoMembresia(m, hoy);
  return e === "vigente" || e === "porVencer";
}

const ETIQUETA_ESTADO = {
  vigente: "Vigente",
  porVencer: "Por vencer",
  vencida: "Vencida",
  programada: "Programada",
  anulada: "Anulada",
  sin: "Sin membresía"
};

function chipEstado(estado) {
  return `<span class="chip chip-${esc(estado)}">${esc(ETIQUETA_ESTADO[estado] || estado)}</span>`;
}

/**
 * Para cada miembro, la membresía que define su estado actual:
 * la vigente que vence más tarde; si no hay vigente, la más reciente.
 */
function membresiaActualPorMiembro(membresias, hoy = hoyISO()) {
  const mapa = new Map();
  for (const m of membresias) {
    if (m.anulada) continue;
    const actual = mapa.get(m.miembroId);
    if (!actual) { mapa.set(m.miembroId, m); continue; }
    const vM = esVigente(m, hoy), vA = esVigente(actual, hoy);
    if ((vM && !vA) || (vM === vA && m.fechaFin > actual.fechaFin)) mapa.set(m.miembroId, m);
  }
  return mapa;
}

/* --------------------------- Mensajes (toast) -------------------------- */

function aviso(mensaje, tipo = "ok") {
  let zona = document.getElementById("zona-avisos");
  if (!zona) {
    zona = document.createElement("div");
    zona.id = "zona-avisos";
    zona.setAttribute("aria-live", "polite");
    document.body.appendChild(zona);
  }
  const t = document.createElement("div");
  t.className = `toast toast-${tipo}`;
  t.textContent = mensaje;
  zona.appendChild(t);
  setTimeout(() => t.classList.add("saliendo"), 3800);
  setTimeout(() => t.remove(), 4300);
}

/** Traduce errores de Firebase a mensajes entendibles. */
function mensajeError(error) {
  const code = error?.code || "";
  const mapa = {
    "permission-denied": "No tienes permiso para realizar esta operación (reglas de seguridad).",
    "unavailable": "No hay conexión con Firebase. Revisa tu internet.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/invalid-login-credentials": "Correo o contraseña incorrectos.",
    "auth/wrong-password": "Correo o contraseña incorrectos.",
    "auth/user-not-found": "Correo o contraseña incorrectos.",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/invalid-email": "El correo no es válido.",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
    "auth/network-request-failed": "No hay conexión a internet.",
    "auth/invalid-api-key": "Falta configurar Firebase en js/firebase.js.",
    "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "Falta configurar Firebase en js/firebase.js."
  };
  return mapa[code] || error?.message || "Ocurrió un error inesperado.";
}

/* ------------------------------ Carga --------------------------------- */

function htmlCargando(texto = "Cargando…") {
  return `<div class="cargando"><span class="spinner" aria-hidden="true"></span>${esc(texto)}</div>`;
}

/** Deshabilita un botón y muestra un spinner mientras se ejecuta la tarea. */
async function conCarga(boton, tarea) {
  const original = boton?.innerHTML;
  if (boton) {
    boton.disabled = true;
    boton.innerHTML = `<span class="spinner spinner-chico" aria-hidden="true"></span> Procesando…`;
  }
  try {
    return await tarea();
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.innerHTML = original;
    }
  }
}

/* ----------------------------- Ventanas -------------------------------- */

function crearModal(contenidoHTML, { ancho = "520px" } = {}) {
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="max-width:${ancho}">${contenidoHTML}</div>`;
  document.body.appendChild(fondo);
  document.body.classList.add("sin-scroll");
  const cerrar = () => {
    fondo.remove();
    if (!document.querySelector(".modal-fondo")) document.body.classList.remove("sin-scroll");
  };
  fondo.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
  return { fondo, modal: fondo.querySelector(".modal"), cerrar };
}

/** Confirmación. Devuelve una promesa con true/false. */
function confirmar(mensaje, { titulo = "Confirmar", textoSi = "Sí, continuar", peligro = false } = {}) {
  return new Promise((resolver) => {
    const { modal, cerrar } = crearModal(`
      <h3>${esc(titulo)}</h3>
      <p>${esc(mensaje)}</p>
      <div class="modal-acciones">
        <button type="button" class="btn" data-r="no">Cancelar</button>
        <button type="button" class="btn ${peligro ? "btn-peligro" : "btn-primario"}" data-r="si">${esc(textoSi)}</button>
      </div>`, { ancho: "420px" });
    modal.querySelector('[data-r="si"]').focus();
    modal.addEventListener("click", (e) => {
      const r = e.target.closest("[data-r]")?.dataset.r;
      if (!r) return;
      cerrar();
      resolver(r === "si");
    });
  });
}

/**
 * Ventana con un formulario generado a partir de una lista de campos.
 * campo: { name, label, type, required, min, max, step, pattern, maxlength,
 *          options:[{value,label}], placeholder, help, disabled, full }
 * onGuardar(datos) puede lanzar Error("mensaje") para mostrarlo en el formulario.
 */
function abrirFormulario({ titulo, campos, valores = {}, textoGuardar = "Guardar", validar, onGuardar, ancho, extraHTML = "", alAbrir }) {
  const camposHTML = campos.map((c) => campoHTML(c, valores[c.name])).join("");
  const { modal, cerrar } = crearModal(`
    <h3>${esc(titulo)}</h3>
    <form novalidate>
      <div class="rejilla-form">${camposHTML}</div>
      ${extraHTML}
      <p class="error-form" role="alert" hidden></p>
      <div class="modal-acciones">
        <button type="button" class="btn" data-cancelar>Cancelar</button>
        <button type="submit" class="btn btn-primario">${esc(textoGuardar)}</button>
      </div>
    </form>`, { ancho });

  const form = modal.querySelector("form");
  const error = modal.querySelector(".error-form");
  modal.querySelector("[data-cancelar]").addEventListener("click", cerrar);
  form.querySelector("input:not([disabled]),select:not([disabled]),textarea:not([disabled])")?.focus();
  if (alAbrir) alAbrir(form);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    form.querySelectorAll(".invalido").forEach((x) => x.classList.remove("invalido"));

    // 1) Validación HTML5 (obligatorios, mínimos, formatos)
    if (!form.checkValidity()) {
      const primero = form.querySelector(":invalid");
      primero.classList.add("invalido");
      const etiqueta = form.querySelector(`label[for="${primero.id}"]`)?.textContent.replace("*", "").trim();
      error.textContent = `${etiqueta || "Campo"}: ${primero.validationMessage}`;
      error.hidden = false;
      primero.focus();
      return;
    }
    const datos = leerFormulario(form, campos);

    // 2) Validación propia del módulo
    const problema = validar ? validar(datos) : null;
    if (problema) {
      error.textContent = problema;
      error.hidden = false;
      return;
    }

    // 3) Guardar en Firestore
    const boton = form.querySelector('button[type="submit"]');
    try {
      await conCarga(boton, () => onGuardar(datos));
      cerrar();
    } catch (err) {
      if (err.code) console.error(err);   // errores de Firebase; las validaciones solo se muestran
      error.textContent = mensajeError(err);
      error.hidden = false;
    }
  });
  return { modal, form, cerrar };
}

function campoHTML(c, valor) {
  const id = `f-${c.name}`;
  const req = c.required ? "required" : "";
  const dis = c.disabled ? "disabled" : "";
  const attrs = ["min", "max", "step", "pattern", "maxlength", "minlength", "placeholder"]
    .filter((a) => c[a] !== undefined).map((a) => `${a}="${esc(c[a])}"`).join(" ");
  const v = valor ?? c.valor ?? "";
  let control;
  if (c.type === "select") {
    control = `<select id="${id}" name="${c.name}" ${req} ${dis}>
      ${c.placeholderOpcion !== false ? `<option value="">${esc(c.placeholderOpcion || "Selecciona…")}</option>` : ""}
      ${(c.options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
    </select>`;
  } else if (c.type === "textarea") {
    control = `<textarea id="${id}" name="${c.name}" rows="${c.rows || 3}" ${req} ${dis} ${attrs}>${esc(v)}</textarea>`;
  } else if (c.type === "checkbox") {
    return `<div class="campo campo-check ${c.full ? "completo" : ""}">
      <label><input type="checkbox" id="${id}" name="${c.name}" ${v ? "checked" : ""} ${dis}> ${esc(c.label)}</label></div>`;
  } else {
    control = `<input id="${id}" name="${c.name}" type="${c.type || "text"}" value="${esc(v)}" ${req} ${dis} ${attrs}>`;
  }
  return `<div class="campo ${c.full ? "completo" : ""}">
    <label for="${id}">${esc(c.label)}${c.required ? ' <span class="req">*</span>' : ""}</label>
    ${control}
    ${c.help ? `<small class="ayuda">${esc(c.help)}</small>` : ""}
  </div>`;
}

function leerFormulario(form, campos) {
  const datos = {};
  for (const c of campos) {
    const el = form.elements[c.name];
    if (!el) continue;
    if (c.type === "checkbox") datos[c.name] = el.checked;
    else if (c.type === "number") datos[c.name] = el.value === "" ? null : Number(el.value);
    else datos[c.name] = el.value.trim();
  }
  return datos;
}

/** Ventana solo de lectura (detalle). */
function abrirDetalle(titulo, cuerpoHTML, { ancho } = {}) {
  const { modal, cerrar } = crearModal(`
    <h3>${esc(titulo)}</h3>
    <div class="detalle-cuerpo">${cuerpoHTML}</div>
    <div class="modal-acciones"><button type="button" class="btn btn-primario" data-cerrar>Cerrar</button></div>`, { ancho });
  modal.querySelector("[data-cerrar]").addEventListener("click", cerrar);
  modal.querySelector("[data-cerrar]").focus();
  return { modal, cerrar };
}

/* ----------------------------- Tablas --------------------------------- */

/** Fila de "sin resultados" para una tabla. */
function filaVacia(columnas, texto = "No hay registros.") {
  return `<tr><td colspan="${columnas}" class="vacio">${esc(texto)}</td></tr>`;
}

/** Ordena por texto con reglas del español. */
function ordenarPor(lista, campo) {
  return [...lista].sort((a, b) => String(a[campo] ?? "").localeCompare(String(b[campo] ?? ""), "es"));
}

/* ------------------------------ CSV ----------------------------------- */

function descargarCSV(nombreArchivo, cabecera, filas) {
  const celda = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;            // evita fórmulas al abrir en Excel
    return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lineas = [cabecera, ...filas].map((f) => f.map(celda).join(";"));
  const blob = new Blob(["﻿" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Celda de tabla con su etiqueta (en celular la tabla se ve como tarjetas). */
function td(etiqueta, contenidoHTML, clase = "") {
  return `<td data-label="${esc(etiqueta)}"${clase ? ` class="${clase}"` : ""}>${contenidoHTML}</td>`;
}

/* =====================================================================
 *  3. AUTENTICACIÓN, ROLES Y PERMISOS
 * ===================================================================== */

/* ---------------------------------------------------------------------
 *  Roles y permisos
 *  La interfaz usa esta tabla para mostrar u ocultar opciones.
 *  Las MISMAS reglas están en firestore.rules: ocultar un botón no basta.
 * ------------------------------------------------------------------- */
const ROLES = {
  admin: "Administrador",
  recepcionista: "Recepcionista",
  entrenador: "Entrenador",
  pendiente: "Pendiente de aprobación"
};

const PERMISOS = {
  "inicio":                ["admin", "recepcionista", "entrenador"],
  "miembros.ver":          ["admin", "recepcionista", "entrenador"],
  "miembros.editar":       ["admin", "recepcionista"],
  "miembros.eliminar":     ["admin"],
  "entrenadores.ver":      ["admin"],
  "entrenadores.editar":   ["admin"],
  "planes.ver":            ["admin", "recepcionista"],
  "planes.editar":         ["admin"],
  "membresias.ver":        ["admin", "recepcionista"],
  "membresias.crear":      ["admin", "recepcionista"],
  "membresias.anular":     ["admin"],
  "pagos.ver":             ["admin", "recepcionista"],
  "pagos.crear":           ["admin", "recepcionista"],
  "pagos.eliminar":        ["admin"],
  "asistencias.ver":       ["admin", "recepcionista"],
  "asistencias.crear":     ["admin", "recepcionista"],
  "asistencias.eliminar":  ["admin"],
  "rutinas.ver":           ["admin", "entrenador"],
  "rutinas.editar":        ["admin", "entrenador"],
  "progreso.ver":          ["admin", "entrenador"],
  "progreso.crear":        ["admin", "entrenador"],
  "reportes.ver":          ["admin", "recepcionista"],
  "usuarios.ver":          ["admin"]
};

function puede(perfil, accion) {
  return !!perfil && perfil.activo !== false && (PERMISOS[accion] || []).includes(perfil.rol);
}

/* ---------------------------------------------------------------------
 *  Sesión
 * ------------------------------------------------------------------- */

async function obtenerPerfil(uid) {
  const snap = await getDoc(doc(db, "usuarios", uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

function iniciarSesion(correo, clave) {
  return signInWithEmailAndPassword(auth, correo, clave);
}

async function cerrarSesion() {
  history.replaceState(null, "", location.pathname);   // quita el #modulo de la dirección
  await signOut(auth);                                // la pantalla de acceso aparece sola (sección 7)
}

function recuperarClave(correo) {
  return sendPasswordResetEmail(auth, correo);
}

/**
 * Registro público. La cuenta queda con rol "pendiente" hasta que un
 * administrador le asigne un rol (las reglas impiden asignarse otro rol).
 * La contraseña la guarda Firebase Authentication, nunca Firestore.
 */
async function registrarse(nombre, correo, clave) {
  const cred = await createUserWithEmailAndPassword(auth, correo, clave);
  await setDoc(doc(db, "usuarios", cred.user.uid), {
    nombre,
    correo: cred.user.email,   // mismo valor que el token (las reglas lo comparan)
    rol: "pendiente",
    activo: true,
    creadoEn: serverTimestamp()
  });
  await signOut(auth);
}

/**
 * El administrador crea cuentas del personal sin cerrar su propia sesión:
 * se usa una segunda instancia de Firebase solo para crear el usuario.
 */
async function crearCuentaPersonal({ nombre, correo, clave, rol, entrenadorId = "" }) {
  const secundaria = initializeApp(firebaseConfig, "crear-usuario-" + Date.now());
  try {
    const authSecundaria = getAuth(secundaria);
    const cred = await createUserWithEmailAndPassword(authSecundaria, correo, clave);
    await signOut(authSecundaria);
    // El documento del perfil lo escribe el administrador (sesión principal).
    await setDoc(doc(db, "usuarios", cred.user.uid), {
      nombre, correo, rol, entrenadorId: rol === "entrenador" ? entrenadorId : "",
      activo: true, creadoEn: serverTimestamp()
    });
    return cred.user.uid;
  } finally {
    await deleteApp(secundaria);
  }
}


/* =====================================================================
 *  4. CONSULTAS COMPARTIDAS A FIRESTORE
 * ===================================================================== */

const aLista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function listar(nombreColeccion, ...filtros) {
  const ref = collection(db, nombreColeccion);
  const snap = await getDocs(filtros.length ? query(ref, ...filtros) : ref);
  return aLista(snap);
}

/**
 * Miembros visibles para el usuario. El entrenador solo puede leer los
 * miembros asignados a él (la consulta debe coincidir con la regla).
 */
function listarMiembros(perfil) {
  if (perfil.rol === "entrenador") {
    if (!perfil.entrenadorId) return Promise.resolve([]);   // sin vincular: no ve miembros
    return listar("miembros", where("entrenadorId", "==", perfil.entrenadorId));
  }
  return listar("miembros");
}

const listarPlanes = () => listar("planes");
const listarEntrenadores = () => listar("entrenadores");
const listarMembresias = () => listar("membresias");
const listarMembresiasDe = (miembroId) => listar("membresias", where("miembroId", "==", miembroId));

/** Pagos entre dos fechas (AAAA-MM-DD, inclusive). */
function listarPagos(desde, hasta) {
  const filtros = [];
  if (desde) filtros.push(where("fecha", ">=", desde));
  if (hasta) filtros.push(where("fecha", "<=", hasta));
  return listar("pagos", ...filtros);
}

const listarPagosDe = (miembroId) => listar("pagos", where("miembroId", "==", miembroId));

function nombreCompleto(m) {
  return [m.nombres, m.apellidos].filter(Boolean).join(" ");
}

/* =====================================================================
 *  5. MÓDULOS
 * ===================================================================== */

const Planes = (() => {
  // =====================================================================
  //  planes.js — RF-04 Gestión de planes de membresía
  //  Colección: planes/{id}. Crear/editar/eliminar: administrador.
  //  Consultar: administrador y recepcionista.
  // =====================================================================

  let planes = [];

  function textoDuracion(p) {
    const n = Number(p.duracion);
    return p.unidad === "meses" ? `${n} ${n === 1 ? "mes" : "meses"}` : `${n} ${n === 1 ? "día" : "días"}`;
  }

  async function render(contenedor, { perfil }) {
    const editar = puede(perfil, "planes.editar");
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Planes de membresía</h2>
          ${editar ? `<button class="btn btn-primario" id="btnNuevo">+ Nuevo plan</button>` : ""}
        </div>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Nombre</th><th>Duración</th><th class="numero">Precio</th><th>Descripción / beneficios</th><th>Estado</th>${editar ? "<th>Acciones</th>" : ""}</tr></thead>
            <tbody id="cuerpo"><tr><td colspan="6">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    contenedor.querySelector("#btnNuevo")?.addEventListener("click", () => formulario(null, contenedor, perfil));
    contenedor.querySelector("#cuerpo").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-accion]");
      if (!b) return;
      const plan = planes.find((p) => p.id === b.dataset.id);
      if (b.dataset.accion === "editar") formulario(plan, contenedor, perfil);
      if (b.dataset.accion === "eliminar") eliminar(plan, contenedor, perfil);
    });
    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    const editar = puede(perfil, "planes.editar");
    try {
      planes = (await listarPlanes()).sort((a, b) => Number(a.precio) - Number(b.precio));
      contenedor.querySelector("#cuerpo").innerHTML = planes.length === 0
        ? filaVacia(6, "Aún no hay planes creados.")
        : planes.map((p) => `<tr class="${p.activo === false ? "fila-inactiva" : ""}">
            ${td("Nombre", `<strong>${esc(p.nombre)}</strong>`)}
            ${td("Duración", esc(textoDuracion(p)))}
            ${td("Precio", esc(moneda(p.precio)), "numero")}
            ${td("Descripción", esc(p.descripcion))}
            ${td("Estado", p.activo === false ? '<span class="chip chip-inactivo">No disponible</span>' : '<span class="chip chip-activo">Disponible</span>')}
            ${editar ? td("Acciones", `<div class="acciones-celda">
              <button class="btn btn-chico" data-accion="editar" data-id="${esc(p.id)}">Editar</button>
              <button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(p.id)}">Eliminar</button></div>`) : ""}
          </tr>`).join("");
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function formulario(plan, contenedor, perfil) {
    abrirFormulario({
      titulo: plan ? `Editar plan «${plan.nombre}»` : "Nuevo plan",
      valores: plan || { unidad: "meses", activo: true },
      campos: [
        { name: "nombre", label: "Nombre del plan", required: true, maxlength: 60, full: true },
        { name: "duracion", label: "Duración", type: "number", required: true, min: 1, max: 730, step: 1, help: "Número entero mayor que cero." },
        { name: "unidad", label: "Unidad", type: "select", required: true, placeholderOpcion: false,
          options: [{ value: "dias", label: "Días" }, { value: "meses", label: "Meses" }] },
        { name: "precio", label: "Precio (COP)", type: "number", required: true, min: 0, step: 1, help: "No se aceptan valores negativos." },
        { name: "activo", label: "Disponible para asignar", type: "checkbox" },
        { name: "descripcion", label: "Descripción / beneficios", type: "textarea", required: true, maxlength: 500, full: true }
      ],
      // Validación propia (además de min/max del formulario)
      validar: (d) => {
        if (!Number.isInteger(d.duracion) || d.duracion <= 0) return "La duración debe ser un número entero mayor que cero.";
        if (d.unidad === "dias" && d.duracion > 730) return "La duración máxima es 730 días.";
        if (d.unidad === "meses" && d.duracion > 24) return "La duración máxima es 24 meses.";
        if (d.precio === null || Number.isNaN(d.precio) || d.precio < 0) return "El precio no puede ser negativo.";
        return null;
      },
      onGuardar: async (d) => {
        const datos = { nombre: d.nombre, duracion: d.duracion, unidad: d.unidad, precio: d.precio,
                        descripcion: d.descripcion, activo: d.activo, actualizadoEn: serverTimestamp() };
        if (plan) {
          await updateDoc(doc(db, "planes", plan.id), datos);
          aviso("Plan actualizado. Las membresías ya asignadas conservan sus fechas.");
        } else {
          await addDoc(collection(db, "planes"), { ...datos, creadoEn: serverTimestamp() });
          aviso("Plan creado.");
        }
        await cargar(contenedor, perfil);
      }
    });
  }

  async function eliminar(plan, contenedor, perfil) {
    try {
      const usos = await listar("membresias", where("planId", "==", plan.id));
      const texto = usos.length
        ? `El plan «${plan.nombre}» está en ${usos.length} membresía(s). Esas membresías conservarán el nombre y las fechas, pero el plan dejará de existir. ¿Eliminarlo de todas formas? (También puedes marcarlo como no disponible).`
        : `¿Eliminar el plan «${plan.nombre}»?`;
      if (!(await confirmar(texto, { titulo: "Eliminar plan", textoSi: "Eliminar", peligro: true }))) return;
      await deleteDoc(doc(db, "planes", plan.id));
      aviso("Plan eliminado.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  return { textoDuracion, render };
})();
const { textoDuracion } = Planes;

const Membresias = (() => {
  // =====================================================================
  //  membresias.js — RF-05 Asignación de membresías y RF-09 Alertas
  //  Colección: membresias/{id}
  //    miembroId, miembroNombre, planId, planNombre, duracion, unidad,
  //    precio, fechaInicio, fechaFin (AAAA-MM-DD), anulada, creadoPor
  // =====================================================================

  let datos = { membresias: [], miembros: [], planes: [] };

  /* -------------------------------------------------------------------
   *  RF-09: alertas. Se usa la membresía actual de cada miembro
   *  (si renovó, la anterior vencida ya no genera alerta).
   * ----------------------------------------------------------------- */
  function calcularAlertas(membresias, miembros, hoy = hoyISO()) {
    const activos = new Map(miembros.filter((m) => m.activo !== false).map((m) => [m.id, m]));
    const vencidas = [], porVencer = [];
    for (const [miembroId, mem] of membresiaActualPorMiembro(membresias, hoy)) {
      const miembro = activos.get(miembroId);
      if (!miembro) continue;
      const estado = estadoMembresia(mem, hoy);
      const fila = { miembro, mem, estado, dias: diasEntre(hoy, mem.fechaFin) };
      if (estado === "vencida") vencidas.push(fila);
      if (estado === "porVencer") porVencer.push(fila);
    }
    vencidas.sort((a, b) => b.mem.fechaFin.localeCompare(a.mem.fechaFin));
    porVencer.sort((a, b) => a.mem.fechaFin.localeCompare(b.mem.fechaFin));
    return { vencidas, porVencer };
  }

  function tablaAlertas(filas, vacio) {
    return `<div class="tabla-contenedor"><table class="tabla-responsive">
      <thead><tr><th>Miembro</th><th>Documento</th><th>Plan</th><th>Vence</th><th>Estado</th></tr></thead>
      <tbody>${filas.length === 0 ? filaVacia(5, vacio) : filas.map(({ miembro, mem, estado, dias }) => `<tr>
        ${td("Miembro", `<strong>${esc(nombreCompleto(miembro))}</strong><br><small>${esc(miembro.telefono || "")}</small>`)}
        ${td("Documento", esc(miembro.documento))}
        ${td("Plan", esc(mem.planNombre))}
        ${td("Vence", `${esc(formatoFecha(mem.fechaFin))}<br><small>${dias < 0 ? `hace ${-dias} día(s)` : dias === 0 ? "hoy" : `en ${dias} día(s)`}</small>`)}
        ${td("Estado", chipEstado(estado))}
      </tr>`).join("")}</tbody></table></div>`;
  }

  async function render(contenedor, { perfil }) {
    const crear = puede(perfil, "membresias.crear");
    contenedor.innerHTML = `
      <section class="tarjeta" id="alertas">
        <h2>Alertas de vencimiento</h2>
        ${htmlCargando()}
      </section>

      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Membresías asignadas</h2>
          ${crear ? `<button class="btn btn-primario" id="btnAsignar">+ Asignar membresía</button>` : ""}
        </div>
        <div class="barra-herramientas">
          <div class="campo campo-buscar">
            <label for="buscar">Buscar miembro o plan</label>
            <input type="search" id="buscar" autocomplete="off">
          </div>
          <div class="campo">
            <label for="filtroEstado">Estado</label>
            <select id="filtroEstado">
              <option value="">Todos</option>
              ${["vigente", "porVencer", "vencida", "programada", "anulada"].map((k) => `<option value="${k}">${ETIQUETA_ESTADO[k]}</option>`).join("")}
            </select>
          </div>
        </div>
        <p class="contador" id="contador"></p>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Miembro</th><th>Plan</th><th>Inicio</th><th>Vencimiento</th><th class="numero">Valor</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="7">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    contenedor.querySelector("#btnAsignar")?.addEventListener("click", () => formularioAsignar(contenedor, perfil));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintar(contenedor, perfil));
    contenedor.querySelector("#filtroEstado").addEventListener("change", () => pintar(contenedor, perfil));
    contenedor.querySelector("#cuerpo").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-accion]");
      if (!b) return;
      const mem = datos.membresias.find((x) => x.id === b.dataset.id);
      if (b.dataset.accion === "anular") anular(mem, contenedor, perfil);
    });

    // Desde otro módulo se puede abrir directamente: #membresias/asignar
    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    try {
      const [membresias, miembros, planes] = await Promise.all([listarMembresias(), listarMiembros(perfil), listarPlanes()]);
      datos = { membresias, miembros, planes };
      pintarAlertas(contenedor);
      pintar(contenedor, perfil);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="7" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
      contenedor.querySelector("#alertas").innerHTML = `<h2>Alertas de vencimiento</h2><p class="texto-error">${esc(mensajeError(err))}</p>`;
    }
  }

  function pintarAlertas(contenedor) {
    const { vencidas, porVencer } = calcularAlertas(datos.membresias, datos.miembros);
    contenedor.querySelector("#alertas").innerHTML = `
      <h2>Alertas de vencimiento</h2>
      <div class="rejilla-2">
        <div>
          <h3 class="subtitulo">⚠️ Próximas a vencer (${DIAS_ALERTA} días) · ${porVencer.length}</h3>
          ${tablaAlertas(porVencer, "Ninguna membresía vence en los próximos 7 días.")}
        </div>
        <div>
          <h3 class="subtitulo">⛔ Vencidas · ${vencidas.length}</h3>
          ${tablaAlertas(vencidas, "No hay membresías vencidas.")}
        </div>
      </div>`;
  }

  function pintar(contenedor, perfil) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const filtroEstado = contenedor.querySelector("#filtroEstado").value;
    const anularPermitido = puede(perfil, "membresias.anular");
    const miembros = new Map(datos.miembros.map((m) => [m.id, m]));

    const filas = datos.membresias
      .map((m) => ({ ...m, estado: estadoMembresia(m), nombre: miembros.get(m.miembroId) ? nombreCompleto(miembros.get(m.miembroId)) : m.miembroNombre }))
      .filter((m) => (!t || normalizar(m.nombre).includes(t) || normalizar(m.miembroId).includes(t) || normalizar(m.planNombre).includes(t))
                  && (!filtroEstado || m.estado === filtroEstado))
      .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio));

    contenedor.querySelector("#contador").textContent = `${filas.length} de ${datos.membresias.length} membresías`;
    contenedor.querySelector("#cuerpo").innerHTML = filas.length === 0
      ? filaVacia(7, datos.membresias.length ? "Sin coincidencias." : "Aún no se han asignado membresías.")
      : filas.map((m) => `<tr class="${m.anulada ? "fila-inactiva" : ""}">
          ${td("Miembro", `<strong>${esc(m.nombre)}</strong><br><small>${esc(m.miembroId)}</small>`)}
          ${td("Plan", `${esc(m.planNombre)}<br><small>${esc(textoDuracion(m))}</small>`)}
          ${td("Inicio", esc(formatoFecha(m.fechaInicio)))}
          ${td("Vencimiento", esc(formatoFecha(m.fechaFin)))}
          ${td("Valor", esc(moneda(m.precio)), "numero")}
          ${td("Estado", chipEstado(m.estado))}
          ${td("Acciones", anularPermitido && !m.anulada
            ? `<button class="btn btn-chico" data-accion="anular" data-id="${esc(m.id)}">Anular</button>` : "—")}
        </tr>`).join("");
  }

  /* ------------------------------ Asignar ------------------------------ */
  async function formularioAsignar(contenedor, perfil, miembroPreseleccionado = "") {
    if (!datos.planes.length || !datos.miembros.length) {
      const [miembros, planes, membresias] = await Promise.all([listarMiembros(perfil), listarPlanes(), listarMembresias()]);
      datos = { membresias, miembros, planes };
    }
    const planesActivos = datos.planes.filter((p) => p.activo !== false);
    const miembrosActivos = datos.miembros.filter((m) => m.activo !== false)
      .sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"));
    if (!planesActivos.length) return aviso("Primero crea al menos un plan disponible.", "aviso");
    if (!miembrosActivos.length) return aviso("Primero registra al menos un miembro activo.", "aviso");

    const actual = membresiaActualPorMiembro(datos.membresias);

    abrirFormulario({
      titulo: "Asignar membresía",
      ancho: "620px",
      valores: { miembroId: miembroPreseleccionado, fechaInicio: hoyISO(), metodo: "Efectivo" },
      campos: [
        { name: "miembroId", label: "Miembro", type: "select", required: true, full: true,
          options: miembrosActivos.map((m) => ({ value: m.id, label: `${nombreCompleto(m)} — ${m.documento}` })) },
        { name: "planId", label: "Plan", type: "select", required: true, full: true,
          options: planesActivos.map((p) => ({ value: p.id, label: `${p.nombre} · ${textoDuracion(p)} · ${moneda(p.precio)}` })) },
        { name: "fechaInicio", label: "Fecha de inicio", type: "date", required: true },
        { name: "fechaFin", label: "Fecha de vencimiento (calculada)", type: "date", disabled: true },
        { name: "registrarPago", label: "Registrar el pago de esta membresía ahora", type: "checkbox", full: true },
        { name: "metodo", label: "Método de pago", type: "select", placeholderOpcion: false,
          options: ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "Nequi / Daviplata"].map((x) => ({ value: x, label: x })) }
      ],
      extraHTML: `<p class="mensaje mensaje-info" id="infoMembresia">Selecciona el miembro y el plan.</p>`,
      alAbrir: (form) => {
        const info = form.querySelector("#infoMembresia");
        const recalcular = () => {
          const plan = datos.planes.find((p) => p.id === form.elements.planId.value);
          const inicio = form.elements.fechaInicio.value;
          const miembro = form.elements.miembroId.value;
          const vigente = actual.get(miembro);
          let texto = "";
          if (vigente && ["vigente", "porVencer", "programada"].includes(estadoMembresia(vigente))) {
            texto += `Tiene una membresía ${ETIQUETA_ESTADO[estadoMembresia(vigente)].toLowerCase()} hasta el ${formatoFecha(vigente.fechaFin)}. `;
            if (form.dataset.sugerido !== miembro) {           // propone iniciar al día siguiente
              form.elements.fechaInicio.value = sumarDias(vigente.fechaFin, 1);
              form.dataset.sugerido = miembro;
              return recalcular();
            }
          }
          if (plan && esFechaValida(inicio)) {
            const fin = calcularFechaFin(inicio, plan.duracion, plan.unidad);
            form.elements.fechaFin.value = fin;
            texto += `${textoDuracion(plan)} desde el ${formatoFecha(inicio)}: vigente hasta el ${formatoFecha(fin)} (inclusive). Estado: ${ETIQUETA_ESTADO[estadoMembresia({ fechaInicio: inicio, fechaFin: fin })]}.`;
          } else {
            form.elements.fechaFin.value = "";
          }
          info.textContent = texto || "Selecciona el miembro y el plan.";
        };
        form.addEventListener("change", recalcular);
        form.addEventListener("input", recalcular);
        recalcular();
      },
      validar: (d) => {
        if (!esFechaValida(d.fechaInicio)) return "La fecha de inicio no es válida.";
        if (diasEntre(d.fechaInicio, hoyISO()) > 31) return "La fecha de inicio no puede ser de hace más de un mes.";
        // No se permiten dos membresías que se crucen para el mismo miembro.
        const plan = datos.planes.find((p) => p.id === d.planId);
        const fin = calcularFechaFin(d.fechaInicio, plan.duracion, plan.unidad);
        const cruce = datos.membresias.find((m) => m.miembroId === d.miembroId && !m.anulada
          && m.fechaInicio <= fin && m.fechaFin >= d.fechaInicio);
        if (cruce) return `Se cruza con la membresía «${cruce.planNombre}» (${formatoFecha(cruce.fechaInicio)} – ${formatoFecha(cruce.fechaFin)}). Elige una fecha de inicio posterior al ${formatoFecha(cruce.fechaFin)}.`;
        return null;
      },
      onGuardar: async (d) => {
        const plan = datos.planes.find((p) => p.id === d.planId);
        const miembro = datos.miembros.find((m) => m.id === d.miembroId);
        const fechaFin = calcularFechaFin(d.fechaInicio, plan.duracion, plan.unidad);
        const membresia = {
          miembroId: miembro.id, miembroNombre: nombreCompleto(miembro),
          planId: plan.id, planNombre: plan.nombre, duracion: plan.duracion, unidad: plan.unidad, precio: Number(plan.precio),
          fechaInicio: d.fechaInicio, fechaFin, anulada: false, creadoPor: perfil.id, creadoEn: serverTimestamp()
        };
        if (d.registrarPago && Number(plan.precio) > 0) {
          // Membresía y pago se guardan juntos: o se guardan ambos o ninguno.
          await runTransaction(db, async (tx) => {
            const refMem = doc(collection(db, "membresias"));
            const refPago = doc(collection(db, "pagos"));
            tx.set(refMem, membresia);
            tx.set(refPago, {
              miembroId: miembro.id, miembroNombre: nombreCompleto(miembro), membresiaId: refMem.id,
              valor: Number(plan.precio), fecha: hoyISO(), hora: horaActual(), metodo: d.metodo,
              concepto: `Membresía ${plan.nombre}`, registradoPor: perfil.id, creadoEn: serverTimestamp()
            });
          });
          aviso("Membresía asignada y pago registrado.");
        } else {
          await addDoc(collection(db, "membresias"), membresia);
          aviso(`Membresía asignada: vigente hasta el ${formatoFecha(fechaFin)}.`);
        }
        if (contenedor.querySelector("#cuerpo")) await cargar(contenedor, perfil);
      }
    });
  }

  async function anular(mem, contenedor, perfil) {
    const ok = await confirmar(`¿Anular la membresía «${mem.planNombre}» de ${mem.miembroNombre}? Dejará de permitir el ingreso. Los pagos asociados no se borran.`,
      { titulo: "Anular membresía", textoSi: "Anular", peligro: true });
    if (!ok) return;
    try {
      await updateDoc(doc(db, "membresias", mem.id), { anulada: true, anuladaPor: perfil.id, anuladaEn: serverTimestamp() });
      aviso("Membresía anulada.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  return { calcularAlertas, tablaAlertas, render, formularioAsignar };
})();
const { calcularAlertas, tablaAlertas, formularioAsignar } = Membresias;

const Pagos = (() => {
  // =====================================================================
  //  pagos.js — RF-06 Registro de pagos (operaciones demostrativas)
  //  Colección: pagos/{id}
  //    miembroId, miembroNombre, membresiaId (opcional), valor, fecha,
  //    hora, metodo, concepto, registradoPor
  // =====================================================================

  const METODOS = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "Nequi / Daviplata"];
  let datos = { pagos: [], miembros: [], membresias: [] };

  async function render(contenedor, { perfil }) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Historial de pagos</h2>
          ${puede(perfil, "pagos.crear") ? `<button class="btn btn-primario" id="btnNuevo">+ Registrar pago</button>` : ""}
        </div>
        <form class="barra-herramientas" id="filtros">
          <div class="campo campo-buscar">
            <label for="buscar">Miembro (nombre o documento)</label>
            <input type="search" id="buscar" autocomplete="off">
          </div>
          <div class="campo"><label for="desde">Desde</label><input type="date" id="desde" value="${primerDiaMes()}"></div>
          <div class="campo"><label for="hasta">Hasta</label><input type="date" id="hasta" value="${ultimoDiaMes()}"></div>
          <button type="submit" class="btn">Consultar</button>
        </form>
        <p class="contador" id="contador"></p>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Fecha</th><th>Miembro</th><th>Concepto</th><th>Método</th><th class="numero">Valor</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="6">${htmlCargando()}</td></tr></tbody>
            <tfoot id="pie"></tfoot>
          </table>
        </div>
      </section>`;

    contenedor.querySelector("#btnNuevo")?.addEventListener("click", () => formularioPago(perfil, () => cargar(contenedor, perfil)));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintar(contenedor, perfil));
    contenedor.querySelector("#filtros").addEventListener("submit", (e) => { e.preventDefault(); cargar(contenedor, perfil); });
    contenedor.querySelector("#cuerpo").addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-accion='eliminar']");
      if (!b) return;
      const p = datos.pagos.find((x) => x.id === b.dataset.id);
      if (!(await confirmar(`¿Eliminar el pago de ${moneda(p.valor)} de ${p.miembroNombre} (${formatoFecha(p.fecha)})?`,
        { titulo: "Eliminar pago", textoSi: "Eliminar", peligro: true }))) return;
      try {
        await deleteDoc(doc(db, "pagos", p.id));
        aviso("Pago eliminado.");
        await cargar(contenedor, perfil);
      } catch (err) { aviso(mensajeError(err), "error"); }
    });
    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    const desde = contenedor.querySelector("#desde").value;
    const hasta = contenedor.querySelector("#hasta").value;
    if (desde && hasta && desde > hasta) {
      aviso("La fecha inicial no puede ser mayor que la final.", "aviso");
      return;
    }
    contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6">${htmlCargando()}</td></tr>`;
    try {
      const [pagos, miembros] = await Promise.all([listarPagos(desde, hasta), listarMiembros(perfil)]);
      datos.pagos = pagos.sort((a, b) => (b.fecha + (b.hora || "")).localeCompare(a.fecha + (a.hora || "")));
      datos.miembros = miembros;
      pintar(contenedor, perfil);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintar(contenedor, perfil) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const eliminar = puede(perfil, "pagos.eliminar");
    const filas = datos.pagos.filter((p) => !t || normalizar(p.miembroNombre).includes(t) || normalizar(p.miembroId).includes(t));
    const total = filas.reduce((s, p) => s + Number(p.valor), 0);
    contenedor.querySelector("#contador").textContent = `${filas.length} pago(s) en el periodo`;
    contenedor.querySelector("#cuerpo").innerHTML = filas.length === 0
      ? filaVacia(6, "No hay pagos con esos criterios.")
      : filas.map((p) => `<tr>
          ${td("Fecha", `${esc(formatoFecha(p.fecha))}<br><small>${esc((p.hora || "").slice(0, 5))}</small>`)}
          ${td("Miembro", `<strong>${esc(p.miembroNombre)}</strong><br><small>${esc(p.miembroId)}</small>`)}
          ${td("Concepto", `${esc(p.concepto)}${p.membresiaId ? '<br><small>Asociado a membresía</small>' : ""}`)}
          ${td("Método", esc(p.metodo))}
          ${td("Valor", `<strong>${esc(moneda(p.valor))}</strong>`, "numero")}
          ${td("Acciones", eliminar ? `<button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(p.id)}">Eliminar</button>` : "—")}
        </tr>`).join("");
    contenedor.querySelector("#pie").innerHTML = filas.length
      ? `<tr><td colspan="4" data-label="">Total</td><td class="numero" data-label="Total">${esc(moneda(total))}</td><td></td></tr>` : "";
  }

  /** Formulario para registrar un pago. Se reutiliza desde otros módulos. */
  async function formularioPago(perfil, alGuardar) {
    let miembros, membresias;
    try {
      [miembros, membresias] = await Promise.all([listarMiembros(perfil), listarMembresias()]);
    } catch (err) {
      return aviso(mensajeError(err), "error");
    }
    miembros = miembros.filter((m) => m.activo !== false).sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"));
    if (!miembros.length) return aviso("Primero registra un miembro.", "aviso");

    abrirFormulario({
      titulo: "Registrar pago",
      valores: { fecha: hoyISO(), metodo: "Efectivo" },
      campos: [
        { name: "miembroId", label: "Miembro", type: "select", required: true, full: true,
          options: miembros.map((m) => ({ value: m.id, label: `${nombreCompleto(m)} — ${m.documento}` })) },
        { name: "membresiaId", label: "Membresía asociada (opcional)", type: "select", full: true, options: [], placeholderOpcion: "Ninguna (otro concepto)" },
        { name: "valor", label: "Valor (COP)", type: "number", required: true, min: 1, step: 1, help: "Debe ser mayor que cero." },
        { name: "fecha", label: "Fecha del pago", type: "date", required: true, max: hoyISO() },
        { name: "metodo", label: "Método de pago", type: "select", required: true, placeholderOpcion: false, options: METODOS.map((x) => ({ value: x, label: x })) },
        { name: "concepto", label: "Concepto", required: true, maxlength: 120, placeholder: "Ej.: Mensualidad, inscripción, clase personalizada" }
      ],
      alAbrir: (form) => {
        // Al elegir el miembro se cargan sus membresías; al elegir una, se sugieren valor y concepto.
        const llenarMembresias = () => {
          const propias = membresias.filter((m) => m.miembroId === form.elements.miembroId.value && !m.anulada)
            .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio));
          form.elements.membresiaId.innerHTML = `<option value="">Ninguna (otro concepto)</option>` +
            propias.map((m) => `<option value="${esc(m.id)}">${esc(m.planNombre)} · ${esc(formatoFecha(m.fechaInicio))} a ${esc(formatoFecha(m.fechaFin))}</option>`).join("");
        };
        form.elements.miembroId.addEventListener("change", llenarMembresias);
        form.elements.membresiaId.addEventListener("change", () => {
          const m = membresias.find((x) => x.id === form.elements.membresiaId.value);
          if (m) {
            if (!form.elements.valor.value) form.elements.valor.value = m.precio;
            if (!form.elements.concepto.value) form.elements.concepto.value = `Membresía ${m.planNombre}`;
          }
        });
      },
      validar: (d) => {
        if (d.valor === null || Number.isNaN(d.valor) || d.valor <= 0) return "El valor debe ser mayor que cero.";
        if (!esFechaValida(d.fecha)) return "La fecha no es válida.";
        if (d.fecha > hoyISO()) return "La fecha del pago no puede ser futura.";
        if (diasEntre(d.fecha, hoyISO()) > 365) return "La fecha del pago no puede ser de hace más de un año.";
        return null;
      },
      onGuardar: async (d) => {
        const miembro = miembros.find((m) => m.id === d.miembroId);
        await addDoc(collection(db, "pagos"), {
          miembroId: miembro.id, miembroNombre: nombreCompleto(miembro), membresiaId: d.membresiaId || "",
          valor: d.valor, fecha: d.fecha, hora: d.fecha === hoyISO() ? horaActual() : "00:00:00",
          metodo: d.metodo, concepto: d.concepto, registradoPor: perfil.id, creadoEn: serverTimestamp()
        });
        aviso(`Pago de ${moneda(d.valor)} registrado.`);
        if (alGuardar) await alGuardar();
      }
    });
  }

  return { METODOS, render, formularioPago };
})();
const { METODOS, formularioPago } = Pagos;

const Miembros = (() => {
  // =====================================================================
  //  miembros.js — RF-02 Gestión de miembros y RF-08 Búsqueda y filtros
  //  Colección: miembros/{documento}
  //  El ID del documento es el número de documento: así Firestore impide
  //  que se repita (se verifica además con una transacción).
  // =====================================================================

  let estado = { miembros: [], actual: new Map(), entrenadores: [], filtros: { texto: "", membresia: "", activo: "activos" } };

  async function render(contenedor, { perfil }) {
    const editar = puede(perfil, "miembros.editar");
    const esEntrenador = perfil.rol === "entrenador";

    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>${esEntrenador ? "Mis miembros asignados" : "Miembros del gimnasio"}</h2>
          ${editar ? `<button class="btn btn-primario" id="btnNuevo">+ Nuevo miembro</button>` : ""}
        </div>

        <form class="barra-herramientas" id="filtros" role="search">
          <div class="campo campo-buscar">
            <label for="buscar">Buscar por nombre o documento</label>
            <input type="search" id="buscar" placeholder="Ej.: Laura o 1020304050" autocomplete="off">
          </div>
          ${esEntrenador ? "" : `
          <div class="campo">
            <label for="filtroMembresia">Estado de membresía</label>
            <select id="filtroMembresia">
              <option value="">Todos</option>
              ${["vigente", "porVencer", "vencida", "programada", "sin"].map((k) => `<option value="${k}">${ETIQUETA_ESTADO[k]}</option>`).join("")}
            </select>
          </div>`}
          <div class="campo">
            <label for="filtroActivo">Estado del miembro</label>
            <select id="filtroActivo">
              <option value="activos">Activos</option>
              <option value="inactivos">Inactivos</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <button type="button" class="btn" id="btnLimpiar">Limpiar filtros</button>
        </form>

        <p class="contador" id="contador"></p>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr>
              <th>Documento</th><th>Nombre</th><th>Teléfono</th><th>Correo</th><th>Registro</th>
              ${esEntrenador ? "" : "<th>Entrenador</th><th>Membresía</th>"}
              <th>Estado</th><th>Acciones</th>
            </tr></thead>
            <tbody id="cuerpo"><tr><td colspan="9">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    const $ = (s) => contenedor.querySelector(s);
    estado.filtros = { texto: "", membresia: "", activo: "activos" };

    // Los resultados se actualizan mientras se escribe o se cambia un filtro.
    $("#buscar").addEventListener("input", (e) => { estado.filtros.texto = e.target.value; pintar(contenedor, perfil); });
    $("#filtroMembresia")?.addEventListener("change", (e) => { estado.filtros.membresia = e.target.value; pintar(contenedor, perfil); });
    $("#filtroActivo").addEventListener("change", (e) => { estado.filtros.activo = e.target.value; pintar(contenedor, perfil); });
    $("#filtros").addEventListener("submit", (e) => e.preventDefault());
    $("#btnLimpiar").addEventListener("click", () => {
      $("#filtros").reset();
      estado.filtros = { texto: "", membresia: "", activo: "activos" };
      pintar(contenedor, perfil);
    });
    $("#btnNuevo")?.addEventListener("click", () => formulario(null, contenedor, perfil));

    $("#cuerpo").addEventListener("click", async (e) => {
      const boton = e.target.closest("button[data-accion]");
      if (!boton) return;
      const m = estado.miembros.find((x) => x.id === boton.dataset.id);
      if (!m) return;
      const accion = boton.dataset.accion;
      if (accion === "ver") verDetalle(m, perfil);
      if (accion === "editar") formulario(m, contenedor, perfil);
      if (accion === "estado") cambiarEstado(m, contenedor, perfil);
      if (accion === "eliminar") eliminar(m, contenedor, perfil);
    });

    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    try {
      const esEntrenador = perfil.rol === "entrenador";
      const [miembros, membresias, entrenadores] = await Promise.all([
        listarMiembros(perfil),
        esEntrenador ? [] : listarMembresias(),
        esEntrenador ? [] : listarEntrenadores()
      ]);
      estado.miembros = miembros.sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"));
      estado.actual = membresiaActualPorMiembro(membresias);
      estado.entrenadores = entrenadores;
      pintar(contenedor, perfil);
    } catch (err) {
      console.error(err);
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="9" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  /** Aplica búsqueda y filtros y dibuja la tabla. */
  function pintar(contenedor, perfil) {
    const { texto, membresia, activo } = estado.filtros;
    const t = normalizar(texto);
    const esEntrenador = perfil.rol === "entrenador";
    const editar = puede(perfil, "miembros.editar");
    const eliminarPermitido = puede(perfil, "miembros.eliminar");
    const nombreEntrenador = (id) => estado.entrenadores.find((e) => e.id === id)?.nombre || "—";

    const filtrados = estado.miembros.filter((m) => {
      if (t && !normalizar(nombreCompleto(m)).includes(t) && !normalizar(m.documento).includes(t)) return false;
      if (activo === "activos" && m.activo === false) return false;
      if (activo === "inactivos" && m.activo !== false) return false;
      if (membresia && estadoMembresia(estado.actual.get(m.id)) !== membresia) return false;
      return true;
    });

    contenedor.querySelector("#contador").textContent =
      `${filtrados.length} de ${estado.miembros.length} miembro${estado.miembros.length === 1 ? "" : "s"}`;

    const columnas = esEntrenador ? 7 : 9;
    contenedor.querySelector("#cuerpo").innerHTML = filtrados.length === 0
      ? filaVacia(columnas, estado.miembros.length ? "Ningún miembro coincide con la búsqueda." : "Aún no hay miembros registrados.")
      : filtrados.map((m) => {
          const mem = estado.actual.get(m.id);
          const est = estadoMembresia(mem);
          return `<tr class="${m.activo === false ? "fila-inactiva" : ""}">
            ${td("Documento", esc(m.documento))}
            ${td("Nombre", `<strong>${esc(nombreCompleto(m))}</strong>`)}
            ${td("Teléfono", esc(m.telefono))}
            ${td("Correo", esc(m.correo))}
            ${td("Registro", esc(formatoFecha(m.fechaRegistro)))}
            ${esEntrenador ? "" : td("Entrenador", esc(m.entrenadorId ? nombreEntrenador(m.entrenadorId) : "—"))}
            ${esEntrenador ? "" : td("Membresía", `${chipEstado(est)}${mem ? `<br><small>vence ${esc(formatoFecha(mem.fechaFin))}</small>` : ""}`)}
            ${td("Estado", m.activo === false ? '<span class="chip chip-inactivo">Inactivo</span>' : '<span class="chip chip-activo">Activo</span>')}
            ${td("Acciones", `<div class="acciones-celda">
              <button class="btn btn-chico" data-accion="ver" data-id="${esc(m.id)}">Ver</button>
              ${editar ? `<button class="btn btn-chico" data-accion="editar" data-id="${esc(m.id)}">Editar</button>
                <button class="btn btn-chico" data-accion="estado" data-id="${esc(m.id)}">${m.activo === false ? "Activar" : "Desactivar"}</button>` : ""}
              ${eliminarPermitido ? `<button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(m.id)}">Eliminar</button>` : ""}
            </div>`)}
          </tr>`;
        }).join("");
  }

  /* ---------------------------- Crear / editar ---------------------------- */
  function formulario(miembro, contenedor, perfil) {
    const nuevo = !miembro;
    const opcionesEntrenador = estado.entrenadores
      .filter((e) => e.estado === "activo" || e.id === miembro?.entrenadorId)
      .map((e) => ({ value: e.id, label: `${e.nombre} — ${e.especialidad}` }));

    abrirFormulario({
      titulo: nuevo ? "Nuevo miembro" : `Editar miembro ${miembro.documento}`,
      valores: miembro || { fechaRegistro: hoyISO() },
      campos: [
        { name: "documento", label: "Documento", required: true, pattern: "[0-9]{5,12}", maxlength: 12,
          help: nuevo ? "Solo números, sin puntos. No se puede repetir." : "El documento no se puede cambiar.", disabled: !nuevo },
        { name: "fechaRegistro", label: "Fecha de registro", type: "date", required: true, max: hoyISO() },
        { name: "nombres", label: "Nombres", required: true, maxlength: 60 },
        { name: "apellidos", label: "Apellidos", required: true, maxlength: 60 },
        { name: "telefono", label: "Teléfono", type: "tel", required: true, pattern: "[0-9]{7,10}", maxlength: 10, help: "7 a 10 dígitos." },
        { name: "correo", label: "Correo", type: "email", required: true, maxlength: 100 },
        { name: "fechaNacimiento", label: "Fecha de nacimiento", type: "date", max: hoyISO() },
        { name: "entrenadorId", label: "Entrenador asignado", type: "select", options: opcionesEntrenador, placeholderOpcion: "Sin entrenador" },
        { name: "observaciones", label: "Observaciones (salud, objetivos…)", type: "textarea", maxlength: 500, full: true }
      ],
      validar: (d) => {
        if (/\d/.test(d.nombres) || /\d/.test(d.apellidos)) return "Los nombres y apellidos no deben tener números.";
        return null;
      },
      onGuardar: async (d) => {
        const documento = nuevo ? d.documento : miembro.documento;
        const datos = {
          nombres: d.nombres, apellidos: d.apellidos, telefono: d.telefono, correo: d.correo.toLowerCase(),
          fechaRegistro: d.fechaRegistro, fechaNacimiento: d.fechaNacimiento || "", entrenadorId: d.entrenadorId || "",
          observaciones: d.observaciones || "", actualizadoEn: serverTimestamp()
        };
        if (nuevo) {
          const ref = doc(db, "miembros", documento);
          // Transacción: si el documento ya existe, no se crea.
          await runTransaction(db, async (tx) => {
            const existente = await tx.get(ref);
            if (existente.exists()) throw new Error(`Ya existe un miembro con el documento ${documento}.`);
            tx.set(ref, { ...datos, documento, activo: true, creadoEn: serverTimestamp() });
          });
          aviso("Miembro registrado.");
        } else {
          await updateDoc(doc(db, "miembros", documento), datos);
          aviso("Cambios guardados.");
        }
        await cargar(contenedor, perfil);
      }
    });
  }

  async function cambiarEstado(m, contenedor, perfil) {
    const activar = m.activo === false;
    const ok = await confirmar(
      activar ? `¿Activar de nuevo a ${nombreCompleto(m)}?` : `¿Desactivar a ${nombreCompleto(m)}? No podrá registrar asistencia hasta que se active.`,
      { titulo: activar ? "Activar miembro" : "Desactivar miembro", textoSi: activar ? "Activar" : "Desactivar" });
    if (!ok) return;
    try {
      await updateDoc(doc(db, "miembros", m.id), { activo: activar, actualizadoEn: serverTimestamp() });
      aviso(activar ? "Miembro activado." : "Miembro desactivado.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  async function eliminar(m, contenedor, perfil) {
    try {
      // Si tiene historial, se recomienda desactivar para no perder información.
      const [membresias, pagos] = await Promise.all([
        listar("membresias", where("miembroId", "==", m.id)),
        listar("pagos", where("miembroId", "==", m.id))
      ]);
      if (membresias.length || pagos.length) {
        aviso(`No se puede eliminar: ${nombreCompleto(m)} tiene ${membresias.length} membresía(s) y ${pagos.length} pago(s). Desactívalo en su lugar.`, "aviso");
        return;
      }
      const ok = await confirmar(`¿Eliminar definitivamente a ${nombreCompleto(m)} (${m.documento})? Esta acción no se puede deshacer.`,
        { titulo: "Eliminar miembro", textoSi: "Eliminar", peligro: true });
      if (!ok) return;
      await deleteDoc(doc(db, "miembros", m.id));
      aviso("Miembro eliminado.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  /* ---------------------------- Detalle ---------------------------- */
  async function verDetalle(m, perfil) {
    const verMembresias = puede(perfil, "membresias.ver");
    const verPagos = puede(perfil, "pagos.ver");
    const { modal } = abrirDetalle(nombreCompleto(m), `
      <dl>
        <dt>Documento</dt><dd>${esc(m.documento)}</dd>
        <dt>Teléfono</dt><dd>${esc(m.telefono)}</dd>
        <dt>Correo</dt><dd>${esc(m.correo)}</dd>
        <dt>Registro</dt><dd>${esc(formatoFecha(m.fechaRegistro))}</dd>
        <dt>Nacimiento</dt><dd>${esc(formatoFecha(m.fechaNacimiento))}</dd>
        <dt>Estado</dt><dd>${m.activo === false ? "Inactivo" : "Activo"}</dd>
        <dt>Observaciones</dt><dd>${esc(m.observaciones || "—")}</dd>
      </dl>
      <div id="historial">${verMembresias || verPagos ? htmlCargando("Cargando historial…") : ""}</div>`, { ancho: "680px" });

    if (!verMembresias && !verPagos) return;
    try {
      const [membresias, pagos] = await Promise.all([
        verMembresias ? listar("membresias", where("miembroId", "==", m.id)) : [],
        verPagos ? listar("pagos", where("miembroId", "==", m.id)) : []
      ]);
      membresias.sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio));
      pagos.sort((a, b) => b.fecha.localeCompare(a.fecha));
      modal.querySelector("#historial").innerHTML = `
        ${verMembresias ? `<h4>Membresías (${membresias.length})</h4>
        <div class="tabla-contenedor"><table><thead><tr><th>Plan</th><th>Inicio</th><th>Vence</th><th>Estado</th></tr></thead><tbody>
          ${membresias.length ? membresias.map((x) => `<tr><td>${esc(x.planNombre)}</td><td>${esc(formatoFecha(x.fechaInicio))}</td>
            <td>${esc(formatoFecha(x.fechaFin))}</td><td>${chipEstado(estadoMembresia(x))}</td></tr>`).join("") : filaVacia(4, "Sin membresías.")}
        </tbody></table></div>` : ""}
        ${verPagos ? `<h4>Pagos (${pagos.length})</h4>
        <div class="tabla-contenedor"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Método</th><th class="numero">Valor</th></tr></thead><tbody>
          ${pagos.length ? pagos.map((p) => `<tr><td>${esc(formatoFecha(p.fecha))}</td><td>${esc(p.concepto)}</td>
            <td>${esc(p.metodo)}</td><td class="numero">${esc(moneda(p.valor))}</td></tr>`).join("") : filaVacia(4, "Sin pagos.")}
        </tbody></table></div>` : ""}`;
    } catch (err) {
      modal.querySelector("#historial").innerHTML = `<p class="texto-error">${esc(mensajeError(err))}</p>`;
    }
  }

  return { render };
})();

const Entrenadores = (() => {
  // =====================================================================
  //  entrenadores.js — RF-03 Gestión de entrenadores (solo administrador)
  //  Colección: entrenadores/{identificacion}
  // =====================================================================

  const ESPECIALIDADES = ["Musculación", "Funcional", "Cardio", "Yoga", "Pilates", "Crossfit", "Spinning", "Nutrición deportiva", "Otra"];
  let lista = [];

  async function render(contenedor) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Entrenadores</h2>
          <button class="btn btn-primario" id="btnNuevo">+ Nuevo entrenador</button>
        </div>
        <div class="barra-herramientas">
          <div class="campo campo-buscar">
            <label for="buscar">Buscar por nombre, identificación o especialidad</label>
            <input type="search" id="buscar" autocomplete="off">
          </div>
        </div>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Identificación</th><th>Nombre</th><th>Teléfono</th><th>Especialidad</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="6">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    contenedor.querySelector("#btnNuevo").addEventListener("click", () => formulario(null, contenedor));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintar(contenedor));
    contenedor.querySelector("#cuerpo").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-accion]");
      if (!b) return;
      const ent = lista.find((x) => x.id === b.dataset.id);
      if (b.dataset.accion === "editar") formulario(ent, contenedor);
      if (b.dataset.accion === "eliminar") eliminar(ent, contenedor);
    });
    await cargar(contenedor);
  }

  async function cargar(contenedor) {
    try {
      lista = (await listarEntrenadores()).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      pintar(contenedor);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintar(contenedor) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const filtrados = lista.filter((e) => !t || [e.nombre, e.identificacion, e.especialidad].some((v) => normalizar(v).includes(t)));
    contenedor.querySelector("#cuerpo").innerHTML = filtrados.length === 0
      ? filaVacia(6, lista.length ? "Sin coincidencias." : "Aún no hay entrenadores registrados.")
      : filtrados.map((e) => `<tr class="${e.estado === "inactivo" ? "fila-inactiva" : ""}">
          ${td("Identificación", esc(e.identificacion))}
          ${td("Nombre", `<strong>${esc(e.nombre)}</strong>`)}
          ${td("Teléfono", esc(e.telefono))}
          ${td("Especialidad", esc(e.especialidad))}
          ${td("Estado", `<span class="chip chip-${e.estado === "activo" ? "activo" : "inactivo"}">${e.estado === "activo" ? "Activo" : "Inactivo"}</span>`)}
          ${td("Acciones", `<div class="acciones-celda">
            <button class="btn btn-chico" data-accion="editar" data-id="${esc(e.id)}">Editar</button>
            <button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(e.id)}">Eliminar</button></div>`)}
        </tr>`).join("");
  }

  function formulario(ent, contenedor) {
    const nuevo = !ent;
    abrirFormulario({
      titulo: nuevo ? "Nuevo entrenador" : `Editar entrenador ${ent.identificacion}`,
      valores: ent || { estado: "activo" },
      campos: [
        { name: "identificacion", label: "Identificación", required: true, pattern: "[0-9]{5,12}", maxlength: 12, disabled: !nuevo,
          help: nuevo ? "Solo números. No se puede repetir." : "La identificación no se puede cambiar." },
        { name: "nombre", label: "Nombre completo", required: true, maxlength: 80 },
        { name: "telefono", label: "Teléfono", type: "tel", required: true, pattern: "[0-9]{7,10}", maxlength: 10 },
        { name: "especialidad", label: "Especialidad", type: "select", required: true, options: ESPECIALIDADES.map((x) => ({ value: x, label: x })) },
        { name: "correo", label: "Correo", type: "email", maxlength: 100 },
        { name: "estado", label: "Estado", type: "select", required: true, placeholderOpcion: false,
          options: [{ value: "activo", label: "Activo" }, { value: "inactivo", label: "Inactivo" }] }
      ],
      validar: (d) => (/\d/.test(d.nombre) ? "El nombre no debe tener números." : null),
      onGuardar: async (d) => {
        const id = nuevo ? d.identificacion : ent.identificacion;
        const datos = { nombre: d.nombre, telefono: d.telefono, especialidad: d.especialidad, correo: (d.correo || "").toLowerCase(),
                        estado: d.estado, actualizadoEn: serverTimestamp() };
        if (nuevo) {
          const ref = doc(db, "entrenadores", id);
          await runTransaction(db, async (tx) => {
            if ((await tx.get(ref)).exists()) throw new Error(`Ya existe un entrenador con la identificación ${id}.`);
            tx.set(ref, { ...datos, identificacion: id, creadoEn: serverTimestamp() });
          });
          aviso("Entrenador registrado.");
        } else {
          await updateDoc(doc(db, "entrenadores", id), datos);
          aviso("Cambios guardados.");
        }
        await cargar(contenedor);
      }
    });
  }

  async function eliminar(ent, contenedor) {
    try {
      const asignados = await listar("miembros", where("entrenadorId", "==", ent.id));
      if (asignados.length) {
        aviso(`${ent.nombre} tiene ${asignados.length} miembro(s) asignado(s). Reasígnalos o marca al entrenador como inactivo.`, "aviso");
        return;
      }
      if (!(await confirmar(`¿Eliminar al entrenador ${ent.nombre}?`, { titulo: "Eliminar entrenador", textoSi: "Eliminar", peligro: true }))) return;
      await deleteDoc(doc(db, "entrenadores", ent.id));
      aviso("Entrenador eliminado.");
      await cargar(contenedor);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  return { render };
})();

const Asistencias = (() => {
  // =====================================================================
  //  asistencias.js — RF-07 Control de asistencia
  //  Colección: asistencias/{documento}_{AAAA-MM-DD}
  //
  //  Regla del equipo: un miembro registra UNA entrada por día.
  //  El ID del documento combina miembro y fecha, así que un segundo
  //  registro el mismo día es imposible (la regla de Firestore no permite
  //  sobrescribir asistencias). Solo entra quien tiene membresía vigente.
  // =====================================================================

  let miembros = [];
  let asistencias = [];

  async function render(contenedor, { perfil }) {
    contenedor.innerHTML = `
      ${puede(perfil, "asistencias.crear") ? `
      <section class="tarjeta">
        <h2>Registrar entrada</h2>
        <form id="formEntrada" class="barra-herramientas" autocomplete="off">
          <div class="campo campo-buscar">
            <label for="miembroEntrada">Documento o nombre del miembro</label>
            <input id="miembroEntrada" list="listaMiembros" required placeholder="Escribe el documento y presiona Enter">
            <datalist id="listaMiembros"></datalist>
          </div>
          <button type="submit" class="btn btn-primario" id="btnEntrada">Registrar entrada</button>
        </form>
        <div id="resultadoEntrada" aria-live="polite"></div>
        <p class="ayuda">Regla: una entrada por miembro al día, solo con membresía vigente y miembro activo.</p>
      </section>` : ""}

      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Asistencias del día</h2>
          <div class="barra-herramientas" style="margin:0">
            <div class="campo"><label for="fechaLista">Fecha</label><input type="date" id="fechaLista" value="${hoyISO()}" max="${hoyISO()}"></div>
            <div class="campo"><label for="buscar">Buscar</label><input type="search" id="buscar"></div>
          </div>
        </div>
        <p class="contador" id="contador"></p>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Hora</th><th>Miembro</th><th>Documento</th><th>Plan</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="5">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    const form = contenedor.querySelector("#formEntrada");
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await conBoton(contenedor.querySelector("#btnEntrada"), () => registrarEntrada(contenedor, perfil));
    });
    contenedor.querySelector("#fechaLista").addEventListener("change", () => cargarLista(contenedor, perfil));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintarLista(contenedor, perfil));
    contenedor.querySelector("#cuerpo").addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-accion='eliminar']");
      if (!b) return;
      const a = asistencias.find((x) => x.id === b.dataset.id);
      if (!(await confirmar(`¿Eliminar la entrada de ${a.miembroNombre} del ${formatoFecha(a.fecha)}?`, { titulo: "Eliminar asistencia", textoSi: "Eliminar", peligro: true }))) return;
      try {
        await deleteDoc(doc(db, "asistencias", a.id));
        aviso("Registro eliminado.");
        await cargarLista(contenedor, perfil);
      } catch (err) { aviso(mensajeError(err), "error"); }
    });

    try {
      miembros = await listarMiembros(perfil);
      const lista = contenedor.querySelector("#listaMiembros");
      if (lista) lista.innerHTML = miembros.filter((m) => m.activo !== false)
        .map((m) => `<option value="${esc(m.documento)}">${esc(nombreCompleto(m))}</option>`).join("");
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
    await cargarLista(contenedor, perfil);
  }

  async function conBoton(boton, tarea) {
    boton.disabled = true;
    try { await tarea(); } finally { boton.disabled = false; }
  }

  /** Busca el miembro por documento exacto o por nombre (si hay un único resultado). */
  function buscarMiembro(texto) {
    const t = normalizar(texto);
    const porDocumento = miembros.find((m) => m.documento === texto.trim());
    if (porDocumento) return { miembro: porDocumento };
    const coincidencias = miembros.filter((m) => normalizar(nombreCompleto(m)).includes(t));
    if (coincidencias.length === 1) return { miembro: coincidencias[0] };
    if (coincidencias.length > 1) return { error: `Hay ${coincidencias.length} miembros con ese nombre. Usa el documento.` };
    return { error: "No existe un miembro con ese documento o nombre." };
  }

  async function registrarEntrada(contenedor, perfil) {
    const caja = contenedor.querySelector("#resultadoEntrada");
    const entrada = contenedor.querySelector("#miembroEntrada");
    const mostrar = (tipo, html) => { caja.innerHTML = `<div class="mensaje mensaje-${tipo}">${html}</div>`; };

    if (!entrada.value.trim()) return mostrar("error", "Escribe el documento o el nombre del miembro.");
    const { miembro, error } = buscarMiembro(entrada.value);
    if (error) return mostrar("error", esc(error));
    if (miembro.activo === false) return mostrar("error", `<strong>${esc(nombreCompleto(miembro))}</strong> está inactivo. No puede ingresar.`);

    caja.innerHTML = htmlCargando("Verificando membresía…");
    try {
      const hoy = hoyISO();
      // 1) Membresía vigente hoy
      const membresias = await listarMembresiasDe(miembro.id);
      const actual = membresiaActualPorMiembro(membresias, hoy).get(miembro.id);
      if (!esVigente(actual, hoy)) {
        const estado = estadoMembresia(actual, hoy);
        return mostrar("error", `⛔ <strong>${esc(nombreCompleto(miembro))}</strong> no tiene membresía vigente ${chipEstado(estado)}
          ${actual ? `— ${estado === "programada" ? "inicia" : "venció"} el ${esc(formatoFecha(estado === "programada" ? actual.fechaInicio : actual.fechaFin))}` : ""}.
          Debe renovar antes de ingresar.`);
      }

      // 2) Una sola entrada por día (transacción sobre el ID miembro_fecha)
      const ref = doc(db, "asistencias", `${miembro.id}_${hoy}`);
      const hora = horaActual();
      await runTransaction(db, async (tx) => {
        const previa = await tx.get(ref);
        if (previa.exists()) {
          const e = new Error(`${nombreCompleto(miembro)} ya registró su entrada hoy a las ${previa.data().hora.slice(0, 5)}.`);
          e.code = "duplicado";
          throw e;
        }
        tx.set(ref, {
          miembroId: miembro.id, miembroNombre: nombreCompleto(miembro), membresiaId: actual.id, planNombre: actual.planNombre,
          fecha: hoy, hora, registradoPor: perfil.id, marca: serverTimestamp()
        });
      });

      const dias = diasEntre(hoy, actual.fechaFin);
      mostrar("ok", `✅ Entrada registrada: <strong>${esc(nombreCompleto(miembro))}</strong> a las ${esc(hora.slice(0, 5))}.
        Plan ${esc(actual.planNombre)}, vigente hasta el ${esc(formatoFecha(actual.fechaFin))}
        ${dias <= 7 ? `<br>⚠️ Su membresía vence ${dias === 0 ? "hoy" : `en ${dias} día(s)`}.` : ""}`);
      entrada.value = "";
      entrada.focus();
      if (contenedor.querySelector("#fechaLista").value === hoy) await cargarLista(contenedor, perfil);
    } catch (err) {
      if (err.code === "duplicado") return mostrar("aviso", `⚠️ ${esc(err.message)}`);
      mostrar("error", esc(mensajeError(err)));
    }
  }

  async function cargarLista(contenedor, perfil) {
    const fecha = contenedor.querySelector("#fechaLista").value || hoyISO();
    contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="5">${htmlCargando()}</td></tr>`;
    try {
      asistencias = (await listar("asistencias", where("fecha", "==", fecha))).sort((a, b) => b.hora.localeCompare(a.hora));
      pintarLista(contenedor, perfil);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="5" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintarLista(contenedor, perfil) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const eliminar = puede(perfil, "asistencias.eliminar");
    const filas = asistencias.filter((a) => !t || normalizar(a.miembroNombre).includes(t) || a.miembroId.includes(t));
    contenedor.querySelector("#contador").textContent = `${asistencias.length} entrada(s) el ${formatoFecha(contenedor.querySelector("#fechaLista").value)}`;
    contenedor.querySelector("#cuerpo").innerHTML = filas.length === 0
      ? filaVacia(5, "No hay entradas registradas para esta fecha.")
      : filas.map((a) => `<tr>
          ${td("Hora", `<strong>${esc(a.hora.slice(0, 5))}</strong>`)}
          ${td("Miembro", esc(a.miembroNombre))}
          ${td("Documento", esc(a.miembroId))}
          ${td("Plan", esc(a.planNombre || "—"))}
          ${td("Acciones", eliminar ? `<button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(a.id)}">Eliminar</button>` : "—")}
        </tr>`).join("");
  }

  return { render };
})();

const Rutinas = (() => {
  // =====================================================================
  //  rutinas.js — RF-10 Gestión de rutinas
  //  Colección: rutinas/{id}
  //    nombre, descripcion, objetivo, miembroId, miembroNombre,
  //    entrenadorId, ejercicios: [{ nombre, series, repeticiones, duracion }]
  //  El entrenador solo ve y gestiona rutinas de sus miembros asignados.
  // =====================================================================

  let datos = { rutinas: [], miembros: [] };

  async function render(contenedor, { perfil }) {
    const esEntrenador = perfil.rol === "entrenador";
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>${esEntrenador ? "Rutinas de mis miembros" : "Rutinas"}</h2>
          <button class="btn btn-primario" id="btnNueva">+ Nueva rutina</button>
        </div>
        <div class="barra-herramientas">
          <div class="campo campo-buscar"><label for="buscar">Buscar rutina o miembro</label><input type="search" id="buscar"></div>
          <div class="campo"><label for="filtroMiembro">Miembro</label><select id="filtroMiembro"><option value="">Todos</option></select></div>
        </div>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Rutina</th><th>Miembro</th><th>Ejercicios</th><th>Asignada</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="5">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>`;

    if (esEntrenador && !perfil.entrenadorId) {
      contenedor.querySelector("#cuerpo").innerHTML = filaVacia(5,
        "Tu usuario no está vinculado a un registro de entrenador. Pide al administrador que lo vincule en «Usuarios y roles».");
      contenedor.querySelector("#btnNueva").disabled = true;
      return;
    }

    contenedor.querySelector("#btnNueva").addEventListener("click", () => formulario(null, contenedor, perfil));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintar(contenedor));
    contenedor.querySelector("#filtroMiembro").addEventListener("change", () => pintar(contenedor));
    contenedor.querySelector("#cuerpo").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-accion]");
      if (!b) return;
      const r = datos.rutinas.find((x) => x.id === b.dataset.id);
      if (b.dataset.accion === "ver") verRutina(r);
      if (b.dataset.accion === "editar") formulario(r, contenedor, perfil);
      if (b.dataset.accion === "eliminar") eliminar(r, contenedor, perfil);
    });
    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    try {
      const filtro = perfil.rol === "entrenador" ? [where("entrenadorId", "==", perfil.entrenadorId)] : [];
      const [rutinas, miembros] = await Promise.all([listar("rutinas", ...filtro), listarMiembros(perfil)]);
      datos = { rutinas: rutinas.sort((a, b) => (b.fechaAsignacion || "").localeCompare(a.fechaAsignacion || "")), miembros };
      const select = contenedor.querySelector("#filtroMiembro");
      const elegido = select.value;
      select.innerHTML = `<option value="">Todos</option>` + miembros
        .sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"))
        .map((m) => `<option value="${esc(m.id)}" ${m.id === elegido ? "selected" : ""}>${esc(nombreCompleto(m))}</option>`).join("");
      pintar(contenedor);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="5" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintar(contenedor) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const miembro = contenedor.querySelector("#filtroMiembro").value;
    const filas = datos.rutinas.filter((r) => (!miembro || r.miembroId === miembro)
      && (!t || normalizar(r.nombre).includes(t) || normalizar(r.miembroNombre).includes(t)));
    contenedor.querySelector("#cuerpo").innerHTML = filas.length === 0
      ? filaVacia(5, datos.rutinas.length ? "Sin coincidencias." : "Aún no hay rutinas creadas.")
      : filas.map((r) => `<tr>
          ${td("Rutina", `<strong>${esc(r.nombre)}</strong><br><small>${esc(r.objetivo || "")}</small>`)}
          ${td("Miembro", `${esc(r.miembroNombre)}<br><small>${esc(r.miembroId)}</small>`)}
          ${td("Ejercicios", String((r.ejercicios || []).length))}
          ${td("Asignada", esc(formatoFecha(r.fechaAsignacion)))}
          ${td("Acciones", `<div class="acciones-celda">
            <button class="btn btn-chico" data-accion="ver" data-id="${esc(r.id)}">Ver</button>
            <button class="btn btn-chico" data-accion="editar" data-id="${esc(r.id)}">Editar</button>
            <button class="btn btn-chico btn-peligro" data-accion="eliminar" data-id="${esc(r.id)}">Eliminar</button></div>`)}
        </tr>`).join("");
  }

  function textoEjercicio(e) {
    const partes = [];
    if (e.series) partes.push(`${e.series} series`);
    if (e.repeticiones) partes.push(`${e.repeticiones} repeticiones`);
    if (e.duracion) partes.push(e.duracion);
    return `${e.nombre}${partes.length ? " — " + partes.join(" × ") : ""}`;
  }

  function verRutina(r) {
    abrirDetalle(r.nombre, `
      <dl>
        <dt>Miembro</dt><dd>${esc(r.miembroNombre)} (${esc(r.miembroId)})</dd>
        <dt>Objetivo</dt><dd>${esc(r.objetivo || "—")}</dd>
        <dt>Asignada</dt><dd>${esc(formatoFecha(r.fechaAsignacion))}</dd>
        <dt>Descripción</dt><dd>${esc(r.descripcion)}</dd>
      </dl>
      <h4>Ejercicios</h4>
      <ol class="lista-ejercicios">${(r.ejercicios || []).map((e) => `<li>${esc(textoEjercicio(e))}</li>`).join("")}</ol>`, { ancho: "600px" });
  }

  /* ------------------------- Editor de ejercicios ------------------------- */
  function filaEjercicioHTML(e = {}) {
    return `<div class="fila-ejercicio">
      <input name="ejNombre" placeholder="Ejercicio (ej.: Sentadilla)" maxlength="60" value="${esc(e.nombre || "")}" aria-label="Ejercicio">
      <input name="ejSeries" type="number" min="1" max="20" placeholder="Series" value="${esc(e.series || "")}" aria-label="Series">
      <input name="ejReps" type="number" min="1" max="200" placeholder="Reps" value="${esc(e.repeticiones || "")}" aria-label="Repeticiones">
      <input name="ejDuracion" placeholder="Duración (ej.: 20 min)" maxlength="30" value="${esc(e.duracion || "")}" aria-label="Duración">
      <button type="button" class="btn btn-chico" data-quitar aria-label="Quitar ejercicio">✕</button>
    </div>`;
  }

  function leerEjercicios(form) {
    return [...form.querySelectorAll(".fila-ejercicio:not(.fila-ejercicio-cabecera)")].map((f) => ({
      nombre: f.querySelector('[name="ejNombre"]').value.trim(),
      series: Number(f.querySelector('[name="ejSeries"]').value) || 0,
      repeticiones: Number(f.querySelector('[name="ejReps"]').value) || 0,
      duracion: f.querySelector('[name="ejDuracion"]').value.trim()
    })).filter((e) => e.nombre || e.series || e.repeticiones || e.duracion);
  }

  function formulario(rutina, contenedor, perfil) {
    if (!datos.miembros.length) {
      return aviso(perfil.rol === "entrenador" ? "No tienes miembros asignados." : "Primero registra miembros.", "aviso");
    }
    let formulario;
    abrirFormulario({
      titulo: rutina ? `Editar rutina «${rutina.nombre}»` : "Nueva rutina",
      ancho: "760px",
      valores: rutina || { fechaAsignacion: hoyISO() },
      campos: [
        { name: "nombre", label: "Nombre de la rutina", required: true, maxlength: 80 },
        { name: "miembroId", label: "Miembro", type: "select", required: true,
          options: datos.miembros.filter((m) => m.activo !== false || m.id === rutina?.miembroId)
            .map((m) => ({ value: m.id, label: `${nombreCompleto(m)} — ${m.documento}` })) },
        { name: "objetivo", label: "Objetivo", maxlength: 80, placeholder: "Ej.: Hipertrofia, resistencia" },
        { name: "fechaAsignacion", label: "Fecha de asignación", type: "date", required: true },
        { name: "descripcion", label: "Descripción e indicaciones", type: "textarea", required: true, maxlength: 600, full: true }
      ],
      extraHTML: `<div class="ejercicios">
        <h4>Ejercicios <small class="ayuda">(series y repeticiones, o duración)</small></h4>
        <div class="fila-ejercicio fila-ejercicio-cabecera"><span>Ejercicio</span><span>Series</span><span>Reps</span><span>Duración</span><span></span></div>
        <div id="listaEjercicios">${((rutina?.ejercicios?.length ? rutina.ejercicios : [{}, {}])).map(filaEjercicioHTML).join("")}</div>
        <button type="button" class="btn btn-chico" id="btnAgregarEjercicio">+ Agregar ejercicio</button>
      </div>`,
      alAbrir: (form) => {
        formulario = form;
        form.querySelector("#btnAgregarEjercicio").addEventListener("click", () => {
          form.querySelector("#listaEjercicios").insertAdjacentHTML("beforeend", filaEjercicioHTML());
          form.querySelector("#listaEjercicios .fila-ejercicio:last-child input").focus();
        });
        form.querySelector("#listaEjercicios").addEventListener("click", (e) => {
          if (e.target.closest("[data-quitar]")) e.target.closest(".fila-ejercicio").remove();
        });
      },
      validar: () => {
        const ejercicios = leerEjercicios(formulario);
        if (!ejercicios.length) return "Agrega al menos un ejercicio.";
        for (const [i, e] of ejercicios.entries()) {
          if (!e.nombre) return `Ejercicio ${i + 1}: escribe el nombre.`;
          if (!((e.series > 0 && e.repeticiones > 0) || e.duracion)) return `«${e.nombre}»: indica series y repeticiones, o una duración.`;
        }
        return null;
      },
      onGuardar: async (d) => {
        const miembro = datos.miembros.find((m) => m.id === d.miembroId);
        const entrenadorId = perfil.rol === "entrenador" ? perfil.entrenadorId : (miembro.entrenadorId || "");
        const registro = {
          nombre: d.nombre, objetivo: d.objetivo || "", descripcion: d.descripcion, fechaAsignacion: d.fechaAsignacion,
          miembroId: miembro.id, miembroNombre: nombreCompleto(miembro), entrenadorId,
          ejercicios: leerEjercicios(formulario), actualizadoEn: serverTimestamp()
        };
        if (rutina) {
          await updateDoc(doc(db, "rutinas", rutina.id), registro);
          aviso("Rutina actualizada.");
        } else {
          await addDoc(collection(db, "rutinas"), { ...registro, creadoPor: perfil.id, creadoEn: serverTimestamp() });
          aviso(`Rutina asignada a ${nombreCompleto(miembro)}.`);
        }
        await cargar(contenedor, perfil);
      }
    });
  }

  async function eliminar(r, contenedor, perfil) {
    if (!(await confirmar(`¿Eliminar la rutina «${r.nombre}» de ${r.miembroNombre}?`, { titulo: "Eliminar rutina", textoSi: "Eliminar", peligro: true }))) return;
    try {
      await deleteDoc(doc(db, "rutinas", r.id));
      aviso("Rutina eliminada.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  return { render, textoEjercicio };
})();
const { textoEjercicio } = Rutinas;

const Progreso = (() => {
  // =====================================================================
  //  progreso.js — RF-11 Seguimiento de progreso (mediciones)
  //  Colección: mediciones/{id}
  //    miembroId, miembroNombre, entrenadorId, fecha, peso, estatura,
  //    grasa, cintura, observaciones, registradoPor
  //  Cada medición es un documento nuevo: nunca se sobrescriben las
  //  anteriores (las reglas de Firestore no permiten modificarlas).
  // =====================================================================

  let miembros = [];
  let mediciones = [];

  async function render(contenedor, { perfil, parametro }) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Seguimiento de progreso</h2>
          <button class="btn btn-primario" id="btnNueva" disabled>+ Registrar medición</button>
        </div>
        <div class="barra-herramientas">
          <div class="campo campo-buscar">
            <label for="miembro">Miembro</label>
            <select id="miembro"><option value="">Cargando…</option></select>
          </div>
        </div>
        <div id="contenidoProgreso"><p class="ayuda">Selecciona un miembro para ver su historial de mediciones.</p></div>
      </section>`;

    if (perfil.rol === "entrenador" && !perfil.entrenadorId) {
      contenedor.querySelector("#contenidoProgreso").innerHTML =
        `<p class="mensaje mensaje-aviso">Tu usuario no está vinculado a un registro de entrenador. Pide al administrador que lo vincule.</p>`;
      return;
    }

    const select = contenedor.querySelector("#miembro");
    const btnNueva = contenedor.querySelector("#btnNueva");
    try {
      miembros = (await listarMiembros(perfil)).sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"));
      select.innerHTML = `<option value="">Selecciona un miembro…</option>` +
        miembros.map((m) => `<option value="${esc(m.id)}">${esc(nombreCompleto(m))} — ${esc(m.documento)}</option>`).join("");
    } catch (err) {
      select.innerHTML = `<option value="">Error al cargar</option>`;
      return aviso(mensajeError(err), "error");
    }

    select.addEventListener("change", () => {
      btnNueva.disabled = !select.value;
      if (select.value) cargar(contenedor, perfil, select.value);
    });
    btnNueva.addEventListener("click", () => formulario(contenedor, perfil, select.value));

    if (parametro && miembros.some((m) => m.id === parametro)) {
      select.value = parametro;
      select.dispatchEvent(new Event("change"));
    }
  }

  async function cargar(contenedor, perfil, miembroId) {
    const zona = contenedor.querySelector("#contenidoProgreso");
    zona.innerHTML = htmlCargando();
    try {
      // El entrenador debe incluir su id en la consulta para que la regla de seguridad la acepte.
      const filtros = [where("miembroId", "==", miembroId)];
      if (perfil.rol === "entrenador") filtros.push(where("entrenadorId", "==", perfil.entrenadorId));
      mediciones = (await listar("mediciones", ...filtros)).sort((a, b) => a.fecha.localeCompare(b.fecha));
      pintar(zona, miembroId);
    } catch (err) {
      zona.innerHTML = `<p class="texto-error">${esc(mensajeError(err))}</p>`;
    }
  }

  function imc(m) {
    if (!m.peso || !m.estatura) return null;
    const metros = m.estatura / 100;
    return m.peso / (metros * metros);
  }

  function pintar(zona, miembroId) {
    const miembro = miembros.find((m) => m.id === miembroId);
    if (!mediciones.length) {
      zona.innerHTML = `<p class="vacio">${esc(nombreCompleto(miembro))} aún no tiene mediciones registradas.</p>`;
      return;
    }
    const primera = mediciones[0], ultima = mediciones[mediciones.length - 1];
    const cambio = ultima.peso - primera.peso;
    zona.innerHTML = `
      <div class="indicadores">
        <div class="indicador"><div class="etiqueta">Mediciones</div><div class="valor">${mediciones.length}</div></div>
        <div class="indicador indicador-primario"><div class="etiqueta">Peso actual</div><div class="valor">${esc(ultima.peso)} kg</div>
          <div class="detalle">${esc(formatoFecha(ultima.fecha))}</div></div>
        <div class="indicador ${cambio <= 0 ? "indicador-ok" : "indicador-aviso"}"><div class="etiqueta">Cambio desde el inicio</div>
          <div class="valor">${cambio > 0 ? "+" : ""}${cambio.toFixed(1)} kg</div><div class="detalle">desde ${esc(formatoFecha(primera.fecha))}</div></div>
      </div>
      ${mediciones.length > 1 ? graficoPeso() : ""}
      <h3 class="subtitulo">Historial cronológico</h3>
      <div class="tabla-contenedor">
        <table class="tabla-responsive">
          <thead><tr><th>Fecha</th><th class="numero">Peso (kg)</th><th class="numero">Estatura (cm)</th><th class="numero">IMC</th>
            <th class="numero">% grasa</th><th class="numero">Cintura (cm)</th><th>Observaciones</th></tr></thead>
          <tbody>${mediciones.map((m) => `<tr>
            ${td("Fecha", esc(formatoFecha(m.fecha)))}
            ${td("Peso", esc(m.peso), "numero")}
            ${td("Estatura", esc(m.estatura || "—"), "numero")}
            ${td("IMC", imc(m) ? imc(m).toFixed(1) : "—", "numero")}
            ${td("% grasa", esc(m.grasa || "—"), "numero")}
            ${td("Cintura", esc(m.cintura || "—"), "numero")}
            ${td("Observaciones", esc(m.observaciones || "—"))}
          </tr>`).join("")}</tbody>
        </table>
      </div>`;
  }

  /** Gráfico de línea del peso en SVG (sin librerías). */
  function graficoPeso() {
    const W = 640, H = 220, m = 36;
    const pesos = mediciones.map((x) => Number(x.peso));
    const min = Math.min(...pesos) - 1, max = Math.max(...pesos) + 1;
    const x = (i) => m + (i * (W - 2 * m)) / (mediciones.length - 1);
    const y = (p) => H - m - ((p - min) * (H - 2 * m)) / (max - min || 1);
    const puntos = mediciones.map((d, i) => `${x(i).toFixed(1)},${y(d.peso).toFixed(1)}`).join(" ");
    return `<svg class="grafico-peso" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución del peso">
      <line x1="${m}" y1="${H - m}" x2="${W - m}" y2="${H - m}" stroke="#d5dbe5"/>
      <line x1="${m}" y1="${m}" x2="${m}" y2="${H - m}" stroke="#d5dbe5"/>
      <text x="${m - 6}" y="${y(max - 1) + 4}" text-anchor="end" font-size="11" fill="#5f6b7e">${(max - 1).toFixed(1)}</text>
      <text x="${m - 6}" y="${y(min + 1) + 4}" text-anchor="end" font-size="11" fill="#5f6b7e">${(min + 1).toFixed(1)}</text>
      <polyline points="${puntos}" fill="none" stroke="#ff5a1f" stroke-width="2.5"/>
      ${mediciones.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.peso)}" r="4" fill="#ff5a1f"><title>${esc(formatoFecha(d.fecha))}: ${esc(d.peso)} kg</title></circle>
        <text x="${x(i)}" y="${H - m + 16}" text-anchor="middle" font-size="10" fill="#5f6b7e">${esc(d.fecha.slice(5).split("-").reverse().join("/"))}</text>`).join("")}
    </svg>`;
  }

  function formulario(contenedor, perfil, miembroId) {
    const miembro = miembros.find((m) => m.id === miembroId);
    abrirFormulario({
      titulo: `Nueva medición · ${nombreCompleto(miembro)}`,
      valores: { fecha: hoyISO(), estatura: mediciones.at(-1)?.estatura || "" },
      campos: [
        { name: "fecha", label: "Fecha", type: "date", required: true, max: hoyISO() },
        { name: "peso", label: "Peso (kg)", type: "number", required: true, min: 20, max: 350, step: 0.1 },
        { name: "estatura", label: "Estatura (cm)", type: "number", min: 100, max: 250, step: 0.1 },
        { name: "grasa", label: "% de grasa corporal", type: "number", min: 2, max: 70, step: 0.1 },
        { name: "cintura", label: "Cintura (cm)", type: "number", min: 40, max: 250, step: 0.1 },
        { name: "observaciones", label: "Observaciones", type: "textarea", maxlength: 500, full: true }
      ],
      validar: (d) => {
        if (!esFechaValida(d.fecha) || d.fecha > hoyISO()) return "La fecha no puede ser futura.";
        if (mediciones.some((x) => x.fecha === d.fecha)) return `Ya hay una medición del ${formatoFecha(d.fecha)}. Las mediciones no se sobrescriben: usa otra fecha.`;
        return null;
      },
      onGuardar: async (d) => {
        await addDoc(collection(db, "mediciones"), {
          miembroId: miembro.id, miembroNombre: nombreCompleto(miembro),
          entrenadorId: perfil.rol === "entrenador" ? perfil.entrenadorId : (miembro.entrenadorId || ""),
          fecha: d.fecha, peso: d.peso, estatura: d.estatura || null, grasa: d.grasa || null, cintura: d.cintura || null,
          observaciones: d.observaciones || "", registradoPor: perfil.id, creadoEn: serverTimestamp()
        });
        aviso("Medición registrada.");
        await cargar(contenedor, perfil, miembro.id);
      }
    });
  }

  return { render };
})();

const Panel = (() => {
  // =====================================================================
  //  panel.js — RF-12 Panel de indicadores (vista de inicio)
  //  Todos los números se calculan consultando Cloud Firestore.
  // =====================================================================

  async function render(contenedor, { perfil }) {
    if (perfil.rol === "entrenador") return panelEntrenador(contenedor, perfil);

    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Hola, ${esc((perfil.nombre || "").split(" ")[0])} 👋</h2>
          <form class="barra-herramientas" id="periodo" style="margin:0">
            <div class="campo"><label for="desde">Pagos desde</label><input type="date" id="desde" value="${primerDiaMes()}"></div>
            <div class="campo"><label for="hasta">Hasta</label><input type="date" id="hasta" value="${ultimoDiaMes()}"></div>
            <button class="btn" type="submit">Actualizar</button>
          </form>
        </div>
        <div id="indicadores">${htmlCargando("Calculando indicadores…")}</div>
        <div class="acciones-celda">
          ${puede(perfil, "asistencias.crear") ? `<a class="btn btn-primario" href="#asistencias">Registrar entrada</a>` : ""}
          ${puede(perfil, "miembros.editar") ? `<a class="btn" href="#miembros">Miembros</a>` : ""}
          ${puede(perfil, "membresias.crear") ? `<a class="btn" href="#membresias">Asignar membresía</a>` : ""}
          ${puede(perfil, "pagos.crear") ? `<a class="btn" href="#pagos">Registrar pago</a>` : ""}
        </div>
      </section>
      <section class="tarjeta" id="alertas"><h2>Alertas de vencimiento</h2>${htmlCargando()}</section>`;

    const actualizar = () => cargar(contenedor);
    contenedor.querySelector("#periodo").addEventListener("submit", (e) => { e.preventDefault(); actualizar(); });
    await actualizar();
  }

  async function cargar(contenedor) {
    const desde = contenedor.querySelector("#desde").value;
    const hasta = contenedor.querySelector("#hasta").value;
    const zona = contenedor.querySelector("#indicadores");
    if (desde && hasta && desde > hasta) {
      zona.innerHTML = `<p class="mensaje mensaje-error">La fecha inicial no puede ser mayor que la final.</p>`;
      return;
    }
    zona.innerHTML = htmlCargando("Calculando indicadores…");
    try {
      const hoy = hoyISO();
      const [miembros, membresias, pagos, asistenciasHoy] = await Promise.all([
        listarMiembros({ rol: "admin" }), listarMembresias(), listarPagos(desde, hasta),
        listar("asistencias", where("fecha", "==", hoy))
      ]);
      const activos = miembros.filter((m) => m.activo !== false);
      const actual = membresiaActualPorMiembro(membresias, hoy);
      let vigentes = 0, vencidas = 0, porVencer = 0, sin = 0;
      for (const m of activos) {
        const estado = estadoMembresia(actual.get(m.id), hoy);
        if (estado === "vigente" || estado === "porVencer") vigentes++;
        if (estado === "porVencer") porVencer++;
        if (estado === "vencida") vencidas++;
        if (estado === "sin") sin++;
      }
      const totalPagos = pagos.reduce((s, p) => s + Number(p.valor), 0);
      const textoPeriodo = desde === primerDiaMes() && hasta === ultimoDiaMes() ? "mes actual" : `${formatoFecha(desde)} – ${formatoFecha(hasta)}`;

      zona.innerHTML = `<div class="indicadores">
        <div class="indicador indicador-primario"><div class="etiqueta">Total de miembros</div><div class="valor" data-indicador="miembros">${activos.length}</div>
          <div class="detalle">${miembros.length - activos.length} inactivo(s) · ${sin} sin membresía</div></div>
        <div class="indicador indicador-ok"><div class="etiqueta">Membresías vigentes</div><div class="valor" data-indicador="vigentes">${vigentes}</div>
          <div class="detalle">${porVencer} vence(n) en ${DIAS_ALERTA} días</div></div>
        <div class="indicador indicador-error"><div class="etiqueta">Membresías vencidas</div><div class="valor" data-indicador="vencidas">${vencidas}</div>
          <div class="detalle">miembros activos sin renovar</div></div>
        <div class="indicador"><div class="etiqueta">Pagos (${esc(textoPeriodo)})</div><div class="valor" data-indicador="pagos">${pagos.length}</div>
          <div class="detalle">Total ${esc(moneda(totalPagos))}</div></div>
        <div class="indicador indicador-aviso"><div class="etiqueta">Asistencias hoy</div><div class="valor" data-indicador="asistencias">${asistenciasHoy.length}</div>
          <div class="detalle">${esc(formatoFecha(hoy))}</div></div>
      </div>`;

      const { vencidas: listaV, porVencer: listaP } = calcularAlertas(membresias, miembros, hoy);
      contenedor.querySelector("#alertas").innerHTML = `
        <h2>Alertas de vencimiento</h2>
        <div class="rejilla-2">
          <div><h3 class="subtitulo">⚠️ Próximas a vencer (${DIAS_ALERTA} días) · ${listaP.length}</h3>${tablaAlertas(listaP, "Ninguna vence en los próximos 7 días.")}</div>
          <div><h3 class="subtitulo">⛔ Vencidas · ${listaV.length}</h3>${tablaAlertas(listaV, "No hay membresías vencidas.")}</div>
        </div>`;
    } catch (err) {
      zona.innerHTML = `<p class="mensaje mensaje-error">${esc(mensajeError(err))}</p>`;
    }
  }

  /* ---------------------------- Entrenador ---------------------------- */
  async function panelEntrenador(contenedor, perfil) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <h2>Hola, ${esc((perfil.nombre || "").split(" ")[0])} 👋</h2>
        <div id="indicadores">${htmlCargando()}</div>
        <div class="acciones-celda">
          <a class="btn btn-primario" href="#rutinas">Gestionar rutinas</a>
          <a class="btn" href="#progreso">Registrar progreso</a>
        </div>
      </section>
      <section class="tarjeta"><h2>Mis miembros asignados</h2><div id="lista">${htmlCargando()}</div></section>`;

    if (!perfil.entrenadorId) {
      contenedor.querySelector("#indicadores").innerHTML =
        `<p class="mensaje mensaje-aviso">Tu usuario no está vinculado a un registro de entrenador. Pide al administrador que lo vincule en «Usuarios y roles».</p>`;
      contenedor.querySelector("#lista").innerHTML = "";
      return;
    }
    try {
      const [miembros, rutinas, mediciones] = await Promise.all([
        listarMiembros(perfil),
        listar("rutinas", where("entrenadorId", "==", perfil.entrenadorId)),
        listar("mediciones", where("entrenadorId", "==", perfil.entrenadorId))
      ]);
      const mes = primerDiaMes();
      const conRutina = new Set(rutinas.map((r) => r.miembroId));
      contenedor.querySelector("#indicadores").innerHTML = `<div class="indicadores">
        <div class="indicador indicador-primario"><div class="etiqueta">Miembros asignados</div><div class="valor">${miembros.length}</div></div>
        <div class="indicador indicador-ok"><div class="etiqueta">Rutinas creadas</div><div class="valor">${rutinas.length}</div></div>
        <div class="indicador indicador-aviso"><div class="etiqueta">Sin rutina</div><div class="valor">${miembros.filter((m) => !conRutina.has(m.id)).length}</div></div>
        <div class="indicador"><div class="etiqueta">Mediciones este mes</div><div class="valor">${mediciones.filter((m) => m.fecha >= mes).length}</div></div>
      </div>`;
      contenedor.querySelector("#lista").innerHTML = `<div class="tabla-contenedor"><table class="tabla-responsive">
        <thead><tr><th>Miembro</th><th>Documento</th><th>Teléfono</th><th>Rutinas</th><th></th></tr></thead>
        <tbody>${miembros.length === 0 ? filaVacia(5, "Aún no tienes miembros asignados.") : miembros
          .sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"))
          .map((m) => `<tr>
            ${td("Miembro", `<strong>${esc(nombreCompleto(m))}</strong>`)}
            ${td("Documento", esc(m.documento))}
            ${td("Teléfono", esc(m.telefono))}
            ${td("Rutinas", String(rutinas.filter((r) => r.miembroId === m.id).length))}
            ${td("", `<a class="btn btn-chico" href="#progreso/${encodeURIComponent(m.id)}">Progreso</a>`)}
          </tr>`).join("")}</tbody></table></div>`;
    } catch (err) {
      contenedor.querySelector("#indicadores").innerHTML = `<p class="mensaje mensaje-error">${esc(mensajeError(err))}</p>`;
    }
  }

  return { render };
})();

const Reportes = (() => {
  // =====================================================================
  //  reportes.js — RF-13 Reporte de pagos por rango de fechas y CSV
  //  El CSV contiene exactamente las filas visibles y el mismo total.
  // =====================================================================

  let pagos = [];
  let visibles = [];

  async function render(contenedor) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <h2>Reporte de pagos</h2>
        <form class="barra-herramientas" id="formReporte" novalidate>
          <div class="campo"><label for="desde">Desde</label><input type="date" id="desde" required value="${primerDiaMes()}"></div>
          <div class="campo"><label for="hasta">Hasta</label><input type="date" id="hasta" required value="${ultimoDiaMes()}"></div>
          <div class="campo"><label for="metodo">Método</label>
            <select id="metodo"><option value="">Todos</option>${METODOS.map((m) => `<option>${esc(m)}</option>`).join("")}</select></div>
          <div class="campo campo-buscar"><label for="buscar">Miembro o concepto</label><input type="search" id="buscar"></div>
          <button type="submit" class="btn btn-primario">Consultar</button>
        </form>
        <div class="acciones-celda" style="margin-bottom:1rem">
          <button class="btn" id="btnMes">Mes actual</button>
          <button class="btn" id="btnHoy">Hoy</button>
          <button class="btn" id="btnCSV" disabled>⬇ Exportar CSV</button>
          <button class="btn" id="btnImprimir">🖨 Imprimir</button>
        </div>
        <div id="resumen"></div>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Fecha</th><th>Documento</th><th>Miembro</th><th>Concepto</th><th>Método</th><th class="numero">Valor</th></tr></thead>
            <tbody id="cuerpo"></tbody>
            <tfoot id="pie"></tfoot>
          </table>
        </div>
      </section>`;

    const $ = (s) => contenedor.querySelector(s);
    $("#formReporte").addEventListener("submit", (e) => { e.preventDefault(); consultar(contenedor); });
    $("#metodo").addEventListener("change", () => pintar(contenedor));
    $("#buscar").addEventListener("input", () => pintar(contenedor));
    $("#btnMes").addEventListener("click", () => { $("#desde").value = primerDiaMes(); $("#hasta").value = ultimoDiaMes(); consultar(contenedor); });
    $("#btnHoy").addEventListener("click", () => { $("#desde").value = hoyISO(); $("#hasta").value = hoyISO(); consultar(contenedor); });
    $("#btnImprimir").addEventListener("click", () => window.print());
    $("#btnCSV").addEventListener("click", () => exportar(contenedor));
    await consultar(contenedor);
  }

  async function consultar(contenedor) {
    const desde = contenedor.querySelector("#desde").value;
    const hasta = contenedor.querySelector("#hasta").value;
    if (!desde || !hasta) return aviso("Selecciona las dos fechas del rango.", "aviso");
    if (desde > hasta) return aviso("La fecha «Desde» no puede ser mayor que «Hasta».", "aviso");
    contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6">${htmlCargando()}</td></tr>`;
    contenedor.querySelector("#btnCSV").disabled = true;
    try {
      // La consulta a Firestore filtra por el rango de fechas (inclusive).
      pagos = (await listarPagos(desde, hasta)).sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")));
      pintar(contenedor);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintar(contenedor) {
    const metodo = contenedor.querySelector("#metodo").value;
    const t = normalizar(contenedor.querySelector("#buscar").value);
    visibles = pagos.filter((p) => (!metodo || p.metodo === metodo)
      && (!t || normalizar(p.miembroNombre).includes(t) || normalizar(p.miembroId).includes(t) || normalizar(p.concepto).includes(t)));
    const total = visibles.reduce((s, p) => s + Number(p.valor), 0);

    const porMetodo = {};
    visibles.forEach((p) => { porMetodo[p.metodo] = (porMetodo[p.metodo] || 0) + Number(p.valor); });

    contenedor.querySelector("#resumen").innerHTML = `<div class="indicadores">
      <div class="indicador indicador-primario"><div class="etiqueta">Pagos en el reporte</div><div class="valor" id="totalRegistros">${visibles.length}</div>
        <div class="detalle">${esc(formatoFecha(contenedor.querySelector("#desde").value))} – ${esc(formatoFecha(contenedor.querySelector("#hasta").value))}</div></div>
      <div class="indicador indicador-ok"><div class="etiqueta">Total recaudado</div><div class="valor" id="totalValor">${esc(moneda(total))}</div>
        <div class="detalle">Promedio ${esc(moneda(visibles.length ? total / visibles.length : 0))}</div></div>
      <div class="indicador"><div class="etiqueta">Por método</div>
        <div class="detalle">${Object.entries(porMetodo).map(([k, v]) => `${esc(k)}: <strong>${esc(moneda(v))}</strong>`).join("<br>") || "—"}</div></div>
    </div>`;

    contenedor.querySelector("#cuerpo").innerHTML = visibles.length === 0
      ? filaVacia(6, "No hay pagos con esos criterios.")
      : visibles.map((p) => `<tr>
          ${td("Fecha", esc(formatoFecha(p.fecha)))}
          ${td("Documento", esc(p.miembroId))}
          ${td("Miembro", esc(p.miembroNombre))}
          ${td("Concepto", esc(p.concepto))}
          ${td("Método", esc(p.metodo))}
          ${td("Valor", esc(moneda(p.valor)), "numero")}
        </tr>`).join("");
    contenedor.querySelector("#pie").innerHTML = visibles.length
      ? `<tr><td colspan="5" data-label="">Total (${visibles.length} pagos)</td><td class="numero" data-label="Total">${esc(moneda(total))}</td></tr>` : "";
    contenedor.querySelector("#btnCSV").disabled = visibles.length === 0;
  }

  function exportar(contenedor) {
    const desde = contenedor.querySelector("#desde").value;
    const hasta = contenedor.querySelector("#hasta").value;
    const total = visibles.reduce((s, p) => s + Number(p.valor), 0);
    const filas = visibles.map((p) => [p.fecha, p.miembroId, p.miembroNombre, p.concepto, p.metodo, Number(p.valor)]);
    filas.push(["", "", "", "", "TOTAL", total]);
    descargarCSV(`reporte_pagos_${desde}_a_${hasta}.csv`, ["Fecha", "Documento", "Miembro", "Concepto", "Método", "Valor"], filas);
    aviso(`CSV generado con ${visibles.length} pago(s).`);
  }

  return { render };
})();

const Usuarios = (() => {
  // =====================================================================
  //  usuarios.js — Administración de cuentas y roles (solo administrador)
  //  Colección: usuarios/{uid}  (las contraseñas NO se guardan aquí:
  //  las administra Firebase Authentication).
  //  Incluye la carga de datos de demostración para las pruebas.
  // =====================================================================

  let usuarios = [];
  let entrenadores = [];

  async function render(contenedor, { perfil }) {
    contenedor.innerHTML = `
      <section class="tarjeta">
        <div class="tarjeta-cabecera">
          <h2>Usuarios y roles</h2>
          <button class="btn btn-primario" id="btnNuevo">+ Crear cuenta de personal</button>
        </div>
        <p class="ayuda">Las personas que se registran desde «Crear cuenta» quedan como <strong>Pendiente</strong> hasta que les asignes un rol.
          Para un entrenador, vincula también su registro de la sección Entrenadores.</p>
        <div class="barra-herramientas">
          <div class="campo campo-buscar"><label for="buscar">Buscar</label><input type="search" id="buscar"></div>
        </div>
        <div class="tabla-contenedor">
          <table class="tabla-responsive">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Entrenador vinculado</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody id="cuerpo"><tr><td colspan="6">${htmlCargando()}</td></tr></tbody>
          </table>
        </div>
      </section>

      <section class="tarjeta">
        <h2>Datos de demostración</h2>
        <p>Crea en Firestore planes, entrenadores, miembros, membresías (vencida, por vencer en 7 días y vigente),
           pagos, una rutina y mediciones, con fechas relativas a hoy. Sirve para probar los 14 requisitos.
           Se puede ejecutar varias veces: solo crea los registros de prueba que falten (documentos 9000000001 a 9000000006). Las fechas se calculan el día en que los cargas por primera vez.</p>
        <button class="btn" id="btnDemo">Cargar datos de demostración</button>
      </section>`;

    contenedor.querySelector("#btnNuevo").addEventListener("click", () => formularioNuevo(contenedor, perfil));
    contenedor.querySelector("#buscar").addEventListener("input", () => pintar(contenedor, perfil));
    contenedor.querySelector("#btnDemo").addEventListener("click", async (e) => {
      if (!(await confirmar("Se crearán o actualizarán registros de prueba en Firestore. ¿Continuar?", { titulo: "Datos de demostración" }))) return;
      try {
        await conCarga(e.target, () => cargarDemo(perfil));
        aviso("Datos de demostración cargados.");
      } catch (err) {
        aviso(mensajeError(err), "error");
      }
    });
    contenedor.querySelector("#cuerpo").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-accion]");
      if (!b) return;
      const u = usuarios.find((x) => x.id === b.dataset.id);
      if (b.dataset.accion === "editar") formularioEditar(u, contenedor, perfil);
      if (b.dataset.accion === "estado") cambiarEstado(u, contenedor, perfil);
    });
    await cargar(contenedor, perfil);
  }

  async function cargar(contenedor, perfil) {
    try {
      [usuarios, entrenadores] = await Promise.all([listar("usuarios"), listarEntrenadores()]);
      usuarios.sort((a, b) => (a.rol === "pendiente" ? -1 : 0) - (b.rol === "pendiente" ? -1 : 0) || (a.nombre || "").localeCompare(b.nombre || "", "es"));
      pintar(contenedor, perfil);
    } catch (err) {
      contenedor.querySelector("#cuerpo").innerHTML = `<tr><td colspan="6" class="vacio texto-error">${esc(mensajeError(err))}</td></tr>`;
    }
  }

  function pintar(contenedor, perfil) {
    const t = normalizar(contenedor.querySelector("#buscar").value);
    const filas = usuarios.filter((u) => !t || normalizar(u.nombre).includes(t) || normalizar(u.correo).includes(t));
    const nombreEntrenador = (id) => entrenadores.find((e) => e.id === id)?.nombre;
    contenedor.querySelector("#cuerpo").innerHTML = filas.length === 0 ? filaVacia(6, "Sin usuarios.") : filas.map((u) => `
      <tr class="${u.activo === false ? "fila-inactiva" : ""}">
        ${td("Nombre", `<strong>${esc(u.nombre)}</strong>${u.id === perfil.id ? " <small>(tú)</small>" : ""}`)}
        ${td("Correo", esc(u.correo))}
        ${td("Rol", `<span class="chip chip-rol-${esc(u.rol)}">${esc(ROLES[u.rol] || u.rol)}</span>`)}
        ${td("Entrenador vinculado", u.rol === "entrenador" ? esc(nombreEntrenador(u.entrenadorId) || "⚠️ Sin vincular") : "—")}
        ${td("Estado", u.activo === false ? '<span class="chip chip-inactivo">Inactivo</span>' : '<span class="chip chip-activo">Activo</span>')}
        ${td("Acciones", u.id === perfil.id ? "—" : `<div class="acciones-celda">
          <button class="btn btn-chico" data-accion="editar" data-id="${esc(u.id)}">Cambiar rol</button>
          <button class="btn btn-chico" data-accion="estado" data-id="${esc(u.id)}">${u.activo === false ? "Activar" : "Desactivar"}</button></div>`)}
      </tr>`).join("");
  }

  const opcionesRol = ["admin", "recepcionista", "entrenador", "pendiente"].map((r) => ({ value: r, label: ROLES[r] }));
  const opcionesEntrenador = () => entrenadores.filter((e) => e.estado === "activo").map((e) => ({ value: e.id, label: `${e.nombre} (${e.identificacion})` }));

  function validarRol(d) {
    if (d.rol === "entrenador" && !d.entrenadorId) return "Para el rol Entrenador debes vincular un registro de entrenador.";
    return null;
  }

  function formularioEditar(u, contenedor, perfil) {
    abrirFormulario({
      titulo: `Rol de ${u.nombre}`,
      valores: u,
      campos: [
        { name: "rol", label: "Rol", type: "select", required: true, placeholderOpcion: false, options: opcionesRol },
        { name: "entrenadorId", label: "Registro de entrenador", type: "select", options: opcionesEntrenador(),
          help: "Solo para el rol Entrenador: define qué miembros verá." }
      ],
      validar: validarRol,
      onGuardar: async (d) => {
        await updateDoc(doc(db, "usuarios", u.id), {
          rol: d.rol, entrenadorId: d.rol === "entrenador" ? d.entrenadorId : "", actualizadoEn: serverTimestamp()
        });
        aviso("Rol actualizado. El cambio aplica la próxima vez que la persona abra el panel.");
        await cargar(contenedor, perfil);
      }
    });
  }

  function formularioNuevo(contenedor, perfil) {
    abrirFormulario({
      titulo: "Crear cuenta de personal",
      valores: { rol: "recepcionista" },
      campos: [
        { name: "nombre", label: "Nombre completo", required: true, maxlength: 80, full: true },
        { name: "correo", label: "Correo", type: "email", required: true },
        { name: "clave", label: "Contraseña temporal", type: "password", required: true, minlength: 6, help: "Mínimo 6 caracteres. Compártela de forma segura." },
        { name: "rol", label: "Rol", type: "select", required: true, placeholderOpcion: false, options: opcionesRol.filter((o) => o.value !== "pendiente") },
        { name: "entrenadorId", label: "Registro de entrenador", type: "select", options: opcionesEntrenador() }
      ],
      validar: validarRol,
      onGuardar: async (d) => {
        await crearCuentaPersonal({ nombre: d.nombre, correo: d.correo.toLowerCase(), clave: d.clave, rol: d.rol, entrenadorId: d.entrenadorId });
        aviso(`Cuenta creada para ${d.correo}.`);
        await cargar(contenedor, perfil);
      }
    });
  }

  async function cambiarEstado(u, contenedor, perfil) {
    const activar = u.activo === false;
    if (!(await confirmar(activar ? `¿Activar la cuenta de ${u.nombre}?` : `¿Desactivar la cuenta de ${u.nombre}? No podrá entrar al panel.`,
      { titulo: activar ? "Activar cuenta" : "Desactivar cuenta", textoSi: activar ? "Activar" : "Desactivar", peligro: !activar }))) return;
    try {
      await updateDoc(doc(db, "usuarios", u.id), { activo: activar, actualizadoEn: serverTimestamp() });
      aviso(activar ? "Cuenta activada." : "Cuenta desactivada.");
      await cargar(contenedor, perfil);
    } catch (err) {
      aviso(mensajeError(err), "error");
    }
  }

  /* ---------------------------- Datos de prueba ---------------------------- */
  async function cargarDemo(perfil) {
    const hoy = hoyISO();
    // Solo crea lo que no existe: los registros de prueba no se duplican ni se sobrescriben.
    const g = async (col, id, datos) => {
      const ref = doc(db, col, id);
      if ((await getDoc(ref)).exists()) return;
      await setDoc(ref, { ...datos, creadoEn: serverTimestamp() });
    };

    const planes = {
      "demo-plan-mensual":   { nombre: "Mensual",          duracion: 1,  unidad: "meses", precio: 90000,  descripcion: "Acceso ilimitado a sala de máquinas y clases grupales.", activo: true },
      "demo-plan-trimestre": { nombre: "Trimestral",       duracion: 3,  unidad: "meses", precio: 240000, descripcion: "Acceso ilimitado + 1 valoración física mensual.", activo: true },
      "demo-plan-quincena":  { nombre: "Quincenal",        duracion: 15, unidad: "dias",  precio: 50000,  descripcion: "Acceso a sala de máquinas por 15 días.", activo: true },
      "demo-plan-dia":       { nombre: "Pase de un día",   duracion: 1,  unidad: "dias",  precio: 12000,  descripcion: "Ingreso por un día.", activo: true }
    };
    const entrenadoresDemo = {
      "80000001": { identificacion: "80000001", nombre: "Andrés Felipe Mora", telefono: "3001112233", especialidad: "Musculación", correo: "andres.mora@gym.test", estado: "activo" },
      "80000002": { identificacion: "80000002", nombre: "Camila Ruiz Ortega", telefono: "3004445566", especialidad: "Funcional", correo: "camila.ruiz@gym.test", estado: "activo" }
    };
    const miembrosDemo = [
      ["9000000001", "Laura", "Gómez Pérez", "80000001"],
      ["9000000002", "Santiago", "Rojas Díaz", "80000001"],
      ["9000000003", "Valentina", "Herrera Castro", "80000002"],
      ["9000000004", "Juan Pablo", "Martínez León", "80000002"],
      ["9000000005", "María José", "Cárdenas Ríos", ""],
      ["9000000006", "Daniel", "Suárez Mejía", "80000001"]
    ];
    // Membresías: [miembro, plan, inicio] → estado esperado
    const membresiasDemo = [
      ["9000000001", "demo-plan-mensual",   sumarDias(hoy, -10)],   // vigente (> 7 días)
      ["9000000002", "demo-plan-mensual",   sumarDias(hoy, -26)],   // por vencer (≈ 4 días)
      ["9000000003", "demo-plan-quincena",  sumarDias(hoy, -40)],   // vencida
      ["9000000004", "demo-plan-trimestre", sumarDias(hoy, -5)],    // vigente
      ["9000000006", "demo-plan-quincena",  sumarDias(hoy, -9)]     // por vencer (≈ 5 días)
      // 9000000005 queda sin membresía
    ];

    const tareas = [];
    for (const [id, p] of Object.entries(planes)) tareas.push(g("planes", id, p));
    for (const [id, e] of Object.entries(entrenadoresDemo)) tareas.push(g("entrenadores", id, e));
    for (const [doc_, nombres, apellidos, entrenadorId] of miembrosDemo) {
      tareas.push(g("miembros", doc_, {
        documento: doc_, nombres, apellidos, telefono: "300" + doc_.slice(-7), correo: `${normalizar(nombres).split(" ")[0]}.${doc_.slice(-2)}@correo.test`,
        fechaRegistro: sumarDias(hoy, -60), fechaNacimiento: "1995-06-15", entrenadorId, observaciones: "", activo: true
      }));
    }
    await Promise.all(tareas);

    const tareas2 = [];
    membresiasDemo.forEach(([miembroId, planId, inicio], i) => {
      const plan = planes[planId];
      const m = miembrosDemo.find((x) => x[0] === miembroId);
      const nombre = `${m[1]} ${m[2]}`;
      const idMem = `demo-mem-${i + 1}`;
      tareas2.push(g("membresias", idMem, {
        miembroId, miembroNombre: nombre, planId, planNombre: plan.nombre, duracion: plan.duracion, unidad: plan.unidad,
        precio: plan.precio, fechaInicio: inicio, fechaFin: calcularFechaFin(inicio, plan.duracion, plan.unidad), anulada: false, creadoPor: perfil.id
      }));
      tareas2.push(g("pagos", `demo-pago-${i + 1}`, {
        miembroId, miembroNombre: nombre, membresiaId: idMem, valor: plan.precio, fecha: inicio, hora: "08:30:00",
        metodo: ["Efectivo", "Transferencia", "Tarjeta débito"][i % 3], concepto: `Membresía ${plan.nombre}`, registradoPor: perfil.id
      }));
    });
    tareas2.push(g("pagos", "demo-pago-extra", {
      miembroId: "9000000005", miembroNombre: "María José Cárdenas Ríos", membresiaId: "", valor: 12000, fecha: hoy,
      hora: horaActual(), metodo: "Nequi / Daviplata", concepto: "Pase de un día", registradoPor: perfil.id
    }));
    tareas2.push(g("rutinas", "demo-rutina-1", {
      nombre: "Fuerza tren inferior", objetivo: "Hipertrofia", descripcion: "Calentar 10 minutos. Descanso de 90 s entre series.",
      fechaAsignacion: sumarDias(hoy, -7), miembroId: "9000000001", miembroNombre: "Laura Gómez Pérez", entrenadorId: "80000001",
      ejercicios: [
        { nombre: "Sentadilla con barra", series: 4, repeticiones: 10, duracion: "" },
        { nombre: "Prensa de piernas", series: 3, repeticiones: 12, duracion: "" },
        { nombre: "Bicicleta estática", series: 0, repeticiones: 0, duracion: "15 min" }
      ], creadoPor: perfil.id
    }));
    [[-30, 68.5], [-15, 67.6], [-1, 66.9]].forEach(([dias, peso], i) => tareas2.push(g("mediciones", `demo-med-${i + 1}`, {
      miembroId: "9000000001", miembroNombre: "Laura Gómez Pérez", entrenadorId: "80000001", fecha: sumarDias(hoy, dias),
      peso, estatura: 165, grasa: 27 - i, cintura: 76 - i, observaciones: i === 0 ? "Valoración inicial" : "Control quincenal", registradoPor: perfil.id
    })));
    await Promise.all(tareas2);
  }

  return { render };
})();

/* =====================================================================
 *  6. PANTALLA DE ACCESO (login, registro, recuperar contraseña)
 * ===================================================================== */
const Acceso = (() => {
  const $ = (id) => document.getElementById(id);
  const MOTIVOS = {
    pendiente: ["Tu cuenta está pendiente de aprobación. Un administrador debe asignarte un rol.", "aviso"],
    inactivo: ["Tu cuenta está desactivada. Comunícate con el administrador.", "error"],
    sinperfil: ["Tu usuario no tiene un perfil en el sistema. Comunícate con el administrador.", "error"],
    error: ["No se pudo cargar tu perfil. Revisa tu conexión e inténtalo de nuevo.", "error"]
  };

  function mostrar(texto, tipo = "error") {
    $("mensaje").textContent = texto;
    $("mensaje").className = `mensaje mensaje-${tipo}`;
    $("mensaje").hidden = false;
  }
  function mostrarMotivo(motivo) { if (MOTIVOS[motivo]) mostrar(...MOTIVOS[motivo]); }

  function validar(form) {
    if (form.checkValidity()) return true;
    const campo = form.querySelector(":invalid");
    mostrar(`${form.querySelector(`label[for="${campo.id}"]`).textContent}: ${campo.validationMessage}`);
    campo.focus();
    return false;
  }

  function iniciar() {
    if (!configurado) $("avisoConfig").hidden = false;

    document.querySelectorAll("[data-pestana]").forEach((b) => b.addEventListener("click", () => {
      const registro = b.dataset.pestana === "registro";
      document.querySelectorAll("[data-pestana]").forEach((x) => {
        x.classList.toggle("activa", x === b);
        x.setAttribute("aria-selected", x === b);
      });
      $("formIngresar").hidden = registro;
      $("formRegistro").hidden = !registro;
      $("mensaje").hidden = true;
    }));

    // Iniciar sesión: el cambio de sesión lo atiende el arranque (sección 7).
    $("formIngresar").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("mensaje").hidden = true;
      if (!validar(e.target)) return;
      await conCarga(e.target.querySelector('button[type="submit"]'), async () => {
        try {
          await iniciarSesion($("correo").value.trim(), $("clave").value);
        } catch (err) {
          mostrar(mensajeError(err));
        }
      });
    });

    // Crear cuenta (queda con rol "pendiente")
    $("formRegistro").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("mensaje").hidden = true;
      if (!validar(e.target)) return;
      if ($("regClave").value !== $("regClave2").value) return mostrar("Las contraseñas no coinciden.");
      await conCarga(e.target.querySelector('button[type="submit"]'), async () => {
        Arranque.registrando = true;
        try {
          await registrarse($("regNombre").value.trim(), $("regCorreo").value.trim(), $("regClave").value);
          e.target.reset();
          document.querySelector('[data-pestana="ingresar"]').click();
          mostrar("Cuenta creada. Un administrador debe asignarte un rol antes de que puedas ingresar.", "ok");
        } catch (err) {
          mostrar(mensajeError(err));
        } finally {
          Arranque.registrando = false;
        }
      });
    });

    $("btnOlvide").addEventListener("click", async () => {
      const correo = $("correo").value.trim();
      if (!correo) return mostrar("Escribe tu correo arriba y vuelve a pulsar «¿Olvidaste tu contraseña?».", "aviso");
      try {
        await recuperarClave(correo);
        mostrar("Si el correo está registrado, recibirás un enlace para cambiar la contraseña.", "ok");
      } catch (err) {
        mostrar(mensajeError(err));
      }
    });
  }

  return { iniciar, mostrarMotivo };
})();

/* =====================================================================
 *  7. ARRANQUE Y NAVEGACIÓN
 *  - Sin sesión: se muestra la pantalla de acceso.
 *  - Con sesión y rol válido: se muestra el panel con el menú del rol.
 *  - Cada módulo se abre con #ruta (#miembros, #pagos, …).
 * ===================================================================== */
const RUTAS = {
  inicio:       { modulo: Panel,        titulo: "Inicio",           icono: "▦",  permiso: "inicio" },
  miembros:     { modulo: Miembros,     titulo: "Miembros",         icono: "👥", permiso: "miembros.ver" },
  membresias:   { modulo: Membresias,   titulo: "Membresías",       icono: "🪪", permiso: "membresias.ver" },
  pagos:        { modulo: Pagos,        titulo: "Pagos",            icono: "💳", permiso: "pagos.ver" },
  asistencias:  { modulo: Asistencias,  titulo: "Asistencia",       icono: "✅", permiso: "asistencias.ver" },
  rutinas:      { modulo: Rutinas,      titulo: "Rutinas",          icono: "📋", permiso: "rutinas.ver" },
  progreso:     { modulo: Progreso,     titulo: "Progreso",         icono: "📈", permiso: "progreso.ver" },
  reportes:     { modulo: Reportes,     titulo: "Reportes",         icono: "📊", permiso: "reportes.ver" },
  planes:       { modulo: Planes,       titulo: "Planes",           icono: "🏷️", permiso: "planes.ver" },
  entrenadores: { modulo: Entrenadores, titulo: "Entrenadores",     icono: "🏋️", permiso: "entrenadores.ver" },
  usuarios:     { modulo: Usuarios,     titulo: "Usuarios y roles", icono: "🔐", permiso: "usuarios.ver" }
};

const Arranque = {
  registrando: false,
  contexto: null,
  navegacion: 0,

  pantalla(cual) {
    document.getElementById("verificando").hidden = cual !== "verificando";
    document.getElementById("pantallaAcceso").hidden = cual !== "acceso";
    document.getElementById("app").hidden = cual !== "app";
  },

  /** Se ejecuta cada vez que cambia la sesión (entra, sale o expira). */
  async cambioDeSesion(usuario) {
    if (Arranque.registrando) return;        // durante el registro la sesión es temporal
    if (!usuario) {
      Arranque.contexto = null;
      Arranque.pantalla("acceso");
      document.title = "Ingresar · GymControl";
      return;
    }
    Arranque.pantalla("verificando");
    let perfil;
    try {
      perfil = await obtenerPerfil(usuario.uid);
    } catch (err) {
      console.error(err);
      await signOut(auth);
      return Acceso.mostrarMotivo("error");
    }
    if (!perfil || perfil.activo === false || !["admin", "recepcionista", "entrenador"].includes(perfil.rol)) {
      await signOut(auth);
      return Acceso.mostrarMotivo(!perfil ? "sinperfil" : perfil.activo === false ? "inactivo" : "pendiente");
    }
    Arranque.contexto = { usuario, perfil };
    Arranque.armarPanel(perfil, usuario);
    Arranque.pantalla("app");
    Arranque.navegar();
  },

  armarPanel(perfil, usuario) {
    document.getElementById("nombreUsuario").textContent = perfil.nombre || usuario.email;
    const chip = document.getElementById("rolUsuario");
    chip.textContent = ROLES[perfil.rol];
    chip.className = `chip chip-rol-${perfil.rol}`;
    // Menú: solo las opciones que el rol tiene permitidas.
    document.getElementById("menu").innerHTML = Object.entries(RUTAS)
      .filter(([, r]) => puede(perfil, r.permiso))
      .map(([clave, r]) => `<a href="#${clave}" data-ruta="${clave}"><span class="menu-icono" aria-hidden="true">${r.icono}</span>${esc(r.titulo)}</a>`)
      .join("");
  },

  async navegar() {
    if (!Arranque.contexto) return;
    const vista = document.getElementById("vista");
    const [clave, parametro] = decodeURIComponent(location.hash.slice(1) || "inicio").split("/");
    const ruta = RUTAS[clave];
    const id = ++Arranque.navegacion;
    document.querySelectorAll("#menu a").forEach((a) => a.classList.toggle("activo", a.dataset.ruta === clave));

    if (!ruta) return location.replace("#inicio");
    // Control de acceso en la interfaz (las reglas de Firestore también lo validan).
    if (!puede(Arranque.contexto.perfil, ruta.permiso)) {
      document.getElementById("tituloVista").textContent = "Acceso denegado";
      vista.innerHTML = `<section class="tarjeta"><h2>Acceso denegado</h2>
        <p>Tu rol (<strong>${esc(ROLES[Arranque.contexto.perfil.rol])}</strong>) no tiene permiso para ver este módulo.</p>
        <a class="btn" href="#inicio">Volver al inicio</a></section>`;
      return;
    }
    document.getElementById("tituloVista").textContent = ruta.titulo;
    document.title = `${ruta.titulo} · GymControl`;
    vista.innerHTML = "";
    try {
      await ruta.modulo.render(vista, { ...Arranque.contexto, parametro });
      if (id === Arranque.navegacion) vista.focus({ preventScroll: true });
    } catch (err) {
      console.error(err);
      if (id !== Arranque.navegacion) return;
      vista.innerHTML = `<section class="tarjeta"><h2>No se pudo cargar el módulo</h2>
        <p class="texto-error">${esc(mensajeError(err))}</p>
        <button class="btn" onclick="location.reload()">Reintentar</button></section>`;
    }
  },

  iniciar() {
    Acceso.iniciar();

    document.getElementById("btnSalir").addEventListener("click", async () => {
      if (await confirmar("¿Deseas cerrar la sesión?", { titulo: "Cerrar sesión", textoSi: "Cerrar sesión" })) {
        await cerrarSesion();
      }
    });

    // Menú en celular
    const lateral = document.getElementById("lateral");
    const cortina = document.getElementById("cortina");
    const alternarMenu = (abrir) => { lateral.classList.toggle("abierto", abrir); cortina.hidden = !abrir; };
    document.getElementById("btnMenu").addEventListener("click", () => alternarMenu(!lateral.classList.contains("abierto")));
    cortina.addEventListener("click", () => alternarMenu(false));
    document.getElementById("menu").addEventListener("click", () => alternarMenu(false));

    window.addEventListener("hashchange", () => Arranque.navegar());
    onAuthStateChanged(auth, (usuario) => Arranque.cambioDeSesion(usuario));
  }
};

Arranque.iniciar();
