# Activar Administración en MAUP

1. Crea o elige un proyecto de Supabase para MAUP. Habilita el acceso por correo y contraseña, desactiva el registro público y configura una longitud mínima de 15 caracteres.
2. Usa `https://lzenaku.github.io/MAUP/admin/` como URL del sitio en Authentication. En `auth-config.js` publica la URL HTTPS del proyecto y su clave publicable `sb_publishable_`. Guarda las claves secretas, credenciales SMTP y contraseñas fuera del repositorio.
3. Otorga el acceso exclusivamente a las cuentas autorizadas mediante `app_metadata.maup_role = "admin"`. Puedes asignarlo con `auth.admin.updateUserById` desde un entorno de confianza. El panel comprueba este valor con `auth.getUser()`. Para futuros datos y operaciones del panel, aplica también la autorización en el servidor o mediante RLS.
4. Para activar cuentas mediante invitación, configura un remitente SMTP autorizado y el siguiente enlace en la plantilla de invitación. Puedes generar enlaces individuales desde la API administrativa y entregarlos por un canal privado autorizado si el servicio de correo todavía está pendiente.

```html
<a href="https://lzenaku.github.io/MAUP/admin/#type=invite&amp;token_hash={{ .TokenHash }}">
  Activar mi cuenta de MAUP
</a>
```

El enlace se confirma con «Aceptar invitación». Después, cada usuario define su contraseña desde su cuenta. Las invitaciones caducadas se reemplazan desde el proveedor.

## Conectar el muestreo de EBIU

El panel guarda el intervalo deseado en la fila `id = 1` de `public.maup_station_settings`, en la columna `sample_minutes`. Admite 5, 10, 15, 30 y 60 minutos. El valor inicial es 15.

Cuando se conecte el ESP8266, el adaptador del servidor deberá leer esa fila y publicar su valor como atributo compartido `sampleMinutes` del dispositivo en ThingsBoard. Mantén las credenciales de Supabase y ThingsBoard en el servidor. El navegador solo guarda el intervalo en MAUP. [Atributos compartidos de ThingsBoard](https://thingsboard.io/docs/user-guide/digital-twins/attributes/#shared-attributes)

El firmware deberá usar la hora sincronizada de `America/Lima` y tomar una muestra cuando el minuto de la hora sea múltiplo del intervalo, comenzando en el minuto 00. Al aplicar un cambio, calcula el siguiente horario a partir del reloj y toma una sola muestra por horario. Por ejemplo, 15 minutos corresponden a `XX:00`, `XX:15`, `XX:30` y `XX:45`.

La conexión se verifica cuando el dispositivo confirma que recibió el atributo y envía muestras en los horarios configurados.
