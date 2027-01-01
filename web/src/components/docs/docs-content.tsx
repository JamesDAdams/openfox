import type { ReactNode } from 'react'
import type { Translation } from '@shared/i18n/index.js'
import { appUrl } from '../../lib/basePath'
import {
  AgentIcon,
  BellIcon,
  BookIcon,
  BranchIcon,
  CheckIcon,
  ClockIcon,
  ColumnsIcon,
  EyeIcon,
  FolderIcon,
  HomeIcon,
  PlugIcon,
  PuzzleIcon,
  ServerIcon,
  SettingsIcon,
  TasksIcon,
  TerminalIcon,
  ZapIcon,
} from '../shared/icons'

const tr = (en: string, fr: string): Translation => ({ en, fr })

export interface DocMedia {
  src: string
  caption: Translation
}

export interface DocSection {
  id: string
  icon: (className: string) => ReactNode
  title: Translation
  summary: Translation
  points: Translation[]
  media: DocMedia
}

const img = (file: string, caption: Translation): DocMedia => ({
  src: appUrl(`/assets/docs/${file}`),
  caption,
})

export const DOC_SECTIONS: DocSection[] = [
  {
    id: 'start',
    icon: (c) => <HomeIcon className={c} />,
    title: tr('Getting started', 'Premiers pas'),
    summary: tr(
      'OpenFox drives a local LLM that reads, edits and tests your code for you.',
      'OpenFox pilote un LLM local qui lit, modifie et teste votre code pour vous.',
    ),
    points: [
      tr(
        'Install: npm i -g @james_d_adams/openfox, then run openfox.',
        'Installer : npm i -g @james_d_adams/openfox, puis lancer openfox.',
      ),
      tr(
        'First run detects your LLM backend (vLLM, sglang, Ollama, llama.cpp).',
        'Le premier lancement détecte votre backend LLM (vLLM, sglang, Ollama, llama.cpp).',
      ),
      tr(
        'Pick a projects folder, then add the folder you want to work on.',
        'Choisissez un dossier de projets, puis ajoutez le dossier sur lequel travailler.',
      ),
      tr(
        'Create a session, describe the goal, and watch the agent work.',
        'Créez une session, décrivez l’objectif, et regardez l’agent travailler.',
      ),
    ],
    media: img(
      'first-session.gif',
      tr('First session: pick a project, send a prompt.', 'Première session : choisir un projet, envoyer un prompt.'),
    ),
  },
  {
    id: 'sessions',
    icon: (c) => <ClockIcon className={c} />,
    title: tr('Sessions', 'Sessions'),
    summary: tr(
      'A session is one conversation with its own history, criteria and settings.',
      'Une session est une conversation avec son historique, ses critères et ses réglages.',
    ),
    points: [
      tr(
        'New Session starts fresh; the sidebar lists history by date.',
        'Nouvelle session repart de zéro ; la barre latérale liste l’historique par date.',
      ),
      tr(
        'Favorites, rename, export, import and delete from the session menu.',
        'Favoris, renommer, exporter, importer et supprimer depuis le menu de session.',
      ),
      tr(
        'Each session keeps its own provider, agent, danger level and MCP switches.',
        'Chaque session garde son fournisseur, agent, niveau de danger et ses interrupteurs MCP.',
      ),
      tr(
        'Search sessions with Ctrl+S; unread and awaiting-confirmation dots show in the list.',
        'Recherchez les sessions avec Ctrl+S ; les points non-lu et en-attente apparaissent dans la liste.',
      ),
    ],
    media: img(
      'session.png',
      tr(
        'A running session: tool calls, criteria and context meter.',
        'Une session en cours : appels d’outils, critères et jauge de contexte.',
      ),
    ),
  },
  {
    id: 'projects',
    icon: (c) => <FolderIcon className={c} />,
    title: tr('Projects', 'Projets'),
    summary: tr(
      'A project is a local folder OpenFox is allowed to work in.',
      'Un projet est un dossier local dans lequel OpenFox est autorisé à travailler.',
    ),
    points: [
      tr(
        'Add a folder from the Projects page (home icon in the header) or the project dropdown.',
        'Ajoutez un dossier depuis la page Projets (icône maison dans l’en-tête) ou le menu projet.',
      ),
      tr(
        'Project settings hold its instructions, MCP servers and workspace options.',
        'Les paramètres du projet contiennent ses instructions, serveurs MCP et options de workspace.',
      ),
      tr(
        'Star a project to keep it at the top; open its folder in your file manager.',
        'Épinglez un projet pour le garder en haut ; ouvrez son dossier dans votre gestionnaire de fichiers.',
      ),
      tr(
        'Sessions belong to the project they were created in.',
        'Les sessions appartiennent au projet dans lequel elles ont été créées.',
      ),
      tr(
        'Delete a project with the trash icon on the Projects page or on each row of the New Session picker; the files on disk are left untouched.',
        'Supprimez un projet avec l’icône corbeille sur la page Projets ou sur chaque ligne du sélecteur Nouvelle session ; les fichiers sur le disque restent intacts.',
      ),
    ],
    media: img(
      'projects.gif',
      tr(
        'Projects and the New session picker, with a trash icon per project.',
        'Les projets et le sélecteur Nouvelle session, avec une corbeille par projet.',
      ),
    ),
  },
  {
    id: 'criteria',
    icon: (c) => <CheckIcon className={c} />,
    title: tr('Acceptance criteria', 'Critères d’acceptation'),
    summary: tr(
      'Criteria are the contract: the agent is done only when every criterion passes.',
      'Les critères sont le contrat : l’agent a fini seulement quand chaque critère passe.',
    ),
    points: [
      tr(
        'The Planner proposes criteria; you edit, add or remove them in the sidebar.',
        'Le Planner propose les critères ; vous les modifiez, ajoutez ou supprimez dans la barre latérale.',
      ),
      tr(
        'The agent marks them pending, passed or failed with a badge.',
        'L’agent les marque en attente, validé ou échoué avec un badge.',
      ),
      tr(
        'Build & Verify loops: builder implements, verifier checks, then all passed → Done.',
        'La boucle Build & Verify : le builder implémente, le verifier vérifie, puis all passed → Done.',
      ),
      tr('Toggle the criteria sidebar with Ctrl+D.', 'Affichez ou masquez la barre de critères avec Ctrl+D.'),
    ],
    media: img(
      'criteria.gif',
      tr(
        'Acceptance criteria: click a status icon to cycle pending, passed, failed.',
        'Critères d’acceptation : cliquez une icône de statut pour passer en attente, validé, échoué.',
      ),
    ),
  },
  {
    id: 'agents',
    icon: (c) => <AgentIcon className={c} />,
    title: tr('Agents & modes', 'Agents et modes'),
    summary: tr(
      'An agent is a prompt plus a set of tools. Switch agents from the selector under the composer.',
      'Un agent est un prompt et un jeu d’outils. Changez d’agent dans le sélecteur sous le composer.',
    ),
    points: [
      tr(
        'Builder implements; Planner explores and writes criteria.',
        'Builder implémente ; Planner explore et rédige les critères.',
      ),
      tr(
        'Sub-agents (code_reviewer, explorer, verifier) run in isolated contexts.',
        'Les sous-agents (code_reviewer, explorer, verifier) tournent dans des contextes isolés.',
      ),
      tr(
        'Danger level Normal / Dangerous / Whitelist gates risky tool calls.',
        'Le niveau de danger Normal / Dangerous / Whitelist contrôle les appels risqués.',
      ),
      tr(
        'Night mode answers questions automatically — the agent runs unattended.',
        'Le mode nuit répond aux questions automatiquement — l’agent tourne sans surveillance.',
      ),
      tr(
        'Manage Agents… edits prompts, tools and creates your own agents.',
        'Gérer les agents… modifie les prompts, les outils et crée vos propres agents.',
      ),
    ],
    media: img(
      'agents.png',
      tr(
        'The agent manager: built-in agents and sub-agents.',
        'Le gestionnaire d’agents : agents intégrés et sous-agents.',
      ),
    ),
  },
  {
    id: 'composer',
    icon: (c) => <ZapIcon className={c} />,
    title: tr('Chat composer', 'Composer du chat'),
    summary: tr(
      'One input for prompts, files, slash commands and workflow launches.',
      'Un seul champ pour les prompts, fichiers, commandes et lancements de workflow.',
    ),
    points: [
      tr(
        'Type @ to attach a file, / for commands and skills.',
        'Tapez @ pour joindre un fichier, / pour les commandes et compétences.',
      ),
      tr(
        'Attach images or files; non-vision models get an automatic description.',
        'Joignez images ou fichiers ; les modèles sans vision reçoivent une description automatique.',
      ),
      tr(
        'Mic button dictates your voice on-device, in your own language.',
        'Le bouton micro dicte votre voix en local, dans votre langue.',
      ),
      tr(
        'Queue messages while the agent runs, or pause and redirect it.',
        'Mettez des messages en file pendant que l’agent travaille, ou mettez en pause et redirigez-le.',
      ),
      tr('Browse history reuses a past prompt; Enter sends.', 'Historique réutilise un ancien prompt ; Entrée envoie.'),
    ],
    media: img(
      'composer.png',
      tr(
        'The composer’s More menu: commands, workflows, scripts, attachments.',
        'Le menu Plus du composer : commandes, workflows, scripts, pièces jointes.',
      ),
    ),
  },
  {
    id: 'customizations',
    icon: (c) => <BookIcon className={c} />,
    title: tr('Customizations', 'Personnalisations'),
    summary: tr(
      'One modal gathers everything that steers the agent, project first then user.',
      'Une seule modale regroupe tout ce qui pilote l’agent, projet puis utilisateur.',
    ),
    points: [
      tr(
        'The icon in the composer opens it; hover shows per-section counts.',
        'L’icône du composer l’ouvre ; le survol affiche les compteurs par section.',
      ),
      tr(
        'Tabs: Plugins, MCP servers, Skills, Instructions, Agents, Commands, Workflows, Scripts, Hooks, Tools.',
        'Onglets : Plugins, serveurs MCP, Compétences, Instructions, Agents, Commandes, Workflows, Scripts, Hooks, Outils.',
      ),
      tr(
        'Workspace items override user items with the same ID.',
        'Les éléments du workspace écrasent ceux de l’utilisateur de même ID.',
      ),
      tr(
        'Plugin and APM badges tell where an item comes from.',
        'Les badges Plugin et APM indiquent l’origine d’un élément.',
      ),
    ],
    media: img(
      'customizations.gif',
      tr(
        'Customizations: sections on the left, content on the right.',
        'Personnalisations : les sections à gauche, le contenu à droite.',
      ),
    ),
  },
  {
    id: 'mcp',
    icon: (c) => <ServerIcon className={c} />,
    title: tr('MCP servers', 'Serveurs MCP'),
    summary: tr(
      'MCP servers give the agent extra tools: Jira, GitHub, databases, browser…',
      'Les serveurs MCP donnent des outils en plus à l’agent : Jira, GitHub, bases de données, navigateur…',
    ),
    points: [
      tr(
        'Add stdio (command) or HTTP servers, with env, headers and timeout.',
        'Ajoutez des serveurs stdio (commande) ou HTTP, avec env, en-têtes et timeout.',
      ),
      tr(
        'MCP Servers (project) vs MCP Servers (conversation): each conversation keeps its own switches.',
        'MCP (projet) vs MCP (conversation) : chaque conversation garde ses propres interrupteurs.',
      ),
      tr(
        'Cards show active/total tools and their token cost; disable what you do not need.',
        'Les cartes montrent outils actifs/total et leur coût en tokens ; désactivez le superflu.',
      ),
      tr(
        'HTTP servers sign in through OAuth from the card.',
        'Les serveurs HTTP se connectent par OAuth depuis la carte.',
      ),
    ],
    media: img(
      'mcp.png',
      tr(
        'MCP servers for the project, with their tool count and token cost.',
        'Serveurs MCP du projet, avec nombre d’outils et coût en tokens.',
      ),
    ),
  },
  {
    id: 'skills',
    icon: (c) => <BookIcon className={c} />,
    title: tr('Skills', 'Compétences'),
    summary: tr(
      'A skill is a short procedure the agent loads on demand with load_skill.',
      'Une compétence est une procédure courte que l’agent charge à la demande avec load_skill.',
    ),
    points: [
      tr(
        'Only the name and description sit in the prompt; the body loads when needed.',
        'Seuls le nom et la description sont dans le prompt ; le corps se charge à la demande.',
      ),
      tr(
        'Toggle skills on/off per project or globally, or group them in folders.',
        'Activez/désactivez les compétences par projet ou globalement, ou regroupez-les en dossiers.',
      ),
      tr(
        'Skills can ship with plugins or come from APM packages.',
        'Les compétences peuvent venir de plugins ou de paquets APM.',
      ),
    ],
    media: img(
      'skills.png',
      tr(
        'Skills: workspace, user and built-in skills with their switch.',
        'Compétences : celles du workspace, de l’utilisateur et intégrées, avec leur interrupteur.',
      ),
    ),
  },
  {
    id: 'workflows',
    icon: (c) => <ColumnsIcon className={c} />,
    title: tr('Workflows', 'Workflows'),
    summary: tr(
      'A workflow is a declarative pipeline: steps, transitions, gates.',
      'Un workflow est un pipeline déclaratif : étapes, transitions, portes.',
    ),
    points: [
      tr(
        'Steps: agent, sub_agent, shell, user gate, parallel.',
        'Étapes : agent, sub_agent, shell, porte utilisateur, parallèle.',
      ),
      tr(
        'Transitions are conditional — pending/failed loops back, all passed exits.',
        'Les transitions sont conditionnelles — pending/failed reboucle, all passed sort.',
      ),
      tr(
        'Launch from the composer (Build & Verify) or the menu; params are asked at start.',
        'Lancez depuis le composer (Build & Verify) ou le menu ; les paramètres sont demandés au départ.',
      ),
      tr(
        'Declare required MCP servers in metadata so a broken server blocks the launch.',
        'Déclarez les serveurs MCP requis en métadonnées pour bloquer le lancement si un serveur est en panne.',
      ),
      tr(
        'Files live in project .openfox/workflows/ or global {configDir}/workflows/.',
        'Les fichiers vivent dans .openfox/workflows/ du projet ou {configDir}/workflows/ global.',
      ),
    ],
    media: img(
      'workflows.png',
      tr(
        'The Workflows page: project workflows come first, built-in ones below.',
        'La page Workflows : les workflows du projet d’abord, ceux intégrés ensuite.',
      ),
    ),
  },
  {
    id: 'scripts',
    icon: (c) => <ZapIcon className={c} />,
    title: tr('Scripts & commands', 'Scripts et commandes'),
    summary: tr(
      'Scripts run shell with zero LLM call; commands are slash templates.',
      'Les scripts lancent du shell sans appel LLM ; les commandes sont des modèles « slash ».',
    ),
    points: [
      tr(
        'A script is a .script.md file with an id and a shell body — deterministic, no tokens.',
        'Un script est un fichier .script.md avec un id et un corps shell — déterministe, zéro token.',
      ),
      tr(
        'A command is a .command.md prompt you trigger by typing /name.',
        'Une commande est un prompt .command.md déclenché en tapant /nom.',
      ),
      tr(
        'Built-in commands include /create-workspace, which makes the agent open a fresh workspace for the conversation.',
        'Les commandes intégrées incluent /create-workspace, qui fait ouvrir par l’agent un nouveau workspace pour la conversation.',
      ),
      tr(
        'Workflow shell steps can reference a script by id; the run collapses into one card.',
        'Les étapes shell d’un workflow peuvent appeler un script par id ; l’exécution se replie en une carte.',
      ),
    ],
    media: img(
      'scripts.gif',
      tr(
        'Scripts and Commands side by side — built-in commands include Create Workspace.',
        'Scripts et Commandes côte à côte — les commandes intégrées incluent Create Workspace.',
      ),
    ),
  },
  {
    id: 'plugins',
    icon: (c) => <PuzzleIcon className={c} />,
    title: tr('Plugins', 'Plugins'),
    summary: tr(
      'Plugins extend OpenFox in-process: providers, tools, UI slots, settings.',
      'Les plugins étendent OpenFox en processus : fournisseurs, outils, slots UI, réglages.',
    ),
    points: [
      tr(
        'Install from the registry, a GitHub URL, npm or a local path — no restart.',
        'Installez depuis le registre, une URL GitHub, npm ou un chemin local — sans redémarrage.',
      ),
      tr(
        'They can add providers, tools, skills, commands, workflow transitions, notifications.',
        'Ils peuvent ajouter fournisseurs, outils, compétences, commandes, transitions, notifications.',
      ),
      tr(
        'Plugin buttons appear in the header, the composer and the message feed.',
        'Les boutons des plugins apparaissent dans l’en-tête, le composer et le fil de messages.',
      ),
      tr(
        'Settings tabs contributed by plugins sit in Settings and Project Settings.',
        'Les onglets de réglages des plugins sont dans Paramètres et Paramètres du projet.',
      ),
    ],
    media: img(
      'plugins.png',
      tr(
        'Settings → Plugins: install from the registry, a URL, npm or a path.',
        'Paramètres → Plugins : installer depuis le registre, une URL, npm ou un chemin.',
      ),
    ),
  },
  {
    id: 'tasks',
    icon: (c) => <TasksIcon className={c} />,
    title: tr('Tasks board', 'Tableau des tâches'),
    summary: tr(
      'Queue prompts as tasks and let OpenFox run them in parallel slots.',
      'Mettez des prompts en tâches et laissez OpenFox les exécuter en parallèle.',
    ),
    points: [
      tr(
        'Columns: To Do, In Progress, Done. Moving to In Progress starts a session.',
        'Colonnes : À faire, En cours, Terminées. Déplacer vers En cours démarre une session.',
      ),
      tr(
        'Slot limit caps parallel tasks; the rest wait in queue, pausable.',
        'La limite d’emplacements plafonne les tâches parallèles ; le reste attend en file, en pause possible.',
      ),
      tr(
        'Gates define what proof a task needs before it can be done.',
        'Les portes définissent la preuve requise avant de clôturer une tâche.',
      ),
      tr(
        'A freed slot auto-launches the next queued task.',
        'Un emplacement libéré lance automatiquement la tâche suivante.',
      ),
    ],
    media: img(
      'tasks.png',
      tr(
        'The tasks board: To Do, In Progress, Done, with parallel slots.',
        'Le tableau des tâches : À faire, En cours, Terminées, avec emplacements parallèles.',
      ),
    ),
  },
  {
    id: 'terminal',
    icon: (c) => <TerminalIcon className={c} />,
    title: tr('Terminal & dev server', 'Terminal et serveur de dev'),
    summary: tr(
      'A real shell and your app dev server live inside the session view.',
      'Un vrai shell et le serveur de dev de votre app vivent dans la vue session.',
    ),
    points: [
      tr(
        'Double Ctrl toggles the terminal drawer; tabs and workspaces included.',
        'Double Ctrl affiche/masque le tiroir terminal ; onglets et workspaces inclus.',
      ),
      tr(
        'Start, stop and restart the dev server from the footer; logs stream in.',
        'Démarrez, arrêtez et relancez le serveur de dev depuis le pied de page ; les logs arrivent en direct.',
      ),
      tr(
        'The logs modal updates live while it stays open — new lines and the running/stopped badge follow the server.',
        'La modale des journaux se met à jour en direct tant qu’elle est ouverte — nouvelles lignes et badge en cours/arrêté suivent le serveur.',
      ),
      tr(
        'The dev server can be inspected from the browser by the agent.',
        'Le serveur de dev peut être inspecté depuis le navigateur par l’agent.',
      ),
    ],
    media: img(
      'terminal.png',
      tr('The terminal drawer, in the project folder.', 'Le tiroir terminal, dans le dossier du projet.'),
    ),
  },
  {
    id: 'split',
    icon: (c) => <ColumnsIcon className={c} />,
    title: tr('Split view', 'Vue divisée'),
    summary: tr(
      'Run several sessions side by side, each with its own state.',
      'Faites tourner plusieurs sessions côte à côte, chacune avec son état.',
    ),
    points: [
      tr(
        'Open a pane per session; layouts: Single, Columns, Grid.',
        'Ouvrez un panneau par session ; dispositions : Seul, Colonnes, Grille.',
      ),
      tr(
        'The control panel lists open panes; focus one, rename it, close it.',
        'Le panneau de contrôle liste les panneaux ouverts ; en cibler un, le renommer, le fermer.',
      ),
      tr(
        'Each pane keeps its own context meter, criteria and stats.',
        'Chaque panneau garde sa jauge de contexte, ses critères et ses stats.',
      ),
    ],
    media: img(
      'split.png',
      tr(
        'Split view in columns: two sessions side by side, each with its own sidebar.',
        'Vue divisée en colonnes : deux sessions côte à côte, chacune avec sa barre latérale.',
      ),
    ),
  },
  {
    id: 'stats',
    icon: (c) => <EyeIcon className={c} />,
    title: tr('Stats & context', 'Stats et contexte'),
    summary: tr(
      'See exactly what the model costs you in tokens and time.',
      'Voyez exactement ce que le modèle coûte en tokens et en temps.',
    ),
    points: [
      tr(
        'The context meter warns as you fill the window; Compact summarises to free it.',
        'La jauge de contexte prévient quand la fenêtre se remplit ; Compact résume pour la libérer.',
      ),
      tr(
        'Session Stats: prefill/gen speed, tokens, response log, copy JSON or PNG.',
        'Stats de session : vitesse prefill/gen, tokens, journal des réponses, copie JSON ou PNG.',
      ),
      tr(
        'Each turn shows its own pp/tg figures in the feed line.',
        'Chaque tour affiche ses chiffres pp/tg dans la ligne du fil.',
      ),
    ],
    media: img(
      'stats.png',
      tr(
        'Session stats: speed, tokens and the response log.',
        'Stats de session : vitesse, tokens et le journal des réponses.',
      ),
    ),
  },
  {
    id: 'notifications',
    icon: (c) => <BellIcon className={c} />,
    title: tr('Notifications', 'Notifications'),
    summary: tr(
      'Know when the agent needs you, even in another tab.',
      'Sachez quand l’agent a besoin de vous, même dans un autre onglet.',
    ),
    points: [
      tr(
        'The bell opens the center: events, waiting requests, system messages.',
        'La cloche ouvre le centre : événements, demandes en attente, messages système.',
      ),
      tr(
        'Per-event toggles for sounds and browser notifications, by source.',
        'Réglages par événement pour les sons et notifications navigateur, par source.',
      ),
      tr(
        'Waiting for input plays a specific sound so you never miss a question.',
        'Attente de saisie joue un son dédié pour ne jamais rater une question.',
      ),
    ],
    media: img(
      'notifications.png',
      tr(
        'Settings → Notifications: sounds, browser notifications, per-event toggles.',
        'Paramètres → Notifications : sons, notifications navigateur, interrupteurs par événement.',
      ),
    ),
  },
  {
    id: 'workspace',
    icon: (c) => <BranchIcon className={c} />,
    title: tr('Workspaces & git', 'Workspaces et git'),
    summary: tr(
      'Work on a branch in an isolated copy without touching your checkout.',
      'Travaillez sur une branche dans une copie isolée sans toucher à votre copie de travail.',
    ),
    points: [
      tr(
        'Create or switch a workspace per session; each has its own branch.',
        'Créez ou changez de workspace par session ; chacun a sa propre branche.',
      ),
      tr(
        'The /create-workspace command asks the agent to open a fresh workspace, like the “Start a new workspace” choice of Build & Verify.',
        'La commande /create-workspace demande à l’agent d’ouvrir un nouveau workspace, comme le choix « Start a new workspace » de Build & Verify.',
      ),
      tr(
        'Conflicting sessions are listed before you switch.',
        'Les sessions en conflit sont listées avant de changer.',
      ),
      tr(
        'The branch modal commits, pushes and opens a PR when you ask it to.',
        'La modale de branche commit, push et ouvre une PR quand vous le demandez.',
      ),
      tr(
        'Diff views and file changes are tracked during the session.',
        'Les diffs et modifications de fichiers sont suivis pendant la session.',
      ),
    ],
    media: img(
      'workspace.png',
      tr(
        'Switch Workspace: pick the original folder or create a new workspace.',
        'Changer d’espace de travail : le dossier d’origine ou un nouveau workspace.',
      ),
    ),
  },
  {
    id: 'providers',
    icon: (c) => <SettingsIcon className={c} />,
    title: tr('Providers & settings', 'Fournisseurs et paramètres'),
    summary: tr(
      'Point OpenFox at any OpenAI-compatible server, or a provider plugin.',
      'Pointez OpenFox vers n’importe quel serveur compatible OpenAI, ou un plugin fournisseur.',
    ),
    points: [
      tr(
        'Add providers (vLLM, Ollama, llama.cpp, plugins) and switch model in the composer.',
        'Ajoutez des fournisseurs (vLLM, Ollama, llama.cpp, plugins) et changez de modèle dans le composer.',
      ),
      tr(
        'Per-provider: context window, reasoning effort, kwargs, presets.',
        'Par fournisseur : fenêtre de contexte, effort de raisonnement, kwargs, presets.',
      ),
      tr(
        'Settings: instructions, tools, skills, plugins, notifications, display, keybindings, advanced.',
        'Paramètres : instructions, outils, compétences, plugins, notifications, affichage, raccourcis, avancé.',
      ),
      tr(
        'Global instructions are injected into every prompt, whatever the project.',
        'Les instructions globales sont injectées dans chaque prompt, quel que soit le projet.',
      ),
    ],
    media: img(
      'providers.png',
      tr(
        'The provider and model picker in the composer.',
        'Le sélecteur de fournisseur et de modèle dans le composer.',
      ),
    ),
  },
  {
    id: 'vision',
    icon: (c) => <EyeIcon className={c} />,
    title: tr('Vision fallback', 'Repli vision'),
    summary: tr(
      'Send screenshots and images even if your main model cannot see.',
      'Envoyez captures et images même si votre modèle principal ne voit pas.',
    ),
    points: [
      tr(
        'A separate vision model describes each image before the turn.',
        'Un modèle de vision décrit chaque image avant le tour.',
      ),
      tr(
        'Works with Ollama or an OpenAI-compatible endpoint.',
        'Fonctionne avec Ollama ou un endpoint compatible OpenAI.',
      ),
      tr(
        'Configurable during onboarding and in Settings → Advanced.',
        'Configurable pendant l’installation et dans Paramètres → Avancé.',
      ),
    ],
    media: img(
      'vision.png',
      tr(
        'Vision fallback: an optional vision model describes images for you.',
        'Repli vision : un modèle de vision optionnel décrit les images.',
      ),
    ),
  },
  {
    id: 'instructions',
    icon: (c) => <BookIcon className={c} />,
    title: tr('Instructions', 'Instructions'),
    summary: tr(
      'Write down your conventions once; every prompt carries them.',
      'Écrivez vos conventions une fois ; chaque prompt les embarque.',
    ),
    points: [
      tr('Global instructions: Settings → Instructions.', 'Instructions globales : Paramètres → Instructions.'),
      tr(
        'Project instructions: project settings, only for that folder.',
        'Instructions de projet : paramètres du projet, valables pour ce dossier seulement.',
      ),
      tr('AGENTS.md files in the repo are read too.', 'Les fichiers AGENTS.md du dépôt sont également lus.'),
    ],
    media: img(
      'instructions.png',
      tr(
        'Settings → Instructions: global instructions injected into every prompt.',
        'Paramètres → Instructions : les instructions globales injectées dans chaque prompt.',
      ),
    ),
  },
  {
    id: 'shortcuts',
    icon: (c) => <CheckIcon className={c} />,
    title: tr('Keyboard shortcuts', 'Raccourcis clavier'),
    summary: tr(
      'The defaults — remap them in Settings → Keybindings.',
      'Les valeurs par défaut — modifiables dans Paramètres → Raccourcis clavier.',
    ),
    points: [
      tr(
        'Shortcuts can be disabled or reset to default per action.',
        'Chaque action peut être désactivée ou remise à sa valeur par défaut.',
      ),
      tr('Ctrl+1…4 switch between your first agents.', 'Ctrl+1…4 passent d’un agent à l’autre.'),
    ],
    media: img(
      'shortcuts.png',
      tr(
        'Settings → Keybindings: remap or disable each shortcut.',
        'Paramètres → Raccourcis clavier : modifier ou désactiver chaque raccourci.',
      ),
    ),
  },
  {
    id: 'apm',
    icon: (c) => <PlugIcon className={c} />,
    title: tr('APM packages', 'Paquets APM'),
    summary: tr(
      'Install shared skills, agents and MCP configs from APM repositories.',
      'Installez compétences, agents et configs MCP partagés depuis des dépôts APM.',
    ),
    points: [
      tr(
        'APM deploys into .openfox/ and tags items with the APM badge.',
        'APM déploie dans .openfox/ et marque les éléments du badge APM.',
      ),
      tr(
        'Check for updates and update all from Settings → APM.',
        'Vérifiez les mises à jour et mettez tout à jour depuis Paramètres → APM.',
      ),
      tr(
        'A deep link (?apmInstall=…) installs a package in one click.',
        'Un lien profond (?apmInstall=…) installe un paquet en un clic.',
      ),
    ],
    media: img(
      'apm.png',
      tr(
        'Settings → APM: install skills, agents and MCP servers from git repos.',
        'Paramètres → APM : installer compétences, agents et serveurs MCP depuis des dépôts git.',
      ),
    ),
  },
]
