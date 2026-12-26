# Voice CLI

Sprechen Sie, statt zu tippen: Voice CLI überträgt Ihr Mikrofon mit lokalen audio.cpp-Modellen in den Chat-Entwurf und kann den Entwurf oder fertige Antworten des Assistenten mit einer lokalen Stimmenausgabe vorlesen.

## Diktieren

- Klicken Sie auf **Mit Voice CLI diktieren** (das Mikrofon in der Composer-Symbolleiste), sprechen Sie und klicken Sie erneut — oder verwenden Sie die Tastenkürzel —, um zu beenden. Das Transkript wird an Ihrem Cursor eingefügt, bereit zur Prüfung: Nichts wird gesendet, bis Sie auf **Senden** klicken, und die Aufnahme verlässt Ihren Computer nie.
- Abbrechen verwirft ein laufendes Diktat; landet ein Transkript an der falschen Stelle, nimmt die Schaltfläche zum Rückgängigmachen die letzte Einfügung zurück.
- Die optionale Stilleerkennung beendet ein Diktat im Umschaltmodus nach einer Pause und transkribiert jedes gesprochene Segment der Reihe nach, während Sie weiter aufnehmen.

## Vorlesen

- **Entwurf anhören** liest vor, was Sie getippt (oder gerade diktiert) haben, mit der gewählten Lesestimme. Jede fertige Antwort des Assistenten erhält außerdem ihre eigene Schaltfläche **Anhören** neben ihren Aktionen.
- Zwei optionale Einstellungen lesen automatisch vor: **Transkript nach dem Einfügen vorlesen** und **Antworten des Assistenten automatisch vorlesen**. Gelesen wird nur der gerade fertiggestellte Text — nie Gedanken, Werkzeugaufrufe oder ältere Antworten, zu denen Sie zurückscrollen — und ein neues Diktat stoppt stets jede laufende Wiedergabe.

## Tastenkürzel und Stimmoptionen

- **Voice CLI: Diktat starten oder beenden** und **Voice CLI: letzte Transkription rückgängig machen** lassen sich im Tastenkürzel-Dialog von DSH anpassen. Das Diktatkürzel funktioniert als Umschalter oder als Push-to-Talk: halten Sie es beim Sprechen gedrückt und lassen Sie es zur Transkription los.
- Die Schaltfläche **Stimmoptionen** neben dem Mikrofon wechselt Erkennungsmodell, Lesestimme und Verlauf, ohne den Composer zu verlassen.

## Einstellungen

Öffnen Sie **Plugins → Voice CLI**: Geben Sie das audio.cpp-Programm und Ihren Modellordner an (**Automatisch erkennen** findet das Programm für Sie), wählen Sie Erkennungs- und Lesemodelle, laden Sie Modelle aus dem integrierten Katalog herunter und stellen Sie Diktatmodus, Stilleerkennung, Aufnahmedauer und Vorlesebereich ein. Fehlt audio.cpp, kann eine geführte Installation eine neue DSH-Sitzung durch die Einrichtung begleiten.

## Voraussetzungen

- audio.cpp ist nicht enthalten: Laden Sie die neueste Version für Windows, macOS oder Linux von https://github.com/0xShug0/audio.cpp/releases/latest herunter, entpacken Sie das gesamte Archiv und lassen Sie seine Ordner neben dem Programm liegen.
- Ausschließlich einteilige GGUF-Sprachmodelle, gespeichert in Ihrem Modellordner.
- Ein Mikrofon und die Berechtigung des Browsers, es zu verwenden. Alles läuft lokal: Modelle, Transkription und Sprachausgabe verlassen diesen Computer nie.
