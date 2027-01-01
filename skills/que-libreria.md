# Si el producto necesita una pieza que ya existe

Solo para proyectos en React que no tengan ya una librería. Lo que el proyecto ya usa gana siempre. Si el navegador lo hace solo, no agregues nada.

| El producto necesita | Usa | Cuidado |
| --- | --- | --- |
| Botones, menús, diálogos, tablas y formularios | coss ui (MIT, sobre Base UI) | Cambia sus colores, letra y esquinas por los del estilo escogido |
| Gráficas | Recharts (MIT) | Con los colores del proyecto y sin animación de entrada en lo que se mira a diario |
| Arrastrar para ordenar o mover | dnd kit (MIT) | Siempre con otra forma: botones «Subir» y «Bajar», o un menú «Mover a» |
| Que algo cambie de sitio o de tamaño, o salga de la pantalla | CSS; si no alcanza, Motion (MIT) | Respeta `prefers-reduced-motion` |
| Una cifra que cambia mientras la miran | NumberFlow (MIT) | Solo si ver el cambio importa; nunca contar desde cero al abrir |
| Una historia que avanza al bajar, en una página para atraer clientes | GSAP (licencia propia, gratis) | Solo si esa es la idea de la página |

- **Una por necesidad.** Dos librerías de botones o de movimiento en el mismo producto es un error.
- **Revisa antes de agregar:** versión actual, licencia y que funcione con el React del proyecto. En dnd kit, `@dnd-kit/react` sigue en versión 0.x; `@dnd-kit/core` es la anterior y estable.
- **Curvas de movimiento:** `cubic-bezier()` de CSS. No hace falta librería.
- **Fondos animados, texto que brilla y vidrio líquido:** no. Son lo que delata que nadie decidió.

## Fuentes
- coss ui: https://github.com/cosscom/ui
- Recharts: https://www.npmjs.com/package/recharts
- dnd kit: https://github.com/clauderic/dnd-kit
- Motion: https://github.com/motiondivision/motion
- NumberFlow: https://number-flow.barvian.me
- GSAP, licencia: https://gsap.com/community/standard-license/
- W3C, otra forma además de arrastrar: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements
