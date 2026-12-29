# Publicar sin sustos

- **Una sola versión:** lo que se probó es lo que se publica. No se construye de nuevo con otra cosa.
- **Mínimo permiso:** `permissions: contents: read` arriba, y más solo en el trabajo que lo necesite.
- **Código sin aprobar nunca ve claves:** nada de `secrets` en lo que corre con un pull request, ni `pull_request_target`.
- **Textos ajenos por `env`:** un título o un nombre de rama dentro de `run` se ejecuta.
- **Claves que duran poco:** si el servicio lo permite, entra con OIDC en lugar de guardar una clave.
- **Con límite:** cada trabajo con `timeout-minutes`, y un solo despliegue a la vez con `concurrency`.
- **Que se pueda preguntar qué versión hay:** si la aplicación no muestra su commit, déjalo en `later`.
- **Los datos no vuelven atrás:** primero se agrega lo nuevo, después se pasan los datos y al final, en otra publicación, se quita lo viejo.
- **Rápido y seguro de repetir:** guarda en caché lo instalado; correrlo dos veces no debe publicar ni migrar dos veces.

## Fuentes
- GitHub, uso seguro de Actions: https://docs.github.com/en/actions/reference/security/secure-use
- Fowler, cambios en paralelo: https://www.martinfowler.com/bliki/ParallelChange.html
- Google, lanzamientos confiables: https://sre.google/sre-book/reliable-product-launches/
- Vercel, qué no deshace volver atrás: https://vercel.com/docs/instant-rollback
