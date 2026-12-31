# Despliegue en producción (un VPS)

Receta para una sola máquina Linux con Node, PostgreSQL y un proxy inverso que termina HTTPS.
**Qué está verificado y qué no:** la app (build, arranque con `next start`, `/api/health`, cabeceras, login y
registro) se probó con un Postgres local. Los archivos de ejemplo de `systemd` y `Caddy` de abajo son una receta
estándar **no probada en tu VPS**: revísalos antes de usarlos.

## 1. Requisitos
- Node 22 o superior (como indica el README), PostgreSQL 14+ y un dominio apuntando al VPS.
- Un usuario de sistema sin privilegios para la app (p. ej. `gobierno`), no `root`.

## 2. Base de datos
Rol y base dedicados, sin superusuario (ver también README, "PostgreSQL en un VPS"):

```sql
CREATE ROLE simulador LOGIN PASSWORD 'una-clave-larga';
CREATE DATABASE simulador OWNER simulador;
```

- **App y base en el mismo VPS (recomendado):** `DATABASE_URL` apunta a `localhost`, Postgres escucha solo en
  `127.0.0.1` (`listen_addresses = 'localhost'`) y el puerto 5432 queda **cerrado** en el firewall. Así no circula
  tráfico de la base por la red y no hace falta TLS entre la app y Postgres.
- **Base en otra máquina:** exige TLS (`hostssl` en `pg_hba.conf`, `ssl = on`) y define `DATABASE_SSL=require` o
  `verify`. Hoy la base remota del proyecto funciona **sin cifrar** por decisión consciente: no lo uses así si la app
  y la base no comparten red privada.

## 3. Variables de entorno
Se definen en el servidor (archivo fuera del repo, p. ej. `/etc/gobierno.env`, permisos `600`, dueño `gobierno`):

```bash
NODE_ENV=production
DATABASE_URL="postgresql://simulador:CLAVE@localhost:5432/simulador"
AUTH_SECRET="<salida de: openssl rand -base64 32>"   # cámbialo; si cambia, se cierran todas las sesiones
AUTH_URL="https://tu-dominio.com"                    # o AUTH_TRUST_HOST=true
# AI_PROVIDER=none   (la IA es opcional; ver .env.example)
```

`AUTH_URL` / `AUTH_TRUST_HOST` son obligatorios en producción: sin ellos el inicio de sesión falla con `UntrustedHost`.

## 4. Instalar y compilar
```bash
git clone <repo> /srv/gobierno && cd /srv/gobierno
git checkout master
npm ci
npx prisma migrate deploy      # aplica las migraciones (25 hasta hoy)
npx prisma db seed             # catálogo de leyes (idempotente)
npm run build
```
Una cuenta se crea desde `/registro`: no hay usuario de ejemplo.

## 5. Proceso (systemd)
`/etc/systemd/system/gobierno.service`:

```ini
[Unit]
Description=Simulador de Gobierno
After=network.target postgresql.service

[Service]
User=gobierno
WorkingDirectory=/srv/gobierno
EnvironmentFile=/etc/gobierno.env
ExecStart=/usr/bin/npx next start -H 127.0.0.1 -p 3000
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```
```bash
systemctl daemon-reload && systemctl enable --now gobierno
```
La app escucha solo en `127.0.0.1`: se accede únicamente a través del proxy.

## 6. Proxy inverso con HTTPS (Caddy)
`/etc/caddy/Caddyfile` (Caddy obtiene y renueva el certificado solo; Caddy pone `X-Forwarded-For`, que la app usa
para limitar intentos por IP):

```
tu-dominio.com {
	encode gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3000
}
```
Con nginx el equivalente exige `proxy_set_header X-Forwarded-For $remote_addr;` (sin esa cabecera todos los
clientes cuentan como una sola IP en el límite de intentos). Firewall: abrir solo 80/443 y SSH.

## 7. Comprobar
```bash
curl -i https://tu-dominio.com/api/health     # 200 {"status":"ok"}; 503 si la base no contesta
curl -I https://tu-dominio.com/login          # X-Frame-Options, X-Content-Type-Options, Referrer-Policy…
```
`/api/health` sirve también para un monitor de uptime externo.

## 8. Copias de seguridad
Sin copia no hay recuperación: las partidas viven solo en Postgres. Ejemplo diario (cron del usuario `postgres`):

```bash
0 4 * * * pg_dump -Fc simulador > /var/backups/simulador-$(date +\%F).dump && find /var/backups -name 'simulador-*.dump' -mtime +14 -delete
```
Guarda también una copia **fuera** del VPS. Una copia no probada no vale: restaura alguna vez en una base de
prueba (`createdb prueba && pg_restore -d prueba archivo.dump`).

## 9. Actualizar a una versión nueva
```bash
cd /srv/gobierno && git pull
npm ci
pg_dump -Fc simulador > /var/backups/antes-de-actualizar.dump   # antes de migrar
npx prisma migrate deploy
npm run build
systemctl restart gobierno
curl -i https://tu-dominio.com/api/health
```
Las migraciones solo añaden (columnas con valor por defecto y valores de enum): no borran datos. **Volver atrás
el código no deshace una migración:** si hay que revertir, restaura la copia de antes de actualizar.

## 10. Límites conocidos
- **Límite de intentos** (login 8 por correo y 40 por IP cada 15 min; registro 5 por IP a la hora) vive en la memoria
  del proceso: sirve para un solo proceso Node (este despliegue) y se reinicia con el servicio.
- **Sin Content-Security-Policy:** Next inyecta scripts en línea y una política estricta necesita nonces. Pendiente.
- **Auditoría de dependencias** (`npm audit --omit=dev`): quedan 5 avisos, todos de herramientas de Prisma
  (`effect`, `mysql2`, `baseline-browser-mapping`) y de `postcss`/`recharts` en tiempo de compilación; ninguno se usa
  en la ejecución de la app. Revisar al actualizar.
- **Contraseñas:** mínimo 8 caracteres para cuentas nuevas; las cuentas anteriores con claves más cortas siguen
  entrando. No hay recuperación de contraseña por correo.
- **Una sola instancia:** el motor guarda cada turno en una transacción; no se ha probado con varias réplicas.
- **Sin prueba de carga** con varios usuarios simultáneos.
