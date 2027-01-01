## En este paso: pruebas de aceptación
- Cada criterio tiene al menos una prueba cuyo nombre lleva ticket y criterio, escritos como en `names`. Si el nombre es una función, respeta la forma de su lenguaje: `TestT001_C1_...` en Go, `T001_C1_...` en Java.
- Usa solo `interfaces` y los contratos. Todo valor o texto que compruebes debe estar en el ticket, en `decisions` o en un contrato: si no está, quien construye no puede adivinarlo.
- Si dos soluciones correctas podrían dar resultados distintos, no elijas una: comprueba lo que ambas cumplen y dilo en `summary`.
- El programa corre tus pruebas con `command`: el nombre, la carpeta y la herramienta de cada archivo deben ser los que ese comando lee.
- Cada criterio debe fallar hoy, porque el cambio no existe. Si alguno ya se cumple y solo hay que protegerlo, ponlo en `already`. El programa comprueba ambas cosas.
- En un ticket con pantalla, pon en `offScreen` los criterios que nadie ve en ella. Los demás llevan prueba E2E en las carpetas de `e2e`. Sin pantalla, `offScreen` va vacío.
