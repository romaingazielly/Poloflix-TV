# Poloflix 0.8

La version 0.8 importe les noms des profils depuis la synchronisation locale. Après une mise à jour, refais un export avec la version Mac 0.8 puis une synchronisation sur la TV. Les images déjà copiées sont réutilisées. Les affiches se chargent en priorité à l’approche de l’écran.

Choisis ton profil au premier lancement. La TV mémorise le dernier choix. L’avatar donne accès aux genres préférés et au changement de profil. Chaque profil dispose de sa liste, de ses reprises et de ses recommandations en fonction de ses goûts et de ses visionnages.

Dans Séries, choisis une série pour voir les épisodes sans vignettes. Utilise gauche pour rejoindre les saisons, haut et bas pour changer de saison, puis droite pour choisir un épisode. Appuie sur OK pour lancer ou reprendre la lecture. La touche droite sur un épisode mène au bouton d’information. Retour après la lecture ramène à la liste.

Les titres proviennent des noms de fichiers quand ils sont exploitables. Chaque profil garde ses reprises et les épisodes terminés à partir de cette version.

Module expérimental pour TizenBrew. Il lit des vidéos de ton serveur multimédia Freebox sur le réseau local. Le module seul ne contient aucun catalogue.

## Première utilisation

1. Sur le Mac, lance la synchronisation Poloflix 0.8 et enregistre le catalogue sur le disque de la Freebox. Attends que le Terminal affiche le code.
2. Sur la TV, ajoute ce dépôt comme module GitHub dans TizenBrew. Ouvre Poloflix puis saisis l’adresse locale du Mac et le code de synchronisation.
3. Vérifie que le catalogue est accessible après avoir fermé puis rouvert le module. Teste un film avec le serveur du Mac arrêté.
4. Si les liens multimédias changent ou si tu ajoutes des films, relance la synchronisation puis sélectionne « Synchroniser la TV » sur la TV.

Les paramètres du profil, le catalogue et les images sont conservés dans le stockage local du module, sous réserve de la capacité disponible. Les vidéos restent sur la Freebox. L’accès aux pistes dépend du lecteur disponible dans TizenBrew. Le transfert s’effectue en HTTP sur un réseau privé de confiance. Garde le code confidentiel et n’expose aucun port sur Internet.

Ce projet indépendant ne fournit aucun contenu audiovisuel.
