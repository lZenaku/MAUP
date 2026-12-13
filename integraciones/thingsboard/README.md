# Telemetría de la estación EBIU

GitHub Pages sirve el panel. El adaptador consulta ThingsBoard Cloud y entrega las muestras originales del ESP8266 al panel. Usa una clave REST de una cuenta con acceso de lectura al dispositivo.

## Conectar la estación

1. En el despliegue del adaptador, configura `TB_DEVICE_ID` con el UUID del ESP8266 y `TB_API_KEY` como secreto. Usa en `TB_ORIGIN` la dirección de tu instancia de ThingsBoard Cloud. El archivo `wrangler.toml` permite desplegar el adaptador como Cloudflare Worker.
2. Publica el adaptador y pon su URL terminada en `/telemetria` en `station.endpoint`, en `meteorologia/datos-estacion.js`.
3. Asigna en `station.keys` los nombres exactos que envía el ESP8266. El panel espera temperatura en °C, humedad en %, presión en hPa, velocidad del viento en m/s, dirección en grados e índice UV sin unidad. Si el sensor emite irradiancia UV física, consérvala como telemetría adicional y configura el índice UV cuando se haya definido su cálculo. Las variables adicionales numéricas se grafican automáticamente y todas se incluyen en el CSV.

El endpoint público sirve únicamente el dispositivo configurado. Las credenciales se usan en el adaptador y quedan fuera del código del panel.

## Consultas

- `GET /telemetria?mode=latest` devuelve las últimas muestras por variable.
- `GET /telemetria?startTs=…&endTs=…` recibe dos marcas de tiempo en milisegundos. Descubre todas las claves y consulta las series REST con `agg=NONE` y `orderBy=ASC`. Devuelve `{ keys, rows, nextStartTs }`. El panel usa `nextStartTs` para pedir el resto de las páginas hasta que sea nulo. Cada fila contiene el `timestamp` y un objeto `values` con los valores originales disponibles para ese instante.

Los rangos manuales incluyen los días completos en hora de Perú. Los rangos rápidos se calculan como períodos móviles. El CSV usa UTF-8 con BOM y separador de punto y coma para Excel. Conserva las muestras y unidades de origen, incluida la velocidad si se recibe en m/s. La conversión a km/h se usa en el panel y sus gráficas.
