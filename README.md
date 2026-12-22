# Memory 8×8 🧠

Ein selbständiges Browser-Memory-Spiel mit 8×8-Raster (32 Paare).

## Modi
- **Solo**: Zeit und Züge zählen
- **Gegen KI**: Die KI merkt sich gesehene Karten und spielt mit Gedächtnis-Logik

## Spielen
Zum Spielen `index.html` zusammen mit `memory-3d.css` und `memory-3d.js` im Browser öffnen. Es sind keine externen Abhängigkeiten und kein Build-Schritt nötig.

## Features
- 32 Emoji-Paare, zufällig gemischt
- Solo-Modus mit Zug- und Zeitzähler
- KI-Gegner mit Gedächtnis (merkt sich aufgedeckte Karten)
- responsives Layout

## 3D-Effekte
- Umschaltbare 3D-Darstellung über „3D-Effekte: An / Aus“
- Perspektivisches Spielfeld, Karten-Flips, Pointer-Parallax und Statusanimationen
- Reduzierte Bewegung bei `prefers-reduced-motion: reduce`
- Separate Dateien `memory-3d.css` und `memory-3d.js`; die Spiellogik in `index.html` bleibt unverändert
