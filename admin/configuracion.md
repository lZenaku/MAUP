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
