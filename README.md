# Poloflix TV 0.9.28

La télévision lit les vidéos sur le serveur multimédia UPnP AV de la Freebox et conserve le catalogue, les images et les préférences dans son stockage local. Aucun ordinateur ne doit rester allumé. Poloflix fonctionne comme module TizenBrew 2.0.5 ou comme application autonome « Poloflix Local ».

## Mode hors ligne

Quand Internet se coupe, la mention « Hors ligne » apparaît automatiquement. **Laisse la TV reliée à la Freebox en Wi-Fi ou par câble**, avec le disque accessible et UPnP AV activé. Si la TV est complètement déconnectée du réseau local, tu peux encore parcourir le catalogue enregistré, mais la lecture attendra le retour de la Freebox. Les vidéos restent sur le disque.

- Les films et séries de la Freebox, « Ajouts récents », la recherche, les profils, les listes et les reprises restent disponibles. Une vidéo en cours continue à la même position.
- Seuls les films du disque sont proposés dans les sagas. Le rayon « Nouveautés », les réglages TMDB et la vérification des mises à jour disparaissent. Ils reviennent automatiquement avec Internet.
- La TV utilise les fiches, résumés, portraits et affiches enregistrés, même anciens. Si une image manque, l’affiche du disque, le titre, les initiales de la personne ou l’image de la série prennent le relais. Les images du disque sont prioritaires. La TV peut aussi conserver jusqu’à 800 images Web de 3 Mo maximum chacune, dans une limite totale de 48 Mio. Certains sites ne permettent pas la copie.

Poloflix écoute les changements de connexion de la TV. Tant qu’un réseau est détecté, l’application vérifie aussi l’accès à jsDelivr et, en cas d’échec, à GitHub. Ces vérifications légères ne contiennent ni titre, ni clé TMDB, ni adresse de la Freebox. Elles ont lieu à l’ouverture, au retour au premier plan, puis environ chaque minute en ligne ou toutes les 20 secondes en cas de panne.

### Démarrer la TV pendant une coupure

Le [chargeur de TizenBrew](https://github.com/reisxd/TizenBrew/blob/v2.0.5/tizenbrew-app/TizenBrew/service-nextgen/service/utils/moduleLoader.js) peut avoir besoin d’Internet avant même l’ouverture du module. Pour pouvoir démarrer pendant une panne, installe **Poloflix Local** à l’avance. Le fichier `accueil/Poloflix-Local.wgt` contient l’interface et les services Freebox et MKV. Il cible les TV Samsung sous Tizen 5.0 ou ultérieur qui prennent en charge les services Web.

1. Sur GitHub, ouvre [Icône TV et Poloflix Local](https://github.com/romaingazielly/Poloflix-TV/actions/workflows/accueil.yml), puis la fabrication de la version souhaitée. Dans « Artifacts », télécharge `Poloflix-Local.wgt` et décompresse le fichier ZIP. Tu peux aussi fabriquer le paquet en suivant les instructions plus bas.
2. Depuis un ordinateur sur le même réseau, connecte [TizenBrew Installer Desktop](https://github.com/reisxd/TizenBrewInstaller/releases/latest) à la TV en mode développeur. Utilise la [sélection d’un fichier local](https://github.com/reisxd/TizenBrewInstaller/blob/main/client/ui/src/pages/Desktop.jsx) et choisis `Poloflix-Local.wgt`. À partir de Tizen 7, suis les étapes de signature Samsung proposées par l’installateur. Si tu utilises aussi TizenBrew, rétablis ensuite son adresse de développement habituelle.
3. Ouvre **Poloflix Local**. Choisis « Importer depuis la Freebox » et accepte la demande sur le Freebox Server. Si tu n’as pas de dossier Poloflix préparé, choisis « Actualiser les vidéos » pour parcourir le serveur multimédia.
4. Vérifie la lecture d’un film, puis relance l’application avec la connexion Internet de la box coupée et le réseau local actif.

Cette application a son propre stockage. Le premier import récupère les données du disque. Les réglages, listes, reprises, images Web et clés déjà enregistrés dans TizenBrew y restent. Le paquet autonome se met à jour manuellement. Pour conserver ses données lors d’une mise à jour, utilise la même signature d’auteur et évite de désinstaller l’application.

Pour reconstruire le paquet à partir des sources, utilise Node.js 22 ou plus récent. La première fabrication télécharge les outils de signature du SDK Tizen et chaque fabrication crée un certificat d’auteur temporaire.

```sh
cd accueil
npm ci --ignore-scripts
npm run paquet:local
```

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

Sur la fiche d’un film ou d’une série en cours, descends sous le bouton de lecture. « Depuis le début » relance le film ou l’épisode en cours. « Retirer des reprises » enlève le titre du rayon pour ton profil et conserve ta position, ton historique et ta liste. La fiche permet de le remettre. Il revient aussi quand tu recommences à regarder le titre. Pour une série, le retrait porte sur toute la série, y compris si le rayon proposait déjà l’épisode suivant.

## Sagas

Avec une clé TMDB (voir « Aperçu des épisodes »), la TV regroupe les films d’une même saga, par exemple une série de films à suites. L’accueil affiche un rayon « Sagas » dès que deux films d’une saga sont sur la Freebox. Les sagas commencées passent en premier. Sur une carte, **OK** ouvre la saga et la touche **Lecture** lance le film à voir.

La vue d’une saga présente tous ses films dans l’ordre de sortie. Le bouton du haut lance le film en cours, sinon le premier jamais vu. Les films absents de la Freebox sont grisés, avec la mention « Pas sur la Freebox » ou « À venir » : leur fiche s’ouvre, lecture grisée. Un film masqué pour le profil n’apparaît pas dans sa saga.

Sur la fiche d’un film, descends sous le bouton de lecture pour choisir « Saga… ». Ce bouton apparaît même si un seul film de la saga est sur la Freebox. **Retour** ramène à la fiche, ou à la saga si la fiche a été ouverte depuis elle.

Au premier lancement avec une clé, la TV demande à TMDB, en arrière-plan, la saga de chaque film : elle envoie son titre, deux films à la fois, sans gêner une lecture en cours. Compte quelques minutes pour un grand catalogue. Les réponses restent dans la TV : un film rangé dans une saga n’est plus redemandé, un film seul l’est tous les deux mois, et la liste des films d’une saga est relue chaque mois. Seuls les titres partent : ni fichiers, ni profils, ni adresse de la Freebox. Un film sans année, ou dont le titre et l’année ne correspondent à aucun film de TMDB, reste hors saga.

## Nouveautés

Sur l’accueil, **Nouveautés** précède **Reprendre la lecture**. Avec une [clé TMDB](https://www.themoviedb.org/settings/api), le rayon présente jusqu’à 20 films sortis en France ces 45 derniers jours, en salle ou en vidéo.

Ouvre ton profil en haut à droite, puis **Préférences de [ton prénom] → Nouveautés cinéma**. Choisis les genres que tu aimes, même s’ils sont absents de la Freebox. Ils sont communs aux recommandations de ton profil. Quatre réglages supplémentaires s’appliquent aux nouveautés.

- **Découvertes** — Par défaut, « Mes genres d’abord » place les films qui ont au moins un de tes genres préférés en tête et complète la sélection avec d’autres films. « Mes genres uniquement » limite le rayon à ces genres. « Plus de découvertes » réserve jusqu’à cinq places en fin de rayon à d’autres genres. Sans genre choisi, la TV s’appuie sur tes autres préférences et ton historique.
- **Genres à exclure** — Un seul genre exclu suffit à écarter un film, même s’il fait aussi partie de tes genres préférés.
- **Langues originales** — Les langues choisies sont prioritaires dans chaque groupe. Ce choix ne change ni l’audio ni les sous-titres.
- **Note minimale** — Si tu fixes un seuil sur 10, la TV écarte aussi les films sans note.

La TV tient compte de tes avis, des titres vus ou commencés, de ta liste et de tes personnalités préférées quand l’équipe du film est connue. Sans préférence ni historique correspondant, elle conserve l’ordre de popularité.

**Enregistrer** applique les choix au profil actif. **Retour** annule les modifications du panneau. Si tous les films sont écartés, **Modifier mes critères** permet de rouvrir le panneau depuis l’accueil. **Réinitialiser les filtres** conserve tes genres préférés.

Sans clé, le rayon propose les films de l’année en cours et de l’année précédente présents sur la Freebox. Appuie sur **Haut** depuis une affiche puis sur **OK** pour activer les sorties cinéma. Si la collection ne contient aucun film récent, **Activer les sorties cinéma** reste accessible après « Ma liste ». Une seule clé suffit pour tous les profils.

**OK** ouvre la fiche du film. Un film déjà sur la Freebox garde sa jaquette et sa lecture. La TV le reconnaît à son titre, à un an près. Les films masqués et le réglage « Masquer les films vus » sont respectés. Pour un film absent de la Freebox, la fiche indique « Pas sur la Freebox » et le bouton de lecture est grisé.

La TV conserve jusqu’à 60 sorties en mémoire et actualise cette liste commune une fois par jour. Les demandes de sorties ne transmettent ni profil, ni historique, ni catalogue. En cas de panne de TMDB, la dernière liste reste utilisable pendant 14 jours, puis la TV propose les films récents de la Freebox et le bouton « Réessayer ». Hors ligne, le rayon disparaît.

## Ma liste et recherche

Dans « Ma liste », choisis « Enregistrés », « À reprendre », « J’aime » ou « Déjà vus ». Chaque série compte une seule fois. Un épisode terminé suffit pour que la série figure dans « Déjà vus ». Les masquages du profil restent actifs dans ces quatre vues.

Ouvre la loupe, puis appuie sur **Bas** pour parcourir les filtres sans saisir de texte. Choisis les films, les séries ou les films de 90 minutes ou moins, puis éventuellement un genre. Le filtre de durée est proposé si la TV connaît au moins un film correspondant. Il exclut les durées inconnues. Les pages « Films » et « Séries » permettent aussi de choisir un genre.

Tu peux combiner les mots dans le désordre, par exemple un nom d’acteur et une année. La recherche donne la priorité aux titres, y compris dans leur langue originale, et consulte aussi les fiches, les noms de fichiers et les dossiers. Appuie sur **OK** dans le champ pour passer au premier résultat. Les recherches restent sur la TV.

## Navigation dans les fiches

La fiche d’un film ou d’un épisode occupe tout l’écran. OK lance la lecture. Appuie sur la flèche haut depuis les commandes pour sélectionner « Retour », puis sur OK. La touche Retour de la télécommande te ramène directement au catalogue ou à la liste des épisodes. Les flèches bas et haut permettent aussi de parcourir la distribution et les informations détaillées.

## Profils, séries et durées

Avec les flèches, sélectionne un profil puis valide avec OK. La TV mémorise le dernier choix. Dans une série, descends aux épisodes avec la flèche bas, puis passe de la liste des épisodes aux saisons avec la flèche gauche. La flèche droite revient aux épisodes ou sélectionne leur fiche.

À l’ouverture de la fiche, la TV demande les métadonnées de cette seule vidéo à la Freebox. Le lecteur peut corriger la durée à la lecture. La TV mémorise les mesures pour tous les profils. Une actualisation des vidéos récupère aussi les durées disponibles sur le serveur multimédia.

En l’absence de mesure ou de durée fournie par le serveur, la TV peut utiliser la reprise de lecture. Elle écarte les moyennes des séries et les durées de moins d’une heure provenant uniquement des anciennes fiches. Ces durées apparaissent dès que la TV peut les vérifier. Un fichier incomplet ou dont les métadonnées sont fausses peut toujours donner une durée incorrecte.

## Présentation d’une série

Une série s’ouvre sur son image, son résumé, sa réalisation, son pays, sa note et ses acteurs. Le bouton rouge lance le bon épisode : « Reprendre » pour un épisode commencé, « Continuer » pour le suivant, « Voir » pour une série jamais vue, « Revoir » quand tout est vu. À sa droite, « Ma liste » et « J’aime » portent sur la série entière.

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

## Acteurs, réalisateurs et scénaristes

La fiche d’un film ou d’une série montre les photos de l’équipe. OK sur une personne ouvre sa biographie en français, ses dates et ses titres présents dans la collection.

Sans clé TMDB, les photos viennent de Wikimedia Commons, les dates de Wikidata et la biographie de Wikipédia en français. Avec une clé, TMDB passe en premier. La TV envoie alors à ces sites le nom des personnes, l’année et, avec une clé, le titre du film. Rien n’est demandé avant l’ouverture d’un titre. Les réponses restent dans la TV pendant un mois.

Quand plusieurs personnes portent le même nom, celle qui a travaillé sur ce titre est retenue. Si rien ne le prouve, la fiche le dit et reste sans photo. Un nom que Wikidata n’attribue qu’à une seule personne du cinéma ou de la télévision est accepté tel quel.

## Commandes du lecteur

Barre masquée, OK met en pause et les flèches gauche et droite déplacent la lecture de 10 secondes. Haut ou bas affiche la barre. Quand elle est visible, gauche et droite passent d’un bouton à l’autre. Haut mène à la barre de temps, où gauche et droite déplacent la lecture, puis à « Fermer ». La sélection apparaît en blanc.

## Fin de lecture et épisode suivant

Un film ou un épisode est considéré comme vu à partir de 95 % de sa durée. Il quitte alors « Reprendre la lecture ». Les titres quittés au générique avec une version précédente sont corrigés au lancement.

À la fin d’un épisode, la TV propose le suivant et le lance par défaut après 10 secondes. Pour décider à chaque fois, ouvre « Qui regarde ? », choisis les préférences de ton profil, décoche « Lecture automatique de l’épisode suivant » et sélectionne « Enregistrer ». La TV te proposera toujours la suite et attendra ton **OK**.

Retour ou « Arrêter » ferme la proposition. Pendant les 40 dernières secondes, OK passe directement à la suite si la barre du lecteur est masquée. Après trois enchaînements sans utiliser la télécommande, la TV attend une confirmation. Un épisode hors-série n’enchaîne pas sur la saison 1.

« Reprendre la lecture » affiche l’épisode en cours d’une série ou celui qui suit le dernier épisode vu.

## Recommandations

L’accueil propose des titres que le profil n’a ni vus, ni commencés, ni aimés, ni mis dans sa liste. Le classement tient compte, par ordre d’importance, des mentions « J’aime », des titres vus ou commencés, puis de « Ma liste ». Les genres préférés et la note de la fiche s’y ajoutent. Un visionnage récent compte plus qu’un ancien. Masquer un film jamais vu fait reculer les titres proches. La sélection mélange les genres et change un peu chaque jour.

Les rayons « Parce que tu as regardé… » et « Parce que tu aimes… » apparaissent quand au moins quatre titres ont assez de points communs (genres, réalisation, distribution). Sans historique ni genre préféré, le rayon s’appelle « À découvrir » et s’appuie sur les notes. Une vidéo restée sans fiche ne peut pas être rapprochée d’une autre.

Depuis une fiche, ouvre un acteur ou un réalisateur puis choisis « J’aime ». Ses titres remontent dans les recommandations du profil, un peu plus s’il a réalisé le titre. Un rayon « Parce que tu aimes… » apparaît à partir de trois titres à découvrir. La mention est retenue par nom : deux homonymes sont confondus.

## Historique Netflix

1. Dans un navigateur, ouvre ton compte Netflix, choisis un profil, puis « Historique » et « Tout télécharger ».
2. Renomme le fichier avec le nom du profil Poloflix, par exemple `Ana.csv`.
3. Sur le disque de la Freebox, crée un dossier `Netflix` dans le dossier Poloflix, à côté du catalogue, et places-y les fichiers.
4. Sur la TV, choisis « Ma Freebox » puis « Importer depuis la Freebox ».

Les films retrouvés dans le catalogue sont marqués comme vus, ainsi que les épisodes dont le fichier donne le numéro. Un film ajouté plus tard à la Freebox l’est au lancement suivant. L’historique oriente les recommandations : ensemble, ses titres pèsent au plus deux « J’aime ». Deux œuvres du même nom sont ignorées. Les préférences du profil donnent le bilan.

Le fichier de Netflix ne contient que des titres et des dates. Pour qu’un titre absent de la Freebox compte, un fichier `fiches.json` placé dans le même dossier doit en donner les genres, la réalisation, la distribution, le pays et la langue. Ces titres n’apparaissent jamais dans le catalogue. Pour oublier un historique, supprime le fichier du disque et relance l’import. Ne place jamais ces fichiers dans ce dépôt public.

L’import utilise le service 0.9.3. S’il ne démarre pas, le catalogue est importé avec le service 0.9.1, sans l’historique.

## Films masqués et films vus

Dans « Ma liste » ou dans les préférences du profil, ouvre « Films masqués ». Choisis un titre avec les flèches et appuie sur OK pour le réafficher. « Tout réafficher » annule les masquages manuels du profil pour les titres présents dans le catalogue. Le masquage conserve désormais la liste et les mentions « J’aime ». Les anciennes versions ont pu les effacer.

Dans les préférences, coche « Masquer les films vus » puis sélectionne « Enregistrer ». Cette option est désactivée par défaut. Elle masque les films terminés, y compris dans la recherche et la liste personnelle. Elle laisse visibles les épisodes et les films à reprendre. Réafficher un titre masqué manuellement conserve ce filtre. Décoche la case pour revoir tous les films terminés.

Les crédits des fiches et des extraits de Wikipédia sont dans « Réglages PoloFlix ».

## Langues et genres par profil

Dans « Qui regarde ? », ouvre les préférences du profil actif. Sélectionne les langues audio et de sous-titres, les genres puis « Enregistrer ». Les réglages initiaux sont « Automatique » pour le son et « Désactivés » pour les sous-titres. Le choix « Version originale » dépend de la langue indiquée dans la fiche. Si la langue souhaitée est absente ou non identifiée, la TV conserve son audio ou laisse les sous-titres désactivés.

Pendant la lecture, appuie sur la flèche bas pour afficher la barre, sélectionne « Audio et sous-titres » avec la flèche droite et valide avec OK. Dans le menu, passe à la colonne « Sous-titres » avec la flèche droite, puis valide la piste avec OK. Le choix s’applique immédiatement et le menu se ferme. Retour ferme le menu sans changement. Le choix manuel est mémorisé par vidéo et par profil. Modifier une langue par défaut réinitialise uniquement les choix manuels de cette catégorie pour le profil actif.

La TV essaie le lecteur Samsung AVPlay. Si celui-ci est indisponible, Poloflix peut lire les pistes d’un MKV grâce au service MKV de TizenBrew ou de Poloflix Local. Le traitement local ne modifie aucun fichier. La mention « MKV » et le nombre de pistes apparaissent au bas du menu si le service a reconnu le fichier. Le changement audio peut nécessiter un bref rechargement à la même position. Si la TV ne lit pas la nouvelle piste (DTS ou TrueHD par exemple), Poloflix revient à la précédente après 12 secondes et l’indique au bas du menu. Il ne convertit pas les codecs audio et vidéo.

Pour démarrer plus vite, ce service est lancé peu après l’ouverture de Poloflix, et l’en-tête d’un fichier MKV est lu dès l’ouverture de sa fiche. Pendant la lecture, le catalogue derrière la vidéo n’est plus dessiné et la barre du lecteur n’est mise à jour que lorsqu’elle est visible. Après une longue pause ou une coupure de la Freebox, le service reprend le fichier à l’endroit où il s’était arrêté.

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

L’actualisation lit les titres du disque. Une fois la TV en ligne, Poloflix peut compléter les fiches manquantes. Pour ajouter des fiches préparées séparément sur le disque, utilise à nouveau « Importer depuis la Freebox ». L’autorisation est gardée dans la TV : un nouvel import ne redemande une confirmation que si elle a été révoquée dans Freebox OS ou si les données de l’application ont été effacées. Les vidéos ne sont jamais copiées. Les réglages de profils et les reprises restent propres à la TV.

## Réseau et confidentialité

La lecture suppose que le serveur multimédia UPnP AV soit actif, avec des adresses accessibles depuis la TV. Dans TizenBrew, le service du module fonctionne en mémoire, écoute uniquement sur la boucle locale et contacte la Freebox en HTTP sur le réseau privé. N’ouvre aucun port sur Internet. Utilise uniquement un réseau de confiance et des modules TizenBrew de confiance, car ils partagent un environnement commun. Poloflix n’écrit aucun fichier sur le disque Freebox. Le jeton d’accès est gardé dans le stockage local de TizenBrew, que les autres modules installés peuvent lire. Il n’est jamais envoyé hors du réseau local. Les autorisations accordées peuvent être révoquées dans Freebox OS.

Dans Poloflix Local, le jeton et le catalogue sont enregistrés dans l’espace propre à cette application. Les deux services intégrés écoutent uniquement sur la boucle locale. À chaque ouverture, l’interface et ses services partagent un nouvel identifiant de session par le canal de lancement de Tizen.

## Démarrage du service

Poloflix Local embarque les services Freebox 0.9.3 et MKV 0.9.9. Hors ligne, le module TizenBrew peut utiliser les services déjà chargés sur la TV. Si le service d’import est absent, les vidéos déjà importées restent lisibles et l’actualisation attendra le retour du service.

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
