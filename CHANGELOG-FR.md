# Journal des modifications

## 3.28.2 - 2027-01-02

### Corrections de bugs

- **Correction du faux conflit `uiPanel 'quota-modal'`** — `PluginRegistry.register()` respecte désormais un `pluginId` explicite identique au propriétaire lors des mises à jour asynchrones (empêchant `openfox-google-antigravity` de passer en `Error` quand `openfox-quota` rafraîchit sa modale).
- **Complétion de `CHANGELOG-FR.md` et sécurisation de l’étape `Notify Teams`** — ajout des sections manquantes (`3.27.4`–`3.28.2`) et ajout de `continue-on-error: true` sur `Notify Teams` dans le workflow `Publish`.

## 3.28.1 - 2027-01-02

### Corrections de bugs

- **Section des microphones désactivés dans Dictée vocale** — retirer un micro de la liste de priorité le déplace désormais dans une section **Microphones désactivés / disponibles** avec un bouton **Réactiver**.
- **Validation des raccourcis globaux non-ASCII (ex. `§`)** — `keyboardEventToAccelerator()` utilise `event.code` sur claviers AZERTY/ISO et rejette proprement les touches non supportées par Electron.

## 3.28.0 - 2027-01-02

### Nouveautés

- **Onglet Dictée vocale (Speech to Text) dans les Paramètres globaux** — affichage du modèle `tinyasr` actif, choix de la langue (détection auto ou forcée), chargement au clic ou au démarrage, et priorité des microphones avec les micros débranchés en gris.
- **Bridge de dictée globale pour OpenFox Desktop** — raccourcis globaux configurables, overlay flottant `Dictate`, copie presse-papiers et collage automatique dans le champ actif.

### Corrections de bugs

- **Préservation des données des plugins lors des réinstallations GitHub/locales** — `install.ts` sauvegarde et restaure `credentials.json`, `credentials.key`, `settings.json`, `*.db`/`*.sqlite*` et `data/` pour ne plus perdre les comptes connectés.

## 3.27.11 - 2027-01-02

### Corrections de bugs

- **Rechargement automatique avec ressources fraîches après mise à jour** — `App.tsx` recharge automatiquement la page si le serveur redémarre sur une nouvelle version, pour afficher immédiatement la nouvelle interface et la modale **Nouveautés**.
- **Modèles toujours visibles dans Edit Provider pour Google Antigravity** — `ProviderModal.tsx` affiche toujours **Add model manually** et **Selected Models** pour un provider existant ou `google-antigravity-transport`.
- **Correction des tests `SessionPane.test.tsx`**.

## 3.27.10 - 2027-01-02

### Corrections de bugs

- **Affichage instantané des comptes dans Edit Provider** — `provider.modal.auth` contourne la file d’attente des RPC de fond (`MAX_CONCURRENT_BACKGROUND_RPCS = 2`) et réagit immédiatement aux push `plugin.ui_state`.
- **Correction des tests `Header.test.tsx`**.

## 3.27.9 - 2027-01-02

### Corrections de bugs

- **Formatage Prettier de `Header.tsx`** et mise à jour de `CHANGELOG.md`.

## 3.27.8 - 2027-01-02

### Corrections de bugs

- **Cards plugins en pleine largeur** — description, avertissements et tags utilisent toute la largeur de la card dans `PluginsTab.tsx`.

## 3.27.7 - 2027-01-02

### Corrections de bugs

- **Correction TypeScript dans `DangerLevelSelector.tsx`**.

## 3.27.6 - 2027-01-02

### Améliorations

- **Bouton Paramètres (rouage) placé tout à droite du header** (juste avant **Logout** s’il est affiché).

## 3.27.5 - 2027-01-02

### Améliorations

- **Bouton navigateur intégré déplacé dans le header de conversation** (`SessionPane.tsx`).
- **Bouton Logout tout à droite et masqué sans mot de passe**.
- **Sélecteur Danger Level migré vers `DropdownMenu`** (mode `dangerous` en rouge + bouton crayon vers **Default Danger Level** pour `whitelist`/`whitelist_only`).

## 3.27.4 - 2027-01-02

### Corrections de bugs

- **`browser.openLinksIn` par défaut passé à `external`** (navigateur par défaut de l’OS).

## 3.27.3 - 2027-01-02

### Corrections de bugs

- **Application de `OPENFOX_NO_BROWSER=1` après une mise à jour** — `supervisor.ts` et `respawnSelf()` définissent désormais `OPENFOX_NO_BROWSER=1` en plus de `--no-browser`, et `serve.ts` le respecte pour qu’une mise à jour depuis l’interface web ne rouvre plus d’onglet navigateur.

## 3.27.2 - 2027-01-02

### Améliorations

- **Ajout du sélecteur Agent par défaut en haut de Personnalisations → Agents** — extraction du composant partagé `ProjectDefaultAgentField` (réutilisé par les Paramètres du projet) afin de modifier l’agent par défaut du projet directement dans **Personnalisations → Agents**.
- **Suppression du menu déroulant sur le nom du projet en vue divisée** — en mode Split View, le nom du projet n’ouvre plus le menu (`Manage tasks`, `Open project folder`, `Edit project settings`), qui reste disponible uniquement en vue normale.

## 3.27.1 - 2027-01-02

### Nouveautés

- **Ajout de l’onglet Navigateur dans les Paramètres globaux (façon Antigravity)** — configurez **Ouvrir les liens dans** (`Navigateur externe` / `Navigateur intégré`), **Emplacement des téléchargements** (sélecteur natif sous `openfox-desktop`), **Données de navigation** (**Gérer** les cookies par site et **Effacer**), et **Autorisations du navigateur agent** (règles Autoriser/Bloquer pour **Accès aux URLs** et **Téléchargement de fichiers**, appliquées par `desktop_browser` et Electron).

## 3.27.0 - 2027-01-02

### Nouveautés

- **Navigateur intégré façon Antigravity pour OpenFox Desktop** — dans `openfox-desktop` (`v0.2.0+`), OpenFox se connecte au bridge local `WebContentsView` (`/api/desktop-browser`) et affiche un panneau navigateur redimensionnable à droite des sessions (`DesktopBrowserPanel`) avec icône globe dans le header, barre URL/navigation, masquage automatique sous les modales/menus et bandeau **Reprendre** en cas d’arrêt.
- **Nouvel outil `desktop_browser` et skill `browser-desktop`** — les agents disposent d’une automatisation CDP rapide (`open`, `snapshot`, `click`, `fill`, `type`, `press`, `scroll`, `evaluate`, `screenshot`, `back`, `forward`, `reload`, `close`, `status`, `resume`) avec un paramètre optionnel `intent` affiché en direct dans la bulle blanche du curseur IA sur la page. Quand `openfox-desktop` est connecté, le skill `browser-desktop` remplace automatiquement `browser` (`@playwright/cli`) ; dans un navigateur classique, rien ne change.

## 3.26.16 - 2027-01-02

### Corrections de bugs

- **Détection d’OpenFox Desktop déjà installé dans Paramètres → Mises à jour** — dans le navigateur, OpenFox vérifie désormais `GET /api/auto-update/desktop-status` et remplace le bouton **Installer openfox-desktop** par **OpenFox Desktop est installé** (avec un bouton **Ouvrir OpenFox Desktop** via `POST /api/auto-update/launch-desktop`) lorsque l’application est déjà présente.

## 3.26.15 - 2027-01-02

### Améliorations

- **Intégration des boutons de fenêtre macOS dans l’en-tête OpenFox sous OpenFox Desktop** — sur macOS dans `openfox-desktop` (`titleBarStyle: 'hiddenInset'`), l’en-tête réserve désormais l’espace à gauche (`pl-[76px]`) pour les feux tricolores et permet de déplacer la fenêtre depuis les zones vides tout en gardant tous les boutons cliquables.

## 3.26.14 - 2027-01-02

### Améliorations

- **Onglets dédiés Sauvegardes et Serveurs MCP dans les Paramètres** — **Sauvegardes et restauration** a été déplacé de **Mises à jour** vers son propre onglet **Sauvegardes**, et **Serveurs MCP** a été déplacé d’**Outils** vers son propre onglet **Serveurs MCP**.

### Corrections de bugs

- **Restauration du menu « Ouvrir dans » (Finder, VS Code, Xcode, Android Studio, IntelliJ IDEA, Terminal) dans l’en-tête de session en vue divisée** — `SessionPane` affiche désormais un `ProjectOpenMenu` compact avec les boutons d’action à droite du nom de la session.

## 3.26.13 - 2027-01-02

### Corrections de bugs

- **Évite les rate-limits de l’API REST GitHub lors de l’installation d’OpenFox Desktop** — `POST /api/auto-update/install-desktop` lit désormais d’abord le manifeste `electron-builder` (`latest-mac.yml`, `latest.yml`, `latest-linux.yml`) directement sur le CDN GitHub Releases, puis se replie sur l’API GitHub uniquement si le manifeste est indisponible.

## 3.26.12 - 2027-01-02

### Améliorations

- **Installation directe d’OpenFox Desktop depuis Paramètres → Mises à jour** — le bouton **Installer openfox-desktop** appelle désormais `POST /api/auto-update/install-desktop` pour télécharger, installer et lancer la dernière release compatible sur macOS (`.dmg`/`.zip` vers `/Applications` ou `~/Applications`), Windows (`.exe`) et Linux (`.AppImage` / `.deb`) au lieu d’ouvrir une URL.

### Corrections de bugs

- **Plus d’ouverture d’un nouvel onglet navigateur après une mise à jour depuis l’interface** — le superviseur CLI ajoute désormais `--no-browser` lors de la relance après `RESTART_EXIT_CODE` (`75`), sans dupliquer l’option sur les redémarrages suivants.

## 3.26.11 - 2027-01-02

### Améliorations

- **Carte d’information et mise à jour dédiée pour OpenFox Desktop dans Paramètres → Mises à jour** — dans le navigateur, **Paramètres → Mises à jour** affiche désormais un encart présentant l’application native avec un bouton **Installer openfox-desktop**. Lorsque OpenFox tourne dans `openfox-desktop`, cet encart est remplacé par une section dédiée à la mise à jour d’**OpenFox Desktop** (version, mode serveur existant/géré, vérification/téléchargement/installation via `window.openfoxDesktop`).

## 3.26.10 - 2027-01-02

### Améliorations

- **Onglets des Paramètres affichés en colonne verticale à gauche** — la modale **Paramètres** utilise désormais une barre latérale verticale défilable (comme **Personnalisations**) afin que tous les onglets natifs et ceux des plugins restent visibles sans être coupés à droite. `SettingsTabs` accepte maintenant `orientation="vertical"` (`horizontal` par défaut).

## 3.26.9 - 2027-01-02

### Améliorations

- **Déplacement des mises à jour, du journal des modifications et des sauvegardes dans un onglet dédié Paramètres → Mises à jour** — la vérification, le canal, le registre, la fréquence, le journal (`Afficher lors des mises à jour`), les sauvegardes et le point de notification disposent désormais de leur propre onglet séparé d’**Avancé**. Les notifications de mise à jour ouvrent directement Paramètres → Mises à jour.

## 3.26.8 - 2027-01-02

### Améliorations

- **Indicateur animé façon Antigravity sur les conversations actives** — les conversations en cours d’exécution affichent désormais une grille 2×2 de points animés à droite dans **Panneaux ouverts** et **Autres** (avec prise en charge de `prefers-reduced-motion` et masquage automatique au survol des actions du panneau).

## 3.26.7 - 2027-01-02

### Corrections de bugs

- **La carte d’un plugin se met désormais à jour immédiatement sans F5** — après une mise à jour, une réinstallation ou une suppression depuis Paramètres → Plugins, l’entrée `updateAvailable` du plugin est retirée aussitôt (disparition immédiate du bouton **Mettre à jour**, du badge `vX disponible` et du compteur) et les diagnostics plugins sont invalidés. Le badge et le bouton vérifient également que `latestVersion !== plugin.version`.

## 3.26.6 - 2027-01-02

### Améliorations

- **Option de choix du registre de mise à jour (`npm` / `github`)** — Paramètres → Avancé permet désormais de choisir entre le **registre npm** (par défaut) et **GitHub** pour vérifier et installer les mises à jour d’OpenFox (réglage `update.registry` et option `openfox update --registry npm|github`). En mode `github`, OpenFox détecte immédiatement le dernier tag semver poussé via l’API GitHub (avec fallback `git ls-remote`) et installe directement depuis ce tag (clone, compilation et empaquetage local en installation npm globale), sans attendre la validation npm.

## 3.26.5 - 2027-01-02

### Corrections de bugs

- **Presets « Add Provider » instantanés et Split View fluide avec 10–15+ panneaux ouverts** — mise en cache de `/api/provider-presets` via `providerPresetsResource` (`maxAgeMs: 60s`, invalidé au rafraîchissement des plugins) et de `pluginListResource` (`maxAgeMs: 60s`) pour afficher immédiatement tous les presets de plugins à l’ouverture d’Add Provider. `enterSplitView` affiche désormais tous les panneaux ouverts et charge le panneau actif en premier, laisse les panneaux cachés en chargement paresseux en mode `Seul` (avec titre et icône de workspace issus du résumé de session), plafonne le chargement des panneaux secondaires à 2 en parallèle en mode `Colonnes`/`Grille`, empêche les panneaux en arrière-plan d’envoyer `session.load` ou d’écraser les processus globaux, et charge proprement le panneau survivant lors de `closePane`. `session.load` réutilise désormais `getEventsSinceSnapshotTail` (cache porté à 96 Mo) au lieu de relire les snapshots complets via `getEventsSinceSnapshot`.

## 3.26.4 - 2027-01-02

### Corrections de bugs

- **Élimination de la saturation des connexions navigateur causée par les rafales de RPC plugins** — ajout d’un ordonnanceur borné (`MAX_CONCURRENT_BACKGROUND_RPCS = 2`) pour les RPC plugins en arrière-plan (`PluginZone`, `PluginBadges`, `useInitPanelContent`, `useLivePanelContent`), afin de garder 4 des 6 connexions HTTP/1.1 de Chromium libres pour les actions utilisateur (`POST /api/sessions`, `GET /api/sessions/:id`, clics). `prewarmZoneContent` ne préchauffe plus récursivement les `pluginZone` imbriqués des panneaux repliés (évitant plus de 50 POST simultanés sur les workspaces multi-dépôts), `useContentSource` fusionne les requêtes en vol avec le préchauffage, ignore les rafraîchissements `refreshMs` qui se chevauchent et les onglets masqués, et annule les requêtes obsolètes au démontage ou changement de contexte. L’interface mémorise également les plugins qui n’implémentent pas `initPanel` pour éviter les erreurs 400 répétées.

## 3.26.3 - 2027-01-02

### Corrections de bugs

- **Correction des lenteurs de plusieurs secondes à l’ouverture de projets, la création de sessions et les clics** — `GET /api/mcp/servers?workdir=…` ne bloque plus en attendant la connexion de serveurs MCP projet lents ou inactifs (jusqu’à 44 s constatés) : il renvoie immédiatement l’état courant et synchronise en arrière-plan via `mcp.servers.changed`. Ajout d’un cache borné `tailSnapshotCache` dans `getEventsSinceSnapshotTail()` pour ne plus relire et parser 24–32 Mo à chaque clic, passage des routes d’action (`provider`, `pin-effort`, `mode`, `danger-level`, `night-mode`, `mcp/overrides`) et de `setDangerLevel`/`setNightMode`/`renameSession`/`setRunning` sur les métadonnées légères, et remplacement du chargement de 1 000 sessions dans `createSession()` par `COUNT(*)`.

## 3.26.2 - 2027-01-01

### Corrections de bugs

- **La reprise d’une conversation arrêtée dans un sub-agent reprend désormais vraiment dans ce sub-agent** — `findInterruptedSubAgentsFromEvents` et `buildSubAgentContextMessages` lisent maintenant les messages consolidés dans `turn.snapshot` (y compris `snapshot_messages`), afin de préserver tout l’historique, les appels d’outils et les résultats après snapshot ou redémarrage. La reprise d’un workflow arrêté sur une étape `sub_agent` ignore aussi la limite de 30 minutes et envoie un prompt de reprise court au lieu de dupliquer la consigne complète.

## 3.26.1 - 2027-01-01

### Corrections de bugs

- **La mise à jour depuis l’interface redémarre désormais OpenFox sans le tuer** — l’arrêt du serveur coupe maintenant les plugins, dev servers, serveurs MCP et pools LSP en parallèle avec un délai borné et ferme les connexions HTTP keep-alive pour éviter que `httpServer.close()` ne bloque jusqu’au timeout. Si le délai expire malgré tout pendant un redémarrage de mise à jour, le serveur quitte avec le code `RESTART_EXIT_CODE` (`75`) pour le superviseur (ou relance un processus détaché sans superviseur, en nettoyant `OPENFOX_SUPERVISED`) et déclenche aussi le redémarrage sur l’événement `close` de la réponse si l’onglet a été fermé pendant l’update.

## 3.26.0 - 2027-01-01

### Améliorations

- **Serveurs LSP partagés par projet avec libération automatique** — les conversations sur un même dossier partagent désormais un seul gestionnaire LSP mutualisé (compté par session) au lieu de dupliquer des processus `tsserver` / `pyright`, et les serveurs inactifs sont arrêtés automatiquement après 10 minutes.
- **Démarrage paresseux des serveurs MCP par projet** — OpenFox ne connecte plus que les serveurs MCP globaux au démarrage ; les serveurs MCP d’un projet sont connectés à la demande à l’ouverture d’une session ou de la vue MCP de ce projet, réduisant fortement le temps de démarrage et la RAM avec beaucoup de projets.
- **Écritures de streaming regroupées et SQLite optimisé** — les événements `message.delta` et `message.thinking` sont diffusés instantanément aux clients WebSocket tout en étant écrits dans SQLite par lots transactionnels (requêtes préparées mises en cache et séquences en mémoire) ; SQLite active des PRAGMAs WAL optimisés, des index couvrants sur `sessions` et une table dédiée `session_prompt_cache`.
- **Chargement partiel des snapshots et lectures de session en une passe** — l’ouverture d’une session et les mises à jour `session.state` ne chargent plus que les derniers messages visibles depuis `snapshot_messages` au lieu de parser des snapshots de plusieurs dizaines de Mo, et les routes s’appuient sur une lecture légère des métadonnées (`getSessionMeta`).
- **Diffusion WebSocket, maintenance et repliement allégés** — `subscribeAll` filtre désormais les événements par session active avant de réveiller chaque onglet, la maintenance au démarrage utilise des requêtes SQL uniques avec consolidation fractionnée, `fold-messages` supprime l’insertion d’outils en O(N²) et les copies de tableaux, et `PluginZone` ignore le préchauffage dans les onglets masqués.

## 3.25.1 - 2027-01-01

### Corrections

- **OpenFox ne meurt plus en silence pendant qu’un agent tourne** — les plantages sont consignés dans `<dataDir>/logs/openfox.log` (rotation 5 Mo × 3) avec la pile, le profil mémoire, les outils actifs, les sessions et les processus d’arrière-plan, plus un échantillon mémoire toutes les 60 s ; le journal ne peut plus faire tomber le processus sur un contexte circulaire ou BigInt, et une exception non interceptée affiche désormais le chemin du journal avant de quitter.
- **Un plantage ne met plus fin à la session** — la commande `openfox` seule supervise le serveur et le relance après une sortie anormale (backoff 1 s → 3 s → 10 s → 30 s, jusqu’à 4 plantages) en consignant la cause ; `SIGINT`/`SIGTERM` et le redémarrage de mise à jour mettent fin à la chaîne. Les harnais peuvent s’en exclure avec `OPENFOX_NO_SUPERVISOR=1`.
- **Une sortie de commande énorme ne peut plus épuiser la mémoire** — `run_command`, les étapes shell de workflow, les processus d’arrière-plan et le terminal conservent une tête et une queue glissantes bornées (2 Mo pour les commandes, 5 000 lignes / 1 Mo pour les processus d’arrière-plan, 4 Mo pour l’historique du terminal) au lieu de tout accumuler avant de tronquer.
- **Un agent ne peut plus tuer le serveur OpenFox lui-même** — `run_command` refuse les commandes visant le port écouté par OpenFox (10369 par défaut), `pkill` sur openfox/node ou son propre PID ; tuer des processus sur n’importe quel autre port reste autorisé.

## 3.25.0 - 2027-01-01

### Nouveautés

- **Zones de plugin par dépôt sur la ligne de branche** — un autre plugin peut désormais s’afficher dans une carte de dépôt : `session.sidebar.git.branch.row` se place dans la ligne de branche à gauche du nom de branche (une seule ligne défilante), `session.sidebar.git.branch` sous la ligne, et le nom de branche devient lui-même le bouton de changement de branche. Les deux zones sont aussi montées dans la barre latérale mono-projet et reçoivent `repoPath`, `branch`, `repoName` et `workspaceName`.
- **Un arbre de plugin peut héberger des zones de plugin** — un nœud déclaratif `pluginZone` monte une autre zone de plugin sur place, avec garde anti-récursion, cache de contenu borné et préchauffage, pour que la ligne imbriquée s’affiche avec la carte qui la porte au lieu d’un aller-retour plus tard.
- **Nœuds diff, log, image et markdown** — un plugin peut rendre un diff unifié (gouttière de numéros de ligne, lignes `+`/`-`, fonds rouge/vert), un journal avec gouttière et couleurs ANSI, une image distante avec vignette de remplacement, et un corps markdown GFM ; les boutons `pill` acceptent une tonalité et les badges/textes une infobulle.
- **Outils de plugin accordés directement à un agent** — un plugin peut déclarer `defaultAgents: ['builder']` pour que ses outils atteignent cet agent dès que le plugin est activé, et l’éditeur d’agent les affiche cochés, verrouillés et marqués `auto`.

### Corrections

- **Les classes CSS propres aux plugins ne manquent plus** — le build Tailwind ne scannait pas les plugins, une classe qu’aucun composant du cœur n’utilisait s’affichait sans style ; la safelist les porte désormais et un test en fige la liste.
- **Images en ligne dans les commentaires markdown** — un badge dans un élément de liste ne passe plus à la ligne, et un bloc de code n’est plus entouré d’un `<pre>` superflu.

## 3.24.0 - 2027-01-01

### Nouveautés

- **Les agents Planner et Builder reçoivent les outils multi-dépôts et RTK** — `multirepo_status`, `multirepo_dev` et `rtk_rewrite` figurent désormais dans la liste d’outils des agents par défaut, et Builder reçoit en plus `Artifact`, `ArtifactData` et `ArtifactComments`. Ces outils restent masqués lorsque le plugin qui les fournit n’est pas installé et ne restreignent plus l’agent à cette courte liste d’outils MCP.

## 3.23.1 - 2027-01-01

### Nouveautés

- **La barre de contexte d’un sous-agent survit à la fin de son exécution** — un sous-agent terminé garde son compteur de tokens, son pourcentage et sa barre de progression, y compris après un rechargement de la page ou une reconnexion WebSocket ; les valeurs sont repliées côté serveur depuis les événements `context.state` au lieu de vivre uniquement dans le flux en direct.
- **Ligne d’activité compacte dans les panneaux de sous-agent** — le réglage d’affichage replie désormais aussi les blocs de réflexion et les appels d’outils d’un sous-agent en une seule ligne cliquable (`A réfléchi pendant 12s · 3 appels d’outils`), les widgets interactifs comme les cartes `ask_user` restant visibles.

### Corrections

- **Un sous-agent interrompu reprend au lieu de repartir de zéro** — après une coupure ou un redémarrage, la relance rattache l’exécution interrompue (même identifiant, historique complet) au lieu d’en créer une nouvelle ; cela couvre aussi les étapes de workflow comme le vérificateur, et une étape relancée plus tard repart à neuf pour ne pas hériter de résultats périmés.
- **Le modèle sait qu’une exécution a été reprise** — la sortie de l’outil indique désormais l’identifiant de l’exécution reprise, pour que l’agent sache que le contexte précédent a été rattaché.

## 3.23.0 - 2027-01-01

### Nouveautés

- **Mise à jour automatique des plugins** — Paramètres → Plugins gagne un interrupteur « Mise à jour auto des plugins » (activé par défaut) : lorsqu’une vérification trouve une nouvelle version d’un plugin installé, il est réinstallé automatiquement, avec des notifications pour la mise à jour disponible, en cours, puis réussie ou échouée. Les plugins désactivés sont ignorés et le bouton « Vérifier les mises à jour » reste en lecture seule.
- **Les nouveaux projets reçoivent `git init`** — l’agent reçoit la consigne d’initialiser systématiquement un dépôt git lorsqu’il crée un nouveau projet, pour qu’OpenFox le détecte.

## 3.22.0 - 2027-01-01

### Nouveautés

- **Modale de documentation intégrée** — un bouton livre dans l’en-tête (et une entrée dans le menu mobile) ouvre la modale Documentation : un sommaire à gauche, puis un résumé, des points clés et une capture ou un GIF par section, à la place des captures réservées au README. Les images vivent désormais dans `web/public/assets/docs/`, là où le README pointe aussi.
- **Les panneaux de plugin se rafraîchissent en direct** — un panneau déclaratif qui déclare `refreshMs` (et éventuellement `refreshMethod`) est réinterrogé par l’hôte tant qu’il reste ouvert, avec les paramètres de l’action qui l’a ouvert ; la modale Journaux du serveur de dev du multi-repo affiche ainsi les nouvelles lignes et bascule son badge En cours/Arrêté sans être fermée puis rouverte.
- **Supprimer un projet depuis le sélecteur de nouvelle session de la vue divisée** — chaque ligne de projet a un bouton de suppression derrière une confirmation.
- **Commande par défaut `create-workspace`** — crée un espace de travail neuf pour la conversation et bascule dessus.

### Corrections

- **Une seule touche Échap ne ferme que la modale du dessus** — lorsqu’une modale en ouvre une autre (navigateur de dossiers ou formulaire de nouveau projet dans le sélecteur de session, section dans la modale de documentation), Échap fermait tous les niveaux d’un coup et démontait la boîte interne ; seule la modale ouverte la plus profonde réagit désormais.

### Améliorations

- **Bouton Projets dans l’en-tête** — ramène à la page des projets depuis n’importe où, également accessible depuis le menu mobile.

## 3.21.0 - 2026-12-31

### Nouveautés

- **Ajouter un projet depuis le sélecteur de nouvelle session de la vue divisée** — le sélecteur propose désormais « Ajouter un projet » (choisir un dossier existant) et « Nouveau projet » dans son pied de page : un projet manquant ne renvoie plus vers la page d’accueil ; la modale reste ouverte et le nouveau projet apparaît dans la liste, avec le parcours de correction des droits quand le dossier n’est pas accessible en écriture.
- **Ouvrir le sélecteur de nouvelle session depuis le mot OpenFox** — en vue divisée, cliquer sur le titre OpenFox de l’en-tête ouvre le sélecteur de projets ; ailleurs, le titre ramène toujours à la vue divisée.

### Corrections

- **Une seule touche Échap ne ferme que la modale du dessus** — lorsqu’une modale en ouvre une autre (sélecteur de dossier ou formulaire de nouveau projet dans le sélecteur de session), Échap fermait les deux niveaux d’un coup et démontait la boîte interne ; seule la modale ouverte la plus profonde réagit désormais.

## 3.20.0 - 2026-12-30

### Nouveautés

- **Les exécutions de script ressemblent aux panneaux de sous-agent** — la commande et la sortie d’un script (étape shell de workflow ou lancement manuel) sont regroupées dans une seule carte encadrée, avec le nom du script en en-tête et un bouton Développer, au lieu de deux messages système jaunes séparés. Les étapes shell qui référencent un script (`scriptId`) prennent le style de la carte script ; les commandes shell en ligne gardent l’invite de workflow.

## 3.19.1 - 2026-12-30

### Corrections

- **Plus de faux conflits d’ID APM après la relocalisation** — une fois le contenu APM déplacé sous `.openfox/`, la carte du paquet listait chaque compétence, agent et script déployé comme un « conflit d’identifiants » avec un élément du projet existant, alors que les deux côtés étaient le même fichier APM. Un élément de projet dont les octets correspondent encore au sha256 inscrit par APM dans `deployed_file_hashes` du lockfile est désormais reconnu comme la copie APM elle-même ; seul un fichier de même ID modifié ou écrit par l’utilisateur déclenche un conflit.

## 3.19.0 - 2026-12-30

### Nouveautés

- **Onglets Commandes, Workflows et Scripts dans Personnalisations** — la modale Personnalisations liste désormais les commandes, workflows et scripts avec la présentation de leurs gestionnaires, groupés Espace de travail puis Utilisateur, avec les badges Plugin et APM.
- **Prise en charge APM pour les commandes et les scripts** — les commandes et scripts déployés par APM sont détectés depuis le lockfile et marqués du badge APM, listés dans la carte de leur paquet avec un interrupteur par élément et soumis à la détection de conflits d’ID comme les compétences et les agents.

### Améliorations

- **Badge APM des workflows corrigé** — les workflows déployés par APM sont désormais marqués aussi sur la route de liste des workflows, le badge apparaît donc en dehors du lanceur de workflows.

## 3.18.1 - 2026-12-30

### Corrections

- **Les scripts de workflow n’échouent plus sur les `${VAR}` non résolues** — un script qui lit les serveurs MCP dans un fichier JSON recevait les littéraux `${JIRA_USERNAME}` / `${JIRA_API_TOKEN}` de `.openfox/mcp.json` ; OpenFox écrit désormais les serveurs résolus de la session dans un fichier privé et pointe `OPENFOX_MCP_CONFIG` dessus (et le passe aussi aux commandes shell).

## 3.18.0 - 2026-12-29

### Nouveautés

- **Dictée dans la zone de saisie du chat** — un bouton microphone à gauche de Send enregistre votre voix et écrit les mots dans le composer au fil de la parole, transcrits sur l’appareil par tinyasr (WebAssembly) ; rien ne quitte le navigateur.
- **Détection automatique de la langue parlée** — tinylid choisit la langue de ce que vous dites (75 langues via les modèles tinyasr), bascule le modèle en direct et rejoue l’audio déjà prononcé ; la dernière langue est mémorisée.
- **Interrupteur du bouton microphone** — les réglages d’affichage gagnent « Bouton microphone dans la zone de saisie » (activé par défaut) ; le bouton est masqué quand le navigateur n’a pas les API nécessaires.

## 3.17.2 - 2026-12-29

### Corrections

- **Les panneaux fermés de la vue divisée ne reviennent plus après un rechargement** — la croix d’un panneau mémorise désormais le choix (localStorage), l’ouverture automatique des sessions en cours l’ignore donc jusqu’à ce que vous rouvriez ce panneau.

## 3.17.1 - 2026-12-29

### Améliorations

- **Le plugin Encrypted Relay dans le registre** — l’onglet Plugins liste désormais `openfox-relay`, le relais chiffré de bout en bout qui transfère questions, confirmations et étapes de workflow vers un relais auto-hébergé et une web app mobile.

## 3.17.0 - 2026-12-29

### Nouveautés

- **Préflight MCP au lancement d’un workflow** — un workflow peut déclarer les serveurs MCP dont il a besoin (`metadata.mcpServers`) ; avant la première étape, chaque serveur requis (déclaré ou déduit des outils des agents des étapes) est vérifié, et le lancement est refusé avec un message unique nommant chaque serveur fautif et la raison.

### Améliorations

- **Champ « Serveurs MCP requis » dans l’éditeur de workflow** — une liste séparée par des virgules enregistrée avec le workflow, pour les workflows dont les étapes dépendent d’un serveur MCP.

### Corrections

- **« Runner blocked: No matching transition » sur une étape routée vers `$blocked`** — le message nomme désormais l’étape, son résultat et un extrait de sa sortie (code de sortie, stderr) ; `No matching transition` est conservé pour un vrai cul-de-sac.

## 3.16.3 - 2026-12-29

### Corrections

- **Les conversations ne s’arrêtent plus en silence** — une réponse sans texte ni appel d’outil (le blocage habituel des modèles à raisonnement) était prise pour la fin du tour ; le modèle est désormais relancé jusqu’à trois fois avant que le tour soit signalé en échec avec un bouton Retry.
- **`step_done` ne coupe plus un tour de chat** — hors étape de workflow, l’outil répond qu’il n’y a aucune étape à terminer au lieu de clore la conversation.
- **Les réponses interrompues ou tronquées sont visibles** — une bulle assistant vide marquée interrompue ou tronquée affiche maintenant son bandeau au lieu de ne rien montrer.

## 3.16.2 - 2026-12-29

### Améliorations

- **Repère d’espace de travail sur les panneaux ouverts** — un panneau lancé dans un espace de travail affiche une icône dossier à gauche de son titre, et son survol indique le nom de l’espace de travail.

## 3.16.1 - 2026-12-29

### Améliorations

- **Renommer une conversation depuis la vue divisée** — chaque ligne de panneau ouvert du panneau de contrôle a un bouton crayon à côté de la croix de fermeture.

### Corrections

- **Indicateur de taille du contexte absent de la barre latérale ancrée** — la section barre latérale du panneau de contrôle de la vue divisée affiche de nouveau la jauge d’utilisation du contexte.
- **« Vérifier les mises à jour » APM ne trouvait rien** — la sortie tableau Rich d’APM était lue comme une seule colonne et les paquets GitLab auto-hébergés étaient vérifiés en HTTPS, si bien qu’aucun paquet n’était détecté ; le tableau est correctement analysé, la vérification retente en SSH si besoin, et les paquets reviennent `up-to-date` ou `Update available` avec la nouvelle référence.
- **Le bouton « Mettre à jour » APM échouait sur un paquet** — l’entrée du manifeste était passée à `apm update`, qui attend la clé canonique du paquet ; les deux sont désormais reliées.

## 3.16.0 - 2026-12-29

### Nouveautés

- **Deux onglets MCP dans Customizations** — MCP Servers (projet) garde la configuration du projet, MCP Servers (conversation) montre les serveurs de la conversation en cours avec ses propres interrupteurs.
- **Config MCP par conversation** — chaque conversation possède ses interrupteurs MCP ; une nouvelle conversation hérite de la configuration du projet à sa création, et les modifications ultérieures du projet n’écrasent plus les conversations existantes.
- **Les interrupteurs MCP de Customizations suivent le projet** — le panneau au survol et la page MCP lisent et écrivent les mêmes `mcpOverrides` que les réglages du projet, les deux concordent toujours.

### Améliorations

- **Le panneau au survol reste ouvert** — l’espace entre le bouton Customizations et son panneau fait partie de la zone de survol, remonter la souris ne le ferme plus.
- **Icônes et totaux d’outils dans le panneau au survol** — chaque serveur MCP affiche son icône, le nombre d’outils actifs et son total de tokens ; un serveur désactivé masque les totaux.
- **Compteurs outils actifs/total sur les cartes MCP** — l’en-tête lit `(1/63 tools)` à côté des tokens des outils actifs.
- **Le survol de Customizations couvre les serveurs MCP** — le panneau liste les serveurs de la conversation avec un interrupteur chacun et ouvre l’onglet MCP conversation au clic.

### Corrections

- **Les interrupteurs MCP paraissaient actifs alors que le projet les désactivait** — le panneau ne lisait que sa propre liste de session ; il utilise désormais les surcharges du projet comme référence.
- **Total de tokens MCP bloqué à zéro** — la carte affichait un total calculé côté serveur à partir des seuls réglages du serveur ; il additionne maintenant les outils réellement activés.

## 3.15.1 - 2026-12-29

### Améliorations

- **Sélecteur de modèles trié par prix** — les modèles et les favoris vont désormais du tarif de sortie le moins cher au plus cher, les modèles sans tarif en dernier ; les métadonnées de prix d’un plugin arrivent de nouveau jusqu’au client.
- **Panneau de contrôle de la vue divisée sur une ligne** — le sélecteur de disposition est à côté du titre, le bouton nouvelle session passe sur l’en-tête Open panes, et la liste Others vit dans Open panes.
- **Le résumé du panneau suit le panneau de contrôle** — la ligne espace de travail/branche/stats ne s’affiche que lorsque le panneau de contrôle est replié.

### Corrections

- **Workflows de projet à paramètres requis en vue divisée** — le rappel de lancement gardait un workdir périmé : le workflow partait sans son formulaire et échouait sur « Missing required parameters ».
- **Blocs de sous-agents et leurs questions masqués** — la ligne d’activité compacte écartait les sous-agents ; les réafficher déclenchait une boucle de mise à jour React en vue divisée, corrigée en limitant les notifications du cache à la clé modifiée.
- **Copier sur une image ne copiait rien** — le menu contextuel copiait le texte (vide) du message ; sur une image il propose maintenant « Copier l’image » et écrit un PNG dans le presse-papiers.

## 3.15.0 - 2026-12-28

### Nouveautés

- **Édition des serveurs MCP depuis les personnalisations** — ajoutez, modifiez et supprimez des serveurs MCP directement depuis Personnalisations → Serveurs MCP, avec le même formulaire que les paramètres.
- **Les serveurs MCP APM restent éditables** — un serveur fourni par APM ne laisse modifier que les valeurs d’env/en-têtes, enregistrées comme surcharge APM sans réécrire la config du paquet.
- **Connexion MCP sans toucher à la config** — le panneau OAuth est proposé sur tout serveur HTTP, avec un nom de client facultatif pour les serveurs qui l’imposent (Figma).
- **Recharger un serveur MCP** — un bouton recharge un seul serveur et relit ses outils, sans toucher aux autres.
- **Basculer tous les outils d’un serveur MCP** — un interrupteur « Tous les outils » active ou désactive tous les outils d’un serveur en un clic.
- **Les personnalisations suivent le projet** — l’en-tête affiche le nom du projet et la barre latérale gagne Workspace, Niveau de danger par défaut, APM et chaque onglet projet d’un plugin (Multi-Repo).
- **Niveau de danger par défaut dans les personnalisations** — le même sélecteur que les paramètres du projet, avec les chemins en liste blanche et le message de refus pour les niveaux whitelist.
- **Compétences groupées dans les personnalisations** — les compétences partageant un groupe se replient dans un même dossier, avec le nombre et le total de tokens, comme dans le sélecteur de compétences d’un agent.
- **Descriptions complètes du registre** — les descriptions de plugins dans Parcourir ne sont plus tronquées par une ellipse.

### Améliorations

- **La page Outils se lit de haut en bas** — les outils intégrés passent en premier et sont ouverts par défaut ; les groupes de serveurs MCP démarrent repliés et s’ouvrent pendant une recherche.
- **Bascules MCP instantanées** — les interrupteurs de serveur, d’outil et de tous les outils bougent immédiatement et reviennent en arrière si la requête échoue.
- **La disponibilité du proxy est mise en cache** — un verdict joignable tient 5 minutes et un injoignable 30 secondes, au lieu d’une poignée de main à chaque requête.
- **Le test du proxy sonde toujours** — le bouton Tester et tout changement de réglage proxy contournent le cache.

### Corrections

- **Conversations simultanées stoppées en « fetch failed »** — mettre à la retraite l’agent proxy partagé coupait tous les autres flux LLM en cours ; il se ferme maintenant proprement et les laisse finir.
- **Serveur MCP qui disparaissait quand on le désactivait** — un serveur fourni par APM perdait son origine à la mise à jour et la synchronisation du projet le supprimait ensuite.
- **Mise à jour nécessitant un F5 manuel** — le rechargement après mise à jour vide maintenant le service worker et les caches pour afficher la nouvelle interface tout de suite.
- **« Quoi de neuf » absent après une mise à jour** — le bandeau de mise à jour n’efface plus le drapeau d’attente dont dépend le journal.

## 3.14.2 - 2026-12-28

### Corrections

- **Installation de plugins sous Windows** — npm passe par le shell sous Windows (npm.cmd), donc un plugin installé depuis l’interface obtient ses dépendances et son `dist/` construit au lieu d’échouer au démarrage avec `Cannot find module`.
- **Chemins de plugins avec espaces sous Windows** — les arguments npm contenant des espaces sont entre guillemets, pour que les profils comme `C:\Users\Foo Bar\` s’installent correctement.
- **Message d’erreur plus clair pour les plugins non construits** — un plugin dont le fichier d’entrée est absent affiche `Plugin entry not found` avec l’indication de reconstruire ou réinstaller, au lieu d’une erreur de module brute.
- **Agent Office sous Windows** — son build npm passe par le shell et la vérification de la commande globale utilise `where`.

## 3.14.1 - 2026-12-27

### Améliorations

- **Activité entrelacée dans le fil** — un tour peut désormais afficher plusieurs lignes d’activité, chacune repliée sur ses propres étapes de réflexion et d’outils, avec la prose intermédiaire toujours visible, au lieu d’une seule ligne pour tout le tour.
- **L’activité dépliée montre le déroulé dans l’ordre** — « tout afficher » liste les étapes de réflexion et d’outils dans l’ordre chronologique, dans le même rendu que les éléments du chat.
- **Les sessions en cours quittent la liste de la vue divisée une fois ouvertes** — la section des sessions actives de la colonne de contrôle ne propose plus que les sessions qui ne sont pas déjà affichées dans un panneau.

## 3.14.0 - 2026-12-27

### Nouveautés

- **Panneaux latéraux de plugins** — un plugin peut ancrer un panneau redimensionnable à côté de la conversation (`placement: 'side'`, `openPanel`/`closePanel`), avec bascule plein écran, rechargement et lien « Ouvrir dans le navigateur ».
- **Les plugins pilotent la conversation** — un plugin peut ouvrir ou fermer un panneau et déposer un message dans la session (`interactions.queueMessage`), pour qu'un éditeur externe réveille la conversation à laquelle il appartient.
- **Iframes directs en boucle locale** — un panneau iframe pointant sur un serveur localhost le charge directement quand le navigateur est local, et ne passe par le proxy OpenFox qu'en accès distant.
- **Sélecteur de paramètres de commande** — taper `/commande ` propose désormais les options déclarées du paramètre, avec libellés et descriptions, et les filtre à la saisie.
- **Boutons d'action dans les métadonnées de plugin** — les cartes de métadonnées d'un plugin affichent des boutons d'action qui déclenchent une activation (ouvrir à côté du chat, ouvrir dans le navigateur).
- **Open Artifacts dans le registre des plugins** — le nouveau plugin Open Artifacts s'installe depuis Paramètres → Plugins.
- **Barre latérale droite ancrée dans la vue divisée** — critères, git et serveur de dev rejoignent la colonne gauche redimensionnable de la vue divisée (nouveau réglage d'affichage, actif par défaut).
- **Aperçu au bord de la vue divisée** — survoler le bord de l'écran révèle la colonne de contrôle repliée, avec sa propre largeur réglable.

### Améliorations

- **Onglet Outils dans l'éditeur d'agent** — liste d'outils filtrable avec description, estimation de tokens et interrupteur.
- **Les compétences de plugins sont listées** — les compétences fournies par un plugin apparaissent en lecture seule dans un groupe Plugins, dans Paramètres et Personnalisations.
- **Estimations de tokens dans les éditeurs** — agents, compétences et outils affichent leur coût estimé dans les listes.
- **Outils par défaut des plugins** — un outil de plugin peut déclarer `defaultAgents` pour que les agents choisis le reçoivent sans éditer leur liste d'outils.
- **Nouvelle session par panneau** — les panneaux de la vue divisée gagnent un bouton `+` qui crée une session dans le projet du panneau.
- **Compteur de contexte dans l'en-tête de panneau** — l'en-tête de panneau intègre le résumé espace de travail/contexte, avec sa propre zone de plugins.
- **Compétences de plugins et APM en lecture seule** — les compétences fournies par un plugin ou installées par APM sont verrouillées et marquées APM.
- **Le terminal s'ouvre dans le projet du panneau** — le bouton terminal de l'en-tête ancre le terminal dans le dossier du projet de ce panneau.
- **Éditeur de compétence enrichi** — modifier une compétence dans Personnalisations permet aussi de changer nom, description et version.
- **Ligne d'activité compacte par défaut** — replier les tours de réflexion et d'outils en une seule ligne devient le réglage d'affichage par défaut.
- **Finitions petit écran** — le pied du composeur se regroupe en deux lignes et les descriptions passent à la ligne au lieu d'être tronquées.

### Corrections

- **Rétention des sauvegardes respectée en CLI** — le réglage « ne garder que les N dernières sauvegardes » est lu directement dans la base, donc `openfox backup` et `openfox update` élague correctement.
- **Liste des sauvegardes élague à la lecture** — ouvrir la liste des sauvegardes supprime aussitôt celles au-delà de la limite, sans attendre la sauvegarde suivante.
- **Désactiver toutes les compétences auto-chargées** — couper la dernière compétence auto-chargée d'un agent la retire vraiment au lieu d'être ignoré.
- **Arguments de commande en plusieurs mots** — les mots supplémentaires tapés après une commande arrivent tous dans le dernier paramètre au lieu d'être perdus.
- **Panneaux de plugin en double** — un panneau de plugin ne s'affiche plus deux fois quand le même panneau est porté par plusieurs sessions.
- **Interrupteurs éteints visibles** — un interrupteur désactivé affiche désormais une bordure pour rester lisible.

## 3.13.9 - 2026-12-27

### Nouveautés

- **Les panneaux de la vue divisée ont l’en-tête de session complet** — chaque panneau affiche désormais le bouton des tâches du projet avec le badge des tâches en cours, le basculement du terminal, un rafraîchissement de la session propre au panneau, les boutons d’en-tête des plugins (zone `header.actions`) et le menu Plugins, tous portés sur le projet et la session de ce panneau.

## 3.13.8 - 2026-12-27

### Nouveautés

- **La vue divisée devient la page par défaut** — ouvrir OpenFox arrive sur la vue divisée (colonne de contrôle des panneaux + zone de panneaux) ; l’ancienne page d’accueil reste accessible à `/home`, et le logo de l’en-tête, l’entrée « Accueil » du menu de projet et « Quitter la vue divisée » y pointent tous.
- **Modifier compétences et instructions sans quitter la fenêtre de personnalisations** — un bouton œil ouvre le lecteur de compétence (identique à Paramètres → Compétences), un crayon édite l’invite des compétences Espace de travail/Utilisateur ; les fichiers d’instructions ont les mêmes œil et crayon, via un nouveau `PUT /api/instructions` qui écrit le réglage global, les instructions du projet ou un `AGENTS.md`/`CLAUDE.md` découvert.
- **Agents et sous-agents reprennent la liste d’agents partagée** — la page de personnalisations affiche désormais la même liste que Paramètres → Agents : point de couleur, id, badges, modèle, description, badges d’outils et les actions voir/modifier/dupliquer/supprimer.

### Améliorations

- **Descriptions des outils dans la page Outils** — `GET /api/tools` renvoie désormais la description de chaque outil et la page l’affiche sous le nom, pour les serveurs MCP et les outils intégrés.

### Corrections de bugs

- **Les icônes de plugins n’affichent plus d’image cassée** — les entrées du registre pour ChatGPT et les deux plugins OpenCode pointaient vers des URL mortes et sont corrigées ; `PluginLogo` retombe sur une icône générique quand une icône distante ne charge pas.
- **Les titres de panneau prennent toute la largeur** — la colonne de contrôle de la vue divisée affiche le titre du panneau plus grand, avec les boutons réordonner/fermer superposés au survol au lieu de leur réserver de la place.
- **Le nom du projet passe sous le titre de la conversation** — les lignes de session de la vue divisée empilent le nom du projet sous le nom de la session pour ne plus tronquer le titre de la conversation dans une colonne étroite.

## 3.13.7 - 2026-12-27

### Nouveautés

- **Les sessions en cours s’ouvrent seules en vue divisée** — chaque session en cours d’exécution (les points verts) est ajoutée automatiquement aux panneaux ouverts à l’ouverture de la vue divisée ; fermer un panneau le laisse fermé au lieu de le rouvrir.

### Améliorations

- **Pied de version retiré de la barre latérale** — le bloc « OpenFox - vX.Y.Z » et son bouton de vérification des mises à jour disparaissent de la barre latérale de session ; la version et la recherche de mise à jour restent dans les paramètres.

## 3.13.6 - 2026-12-27

### Nouveautés

- **Bouton Personnalisations à la VS Code** — le bouton du compositeur est désormais une icône seule (le glyphe extensions de VS Code) qui ouvre la fenêtre de personnalisations au clic.
- **Panneau au survol avec les compteurs** — survoler le bouton liste Plugins, Serveurs MCP, Compétences, Instructions et Hooks avec leur nombre, un bloc « Attention requise » pour les compétences héritées à migrer, et un lien « Parcourir davantage » ; chaque ligne ouvre sa page.
- **Sessions de la vue divisée en deux sections** — les sessions actives sont dans une section dépliée et les autres dans une section « Autres » repliée, dépliable en un clic.

## 3.13.5 - 2026-12-27

### Corrections de bugs

- **La mise à jour intégrée ne peut plus casser l’installation** — la route de mise à jour ne tue plus `openfox update` passé deux minutes ; `npm install -g` était interrompu en plein remplacement, laissant le paquet global sans `dist/` et un lien binaire pendant, si bien qu’`openfox` échouait avec « Cannot find module ».
- **Les installations lentes se terminent en arrière-plan** — la fenêtre de mise à jour indique que l’installation continue, attend au-delà de 30 secondes et recharge dès que la nouvelle version répond, au lieu d’afficher un message de redémarrage manuel ; un second clic ne peut plus lancer un `npm install -g` concurrent.
- **« Ne garder que les 3 dernières sauvegardes » s’applique immédiatement** — activer l’option supprime tout de suite les sauvegardes les plus anciennes et rafraîchit la liste, au lieu d’attendre la sauvegarde suivante.
- **Libellé du bouton MCP** — le bouton MCP du compositeur affiche de nouveau simplement `MCP` avec son chevron, le nombre de serveurs étant dans la pastille au survol.
- **Le sélecteur de disposition de la vue divisée tient dans son panneau** — le sélecteur Seul / Colonnes / Grille est sur sa propre ligne, les libellés ne sont plus coupés, et la préférence de disposition est stockée sous une nouvelle clé pour que le défaut à un seul panneau s’applique vraiment.
- **Multi-Repo : dépôts propres repliés** — les dépôts sans changement sont regroupés dans une section repliée « N dépôt(s) propre(s) — aucun changement », seuls les dépôts en cours de modification affichent une carte.

## 3.13.4 - 2026-12-27

### Corrections de bugs

- **Les workspaces fonctionnent dans les projets multi-dépôts** — un fournisseur VCS peut désormais prendre en charge le provisionnement des workspaces : créer ou changer de workspace clone chaque sous-dépôt configuré (`--shared`) dans le workspace, y copie la configuration multi-dépôts, applique la branche demandée à chaque sous-dépôt et exécute les commandes de configuration du workspace dans chaque sous-dépôt.
- **La barre latérale affiche le workspace, pas la racine du projet** — les cartes Git et la résolution de branche/diff dans un workspace lisent maintenant les sous-dépôts du workspace et leurs branches au lieu de la branche par défaut et des fichiers de la racine du projet.
- **La barre latérale en survol de bord s’affiche instantanément** — le contenu des zones de plugins est mis en cache par contexte et préchauffé quand la barre est repliée, si bien que survoler le bord droit montre les cartes multi-dépôts dès le premier rendu, sans écran vide ni flash du contenu de repli.
- **Plus de cartes obsolètes après un changement de workspace ou de session** — le contenu en cache est indexé par workdir/session/projet, donc une clé sans cache retombe sur le contenu natif au lieu d’afficher les cartes du workspace précédent.

## 3.13.3 - 2026-12-27

### Nouveautés

- **Le bouton MCP ouvre une modale de personnalisation** — le survol du bouton MCP du compositeur affiche une pastille avec le nombre de serveurs, un clic ouvre une modale façon VS Code avec les pages Parcourir, Plugins, Canevas, Serveurs MCP, Compétences, Instructions, Agents, Hooks et Outils, chacune alimentée par les vraies données OpenFox avec recherche, sections groupées et compteurs.
- **Vue partagée à un seul panneau par défaut** — la vue partagée s’ouvre désormais sur un panneau focalisé et le sélecteur de disposition gagne une option « Seul ».
- **Rafraîchir la vue de session** — un bouton d’actualisation dans l’en-tête de session recharge l’instantané de la session active, et focaliser un panneau déjà chargé réachemine le flux d’événements en direct et récupère ce qui a été manqué pendant qu’il était en arrière-plan.

### Améliorations

- **Endpoint de liste des instructions** — un nouveau `GET /api/instructions` liste les fichiers d’instructions globaux, du projet et `AGENTS.md`, pour que la page Instructions des personnalisations montre ce qui est réellement injecté.

## 3.13.2 - 2026-12-27

### Corrections de bugs

- **La mise à jour redémarre OpenFox toute seule** — après la mise à jour, le serveur se relance sur la nouvelle version (respawn détaché, sans systemd), et la fenêtre de mise à jour attend simplement que la nouvelle version réponde avant de recharger la page.
- **Les images jointes survivent au rechargement** — le brouillon de la zone de saisie conserve désormais ses pièces jointes (captures collées, fichiers déposés) en plus du texte, donc F5 ne les perd plus.
- **Le nom du fournisseur est masqué dans la zone de saisie** — une nouvelle option « Afficher le nom du fournisseur à côté du modèle » dans Paramètres → Affichage contrôle le préfixe « Fournisseur • modèle », et le badge `local`/`api` disparaît.

## 3.13.1 - 2026-12-27

### Corrections de bugs

- **Conflits de contributions attribués au bon plugin** — un plugin qui ré-enregistre son propre composant depuis un timer n’échoue plus avec « déjà enregistré par un autre plugin » ; les autres plugins continuent de charger.
- **La fenêtre de mise à jour affiche la vraie dernière version** — la vérification est forcée à l’ouverture, un échec affiche « vérification impossible » au lieu de la version installée, et une version à jour masque le bouton Mettre à jour.
- **La liste des sauvegardes affiche toutes les sauvegardes** — la limite de 3 lignes est supprimée, et une nouvelle option « Ne garder que les 3 dernières sauvegardes » purge les plus anciennes au-delà de trois à la sauvegarde suivante.
- **Les vignettes de pièces jointes s’ouvrent en grand** — cliquer sur une image dans le compositeur ouvre la même visionneuse que les images de la conversation.

### Enhancements

- **Parallel sub-agent calls enabled by default** — several sub-agents launched in one batch now run simultaneously unless the setting is turned off.
- **Brand icons in the Open-in menu** — VS Code, Xcode, Android Studio and IntelliJ IDEA show their own logos instead of the generic window icon.

## 3.13.0 - 2026-12-27

### Nouveautés

- **Plugin Supervisor dans le registre** — l’onglet Plugins liste désormais `openfox-supervisor` : un tableau multi-projets de toutes les sessions et sous-agents, la détection des contradictions, blocages et conflits de fichiers, une file d’escalade pour les questions et confirmations utilisateur, l’envoi de messages aux agents en brouillon uniquement et une discussion dédiée avec le superviseur.

## 3.12.9 - 2026-12-23

### Corrections de bugs

- **Les actions de l’onglet de paramètres plugin utilisent le répertoire du projet** — les actions de détection automatique Multi-Repo (enregistrer dans la config, cocher/décocher, relancer le scan) ciblent désormais la configuration du projet au lieu d’un brouillon vide.

## 3.12.8 - 2026-12-23

### Corrections de bugs

- **Boucle sur étape utilisateur ne rejoue plus le choix** — un choix renvoyant vers la même étape utilisateur remet le workflow en pause au lieu de répéter automatiquement la sélection précédente.

## 3.12.7 - 2026-12-22

### Corrections de bugs

- **Réglage vision honoré pour les images du contexte** — le réglage « Supports vision » de la session décide si les images des outils et pièces jointes sont envoyées au modèle.
- **Images des résultats d'outils envoyées à Copilot** — les images renvoyées par `read_file` atteignent les modèles vision de GitHub Copilot au lieu d'être supprimées (plugin `openfox-github-copilot` 2.0.6).

## 3.12.6 - 2026-12-22

### Corrections de bugs

- **Sous-agents du projet résolus** — `call_sub_agent` trouve les agents définis dans le projet de la session, pas seulement les globaux.
- **Serveurs MCP du projet listés** — `mcp_config list` affiche les serveurs MCP activés pour le projet de la session, pas seulement les globaux.

## 3.12.5 - 2026-12-22

### Corrections de bugs

- **Serveurs MCP toujours listés dans un agent** — les serveurs sans outil (ex. figma) apparaissent désormais dans l’onglet MCP d’un agent, avec la même carte que les réglages globaux.
- **Onglets de l’agent visibles dès l’ouverture** — les onglets Général / MCP / Compétences restent en haut de l’éditeur d’agent au lieu de disparaître au scroll.
- **Noms d’outils MCP raccourcis** — les listes d’outils affichent le nom de l’outil sans le préfixe du serveur (ex. `index_repository` au lieu de `codebase-memory-mcp_index_repository`).

## 3.12.4 - 2026-12-22

### Corrections de bugs

- **Partiel démarre décoché** — choisir Partiel dans l’onglet MCP d’un agent ne coche plus tous les outils MCP : aucun n’est sélectionné et le mode reste sur Partiel.

## 3.12.3 - 2026-12-22

### Corrections de bugs

- **Outils MCP du projet listés** — l’éditeur d’agent affiche les outils MCP du projet courant, absents car la liste ignorait le contexte du projet.

## 3.12.2 - 2026-12-22

### Corrections de bugs

- **Outils MCP du projet dans le formulaire d’agent** — les outils MCP du projet courant apparaissent maintenant dans l’onglet MCP de l’éditeur d’agent, et plus seulement les serveurs globaux.

## 3.12.1 - 2026-12-22

### Corrections de bugs

- **Onglet MCP toujours visible** — l’onglet MCP du formulaire d’agent reste visible même si aucun serveur MCP n’est connecté, avec un état vide au lieu d’être masqué.

## 3.12.0 - 2026-12-22

### Fonctionnalités

- **Onglets du formulaire d’agent** — l’éditeur d’agent est découpé en onglets Général, MCP et Compétences ; l’onglet MCP n’apparaît que si des serveurs MCP sont connectés.

### Améliorations

- **Outils MCP par serveur** — les outils MCP d’un agent sont regroupés par serveur, avec un interrupteur par serveur et par outil, comme dans les réglages globaux des outils.

### Corrections de bugs

- **Outils de plugin listés comme MCP** — les outils des plugins OpenFox n’apparaissent plus dans la section Outils MCP ; seuls les vrais outils MCP y figurent.

## 3.11.4 - 2026-12-21

### Corrections de bugs

- **Suppression d’un paquet APM** — supprimer un paquet APM n’échoue plus avec « Ambiguous dependency » quand `apm.yml` contient deux déclarations du même paquet ; réinstaller un paquet avec une autre référence remplace l’ancienne déclaration au lieu d’en ajouter une seconde.

## 3.11.3 - 2026-12-21

### Corrections de bugs

- **Mode Partiel des outils MCP dans l’éditeur d’agent** — passer le sélecteur d’outils MCP sur Partiel ne fait plus planter l’interface web.
- **Invite d’agent entièrement visible** — la zone de texte de l’invite de l’éditeur d’agent s’agrandit avec son contenu au lieu de défiler dans une boîte à hauteur fixe.

## 3.11.2 - 2026-12-21

### Corrections de bugs

- **Installation APM avec une référence git inconnue** — installer un paquet APM auto-hébergé dont le `#ref` n’existe pas sur le dépôt distant retombe désormais sur la branche par défaut au lieu d’échouer.

## 3.11.1 - 2026-12-21

### Corrections de bugs

- **Références APM abrégées GitLab auto-hébergé** — les références du type `git.example.com/group/sub/repo/path#ref` passent désormais par SSH au lieu d’exiger un PAT GitLab.

## 3.11.0 - 2026-12-21

### Fonctionnalités

- **Installer un paquet APM depuis un lien** — ouvrir OpenFox avec `?apmInstall=<repoRef>[&apmName=<label>]` affiche une modal permettant d’installer le paquet dans n’importe quel projet OpenFox ou globalement.

## 3.10.1 - 2026-12-20

### Fonctionnalités

- **Serveurs MCP par projet dans `.openfox/mcp.json`** — les serveurs déclarés dans le `.openfox/mcp.json` d’un projet sont désormais chargés comme serveurs MCP propres au projet et apparaissent dans Paramètres du projet → Serveurs MCP.

### Corrections de bugs

- **Ajouter, modifier et supprimer des serveurs MCP de projet à la main** — Paramètres du projet → Serveurs MCP est toujours visible et gagne un bouton **Ajouter un serveur** ainsi que les actions Modifier et Supprimer, écrivant dans `.openfox/mcp.json`.

## 3.10.0 - 2026-12-20

### Fonctionnalités

- **Info-bulles des propriétés de workflow** — chaque champ du panneau Propriétés d’un workflow affiche une icône « i » révélant au survol ou au focus clavier une explication localisée (étapes, transitions et arête de début).
- **Les agents APM arrivent dans `.openfox/agents/`** — les agents déployés par APM sont déplacés de `.github/agents`, `.claude/agents`, `.opencode/agents` vers `.openfox/agents/`, les copies de harnais supplémentaires sont garées dans `.openfox/.apm-duplicates/`, et la désinstallation les restaure.
- **Icône et description des serveurs MCP** — l’éditeur MCP gagne une URL d’icône et une description ; l’icône s’affiche à côté du nom dans les paramètres et le sélecteur MCP du chat, la description sous le nom dans les cartes des paramètres.
- **Éditeur de paramètres MCP** — les serveurs MCP acceptent une carte de paramètres opaque éditée en lignes clé/valeur comme les en-têtes ; les champs `description` et `settings` d’APM sont lus depuis la configuration du paquet.
- **Compétences de projet regroupées par projet** — l’onglet Compétences global liste les compétences de projet regroupées et triées par nom de projet, les modifications, bascules et suppressions ciblant le dossier de chaque projet.

### Corrections de bugs

- **APM ne laisse plus d’artefacts `.github`/`.agents`** — les fichiers APM sont déplacés dans `.openfox/`, avec nettoyage des dossiers de harnais et des fichiers `mcp.json` vides après installation, mise à jour et désinstallation.
- **Supprimer un serveur MCP APM ne recrée plus `.github/mcp.json`** — chaque serveur déplacé est restauré dans le fichier exact écrit par APM (octets d’origine compris), pour que `apm uninstall` supprime proprement l’entrée.
- **Les descriptions MCP ne disparaissent plus** — le schéma de configuration conserve `icon`, `description` et `settings` au lieu de les retirer au chargement.
- **La désinstallation APM récupère des fichiers cibles obsolètes** — une désinstallation refusée réinstalle, restaure les fichiers et réessaie une fois.

## 3.9.0 - 2026-12-20

### Fonctionnalités

- **Prise en charge d’APM (Agent Package Manager)** — installez des paquets APM depuis leur URL de dépôt git dans un nouvel onglet **APM** des paramètres et une section **APM** dans les paramètres de chaque projet ; installation, mise à jour, suppression, recherche de mises à jour et bascule de mise à jour automatique horaire.
- **Les compétences, agents et serveurs MCP APM sont des éléments de première classe** — les compétences, agents, workflows et serveurs MCP déployés par APM sont découverts aux côtés des vôtres, marqués d’un badge APM, activables un par un, et les conflits d’ID proposent Garder APM / Garder l’existant par élément.
- **Les serveurs MCP APM sont isolés par projet** — un serveur MCP APM de projet ne se charge que dans les sessions de son propre projet et apparaît dans le sélecteur MCP du chat avec un badge APM ; les serveurs APM globaux gardent la liste partagée.
- **Modifier un serveur MCP APM sans toucher au lockfile** — l’onglet Serveurs MCP des paramètres du projet dispose d’un formulaire d’édition (transport, commande, arguments, URL, variables d’environnement/en-têtes, délai) ; seules les valeurs des variables et des en-têtes sont modifiables, le reste est verrouillé.
- **Les fichiers APM du projet arrivent dans `.openfox/`** — les compétences APM du projet sont déployées dans `.openfox/skills/` et les serveurs MCP dans `.openfox/mcp.json` après installation/mise à jour, puis restaurés à leur emplacement APM avant la désinstallation.
- **Les agents externes sont chargés depuis chaque harnais** — `.github/agents`, `.claude/agents`, `.opencode/agents`, `.cursor/agents` (et leurs équivalents utilisateur) sont lus et leurs noms d’outils convertis en outils OpenFox.
- **Ligne d’activité compacte dans le fil** — un nouveau réglage d’affichage du fil replie les blocs de réflexion et les appels d’outils de chaque tour en une seule ligne mise à jour en direct (`Thinking… (8s)`, `Running <tool> 16s`, puis `Thought for 12s · 17 tool calls`) ; un clic déploie tout.
- **Les compétences chargées automatiquement s’affichent comme un appel `load_skill`** — les compétences injectées dans le prompt système au début d’une conversation émettent désormais un indicateur `load_skill` visible et dépliable (aucun jeton supplémentaire, aucun vrai appel d’outil).
- **Onglets de paramètres de plugin dans les paramètres du projet** — un plugin peut déclarer un onglet avec `scope: 'project'` pour qu’il apparaisse dans le modal des paramètres du projet, avec le contexte du projet.
- **Consulter une compétence depuis les paramètres du projet** — l’onglet Compétences du projet ouvre un lecteur en lecture seule affichant le prompt.

### Améliorations

- **Étiquettes EN/FR partout dans les paramètres du projet** — le modal des paramètres du projet est désormais organisé en onglets (Général, Compétences, Workspace, Serveurs MCP, APM, onglets de plugins) et son contenu est entièrement traduit.
- **Variables d’environnement et en-têtes édités ligne par ligne** — le formulaire de serveur MCP remplace le textarea CLÉ=VALEUR par un éditeur clé/valeur qui ajoute et supprime des lignes.
- **Les remplacements MCP APM survivent aux mises à jour** — les modifications de l’utilisateur sont stockées dans les réglages et réappliquées par-dessus le lockfile à chaque synchronisation.
- **Vérification APM toutes les heures** — un vérificateur en arrière-plan met à jour ou notifie quand un paquet APM installé est obsolète, en portée globale et projet.

### Corrections de bugs

- **L’onglet des paramètres du projet ne se réinitialise plus** — l’onglet sélectionné reste actif lors du rafraîchissement de la ressource projet au lieu de revenir sur Général.
- **Les paramètres du projet affichent les serveurs MCP du projet** — l’onglet Serveurs MCP lit la liste du projet, les serveurs APM isolés des autres projets n’y apparaissent plus.

## 3.8.3 - 2026-12-18

### Améliorations

- **Telegram Bridge référencé dans le registre des plugins** — le plugin Telegram apparaît désormais dans le catalogue de plugins, ce qui permet de l’installer depuis l’interface au lieu de le cloner à la main.

## 3.8.2 - 2026-12-18

### Corrections de bugs

- **Défilement fluide vers le haut dans les longues conversations** — les anciens messages se préchargent avant les emplacements vides, conservent la position de lecture lors des révélations ou du glissement de la barre de défilement et évitent les sauts de mise en page.
- **Les plugins désactivés sont masqués des diagnostics** — les plugins coupés volontairement n’apparaissent plus en erreur de chargement dans l’onglet Plugins.

## 3.8.1 - 2026-12-18

### Corrections de bugs

- **Les erreurs LLM permanentes ne sont plus relancées pendant 30 minutes** — un flux fournisseur qui marque son erreur `retryable: false` (par ex. un compte Antigravity que Google demande de vérifier) arrête immédiatement la boucle de backoff et signale l’échec, au lieu de brûler 40 tentatives ; les erreurs transitoires conservent la politique de relance habituelle.

## 3.8.0 - 2026-12-18

### Fonctionnalités

- **Les plugins peuvent piloter les interactions utilisateur d’OpenFox** — un nouveau pont `interactions` sur le contexte de plugin répond aux questions, confirme les chemins et reprend les workflows, ce qui permet à un plugin comme Telegram Bridge de résoudre les demandes sans passer par l’interface.
- **Hooks d’interaction utilisateur pour les plugins** — `user.question`, `user.question.resolved`, `user.confirmation` et `user.confirmation.resolved` se déclenchent quand une question (IA ou script) est posée ou répondue et quand une confirmation de sécurité est demandée ou résolue.
- **Les hooks `message.created` portent le rôle et le texte de l’assistant** — la charge utile inclut désormais le rôle du message, un drapeau sous-agent, un drapeau généré par le système et le texte concaténé de l’assistant, sans le raisonnement ni les appels d’outils.
- **Champs guide dans les paramètres de plugin** — un plugin peut déclarer un champ `info` affiché comme encart en lecture seule, plus un `hint` optionnel par champ affiché derrière une icône d’information.

### Améliorations

- **Les liens dans les descriptions de réglages sont cliquables** — les URL affichées dans les astuces, descriptions et encarts d’information s’ouvrent dans un nouvel onglet.
- **Les champs de statut se rafraîchissent après l’enregistrement des paramètres d’un plugin** — l’enregistrement relance immédiatement les RPC de statut du plugin au lieu d’attendre un rafraîchissement manuel.
- **Le texte des encarts conserve ses retours à la ligne** — un texte multiligne dans un encart d’interface de plugin est rendu tel quel.

## 3.7.1 - 2026-12-17

### Corrections de bugs

- **`openfox update` et tous les processus enfants respectent l’auto-détection quand le proxy est éteint** — un `network.proxyUrl` configuré mais non écouté n’est plus injecté en `HTTP_PROXY`/`HTTPS_PROXY` dans npm, git, les commandes shell, les serveurs LSP/MCP ni l’updater ; ils repassent en connexion directe comme les requêtes internes, au lieu de rester bloqués dans les retries npm.

## 3.7.0 - 2026-12-17

### Fonctionnalités

- **Compétences chargées automatiquement par projet et par agent** — les paramètres du projet et la fenêtre de création/édition d’un agent disposent d’un sélecteur de compétences (globales et du projet, groupées par dossier avec une séparation Global/Projet) ; les compétences cochées sont injectées en entier au début de chaque conversation sans que l’agent ait à appeler `load_skill`.

## 3.6.1 - 2026-12-17

### Corrections de bugs

- **La vérification des mises à jour de plugins fonctionne derrière le proxy réseau configuré** — la sonde git distante et les processus enfants git clone / npm install reçoivent désormais `HTTP_PROXY`/`HTTPS_PROXY` depuis `network.proxyUrl`, les plugins GitHub installés ne disparaissent plus silencieusement de « Vérifier les mises à jour ».

## 3.6.0 - 2026-12-17

### Fonctionnalités

- **Vérification périodique des mises à jour OpenFox** — OpenFox vérifie une nouvelle version au démarrage puis à intervalle configurable (5 min à 24 h, défaut 1 h, dans Paramètres → Avancé).
- **Notification de mise à jour disponible** — quand une version plus récente est trouvée, une notification (toast et cloche) ouvre Paramètres → Avancé pour l’installer, une seule fois par version.
- **Les vérifications respectent le proxy réseau configuré** — la vérification de version et `openfox update` transmettent `network.proxyUrl` à npm et git, la vérification répond en moins d’une seconde au lieu d’expirer après une minute.

## 3.5.0 - 2026-12-17

### Fonctionnalités

- **Survol du bord séparé pour les barres latérales gauche et droite** — chaque côté a son propre interrupteur dans les paramètres d’Affichage.
- **Largeur de la zone de déclenchement configurable** — chaque côté prend un pourcentage de la largeur d’écran pour que la barre s’ouvre plus tôt.
- **Le survol du bord ignore la zone de saisie** — descendre le pointeur jusqu’au chat n’ouvre plus la barre latérale.

## 3.4.0 - 2026-12-17

### Fonctionnalités

- **Les barres latérales repliées s'affichent au survol du bord de l'écran** — un nouveau réglage d'Affichage montre une barre latérale repliée en superposition quand le pointeur s'arrête sur le bord de l'écran correspondant, sans modifier l'état ouvert/replié enregistré.

## 3.3.0 - 2026-12-16

### Fonctionnalités

- **Le dossier du projet s'ouvre dans l'application de votre choix** — le bouton dossier de l'en-tête est désormais un menu déroulant proposant Finder/Explorer, VS Code, Xcode, Android Studio, IntelliJ IDEA et Terminal, détectés sous macOS, Windows et Linux.
- **API des cibles d'ouverture** — `GET /api/projects/:id/open-targets` liste les applications disponibles et `POST /api/projects/:id/open-in` lance celle qui est sélectionnée.

## 3.2.0 - 2026-12-16

### Fonctionnalités

- **Les niveaux de danger `whitelist` sont intégrés au cœur** — `whitelist` et `whitelist_only` sont livrés avec le cœur, sans plugin à installer, et figurent à côté de Normal et Dangerous dans le sélecteur, les actions rapides et les paramètres du projet.
- **Les réglages de liste blanche vivent dans le cœur** — les chemins externes autorisés et le message de refus destiné à l'IA sont des réglages du cœur, modifiables depuis la modale Paramètres du projet et exposés par `GET/PUT /api/whitelist`.
- **Les niveaux intégrés ne peuvent pas être masqués** — un plugin qui enregistre `whitelist` ou `whitelist_only` est ignoré, l'évaluation du cœur s'applique toujours.
- **Migration automatique depuis le plugin** — les réglages de `openfox-whitelist` sont recopiés dans les clés du cœur et le plugin remplacé est désactivé à la mise à jour.
- **`openfox-whitelist` disparaît du registre de plugins** — il n'est plus proposé à l'installation maintenant que le cœur fournit les niveaux.

### Corrections de bugs

- **`whitelist_only` ne demande plus de confirmation** — un accès hors du projet et de la liste blanche est refusé automatiquement avec le message configuré, au lieu d'ouvrir la boîte de dialogue d'approbation.
- **Les chemins autorisés correspondent à nouveau** — les entrées sont comparées après canonicalisation des liens symboliques des deux côtés, les chemins relatifs à `~`, les chemins symboliques et `/tmp` ↔ `/private/tmp` sont donc reconnus.
- **Les réglages du projet s'appliquent sans aller-retour** — le projet est résolu depuis la session quand l'appelant ne le passe pas, les listes blanches par projet ne retombent plus sur celle globale.

### Améliorations

- **Un seul rang d'enregistrement pour les formulaires de réglages** — le bouton Enregistrer/Enregistré est un même composant réutilisé par les réglages de plugins et de liste blanche.

## 3.1.0 - 2026-12-16

### Fonctionnalités

- **Section Stockage dans les paramètres avancés** — affiche l'espace disque du dossier de données d'OpenFox, détaillé par catégorie (conversations, base de données, sauvegardes, plugins, configuration, …).
- **Détail du stockage par plugin** — la ligne Plugins se déplie pour lister chaque plugin installé avec sa propre taille, du plus gros au plus petit.
- **Suppression sûre des conversations** — les anciennes conversations peuvent être supprimées depuis l'interface après confirmation : une sauvegarde est d'abord prise, la session courante et les sessions avec un tour en cours sont conservées, et `olderThanDays` a un plancher de 7 jours.
- **La suppression est réservée à l'opérateur** — les outils de l'agent ne peuvent pas atteindre le flux de suppression (bloqué dans le shell, les processus en arrière-plan et web_fetch, plus un jeton de confirmation à usage unique exigé par l'endpoint).

### Améliorations

- **L'espace disque est récupéré en arrière-plan** — le VACUUM post-suppression s'exécute après la réponse au lieu de verrouiller la base live pendant la requête.
- **Les résultats de suppression sont auditables** — la réponse indique les identifiants supprimés, les identifiants conservés (protégés), l'identifiant de sauvegarde et si la récupération a été planifiée.

## 3.0.3 - 2026-12-16

### Corrections de bugs

- **Un serveur MCP bavard ne bloque plus** — les serveurs stdio avaient un stderr en pipe sans lecteur ; une fois le tampon rempli l'enfant bloquait à l'écriture et chaque appel expirait (`Request timed out`, puis `Connection closed`). stderr est maintenant drainé en continu, avec des logs bornés.
- **Les tentatives de connexion MCP sont bornées** — `initialize` et `tools/list` ont chacun une échéance (le `timeout` configuré du serveur, sinon 30 s), un serveur muet échoue vite avec une erreur explicite `timed out after Ns` au lieu de bloquer la poignée de main.
- **Les connexions MCP échouées ne fuient plus de transports** — le transport et le processus sont fermés quand une tentative de connexion échoue, aucun enfant orphelin ne subsiste.
- **Une connexion MCP coupée est signalée immédiatement** — un serveur qui meurt après la connexion passe à `error` (`Connection closed`) et son client est libéré, les appels d'outils échouent tout de suite (`is not connected`) au lieu d'attendre leur expiration.
- **Les appels d'outils MCP respectent le signal d'abandon du tour** — Stop (et le chien de garde d'inactivité) annule la requête en cours au lieu d'attendre l'expiration de l'outil.
- **Les messages ne restent plus dans la file derrière un drapeau « running » périmé** — quand une session est marquée en cours mais qu'aucun tour ne la possède, le drapeau est réinitialisé et le message en file démarre ; un drapeau non possédé bloquait sinon tous les messages suivants.
- **Les tours bloqués sont interrompus par un chien de garde d'inactivité** — un tour qui n'ajoute aucun événement pendant 15 minutes (`agent.turnIdleTimeoutMs`) est annulé, la session est libérée et la file se vide. Les tours attendant l'utilisateur (question ou confirmation de chemin) sont exclus.
- **Un échec de chargement de plugin ne rend plus le serveur inutilisable** — l'import du module d'entrée d'un plugin est signalé comme un diagnostic `error` du plugin au lieu d'un échec non capturé.

### Améliorations

- **Démarrage plus rapide : le serveur écoute avant la fin du chargement des plugins** — les modules d'entrée des plugins sont importés en parallèle, et le chargement des plugins tourne en arrière-plan pendant que les requêtes API et WebSocket sont retenues jusqu'à sa fin. Un plugin lent ne retarde plus l'écouteur HTTP.
- **Les clients de fournisseurs sont reconstruits après le chargement des plugins** — les fournisseurs adossés à des presets ou à des adaptateurs de transport sont résolus à nouveau une fois les presets/adaptateurs des plugins enregistrés, un fournisseur adossé à un adaptateur ne garde plus un client HTTP simple.

## 3.0.2 - 2026-12-15

### Améliorations

- **Ouvrir une troisième conversation pendant que deux streament ne bloque plus** — le diffuseur WebSocket reconstruisait toute la session à chaque jeton diffusé ; il lit maintenant directement l'identifiant du projet.
- **CPU bien plus bas pendant les longues conversations** — le cache des instantanés analysés survit aux deltas de flux, une session de plusieurs Mo n'est plus ré-analysée à chaque jeton.
- **La liste des sessions de la barre latérale charge ~900x plus vite sur les grosses bases** — les derniers messages sont lus dans une table indexée au lieu d'analyser chaque instantané de session.
- **Les messages d'instantané ont leur propre table** — la ligne d'instantané n'embarque plus toute la conversation, ce qui réduit ce qui doit être analysé au chargement. Les sessions existantes continuent de fonctionner sans changement.
- **Moins de sous-processus git lors des rafales de mises à jour de session** — `git branch` + `git diff` sont limités par dossier de travail au lieu d'être lancés à chaque mise à jour.
- **Historique de conversation incrémental dans la boucle de l'agent** — chaque tour LLM ne relit que les événements ajoutés depuis le précédent.

### Corrections de bugs

- **Les conversations ne restent plus bloquées « running » pour toujours** — le chemin de tour WebSocket ne remettait jamais `is_running` à zéro, chaque message suivant était refusé et l'interface tournait indéfiniment. Le drapeau est maintenant réinitialisé à la fin d'un tour.
- **Un client ne reçoit plus les événements de toutes les sessions** — les événements sont filtrés sur la session affichée par l'onglet, au lieu de sérialiser et d'envoyer toutes les conversations à chaque onglet ouvert.
- **Supprimer une session libère maintenant toute sa mémoire** — les caches par session (clients LLM, fichiers lus, drapeaux de contexte dynamique, état des sous-agents) étaient conservés toute la durée du processus.
- **Les hooks d'arrêt des plugins tournent maintenant** — les plugins peuvent enregistrer `deactivate()`, appelé par l'hôte à l'arrêt ; le sidecar géré de Laya ne fuit plus de processus à chaque redémarrage.
- **La tempête de `dlopen` des plugins est supprimée** — le constructeur SQLite est résolu une seule fois par processus.

## 3.0.1 - 2026-12-14

### Fonctionnalités

- **Vérification des mises à jour de plugins depuis l'interface** — un bouton « Check for updates » en haut de la liste des plugins installés sonde tous les plugins d'un coup (git HEAD vs `origin`, ou le registre npm pour les plugins installés via npm) et indique combien de mises à jour sont disponibles.
- **Bouton Update par plugin** — un plugin avec une version plus récente affiche un badge de version et un bouton Update dans sa carte, qui le réinstalle depuis sa propre source.

### Corrections de bugs

- **Plus de fausses alertes « accès au chemin » en restant dans le dossier de travail** — trois causes corrigées :
  - un chemin absolu entre guillemets contenant une espace (chaque espace de travail vit sous « Application Support ») produisait aussi un préfixe tronqué à l'espace qui ressemblait à une évasion ;
  - `grep`/`rg`/`find` cherchant _pour_ `.env`, `credentials.json` ou `*.pem` étaient pris pour des lectures de ces fichiers ;
  - des valeurs de configuration qui ressemblent à des chemins (`--base=/app/`, `PREFIX=/usr/local`, variables de gabarit) étaient traitées comme des opérandes.
- **Le vérificateur et le relecteur de code ne voient que les fichiers écrits par la session** — voir la correction correspondante du plugin multi-repo v1.2.1 livrée en même temps.

## 3.0.0 - 2026-12-14

Première version du fork `@james_d_adams/openfox` : mêmes fonctionnalités que le paquet officiel, plus une distribution qui maintient ce fork à jour.

### Fonctionnalités

- **Distribution du fork sur npm** — publiée sous `@james_d_adams/openfox`, exposant toujours les exécutables `openfox` et `openfox-dev`, les commandes existantes continuent de fonctionner.
- **Source de mise à jour configurable** — un nouveau bloc `openfoxDistribution` dans `package.json` nomme le paquet npm, le dépôt et la branche derrière chaque canal de mise à jour ; le build l'inscrit en dur et aucune valeur propre au fork ne vit dans les sources.
- **Canaux de mise à jour du fork** — `stable`, `pre-release` et `dev` pointent désormais vers le paquet npm et les branches de ce fork au lieu de ceux amont.

### Améliorations

- **La détection d'installation survit à la disposition construite** — le programme de mise à jour dépasse le `package.json` recopié dans `dist/` et trouve la vraie racine d'installation, une copie de sources est donc reconnue et mise à jour avec un git pull + build.
- **Résolution du distant par dépôt** — le distant git utilisé pour les versions est celui qui pointe vers ce fork, quel que soit son nom et qu'il utilise ssh ou https.
- **Le prompt de l'agent pointe vers ce dépôt** — le prompt de base nomme ce fork, les agents proposent donc leurs changements contre le bon projet.

### Corrections de bugs

- **Les mises à jour ne réinstallent plus silencieusement le paquet officiel** — chaque canal installe `@james_d_adams/openfox` ; une mise à jour ne peut plus rétrograder un utilisateur du fork vers le build amont.
- **Le libellé des canaux ne parle plus de « versions officielles »** sur le canal stable.
- **Les étapes shell de workflow reçoivent l'environnement de la session** — `openfox ask` depuis une étape shell de workflow peut à nouveau joindre le serveur en cours d'exécution.
