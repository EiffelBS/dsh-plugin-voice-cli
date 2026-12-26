# Voice CLI

Parlez plutôt que taper : Voice CLI transcrit votre micro dans le brouillon du chat avec des modèles audio.cpp locaux, et peut lire le brouillon ou les réponses terminées de l'assistant à voix haute avec une voix de synthèse locale.

## Dicter

- Cliquez sur **Dicter avec Voice CLI** (le micro dans la barre d'outils de la zone de saisie), parlez, puis cliquez à nouveau — ou utilisez le raccourci — pour arrêter. La transcription est insérée au curseur, prête à relire : rien n'est envoyé avant le clic sur **Envoyer**, et l'enregistrement ne quitte jamais votre ordinateur.
- Annuler abandonne une dictée en cours ; si une transcription est arrivée au mauvais endroit, le bouton d'annulation reprend la dernière insertion.
- L'arrêt sur silence facultatif termine une dictée en mode bascule après une pause et transcrit chaque segment parlé dans l'ordre pendant que vous continuez à enregistrer.

## Écouter à voix haute

- **Écouter le brouillon** lit ce que vous avez tapé (ou venez de dicter) avec la voix de lecture sélectionnée. Chaque réponse terminée de l'assistant reçoit aussi son propre bouton **Écouter** près de ses actions.
- Deux réglages facultatifs lisent automatiquement à voix haute : **Lire la transcription après insertion** et **Lire automatiquement les réponses de l'assistant**. Seul le texte qui vient de se terminer est lu — jamais la réflexion, les appels d'outils, ni les anciennes réponses que vous retrouvez en remontant l'historique — et une nouvelle dictée arrête toujours toute lecture en cours.

## Raccourcis et options vocales

- **Voice CLI : démarrer ou arrêter la dictée** et **Voice CLI : annuler la dernière transcription** se modifient dans la boîte de dialogue Raccourcis clavier de DSH. Le raccourci de dictée peut fonctionner en bascule ou en appuyé-relâché : maintenez-le pendant que vous parlez, relâchez pour transcrire.
- Le bouton **Options vocales** près du micro change de modèle de reconnaissance, de voix de lecture et d'historique sans quitter la zone de saisie.

## Réglages

Ouvrez **Plugins → Voice CLI** : indiquez le programme audio.cpp et votre dossier de modèles (**Détecter automatiquement** trouve le programme pour vous), choisissez les modèles de reconnaissance et de lecture, téléchargez des modèles depuis le catalogue intégré, et réglez le mode de dictée, l'arrêt sur silence, la durée d'enregistrement et la portée de lecture. Si audio.cpp manque, une installation guidée peut confier la mise en place à une nouvelle session DSH.

## Prérequis

- audio.cpp n'est pas inclus : téléchargez la dernière version pour Windows, macOS ou Linux depuis https://github.com/0xShug0/audio.cpp/releases/latest, décompressez toute l'archive et conservez ses dossiers à côté du programme.
- Modèles vocaux GGUF mono-fichier uniquement, rangés dans votre dossier de modèles.
- Un micro et l'autorisation du navigateur pour l'utiliser. Tout tourne localement : modèles, transcription et synthèse vocale ne quittent jamais cette machine.
