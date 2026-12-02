# Cuenta opcional de VapeFree · Supabase Free

La aplicación funciona sin cuenta aunque no exista ninguna variable de Supabase. Se usa el plan **Free**, sin activar complementos, Realtime, cron, Storage ni funciones Edge de pago. El proyecto Free puede pausarse por inactividad; en ese caso el usuario conserva su progreso local y la sincronización muestra el error sin borrarlo.

## Activar el proyecto

1. En un proyecto Free, ejecutar [la migración SQL](supabase/migrations/202612030001_user_progress.sql) desde SQL Editor o mediante la herramienta de migraciones de Supabase. No ejecutar sobre una tabla propia que tenga el mismo nombre sin revisar antes su esquema.
2. En **Authentication → URL Configuration**, indicar como Site URL `https://vapefree-opal.vercel.app` y autorizar exactamente estos Redirect URLs:
   - `https://vapefree-opal.vercel.app/`
   - `http://127.0.0.1:5173/`
   - `http://localhost:5173/` si se usa esa dirección para desarrollo.
   No usar comodines globales para los dominios de retorno.
3. En Google Cloud Console, configurar la pantalla de consentimiento y crear un cliente OAuth de tipo aplicación web. Registrar como origen autorizado `https://vapefree-opal.vercel.app` y como URI de retorno la URL **del proyecto de Supabase**: `https://fpnnpgcscoilckbbiawm.supabase.co/auth/v1/callback`. Para otro proyecto, usar su propia URL de callback.
4. En **Authentication → Sign In / Providers → Google**, introducir el client ID y el client secret del cliente de Google, y habilitar Google. Mantener el secret solo en Google/Supabase; no ponerlo en archivos del proyecto, Vercel ni el chat. Durante la fase Testing de Google, añadir las cuentas de prueba; para público general, completar la publicación/verificación que Google requiera.
5. Configurar `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en Vercel y desplegar de nuevo. Solo se admite la clave `sb_publishable_...`: el build rechaza claves secretas. La URL y la clave publicable son públicas por diseño; el aislamiento lo aplican Auth y SQL.

Guías oficiales: [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [redirects](https://supabase.com/docs/guides/auth/redirect-urls), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [pausa en Free](https://supabase.com/docs/guides/platform/free-project-pausing).

## Desarrollo local

Copiar `.env.example` a `.env.local` y rellenar únicamente los dos valores públicos. `.env.local` se excluye de Git y del despliegue. Si se omiten ambos valores, la aplicación queda en modo local. El build solo expone esos dos valores, no el resto del entorno.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

El SDK oficial de Supabase se incluye en el paquete generado; no se descarga de un CDN durante el uso. El servidor de desarrollo sirve únicamente `dist/`, sin exponer `.env.local` ni el código de infraestructura. Reiniciar el servidor tras cambiar los fuentes o la configuración.

## Datos y consentimiento

- Un visitante conserva `localStorage['vapefree']`. Iniciar sesión no lo envía a Supabase.
- Tras entrar, el usuario elige vincular el progreso local o continuar con el de la cuenta. Las sustituciones con datos existentes requieren confirmación y se ofrecen descargas de ambas versiones.
- Cada cuenta usa una copia local separada `vapefree-account:<user-id>`. Los tokens de acceso se guardan por el SDK y nunca forman parte de los JSON de respaldo del progreso.
- El documento sincronizado incluye perfil, motivo personal, antojos, diario, intentos, meta, plan y preferencias. Se sincroniza después de cada edición, agrupando cambios durante 700 ms. El contador visual no genera escrituras por segundo.
- Al abrir o recuperar el foco se consulta la nube. Sin conexión se conserva un borrador local pendiente. La app no afirma que esté sincronizado mientras haya errores.
- Al cerrar sesión con todo sincronizado se retiran las copias de la cuenta de ese navegador. Si hay cambios pendientes se avisa y se conservan para el próximo acceso. El modo sin cuenta vuelve a su propio progreso.

## Conflictos y borrado

La tabla almacena un documento por usuario y una revisión. `save_progress` usa la identidad del token y una actualización condicional atómica: no permite enviar un `user_id` arbitrario ni reemplazar una revisión antigua silenciosamente. Un conflicto conserva el borrador local y pide elegir una versión; no hay una combinación automática de historiales.

Al sustituir un borrador de cuenta se conserva una copia recuperable local bajo `vapefree-recovery:<user-id>`; al sustituir la nube, `vapefree-recovery-cloud:<user-id>`. Se borran al cerrar una sesión sincronizada. Las descargas explícitas siguen siendo el mecanismo de respaldo del usuario.

Borrar el progreso guarda un documento nulo con una revisión nueva: un dispositivo antiguo no puede restaurarlo automáticamente. El borrado no elimina la identidad de Google/Supabase ni el progreso independiente de invitado. Si el dispositivo está sin conexión, el borrado queda pendiente y se comunica como tal.

## Seguridad y comprobación

La tabla tiene RLS habilitada y forzada. `anon` no tiene acceso; `authenticated` solo puede leer su propia fila. Las escrituras directas a la tabla están revocadas. La única función de escritura requiere sesión no anónima, fija `search_path`, obtiene el propietario con `auth.uid()` y aplica control de revisión. No existe ninguna clave de administración en el cliente.

`tests-security.mjs` ejecuta la migración en PostgreSQL embebido y verifica denegación de invitados, separación entre dos usuarios, bloqueo de escrituras directas, conflictos y borrado. Esto prueba el SQL; antes de dar el login real por terminado también hay que comprobar una vuelta completa de Google y la sincronización en dos navegadores contra el proyecto desplegado.
