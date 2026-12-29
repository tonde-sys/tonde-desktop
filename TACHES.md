# Tâches desktop (Tauri + React) — état au 21 décembre 2026

**Ce fichier est l'unique source de vérité pour l'état des tâches de ce dépôt.**
Il rassemble les actions issues de l'analyse de l'écosystème TONDE (21/12/2026).
Chaque tâche est autonome : un développeur peut la prendre sans relire l'analyse.

## Mode d'emploi

1. Choisir une tâche au statut `⬜ À faire` (les `P0` d'abord).
2. Créer une branche depuis `main` et ouvrir une PR.
3. Dès l'ouverture de la PR : mettre à jour la ligne du tableau (`🔵 En cours`, n° de PR,
   responsable, date). Après fusion : `✅ Terminé`.
4. Vérifier les critères d'acceptation avant de demander la revue.
5. Avant de pousser : `npm run lint`, `npm test`, `npm run build` (et `cargo test` si le Rust change).
6. Les tâches marquées « Dépend de B-xx » sont côté backend (`D:/TONDE/tonde-backend/tonde-backend/TACHES.md`) :
   ne pas inventer un contrat en attendant.

## Légende

- ⬜ À faire — pas encore prise en charge
- 🔵 En cours — branche ouverte, PR en revue
- ✅ Terminé — PR fusionnée sur `main`
- 🛑 Bloqué — dépendance externe (note obligatoire)

## Vue d'ensemble

| ID | Tâche | Priorité | Statut | PR | Responsable | Date | Notes |
|----|-------|----------|--------|----|-------------|------|-------|
| D-01 | Tests des flux critiques du guichet | P1 | ⬜ À faire | — | — | — | — |
| D-02 | Contexte multi-tenant sans saisie manuelle | P1 | ⬜ À faire | — | — | — | — |
| D-03 | Utiliser la vraie pause de guichet (`paused_until`) | P1 | ⬜ À faire | — | — | — | — |
| D-04 | Brancher le rappel de ticket sur l'API réelle | P1 | ⬜ À faire | — | — | — | Dépend de B-07 |
| D-05 | Appel par ID de ticket hors ligne (501) | P1 | ⬜ À faire | — | — | — | — |
| D-06 | Aligner priorités, statut `transferred` et types sur le contrat | P1 | ⬜ À faire | — | — | — | Dépend de B-08 |
| D-07 | Mettre le README à jour (dispatch serveur, URL Render, limites) | P2 | ⬜ À faire | — | — | — | — |

### Déjà fait (hors liste, ne pas recréer)

- Dispatch serveur : `call-next` part sans `service_id`, repli 422 compatible avec un backend plus ancien (`src/services/api/apiService.ts`).
- Coffre OS (`keyring`) pour les jetons, cache SQLite WAL, outbox persistée, pas de ticket fantôme sur timeout de `call-next`.
- CI GitHub Actions (front + Rust Windows).
- Lot B desktop (repris de la branche `jos`) : ressources, capacité/pending, récurrences, réservation staff (`StaffBookingModal`), protections techniques — contrat backend corrigé (slots/bookings) et tests ajoutés.

---

## Détail des tâches

### D-01 — Tests des flux critiques du guichet · P1

**Problème.** Les tests Vitest couvrent `queueStore`, `ticketStore`, `authStore`, `heldTickets`,
`offlineStore`, `apiService`, `WebSocketManager` et quelques utilitaires, mais pas les flux
critiques de l'écran agent : `counterStore`, `AgentDashboard` et le transfert de ticket. Une
régression sur ces flux ne se voit qu'en salle.

**À faire.**
- Ajouter des tests pour `counterStore` : appel suivant, pause/reprise, ouverture/fermeture,
  gestion des erreurs réseau et des 422 (repli legacy).
- Ajouter des tests de composant pour `AgentDashboard` (clavier, raccourcis, focus) et pour le
  parcours de transfert (modale, confirmation, erreur).
- Couvrir explicitement : timeout de `call-next` sans ticket fantôme, action en outbox rejouée
  avec le bon agent, échec visible avec Réessayer/Ignorer.
- Utiliser les mêmes mocks/fixtures que les tests existants (Testing Library + Vitest).

**Critères d'acceptation.**
- `npm test` passe et les nouveaux tests échouent si on casse volontairement le flux correspondant.
- Aucun test ne dépend d'un vrai réseau.

**Fichiers.** `src/store/counterStore.test.ts` (ou dossier de test du store), `src/**/AgentDashboard*.test.tsx`, tests de transfert, fixtures existantes.

**Vérification.** `npm test`

---

### D-02 — Contexte multi-tenant sans saisie manuelle · P1

**Problème.** Le JWT de l'agent ne contient pas l'organisation ni l'agence. L'écran
`CounterSelectPage` fait donc saisir `org_id`/`branch_id` à l'agent, ou il faut les fournir au
build via `VITE_TONDE_ORG_ID` / `VITE_TONDE_BRANCH_ID`. En exploitation, demander des identifiants
techniques à un guichetier est une source d'erreur.

**À faire.**
- Après connexion, récupérer le profil (`/auth/me` ou route équivalente) pour lire `org_id`,
  `branch_id` et les guichets accessibles, puis pré-remplir `CounterSelectPage` ; ne demander la
  saisie que si l'API ne fournit rien.
- Vérifier le cas des rôles d'administration (qui découvrent déjà les organisations).
- Garder `VITE_TONDE_ORG_ID` / `VITE_TONDE_BRANCH_ID` comme solution de secours documentée.
- Si `/auth/me` ne renvoie pas l'information, créer la tâche backend correspondante et la lier ici.

**Critères d'acceptation.**
- Un agent qui se connecte arrive sur la sélection du guichet sans taper d'identifiant.
- Le cas « API sans contexte » reste utilisable et affiche un message clair.
- Tests du chargement du contexte et du repli.

**Fichiers.** `src/pages/CounterSelectPage.tsx` (ou chemin équivalent), `src/store/authStore.ts`, `src/services/api/apiService.ts`, tests.

---

### D-03 — Utiliser la vraie pause de guichet (`paused_until`) · P1

**Problème.** Le README indique que « pause » ferme le guichet, alors que le backend expose
depuis le lot B une vraie pause (`POST /counters/{counter_id}/pause` avec `PauseCounterRequest.paused_until`,
`POST /counters/{counter_id}/resume`, et `paused_until` dans la réponse). Le poste se prive donc
d'une fonctionnalité déjà livrée et les clients voient le guichet fermé au lieu d'en pause.

**À faire.**
- Brancher le bouton pause sur `/counters/{id}/pause` (avec heure de reprise optionnelle) et la
  reprise sur `/counters/{id}/resume`.
- Afficher l'état en pause et `paused_until` dans l'interface agent (et non « fermé »).
- Gérer le mode hors ligne : action mise en outbox ou message explicite si l'état serveur est inconnu.
- Mettre à jour les tests et le README.

**Critères d'acceptation.**
- Un guichet en pause reste visible comme « en pause » avec l'heure de reprise éventuelle.
- `paused_until` respecté (pas de pause dans le passé : le serveur répond 422, le poste affiche l'erreur).
- Tests du store et du composant concernés.

**Fichiers.** `src/services/api/apiService.ts`, store du guichet, `AgentDashboard` / écran guichet, tests, `README.md`.

---

### D-04 — Brancher le rappel de ticket sur l'API réelle · P1

**Problème.** La touche `R` (rappel du client) est masquée hors mode mock : aucun endpoint de
rappel n'existe côté contrat utilisé par le poste (limite listée dans le README).

**À faire.**
- Dépend de **B-07** (endpoint backend de rappel, à créer ou confirmer).
- Brancher l'action sur la nouvelle route, avec gestion des erreurs dont `429` (limite anti-spam)
  et affichage du retour à l'agent (succès, délai, échec).
- Réactiver la touche `R` hors mock et mettre à jour le raccourci dans l'aide.
- Ajouter les tests (succès, limite atteinte, réseau indisponible).

**Critères d'acceptation.**
- Le rappel fonctionne sur l'API réelle pour un ticket appelé/absent selon le contrat B-07.
- Un `429` affiche un message clair, sans bloquer le guichet.
- La touche `R` reste masquée si le backend déployé ne connaît pas la route (repli 404/422).

**Fichiers.** `src/services/api/apiService.ts`, composants guichet, aide des raccourcis, tests, `README.md`.

---

### D-05 — Appel par ID de ticket hors ligne (501) · P1

**Problème.** L'appel par identifiant de ticket n'existe pas hors ligne : le poste renvoie `501`.
L'agent peut croire que son action est passée alors qu'elle n'a pas été enregistrée.

**À faire.**
- Décider dans la PR entre :
  - **A.** Mettre l'appel par ID dans l'outbox (comme les autres actions), avec `client_action_id`
    pour l'idempotence et rejeu au retour réseau ;
  - **B.** Désactiver clairement l'action hors ligne avec un message explicite « nécessite le réseau »
    et aucune mise en file silencieuse.
- Quel que soit le choix, tester le comportement hors ligne et au retour réseau.
- Mettre à jour le README (« limites du contrat actuel »).

**Critères d'acceptation.**
- Plus aucun `501` silencieux : soit l'action est rejouée et confirmée, soit l'agent voit un refus clair.
- Aucun doublon de ticket appelé en cas de double clic ou de rejeu.

**Fichiers.** `src/services/api/apiService.ts`, `src/store/offlineStore.ts`, `src/store/ticketStore.ts`, tests.

---

### D-06 — Aligner priorités, statut `transferred` et types sur le contrat · P1

**Problème.** Le serveur définit quatre priorités, le poste n'en affiche que trois (VIP et urgence
fusionnés) et mappe le statut `transferred` en `CANCELLED`. Les DTO sont recopiés à la main
(`mapTicket`), ce qui laisse ces dérives s'installer sans bruit.

**À faire.**
- Dépend de **B-08** (contrat OpenAPI versionné) et de **B-12** (sémantique documentée).
- Générer ou dériver les types du poste depuis le contrat ; à défaut, ajouter un test de contrat
  qui vérifie les champs et les valeurs attendues.
- Aligner l'affichage des priorités sur les quatre valeurs serveur (ou sur le mapping officiel).
- Afficher `transferred` comme un état distinct (ou mapper selon la décision de B-12) sans le
  confondre avec `CANCELLED`.
- Mettre à jour les tests de `ticket-state-machine` et de `mapTicket`.

**Critères d'acceptation.**
- Une réponse serveur avec chaque priorité et le statut `TRANSFERRED` est rendue correctement.
- Un test échoue si un champ du contrat change sans mise à jour du poste.

**Fichiers.** `src/services/api/apiService.ts`, `src/utils/ticket-state-machine.ts`, types, tests.

---

### D-07 — Mettre le README à jour (dispatch serveur, URL Render, limites) · P2

**Problème.** Le README contient des informations périmées :
- l'URL Render citée est `https://tonde-api-pilot-fx1j.onrender.com` alors que le code et
  `src-tauri/capabilities/default.json` pointent vers `https://tonde-api-bdi.onrender.com` ;
- la limite « le service le plus chargé est choisi côté client » est obsolète depuis le dispatch
  serveur (`call-next` sans `service_id`, repli 422) ;
- la phrase « le JWT agent ne contient pas l'organisation » reste vraie tant que D-02 n'est pas livré,
  mais elle doit être nuancée après D-02 ;
- les limites réelles (rappel, pause, appel par ID) évoluent avec D-03, D-04 et D-05.

**À faire.**
- Corriger l'URL Render dans le README (alignée sur `src/config/api.ts` et les capabilities Tauri).
- Documenter le dispatch serveur et le repli 422.
- Mettre à jour la section « Limites du contrat actuel » en cohérence avec les tâches livrées.
- Vérifier que les commandes de test/build/CI citées existent toujours.

**Critères d'acceptation.**
- Aucune URL ou limite contradictoire avec le code dans le README.
- La section limites correspond à l'état réel de `main`.

**Fichiers.** `README.md`.

---

## Dépendances backend

| Tâche backend | Impact desktop | Tâche desktop liée |
|---------------|----------------|--------------------|
| B-07 — endpoint de rappel | Débloque le rappel réel | D-04 |
| B-08 — contrat OpenAPI | Types et test de contrat | D-06 |
| B-12 — sémantique priorités/`TRANSFERRED` | Affichage et mapping | D-06 |
| B-02 — ticket WS éphémère | Connexion WebSocket (jeton dans l'URL) | à prévoir avec le backend |

Référence : `D:/TONDE/tonde-backend/tonde-backend/TACHES.md`.
