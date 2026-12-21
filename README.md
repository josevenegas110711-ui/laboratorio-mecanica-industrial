# Laboratorio Virtual de Mecánica Industrial

Educación Técnico-Profesional · Mención Máquinas y Herramientas

**[Abrir el laboratorio](https://josevenegas110711-ui.github.io/laboratorio-mecanica-industrial/)** · [Torno paralelo](https://josevenegas110711-ui.github.io/laboratorio-mecanica-industrial/#torno) · [Fresadora vertical](https://josevenegas110711-ui.github.io/laboratorio-mecanica-industrial/#fresadora)

Arrastra el modelo para girarlo. Elige una pieza o su nombre para ver su función. Usa la vista explosionada para separar los conjuntos y pulsa Reproducir para volver a ensamblarlos y observar el movimiento.

## Sesión sugerida de 45 minutos

1. **5 min** · Pregunta al curso qué gira en cada máquina.
2. **15 min** · Forma parejas. Una persona manipula el modelo y la otra dibuja los movimientos. Cambien de rol con la segunda máquina.
3. **10 min** · Resuelvan los cálculos y expliquen qué ocurre al duplicar las revoluciones con avance por vuelta constante.
4. **10 min** · Cada estudiante responde las dos evaluaciones y registra los resultados en su cuaderno.
5. **5 min** · Revisen la diferencia entre giro y avance con los esquemas.

Para evaluar cada esquema, asigna un punto por rotular correctamente tres componentes, uno por indicar el giro y otro por representar el avance. Máximo de tres puntos por máquina.

El avance y el último puntaje de práctica por máquina se guardan en la cuenta de cada estudiante. El administrador puede consultar los resultados de los estudiantes. No son calificaciones oficiales: los controles de respuesta y las marcas de actividad se ejecutan en el navegador.

Los modelos son esquemáticos. La vista explosionada indica agrupaciones funcionales y no representa una secuencia de desmontaje. Las actividades se realizan solo en pantalla.

## Acceso y códigos QR

El acceso autenticado y la sincronización del avance requieren conexión a Internet. Selecciona una máquina y pulsa Código QR para imprimir o descargar su enlace. Los QR apuntan a este sitio de GitHub Pages y requieren conexión al escanearlos. Si se cambia el dominio o el nombre del repositorio, se deben actualizar las dos matrices QR en el código.

## Configuración inicial (administrador)

**No publicar esta versión en main hasta probar los correos y la configuración de Auth.** El proyecto Supabase y las políticas de base de datos ya están configurados; el URL y la clave publicable están conectados en el código.

1. El proyecto dedicado de Supabase ya existe y la migración `supabase/schema.sql` se aplicó. No vuelvas a ejecutarla en ese proyecto. La base de datos pasó pruebas de aislamiento de estudiantes y acceso de administrador.
2. En Authentication permite el registro por email y habilita la confirmación de correo. Configura el proveedor SMTP para el volumen esperado de estudiantes: el SMTP de prueba de Supabase solo permite correos de miembros de la organización. En URL Configuration establece Site URL y Redirect URLs a `https://josevenegas110711-ui.github.io/laboratorio-mecanica-industrial/` (y agrega explícitamente una URL local/de prueba si la usarás).
3. La Project URL y la API key publicable ya están conectadas en `auth-config.js`. **Nunca uses una clave secret ni service_role y nunca publiques contraseñas.**
4. Sirve el sitio localmente para probar, por ejemplo `python3 -m http.server 8000`. Para confirmar correos / recuperar contraseña en local, configura `http://localhost:8000/` como Redirect URL. Registra la cuenta docente y confirma su correo.
5. El primer administrador tiene una invitación privada reservada en la base de datos que se consume cuando confirma su correo. Para otros docentes, asigna el rol administrador desde SQL Editor (reemplaza el correo por el de la cuenta docente confirmada):
   ```sql
   update public.profiles set role='admin'
   where id=(select id from auth.users where email='CORREO_DOCENTE' and email_confirmed_at is not null);
   ```
   Cierra sesión y vuelve a ingresarla. No existe un selector público para asignar el rol de administrador.
6. Prueba con una segunda cuenta de estudiante: debe ver sus propios datos únicamente; el panel Administración debe aparecer solo para el administrador. Revisa las políticas RLS antes de publicar.
7. Publica los archivos en GitHub Pages una vez verificados los accesos.

### Alcance y privacidad

- Estudiantes: autorregistro, inicio/cierre de sesión, recuperación de contraseña, guías, simuladores, evaluaciones y avance sincronizado.
- Administradores: listado de estudiantes por nombre, avance anual, últimos puntajes y actividad reciente; acceso al flujo existente de publicación de documentos mediante GitHub.
- La asignación de administradores requiere acceso de propietario al proyecto Supabase. El navegador no puede cambiar roles.
- Los resultados son formativos y los estudiantes pueden modificar sus propios datos de práctica por API; no usar como registro oficial de notas. Los archivos estáticos del repositorio y las respuestas incluidas en JavaScript siguen siendo públicos.
- Los antiguos datos locales no se importan porque no tienen una identidad verificable. No incluyen cuentas ni datos centrales.
- Para uso escolar, verifica consentimiento, retención de datos y políticas institucionales; no publiques datos personales en GitHub.
- Si se activa el registro libre, cualquier correo confirmado puede registrarse como estudiante. Para limitarlo al alumnado de una institución, se necesita una política de admisión adicional.
