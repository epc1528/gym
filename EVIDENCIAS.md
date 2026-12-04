# Guion de pruebas y evidencias (RF-01 a RF-14)

Sigue estos pasos con la aplicación publicada (por ejemplo en GitHub Pages) y Firebase configurado (ver README) y toma las capturas indicadas con 📸.

**Antes de empezar:**
1. Ten tres cuentas listas: **admin**, **recepcionista** y **entrenador**. El entrenador debe estar vinculado a *Andrés Felipe Mora (80000001)*.
2. Pulsa **Usuarios y roles → Cargar datos de demostración**.

Con los datos de demostración, el estado esperado es:

| Miembro | Documento | Entrenador | Membresía |
|---|---|---|---|
| Laura Gómez Pérez | 9000000001 | Andrés | Vigente (vence en más de 7 días) |
| Santiago Rojas Díaz | 9000000002 | Andrés | **Por vencer** (dentro de 7 días) |
| Valentina Herrera Castro | 9000000003 | Camila | **Vencida** |
| Juan Pablo Martínez León | 9000000004 | Camila | Vigente |
| María José Cárdenas Ríos | 9000000005 | — | Sin membresía |
| Daniel Suárez Mejía | 9000000006 | Andrés | **Por vencer** |

---

## RF-01 Autenticación y roles
1. Inicia sesión como **admin**: el menú muestra 11 opciones. 📸 Menú del administrador.
2. Cierra sesión. Inicia como **recepcionista**: el menú muestra Inicio, Miembros, Membresías, Pagos, Asistencia, Reportes y Planes. 📸
3. Cierra sesión. Inicia como **entrenador**: el menú muestra Inicio, Miembros, Rutinas y Progreso. 📸
4. Con el recepcionista, agrega `#usuarios` al final de la dirección (por ejemplo `.../index.html#usuarios`): aparece **Acceso denegado**. 📸
5. Cierra sesión y abre `index.html#miembros`: se muestra la pantalla de ingreso, no el panel. 📸
6. Extra: regístrate desde **Crear cuenta** e intenta entrar. Aparece "pendiente de aprobación". 📸

## RF-02 Gestión de miembros
1. **Miembros → + Nuevo miembro**: documento `1020304050`, nombres, apellidos, teléfono y correo. Pulsa Guardar. 📸
2. Búscalo por documento. 📸
3. Pulsa **Editar** y cambia el teléfono. 📸 Captura también el documento en *Firestore → miembros → 1020304050*.
4. Crea otro miembro con el mismo documento `1020304050`. Aparece el mensaje "Ya existe un miembro con el documento…". 📸
5. Pulsa **Desactivar**, luego filtra *Estado del miembro: Inactivos*, y por último **Eliminar** (solo el administrador lo ve). 📸
6. Intenta eliminar a Laura: el sistema lo impide porque tiene historial y sugiere desactivar.

## RF-03 Gestión de entrenadores (administrador)
1. Crea un entrenador. 📸 Captura la colección *Firestore → entrenadores*.
2. Edita su especialidad o su estado y recarga la página: el cambio persiste. 📸
3. Elimínalo. 📸 Captura Firestore mostrando que el documento ya no está.

## RF-04 Gestión de planes
1. Crea un plan con **duración 0**: el sistema lo rechaza. 📸
2. Crea un plan con **precio −5**: el sistema lo rechaza. 📸
3. Crea un plan válido, edítalo y elimínalo. 📸 Captura el listado.

## RF-05 Asignación de membresías
1. **Membresías → + Asignar membresía**: elige a María José (9000000005) y el plan Mensual.
2. Revisa que la **fecha de vencimiento se calcula sola** (inicio + 1 mes − 1 día) junto con el estado. 📸
3. Marca "Registrar el pago" y guarda. La membresía aparece como **Vigente**. 📸
4. Extra: intenta asignar otra membresía a Laura con fecha de hoy. El sistema la rechaza porque se cruza con la vigente.

## RF-06 Registro de pagos
1. **Pagos → + Registrar pago** con valor **0**: el sistema lo rechaza. 📸
2. Registra un pago válido. 📸
3. Busca al miembro en el historial (o usa **Miembros → Ver**, que muestra el historial de pagos). 📸 Captura también *Firestore → pagos*.

## RF-07 Control de asistencia
1. **Asistencia**: escribe `9000000001` (Laura, vigente) y pulsa Registrar entrada. Aparece "Entrada registrada". 📸
2. Repite con el mismo documento. Aparece "ya registró su entrada hoy". 📸
3. Escribe `9000000003` (Valentina, vencida). Aparece "no tiene membresía vigente". 📸

## RF-08 Búsqueda y filtros
1. **Miembros**: busca `valentina` (encuentra a Valentina Herrera aunque no escribas la tilde). 📸
2. Busca `9000000004`. 📸
3. Filtra *Estado de membresía = Vencida*: sale 1 miembro. Con *Por vencer* salen 2. 📸
4. Pulsa **Limpiar filtros**: vuelven todos.

## RF-09 Alertas de vencimiento
- En **Inicio** o en **Membresías** revisa:
  - *Próximas a vencer* muestra a Santiago y Daniel.
  - *Vencidas* muestra a Valentina.
  - Laura **no** aparece, porque vence en más de 7 días. 📸

## RF-10 Gestión de rutinas
1. Inicia como **entrenador** → **Rutinas → + Nueva rutina**.
2. Elige a Santiago, agrega ejercicios con series y repeticiones, o con duración. 📸
3. La rutina aparece asociada a Santiago. 📸 Captura también *Firestore → rutinas* con el campo `miembroId`.

## RF-11 Seguimiento de progreso
1. Como **entrenador**, en **Progreso** elige a Santiago y registra **dos mediciones con fechas distintas**.
2. El historial aparece en orden cronológico, junto con el gráfico de peso. 📸
3. Intenta registrar otra medición con una fecha que ya existe: el sistema no la sobrescribe.

## RF-12 Panel de indicadores
1. Anota los números de **Inicio**: total de miembros, vigentes, vencidas y pagos del mes. 📸
2. Compáralos con Firestore contando los documentos de `miembros` y `pagos`. 📸
3. Registra un pago o una membresía y vuelve a Inicio: los números cambian. 📸

## RF-13 Reportes y exportación
1. **Reportes**: elige un rango de fechas y pulsa Consultar. 📸
2. Comprueba que el total coincide con la suma de las filas.
3. Pulsa **Exportar CSV** y ábrelo en Excel: tiene las mismas filas y el mismo total. 📸

## RF-14 Seguridad y persistencia
1. 📸 Captura *Firestore → Reglas* con las reglas publicadas.
2. **Operación permitida:** como recepcionista, registra un pago. Funciona.
3. **Operación denegada, de forma directa.** Las reglas se prueban aunque la interfaz oculte el botón:
   1. Inicia sesión como **recepcionista** y abre la consola del navegador (F12 → Console).
   2. Pega este código (crea un plan, algo que solo puede hacer el administrador):
      ```js
      await db.collection("planes").add({ nombre: "Hack", duracion: 1, unidad: "dias", precio: 0, descripcion: "x", activo: true });
      ```
   3. Resultado esperado: `FirebaseError: Missing or insufficient permissions`. 📸
   4. Con el **entrenador**, prueba leer pagos:
      ```js
      await db.collection("pagos").get();
      ```
      Resultado esperado: el mismo error de permisos. 📸
4. **Opcional:** usa el *Simulador de reglas* (Firestore → Reglas → Rules Playground) con el UID de cada rol. 📸
5. **Persistencia:** recarga la página o entra desde otro navegador. Los datos siguen ahí. 📸 Captura *Firestore → Datos* con las 9 colecciones.
