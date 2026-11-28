# Reconocimiento del propietario real

El paquete se entrega en `plugins/factuarea-crm-native` del checkout dedicado
`factuarea-claude-plugins-crm-mcp-delivery`, rama
`feature/crm-mcp-plugin-delivery-dev2`, baseline
`f9de639987bb488254bd3bf7caba2c6a14e92f3c`.
El baseline exacto está en `source-provenance.json`; los hashes finales se
registran fuera del paquete como evidencia de entrega. No se ha creado commit.

Se leyeron AGENTS/REMOTE-SETUP del workspace, instrucciones raíz del dueño de
los contratos y propuesta, diseño, tasks y spec de la fase. El repositorio de
plugins no tiene AGENTS ni CLAUDE propios. Se conserva el patrón de manifiestos,
conexión y skills de los paquetes existentes y la licencia MIT. El borrador
histórico de 31 tools se reutilizó como fuente de instrucciones y pruebas,
reconciliando diez pins distintos; no se editó su checkout de referencia.

El catálogo local registra el paquete 0.2.0 y el validador/CI incluyen sus cinco
skills y checks offline. Son archivos de distribución revisables; no demuestran
publicación del catálogo ni instalación. Claude Code 2.1.296 está instalado y
se usa únicamente su comando de validación de fuente, sin activar conexiones.

La conexión consume `https://mcp.factuarea.com` por Streamable HTTP y no lleva
secretos ni contexto Company/sandbox en el body. OAuth y API keys conservan el
ámbito de la credencial nativa. El protocolo moderno de Source es `2026-07-28`
con `server/discover`; legacy utiliza `initialize` con `2025-11-25` o
`2025-06-18`. `laravel/mcp` está fijado a v1.0.1 en composer.lock. No se atribuye
ese dato a una versión desplegada del servidor.

El inventario contiene 31 tools de recetas en cuatro grupos; no representa la
superficie CRM completa del servidor. Nombres, scopes, categorías, campos y
helpers de schema/protocolo se inspeccionaron en el Source nativo y se fijaron
por SHA-256. La comparación live comprueba topología y confirmación dinámica;
las restricciones completas y schemas efectivos son autoridad del discovery
actual, que no se ha observado. Una tool ausente sigue unavailable.

Company, permisos por registro/campo, Task y recibos originales pertenecen a
Factuarea. BottleCRM permanece referencia comparativa; no se copia código,
auth, SQL, Org ni grants ADMIN. La evidencia de portado upstream y las pruebas
SSH-CRM-006/008 instaladas siguen pendientes. El paquete no activa capacidades,
providers, flags ni producción; MCP y WebMCP conservan superficies distintas.
