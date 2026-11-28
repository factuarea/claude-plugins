# Evidencia de release del CRM en el plugin `factuarea-mcp`

- Commit base del contenido del plugin: `528a5e757514c6a2d6e9fb2dcbac855436a7fdb5` (rama `feat/epic-crm-axis-sync`). El contenido del plugin (skills, manifiestos, `.mcp.json`) no cambia en esta fase. Este fichero va en el commit local siguiente a ese, que es el que lo introduce.
- Digest del documento congelado (`backend/api.json`, canonical): `9ab60e624e63fe8b9cfb9dab888681df062f03d9662a59f3ea4d13a4bd53a83e`.
- Versión del plugin: `0.3.0`, igual en `.claude-plugin/marketplace.json` y en `plugins/factuarea-mcp/.claude-plugin/plugin.json`. No se sube porque 12.1 no cambió contenido del plugin.
- Decisión de 12.1: `main` no tiene generador ni catálogo derivado del documento (todo es texto escrito a mano y `scripts/test_document_template_contracts.py` es un comprobador, no un generador). El plugin no lleva CRM escrito a mano: las tools CRM llegan por el servidor MCP declarado en `plugins/factuarea-mcp/.mcp.json`.
- Receta instalada: `/plugin marketplace add factuarea/claude-plugins` y `/plugin install factuarea-mcp@factuarea`. Las tools CRM aparecen según los scopes de la credencial (`conversations:write` para enviar).
- Validador: `python scripts/validate_plugins.py` -> `Validated 2 plugins and 6 skills`.
- Cierra la task 3.1 de `crm-mcp-plugin-delivery`: la ruta `plugins/factuarea-crm-native/...` que citaba no existe.
