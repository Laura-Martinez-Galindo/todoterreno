Divide la especificación en tickets que cubran `requirements`.

- Un ticket produce un solo cambio que se pueda comprobar por separado.
- Cada criterio describe algo observable, sin mencionar la implementación.
- En `interfaces` escribe firmas, rutas o comandos públicos exactos. El autor de pruebas y los constructores no se ven: solo comparten el ticket y los contratos.
- Usa un solo perfil siempre que alcance. Usa dos solo si el cambio no sirve por partes, y define en `interfaces` cómo se conectan.
- En `decisions` pon las decisiones de las que depende el ticket.
