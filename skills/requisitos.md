# Escribir requisitos que se puedan comprobar

- Una frase, un comportamiento. Usa una de estas formas:
  - Siempre: «El sistema hace X».
  - Ante un evento: «Cuando ocurre A, el sistema hace X».
  - Mientras dura un estado: «Mientras B, el sistema hace X».
  - Ante un problema: «Si pasa C, entonces el sistema hace X».
- Escribe al menos un requisito «Si… entonces…» por cada forma razonable de fallar.
- Si algo pasa por varios estados, haz la lista y recorre en cada uno las acciones que el pedido incluye o que ya existen en el proyecto. Ninguna de esas combinaciones queda sin resultado. El recorrido sirve para completar lo pedido, no para inventar acciones: una que nadie pidió va en `outOfScope`, salvo la salida de algo pedido.
- Piensa en la entrada vacía, enorme, repetida, hecha por quien no debía o enviada dos veces.
- Cambia toda palabra que no se pueda medir. «Rápido» pasa a ser un tiempo; «fácil», una acción que alguien completa.
- Si el programa pudiera cambiar por dentro sin que nadie lo note, ese detalle no es un requisito.
- Di también qué no debe pasar: «no aparecen clientes de otra empresa».

Mal: «El formulario debe ser robusto». Bien: «Si se pierde la conexión al enviar, entonces el formulario conserva lo escrito y permite reintentar».

## Fuentes
- Alistair Mavin, EARS: https://alistairmavin.com/ears/
- OpenSpec, esquema `spec-driven` (MIT): https://github.com/Fission-AI/OpenSpec
- ECC, `intent-driven-development` (MIT): https://github.com/affaan-m/ECC
- BMAD, `bmad-agent-po` (MIT): https://github.com/bmad-code-org/BMAD-METHOD
