# Pendientes para el Edge 1040 (solo documentado, sin implementar)

## Pasos que terminan con LAP: mostrar «LAP» en vez de una cuenta atrás

- **Contexto (2026-12-30).** La modalidad **calle** del envío a Garmin hace que los descansos entre series terminen al pulsar LAP (`lap.button` en el workout), no por tiempo. Se construye en `mi-entrenador-garmin/api/workout_builder.py: _build_calle`.
- **Pendiente.** En la pantalla **INTERVALO** del Edge 1040, un paso que termina con LAP debe mostrar **«LAP»** en lugar de una cuenta atrás. Así se ve que el paso no acaba solo y que hay que pulsar el botón cuando el terreno permita la serie.
- **Sin verificar en un Edge real** qué muestra hoy ese campo en un paso sin duración: puede que salga vacío, en 0:00 o contando hacia arriba. Hay que comprobarlo antes de decidir si hace falta tocar algo en el workout, por ejemplo la `description` del paso, o si es solo una configuración de los campos de datos del Edge.
