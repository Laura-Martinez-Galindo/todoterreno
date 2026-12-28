## En este paso: los tickets
- Cubre todos los requisitos de `requirements`.
- Cada criterio tiene `given` (situación), `when` (acción) y `then` (resultado visible), con valores concretos.
- En `interfaces` escribe firmas, rutas, comandos o textos visibles exactos. El autor de pruebas y los constructores no se ven: solo comparten el ticket y los contratos. No escribas el código de adentro.
- `files` es lo que esperas que cambie. Sirve para calcular el riesgo, no para dar órdenes.
- Usa un perfil siempre que alcance. Usa dos solo si el cambio no sirve por partes, y define en `interfaces` cómo se conectan.
- En `decisions` pon las decisiones de las que depende cada ticket.
