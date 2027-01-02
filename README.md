# Poloflix TV 0.9.38

La télévision lit les vidéos sur le serveur multimédia UPnP AV de la Freebox et conserve le catalogue, les images et les préférences dans son stockage local. Aucun ordinateur ne doit rester allumé. Poloflix fonctionne comme module TizenBrew 2.0.5 ou comme application autonome « Poloflix Local ».

## Mode hors ligne

Quand Internet se coupe, la mention « Hors ligne » apparaît automatiquement. **Laisse la TV reliée à la Freebox en Wi-Fi ou par câble**, avec le disque accessible et UPnP AV activé. Si la TV est complètement déconnectée du réseau local, tu peux encore parcourir le catalogue enregistré, mais la lecture attendra le retour de la Freebox. Les vidéos restent sur le disque.

- Les films et séries de la Freebox, « Ajouts récents », la recherche, les profils, les listes et les reprises restent disponibles. Une vidéo en cours continue à la même position.
- Les sagas et séries affichent uniquement les films et épisodes présents sur la Freebox. Les rayons « Nouveautés » et « Prochainement », les offres de streaming, les bandes-annonces, la correction des fiches, les réglages TMDB et la vérification des mises à jour disparaissent. Ils reviennent automatiquement avec Internet.
- La TV utilise les fiches, notes, résumés, repères de lecture, portraits et affiches enregistrés, même anciens. Si une image manque, l’affiche du disque, le titre, les initiales de la personne ou l’image de la série prennent le relais. Les images du disque sont prioritaires. La TV peut aussi conserver jusqu’à 800 images Web de 3 Mo maximum chacune, dans une limite totale de 48 Mio. Certains sites ne permettent pas la copie.

Poloflix écoute les changements de connexion de la TV. Tant qu’un réseau est détecté, l’application vérifie aussi l’accès à jsDelivr et, en cas d’échec, à GitHub. Ces vérifications légères ne contiennent ni titre, ni clé TMDB, ni adresse de la Freebox. Elles ont lieu à l’ouverture, au retour au premier plan, puis environ chaque minute en ligne ou toutes les 20 secondes en cas de panne.

### Démarrer la TV pendant une coupure

Le [chargeur de TizenBrew](https://github.com/reisxd/TizenBrew/blob/v2.0.5/tizenbrew-app/TizenBrew/service-nextgen/service/utils/moduleLoader.js) peut avoir besoin d’Internet avant même l’ouverture du module. Pour pouvoir démarrer pendant une panne, installe **Poloflix Local** à l’avance. Le fichier `accueil/Poloflix-Local.wgt` contient l’interface et les services Freebox et MKV. Il cible les TV Samsung sous Tizen 5.0 ou ultérieur qui prennent en charge les services Web.

1. Sur GitHub, ouvre [Icône TV et Poloflix Local](https://github.com/romaingazielly/Poloflix-TV/actions/workflows/accueil.yml), puis la fabrication de la version souhaitée. Dans « Artifacts », télécharge `Poloflix-Local.wgt` et décompresse le fichier ZIP. Tu peux aussi fabriquer le paquet en suivant les instructions plus bas.
2. Depuis un ordinateur sur le même réseau, connecte [TizenBrew Installer Desktop](https://github.com/reisxd/TizenBrewInstaller/releases/latest) à la TV en mode développeur. Utilise la [sélection d’un fichier local](https://github.com/reisxd/TizenBrewInstaller/blob/main/client/ui/src/pages/Desktop.jsx) et choisis `Poloflix-Local.wgt`. À partir de Tizen 7, suis les étapes de signature Samsung proposées par l’installateur. Si tu utilises aussi TizenBrew, rétablis ensuite son adresse de développement habituelle.
3. Ouvre **Poloflix Local**. Choisis « Importer depuis la Freebox » et accepte la demande sur le Freebox Server. Si tu n’as pas de dossier Poloflix préparé, choisis « Actualiser les vidéos » pour parcourir le serveur multimédia.
4. Vérifie la lecture d’un film, puis relance l’application avec la connexion Internet de la box coupée et le réseau local actif.

Cette application a son propre stockage. Le premier import récupère le catalogue et les [profils gardés sur la Freebox](#profils-sur-la-freebox). Le paquet autonome se met à jour manuellement. Une désinstallation efface la copie de la TV ; un nouvel import la rétablit à partir du disque.

Pour reconstruire le paquet à partir des sources, utilise Node.js 22 ou plus récent. La première fabrication télécharge les outils de signature du SDK Tizen et chaque fabrication crée un certificat d’auteur temporaire.

```sh
cd accueil
npm ci --ignore-scripts
npm run paquet:local
```

## Profils sur la Freebox

Poloflix garde les données des profils sur le disque de la Freebox, dans `Poloflix/Profils` : listes, avis, personnes aimées, titres masqués, vus et reprises, préférences, choix des pistes, clé TMDB, fiches corrigées à la main et décalages des sous-titres. L’autorisation Freebox, le catalogue et les images n’y sont pas.

- La synchronisation a lieu à l’ouverture, après l’import et environ 20 secondes après une modification, jamais pendant une lecture. « Ma Freebox » indique l’heure du dernier enregistrement ou la raison d’un échec. La TV garde sa propre copie et fonctionne sans le disque.
- Plusieurs TV ou applications peuvent partager ces données. Les changements faits de chaque côté sont réunis ; si le même élément a changé des deux côtés, le plus récent l’emporte.
- Les fichiers `profils-a.json` et `profils-b.json` sont écrits à tour de rôle et relus après l’envoi. Une coupure laisse la version précédente intacte. Les [images des nouveautés](#nouveautés) sont stockées dans un dossier séparé.
- Les personnes qui ont accès au partage de fichiers de la Freebox peuvent lire ces fichiers, clé TMDB comprise.

Poloflix Local utilise pour cela le service 0.9.4. Dans TizenBrew, la fonction reste inactive tant que `profileRelease`, dans `app/collection.js`, ne contient pas la référence d’un commit publié avec `service094.js`.

## Icône sur l’accueil de la TV

L’app « Poloflix » du dossier `accueil` ajoute une icône sur l’accueil de la TV. Elle ouvre TizenBrew, qui lance Poloflix sans passer par son menu. Profils, « J’aime », clé TMDB, service Freebox et mises à jour restent où ils sont : TizenBrew doit rester installé.

1. Dans TizenBrew, ouvre les paramètres, puis « Paramètres AutoLaunch », choisis Poloflix et confirme. Pour revenir un jour au menu de TizenBrew, appuie sur la flèche haut pendant son ouverture.
2. Si TizenBrew Installer est sur la TV, ouvre-le, choisis « Installer depuis GitHub » et saisis `romaingazielly/Poloflix-TV`.
3. Sinon, utilise [TizenBrew Installer Desktop](https://github.com/reisxd/TizenBrewInstaller/releases/latest) sur un ordinateur du même réseau. Dans le mode développeur de la TV, indique l’adresse IP de l’ordinateur, redémarre la TV et fais la même installation. Remets ensuite `127.0.0.1` et redémarre, sinon TizenBrew ne démarre plus.
4. Dans les applications de la TV, ajoute Poloflix à l’accueil.

Cette icône ne change pas avec les versions de Poloflix. Si une nouvelle version de l’icône est publiée, désinstalle l’ancienne avant : chaque paquet est signé avec un nouveau certificat d’auteur. Cela n’efface aucun profil. À partir de Tizen 7, l’installateur demande un compte Samsung pour signer le paquet.

## Mises à jour automatiques du module TizenBrew

Garde la tuile existante dans TizenBrew. Au démarrage, Poloflix consulte la branche principale du dépôt public sur GitHub puis ouvre les fichiers de la même révision avec TizenBrew. Si la vérification échoue, l’application essaie la dernière révision utilisée puis les fichiers disponibles sur le canal installé. L’accès à Internet reste nécessaire pour télécharger le module. Les recherches de version ne transmettent ni catalogue ni adresse de la Freebox.

La tuile peut encore indiquer un ancien numéro. La version effective apparaît dans « Ma Freebox » et sur l’écran des profils. Le bouton « Vérifier les mises à jour » dans « Ma Freebox » relance la vérification. Les données locales restent dans le même espace de stockage. La vérification ne se déclenche pas pendant la lecture. Une mise à jour du service peut nécessiter une fermeture complète de TizenBrew.

Pour publier une version, mettre à jour ensemble le numéro du paquet, le numéro de l’interface et les fichiers associés sur la branche principale. Conserver les pages de démarrage des versions précédentes et le marqueur de compatibilité de la page active. La tâche de publication demande à jsDelivr de rafraîchir le manifeste des deux canaux. La vérification de l’interface au lancement reste indépendante de cette tâche.

## Accueil et reprise de lecture

L’accueil met en avant des films et des séries de ta Freebox. Sur une série, le bouton de lecture indique la saison et l’épisode à lancer. « Ma liste » enregistre la série entière. Depuis ce bouton, appuie sur **Droite** pour atteindre les points du carrousel, puis choisis un autre titre avec les flèches et **OK**. **Haut** ramène à la lecture. Sur les affiches de films, la sélection révèle le titre, l’année et la durée quand elles sont connues.

Le premier catalogue sert de référence. Au lancement, à chaque import ou actualisation, la TV repère les nouveaux fichiers et mémorise leur date d’ajout en local. « Ajouts récents » présente jusqu’à 24 titres découverts au cours des 30 derniers jours, en regroupant les nouveaux épisodes par série. Les titres masqués pour le profil restent invisibles. Un fichier retiré du catalogue puis ajouté de nouveau peut réapparaître dans ce rayon.

Dans « Reprendre la lecture », chaque vignette indique le temps restant ou l’épisode suivant. Sur une affiche ou une vignette, **OK** ouvre la fiche. La touche **Lecture** ou **Lecture/Pause** de la télécommande lance directement le film ou la suite de la série.

Le rayon « Prochainement » annonce le prochain épisode à paraître de tes séries, avec sa saison, son numéro et son jour de diffusion, jusqu’à 90 jours à l’avance. Une série y figure si le profil l’a commencée, vue, aimée ou mise dans sa liste, sauf s’il lui a donné l’avis « Pas pour moi ». Sans épisode annoncé, le rayon n’apparaît pas. Voir « Épisodes absents et à venir ».

Sur la fiche d’un film ou d’une série en cours, descends sous le bouton de lecture. « Depuis le début » relance le film ou l’épisode en cours. « Retirer des reprises » enlève le titre du rayon pour ton profil et conserve ta position, ton historique et ta liste. La fiche permet de le remettre. Il revient aussi quand tu recommences à regarder le titre. Pour une série, le retrait porte sur toute la série, y compris si le rayon proposait déjà l’épisode suivant.

## Sagas

Avec une clé TMDB (voir « Aperçu des épisodes »), la TV regroupe les films d’une même saga, par exemple une série de films à suites. L’accueil affiche un rayon « Sagas » dès que deux films d’une saga sont sur la Freebox. Les sagas commencées passent en premier. Sur une carte, **OK** ouvre la saga et la touche **Lecture** lance le film à voir.

La page d’une saga occupe tout l’écran, comme la fiche d’un film, avec le bouton « Retour » en haut à gauche. Elle présente tous ses films dans l’ordre de sortie. Le bouton du haut lance le film en cours, sinon le premier jamais vu. Les films absents de la Freebox sont grisés, avec la mention « Pas sur la Freebox » ou « À venir » : leur fiche s’ouvre, lecture grisée. Un film masqué avec l’œil, ou vu avec l’option « Masquer les films vus », reste à sa place dans la saga, avec la mention « Masqué » ou « Vu » ; le bouton du haut ne le propose pas.

Sur la fiche d’un film, descends sous le bouton de lecture pour choisir « Saga… ». Ce bouton apparaît même si un seul film de la saga est sur la Freebox. **Retour** ramène à la fiche, ou à la saga si la fiche a été ouverte depuis elle.

Au premier lancement avec une clé, la TV demande à TMDB, en arrière-plan, la saga de chaque film : elle envoie son titre, deux films à la fois, sans gêner une lecture en cours. Compte quelques minutes pour un grand catalogue. Les réponses restent dans la TV : un film rangé dans une saga n’est plus redemandé, un film seul l’est tous les deux mois, et la liste des films d’une saga est relue chaque semaine, ou dès le lendemain s’il y manque un film de la Freebox. Seuls les titres partent : ni fichiers, ni profils, ni adresse de la Freebox. Un film sans année, ou dont le titre et l’année ne correspondent à aucun film de TMDB, reste hors saga.

## Nouveautés

Sur l’accueil, **Nouveautés** précède **Reprendre la lecture**. Avec une [clé TMDB](https://www.themoviedb.org/settings/api), le rayon présente jusqu’à 20 films sortis en France ces 45 derniers jours, en salle ou en vidéo.

La bannière du haut de l’accueil montre un film de ce rayon, placé juste dessous : le premier à l’ouverture, puis celui sur lequel la sélection s’arrête. Son titre, sa note, son résumé, son image et ses commandes remplacent aussitôt ceux du film précédent : **Voir sur…** pour ses plateformes, sinon la mention « Pas sur la Freebox », et **Lecture** et **Ma liste** s’il est sur la Freebox. Sa fiche s’ouvre depuis son affiche, avec **OK**. Sa bande-annonce se charge ensuite et remplace l’image dès qu’elle est prête, à condition que la sélection soit restée sur ce film et l’accueil à l’écran. Un passage rapide sur plusieurs affiches ne lance aucune vidéo. Pendant que tu parcours le rayon, la bannière reste à l’écran. **Haut** mène à ses commandes, ou au menu si elle n’en a pas. **Bas** ramène à l’affiche du film affiché. Revenir à l’accueil repart du premier film. Sans ce rayon (hors ligne, ni sortie ni film récent), la bannière garde les titres conseillés du catalogue, avec ses points pour passer de l’un à l’autre.

**Images.** Dès que la liste des sorties arrive, Poloflix précharge les affiches et les fonds disponibles pour les 60 films au maximum, tous profils confondus. La bannière et la fiche réutilisent les mêmes images. Après un import autorisé, le service Freebox les conserve dans `Poloflix/Cache-Nouveautes`. Une autre TV peut alors les récupérer sur le disque. Sans accès au disque, la TV garde son cache local. Une actualisation complète retire du dossier les images que la liste n’utilise plus. Une page manquante ou une panne de TMDB suspend ce nettoyage.

**Bandes-annonces.** Si tu ouvres la fiche du film en cours de présentation, la vidéo continue au même endroit. **Retour** la remet dans la bannière. La TV peut garder jusqu’à deux lecteurs en mémoire pour éviter de les rouvrir quand tu reviens sur une nouveauté. Ces deux lecteurs ne concernent que YouTube et Vimeo, qui ne donnent pas de fichier à enregistrer. Une bande-annonce d’AlloCiné est un fichier : rien ne reste ouvert, et elle est relue sur la Freebox (voir « Bandes-annonces gardées sur la Freebox »).

Ouvre ton profil en haut à droite, puis **Préférences de [ton prénom]**. Tous les réglages du profil sont dans ce panneau, un onglet par réglage. Les flèches **Haut** et **Bas** changent d’onglet, **Droite** entre dans les choix, **Gauche** revient aux onglets. Les quatre premiers onglets guident les nouveautés :

- **Genres préférés** — Coche les genres que tu aimes, même s’ils sont absents de la Freebox. Ils guident aussi les autres recommandations du profil.
- **Découvertes** — Par défaut, « Mes genres d’abord » place les films qui ont au moins un de tes genres préférés en tête et complète la sélection avec d’autres films. « Mes genres uniquement » limite le rayon à ces genres. « Plus de découvertes » réserve jusqu’à cinq places en fin de rayon à d’autres genres. Sans genre choisi, la TV s’appuie sur tes autres préférences et ton historique.
- **Genres à éviter** — Un poids, pas une interdiction. Un film de ces genres recule dans les nouveautés et dans les recommandations du profil, d’autant plus que le genre compte parmi les siens. S’il te correspond par ailleurs (genre préféré, personne aimée, langue, popularité), il peut encore s’afficher. Il reste toujours dans les pages Films et Séries et dans la recherche. Un genre est soit préféré, soit à éviter : le dernier choix l’emporte.
- **Langues originales** — Les langues choisies sont prioritaires dans chaque groupe. Ce choix ne change ni l’audio ni les sous-titres.

La TV tient compte de tes avis, des titres vus ou commencés, de ta liste et de tes personnalités préférées quand l’équipe du film est connue. Sans préférence ni historique correspondant, elle conserve l’ordre de popularité.

**Enregistrer** applique les choix de tous les onglets au profil actif. **Retour** les annule tous. Si « Mes genres uniquement » ne laisse aucun film, **Modifier mes critères** rouvre le panneau depuis l’accueil. **Réinitialiser les filtres** remet à zéro les genres à éviter, les découvertes et les langues originales, sans toucher aux autres onglets.

Sans clé, le rayon propose les films de l’année en cours et de l’année précédente présents sur la Freebox. Appuie sur **Haut** depuis une affiche puis sur **OK** pour activer les sorties cinéma. Si la collection ne contient aucun film récent, **Activer les sorties cinéma** reste accessible après « Ma liste ». Une seule clé suffit pour tous les profils.

**OK** ouvre la fiche du film. Un film déjà sur la Freebox garde sa jaquette et sa lecture. La TV le reconnaît à son titre, à un an près. Les films masqués et le réglage « Masquer les films vus » sont respectés. Pour un film absent de la Freebox, la fiche indique « Pas sur la Freebox ». Sans plateforme connue, le bouton de lecture est grisé.

Quand Netflix ou Canal+ propose le film en France dans son abonnement, son logo s’affiche sur la carte, même si le film est déjà sur la Freebox, et la fiche propose **Voir sur Netflix** ou **Voir sur Canal+**. Pour une nouveauté déjà sur la Freebox, ces boutons suivent **Lecture**. La location et l’achat (Canal VOD, Prime Video…) et les autres plateformes ne sont pas proposés. **OK** ouvre l’appli de la plateforme installée sur la TV : Netflix à la page du film quand le modèle de TV le permet, sinon à son accueil, et Canal+ à son accueil. Dans TizenBrew, Poloflix est une page web sans accès aux commandes de la TV : un petit service local (`applis01.js`) lance l’appli à sa place. Il n’accepte que Netflix et Canal+, et le site de la plateforme ne s’ouvre jamais dans Poloflix. Si la TV annonce l’ouverture sans rien afficher, Poloflix essaie une autre façon de lancer l’appli, puis le signale. Sur une carte du rayon, la touche **Lecture** ouvre directement la première plateforme. Dans l’aperçu sur ordinateur, la page du film s’ouvre dans un nouvel onglet.

Les disponibilités viennent de TMDB, qui les tient de JustWatch. Celles qui n’ont pas pu être lues sont redemandées à l’accueil suivant. L’adresse du film chez la plateforme est demandée à JustWatch à l’ouverture de la fiche, seulement pour un film proposé par l’une de ces deux plateformes. Cette demande ne contient que le titre de la sortie.

La TV conserve jusqu’à 60 sorties en mémoire et actualise cette liste commune une fois par jour. Les demandes de sorties ne transmettent ni profil, ni historique, ni catalogue. En cas de panne de TMDB, la dernière liste reste utilisable pendant 14 jours, puis la TV propose les films récents de la Freebox et le bouton « Réessayer ». Hors ligne, le rayon disparaît.

## Ma liste et recherche

Dans « Ma liste », choisis « Enregistrés », « À reprendre », « J’aime » ou « Déjà vus ». Chaque série compte une seule fois. « J’aime » réunit les titres aimés et adorés. Un épisode terminé suffit pour que la série figure dans « Déjà vus ». Les masquages du profil restent actifs dans ces quatre vues.

Ouvre la loupe, puis appuie sur **Bas** pour parcourir les filtres sans saisir de texte. Choisis les films, les séries ou les films de 90 minutes ou moins, puis éventuellement un genre. Le filtre de durée est proposé si la TV connaît au moins un film correspondant. Il exclut les durées inconnues.

Tu peux combiner les mots dans le désordre, par exemple un nom d’acteur et une année. La recherche donne la priorité aux titres, y compris dans leur langue originale, et consulte aussi les fiches, les noms de fichiers et les dossiers. Appuie sur **OK** dans le champ pour passer au premier résultat. Les recherches restent sur la TV.

## Tri et filtres des pages Films et Séries

À droite du titre de la page, trois boutons se combinent entre eux et avec le genre choisi dessous :

- « Tri » : ajouts récents, mieux notés, année, durée (films) ou titre. Le tri est gardé pour le profil, séparément pour les films et les séries.
- « Non vus » pour les films, « Non terminées » pour les séries. Avec « Masquer les films vus », ce bouton n’est pas proposé pour les films.
- « Toutes les années » : choisis une décennie. Le bouton apparaît quand le catalogue en couvre au moins deux.

« Non vus » et la décennie reviennent à zéro à chaque lancement. Depuis les genres, **Haut** mène au tri. Si rien ne correspond, la page le dit.

## Bilan du profil

Dans « Ma liste », « Mon bilan » résume ce que le profil a regardé jusqu’au bout sur Poloflix : heures, films, épisodes, séries suivies, genres préférés, séries les plus regardées, visages les plus vus, film le plus long et film le mieux noté. En haut à droite, choisis une année pour sa rétrospective, mois par mois.

Tout est calculé dans la TV à partir de l’historique du profil et des fiches. Rien n’est envoyé. Les titres de l’historique Netflix ne comptent pas. Le temps repose sur la durée connue de chaque titre. Un titre terminé avant que la TV n’enregistre les dates compte dans « Depuis toujours », pas dans une année.

## Navigation dans les fiches

La fiche d’un film ou d’un épisode occupe tout l’écran. Au-dessus des commandes, elle montre un texte court : l’accroche du film quand TMDB en a une en français (avec une clé), sinon la première phrase du résumé. Le résumé complet est en bas, à côté des informations. OK lance la lecture. Appuie sur la flèche haut depuis les commandes pour sélectionner « Retour », puis sur OK. La touche Retour de la télécommande te ramène directement au catalogue ou à la liste des épisodes. Les flèches bas et haut permettent aussi de parcourir la distribution et les informations détaillées.

## Notes de la presse, bande-annonce et format

Au-dessus du résumé d’un film ou d’une série, la fiche affiche les notes IMDb, Rotten Tomatoes et Metacritic, chacune avec le logo du site. Rotten Tomatoes a deux logos : la tomate à partir de 60 %, la tache verte en dessous. La note de TMDB n’y figure pas. Les notes viennent de [Wikidata](https://www.wikidata.org), sans clé. La TV lui envoie l’identifiant TMDB ou IMDb du titre s’il est connu, sinon le titre et l’année du film. Un film n’est retenu que si un seul porte ce titre cette année-là, à un an près. Quand la fiche n’a pas de note IMDb, Cinemeta la donne à partir de l’identifiant IMDb, seul envoyé : Wikidata l’a rarement pour un film récent. Une note inconnue des deux n’est pas affichée. Les notes restent 45 jours dans la TV, une semaine pour une nouveauté.

**Bandes-annonces gardées sur la Freebox.** Dans TizenBrew, la bande-annonce d’un film vient d’abord d’AlloCiné, avec son accord, sous forme de fichier. Le service `bandes01.js` la télécharge une fois : la TV la lit pendant qu’elle arrive, puis elle est copiée dans `Poloflix/Cache-Bandes-annonces`, sur le disque de la Freebox. Les fois suivantes, elle est lue sur ce disque, sans nouveau téléchargement. Le cache est temporaire : trente jours, quarante vidéos et 1,5 Go au plus, les plus anciennes effacées d’abord. Une vidéo pèse 40 Mo en moyenne en 720p ; au-dessus de 60 Mo, Poloflix prend sa version plus légère. Sans autorisation Freebox, la vidéo se lit quand même, sans être gardée. La langue suit « Audio par défaut » et « Sous-titres par défaut » : VF, VOSTFR ou version originale. Le lecteur est fermé dès que tu quittes la fiche ou que tu lances un film. Quand AlloCiné n’a pas le film, que le service ne répond pas ou que la TV ne lit pas le fichier, la bande-annonce de YouTube prend le relais. Les séries et Poloflix Local utilisent toujours YouTube. La lecture de ces fichiers reste à vérifier sur la TV.

**Bandes-annonces de YouTube et Vimeo.** Avec une clé TMDB, la bande-annonce d’un film joue en fond de sa fiche quand TMDB en propose une. Sa langue suit les préférences du profil. « Audio par défaut » choisit la version : la VF en « Automatique » ou « Français », la langue d’origine du film en « Version originale », sinon la langue demandée. « Sous-titres par défaut » ajoute les sous-titres de YouTube dans cette langue quand la vidéo en parle une autre ; avec des sous-titres français et un film en version originale, la VOSTFR passe en premier. Si la langue voulue manque chez TMDB, la bande-annonce française ou anglaise la remplace, sous-titrée dans la langue voulue quand YouTube le permet. Quand un nouveau lecteur démarre, la vidéo remplace l’image du haut par un fondu à partir de quatre secondes de lecture continue, le temps que les commandes de YouTube disparaissent. Le son arrive avec l’image. Une interruption prolongée du flux rend la place à la couverture. Elle se met en pause quand tu descends dans la fiche et reprend quand tu remontes. **Lecture/Pause** la met en pause, **Stop** l’arrête. En pause ou à la fin, l’image revient. Le bouton **Bande-annonce** de la fiche la met en plein écran, sans le titre ni les boutons de la fiche : la vidéo déjà commencée continue, sans repartir du début. Ses commandes s’effacent après trois secondes et reviennent à la première touche. **OK** ou **Lecture/Pause** met en pause en gardant l’image, **Retour** ou **Stop** ramène à la fiche, où la vidéo continue, et la fin y ramène aussi. Si la vidéo est finie, le bouton la relance. Sur l’accueil, la bande-annonce se met en pause quand tu descends sous le rayon « Nouveautés » ou sélectionnes un autre film du rayon. **Pause** et **Stop** la commandent aussi depuis une affiche. **Lecture** y garde son rôle. Sur la présentation d’une série, la bande-annonce s’ouvre encore en plein écran par le bouton « Bande-annonce » : **Lecture/Pause** met en pause, **Retour** ramène à la série, comme la fin de la vidéo. Poloflix n’ajoute aucune publicité et demande à YouTube de limiter les suggestions, mais ne peut pas empêcher YouTube d’en afficher une sur certaines vidéos. L’affichage de ces vidéos reste à vérifier sur la TV, en particulier dans Poloflix Local.

La fiche d’un film indique aussi son format : définition (4K, 1080p, 720p), HDR ou Dolby Vision, et le meilleur son (Dolby Atmos, DTS-HD, 5.1…). Tant que le fichier n’a pas été lu, ces mentions viennent de son nom. Dès que le service MKV a lu son en-tête, à l’ouverture de la fiche ou à la lecture, elles viennent du fichier lui-même et « À propos » détaille l’image et les pistes audio.

## Corriger une fiche

Si un film a reçu la fiche d’un autre, ou une affiche qui ne te plaît pas, descends tout en bas de la fiche, sous « À propos », et choisis « Corriger la fiche ». Une clé TMDB est nécessaire.

- La recherche part du titre lu dans le nom du fichier. Corrige-le au besoin, ajoute l’année, puis choisis le bon film : titre, résumé, genres, note, équipe et affiche sont remplacés.
- « Changer l’affiche » propose jusqu’à 12 affiches de TMDB, les françaises d’abord.
- « Revenir à la fiche d’origine » annule la correction.

La correction vaut pour tous les profils, reste dans la TV et survit à un nouvel import. Elle concerne les films, pas les séries. Seuls le titre saisi et le numéro du film partent vers TMDB.

## Profils, séries et durées

Avec les flèches, sélectionne un profil puis valide avec OK. La TV mémorise le dernier choix. Dans une série, descends aux épisodes avec la flèche bas, puis passe de la liste des épisodes aux saisons avec la flèche gauche. La flèche droite revient aux épisodes ou sélectionne leur fiche.

À l’ouverture de la fiche, la TV demande les métadonnées de cette seule vidéo à la Freebox. Le lecteur peut corriger la durée à la lecture. La TV mémorise les mesures pour tous les profils. Une actualisation des vidéos récupère aussi les durées disponibles sur le serveur multimédia.

En l’absence de mesure ou de durée fournie par le serveur, la TV peut utiliser la reprise de lecture. Elle écarte les moyennes des séries et les durées de moins d’une heure provenant uniquement des anciennes fiches. Ces durées apparaissent dès que la TV peut les vérifier. Un fichier incomplet ou dont les métadonnées sont fausses peut toujours donner une durée incorrecte.

## Présentation d’une série

Une série s’ouvre sur son image, son résumé, sa réalisation, son pays, sa note et ses acteurs. Le bouton rouge lance le bon épisode : « Reprendre » pour un épisode commencé, « Continuer » pour le suivant, « Voir » pour une série jamais vue, « Revoir » quand tout est vu. À sa droite, « Ma liste » et les trois avis (« J’aime », « J’adore », « Pas pour moi ») portent sur la série entière.

La flèche bas mène aux options de reprise lorsqu’elles sont disponibles, puis aux acteurs et aux épisodes. OK sur un acteur ouvre sa fiche, où se trouve son « J’aime ». Flèche haut depuis le premier épisode ou la première saison ramène à la présentation.

## Fiches des nouvelles vidéos

Une vidéo arrivée sans fiche reçoit sa jaquette, son image de fond, son résumé, ses genres, sa note, son pays et son équipe quelques instants après le lancement, sans rien ouvrir. Cela vaut aussi pour les vidéos importées sans fiche par une version précédente. Un nouvel épisode reprend la fiche de sa série si elle existe déjà. Une fiche venue du catalogue n’est jamais modifiée.

Avec une clé TMDB, tout vient de TMDB en français. Sans clé, ou si TMDB ne répond pas ou ne connaît pas le titre, Wikidata reconnaît le film, Cinemeta donne l’affiche et la distribution, et Wikipédia le résumé en français. Les séries passent par TMDB ou TVmaze.

La TV envoie seulement le titre et l’année lus dans le nom du fichier. Un film est retenu si son titre et son année correspondent. Sans année dans le nom, la durée du fichier départage les homonymes ; en cas de doute, la vidéo reste sans fiche. Une vidéo de moins de 40 minutes sans année et les noms donnés par un téléphone (`IMG_1234`) ne sont pas recherchés. « Réglages PoloFlix » liste les titres restés sans fiche : ajoute l’année au nom du fichier, par exemple `Titre (2010).mkv`, puis relance Poloflix.

Les fiches restent dans la TV et survivent à un nouvel import. Les jaquettes consultées et copiées dans la TV s’affichent aussi hors ligne. Les recherches interrompues reprennent au retour d’Internet. Un titre introuvable est recherché de nouveau après une semaine.

## Aperçu des épisodes

Chaque épisode d’une série affiche une image, un titre, sa date de diffusion, une note et un résumé. Sans réglage, ces données viennent de [TVmaze](https://www.tvmaze.com) (CC BY-SA), avec des résumés en anglais. Le titre lu dans le nom du fichier passe en premier.

Pour les résumés en français, crée une clé gratuite sur [TMDB](https://www.themoviedb.org/settings/api), puis choisis « Passer en français » au-dessus des épisodes (ou « Réglages PoloFlix » dans « Qui regarde ? »), et saisis la « clé d’API » de 32 caractères. Elle vaut pour tous les profils et reste dans la TV. Ne la publie jamais dans ce dépôt. TVmaze complète en anglais les épisodes que TMDB ne décrit pas en français.

À l’ouverture d’une série, la TV envoie son nom (et son titre original s’il est connu) à TVmaze, et à TMDB si une clé est enregistrée, puis télécharge les images. Ni les fichiers, ni les profils, ni l’adresse de la Freebox ne sont transmis. Les textes restent dans la TV et sont relus chaque mois, ou chaque jour s’il manque un épisode. Si la fiche d’une série n’a pas de résumé, d’acteurs, de pays ou de note, ils sont complétés par TMDB (avec une clé) ou par TVmaze. Sans clé, le résumé de la série vient de Wikipédia en français : la TV envoie alors l’identifiant IMDb de la série à Wikidata, puis ouvre la page trouvée.

Si l’aperçu d’un épisode manque hors ligne ou si la série n’est pas reconnue, la liste utilise l’image disponible de la série.

La correspondance se fait par numéro de saison et d’épisode. Une série découpée autrement sur ces sites peut afficher un aperçu décalé.

## Épisodes absents et à venir

Dans la liste des épisodes, un épisode connu de TVmaze ou de TMDB mais absent de la Freebox apparaît grisé à sa place, avec la mention « Pas sur la Freebox », ou « Prochainement » et sa date s’il n’est pas encore diffusé. L’en-tête de la saison les compte. La saison qui suit la dernière présente est proposée avec la mention « Absente ». Les saisons antérieures à la première présente ne sont pas listées.

Ces épisodes ne se lisent pas : **OK** rappelle pourquoi. Pour les séries suivies encore en cours de diffusion, la TV redemande la liste des épisodes au plus tous les trois jours, une série à la fois et jamais pendant une lecture. Les dates dépendent de ces sites et peuvent différer de la diffusion en France.

## Acteurs, réalisateurs et scénaristes

La fiche d’un film ou d’une série montre les photos de l’équipe. OK sur une personne ouvre sa biographie en français, ses dates et ses titres présents dans la collection.

Sans clé TMDB, les photos viennent de Wikimedia Commons, les dates de Wikidata et la biographie de Wikipédia en français. Avec une clé, TMDB passe en premier. La TV envoie alors à ces sites le nom des personnes, l’année et, avec une clé, le titre du film. Rien n’est demandé avant l’ouverture d’un titre. Les réponses restent dans la TV pendant un mois.

Quand plusieurs personnes portent le même nom, celle qui a travaillé sur ce titre est retenue. Si rien ne le prouve, la fiche le dit et reste sans photo. Un nom que Wikidata n’attribue qu’à une seule personne du cinéma ou de la télévision est accepté tel quel.

## Commandes du lecteur

Barre masquée, OK met en pause et les flèches gauche et droite déplacent la lecture de 10 secondes. Haut ou bas affiche la barre. Quand elle est visible, gauche et droite passent d’un bouton à l’autre. Haut mène à la barre de temps, où gauche et droite déplacent la lecture, puis à « Fermer ». La sélection apparaît en blanc.

Sous le titre, la barre indique l’heure à laquelle la vidéo se terminera (« Fin à 22h47 »).

## Chapitres, intro et récap

Quand un fichier MKV contient des chapitres, lu par le service MKV, la barre de temps porte un repère par chapitre et le bouton « Chapitres » en ouvre la liste : **OK** sur un chapitre y mène.

Pendant le générique de début ou le résumé des épisodes précédents, le bouton « Passer l’intro » ou « Passer le récap » s’affiche dix secondes : **OK** saute à la suite. Rien n’est sauté sans ton appui. Les repères viennent des chapitres du fichier quand ils portent ces noms, sinon de [TheIntroDB](https://theintrodb.org), une base tenue par ses utilisateurs : la TV lui envoie l’identifiant IMDb de la série, la saison et l’épisode, rien d’autre, et garde la réponse deux mois. Un repère peut manquer ou être décalé pour ta version du fichier.

Quand le début du générique de fin est connu, la proposition de l’épisode suivant arrive à ce moment-là, et un titre quitté pendant ce générique compte comme vu.

## Fin de lecture et épisode suivant

Un film ou un épisode est considéré comme vu à partir de 95 % de sa durée. Il quitte alors « Reprendre la lecture ». Les titres quittés au générique avec une version précédente sont corrigés au lancement.

À la fin d’un épisode, la TV propose le suivant et le lance par défaut après 10 secondes. Pour décider à chaque fois, ouvre « Qui regarde ? », choisis les préférences de ton profil puis l’onglet « Affichage et lecture », décoche « Lecture automatique de l’épisode suivant » et sélectionne « Enregistrer ». La TV te proposera toujours la suite et attendra ton **OK**.

Retour ou « Arrêter » ferme la proposition. Pendant les 40 dernières secondes, OK passe directement à la suite si la barre du lecteur est masquée. Après trois enchaînements sans utiliser la télécommande, la TV attend une confirmation. Un épisode hors-série n’enchaîne pas sur la saison 1.

« Reprendre la lecture » affiche l’épisode en cours d’une série ou celui qui suit le dernier épisode vu.

## Recommandations

L’accueil propose des titres que le profil n’a ni vus, ni commencés, ni aimés, ni mis dans sa liste. Le classement tient compte, par ordre d’importance, des mentions « J’adore », des mentions « J’aime », des titres vus ou commencés, puis de « Ma liste ». Les genres préférés et la note de la fiche s’y ajoutent. Un visionnage récent compte plus qu’un ancien. Un film masqué compte comme déjà vu : il n’est plus proposé et pèse comme un titre vu ailleurs, sans faire reculer les titres proches. La sélection mélange les genres et change un peu chaque jour.

Sur la fiche d’un film, d’un épisode ou d’une série, le bouton rond au pouce ouvre une bulle avec trois choix, comme chez Netflix. De gauche à droite :

- **Pouce vers le bas, « Pas pour moi »** : le titre n’est plus conseillé (sélection, titres à la une, rayons « Parce que… ») et les titres proches reculent, moins fort qu’un « J’aime » ne les fait monter. Il reste dans les pages Films et Séries et dans la recherche ; pour le retirer du catalogue, masque-le avec l’œil.
- **Pouce, « J’aime »** : les titres proches remontent dans la sélection.
- **Double pouce, « J’adore »** : même effet, plus marqué. Le titre figure aussi dans « J’aime » de « Ma liste », et son rayon s’appelle « Parce que tu adores… ».

Gauche et droite passent d’un choix à l’autre, OK valide et referme la bulle, Retour la referme sans rien changer. Le bouton de la fiche prend ensuite le dessin de l’avis donné.

Un titre porte un seul avis. Pour le remplacer, rouvre la bulle et choisis-en un autre ; OK sur l’avis déjà donné le retire. Les avis sont propres au profil et restent dans la TV.

La sélection compare les genres du profil à leur part habituelle. Regarder beaucoup de drames ne dit rien, il y en a partout ; regarder bien plus de films de guerre ou de westerns que la moyenne les fait monter, et un genre que le profil ne regarde presque jamais fait reculer un titre. Les réalisateurs et les premiers rôles souvent regardés ou aimés ajoutent un plus.

Les rayons « Parce que tu as regardé… », « Parce que tu aimes… » et « Parce que tu adores… » apparaissent quand au moins quatre titres ont assez de points communs (genres, réalisation, distribution). Sans historique ni genre préféré, le rayon s’appelle « À découvrir » et s’appuie sur les notes. Une vidéo restée sans fiche ne peut pas être rapprochée d’une autre.

Depuis une fiche, ouvre un acteur ou un réalisateur puis choisis « J’aime ». Ses titres remontent dans les recommandations du profil, un peu plus s’il a réalisé le titre. Un rayon « Parce que tu aimes… » apparaît à partir de trois titres à découvrir. La mention est retenue par nom : deux homonymes sont confondus.

## Historique Netflix

1. Dans un navigateur, ouvre ton compte Netflix, choisis un profil, puis « Historique » et « Tout télécharger ».
2. Renomme le fichier avec le nom du profil Poloflix, par exemple `Ana.csv`.
3. Sur le disque de la Freebox, crée un dossier `Netflix` dans le dossier Poloflix, à côté du catalogue, et places-y les fichiers.
4. Sur la TV, choisis « Ma Freebox » puis « Importer depuis la Freebox ».

Les films retrouvés dans le catalogue sont marqués comme vus, ainsi que les épisodes dont le fichier donne le numéro. Un film ajouté plus tard à la Freebox l’est au lancement suivant. L’historique oriente les recommandations : ensemble, ses titres pèsent au plus dix « J’aime », et un titre vu il y a des années compte pour 15 % d’un titre récent. Deux œuvres du même nom sont ignorées. 

Dans les préférences de chaque profil, la case **Préférences Netflix** est cochée si son historique a été importé, avec la date à côté. Elle ne se coche pas à la main. La date est celle du fichier sur le disque de la Freebox ; avec le service 0.9.3, qui ne la donne pas, c’est le jour de l’import sur la TV. Un historique importé avant l’arrivée de cette case affiche « date inconnue » jusqu’au prochain import. L’onglet donne aussi le bilan des titres reconnus.

Le fichier de Netflix ne contient que des titres et des dates. Pour qu’un titre absent de la Freebox compte, un fichier `fiches.json` placé dans le même dossier doit en donner les genres, la réalisation, la distribution, le pays et la langue. Ces titres n’apparaissent jamais dans le catalogue. Pour oublier un historique, supprime le fichier du disque et relance l’import. Ne place jamais ces fichiers dans ce dépôt public.

L’import utilise le service 0.9.3. S’il ne démarre pas, le catalogue est importé avec le service 0.9.1, sans l’historique.

## Films masqués et films vus

Masquer un film depuis sa fiche (l’œil) revient à dire que tu l’as déjà vu : il disparaît du catalogue du profil et ne compte plus comme un refus dans les recommandations. Dans « Ma liste » ou dans l’onglet « Affichage et lecture » des préférences du profil, ouvre « Films masqués ». Choisis un titre avec les flèches et appuie sur OK pour le réafficher. « Tout réafficher » annule les masquages manuels du profil pour les titres présents dans le catalogue. Le masquage conserve désormais la liste et les mentions « J’aime ». Les anciennes versions ont pu les effacer.

Dans le même onglet, coche « Masquer les films vus » puis sélectionne « Enregistrer ». Cette option est désactivée par défaut. Elle masque les films terminés, y compris dans la recherche et la liste personnelle. Elle laisse visibles les épisodes et les films à reprendre. Réafficher un titre masqué manuellement conserve ce filtre. Décoche la case pour revoir tous les films terminés.

Les crédits des fiches et des extraits de Wikipédia sont dans « Réglages PoloFlix ».

## Langues et genres par profil

Dans « Qui regarde ? », ouvre les préférences du profil actif. Choisis les langues dans les onglets « Audio par défaut » et « Sous-titres par défaut », les genres dans « Genres préférés », puis « Enregistrer ». Les réglages initiaux sont « Automatique » pour le son et « Désactivés » pour les sous-titres. Le choix « Version originale » dépend de la langue indiquée dans la fiche. Si la langue souhaitée est absente ou non identifiée, la TV conserve son audio ou laisse les sous-titres désactivés.

« Sous-titres par défaut » sur « Désactivés » veut dire « seulement quand il en faut ». Si le son lu n’est pas dans ta langue, la TV active d’elle-même les sous-titres de cette langue quand le fichier en contient : une piste complète de préférence, sinon une piste « forcée ». Ta langue est celle d’« Audio par défaut », le français en « Automatique ». C’est le cas d’un film sans doublage, ou d’une piste doublée que la TV refuse de lire. Le son lu fait foi ; si sa langue n’est pas indiquée dans le fichier, celle de la fiche la remplace. Changer de piste audio dans le menu ajoute ou retire ces sous-titres. En « Version originale », rien n’est ajouté : choisis alors une langue dans « Sous-titres par défaut ». Un choix fait dans le menu, « Désactivés » compris, garde toujours la main pour cette vidéo ou cette série.

Pendant la lecture, appuie sur la flèche bas pour afficher la barre, sélectionne « Audio et sous-titres » avec la flèche droite et valide avec OK. Dans le menu, passe à la colonne « Sous-titres » avec la flèche droite, puis valide la piste avec OK. Le choix s’applique immédiatement et le menu se ferme. Retour ferme le menu sans changement. Le choix manuel est mémorisé par vidéo et par profil. Modifier une langue par défaut réinitialise uniquement les choix manuels de cette catégorie pour le profil actif.

Dans une série, le choix manuel du son ou des sous-titres vaut aussi pour les épisodes suivants de cette série, pour ce profil, tant que la même piste existe.

Quand le son est dans ta langue, la TV active d’elle-même la piste « forcée » dans la langue du son quand le fichier en contient une : elle ne traduit que les passages en langue étrangère. Une piste est tenue pour forcée quand le fichier le signale ou que son nom le dit (« Forced », « Forcé », « Forcés »). Elle n’est jamais prise pour une piste complète.

Après un retour en arrière, les sous-titres s’affichent jusqu’à l’endroit d’où tu es parti, puis s’effacent : pratique pour une réplique mal comprise. La TV prend la piste dans la langue du son, sinon celle de tes préférences, sinon le français. Rien ne change si des sous-titres complets sont déjà affichés. Pour t’en passer, décoche « Sous-titres après un retour en arrière » dans l’onglet « Affichage et lecture » des préférences du profil.

Au bas de la colonne « Sous-titres » du menu, « Taille, fond, décalage » ouvre le réglage des sous-titres. **Haut** et **Bas** choisissent la ligne, **Gauche** et **Droite** changent la valeur, **Retour** revient au menu. Le résultat se voit aussitôt sur l’image, avec un exemple si aucune réplique n’est à l’écran.

- « Taille » : petite, normale, grande ou très grande.
- « Fond » : contour seul, bandeau sombre ou bandeau noir, pour une image claire.
- « Décalage » : si les sous-titres arrivent trop tôt ou trop tard, déplace-les par pas de 0,25 seconde, jusqu’à 10 secondes. **OK** le remet à zéro.

La taille et le fond sont gardés pour le profil. Le décalage est gardé pour le fichier, pour tous les profils, et demande le service MKV. Ces réglages portent sur les sous-titres texte dessinés par Poloflix, pas sur les pistes en images (PGS, VobSub).

La TV essaie le lecteur Samsung AVPlay. Si celui-ci est indisponible, Poloflix peut lire les pistes d’un MKV grâce au service MKV de TizenBrew ou de Poloflix Local. Le traitement local ne modifie aucun fichier. La mention « MKV » et le nombre de pistes apparaissent au bas du menu si le service a reconnu le fichier. Le changement audio peut nécessiter un bref rechargement à la même position. Si la TV ne lit pas la nouvelle piste (DTS ou TrueHD par exemple), Poloflix revient à la précédente après 12 secondes et l’indique au bas du menu. Il ne convertit pas les codecs audio et vidéo.

Pour démarrer plus vite, ce service est lancé peu après l’ouverture de Poloflix, et l’en-tête d’un fichier MKV est lu dès l’ouverture de sa fiche. Pendant la lecture, le catalogue derrière la vidéo n’est plus dessiné et la barre du lecteur n’est mise à jour que lorsqu’elle est visible. Après une longue pause ou une coupure de la Freebox, le service reprend le fichier à l’endroit où il s’était arrêté.

Si l’image se fige pendant un MKV, « Chargement… » s’affiche après une seconde et demie. Au bout de dix secondes, ou plus tôt si le flux est coupé ou si le service ne répond plus, Poloflix rouvre le fichier et reprend au même endroit, avec les mêmes pistes. Si la Freebox est injoignable, il réessaie jusqu’à son retour. Le bas du menu « Audio et sous-titres » indique la dernière reprise et sa cause : « image figée », « flux coupé » ou « service arrêté ». Si le service ne redémarre pas, ou après des échecs répétés au même endroit, la vidéo d’origine prend le relais avec les seules pistes reconnues par le navigateur.

Le service lit les sous-titres texte intégrés aux fichiers MKV (UTF-8, ASS, SSA et WebVTT). Les effets de style, les pistes graphiques comme PGS et VobSub et les fichiers de sous-titres séparés ne sont pas pris en charge par ce service. La compatibilité dépend du fichier, de la prise en charge des requêtes partielles sur la Freebox et du décodeur de la TV. Si le service ne peut pas lire le fichier, le lecteur du navigateur prend le relais avec les seules pistes qu’il détecte.

Les variantes de « Science-fiction » sont regroupées. Le genre « Coréen » utilise le pays de production ou la langue déclarée dans la fiche. Le genre « Français » désigne une production française et non une piste audio en français : la fiche doit indiquer la France et une langue originale française, ou la France comme seul pays. « Western » vient des genres de la fiche. Les deux sont toujours proposés dans les préférences. Dans « Films », un filtre n’apparaît que si au moins un film correspond. Une fiche incomplète peut empêcher ce classement ; les préférences indiquent combien de titres sont concernés.

## Détection de la Freebox

Poloflix contacte Freebox OS pour importer le catalogue indépendamment des annonces UPnP. Elle utilise les adresses locales fournies par la TV, le nom réseau de la Freebox ou la dernière adresse confirmée. Si la détection échoue, choisis « Saisir l’adresse de la Freebox ». Indique l’adresse IPv4 locale du Freebox Server à l’aide du pavé numérique puis sélectionne « Importer ». L’adresse de la passerelle dans les réglages réseau de la TV convient lorsque la Freebox est le routeur du réseau. Si un autre routeur assure cette fonction, renseigne l’adresse locale du Server.

La TV vérifie la présence de Freebox OS avant de demander une autorisation. La détection automatique des nouvelles vidéos et leur lecture nécessitent toujours le serveur multimédia. La TV le contacte directement, à l’adresse des vidéos du catalogue puis sur le port 52424 de la Freebox, en même temps qu’elle écoute les annonces du réseau. Si Freebox OS répond mais pas le serveur multimédia, le message le dit : vérifie que « UPnP AV » est activé dans Freebox OS.

## Premier lancement avec TizenBrew

1. Sur le même réseau privé que le Freebox Server, ouvre Poloflix depuis l’accueil de TizenBrew. Si une ancienne version apparaît, quitte complètement TizenBrew et relance-le après la mise à jour du cache de distribution.
2. Choisis « Importer depuis la Freebox ». Accepte la demande de Poloflix TV sur le boîtier Freebox Server. Seul l’accès aux fichiers est nécessaire dans les autorisations de Freebox OS. Ce droit couvre le système de fichiers du Server. N’accepte que la demande que tu viens de déclencher.
3. Le module recherche le dossier Poloflix à la racine des disques, utilise le premier catalogue compatible trouvé (catalogue-tv.json, sinon catalogue.json, format 4) et copie les images référencées manquantes du dossier Images. Laisse la TV ouverte jusqu’au choix du profil.
4. Ferme et rouvre Poloflix pour contrôler la persistance du catalogue. Lance une vidéo. Le choix des pistes pendant la lecture dépend du lecteur disponible et du fichier.

## Vidéos et fiches

À chaque lancement, Poloflix cherche les nouvelles vidéos en arrière-plan et les ajoute au catalogue, sans attendre ni interrompre une lecture. Cette recherche ne retire aucune vidéo absente du serveur, car un disque peut être débranché ; seule exception, une vidéo absente dont le lien est désormais celui d’un autre fichier. Un fichier renommé garde sa fiche et son historique si sa taille est inchangée. Pendant la recherche, le personnage du logo, en haut à gauche, se gratte la tête. Il s’arrête sans message s’il n’y a rien de nouveau. Sinon, les ajouts s’affichent 9 secondes en bas de l’écran, après la vidéo si une lecture est en cours. Si la recherche échoue, « Ma Freebox » indique pourquoi.

Pour retirer les vidéos supprimées du disque ou lancer la recherche à la main, choisis « Actualiser les vidéos » dans « Ma Freebox » pour relire les titres et les liens UPnP AV, même sans catalogue préparé. Cette action met à jour la liste sur la TV à partir des vidéos actuellement visibles. Les fiches existantes sont conservées pour les fichiers reconnus. Lance-la quand tous tes dossiers sont disponibles. Sans import, seul un profil local par défaut est disponible.

L’actualisation lit les titres du disque. Une fois la TV en ligne, Poloflix peut compléter les fiches manquantes. Pour ajouter des fiches préparées séparément sur le disque, utilise à nouveau « Importer depuis la Freebox ». L’autorisation est gardée dans la TV : un nouvel import ne redemande une confirmation que si elle a été révoquée dans Freebox OS ou si les données de l’application ont été effacées. Les vidéos ne sont jamais copiées. Les réglages de profils et les reprises sont gardés dans la TV et, avec le service 0.9.4, [sur la Freebox](#profils-sur-la-freebox).

## Réseau et confidentialité

La lecture suppose que le serveur multimédia UPnP AV soit actif, avec des adresses accessibles depuis la TV. Dans TizenBrew, le service du module fonctionne en mémoire, écoute uniquement sur la boucle locale et contacte la Freebox en HTTP sur le réseau privé. N’ouvre aucun port sur Internet. Utilise uniquement un réseau de confiance et des modules TizenBrew de confiance, car ils partagent un environnement commun. Poloflix écrit les profils dans `Poloflix/Profils` les images des nouveautés dans `Poloflix/Cache-Nouveautes` et les bandes-annonces dans `Poloflix/Cache-Bandes-annonces`. Le jeton d’accès est gardé dans le stockage local de TizenBrew, que les autres modules installés peuvent lire. Il n’est jamais envoyé hors du réseau local. Les autorisations accordées peuvent être révoquées dans Freebox OS.

Dans Poloflix Local, le jeton et le catalogue sont enregistrés dans l’espace propre à cette application. Les deux services intégrés écoutent uniquement sur la boucle locale. À chaque ouverture, l’interface et ses services partagent un nouvel identifiant de session par le canal de lancement de Tizen.

Pour compléter les fiches en ligne, la TV envoie des titres, des années, des noms de personnes et des identifiants publics (TMDB, IMDb) à TMDB, TVmaze, Wikidata, Wikipédia, Wikimedia Commons, Cinemeta et TheIntroDB. JustWatch reçoit le titre d’une sortie ou d’un film de saga proposé par Netflix ou Canal+ quand tu ouvres sa fiche ou choisis **Voir sur…** dans la bannière de l’accueil. AlloCiné reçoit son propre numéro du film, trouvé par Wikidata à partir de l’identifiant TMDB, quand sa bande-annonce n’est pas déjà sur la Freebox. Sinon, YouTube ou Vimeo reçoit l’identifiant de la bande-annonce à l’ouverture du lecteur dans la fiche, dans la bannière ou depuis la page d’une série. Les contrôles de connexion et de version auprès de jsDelivr et GitHub ne contiennent aucune donnée du catalogue. Les fichiers vidéo, les profils, l’historique et l’adresse de la Freebox restent sur le réseau local. Seul TMDB reçoit la clé TMDB.

## Démarrage du service

Poloflix Local embarque les services Freebox 0.9.4 et MKV 0.9.9. Hors ligne, le module TizenBrew peut utiliser les services déjà chargés sur la TV. Si le service d’import est absent, les vidéos déjà importées restent lisibles et l’actualisation attendra le retour du service.

Le module TizenBrew utilise le service 0.9.3 et, s’il ne démarre pas, le service 0.9.1. Dans ce cas, chaque import redemande une confirmation. Si l’ancien service reste actif, Poloflix demande à TizenBrew de lancer la révision compatible au moment de l’import ou de l’actualisation. Cette opération conserve les tuiles existantes. En cas d’échec, relève le code TV01 à TV08 et le numéro affiché dans Poloflix. Ces codes concernent la liaison avec TizenBrew avant la connexion à Freebox OS.
La capacité du stockage et la compatibilité des formats dépendent du téléviseur.

## Tests

Le dossier `tests` ouvre l’application dans Chromium avec un catalogue fictif, sans TV ni Freebox. Il simule quelques commandes AVPlay pour tester la reprise. La lecture réelle sur Samsung et l’intégration TizenBrew restent à vérifier sur la TV.

```
cd tests
npm install && npx playwright install chromium
npm test          # comportement et bugs déjà corrigés
npm run mesure    # temps des écrans avec 1 000 vidéos
npm run apercu -- --hors-ligne  # Freebox simulée et accès Web coupé
```
