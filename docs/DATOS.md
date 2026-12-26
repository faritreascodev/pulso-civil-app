# Datos geográficos

`data/geo.json` tiene 7 cantones, 64 parroquias, 1.061 lugares y 1.339 calles con nombre.

| Cantón | Lugares | de ellos, barrios | Calles |
|---|---|---|---|
| Atacames | 56 | 18 | 233 |
| Eloy Alfaro | 160 | 1 | 113 |
| Esmeraldas | 188 | 107 | 485 |
| Muisne | 135 | 11 | 73 |
| Quinindé | 254 | 26 | 217 |
| Rioverde | 140 | 6 | 98 |
| San Lorenzo | 128 | 31 | 120 |

## Lo que falta

**No están todos los barrios.** Una [publicación local](https://www.relatosesmeraldenos.com/esmeraldas-barrios-de-resistencia-y-ancestralidad/) cita 264 solo en la ciudad de Esmeraldas y no hay lista pública que los reúna. Eloy Alfaro y Rioverde son los más incompletos. El formulario acepta cualquier barrio escrito a mano y la administración lo agrega desde el panel. Para completarlo de una vez, pide el catastro a cada municipio y añade los nombres a `data/barrios.txt`.

Los barrios tomados de documentos no traen coordenadas: no aparecen en el mapa salvo que la persona comparta su ubicación.

## Fuentes

| Datos | Fuente | Licencia |
|---|---|---|
| Parroquias y límites | [HDX, COD-AB Ecuador](https://data.humdata.org/dataset/ab3c7592-3b0c-41cd-999a-2919a6b243f2) | CC BY-IGO |
| Localidades y calles | OpenStreetMap | ODbL, exige atribución y compartir igual |
| Recintos | GeoNames | CC BY 4.0 |
| Barrios | Municipios, Secretaría de Gestión de Riesgos y prensa | Nombres citados en `data/barrios.txt` |

La Concordia no se incluye: aunque la fuente de límites la lista en Esmeraldas, hoy pertenece a Santo Domingo de los Tsáchilas.

Para regenerarlo, descarga los archivos que indica `scripts/build-geo.mjs` y ejecuta `node scripts/build-geo.mjs <carpeta>`. Al migrar se agregan los lugares nuevos sin tocar los existentes.
