# GymControl — Sistema web de gestión de gimnasio

Proyecto final ADSO (SENA). Aplicación web para administrar un gimnasio: miembros, entrenadores, planes, membresías, pagos, asistencia, rutinas y progreso, con inicio de sesión y permisos por rol.

**Tecnologías:** HTML5, CSS3, JavaScript, Firebase Authentication y Cloud Firestore.

## Archivos

| Archivo | Contenido |
|---|---|
| `index.html` | Única página: pantalla de ingreso/registro y panel principal |
| `styles.css` | Estilos responsive (computador, tableta y celular) |
| `app.js` | Toda la lógica: configuración de Firebase, roles y los 11 módulos |
| `firestore.rules` | Reglas de seguridad de Firestore (se pegan en la consola de Firebase) |
| `firestore.indexes.json` | Índices (vacío: no se necesitan índices compuestos) |
| `EVIDENCIAS.md` | Guion de pruebas de los requisitos RF-01 a RF-14 |

La configuración de Firebase está al inicio de `app.js` (`firebaseConfig`).

## Cómo ejecutarlo

- **GitHub Pages (recomendado):** ver la sección siguiente.
- **En tu computador:** abre `index.html` con *Live Server* de VS Code. Como la app usa scripts normales (no módulos), también puede abrirse con doble clic. Si en ese caso no inicia sesión, usa Live Server.

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub, por ejemplo `gym-control`. Puede ser público.
2. Sube los archivos con **Add file → Upload files**: arrastra `index.html`, `styles.css`, `app.js`, `firestore.rules`, `README.md` y `EVIDENCIAS.md`. Pulsa **Commit changes**.
3. Ve a **Settings → Pages**. En *Branch* elige **main** y la carpeta **/(root)**, y pulsa **Save**.
4. Espera uno o dos minutos. La dirección queda así: `https://TU-USUARIO.github.io/gym-control/`.
5. En Firebase Console, ve a **Authentication → Configuración → Dominios autorizados → Agregar dominio** y escribe `TU-USUARIO.github.io`.

## Configurar Firebase (una sola vez)

1. **Authentication → Método de acceso:** habilita **Correo electrónico/contraseña**.
2. **Firestore Database → Crear base de datos:** elige el modo de producción.
3. **Firestore → Reglas:** borra lo que haya, pega el contenido de `firestore.rules` y pulsa **Publicar**.
4. **Primer administrador:**
   - En la app, ve a **Crear cuenta** y regístrate.
   - En Firebase, ve a **Authentication → Usuarios** y copia tu **UID**.
   - Ve a **Firestore → usuarios → (tu UID)** y cambia el campo `rol` de `pendiente` a `admin`.
   - Vuelve a la app e inicia sesión.
5. **Datos de prueba:** en la app, entra a **Usuarios y roles → Cargar datos de demostración**. Luego crea las cuentas de recepcionista y entrenador con **Crear cuenta de personal**. Al entrenador vincúlalo con *Andrés Felipe Mora (80000001)*.

Las colecciones (`usuarios`, `miembros`, `planes`, `membresias`, `pagos`, `asistencias`, `entrenadores`, `rutinas`, `mediciones`) se crean solas cuando la app guarda el primer dato. No hay que crearlas a mano.

## Roles y permisos

Se aplican en la interfaz (tabla `PERMISOS` en `app.js`) y otra vez en el servidor (`firestore.rules`).

| Módulo / operación | Administrador | Recepcionista | Entrenador |
|---|:-:|:-:|:-:|
| Panel de indicadores | ✔ | ✔ | Propio |
| Miembros: consultar | ✔ | ✔ | Solo asignados |
| Miembros: crear, editar, activar/desactivar | ✔ | ✔ | ✘ |
| Miembros: eliminar | ✔ | ✘ | ✘ |
| Entrenadores | ✔ | Solo lectura | Solo su registro |
| Planes: consultar | ✔ | ✔ | ✘ |
| Planes: crear, editar, eliminar | ✔ | ✘ | ✘ |
| Membresías: asignar | ✔ | ✔ | ✘ |
| Membresías: anular | ✔ | ✘ | ✘ |
| Pagos: registrar y consultar | ✔ | ✔ | ✘ |
| Pagos: eliminar | ✔ | ✘ | ✘ |
| Asistencia | ✔ | ✔ | ✘ |
| Rutinas y progreso | ✔ | ✘ | Solo sus miembros |
| Reportes y CSV | ✔ | ✔ | ✘ |
| Usuarios y roles | ✔ | ✘ | ✘ |

Las cuentas creadas desde **Crear cuenta** quedan como *pendientes* y no pueden entrar hasta que el administrador les asigne un rol.

## Reglas de negocio

- **Vencimiento:** fecha de inicio + duración del plan − 1 día. Ese es el último día con acceso.
- **Estados de la membresía:**
  - Vigente.
  - Por vencer (vence en los próximos 7 días).
  - Vencida.
  - Programada (todavía no inicia).
  - Anulada.
  - Sin membresía.
- Un miembro no puede tener dos membresías con fechas que se crucen.
- **Asistencia:** solo con membresía vigente y miembro activo, y **una entrada por día**. El ID `documento_fecha` lo garantiza también en el servidor.
- **Pagos:** el valor debe ser mayor que cero. Son operaciones demostrativas, sin pasarela de pagos real.
- Las mediciones no se modifican: el historial nunca se sobrescribe.
- Un miembro con membresías o pagos no se elimina: se desactiva.

## Seguridad

- Las contraseñas las maneja Firebase Authentication y nunca se guardan en Firestore.
- Las reglas de Firestore validan el rol, los campos y los tipos de dato, y bloquean todo lo que no esté permitido.
- Todo texto que viene de la base de datos se escapa antes de mostrarse, para evitar XSS.
- El CSV exportado está protegido contra la inyección de fórmulas.
